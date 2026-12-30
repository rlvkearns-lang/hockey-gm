// node --import tsx apps/game/scripts/check-fresh-replies.ts
// In-memory replay. The host supplies controlled drafts and approves every line.
import assert from 'node:assert/strict';
import { loadFromJson, moodOf, saveToJson, standingWith, type LeagueState } from '@hockey/league';
import { roleMood } from '@hockey/league/src/role-promise';
import type { Sample } from '../src/ai-voice';
import { Client } from '../src/client';
import { leagueFile } from '../src/league-file';
import type { PrivateLine } from '../src/people-voice';
import { promiseExamples } from './check-promise-voices';

const examples = promiseExamples();
const state = examples[0]!.st;
const players = examples.map(({ role: { id, name } }) => ({ id, name, who: 'player:' + id }));
assert.equal(players.length, 5);
// The GM heard the original replies offline. Only the results are unread.
for (const m of state.talk!.messages) if (m.voice?.event === 'promise-made') m.read = true;
const start = saveToJson(state);
const client = new Client({ file: leagueFile });
const host = globalThis as { claude?: { use(): Promise<Sample> }; LanguageModel?: unknown };
assert.equal(host.claude, undefined);
assert.equal(host.LanguageModel, undefined);
await client.load(start);
await client.get({ kind: 'talkList' });
const offline = loadFromJson(await client.get<'save'>({ kind: 'save' }));

const first = 'I played the first three and sat the rest. What do I need to change?';
const answers = new Map([
  ['p2027-6', first],
  ['p2027-7', 'I haven’t dressed since the Penguins. Can you tell me why?'],
  ['p2027-12', 'How do I earn a spot if you pull me after three games?'],
  ['p2027-39', 'You told me six. What am I supposed to go by next time?'],
  ['p2027-48', 'I almost left it alone, but seven games is a long time to sit.'],
]);
assert.equal(new Set(answers.values()).size, players.length);
const prompts: { input: string; context: PrivateLine['context']; line?: string }[] = [];
const sample: Sample = async input => {
  const data = JSON.parse(input.split('\n').at(-1)!);
  prompts.push({ input, context: data.record ?? data, line: data.line });
  const text = data.record ? 'YES' : input.startsWith('Take a fresh approach')
    ? answers.get(players.find(p => p.name === data.speaker)!.id)! : first;
  return { text, truncated: false };
};

await client.load(start);
host.claude = { use: async () => sample };
// Let Porter open first, then request all remaining threads together.
await client.get({ kind: 'talkThread', who: players[0]!.who });
const list = await client.get<'talkList'>({ kind: 'talkList' });
assert.equal(prompts.length, 18); // Five drafts, four rewrites, one review each.
const saved = await client.get<'save'>({ kind: 'save' });
await client.load(saved);
for (const { id, who } of players) {
  const thread = await client.get<'talkThread'>({ kind: 'talkThread', who });
  assert.equal(list.threads.find(t => t.who === who)?.last, answers.get(id));
  assert.equal(thread.lines.at(-1)?.text, answers.get(id));
}
delete host.claude;
assert.equal(prompts.length, 18, 'Opening saved replies should not trigger any writing or review');
const loaded = loadFromJson(await client.get<'save'>({ kind: 'save' }));

// Check outside the sampler. The game catches host failures and can fall back.
function effects(s: LeagueState, id: string) {
  return { standing: standingWith(s, 'player:' + id), role: roleMood(s, id), mood: moodOf(s, id) };
}
for (const { id, name, who } of players) {
  const answer = answers.get(id)!;
  const turns = prompts.filter(p => p.context.speaker === name);
  const original = turns[0]!;
  const expected = answer === first ? [undefined, first] : [undefined, first, undefined, answer];
  assert.deepEqual(turns.map(p => p.line), expected, name);
  assert.ok(!original.input.startsWith('Take a fresh approach'));
  if (answer !== first) {
    assert.ok(turns[2]!.input.startsWith('Take a fresh approach'));
    assert.ok(turns[2]!.input.endsWith(original.input));
  }
  const own = offline.talk!.messages.filter(m => m.who === who);
  const result = own.at(-1)!;
  assert.equal(result.voice?.event, 'promise-broken');
  assert.equal(original.context.event, result.voice!.event);
  assert.deepEqual(original.context.facts, result.voice!.facts);
  const history = own.slice(0, -1).map(m => m.text);
  assert.deepEqual(original.context.history.map(h => h.text), history);
  const interview = offline.talk!.interviews!.find(i => i.id === id)!.turns[0]!;
  assert.deepEqual(original.context.draftConversation, { question: interview.question, reply: interview.reply });
  const excluded = new Set([...answers.values(), ...players.map(p => p.id)]);
  for (const other of players) {
    if (other.id === id) continue;
    const draft = offline.talk!.interviews!.find(i => i.id === other.id)!.turns[0]!;
    excluded.add(draft.reply);
    excluded.add(draft.question);
    for (const part of other.name.split(' ')) if (!name.split(' ').includes(part)) excluded.add(part);
  }
  // Some of the original offline answers are identical in this fixture.
  for (const m of offline.talk!.messages) if (!history.includes(m.text)) excluded.add(m.text);
  for (const { input, context, line } of turns) {
    assert.deepEqual(context, original.context);
    // The reviewer needs this draft, even if another player kept the same words.
    const prompt = line ? input.replace(JSON.stringify(line), '""') : input;
    for (const token of excluded) assert.ok(!prompt.includes(token), name + ' received ' + token);
  }
  assert.ok(offline.talk!.memory[who]!.some(m => m.what === 'brokeRole'));
  assert.deepEqual(effects(loaded, id), effects(offline, id));
  console.log(name, answer, effects(loaded, id));
}
// Everything in Talks, including the original words, keys, memories and role
// histories, must match the offline run apart from the five saved answers.
assert.deepEqual(loaded.talk, { ...offline.talk, messages: offline.talk!.messages.map(m =>
  m.voice?.event === 'promise-broken' ? { ...m, ai: answers.get(m.prospect!.id) } : m) });
console.log('5 drafts, 4 retries, 9 reviews. Replies preserved after reload. Offline consequences matched.');

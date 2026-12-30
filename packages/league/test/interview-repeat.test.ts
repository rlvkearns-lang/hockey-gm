import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { loadFromJson, newLeague, saveToJson, type ProspectsFile } from '../src/index';
import { interviewFor, interviewOptions, interviewTurn, interviewView, interviewVoice, isRepeatedInterviewReply } from '../src/interviews';
import { leagueFile } from './helpers';

const file = prospects as unknown as ProspectsFile;
const start = () => newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true, prospects: file });
const text = 'Maybe. I want to be the one who takes the draw in our end.';
function meeting() {
  const st = start();
  const centres = st.prospects!.filter(p => p.position === 'C' && p.id.startsWith('p2027-'));
  const first = centres[0]!, other = centres[1]!;
  const { key } = interviewView(st, first).choices[0]!;
  const { k } = interviewVoice(st, first.id, key)!;
  const met = interviewTurn(st, first.id, key, 0, { k, text });
  return { met, first, other, key, k };
}

it('recognizes a repeat in his own follow-up but lets a short expression recur', () => {
  const { met, first, key } = meeting();
  const next = key + '.next';
  const { k } = interviewVoice(met, first.id, next)!;
  const before = saveToJson(met);
  expect(isRepeatedInterviewReply(met, first.id, next, k, text.toUpperCase())).toBe(true);
  const fresh = 'Maybe. If their centre gets tossed I like my chances against their winger.';
  expect(isRepeatedInterviewReply(met, first.id, next, k, fresh)).toBe(false);
  expect(saveToJson(met)).toBe(before);
  const done = interviewTurn(met, first.id, next, 0, { k, text: fresh });
  expect(interviewFor(done, first.id)!.turns.map(t => t.reply)).toEqual([text, fresh]);
});

it('checks other meetings locally, without adding another prospect’s words to the request or changing the save', () => {
  const { met, other } = meeting();
  const { key } = interviewView(met, other).choices[0]!;
  const { k } = interviewVoice(met, other.id, key)!;
  const repeated = 'I want to be the one who takes the draw in our end. Especially on the kill.';
  const before = saveToJson(met);
  expect(isRepeatedInterviewReply(met, other.id, key, k, repeated)).toBe(true);
  expect(JSON.stringify(interviewVoice(met, other.id, key)!.facts)).not.toContain(text);
  expect(saveToJson(met)).toBe(before);
  const done = interviewTurn(met, other.id, key, 0, { k, text: repeated });
  expect(interviewFor(done, other.id)!.turns[0]!.reply).toBe(interviewOptions(met, other.id, key)[0]);

  const rival = { ...met, userClub: 'SEA' };
  const question = interviewView(rival, other).choices[0]!.key;
  const voice = interviewVoice(rival, other.id, question)!;
  expect(isRepeatedInterviewReply(rival, other.id, question, voice.k, repeated)).toBe(false);
});

it('declines a rewrite for a stale request or a malformed reply even when the words match', () => {
  const { met, first, key, k } = meeting();
  const next = key + '.next';
  const current = interviewVoice(met, first.id, next)!;
  expect(isRepeatedInterviewReply(met, first.id, key, k, text)).toBe(false);
  expect(isRepeatedInterviewReply(met, first.id, next, k, text)).toBe(false);
  for (const bad of [' ', '123', '<' + text + '>', text + '\u0000', text.padEnd(401), null as unknown as string]) {
    expect(isRepeatedInterviewReply(met, first.id, next, current.k, bad)).toBe(false);
  }
});

it.each([
  { shoots: 'L', outlet: 'your winger', old: 'Their D steps down on him. Now what?' },
  { shoots: 'R', outlet: 'Your centre', old: 'Your centre’s covered. Still try it?' },
] as const)('names the outlet even if a left D shooting $shoots chose to carry the rim', ({ shoots, outlet, old }) => {
  const st = start();
  const p = st.prospects!.find(x => x.name === 'Tuomas Hietanen')!;
  p.shoots = shoots;
  const { key } = interviewView(st, p).choices.find(c => c.question.includes('first look on a rim'))!;
  const { k } = interviewVoice(st, p.id, key)!;
  const reply = 'I’d turn back behind our net. I like carrying it out the other side.';
  const met = interviewTurn(st, p.id, key, 0, { k, text: reply });
  const loaded = loadFromJson(saveToJson(met), leagueFile(), undefined, file);
  const next = key + '.next';
  const { facts } = interviewVoice(loaded, p.id, next)!;
  expect(facts.history[0]!.reply).toBe(reply);
  expect(facts.question).toContain(outlet);
  expect(facts.question).not.toBe(old);
  expect(interviewView(loaded, p).choices[0]).toEqual({ key: next, question: facts.question });

  // An already asked question stays as it was heard in an older save.
  const done = interviewTurn(loaded, p.id, next);
  interviewFor(done, p.id)!.turns[1]!.question = old;
  const legacy = loadFromJson(saveToJson(done), leagueFile(), undefined, file);
  expect(interviewFor(legacy, p.id)!.turns[1]!.question).toBe(old);
});

it('sets up the play when the first answer was only about earning more ice', () => {
  const st = start();
  const reply = 'I want the last shift when we’re up one. I’ve got to keep my shifts short to have the legs for it.';
  for (const [id, play] of [['p2027-1', 'across the slot'], ['p2027-2', 'winger'], ['p2027-3', 'shot']] as const) {
    const p = st.prospects!.find(x => x.id === id)!;
    const { key } = interviewView(st, p).choices.find(c => c.key.startsWith('game.0.'))!;
    const { k } = interviewVoice(st, id, key)!;
    const met = interviewTurn(st, id, key, 0, { k, text: reply });
    const { facts } = interviewVoice(met, id, key + '.next')!;
    expect(facts.history[0]!.reply).toBe(reply);
    expect(facts.question).toContain(play);
  }
});

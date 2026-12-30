import { afterEach, expect, it, vi } from 'vitest';
import { interviewView, isRealProspect, loadFromJson, newLeague, say, saveToJson, type LeagueState } from '@hockey/league';
import { forgetAsked, isRefused } from './ai-voice';
import { Client } from './client';
import { privateLines, speak, withVoiceTime } from './people-voice';
import { FILE, PROS } from './ui/test-rig';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); forgetAsked(); });
const who = 'player:p2027-7';
function exchange() {
  const st = newLeague(FILE, 'NYI', 7, { growth: true, prospects: PROS, talk: true });
  const prospect = { id: 'p2027-7', name: 'Pat Bell' };
  function line(before: LeagueState, person: string, event: string, text: string) {
    return say(before, { from: 'them', kind: 'role', who: person, prospect, text,
      voice: { event, facts: { opponent: 'Sharks', dressed: 3, promised: 6, games: 10, accepted: false }, intent: 'Look for an explanation' } });
  }
  const asked = say(st, { who, prospect, kind: 'role', from: 'me', text: 'Six out of the next ten.' });
  const player = line(asked, who, 'promise-made', 'Offline opener');
  const coach = line(player, 'coach:NYI', 'coachRequest', 'Private coach fallback');
  return line(coach, who, 'promise-broken', 'Offline response');
}
function host(...outputs: string[]) {
  const sample = vi.fn(async (_prompt: string) => ({ text: outputs.shift() ?? '', truncated: false }));
  vi.stubGlobal('claude', { use: async () => sample });
  return sample;
}

it('writes a new interview answer, carries the words into a follow-up and keeps them on reload', async () => {
  const st = newLeague(FILE, 'NYI', 7, { growth: true, prospects: PROS, talk: true });
  const p = st.prospects!.find(x => !isRealProspect(x) && !x.club && x.position === 'G')!;
  const key = interviewView(st, p).choices[0]!.key;
  const client = new Client({ file: FILE, prospects: PROS });
  await client.load(saveToJson(st));
  const answer = 'I want that first rebound out by the boards where our D can get it.';
  const sample = host(answer, 'YES', 'I’d angle my pad earlier on that shot.', 'YES');
  const first = await client.interview(p.id, key);
  expect(first.interview?.turns.at(-1)?.reply).toBe(answer);
  await client.interview(p.id, key + '.next');
  expect(sample.mock.calls[2]![0]).toContain(answer);
  const saved = loadFromJson(await client.get({ kind: 'save' }));
  expect(saved.talk!.interviews![0]!.turns.map(t => t.reply)).toEqual([answer, 'I’d angle my pad earlier on that shot.']);
  expect(sample.mock.calls[0]![0]).not.toContain('Return only its number');
}, 60000);

it('voices a private thread in order once, without sending another conversation or changing the record', async () => {
  const game = new Client({ file: FILE, prospects: PROS });
  const original = exchange();
  await game.load(saveToJson(original));
  const first = 'Am I in against San Jose?', second = 'Three games. When did that change?';
  const sample = host(first, 'YES', second, 'YES');
  const thread = () => game.get({ kind: 'talkThread', who });
  const [a, b] = await Promise.all([thread(), thread()]);
  expect(a).toEqual(b);
  expect(a.lines.at(-1)?.text).toBe(second);
  expect(sample.mock.calls[2]![0]).toContain(first);
  expect(JSON.stringify(sample.mock.calls)).not.toMatch(/Offline|coachRequest|Private coach/);
  const saved = await game.get({ kind: 'save' });
  expect(loadFromJson(saved).talk!.memory).toEqual(original.talk!.memory);
  await game.load(saved);
  expect(await thread()).toEqual(a);
  expect(sample).toHaveBeenCalledTimes(4);
}, 60000);

it('prevents a changed coach decision, bad totals and invented events from becoming prose', async () => {
  const st = exchange();
  const coach = privateLines(st, 'coach:NYI')[0]!.context;
  const broken = privateLines(st, who, [2])[0]!.context;
  expect(JSON.stringify(coach)).not.toContain('Six out');
  const sample = host('Yes, put him in.', 'I got 27 games.', 'You moved my linemate.', 'NO');
  for (const c of [coach, broken, broken]) expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
  expect(sample).toHaveBeenCalledTimes(4);
}, 30000);

it('does not retry after refusal, or download an unavailable local model', async () => {
  const c = privateLines(exchange(), who)[0]!.context;
  const create = vi.fn();
  vi.stubGlobal('LanguageModel', { availability: async () => 'downloadable', create });
  expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
  const sample = host();
  sample.mockRejectedValueOnce({ code: 'not_granted' });
  expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
  expect(isRefused()).toBe(true);
  expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
  expect(sample).toHaveBeenCalledTimes(1);
}, 30000);

it('uses separate ready local sessions for writing and checking, and closes both', async () => {
  const c = privateLines(exchange(), who)[0]!.context;
  const destroy = vi.fn();
  const words = ['Where do you want me against the Sharks?', 'YES'];
  vi.stubGlobal('LanguageModel', { availability: async () => 'available', create: async () => ({ prompt: async () => words.shift(), destroy }) });
  expect(await withVoiceTime(s => speak(c, s))).toBe('Where do you want me against the Sharks?');
  expect(destroy).toHaveBeenCalledTimes(2);
}, 30000);

import { afterEach, expect, it, vi } from 'vitest';
import { askCoach, coachOffer, interviewView, interviewVoice, isRealProspect, loadFromJson, makeRookie, newLeague, say, saveToJson, simUntil, type LeagueState } from '@hockey/league';
import { streamOf } from '@hockey/league/src/growth';
import { simulateQuick } from '@hockey/sim';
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

it('keeps shots faced distinct from saves when a goalie discusses his latest game', async () => {
  const start = newLeague(FILE, 'VAN', 7, { growth: true, prospects: PROS, talk: true });
  const st = simUntil(start, simulateQuick, { date: '2026-11-02' });
  const goalie = st.prospects!.find(p => p.position === 'G' && !p.club && !isRealProspect(p))!;
  const key = interviewView(st, goalie).choices[0]!.key;
  const { facts } = interviewVoice(st, goalie.id, key)!;
  expect(facts.games[0]).toMatchObject({ opponent: 'Moose Jaw', shotsAgainst: 27, goalsAgainst: 4 });
  for (const line of ['I stopped all 27 shots last game.', 'I had a shutout last game.']) {
    host(line, 'YES');
    expect(await withVoiceTime(s => speak(facts, s)), line).toBeUndefined();
  }
  const reply = 'I made 23 saves last game. I’d start with the rebounds.';
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(facts, s))).toBe(reply);
  expect(sample.mock.calls.map(([input]) => JSON.parse(input.split('\n').at(-1)!))
    .map(data => (data.record ?? data).games[0].saves)).toEqual([23, 23]);
  const skater = st.prospects!.find(p => p.position === 'C' && !p.club && !isRealProspect(p))!;
  const turn = interviewVoice(st, skater.id, interviewView(st, skater).choices[0]!.key)!;
  const games = [{ date: '2026-10-30', opponent: 'Moose Jaw', away: false, goals: 1, assists: 2, shots: 5, iceTime: '17:10' }];
  const record = { ...turn.facts, games };
  host('I had five points last game.', 'YES');
  expect(await withVoiceTime(s => speak(record, s))).toBeUndefined();
  host('I had 5 points last game.', 'YES');
  expect(await withVoiceTime(s => speak(record, s))).toBeUndefined();
  host('I had 3 points last game.', 'YES');
  expect(await withVoiceTime(s => speak(record, s))).toBe('I had 3 points last game.');
}, 60_000);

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

it('distinguishes games promised from games played even if the second model approves both counts', async () => {
  const broken = privateLines(exchange(), who, [2])[0]!.context;
  expect(broken).toMatchObject({ event: 'promise-broken', facts: { dressed: 3, promised: 6, games: 10 } });
  for (const line of ['I played six of ten.', 'I played 6 of 10.', 'I dressed for three of six games.']) {
    host(line, 'YES');
    expect(await withVoiceTime(s => speak(broken, s)), line).toBeUndefined();
  }
  for (const line of ['You said six. I got three.', 'I played 3 of 10. What changed?']) {
    host(line, 'YES');
    expect(await withVoiceTime(s => speak(broken, s))).toBe(line);
  }
}, 30_000);

it('keeps a real bench refusal when both model calls agree to put the player in', async () => {
  const st = newLeague(FILE, 'NYI', 7, { growth: true, prospects: PROS, talk: true });
  const team = st.clubs.find(c => c.id === st.userClub)!;
  const id = 'p2027-7';
  const kid = makeRookie(streamOf(st.seed, id, 'reserve'), team.id, 'C', 55, id, st.season);
  team.players = [...team.players, kid];
  const games = st.schedule.filter(g => g.home === team.id || g.away === team.id).slice(0, 10).map(g => g.id);
  st.talk!.roles = [{ id, name: kid.name, team: team.id, season: st.season, date: st.start, games, played: 0, dressed: 0 }];
  const declined = askCoach(st, id, coachOffer(st, id)!.key);
  const coach = privateLines(declined, 'coach:NYI')[0]!.context;
  expect(coach).toMatchObject({ event: 'coachRequest', facts: { player: kid.name, accepted: false } });
  host("I'll put him in tonight.", 'YES');
  expect(await withVoiceTime(s => speak(coach, s))).toBeUndefined();
  const reply = "I'm not putting him in tonight. I like that line together.";
  host(reply, 'YES');
  expect(await withVoiceTime(s => speak(coach, s))).toBe(reply);
}, 30_000);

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

it('respects a refusal while requesting access even if there is also a ready local writer', async () => {
  const c = privateLines(exchange(), who)[0]!.context;
  const use = vi.fn(async () => { throw { code: 'not_granted' }; });
  const availability = vi.fn(async () => 'available');
  vi.stubGlobal('claude', { use });
  vi.stubGlobal('LanguageModel', { availability });
  expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
  expect(isRefused()).toBe(true);
  expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
  expect(use).toHaveBeenCalledTimes(1);
  expect(availability).not.toHaveBeenCalled();
}, 30_000);

it('cancels a pending private turn on reload before sending the record for a second call', async () => {
  const game = new Client({ file: FILE, prospects: PROS });
  const saved = saveToJson(exchange());
  await game.load(saved);
  let finish!: (value: { text: string; truncated: boolean }) => void;
  let begun!: () => void;
  const writing = new Promise<void>(resolve => { begun = resolve; });
  const sample = vi.fn(() => new Promise<{ text: string; truncated: boolean }>(resolve => {
    finish = resolve;
    begun();
  }));
  vi.stubGlobal('claude', { use: async () => sample });
  const abandoned = expect(game.get({ kind: 'talkThread', who })).rejects.toThrow('Game changed');
  await writing;
  await game.load(saved);
  await abandoned;
  finish({ text: 'Am I dressing against the Sharks?', truncated: false });
  await game.get({ kind: 'save' });
  expect(sample).toHaveBeenCalledTimes(1);
  const again = host('Do I get the Sharks game?', 'YES', 'I only got three games. Why?', 'YES');
  expect((await game.get({ kind: 'talkThread', who })).lines.at(-1)?.text).toBe('I only got three games. Why?');
  expect(again).toHaveBeenCalledTimes(4);
}, 60_000);

it('does not wait again on a stalled writer when reopening the same private thread', async () => {
  const game = new Client({ file: FILE, prospects: PROS });
  const original = exchange();
  const last = original.talk!.messages.at(-1)!;
  await game.load(saveToJson({ ...original, talk: { ...original.talk!, messages: [last] } }));
  const sample = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal('claude', { use: async () => sample });
  vi.useFakeTimers();
  const thread = () => game.get({ kind: 'talkThread', who });
  const first = thread();
  await vi.advanceTimersByTimeAsync(15_100);
  expect((await first).lines.at(-1)?.text).toBe(last.text);
  const again = thread();
  await vi.advanceTimersByTimeAsync(100);
  expect(vi.getTimerCount()).toBe(0);
  expect(await again).toEqual(await first);
  expect(sample).toHaveBeenCalledTimes(1);
}, 60_000);

it('gives a second prospect a fresh take without passing him the first interview or recording twice', async () => {
  const st = newLeague(FILE, 'NYI', 7, { growth: true, prospects: PROS, talk: true });
  const [a, b, c] = st.prospects!.filter(p => !p.club && !isRealProspect(p) && p.position === 'G');
  const game = new Client({ file: FILE, prospects: PROS });
  await game.load(saveToJson(st));
  const question = (p: typeof a) => game.interview(p!.id, interviewView(st, p!).choices[0]!.key);
  const recycled = 'I want to get across the crease earlier.';
  const first = recycled + ' My right skate catches sometimes.';
  const fresh = 'I’d rather cut down the angle before the pass.';
  const sample = host(first, 'YES', recycled, 'YES', fresh, 'YES', recycled, 'YES', recycled, 'YES');
  await question(a);
  expect((await question(b)).interview?.turns.map(t => t.reply)).toEqual([fresh]);
  const fallback = (await question(c)).interview!.turns;
  expect(fallback).toHaveLength(1);
  expect(fallback[0]!.reply).not.toContain(recycled);
  expect(sample).toHaveBeenCalledTimes(10);
  const rewrite = sample.mock.calls[4]![0];
  expect(rewrite).toMatch(/^Take a fresh approach/);
  expect(rewrite.endsWith(sample.mock.calls[2]![0])).toBe(true);
  expect(rewrite).not.toContain(a!.name);
  expect(rewrite).not.toContain(recycled);
  expect(JSON.stringify(sample.mock.calls.slice(2))).not.toContain('My right skate');
  const saved = loadFromJson(await game.get({ kind: 'save' }));
  expect(saved.talk!.interviews!.map(r => r.turns.length)).toEqual([1, 1, 1]);
}, 60_000);

it('checks a fresh coach answer against the original refusal and shares the deadline across attempts', async () => {
  const game = new Client({ file: FILE, prospects: PROS });
  const st = exchange();
  const coach = st.talk!.messages.find(m => m.who === 'coach:NYI')!;
  const thread = () => game.get({ kind: 'talkThread', who: coach.who });
  const saved = saveToJson(st);
  await game.load(saved);
  const sample = host(coach.text, 'YES', 'Yes, put him in.', 'YES');
  expect((await thread()).lines.at(-1)!.text).toBe(coach.text);
  expect(sample).toHaveBeenCalledTimes(3);
  expect(sample.mock.calls[2]![0]).toMatch(/^Take a fresh approach/);
  // Loading a league made without the talks gives it an empty record of them; the rest is as it was.
  const { people, ...talk } = loadFromJson(await game.get({ kind: 'save' })).talk!;
  expect(talk).toEqual(st.talk);
  expect(people).toMatchObject({ promises: [], known: {}, came: [] });

  await game.load(saved);
  vi.useFakeTimers();
  const slow = host(coach.text, 'YES');
  slow.mockImplementationOnce(() => new Promise(resolve => {
    setTimeout(() => resolve({ text: coach.text, truncated: false }), 12_000);
  }));
  slow.mockResolvedValueOnce({ text: 'YES', truncated: false });
  slow.mockImplementationOnce(() => new Promise(() => {}));
  const first = thread();
  await vi.advanceTimersByTimeAsync(15_100);
  expect((await first).lines.at(-1)!.text).toBe(coach.text);
  const again = thread();
  await vi.advanceTimersByTimeAsync(100);
  expect(await again).toEqual(await first);
  expect(slow).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
}, 60_000);

it('lets quick sim move on while a rewrite is pending and never dates a fallback to the new day', async () => {
  const game = new Client({ file: FILE, prospects: PROS });
  const st = newLeague(FILE, 'NYI', 7, { growth: true, prospects: PROS, talk: true });
  const p = st.prospects!.find(q => !q.club && !isRealProspect(q) && q.position === 'G')!;
  await game.load(saveToJson(st));
  const { key } = interviewView(st, p).choices[0]!;
  const opening = await game.interview(p.id, key);
  const previous = opening.interview!.turns[0]!;
  let answer!: (value: { text: string; truncated: boolean }) => void;
  let started!: () => void;
  const waiting = new Promise<void>(resolve => { started = resolve; });
  const sample = host();
  sample.mockResolvedValueOnce({ text: previous.reply, truncated: false });
  sample.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; started(); }));
  const turn = expect(game.interview(p.id, key + '.next')).rejects.toThrow('Question no longer available');
  await waiting;
  await game.sim('day');
  answer({ text: '', truncated: true });
  await turn;
  expect(sample).toHaveBeenCalledTimes(2);
  const saved = loadFromJson(await game.get({ kind: 'save' }));
  expect(saved.day).toBeGreaterThan(st.day);
  expect(saved.talk!.interviews![0]!.turns).toEqual([previous]);
}, 60_000);

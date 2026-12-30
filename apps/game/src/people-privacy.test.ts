import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadFromJson, markRead, newLeague, saveToJson, say, type LeagueState, type Message } from '@hockey/league';
import { forgetAsked, setRefused } from './ai-voice';
import { privateLines, speak, withVoiceTime } from './people-voice';
import { FILE, PROS } from './ui/test-rig';

let initial: LeagueState;
beforeAll(() => { initial = newLeague(FILE, 'NYI', 7, { growth: true, prospects: PROS, talk: true }); }, 30000);
afterEach(() => { vi.unstubAllGlobals(); forgetAsked(); });

const prospect = { id: 'p2027-6', name: 'Test Rookie' };
const who = 'player:' + prospect.id;
const coach = 'coach:NYI';
const voice = { event: 'promise-made', facts: { promised: 6, games: 10, opponent: 'Sharks' }, intent: 'Ask when it starts' };
const request = { event: 'coachRequest', facts: { player: prospect.name, incumbent: 'Test Veteran', accepted: false }, intent: 'Decline' };
function line(st: LeagueState, props: Partial<Message> = {}) {
  return say(st, { kind: 'role', who, from: 'them', prospect, text: 'Offline question', voice, ...props });
}
function ask(st: LeagueState, text: string, person = who) {
  return say(st, { kind: 'role', who: person, from: 'me', prospect, text });
}

it('sends only the matching conversation as it stood then, including the original GM ask and offline reply', () => {
  let st = line(ask(initial, 'Six games out of ten.'));
  st = line(ask(st, 'Watch this shift.'), { text: 'My film notes', voice: { event: 'filmReview',
    facts: { speaker: 'rookie', rookie: prospect.name, veteran: 'First Veteran' }, intent: 'Discuss film' } });
  st = line(st, { text: 'Private scouting', interviewCheck: true });
  st = line(st, { text: 'No topic', voice: undefined });
  st = line({ ...st, day: st.day + 1 }, { text: 'Future reply' });
  st = line(markRead({ ...st, day: initial.day }, who), { voice: { event: 'promise-broken',
    facts: { dressed: 3, promised: 6, games: 10, previousPromise: 'kept' }, intent: 'Ask what changed' } });
  const c = privateLines(loadFromJson(saveToJson(st)), who)[0]!.context;
  expect(c.history.map(x => x.text)).toEqual(['Six games out of ten.', 'Offline question']);
  expect(c.facts.previousPromise).toBe('kept');
}, 30000);

it('keeps film exchanges specific to both the speaker and the pairing', () => {
  function film(st: LeagueState, veteran: string, text: string) {
    return line(st, { text, voice: { event: 'filmReview', facts: { rookie: prospect.name, veteran, speaker: 'rookie' }, intent: 'Discuss film' } });
  }
  let st = line(initial);
  st = film(ask(st, 'A?'), 'First Veteran', 'First answer');
  st = film(ask(st, 'B?'), 'Second Veteran', 'Second answer');
  st = film(markRead(st, who), 'First Veteran', 'My followup');
  expect(privateLines(st, who)[0]!.context.history.map(x => x.text)).toEqual(['A?', 'First answer']);
});

it('isolates the coach from private promises and other players, preserving only the named request', () => {
  let st = line(initial);
  st = line(st, { who: coach, prospect: { id: 'p2027-7', name: 'Another Rookie' }, text: 'Another reason',
    voice: { ...request, facts: { ...request.facts, player: 'Another Rookie' } } });
  st = line(ask(markRead(st, coach), 'Can he play tonight?', coach), { who: coach,
    voice: { ...request, facts: { ...request.facts, priorBenchExperience: 'concerning trial', memory: 'Do not disclose' } } });
  const c = privateLines(st, coach)[0]!.context;
  expect(c.history.map(x => x.text)).toEqual(['Can he play tonight?']);
  expect(c.facts).toEqual({ ...request.facts, priorBenchExperience: 'concerning trial' });
});

it('only the interviewed player can recall what he told this GM by the date of a promise', () => {
  const first = { date: initial.start, question: 'Where do you want the first pass?', reply: 'Inside the dots.',
    focus: 'game' as const, key: 'game.0.1', subject: 'his first pass' };
  const later = { ...first, date: '2099-01-01', key: first.key + '.next', reply: 'Future words' };
  const record = { id: prospect.id, team: 'NYI', year: 2027, turns: [first, later] };
  const st = line(line(initial), { who: coach, voice: request });
  st.talk!.interviews = [record];
  expect(privateLines(st, who)[0]!.context.draftConversation).toEqual({ question: first.question, reply: first.reply });
  expect(privateLines(st, coach)[0]!.context.draftConversation).toBeUndefined();
  st.talk!.interviews = [{ ...record, team: 'VAN' }, { ...record, id: 'p2027-7' }];
  expect(privateLines(st, who)[0]!.context.draftConversation).toBeUndefined();
});

it('never spreads saved message metadata into a prompt, even on a matching key', () => {
  const imported = { ...voice, otherThread: 'Do not send', facts: { ...voice.facts, rating: 91, secret: 'Scout report' } };
  const st = line(initial, { voice: imported });
  const c = privateLines(st)[0]!.context;
  expect(c.facts).toEqual(voice.facts);
  expect(c).not.toHaveProperty('otherThread');
  expect(privateLines({ ...st, userClub: 'VAN' })).toEqual([]);
  expect(privateLines({ ...st, seed: st.seed + 1 })).toEqual([]);
  expect(privateLines({ ...st, talk: { ...st.talk!, messages: [...st.talk!.messages, st.talk!.messages.at(-1)!] } })).toEqual([]);
  const changed = loadFromJson(saveToJson(st));
  changed.talk!.messages.at(-1)!.voice!.intent = 'Another decision';
  expect(privateLines(changed)).toEqual([]);
  expect(privateLines(line(initial, { voice: { ...voice, event: 'unrecognized' } }))).toEqual([]);
  expect(privateLines(line(initial, { voice: { ...voice, facts: { games: 'Other thread' } } }))).toEqual([]);
  expect(privateLines(line(initial, { who: coach, voice: { ...request, facts: { ...request.facts, player: 'Different player' } } }))).toEqual([]);
}, 30000);

it('honors a refusal during a first answer before sending anything to the verifier', async () => {
  const sample = vi.fn(async () => { setRefused(); return { text: 'When do I get in?', truncated: false }; });
  vi.stubGlobal('claude', { use: async () => sample });
  const c = privateLines(line(initial))[0]!.context;
  expect(await withVoiceTime(signal => speak(c, signal))).toBeUndefined();
  expect(sample).toHaveBeenCalledTimes(1);
});

it('closes a stuck local writer immediately on career change and never starts a cancelled turn', async () => {
  const career = new AbortController();
  const destroy = vi.fn();
  const prompt = vi.fn(() => { career.abort(); return new Promise(() => {}); });
  vi.stubGlobal('LanguageModel', { availability: async () => 'available', create: async () => ({ prompt, destroy }) });
  const c = privateLines(line(initial))[0]!.context;
  expect(await withVoiceTime(signal => speak(c, signal), career.signal)).toBeUndefined();
  expect(destroy).toHaveBeenCalledTimes(1);
  const run = vi.fn();
  expect(await withVoiceTime(run, career.signal)).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

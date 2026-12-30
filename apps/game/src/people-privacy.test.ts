import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadFromJson, markRead, newLeague, saveToJson, say, type LeagueState, type Message, type RolePromise } from '@hockey/league';
import { privateVoiceKey } from '@hockey/league/src/talk';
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

it('remembers deployment only from one matching settled promise and its own verified message', () => {
  const old = { ...prospect, team: 'NYI', season: '2027-28', date: '2027-10-05', settled: '2027-10-25',
    played: 10, dressed: 3, outcome: 'broken' as const, games: Array.from({ length: 10 }, (_, i) => String(i)) };
  const usage = { openingRunDressed: 3, longestRunDressed: 3, gamesBeforeFirstAppearance: 0, healthyGamesOutSince: 7 };
  const prior = line({ ...initial, start: old.settled, day: 0, season: old.season }, {
    voice: { event: 'promise-broken', facts: { ...usage, games: 10, promised: 6, dressed: 3, playedLast: false,
      lastAppearanceGame: 3, lastAppearanceDate: '2027-10-10', lastAppearanceOpponent: 'Jets', privateNote: 'GM only' },
    intent: 'Ask about sitting' } });
  const returning = line({ ...markRead(prior, who), start: '2029-10-01', season: '2029-30' },
    { voice: { ...voice, facts: { ...voice.facts, previousPromise: 'broken', previousSeason: old.season, previousDressed: 3 } } });
  const talk = returning.talk!;
  const messages = talk.messages;
  const then = messages.find(m => m.voice?.event === 'promise-broken')!;
  const read = (roles: RolePromise[] = [old], thread = messages) => privateLines({ ...returning,
    talk: { ...talk, messages: thread, roles } }, who)[0]!.context;
  expect(read().priorUsage).toEqual(usage);
  expect(read().history.map(h => h.text)).toContain(then.text);
  // Even a fresh key on an imported message cannot prove a round trip.
  const current: RolePromise = { ...prospect, team: 'NYI', season: returning.season, date: returning.start,
    games: old.games, played: 0, dressed: 0 };
  const claimed = messages.map(m => {
    if (m.voice?.event !== 'promise-made') return m;
    const changed = { ...m, voice: { ...m.voice, facts: { ...m.voice.facts,
      returnedSincePromise: true, tradeReason: 'Private negotiation', otherGM: 'Another team' } } };
    changed.k = privateVoiceKey(returning, changed);
    return changed;
  });
  expect(claimed).not.toEqual(messages);
  expect(read([old, current], claimed)).toEqual(read());
  const disputed = read([{ ...old, silent: [0, 6, 4, 0, 0] }]);
  expect(disputed.history).toEqual([]);
  expect(disputed.priorUsage).toBeUndefined();
  expect(disputed.silentKept).toBeUndefined();
  expect(disputed.facts.previousPromise).toBe('broken');
  expect(JSON.stringify(read())).not.toContain('GM only');
  expect(read([]).priorUsage).toBeUndefined();
  expect(read([old, old]).priorUsage).toBeUndefined();
  expect(read([{ ...old, games: Array(10).fill('duplicate') }]).priorUsage).toBeUndefined();
  const contradictory = { ...then, voice: { ...then.voice!, facts: { ...then.voice!.facts, longestRunDressed: 2 } } };
  contradictory.k = privateVoiceKey(returning, contradictory);
  expect(read([old], messages.map(m => m === then ? contradictory : m)).priorUsage).toBeUndefined();
  for (const change of [{ team: 'BOS' }, { name: 'Different Rookie' }, { settled: '2027-10-26' }, { dressed: 2 }]) {
    expect(read([{ ...old, ...change }]).priorUsage).toBeUndefined();
  }
  for (const change of [{ k: 'stale' }, { off: true }, { interviewCheck: true }, { who: coach }] as const) {
    expect(read([old], messages.map(m => m === then ? { ...m, ...change } : m)).priorUsage).toBeUndefined();
  }
  expect(read([old], messages.filter(m => m !== then)).priorUsage).toBeUndefined();
});

it('keeps a disputed return out of the next reply without erasing the saved exchange', () => {
  const start = { ...initial, season: '2029-30', start: '2029-10-01', day: 0 };
  const prior = line(ask(start, 'Can I count on you?'), { ai: 'You traded for me again.', voice: {
    ...voice, facts: { ...voice.facts, previousSeason: '2027-28', previousPromise: 'kept', previousDressed: 6,
      returnedSincePromise: true },
  } });
  const result = line({ ...markRead(prior, who), day: 25 }, { voice: {
    event: 'promise-broken', intent: 'Ask why', facts: { games: 10, promised: 6, dressed: 5 },
  } });
  const restored = loadFromJson(saveToJson(result));
  expect(restored.talk!.messages.some(m => m.ai === 'You traded for me again.')).toBe(true);
  expect(privateLines(restored, who)[0]!.context.history).toEqual([]);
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

it('limits a pregame coach to the requested player’s dated appearance on both voice calls', async () => {
  const st = { ...initial, season: '2028-29', start: '2028-10-07', day: 7 };
  const sheet = { lastShiftDate: '2028-10-11', lastShiftOpponent: 'the Colorado Avalanche', lastShiftTOI: '9:07',
    lastShiftShots: 2, lastShiftGoals: 0, lastShiftAssists: 1, lastShiftGiveaways: 0, lastShiftTakeaways: 0 };
  const bench = { ...request.facts, opponent: 'the Utah Mammoth', gameDate: '2028-10-16', priorBenchExperience: 'GM overrode a refusal' };
  const read = (fields: Record<string, string | number>) => {
    const saved = line(ask(st, 'Could we try Rookie there?', coach), { who: coach,
      voice: { ...request, facts: { ...bench, ...fields, lastShiftScout: 'Hidden', lastShiftRating: 98 } } });
    return privateLines(loadFromJson(saveToJson(saved)), coach);
  };
  const current = read(sheet)[0]!.context;
  expect(current.facts).toEqual({ ...bench, ...sheet });
  expect(read({})[0]!.context.facts).toEqual(bench);
  expect(read({ ...sheet, lastShiftDate: '2028-10-14' })[0]!.context.facts.lastShiftDate).toBe('2028-10-14');
  for (const invalid of [{ lastShiftTOI: '9:07' }, { ...sheet, lastShiftDate: '2028-10-15' },
    { ...sheet, lastShiftOpponent: 'the New York Islanders' }, { ...sheet, lastShiftOpponent: 'Rival scout report' },
    { ...sheet, lastShiftDate: '2028-10-14', gameDate: '2028-10-14' }, { ...sheet, lastShiftTOI: '65:01' },
    { ...sheet, lastShiftDate: '2027-10-11' }, { ...sheet, lastShiftDate: '2028-09-31' },
    { ...sheet, lastShiftTOI: '9:60' }, { ...sheet, lastShiftGoals: 3 }, { ...sheet, lastShiftAssists: -1 }]) {
    expect(read(invalid)).toEqual([]);
  }
  const text = 'I liked his assist against Colorado. I’m keeping Veteran in.';
  const sample = vi.fn().mockResolvedValueOnce({ text }).mockResolvedValueOnce({ text: 'YES' });
  vi.stubGlobal('claude', { use: async () => sample });
  expect(await withVoiceTime(s => speak(current, s))).toBe(text);
  expect(sample).toHaveBeenCalledTimes(2);
  for (const [prompt] of sample.mock.calls) {
    const payload = JSON.parse(prompt.split('\n').at(-1)!);
    const record = payload.record ?? payload;
    expect(record.facts).toMatchObject(sheet);
    expect(record.facts).not.toHaveProperty('priorBenchExperience');
    expect(prompt).not.toMatch(/GM overrode a refusal|Hidden|lastShiftRating/);
  }
  expect(current.facts).toEqual({ ...bench, ...sheet });
});

it('keeps an October review but drops the approval exchange when the spring trade can no longer be verified', () => {
  const start = { ...initial, season: '2028-29', start: '2028-10-07', day: 0, trade: undefined };
  const ai = 'You traded him before the Utah game. I’ll dress him against Colorado.';
  const opponent = 'the Colorado Avalanche';
  const approval = line(ask(start, 'Can Rookie play against Colorado?', coach), { who: coach, ai,
    voice: { event: 'coachRequest', intent: 'Approve one game', facts: {
      ...request.facts, accepted: true, opponent, gameDate: '2028-10-08',
      priorPlanDate: '2028-02-28', priorPlanGameDate: '2028-03-02', priorPlanMoved: 'player', priorPlanOpponent: 'the Utah Mammoth',
    } } });
  const review = { event: 'coachReview', intent: 'Review the game',
    facts: { player: prospect.name, opponent, play: 'assist', assists: 1 } };
  const result = line({ ...markRead(approval, coach), day: 1 }, { who: coach, voice: review });
  const restored = loadFromJson(saveToJson(result));
  expect(restored.talk!.messages.some(m => m.ai === ai)).toBe(true);
  const current = privateLines(restored, coach)[0]!.context;
  expect(current).toMatchObject({ ...review, date: '2028-10-08' });
  expect(current.history).toEqual([]);
});

it('retains an override but drops both coach replies when their earlier trade can no longer be verified', () => {
  const start = { ...initial, season: '2028-29', start: '2029-01-31', day: 0, trade: undefined };
  const opponent = 'the Colorado Avalanche', gameDate = '2029-02-01';
  const refusal = 'You traded the regular before the Utah game. This time I want Veteran there.';
  const objection = 'You traded the other winger before Utah. Tonight you took the decision away from me.';
  const answer = line(ask(start, 'Give Rookie the spot against Colorado?', coach), { who: coach, ai: refusal,
    voice: { ...request, facts: { ...request.facts, opponent, gameDate,
      priorPlanDate: '2028-06-09', priorPlanGameDate: '2028-06-11', priorPlanMoved: 'incumbent', priorPlanOpponent: 'the Utah Mammoth',
    } } });
  const overridden = line({ ...answer, day: 1 }, { who: coach, ai: objection,
    voice: { event: 'coachOverride', intent: 'Object', facts: { player: prospect.name, incumbent: request.facts.incumbent, opponent } } });
  const later = { ...markRead(overridden, coach), season: '2029-30', start: '2029-09-27', day: 0 };
  const question = 'Would you give Rookie the spot against Anaheim?';
  const facts = { ...request.facts, opponent: 'the Anaheim Ducks', gameDate: '2029-09-28',
    priorOverrideDate: gameDate, priorOverrideOpponent: opponent, priorRefusalDate: start.start };
  const restored = loadFromJson(saveToJson(line(ask(later, question, coach), { who: coach, voice: { ...request, facts } })));
  expect(restored.talk!.messages.map(m => m.ai)).toEqual(expect.arrayContaining([refusal, objection]));
  const current = privateLines(restored, coach)[0]!.context;
  expect(current.facts).toEqual(facts);
  expect(current.history.map(h => h.text)).toEqual([question]);
  // The inbox can evict the earlier question before the postgame reply.
  // Its generated text could still quote the now-unverified trade.
  const orphan = loadFromJson(saveToJson(restored));
  orphan.talk!.messages = orphan.talk!.messages.filter(m => m.ai !== refusal);
  expect(privateLines(orphan, coach)[0]!.context).toEqual(current);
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

it('keeps the opening answer with a follow-up through reload, without leaking the scout check or unrelated topics', () => {
  const earlier = { date: initial.start, focus: 'type' as const, key: 'type.0.5', question: 'What role?', reply: 'Unrelated answer.', subject: 'role' };
  const first = { ...earlier, focus: 'game' as const, key: 'game.0.6', question: 'Where is the outlet?', reply: 'Up the boards.', subject: 'first pass' };
  const next = { ...first, key: first.key + '.next', question: 'If that closes?', reply: 'Inside.', scout: 'Unsent report' };
  const st = line(line({ ...initial, day: 10 }), { who: coach, voice: request });
  st.talk!.interviews = [{ id: prospect.id, team: 'NYI', year: 2027, turns: [earlier, first, next] }];
  const loaded = loadFromJson(saveToJson(st));
  const context = privateLines(loaded, who)[0]!.context;
  expect(context.draftConversation).toEqual({
    opening: { question: first.question, reply: first.reply }, question: next.question, reply: next.reply,
  });
  expect(JSON.stringify(context)).not.toMatch(/Unsent report|Unrelated answer/);
  expect(privateLines(loaded, coach)[0]!.context.draftConversation).toBeUndefined();
}, 30000);

it('lets only the player recall his original goal when a later draft question changed the subject', () => {
  const goal = { date: '2026-07-01', question: 'What are you working on?', reply: 'Shooting with my feet moving.' };
  const first = { ...goal, key: 'game.0.5', focus: 'game' as const, subject: 'private assignment', scout: 'private read' };
  const changed = { date: '2026-11-12', key: 'character.4.2', focus: 'character' as const, subject: 'a mistake',
    question: 'What if you turn it over?', reply: 'I want the next shift.' };
  const record = { id: prospect.id, team: 'NYI', year: 2027, turns: [first, changed] };
  const now = { ...initial, season: '2027-28', start: '2027-10-01', day: 20 };
  for (const event of ['promise-made', 'promise-broken', 'promise-kept']) {
    const facts = { ...voice.facts, ...(event === 'promise-made' ? {} : { dressed: event === 'promise-kept' ? 6 : 4 }) };
    const st = line(line(now, { voice: { ...voice, event, facts } }), { who: coach, voice: request });
    st.talk!.interviews = [record];
    const c = privateLines(st, who)[0]!.context;
    expect(c).toHaveProperty('earlierGoal', goal);
    expect(c.draftConversation).toEqual({ question: changed.question, reply: changed.reply });
    expect(JSON.stringify(c)).not.toMatch(/private assignment|private read/);
    expect(privateLines(st, coach)[0]!.context).not.toHaveProperty('earlierGoal');
  }
  const st = line(now);
  for (const candidate of [
    { ...record, team: 'VAN' }, { ...record, turns: [first] },
    { ...record, turns: [first, { ...first, key: 'game.0.6', reply: 'A different goal.' }, changed] },
    { ...record, turns: [{ ...first, key: 'game.1.5' }, changed] },
    ...['2026-06-30', '2027-02-30', '2027-07-01'].map(date => ({ ...record,
      turns: [{ ...first, date }, { ...changed, date: date > '2027-06-30' ? '2027-07-02' : '2027-05-01' }] })),
  ]) {
    st.talk!.interviews = [candidate];
    expect(privateLines(st, who)[0]!.context).not.toHaveProperty('earlierGoal');
  }
});

it('keeps a later clarification with the rookie’s junior goal after a new topic and reload', () => {
  const goal = { date: initial.start, question: 'What do you want to earn?', reply: 'A spot on the power play.' };
  const followUp = { date: '2026-11-12', question: 'Where would you fit?', reply: 'I’d start at the net, not on the flank.' };
  const first = { ...goal, key: 'game.0.5', focus: 'game' as const, subject: 'junior assignment' };
  const next = { ...first, ...followUp, key: first.key + '.next', scout: 'private scout opinion' };
  const changed = { date: '2026-12-01', key: 'character.12.2', focus: 'character' as const, subject: 'a mistake',
    question: 'What happens after a giveaway?', reply: 'I want the puck back.' };
  const latest = { ...changed, date: '2026-12-03', key: changed.key + '.next',
    question: 'If they break out?', reply: 'I have to take the middle away.' };
  const st = line(line({ ...initial, day: 90 }), { who: coach, voice: request });
  st.talk!.interviews = [{ id: prospect.id, team: 'NYI', year: 2027, turns: [first, next, changed, latest],
    check: { key: next.key, date: next.date, seen: 2, who: 'private scout identity' } }];
  const loaded = loadFromJson(saveToJson(st));
  const player = privateLines(loaded, who)[0]!.context;
  expect(player.earlierGoal).toStrictEqual({ ...goal, followUp });
  expect(player.draftConversation).toEqual({ opening: { question: changed.question, reply: changed.reply },
    question: latest.question, reply: latest.reply });
  expect(player.draftDates).toEqual({ opening: changed.date, reply: latest.date });
  expect(JSON.stringify(player)).not.toMatch(/private scout|junior assignment/);
  const bench = privateLines(loaded, coach)[0]!.context;
  expect(bench.earlierGoal).toBeUndefined();
  expect(bench.draftConversation).toBeUndefined();
  expect(JSON.stringify(bench)).not.toContain(followUp.reply);
}, 30000);

it('does not duplicate the current pair or trust an ambiguous or mismatched junior exchange', () => {
  const first = { date: initial.start, focus: 'game' as const, key: 'game.0.1', subject: 'role',
    question: 'What do you want to earn?', reply: 'Time on the kill.' };
  const next = { ...first, date: '2027-01-02', key: first.key + '.next', question: 'How?', reply: 'Win draws.' };
  const changed = { date: '2027-03-05', focus: 'type' as const, key: 'type.20.7', subject: 'rush',
    question: 'Where do you go?', reply: 'Straight up the middle.' };
  const record = { id: prospect.id, team: 'NYI', year: 2027, turns: [first, next, changed] };
  const st = line({ ...initial, day: 180 });
  const context = () => privateLines(st, who)[0]!.context;
  st.talk!.interviews = [{ ...record, turns: [first, next] }];
  expect(context().draftConversation?.reply).toBe(next.reply);
  expect(context().earlierGoal).toBeUndefined();
  for (const records of [[{ ...record, team: 'VAN' }], [record, { ...record, turns: [first] }]]) {
    st.talk!.interviews = records;
    const c = context();
    expect(c.earlierGoal).toBeUndefined();
    expect(c.draftConversation).toBeUndefined();
    expect(c.draftDates).toBeUndefined();
  }
  for (const invalid of [{ ...next, date: '2027-02-30' }, { ...next, subject: 'unrelated subject' }]) {
    st.talk!.interviews = [{ ...record, turns: [first, invalid, changed] }];
    const c = context();
    expect(c.earlierGoal).toBeUndefined();
    expect(JSON.stringify(c)).not.toContain(next.reply);
  }
});

it('checks runs separately from totals and preserves both sides of a named substitution', async () => {
  const facts = { games: 10, promised: 6, dressed: 3, openingRunDressed: 0, longestRunDressed: 2, healthyGamesOutSince: 3, gamesBeforeFirstAppearance: 2 };
  const st = line(line(initial, { voice: { ...voice, event: 'promise-broken', facts } }), { who: coach, voice: request });
  const player = privateLines(st, who)[0]!.context, bench = privateLines(st, coach)[0]!.context;
  expect(player.facts).toEqual(facts);
  const check = async (c: typeof player, text: string, valid: boolean) => {
    const sample = vi.fn().mockResolvedValueOnce({ text }).mockResolvedValueOnce({ text: 'YES' });
    vi.stubGlobal('claude', { use: async () => sample });
    expect(await withVoiceTime(s => speak(c, s)), text).toBe(valid ? text : undefined);
    expect(sample).toHaveBeenCalledTimes(valid ? 2 : 1);
  };
  await check(player, 'I played two games in a row. What changed?', true);
  await check(player, 'I never got two games in a row.', false);
  await check(player, 'I played three straight.', false);
  await check(player, 'I sat the first three.', false);
  await check(player, 'I played the first three.', false);
  await check(player, 'I sat the last three.', true);
  await check(bench, 'I’ll sit Veteran tonight.', false);
  await check(bench, 'I’ll dress Test Rookie.', false);
  await check(bench, 'I’ll dress Veteran tonight.', true);
});

it('distinguishes a GM override from a coach-approved trial even with a mistaken reviewer', async () => {
  for (const [event, wrong, right] of [
    ['coachOverride', 'I approved that move. Dressing Rookie was my call.', 'I wanted Veteran there. Who sets the line next time?'],
    ['coachReview', 'You overruled me. I declined your request.', 'I gave Rookie the game. The giveaways bother me.'],
  ] as const) {
    const st = line(initial, { who: coach, voice: { event, intent: event === 'coachOverride' ? 'Object' : 'Review the giveaways',
      facts: event === 'coachOverride' ? { player: prospect.name, incumbent: 'Test Veteran' } : { player: prospect.name, giveaways: 2 } } });
    const c = privateLines(st, coach)[0]!.context;
    const sample = vi.fn().mockResolvedValueOnce({ text: wrong }).mockResolvedValueOnce({ text: right }).mockResolvedValueOnce({ text: 'YES' });
    vi.stubGlobal('claude', { use: async () => sample });
    expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
    expect(await withVoiceTime(s => speak(c, s))).toBe(right);
  }
});

it('separates work with a namesake and dates the comparison from the meeting, not the filmed game', () => {
  const facts = { rookie: prospect.name, veteran: 'Same Name', speaker: 'rookie', filmDate: initial.start };
  const meeting = (st: LeagueState, filmSession: string, text: string) => line(st, { text,
    voice: { event: 'filmReview', facts: { ...facts, filmSession }, intent: 'Discuss' } });
  const earlier = meeting(initial, 'other-identity', 'Private words from another meeting');
  const now = meeting({ ...earlier, day: 1 }, 'this-identity', 'My breakout idea');
  const date = now.talk!.messages.at(-1)!.date;
  const followup = line(markRead({ ...now, day: 4 }, who), { voice: {
    event: 'filmFollowup', intent: 'Compare shifts', facts: { ...facts, filmSession: 'this-identity', reviewedOn: date,
      gamesTogetherBefore: 8, attemptsBefore: 30, gamesTogetherSince: 3, attemptsSince: 12 },
  } });
  const c = privateLines(followup, who)[0]!.context;
  expect(c.history.map(m => m.text)).toEqual(['My breakout idea']);
  expect(c.facts).toMatchObject({ reviewedOn: date, attemptsBefore: 30, attemptsSince: 12 });
  expect(JSON.stringify(c)).not.toMatch(/identity|filmSession|another meeting/);
});

it('does not swap the line’s attempts or turn the reserve’s giveaways into shots', async () => {
  for (const [event, stats, wrong, right] of [
    ['coachRequest', { recentFiveOnFiveAttemptsFor: 28, recentFiveOnFiveAttemptsAgainst: 45 },
      'That line has 45 for and 28 against.', 'That line has 28 for and 45 against. I’ll give Rookie a look.'],
    ['coachReview', { iceTime: '7:55', giveaways: 2, shots: 0 },
      'He had two shots in 7:55.', 'He had two giveaways in 7:55.'],
  ] as const) {
    const st = line(initial, { who: coach, voice: { event, intent: 'Discuss the trial',
      facts: { player: prospect.name, ...stats } } });
    const c = privateLines(st, coach)[0]!.context;
    const sample = vi.fn().mockResolvedValueOnce({ text: wrong }).mockResolvedValueOnce({ text: right }).mockResolvedValueOnce({ text: 'YES' });
    vi.stubGlobal('claude', { use: async () => sample });
    expect(await withVoiceTime(s => speak(c, s))).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
    expect(await withVoiceTime(s => speak(c, s))).toBe(right);
  }
});

it('keeps unrelated private conversations out of an inbox preview until that thread opens', () => {
  const older = line(initial, { who: coach, prospect: { id: 'p2027-7', name: 'Other Rookie' },
    voice: { ...request, facts: { ...request.facts, player: 'Other Rookie' } } });
  const decision = line(older, { who: coach, voice: request });
  const st = line(decision, { who: coach, voice: { event: 'coachOverride',
    facts: { player: prospect.name, incumbent: 'Test Veteran' }, intent: 'Disagree with the change' } });
  const previous = older.talk!.messages.at(-1)!.id;
  const first = decision.talk!.messages.at(-1)!.id;
  const last = st.talk!.messages.at(-1)!.id;
  expect(privateLines(st, coach)[0]!.msg).toBe(previous);
  expect(privateLines(st).map(l => l.msg)).toEqual([first]);
  const preview = privateLines(st, undefined, [first]);
  expect(preview.map(l => l.msg)).toEqual([last]);
  expect(JSON.stringify(preview)).not.toContain('Other Rookie');
  expect(privateLines(st, undefined, [first, last])).toEqual([]);
  expect(privateLines(ask(st, 'Let me think.', coach))).toEqual([]);
});

it('defers an unread promise when the inbox previews film with that player', () => {
  const earlier = line(initial);
  const st = line(earlier, { voice: { event: 'filmReview',
    facts: { speaker: 'rookie', rookie: prospect.name, veteran: 'Teammate' }, intent: 'Discuss film' } });
  expect(privateLines(st)[0]!.context.event).toBe('filmReview');
  expect(privateLines(st, who)[0]!.context.event).toBe('promise-made');
  expect(privateLines(st)[0]!.context.history).toEqual([]);
});

it('rewrites private direction without censoring the hockey read itself', async () => {
  const promise = privateLines(line(initial, { voice: {
    event: 'promise-broken', facts: { promised: 6, dressed: 3, games: 10 },
    intent: 'Angry about losing the opportunity. The lost chance to establish his place',
  } }), who)[0]!.context;
  const outputs = ['I’m angry about losing the opportunity. What changed?', 'Why did you stop at three?', 'YES',
    'I’m careful with an unfamiliar GM and may need a moment to reset.', 'I’m working on shooting in stride so the goalie can’t get set.', 'YES'];
  const sample = vi.fn(async (_input: string) => ({ text: outputs.shift()!, truncated: false }));
  vi.stubGlobal('claude', { use: async () => sample });
  expect(await withVoiceTime(s => speak(promise, s))).toBe('Why did you stop at three?');
  expect(await withVoiceTime(s => speak({
    speaker: { name: 'Pat Bell', team: 'Regina', league: 'WHL', position: 'C', shoots: 'left' },
    disposition: { inConversation: 'careful with an unfamiliar GM', underPressure: 'may need a moment to reset', priority: 'earning a bigger assignment' },
    approach: 'shooting in stride', games: [], subject: 'his shot selection', history: [], followUp: false,
    question: 'What are you working on?',
  }, s))).toBe('I’m working on shooting in stride so the goalie can’t get set.');
  expect(sample).toHaveBeenCalledTimes(6);
});

it('keeps only complete, earlier tallies and separates the player’s promise from the coach’s trial', () => {
  const remembered = { previousSeason: '2025-26', previousPromise: 'broken', previousDressed: 3 };
  const trial = { priorTrialPlay: 'block', priorTrialOpponent: 'Sharks', priorTrialDate: initial.start };
  const now = { ...initial, day: 7 };
  const player = (facts: typeof voice.facts & Record<string, string | number | boolean>) =>
    privateLines(line(now, { voice: { ...voice, facts } }), who);
  const bench = (facts: Record<string, string | number | boolean>, st = now) =>
    privateLines(line(st, { who: coach, voice: { ...request, facts: { ...request.facts, ...facts } } }), coach);
  expect(player({ ...voice.facts, ...remembered, ...trial })[0]!.context.facts).toEqual({ ...voice.facts, ...remembered });
  expect(bench({ ...trial, ...remembered })[0]!.context.facts).toEqual({ ...request.facts, ...trial });
  for (const bad of [{ previousDressed: 3.5 }, { previousDressed: 6 }, { previousSeason: '2026-27' },
    { previousSeason: '2025-27' }, { previousSeason: '2022-23' }]) {
    expect(player({ ...voice.facts, ...remembered, ...bad })).toEqual([]);
  }
  for (const bad of [{ priorTrialDate: '2099-03-01' }, { priorTrialDate: '2026-02-30' },
    { priorTrialDate: '2023-03-01' }, { priorTrialPlay: 'assist and contract details' }]) {
    expect(bench({ ...trial, ...bad })).toEqual([]);
  }
  const old = line(initial, { who: coach, text: 'That block against the Sharks mattered.', voice: {
    event: 'coachReview', facts: { player: prospect.name, opponent: 'Sharks', play: 'block' }, intent: 'Review the game' } });
  const current = { ...markRead(old, coach), day: 7 };
  expect(bench(trial, current)[0]!.context.history.map(h => h.text)).toEqual(['That block against the Sharks mattered.']);
  expect(bench({}, current)[0]!.context.history).toEqual([]);
  expect(bench({ ...trial, priorTrialPlay: 'goal' }, current)[0]!.context.history).toEqual([]);
});

it('requires an older commitment and a complete last season before comparing usage', () => {
  const past = { previousPromise: 'broken', previousDressed: 3, previousSeason: '2024-25' };
  const year = { interveningSeason: '2025-26', interveningGP: 84 };
  const read = (extra: Record<string, string | number>) => privateLines(line(initial, {
    voice: { ...voice, facts: { ...voice.facts, ...extra } },
  }), who);
  expect(read({ ...past, ...year, priorOverrideOpponent: 'Sharks' })[0]!.context.facts).toEqual({ ...voice.facts, ...past, ...year });
  for (const bad of [year, { ...past, interveningGP: 84 }, { ...past, interveningSeason: '2025-26' },
    { ...past, ...year, previousSeason: '2025-26' }, { ...past, ...year, interveningSeason: '2026-27' },
    ...[0, 2.5, 85].map(interveningGP => ({ ...year, ...past, interveningGP }))]) expect(read(bad)).toEqual([]);
});

it('keeps an unfinished run private and rejects conflicting seasons even on a matching key', () => {
  const past = { previousPromise: 'broken', previousDressed: 3, previousSeason: '2024-25' };
  const extra = { unfinishedSeason: '2025-26', diagnosis: 'private detail', missedGames: 7 };
  const player = line(initial, { voice: { ...voice, facts: { ...voice.facts, ...past, ...extra } } });
  const saved = loadFromJson(saveToJson(line(player, { who: coach,
    voice: { ...request, facts: { ...request.facts, ...past, ...extra } } })));
  expect(privateLines(saved, who)[0]!.context.facts).toEqual({ ...voice.facts, ...past, unfinishedSeason: '2025-26' });
  expect(privateLines(saved, coach)[0]!.context.facts).toEqual(request.facts);
  const message = saved.talk!.messages.find(m => m.who === who)!;
  const original = message.voice!.facts;
  const invalid: Record<string, string>[] = [{ unfinishedSeason: '2023-24' }, { unfinishedSeason: '2026-27' },
    { unfinishedSeason: '2025-27' }, { previousSeason: '2025-26' }];
  for (const bad of invalid) {
    message.voice!.facts = { ...original, ...bad };
    message.k = privateVoiceKey(saved, message);
    expect(privateLines(saved, who), JSON.stringify(bad)).toEqual([]);
  }
}, 30_000);

it('distinguishes the last completed game from the next one and preserves older usage totals', () => {
  const day = (n: number) => line({ ...initial, day: n }).talk!.messages.at(-1)!.date;
  const offer = { ...voice.facts, gameDate: day(32) };
  const totals = { recentGames: 10, recentDressed: 2 };
  const last = { recentLastDate: day(30), recentLastOpponent: 'Sharks', recentPlayedLast: true };
  const read = (extra: Record<string, string | number | boolean>) => privateLines(line({ ...initial, day: 30 }, {
    voice: { ...voice, facts: { ...offer, ...extra } },
  }), who);
  expect(read(totals)[0]!.context.facts).toEqual({ ...offer, ...totals });
  expect(read({ ...totals, ...last })[0]!.context.facts).toEqual({ ...offer, ...totals, ...last });
  const invalid: Record<string, string | number | boolean>[] = [
    { recentGames: 10 }, { recentDressed: 2 }, { recentGames: 3, recentDressed: 4 },
    { ...totals, recentLastDate: day(29), recentLastOpponent: 'Sharks' },
    { ...totals, recentLastDate: day(29), recentPlayedLast: false },
    { ...totals, recentLastOpponent: 'Sharks', recentPlayedLast: true },
    { ...totals, ...last, recentLastDate: day(31) }, { ...totals, ...last, gameDate: day(30) },
    { ...totals, ...last, recentDressed: 0 },
  ];
  for (const bad of invalid) expect(read(bad), JSON.stringify(bad)).toEqual([]);
});

it('voices a legacy override without a sheet but rejects partial or impossible performance records', async () => {
  const facts = { player: prospect.name, incumbent: request.facts.incumbent, opponent: 'Sharks' };
  const read = (sheet: Record<string, string | number | boolean>) => privateLines(line(initial, { who: coach,
    voice: { event: 'coachOverride', intent: 'Object', facts: { ...facts, ...sheet } } }), coach);
  const legacy = read({})[0]!.context;
  expect(legacy.facts).toEqual(facts);
  const text = 'I wanted Veteran there. Who sets the line next time?';
  const sample = vi.fn().mockResolvedValueOnce({ text }).mockResolvedValueOnce({ text: 'YES' });
  vi.stubGlobal('claude', { use: async () => sample });
  expect(await withVoiceTime(s => speak(legacy, s))).toBe(text);
  const complete = { iceTime: '10:04', shots: 2, goals: 0, assists: 1, giveaways: 1, takeaways: 0 };
  expect(read(complete)[0]!.context.facts).toEqual({ ...facts, ...complete });
  expect(read({ ...complete, incumbentPlayed: true })[0]!.context.facts.incumbentPlayed).toBe(true);
  const invalid: Record<string, string | number | boolean>[] = [
    { shots: 2 }, { iceTime: '10:04' }, { incumbentPlayed: true }, { ...complete, incumbentPlayed: false },
    { ...complete, iceTime: '0:00' }, { ...complete, iceTime: '10:60' }, { ...complete, iceTime: '10:4' },
    { ...complete, goals: 3 }, { ...complete, assists: -1 }, { ...complete, takeaways: 0.5 },
  ];
  for (const bad of invalid) expect(read(bad), JSON.stringify(bad)).toEqual([]);
});

it('uses the same coach’s actual override reply only for the recorded player, night and opponent', () => {
  const night = '2026-04-02';
  const old = line({ ...initial, start: night, day: 0 }, { who: coach, text: 'Who’s choosing the line?', voice: { event: 'coachOverride',
    facts: { player: prospect.name, opponent: 'Sharks' }, intent: 'Object' } });
  const now = { ...markRead(old, coach), start: initial.start, day: 7 };
  const override = { priorOverrideDate: night, priorOverrideOpponent: 'Sharks' };
  const bench = (facts: Record<string, string | number>, st = now) => privateLines(line(st, { who: coach,
    voice: { ...request, facts: { ...request.facts, ...facts } } }), coach);
  const c = bench({ ...override, interveningSeason: '2025-26', interveningGP: 84, previousPromise: 'broken' })[0]!.context;
  expect(c.facts).toEqual({ ...request.facts, ...override });
  expect(c.history.map(h => h.text)).toEqual(['Who’s choosing the line?']);
  expect(bench({})[0]!.context.history).toEqual([]);
  expect(bench({ ...override, priorOverrideOpponent: 'Ducks' })[0]!.context.history).toEqual([]);
  const invalid: Record<string, string>[] = [{ priorOverrideDate: night }, { priorOverrideOpponent: 'Sharks' },
    { ...override, priorOverrideDate: '2030-02-01' }, { ...override, priorOverrideDate: '2026-02-30' },
    { ...override, priorTrialDate: night, priorTrialOpponent: 'Sharks', priorTrialPlay: 'goal' }];
  for (const bad of invalid) expect(bench(bad)).toEqual([]);
});

it('sends coherent dated sheets to the player only and keeps legacy opponent-only messages', () => {
  const end = { ...initial, day: 30 };
  const day = (n: number) => line({ ...initial, day: n }).talk!.messages.at(-1)!.date;
  const facts = { ...voice.facts, dressed: 5, playedLast: false, playedOpener: false,
    openingOpponent: 'Sharks', lastAppearanceOpponent: 'Sharks', healthyGamesOutSince: 1 };
  const dates = { openingDate: day(10), lastAppearanceDate: day(27), lastAppearanceGame: 9 };
  const read = (extra: Record<string, number | string | boolean>) => privateLines(line(end,
    { voice: { ...voice, event: 'promise-broken', facts: { ...facts, ...extra } } }), who);
  expect(read({})[0]!.context.facts).toEqual(facts);
  expect(read({ ...dates, gameDate: day(31), priorRefusalDate: day(10) })[0]!.context.facts).toEqual({ ...facts, ...dates });
  const invalid: Record<string, string | number | boolean>[] = [
    { lastAppearanceGame: 0 }, { lastAppearanceGame: 10 }, { lastAppearanceDate: day(30) },
    { lastAppearanceDate: day(9) }, { lastAppearanceDate: '2026-02-31' }, { openingDate: day(21) },
    { playedLast: true }, { healthyGamesOutSince: 3 }];
  for (const bad of invalid) {
    expect(read({ ...dates, ...bad })).toEqual([]);
  }
  expect(read({ lastAppearanceDate: day(27) })).toEqual([]);
  expect(read({ lastAppearanceGame: 9 })).toEqual([]);
  const bench = (extra: Record<string, string>) => privateLines(line(end, { who: coach,
    voice: { ...request, facts: { ...request.facts, ...extra } } }), coach);
  const ask = { gameDate: day(32), opponent: 'Sharks', priorOverrideDate: day(12),
    priorRefusalDate: day(10), priorOverrideOpponent: 'Ducks' };
  expect(bench({ ...ask, openingDate: day(10) })[0]!.context.facts).toEqual({ ...request.facts, ...ask });
  expect(bench({ ...ask, gameDate: day(29) })).toEqual([]);
  expect(bench({ ...ask, priorRefusalDate: day(13) })).toEqual([]);
});

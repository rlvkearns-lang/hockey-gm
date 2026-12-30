import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, startNextSeason, type LeagueState } from '../src/index';
import { lockKey } from '../src/coach';
import { askCoach, coachOffer } from '../src/coach-request';
import { promiseRole, roleOffer } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { privateVoiceKey } from '../src/talk';
import { TUNING } from '../src/tuning';
import { addDays, dayNumber } from '../src/util';
import { fakeSim, leagueFile } from './helpers';

const who = 'coach:VAN';
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const team = (s: LeagueState) => s.clubs.find(c => c.id === s.userClub)!;
let id: string, spring: LeagueState, refused: LeagueState, fall: LeagueState;
const ask = (s: LeagueState) => askCoach(s, id, coachOffer(s, id)!.key);
const facts = (s: LeagueState) => ask(s).talk!.messages.at(-1)!.voice!.facts;

function reserve(s: LeagueState, overall: number) {
  const t = team(s);
  t.scratches = [id];
  const promised = promiseRole(s, id, roleOffer(s, id)!.key);
  t.scratches = [];
  t.players = t.players.map(p => p.position === 'G' || p.position.endsWith('D') ? p : { ...p, overall: p.id === id ? overall : 78 });
  return promised;
}

function playSpring(overrule: boolean) {
  let s = reload(refused);
  if (overrule) {
    team(s).lineControl = 'shared';
    team(s).locks = { [lockKey('forwards', 3, 1)]: id };
  }
  s = simUntil(s, fakeSim(), { date: '2028-03-05' });
  expect(s.talk!.roles![0]!.dressed).toBe(overrule ? 1 : 0);
  team(s).locks = {};
  for (let i = 1; i < 10; i++) s = simUntil(s, fakeSim(), 'nextUserGame');
  s.offseason = { season: s.season, next: '2028-29', champion: 'VAN', finalist: 'NYI',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  return reserve(reload(startNextSeason(s)), 77);
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const met = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const t = team(draft);
  const kid = arrive({ ...p, picked: [1, 5], club: t.id }, t, '2027-28', draft.seed);
  const players = [kid, ...t.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
    ...t.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 12)];
  const clubs = leagueFile().clubs.map(c => c.id === t.id ? { ...c, players } : c);
  const schedule = Array.from({ length: 10 }, (_, i) => ({
    id: 'march-' + i, date: addDays('2028-03-04', 2 * i), home: 'VAN', away: 'NYI',
  }));
  schedule.unshift({ id: 'other', date: '2028-03-02', home: 'OTT', away: 'BUF' });
  const s = newLeague({ ...leagueFile(), clubs, season: '2027-28', schedule }, 'VAN', 7, { growth: true });
  spring = reserve({ ...s, talk: met.talk }, 55);
  refused = ask(spring);
  expect(refused.talk!.roles![0]!.coach?.accepted).toBe(false);
  expect(refused.talk!.messages.at(-1)!.date).toBe('2028-03-02');
  fall = playSpring(true);
});

it('keeps the off-day decision separate from the game, including after the override and reload', () => {
  const refusal = reload(refused).talk!.messages.at(-1)!;
  expect(refusal).toMatchObject({ who, date: '2028-03-02', voice: { event: 'coachRequest',
    facts: { gameDate: '2028-03-04', opponent: 'the New York Islanders', accepted: false } } });
  expect(history().refusal.voice).toEqual(refusal.voice);
  expect(JSON.stringify(refusal.voice)).not.toMatch(/coachOverride|promise|interview|goals|assists|giveaways|iceTime/i);
  expect(refused.talk!.messages.filter(m => m.who === 'player:' + id)).toEqual(spring.talk!.messages);
});

it('dates an approval before puck drop and keeps later performance out of it', () => {
  const today = simUntil(reload(spring), fakeSim(), { date: '2028-03-04' });
  team(today).players.find(p => p.id === id)!.overall = 77;
  const approved = ask(today);
  const decision = approved.talk!.messages.at(-1)!;
  expect(decision).toMatchObject({ date: '2028-03-04', voice: { event: 'coachRequest',
    facts: { gameDate: '2028-03-04', accepted: true } } });
  const sim = fakeSim();
  const later = reload(simUntil(approved, setup => {
    const box = sim(setup);
    box.skaters.find(q => q.id === id)!.goals = 1;
    return box;
  }, 'nextUserGame'));
  expect(later.talk!.messages.at(-1)!.voice?.facts.play).toBe('goal');
  expect(later.talk!.messages.find(m => m.id === decision.id)!.voice).toEqual(decision.voice);
  expect(decision.voice!.facts).not.toHaveProperty('play');
});

it('omits a disputed or past game date without changing the bench decision', () => {
  const game = spring.schedule.find(g => g.id === 'march-0')!;
  for (const state of [
    { ...spring, day: game.day + 1 },
    { ...spring, schedule: [...spring.schedule, { ...game }] },
    { ...spring, schedule: [...spring.schedule, { ...game, id: 'earlier', day: 1, date: '2028-03-03' }] },
    { ...spring, schedule: spring.schedule.map(g => g === game ? { ...g, date: '2028-03-06' } : g) },
  ]) {
    const decision = facts(state);
    expect(decision.accepted).toBe(false);
    expect(decision).not.toHaveProperty('gameDate');
  }
});

it('recalls who put this rookie in against the Islanders, without changing the next decision or exposing player talks', () => {
  const next = reload(ask(fall));
  const voice = next.talk!.messages.at(-1)!.voice!;
  const without = ask({ ...fall, talk: { ...fall.talk!, messages: [] } });
  expect(voice.event).toBe('coachRequest');
  expect(voice.facts).toEqual({ ...without.talk!.messages.at(-1)!.voice!.facts,
    priorBenchExperience: 'GM overrode a refusal', priorRefusalDate: '2028-03-02',
    priorOverrideDate: '2028-03-04', priorOverrideOpponent: 'the New York Islanders' });
  expect(voice.facts.accepted).toBe(true);
  expect(JSON.stringify(voice)).not.toMatch(/promise|interview|weight|priorTrial/i);
  expect(next.talk!.roles).toEqual(without.talk!.roles);
  expect(next.talk!.memory).toEqual(without.talk!.memory);
});

function noRecall(s: LeagueState) {
  expect(Object.keys(facts(s)).filter(k => k.startsWith('priorOverride') || k.startsWith('priorTrial') || k === 'priorRefusalDate')).toEqual([]);
}

it('leaves a respected refusal alone and forgets the override after the existing half-life', () => {
  const skipped = playSpring(false);
  noRecall(skipped);
  expect(facts(skipped)).not.toHaveProperty('priorBenchExperience');
  const last = dayNumber('2028-03-04') + TUNING.talk.fade.halfDays - dayNumber(fall.start);
  expect(facts({ ...fall, day: last }).priorOverrideDate).toBe('2028-03-04');
  expect(facts({ ...fall, day: last - 2 }).priorRefusalDate).toBe('2028-03-02');
  expect(facts({ ...fall, day: last })).not.toHaveProperty('priorRefusalDate');
  const h = history();
  h.refusal.voice!.facts.gameDate = '2028-03-06';
  h.refusal.k = privateVoiceKey(h.state, h.refusal);
  noRecall({ ...h.state, day: last });
  noRecall({ ...fall, day: last + 1 });
});

function history() {
  const talk = structuredClone(fall.talk!);
  const refusal = talk.messages.find(m => m.voice?.event === 'coachRequest')!;
  const override = talk.messages.find(m => m.voice?.event === 'coachOverride')!;
  const memo = talk.memory[who]!.find(m => m.what === 'overruled')!;
  return { state: { ...fall, talk }, talk, refusal, override, memo, role: talk.roles![0]! };
}

it('retains a legacy override without assigning a date to the refusal', () => {
  const h = history();
  delete h.refusal.voice!.facts.gameDate;
  h.refusal.k = privateVoiceKey(h.state, h.refusal);
  const recalled = facts(reload(h.state));
  expect(recalled.priorOverrideDate).toBe('2028-03-04');
  expect(recalled).not.toHaveProperty('priorRefusalDate');
});

it('requires one consistent refusal, override, consumed fixture and coach memory for the same player', () => {
  const changes: ((h: ReturnType<typeof history>) => void)[] = [
    h => { h.role.team = 'NYI'; },
    h => { h.role.id = 'p2027-999'; },
    h => { h.role.coach!.accepted = true; },
    h => { h.role.coach!.game = 'unknown'; },
    h => { h.role.coach!.game = h.role.games[9]!; },
    h => { h.role.dressed = 0; },
    h => { h.role.outcome = 'kept'; },
    h => { h.role.settled = '2028-03-03'; },
    h => { h.talk.roles!.push({ ...h.role }); },
    h => { h.talk.messages = h.talk.messages.filter(m => m !== h.refusal); },
    h => { h.refusal.voice!.facts.accepted = true; },
    h => { h.refusal.voice!.facts.gameDate = '2028-03-06'; },
    h => { h.refusal.date = '2028-03-05'; },
    h => { h.refusal.who = 'coach:NYI'; },
    h => { h.refusal.prospect!.id = 'p2027-999'; },
    h => { h.refusal.voice!.facts.incumbent = 'Someone else'; },
    h => { h.override.voice!.facts.opponent = 'the Toronto Maple Leafs'; },
    h => { h.override.voice!.facts.player = 'Someone else'; },
    h => { h.override.voice!.facts.play = 'goal'; },
    h => { h.override.who = 'coach:NYI'; },
    h => { h.override.from = 'me'; },
    h => { h.override.voice!.event = 'coachReview'; },
    h => { h.talk.messages.push({ ...h.override, id: h.talk.next++ }); },
    h => { delete h.talk.memory[who]; },
    h => { h.memo.weight = 0.3; },
    h => { h.memo.about = 'p2027-999'; },
    h => { h.memo.date = '2028-03-05'; },
    h => { h.talk.memory[who]!.push({ ...h.memo, what: 'trial' }); },
  ];
  for (const change of changes) {
    const h = history();
    change(h);
    for (const m of [h.refusal, h.override]) m.k = privateVoiceKey(h.state, m);
    noRecall(h.state);
  }
  for (const key of ['refusal', 'override'] as const) {
    const h = history();
    delete h[key].k;
    noRecall(h.state);
  }
});

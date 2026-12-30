import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, moodOf, newLeague, saveToJson, simUntil, type LeaguePlayer, type LeagueState } from '../src/index';
import { askCoach, coachOffer, coachRoster } from '../src/coach-request';
import { carryRoles, promiseRole, roleMood, roleOffer, roleStatus, settleRoles, type RolePromise } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { fakeSim, leagueFile } from './helpers';

const id = 'p2027-12';
let start: LeagueState, agreed: LeagueState, ten: LeagueState;
let current: RolePromise, kept: RolePromise, broken: RolePromise;
let reserve: LeaguePlayer;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const withRoles = (s: LeagueState, ...roles: RolePromise[]) => ({ ...s, talk: { ...s.talk!, roles } });
const offer = (s: LeagueState) => promiseRole(s, id, roleOffer(s, id)!.key);

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'NYI', 7, { growth: true, talk: true });
  const prospect = draft.prospects!.find(p => p.id === id)!;
  const { talk } = interviewTurn(draft, id, interviewView(draft, prospect).choices[0]!.key);
  const league = newLeague({ ...leagueFile(), season: '2029-30', schedule: null }, 'NYI', 7);
  const team = league.clubs.find(c => c.id === league.userClub)!;
  const player = arrive({ ...prospect, picked: [1, 5], club: team.id }, team, league.season, league.seed);
  const other = draft.prospects!.find(p => p.id !== id && p.position === player.position && p.club === null)!;
  reserve = arrive({ ...other, picked: [1, 6], club: team.id }, team, league.season, league.seed);
  start = { ...league, talk, clubs: league.clubs.map(c => c === team
    ? { ...team, players: [...team.players, player], scratches: [id] } : c) };
  agreed = offer(start);
  current = agreed.talk!.roles![0]!;
  kept = { ...current, season: '2028-29', date: '2028-10-10', settled: '2028-11-01', outcome: 'kept', played: 10, dressed: 6 };
  broken = { ...current, season: '2027-28', date: '2027-10-10', settled: '2027-11-01', outcome: 'broken', played: 10, dressed: 0 };
  // Use the same ten healthy scratches to settle each fork, with no previous messages needed.
  ten = start;
  for (let i = 0; i < 10; i++) ten = simUntil(ten, fakeSim(), 'nextUserGame');
}, 60_000);

it('a later kept promise counts even when the older miss is last in the save', () => {
  const returning = reload(withRoles(start, kept, broken));
  expect(roleMood(returning, id)).toBe(1);
  const again = offer(returning);
  expect(again.talk!.messages.at(-1)!.voice!.facts).toMatchObject({
    previousPromise: 'kept', previousDressed: 6, previousSeason: kept.season,
  });
  const settle = (s: LeagueState) => settleRoles({ ...ten, talk: s.talk });
  expect(settle(again).talk!.memory).toEqual(settle(offer(withRoles(start, broken, kept))).talk!.memory);
  expect(carryRoles(withRoles(start, kept, broken, current), 2030).at(-1)?.previousPromise).toBe('kept');
});

it('a different player or conflicting verdicts cannot earn credit or trigger a second disappointment', () => {
  const conflict = { ...kept, outcome: 'broken' as const, dressed: 0 };
  for (const roles of [[{ ...kept, name: 'Another skater' }], [kept, conflict], [conflict, kept]]) {
    const returning = reload(withRoles(start, ...roles));
    expect(moodOf(returning, id)).toBe(moodOf(start, id));
    const again = offer(returning);
    expect(again.talk!.roles!.at(-1)).not.toHaveProperty('previousPromise');
    expect(again.talk!.messages.at(-1)!.voice).toEqual(agreed.talk!.messages.at(-1)!.voice);
    expect(settleRoles({ ...ten, talk: again.talk }).talk!.memory).toEqual(settleRoles({ ...ten, talk: agreed.talk }).talk!.memory);
    expect(carryRoles(withRoles(start, ...roles, current), 2030).at(-1)).not.toHaveProperty('previousPromise');
  }
});

it('retains a settled snapshot when reconstructing old history and ignores a deal or another team’s verdict', () => {
  const snapshot = { ...current, previousPromise: 'broken' as const };
  expect(carryRoles(withRoles(start, kept, snapshot), 2030).at(-1)).toEqual(snapshot);
  const returning = withRoles(start, broken, { ...kept, team: 'SEA' }, { ...kept, outcome: 'traded', played: 2, dressed: 1 });
  expect(offer(returning).talk!.roles!.at(-1)?.previousPromise).toBe('broken');
});

it('an older row cannot hide a live offer and let the GM make the same promise twice', () => {
  const returning = reload(withRoles(agreed, current, kept));
  expect(roleOffer(returning, id)).toBeUndefined();
  expect(promiseRole(returning, id, roleOffer(start, id)!.key)).toBe(returning);
  expect(roleStatus(returning, id)).toBe(roleStatus(agreed, id));
});

it.each(['duplicate', 'wrong name'])('leaves a %s pending record intact without charging a player', reason => {
  const roles = reason === 'duplicate' ? [current, current] : [{ ...current, name: 'Another skater' }];
  expect(roleOffer(withRoles(start, ...roles), id)).toBeUndefined();
  const before = reload(withRoles(ten, ...roles));
  const after = settleRoles(before);
  expect(after.talk!.memory).toEqual(ten.talk!.memory);
  expect(after.talk!.messages).toEqual(ten.talk!.messages);
  expect(after.talk!.roles).toEqual(roles);
});

it('a dated offer can finish the tally by ID without giving either name new words or blame', () => {
  const disputed = { ...current, name: 'Another skater' };
  const before = reload({ ...ten, talk: withRoles(agreed, disputed).talk });
  const after = reload(settleRoles(before));
  expect(after.talk!.roles![0]).toMatchObject({ id, played: 10, dressed: 0, outcome: 'broken' });
  expect(after.talk!.messages).toEqual(before.talk!.messages);
  expect(after.talk!.memory).toEqual(before.talk!.memory);
  expect(moodOf(after, id)).toBe(moodOf(ten, id));
});

it('a transfer leaves the GM a record of the run without blaming the skater or asking him back', () => {
  const player = agreed.clubs.find(c => c.id === agreed.userClub)!.players.find(p => p.id === id)!;
  const departed = reload(settleRoles({ ...agreed, clubs: agreed.clubs.map(c =>
    c.id === 'SEA' ? { ...c, players: [...c.players, player] }
      : c.id === agreed.userClub ? { ...c, players: c.players.filter(p => p.id !== id), scratches: [] } : c) }));
  expect(roleStatus(departed, id)).toBe('Traded · 0 GP');
  expect(roleStatus(withRoles(departed, { ...departed.talk!.roles![0]!, name: 'Another skater' }), id)).toBeUndefined();
  expect(roleOffer(departed, id)).toBeUndefined();
  expect(coachOffer(departed, id)).toBeUndefined();
  expect(departed.talk!.memory).toEqual(agreed.talk!.memory);
  expect(departed.talk!.messages).toEqual(agreed.talk!.messages);
});

it('only an unambiguous request moves the returning reserve into the next game', () => {
  // Release the scratch with the rookie just behind the other skaters.
  const bench = { ...agreed, clubs: agreed.clubs.map(c => c.id === agreed.userClub
    ? { ...c, scratches: [], players: c.players.map(p => p.position === 'G' ? p : { ...p, overall: p.id === id ? 77 : 78 }) }
    : c) };
  const key = coachOffer(bench, id)!.key;
  const approved = reload(askCoach(bench, id, key));
  const trial = approved.talk!.roles![0]!;
  expect(trial.coach?.accepted).toBe(true);
  const dressed = (st: LeagueState) => {
    const result = simUntil(st, fakeSim(), 'nextUserGame').results[current.games[0]!]!;
    if (result.trimmed) throw Error('missing game sheet');
    return result.result.skaters.some(p => p.id === id);
  };
  expect(dressed(bench)).toBe(false);
  expect(dressed(approved)).toBe(true);
  for (const invalid of [[current, current], [{ ...current, name: 'Another skater' }]]) {
    const pending = withRoles(bench, ...invalid);
    expect(coachOffer(pending, id)).toBeUndefined();
    expect(askCoach(pending, id, key)).toBe(pending);
    const stale = reload(withRoles(approved, ...invalid.map(r => ({ ...r, coach: trial.coach }))));
    const team = stale.clubs.find(c => c.id === stale.userClub)!;
    expect(coachRoster(stale, team)).toBe(team);
    expect(dressed(stale)).toBe(false);
  }

  // A legitimate trial reserves the spot. A stale approval must neither
  // lock it nor displace a valid request later in the restored list.
  const two = { ...bench, clubs: bench.clubs.map(c => c.id === bench.userClub
    ? { ...c, players: [...c.players, { ...reserve, overall: 76 }] } : c) };
  const other = { ...trial, id: reserve.id, name: reserve.name };
  expect(coachOffer(withRoles(two, other, current), id)).toBeUndefined();
  for (const invalid of [[other, other], [{ ...other, name: 'Another skater' }]]) {
    const restored = reload(withRoles(two, ...invalid, current));
    expect(coachOffer(restored, id)?.key).toBe(key);
    expect(dressed(askCoach(restored, id, key))).toBe(true);
  }
});

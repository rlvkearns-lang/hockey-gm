import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { promiseRole, roleMood, roleOffer, settleRoles, type RolePromise } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { privateVoiceKey } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

let first: RolePromise, springStart: LeagueState, next: LeagueState, offered: LeagueState, finished: LeagueState;
const agree = (st: LeagueState, id: string) => promiseRole(st, id, roleOffer(st, id)!.key);
const offerWith = (...roles: RolePromise[]) => agree({ ...next, talk: { ...next.talk!, roles } }, first.id);
const facts = (st: LeagueState) => st.talk!.messages.at(-1)!.voice!.facts;

function play(st: LeagueState, count: number, dress: number) {
  const id = st.talk!.roles!.at(-1)!.id;
  for (let i = 0; i < count; i++) {
    const clubs = st.clubs.map(c => c.id === st.userClub ? { ...c, scratches: i < dress ? [] : [id] } : c);
    st = simUntil({ ...st, clubs }, fakeSim(), 'nextUserGame');
  }
  return st;
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  const { talk } = interviewTurn(draft, p.id, interviewView(draft, p).choices[0]!.key);
  function season(season: string): LeagueState {
    const st = newLeague({ ...leagueFile(), season, schedule: null }, 'VAN', 7);
    const team = st.clubs.find(c => c.id === st.userClub)!;
    const kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, season, st.seed);
    const players = [kid, ...team.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
      ...team.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 11)];
    return { ...st, talk, clubs: st.clubs.map(c => c === team ? { ...team, players, scratches: [kid.id] } : c) };
  }
  const debut = play(agree(season('2027-28'), p.id), 10, 3);
  first = debut.talk!.roles![0]!;
  springStart = season('2029-30');
  next = season('2030-31');
  offered = offerWith(first);
  finished = play(loadFromJson(saveToJson(offered)), 10, 0);
}, 60_000);

it('recalls the actual three games even without the previous thread and distinguishes a scratch from an appearance', () => {
  const prior = { previousSeason: '2027-28', previousDressed: 3, previousPromise: 'broken' };
  expect(facts(offered)).toMatchObject(prior);
  expect(facts(offered)).not.toHaveProperty('playedOpener');
  expect(facts(offered)).not.toHaveProperty('openingOpponent');
  const openingOpponent = facts(offered).opponent;
  expect(facts(finished)).toMatchObject({ ...prior, openingOpponent, playedOpener: false, dressed: 0 });
  const dressed = play(offered, 10, 1);
  expect(facts(dressed)).toMatchObject({ ...prior, openingOpponent, playedOpener: true, dressed: 1, playedLast: false });
  expect(dressed.talk!.roles!.at(-1)).not.toHaveProperty('previousDressed');
});

it('uses the most recent completed trial with this player here and shares no bench details', () => {
  const kept: RolePromise = { ...first, season: '2028-29', date: '2028-10-01', settled: '2028-11-01',
    dressed: 6, outcome: 'kept', coach: { game: first.games[0]!, out: 'another skater', accepted: true } };
  const made = offerWith(first, kept, { ...first, season: '2029-30', outcome: 'traded' });
  expect(facts(made)).toMatchObject({ previousSeason: '2028-29', previousDressed: 6, previousPromise: 'kept' });
  expect(JSON.stringify(facts(made))).not.toContain('another skater');
  expect(facts(offerWith(kept, { ...first, dressed: 8, outcome: 'kept' }))).toMatchObject({ previousDressed: 6 });
});

function interrupted(): RolePromise {
  return { ...first, season: '2029-30', date: '2030-03-21', settled: '2030-04-14',
    outcome: 'excused', played: 7, dressed: 5, coach: { game: first.games[0]!, out: 'another skater', accepted: true } };
}

it('keeps credit for a short spring without manufacturing a ten-game history on reload', () => {
  const spring: RolePromise = { ...interrupted(), outcome: 'kept', dressed: 6 };
  const returning = loadFromJson(saveToJson(offerWith(first, spring)));
  for (const state of [returning, play(returning, 10, 0)]) {
    expect(facts(state).previousPromise).toBe('kept');
    expect(facts(state)).not.toHaveProperty('previousDressed');
    expect(facts(state)).not.toHaveProperty('previousSeason');
    expect(facts(state)).not.toHaveProperty('unfinishedSeason');
  }
}, 30_000);

it('settles the last ten on available nights and carries only earned credit into a fresh thread', () => {
  const { id, name, team } = first;
  const ten = springStart.schedule.filter(g => g.home === team || g.away === team).sort((a, b) => a.day - b.day).slice(-10);
  const start = simUntil(springStart, fakeSim(), { date: ten[0]!.date });
  const offered = agree(start, id);
  expect(offered.talk!.roles!.at(-1)!.games).toEqual(ten.map(g => g.id));
  function run(promise: boolean, dress: number) {
    let st = promise ? offered : start;
    for (let i = 0; i < 7; i++) {
      const clubs = st.clubs.map(c => c.id === team ? { ...c, scratches: i < 7 - dress ? [id] : [] } : c);
      st = simUntil({ ...st, clubs }, fakeSim(), 'nextUserGame');
    }
    // The same controlled absence begins after the seventh game in every fork.
    // Let the medical system record the missed date and the game settle the role.
    const seventh = ten[6]!;
    const health = { latest: { [id]: 0 }, reserves: {}, cases: [{
      id, name, team, season: st.season, game: seventh.id, day: seventh.day, period: 1, elapsed: 24,
      other: 'rival', kind: 'block', region: 'Upper body', diagnosis: 'Bruise', cleared: ten[9]!.day + 1, missed: [],
    }] } satisfies NonNullable<LeagueState['health']>;
    const end = simUntil({ ...st, health }, fakeSim(), 'nextUserGame');
    expect(end.health!.cases[0]!.missed).toEqual([ten[7]!.id]);
    const saved = loadFromJson(saveToJson(end));
    const role = saved.talk!.roles?.at(-1);
    if (promise) expect(role).toMatchObject({ played: 7, dressed: dress, outcome: dress === 6 ? 'kept' : 'excused' });
    else expect(role).toBeUndefined();
    const fresh = role ? offerWith(role) : offerWith();
    return facts(loadFromJson(saveToJson(fresh)));
  }
  const skipped = run(false, 6);
  expect(run(true, 6)).toEqual({ ...skipped, previousPromise: 'kept' });
  expect(run(true, 5)).toEqual({ ...skipped, unfinishedSeason: '2029-30' });
}, 60_000);

it('remembers the unfinished spring without calling it a miss or sharing why it ended', () => {
  const spring = interrupted();
  const made = offerWith(spring), skipped = offerWith();
  const settle = (st: LeagueState) => play(loadFromJson(saveToJson(st)), 10, 0);
  expect(roleMood(made, first.id)).toBe(0);
  expect(made.talk!.roles!.at(-1)).not.toHaveProperty('previousPromise');
  for (const [returning, control] of [[made, skipped], [settle(made), settle(skipped)]] as const) {
    expect(facts(returning)).toEqual({ ...facts(control), unfinishedSeason: '2029-30' });
    expect(returning.talk!.memory).toEqual(control.talk!.memory);
    expect(roleMood(returning, first.id)).toBe(roleMood(control, first.id));
  }
}, 30_000);

it('keeps an earlier completed promise distinct from last spring’s unfinished one', () => {
  const made = offerWith(first, interrupted());
  expect(facts(made)).toEqual({ ...facts(offered), unfinishedSeason: '2029-30' });
  expect(facts(play(made, 10, 0))).toEqual({ ...facts(finished), unfinishedSeason: '2029-30' });
}, 30_000);

it('omits the unfinished season when the player, timing or available games cannot be established', () => {
  const spring = interrupted();
  for (const roles of [
    [spring, spring], [{ ...spring, team: 'SEA' }], [{ ...spring, name: 'Someone else' }], [{ ...spring, id: 'p2027-999' }],
    [{ ...spring, season: '2028-29', date: '2029-03-21', settled: '2029-04-14' }], [{ ...spring, season: '2029-31' }],
    [{ ...spring, date: '2030-02-30' }], [{ ...spring, settled: '2030-04-31' }], [{ ...spring, settled: undefined }],
    [{ ...spring, settled: '2030-03-20' }], [{ ...spring, settled: '2030-07-01' }], [{ ...spring, outcome: 'traded' }],
    [{ ...spring, played: 10 }], [{ ...spring, played: 4 }], [{ ...spring, played: 7.5 }], [{ ...spring, dressed: 6 }],
    [{ ...spring, games: [...spring.games.slice(1), spring.games[1]!] }],
  ] satisfies RolePromise[][]) {
    expect(facts(offerWith(...roles)), JSON.stringify(roles)).not.toHaveProperty('unfinishedSeason');
  }
});

it('withholds the old numbers for ambiguous, stale, incomplete or contradictory records', () => {
  for (const roles of [
    [first, first], [{ ...first, name: 'Someone else' }], [{ ...first, team: 'SEA' }], [{ ...first, id: 'p2027-999' }],
    [{ ...first, season: '2026-27', date: '2026-10-10', settled: '2026-11-01' }],
    [{ ...first, season: '2031-32', date: '2031-10-10', settled: '2031-11-01' }],
    [{ ...first, outcome: 'excused' }], [{ ...first, outcome: 'traded' }], [{ ...first, played: 9 }],
    [{ ...first, settled: undefined }], [{ ...first, settled: '2031-11-01' }], [{ ...first, settled: '2028-02-30' }],
    [{ ...first, dressed: 6 }], [{ ...first, dressed: 2.5 }], [{ ...first, outcome: 'kept' }],
    [{ ...first, games: [...first.games.slice(1), first.games[1]!] }],
  ] satisfies RolePromise[][]) {
    const known = facts(offerWith(...roles));
    expect(known).not.toHaveProperty('previousSeason');
    expect(known).not.toHaveProperty('previousDressed');
  }
});

it('requires one matching reply and game sheet, with no medical deferral of the opener', () => {
  const talk = offered.talk!, role = talk.roles!.at(-1)!;
  const reply = talk.messages.at(-1)!;
  const changed = { ...reply, voice: { ...reply.voice!, facts: { ...facts(offered), opponent: 'Different opponent' } } };
  changed.k = privateVoiceKey(offered, changed);
  const game = role.games[0]!;
  const box = finished.results[game]!;
  const replay = (changes: Partial<LeagueState>) => settleRoles({ ...finished, talk, ...changes });
  const missed = replay({ health: { latest: { [role.id]: 0 }, reserves: {}, cases: [{
    id: role.id, name: role.name, team: role.team, season: role.season, game: 'earlier',
    day: -1, period: 1, elapsed: 24, other: 'rival', kind: 'block', region: 'Upper body',
    diagnosis: 'Bruise', cleared: 4, missed: [game],
  }] } });
  expect(missed.talk!.roles!.at(-1)!.games[0]).not.toBe(game);
  for (const result of [
    replay({ talk: { ...talk, messages: [] } }),
    replay({ talk: { ...talk, messages: [...talk.messages, reply] } }),
    replay({ talk: { ...talk, messages: [changed] } }),
    replay({ talk: { ...talk, messages: [{ ...reply, k: 'stale' }] } }),
    replay({ results: { ...finished.results, [game]: { ...box, id: 'different' } } }),
    replay({ schedule: [...finished.schedule, { ...finished.schedule.find(g => g.id === game)! }] }),
    play(missed, 1, 0),
  ]) {
    expect(facts(result)).toMatchObject({ games: 10, dressed: 0, previousDressed: 3 });
    expect(facts(result)).not.toHaveProperty('openingOpponent');
    expect(facts(result)).not.toHaveProperty('playedOpener');
  }
});

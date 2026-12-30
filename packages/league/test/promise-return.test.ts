import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { promiseRole, returnedSincePromise, roleOffer, type RolePromise } from '../src/role-promise';
import { arrive } from '../src/rookies';
import type { TradeRecord, TradeState } from '../src/types';
import { addDays } from '../src/util';
import { fakeSim, leagueFile } from './helpers';

const id = 'p2027-6';
let base: LeagueState, prior: RolePromise, away: TradeRecord, back: TradeRecord;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const facts = (s: LeagueState) => s.talk!.messages.at(-1)!.voice!.facts;
const offer = (s: LeagueState) => promiseRole(s, id, roleOffer(s, id)!.key);
const moved = (done: TradeRecord[], got = base.trade!.got): LeagueState =>
  ({ ...base, trade: { ...base.trade!, done, got } });
function play(st: LeagueState, games: number) {
  for (let i = 0; i < games; i++) st = simUntil(st, fakeSim(), 'nextUserGame');
  return st;
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'NYI', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.id === id)!;
  const { talk } = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const s = newLeague({ ...leagueFile(), season: '2028-29', schedule: null }, 'NYI', 7);
  const team = s.clubs.find(c => c.id === s.userClub)!;
  const rookie = arrive({ ...p, picked: [1, 5], club: team.id }, team, s.season, s.seed);
  const clubs = s.clubs.map(c => c === team ? { ...team, players: [...team.players, rookie], scratches: [id] } : c);
  const schedule = s.schedule.filter(g => g.home === team.id || g.away === team.id);
  prior = { id, name: p.name, team: s.userClub, season: '2027-28', date: '2027-10-07', settled: '2027-10-29',
    played: 10, dressed: 6, outcome: 'kept', games: schedule.slice(0, 10).map(g => g.id) };
  // The Islanders initiated both transactions. The player is on opposite sides of the two deals.
  const asset = { kind: 'player' as const, id, text: p.name };
  away = { id: 1, from: s.userClub, to: 'SEA', day: 30, stamp: 30, step: 'season', date: '2027-11-06',
    season: prior.season, gives: [asset], gets: [] };
  const day = schedule[2]!.day;
  back = { id: 2, from: s.userClub, to: 'SEA', day, stamp: day, step: 'season', date: addDays(s.start, day),
    season: s.season, gets: [asset], gives: [] };
  const trade: TradeState = { done: [away, back], got: { [id]: { day, from: 'SEA', season: s.season } },
    next: 3, refused: { day: -1, keys: [] }, picks: [], block: [], offers: [] };
  base = { ...play({ ...s, clubs, schedule, talk: { ...talk!, roles: [prior] } }, 5), trade };
}, 30_000);

it('recalls the trip back on offer and settlement without assigning a motive or sharing another team', () => {
  const offered = reload(offer(base));
  const settled = reload(play(offered, 10));
  for (const s of [offered, settled]) {
    expect(facts(s)).toMatchObject({ previousPromise: 'kept', previousDressed: 6, returnedSincePromise: true });
    expect(JSON.stringify(facts(s))).not.toContain('SEA');
  }
  expect(facts(settled)).toMatchObject({ dressed: 0 });
  const noDeparture = play(offer(moved([back])), 10);
  expect(facts(noDeparture)).not.toHaveProperty('returnedSincePromise');
  expect(noDeparture.talk!.memory).toEqual(settled.talk!.memory);
  expect(noDeparture.news).toEqual(settled.news);
  const skip = offer({ ...base, talk: { ...base.talk!, roles: [] } });
  expect(facts(skip)).not.toHaveProperty('returnedSincePromise');
});

it('keeps a trade after four games separate from a broken or completed promise', () => {
  const interrupted = { ...prior, played: 4, dressed: 0, settled: away.date, outcome: 'traded' as const };
  const resume = (done: TradeRecord[], roles = [interrupted]) =>
    offer(reload({ ...moved(done), talk: { ...base.talk!, roles } }));
  const next = reload(resume([away, back]));
  const verdict = reload(play(next, 10));
  for (const s of [next, verdict]) {
    expect(facts(s).unfinishedSeason).toBe(prior.season);
    expect(facts(s)).not.toHaveProperty('previousPromise');
    expect(facts(s)).not.toHaveProperty('returnedSincePromise');
  }
  expect(verdict.talk!.memory).toEqual(play(resume([away, back], []), 10).talk!.memory);
  for (const s of [resume([away]), resume([back]), resume([away, back], [interrupted, interrupted]),
    resume([away, back], [{ ...interrupted, settled: addDays(away.date, -1) }])]) {
    expect(facts(s)).not.toHaveProperty('unfinishedSeason');
  }
});

it('accepts an archived departure or its exact duplicate, regardless of ordering', () => {
  const archived = (done: TradeRecord[], move: TradeRecord) => offer({ ...moved(done), history: [{
    season: prior.season, champion: 'EDM', finalist: 'NYI', clubs: [], scorers: [], retired: [],
    moves: { trades: [move], signings: [] },
  }] });
  expect(facts(archived([back], away)).returnedSincePromise).toBe(true);
  expect(facts(archived([back, away], away)).returnedSincePromise).toBe(true);
  expect(facts(archived([back, away], { ...away, to: 'BOS' }))).not.toHaveProperty('returnedSincePromise');
});

it('checks a historical offer as of that day even if a newer transaction replaced the marker', () => {
  const offered = offer(base);
  const later = { ...away, season: '2029-30', date: '2029-11-06', id: 3 };
  const yearThree = reload({ ...offered, season: later.season, start: '2029-10-07', day: 31,
    trade: { ...offered.trade!, done: [away, back, later], got: {} } });
  const [old, current] = yearThree.talk!.roles!;
  expect(returnedSincePromise(yearThree, old!, current!)).toBe(true);
  const lateReturn = { ...back, date: addDays(current!.date, 1), day: base.day + 1, stamp: base.day + 1 };
  const changed = { ...yearThree, trade: { ...yearThree.trade!, done: [away, lateReturn, later] } };
  expect(returnedSincePromise(changed, old!, current!)).toBe(false);
  const impossible = { ...away, season: back.season, date: base.start, day: 0, stamp: 0 };
  expect(facts(offer(moved([impossible, back])))).not.toHaveProperty('returnedSincePromise');
});

it('does not infer a return from a marker, an ambiguous deal, a different player or a future trade', () => {
  const player = away.gives[0]!;
  for (const done of [
    [], [away], [back], [away, away, back], [away, back, back],
    [{ ...away, date: prior.settled! }, back], [{ ...away, to: 'BOS' }, back],
    [{ ...away, gives: [{ ...player, text: 'Another player' }] }, back],
    [{ ...away, gives: [{ ...player, kind: 'prospect' as const }] }, back],
    [{ ...away, gives: [{ ...player, id: 'p2027-7' }] }, back],
    [away, { ...back, gets: [], gives: [player] }], [away, { ...back, gives: [player] }],
    [away, { ...back, date: addDays(base.start, base.day + 1) }], [away, { ...back, stamp: back.day + 1 }],
  ]) expect(facts(offer(moved(done)))).not.toHaveProperty('returnedSincePromise');
  const wrong = moved([away, back], { [id]: { day: back.day, from: 'BOS', season: base.season } });
  expect(facts(offer(wrong))).not.toHaveProperty('returnedSincePromise');
});

it('does not use team games from before the return to manufacture a fresh opportunity in an old save', () => {
  const legacy = moved([away, back], {});
  const loose = { ...legacy, clubs: legacy.clubs.map(c => c.id === legacy.userClub ? { ...c, scratches: [] } : c) };
  expect(roleOffer(loose, id)).toBeUndefined();
  expect(facts(offer(legacy))).not.toHaveProperty('recentGames');
  const late = offer(play(legacy, 1));
  expect(facts(late)).toMatchObject({ recentGames: 3, recentDressed: 0 });
  expect(facts(late)).not.toHaveProperty('returnedSincePromise');
});

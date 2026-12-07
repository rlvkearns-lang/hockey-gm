/** Awards when the season closes (awards.ts): hand-made finished states, then a played season. */
import { beforeAll, describe, expect, it } from 'vitest';
import { TUNING, closeSeason, newLeague, simUntil, saveToJson, loadFromJson, type LeagueState, type CareersFile, type SkaterSums, type GoalieSums } from '../src/index';
import { seasonAwards } from '../src/awards';
import { withCareers } from '../src/careers';
import { fakeSim, leagueFile } from './helpers';

const sk = (club: string, o: Partial<SkaterSums> = {}): SkaterSums => ({
  club, gp: 80, g: 10, a: 10, pm: 0, pim: 10, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 100, hits: 50, blk: 40, fow: 0, fol: 0, gv: 10, tk: 20,
  toi: 80 * 1000, toiPp: 0, toiSh: 0, ...o,
});
const gl = (club: string, o: Partial<GoalieSums> = {}): GoalieSums => ({ club, gp: 40, gs: 40, w: 20, l: 15, otl: 5, ga: 100, sa: 1200, sv: 1100, so: 2, toi: 40 * 3600, ...o });
type P = { id: string; position: string; age?: number; club: string };

/** A finished state: teams A..D, `players` on their rosters, the books handed in. A and B lead the regular season; A beat B in the final. */
function made(players: P[], reg: { skaters?: Record<string, SkaterSums>; goalies?: Record<string, GoalieSums> }, po: { skaters?: Record<string, SkaterSums>; goalies?: Record<string, GoalieSums> } = {}, extra: Partial<LeagueState> = {}): LeagueState {
  const ids = ['A', 'B', 'C', 'D'];
  const rec = (w: number, ga: number) => ({ gp: 84, w, l: 84 - w, otl: 0, rw: w, row: w, gf: 250, ga, homeW: 0, homeL: 0, homeOtl: 0, awayW: 0, awayL: 0, awayOtl: 0, last: '' });
  return {
    version: 3, season: '2026-27', seed: 1, userClub: 'A', day: 0, start: '2026-10-07',
    clubs: ids.map((id) => ({ id, name: id, conference: 'E', division: 'X', colour: '#000', players: players.filter((p) => p.club === id).map((p) => ({ id: p.id, name: `N${p.id}`, position: p.position, age: p.age ?? 25, overall: 70 })), cap: {}, lines: null, units: null, tactics: null, goalie: null, scratches: [] })),
    schedule: [], results: {}, phase: 'done',
    playoffs: { format: 'nhl', round: 4, rounds: 4, order: ['A', 'B', 'C'], champion: 'A', series: [{ id: 's', round: 4, conference: null, high: 'A', low: 'B', highSeed: '1', lowSeed: '2', winsHigh: 4, winsLow: 2, games: [], winner: 'A' }] },
    news: [], records: { A: rec(60, 220), B: rec(55, 200), C: rec(40, 260), D: rec(20, 300) },
    stats: { regular: { skaters: reg.skaters ?? {}, goalies: reg.goalies ?? {} }, playoffs: { skaters: po.skaters ?? {}, goalies: po.goalies ?? {} } },
    growth: true, dev: {}, shown: {}, trend: null, offseason: null, gamesBefore: {}, history: [], capLimits: { upper: 0, lower: 0 },
    ...extra,
  } as unknown as LeagueState;
}

describe('Art Ross and Richard', () => {
  it('break point ties by goals, then fewer games; Richard by goals then fewer games', () => {
    const st = made(
      ['1', '2', '3', '4'].map((id) => ({ id, position: 'C', club: 'A' })),
      { skaters: { '1': sk('A', { g: 30, a: 50 }), '2': sk('A', { g: 40, a: 40 }), '3': sk('A', { g: 40, a: 40, gp: 79 }), '4': sk('A', { g: 20, a: 60 }) } },
    );
    const a = seasonAwards(st).awards;
    expect(a.artRoss.map((x) => x.id)).toEqual(['3', '2', '1']);
    expect(a.artRoss[0]!.line).toBe('40-40-80');
    expect(a.richard.map((x) => x.id)).toEqual(['3', '2', '1']);
  });
});

describe('Hart', () => {
  const ps: P[] = [{ id: '1', position: 'C', club: 'A' }, { id: '2', position: 'C', club: 'D' }];
  it('leans to a team that made the playoffs: two close men flip', () => {
    const close = { '1': sk('A', { g: 40, a: 60 }), '2': sk('D', { g: 40, a: 62 }) };
    expect(seasonAwards(made(ps, { skaters: close })).awards.hart[0]!.id).toBe('1');
    const open = { '1': sk('A', { g: 40, a: 60 }), '2': sk('D', { g: 40, a: 62 }) };
    const st = made(ps, { skaters: open });
    st.playoffs!.order = ['A', 'B', 'C', 'D'];
    expect(seasonAwards(st).awards.hart[0]!.id).toBe('2');
    st.playoffs!.order = ['D', 'B', 'C'];
    expect(seasonAwards(st).awards.hart[0]!.id).toBe('2');
  });
  it('a goalie with a huge GSAA wins it', () => {
    const st = made([...ps, { id: '9', position: 'G', club: 'A' }], { skaters: { '1': sk('A', { g: 30, a: 50 }) }, goalies: { '9': gl('A', { gp: 60, w: 45, sa: 1800, sv: 1730, ga: 70 }), '8': gl('B', { sa: 1000, sv: 900, ga: 100 }) } });
    const h = seasonAwards(st).awards.hart;
    expect(h[0]!.id).toBe('9');
    expect(h[0]!.line).toBe('45 W, .961');
  });
});

describe('Calder', () => {
  const book = { '1': sk('A', { g: 20, a: 30 }), '2': sk('A', { g: 20, a: 30 }), '3': sk('A', { g: 20, a: 30 }), '4': sk('A', { g: 5, a: 5 }) };
  it('a 27-year-old first-year man is not a rookie, nor is a man with 26 games before', () => {
    const ps: P[] = [{ id: '1', position: 'C', age: 27, club: 'A' }, { id: '2', position: 'C', age: 22, club: 'A' }, { id: '3', position: 'C', age: 22, club: 'A' }, { id: '4', position: 'C', age: 19, club: 'A' }];
    const st = made(ps, { skaters: book }, {}, { gamesBefore: { '1': 0, '2': 26, '3': 25, '4': 0 }, careerBase: { '3': [25, 1, 1] } });
    const c = seasonAwards(st).awards.calder;
    expect(c.map((x) => x.id)).toEqual(['3', '4']);
  });
  it('reads careerBase when he has an entry, gamesBefore otherwise', () => {
    const ps: P[] = [{ id: '2', position: 'C', age: 22, club: 'A' }, { id: '3', position: 'C', age: 22, club: 'A' }];
    const st = made(ps, { skaters: { '2': book['2']!, '3': book['3']! } }, {}, { gamesBefore: { '2': 90, '3': 0 }, careerBase: { '2': [10, 0, 0], '3': [60, 0, 0] } });
    expect(seasonAwards(st).awards.calder.map((x) => x.id)).toEqual(['2']);
  });
});

describe('Calder in an old save past its first season', () => {
  it('a man with 80 sim games behind him is no rookie; a man signed last summer is', () => {
    const real = { through: '2025-26', players: { '2': { r: [[2025, 'A', 10, 1, 1, 0, 0, 5, 600]], p: [] } } } as unknown as CareersFile;
    const ps = [{ id: '2', position: 'C', age: 22, club: 'A' }, { id: '3', position: 'C', age: 22, club: 'A' }];
    const book = { '2': sk('A', { g: 20, a: 30 }), '3': sk('A', { g: 20, a: 30 }) };
    const st0 = made(ps, { skaters: book }, {}, { gamesBefore: { '2': 90, '3': 0 } });
    st0.clubs[0]!.players.find((p) => p.id === '2')!.real = { gp: 10 } as never;
    const st = withCareers(st0, real);
    const r = seasonAwards(st);
    expect(r.awards.calder.map((x) => x.id)).toEqual(['3']);
    expect(r.allRookie.map((x) => x.id)).toEqual(['3']);
  });
});

describe('Calder: forward against defenceman', () => {
  const ps: P[] = [{ id: '1', position: 'C', age: 20, club: 'A' }, { id: '2', position: 'LD', age: 20, club: 'A' }];
  const run = (dPoints: number) => seasonAwards(made(ps, { skaters: { '1': sk('A', { g: 10, a: 40 }), '2': sk('A', { g: 10, a: dPoints - 10 }) } }, {}, { gamesBefore: { '1': 0, '2': 0 } })).awards.calder[0]!.id;
  it('a defenceman 9 points behind loses (the 1.15 decides; 1.3 would give him the award)', () => { expect(run(41)).toBe('1'); });
  it('a defenceman well ahead wins', () => { expect(run(48)).toBe('2'); });
});

describe('Conn Smythe', () => {
  it('never leaves the finalists, and the champion gets the lean', () => {
    const ps: P[] = [{ id: '1', position: 'C', club: 'A' }, { id: '2', position: 'C', club: 'B' }, { id: '3', position: 'C', club: 'C' }];
    const po = { '1': sk('A', { g: 5, a: 10 }), '2': sk('B', { g: 6, a: 10 }), '3': sk('C', { g: 20, a: 30 }) };
    const a = seasonAwards(made(ps, { skaters: {} }, { skaters: po })).awards.smythe;
    expect(a.map((x) => x.id)).toEqual(['1', '2']);
  });
});

describe('Jennings', () => {
  it('lists the team with fewest goals against and its goalies with 25+ games', () => {
    const ps: P[] = [{ id: '7', position: 'G', club: 'B' }, { id: '8', position: 'G', club: 'B' }, { id: '9', position: 'G', club: 'A' }];
    const a = seasonAwards(made(ps, { goalies: { '7': gl('B', { gp: 40 }), '8': gl('B', { gp: 30 }), '9': gl('A', { gp: 60 }) } })).awards.jennings;
    expect(a.map((x) => x.id)).toEqual(['7', '8']);
  });
});

describe('empty classes and determinism', () => {
  it('an empty class gives an empty list', () => {
    const y = seasonAwards(made([], {}));
    for (const k of Object.keys(y.awards) as (keyof typeof y.awards)[]) expect(y.awards[k]).toEqual([]);
    expect(y.presidents).toBe('A');
    expect(y.allRookie).toEqual([]);
  });
  it('twice gives the same year', () => {
    const st = made([{ id: '1', position: 'C', club: 'A' }], { skaters: { '1': sk('A') } });
    expect(seasonAwards(st)).toEqual(seasonAwards(st));
  });
  it('needs a finished season', () => {
    const st = made([], {}); st.phase = 'regular';
    expect(() => seasonAwards(st)).toThrow();
  });
});

describe('a played season', () => {
  let done: LeagueState;
  beforeAll(() => {
    done = simUntil(newLeague(leagueFile(), 'TOR', 1, { growth: true }), fakeSim(), 'end');
  }, 120000);
  it('closes with every list filled and each all-star team in position order', () => {
    const c = closeSeason(done);
    const y = c.offseason!.awards!;
    expect(c.awards).toEqual([y]);
    expect(y.season).toBe(done.season);
    for (const k of Object.keys(y.awards) as (keyof typeof y.awards)[]) expect(y.awards[k].length, k).toBeGreaterThan(0);
    for (const t of [y.allStar.first, y.allStar.second]) expect(t.map((p) => p.position === 'LD' || p.position === 'RD' ? 'D' : p.position)).toEqual(['C', 'LW', 'RW', 'D', 'D', 'G']);
    expect(y.allRookie.length).toBeLessThanOrEqual(6);
  });
  it('a save without awards closes and gets its first year', () => {
    const old = JSON.parse(saveToJson(done)) as Record<string, unknown>;
    delete old.awards;
    const c = closeSeason(loadFromJson(JSON.stringify(old)));
    expect(c.awards!.length).toBe(1);
  });
  it('tuning holds the weights', () => { expect(TUNING.awards.hart.lean).toBeGreaterThan(0); });
});

describe('isRookie', () => {
  it('is the Calder rule: under maxAge and maxGames or fewer before, careerBase first, gamesBefore otherwise', async () => {
    const { isRookie } = await import('../src/index');
    const st = made([], {}, {}, { gamesBefore: { a: 25, b: 26, c: 90 }, careerBase: { c: [10, 0, 0] } });
    expect(isRookie(st, { id: 'a', age: 22 })).toBe(true);
    expect(isRookie(st, { id: 'b', age: 22 })).toBe(false);
    expect(isRookie(st, { id: 'c', age: 22 })).toBe(true);
    expect(isRookie(st, { id: 'a', age: TUNING.awards.calder.maxAge })).toBe(false);
    expect(isRookie(st, { id: 'zz', age: 19 })).toBe(true);
  });
});

/** The seasons table of a player's page: real lines, the part-season, the save's lines, this season, then the Career row. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import { newLeague, type CareersFile, type LeagueFile, type LeagueState } from '@hockey/league';
import { careerRows } from './career-rows';
import { playerCard, playerView } from './views-club';
import { offseasonView } from './views-growth';

const FILE = leagueJson as unknown as LeagueFile;
const REAL = careersJson as unknown as CareersFile;
const all = FILE.clubs.flatMap((c) => c.players);
const st0 = (): LeagueState => newLeague(FILE, 'VAN', 1, { growth: true, careers: REAL });
const book = (id: string) => REAL.players[id]!;
const sum = (lines: (number | string)[][], i: number) => lines.reduce((a, l) => a + (l[i] as number), 0);
const bad = (rows: { label: string; team: string; cells: string[] }[]) => rows.some((r) => [r.label, r.team, ...r.cells].some((c) => /undefined|NaN|null/.test(c)));

describe('careerRows', () => {
  it('a veteran skater: first row his first real season, Career GP the sum of the lines', () => {
    const p = all.find((x) => x.position !== 'G' && REAL.players[x.id] !== undefined && book(x.id).r.length >= 8)!;
    const t = careerRows(st0(), REAL, p.id);
    const first = book(p.id).r[0]!;
    expect(t.columns).toEqual(['Season', 'Team', 'GP', 'G', 'A', 'P', '+/-', 'PIM', 'S', 'TOI/GP']);
    expect(t.regular[0]!.label).toBe(`${first[0]}-${String((first[0] + 1) % 100).padStart(2, '0')}`);
    expect(t.regular[0]!.kind).toBe('real');
    const total = t.regular[t.regular.length - 1]!;
    expect(total.kind).toBe('total');
    expect(total.label).toBe('Career');
    expect(Number(total.cells[0])).toBe(sum(book(p.id).r, 2));
    expect(Number(total.cells[3])).toBe(sum(book(p.id).r, 3) + sum(book(p.id).r, 4));
    expect(bad(t.regular) || bad(t.playoffs)).toBe(false);
  });

  it('a goalie: goalie columns, save percentage and goals-against average', () => {
    const p = all.find((x) => x.position === 'G' && REAL.players[x.id] !== undefined && book(x.id).r.length >= 4)!;
    const t = careerRows(st0(), REAL, p.id);
    expect(t.columns).toEqual(['Season', 'Team', 'GP', 'W', 'L', 'OTL', 'SV%', 'GAA', 'SO']);
    const total = t.regular[t.regular.length - 1]!;
    expect(Number(total.cells[1])).toBe(sum(book(p.id).r, 3));
    expect(total.cells[4]).toMatch(/^\.\d{3}$/);
    expect(total.cells[5]).toMatch(/^\d\.\d\d$/);
    expect(bad(t.regular)).toBe(false);
  });

  it('a rookie the game made, in his second season: sim lines only, no real rows', () => {
    const st = st0();
    const id = 'rookie-1';
    const withSim: LeagueState = { ...st, careers: { [id]: { r: [[2026, 'VAN', 70, 10, 20, 3, 12, 100, 70 * 1000]], p: [[2026, 'VAN', 5, 1, 1, 0, 0, 10, 5 * 1000]] } } };
    const clubs = withSim.clubs.map((c, i) => (i === 0 ? { ...c, players: [{ ...c.players[0]!, id, position: 'C' as const, realSeasons: undefined, real: null }, ...c.players.slice(1)] } : c));
    const t = careerRows({ ...withSim, clubs }, REAL, id);
    expect(t.regular.map((r) => r.kind)).toEqual(['sim', 'total']);
    expect(t.regular.some((r) => r.kind === 'real' || r.kind === 'part')).toBe(false);
    expect(t.regular[0]!.label).toBe('2026-27');
    expect(t.regular[0]!.team).toBe('VAN');
    expect(t.playoffs.map((r) => r.kind)).toEqual(['sim', 'total']);
    expect(bad(t.regular) || bad(t.playoffs)).toBe(false);
  });

  it('a man with no playoffs: the playoffs table holds only what there is', () => {
    const p = all.find((x) => x.position !== 'G' && REAL.players[x.id] !== undefined && book(x.id).p.length === 0 && book(x.id).r.length > 0)!;
    const t = careerRows(st0(), REAL, p.id);
    expect(t.playoffs).toEqual([]);
    expect(t.regular.length).toBeGreaterThan(0);
  });

  it('a traded real season shows a row for each team in the order he played for them, then the season as TOT; the Career row counts it once', () => {
    const p = all.find((x) => REAL.players[x.id] !== undefined && book(x.id).r.some((l) => l[1].includes(',')) && REAL.splits?.[x.id] !== undefined)!;
    const t = careerRows(st0(), REAL, p.id);
    const traded = book(p.id).r.find((l) => l[1].includes(','))!;
    const parts = REAL.splits![p.id]!.filter((l) => l[0] === traded[0]);
    const label = `${traded[0]}-${String((traded[0] + 1) % 100).padStart(2, '0')}`;
    const mine = t.regular.filter((r) => r.label === label);
    expect(mine.map((r) => [r.team, r.kind])).toEqual([...parts.map((l) => [l[1], 'split']), ['TOT', 'real']]);
    expect(mine.map((r) => Number(r.cells[0]))).toEqual([...parts.map((l) => l[2]), traded[2]]);
    expect(parts.reduce((a, l) => a + l[2], 0)).toBe(traded[2]);
    expect(Number(t.regular.at(-1)!.cells[0])).toBe(sum(book(p.id).r, 2));
    expect(bad(t.regular)).toBe(false);
  });

  it('Hronek: 2022-23 reads DET 60 games, VAN 4, TOT 64', () => {
    const t = careerRows(st0(), REAL, '8479425');
    expect(t.regular.filter((r) => r.label === '2022-23').map((r) => [r.team, r.cells[0]])).toEqual([['DET', '60'], ['VAN', '4'], ['TOT', '64']]);
  });

  it("a season a trade split: a row for each team, then the season's row as TOT; the Career row counts the season once", () => {
    const st = st0();
    const id = 'traded-1';
    const clubs = st.clubs.map((c, i) => (i === 0 ? { ...c, players: [{ ...c.players[0]!, id, position: 'C' as const, realSeasons: undefined, real: null }, ...c.players.slice(1)] } : c));
    const past: LeagueState = {
      ...st, clubs,
      careers: { [id]: { r: [[2025, 'VAN', 80, 20, 30, 5, 10, 150, 80 * 1100], [2026, 'VAN,TOR', 82, 25, 35, 4, 12, 170, 82 * 1100]], p: [] } },
      careerSplits: { [id]: [[2026, 'VAN', 40, 10, 15, 2, 6, 80, 40 * 1100], [2026, 'TOR', 42, 15, 20, 2, 6, 90, 42 * 1100]] },
    };
    const t = careerRows(past, REAL, id);
    expect(t.regular.map((r) => [r.label, r.team, r.kind])).toEqual([
      ['2025-26', 'VAN', 'sim'], ['2026-27', 'VAN', 'split'], ['2026-27', 'TOR', 'split'], ['2026-27', 'TOT', 'sim'], ['Career', '', 'total'],
    ]);
    expect(t.regular.map((r) => r.cells[0])).toEqual(['80', '40', '42', '82', '162']);
    expect(t.regular[2]!.cells[3]).toBe('35');
    expect(bad(t.regular)).toBe(false);
    // This season split by a trade: his rows with each team come from the books' parts.
    const sums = { club: 'TOR', teams: ['VAN'], gp: 30, g: 8, a: 9, pm: 1, pim: 4, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 60, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 30 * 1000, toiPp: 0, toiSh: 0,
      parts: [{ club: 'VAN', gp: 20, g: 5, a: 6, pm: 1, pim: 2, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 40, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 20 * 1000, toiPp: 0, toiSh: 0 }] };
    const now: LeagueState = { ...st, clubs, stats: { ...st.stats, regular: { ...st.stats.regular, skaters: { ...st.stats.regular.skaters, [id]: sums } } } };
    const n = careerRows(now, REAL, id);
    expect(n.regular.map((r) => [r.label, r.team, r.kind, r.cells[0]])).toEqual([
      ['This season', 'VAN', 'split', '20'], ['This season', 'TOR', 'split', '10'], ['This season', 'TOT', 'now', '30'], ['Career', '', 'total', '30'],
    ]);
  });

  it('an old save without careers: real rows and the part-season, this season from the books', () => {
    const st = st0();
    const { careers: _c, careerBase: _b, alumni: _a, ...old } = st as LeagueState & { careers?: unknown };
    const p = all.find((x) => x.position !== 'G' && x.realSeasons?.some((s) => s.through !== undefined) && REAL.players[x.id] !== undefined)!;
    const t = careerRows(old as LeagueState, REAL, p.id);
    expect(t.regular.some((r) => r.kind === 'part')).toBe(true);
    const part = t.regular.find((r) => r.kind === 'part')!;
    expect(part.label).toMatch(/^2026-27 \(real, to /);
    const total = t.regular[t.regular.length - 1]!;
    expect(Number(total.cells[0])).toBe(sum(book(p.id).r, 2));
    expect(bad(t.regular)).toBe(false);
    const none = careerRows(old as LeagueState, undefined, p.id);
    expect(none.regular.some((r) => r.kind === 'real')).toBe(false);
    expect(bad(none.regular)).toBe(false);
  });

  it('the page view carries the table and the retired old man has one too', () => {
    const st = st0();
    const p = all.find((x) => x.position !== 'G' && REAL.players[x.id] !== undefined)!;
    const v = playerView(st, p.id, REAL);
    expect(v.career.regular.length).toBeGreaterThan(0);
    const gone: LeagueState = { ...st, alumni: { [p.id]: { name: p.name, position: p.position, nhlId: p.nhlId, club: 'VAN', last: '2026-27' } }, clubs: st.clubs.map((c) => ({ ...c, players: c.players.filter((q) => q.id !== p.id) })) };
    const r = playerView(gone, p.id, REAL);
    expect(r.retired).toBe(true);
    expect(r.name).toBe(p.name);
    expect(r.career.regular[r.career.regular.length - 1]!.kind).toBe('total');
    expect(() => playerView(gone, 'nobody', REAL)).toThrow();
  });
});

describe('the off-season retired list', () => {
  it('carries each man\'s career and falls back to the last season without it', () => {
    const st = st0();
    const dress = (id: string, p: number, career?: boolean) => ({ id, name: id, club: 'VAN', age: 38, position: 'C', overall: 70, last: { gp: 10, g: 1, a: 1, p: 2 }, ...(career ? { career: { gp: 900, g: 300, a: p - 300, p } } : {}) });
    const o = { season: '2026-27', next: '2027-28', champion: 'VAN', finalist: 'TOR', retired: [dress('x', 800, true), dress('y', 900, true), dress('z', 0)], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
    const v = offseasonView({ ...st, offseason: o as unknown as LeagueState['offseason'], phase: 'done' } as LeagueState);
    expect(v.retired.find((r) => r.id === 'y')!.career).toEqual({ gp: 900, g: 300, a: 600, p: 900 });
    expect(v.retired.find((r) => r.id === 'z')!.career).toBeUndefined();
  });
});

describe('the off-season released list', () => {
  const dress = (id: string) => ({ id, name: `Man ${id}`, club: 'VAN', age: 27, position: 'C', overall: 66.4, last: { gp: 10, g: 1, a: 1, p: 2 }, career: { gp: 90, g: 10, a: 20, p: 30 } });
  const base = { season: '2026-27', next: '2027-28', champion: 'VAN', finalist: 'TOR', retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  it('lists the men released, as the retired list does, mine marked', () => {
    const st = st0();
    const o = { ...base, released: [dress('x'), { ...dress('y'), club: 'TOR' }] };
    const v = offseasonView({ ...st, offseason: o as unknown as LeagueState['offseason'], phase: 'done' } as LeagueState);
    expect(v.released!.map((r) => [r.id, r.name, r.club, r.mine, r.overall])).toEqual([['x', 'Man x', 'VAN', true, 66], ['y', 'Man y', 'TOR', false, 66]]);
    expect(v.released![0]!.career).toEqual({ gp: 90, g: 10, a: 20, p: 30 });
  });
  it('has no `released` when nobody was', () => {
    const st = st0();
    for (const o of [base, { ...base, released: [] }]) {
      const v = offseasonView({ ...st, offseason: o as unknown as LeagueState['offseason'], phase: 'done' } as LeagueState);
      expect(v).not.toHaveProperty('released');
    }
  });
});

describe('a released man\'s page and card', () => {
  const gone = (left?: 'released'): LeagueState => {
    const st = st0();
    const p = all.find((x) => x.position !== 'G' && REAL.players[x.id] !== undefined)!;
    return { ...st, alumni: { [p.id]: { name: p.name, position: p.position, nhlId: p.nhlId, club: 'VAN', last: '2026-27', ...(left === undefined ? {} : { left }) } }, clubs: st.clubs.map((c) => ({ ...c, players: c.players.filter((q) => q.id !== p.id) })) } as LeagueState;
  };
  const id = all.find((x) => x.position !== 'G' && REAL.players[x.id] !== undefined)!.id;
  it('the page view and the card say released for a released man and neither for a retired one', () => {
    expect(playerView(gone('released'), id, REAL)).toMatchObject({ retired: true, released: true });
    expect(playerCard(gone('released'), id)).toMatchObject({ retired: true, released: true });
    expect(playerView(gone(), id, REAL).released).toBeUndefined();
    expect(playerCard(gone(), id).released).toBeUndefined();
  });
  it('a man released this summer (on the summary) is found with his age and overall', () => {
    const st = gone('released');
    const o = { season: '2026-27', next: '2027-28', champion: 'VAN', finalist: 'TOR', retired: [], released: [{ id, name: 'X', club: 'VAN', age: 27, position: 'C', overall: 66.4 }], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
    const v = playerView({ ...st, offseason: o as unknown as LeagueState['offseason'] }, id, REAL);
    expect(v).toMatchObject({ released: true, age: 27, overall: 66 });
  });
});

it('keeps goalie columns and a lone partial season after a goalie enters free agency', () => {
  const st = st0();
  const player = st.clubs.flatMap(c => c.players).find(p =>
    p.position === 'G' && p.realSeasons?.some(s => s.through !== undefined && s.gp > 0))!;
  const clubs = st.clubs.map(c => ({ ...c, players: c.players.filter(p => p.id !== player.id) }));
  const freeAgents = [{ player }] as LeagueState['freeAgents'];
  const table = careerRows({ ...st, clubs, freeAgents, careers: {} }, undefined, player.id);
  expect(table.columns).toContain('SV%');
  expect(table.regular.map(row => row.kind)).toEqual(['part']);
  expect(table.regular[0]!.cells).toHaveLength(table.columns.length - 2);
  expect(table.playoffs).toEqual([]);
});

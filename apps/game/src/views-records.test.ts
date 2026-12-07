import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import recordsJson from '@hockey/data/records.json';
import { newLeague, type AwardKey, type AwardPick, type AwardYear, type CareersFile, type LeagueFile, type LeagueState, type RecordsFile } from '@hockey/league';
import { AWARD_KEYS } from './award-words';
import { recordsView } from './views-records';
import { playerView } from './views-club';

const FILE = leagueJson as unknown as LeagueFile;
const REAL = careersJson as unknown as CareersFile;
const REC = recordsJson as unknown as RecordsFile;
const all = FILE.clubs.flatMap((c) => c.players);
const fresh = (): LeagueState => newLeague(FILE, 'VAN', 1, { growth: true, careers: REAL });
const pick = (p: { id: string; name: string }, club = 'VAN'): AwardPick => ({ id: p.id, name: p.name, club, position: 'C', line: '1-2-3' });
const nhl = (name: string) => all.find((p) => p.name === name)!;
const awardYear = (season: string, who: { id: string; name: string }[], over: Partial<Record<AwardKey, AwardPick[]>> = {}): AwardYear => ({
  season, awards: Object.fromEntries(AWARD_KEYS.map((k) => [k, over[k] ?? who.map((p) => pick(p))])) as Record<AwardKey, AwardPick[]>,
  presidents: 'TOR', allStar: { first: [], second: [] }, allRookie: [],
});
/** A closed season: VAN beat TOR, one made-up regular-season line for `p`. */
function closed(st: LeagueState, p: { id: string; name: string; position: string }, line: (number | string)[], more: AwardYear[] = []): LeagueState {
  return {
    ...st,
    history: [{ season: '2026-27', champion: 'VAN', finalist: 'TOR', clubs: [], scorers: [], retired: [] }],
    careers: { ...st.careers, [p.id]: { r: [line as never], p: [] } },
    awards: more,
  };
}
const skater = (name: string) => all.find((p) => p.name === name && p.position !== 'G')!;

describe('recordsView', () => {
  it('a new save: the newest real year first, Gretzky\'s 215, nothing is sim', () => {
    const v = recordsView(fresh(), REC, REAL);
    expect(v.champions[0]).toEqual({ season: '2025-26', team: 'Carolina Hurricanes', finalist: null, sim: false });
    expect(v.champions.some((c) => c.team.includes('('))).toBe(false);
    const pts = v.season.find((s) => s.stat === 'points')!;
    expect(pts.rows[0]).toMatchObject({ rank: 1, name: 'Wayne Gretzky', value: 215, season: '1985-86' });
    expect(pts.rows).toHaveLength(10);
    expect(v.season.map((s) => s.label)).toEqual(['Goals', 'Assists', 'Points', 'Penalty minutes', 'Wins', 'Shutouts']);
    expect([...v.season, ...v.career].every((l) => l.rows.every((r) => !r.sim))).toBe(true);
    expect(v.career.find((s) => s.stat === 'points')!.rows[0]).toMatchObject({ name: 'Wayne Gretzky', value: 2857 });
    expect(v.awards.map((a) => a.label)).toEqual([...AWARD_KEYS.map((k) => v.awards.find((a) => a.key === k)!.label), "Presidents' Trophy"]);
    expect(v.awards.find((a) => a.key === 'defD')!.years).toEqual([]);
    expect(v.awards.find((a) => a.key === 'hart')!.years[0]).toMatchObject({ season: '2025-26', winner: 'Nikita Kucherov', sim: false });
    expect(v.awards.at(-1)!.years[0]).toMatchObject({ season: '2025-26', winner: 'Colorado Avalanche' });
  });

  it('after a closed season the save\'s champion is on top with its finalist', () => {
    const p = skater('Connor McDavid');
    const v = recordsView(closed(fresh(), p, [2026, 'EDM', 82, 40, 60, 0, 20, 0, 0]), REC, REAL);
    expect(v.champions[0]).toMatchObject({ season: '2026-27', sim: true, finalist: 'Toronto Maple Leafs' });
    expect(v.champions[0]!.team).toBe(fresh().clubs.find((c) => c.id === 'VAN')!.name);
    expect(v.champions[1]!.sim).toBe(false);
  });

  it('awards of the save: finalists, one row for each Jennings winner, newest first', () => {
    const [a, b, c] = [skater('Connor McDavid'), skater('Nathan MacKinnon'), skater('Nikita Kucherov')];
    const g1 = all.find((x) => x.position === 'G')!, g2 = all.filter((x) => x.position === 'G')[1]!;
    const y = awardYear('2026-27', [a!, b!, c!], { jennings: [pick(g1), pick(g2)] });
    const v = recordsView({ ...closed(fresh(), a!, [2026, 'EDM', 82, 1, 1, 0, 0, 0, 0], [y]) }, REC, REAL);
    const hart = v.awards.find((x) => x.key === 'hart')!.years;
    expect(hart[0]).toMatchObject({ season: '2026-27', winner: a!.name, id: a!.id, team: 'VAN', finalists: [b!.name, c!.name], sim: true });
    expect(hart[1]!.sim).toBe(false);
    const jen = v.awards.find((x) => x.key === 'jennings')!.years.filter((x) => x.season === '2026-27');
    expect(jen.map((x) => x.winner)).toEqual([g1.name, g2.name]);
    expect(jen.every((x) => x.finalists.length === 0)).toBe(true);
    expect(v.awards.at(-1)!.years[0]).toMatchObject({ season: '2026-27', winner: fresh().clubs.find((x) => x.id === 'TOR')!.name, team: 'TOR', sim: true });
  });

  it('a made-up sim line of 220 points tops the single-season list', () => {
    const p = skater('Connor McDavid');
    const v = recordsView(closed(fresh(), p, [2026, 'EDM', 82, 100, 120, 0, 20, 0, 0]), REC, REAL);
    const pts = v.season.find((s) => s.stat === 'points')!.rows;
    expect(pts[0]).toMatchObject({ rank: 1, name: p.name, value: 220, season: '2026-27', team: 'EDM', sim: true, id: p.id });
    expect(pts[1]).toMatchObject({ name: 'Wayne Gretzky', value: 215, sim: false });
    expect(pts).toHaveLength(10);
  });

  it('two lines of one year are added up; a goalie counts for wins only', () => {
    const p = skater('Connor McDavid');
    const st = closed(fresh(), p, [2026, 'EDM', 40, 60, 50, 0, 0, 0, 0]);
    st.careers![p.id]!.r.push([2026, 'LAK', 42, 50, 70, 0, 0, 0, 0] as never);
    const v = recordsView(st, REC, REAL);
    expect(v.season.find((s) => s.stat === 'points')!.rows[0]).toMatchObject({ value: 230, team: 'EDM,LAK', sim: true });
    expect(v.season.find((s) => s.stat === 'goals')!.rows[0]).toMatchObject({ value: 110, sim: true });
    expect(v.season.find((s) => s.stat === 'wins')!.rows.some((r) => r.sim)).toBe(false);
    const g = all.find((x) => x.position === 'G')!;
    const v2 = recordsView(closed(fresh(), g, [2026, 'VAN', 70, 80, 0, 0, 0, 0, 0, 0]), REC, REAL);
    expect(v2.season.find((s) => s.stat === 'wins')!.rows[0]).toMatchObject({ value: 80, name: g.name, sim: true });
    expect(v2.season.find((s) => s.stat === 'points')!.rows.some((r) => r.sim)).toBe(false);
  });

  it('a real veteran with sim seasons appears once in the career list with the larger total', () => {
    const p = skater('Alex Ovechkin');
    expect(p).toBeDefined();
    const realGoals = REAL.players[p.id]!.r.reduce((a, l) => a + l[3], 0);
    const mark = REC.career.goals.find((m) => m.nhlId === p.nhlId)!;
    expect(mark).toBeDefined();
    const v = recordsView(closed(fresh(), p, [2026, 'WSH', 80, 40, 30, 0, 0, 0, 0]), REC, REAL);
    const rows = v.career.find((s) => s.stat === 'goals')!.rows.filter((r) => r.name === p.name);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: realGoals + 40, sim: true, id: p.id });
    // A man with no sim line stays as the file has him.
    const other = recordsView(fresh(), REC, REAL).career.find((s) => s.stat === 'goals')!.rows.find((r) => r.name === p.name)!;
    expect(other).toMatchObject({ value: mark.value, sim: false });
  });

  it('an old save without the new fields gives the real lists only and does not throw', () => {
    const st = fresh();
    const old = { ...st } as Partial<LeagueState>;
    delete old.careers; delete old.alumni; delete old.awards; delete old.careerBase;
    const v = recordsView(old as LeagueState, REC, undefined);
    expect(v.season.find((s) => s.stat === 'points')!.rows[0]!.value).toBe(215);
    expect(v.career.find((s) => s.stat === 'points')!.rows[0]!.value).toBe(2857);
    const withHistory = recordsView({ ...(old as LeagueState), history: [{ season: '2026-27', champion: 'VAN', finalist: 'TOR', clubs: [], scorers: [], retired: [] }] }, REC, undefined);
    expect(withHistory.champions[0]!.sim).toBe(true);
  });

  it('a retired man of the save links by his alumni entry; a sim man with no link has no id', () => {
    const p = skater('Connor McDavid');
    const st = closed(fresh(), p, [2026, 'EDM', 82, 90, 90, 0, 0, 0, 0]);
    st.clubs = st.clubs.map((c) => ({ ...c, players: c.players.filter((x) => x.id !== p.id) }));
    st.alumni = { [p.id]: { name: p.name, position: 'C', nhlId: p.nhlId, club: 'EDM', last: '2026-27' } };
    const row = recordsView(st, REC, REAL).season.find((s) => s.stat === 'points')!.rows.find((r) => r.sim)!;
    expect(row).toMatchObject({ value: 180, id: p.id });
    expect(recordsView(st, REC, REAL).season.find((s) => s.stat === 'points')!.rows.find((r) => r.name === 'Wayne Gretzky')!.id).toBeNull();
  });

  it('opens fast with ten seasons of lines', () => {
    const st = fresh();
    const careers: NonNullable<LeagueState['careers']> = {};
    for (const p of all) careers[p.id] = { r: Array.from({ length: 10 }, (_, i) => [2026 + i, 'VAN', 80, 10, 20, 0, 10, 0, 0] as never), p: [] };
    const t0 = performance.now();
    recordsView({ ...st, careers }, REC, REAL);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('a real man\'s past awards on his page', () => {
  it('McDavid\'s page lists his real Hart years under the save\'s rows, newest first', () => {
    const p = nhl('Connor McDavid');
    const v = playerView(fresh(), p.id, REAL, REC);
    const harts = v.awards.filter((a) => a.label === 'Hart Trophy');
    const real = REC.awards.hart!.filter((w) => w.nhlId === p.nhlId).map((w) => w.season).sort((a, b) => b - a);
    expect(harts.length).toBe(real.length);
    expect(harts.map((a) => a.season)).toEqual(real.map((y) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`));
    expect(harts.every((a) => a.place === 'winner')).toBe(true);
    expect(playerView(fresh(), p.id, REAL).awards).toEqual([]);
  });

  it('a retired man (alumni) gets them too; a man with no NHL id gets none', () => {
    const p = nhl('Connor McDavid');
    const st = fresh();
    st.clubs = st.clubs.map((c) => ({ ...c, players: c.players.filter((x) => x.id !== p.id) }));
    st.alumni = { [p.id]: { name: p.name, position: 'C', nhlId: p.nhlId, club: 'EDM', last: '2026-27' } };
    expect(playerView(st, p.id, REAL, REC).awards.some((a) => a.label === 'Hart Trophy')).toBe(true);
    st.alumni = { rk: { name: 'Rookie', position: 'C', nhlId: 0, club: 'EDM', last: '2026-27' } };
    expect(playerView(st, 'rk', REAL, REC).awards).toEqual([]);
  });
});

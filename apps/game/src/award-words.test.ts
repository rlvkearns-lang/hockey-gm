import { describe, expect, it } from 'vitest';
import type { AwardKey, AwardPick, AwardYear } from '@hockey/league';
import { AWARD_KEYS, awardLabel, awardRows } from './award-words';
import { offseasonView } from './views-growth';
import { playerView } from './views-club';
import { offseasonPage } from './ui/offseason';
import { playerPage } from './ui/player';
import { newLeague, type LeagueFile, type LeagueState } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { App } from './ui/app';
import type { OffseasonView, PlayerView } from './protocol';

const pick = (id: string, club = 'VAN', position = 'C'): AwardPick => ({ id, name: `Man ${id}`, club, position, line: '10-20-30' });
const year = (season: string, over: Partial<Record<AwardKey, AwardPick[]>> = {}, extra: Partial<AwardYear> = {}): AwardYear => ({
  season,
  awards: Object.fromEntries(AWARD_KEYS.map((k) => [k, over[k] ?? [pick('w'), pick('f1'), pick('f2')]])) as Record<AwardKey, AwardPick[]>,
  presidents: 'TOR', allStar: { first: [pick('w')], second: [pick('s')] }, allRookie: [pick('r')], ...extra,
});

describe('award words', () => {
  it('labels', () => {
    expect(AWARD_KEYS.map(awardLabel)).toEqual(['Art Ross Trophy', 'Rocket Richard Trophy', 'Hart Trophy', 'Ted Lindsay Award', 'Norris Trophy', 'Vezina Trophy', 'Calder Trophy', 'Selke Trophy', 'Lady Byng Trophy', 'Conn Smythe Trophy', 'Jennings Trophy', 'Defensive Defenceman of the Year']);
    expect(AWARD_KEYS.map(awardLabel).join(' ')).not.toMatch(/club/i);
  });
  it('a man with wins and an all-star place lists both, newest season first', () => {
    const rows = awardRows([year('2026-27'), year('2027-28', { hart: [pick('x'), pick('w')] })], 'w');
    expect(rows[0]).toEqual({ season: '2027-28', label: 'Art Ross Trophy', place: 'winner' });
    expect(rows.filter((r) => r.season === '2027-28').map((r) => `${r.label}|${r.place}`)).toEqual([
      'Art Ross Trophy|winner', 'Rocket Richard Trophy|winner', 'Hart Trophy|finalist', 'Ted Lindsay Award|winner', 'Norris Trophy|winner', 'Vezina Trophy|winner', 'Calder Trophy|winner', 'Selke Trophy|winner', 'Lady Byng Trophy|winner', 'Conn Smythe Trophy|winner', 'Jennings Trophy|winner', 'Defensive Defenceman of the Year|winner', 'All-Star Team|first team']);
    expect(rows.at(-1)).toEqual({ season: '2026-27', label: 'All-Star Team', place: 'first team' });
    expect(awardRows([year('2026-27')], 's')).toEqual([{ season: '2026-27', label: 'All-Star Team', place: 'second team' }]);
    expect(awardRows([year('2026-27')], 'r')).toEqual([{ season: '2026-27', label: 'All-Rookie Team', place: 'all-rookie' }]);
    expect(awardRows(undefined, 'w')).toEqual([]);
  });
});

const FILE = leagueJson as unknown as LeagueFile;
describe('views', () => {
  const base = (): LeagueState => {
    const st = newLeague(FILE, 'VAN', 1, { growth: true });
    return st;
  };
  const withSummer = (awards: AwardYear | undefined): LeagueState => {
    const st = base();
    const mineMan = st.clubs.find((c) => c.id === 'VAN')!.players[0]!;
    const other = st.clubs.find((c) => c.id === 'TOR')!.players[0]!;
    const y = awards === undefined ? undefined : year(st.season, { hart: [pick(mineMan.id, 'VAN'), pick(other.id, 'TOR')] }, { presidents: 'VAN' });
    return ({ ...st, awards: y === undefined ? undefined : [y], offseason: { season: st.season, next: '2027-28', champion: 'TOR', finalist: 'VAN', retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [], ...(y === undefined ? {} : { awards: y }) } as never }) as LeagueState;
  };
  it('the off-season view carries the closed season and marks the user team', () => {
    const v = offseasonView(withSummer(year('x')));
    expect(v.awards!.map((a) => a.label).slice(0, 3)).toEqual(['Art Ross Trophy', 'Rocket Richard Trophy', 'Hart Trophy']);
    const hart = v.awards!.find((a) => a.label === 'Hart Trophy')!;
    expect(hart.picks.map((p) => p.mine)).toEqual([true, false]);
    expect(hart.picks[0]).toMatchObject({ team: 'VAN', line: '10-20-30' });
    expect(v.presidents).toEqual({ id: 'VAN', mine: true });
    expect(v.allStar!.first.length).toBe(1);
    expect(v.allRookie!.length).toBe(1);
  });
  it('an old summer (no awards) has no awards in the view and does not throw', () => {
    const v = offseasonView(withSummer(undefined));
    expect(v.awards).toBeUndefined();
    expect(v.allStar).toBeUndefined();
  });
  it('a player page lists his awards, a retired man too', () => {
    const st = withSummer(year('x'));
    const man = st.clubs.find((c) => c.id === 'VAN')!.players[0]!;
    const v = playerView(st, man.id);
    expect(v.awards.map((a) => a.label)).toEqual(['Hart Trophy']);
    expect(v.awards[0]).toMatchObject({ season: st.season, place: 'winner' });
    const other = st.clubs.find((c) => c.id === 'TOR')!.players[0]!;
    expect(playerView(st, other.id).awards).toEqual([{ season: st.season, label: 'Hart Trophy', place: 'finalist' }]);
    const gone: LeagueState = { ...st, alumni: { [man.id]: { name: man.name, position: man.position, nhlId: 1, club: 'VAN', last: st.season } } as never, clubs: st.clubs.map((c) => ({ ...c, players: c.players.filter((p) => p.id !== man.id) })) };
    expect(playerView(gone, man.id).awards.map((a) => a.label)).toEqual(['Hart Trophy']);
  });
});

describe('a man retired in an old save\'s summer (no alumni)', () => {
  const st0 = newLeague(FILE, 'VAN', 1, { growth: true });
  const man = st0.clubs[0]!.players.find((p) => /^\d+$/.test(p.id))!;
  const records = { through: '2025-26', cups: [], awards: { hart: [{ season: 2019, name: man.name, nhlId: Number(man.id), team: 'VAN' }] }, presidents: [], season: {}, career: {} } as never;
  const gone = (id: string): LeagueState => {
    const st = { ...st0, alumni: undefined, clubs: st0.clubs.map((c) => ({ ...c, players: c.players.filter((p) => p.id !== man.id) })), offseason: { season: st0.season, next: '2027-28', champion: 'TOR', finalist: 'VAN', retired: [{ id, name: man.name, club: 'VAN', age: 38, position: man.position, overall: 70, career: { gp: 1, g: 0, a: 0, p: 0 } }], risers: [], fallers: [], rookies: [], resigned: [], holes: [] } } as unknown as LeagueState;
    return st;
  };
  it('reads his real awards from the id', () => {
    expect(playerView(gone(man.id), man.id, undefined, records).awards.map((a) => a.label)).toEqual(['Hart Trophy']);
  });
  it('a game-made id gets none', () => {
    expect(playerView(gone('r2026-3'), 'r2026-3', undefined, records).awards).toEqual([]);
  });
});

describe('pages', () => {
  const pick1 = { id: 'a', name: 'Man a', team: 'TOR', line: '50-60-110', mine: false, position: 'C' };
  const ov = (over: Partial<OffseasonView>): OffseasonView => ({
    season: '2026-27', next: '2027-28', champion: { id: 'TOR', name: 'Toronto Team', colour: '#000', conference: '', division: '' }, finalist: { id: 'VAN', name: 'Vancouver Team', colour: '#000', conference: '', division: '' },
    club: { record: '1-0-0', rank: '1st Atlantic', playoffs: 'Missed' }, retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [], ...over } as OffseasonView);
  const render = async (v: OffseasonView) => { const root = document.createElement('div'); await offseasonPage({ client: { get: async () => v }, startSeason: async () => {} } as unknown as App, root); return root; };
  it('Awards section: a row an award, finalists quieter, user men marked, no "club"', async () => {
    const root = await render(ov({
      awards: [{ label: 'Hart Trophy', winners: 1, picks: [{ ...pick1, mine: true }, { ...pick1, id: 'b', name: 'Man b' }] }, { label: 'Jennings Trophy', winners: 2, picks: [pick1, { ...pick1, id: 'c', name: 'Man c' }] }],
      presidents: { id: 'TOR', mine: true }, allStar: { first: [pick1], second: [pick1] }, allRookie: [pick1],
    }));
    const sec = [...root.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === 'Awards')!;
    expect(sec).toBeDefined();
    expect(sec.textContent).toContain('Hart Trophy');
    expect(sec.textContent).toContain("Presidents' Trophy");
    expect(sec.textContent).toContain('All-Rookie Team');
    expect(sec.querySelectorAll('.mine').length).toBeGreaterThan(0);
    expect(sec.querySelectorAll('.aw-fin').length).toBe(1);
    // The Jennings: one row holds both winners, no blank-name row.
    const jen = [...sec.querySelectorAll('li.aw-row')].filter((r) => r.textContent!.includes('Jennings Trophy'));
    expect(jen.length).toBe(1);
    expect(jen[0]!.textContent).toContain('Man a');
    expect(jen[0]!.textContent).toContain('Man c');
    expect(sec.querySelectorAll('li.aw-row').length).toBe(3);
    // The Presidents' Trophy of the user's team is marked like the men.
    const pres = [...sec.querySelectorAll('li.aw-row')].find((r) => r.textContent!.includes("Presidents'"))!;
    expect(pres.classList.contains('mine')).toBe(true);
    expect(sec.textContent).not.toMatch(/club/i);
  });
  it('no Awards section without awards', async () => {
    const root = await render(ov({}));
    expect([...root.querySelectorAll('h2')].map((x) => x.textContent)).not.toContain('Awards');
  });
  it('player page: Awards after Seasons, only when he has any', async () => {
    const pv = (awards: PlayerView['awards']) => ({ id: 'a', name: 'Man a', number: 9, position: 'C', age: 25, shoots: 'L', catches: null, heightCm: 180, weightKg: 80, overall: 80, club: 'TOR', mine: false, style: null, badges: [], status: 'dressed', slot: null, potential: null, trend: null, contract: null, ratings: [], real: null, career: { regular: [], playoffs: [], columns: ['Season', 'Team', 'GP'] }, regular: null, playoffs: null, log: [], logCovers: 'all', awards } as unknown as PlayerView);
    const draw = async (awards: PlayerView['awards']) => { const root = document.createElement('div'); await playerPage({ client: { get: async () => pv(awards) } } as unknown as App, root, ['a']); return root; };
    const root = await draw([{ season: '2026-27', label: 'Hart Trophy', place: 'winner' }]);
    const heads = [...root.querySelectorAll('h2')].map((x) => x.textContent);
    expect(heads.indexOf('Awards')).toBe(heads.indexOf('Seasons') + 1);
    expect(root.querySelector('table.awards')!.textContent).toContain('Hart Trophy');
    expect(root.textContent).not.toMatch(/club/i);
    expect([...(await draw([])).querySelectorAll('h2')].map((x) => x.textContent)).not.toContain('Awards');
  });
});

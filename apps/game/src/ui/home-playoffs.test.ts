/** Home's scoring boards count playoff scoring once playoff games are in the books. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { closeSeason, goalieTotals, newLeague, simUntil, skaterTotals, type LeagueFile, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import type { HomeView, StatsQuery } from '../protocol';
import { home as homeView } from '../views';
import { statsView } from '../views-stats';
import { homePage } from './home';
import { statsPage } from './stats';
import type { App } from './app';

const FILE = leagueJson as unknown as LeagueFile;
let fresh: LeagueState, before: LeagueState, done: LeagueState, closed: LeagueState;
let inClub: string, outClub: string;
beforeAll(() => {
  fresh = newLeague(FILE, 'TOR', 5, { growth: true });
  before = simUntil(fresh, simulateQuick, 'seasonEnd');
  done = before;
  while (done.phase !== 'done') done = simUntil(done, simulateQuick, 'roundEnd');
  closed = closeSeason(done);
  const played = new Set(Object.values(done.stats.playoffs.skaters).map((s) => s.club));
  inClub = [...played][0]!;
  outClub = done.clubs.map((c) => c.id).find((c) => !played.has(c))!;
}, 240_000);

const as = (st: LeagueState, club: string): LeagueState => ({ ...st, userClub: club });
const draw = async (st: LeagueState): Promise<HTMLElement> => {
  const v = homeView(st);
  const app = { client: { get: async () => v }, summary: null, setSummary() {}, status() {}, refresh() {}, sim: async () => {} } as unknown as App;
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  await homePage(app, root);
  return root;
};
const heads = (root: HTMLElement) => [...root.querySelectorAll('h2')].map((x) => x.textContent!);
const callView = (st: LeagueState, view: { kind: string; query?: StatsQuery }) => statsView(st, view.query!);
const statsAfter = async (st: LeagueState): Promise<StatsQuery> => {
  let q: StatsQuery | undefined;
  const spy = { client: { get: async (view: { kind: string; query?: StatsQuery }) => { if (view.kind === 'stats') q = view.query; return (view.kind === 'clubs' ? [] : callView(st, view)) as never; } }, summary: { phase: st.phase }, setSummary() {}, status() {}, refresh() {} } as unknown as App;
  await statsPage(spy, document.createElement('div'), ['skaters']);
  return q!;
};

describe('regular season and off-season', () => {
  it('a new league counts the regular season with the usual titles', async () => {
    const v = homeView(fresh);
    expect(v.scoring).toBe('regular');
    expect(v.teamScoring).toBe('regular');
    const hs = heads(await draw(fresh));
    expect(hs).toContain('League scoring');
    expect(hs).toContain('TOR scoring');
    expect(hs.some((x) => /playoff/i.test(x))).toBe(false);
  });
  it('the playoffs phase before any playoff game is regular', () => {
    expect(before.phase).toBe('playoffs');
    expect(Object.keys(before.stats.playoffs.skaters)).toHaveLength(0);
    const v = homeView(before);
    expect(v.scoring).toBe('regular');
    expect(v.teamScoring).toBe('regular');
  });
  it('shows only the champion’s crest in the summer headline, even for another team', async () => {
    const champion = homeView(closed).summary.champion;
    const other = closed.clubs.find(c => c.id !== champion)!;
    const root = await draw(as(closed, other.id));
    const logos = root.querySelectorAll('.next-game [data-team-logo]');
    expect(logos).toHaveLength(1);
    expect(logos[0]!.getAttribute('data-team-logo')).toBe(champion);
    expect(logos[0]!.closest('a')?.getAttribute('href')).toBe('#/offseason');
  });
  it('the closed season is regular', () => {
    expect(closed.offseason).not.toBeNull();
    const v = homeView(closed);
    expect(v.scoring).toBe('regular');
    expect(v.teamScoring).toBe('regular');
  });
});

describe('after the playoffs', () => {
  it('keeps the league playoff save threshold separate from a non-playoff team’s regular season', () => {
    const v = homeView(as(done, outClub));
    const max = Math.max(...goalieTotals(done, { playoffs: true }).map(g => g.gp));
    expect(done.records[outClub]!.gp).toBe(84);
    expect(v.goalieMinGp).toEqual({ league: Math.ceil(max * 0.3), team: 26 });
    expect(v.teamLeaders.savePct.length).toBeGreaterThan(0);
    expect(v.teamLeaders.savePct.every(g => g.gp >= 26)).toBe(true);
  });

  it('league leaders are the playoff totals', () => {
    const v: HomeView = homeView(done);
    expect(v.scoring).toBe('playoffs');
    const sk = new Map(skaterTotals(done, { playoffs: true }).map((x) => [x.id, x]));
    const gk = new Map(goalieTotals(done, { playoffs: true }).map((x) => [x.id, x]));
    const value = { points: (x: { p: number }) => x.p, goals: (x: { g: number }) => x.g, assists: (x: { a: number }) => x.a, rookies: (x: { p: number }) => x.p };
    for (const k of ['points', 'goals', 'assists', 'rookies'] as const) {
      for (const l of v.leaders[k]) {
        const row = sk.get(l.id)!;
        expect(row).toBeDefined();
        expect(l.gp).toBe(row.gp);
        expect(l.value).toBe(String(value[k](row)));
      }
    }
    expect(v.leaders.points).toHaveLength(5);
    expect(v.leaders.savePct.length).toBeGreaterThan(0);
    const most = Math.max(...[...gk.values()].map((g) => g.gp));
    for (const l of v.leaders.savePct) {
      const row = gk.get(l.id)!;
      expect(l.gp).toBe(row.gp);
      expect(row.gp).toBeGreaterThanOrEqual(Math.max(1, Math.ceil(most * 0.3)));
      expect(l.value).toBe(v.leaders.savePct.find((x) => x.id === l.id)!.value);
    }
  });
  it('a team in the playoffs: team boards and top scorers are its playoff totals', async () => {
    const st = as(done, inClub);
    const v = homeView(st);
    expect(v.scoring).toBe('playoffs');
    expect(v.teamScoring).toBe('playoffs');
    const mine = skaterTotals(st, { club: inClub, playoffs: true });
    expect(v.topScorers.map((x) => [x.id, x.gp, x.g, x.a, x.p])).toEqual(mine.slice(0, 8).map((x) => [x.id, x.gp, x.g, x.a, x.p]));
    expect(v.teamLeaders.points.every((l) => l.club === inClub)).toBe(true);
    const root = await draw(st);
    const team = heads(root).find((x) => x.endsWith(' playoff scoring') && x !== 'Playoff scoring')!;
    expect(team).toBeDefined();
    expect(heads(root)).toEqual(expect.arrayContaining(['Playoff scoring', team]));
    const buttons = [...root.querySelectorAll('.seg button')].map((b) => b.textContent);
    expect(buttons).toEqual(['Playoffs', 'Last 5']);
  });
  it('a team that missed keeps its season', async () => {
    const st = as(done, outClub);
    const v = homeView(st);
    expect(v.scoring).toBe('playoffs');
    expect(v.teamScoring).toBe('regular');
    expect(v.topScorers.map((x) => x.id)).toEqual(skaterTotals(st, { club: outClub }).slice(0, 8).map((x) => x.id));
    const root = await draw(st);
    expect(heads(root).some((x) => /^\S+ scoring$/.test(x) && x !== 'League scoring')).toBe(true);
    expect([...root.querySelectorAll('.seg button')].map((b) => b.textContent)).toEqual(['Season', 'Last 5']);
  });
  it('titles of the league pages and links to the Stats page', async () => {
    const root = await draw(as(done, inClub));
    const hs = heads(root);
    expect(hs).toEqual(expect.arrayContaining(['Playoff scoring', 'Playoff goals', 'Playoff assists', 'Playoff save %', 'Playoff rookie scoring']));
    const a = [...root.querySelectorAll('h2 a')].find((x) => x.textContent === 'Playoff scoring') as HTMLAnchorElement;
    a.click();
    expect(await statsAfter(done)).toMatchObject({ who: 'skaters', sort: 'p', playoffs: true });
  });
  it('a regular-season board links to the regular season', async () => {
    const root = await draw(fresh);
    ([...root.querySelectorAll('h2 a')].find((x) => x.textContent === 'League scoring') as HTMLAnchorElement).click();
    expect(await statsAfter(fresh)).toMatchObject({ sort: 'p', playoffs: false });
  });
  it('no title or button says club', async () => {
    for (const st of [fresh, as(done, inClub), as(done, outClub)]) {
      const root = await draw(st);
      const words = [...root.querySelectorAll('h2, button')].map((x) => `${x.textContent} ${x.getAttribute('aria-label') ?? ''}`).join(' ');
      expect(words).not.toMatch(/club/i);
    }
  });
});

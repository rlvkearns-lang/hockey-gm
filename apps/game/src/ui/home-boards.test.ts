/** Home's leader boards: two pages each (league, then the user's team), a heading and dots that follow the page, a remembered page. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { loadFromJson, saveToJson, type LeagueFile, type LeagueState } from '@hockey/league';
import type { FromWorker, HomeView, Request, StatsQuery, StatsView } from '../protocol';
import { createHandler } from '../worker';
import { boardPage, homePage } from './home';
import { statsPage } from './stats';
import type { App } from './app';

const FILE = leagueJson as unknown as LeagueFile;
const handler = createHandler(undefined, FILE);
let id = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};
const get = <T,>(view: unknown) => call<T>({ type: 'get', view } as never);
const app = { client: { get: async (view: unknown) => get(view) }, summary: null, setSummary() {}, status() {}, refresh() {}, sim: async () => {} } as unknown as App;
const KEY = 'hockey-gm.homeBoards';
let home: HomeView;
beforeAll(() => {
  call({ type: 'new', club: 'VAN', seed: 5 } as never);
  for (let i = 0; i < 3; i++) call({ type: 'sim', stop: 'week' } as never);
  home = get<HomeView>({ kind: 'home' });
}, 120_000);
beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } });
afterEach(() => { delete (window as unknown as { __ls?: unknown }).__ls; });

async function drawHome(): Promise<HTMLElement> {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  await homePage(app, root);
  return root;
}
async function statsAfter(): Promise<StatsQuery> {
  let q: StatsQuery | undefined;
  const spy = { ...app, client: { get: async (view: { kind: string; query?: StatsQuery }) => { if (view.kind === 'stats') q = view.query; return get(view); } } } as unknown as App;
  await statsPage(spy, document.createElement('div'), ['skaters']);
  return q!;
}
const boards = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.board')];
const heading = (b: HTMLElement) => b.querySelector('h2')!.textContent;
const dots = (b: HTMLElement) => [...b.querySelectorAll<HTMLButtonElement>('.dots button')];
const nav = (b: HTMLElement, t: string) => [...b.querySelectorAll<HTMLButtonElement>('.pg-nav button')].find((x) => x.textContent === t)!;
const named = (root: HTMLElement, title: string) => boards(root).find((b) => heading(b) === title)!;

describe('HomeView.teamLeaders', () => {
  it('holds only the user\'s team, sorted as the league lists are', () => {
    const t = home.teamLeaders;
    for (const k of ['points', 'goals', 'assists', 'savePct', 'rookies'] as const) {
      expect(t[k].length).toBeLessThanOrEqual(5);
      expect(t[k].every((l) => l.club === 'VAN')).toBe(true);
    }
    expect(t.points.length).toBe(5);
    const vals = (l: { value: string }[]) => l.map((x) => Number(x.value));
    for (const k of ['points', 'goals', 'assists'] as const) expect(vals(t[k])).toEqual([...vals(t[k])].sort((a, b) => b - a));
    // the same men the Stats page lists for the team
    const s = get<StatsView>({ kind: 'stats', query: { who: 'skaters', club: 'VAN', sort: 'g', desc: true, page: 0, playoffs: false } });
    expect(t.goals.map((l) => l.id).slice(0, 2)).toEqual(s.rows.slice(0, 2).map((r) => (r as { id: string }).id));
    expect(t.savePct.length).toBeGreaterThan(0);
  });
});

describe('the boards', () => {
  it('each board has two pages and two dots, on the league page to start', async () => {
    const root = await drawHome();
    expect(boards(root)).toHaveLength(5);
    for (const b of boards(root)) {
      expect(b.querySelectorAll('.page')).toHaveLength(2);
      expect(dots(b)).toHaveLength(2);
      expect(dots(b)[0]!.getAttribute('aria-pressed')).toBe('true');
    }
    expect(boards(root).map(heading)).toEqual(['League scoring', 'Goals', 'Assists', 'Save %', 'Rookie scoring']);
  });
  it('the second dot shows the team page: heading, link, and back again', async () => {
    const root = await drawHome();
    dots(named(root, 'Goals'))[1]!.click();
    const b = named(root, 'VAN goals');
    expect(dots(b)[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(b.querySelectorAll('h2 a')).toHaveLength(1);
    b.querySelector<HTMLElement>('h2 a')!.click();
    expect(await statsAfter()).toMatchObject({ who: 'skaters', club: 'VAN', sort: 'g', desc: true });
    dots(b)[0]!.click();
    const back = named(root, 'Goals');
    back.querySelector<HTMLElement>('h2 a')!.click();
    expect(await statsAfter()).toMatchObject({ club: undefined, sort: 'g' });
  });
  it('the team headings of all five boards', async () => {
    const root = await drawHome();
    for (const b of boards(root)) nav(b, '›').click();
    expect(boards(root).map(heading)).toEqual(['VAN scoring', 'VAN goals', 'VAN assists', 'VAN save %', 'VAN rookie scoring']);
    // (tests carry no team names: the code stands in for the nickname) the panel above also reads "VAN scoring": that one is not a board
    expect(nav(boards(root)[0]!, '›').disabled).toBe(true);
    nav(boards(root)[0]!, '‹').click();
    expect(heading(boards(root)[0]!)).toBe('League scoring');
  });
  it('arrow keys move the page', async () => {
    const root = await drawHome();
    const b = named(root, 'Assists');
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(heading(boards(root)[2]!)).toBe('VAN assists');
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(heading(boards(root)[2]!)).toBe('Assists');
  });
  it('the team page lists only the team, the league page the league', async () => {
    const root = await drawHome();
    const b = named(root, 'Goals');
    const pages = b.querySelectorAll('.page');
    const clubs = (p: Element) => [...p.querySelectorAll('.r-lead .m a')].map((a) => a.textContent);
    expect(clubs(pages[1]!).length).toBeGreaterThan(0);
    expect(new Set(clubs(pages[1]!))).toEqual(new Set(['VAN']));
    expect(clubs(pages[0]!).length).toBe(home.leaders.goals.length);
  });
  it('boards move independently and the page is remembered across a redraw', async () => {
    let root = await drawHome();
    dots(named(root, 'Assists'))[1]!.click();
    root = await drawHome();
    expect(boards(root).map(heading)).toEqual(['League scoring', 'Goals', 'VAN assists', 'Save %', 'Rookie scoring']);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ assists: 1 });
  });
  it('a scroll position moves the dots', async () => {
    const root = await drawHome();
    const b = named(root, 'Goals');
    const sc = b.querySelector<HTMLElement>('.pages')!;
    Object.defineProperty(sc, 'clientWidth', { value: 300, configurable: true });
    sc.scrollLeft = 300;
    sc.dispatchEvent(new Event('scroll'));
    expect(heading(boards(root)[1]!)).toBe('VAN goals');
    sc.scrollLeft = 0;
    sc.dispatchEvent(new Event('scroll'));
    expect(heading(boards(root)[1]!)).toBe('Goals');
  });
  it('storage that throws does not break the page', async () => {
    const orig = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
    try {
      const root = await drawHome();
      dots(named(root, 'Goals'))[1]!.click();
      expect(boards(root).map(heading)[1]).toBe('VAN goals');
      const again = await drawHome();
      expect(boards(again).map(heading)[1]).toBe('VAN goals'); // lasts for the visit
      dots(boards(again)[1]!)[0]!.click();
    } finally { Object.defineProperty(window, 'localStorage', orig); }
  });
  it('a save from before this version shows both pages', async () => {
    const before = loadFromJson(get<string>({ kind: 'save' })) as LeagueState & Record<string, unknown>;
    delete before.careerBase; delete before.careers; delete before.alumni; delete before.awards;
    call({ type: 'load', json: saveToJson(before as LeagueState) } as never);
    const root = await drawHome();
    for (const b of boards(root)) expect(b.querySelectorAll('.page')).toHaveLength(2);
  });
});

describe('boardPage', () => {
  it('turns a scroll position into a page', () => {
    expect(boardPage(0, 300, 2)).toBe(0);
    expect(boardPage(100, 300, 2)).toBe(0);
    expect(boardPage(160, 300, 2)).toBe(1);
    expect(boardPage(300, 300, 2)).toBe(1);
    expect(boardPage(999, 300, 2)).toBe(1);
    expect(boardPage(-20, 300, 2)).toBe(0);
    expect(boardPage(50, 0, 2)).toBe(0);
  });
});

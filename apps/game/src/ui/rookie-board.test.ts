/** Rookie scoring on Home and the Rookies filter on Stats: the rule is the league's `isRookie`, the filtering happens in the worker. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { isRookie, loadFromJson, saveToJson, type LeagueFile, type LeagueState } from '@hockey/league';
import type { FromWorker, HomeView, Request, StatsQuery, StatsView } from '../protocol';
import { createHandler } from '../worker';
import { homePage } from './home';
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
const stats = (q: Partial<StatsQuery> & Pick<StatsQuery, 'who' | 'sort' | 'desc'>, page = 0) => get<StatsView>({ kind: 'stats', query: { playoffs: false, page, ...q } });
const everyone = (q: Partial<StatsQuery> & Pick<StatsQuery, 'who' | 'sort' | 'desc'>): StatsView['rows'] => {
  const out: StatsView['rows'] = [];
  for (let page = 0; ; page++) { const v = stats(q, page); out.push(...v.rows); if (page >= v.pages - 1) break; }
  return out;
};
const state = (): LeagueState => loadFromJson(get<string>({ kind: 'save' }));

async function drawHome(): Promise<HTMLElement> {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  await homePage(app, root);
  return root;
}
async function statsAfter(tab: string): Promise<StatsQuery> {
  let q: StatsQuery | undefined;
  const spy = { ...app, client: { get: async (view: { kind: string; query?: StatsQuery }) => { if (view.kind === 'stats') q = view.query; return get(view); } } } as unknown as App;
  await statsPage(spy, document.createElement('div'), [tab]);
  return q!;
}
const link = (root: HTMLElement, text: string) => {
  const hs = [...root.querySelectorAll('h2')].filter((x) => x.textContent === text);
  expect(hs).toHaveLength(1);
  return hs[0]!.querySelector('a')!;
};

beforeAll(() => {
  call({ type: 'new', club: 'VAN', seed: 5 } as never);
  for (let i = 0; i < 6; i++) call({ type: 'sim', stop: 'week' } as never);
}, 120_000);

describe('Rookie scoring on Home', () => {
  it('lists rookies only, by points, and a veteran with more points is not among them', () => {
    const st = state();
    const age = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, p.age] as const)));
    const home = get<HomeView>({ kind: 'home' });
    const r = home.leaders.rookies;
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThanOrEqual(home.leaders.points.length);
    for (const l of r) expect(isRookie(st, { id: l.id, age: age.get(l.id)! })).toBe(true);
    const vals = r.map((l) => Number(l.value));
    expect(vals).toEqual([...vals].sort((a, b) => b - a));
    const top = home.leaders.points[0]!;
    if (!isRookie(st, { id: top.id, age: age.get(top.id)! })) expect(r.map((l) => l.id)).not.toContain(top.id);
    const best = everyone({ who: 'skaters', sort: 'p', desc: true }).find((x) => isRookie(st, { id: x.id, age: age.get(x.id)! }))!;
    expect(r[0]!.id).toBe(best.id);
  });
  it('draws a fifth board after Save %, its heading a link', async () => {
    const root = await drawHome();
    const heads = [...root.querySelectorAll('.board h2')].map((x) => x.textContent);
    expect(heads).toEqual(['League scoring', 'Goals', 'Assists', 'Save %', 'Rookie scoring']);
    expect(link(root, 'Rookie scoring').getAttribute('href')).toBe('#/stats/skaters');
  });
  it('the heading opens Skaters, rookies only, all teams, points descending; Goals after it opens with rookies off', async () => {
    const root = await drawHome();
    link(root, 'Rookie scoring').click();
    expect(await statsAfter('skaters')).toMatchObject({ who: 'skaters', club: undefined, pos: undefined, sort: 'p', desc: true, page: 0, playoffs: false, rookies: true });
    link(root, 'Goals').click();
    const q = await statsAfter('skaters');
    expect(q).toMatchObject({ sort: 'g', desc: true });
    expect(q.rookies).toBeFalsy();
  });
});

describe('Rookies filter on Stats', () => {
  it('returns only rookies and pages correctly', () => {
    const st = state();
    const age = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, p.age] as const)));
    const all = everyone({ who: 'skaters', sort: 'p', desc: true });
    const want = all.filter((x) => isRookie(st, { id: x.id, age: age.get(x.id)! })).map((x) => x.id);
    const v = stats({ who: 'skaters', sort: 'p', desc: true, rookies: true, minGp: 0 });
    expect(v.total).toBe(want.length);
    expect(everyone({ who: 'skaters', sort: 'p', desc: true, rookies: true }).map((x) => x.id)).toEqual(want);
    expect(v.ranks.slice(0, 3)).toEqual([1, 2, 3]);
    expect(stats({ who: 'skaters', sort: 'p', desc: true, rookies: false }).total).toBe(all.length);
    const gs = everyone({ who: 'goalies', sort: 'w', desc: true, rookies: true });
    for (const g of gs) expect(isRookie(st, { id: g.id, age: age.get(g.id)! })).toBe(true);
  });
  it('a Rookies checkbox on both tabs, remembered with the tab', async () => {
    for (const tab of ['skaters', 'goalies']) {
      const root = document.createElement('div');
      document.body.replaceChildren(root);
      await statsPage(app, root, [tab]);
      const box = [...root.querySelectorAll('.filters label')].find((l) => l.textContent === 'Rookies')!.querySelector('input')!;
      expect(box.type).toBe('checkbox');
      expect(box.checked).toBe(false);
      box.checked = true; box.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 0));
      const again = document.createElement('div');
      await statsPage(app, again, [tab]);
      expect([...again.querySelectorAll('.filters input[type=checkbox]')].some((x) => (x as HTMLInputElement).checked)).toBe(true);
      const off = again.querySelector('.filters input[type=checkbox]') as HTMLInputElement;
      off.checked = false; off.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 0));
    }
  });
});

describe('a save from before careers', () => {
  it('loads and shows the board without throwing', async () => {
    const st = state();
    const old: Partial<LeagueState> = { ...st };
    delete old.careerBase; delete old.careers; delete old.alumni; delete old.awards;
    call({ type: 'load', json: saveToJson(old as LeagueState) } as never);
    const home = get<HomeView>({ kind: 'home' });
    expect(Array.isArray(home.leaders.rookies)).toBe(true);
    expect(stats({ who: 'skaters', sort: 'p', desc: true, rookies: true }).rows.length).toBeGreaterThanOrEqual(0);
    await drawHome();
  });
});

describe('after the season has closed', () => {
  it('Home and Stats show the class of the season just played, as it stood before it', () => {
    call({ type: 'new', club: 'VAN', seed: 9 } as never);
    call({ type: 'sim', stop: 'seasonEnd' } as never);
    const ids = (v: StatsView['rows']) => v.map((x) => x.id);
    const during = everyone({ who: 'skaters', sort: 'p', desc: true, rookies: true });
    const homeDuring = get<HomeView>({ kind: 'home' }).leaders.rookies.map((l) => l.id);
    expect(during.length).toBeGreaterThan(0);
    call({ type: 'sim', stop: 'end' } as never);
    expect(get<HomeView>({ kind: 'home' }).summary.phase).toBe('offseason');
    expect(ids(everyone({ who: 'skaters', sort: 'p', desc: true, rookies: true }))).toEqual(ids(during));
    expect(get<HomeView>({ kind: 'home' }).leaders.rookies.map((l) => l.id)).toEqual(homeDuring);
  }, 120_000);
});

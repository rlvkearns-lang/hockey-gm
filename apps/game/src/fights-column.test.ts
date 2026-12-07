/** The FGT (fights) column: on the Stats page, the roster and the player page; an old save's rows read 0. */
import { beforeAll, describe, expect, it } from 'vitest';
import { skaterTotals, type LeagueFile, type LeagueState } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, PlayerView, Request, RosterView, StatsView } from './protocol';
import { createHandler } from './worker';
import { statsView } from './views-stats';
import { rosterView } from './views-club';
import { statsPage } from './ui/stats';
import { rosterPage } from './ui/roster';
import { playerPage } from './ui/player';
import type { App } from './ui/app';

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
let st: LeagueState;
beforeAll(() => {
  call({ type: 'new', club: 'TOR', seed: 12 } as never);
  for (let i = 0; i < 6; i++) call({ type: 'sim', stop: 'week' } as never);
  st = handler.state()!;
}, 120_000);

const fakeApp = (v: unknown) => ({ client: { get: async (q: { kind: string }) => (q.kind === 'clubs' ? [] : v) }, summary: null, setSummary() {}, status() {}, refresh() {} }) as unknown as App;
const heads = (t: Element) => [...t.querySelectorAll('thead th')].map((th) => th.textContent);

describe('FGT', () => {
  it('the Stats page lists it right after PIM, and the numbers are the totals', async () => {
    const totals = skaterTotals(st, { playoffs: false });
    expect(totals.reduce((a, r) => a + r.fights, 0)).toBeGreaterThan(0);
    const v = get<StatsView>({ kind: 'stats', query: { who: 'skaters', playoffs: false, sort: 'fights', desc: true, page: 0 } });
    expect(v.query.sort).toBe('fights');
    const byId = new Map(totals.map((r) => [r.id, r.fights]));
    for (const r of v.rows) expect((r as { fights: number }).fights).toBe(byId.get(r.id));
    const f = (v.rows as { fights: number }[]).map((r) => r.fights);
    expect(f).toEqual([...f].sort((a, b) => b - a));
    expect(f[0]).toBe(Math.max(...byId.values()));
    const root = document.createElement('div');
    document.body.append(root);
    await statsPage(fakeApp(v), root, ['skaters']);
    const t = root.querySelector('table')!;
    const h = heads(t);
    expect(h[h.indexOf('PIM') + 1]).toBe('FGT');
    expect(t.querySelector('th[data-key="fights"]')?.getAttribute('title') ?? t.querySelector('th[data-key="fights"] button')?.getAttribute('title') ?? 'Fights').toMatch(/Fights/);
    const i = h.indexOf('FGT');
    const first = t.querySelector('tbody tr')!;
    expect(first.children[i]!.textContent).toBe(String(f[0]));
  });
  it('a stored line with no fights reads 0 (an old save)', () => {
    const old = JSON.parse(JSON.stringify(st)) as LeagueState;
    for (const s of Object.values(old.stats.regular.skaters)) delete (s as { fights?: number }).fights;
    const v = statsView(old, { who: 'skaters', playoffs: false, sort: 'fights', desc: true, page: 0 });
    expect(v.rows.length).toBeGreaterThan(0);
    expect(v.rows.every((r) => (r as { fights: number }).fights === 0)).toBe(true);
    expect(rosterView(old).rows.every((r) => r.fights === 0)).toBe(true);
  });
  it('the roster carries it, equal to the totals, and its table has the column after PIM', async () => {
    const v = get<RosterView>({ kind: 'roster' });
    const totals = new Map(skaterTotals(st, { club: 'TOR', playoffs: false }).map((r) => [r.id, r.fights]));
    for (const r of v.rows.filter((x) => x.position !== 'G')) expect(r.fights, r.name).toBe(totals.get(r.id) ?? 0);
    const root = document.createElement('div');
    document.body.append(root);
    await rosterPage(fakeApp(v), root, [], 'roster');
    const h = heads(root.querySelector('table')!);
    expect(h[h.indexOf('PIM') + 1]).toBe('FGT');
    expect(root.querySelector('thead th[data-key="fgt"] button')).not.toBeNull();
  });
  it('the player page\'s season line and game log carry it', async () => {
    const top = skaterTotals(st, { club: 'TOR', playoffs: false }).sort((a, b) => b.pim - a.pim)[0]!;
    const v = get<PlayerView>({ kind: 'player', id: top.id });
    expect(v.log.reduce((a, r) => a + r.fights, 0)).toBe(top.fights);
    const root = document.createElement('div');
    document.body.append(root);
    await playerPage(fakeApp(v), root, [top.id]);
    const tables = [...root.querySelectorAll('table')];
    const season = tables.find((t) => heads(t).includes('P'))!;
    const h = heads(season);
    expect(h[h.indexOf('PIM') + 1]).toBe('FGT');
    const row = [...season.querySelectorAll('tbody tr')].find((r) => r.children[0]!.textContent?.includes('This season'))!;
    expect(row.children[h.indexOf('FGT')]!.textContent).toBe(String(top.fights));
    const logT = tables.find((t) => heads(t).includes('Date'))!;
    const lh = heads(logT);
    expect(lh[lh.indexOf('PIM') + 1]).toBe('FGT');
  });
});

describe('a box score\'s penalty minutes add up', () => {
  it('skaters + goalies + bench = the team\'s PIM, and the lines list every call, in games of a played month', () => {
    let n = 0;
    for (const s of st.schedule) {
      const rec = st.results[s.id];
      if (rec === undefined || rec.trimmed === true) continue;
      const box = get<import('./protocol').BoxView>({ kind: 'box', id: s.id });
      for (const side of ['home', 'away'] as const) {
        const row = (label: string) => Number(box.team.find((t) => t.label === label)![side]);
        const sum = box.skaters[side].reduce((a, x) => a + x.pim, 0) + box.goalies[side].reduce((a, x) => a + x.pim, 0) + row('Bench PIM');
        expect(sum, `${s.id} ${side}`).toBe(row('PIM'));
      }
      expect(box.penalties.flatMap((p) => p.items)).toHaveLength(rec.result.penalties.length);
      n++;
    }
    expect(n).toBeGreaterThan(5);
  });
});

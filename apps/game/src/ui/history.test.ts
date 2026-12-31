/** History: the finished season with its playoffs, every draft and where its men are now, the GM's own trades (history.ts, views-history.ts). */
import { beforeAll, describe, expect, it } from 'vitest';
import type { App } from './app';
import type { HistoryView } from '../protocol';
import { historyPage } from './history';
import { page, rig } from './test-rig';

const r = rig();
let app: App, v: HistoryView;
beforeAll(() => {
  r.call({ type: 'new', club: 'VAN', seed: 7 } as never);
  r.call({ type: 'sim', stop: 'end' } as never);
  app = { client: { get: async (view: unknown) => r.call({ type: 'get', view } as never) }, summary: null, from: null, setSummary() {}, status() {}, refresh() {}, go() {} } as unknown as App;
  v = r.call({ type: 'get', view: { kind: 'history' } } as never);
}, 60_000);

describe('History', () => {
  it('a finished season: the Cup, all fifteen series, and his own year', async () => {
    const s = v.seasons[0]!;
    expect(s.rounds.map((x) => x.length)).toEqual([8, 4, 2, 1]);
    const cup = s.rounds[3]![0]!, won = cup.winsHigh > cup.winsLow ? cup.high : cup.low;
    expect(won).toBe(s.champion);
    expect(s.mine).toMatchObject({ club: 'VAN' });
    const root = await page(historyPage, app, []);
    expect(root.querySelector('h1')!.textContent).toBe('History');
    expect(root.querySelectorAll('.hs-series')).toHaveLength(15);
    root.querySelector<HTMLButtonElement>('[data-part="standings"]')!.click();
    expect(root.querySelectorAll('.hs-two tbody tr').length).toBeGreaterThanOrEqual(32);
  });

  it('past drafts open a year at a time, with the arrows and the list', async () => {
    const list = await page(historyPage, app, ['drafts']);
    const heads = [...list.querySelectorAll<HTMLAnchorElement>('.hs-draft-head')];
    expect(heads).toHaveLength(v.drafts.length);
    const year = v.drafts.find((d) => d.picks.length > 40)!, one = await page(historyPage, app, ['drafts', String(year.year)]);
    expect(one.querySelector<HTMLSelectElement>('.hs-years select')!.value).toBe(String(year.year));
    expect(one.querySelectorAll('.hs-picks tbody tr').length).toBeGreaterThanOrEqual(year.picks.length);
    expect(one.querySelector('.hs-picks tbody a[href^="#/player/"]')).not.toBeNull();
    // Nobody plays for two teams, and a man still in the league says which.
    for (const p of year.picks) if (p.at === 'nhl') expect(p.now === null || p.now.length === 3).toBe(true);
  });

  it('no trades of his own says so', async () => {
    const root = await page(historyPage, app, ['trades']);
    if (v.trades.length === 0) expect(root.querySelector('.empty')!.textContent).toBe('No trades yet');
  });
});

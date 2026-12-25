import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, simUntil, type LeagueFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { standingsView, summary } from '../views';
import type { App } from './app';
import { standingsPage } from './standings';

const fresh = () => newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
async function show(state: ReturnType<typeof fresh>, hash = '#/standings', top16 = false) {
  const root = document.createElement('div');
  const view = standingsView(state);
  if (top16) view.format = 'top16';
  const app = {
    client: { get: async () => view }, summary: summary(state),
    replaceAddress: (next: string) => { hash = next; },
  } as unknown as App;
  await standingsPage(app, root, hash.split('/').slice(2));
  const tables = root.querySelectorAll<HTMLTableElement>('table.data');
  return {
    hash: () => hash, tables,
    more: root.querySelector<HTMLButtonElement>('.league-views button')!,
    get links() { return [...root.querySelectorAll<HTMLAnchorElement>('.league-views a')].map(a => a.hash); },
    sort: (key: string, i = 0) => tables[i]!.querySelector<HTMLButtonElement>('th[data-key="' + key + '"] button')!.click(),
  };
}

describe('Standings view', () => {
  it('retains more stats and sorts fresh results after Advance without changing a fresh visit', async () => {
    const state = fresh();
    const page = await show(state);
    page.more.click();
    page.sort('pts');
    expect(page.links.every(h => h.endsWith('/more'))).toBe(true);
    expect(page.hash()).toBe('#/standings/Pacific/more/0-pts-desc');
    const next = simUntil(state, simulateQuick, 'week');
    const again = await show(next, page.hash());
    expect(again.more.getAttribute('aria-pressed')).toBe('true');
    const points = [...again.tables[0]!.tBodies[0]!.rows].map(r => Number(r.querySelector('.strong')!.textContent));
    expect(points).toEqual(standingsView(next).rows.filter(r => r.division === 'Pacific').map(r => r.pts).sort((a, b) => b - a));
    again.sort('pts');
    again.more.click();
    expect(again.hash()).toBe('#/standings/Pacific/0-pts-asc');
    expect(again.links.every(h => !h.endsWith('/more'))).toBe(true);
    const clean = await show(next);
    expect(clean.more.getAttribute('aria-pressed')).toBe('false');
    expect(clean.tables[0]!.querySelector('[aria-sort]')).toBeNull();
  });

  it('restores only the tables sorted in a multi-division view', async () => {
    const state = fresh();
    const page = await show(state, '#/standings/division/more');
    page.sort('rw', 3);
    page.sort('club', 0);
    const again = await show(state, page.hash());
    expect([...again.tables].map(t => t.querySelector<HTMLElement>('th[aria-sort]')?.dataset.key))
      .toEqual(['club', undefined, undefined, 'rw']);
  });

  it('ignores unsupported sorts and division routes in a top 16 league', async () => {
    const page = await show(fresh(), '#/standings/Pacific/0-l10-desc', true);
    expect(page.links).toEqual(['#/standings/league']);
    expect(page.tables[0]!.querySelector('[aria-sort]')).toBeNull();
    page.sort('gp');
    expect(page.hash()).toBe('#/standings/league/0-gp-desc');
  });
});

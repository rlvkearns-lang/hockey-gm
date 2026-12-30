import { expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, simUntil } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { home } from '../views';
import { linesView, rosterView } from '../views-club';
import type { App } from './app';
import { homePage } from './home';
import { linesPage } from './lines';
import { rosterPage } from './roster';
import { FILE } from './test-rig';

it('keeps one Home table visible, including on the next visit, and hides health when nobody is out', async () => {
  const view = home(newLeague(FILE, 'VAN', 7));
  const app = { client: { get: async () => view } } as unknown as App;
  const root = document.createElement('div');
  await homePage(app, root);
  expect(root.querySelector('.home-medical')).toBeNull();
  const pressed = () => root.querySelector('.home-table-switch button[aria-pressed=true]')?.textContent;
  expect(pressed()).toBe('Standings');
  root.querySelector<HTMLButtonElement>('.home-table-switch button:last-child')!.click();
  expect(pressed()).toBe('Team scoring');
  root.replaceChildren();
  await homePage(app, root);
  expect(pressed()).toBe('Team scoring');
  expect(root.querySelectorAll('.home-tables > :not(.home-table-switch):not([hidden])')).toHaveLength(1);
});

it('keeps Home, the lineup report and roster in agreement after reloading a week with injuries', async () => {
  const season = simUntil(newLeague(FILE, 'VAN', 7, { injuries: true }), simulateQuick, 'week');
  const c = season.health!.cases.find(i => i.cleared > season.day && i.day < season.day && !i.id.startsWith('emergency-'))!;
  const st = loadFromJson(saveToJson({ ...season, userClub: c.team }));
  const view = home(st);
  const lines = linesView(st);
  const roster = rosterView(st);
  expect(view.out).toBeGreaterThan(0);
  expect(view.out).toBe(lines.injured?.length);
  const app = { client: { get: async ({ kind }: { kind: string }) =>
    kind === 'home' ? view : kind === 'lines' ? lines : roster },
    statusEl: document.createElement('div'), summary: view.summary } as unknown as App;
  const root = document.createElement('div');
  await homePage(app, root);
  expect(root.querySelector('.home-medical')?.getAttribute('href')).toBe('#/lines/injuries');
  expect(root.textContent).not.toContain(c.diagnosis);
  root.replaceChildren();
  await linesPage(app, root);
  expect(root.querySelector('.medical-list[open]')).toBeNull();
  for (const page of [linesPage, rosterPage]) {
    root.replaceChildren();
    await page(app, root, page === linesPage ? ['injuries'] : []);
    const report = root.querySelector('.medical-list[open]')!;
    expect(report.textContent).toContain(c.name);
    expect(report.textContent).toContain(c.diagnosis);
    expect(report.textContent).toContain('Est. return');
    expect(report.querySelector('.injury-history')?.getAttribute('href')).toBe('#/schedule/club/injuries');
  }
}, 30000);

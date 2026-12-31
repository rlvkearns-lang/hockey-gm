/** Champions, awards and records are tabs of History; an address from before still opens them, and a player opened from one goes back to it. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import recordsJson from '@hockey/data/records.json';
import type { CareersFile, LeagueFile, RecordsFile } from '@hockey/league';
import type { FromWorker, Request } from '../protocol';
import { NAV } from './nav';
import { createHandler } from '../worker';
import { historyPage } from './history';
import { playerPage } from './player';
import type { App } from './app';

const handler = createHandler(undefined, leagueJson as unknown as LeagueFile, careersJson as unknown as CareersFile, recordsJson as unknown as RecordsFile);
let n = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};
call({ type: 'new', club: 'VAN', seed: 3 } as never);
const app = { client: { get: async (view: unknown) => call({ type: 'get', view } as never) }, summary: null, from: { hash: '#/history/awards', label: 'History' }, setSummary() {}, status() {}, refresh() {} } as unknown as App;

describe('the record tabs of History', () => {
  it('is in the menu with the pages about the league', () => {
    const i = NAV.findIndex((x) => x.route === 'history');
    expect(NAV[i]).toMatchObject({ label: 'History', group: 'LEAGUE' });
  });
  it('champions, awards and records tabs', async () => {
    const a = document.createElement('div');
    await historyPage(app, a, ['champions']);
    expect(a.querySelector('h1')!.textContent).toBe('History');
    expect([...a.querySelectorAll('nav.tabs a')].map((x) => x.textContent)).toEqual(['Seasons', 'Drafts', 'Trades', 'Champions', 'Awards', 'Records']);
    expect(a.querySelector('tbody tr')!.textContent).toContain('Carolina Hurricanes');
    const b = document.createElement('div');
    await historyPage(app, b, ['awards']);
    const pick = b.querySelector<HTMLSelectElement>('select')!;
    expect(pick.options.length).toBe(13);
    pick.value = 'hart'; pick.dispatchEvent(new Event('change'));
    expect(b.querySelector('tbody tr')!.textContent).toContain('Nikita Kucherov');
    const c = document.createElement('div');
    await historyPage(app, c, ['records']);
    expect(c.querySelectorAll('section.panel')).toHaveLength(6);
    expect(c.textContent).toContain('215');
    const btns = [...c.querySelectorAll<HTMLButtonElement>('.seg button')];
    expect(btns.map((x) => x.textContent)).toEqual(['Single season', 'Career']);
    btns[1]!.click();
    expect(c.textContent).toContain('2857');
    expect(c.querySelectorAll('section.panel')).toHaveLength(6);
  });
  it('a player opened from Records goes back to History', async () => {
    const r = document.createElement('div');
    await playerPage(app, r, ['8478402']);
    const a = r.querySelector('p.back a')!;
    expect(a.textContent).toBe('‹ History');
    expect(a.getAttribute('href')).toBe('#/history/awards');
  });
});

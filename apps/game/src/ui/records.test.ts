/** The Records page draws its three tabs and the switch; a player opened from it goes back to Records. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import recordsJson from '@hockey/data/records.json';
import type { CareersFile, LeagueFile, RecordsFile } from '@hockey/league';
import type { FromWorker, Request } from '../protocol';
import { NAV } from './nav';
import { createHandler } from '../worker';
import { recordsPage } from './records';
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
const app = { client: { get: async (view: unknown) => call({ type: 'get', view } as never) }, summary: null, from: { hash: '#/records/awards', label: 'Records' }, setSummary() {}, status() {}, refresh() {} } as unknown as App;

describe('records page', () => {
  it('is in the menu after Stats', () => {
    const i = NAV.findIndex((x) => x.route === 'records');
    expect(NAV[i]).toMatchObject({ label: 'Records', group: 'LEAGUE' });
    expect(NAV[i - 1]!.route).toBe('stats');
  });
  it('champions, awards and records tabs', async () => {
    const a = document.createElement('div');
    await recordsPage(app, a, []);
    expect(a.querySelector('h1')!.textContent).toBe('Records');
    expect([...a.querySelectorAll('nav.tabs a')].map((x) => x.textContent)).toEqual(['Champions', 'Awards', 'Records']);
    expect(a.querySelector('tbody tr')!.textContent).toContain('Carolina Hurricanes');
    const b = document.createElement('div');
    await recordsPage(app, b, ['awards']);
    const pick = b.querySelector<HTMLSelectElement>('select')!;
    expect(pick.options.length).toBe(13);
    pick.value = 'hart'; pick.dispatchEvent(new Event('change'));
    expect(b.querySelector('tbody tr')!.textContent).toContain('Nikita Kucherov');
    const c = document.createElement('div');
    await recordsPage(app, c, ['records']);
    expect(c.querySelectorAll('section.panel')).toHaveLength(6);
    expect(c.textContent).toContain('215');
    const btns = [...c.querySelectorAll<HTMLButtonElement>('.seg button')];
    expect(btns.map((x) => x.textContent)).toEqual(['Single season', 'Career']);
    btns[1]!.click();
    expect(c.textContent).toContain('2857');
    expect(c.querySelectorAll('section.panel')).toHaveLength(6);
  });
  it('a player opened from Records goes back to Records', async () => {
    const r = document.createElement('div');
    await playerPage(app, r, ['8478402']);
    const a = r.querySelector('p.back a')!;
    expect(a.textContent).toBe('‹ Records');
    expect(a.getAttribute('href')).toBe('#/records/awards');
  });
});

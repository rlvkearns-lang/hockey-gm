/** A player page opened with nothing remembered (a reload, a pasted link) keeps the old back link. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { skaterTotals, type LeagueFile } from '@hockey/league';
import type { FromWorker, Request } from '../protocol';
import { createHandler } from '../worker';
import { playerPage } from './player';
import type { App } from './app';

const handler = createHandler(undefined, leagueJson as unknown as LeagueFile);
let id = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};

describe('player back link with nothing remembered', () => {
  it('reads Your team and goes to the roster', async () => {
    call({ type: 'new', club: 'VAN', seed: 3 } as never);
    call({ type: 'sim', stop: 'week' } as never);
    const pid = skaterTotals(handler.state()!, { playoffs: false }).find((r) => r.club === 'VAN')!.id;
    const app = { client: { get: async (view: unknown) => call({ type: 'get', view } as never) }, summary: null, from: null, setSummary() {}, status() {}, refresh() {} } as unknown as App;
    const root = document.createElement('div');
    await playerPage(app, root, [pid]);
    const a = root.querySelector('p.back a')!;
    expect(a.textContent).toBe('‹ Your team');
    expect(a.getAttribute('href')).toBe('#/roster');
  });
});

describe('a retired man\'s back link', () => {
  const retired = { id: '8470000', name: 'Old Man', position: 'C', age: 38, overall: 70, club: 'VAN', mine: false, retired: true, awards: [], career: { columns: ['Season', 'Team', 'GP'], regular: [], playoffs: [] } };
  const open = async (from: { hash: string; label: string } | null) => {
    const app = { client: { get: async () => retired }, summary: null, from, setSummary() {}, status() {}, refresh() {} } as unknown as App;
    const root = document.createElement('div');
    await playerPage(app, root, [retired.id]);
    return root.querySelector('p.back a')!;
  };
  it('restores Awards when available, otherwise returns to Career after retirement', async () => {
    const addresses: string[] = [];
    const root = document.createElement('div');
    const player = { ...retired, awards: [{ season: '2027-28', label: 'Hart', place: '1' }] };
    const app = { client: { get: async () => player },
      replaceAddress: (hash: string, owner: HTMLElement) => { expect(owner).toBe(root); addresses.push(hash); },
    } as unknown as App;
    const active = () => root.querySelector('.profile-nav [aria-pressed=true]')?.textContent;
    await playerPage(app, root, [player.id, 'awards']);
    expect(active()).toBe('Awards');
    expect(root.querySelector('.pl-main > :not([hidden]) h2')?.textContent).toBe('Awards');
    expect(addresses).toEqual([]);
    root.querySelector<HTMLButtonElement>('[data-view=Career]')!.click();
    expect(active()).toBe('Career');
    expect(addresses).toEqual(['#/player/8470000']);
    root.replaceChildren();
    await playerPage(app, root, [player.id, 'game-log']);
    expect(active()).toBe('Career');
    expect(addresses).toEqual(['#/player/8470000', '#/player/8470000']);
  });
  it('returns to the page he was opened from', async () => {
    const a = await open({ hash: '#/records/awards', label: 'Records' });
    expect(a.textContent).toBe('\u2039 Records');
    expect(a.getAttribute('href')).toBe('#/records/awards');
  });
  it('reads Home with nothing remembered', async () => {
    const a = await open(null);
    expect(a.textContent).toBe('\u2039 Home');
    expect(a.getAttribute('href')).toBe('#/home');
  });
});

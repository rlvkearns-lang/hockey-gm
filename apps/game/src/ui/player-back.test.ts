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

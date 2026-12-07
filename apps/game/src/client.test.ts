/** A worker that dies after it has started: every waiting and later request is rejected, and the page is told once. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { Client } from './client';

class DyingWorker extends EventTarget {
  posted: { id: number; type: string }[] = [];
  terminate(): void { /* nothing */ }
  postMessage(m: { id: number; type: string }): void {
    this.posted.push(m);
    // The first request (init) is answered; a later one makes the worker die without a reply.
    if (m.type === 'init') queueMicrotask(() => this.dispatchEvent(Object.assign(new Event('message'), { data: { id: m.id, ok: true, data: null } })));
    else queueMicrotask(() => this.dispatchEvent(Object.assign(new Event('error'), { message: 'out of memory' })));
  }
}

describe('a worker that dies after it has started', () => {
  it('rejects the waiting request and every later one, and says so once', async () => {
    const w = new DyingWorker();
    let told = 0;
    const c = new Client({ file: leagueJson as unknown as LeagueFile, makeWorker: () => w as unknown as Worker, onDead: () => { told++; } });
    await new Promise((r) => setTimeout(r, 10));
    await expect(c.sim('week')).rejects.toThrow(/worker failed/);
    await expect(c.get({ kind: 'home' })).rejects.toThrow(/worker failed/);
    await expect(c.newGame('VAN', 1)).rejects.toThrow(/worker failed/);
    expect(told).toBe(1);
    expect(w.posted.length).toBe(2);
  });
});

/** A worker that dies after it has started: every waiting and later request is rejected, and the page is told once. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { Client } from './client';
import { forgetTradeDraft, readTradeDraft, saveTradeDraft } from './trade-draft';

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

describe('the page-side fallback', () => {
  it('runs the off-season request and view like the worker: end the season, read the summer, start the next one', async () => {
    const c = new Client({ file: leagueJson as unknown as LeagueFile });
    await c.newGame('TOR', 21);
    const r = await c.sim('end');
    expect(r.summary).toMatchObject({ phase: 'offseason', nextSeason: '2027-28' });
    expect((await c.get({ kind: 'offseason' })).next).toBe('2027-28');
    await expect(c.sim('week')).rejects.toThrow(/off-season/);
    await expect(c.nextSeason()).rejects.toThrow('the draft is not finished');
    await c.draftSim('end');
    await expect(c.nextSeason()).rejects.toThrow('the summer is not finished');
    await c.marketSim();
    const s = await c.nextSeason();
    expect(s).toMatchObject({ season: '2027-28', phase: 'regular', nextSeason: null });
  }, 60_000);
});

describe('a new game or a load', () => {
  it('drops the Trades page\'s draft', async () => {
    const c = new Client({ file: leagueJson as unknown as LeagueFile });
    const app = {};
    saveTradeDraft(app, 'k', { team: 'TOR', gives: [], gets: [], loaded: null, origin: null, labels: [] });
    expect(readTradeDraft(app, 'k')).not.toBeNull();
    await c.newGame('TOR', 21);
    expect(readTradeDraft(app, 'k')).toBeNull();
    saveTradeDraft(app, 'k', { team: 'TOR', gives: [], gets: [], loaded: null, origin: null, labels: [] });
    const json = await c.get({ kind: 'save' });
    await c.load(json as unknown as string);
    expect(readTradeDraft(app, 'k')).toBeNull();
    forgetTradeDraft();
  });
});

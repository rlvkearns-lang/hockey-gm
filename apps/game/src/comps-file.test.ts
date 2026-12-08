/** The past players file reaches the worker beside the league file and stays out of the state and the save. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { CompsFile } from '@hockey/data';
import type { LeagueFile } from '@hockey/league';
import { compsFile } from './comps-file';
import { Client } from './client';
import type { FromWorker, Request, Summary, ToWorker } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;

class Recorder extends EventTarget {
  posted: ToWorker[] = [];
  terminate(): void { /* nothing */ }
  postMessage(m: ToWorker): void {
    this.posted.push(m);
    queueMicrotask(() => this.dispatchEvent(Object.assign(new Event('message'), { data: { id: m.id, ok: true, data: null } })));
  }
}

function setup(comps?: CompsFile) {
  const handler = createHandler(undefined, null, undefined, undefined, undefined, comps);
  const posted: FromWorker[] = [];
  let id = 0;
  const call = <T,>(msg: Request): T => {
    const n = ++id;
    handler.handle({ ...msg, id: n }, (m) => posted.push(m));
    const reply = posted.find((m) => m.type === 'reply' && m.id === n);
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}

describe('the past players file in the game', () => {
  it('is the bundled comps file', () => {
    expect(compsFile.through).toBe('2025-26');
    expect(compsFile.players.length).toBeGreaterThan(400);
  });

  it('goes to the worker in the init message', async () => {
    const w = new Recorder();
    new Client({ file: FILE, comps: compsFile, makeWorker: () => w as unknown as Worker });
    await new Promise((r) => setTimeout(r, 5));
    const init = w.posted.find((m) => m.type === 'init');
    expect(init).toMatchObject({ type: 'init', comps: compsFile });
    const w2 = new Recorder();
    new Client({ file: FILE, makeWorker: () => w2 as unknown as Worker });
    await new Promise((r) => setTimeout(r, 5));
    expect(w2.posted.find((m) => m.type === 'init')).not.toHaveProperty('comps');
  });

  it('is held by the worker, and answers a view after init with the file given and without it', () => {
    const given = setup();
    given.call({ type: 'init', file: FILE, comps: compsFile });
    expect(given.handler.comps()).toBe(compsFile);
    expect(given.call<unknown[]>({ type: 'get', view: { kind: 'clubs' } }).length).toBe(32);
    const without = setup();
    without.call({ type: 'init', file: FILE });
    expect(without.handler.comps()).toBeNull();
    expect(without.call<unknown[]>({ type: 'get', view: { kind: 'clubs' } }).length).toBe(32);
  });

  it('is held by the page-side fallback the same way', async () => {
    const { handler } = setup(compsFile);
    expect(handler.comps()).toBe(compsFile);
  });

  it('is never in the state or a save', () => {
    const { handler, call } = setup();
    call({ type: 'init', file: FILE, comps: compsFile });
    call<Summary>({ type: 'new', club: 'VAN', seed: 3 });
    const text = call<string>({ type: 'get', view: { kind: 'save' } });
    expect(JSON.stringify(handler.state())).not.toContain('Wayne Gretzky');
    // The league invents men's names, so a few past names may recur by chance: no player's whole entry, and no famous name, is in the text.
    for (const p of compsFile.players) expect(text.includes(JSON.stringify(p)), p[0]).toBe(false);
    for (const name of ['Wayne Gretzky', 'Mario Lemieux', 'Dominik Hasek', 'Paul Coffey', 'Bob Gainey']) expect(text.includes(name), name).toBe(false);
    expect(Object.keys(handler.state()!)).not.toContain('comps');
  });
});

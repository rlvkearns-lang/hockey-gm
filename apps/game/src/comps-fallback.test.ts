/** With no worker at all, the page runs the league itself and the handler it builds holds the past players file. */
import { describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { compsFile } from './comps-file';
import { Client } from './client';

const made: unknown[][] = [];
vi.mock('./worker', async (orig) => {
  const m = await orig<typeof import('./worker')>();
  return { ...m, createHandler: (...args: Parameters<typeof m.createHandler>) => { made.push(args); const h = m.createHandler(...args); return h; } };
});

describe('the page-side fallback', () => {
  it('holds the past players file when the worker cannot be made', async () => {
    let fell = '';
    const c = new Client({ file: leagueJson as unknown as LeagueFile, comps: compsFile, makeWorker: () => { throw new Error('Worker is blocked'); }, onFallback: (why) => { fell = why; } });
    const clubs = await c.get({ kind: 'clubs' });
    expect(fell).toContain('could not be created');
    expect(clubs.length).toBe(32);
    expect(made.length).toBe(1);
    expect(made[0]![5]).toBe(compsFile);
  });
});

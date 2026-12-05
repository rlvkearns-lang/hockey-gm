import { describe, it, expect } from 'vitest';
import { runGames, runGamesSync } from '../scripts/pool';
import { clearPlayerCaches } from '../src/index';
import { createGame } from '../src/game';
import { generateTeam } from '../src/roster-gen';
import type { GameSetup } from '../src/types';

type Hashed = { seed: number; ticks: number; hash: string };

/**
 * Calibration games 1 to 4 cut short at unequal lengths (game 1 longest, so the workers finish out of job order), then
 * game 1 again: rosters that differ game to game and share their player ids (H-1.., A-1..).
 */
const JOBS = [{ seed: 1, args: { ticks: 6000 } }, { seed: 2, args: { ticks: 1500 } }, { seed: 3, args: { ticks: 3000 } }, { seed: 4, args: { ticks: 500 } }, { seed: 1, args: { ticks: 6000 } }];

describe('the game pool (runGames)', () => {
  let here: Hashed[] = [];
  it('(a) four threads give the same results, in job order, as one thread, though the jobs finish out of order', async () => {
    here = await runGames<Hashed>(JOBS, 'hash', { threads: 1 });
    const four = await runGames<Hashed>(JOBS, 'hash', { threads: 4 });
    expect(four.map((r) => r.seed)).toEqual([1, 2, 3, 4, 1]);
    expect(four).toEqual(here);
  }, 120_000);

  it('(b) two rosters with the same player ids in one thread: A, B, then A again play as each alone in a fresh worker', async () => {
    if (here.length === 0) here = await runGames<Hashed>(JOBS, 'hash', { threads: 1 });
    const [freshA] = await runGames<Hashed>([JOBS[0]!], 'hash', { threads: 2 });
    const [freshB] = await runGames<Hashed>([JOBS[1]!], 'hash', { threads: 2 });
    expect(here[0]!.hash).not.toBe(here[1]!.hash);
    expect(here[0]!.hash).toBe(freshA!.hash);
    expect(here[4]!.hash).toBe(freshA!.hash);
    expect(here[1]!.hash).toBe(freshB!.hash);
  }, 120_000);
});

/** FNV-1a over a game's first `ticks` ticks of events and skater positions. */
function hashOf(setup: GameSetup, ticks: number): string {
  const g = createGame(setup);
  let h = 0x811c9dc5;
  const add = (s: string): void => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  for (let t = 0; t < ticks && !g.done; t++) {
    g.step();
    add(JSON.stringify(g.drainEvents()));
    for (const s of g.state.skaters) add(`${s.pos.x},${s.pos.y}`);
  }
  return h.toString(16);
}

describe('the pool when a worker dies', () => {
  it('(d) the synchronous pool throws, naming the cause, when its worker fails at once (no hang)', () => {
    const dead = new URL('data:text/javascript,throw new Error("dead on arrival")');
    const t0 = performance.now();
    expect(() => runGamesSync([{ seed: 1 }, { seed: 2 }], 'measure', { threads: 2, worker: dead })).toThrow(/dead on arrival/);
    expect(performance.now() - t0).toBeLessThan(10_000);
  }, 60_000);
});

describe('clearPlayerCaches', () => {
  it('after a player def is changed between games, clearing the caches plays as a fresh copy of the def would', () => {
    const setup = (): GameSetup => ({ home: generateTeam(3, 'Home', 'H'), away: generateTeam(4, 'Away', 'A'), seed: 5, chemistry: [] });
    const s = setup();
    hashOf(s, 6000);
    // A season step changes men's weight and speed on the same objects (the engine itself never does this).
    for (const p of [...s.home.players, ...s.away.players]) {
      if (p.position === 'G') continue;
      const m = p as { weightKg: number; attrs: typeof p.attrs };
      m.weightKg += 25;
      m.attrs = { ...p.attrs, speed: Math.min(99, p.attrs.speed + 25), agility: Math.max(1, p.attrs.agility - 25) };
    }
    const copy = structuredClone(s);
    clearPlayerCaches();
    expect(hashOf(s, 6000)).toBe(hashOf(copy, 6000));
  }, 120_000);
});

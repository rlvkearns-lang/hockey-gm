import { describe, it, expect } from 'vitest';
import { runGames } from '../scripts/pool';
import { clearPlayerCaches } from '../src/index';
import { createGame } from '../src/game';
import { generateTeam } from '../src/roster-gen';
import type { GameSetup } from '../src/types';
import type { GameRecord } from './helpers';

/** A record without its wall time (the one field that is not play). */
const play = ({ ms: _ms, ...r }: GameRecord): Omit<GameRecord, 'ms'> => r;

describe('the game pool (runGames)', () => {
  it('(a) four threads give the same records, in job order, as one thread (seeds 1-8)', async () => {
    const jobs = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ({ seed }));
    const four = await runGames<GameRecord>(jobs, 'measure', { threads: 4 });
    const one = await runGames<GameRecord>(jobs, 'measure', { threads: 1 });
    expect(four.map((r) => r.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(four.map(play)).toEqual(one.map(play));
  }, 300_000);

  it('(b) two rosters with the same player ids in one process: A, B, then A again play as each alone in a fresh worker', async () => {
    // Calibration games 1 and 2: different generated rosters whose ids are the same (H-1.., A-1..).
    const here = await runGames<GameRecord>([{ seed: 1 }, { seed: 2 }, { seed: 1 }], 'measure', { threads: 1 });
    const [freshA] = await runGames<GameRecord>([{ seed: 1 }], 'measure', { threads: 2 });
    const [freshB] = await runGames<GameRecord>([{ seed: 2 }], 'measure', { threads: 2 });
    expect(Object.keys(here[0]!.types).sort()).toEqual(Object.keys(here[1]!.types).sort());
    expect(here[0]!.eventHash).not.toBe(here[1]!.eventHash);
    expect(here[0]!.eventHash).toBe(freshA!.eventHash);
    expect(here[2]!.eventHash).toBe(freshA!.eventHash);
    expect(here[1]!.eventHash).toBe(freshB!.eventHash);
  }, 300_000);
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

/**
 * TUNING.ratingScale multiplies every per-rating-point slope: 1 is the tuned model, 0 makes ratings count for nothing,
 * between scales the spread of results between better and worse clubs.
 */
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { simulateQuick, TUNING } from '../src/index';
import type { SimTeam } from '../src/types';
import { averageTeam, plusAll, renamed } from './helpers';

const tuning = TUNING as unknown as { ratingScale: number };
afterEach(() => { tuning.ratingScale = 1; });

const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');

/** The home side's win share over `n` games. */
function winShare(home: SimTeam, away: SimTeam, n: number): number {
  let w = 0;
  for (let seed = 1; seed <= n; seed++) if (simulateQuick({ home, away, seed, kind: 'regular' }).winner === 'home') w++;
  return w / n;
}

describe('TUNING.ratingScale', () => {
  it('at 1 gives exactly the pinned results of the tuned model', () => {
    expect(TUNING.ratingScale).toBe(1);
    const h = createHash('sha256');
    for (let seed = 1; seed <= 50; seed++) h.update(JSON.stringify(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' })));
    // Fingerprint of these 50 games' results as of Task 6 (flatter line shares, the top power-play unit's share, hits and
    // takeaways by the unit's habit-weighted mean, the short-handed side's attempts, 3-on-3 danger, the shootout's slope and base).
    expect(h.digest('hex')).toBe('793b1e4d77f506ffc2c277c7661b633e9e8265b336f9f534c5625e5b9b4e4492');
  });

  it('at 0 makes ratings count for nothing; at 0.5 the better club wins between the two', () => {
    const base = renamed(HOME, 'BAS');
    const better = plusAll(HOME, 3);
    const N = 2000;
    tuning.ratingScale = 0;
    const atZero = winShare(better, base, N);
    // Same habits and badges, ratings 3 points apart: with the scale at 0 the games are the same game.
    const same = winShare(HOME, base, N);
    expect(atZero).toBe(same);
    tuning.ratingScale = 1;
    const atOne = winShare(better, base, N);
    tuning.ratingScale = 0.5;
    const atHalf = winShare(better, base, N);
    console.log(`win share of a +3 club: scale 0 ${atZero}, 0.5 ${atHalf}, 1 ${atOne}`);
    expect(atOne).toBeGreaterThan(atZero);
    expect(atHalf).toBeGreaterThan(atZero);
    expect(atHalf).toBeLessThan(atOne);
  });
});

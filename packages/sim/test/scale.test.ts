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
    // Fingerprint of these 50 games' results as of Task 6 fix round 1 (line shares .275/.26/.245/.22; the power play's
    // units by the role value at .76/.24; the kill's composite and clears slope; short-handed attempts .395; blocks,
    // 3-on-3 danger and the shootout's base).
    expect(h.digest('hex')).toBe('76c5e552d0cbddd45a8ea4ae81444f1fb8380d8224e71837b4cb2a357f93d405');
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

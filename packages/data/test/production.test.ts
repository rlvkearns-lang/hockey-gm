/** Production in the overall (Task 11 fix round 2): on the scale of the group's readings, blended at TUNING.production.share. */
import { describe, expect, it } from 'vitest';
import { productionPercentiles, productionReadings } from '../src/build';
import type { Target } from '../src/calibrate';
import { TUNING } from '../src/tuning';

const target = (goals: number, assists: number) => ({ goals: goals / 60, assists: assists / 60 } as Target);

describe('production', () => {
  it('ranks goals and assists a 60 minutes, goals counting more than assists', () => {
    const t = [target(1, 1), target(0.5, 1), target(1, 0.5), target(0.2, 0.2)];
    const p = productionPercentiles(t, [true, true, true, true]);
    expect(p[0]!).toBeGreaterThan(p[2]!);
    expect(p[2]!).toBeGreaterThan(p[1]!);
    expect(p[1]!).toBeGreaterThan(p[3]!);
    expect(TUNING.production.goals).toBeGreaterThan(TUNING.production.assists);
  });

  it("puts production on the group's scale of readings: the median at the median reading, the order kept", () => {
    const readings = new Map([['a', 60], ['b', 70], ['c', 80], ['d', 65], ['e', 75]]);
    const pct = new Map([['a', 0.5], ['b', 0.1], ['c', 0.9], ['x', 0.99]]);
    const out = productionReadings(pct, readings, ['a', 'b', 'c', 'd', 'e']);
    expect(out.get('a')).toBeCloseTo(70, 10);
    expect(out.get('b')!).toBeLessThan(out.get('a')!);
    expect(out.get('c')!).toBeGreaterThan(out.get('a')!);
    // Never past the group's best reading.
    expect(out.get('x')).toBe(80);
  });
});

/** The pieces of a rating: the curve, the pull to the mean, percentiles, and the goalie mapping. */
import { describe, expect, it } from 'vitest';
import { mapLevel } from '@hockey/sim';
import { curve, percentiles, prior, shrunk, type Stat } from '../src/rates';
import { goalFactor, ratingForRatio } from '../src/goalie-ratings';
import type { SkaterSeason } from '../src/load';

describe('the rating curve', () => {
  it('puts the median at 68, the 90th percentile at 85 and the best at about 97', () => {
    // On the tuned scale; the shown one is moved by the sim's RATING_MAP (Task 12).
    expect(curve(0.5)).toBeCloseTo(mapLevel(68), 10);
    expect(curve(0.9)).toBeCloseTo(mapLevel(85), 10);
    expect(curve(499.5 / 500)).toBeGreaterThan(mapLevel(96));
    expect(curve(1)).toBeCloseTo(mapLevel(97), 10);
    for (let p = 0; p < 1; p += 0.01) expect(curve(p + 0.01)).toBeGreaterThanOrEqual(curve(p));
  });
});

describe('a rate pulled to the mean', () => {
  const stat: Stat = { num: (s) => s.goals, den: (s) => s.shots, k: 300 };
  const season = (goals: number, shots: number) => ({ goals, shots } as SkaterSeason);
  it('moves by n / (n + k), n the plain sum; the rate blends this season at 1.5 times', () => {
    expect(shrunk({ cur: undefined, prev: season(30, 300) }, stat, 0.1)).toBeCloseTo((30 + 30) / 600, 10);
    expect(shrunk({ cur: season(10, 100), prev: undefined }, stat, 0.1)).toBeCloseTo((10 + 30) / 400, 10);
    // Rate (1.5 * 20 + 10) / (1.5 * 100 + 200) = 40 / 350, n = 300.
    expect(shrunk({ cur: season(20, 100), prev: season(10, 200) }, stat, 0.1)).toBeCloseTo((300 * (40 / 350) + 30) / 600, 10);
    expect(shrunk({ cur: undefined, prev: undefined }, stat, 0.1)).toBeCloseTo(0.1, 10);
  });
});

describe('the replacement-level prior', () => {
  const stat: Stat = { num: (s) => s.goals, den: (s) => s.shots, k: 50 };
  const man = (goals: number, shots: number, toiPerGame: number) => ({ cur: undefined, prev: { gp: 10, toi: 10 * toiPerGame, goals, shots } as SkaterSeason });
  // Four regulars (rates .08, .10, .12, .14; 16-18 minutes a game, lower quartile 16) and low-ice-time men (9 minutes).
  const regulars = [man(8, 100, 960), man(10, 100, 960), man(12, 100, 1020), man(14, 100, 1080)];
  it("is the low-ice-time men's pooled rate, capped at the regulars' median", () => {
    const group = [...regulars, man(3, 60, 540), man(3, 40, 540)];
    const regular = [true, true, true, true, false, false];
    expect(prior(group, regular, stat)).toBeCloseTo(6 / 100, 10);
    const hot = [...regulars, man(30, 60, 540), man(20, 40, 540)];
    expect(prior(hot, regular, stat)).toBeCloseTo(0.11, 10);
  });
  it("is the regulars' median when the low-ice-time men have too little to read", () => {
    expect(prior([...regulars, man(1, 10, 540)], [true, true, true, true, false], stat)).toBeCloseTo(0.11, 10);
  });
});

describe('percentiles', () => {
  it('place values among the reference, ties sharing one', () => {
    expect(percentiles([1, 2, 2, 3], [1, 2, 2, 3])).toEqual([1 / 5, 2.5 / 5, 2.5 / 5, 4 / 5]);
    expect(percentiles([0, 10], [1, 2, 3])).toEqual([0.5 / 4, 3.5 / 4]);
  });
});

describe('the goalie mapping', () => {
  it('gives the centre at the league save percentage and falls as the rating rises', () => {
    expect(ratingForRatio(1)).toBeCloseTo(mapLevel(68), 6);
    expect(ratingForRatio(0.9)).toBeGreaterThan(mapLevel(68));
    expect(ratingForRatio(1.1)).toBeLessThan(mapLevel(68));
    expect(goalFactor(mapLevel(80))).toBeLessThan(goalFactor(mapLevel(60)));
  });
});

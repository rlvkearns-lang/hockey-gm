/**
 * Task 12 (T12.2): the shown rating scale is the tuned one moved by RATING_MAP (new = 99 - 0.7 * (99 - old)), stored to one
 * decimal. The sim reads a shown rating back to the tuned scale, so it plays exactly the games it played before.
 */
import { describe, expect, it } from 'vitest';
import { generateTeam } from '@hockey/engine';
import { RATING_MAP, TUNING, mapDiff, mapLevel, tuned } from '../src/index';
import { goalieRates, skaterRates, up, down } from '../src/ratings';
import { simulateQuick } from '../src/game';
import { averageTeam } from './helpers';

const oldUp = (r: number, slope: number) => Math.max(TUNING.minFactor, 1 + slope * (r - 70));
const oldDown = (r: number, slope: number) => Math.max(TUNING.minFactor, 1 - slope * (r - 70));
const stored = (old: number) => Math.round(mapLevel(old) * 10) / 10;

describe('the rating map', () => {
  it('is 99 - 0.7 * (99 - old), keeps 99, and a stored one-decimal rating reads back as the whole tuned one', () => {
    expect(RATING_MAP).toEqual({ anchor: 99, factor: 0.7 });
    expect(mapLevel(97)).toBeCloseTo(97.6, 12);
    expect(mapLevel(70)).toBeCloseTo(78.7, 12);
    expect(mapLevel(51)).toBeCloseTo(65.4, 12);
    expect(mapDiff(10)).toBeCloseTo(7, 12);
    for (let r = 1; r <= 99; r++) expect(tuned(stored(r))).toBe(r);
    expect(TUNING.neutral).toBe(70);
  });

  it('up and down of a stored rating, read back, equal the old factor exactly', () => {
    for (const r of [20, 43, 51, 60, 68, 70, 77, 85, 92, 97, 99]) {
      for (const s of [0.002, 0.0045, 0.006, 0.012, 0.024]) {
        expect(up(tuned(stored(r)), s)).toBe(oldUp(r, s));
        expect(down(tuned(stored(r)), s)).toBe(oldDown(r, s));
      }
    }
  });

  it('a club moved by the map reads back as the club before it (the pinned 50-game fingerprint in scale.test.ts is the old one)', () => {
    const old = generateTeam(7, 'Map', 'MAP', 74), moved = averageTeam(7, 'Map', 'MAP', 74);
    for (const p of old.players) {
      const q = moved.players.find((x) => x.id === p.id)!;
      for (const [k, v] of Object.entries(p.attrs)) expect(tuned((q.attrs as Record<string, number>)[k]!), `${p.id} ${k}`).toBe(v);
      for (const [k, v] of Object.entries(p.goalie ?? {})) expect(tuned((q.goalie as Record<string, number>)[k]!), `${p.id} ${k}`).toBe(v);
      expect(p.position === 'G' ? goalieRates(q).kindF : skaterRates(q).kindW.length).toBeDefined();
    }
  });
});

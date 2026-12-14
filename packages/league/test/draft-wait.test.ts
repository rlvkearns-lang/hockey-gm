/** How long a computer team takes with a pick: seeded, pure, whole seconds. */
import { describe, expect, it } from 'vitest';
import { pickWait } from '../src/index';
import { TUNING } from '../src/tuning';

const T = TUNING.draftClock;
const TEAMS = 32;
const roundOf = (overall: number): number => Math.floor((overall - 1) / TEAMS) + 1;
const band = (round: number): readonly [number, number] => (round === 1 ? T.wait.first : round <= 3 ? T.wait.early : T.wait.late);
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const all = seeds.flatMap((seed) => Array.from({ length: 224 }, (_, i) => ({ seed, overall: i + 1, round: roundOf(i + 1), ...pickWait(seed, 2027, i + 1, roundOf(i + 1)) })));
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const plain = (w: (typeof all)[number]): boolean => w.seconds >= band(w.round)[0] && w.seconds <= band(w.round)[1];

describe('pickWait', () => {
  it('is the same for the same four arguments', () => {
    expect(pickWait(3, 2027, 17, 1)).toEqual(pickWait(3, 2027, 17, 1));
    expect(pickWait(3, 2027, 17, 1)).not.toEqual(pickWait(4, 2027, 17, 1));
  });
  it('draws in a fixed order: one value pinned', () => {
    expect(pickWait(3, 2027, 17, 1)).toEqual({ seconds: 12, timeout: false });
  });
  it('is a whole number inside its round\'s band unless long or a time out, never over max plus extra', () => {
    for (const w of all) {
      expect(Number.isInteger(w.seconds)).toBe(true);
      expect(w.seconds).toBeLessThanOrEqual(T.long.max + T.timeout.extra);
      expect(w.seconds).toBeGreaterThanOrEqual(band(w.round)[0]);
      if (!plain(w)) expect(w.seconds > band(w.round)[1]).toBe(true);
    }
    const timeouts = all.filter((w) => w.timeout);
    expect(timeouts.length).toBeGreaterThan(0);
  });
  it('takes longer in round 1 than in rounds 2 and 3, and longer there than late', () => {
    const m = (f: (r: number) => boolean): number => mean(all.filter((w) => f(w.round)).map((w) => w.seconds));
    expect(m((r) => r === 1)).toBeGreaterThan(m((r) => r === 2 || r === 3));
    expect(m((r) => r === 2 || r === 3)).toBeGreaterThan(m((r) => r >= 4));
  });
  it('is long on 4% to 13% of the picks', () => {
    const long = all.filter((w) => !w.timeout && !plain(w));
    const share = long.length / all.length;
    expect(share).toBeGreaterThan(0.04);
    expect(share).toBeLessThan(0.13);
  });
  it('has a time out only in the first rounds, on 1% to 6% of their picks', () => {
    for (const w of all) if (w.round > T.timeout.rounds) expect(w.timeout).toBe(false);
    const early = all.filter((w) => w.round <= T.timeout.rounds);
    const share = early.filter((w) => w.timeout).length / early.length;
    expect(share).toBeGreaterThan(0.01);
    expect(share).toBeLessThan(0.06);
  });
  it('makes a whole draft of 224 picks take 20 to 40 minutes on average', () => {
    const totals = seeds.map((seed) => all.filter((w) => w.seed === seed).reduce((a, w) => a + w.seconds, 0) / 60);
    expect(mean(totals)).toBeGreaterThan(20);
    expect(mean(totals)).toBeLessThan(40);
  });
});

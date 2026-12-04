import { describe, it, expect } from 'vitest';
import { DEFAULT_DRIVE, controlOf, initialBody, movementOf, stepSkater, type Movement } from '../src/skating';
import { DT } from '../src/constants';
import { len } from '../src/vec';
import type { BodyState, SkaterState } from '../src/types';
import { at, def } from './helpers';

// Contact and flow, Task 4: the body between contacts. Balance, spin and wind, the fall and getting up.
const fresh = movementOf(def({}), 1);
type Man = { s: SkaterState; b: BodyState };
const man = (o: Partial<BodyState> = {}): Man => ({ s: at(0, 0), b: { ...initialBody(), ...o } });
const run = (x: Man, seconds: number, m: Movement = fresh): void => {
  for (let t = 0; t < Math.round(seconds / DT); t++) stepSkater(x.s, m, DT, DEFAULT_DRIVE, x.b);
};
/** Ticks until he is up (downT back to 0), at most 300. */
const ticksDown = (x: Man, m: Movement = fresh): number => {
  let n = 0;
  while (x.s.downT > 0 && n < 300) { stepSkater(x.s, m, DT, DEFAULT_DRIVE, x.b); n++; }
  return n;
};

describe('the body between contacts', () => {
  it('balance comes back: from 0.3 standing still he is steady (0.6) inside 0.5 s and whole inside 1.2 s', () => {
    const x = man({ bal: 0.3 });
    run(x, 0.5);
    expect(x.b.bal).toBeGreaterThanOrEqual(0.6);
    run(x, 0.7);
    expect(x.b.bal).toBe(1);
  });

  it('it comes back slower at speed and slower still while he is lurching', () => {
    const still = man({ bal: 0.3 }), fast = man({ bal: 0.3 }), jolted = man({ bal: 0.3, jolt: { x: 3, y: 0 } });
    fast.s.vel = { x: 8, y: 0 }; fast.s.target = { x: 200, y: 0 }; fast.s.speedCap = 1; still.s.speedCap = 0; jolted.s.speedCap = 0;
    run(still, 0.2); run(fast, 0.2); run(jolted, 0.2);
    expect(fast.b.bal).toBeLessThan(still.b.bal);
    expect(jolted.b.bal).toBeLessThan(still.b.bal);
  });

  it('a better balance rating regains it faster', () => {
    const hi = man({ bal: 0.2 }), lo = man({ bal: 0.2 });
    run(hi, 0.3, movementOf(def({ balance: 90 }), 1));
    run(lo, 0.3, movementOf(def({ balance: 40 }), 1));
    expect(hi.b.bal).toBeGreaterThan(lo.b.bal + 0.05);
  });

  it('off balance he has less control: at balance 0.3 he gains under 70% of the speed a set man gains on the first push', () => {
    const set = man(), off = man({ bal: 0.3 });
    for (const x of [set, off]) { x.s.target = { x: 200, y: 0 }; x.s.speedCap = 1; }
    stepSkater(set.s, fresh, DT, DEFAULT_DRIVE, set.b);
    stepSkater(off.s, fresh, DT, DEFAULT_DRIVE, off.b);
    expect(len(off.s.vel)).toBeLessThan(len(set.s.vel) * 0.7);
    expect(controlOf({ ...initialBody(), bal: 0.6 })).toBe(1);
    expect(controlOf({ ...initialBody(), bal: 0 })).toBe(0.25);
  });

  it('a fall is balance running out, and getting up is balance coming back: no fixed time', () => {
    const a = man({ bal: -0.05 }), b = man({ bal: -0.9 });
    stepSkater(a.s, fresh, DT, DEFAULT_DRIVE, a.b);
    stepSkater(b.s, fresh, DT, DEFAULT_DRIVE, b.b);
    expect(a.s.downT).toBeGreaterThan(0.3); expect(a.s.downT).toBeLessThan(0.8);
    expect(b.s.downT).toBeGreaterThan(1.3); expect(b.s.downT).toBeLessThan(2.5);
    expect(a.b.legs).toBe('down');
    const ta = ticksDown(a), tb = ticksDown(b);
    expect(tb).toBeGreaterThan(ta * 2);
    expect(a.b.bal).toBeGreaterThanOrEqual(0.35);
    expect(a.b.legs).toBe('stumble');
  });

  it('a second knock while he is down sets him back', () => {
    const x = man({ bal: -0.2 });
    run(x, 0.3);
    const before = x.s.downT;
    x.b.bal -= 0.4;
    stepSkater(x.s, fresh, DT, DEFAULT_DRIVE, x.b);
    expect(x.s.downT).toBeGreaterThan(before + 0.3);
  });

  it('a tired, winded man is slower up', () => {
    const tired = man({ bal: -0.3, wind: 0.2 }), rested = man({ bal: -0.3 });
    tired.s.energy = 0.2;
    stepSkater(tired.s, fresh, DT, DEFAULT_DRIVE, tired.b);
    stepSkater(rested.s, fresh, DT, DEFAULT_DRIVE, rested.b);
    const tiredTicks = ticksDown(tired), freshTicks = ticksDown(rested);
    expect(tiredTicks).toBeGreaterThan(freshTicks * 1.2);
  });

  it('spin turns him and dies out: 4 rad/s turns him 0.3 to 0.9 rad and is under 0.2 rad/s after 0.6 s', () => {
    const x = man({ spin: 4 });
    x.s.speedCap = 0;
    run(x, 0.6);
    expect(Math.abs(x.s.facing)).toBeGreaterThan(0.3);
    expect(Math.abs(x.s.facing)).toBeLessThan(0.9);
    expect(Math.abs(x.b.spin)).toBeLessThan(0.2);
  });

  it('spin is capped at 8 rad/s', () => {
    const x = man({ spin: 30 });
    stepSkater(x.s, fresh, DT, DEFAULT_DRIVE, x.b);
    expect(x.b.spin).toBeLessThanOrEqual(8);
  });

  it('winded, he cannot sprint: at wind 0.2 his speed after 3 s is under 75% of a fresh man\'s, and wind comes back', () => {
    const w = man({ wind: 0.2 }), f = man();
    for (const x of [w, f]) { x.s.target = { x: 200, y: 0 }; x.s.speedCap = 1; }
    run(w, 3); run(f, 3);
    expect(len(w.s.vel)).toBeLessThan(len(f.s.vel) * 0.75);
    expect(w.b.wind).toBeGreaterThan(0.2);
  });

  it('his legs are named: pushing from rest, gliding at speed with no effort, braking to a stop', () => {
    const pushing = man(), gliding = man(), braking = man();
    pushing.s.target = { x: 200, y: 0 };
    gliding.s.vel = { x: 6, y: 0 }; gliding.s.target = { x: 200, y: 0 }; gliding.s.speedCap = 0;
    braking.s.vel = { x: 6, y: 0 };
    stepSkater(pushing.s, fresh, DT, DEFAULT_DRIVE, pushing.b);
    stepSkater(gliding.s, fresh, DT, DEFAULT_DRIVE, gliding.b);
    stepSkater(braking.s, fresh, DT, { slow: 'stop', through: false }, braking.b);
    expect(pushing.b.legs).toBe('push');
    expect(gliding.b.legs).toBe('glide');
    expect(braking.b.legs).toBe('brake');
  });

  it('never NaN: balance at the floor, spin at the cap, wind 0', () => {
    const x = man({ bal: -1, spin: 8, wind: 0 });
    run(x, 1);
    expect(Number.isFinite(x.s.pos.x + x.s.facing + x.b.bal + x.s.downT)).toBe(true);
  });

  it('without a body he skates exactly as before', () => {
    const a = at(0, 0), b = at(0, 0);
    a.target = { x: 30, y: 5 }; b.target = { x: 30, y: 5 };
    for (let t = 0; t < 60; t++) { stepSkater(a, fresh, DT); stepSkater(b, fresh, DT, DEFAULT_DRIVE, initialBody()); }
    expect(len(b.vel)).toBeCloseTo(len(a.vel), 9);
    expect(b.pos.x).toBeCloseTo(a.pos.x, 9);
  });
});

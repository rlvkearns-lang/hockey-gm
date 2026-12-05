import { describe, it, expect } from 'vitest';
import { len } from '../src/vec';
import { DT } from '../src/constants';
import { stepPuck } from '../src/puck';
import { playRecord, puckAt, run, runUntilEvent } from './helpers';

describe('puck', () => {
  it('a sliding puck slows and stops', () => {
    const k = puckAt(0, 0, 10, 0); run(k, 20);
    expect(len(k.vel)).toBeLessThan(0.05);
    expect(k.pos.x).toBeGreaterThan(15);
    expect(k.pos.x).toBeLessThan(30.48);
  });
  it('a rim travels around the corner', () => {
    const k = puckAt(20, 12.5, 25, 0); run(k, 1.5);
    expect(k.pos.y).toBeLessThan(5);
    expect(k.vel.x).toBeLessThan(0);
  });
  it('a shot between the posts reports onNet with its crossing point', () => {
    const ev = runUntilEvent(puckAt(20, 0.3, 30, 0, 0.2, 1));
    expect(ev).toMatchObject({ kind: 'onNet', end: 1 });
    expect(ev.y).toBeCloseTo(0.3, 1);
    expect(ev.speed).toBeGreaterThan(25);
  });
  it('a shot at the post bounces out', () => {
    expect(runUntilEvent(puckAt(20, 0.95, 30, 0)).kind).toBe('post');
  });
  it('a high shot goes over', () => {
    expect(runUntilEvent(puckAt(24, 0, 30, 0, 0.5, 9)).kind).toBe('overNet');
  });
  it('a puck cannot enter the net from behind', () => {
    const k = puckAt(29, 0, -20, 0); run(k, 0.5);
    expect(k.pos.x).toBeGreaterThan(27.13 + 1.0 - 0.01);
  });
  it('the -x net works too', () => {
    expect(runUntilEvent(puckAt(-20, -0.4, -30, 0, 0.1, 1))).toMatchObject({ kind: 'onNet', end: -1 });
  });
  it('a puck from the side bounces off the net', () => {
    const k = puckAt(27.6, 3, 0, -15); run(k, 0.5);
    expect(k.pos.y).toBeGreaterThan(0.9);
  });
  it('a rim emits at most one boards event per tick', () => {
    const k = puckAt(20, 12.5, 25, 0);
    let total = 0;
    for (let i = 0; i < Math.round(1.5 / DT); i++) {
      const n = stepPuck(k, DT).filter((e) => e.kind === 'boards').length;
      expect(n).toBeLessThanOrEqual(1);
      total += n;
    }
    expect(total).toBeGreaterThan(0);
  });

  // Contact and flow, Task 13 fix round (defect A): a net has netting on top. A puck coming down onto it lands on it, as on
  // the other net surfaces; it never comes to be inside the frame from above, and one that stays on top is out of play.
  const insideFrame = (k: { pos: { x: number; y: number }; z: number }): boolean =>
    Math.abs(k.pos.x) > 27.13 && Math.abs(k.pos.x) < 27.13 + 1.0 && Math.abs(k.pos.y) < 0.915 && k.z < 1.22;
  const neverInside = (k: Parameters<typeof stepPuck>[0], seconds: number): string[] => {
    const evs: string[] = [];
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      for (const e of stepPuck(k, DT)) evs.push(e.kind === 'outOfPlay' ? `outOfPlay:${e.where}` : e.kind);
      expect(insideFrame(k), `tick ${i}: ${k.pos.x.toFixed(3)}, ${k.pos.y.toFixed(3)} at ${k.z.toFixed(3)} m`).toBe(false);
      if (evs.some((e) => e.startsWith('outOfPlay'))) break;
    }
    return evs;
  };
  it('a puck dropping onto the top of the net lands on the netting; left lying there, it is out of play', () => {
    expect(neverInside(puckAt(27.6, 0, 0, 0, 2, 0), 3)).toContain('outOfPlay:netting');
    expect(neverInside(puckAt(-27.7, 0.3, 0, 0, 1.6, -1), 3)).toContain('outOfPlay:netting');
  });
  it('a puck coming back over the net from behind, low, never drops into the frame (calibration game 30, tick 14372)', () => {
    const k = puckAt(-28.911, -0.762, 7.17, 3.82, 1.325, 0.21);
    neverInside(k, 2);
  });
  it('calibration game 30: the puck sliding off the top of the net is taken without a jump (it was 2.1 m at tick 14380)', () => {
    const r = playRecord(30);
    expect(r.play.puckJumpTicks).toBe(0);
  }, 60_000);
  it('a puck crossing the top of the net slides off it and falls outside the frame', () => {
    const k = puckAt(27.2, 0.2, 4, 0, 1.3, -0.5);
    const evs = neverInside(k, 2);
    expect(evs).not.toContain('outOfPlay:netting');
    expect(k.pos.x).toBeGreaterThan(27.13 + 1.0);
  });

  // Task 13: the puck out of play, by its height where it meets the boards (boards 1.07 m; glass 1.52 m above them on
  // the sides, 2.44 m behind the goal lines with netting above; nothing above the boards in front of the benches).
  it('a lifted puck meeting the side boards above the glass is out of play; below the top of the glass it comes back', () => {
    const over = runUntilEvent(puckAt(15, 8, 0, 25, 2.5, 3));
    expect(over).toMatchObject({ kind: 'outOfPlay', where: 'glass' });
    const under = puckAt(15, 8, 0, 25, 1.5, 0.5); run(under, 0.5);
    expect(under.vel.y).toBeLessThan(0);
  });
  it('over the boards in front of a bench (no glass there) it is out of play', () => {
    expect(runUntilEvent(puckAt(-7, -8, 0, -25, 1.2, 1))).toMatchObject({ kind: 'outOfPlay', where: 'bench' });
    const k = puckAt(-7, -8, 0, -25, 0.5, 0); run(k, 0.5); expect(k.vel.y).toBeGreaterThan(0);
  });
  it('behind the goal line above the end glass it goes into the netting: out of play', () => {
    expect(runUntilEvent(puckAt(28.5, 5, 25, 0, 3.4, 4))).toMatchObject({ kind: 'outOfPlay', where: 'netting' });
    const k = puckAt(28.5, 5, 25, 0, 2.5, 0); run(k, 0.3); expect(k.vel.x).toBeLessThan(0);
  });
  it('out of play, the puck stops where it met the boards', () => {
    const k = puckAt(15, 8, 0, 25, 2.5, 3); runUntilEvent(k);
    expect(k.vel).toEqual({ x: 0, y: 0 }); expect(k.vz).toBe(0); expect(Math.abs(k.pos.y)).toBeGreaterThan(12.8);
  });
});

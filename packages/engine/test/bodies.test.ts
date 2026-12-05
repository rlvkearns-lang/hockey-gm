import { describe, it, expect } from 'vitest';
import { dist } from '../src/vec';
import { resolveBodies, resolveGoalies, routeAroundDown, routeAroundGoalies, routeAroundMoving } from '../src/bodies';
import { DT } from '../src/constants';
import { resolveNets } from '../src/rink';
import { movementOf, stepSkater } from '../src/skating';
import { at, def, mv, stateWith } from './helpers';
import type { ContactCtx } from '../src/contact';
import { createRng } from '../src/rng';
import type { GameState } from '../src/types';

describe('bodies', () => {
  it('bodies do not overlap and the lighter one gives more', () => {
    const big = at(0, 0), small = at(0.3, 0); const c = resolveBodies([big, small], id => id === big.id ? mv(110) : mv(78));
    expect(dist(big.pos, small.pos)).toBeGreaterThanOrEqual(0.74); expect(Math.abs(small.pos.x - 0.3)).toBeGreaterThan(Math.abs(big.pos.x)); expect(c.length).toBe(1);
  });
  it('reports closing speed and ignores bodies that are apart', () => {
    const a = at(0, 0), b = at(0.5, 0), far = at(10, 0); a.vel = { x: 3, y: 0 };
    const c = resolveBodies([a, b, far], () => mv(85));
    expect(c).toHaveLength(1); expect(c[0]!.closing).toBeCloseTo(3);
  });
  it('separates bodies sitting at exactly the same spot', () => {
    const a = at(5, 2), b = at(5, 2);
    const c = resolveBodies([a, b], () => mv(85));
    expect(c).toHaveLength(1);
    expect(Number.isFinite(a.pos.x) && Number.isFinite(b.pos.x) && Number.isFinite(a.pos.y) && Number.isFinite(b.pos.y)).toBe(true);
    expect(dist(a.pos, b.pos)).toBeGreaterThanOrEqual(2 * mv(85).radius - 1e-9);
  });
  it('without a contact context resolveBodies is as before: velocities untouched', () => {
    const a = at(0, 0), b = at(0.5, 0.1); a.vel = { x: 6, y: 1 }; b.vel = { x: -3, y: 0.5 };
    resolveBodies([a, b], () => mv(85));
    expect(a.vel).toEqual({ x: 6, y: 1 }); expect(b.vel).toEqual({ x: -3, y: 0.5 });
  });
  it('a goalie on his line is gone round on the far side of it; one off his line is not', () => {
    const goalie = { pos: { x: 26.5, y: 0 }, inNet: true } as never;
    const out = { x: 0, y: 0 };
    expect(routeAroundGoalies({ x: 27, y: 0.1 }, { x: 20, y: 0 }, 0.38, [goalie], out)).toBe(true);
    expect(out.y).toBeGreaterThan(0.55 + 0.38); expect(Math.abs(out.x - 26.5)).toBeLessThan(0.3);   // beside him, on the skater's side
    expect(routeAroundGoalies({ x: 27, y: 2.5 }, { x: 20, y: 2.5 }, 0.38, [goalie], out)).toBe(false);
  });
  it('a man down on his line is gone round on the far side of him; one off his line, behind him or at his target is not (fix round 1)', () => {
    const out = { x: 0, y: 0 }, down = [{ x: 2, y: 0.1 }], r = [0.38];
    expect(routeAroundDown({ x: 0, y: 0 }, { x: 8, y: 0 }, 0.38, down, r, 1, out)).toBe(true);
    expect(out.y).toBeLessThan(-0.76); expect(Math.abs(out.x - 2)).toBeLessThan(0.2);
    expect(routeAroundDown({ x: 0, y: 2 }, { x: 8, y: 2 }, 0.38, down, r, 1, out)).toBe(false);
    expect(routeAroundDown({ x: 4, y: 0 }, { x: 8, y: 0 }, 0.38, down, r, 1, out)).toBe(false);
    expect(routeAroundDown({ x: 0, y: 0 }, { x: 2.3, y: 0 }, 0.38, down, r, 1, out)).toBe(false);
  });
  // Contact and flow, Task 13 (behaviour change): most falls were men off the puck running into each other at about 9 m/s
  // closing. A man not going for the other skates round him, as he skates round a man down.
  it('a man about to run into another at speed is gone round on the far side of where that man will be; one passing clear, slow, far off or behind is not (Task 13)', () => {
    const out = { x: 0, y: 0 };
    const pos = [{ x: 6, y: 0.2 }], vel = [{ x: -7, y: 0 }], r = [0.38];
    // Head on, 14 m/s closing, meeting in about 0.37 s: round him, on the side away from his line (he is a little left).
    expect(routeAroundMoving({ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 14, y: 0 }, 0.38, pos, vel, r, 1, out)).toBe(true);
    expect(out.y).toBeLessThan(-0.76);
    // Passing clear (2 m apart across), parting, slow, or meeting beyond the horizon: no waypoint.
    expect(routeAroundMoving({ x: 0, y: 2.2 }, { x: 7, y: 0 }, { x: 14, y: 2.2 }, 0.38, pos, vel, r, 1, out)).toBe(false);
    expect(routeAroundMoving({ x: 0, y: 0 }, { x: -7, y: 0 }, { x: -14, y: 0 }, 0.38, pos, [{ x: 7, y: 0 }], r, 1, out)).toBe(false);
    expect(routeAroundMoving({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 14, y: 0 }, 0.38, pos, [{ x: 0, y: 0 }], r, 1, out)).toBe(false);
    expect(routeAroundMoving({ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 60, y: 0 }, 0.38, [{ x: 40, y: 0 }], vel, r, 1, out)).toBe(false);
  });
  it('two men skating head on at 7 m/s, each going round the other, pass without touching; without it they collide (Task 13)', () => {
    const run = (avoid: boolean): number => {
      const a = at(-10, 0.1), b = at(10, -0.1); a.target = { x: 30, y: 0.1 }; b.target = { x: -30, y: -0.1 }; a.vel = { x: 7, y: 0 }; b.vel = { x: -7, y: 0 }; b.facing = Math.PI;
      const m = movementOf(def({}), 1); const wp = { x: 0, y: 0 }; let touches = 0;
      for (let t = 0; t < 120; t++) {
        for (const [s, o] of [[a, b], [b, a]] as const) {
          const tx = s.target.x, ty = s.target.y;
          if (avoid && routeAroundMoving(s.pos, s.vel, s.target, m.radius, [o.pos], [o.vel], [m.radius], 1, wp)) s.target = { x: wp.x, y: wp.y };
          stepSkater(s, m, DT); s.target = { x: tx, y: ty };
        }
        touches += resolveBodies([a, b], () => m).length;
      }
      return touches;
    };
    expect(run(false)).toBeGreaterThan(0);
    expect(run(true)).toBe(0);
  });
  it('a skater pinned between his goalie and the net frame gets out of the crease', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const g = st.goalies.away; g.pos = { x: 26.4, y: 0 };
    const s = at(26.95, 0.05); s.target = { x: 18, y: 0 }; const m = movementOf(def({}), 1); const wp = { x: 0, y: 0 };
    let out = false;
    for (let t = 0; t < 45 && !out; t++) {
      const tx = s.target.x, ty = s.target.y;
      if (routeAroundGoalies(s.pos, s.target, 0.38, [g], wp)) s.target = { x: wp.x, y: wp.y };
      stepSkater(s, m, DT); s.target = { x: tx, y: ty };
      resolveNets(s.pos, s.vel, 0.38); resolveGoalies([s], [mv(85)], [g]);
      out = Math.hypot(s.pos.x - g.pos.x, s.pos.y - g.pos.y) > 1.5;
    }
    expect(out).toBe(true);
  });
  it('an engaged pair in contact is held on every tick: neither slides round the other (Task 10 review, Important 1)', () => {
    // Pressed together at many angles, one man skating across the line between them: with ties of 1 the pair moves
    // together across it on every contact tick (the rounding left after the overlap is removed must not skip the hold).
    let held = 0, ticks = 0;
    for (let k = 0; k < 200; k++) {
      const th = k * 0.0317 + 0.01, a = at(0, 0), b = at(0, 0), m = mv(90);
      const min = 2 * m.radius;
      b.pos.x = Math.cos(th) * min * 0.97; b.pos.y = Math.sin(th) * min * 0.97;
      for (let t = 0; t < 5; t++) {
        // He leans into the other and skates across the line between them (as it is now).
        const l = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y), nx = (b.pos.x - a.pos.x) / l, ny = (b.pos.y - a.pos.y) / l;
        a.vel.x = nx * 1 - ny * 3; a.vel.y = ny * 1 + nx * 3; b.vel.x = -nx * 0.5; b.vel.y = -ny * 0.5;
        a.pos.x += a.vel.x * DT; a.pos.y += a.vel.y * DT; b.pos.x += b.vel.x * DT; b.pos.y += b.vel.y * DT;
        const pressed = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y) < min;
        resolveBodies([a, b], () => m, undefined, [{ i: 0, j: 1, tieI: 1, tieJ: 1 }]);
        const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, d = Math.hypot(dx, dy);
        const across = (-(a.vel.x - b.vel.x) * dy + (a.vel.y - b.vel.y) * dx) / d;
        if (!pressed) continue;
        ticks++;
        if (Math.abs(across) < 1e-9) held++;
      }
    }
    expect(ticks).toBeGreaterThan(900);
    expect(held).toBe(ticks);
  });
  it('a pair touching since last tick is sustained (each pushes, Task 7), unless it is engaged: then the hold stands and nobody pushes', () => {
    const run = (engaged: boolean): GameState['contacts'][number] => {
      const st = stateWith({ carrier: null, puckX: -20 });
      for (const s of st.skaters) { s.onIce = false; s.pos = { x: -20, y: 20 }; }
      const ia = st.skaters.findIndex((s) => s.id === 'home-C'), ib = st.skaters.findIndex((s) => s.id === 'away-C');
      const a = st.skaters[ia]!, b = st.skaters[ib]!; a.onIce = true; b.onIce = true;
      const m = mv(85);
      a.pos = { x: 0, y: 0 }; b.pos = { x: 2 * m.radius - 0.02, y: 0 }; b.facing = Math.PI;
      a.target = { x: 5, y: 0 }; b.target = { x: -5, y: 0 };
      const defs = new Map([[a.id, { ...def({}), id: a.id }], [b.id, { ...def({}), id: b.id }]]);
      const ctx: ContactCtx = { state: st, defs, rng: createRng(1), out: [], index: [ia, ib] };
      const pairs = engaged ? [{ i: 0, j: 1, tieI: 0.5, tieJ: 0.5 }] : undefined;
      for (let t = 0; t < 5; t++) {
        st.tick++;
        for (const [k, s] of [[ia, a], [ib, b]] as const) stepSkater(s, m, DT, undefined, st.bodies[k]);
        resolveBodies([a, b], () => m, [m, m], pairs, pairs?.length ?? 0, ctx);
      }
      return st.contacts[0]!;
    };
    const free = run(false), held = run(true);
    expect(free.pushA).toBeGreaterThan(0); expect(free.pushB).toBeGreaterThan(0);
    expect(held.pushA).toBe(0); expect(held.pushB).toBe(0); expect(held.lastTick).toBe(free.lastTick);
  });
});

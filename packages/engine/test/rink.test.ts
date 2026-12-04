import { describe, it, expect } from 'vitest';
import { zoneOf, resolveBoards, resolveNets, clipToNets, carryStep, inNetFrame, FACEOFF_DOTS, RINK } from '../src/rink';
import { routeAroundNets as routeAroundNets } from '../src/rink';

describe('rink', () => {
  it('zoneOf follows the attack direction', () => {
    expect(zoneOf(20, 1)).toBe('O');
    expect(zoneOf(20, -1)).toBe('D');
    expect(zoneOf(0, 1)).toBe('N');
  });
  it('boards keep a body inside, including corners', () => {
    const p = { x: 40, y: 20 }, v = { x: 5, y: 5 };
    expect(resolveBoards(p, v, 0.4, 0)).toBe(true);
    expect(Math.hypot(p.x - (30.48 - 8.53), p.y - (12.955 - 8.53))).toBeCloseTo(8.53 - 0.4, 3);
  });
  it('straight boards reflect with restitution and report no contact inside', () => {
    const p = { x: 0, y: 13 }, v = { x: 1, y: 4 };
    expect(resolveBoards(p, v, 0.5, 0.5)).toBe(true);
    expect(p.y).toBeCloseTo(RINK.halfWidth - 0.5, 6);
    expect(v.y).toBeCloseTo(-2, 6);
    expect(resolveBoards({ x: 0, y: 0 }, { x: 1, y: 1 }, 0.5, 0.5)).toBe(false);
  });
  it('has the face-off dots', () => {
    expect(FACEOFF_DOTS.centre).toEqual({ x: 0, y: 0 });
    expect(FACEOFF_DOTS.neutral).toHaveLength(4);
    expect(FACEOFF_DOTS.end).toHaveLength(4);
  });
});

describe('net frames', () => {
  it('a puck reached from behind the net stops on the back face, not through the frame', () => {
    const to = { x: 27.9, y: 0.1 }; clipToNets({ x: 28.7, y: 0.1 }, to, 0.05);
    expect(to.x).toBeCloseTo(RINK.goalLineX + RINK.netDepth + 0.05, 9); expect(to.y).toBeCloseTo(0.1, 9);
  });
  it('a segment that misses both nets is unchanged', () => {
    const to = { x: 27.5, y: 2 }; clipToNets({ x: 27, y: 2 }, to, 0.05); expect(to).toEqual({ x: 27.5, y: 2 });
  });
  it('a body pushing into a net leaves through the face it entered, with no velocity into it', () => {
    const pos = { x: -(RINK.goalLineX + RINK.netDepth + 0.3), y: 0 }, vel = { x: 3, y: 0 };
    resolveNets(pos, vel, 0.4);
    expect(pos.x).toBeCloseTo(-(RINK.goalLineX + RINK.netDepth + 0.4), 9); expect(vel.x).toBe(0);
  });
  // Task 14: a defenceman beside the net heading across the front to his faceoff spot went back and forth beside the
  // post for the whole setup (the far corner was read off where he stood, not where he was going).
  it('a man beside the net frame heading across the front goes round the front corner, wherever beside it he stands', () => {
    const to = { x: -24, y: -11.9 };
    for (const x of [-27.2, -27.4, -27.6, -27.8, -28.0]) {
      const out = routeAroundNets({ x, y: 1.6 }, to, 0.43, 0.4, { x: 0, y: 0 });
      expect(out.x, `from x ${x}`).toBeGreaterThan(-RINK.goalLineX); expect(out.y).toBeGreaterThan(RINK.netHalfWidth);
    }
  });
});

describe('the carried puck goes round a net frame to his blade (Task 10 fix round 1)', () => {
  // Seed 12 (game.test, the carried-puck guard): a carrier pressed back along the side of his own net and behind it, his
  // blade behind the frame, the puck on the goal-line face by the post: each step met the front face and slid along it
  // only, never round the corner, and the frame stayed between him and the puck (4.05 m from his blade).
  it('a puck on the front face by the post reaches a blade held behind the net, never entering the frame, never stepping over 0.25 m', () => {
    const r = 0.05, gl = RINK.goalLineX;
    const puck = { x: -(gl - r), y: 0.7 }, blade = { x: -28.8, y: 0.8 };
    let ticks = 0;
    for (; ticks < 60 && Math.hypot(puck.x - blade.x, puck.y - blade.y) > 0.05; ticks++) {
      const t = { x: blade.x, y: blade.y };
      carryStep(puck, t, 0.25, r);
      expect(Math.hypot(t.x - puck.x, t.y - puck.y)).toBeLessThanOrEqual(0.25 + 1e-9);
      expect(inNetFrame(t, r - 1e-9)).toBe(false);
      puck.x = t.x; puck.y = t.y;
    }
    expect(Math.hypot(puck.x - blade.x, puck.y - blade.y)).toBeLessThanOrEqual(0.05);
    expect(ticks).toBeLessThan(20);
  });
  // Review fix round 1 (Minor 8): the same at the other net, the other side of the middle, and from behind to in front.
  it.each([
    ['the +x net, -y', { x: RINK.goalLineX - 0.05, y: -0.7 }, { x: 28.8, y: -0.8 }],
    ['the -x net, behind to in front', { x: -(RINK.goalLineX + 1.2), y: 0.6 }, { x: -(RINK.goalLineX - 1.2), y: 0.5 }],
    ['the +x net, behind to in front, -y', { x: RINK.goalLineX + 1.2, y: -0.6 }, { x: RINK.goalLineX - 1.2, y: -0.5 }],
  ] as const)('a carried puck goes round the frame to its blade: %s', (_, from, to) => {
    const r = 0.05, puck: { x: number; y: number } = { ...from }, blade: { x: number; y: number } = { ...to };
    let ticks = 0;
    for (; ticks < 60 && Math.hypot(puck.x - blade.x, puck.y - blade.y) > 0.05; ticks++) {
      const t = { x: blade.x, y: blade.y };
      carryStep(puck, t, 0.25, r);
      expect(Math.hypot(t.x - puck.x, t.y - puck.y)).toBeLessThanOrEqual(0.25 + 1e-9);
      expect(inNetFrame(t, r - 1e-9)).toBe(false);
      puck.x = t.x; puck.y = t.y;
    }
    expect(Math.hypot(puck.x - blade.x, puck.y - blade.y)).toBeLessThanOrEqual(0.05);
    expect(ticks).toBeLessThan(25);
  });
});

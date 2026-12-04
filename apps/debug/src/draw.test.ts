import { describe, expect, it } from 'vitest';
import { generateTeam, createGame, RINK, type ContestState, type PlayerDef } from '@hockey/engine';
import { balanceRing, contactWidth, draw, labelFor, rinkSize } from './draw';

const defsWith = (names: Record<string, string>): Map<string, PlayerDef> => {
  const base = generateTeam(1, 'T', 'TTT').players[0]!;
  return new Map(Object.entries(names).map(([id, name]) => [id, { ...base, id, name }]));
};

describe('labelFor', () => {
  it('labels a contest with kind, stage and leader', () => {
    const battle: ContestState = {
      id: 1, kind: 'boardBattle', stage: 'pin', stageT: 0.4, participants: ['a', 'b'], leader: 'a', spot: { x: 0, y: 0 }, freeIds: [],
      roles: { a: 'a', b: 'b', carrier: null, stripped: null, first: 'a', pinned: null, digLast: null, supportA: null, supportB: null, winner: null },
      data: { holdsPuck: true, slide: 0, held: 0, firstSet: true, balance: 1, nextAt: 0.6, digRounds: 0, clean: false },
    };
    const race: ContestState = {
      id: 2, kind: 'looseRace', stage: 'race', stageT: 0, participants: ['a', 'b'], leader: null, spot: { x: 0, y: 0 }, freeIds: [],
      roles: { a: 'a', b: 'b' }, data: { outcome: 'undecided', gap: 0 },
    };
    expect(labelFor(battle, defsWith({ a: 'Dmitri Osgood', b: 'Finn Aldous' }))).toBe('Board battle · pin · Osgood leading');
    expect(labelFor(race, defsWith({ a: 'A B', b: 'C D' }))).toBe('Loose-puck race · race');
  });
});

/** A context that records what is drawn, enough to check draw() without a browser. */
function recorder() {
  const calls: string[] = [];
  const texts: string[] = [];
  const target = {
    fillText: (t: string) => { texts.push(t); },
    measureText: (t: string) => ({ width: t.length * 5 }),
    set fillStyle(_v: unknown) {}, set strokeStyle(_v: unknown) {}, set lineWidth(_v: number) {}, set font(_v: string) {},
    set textAlign(_v: string) {}, set textBaseline(_v: string) {}, set globalAlpha(_v: number) {}, set lineCap(_v: string) {},
  } as Record<string, unknown>;
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : (...args: unknown[]) => { calls.push(`${k}(${args.length})`); }),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts };
}

describe('draw', () => {
  it('sizes the canvas from the rink', () => {
    const s = rinkSize(10);
    expect(s.w).toBeCloseTo(10 * (2 * RINK.halfLength + 4));
    expect(s.h).toBeCloseTo(10 * (2 * RINK.halfWidth + 4));
  });

  it('draws only skaters on the ice, with their numbers, and a contest label', () => {
    const setup = { home: generateTeam(1, 'Harbour City', 'HBR'), away: generateTeam(2, 'Northern Peaks', 'NPK'), seed: 5, chemistry: [] };
    const game = createGame(setup);
    for (let i = 0; i < 600; i++) game.step();
    const defs = new Map<string, PlayerDef>();
    for (const t of [setup.home, setup.away]) for (const p of t.players) defs.set(p.id, p);
    const onIce = game.state.skaters.filter((s) => s.onIce);
    const [a, b] = onIce;
    game.state.contests.push({ id: 99, kind: 'hit', stage: 'close', stageT: 0, participants: [a!.id, b!.id], leader: null, spot: { x: 0, y: 0 }, freeIds: [],
      roles: { hitter: a!.id, target: b!.id }, data: { p: 0, recover: 0, result: 'pending', degree: null } });
    const { ctx, calls, texts } = recorder();
    draw(ctx, game.state, defs, 10);
    expect(calls.filter((c) => c.startsWith('arc')).length).toBeGreaterThanOrEqual(onIce.length);
    for (const s of onIce) expect(texts).toContain(String(defs.get(s.id)!.number));
    expect(texts.some((t) => t.startsWith('Hit'))).toBe(true);
  });

  it('exaggerates skaters, keeps a minimum radius, and draws the puck last and large', () => {
    const setup = { home: generateTeam(1, 'Harbour City', 'HBR'), away: generateTeam(2, 'Northern Peaks', 'NPK'), seed: 5, chemistry: [] };
    const game = createGame(setup);
    const defs = new Map<string, PlayerDef>();
    for (const t of [setup.home, setup.away]) for (const p of t.players) defs.set(p.id, p);
    const arcs: number[] = [];
    const target = { fillText() {}, measureText: () => ({ width: 10 }), arc: (_x: number, _y: number, r: number) => { arcs.push(r); } } as Record<string, unknown>;
    const ctx = new Proxy(target, { get: (t, k: string) => (k in t ? t[k] : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;
    draw(ctx, game.state, defs, 2, { minRadiusPx: 8 });
    const onIce = game.state.skaters.filter((s) => s.onIce).length;
    const skaterArcs = arcs.filter((_r, i) => i >= arcs.length - 1 - onIce && i < arcs.length - 1);
    expect(skaterArcs.length).toBe(onIce);
    for (const r of skaterArcs) expect(r).toBeGreaterThanOrEqual(8 * 0.34 / 0.4);
    // The last arc is the puck, larger than its true 0.05 m radius and at least half the minimum skater radius.
    expect(arcs[arcs.length - 1]!).toBeGreaterThanOrEqual(4);
  });

  it('the balance ring: whole and ok at 1, part and off at 0.3, none and down at 0', () => {
    expect(balanceRing(1)).toEqual({ share: 1, tone: 'ok' });
    expect(balanceRing(0.6)).toEqual({ share: 0.6, tone: 'ok' });
    expect(balanceRing(0.3)).toEqual({ share: 0.3, tone: 'off' });
    expect(balanceRing(-0.2)).toEqual({ share: 0, tone: 'down' });
    expect(balanceRing(0)).toEqual({ share: 0, tone: 'down' });
  });

  it('a contact line is thicker for a harder contact', () => {
    expect(contactWidth(0)).toBeCloseTo(0.08, 9);
    expect(contactWidth(300)).toBeCloseTo(0.215, 9);
    expect(contactWidth(900)).toBeCloseTo(0.35, 9);
  });

  it('draws a ring per on-ice skater, a line per touching contact and a dashed line per check; none with contact off', () => {
    const setup = { home: generateTeam(1, 'Harbour City', 'HBR'), away: generateTeam(2, 'Northern Peaks', 'NPK'), seed: 5, chemistry: [] };
    const game = createGame(setup);
    const defs = new Map<string, PlayerDef>();
    for (const t of [setup.home, setup.away]) for (const p of t.players) defs.set(p.id, p);
    const s = game.state;
    s.tick = 100;
    for (const b of s.bodies) { b.bal = 1; b.wind = 1; b.jolt = { x: 0, y: 0 }; }
    const [a, b, c] = s.skaters.filter((k) => k.onIce);
    const none = { dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 };
    const land = { front: 1, side: 0, back: 0, stickSide: false };
    const mk = (x: string, y: string, lastTick: number) => ({
      a: x, b: y, driver: null, check: false, checker: null, n: { x: 1, y: 0 }, point: { x: 0, y: 0 }, closing: 3, impulse: 300, boards: 5, margin: 0,
      landA: land, landB: land, amountsA: none, amountsB: none, fellA: false, fellB: false, puckLoose: false,
      sinceTick: 90, lastTick, u: 0.5, p: 0.5, push: 0, pushA: 0, pushB: 0,
    });
    s.contacts = [mk(a!.id, b!.id, 100), mk(b!.id, c!.id, 50)]; // the second parted long ago: not drawn
    s.checks = [{ hitterId: a!.id, targetId: c!.id, sinceTick: 95 }];
    const count = (o: { contact?: boolean }, k: string): number => {
      const { ctx, calls } = recorder();
      draw(ctx, s, defs, 10, o);
      return calls.filter((x) => x.startsWith(k)).length;
    };
    const onIce = s.skaters.filter((k) => k.onIce).length;
    expect(count({ contact: true }, 'arc(')).toBe(count({ contact: false }, 'arc(') + onIce);
    expect(count({}, 'arc(')).toBe(count({ contact: true }, 'arc(')); // on by default
    expect(count({ contact: true }, 'lineTo')).toBe(count({ contact: false }, 'lineTo') + 2);
    expect(count({ contact: true }, 'setLineDash')).toBe(2);
    expect(count({ contact: false }, 'setLineDash')).toBe(0);
  });

  it('draws a knock arrow for a jolt of 0.5 m/s or more and a dot for a man winded under 0.5', () => {
    const setup = { home: generateTeam(1, 'Harbour City', 'HBR'), away: generateTeam(2, 'Northern Peaks', 'NPK'), seed: 5, chemistry: [] };
    const game = createGame(setup);
    const defs = new Map<string, PlayerDef>();
    for (const t of [setup.home, setup.away]) for (const p of t.players) defs.set(p.id, p);
    const s = game.state;
    for (const b of s.bodies) { b.bal = 1; b.wind = 1; b.jolt = { x: 0, y: 0 }; }
    const base = (() => { const r = recorder(); draw(r.ctx, s, defs, 10); return r.calls; })();
    const i = s.skaters.findIndex((k) => k.onIce);
    s.bodies[i]!.jolt = { x: 0.4, y: 0 };
    const small = (() => { const r = recorder(); draw(r.ctx, s, defs, 10); return r.calls; })();
    expect(small.length).toBe(base.length);
    s.bodies[i]!.jolt = { x: 4, y: 0 };
    const big = (() => { const r = recorder(); draw(r.ctx, s, defs, 10); return r.calls; })();
    expect(big.filter((x) => x.startsWith('lineTo')).length).toBe(base.filter((x) => x.startsWith('lineTo')).length + 3);
    s.bodies[i]!.jolt = { x: 0, y: 0 }; s.bodies[i]!.wind = 0.4;
    const dot = (() => { const r = recorder(); draw(r.ctx, s, defs, 10); return r.calls; })();
    expect(dot.filter((x) => x.startsWith('arc(')).length).toBe(base.filter((x) => x.startsWith('arc(')).length + 1);
  });
});

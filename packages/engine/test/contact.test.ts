import { describe, it, expect } from 'vitest';
import { resolveBodies } from '../src/bodies';
import { braceOf, contactChance, landingOf, pruneContacts, rawContact, scalesOf, type ContactCtx, type RawContact } from '../src/contact';
import { createRng, type Rng } from '../src/rng';
import { movementOf, type Movement } from '../src/skating';
import { TUNING } from '../src/tuning';
import type { BodyState, GameEvent, GameState, PlayerDef, SkaterState } from '../src/types';
import { createGame } from '../src/game';
import { at, def, gameSetup, stateWith } from './helpers';

/** Two men alone on the ice (home C first in state.skaters, away C second); the rest off it. */
type Pair = {
  st: GameState; ctx: ContactCtx; a: SkaterState; b: SkaterState; ia: number; ib: number; ma: Movement; mb: Movement;
  /** Runs moveless resolveBodies once (at the state's tick). */
  one(): void;
  /** Advances the state's tick n times without anything moving. */
  tick(n: number): void;
  draws: () => number;
};

/** An Rng that counts every draw made from it. */
function counting(seed: number): { rng: Rng; n: () => number } {
  const r = createRng(seed);
  let n = 0;
  const rng: Rng = {
    next: () => { n++; return r.next(); },
    range: (a, b) => { n++; return r.range(a, b); },
    int: (a, b) => { n++; return r.int(a, b); },
    chance: (p) => { n++; return r.chance(p); },
    gauss: () => { n++; return r.gauss(); },
    pick: (xs) => { n++; return r.pick(xs); },
    getState: () => r.getState(),
  };
  return { rng, n: () => n };
}

/**
 * `a` at (-0.35, 0) moving (va, 0) facing +x; `b` at (0.35, 0) moving (vb, 0) with `facingB`. `seed` seeds the Rng. (The
 * brief's sketch has them at -0.5 and 0.5, which is apart: two men of 85 kg touch within 0.76 m.)
 */
function pair(defA: PlayerDef, defB: PlayerDef, va: number, vb: number, facingB = Math.PI, seed = 1): Pair {
  const st = stateWith({ carrier: null, puckX: 0 });
  for (const s of st.skaters) { s.onIce = false; s.pos = { x: -20, y: 20 }; }
  const ia = st.skaters.findIndex((s) => s.id === 'home-C'), ib = st.skaters.findIndex((s) => s.id === 'away-C');
  const a = st.skaters[ia]!, b = st.skaters[ib]!;
  a.onIce = true; b.onIce = true;
  a.pos = { x: -0.35, y: 0 }; a.vel = { x: va, y: 0 }; a.facing = 0; a.target = { x: -0.35 + va, y: 0 };
  b.pos = { x: 0.35, y: 0 }; b.vel = { x: vb, y: 0 }; b.facing = facingB; b.target = { x: 0.35 + vb, y: 0 };
  const da = { ...defA, id: a.id }, db = { ...defB, id: b.id };
  const defs = new Map<string, PlayerDef>([[a.id, da], [b.id, db]]);
  const ma = movementOf(da, 1), mb = movementOf(db, 1);
  const c = counting(seed);
  const out: GameEvent[] = [];
  const ctx: ContactCtx = { state: st, defs, rng: c.rng, out, index: [ia, ib] };
  st.tick = 100;
  return {
    st, ctx, a, b, ia, ib, ma, mb,
    one: () => { resolveBodies([a, b], (id) => (id === a.id ? ma : mb), [ma, mb], undefined, 0, ctx); },
    tick: (n) => { st.tick += n; },
    draws: c.n,
  };
}
const draws = (p: Pair): number => p.draws();
/** The contact before the draw, for the pair as it stands (line from a to b). */
function rawOf(p: Pair): RawContact {
  const dx = p.b.pos.x - p.a.pos.x, dy = p.b.pos.y - p.a.pos.y, d = Math.hypot(dx, dy);
  return rawContact(p.ctx.defs.get(p.a.id)!, p.a, p.st.bodies[p.ia]!, p.ma, false, false, p.ctx.defs.get(p.b.id)!, p.b, p.st.bodies[p.ib]!, p.mb, false, false, dx / d, dy / d);
}
/** a's chance to come off better, for the pair as it stands. */
function chanceOf(p: Pair): number {
  const r = rawOf(p);
  const ca = Math.max(0, p.a.vel.x), cb = Math.max(0, -p.b.vel.x);
  return contactChance(p.ctx.defs.get(p.a.id)!, p.a, p.st.bodies[p.ia]!, r.braceA, false, p.ma, ca, p.ctx.defs.get(p.b.id)!, p.b, p.st.bodies[p.ib]!, r.braceB, false, p.mb, cb, 0);
}
const seeds = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
const share = (xs: number[], f: (s: number) => boolean): number => xs.filter(f).length / xs.length;
const apart = (p: Pair, gap: number): void => { p.a.pos = { x: -0.5 - gap, y: 0 }; p.a.vel = { x: 0, y: 0 }; p.b.pos = { x: 0.5 + gap, y: 0 }; p.b.vel = { x: 0, y: 0 }; p.one(); };
const together = (p: Pair): void => { p.a.pos = { x: -0.3, y: 0 }; p.a.vel = { x: 3, y: 0 }; p.b.pos = { x: 0.3, y: 0 }; p.b.vel = { x: 0, y: 0 }; };
const facing = (f: number): SkaterState => { const s = at(0, 0); s.facing = f; return s; };

const even = def({}), big = def({ weightKg: 105, strength: 90, balance: 85 }), small = def({ weightKg: 78, strength: 50, balance: 55 });

describe('contact at onset (contact and flow, Task 5)', () => {
  it('where it lands: square on is all front, from behind all back, on the shoulder all side; stick side by his shot', () => {
    expect(landingOf(facing(0), 'L', 1, 0)).toEqual({ front: 1, side: 0, back: 0, stickSide: false });
    expect(landingOf(facing(0), 'L', -1, 0).back).toBeCloseTo(1, 9);
    const l = landingOf(facing(0), 'L', 0, 1); expect(l.side).toBeCloseTo(1, 9); expect(l.stickSide).toBe(true); expect(landingOf(facing(0), 'R', 0, 1).stickSide).toBe(false);
  });

  it('momentum is exchanged: two even men head-on at 5 m/s each both lose most of their speed toward each other, and what the pair loses went into the ice', () => {
    const p = pair(even, even, 5, -5); p.one();
    expect(p.a.vel.x).toBeLessThan(2); expect(p.b.vel.x).toBeGreaterThan(-2);
    const c = p.st.contacts[0]!; expect(c.impulse).toBeGreaterThan(400); expect(c.closing).toBeCloseTo(10, 6);
  });

  it('the heavier, stronger man is moved less: over 200 seeds the big man\'s mean velocity change is under 60% of the small man\'s', () => {
    const dvBig: number[] = [], dvSmall: number[] = [];
    for (const s of seeds(200)) {
      const p = pair(big, small, 4, -4, Math.PI, s); p.one(); const c = p.st.contacts[0]!;
      dvBig.push(Math.hypot(c.amountsA.dvx, c.amountsA.dvy)); dvSmall.push(Math.hypot(c.amountsB.dvx, c.amountsB.dvy));
    }
    expect(mean(dvBig) / mean(dvSmall)).toBeLessThan(0.6);
  });

  it('one draw per contact, and none for a pair that stays together or meets again inside half a second', () => {
    const p = pair(even, even, 5, -5); const n0 = draws(p); p.one(); expect(draws(p) - n0).toBe(1);
    for (let i = 0; i < 10; i++) { p.tick(1); p.one(); } expect(draws(p) - n0).toBe(1);
    apart(p, 1.0); p.tick(5); together(p); p.one(); expect(draws(p) - n0).toBe(1); expect(p.st.contacts.length).toBe(1);
    apart(p, 1.0); p.tick(20); pruneContacts(p.st); together(p); p.one(); expect(draws(p) - n0).toBe(2);
  });

  it('the amounts are continuous: 400 seeds of the same collision give over 300 different balance losses, spread over at least 0.25', () => {
    const lost = seeds(400).map((s) => { const p = pair(even, even, 6, 0, Math.PI, s); p.one(); return p.st.contacts[0]!.amountsB.bal; });
    expect(new Set(lost.map((v) => v.toFixed(6))).size).toBeGreaterThan(300); expect(Math.max(...lost) - Math.min(...lost)).toBeGreaterThan(0.25);
  });

  it('the draw scales every amount the same way: the man it favours takes 1 - K * margin of each, the other 1 + K * margin', () => {
    const p = pair(even, even, 6, 0, Math.PI, 7); const raw = rawOf(p); p.one(); const c = p.st.contacts[0]!; const k = scalesOf(c.p, c.u);
    expect(c.margin).toBeCloseTo(c.p - c.u, 12); expect(c.amountsB.bal).toBeCloseTo(raw.b.bal * k.b, 9); expect(c.amountsB.turn).toBeCloseTo(raw.b.turn * k.b, 9); expect(c.amountsA.bal).toBeCloseTo(raw.a.bal * k.a, 9);
    expect(scalesOf(0.5, 0.5)).toEqual({ a: 1, b: 1 }); expect(scalesOf(0.9, 0.1).a).toBeCloseTo(0.52, 9); expect(scalesOf(0.9, 0.1).b).toBeCloseTo(1.48, 9);
  });

  it('parity: the chance is clamped, and the stronger man still comes off worse at least one time in ten', () => {
    expect(chanceOf(pair(big, small, 9, 0))).toBeLessThanOrEqual(0.9); expect(chanceOf(pair(small, big, 0, -9))).toBeGreaterThanOrEqual(0.1);
    const worse = seeds(1000).filter((s) => { const p = pair(big, small, 6, 0, Math.PI, s); p.one(); const c = p.st.contacts[0]!; return c.amountsA.bal > c.amountsB.bal; }).length;
    expect(worse).toBeGreaterThanOrEqual(60); expect(worse).toBeLessThanOrEqual(400);
  });

  it('a hit on the shoulder turns him; dead centre on the chest does not', () => {
    const sh = pair(even, even, 6, 0, Math.PI / 2 + 0.6); sh.one(); const ch = pair(even, even, 6, 0, Math.PI); ch.one();
    expect(Math.abs(sh.st.contacts[0]!.amountsB.turn)).toBeGreaterThan(1.0); expect(Math.abs(ch.st.contacts[0]!.amountsB.turn)).toBeLessThan(0.1);
  });

  it('a hit in the back costs most balance, on the chest he saw least: back over shoulder over chest, back at least 1.8 times chest (raw amounts)', () => {
    const chest = rawOf(pair(even, even, 6, 0, Math.PI)).b.bal, shoulder = rawOf(pair(even, even, 6, 0, Math.PI / 2)).b.bal, back = rawOf(pair(even, even, 6, 0, 0)).b.bal;
    expect(back).toBeGreaterThan(shoulder); expect(shoulder).toBeGreaterThan(chest); expect(back).toBeGreaterThan(chest * 1.8);
  });

  it('balance and bracing matter: a man with balance 90 loses under 80% of what one with 40 loses; a man already off balance (0.3) is braced less than a set one', () => {
    const steady = rawOf(pair(even, def({ balance: 90 }), 6, 0)).b.bal, shaky = rawOf(pair(even, def({ balance: 40 }), 6, 0)).b.bal;
    expect(steady).toBeLessThan(shaky * 0.8);
    const p = pair(even, even, 6, 0); const land = landingOf(p.b, 'L', -1, 0);
    const set = braceOf(p.b, p.st.bodies[p.ib]!, p.mb, land, false);
    const off: BodyState = { ...p.st.bodies[p.ib]!, bal: 0.3 };
    expect(braceOf(p.b, off, p.mb, land, false)).toBeLessThan(set);
    p.st.bodies[p.ib] = off; const r = rawOf(p); p.st.bodies[p.ib] = { ...off, bal: 1 };
    expect(r.b.bal).toBeGreaterThan(rawOf(p).b.bal);
  });

  it('a heavy hit to the chest or back takes his wind; a light one takes none', () => {
    expect(rawOf(pair(big, small, 9, 0)).b.wind).toBeGreaterThan(0.15); expect(rawOf(pair(even, even, 3, 0)).b.wind).toBe(0);
  });

  it('a fall is balance running out: a small man hit in the back at 9 m/s by a big one goes down in over 60% of seeds, an even man bumped at 3 m/s on the chest never', () => {
    expect(share(seeds(300), (s) => { const p = pair(big, small, 9, 0, 0, s); p.one(); return p.b.downT > 0; })).toBeGreaterThan(0.6);
    expect(share(seeds(300), (s) => { const p = pair(even, even, 3, 0, Math.PI, s); p.one(); return p.b.downT > 0; })).toBe(0);
  });

  it('the knock is kept for the viewer: his jolt is his velocity change, and fellB is true when he went down', () => {
    for (const s of seeds(20)) {
      const p = pair(big, small, 9, 0, 0, s); p.one(); const c = p.st.contacts[0]!;
      expect(p.st.bodies[p.ib]!.jolt.x).toBeCloseTo(c.amountsB.dvx, 9); expect(p.st.bodies[p.ia]!.jolt.x).toBeCloseTo(c.amountsA.dvx, 9);
      expect(c.fellB).toBe(p.b.downT > 0); expect(p.st.bodies[p.ib]!.legs === 'down').toBe(c.fellB);
    }
  });

  it('symmetry: mirrored across the x axis the amounts are the same with the turn\'s sign flipped; swapping the two men swaps their amounts', () => {
    const mk = (mirror: boolean): Pair => {
      const p = pair(even, small, 6, 0, Math.PI / 2 + 0.6, 3);
      p.a.pos.y = mirror ? -0.2 : 0.2; p.a.vel.y = mirror ? -1 : 1; p.b.facing = mirror ? -(Math.PI / 2 + 0.6) : Math.PI / 2 + 0.6;
      return p;
    };
    const p = mk(false), q = mk(true); p.one(); q.one();
    const c = p.st.contacts[0]!, d = q.st.contacts[0]!;
    for (const [x, y] of [[c.amountsA, d.amountsA], [c.amountsB, d.amountsB]] as const) {
      expect(y.dvx).toBeCloseTo(x.dvx, 9); expect(y.dvy).toBeCloseTo(-x.dvy, 9); expect(y.turn).toBeCloseTo(-x.turn, 9);
      expect(y.bal).toBeCloseTo(x.bal, 9); expect(y.wind).toBeCloseTo(x.wind, 9);
    }
    expect(Math.abs(c.amountsB.turn)).toBeGreaterThan(0.5);
    // swapped: the same two men the other way round (raw amounts, and the chance is the other man's)
    const r = rawOf(mk(false));
    const s = mk(false);
    const sa = s.a, sb = s.b, ba = s.st.bodies[s.ia]!, bb = s.st.bodies[s.ib]!;
    const dx = sb.pos.x - sa.pos.x, dy = sb.pos.y - sa.pos.y, l = Math.hypot(dx, dy);
    const w = rawContact(s.ctx.defs.get(sb.id)!, sb, bb, s.mb, false, false, s.ctx.defs.get(sa.id)!, sa, ba, s.ma, false, false, -dx / l, -dy / l);
    expect(w.a).toEqual(r.b); expect(w.b).toEqual(r.a); expect(w.impulse).toBeCloseTo(r.impulse, 9);
    const pa = contactChance(s.ctx.defs.get(sa.id)!, sa, ba, r.braceA, false, s.ma, 2, s.ctx.defs.get(sb.id)!, sb, bb, r.braceB, false, s.mb, 1, 0);
    const pb = contactChance(s.ctx.defs.get(sb.id)!, sb, bb, r.braceB, false, s.mb, 1, s.ctx.defs.get(sa.id)!, sa, ba, r.braceA, false, s.ma, 2, 0);
    expect(pa + pb).toBeCloseTo(1, 9);
  });

  it('a contact worth marking emits one `contact` event with its line, point, impulse and distance to the boards; a brush under 150 kg m/s emits none', () => {
    const p = pair(even, even, 6, 0); p.one(); const e = p.ctx.out.filter((x) => x.type === 'contact'); expect(e.length).toBe(1);
    const ev = e[0]!;
    if (ev.type !== 'contact') throw new Error('not a contact');
    expect(ev.detail.n).toEqual({ x: 1, y: 0 }); expect(ev.detail.impulse).toBeGreaterThan(150); expect(ev.detail.boards).toBeGreaterThan(10);
    expect(ev.playerId).toBe(p.a.id); expect(ev.detail.driver).toBe(p.a.id);
    expect(ev.detail.n).not.toBe(p.st.contacts[0]!.n);
    const q = pair(even, even, 1, 0); q.one(); expect(q.ctx.out.filter((x) => x.type === 'contact').length).toBe(0);
  });

  it('two men steered by the same seated battle are left to it', () => {
    const p = pair(even, even, 6, 0);
    p.a.contestId = 4; p.b.contestId = 4;
    p.st.contests = [{ id: 4, kind: 'boardBattle', stage: 'protect', stageT: 0, participants: [p.a.id, p.b.id], leader: null, spot: { x: 0, y: 0 }, freeIds: [],
      roles: { a: p.a.id, b: p.b.id, carrier: null, stripped: null, first: null, pinned: null, digLast: null, supportA: null, supportB: null, winner: null },
      data: { holdsPuck: false, slide: 0, held: 0, firstSet: false, balance: 0, nextAt: 0, digRounds: 0, clean: false, openIce: false } }];
    p.one();
    expect(p.st.contacts.length).toBe(0); expect(p.a.vel.x).toBe(6);
    // free in it, he is not left to it
    p.st.contests[0]!.freeIds.push(p.a.id); p.a.pos = { x: -0.35, y: 0 }; p.b.pos = { x: 0.35, y: 0 }; p.one();
    expect(p.st.contacts.length).toBe(1);
  });

  it('never NaN: coincident centres, zero closing speed, a man already down', () => {
    const finite = (p: Pair): void => {
      for (const [s, b] of [[p.a, p.st.bodies[p.ia]!], [p.b, p.st.bodies[p.ib]!]] as const) {
        for (const v of [s.pos.x, s.pos.y, s.vel.x, s.vel.y, b.bal, b.spin, b.wind, b.jolt.x, b.jolt.y, s.facing, s.downT]) expect(Number.isFinite(v)).toBe(true);
      }
      for (const c of p.st.contacts) for (const v of [c.impulse, c.margin, c.amountsA.bal, c.amountsB.bal, c.amountsA.turn, c.amountsB.turn, c.boards]) expect(Number.isFinite(v)).toBe(true);
    };
    const same = pair(even, even, 0, 0); same.a.pos = { x: 1, y: 1 }; same.b.pos = { x: 1, y: 1 }; same.one(); finite(same); expect(same.st.contacts.length).toBe(1);
    const still = pair(even, even, 0, 0); still.one(); finite(still); expect(still.st.contacts[0]!.impulse).toBe(0);
    const down = pair(even, even, 6, 0, 0, 2); down.st.bodies[down.ib]!.bal = -0.5; down.st.bodies[down.ib]!.legs = 'down'; down.b.downT = 1;
    down.one(); finite(down);
    const c = down.st.contacts[0]!;
    expect(c.amountsA.bal).toBe(0); expect(c.amountsB.bal).toBeGreaterThan(0); expect(c.fellB).toBe(false);
    // both down: no contact
    const both = pair(even, even, 6, 0); for (const i of [both.ia, both.ib]) { both.st.bodies[i]!.bal = -0.5; both.st.bodies[i]!.legs = 'down'; }
    both.one(); expect(both.st.contacts.length).toBe(0);
  });

  it('in a game no contact outlives live play: after every step that ends with play stopped, state.contacts is empty (seed 1)', () => {
    const g = createGame(gameSetup(1));
    let stoppedSteps = 0, bad = 0, made = 0;
    while (!g.done) {
      g.step();
      made += g.drainEvents().filter((e) => e.type === 'contact').length;
      if (g.state.phase !== 'live') { stoppedSteps++; if (g.state.contacts.length > 0) bad++; }
    }
    expect(made).toBeGreaterThan(100); expect(stoppedSteps).toBeGreaterThan(1000); expect(bad).toBe(0);
  }, 60_000);

  it('a pair touching keeps one contact while within the release gap, and is a new onset beyond it', () => {
    const p = pair(even, even, 4, 0); p.one(); const c = p.st.contacts[0]!; const since = c.sinceTick;
    p.tick(1); p.b.pos.x = p.a.pos.x + p.ma.radius + p.mb.radius + TUNING.contact.releaseGap * 0.5; p.one();
    expect(c.lastTick).toBe(p.st.tick);
    p.tick(1); p.b.pos.x = p.a.pos.x + p.ma.radius + p.mb.radius + TUNING.contact.releaseGap * 2; p.one();
    expect(c.lastTick).toBe(p.st.tick - 1); expect(c.sinceTick).toBe(since);
  });
});

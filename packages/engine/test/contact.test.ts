import { describe, it, expect } from 'vitest';
import { resolveBodies } from '../src/bodies';
import { shieldOf, braceOf, contactChance, contactLoad, emptyRaw, gripScale, keepLookOf, keepThrough, landsOf, onsetOf, regather, landingOf, normalQuantile, pushedOn, pushShare, pruneContacts, rawContact, shareOf, survives, type ContactCtx, type Onset, type RawContact } from '../src/contact';
import { normalCdf } from '../src/dmath';
import { createRng, type Rng } from '../src/rng';
import { movementOf, stepSkater, type Movement } from '../src/skating';
import { TUNING } from '../src/tuning';
import { DT } from '../src/constants';
import type { BodyState, GameEvent, GameState, PlayerDef, SkaterState } from '../src/types';
import { createGame } from '../src/game';
import { bladePos } from '../src/blade';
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

  // Fix round 1 (controller ruling): the knock is physical whatever the draw; the draw splits balance, turn and wind.
  it('momentum is exchanged: two even men head-on at 5 m/s each both lose most of their speed toward each other, for any draw, and what the pair loses went into the ice', () => {
    for (const s of seeds(50)) {
      const p = pair(even, even, 5, -5, Math.PI, s); p.one(); const c = p.st.contacts[0]!;
      expect(c.closing).toBeCloseTo(10, 6); expect(c.impulse).toBeGreaterThan(400);
      // equal and opposite: the impulse on each is the same, less what each man's edges held
      expect(c.amountsA.dvx).toBeCloseTo(-c.amountsB.dvx, 9);
      expect(p.a.vel.x).toBeLessThan(2); expect(p.b.vel.x).toBeGreaterThan(-2);
      const moved = Math.abs(c.amountsA.dvx) * p.ma.mass;
      expect(moved).toBeLessThan(c.impulse); expect(moved).toBeGreaterThan(c.impulse * 0.5);
    }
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

  // Fix round 2 (controller ruling 1): the split is centred on physics, each quantity on its own shares.
  it('the split is continuous and centred on physics: a\'s share is s0 at u = p, rises smoothly with u, gives none to a man with none; over 1,000 seeds a\'s balance share fills at least 7 of 10 bins, none over 35%', () => {
    expect(shareOf(0.3, 0.7, 0.7)).toBeCloseTo(0.3, 9); expect(shareOf(0, 0.7, 0.99)).toBe(0); expect(shareOf(1, 0.7, 0.01)).toBe(1);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9); expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5); expect(normalQuantile(0.01)).toBeCloseTo(-2.326348, 5);
    for (let u = 0.005; u < 0.99; u += 0.005) { const d = shareOf(0.3, 0.7, u + 0.005) - shareOf(0.3, 0.7, u); expect(d).toBeGreaterThan(0); expect(d).toBeLessThan(0.03); }
    const bins = new Array<number>(10).fill(0);
    for (const s of seeds(1000)) {
      const p = pair(even, even, 6, 0, Math.PI, s); p.one(); const c = p.st.contacts[0]!;
      bins[Math.min(9, Math.floor((c.amountsA.bal / (c.amountsA.bal + c.amountsB.bal)) * 10))]!++;
    }
    expect(bins.filter((n) => n > 0).length).toBeGreaterThanOrEqual(7); expect(Math.max(...bins)).toBeLessThanOrEqual(350);
  });

  it('nothing is pooled: balance, wind, turn and grip are each split on their own physical shares by the one draw; each man keeps his own sense of turn; the knock is untouched', () => {
    const p = pair(even, even, 7, 0, Math.PI / 2 + 0.6, 7); const raw = rawOf(p); p.one(); const c = p.st.contacts[0]!;
    expect(c.margin).toBeCloseTo(c.p - c.u, 12);
    const sb = shareOf(raw.a.bal / (raw.a.bal + raw.b.bal), c.p, c.u);
    expect(c.amountsA.bal).toBeCloseTo(sb * (raw.a.bal + raw.b.bal), 9); expect(c.amountsA.bal + c.amountsB.bal).toBeCloseTo(raw.a.bal + raw.b.bal, 9);
    expect(c.amountsA.wind + c.amountsB.wind).toBeCloseTo(raw.a.wind + raw.b.wind, 9);
    expect(Math.sign(c.amountsB.turn)).toBe(Math.sign(raw.b.turn));
    expect(c.amountsA.dvx).toBeCloseTo(raw.a.dvx, 9); expect(c.amountsB.dvx).toBeCloseTo(raw.b.dvx, 9);
    // a chest-on hitter has no turn of his own, so the man hit on the shoulder keeps all of it
    expect(raw.a.turn).toBe(0); expect(c.amountsA.turn).toBe(0);
  });

  it('parity: the chance is clamped; big v small on the chest, the strong man loses more balance in 10% to 40% of 1,000 seeds, never 0, and each comes off better than physics says with chance p', () => {
    expect(chanceOf(pair(big, small, 9, 0))).toBeLessThanOrEqual(0.9); expect(chanceOf(pair(small, big, 0, -9))).toBeGreaterThanOrEqual(0.1);
    let more = 0, under = 0, p = 0;
    for (const s of seeds(1000)) {
      const q = pair(big, small, 6, 0, Math.PI, s); const r = rawOf(q); q.one(); const c = q.st.contacts[0]!; p = c.p;
      if (c.amountsA.bal > c.amountsB.bal) more++;
      if (c.amountsA.bal < r.a.bal) under++;
    }
    expect(more / 1000).toBeGreaterThanOrEqual(0.10); expect(more / 1000).toBeLessThanOrEqual(0.40);
    expect(Math.abs(under / 1000 - p)).toBeLessThan(3 * Math.sqrt(p * (1 - p) / 1000));
  });

  it('who was struck matters: run into a man\'s back at 9 m/s, the hitter loses more balance than the victim in under 5% of 1,000 seeds (even men, and big into small)', () => {
    for (const [ha, vb] of [[even, even], [big, small]] as const) {
      let worse = 0;
      for (const s of seeds(1000)) { const q = pair(ha, vb, 9, 0, 0, s); q.one(); const c = q.st.contacts[0]!; if (c.amountsA.bal > c.amountsB.bal) worse++; }
      expect(worse / 1000).toBeLessThan(0.05);
    }
  });

  it('a square shoulder-to-shoulder hit spins neither man past what the whole impulse at his own landing could', () => {
    for (const s of seeds(300)) {
      const q = pair(even, small, 7, 0, Math.PI / 2, s); q.a.facing = Math.PI / 2; const r = rawOf(q); q.one(); const c = q.st.contacts[0]!;
      expect(r.turnMaxA).toBeGreaterThan(0); expect(r.turnMaxB).toBeGreaterThan(0);
      expect(Math.abs(c.amountsA.turn)).toBeLessThanOrEqual(r.turnMaxA + 1e-9); expect(Math.abs(c.amountsB.turn)).toBeLessThanOrEqual(r.turnMaxB + 1e-9);
    }
  });

  it('awareness: a man hit from behind is braced less than one who faces it (unless he is finishing a check), and his brace absorbs less of a brush', () => {
    const p = pair(even, even, 6, 0); const b = p.st.bodies[p.ib]!;
    const front = braceOf(p.b, b, p.mb, landingOf(p.b, 'L', -1, 0), false);
    p.b.facing = 0; const back = braceOf(p.b, b, p.mb, landingOf(p.b, 'L', -1, 0), false);
    expect(back).toBeLessThan(front * 0.35); expect(braceOf(p.b, b, p.mb, landingOf(p.b, 'L', -1, 0), true)).toBe(1);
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

  it('a contact worth drawing emits one `contact` event with its line, point, impulse and distance to the boards; a brush emits none (fix round 1: by its amounts)', () => {
    const p = pair(big, small, 9, 0, 0); p.one(); const e = p.ctx.out.filter((x) => x.type === 'contact'); expect(e.length).toBe(1);
    const ev = e[0]!;
    if (ev.type !== 'contact') throw new Error('not a contact');
    expect(ev.detail.n).toEqual({ x: 1, y: 0 }); expect(ev.detail.impulse).toBeGreaterThan(150); expect(ev.detail.boards).toBeGreaterThan(10);
    expect(ev.playerId).toBe(p.a.id); expect(ev.detail.driver).toBe(p.a.id);
    expect(ev.detail.n).not.toBe(p.st.contacts[0]!.n);
    const q = pair(even, even, 3, 0); q.one(); expect(q.ctx.out.filter((x) => x.type === 'contact').length).toBe(0);
  });

  it('brace absorbs a brush: under TUNING.contact.brush a square-on bump costs no balance, wind or grip; teammates give way below mateClosing', () => {
    const r = rawOf(pair(even, even, 3, 0)); expect(r.impulse).toBeLessThan(TUNING.contact.brush);
    expect(r.a.bal).toBe(0); expect(r.b.bal).toBe(0); expect(r.b.wind).toBe(0);
    // the same 5 m/s hit costs an opponent balance, a teammate none; at 9 m/s the teammate pays too
    const opp = pair(even, even, 5, 0, 0); const mate = pair(even, even, 5, 0, 0); mate.b.side = mate.a.side;
    expect(rawOf(opp).b.bal).toBeGreaterThan(0); expect(rawOf(mate).b.bal).toBe(0);
    const hard = pair(even, even, 9, 0, 0); hard.b.side = hard.a.side; expect(rawOf(hard).b.bal).toBeGreaterThan(0);
  });

  it('fallen men: a man down loses no more balance from a knock (his time down is not extended), the man who runs into him takes his own knock, and balance never goes under the floor', () => {
    for (const s of seeds(50)) {
      const p = pair(big, small, 9, 0, 0, s); const b = p.st.bodies[p.ib]!; b.bal = -0.2; b.legs = 'down'; p.b.downT = 1;
      p.one(); expect(b.bal).toBe(-0.2); expect(p.st.contacts[0]!.amountsB.dvx).toBeGreaterThan(0);
      expect(p.st.contacts[0]!.amountsA.dvx).toBeLessThan(0); expect(p.a.vel.x).toBeLessThan(9);
      const q = pair(big, small, 12, 0, 0, s); q.one(); expect(q.st.bodies[q.ib]!.bal).toBeGreaterThanOrEqual(TUNING.body.balFloor);
    }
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
    expect(c.amountsB.bal).toBe(0); expect(c.amountsB.dvx).toBeGreaterThan(0); expect(c.amountsA.dvx).toBeLessThan(0); expect(c.fellB).toBe(false);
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

/** pair() with the puck on one man's blade (`carrier`), carried 3 s so far, his grip full. */
function pairWithPuck(defA: PlayerDef, defB: PlayerDef, va: number, vb: number, facingB: number, seed: number | undefined, carrier: 'a' | 'b'): Pair {
  const p = pair(defA, defB, va, vb, facingB, seed);
  const c = carrier === 'a' ? p.a : p.b;
  p.st.carrierId = c.id; p.st.possession = c.side; p.st.lastTouch = { id: c.id, side: c.side };
  p.st.touches = { side: c.side, ids: [c.id], ticks: [p.st.tick - Math.round(3 / DT)] };
  p.st.puck.pos = { x: c.pos.x, y: c.pos.y + 0.5 }; p.st.puck.vel = { x: c.vel.x, y: c.vel.y };
  return p;
}
/** The first seed (from 1) at which the puck comes off, run. */
function firstLost(make: (seed: number) => Pair): Pair {
  for (let s = 1; s < 500; s++) { const p = make(s); p.one(); if (p.st.carrierId === null) return p; }
  throw new Error('never lost');
}
const turnovers = (p: Pair): GameEvent[] => p.ctx.out.filter((e) => e.type === 'turnover');

describe('the puck in contact (contact and flow, Task 6)', () => {
  it('the puck comes off when his grip runs out, and how often follows the contact: a light bump almost never, a heavy hit on his stick side most of the time, a fall always', () => {
    const lost = (va: number, facingB: number): number => share(seeds(400), (s) => { const p = pairWithPuck(even, even, va, 0, facingB, s, 'b'); p.one(); return p.st.carrierId === null; });
    expect(lost(2.5, Math.PI)).toBeLessThan(0.05);
    const mid = lost(6, Math.PI); expect(mid).toBeGreaterThan(0.15); expect(mid).toBeLessThan(0.75);
    expect(lost(9, Math.PI / 2 + 0.3)).toBeGreaterThan(mid);
    let falls = 0;
    for (const s of seeds(200)) { const p = pairWithPuck(big, small, 9, 0, 0, s, 'b'); p.one(); if (p.b.downT > 0) { falls++; expect(p.st.carrierId).toBeNull(); } }
    expect(falls).toBeGreaterThan(0);
  });

  it('no second draw: a contact on a carrier makes one draw', () => {
    const p = pairWithPuck(even, even, 6, 0, Math.PI, 3, 'b'); const n0 = draws(p); p.one(); expect(draws(p) - n0).toBe(1);
  });

  it('better hands keep it more: puckHandling 90 loses it under 80% as often as 40 (same collision, 600 seeds)', () => {
    // (Fix round 1: the brief's 6 m/s square-on bump, where the draw decides it; at 7 m/s on his stick side both lose it nearly always.)
    const lostWith = (hands: number): number => share(seeds(600), (s) => { const p = pairWithPuck(even, def({ puckHandling: hands }), 6, 0, Math.PI, s, 'b'); p.one(); return p.st.carrierId === null; });
    const lostHi = lostWith(90), lostLo = lostWith(40);
    expect(lostLo).toBeGreaterThan(0);
    expect(lostHi / lostLo).toBeLessThan(0.8);
  });

  // Controller ruling (Task 5 re-review; Task 6 fix round 2: no clip, grip's own spread splitGrip): the one draw moves the
  // carrier's grip lost continuously.
  it('the draw scales his grip lost: exp(splitGrip * against), 1 at u = p, under 1 when it favours him, over 1 against him, with no clip', () => {
    expect(gripScale(0)).toBe(1);
    expect(gripScale(-0.2)).toBeLessThan(1); expect(gripScale(0.2)).toBeGreaterThan(1);
    expect(gripScale(3)).toBeCloseTo(Math.exp(TUNING.contact.splitGrip * 3), 9); expect(gripScale(-3)).toBeCloseTo(Math.exp(-TUNING.contact.splitGrip * 3), 9);
    for (let x = -3; x < 3; x += 0.1) expect(gripScale(x + 0.1)).toBeGreaterThan(gripScale(x));
  });

  it('a contact physics says he just keeps the puck through is lost in some seeds and kept in others, less often the stronger he is; one far below or far above his grip is almost never flipped', () => {
    const lostAt = (attacker: PlayerDef, carrier: PlayerDef, va: number, facingB: number): number =>
      share(seeds(400), (s) => { const p = pairWithPuck(attacker, carrier, va, 0, facingB, s, 'b'); p.one(); return p.st.carrierId === null && p.b.downT === 0; });
    const edge = lostAt(even, even, 6.5, Math.PI / 2 + 0.9);
    expect(edge).toBeGreaterThan(0.05); expect(edge).toBeLessThan(0.95);
    expect(lostAt(even, def({ strength: 90, balance: 90, poise: 90 }), 6.5, Math.PI / 2 + 0.9)).toBeLessThan(edge);
    // Far below: a 3 m/s bump square on; far above: a big man square into a light carrier with poor hands at 12 m/s.
    expect(lostAt(even, even, 3, Math.PI)).toBeLessThan(0.02);
    const heavy = def({ weightKg: 105, strength: 90 }), weak = def({ weightKg: 72, strength: 30, puckHandling: 5, balance: 95 });
    expect(share(seeds(400), (s) => { const p = pairWithPuck(heavy, weak, 12, 0, Math.PI, s, 'b'); p.one(); return p.st.carrierId === null; })).toBeGreaterThan(0.98);
  });

  // Fix round 2 (review Important 1-3): the chance of losing it rises smoothly with the knock, owes nothing to which side
  // of his nose a head-on man is by a rounding error, and falls steadily with his hands.
  it('loss against closing speed, square on, 4 to 10 m/s in 1 m/s steps: never falling, no step over 0.25', () => {
    const curve = [4, 5, 6, 7, 8, 9, 10].map((v) => share(seeds(400), (s) => { const p = pairWithPuck(even, even, v, 0, Math.PI, s, 'b'); p.one(); return p.st.carrierId === null; }));
    for (let i = 1; i < curve.length; i++) { expect(curve[i]!).toBeGreaterThanOrEqual(curve[i - 1]!); expect(curve[i]! - curve[i - 1]!).toBeLessThanOrEqual(0.25); }
    expect(curve[0]!).toBeLessThan(curve[curve.length - 1]!);
  });

  it('the 6 m/s square-on bump reads the same for a left and a right shot (within 0.10), and does not change when he is turned by 1e-6 rad', () => {
    const lost = (carrier: PlayerDef, facingB: number): number => share(seeds(400), (s) => { const p = pairWithPuck(even, carrier, 6, 0, facingB, s, 'b'); p.one(); return p.st.carrierId === null; });
    const left = lost(even, Math.PI), right = lost(def({ shoots: 'R' }), Math.PI);
    for (const x of [left, right]) { expect(x).toBeGreaterThan(0.15); expect(x).toBeLessThan(0.75); }
    expect(Math.abs(left - right)).toBeLessThanOrEqual(0.10);
    for (const c of [even, def({ shoots: 'R' })]) for (const d of [1e-6, -1e-6]) expect(Math.abs(lost(c, Math.PI + d) - lost(c, Math.PI))).toBeLessThanOrEqual(0.01);
  });

  it('better hands keep it steadily more: at the 6 m/s square-on bump, puckHandling 40 > 50 > 70 > 90, each at least 0.03 apart, none 0 (600 seeds)', () => {
    const lostWith = (hands: number): number => share(seeds(600), (s) => { const p = pairWithPuck(even, def({ puckHandling: hands }), 6, 0, Math.PI, s, 'b'); p.one(); return p.st.carrierId === null; });
    const l = [40, 50, 70, 90].map(lostWith);
    for (let i = 1; i < l.length; i++) expect(l[i - 1]! - l[i]!).toBeGreaterThanOrEqual(0.03);
    expect(l[3]!).toBeGreaterThan(0);
  });

  it('between contacts a carrier regathers the puck: grip comes back toward 1 at 1 / (regather seconds by his hands); not in a contact, not for a man without the puck', () => {
    const R = TUNING.contact.regather;
    const st = stateWith({ carrier: 'home', puckX: 0 });
    const defs = new Map(st.skaters.map((k) => [k.id, { ...def({}), id: k.id }] as [string, PlayerDef]));
    const ic = st.skaters.findIndex((k) => k.id === st.carrierId), c = st.skaters[ic]!;
    const hands = (ph: number): void => { defs.set(c.id, { ...defs.get(c.id)!, attrs: { ...defs.get(c.id)!.attrs, puckHandling: ph } }); };
    hands(50);
    const secs = R.at0 + (R.at100 - R.at0) * 0.5;
    st.bodies[ic]!.grip = 0.4;
    const other = st.skaters.findIndex((k) => k.id !== c.id); st.bodies[other]!.grip = 0.3;
    for (let i = 0; i < Math.round(0.3 / DT); i++) { st.tick++; regather(st, defs); }
    expect(st.bodies[ic]!.grip).toBeCloseTo(0.4 + Math.round(0.3 / DT) * DT / secs, 9);
    expect(st.bodies[other]!.grip).toBe(0.3);
    for (let i = 0; i < Math.round(secs / DT); i++) { st.tick++; regather(st, defs); }
    expect(st.bodies[ic]!.grip).toBe(1);
    // Better hands regather faster; in a contact this tick, none.
    st.bodies[ic]!.grip = 0.4; hands(90); st.tick++; regather(st, defs); const fast = st.bodies[ic]!.grip;
    st.bodies[ic]!.grip = 0.4; hands(40); st.tick++; regather(st, defs); expect(st.bodies[ic]!.grip).toBeLessThan(fast);
    st.bodies[ic]!.grip = 0.4; st.tick++;
    st.contacts.push({ a: c.id, b: st.skaters[other]!.id, lastTick: st.tick } as unknown as GameState['contacts'][number]); // (regather reads only these)
    regather(st, defs); expect(st.bodies[ic]!.grip).toBe(0.4);
    // Full recovery from 0 takes regather.at0 s at puckHandling 0 and at100 s at 100: about 0.6 to 1.5 s.
    expect(R.at100).toBeGreaterThanOrEqual(0.6); expect(R.at0).toBeLessThanOrEqual(1.5); expect(R.at100).toBeLessThan(R.at0);
  });

  it('a kept puck costs grip, and grip is 1 again at his next pickup', () => {
    let kept: Pair | null = null;
    for (let s = 1; s < 400 && kept === null; s++) { const p = pairWithPuck(even, even, 6.5, 0, Math.PI / 2 + 0.9, s, 'b'); p.one(); if (p.st.carrierId === p.b.id) kept = p; }
    const p = kept!;
    expect(p.st.bodies[p.ib]!.grip).toBeLessThan(1); expect(p.st.bodies[p.ib]!.grip).toBeGreaterThan(0);
    // In a game: every pickup leaves the new carrier's grip at 1, among them men whose grip a contact had cut.
    const g = createGame(gameSetup(1));
    let pickups = 0, refilled = 0;
    const lastGrip = new Map<string, number>();
    while (!g.done && g.state.period === 1) {
      const before = g.state.carrierId;
      g.step(); g.drainEvents();
      const st = g.state, id = st.carrierId;
      if (id !== null && id !== before) {
        const t = st.touches;
        if (t.ids[t.ids.length - 1] === id && t.ticks[t.ticks.length - 1] === st.tick) {
          pickups++;
          const i = st.skaters.findIndex((k) => k.id === id);
          if ((lastGrip.get(id) ?? 1) < 1) refilled++;
          // (a contact later in the same tick may already have cost him some again)
          if (!st.contacts.some((c) => c.lastTick === st.tick && (c.a === id || c.b === id))) expect(st.bodies[i]!.grip).toBe(1);
        }
      }
      st.skaters.forEach((k, i) => { if (k.id !== st.carrierId) return; lastGrip.set(k.id, st.bodies[i]!.grip); });
    }
    expect(pickups).toBeGreaterThan(50); expect(refilled).toBeGreaterThan(0);
  }, 60_000);

  it('the loose puck goes where the contact sends it: along the line of the hit, with part of his speed, under 14 m/s', () => {
    const p = firstLost((s) => pairWithPuck(even, even, 9, 0, Math.PI, s, 'b'));
    expect(p.st.puck.vel.x).toBeGreaterThan(0.5); expect(Math.hypot(p.st.puck.vel.x, p.st.puck.vel.y)).toBeLessThan(14);
    // He may not pick it straight back up; it stays where his blade had it.
    expect(p.st.pickupBlock?.ids).toContain(p.b.id); expect(p.st.puck.pos).toEqual({ x: 0.35, y: 0.5 });
    expect(p.st.strip).toMatchObject({ by: p.a.id, from: p.b.id, tick: p.st.tick });
    expect(p.st.strip!.held).toBeCloseTo(3, 6);
    expect(p.st.contacts[0]!.puckLoose).toBe(true);
  });

  it('it is a turnover for the other man: `contact`, or `hit` when he was finishing a check', () => {
    const p = firstLost((s) => pairWithPuck(even, even, 9, 0, Math.PI, s, 'b'));
    expect(turnovers(p)).toHaveLength(1);
    expect(turnovers(p)[0]).toMatchObject({ type: 'turnover', side: 'home', playerId: p.a.id, otherId: p.b.id, detail: { how: 'contact' } });
    // The contact event (puckLoose) comes before it.
    const cev = p.ctx.out.findIndex((e) => e.type === 'contact'); expect(cev).toBeGreaterThanOrEqual(0); expect(cev).toBeLessThan(p.ctx.out.indexOf(turnovers(p)[0]!));
    const checked = firstLost((s) => { const q = pairWithPuck(even, even, 9, 0, Math.PI, s, 'b'); q.st.checks.push({ hitterId: q.a.id, targetId: q.b.id, sinceTick: q.st.tick - 5 }); return q; });
    expect(turnovers(checked)[0]).toMatchObject({ detail: { how: 'hit' } });
    // A teammate who knocks it off him wins nothing: the puck is loose, with no turnover and no strip.
    const mate = firstLost((s) => { const q = pairWithPuck(even, even, 14, 0, Math.PI, s, 'b'); q.b.side = 'home'; return q; });
    expect(turnovers(mate)).toHaveLength(0); expect(mate.st.strip).toBeNull(); expect(mate.st.contacts[0]!.puckLoose).toBe(true);
  });
});

// Fix round 1 (controller rulings): the carrier shields the puck with his body, and a checker he has registered is seen.
describe('the puck in contact: shielding and a checker seen (Task 6 fix round 1)', () => {
  const lostShare = (va: number, facingB: number, n: number, setup?: (p: Pair) => void): number =>
    share(seeds(n), (s) => { const p = pairWithPuck(even, even, va, 0, facingB, s, 'b'); setup?.(p); p.one(); return p.st.carrierId === null; });

  it('the same knock from his off-puck side (his body between the man and the blade) loses it in under a quarter as many seeds as on his puck side', () => {
    // b shoots left: facing pi/2 + 0.6 the man comes on his left, the blade's side; mirrored, the same landing on his right.
    const on = lostShare(7, Math.PI / 2 + 0.6, 400), off = lostShare(7, -(Math.PI / 2 + 0.6), 400);
    expect(on).toBeGreaterThan(0.2);
    expect(off).toBeLessThan(on / 4);
  });

  it('a checker he has registered (his plan\'s checker) strips it from the side less often than one he has not seen', () => {
    const plan = (p: Pair): void => { p.st.carrierPlan = { id: p.b.id, kind: 'carry', lane: null, toId: null, to: null, tick: p.st.tick - 10, checker: p.a.id }; };
    const blind = lostShare(7, Math.PI / 2 + 0.6, 400), seen = lostShare(7, Math.PI / 2 + 0.6, 400, plan);
    expect(seen).toBeLessThan(blind);
    // Seen, he is braced against him: more of the knock is brushed off.
    const pb = pairWithPuck(even, even, 7, 0, Math.PI / 2 + 0.6, 1, 'b'); const pr = pairWithPuck(even, even, 7, 0, Math.PI / 2 + 0.6, 1, 'b'); plan(pr);
    pb.one(); pr.one();
    expect(pr.st.contacts[0]!.amountsB.bal).toBeLessThan(pb.st.contacts[0]!.amountsB.bal);
  });

  it('a protecting carrier has his back to the man on him: in a game (seed 1), over 70% of protect ticks with an opponent within 2 m and no contest steering him have the blade on the far side of his body', () => {
    const g = createGame(gameSetup(1));
    let n = 0, shielded = 0;
    while (!g.done && g.state.period === 1) {
      g.step(); g.drainEvents();
      const st = g.state, plan = st.carrierPlan;
      if (st.phase !== 'live' || plan === null || plan.kind !== 'protect' || st.carrierId === null || st.tick - plan.tick < 15) continue;
      const c = st.skaters.find((k) => k.id === st.carrierId)!;
      if (c.contestId !== null) continue; // a contest steers him (brain.ts: busy)
      let near: SkaterState | null = null, nd = 2;
      for (const o of st.skaters) if (o.onIce && o.side !== c.side) { const d = Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y); if (d < nd) { nd = d; near = o; } }
      if (near === null) continue;
      n++;
      const b = { x: 0, y: 0 }; bladePos(c.pos, c.facing, gameSetup(1)[c.side].players.find((p) => p.id === c.id)!.shoots, b);
      if ((b.x - c.pos.x) * (near.pos.x - c.pos.x) + (b.y - c.pos.y) * (near.pos.y - c.pos.y) < 0) shielded++;
    }
    expect(n).toBeGreaterThan(30);
    expect(shielded / n).toBeGreaterThan(0.7);
  }, 60_000);
});

// ---- Task 7: staying in contact (push, rolling off, the grip running down) ----

type Lean = Pair & {
  /** Steps game movement (prune, stepSkater with his body, resolveBodies with the contact context, regather) for `seconds`. */
  run(seconds: number): void;
  ib: number;
};
type LeanOpts = {
  seed?: number; carrier?: 'a' | 'b'; stickSide?: boolean; balB?: number;
  /** Held as an engaged pair with these ties (the old ride's hold) instead of sustained. */
  hold?: number;
};
/**
 * `a` and `b` in contact at rest (b at x 0.5, a touching him on his -x side), each with his target 5 m beyond the other,
 * stepped for `seconds`. With `carrier` that man has the puck (grip full). `stickSide`: the man comes at his blade's side of
 * his body; since Task 6 fix round 2 the shield's blade geometry is what that means (contact.ts shieldOf), and facing the
 * man he leans on, his blade is in front of him toward him (shield about 0.87; a man behind him or on his far side is
 * shielded), which is how the two stand here; the flag only documents it (see the grip test, which checks the shield).
 */
function leaning(defA: PlayerDef, defB: PlayerDef, seconds: number, o: LeanOpts = {}): Lean {
  const p = pair(defA, defB, 0, 0, Math.PI, o.seed ?? 1);
  const r = p.ma.radius + p.mb.radius;
  p.a.pos = { x: 0.5 - r, y: 0 }; p.b.pos = { x: 0.5, y: 0 };
  p.a.target = { x: 5.5, y: 0 }; p.b.target = { x: 0.5 - r - 5, y: 0 };
  if (o.balB !== undefined) p.st.bodies[p.ib]!.bal = o.balB;
  if (o.carrier !== undefined) {
    const c = o.carrier === 'a' ? p.a : p.b;
    p.st.carrierId = c.id; p.st.possession = c.side; p.st.lastTouch = { id: c.id, side: c.side };
    p.st.touches = { side: c.side, ids: [c.id], ticks: [p.st.tick - Math.round(3 / DT)] };
    p.st.puck.pos = { x: c.pos.x, y: c.pos.y + 0.5 };
  }
  const engaged = o.hold === undefined ? undefined : [{ i: 0, j: 1, tieI: o.hold, tieJ: o.hold }];
  const run = (secs: number): void => {
    for (let k = 0; k < Math.round(secs / DT); k++) {
      p.st.tick++;
      pruneContacts(p.st);
      const ha = pushedOn(p.st, p.a.id), hb = pushedOn(p.st, p.b.id);
      stepSkater(p.a, p.ma, DT, undefined, p.st.bodies[p.ia], ha);
      stepSkater(p.b, p.mb, DT, undefined, p.st.bodies[p.ib], hb);
      resolveBodies([p.a, p.b], (id) => (id === p.a.id ? p.ma : p.mb), [p.ma, p.mb], engaged, engaged?.length ?? 0, p.ctx);
      regather(p.st, p.ctx.defs);
    }
  };
  run(seconds);
  return Object.assign(p, { run });
}
const leaningOnCarrier = (defA: PlayerDef, defB: PlayerDef, seconds: number, o: LeanOpts = {}): Lean => leaning(defA, defB, seconds, { carrier: 'b', ...o });
/** Both men's targets turned away from each other: they part. Stepped for `seconds`. */
function free(p: Lean, seconds: number): void {
  p.a.target = { x: p.a.pos.x - 10, y: 0 }; p.b.target = { x: p.b.pos.x + 10, y: 0 };
  p.run(seconds);
}
/** How far `small`'s man is driven back in 1 s by `big` with his balance at `bal` at the start. */
const driven = (bal: number): number => leaning(big, small, 1, { balB: bal, seed: neutralSeed(big, small, { balB: bal }) }).b.pos.x - 0.5;
/** The first seed (from 1) whose first draw is within 0.01 of `u`. */
function seedFor(u: number): number {
  for (let s = 1; s < 100000; s++) if (Math.abs(createRng(s).next() - u) < 0.01) return s;
  throw new Error('no seed');
}
/** Convention (Task 7 fix round 2): a unit test of a deterministic physical rule is read at a neutral draw (u = p, this seed); the draw's own effect has its own many-seed test. */
function neutralSeed(defA: PlayerDef, defB: PlayerDef, o: LeanOpts = {}): number {
  return seedFor(leaning(defA, defB, DT, o).st.contacts[0]!.p);
}
/** Grip lost in 1 s by a carrier (`a`, first in state.skaters) leaned on, on his stick side, by an even man, the contact's draw at about `u` (u under p favours a). */
const drainAt = (u: number): number => { const p = leaning(even, even, 1, { carrier: 'a', stickSide: true, seed: seedFor(u) }); expect(Math.abs(p.st.contacts[0]!.u - u)).toBeLessThan(0.01); return 1 - p.st.bodies[p.ia]!.grip; };

/** A carrier (b) at rest leaned on by a checker; he steers across the line of contact (+y): is he 1.5 m past him within 1.5 s? */
function rolledOff(seed: number, hold?: number): boolean {
  const p = leaningOnCarrier(even, even, 0.2, { seed, hold });
  p.b.target = { x: p.b.pos.x, y: 20 };
  for (let k = 0; k < Math.round(1.5 / DT / 5); k++) { p.run(5 * DT); if (p.b.pos.y - p.a.pos.y > 1.5) return true; }
  return false;
}
/** A carrier (b) at 7 m/s along +x run into from the side (his left) at 3 m/s by a man leaning on toward 5 m beyond him: over 1 s, does his speed stay over 4.5 m/s? */
function keptGoing(seed: number): boolean {
  const p = pairWithPuck(even, even, 0, 7, 0, seed, 'b');
  const r = p.ma.radius + p.mb.radius;
  p.b.pos = { x: 0, y: 0 }; p.b.facing = 0; p.b.target = { x: 40, y: 0 };
  p.a.pos = { x: 0, y: -r + 0.02 }; p.a.vel = { x: 0, y: 3 }; p.a.facing = Math.PI / 2; p.a.target = { x: 0, y: 5 };
  const l = Object.assign(p, { run: (_: number) => undefined }) as unknown as Lean;
  let min = Infinity;
  for (let k = 0; k < Math.round(1 / DT); k++) {
    p.st.tick++; pruneContacts(p.st);
    stepSkater(p.a, p.ma, DT, undefined, p.st.bodies[p.ia], pushedOn(p.st, p.a.id));
    stepSkater(p.b, p.mb, DT, undefined, p.st.bodies[p.ib], pushedOn(p.st, p.b.id));
    resolveBodies([p.a, p.b], (id) => (id === p.a.id ? p.ma : p.mb), [p.ma, p.mb], undefined, 0, p.ctx);
    p.a.target = { x: p.b.pos.x, y: p.b.pos.y + 5 };
    min = Math.min(min, Math.hypot(p.b.vel.x, p.b.vel.y));
  }
  void l;
  return min > 4.5;
}

describe('staying in contact: push, rolling off, the grip running down (contact and flow, Task 7)', () => {
  it('the stronger man drives the other back: after 1 s the pair has moved over 0.3 m his way, and the man out-pushed has lost balance', () => {
    const p = leaning(big, small, 1, { seed: neutralSeed(big, small) }); expect(Math.abs(p.st.contacts[0]!.u - p.st.contacts[0]!.p)).toBeLessThan(0.01);
    expect(p.b.pos.x - 0.5).toBeGreaterThan(0.3); expect(p.st.bodies[p.ib]!.bal).toBeLessThan(0.95); expect(p.st.contacts[0]!.push).toBeGreaterThan(0);
  });
  // Read at a neutral draw (neutralSeed); how the draw splits unequal men is the many-seed test below.
  it('even men hold each other: under 0.15 m either way in 1 s', () => {
    const p = leaning(even, even, 1, { seed: neutralSeed(even, even) }); expect(p.st.contacts[0]!.p).toBeCloseTo(0.5, 6);
    expect(Math.abs(p.b.pos.x - 0.5)).toBeLessThan(0.15);
  });
  it('an off-balance man cannot push: at balance 0.2 the same man is driven back over twice as far', () => { expect(driven(0.2)).toBeGreaterThan(driven(1) * 2); });
  it('no draws while they stay together', () => { const p = leaning(even, even, 0.1); const n0 = draws(p); p.run(2); expect(draws(p)).toBe(n0); });
  it('he can roll off: a carrier steering across the line of contact is past the checker (1.5 m beyond him) within 1.5 s in over half of 200 seeds; with the old hold he never was', () => {
    expect(share(seeds(200), (s) => rolledOff(s))).toBeGreaterThan(0.5);
    expect(share(seeds(20), (s) => rolledOff(s, 1))).toBe(0);
  });
  it('a carrier skating at 7 m/s who is run into from the side at 3 m/s keeps going: his speed stays over 4.5 m/s in over 60% of 300 seeds', () => { expect(share(seeds(300), keptGoing)).toBeGreaterThan(0.6); });
  it('the grip runs down under a push and comes back when he is free: 1 s of a full push on his stick side costs 0.4 to 0.9; 1 s free gives it back', () => {
    expect(shieldOf(leaningOnCarrier(even, even, 0).b, even, -1, 0)).toBeGreaterThan(0.8);
    // (Read at a neutral draw, u about p: how the draw moves it is the test after next. At seed 1's draw, u 0.09, it reads 0.87.)
    const p = leaningOnCarrier(even, even, 1, { stickSide: true, seed: seedFor(0.5) }); expect(p.st.contacts[0]!.p).toBeCloseTo(0.5, 6);
    const g = p.st.bodies[p.ib]!.grip; expect(1 - g).toBeGreaterThan(0.4); expect(1 - g).toBeLessThan(0.9); free(p, 1); expect(p.st.bodies[p.ib]!.grip).toBe(1);
  });
  it('a carrier leaned on long enough loses it: a weak-handed man under a strong man\'s push on his stick side for 3 s has lost the puck in over 90% of seeds, and it is a `contact` turnover', () => {
    const strong = def({ strength: 90, compete: 80 }), weak = def({ puckHandling: 30 });
    const lost = seeds(100).map((s) => leaningOnCarrier(strong, weak, 3, { stickSide: true, seed: s }));
    expect(share(lost.map((_, i) => i), (i) => lost[i]!.st.carrierId === null)).toBeGreaterThan(0.9);
    for (const p of lost) if (p.st.carrierId === null) expect(turnovers(p)[0]).toMatchObject({ playerId: p.a.id, otherId: p.b.id, detail: { how: 'contact' } });
  });
  it('how fast the grip runs down follows the contact\'s one draw: the favoured carrier loses it slower', () => { expect(drainAt(0.1)).toBeLessThan(drainAt(0.9)); });
  // ---- Fix round 1 (controller rulings 1 and 2) ----
  it('the push split follows the contact\'s one draw (pushShare): physics at u = p, a\'s share up when u < p, none for a man pushing nothing', () => {
    expect(pushShare(0.6, 0.4, 0.4)).toBeCloseTo(0.6, 12);
    expect(pushShare(0.6, 0.5, 0.2)).toBeGreaterThan(0.6); expect(pushShare(0.6, 0.5, 0.8)).toBeLessThan(0.6);
    expect(pushShare(0, 0.5, 0.01)).toBe(0); expect(pushShare(1, 0.5, 0.99)).toBe(1);
  });
  it('the stronger man usually, not always, wins the push: strength 75 v 65 at rest, he out-pushes the other in 65% to 95% of 400 seeds', () => {
    // 0.815 at pushSplit 0.1.
    const s75 = def({ strength: 75 }), s65 = def({ strength: 65 });
    expect(share(seeds(400), (s) => leaning(s75, s65, 0.2, { seed: s }).st.contacts[0]!.push > 0)).toBeGreaterThan(0.65);
    expect(share(seeds(400), (s) => leaning(s75, s65, 0.2, { seed: s }).st.contacts[0]!.push > 0)).toBeLessThan(0.95);
  });
  it('no cliff in the balance law: even men, the one starting at balance 0.93 and at 0.94, end 6 s alike (within 0.1 m and 0.01 of balance)', () => {
    // 0.050 m and 0.026 m; balance 0.99999 both (the sign switch it replaced drove the 0.93 man 0.90 m with his balance falling).
    const at = (bal: number): Lean => leaning(even, even, 6, { seed: neutralSeed(even, even, { balB: bal }), balB: bal });
    const p93 = at(0.93), p94 = at(0.94);
    expect(Math.abs(p93.b.pos.x - p94.b.pos.x)).toBeLessThan(0.1);
    expect(Math.abs(p93.st.bodies[p93.ib]!.bal - p94.st.bodies[p94.ib]!.bal)).toBeLessThan(0.01);
  });
  it('a one-point strength edge does not run away: strength 71 v 70 for 10 s, the weaker man keeps balance over 0.99', () => {
    // 0.99993 (the sign switch left him at 0.904); the pair drifts 1.35 m the stronger man's way.
    const p = leaning(def({ strength: 71 }), def({ strength: 70 }), 10, { seed: neutralSeed(def({ strength: 71 }), def({ strength: 70 })) });
    expect(p.st.bodies[p.ib]!.bal).toBeGreaterThan(0.99);
  });
  it('contactLoad: 0..1, the largest push against him over push.ref; none for a man in no contact', () => {
    const p = leaning(even, even, 0.5);
    expect(contactLoad(p.st, p.b.id)).toBeCloseTo(Math.min(1, p.st.contacts[0]!.pushA / TUNING.contact.push.ref), 12);
    expect(contactLoad(p.st, p.b.id)).toBeGreaterThan(0.9); expect(contactLoad(p.st, 'nobody')).toBe(0);
    free(p, 1); expect(contactLoad(p.st, p.b.id)).toBe(0);
  });
});


/**
 * Task 10: survives is the exact inversion of the resolver as built (controller ruling at dispatch: the plan's linear K 0.6
 * draw is gone). With T = own + other and s0 = own / T, a man who is `a` takes share s with
 * logit(s) = logit(s0) + split * (z(u) - z(p)) (shareOf), b takes 1 - s of a's share; a carrier's grip lost is his own
 * amount times exp(splitGrip * (z(u) - z(p))) from his side (gripScale). Each is monotone in u, so the chance his amount
 * stays under his reserve R is Phi of a threshold on z(u):
 *   split, a: s * T < R  <=>  z(u) < z(p) + (logit(R / T) - logit(s0)) / split;  b: the same with -z(p) and his own s0.
 *   grip,  a: L * exp(splitGrip * (z(u) - z(p))) < R  <=>  z(u) < z(p) + ln(R / L) / splitGrip;  b: with -z(p).
 */
describe('the carrier\'s valuation sees contact as it will go (contact and flow, Task 10)', () => {
  const C = TUNING.contact;
  /** The share of a fine uniform grid of draws u (midpoints) for which `amount(u)` stays under `reserve`: the draw integrated. */
  const integrated = (amount: (u: number) => number, reserve: number, n = 200_000): number => {
    let k = 0;
    for (let i = 0; i < n; i++) if (amount((i + 0.5) / n) < reserve) k++;
    return k / n;
  };
  it('survives, closed forms from the built model', () => {
    // Nothing to lose: 1 whatever the reserve above 0 (none of it at any draw); no reserve: 0.
    expect(survives(0, 0.7, 0.4, 0.5, true)).toBe(1); expect(survives(0, null, 0.4, 0.3, false)).toBe(1);
    expect(survives(0.3, 0.3, 0, 0.5, true)).toBe(0);
    // Neutral: p 0.5 (z(p) 0), equal amounts, his reserve his own amount: R / T = s0 = 1/2, so the threshold is z(u) < 0.
    expect(survives(0.4, 0.4, 0.4, 0.5, true)).toBeCloseTo(0.5, 12); expect(survives(0.4, 0.4, 0.4, 0.5, false)).toBeCloseTo(0.5, 12);
    // Reserve exactly his physical share (R / T = s0): he keeps exactly when the draw favours him, u < p for a (u > p for b).
    expect(survives(0.3, 0.6, 0.3, 0.27, true)).toBeCloseTo(0.27, 7); expect(survives(0.3, 0.6, 0.3, 0.27, false)).toBeCloseTo(0.73, 7);
    // Grip at its own amount: ln(R / L) = 0, so Phi(z(p)) = p for a, 1 - p for b.
    expect(survives(0.5, null, 0.5, 0.3, true)).toBeCloseTo(0.3, 7); expect(survives(0.5, null, 0.5, 0.3, false)).toBeCloseTo(0.7, 7);
    // The grip case is Phi(z(p) + ln(R / L) / splitGrip) (a) and Phi(-z(p) + ln(R / L) / splitGrip) (b).
    expect(survives(0.8, null, 0.6, 0.62, true)).toBeCloseTo(normalCdf(normalQuantile(0.62) + Math.log(0.6 / 0.8) / C.splitGrip), 12);
    expect(survives(0.8, null, 0.6, 0.62, false)).toBeCloseTo(normalCdf(-normalQuantile(0.62) + Math.log(0.6 / 0.8) / C.splitGrip), 12);
    // a and b mirror: b at p is a at 1 - p (the draw favours a below p, b above it).
    for (const [o, x, r, p] of [[0.3, 0.9, 0.5, 0.35], [1.2, 0.4, 0.9, 0.71]] as const) expect(survives(o, x, r, p, false)).toBeCloseTo(survives(o, x, r, 1 - p, true), 7);
    // A reserve at or over the pair's whole amount (R / T >= 1) is never reached; one man with all of it keeps it or not by physics alone.
    expect(survives(0.5, 0.5, 1.0, 0.9, false)).toBe(1); expect(survives(0.5, 0, 0.6, 0.5, true)).toBe(1); expect(survives(0.5, 0, 0.4, 0.5, true)).toBe(0);
    // The turn cap: never turned past the whole impulse at his own landing, so a cap under the reserve keeps him.
    expect(survives(3, 1, 2, 0.5, true, 1.9)).toBe(1); expect(survives(3, 1, 2, 0.5, true, 2.1)).toBe(survives(3, 1, 2, 0.5, true));
    // Monotone: more reserve keeps more, a bigger knock less, a better chance more (for a).
    // (Strictly while the reserve is under the pair's total, R < T: beyond it he keeps it at every draw.)
    for (let r = 0.15; r < 1.0; r += 0.05) {
      expect(survives(0.6, 0.5, r + 0.05, 0.4, true)).toBeGreaterThan(survives(0.6, 0.5, r, 0.4, true));
      expect(survives(0.6, null, r + 0.05, 0.4, false)).toBeGreaterThan(survives(0.6, null, r, 0.4, false));
      expect(survives(r + 0.05, 0.5, 0.6, 0.4, true)).toBeLessThan(survives(r, 0.5, 0.6, 0.4, true));
    }
    expect(survives(0.6, 0.5, 0.5, 0.6, true)).toBeGreaterThan(survives(0.6, 0.5, 0.5, 0.4, true));
  });
  it('survives is the draw integrated: over a fine grid of u, the share whose amount (shareOf, gripScale) stays under the reserve', () => {
    const zq = normalQuantile;
    for (const [own, other, R, p] of [[0.4, 0.7, 0.35, 0.3], [0.9, 0.2, 0.6, 0.55], [0.25, 0.25, 0.4, 0.8], [1.3, 0.6, 1.0, 0.45]] as const) {
      const T = own + other;
      // a: shareOf(a's share) of the total; b: the rest.
      expect(survives(own, other, R, p, true)).toBeCloseTo(integrated((u) => shareOf(own / T, p, u) * T, R), 3);
      expect(survives(own, other, R, p, false)).toBeCloseTo(integrated((u) => (1 - shareOf(other / T, p, u)) * T, R), 3);
      // grip: his own loss scaled by the draw from his side.
      expect(survives(own, null, R, p, true)).toBeCloseTo(integrated((u) => own * gripScale(zq(u) - zq(p)), R), 3);
      expect(survives(own, null, R, p, false)).toBeCloseTo(integrated((u) => own * gripScale(zq(p) - zq(u)), R), 3);
    }
  });
  /**
   * The keep chance at onset for the carrier in pair `p` as it stands: the smaller of survives(grip) and survives(balance),
   * from the resolver's own onset (onsetOf: rawContact, contactChance) and his grip and balance now.
   */
  const valuedKeep = (p: Pair, carrier: 'a' | 'b'): number => {
    const dx = p.b.pos.x - p.a.pos.x, dy = p.b.pos.y - p.a.pos.y, d = Math.hypot(dx, dy);
    const r = emptyRaw(), o: Onset = { checkA: false, checkB: false, ca: 0, cb: 0, p: 0.5 };
    const ba = p.st.bodies[p.ia]!, bb = p.st.bodies[p.ib]!;
    onsetOf(p.st, p.ctx.defs, p.a, p.b, ba, bb, p.ma, p.mb, dx / d, dy / d, r, o);
    const isA = carrier === 'a', mine = isA ? r.a : r.b, his = isA ? r.b : r.a, body = isA ? ba : bb;
    return Math.min(survives(mine.grip, null, body.grip, o.p, isA), survives(mine.bal, his.bal, body.bal, o.p, isA));
  };
  /** Carrier b at the origin facing `facingB` (shot L), the other man (a) at `from` moving `vel`; keepThrough over `secs`. */
  const keepWith = (from: { x: number; y: number }, vel: { x: number; y: number }, facingB: number, secs = 1, carrier: PlayerDef = even, man: PlayerDef = even): number => {
    const p = pairWithPuck(man, carrier, 0, 0, facingB, 1, 'b');
    p.b.pos = { x: 0, y: 0 }; p.b.vel = { x: 0, y: 0 }; p.b.target = { x: 0, y: 0 };
    p.a.pos = { ...from }; p.a.vel = { ...vel }; p.a.facing = Math.atan2(vel.y, vel.x); p.a.target = { x: from.x + vel.x, y: from.y + vel.y };
    return keepThrough(p.st, p.ctx.defs, p.b, secs);
  };
  it('keepThrough: 0.97 with nobody near; lower with a man closing fast than slow; lower on his stick side; lower already under a push; never under 0.03', () => {
    expect(keepWith({ x: -30, y: 0 }, { x: 0, y: 0 }, Math.PI)).toBe(0.97);
    // Standing 2.5 m off and not coming, or skating away: nobody reaches him.
    expect(keepWith({ x: -2.5, y: 0 }, { x: 0, y: 0 }, Math.PI)).toBe(0.97); expect(keepWith({ x: -2.5, y: 0 }, { x: -3, y: 0 }, Math.PI)).toBe(0.97);
    // Closing square on from 2.5 m: at 12 m/s against 7.5 m/s (both reach him inside the second; fix round 3: read at
    // TUNING.options.contact.closing of that, about 8 and 5 m/s, as they were before the closing fit).
    const fast = keepWith({ x: -2.5, y: 0 }, { x: 12, y: 0 }, Math.PI), slow = keepWith({ x: -2.5, y: 0 }, { x: 7.5, y: 0 }, Math.PI);
    expect(fast).toBeLessThan(slow); expect(slow).toBeLessThan(0.97);
    // Not reaching him within the horizon: 4 m/s from 2.5 m is 0.53 s away, so a 0.3 s horizon does not see it.
    expect(keepWith({ x: -2.5, y: 0 }, { x: 4, y: 0 }, Math.PI, 0.3)).toBe(0.97);
    // He faces +x with a left shot (blade ahead of him on his left, +y): a man coming in at the blade (from ahead on his
    // left) strips him more than one coming as fast at the other side of his body (from behind on his right).
    const stick = keepWith({ x: 1.8, y: 1.8 }, { x: -6, y: -6 }, 0), off = keepWith({ x: -1.8, y: -1.8 }, { x: 6, y: 6 }, 0);
    expect(stick, `stick ${stick}, off ${off}`).toBeLessThan(off);
    // Under a push: a man leaning on him (0.3 s in), against the same man beside him, his target away from the carrier.
    const leaned = leaningOnCarrier(even, even, 0.3);
    const pushedKeep = keepThrough(leaned.st, leaned.ctx.defs, leaned.b, 1);
    const calm = leaningOnCarrier(even, even, 0.3); calm.a.target = { x: calm.a.pos.x - 5, y: 0 }; calm.run(2 * DT);
    expect(pushedKeep, `grip ${leaned.st.bodies[leaned.ib]!.grip}`).toBeLessThan(keepThrough(calm.st, calm.ctx.defs, calm.b, 1));
    // Never outside [0.03, 0.97].
    for (let v = 0; v <= 14; v += 1) for (const f of [0, 1, 2, 3, 4, 5]) for (const big_ of [even, big]) {
      const k = keepWith({ x: -1.5, y: 0.3 }, { x: v, y: 0 }, f, 1, small, big_);
      expect(k).toBeGreaterThanOrEqual(0.03); expect(k).toBeLessThanOrEqual(0.97);
    }
    // A weak man hit at 14 m/s keeps it only if the hit does not land (fix round 2: 1 - lands * (1 - survives), survives near 0
    // here); the 0.03 floor is reached under a push (the next test's leaned carrier standing his ground).
    const hp = pairWithPuck(big, def({ puckHandling: 5, weightKg: 70, balance: 20 }), 0, 0, 0, 1, 'b');
    hp.b.pos = { x: 0, y: 0 }; hp.b.vel = { x: 0, y: 0 }; hp.b.target = { x: 0, y: 0 };
    hp.a.pos = { x: -1.5, y: 0 }; hp.a.vel = { x: 14, y: 0 }; hp.a.facing = 0; hp.a.target = { x: 12.5, y: 0 };
    const hard = keepThrough(hp.st, hp.ctx.defs, hp.b, 1), hl = keepLookOf(hp.st)!;
    expect(hard).toBeGreaterThanOrEqual(1 - hl.lands); expect(hard).toBeLessThan(1 - hl.lands + 0.01);
  });
  it('keepThrough is per option (fix round 1): skating away from a man closing keeps it more than skating at him; facing that turns the blade from him keeps it more; a push he skates out of ends', () => {
    // The carrier (b) stands at the origin facing pi; a man comes at him from -x at 9 m/s (fix round 3: read at
    // TUNING.options.contact.closing of that, about 6 m/s, as before the closing fit).
    const p = pairWithPuck(even, even, 0, 0, Math.PI, 1, 'b');
    p.b.pos = { x: 0, y: 0 }; p.b.vel = { x: 0, y: 0 }; p.b.target = { x: 0, y: 0 };
    p.a.pos = { x: -2.5, y: 0 }; p.a.vel = { x: 9, y: 0 }; p.a.facing = 0; p.a.target = { x: 6.5, y: 0 };
    const at = (vx: number, vy: number, facing: number): number => keepThrough(p.st, p.ctx.defs, p.b, 1, { vx, vy, facing, tx: vx * 3, ty: vy * 3 });
    // Away at 10 m/s (faster than he comes): no onset; at him at 3 m/s: a harder one than standing.
    expect(at(10, 0, 0)).toBe(0.97);
    expect(at(-3, 0, Math.PI)).toBeLessThan(at(0, 0, Math.PI));
    // Standing, facing him (blade toward him) against facing away (his back to the man: the shield).
    expect(at(0, 0, Math.PI)).toBeLessThan(at(0, 0, 0));
    // The intent is a look only: his own velocity and facing are as they were.
    expect(p.b.vel).toEqual({ x: 0, y: 0 }); expect(p.b.facing).toBe(Math.PI); expect(p.b.target).toEqual({ x: 0, y: 0 });
    // Leaned on (0.3 s in): standing his ground against skating straight out of it at 4 m/s.
    const leaned = leaningOnCarrier(even, def({ puckHandling: 40 }), 0.3);
    const bp = leaned.b.pos, away = { vx: 4, vy: 0, facing: 0, tx: bp.x + 12, ty: bp.y }, stay = { vx: 0, vy: 0, facing: leaned.b.facing, tx: bp.x, ty: bp.y };
    expect(keepThrough(leaned.st, leaned.ctx.defs, leaned.b, 3, stay)).toBe(0.03);
    expect(keepThrough(leaned.st, leaned.ctx.defs, leaned.b, 3, away)).toBe(0.97);
  });
  it('a predicted contact lands less the further off it is, and more when the man is coming for him (fix round 2: landsOf, fitted from play)', () => {
    for (const coming of [false, true]) for (let t = 0; t < 1; t += 0.1) expect(landsOf(t + 0.1, coming)).toBeLessThan(landsOf(t, coming));
    for (let t = 0; t <= 1; t += 0.1) expect(landsOf(t, true)).toBeGreaterThan(landsOf(t, false));
    // keepThrough reads it: the carrier (b) stands at the origin; a man comes at him from -x at 6 m/s.
    const p = pairWithPuck(even, even, 0, 0, Math.PI, 1, 'b');
    p.b.pos = { x: 0, y: 0 }; p.b.vel = { x: 0, y: 0 }; p.b.target = { x: 0, y: 0 };
    const from = (x: number): number => {
      p.a.pos = { x, y: 0 }; p.a.vel = { x: 6, y: 0 }; p.a.facing = 0; p.a.target = { x: x + 6, y: 0 };
      return keepThrough(p.st, p.ctx.defs, p.b, 1);
    };
    // Further off: later, and less sure to land (the same man, the same closing, the same knock when it does).
    from(-1.5); const near = keepLookOf(p.st)!; from(-3.5); const far = keepLookOf(p.st)!;
    expect(far.t).toBeGreaterThan(near.t); expect(far.lands).toBeLessThan(near.lands); expect(near.coming).toBe(false);
    // Coming for him (finishing a check on him, state.checks): more sure to land at the same time off.
    from(-2.5); const free = keepLookOf(p.st)!;
    p.st.checks.push({ hitterId: p.a.id, targetId: p.b.id, sinceTick: p.st.tick });
    from(-2.5); const coming = keepLookOf(p.st)!;
    expect(coming.coming).toBe(true); expect(coming.t).toBe(free.t); expect(coming.lands).toBeGreaterThan(free.lands);
  });
  it('keepThrough reads the push as sustain plays it: a carrier leaned on loses the puck within 0.1 s of when the push he is under says his grip runs out', () => {
    let n = 0;
    for (const s of seeds(40)) {
      const p = leaningOnCarrier(even, def({ puckHandling: 40 }), 0.2, { seed: s });
      if (p.st.carrierId === null) continue;
      // The horizon at which keepThrough first says he loses it, to 0.01 s.
      let h = 0;
      while (h < 3 && keepThrough(p.st, p.ctx.defs, p.b, h + 0.01) > 0.5) h += 0.01;
      if (h >= 3) continue;
      let lost = 0;
      while (p.st.carrierId !== null && lost < 4) { p.run(DT); lost += DT; }
      expect(Math.abs(lost - h), `seed ${s}: valued ${h.toFixed(2)} s, lost at ${lost.toFixed(2)} s`).toBeLessThanOrEqual(0.1);
      n++;
    }
    expect(n).toBeGreaterThan(10);
  });
  it('survives is what the resolver does: for 2,000 seeds of one collision on a carrier the share who keep the puck is within 0.03 of min(survives(grip), survives(balance))', () => {
    const cases: [PlayerDef, PlayerDef, number, number, number, 'a' | 'b'][] = [
      // (Measured: kept 0.651 / valued 0.666; 0.362 / 0.371; 0.262 / 0.263; 0.667 / 0.663.)
      [even, even, 7, 0, Math.PI, 'b'],                                   // square on: his grip decides
      [even, even, 8, 0, Math.PI / 2 + 0.9, 'b'],                         // on his shoulder
      [big, small, 8.5, 0, 0, 'b'],                                       // from behind on a small man: his feet decide (he falls or not)
      [def({ puckHandling: 45 }), def({ weightKg: 95 }), 5, -2, Math.PI, 'a'], // the carrier is a, skating into him
    ];
    for (const [da, db, va, vb, fb, who] of cases) {
      const valued = valuedKeep(pairWithPuck(da, db, va, vb, fb, 1, who), who);
      const kept = share(seeds(2000), (s) => { const p = pairWithPuck(da, db, va, vb, fb, s, who); p.one(); return p.st.carrierId !== null; });
      expect(Math.abs(kept - valued), `${who} at ${va}/${vb}: kept ${kept.toFixed(3)}, valued ${valued.toFixed(3)}`).toBeLessThanOrEqual(0.03);
      expect(valued).toBeGreaterThan(0.05); expect(valued).toBeLessThan(0.95);
    }
  });
});

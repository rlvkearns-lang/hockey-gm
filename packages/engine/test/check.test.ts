import { describe, it, expect, vi, afterEach } from 'vitest';
import { checkTick, hitAttemptChance } from '../src/check';
import { contactChance, deliveryOf, exposureOf, hitResultOf, pruneContacts, pushedOn, rawContact, regather, shareOf, type ContactCtx } from '../src/contact';
import { contestTick } from '../src/contests/core';
import { resolveBodies } from '../src/bodies';
import { DT } from '../src/constants';
import { createRng } from '../src/rng';
import { simulateGame } from '../src/game';
import { stepPuck } from '../src/puck';
import { stepSkater } from '../src/skating';
import { driveOf } from '../src/team-play';
import type { ContactAmounts, ContactRecord, GameEvent, PlayerDef, SkaterState } from '../src/types';
import { def, duel, gameSetup, hitsPer60, type Duel } from './helpers';

// TUNING is frozen; this gives the tests a mutable penalties block, so a scene test can run without penalties (T4.1).
vi.mock('../src/tuning', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/tuning')>();
  return { ...m, TUNING: { ...m.TUNING, penalties: { ...m.TUNING.penalties } } };
});
import { TUNING } from '../src/tuning';
const PEN = TUNING.penalties as { strictness: number };
const STRICT = TUNING.penalties.strictness;
afterEach(() => { PEN.strictness = STRICT; });

/** Task 8: finishing a check. A hit is a skater's decision plus the contact model (contact.ts). */

type Run = Duel & { hitter: SkaterState; target: SkaterState };
type Opts = { seed?: number; facingT?: number; y?: number };

/** `d` with the habit and aggression that make hitAttemptChance 0.97 (the decision is still one draw). */
const eager = (d: PlayerDef): PlayerDef => ({ ...d, attrs: { ...d.attrs, aggression: 100 }, tendencies: { ...d.tendencies, hit: 1 } });

/**
 * The hitter (away C, `defH`) 1.6 m in front of the still carrier (home C, `defT`, facing the hitter unless `facingT`),
 * closing at `closing` m/s along -x (from `y` off the line, default 0); the carrier has a carry plan of his own. The
 * hitter's cooldown is clear and his habits make his decision a 0.97 draw.
 */
function pairAt(defH: PlayerDef, defT: PlayerDef, closing: number, o: Opts = {}): Run {
  const h = duel(eager(defH), defT, -0.6 + 1.6, -closing, o.seed ?? 1);
  const hitter = h.st.skaters.find((k) => k.id === 'away-C')!, target = h.st.skaters.find((k) => k.id === 'home-C')!;
  hitter.pos.y = o.y ?? 0; hitter.target = { x: hitter.pos.x - 5, y: hitter.pos.y };
  if (o.facingT !== undefined) target.facing = o.facingT;
  target.target = { x: target.pos.x, y: target.pos.y };
  h.st.carrierPlan = { id: 'home-C', kind: 'carry', lane: null, toId: null, to: null, tick: 0, checker: null };
  h.st.touches = { side: 'home', ids: ['home-C'], ticks: [-100] };
  return Object.assign(h, { hitter, target });
}

/** One live tick as game.ts runs it: the check (after the brain, which this harness has none of), contests, movement with bodies, the contact model, the regather, the carried puck. */
function step(r: Run): void {
  const s = r.st;
  s.tick++;
  checkTick(s, r.ds, r.rng);
  contestTick(s, r.ds, r.rng, DT, r.events);
  pruneContacts(s);
  const on = s.skaters.filter((k) => k.onIce);
  for (const k of on) { const i = s.skaters.indexOf(k); stepSkater(k, r.moves.get(k.id)!, DT, driveOf(s, k, i), s.bodies[i], pushedOn(s, k.id)); }
  const ctx: ContactCtx = { state: s, defs: r.ds, rng: r.rng, out: r.events, index: on.map((k) => s.skaters.indexOf(k)) };
  resolveBodies(on, (id) => r.moves.get(id)!, undefined, undefined, 0, ctx);
  regather(s, r.ds);
  const c = on.find((k) => k.id === s.carrierId);
  if (c) { s.puck.pos = { x: c.pos.x + Math.cos(c.facing) * 0.6, y: c.pos.y + Math.sin(c.facing) * 0.6 }; s.puck.vel = { x: c.vel.x, y: c.vel.y }; } else stepPuck(s.puck, DT);
}

/** pairAt, then one live tick's checkTick only (the decision): the run as it stands. */
function decided(defH: PlayerDef, defT: PlayerDef, closing: number, o: Opts = {}): Run {
  const r = pairAt(defH, defT, closing, o);
  r.st.tick++;
  checkTick(r.st, r.ds, r.rng);
  return r;
}

/** pairAt stepped until the check has been decided and is over (at most 2 s), then 0.5 s more. */
function runIn(defH: PlayerDef, defT: PlayerDef, closing: number, seed: number, o: Opts = {}): Run {
  const r = pairAt(defH, defT, closing, { ...o, seed });
  let seen = false;
  for (let i = 0; i < 60; i++) { step(r); if (r.st.checks.length > 0) seen = true; else if (seen || i === 0) break; }
  for (let i = 0; i < 15; i++) step(r);
  return r;
}

const hitsOf = (r: Run): GameEvent[] => r.events.filter((e) => e.type === 'hit');
const seeds = (n: number, from = 1): number[] => Array.from({ length: n }, (_, i) => from + i);

const big = def({ weightKg: 105, strength: 90, balance: 85, bodyChecking: 88 }), small = def({ weightKg: 78, strength: 55, balance: 55, bodyChecking: 55 }), even = def({});

const zero = (): ContactAmounts => ({ dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 });
/** A contact record with these balance losses and falls (a the hitter in hitResultOf(…, true)). */
function rec(o: { aBal?: number; bBal?: number; fellA?: boolean; fellB?: boolean }): ContactRecord {
  const land = { front: 1, side: 0, back: 0, stickSide: false };
  return {
    a: 'a', b: 'b', driver: 'a', check: true, checker: 'a', n: { x: 1, y: 0 }, point: { x: 0, y: 0 }, closing: 8, impulse: 400, boards: 10, margin: 0,
    landA: { ...land }, landB: { ...land }, amountsA: { ...zero(), bal: o.aBal ?? 0 }, amountsB: { ...zero(), bal: o.bBal ?? 0 },
    fellA: o.fellA ?? false, fellB: o.fellB ?? false, puckLoose: false,
  };
}

/** Of `n` checks (seeds from `from`), the hits and how each ended. */
function outcomes(defH: PlayerDef, defT: PlayerDef, closing: number, n: number, o: Opts = {}, from = 1): { hits: number; landed: number; knockdowns: number } {
  const out = { hits: 0, landed: 0, knockdowns: 0 };
  for (const s of seeds(n, from)) {
    const e = hitsOf(runIn(defH, defT, closing, s, o))[0];
    if (e?.type !== 'hit') continue;
    out.hits++;
    if (e.detail.result === 'landed') out.landed++;
    if (e.detail.degree === 'knockdown') out.knockdowns++;
  }
  return out;
}

describe('a hit is intent plus the contact (contact and flow, Task 8)', () => {
  it('nobody always or never goes for a hit', () => {
    expect(hitAttemptChance(def({ aggression: 100, tendencies: { ...def().tendencies, hit: 1 } }))).toBe(0.97);
    expect(hitAttemptChance(def({ aggression: 0, tendencies: { ...def().tendencies, hit: 0 } }))).toBe(0.03);
  });

  it('a decided hitter drives through the man at full effort, and the man keeps playing: his plan and target are still his own', () => {
    const r = decided(even, even, 9);
    expect(r.st.checks).toEqual([{ hitterId: 'away-C', targetId: 'home-C', sinceTick: r.st.tick }]);
    expect(r.hitter.speedCap).toBe(1); expect(r.target.contestId).toBeNull(); expect(r.st.carrierPlan!.id).toBe('home-C');
    // He aims T.through beyond the man, facing him; the man's own target is untouched.
    expect(r.hitter.target.x).toBeCloseTo(r.target.pos.x - TUNING.check.through, 6); expect(r.hitter.faceTarget).toEqual(r.target.pos);
    expect(r.target.target).toEqual(r.target.pos);
  });

  it('no contest of kind hit ever starts', () => {
    const r = simulateGame(gameSetup(3));
    expect(r.events.some((e) => e.type === 'contestStart' && e.detail.kind === 'hit')).toBe(false);
    expect(r.events.some((e) => e.type === 'hit')).toBe(true);
  }, 60_000);

  it('a finished check is a hit: one `hit` event with the old fields filled from the amounts and the contact itself', () => {
    const r = runIn(big, small, 9, 4);
    const h = hitsOf(r);
    expect(h.length).toBe(1);
    const e = h[0]!;
    if (e.type !== 'hit') throw new Error('not a hit');
    expect(['landed', 'absorbed', 'bounced']).toContain(e.detail.result); expect(e.detail.contestId).toBe(-1);
    expect(e.detail.contact!.check).toBe(true); expect(e.detail.contact!.impulse).toBeGreaterThanOrEqual(220);
    expect(e.playerId).toBe('away-C'); expect(e.otherId).toBe('home-C'); expect(e.pos).toEqual(e.detail.contact!.point);
    expect(hitResultOf(e.detail.contact!, e.detail.contact!.a === 'away-C')).toEqual({ result: e.detail.result, degree: e.detail.degree });
    expect(r.st.checks).toEqual([]);
  });

  // Fix round 1 (controller ruling 1): the check's pair meeting is the hit, whoever the resolver labels the driver.
  it('a check met head-on, neither man bringing driverShare of the closing, is still the hitter\'s hit: the contact\'s checker is he, its driver none', () => {
    let n = 0;
    for (const s of seeds(20)) {
      const r = pairAt(even, even, 5, { seed: s });
      r.target.vel = { x: 4, y: 0 }; r.target.target = { x: r.target.pos.x + 10, y: 0 };
      for (let i = 0; i < 40; i++) step(r);
      const e = hitsOf(r)[0];
      if (e?.type !== 'hit') continue;
      n++;
      expect(e.playerId).toBe('away-C'); expect(e.otherId).toBe('home-C');
      expect(e.detail.contact!.checker).toBe('away-C'); expect(e.detail.contact!.driver).toBeNull();
    }
    expect(n).toBeGreaterThanOrEqual(15);
  });

  // Fix round 1 (controller ruling 2): a finished check delivers more than an accidental collision.
  it('a finished check delivers more than the same contact unchecked: the man hit loses 1 + deliveryOf times the balance; delivery rises smoothly with the hitter\'s rating and his own speed, and is none at no speed', () => {
    const r = pairAt(big, small, 9);
    const h = r.hitter, t = r.target, ih = r.st.skaters.indexOf(h), iT = r.st.skaters.indexOf(t);
    const dx = t.pos.x - h.pos.x, dy = t.pos.y - h.pos.y, d = Math.hypot(dx, dy);
    const raw = (checking: boolean) => rawContact(r.ds.get(h.id)!, h, r.st.bodies[ih]!, r.moves.get(h.id)!, checking, false,
      r.ds.get(t.id)!, t, r.st.bodies[iT]!, r.moves.get(t.id)!, false, true, dx / d, dy / d);
    const on = raw(true), off = raw(false);
    const k = deliveryOf(r.ds.get(h.id)!, h, 9);
    expect(k).toBeGreaterThan(0.5);
    expect(on.b.bal / off.b.bal).toBeCloseTo(1 + k, 9);
    // Only balance: the knock, the turn and the carrier's grip are the contact's own.
    expect(on.b.dvx).toBe(off.b.dvx); expect(on.b.turn).toBe(off.b.turn); expect(on.b.grip).toBe(off.b.grip);
    // Continuous: no step in his rating or his speed; none at no speed of his own.
    const of = (bodyChecking: number, c: number) => deliveryOf(def({ bodyChecking }), h, c);
    expect(of(60, 0)).toBe(0);
    for (const b of [30, 50, 70, 90]) { expect(of(b + 1, 6)).toBeGreaterThan(of(b, 6)); expect(of(b + 1, 6) - of(b, 6)).toBeLessThan(0.02); }
    for (const c of [1, 3, 6, 9]) { expect(of(70, c + 0.1)).toBeGreaterThan(of(70, c)); expect(of(70, c + 0.1) - of(70, c)).toBeLessThan(0.05); }
    // A Big Hitter delivers more.
    expect(deliveryOf({ ...def({ bodyChecking: 70 }), badges: ['Big Hitter'] }, h, 6)).toBeGreaterThan(of(70, 6));
  });

  // Fix round 2 (controller ruling, replacing a draw offset): the hitter's own exposure.
  it('at a neutral draw a hitter coming in faster loses more of his own balance, exposure on top of the knock: his own loss is times 1 + exposureOf, rising with his speed and none at no speed', () => {
    const own: number[] = [];
    for (const v of [5, 7, 9, 11]) {
      const r = pairAt(big, small, v);
      const h = r.hitter, t = r.target, ih = r.st.skaters.indexOf(h), iT = r.st.skaters.indexOf(t);
      const dx = t.pos.x - h.pos.x, dy = t.pos.y - h.pos.y, d = Math.hypot(dx, dy);
      const raw = (checking: boolean) => rawContact(r.ds.get(h.id)!, h, r.st.bodies[ih]!, r.moves.get(h.id)!, checking, false,
        r.ds.get(t.id)!, t, r.st.bodies[iT]!, r.moves.get(t.id)!, false, true, dx / d, dy / d);
      const on = raw(true), off = raw(false);
      // At a neutral draw (u = p) each man keeps his physical share: what rawContact gives is what he loses.
      const p = contactChance(r.ds.get(h.id)!, h, r.st.bodies[ih]!, on.braceA, true, r.moves.get(h.id)!, v, r.ds.get(t.id)!, t, r.st.bodies[iT]!, on.braceB, false, r.moves.get(t.id)!, 0, 0);
      const s0 = on.a.bal / (on.a.bal + on.b.bal);
      expect(shareOf(s0, p, p)).toBeCloseTo(s0, 12);
      expect(on.a.bal).toBeGreaterThan(0);
      expect(on.a.bal / off.a.bal).toBeCloseTo(1 + exposureOf(v), 9);
      own.push(on.a.bal);
    }
    for (let i = 1; i < own.length; i++) expect(own[i]!).toBeGreaterThan(own[i - 1]!);
    expect(exposureOf(0)).toBe(0);
    for (const c of [1, 3, 6, 9]) { expect(exposureOf(c + 0.01)).toBeGreaterThan(exposureOf(c)); expect(exposureOf(c + 0.01) - exposureOf(c)).toBeLessThan(0.01); }
  });

  it('a check registered does not move the draw\'s p for the pair apart from the checking inputs: with his checker and stander ratings equal and the same brace, p is the same', () => {
    const level = def({ bodyChecking: 70, strength: 70, balance: 70, poise: 70 });
    const r = pairAt(level, small, 9);
    const h = r.hitter, t = r.target, ih = r.st.skaters.indexOf(h), iT = r.st.skaters.indexOf(t);
    const p = (checking: boolean) => contactChance(r.ds.get(h.id)!, h, r.st.bodies[ih]!, 1, checking, r.moves.get(h.id)!, 9, r.ds.get(t.id)!, t, r.st.bodies[iT]!, 0.8, false, r.moves.get(t.id)!, 0, 0);
    expect(p(true)).toBe(p(false));
  });

  it('the old fields follow the amounts: landed when the target lost more balance; knockdown exactly when he fell; stagger from 0.35 of balance lost; else bump', () => {
    expect(hitResultOf(rec({ bBal: 0.5, aBal: 0.1, fellB: true }), true)).toEqual({ result: 'landed', degree: 'knockdown' });
    expect(hitResultOf(rec({ bBal: 0.4, aBal: 0.1 }), true)).toEqual({ result: 'landed', degree: 'stagger' });
    expect(hitResultOf(rec({ bBal: 0.2, aBal: 0.1 }), true)).toEqual({ result: 'landed', degree: 'bump' });
    expect(hitResultOf(rec({ bBal: 0.1, aBal: 0.3 }), true)).toEqual({ result: 'absorbed', degree: null });
    expect(hitResultOf(rec({ bBal: 0.1, aBal: 1.2, fellA: true }), true)).toEqual({ result: 'bounced', degree: null });
    // The hitter second in state.skaters reads the other way round.
    expect(hitResultOf(rec({ aBal: 0.5, bBal: 0.1, fellA: true }), false)).toEqual({ result: 'landed', degree: 'knockdown' });
  });

  it('size and speed make hits land; the small man still wins some: big on small at 9 m/s lands 65% to 90%, small on big 10% to 45% (400 seeds each)', () => {
    const bs = outcomes(big, small, 9, 400), sb = outcomes(small, big, 9, 400);
    expect(bs.hits).toBeGreaterThan(350); expect(sb.hits).toBeGreaterThan(350);
    expect(bs.landed / bs.hits).toBeGreaterThanOrEqual(0.65); expect(bs.landed / bs.hits).toBeLessThanOrEqual(0.90);
    expect(sb.landed / sb.hits).toBeGreaterThanOrEqual(0.10); expect(sb.landed / sb.hits).toBeLessThanOrEqual(0.45);
  }, 120_000);

  it('a much heavier man who sees it coming is rarely put down: under 12% of 400; a small man hit from behind over 50%', () => {
    const heavy = def({ weightKg: 102, strength: 85, balance: 85 }), light = def({ weightKg: 82 });
    const seen = outcomes(light, heavy, 9, 400), behind = outcomes(big, small, 9, 400, { facingT: Math.PI });
    expect(seen.hits).toBeGreaterThan(350); expect(behind.hits).toBeGreaterThan(350);
    expect(seen.knockdowns / 400).toBeLessThan(0.12); expect(behind.knockdowns / 400).toBeGreaterThan(0.50);
  }, 120_000);

  it('he gives the check up when the man gets rid of the puck and the window passes, or turns away so that he is no longer closing: no contact, no hit, no fixed wait', () => {
    // The puck gone and the window over: dropped on the next tick.
    const r = decided(even, even, 9);
    r.st.carrierId = null; r.st.lastRelease = { id: 'home-C', tick: r.st.tick - Math.round(TUNING.check.releaseWindowSeconds / DT) };
    step(r);
    expect(r.st.checks).toEqual([]); expect(r.events.some((e) => e.type === 'hit')).toBe(false); expect(r.hitter.speedCap).toBeLessThanOrEqual(1);
    // Turned away: no longer closing, dropped on the next tick, and the two never meet.
    const t = decided(even, even, 9);
    t.hitter.vel = { x: 0, y: 9 }; t.hitter.target = { x: t.hitter.pos.x, y: 20 };
    step(t);
    expect(t.st.checks).toEqual([]);
    for (let i = 0; i < 30; i++) step(t);
    expect(t.events.some((e) => e.type === 'hit')).toBe(false); expect(t.st.contacts).toEqual([]); expect(t.hitter.speedCap).toBeLessThanOrEqual(1);
  });

  it('a glancing finish under 220 kg m/s is a contact and no hit', () => {
    // A replayed seeded scene: written against a game with no foul draws in it (T4.1).
    PEN.strictness = 0;
    // He has decided; the man skates off at 6 m/s as he comes (0.3 m off his line), so he only catches him from behind.
    for (const s of seeds(20)) {
      const r = decided(even, even, 9, { seed: s, y: 0.3 });
      r.target.vel = { x: -6, y: 0 }; r.target.facing = Math.PI; r.target.target = { x: -25, y: 0 }; r.target.speedCap = 0.6;
      for (let i = 0; i < 40 && r.st.checks.length > 0; i++) step(r);
      const c = r.st.contacts.find((k) => k.a === 'home-C' && k.b === 'away-C');
      expect(c?.check).toBe(true); expect(c!.impulse).toBeGreaterThan(0); expect(c!.impulse).toBeLessThan(220);
      expect(hitsOf(r)).toEqual([]);
    }
  });

  it('a hit that knocks the puck off him is the hitter\'s `hit` turnover', () => {
    let found = false;
    for (const s of seeds(100)) {
      const r = runIn(big, small, 9, s);
      const h = hitsOf(r)[0];
      if (h?.type !== 'hit' || !h.detail.contact!.puckLoose) continue;
      expect(r.events.find((e) => e.type === 'turnover')).toMatchObject({ playerId: 'away-C', otherId: 'home-C', detail: { how: 'hit' } });
      found = true;
      break;
    }
    expect(found).toBe(true);
  });

  it('one draw for the decision, none while the check is finished', () => {
    const r = pairAt(even, even, 9);
    let n = 0;
    const next = r.rng.next;
    r.rng.next = () => { n++; return next(); };
    r.st.tick++; checkTick(r.st, r.ds, r.rng);
    expect(n).toBe(1);
    for (let i = 0; i < 2; i++) { r.st.tick++; checkTick(r.st, r.ds, r.rng); }
    expect(n).toBe(1);
  });

  it('enforcers hit more often than playmakers over a game', () => {
    const r = simulateGame(gameSetup(3)); expect(hitsPer60(r, 'Enforcer', 'Grinder')).toBeGreaterThan(hitsPer60(r, 'Playmaker', 'Sniper'));
  }, 60_000);
});

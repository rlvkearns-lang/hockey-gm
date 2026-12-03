import type { Engagement } from '@hockey/engine';
import { slotOf, toBodyFrame, type AnimContext, type Overlay, type SkaterAnim, type SkaterSample } from '../anim-context';
import type { BodyDims } from '../body';
import { bladeAt, shoulderJoint, type RawPose, type Vec3 } from '../pose-mix';

/**
 * Engagements (pure: no three.js, no DOM): two opponents battling for position, the engine's `state.engagements`
 * (engagements.ts there): lighter than a contest, nobody steered, both slowed. Drawn from the engagement alone: its
 * pair, its kind (boxOut, tieUp, ride, lean), who has inside position and how tied up each man is (tieA, tieB).
 *
 * - Both lean into each other: lower, the upper body tipped toward the other man, the near shoulder turned in, and a
 *   shove every so often (ENGAGE_SHOVE_HZ) that rocks them, the stronger the longer it has gone on.
 * - The man without the puck puts his free glove on the other man (on his hip or his back); the man with the puck (a
 *   `ride`) keeps both hands on his stick and his body between the other man and the puck.
 * - Tied up: the man doing the tying (the other man's tie over 0.3) lays his stick across the other man's, lifting it
 *   off the ice; the man tied up has his blade held up off the ice.
 * - The inside man (between the other and the net or the puck) sits lower and leans back into him; the outside man
 *   reaches round him.
 * - The two are drawn in contact: each up to ENGAGE_PULL m toward the other until their bodies touch (the body pass
 *   lets an engaged pair come ENGAGE_GAP near: contact.ts pairMin).
 *
 * State (EngageSlot): one eased amount (0..1, on and off over ENGAGE_TAU s), the engagement it shows, and how long it
 * has gone (the engine's sinceTick). A seek's pre-roll gives the same amount once it has run ENGAGE_TAU.
 */

/** Seconds the stance takes to come on, and off. */
export const ENGAGE_TAU = 0.3;
/** The shoves: this many a second. */
const ENGAGE_SHOVE_HZ = 1.3;
/** The most (m) each man is drawn toward the other, and the nearest (centres, m) the body pass lets the pair come. */
export const ENGAGE_PULL = 0.18, ENGAGE_GAP = 0.66;
const LEVEL_OFF = 1e-3;

export type EngageSlot = {
  k: number;
  /** The engagement shown (null: none), as last seen; kept while the stance comes off. */
  other: string; kind: Engagement['kind'] | null; inside: boolean; outside: boolean; tieMe: number; tieHim: number; since: number;
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number): number => clamp(v, 0, 1);
const smooth = (t: number): number => { const u = clamp01(t); return u * u * (3 - 2 * u); };
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

export const ENGAGE_ID = 'engage';
export const engageSlotOf = (anim: SkaterAnim): EngageSlot | undefined => slotOf<EngageSlot>(anim, ENGAGE_ID);

/** His engagement in the frame's state, if any. */
export function engagementOf(id: string, ctx: AnimContext): Engagement | undefined {
  const list = ctx.state.engagements;
  if (!list) return undefined;
  for (const e of list) if (e.a === id || e.b === id) return e;
  return undefined;
}
/** Whether a and b are engaged with each other in the frame's state (for the body pass). */
export function engagedPair(ctx: AnimContext, a: string, b: string): boolean {
  const list = ctx.state.engagements;
  if (!list) return false;
  for (const e of list) if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return true;
  return false;
}

/** He has the puck, or has just let it go (a pass or a shot off a ride: the release is his stick's, as drawn). */
function hasPuck(s: SkaterSample, ctx: AnimContext): boolean {
  return s.carrying || ctx.puck.carrierId === s.id || !!ctx.timeline.last('release', ctx.state.tick, RELEASE_KEEP, s.id);
}
/** Ticks after a release he still counts as having the puck here. */
const RELEASE_KEEP = 8;

/** In a contest, down, or play not live: no engagement stance (the contest's or the fall's own pose shows). */
function busy(s: SkaterSample, ctx: AnimContext): boolean {
  if (ctx.state.phase !== 'live' || s.state.downT > 0) return true;
  for (const c of ctx.contests) if (c.participants.includes(s.id)) return true;
  return false;
}

export const engageOverlay: Overlay<EngageSlot> = {
  id: ENGAGE_ID,
  step(slot, sample, ctx, dt) {
    const sl: EngageSlot = slot ?? { k: 0, other: '', kind: null, inside: false, outside: false, tieMe: 0, tieHim: 0, since: 0 };
    const e = sample.onIce ? engagementOf(sample.id, ctx) : undefined;
    let want = 0;
    if (e && !busy(sample, ctx)) {
      const meA = e.a === sample.id;
      sl.other = meA ? e.b : e.a; sl.kind = e.kind;
      sl.inside = e.inside === sample.id; sl.outside = e.inside !== null && e.inside !== sample.id;
      sl.tieMe = meA ? e.tieA : e.tieB; sl.tieHim = meA ? e.tieB : e.tieA;
      sl.since = Math.max(0, ctx.state.tick - e.sinceTick);
      const o = ctx.skaters.get(sl.other);
      want = o && o.onIce ? 1 : 0;
    }
    if (slot === undefined) sl.k = want;
    else { const r = Math.max(0, dt) / ENGAGE_TAU; sl.k = clamp01(sl.k + clamp(want - sl.k, -r, r)); }
    if (sl.k < LEVEL_OFF) { sl.k = 0; if (want === 0) sl.kind = null; }
    return sl;
  },
  weight(anim, sample) {
    if (!sample.onIce) return 0;
    const sl = engageSlotOf(anim);
    return sl && sl.kind && sl.k > 0 ? smooth(sl.k) : 0;
  },
  apply(raw, anim, sample, ctx, dims) {
    const sl = engageSlotOf(anim);
    const o = sl ? ctx.skaters.get(sl.other) : undefined;
    if (!sl || !sl.kind || !o) return raw;
    return engagePose(raw, sl, sample, o, ctx, dims);
  },
  offset(anim, sample, ctx) {
    out.x = 0; out.z = 0;
    const sl = engageSlotOf(anim);
    const o = sl && sl.kind && sl.k > 0 ? ctx.skaters.get(sl.other) : undefined;
    if (!sl || !o || !o.onIce || !sample.onIce) return out;
    const dx = o.pos.x - sample.pos.x, dy = o.pos.y - sample.pos.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) return out;
    // Each half the way to touching (both work it out alike), at most ENGAGE_PULL; the man with the puck is not moved
    // (the puck stays on his blade where the engine has it), the other goes all the way.
    const has = (x: SkaterSample): boolean => hasPuck(x, ctx);
    if (has(sample)) return out;
    const pull = Math.min(ENGAGE_PULL, Math.max(0, (d - ENGAGE_GAP - 0.04) / (has(o) ? 1 : 2))) * smooth(sl.k);
    out.x = (dx / d) * pull; out.z = (dy / d) * pull;
    return out;
  },
};
const out = { x: 0, z: 0 };

/** The pose: leaning into him, shoulder in, a glove on him (or the puck kept away from him), sticks tied up. */
function engagePose(raw: RawPose, sl: EngageSlot, s: SkaterSample, o: SkaterSample, ctx: AnimContext, dims: BodyDims): RawPose {
  const p = toBodyFrame(s, o.pos), d = Math.hypot(p.x, p.z) || 1, ox = p.x / d, oz = p.z / d, h = Math.atan2(oz, ox);
  const hh = dims.hipHeight;
  const front = smooth((ox + 0.7) / 0.7); // turning toward him only while he is not right behind
  // The shove: a slow rock, stronger the longer it has gone on (a second to build), out of step for the two men.
  const build = smooth(sl.since * (1 / 30));
  const phase = (s.id < o.id ? 0 : Math.PI) + ctx.time * ENGAGE_SHOVE_HZ * 2 * Math.PI;
  const shove = 0.5 + 0.5 * Math.sin(phase);
  const lean = (0.16 + 0.1 * build * shove) * (sl.inside ? 0.8 : 1);
  // (Whoever has the puck, ride or not, keeps his hands and stick to it: the carry and his stick actions are his.)
  const ride = hasPuck(s, ctx);
  let r: RawPose = {
    ...raw,
    hipY: raw.hipY - (0.06 + (sl.inside ? 0.04 : 0) + 0.02 * build) * hh,
    pitch: raw.pitch + 0.12 * Math.max(0, ox) + lean * ox * (ride ? 0.4 : 1),
    roll: raw.roll + lean * oz,
    twist: raw.twist + clamp(h, -0.9, 0.9) * 0.35 * front * (ride ? -0.6 : 1),
    look: raw.look + clamp(h, -1, 1) * 0.4 * front,
    lookDown: (raw.lookDown ?? 0) + 0.1,
  };
  if (ride) return r; // the carrier: both hands on his stick, his shoulder turned away from the man on him
  // His free glove on the other man: at his hip, or on his back from the outside.
  const reach = clamp(d - 0.32, 0.25, 0.55);
  const at = v3(Math.cos(h) * reach, (sl.outside ? 1.12 : 0.95) * hh, Math.sin(h) * reach + (sl.outside ? 0 : -0.05));
  const sh = shoulderJoint({ hipY: r.hipY, pitch: r.pitch, roll: r.roll, twist: r.twist }, 0, dims);
  const glove = smooth((Math.cos(h - r.twist) + 0.5) / 1.0); // only a glove he can get there
  r = { ...r, twoHands: Math.min(r.twoHands, 1 - glove), freeRel: mixV(r.freeRel, v3(at.x - sh.x, at.y - sh.y, at.z - sh.z), glove) };
  // Sticks: the man tying lays his across the other's and lifts it; the man tied up has his held off the ice.
  if (sl.tieHim > 0.3) {
    const t = smooth((sl.tieHim - 0.3) / 0.4);
    const tie = v3(Math.cos(h) * clamp(d - 0.1, 0.5, 1.3), 0.22 * t, Math.sin(h) * clamp(d - 0.1, 0.5, 1.3));
    return mixStick(r, bladeAt(r, tie, dims), t);
  }
  if (sl.tieMe > 0.3) {
    const t = smooth((sl.tieMe - 0.3) / 0.4);
    return { ...r, bladeUp: Math.max(r.bladeUp ?? 0, 0.2 * t) };
  }
  return r;
}
const mixV = (a: Vec3, b: Vec3, k: number): Vec3 => v3(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
/** The stick part of `b` mixed `k` over `a` (the blade target eased in by bladeAtW). */
function mixStick(a: RawPose, b: RawPose, k: number): RawPose {
  return { ...b, bladeAtW: k, blade: mixV(a.blade, b.blade, k), bladeUp: (a.bladeUp ?? 0) + ((b.bladeUp ?? 0) - (a.bladeUp ?? 0)) * k };
}

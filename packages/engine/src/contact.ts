import { blockPickup } from './actions';
import { composite } from './attributes';
import { hasBadge } from './badges';
import { bladePos } from './blade';
import { effective, winProb } from './contests/core';
import { DT } from './constants';
import { dcos, dlog, dsin, dexp, normalCdf } from './dmath';
import { gameEvent } from './events';
import { boardsNormal, distToBoards } from './rink';
import type { Rng } from './rng';
import { movementOf, stepBody, turnLoad, type Movement } from './skating';
import { TUNING } from './tuning';
import { heldSeconds } from './turnovers';
import { contactLoad } from './engage-state';
import { tryFoul } from './penalties';
import type { BodyState, Contact, ContactAmounts, ContactRecord, GameEvent, GameState, HitDegree, Landing, PlayerDef, SkaterState } from './types';
import { hypot2, type Vec2 } from './vec';

/**
 * The contact model (contact and flow, Task 5): two bodies newly touching exchange a real impulse along the line between
 * them. Where it lands on each man, how set he is for it and one draw scale what each takes: the knock (velocity change),
 * the turn (spin), balance, wind and a carrier's grip lost (his puck comes off when it runs out, Task 6). Nothing that follows is picked: a
 * fall is balance running out (skating.ts stepBody).
 */
const C = TUNING.contact;
/** The closing-speed factor of keepThrough's onset (Task 10 fix round 3; TUNING.options.contact.closing). */
const CLOSING = TUNING.options.contact.closing;
/** A contact parted at most this many ticks ago is still the same contact (TUNING.contact.keepSeconds). */
const KEEP_TICKS = Math.round(C.keepSeconds / DT);
/** A hitter finishing his check drives this many ticks after its onset (TUNING.check.driveSeconds). */
const DRIVE_TICKS = Math.round(TUNING.check.driveSeconds / DT);
/** 0..1: how hard a man is being pushed on now (engage-state.ts, a leaf module so the tie readers can read it). */
export { contactLoad };

export type ContactCtx = {
  state: GameState; defs: Map<string, PlayerDef>; rng: Rng; out: GameEvent[];
  /** state.skaters index of each skater handed to resolveBodies. */
  index: readonly number[];
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Where the other man (in direction (nx, ny) from `s`) lands on him. front = max(0, cos), back = max(0, -cos), side =
 * |sin| of the angle from his facing; stickSide by his `shoots` and the sign of the sine (a left shot carries his blade
 * on his left: the other man to his left, sine above 0, is on his stick side).
 */
export function landingOf(s: SkaterState, shoots: 'L' | 'R', nx: number, ny: number): Landing {
  return landingInto(s, shoots, nx, ny, emptyLanding());
}
/** landingOf written into `out` (speed: rawContact fills its own landings, no new object a call). */
function landingInto(s: SkaterState, shoots: 'L' | 'R', nx: number, ny: number, out: Landing): Landing {
  const fx = dcos(s.facing), fy = dsin(s.facing);
  const cos = nx * fx + ny * fy, sin = ny * fx - nx * fy;
  out.front = Math.max(0, cos) + 0; out.side = Math.abs(sin) + 0; out.back = Math.max(0, -cos) + 0; out.stickSide = shoots === 'L' ? sin > 0 : sin < 0;
  return out;
}

/** The sign of the sine in a landing (+1: the other man is to his left), from its stickSide and his shot. */
const sideSign = (land: Landing, shoots: 'L' | 'R'): number => (land.stickSide === (shoots === 'L') ? 1 : -1);

/**
 * 0..1: how set he is for it (TUNING.contact.brace), times his awareness (fix round 2): awareAt0 + (1 - awareAt0) * front,
 * so a man hit from behind, who never saw it, is braced least. `seen` (Task 6 fix round 1): a carrier's registered
 * checker (his plan's `checker`) is seen from the side as well as from the front: front + side (at most 1) stands for
 * front in both terms; from straight behind he is still caught unset. 1 when `checking`; 0 while he is down.
 */
export function braceOf(s: SkaterState, body: BodyState, m: Movement, land: Landing, checking: boolean, seen = false): number {
  if (body.legs === 'down') return 0;
  if (checking) return 1;
  const load = turnLoad(s, m, hypot2(s.vel.x, s.vel.y));
  const saw = seen ? clamp01(land.front + land.side) : land.front;
  const set = saw * C.brace.sawIt + clamp01(body.bal) * C.brace.set + (1 - load) * C.brace.edges;
  return set * (C.awareAt0 + (1 - C.awareAt0) * saw);
}

const bladeAt: Vec2 = { x: 0, y: 0 };

/**
 * 0..1 (Task 6 fix round 1): how much of a knock from direction (ox, oy) (unit, from him toward the other man) reaches
 * his hold on the puck. His body shields the blade from a man on the far side of it: with c the cosine between that
 * direction and his blade's (blade.ts bladePos), TUNING.contact.shield.min + (1 - min) * clamp01((c - edge) / (1 - edge)),
 * edge from shield.edgeAt0 to edgeAt100 by his puck-protection rating (TUNING.boardBattle.protect's weights): the better
 * he protects it, the wider the arc his body covers. A knock at the blade, through his hands and stick, counts in full.
 */
export function shieldOf(s: SkaterState, d: PlayerDef, ox: number, oy: number): number {
  const b = bladePos(s.pos, s.facing, d.shoots, bladeAt);
  const bx = b.x - s.pos.x, by = b.y - s.pos.y, bl = hypot2(bx, by);
  const c = bl > 0 ? (bx * ox + by * oy) / bl : 1;
  const edge = C.shield.edgeAt0 + (C.shield.edgeAt100 - C.shield.edgeAt0) * composite(d.attrs, TUNING.boardBattle.protect) / 100;
  return C.shield.min + (1 - C.shield.min) * clamp01((c - edge) / (1 - edge));
}

/** His rating in a contact: the checker's when finishing a check (a Big Hitter's higher), else the stander's. */
function ratingOf(d: PlayerDef, s: SkaterState, checking: boolean): number {
  if (!checking) return effective(d, s, C.stander);
  return checkerRating(d, s);
}

/** A man finishing a check: his checker rating (a Big Hitter's higher). */
function checkerRating(d: PlayerDef, s: SkaterState): number {
  return effective(d, s, C.checker) + (hasBadge(d, 'Big Hitter') ? TUNING.badges.bigHitterRating : 0);
}

/**
 * Fix round 1 (controller ruling 2): how much more than a bump `d`, finishing a check at `c` m/s of his own into the man,
 * delivers: the man's balance lost is times 1 + this, TUNING.check.deliver * clamp01(his checker rating / 100) *
 * c / (c + deliverSpeed). Continuous in his attributes and his speed; no draw.
 */
export function deliveryOf(d: PlayerDef, s: SkaterState, c: number): number {
  const T = TUNING.check;
  return T.deliver * clamp01(checkerRating(d, s) / 100) * (c / (c + T.deliverSpeed));
}

/**
 * Fix round 2 (controller ruling): a man finishing a check at `c` m/s of his own into the man risks his own feet: his own
 * balance lost (physical, before the draw) is times 1 + this, TUNING.check.expose * c / (c + deliverSpeed). Continuous in
 * his speed, 0 at none; no draw.
 */
export function exposureOf(c: number): number {
  const T = TUNING.check;
  return T.expose * (c / (c + T.deliverSpeed));
}

/** a's chance to come off better: winProb of the edge above. `ca`, `cb`: each man's own speed toward the other (m/s, 0 or more). */
export function contactChance(
  a: PlayerDef, sa: SkaterState, ba: BodyState, braceA: number, checkingA: boolean, ma: Movement, ca: number,
  b: PlayerDef, sb: SkaterState, bb: BodyState, braceB: number, checkingB: boolean, mb: Movement, cb: number, jumpEdge: number,
): number {
  const edge = C.attrScale * (ratingOf(a, sa, checkingA) - ratingOf(b, sb, checkingB))
    + (ma.mass * ca - mb.mass * cb) / C.momentumScale
    + C.bracePoints * (braceA - braceB)
    + C.balPoints * (clamp01(ba.bal) - clamp01(bb.bal))
    + jumpEdge;
  return winProb(edge);
}

/** The contact before the draw: its impulse and each man's physical amounts (before the draw splits them). */
export type RawContact = {
  impulse: number; landA: Landing; landB: Landing; braceA: number; braceB: number; a: ContactAmounts; b: ContactAmounts;
  /** The most each man can be turned: the whole impulse at his own landing (no brace absorbing any of it). */
  turnMaxA: number; turnMaxB: number;
};

const zeroAmounts = (): ContactAmounts => ({ dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 });
const emptyLanding = (): Landing => ({ front: 0, side: 0, back: 0, stickSide: false });
export const emptyRaw = (): RawContact => ({ impulse: 0, landA: emptyLanding(), landB: emptyLanding(), braceA: 0, braceB: 0, a: zeroAmounts(), b: zeroAmounts(), turnMaxA: 0, turnMaxB: 0 });

/**
 * What the impulse `J` does to one man (mass from `m`), pushed along (dx, dy) (the unit line away from the other man).
 * `glanceSpin`: the spin the other's sliding speed across the line gives him. `brush` (kg m/s): the impulse his edges
 * absorb with no cost to his balance, turn or grip (they take 1 - brush / J of their size, none at or below it) and the least
 * over which his wind goes (with windFrom). `down`: he is on the ice already and loses no more balance. Returns the
 * most he can be turned (|turn| with nothing absorbed).
 */
function amountsOf(
  J: number, d: PlayerDef, sk: SkaterState, m: Movement, land: Landing, brace: number, carrier: boolean, dx: number, dy: number, glanceSpin: number, brush: number, mates: number, down: boolean,
  out: ContactAmounts,
): number {
  const a = d.attrs;
  // His edges hold some of it (into the ice): the braced, strong man is moved less than his mass alone says.
  const moved = J * (1 - C.hold * brace * a.strength / 100);
  const dv = Math.min(C.knockMax, moved / m.mass);
  out.dvx = dx * dv + 0; out.dvy = dy * dv + 0;
  // Turned: most on the shoulder (side and front both large), none dead centre; a hit on his left turns him to his left.
  const sin = land.side * sideSign(land, d.shoots);
  const kept = J > brush ? 1 - brush / J : 0;
  const turn = (J * C.lever * sin * (land.front + 0.5)) / (m.mass * C.gyration * C.gyration) + glanceSpin;
  out.turn = turn * kept + 0;
  const zone = land.front * C.zone.front + land.side * C.zone.side + land.back * C.zone.back;
  const balAttr = C.balAt0 + (C.balAt100 - C.balAt0) * a.balance / 100;
  // To the power 1.5 (fix round 2): a hard knock costs more than its share of speed, a light one less.
  const r = dv / C.vRef;
  out.bal = down ? 0 : r * Math.sqrt(r) * zone * (1 - C.braceCut * brace) * balAttr * kept + 0;
  out.wind = (Math.max(0, J * (land.front + land.back) - Math.max(C.windFrom, brush)) / C.windScale) * (1 - (a.strength + a.fortitude) / 400) + 0;
  if (carrier) {
    const hands = C.gripAt0 + (C.gripAt100 - C.gripAt0) * a.puckHandling / 100;
    out.grip = (dv / C.gripRef) * hands * (C.gripBrushed ? kept : J > mates ? 1 - mates / J : 0) * shieldOf(sk, d, -dx, -dy) + 0;
  } else out.grip = 0;
  return Math.abs(turn);
}

function zeroInto(x: ContactAmounts): void { x.dvx = 0; x.dvy = 0; x.turn = 0; x.bal = 0; x.wind = 0; x.grip = 0; }

/**
 * The contact before the draw: its impulse and each man's physical amounts ((nx, ny): unit line from a to b). The
 * impulse is (1 + restitution) * closing * mA * mB / (mA + mB), equal and opposite on the two. Each man's brace absorbs
 * a brush (TUNING.contact.brush times his brace); two teammates absorb at least what they would bring at mateClosing
 * (they give way). A man who is down takes his knock and loses no more balance; the man who meets him takes his own
 * knock. Pure: reads its arguments only, writes `out` (its landings in place).
 */
export function rawContact(
  a: PlayerDef, sa: SkaterState, ba: BodyState, ma: Movement, checkingA: boolean, carrierA: boolean,
  b: PlayerDef, sb: SkaterState, bb: BodyState, mb: Movement, checkingB: boolean, carrierB: boolean, nx: number, ny: number, out: RawContact = emptyRaw(),
  seenA = false, seenB = false,
): RawContact {
  const la = landingInto(sa, a.shoots, nx, ny, out.landA), lb = landingInto(sb, b.shoots, -nx, -ny, out.landB);
  out.braceA = braceOf(sa, ba, ma, la, checkingA, seenA);
  out.braceB = braceOf(sb, bb, mb, lb, checkingB, seenB);
  const closing = Math.max(0, (sa.vel.x - sb.vel.x) * nx + (sa.vel.y - sb.vel.y) * ny);
  const J = (1 + C.restitution) * closing * ma.mass * mb.mass / (ma.mass + mb.mass);
  out.impulse = J + 0;
  // Glancing: the other's speed across the line rubs him round, the same way for both (the surfaces roll on each other).
  const slide = (sa.vel.x - sb.vel.x) * -ny + (sa.vel.y - sb.vel.y) * nx;
  const mates = sa.side === sb.side ? (1 + C.restitution) * C.mateClosing * ma.mass * mb.mass / (ma.mass + mb.mass) : 0;
  const brushA = Math.max(mates, C.brush * out.braceA), brushB = Math.max(mates, C.brush * out.braceB);
  out.turnMaxA = amountsOf(J, a, sa, ma, la, out.braceA, carrierA, -nx, -ny, (-C.glance * slide) / ma.radius, brushA, mates, ba.legs === 'down', out.a);
  out.turnMaxB = amountsOf(J, b, sb, mb, lb, out.braceB, carrierB, nx, ny, (-C.glance * slide) / mb.radius, brushB, mates, bb.legs === 'down', out.b);
  // Fix round 1 (controller ruling 2): a man finishing a check delivers more than a bump (deliveryOf).
  // Fix round 2 (controller ruling): and throwing himself into it he risks his own feet (exposureOf).
  if (checkingA) { const c = Math.max(0, sa.vel.x * nx + sa.vel.y * ny); out.b.bal *= 1 + deliveryOf(a, sa, c); out.a.bal *= 1 + exposureOf(c); }
  if (checkingB) { const c = Math.max(0, -(sb.vel.x * nx + sb.vel.y * ny)); out.a.bal *= 1 + deliveryOf(b, sb, c); out.b.bal *= 1 + exposureOf(c); }
  return out;
}

/**
 * The standard normal quantile (Acklam's rational approximation, relative error under 1.2e-9), deterministic through
 * dlog; u is held inside (1e-12, 1 - 1e-12).
 */
export function normalQuantile(u: number): number {
  const q0 = u < 1e-12 ? 1e-12 : u > 1 - 1e-12 ? 1 - 1e-12 : u;
  const lo = 0.02425;
  if (q0 < lo || q0 > 1 - lo) {
    const t = Math.sqrt(-2 * dlog(q0 < lo ? q0 : 1 - q0));
    const z = (((((-7.784894002430293e-3 * t - 3.223964580411365e-1) * t - 2.400758277161838) * t - 2.549732539343734) * t + 4.374664141464968) * t + 2.938163982698783)
      / ((((7.784695709041462e-3 * t + 3.224671290700398e-1) * t + 2.445134137142996) * t + 3.754408661907416) * t + 1);
    return q0 < lo ? z : -z;
  }
  const q = q0 - 0.5, r = q * q;
  return (((((-3.969683028665376e1 * r + 2.209460984245205e2) * r - 2.759285104469687e2) * r + 1.383577518672690e2) * r - 3.066479806614716e1) * r + 2.506628277459239) * q
    / (((((-5.447609879822406e1 * r + 1.615858368580409e2) * r - 1.556989798598866e2) * r + 6.680131188302810e1) * r - 1.328068155111930e1) * r + 1);
}

/**
 * a's share of one quantity whose physical share is `s0` (a's own amount over both men's), after the draw (fix round 2,
 * physics-centred): logit(share) = logit(s0) + split * (z(u) - z(p)). Equal to s0 at u = p, rising smoothly in u; under
 * s0 (a comes off better than physics says) exactly when u < p. A man with none of it (s0 at 0 or 1) gets none.
 */
export function shareOf(s0: number, p: number, u: number): number {
  if (!(s0 > 0)) return 0;
  if (!(s0 < 1)) return 1;
  const x = dlog(s0 / (1 - s0)) + C.split * (normalQuantile(u) - normalQuantile(p));
  return x >= 0 ? 1 / (1 + dexp(-x)) : dexp(x) / (1 + dexp(x));
}

/** Splits a + b between the two by a's share of them after the draw. */
function splitPair(a: number, b: number, p: number, u: number, out: { a: number; b: number }): void {
  const total = a + b;
  if (!(total > 0)) { out.a = 0; out.b = 0; return; }
  const s = shareOf(a / total, p, u);
  out.a = s * total + 0; out.b = (1 - s) * total + 0;
}

const pairOut = { a: 0, b: 0 };

/**
 * Each quantity split on its own physical shares, nothing pooled (fix round 2): balance, wind, the size of the turn
 * (each man keeping his own sense, and never turned past what the whole impulse at his own landing could do) and a
 * carrier's grip. The velocity changes stay physical (equal and opposite impulse).
 */
function splitInto(r: RawContact, p: number, u: number, a: ContactAmounts, b: ContactAmounts): void {
  const ra = r.a, rb = r.b;
  a.dvx = ra.dvx; a.dvy = ra.dvy; b.dvx = rb.dvx; b.dvy = rb.dvy;
  splitPair(ra.bal, rb.bal, p, u, pairOut); a.bal = pairOut.a; b.bal = pairOut.b;
  splitPair(ra.wind, rb.wind, p, u, pairOut); a.wind = pairOut.a; b.wind = pairOut.b;
  splitPair(Math.abs(ra.turn), Math.abs(rb.turn), p, u, pairOut);
  a.turn = Math.sign(ra.turn) * Math.min(pairOut.a, r.turnMaxA) + 0; b.turn = Math.sign(rb.turn) * Math.min(pairOut.b, r.turnMaxB) + 0;
  // Only the carrier has grip to lose, so there is nothing to split: the same draw scales his own loss (Task 6 ruling).
  const dz = normalQuantile(u) - normalQuantile(p);
  a.grip = ra.grip > 0 ? ra.grip * gripScale(dz) + 0 : 0;
  b.grip = rb.grip > 0 ? rb.grip * gripScale(-dz) + 0 : 0;
}

/**
 * How the draw scales a carrier's grip lost (Task 6 rulings): exp(splitGrip * against), `against` = z(u) - z(p) seen from
 * his side (above 0: the draw went against him). 1 at u = p; no clip (fix round 2).
 */
export function gripScale(against: number): number {
  return dexp(C.splitGrip * against);
}

/**
 * Task 10 (contact and flow; the exact inversion of the resolver as built, controller ruling at dispatch): the chance, over
 * the contact's uniform draw u, that one man's realized amount of a quantity stays under `reserve` (his balance: he keeps
 * his feet; a carrier's grip: he keeps the puck), as resolveOnset applies it with both men on their feet. `own` is his
 * physical amount (rawContact), `p` the contact's chance (contactChance, from a's side), `isA` whether he is a. Every amount
 * is monotone in u, so the chance is the normal CDF (dmath normalCdf) of a threshold on z(u), zp = z(p) for a and -z(p)
 * for b (the draw favours a below p):
 * - a quantity both men have (balance, wind, the size of a turn; `other` the other man's own amount): with T = own + other
 *   his share s has logit(s) = logit(own / T) +- split * (z(u) - z(p)) (shareOf), so s * T < R exactly when
 *   z(u) is beyond the threshold: Phi(zp + (logit(R / T) - logit(own / T)) / split). 1 when R / T >= 1; with other 0
 *   (his share is all of it) 1 or 0 by physics alone.
 * - a carrier's grip (`other` null; only he has it, so the draw scales his own loss, gripScale): own * exp(+-splitGrip *
 *   (z(u) - z(p))) < R exactly when Phi(zp + ln(R / own) / splitGrip).
 * - `cap`: the most the quantity can come to (a turn is never more than the whole impulse at his own landing, splitInto):
 *   a cap under the reserve keeps him whatever the draw. (No production caller passes it: keepThrough reads grip and
 *   balance, which have no cap. It is kept for completeness of the inversion; contact.test.ts's closed-form test reads it.)
 * 1 when `own` is 0, 0 when `reserve` is 0 or less. Not clamped to [0.03, 0.97]: callers clamp. (A man down at the onset
 * takes his physical amounts with no split: no draw to integrate, keepThrough reads them as they are.)
 */
export function survives(own: number, other: number | null, reserve: number, p: number, isA: boolean, cap = Infinity): number {
  if (!(reserve > 0)) return 0;
  if (!(own > 0) || cap < reserve) return 1;
  const zp = isA ? normalQuantile(p) : -normalQuantile(p);
  if (other === null) return normalCdf(zp + dlog(reserve / own) / C.splitGrip);
  if (!(other > 0)) return own < reserve ? 1 : 0;
  const total = own + other, r = reserve / total;
  if (r >= 1) return 1;
  return normalCdf(zp + (dlog(r / (1 - r)) - dlog(own / other)) / C.split);
}

function copyInto(from: ContactAmounts, to: ContactAmounts): void {
  to.dvx = from.dvx; to.dvy = from.dvy; to.turn = from.turn; to.bal = from.bal; to.wind = from.wind; to.grip = from.grip;
}

/** Worth an event: either man's amounts pass TUNING.contact.record (a viewer would draw it). */
function worthMarking(x: ContactAmounts): boolean {
  return x.bal >= C.record.bal || Math.abs(x.turn) >= C.record.turn || x.wind >= C.record.wind;
}

/** The Contact of this pair in state.contacts, or null. */
export function contactOf(state: GameState, a: string, b: string): Contact | null {
  for (const c of state.contacts) if ((c.a === a && c.b === b) || (c.a === b && c.b === a)) return c;
  return null;
}

/** `h` is finishing a check on `t` (state.checks, check.ts). */
function checking(state: GameState, h: string, t: string): boolean {
  for (const k of state.checks) if (k.hitterId === h && k.targetId === t) return true;
  return false;
}

/** The check between the two (either way round) ends: contact is made (Task 8). */
function endChecks(state: GameState, a: string, b: string): void {
  const ks = state.checks;
  for (let i = ks.length - 1; i >= 0; i--) {
    const k = ks[i]!;
    if ((k.hitterId === a && k.targetId === b) || (k.hitterId === b && k.targetId === a)) ks.splice(i, 1);
  }
}

/**
 * The `hit` event's old fields from a contact's amounts (Task 8): landed when the target lost more balance than the
 * hitter, bounced when the hitter fell and the target did not, else absorbed; degree for a landed hit only: knockdown if
 * the target fell, stagger from TUNING.check.staggerFrom of balance lost, else bump.
 */
export function hitResultOf(c: ContactRecord, hitterIsA: boolean): { result: 'landed' | 'absorbed' | 'bounced'; degree: HitDegree | null } {
  const hBal = hitterIsA ? c.amountsA.bal : c.amountsB.bal, tBal = hitterIsA ? c.amountsB.bal : c.amountsA.bal;
  const hFell = hitterIsA ? c.fellA : c.fellB, tFell = hitterIsA ? c.fellB : c.fellA;
  if (tBal > hBal) return { result: 'landed', degree: tFell ? 'knockdown' : tBal >= TUNING.check.staggerFrom ? 'stagger' : 'bump' };
  if (hFell && !tFell) return { result: 'bounced', degree: null };
  return { result: 'absorbed', degree: null };
}

/** Applies `x` to the man: velocity, spin, balance (not below TUNING.body.balFloor), wind, grip (not below 0) and the jolt (his velocity change). */
function apply(s: SkaterState, body: BodyState, x: ContactAmounts): void {
  s.vel.x += x.dvx; s.vel.y += x.dvy;
  body.spin += x.turn;
  body.bal = Math.max(TUNING.body.balFloor, body.bal - x.bal);
  body.wind = Math.max(0, body.wind - x.wind);
  if (x.grip > 0) body.grip = Math.max(0, body.grip - x.grip);
  body.jolt.x = x.dvx; body.jolt.y = x.dvy;
}

const raw = emptyRaw();

/** What a pair newly touching brings to its draw (onsetOf). */
export type Onset = {
  /** Each man finishing a check on the other (state.checks; not while down). */
  checkA: boolean; checkB: boolean;
  /** Each man's own speed toward the other (m/s, 0 or more). */
  ca: number; cb: number;
  /** a's chance to come off better (contactChance): what the draw u is against. */
  p: number;
};
const onsetScratch: Onset = { checkA: false, checkB: false, ca: 0, cb: 0, p: 0.5 };

/**
 * Task 10: the contact a pair would make meeting now, before its draw, as resolveOnset reads it (resolveOnset calls it, and
 * keepThrough calls it for the man about to reach a carrier, so the two cannot drift): each man finishing a check on the
 * other (state.checks), a carrier's registered checker seen (his plan's `checker`, Task 6 fix round 1), the raw contact
 * (rawContact, into `r`) and a's chance p (contactChance, with the teams' jump). (sa first in state.skaters; (nx, ny) the
 * unit line from a to b.)
 */
export function onsetOf(
  state: GameState, defs: Map<string, PlayerDef>, sa: SkaterState, sb: SkaterState, ba: BodyState, bb: BodyState, ma: Movement, mb: Movement,
  nx: number, ny: number, r: RawContact, out: Onset,
): Onset {
  const da = defs.get(sa.id)!, db = defs.get(sb.id)!;
  const checkA = ba.legs !== 'down' && checking(state, sa.id, sb.id), checkB = bb.legs !== 'down' && checking(state, sb.id, sa.id);
  // A carrier's registered checker (his plan's `checker`, the pressure he is deciding under) is seen (fix round 1).
  const plan = state.carrierPlan;
  const seenA = plan !== null && plan.id === sa.id && state.carrierId === sa.id && plan.checker === sb.id;
  const seenB = plan !== null && plan.id === sb.id && state.carrierId === sb.id && plan.checker === sa.id;
  rawContact(da, sa, ba, ma, checkA, state.carrierId === sa.id, db, sb, bb, mb, checkB, state.carrierId === sb.id, nx, ny, r, seenA, seenB);
  out.checkA = checkA; out.checkB = checkB;
  out.ca = Math.max(0, sa.vel.x * nx + sa.vel.y * ny); out.cb = Math.max(0, -(sb.vel.x * nx + sb.vel.y * ny));
  out.p = contactChance(da, sa, ba, r.braceA, checkA, ma, out.ca, db, sb, bb, r.braceB, checkB, mb, out.cb, state.teamJump[sa.side] - state.teamJump[sb.side]);
  return out;
}

/**
 * A pair newly touching (sa first in state.skaters, ba and bb their bodies; (nx, ny) from a to b; `closing` m/s).
 * Finds or makes their Contact (one rng.next() when made, none when the pair parted less than keepSeconds ago), applies the
 * amounts to both men (the physical knock; balance, turn and wind each split by the draw on its own physical shares,
 * shareOf; the carrier's grip lost scaled by the same draw, gripScale; with a man down, both men's physical amounts, the
 * man down losing no more balance), marks a fall, emits `contact` when it is worth drawing, knocks the puck off a carrier
 * whose grip ran out or who fell (losePuck, after the `contact` event), and returns it. With closing
 * under minClosing: the Contact is made (with its draw) and no amounts are applied.
 */
export function resolveOnset(ctx: ContactCtx, sa: SkaterState, sb: SkaterState, ba: BodyState, bb: BodyState, ma: Movement, mb: Movement, nx: number, ny: number, closing: number): Contact {
  const state = ctx.state;
  const downA = ba.legs === 'down', downB = bb.legs === 'down';
  const o = onsetOf(state, ctx.defs, sa, sb, ba, bb, ma, mb, nx, ny, raw, onsetScratch);
  const checkA = o.checkA, checkB = o.checkB, ca = o.ca, cb = o.cb, p = o.p;

  let c = contactOf(state, sa.id, sb.id);
  if (c !== null && state.tick - c.lastTick > KEEP_TICKS) { state.contacts.splice(state.contacts.indexOf(c), 1); c = null; }
  if (c === null) {
    c = {
      a: sa.id, b: sb.id, driver: null, check: false, checker: null, n: { x: 0, y: 0 }, point: { x: 0, y: 0 }, closing: 0, impulse: 0, boards: 0, margin: 0,
      landA: emptyLanding(), landB: emptyLanding(), amountsA: zeroAmounts(), amountsB: zeroAmounts(), fellA: false, fellB: false, puckLoose: false,
      sinceTick: state.tick, lastTick: state.tick, u: ctx.rng.next(), p: 0.5, push: 0, pushA: 0, pushB: 0,
    };
    state.contacts.push(c);
  }
  c.lastTick = state.tick;
  c.push = 0; c.pushA = 0; c.pushB = 0;
  c.p = p;
  c.margin = p - c.u + 0;
  c.driver = closing > 0 && ca >= C.driverShare * closing ? sa.id : closing > 0 && cb >= C.driverShare * closing ? sb.id : null;
  // Fix round 1 (controller ruling): a check's pair meeting finishes the check, whoever the resolver calls the driver.
  c.checker = checkA ? sa.id : checkB ? sb.id : null;
  c.check = c.checker !== null;
  if (c.check) c.sinceTick = state.tick;   // a check's onset on a kept contact starts the drive window (review Minor 4)
  c.n.x = nx + 0; c.n.y = ny + 0;
  c.point.x = sa.pos.x + nx * ma.radius + 0; c.point.y = sa.pos.y + ny * ma.radius + 0;
  c.boards = distToBoards(c.point);
  c.closing = closing + 0;
  copyLanding(raw.landA, c.landA); copyLanding(raw.landB, c.landB);
  c.fellA = false; c.fellB = false; c.puckLoose = false;
  // A check ends at its onset, whatever it comes to (Task 8).
  if (state.checks.length > 0) endChecks(state, sa.id, sb.id);
  if (closing < C.minClosing) {
    c.impulse = 0;
    zeroInto(c.amountsA); zeroInto(c.amountsB);
    return c;
  }
  c.impulse = raw.impulse;
  if (downA || downB) { copyInto(raw.a, c.amountsA); copyInto(raw.b, c.amountsB); }
  else splitInto(raw, p, c.u, c.amountsA, c.amountsB);
  apply(sa, ba, c.amountsA);
  apply(sb, bb, c.amountsB);
  // A fall is balance running out: a man on his feet at 0 or below goes down at once (stepBody's own rule, no time passing).
  if (!downA && ba.bal <= 0) { stepBody(sa, ba, ma, 0); c.fellA = true; }
  if (!downB && bb.bal <= 0) { stepBody(sb, bb, mb, 0); c.fellB = true; }
  // The puck comes off his blade when his grip runs out, and always when he falls (Task 6): nothing is drawn for it.
  const lost = state.carrierId === sa.id && (ba.grip <= 0 || c.fellA) ? sa : state.carrierId === sb.id && (bb.grip <= 0 || c.fellB) ? sb : null;
  c.puckLoose = lost !== null;
  if (c.fellA || c.fellB || c.puckLoose || worthMarking(c.amountsA) || worthMarking(c.amountsB)) {
    const by = c.driver === sb.id ? sb : sa, other = by === sa ? sb : sa;
    ctx.out.push(gameEvent(state, { type: 'contact', side: by.side, playerId: by.id, otherId: other.id, pos: c.point, detail: recordOf(c) }));
  }
  // A finished check whose impulse reaches TUNING.check.hitImpulse is a hit (Task 8): the checker is the hitter.
  if (c.checker !== null && c.impulse >= TUNING.check.hitImpulse) {
    const h = c.checker === sa.id ? sa : sb, t = h === sa ? sb : sa;
    const rec = recordOf(c);
    ctx.out.push(gameEvent(state, { type: 'hit', side: h.side, playerId: h.id, otherId: t.id, pos: { x: c.point.x, y: c.point.y }, detail: { ...hitResultOf(rec, h === sa), contestId: -1, contact: rec } }));
    // Penalties round, Task 4: the hit may be a foul (hitFoul; the referee calls it later this tick).
    if (TUNING.penalties.strictness > 0) hitFoul(ctx, h, t, c.boards);
  }
  const hit = c.checker !== null && c.impulse >= TUNING.check.hitImpulse;
  if (lost === sa) losePuck(ctx, sa, sb, looseVel(sa, c.amountsA, loose), hit && c.checker === sb.id ? 'hit' : 'contact');
  else if (lost === sb) losePuck(ctx, sb, sa, looseVel(sb, c.amountsB, loose), hit && c.checker === sa.id ? 'hit' : 'contact');
  return c;
}

const loose: Vec2 = { x: 0, y: 0 };

/** A hit within this far (m) of the boards on a man facing them (his facing toward the nearest boards), may be boarding. */
export const BOARDS_WITHIN = 2;
const boardsOut: Vec2 = { x: 0, y: 0 };
/** A hit on a man without the puck later than this share of the release window after he let it go (or on a man who never had it) may be interference. */
export const LATE_FROM = 0.5;
/** Height (cm) the hitter has over the man he hits for a hit landed high (hitHigh's `beaten` 1). */
const HIGH_CM = 20;
const RELEASE_TICKS = TUNING.check.releaseWindowSeconds / DT;

/**
 * The source of a foul in a hit by `h` on `t` (penalties round, Task 4), and how much it counts against him (0 to 1):
 * on a man who no longer has the puck, late (the share of the release window gone, over LATE_FROM): hitLate; within
 * BOARDS_WITHIN of the boards with him facing them: hitBoards (how squarely he faces them, the cosine); else hitHigh
 * (the hitter's height over his, per HIGH_CM). `boards`: the hit's distance to the boards.
 */
export function hitFoulSource(state: GameState, defs: Map<string, PlayerDef>, h: SkaterState, t: SkaterState, boards: number): { source: 'hitLate' | 'hitBoards' | 'hitHigh'; beaten: number } {
  if (state.carrierId !== t.id) {
    const r = state.lastRelease;
    const late = r !== null && r.id === t.id ? Math.min(1, (state.tick - r.tick) / RELEASE_TICKS) : 1;
    if (late > LATE_FROM) return { source: 'hitLate', beaten: late };
  }
  if (boards <= BOARDS_WITHIN) {
    const n = boardsNormal(t.pos, boardsOut);
    const facing = dcos(t.facing) * n.x + dsin(t.facing) * n.y;
    if (facing > 0) return { source: 'hitBoards', beaten: Math.min(1, facing) };
  }
  const tall = (defs.get(h.id)!.heightCm - defs.get(t.id)!.heightCm) / HIGH_CM;
  return { source: 'hitHigh', beaten: Math.max(0, Math.min(1, tall)) };
}

/** The hit by `h` on `t` may be a foul: one draw (penalties.ts tryFoul) for the source hitFoulSource gives. */
function hitFoul(ctx: ContactCtx, h: SkaterState, t: SkaterState, boards: number): void {
  const state = ctx.state;
  const f = hitFoulSource(state, ctx.defs, h, t, boards);
  tryFoul(state, ctx.defs, ctx.rng, f.source, skaterIndex(state, h.id), skaterIndex(state, t.id), f.beaten);
}

/**
 * The velocity of a puck knocked off `s` by amounts `x` (written into `out`): TUNING.contact.looseCarry of his velocity
 * after the contact, plus loosePush of his velocity change, plus his spin gained times looseLever across his facing
 * (a turn to his left swings the blade to his left).
 */
function looseVel(s: SkaterState, x: ContactAmounts, out: Vec2): Vec2 {
  const across = x.turn * C.looseLever;
  out.x = C.looseCarry * s.vel.x + C.loosePush * x.dvx - dsin(s.facing) * across + 0;
  out.y = C.looseCarry * s.vel.y + C.loosePush * x.dvy + dcos(s.facing) * across + 0;
  return out;
}

/**
 * The puck comes off carrier `c`: it is loose with `vel`, he is no longer the carrier and may not pick it up for the usual
 * block, and a `turnover` is emitted for `by` (the other man of the contact) with `how` ('hit' when `by` was finishing a
 * check, else 'contact'). Sets state.strip = { by, from, tick, held } for the takeaway watch. The puck stays where his
 * blade had it. A teammate who knocks it off him wins nothing: no turnover and no strip (state.strip is cleared).
 */
export function losePuck(ctx: ContactCtx, c: SkaterState, by: SkaterState, vel: Vec2, how: 'hit' | 'contact'): void {
  const state = ctx.state;
  const held = heldSeconds(state, c.id);
  state.carrierId = null;
  state.pendingPass = null;
  state.puck.vel.x = vel.x + 0; state.puck.vel.y = vel.y + 0;
  blockPickup(state, [c.id]);
  if (by.side === c.side) { state.strip = null; return; }
  state.strip = { by: by.id, from: c.id, tick: state.tick, held };
  ctx.out.push(gameEvent(state, { type: 'turnover', side: by.side, playerId: by.id, otherId: c.id, pos: { x: state.puck.pos.x, y: state.puck.pos.y }, detail: { how } }));
}

/**
 * Task 6 fix round 2: between contacts the carrier regathers the puck. Once a live tick, his grip comes back toward 1 at
 * 1 / T a second, T from TUNING.contact.regather.at0 (puckHandling 0) to at100 s; not on a tick he is touching anyone.
 */
export function regather(state: GameState, defs: Map<string, PlayerDef>): void {
  const id = state.carrierId;
  if (id === null) return;
  const i = indexOf(state, id);
  if (i < 0) return;
  const body = state.bodies[i]!;
  if (body.grip >= 1) return;
  for (const c of state.contacts) if (c.lastTick === state.tick && (c.a === id || c.b === id)) return;
  body.grip = Math.min(1, body.grip + DT / regatherSeconds(defs.get(id)!));
}

/** How long (s) a carrier takes to regather the puck from no grip to full (regather; Task 10: keepThrough reads it too). */
export function regatherSeconds(d: PlayerDef): number {
  const R = C.regather;
  return R.at0 + (R.at100 - R.at0) * d.attrs.puckHandling / 100;
}

function copyLanding(from: Landing, to: Landing): void { to.front = from.front; to.side = from.side; to.back = from.back; to.stickSide = from.stickSide; }

/** The contact as an event carries it: a copy that shares nothing with the state. */
function recordOf(c: Contact): ContactRecord {
  return {
    a: c.a, b: c.b, driver: c.driver, check: c.check, checker: c.checker, n: { x: c.n.x, y: c.n.y }, point: { x: c.point.x, y: c.point.y },
    closing: c.closing, impulse: c.impulse, boards: c.boards, margin: c.margin,
    landA: { ...c.landA }, landB: { ...c.landB }, amountsA: { ...c.amountsA }, amountsB: { ...c.amountsB },
    fellA: c.fellA, fellB: c.fellB, puckLoose: c.puckLoose,
  };
}

/** Each man's push along the line (N): see TUNING.contact.push. (ox, oy): unit, from him toward the other man. */
function pushOf(d: PlayerDef, s: SkaterState, body: BodyState, ox: number, oy: number): number {
  if (body.legs === 'down') return 0;
  const tx = s.target.x - s.pos.x, ty = s.target.y - s.pos.y, tl = hypot2(tx, ty);
  if (tl <= 0.05) return 0;
  const lean = (tx * ox + ty * oy) / tl;
  if (lean <= 0) return 0;
  const a = d.attrs;
  return (C.push.base + C.push.perPoint * a.strength) * (0.5 + 0.5 * a.compete / 100) * clamp01(body.bal) * lean;
}

const noAmounts = zeroAmounts();

/**
 * Task 7: a pair still touching this tick (not an onset), opponents both on their feet. Each pushes along the line
 * (pushOf; c.pushA, c.pushB, and c.push = pushA - pushB while pressed, else 0, above 0 a driving b back). Pressed together (closing along the
 * line), they move at their common (mass-weighted) speed along it and the net push accelerates both (force / their two
 * masses). The man out-pushed loses balDrain of balance a second at a net push of push.ref (and regains less of it:
 * pushedOn, stepBody). The pushes are split by the contact's one draw (pushShare). Across the line their sliding speeds are rubbed toward their common one by friction
 * times the contact force over push.ref, so a man can roll off. A carrier among them (while pressed) loses grip at gripDrain a second
 * under a push of push.ref from the other, times his shield against him, his hands and gripScale of the contact's one
 * draw; at 0, or if he falls, the puck comes off (losePuck, how 'contact'). Teammates give way: no push. No draw.
 * Task 8: the man finishing a check (c.checker) pushes TUNING.check.driveForce times as hard for driveSeconds after the
 * contact began (c.sinceTick).
 */
export function sustain(ctx: ContactCtx, c: Contact, sa: SkaterState, sb: SkaterState, ma: Movement, mb: Movement, nx: number, ny: number): void {
  const state = ctx.state;
  const ba = state.bodies[indexOf(state, sa.id)]!, bb = state.bodies[indexOf(state, sb.id)]!;
  c.n.x = nx + 0; c.n.y = ny + 0;
  c.point.x = sa.pos.x + nx * ma.radius + 0; c.point.y = sa.pos.y + ny * ma.radius + 0;
  if (sa.side === sb.side || ba.legs === 'down' || bb.legs === 'down') { c.push = 0; c.pushA = 0; c.pushB = 0; return; }
  const da = ctx.defs.get(sa.id)!, db = ctx.defs.get(sb.id)!;
  let fa0 = pushOf(da, sa, ba, nx, ny), fb0 = pushOf(db, sb, bb, -nx, -ny);
  // Task 8: finishing a check he drives for TUNING.check.driveSeconds after the onset, with driveForce times his push.
  if (c.checker !== null && state.tick - c.sinceTick <= DRIVE_TICKS) { if (c.checker === sa.id) fa0 *= TUNING.check.driveForce; else fb0 *= TUNING.check.driveForce; }
  // Fix round 1: the contact's one draw shifts the push split (pushSplit), as onset shifts its shares; no new draw.
  const total = fa0 + fb0;
  const sh = total > 0 ? pushShare(fa0 / total, c.p, c.u) : 0;
  const fa = sh * total + 0, fb = total - sh * total + 0;
  const M = ma.mass + mb.mass, ref = C.push.ref;
  const va = sa.vel.x * nx + sa.vel.y * ny, vb = sb.vel.x * nx + sb.vel.y * ny;
  const pressed = pressedTogether(sa, sb, nx, ny);
  // Fix round 2: the net push (c.push, which pushedOn reads to cut his balance recovery) only while they are pressed
  // together, as the balance drain below; parting, it moves nobody. pushA and pushB (contactLoad) are what each puts in.
  c.pushA = fa + 0; c.pushB = fb + 0; c.push = pressed ? fa - fb + 0 : 0;
  if (pressed) {
    const v = (va * ma.mass + vb * mb.mass) / M + ((fa - fb) / M) * DT;
    sa.vel.x += nx * (v - va); sa.vel.y += ny * (v - va);
    sb.vel.x += nx * (v - vb); sb.vel.y += ny * (v - vb);
  }
  // The contact force (each pushing into the other) rubs their sliding across the line toward their common speed.
  const N = (fa * mb.mass + fb * ma.mass) / M;
  if (N > 0) {
    const ta = -sa.vel.x * ny + sa.vel.y * nx, tb = -sb.vel.x * ny + sb.vel.y * nx;
    const t = (ta * ma.mass + tb * mb.mass) / M;
    const k = Math.min(1, (C.friction * N / ref) * DT);
    const ka = (t - ta) * k, kb = (t - tb) * k;
    sa.vel.x += -ny * ka; sa.vel.y += nx * ka;
    sb.vel.x += -ny * kb; sb.vel.y += nx * kb;
  }
  // The man out-pushed is driven back on his heels (only while they are pressed: parting, the push moves nobody).
  const net = c.push;
  if (net > 0) bb.bal = Math.max(TUNING.body.balFloor, bb.bal - balDrainOf(net) * DT);
  else if (net < 0) ba.bal = Math.max(TUNING.body.balFloor, ba.bal - balDrainOf(-net) * DT);
  const fellA = ba.bal <= 0, fellB = bb.bal <= 0;
  if (fellA) stepBody(sa, ba, ma, 0);
  if (fellB) stepBody(sb, bb, mb, 0);
  // A carrier under the other's push: his grip runs down.
  const carrier = state.carrierId;
  if (carrier !== sa.id && carrier !== sb.id) return;
  const isA = carrier === sa.id;
  const s = isA ? sa : sb, body = isA ? ba : bb, d = isA ? da : db, f = isA ? fb : fa;
  if (f > 0 && pressed) body.grip = Math.max(0, body.grip - gripDrainOf(c, d, s, isA, f, isA ? nx : -nx, isA ? ny : -ny) * DT);
  if (body.grip <= 0 || (isA ? fellA : fellB)) losePuck(ctx, s, isA ? sb : sa, looseVel(s, noAmounts, loose), 'contact');
}

/** Whether a pair in contact is pressed together now ((nx, ny) from a to b): a's speed along the line at least b's (sustain). */
export function pressedTogether(sa: SkaterState, sb: SkaterState, nx: number, ny: number): boolean {
  return sa.vel.x * nx + sa.vel.y * ny >= sb.vel.x * nx + sb.vel.y * ny;
}

/** Balance a man out-pushed by a net push `net` (N, above 0) loses a second (sustain; Task 10: keepThrough reads it too). */
export function balDrainOf(net: number): number {
  return C.balDrain * net / C.push.ref;
}

/**
 * Grip a second that carrier `s` (`d`; a of contact `c` when `isA`) loses under the other man's push `f` (N) while they are
 * pressed (sustain; Task 10: keepThrough reads it too): gripDrain at a push of push.ref, times his hands, his shield
 * against the man (shieldOf, (ox, oy) unit from him toward the other) and his scale from the contact's one draw
 * (gripScale of z(u) - z(p) seen from his side).
 */
export function gripDrainOf(c: Contact, d: PlayerDef, s: SkaterState, isA: boolean, f: number, ox: number, oy: number): number {
  const hands = C.gripAt0 + (C.gripAt100 - C.gripAt0) * d.attrs.puckHandling / 100;
  const dz = normalQuantile(c.u) - normalQuantile(c.p);
  return C.gripDrain * (f / C.push.ref) * hands * shieldOf(s, d, ox, oy) * gripScale(isA ? dz : -dz);
}

/**
 * a's share of the pair's push after the contact's draw (fix round 1): logit(s) = logit(s0) + pushSplit * (z(p) - z(u)),
 * s0 = a's own push over both men's. Equal to s0 at u = p; above it (a pushes harder than physics says) when u < p.
 * A man pushing nothing (s0 at 0 or 1) gets none of it.
 */
export function pushShare(s0: number, p: number, u: number): number {
  if (!(s0 > 0)) return 0;
  if (!(s0 < 1)) return 1;
  const x = dlog(s0 / (1 - s0)) + C.pushSplit * (normalQuantile(p) - normalQuantile(u));
  return x >= 0 ? 1 / (1 + dexp(-x)) : dexp(x) / (1 + dexp(x));
}

/** The net push (N, 0 or more) against `id` in contact `c` if it was touching last tick (or this one); 0 otherwise. */
export function netPushOn(c: Contact, id: string, tick: number): number {
  if (c.lastTick < tick - 1) return 0;
  return c.b === id && c.push > 0 ? c.push : c.a === id && c.push < 0 ? -c.push : 0;
}

/** The largest net push against `id` over push.ref (0 if none): how much of his balance recovery is cut (stepBody `pushed`). */
export function pushedOn(state: GameState, id: string): number {
  const cs = state.contacts;
  let most = 0;
  for (let i = 0; i < cs.length; i++) most = Math.max(most, netPushOn(cs[i]!, id, state.tick));
  return most / C.push.ref;
}

/** Drops contacts not touching for keepSeconds, and those with a man off the ice. Once per live tick, before bodies are resolved. */
export function pruneContacts(state: GameState): void {
  const cs = state.contacts;
  for (let i = cs.length - 1; i >= 0; i--) {
    const c = cs[i]!;
    if (state.tick - c.lastTick > KEEP_TICKS || !onIce(state, c.a) || !onIce(state, c.b)) cs.splice(i, 1);
  }
}

function onIce(state: GameState, id: string): boolean {
  const i = indexOf(state, id);
  return i >= 0 && state.skaters[i]!.onIce;
}

/**
 * `id`'s index in state.skaters (-1: none). The ids' indexes are derived scratch, kept per skaters list and rebuilt
 * whenever they no longer match it.
 */
const indexes = new WeakMap<readonly SkaterState[], Map<string, number>>();
export function skaterIndex(state: GameState, id: string): number { return indexOf(state, id); }
function indexOf(state: GameState, id: string): number {
  const sk = state.skaters;
  let m = indexes.get(sk);
  let i = m?.get(id);
  if (i === undefined || sk[i]?.id !== id) {
    m = new Map(sk.map((s, k) => [s.id, k]));
    indexes.set(sk, m);
    i = m.get(id);
  }
  return i ?? -1;
}

/** Each def's Movement for the contact (its mass, radius and carve: none of them depends on his energy), kept per def (derived). */
let contactMoves = new WeakMap<PlayerDef, Movement>();
/** Forgets every def's contact Movement (clearPlayerCaches, index.ts). */
export function clearContactMoves(): void { contactMoves = new WeakMap(); }
function contactMove(d: PlayerDef): Movement {
  let m = contactMoves.get(d);
  if (m === undefined) { m = movementOf(d, 1); contactMoves.set(d, m); }
  return m;
}

/**
 * Task 10 fix round 1: what an option means for the contact it meets: the velocity he skates it at (m/s) and the way he
 * faces doing it (rad). keepThrough values each option with its own (options.ts: a carry's lane at his carrying speed,
 * the shield's target at the shield's speed, standing for a hold).
 */
export type KeepIntent = { vx: number; vy: number; facing: number; /** Where it takes him (review fix round 1: the brace's turn load reads it). */ tx: number; ty: number };

/** What keepThrough reads off the carrier and the men about him for one intent. */
type KeepPieces = {
  /** When (s) the man about to reach him does, and the chance he keeps the puck through that onset (1: nobody). */
  onsetT: number; onsetKeep: number;
  /** That man (his index in state.skaters; -1: nobody), and whether he is coming for him (landsOf). */
  onsetBy: number; coming: boolean;
  /** The closing speed (m/s) predicted at that onset, before TUNING.options.contact.closing scales it. */
  closing: number;
  /** His grip and balance now. */
  grip: number; bal: number;
  /** The pushes he is under (up to MAX_PUSHES): what each takes off his grip and balance a second, and for how long (s) it lasts. */
  n: number; gripRate: number[]; balRate: number[]; lasts: number[];
};
const MAX_PUSHES = 4;
const pieces: KeepPieces = { onsetT: Infinity, onsetKeep: 1, onsetBy: -1, coming: false, closing: 0, grip: 1, bal: 1, n: 0, gripRate: [0, 0, 0, 0], balRate: [0, 0, 0, 0], lasts: [0, 0, 0, 0] };
const keepRaw = emptyRaw();
const keepOnset: Onset = { checkA: false, checkB: false, ca: 0, cb: 0, p: 0.5 };
const keptA = zeroAmounts(), keptB = zeroAmounts();

/** Grip (`grip` true) or balance the pushes in `k` take off him over `t` s, each for as long as it lasts. */
function pushLoss(k: KeepPieces, t: number, grip: boolean): number {
  let x = 0;
  const r = grip ? k.gripRate : k.balRate;
  for (let i = 0; i < k.n; i++) x += r[i]! * Math.min(t, k.lasts[i]!);
  return x;
}

/**
 * keepThrough's pieces for carrier `s` (written into `out`) skating `intent` (null: as he is now), looking no further than
 * `horizon` s. He is taken to skate at the intent's velocity and face its way from now; every opponent is taken to keep his
 * present velocity (an assumption: a man chasing him turns with him).
 * (2) the pushes he is under: for each contact touching him (this tick or last) with an opponent on his feet, the grip he
 *     loses a second under the other's push as it stands (Contact pushA / pushB, split by the contact's own draw) by
 *     gripDrainOf with the intent's facing (where the man is against his blade), and the balance the net push against him
 *     takes (netPushOn, balDrainOf): the very rules sustain applies. Each lasts while they stay pressed together
 *     (pressedTogether, at the intent's velocity): for the horizon if they are; if the intent parts them, until their
 *     bodies are apart at that relative velocity (at once when touching).
 * (1) the onset about to land: the opponent on his feet, not touching him now, whose body meets his soonest at the
 *     intent's velocity and his own (none for a man who passes clear of him), if within `horizon`. Their contact as
 *     resolveOnset would read it (onsetOf at the intent's velocity and facing, on the line between them where they meet: a
 *     check if that man is finishing one on him, his registered checker seen, contactChance with the teams' jump); under
 *     minClosing it takes nothing. His grip when it lands: regathered on the way (regatherSeconds) when he is touching
 *     nobody now, else less what the pushes take by then; his balance less what they take. He keeps it when both his grip
 *     and his feet survive: the smaller of the two survives (both are monotone in the one draw u the same way, so that is
 *     exact). A pair parted under keepSeconds ago meets again with its stored draw (resolveOnset keeps it): then it is the
 *     resolver's own split (splitInto) at that draw, kept or not.
 * Men down are skated round (game.ts routeAroundDown) and bring no onset; a seated pair (overlapping with no contact
 * between them: a board battle's two men) none either.
 */
function keepPiecesOf(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, horizon: number, intent: KeepIntent | null, out: KeepPieces): KeepPieces {
  if (intent === null) return piecesAsIs(state, defs, s, horizon, out);
  // The contact rules read his velocity, facing and target off the skater (the target through braceOf's turn load):
  // they are his intent's for the look, then his own again. (No return or throw between the swap and the restore: the
  // skater is live GameState.)
  const vx = s.vel.x, vy = s.vel.y, f = s.facing, tx = s.target.x, ty = s.target.y;
  s.vel.x = intent.vx; s.vel.y = intent.vy; s.facing = intent.facing; s.target.x = intent.tx; s.target.y = intent.ty;
  piecesAsIs(state, defs, s, horizon, out);
  s.vel.x = vx; s.vel.y = vy; s.facing = f; s.target.x = tx; s.target.y = ty;
  return out;
}

function piecesAsIs(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, horizon: number, out: KeepPieces): KeepPieces {
  out.onsetT = Infinity; out.onsetKeep = 1; out.onsetBy = -1; out.coming = false; out.closing = 0; out.n = 0;
  const iS = indexOf(state, s.id);
  const body = state.bodies[iS]!, d = defs.get(s.id)!, m = contactMove(d);
  out.grip = body.grip; out.bal = body.bal;
  const tick = state.tick, sk = state.skaters;
  let touching = false;
  // (2) The pushes he is under.
  for (const c of state.contacts) {
    if (c.lastTick < tick - 1 || (c.a !== s.id && c.b !== s.id)) continue;
    touching = true;
    const isA = c.a === s.id, io = indexOf(state, isA ? c.b : c.a);
    const o = sk[io]!;
    if (o.side === s.side || state.bodies[io]!.legs === 'down' || body.legs === 'down' || out.n >= MAX_PUSHES) continue;
    const sa = isA ? s : o, sb = isA ? o : s;
    const dx = sb.pos.x - sa.pos.x, dy = sb.pos.y - sa.pos.y, dl = hypot2(dx, dy);
    if (!(dl > 0)) continue;
    const nx = dx / dl, ny = dy / dl;
    let lasts = Infinity;
    if (!pressedTogether(sa, sb, nx, ny)) {
      // Parting at w m/s: apart once their bodies no longer touch.
      const w = (sb.vel.x - sa.vel.x) * nx + (sb.vel.y - sa.vel.y) * ny;
      const R = m.radius + contactMove(defs.get(o.id)!).radius;
      lasts = Math.max(0, R - dl) / w;
    }
    if (!(lasts > 0)) continue;
    const fo = isA ? c.pushB : c.pushA;
    const net = netPushOn(c, s.id, tick);
    out.gripRate[out.n] = fo > 0 ? gripDrainOf(c, d, s, isA, fo, isA ? nx : -nx, isA ? ny : -ny) : 0;
    out.balRate[out.n] = net > 0 ? balDrainOf(net) : 0;
    out.lasts[out.n] = lasts;
    out.n++;
  }
  // (1) The onset about to land.
  let iO = -1, t = Infinity;
  for (let k = 0; k < sk.length; k++) {
    const o = sk[k]!;
    if (!o.onIce || o.side === s.side || state.bodies[k]!.legs === 'down') continue;
    const c = state.contacts.length > 0 ? contactOf(state, s.id, o.id) : null;
    if (c !== null && c.lastTick >= tick - 1) continue;
    // Where their bodies first meet: |r + w t| = R, r and w his position and velocity relative to the carrier, R their
    // radii together (none if they pass clear of each other).
    const rx = o.pos.x - s.pos.x, ry = o.pos.y - s.pos.y, wx = o.vel.x - s.vel.x, wy = o.vel.y - s.vel.y;
    const R = m.radius + contactMove(defs.get(o.id)!).radius;
    const rr = rx * rx + ry * ry - R * R;
    if (!(rr > 0)) continue;
    const ww = wx * wx + wy * wy, rw = rx * wx + ry * wy;
    if (!(rw < 0) || !(ww > 0)) continue;
    const disc = rw * rw - ww * rr;
    if (!(disc >= 0)) continue;
    const tk = (-rw - Math.sqrt(disc)) / ww;
    if (tk < t) { t = tk; iO = k; }
  }
  if (iO < 0 || t > horizon) return out;
  out.onsetT = t;
  const o = sk[iO]!, isA = iS < iO;
  out.onsetBy = iO;
  // Coming for him: finishing a check on him (state.checks), or the man pressing him (his plan's registered checker).
  const plan = state.carrierPlan;
  out.coming = checking(state, o.id, s.id) || (plan !== null && plan.id === s.id && plan.checker === o.id);
  const sa = isA ? s : o, sb = isA ? o : s;
  const ba = state.bodies[isA ? iS : iO]!, bb = state.bodies[isA ? iO : iS]!;
  const da = defs.get(sa.id)!, db = defs.get(sb.id)!, ma = contactMove(da), mb = contactMove(db);
  // The line between them where they meet (from a to b).
  const dx = sb.pos.x + sb.vel.x * t - sa.pos.x - sa.vel.x * t, dy = sb.pos.y + sb.vel.y * t - sa.pos.y - sa.vel.y * t, dl = hypot2(dx, dy);
  const nx = dx / dl, ny = dy / dl;
  const closing = Math.max(0, (sa.vel.x - sb.vel.x) * nx + (sa.vel.y - sb.vel.y) * ny);
  out.closing = closing;
  // Fix round 3 (controller ruling): how hard it lands. At present velocities it is read too hard (both men brake and
  // turn into the meeting): each man's speed along the line between them is scaled by TUNING.options.contact.closing
  // (fitted) for the onset, so the closing speed the resolver's rules see is scaled by it; then restored.
  const k = CLOSING;
  if (closing * k < C.minClosing) return out;
  const avx = sa.vel.x, avy = sa.vel.y, bvx = sb.vel.x, bvy = sb.vel.y;
  const an = (avx * nx + avy * ny) * (k - 1), bn = (bvx * nx + bvy * ny) * (k - 1);
  // (No return or throw between this swap and the restore below: both skaters are live GameState.)
  sa.vel.x = avx + an * nx; sa.vel.y = avy + an * ny; sb.vel.x = bvx + bn * nx; sb.vel.y = bvy + bn * ny;
  const on = onsetOf(state, defs, sa, sb, ba, bb, ma, mb, nx, ny, keepRaw, keepOnset);
  sa.vel.x = avx; sa.vel.y = avy; sb.vel.x = bvx; sb.vel.y = bvy;
  const grip = touching ? out.grip - pushLoss(out, t, true) : Math.min(1, out.grip + t / regatherSeconds(d));
  const bal = out.bal - pushLoss(out, t, false);
  const mine = isA ? keepRaw.a : keepRaw.b, his = isA ? keepRaw.b : keepRaw.a;
  const kept = contactOf(state, sa.id, sb.id);
  if (kept !== null && tick + t / DT - kept.lastTick <= KEEP_TICKS) {
    splitInto(keepRaw, on.p, kept.u, keptA, keptB);
    const x = isA ? keptA : keptB;
    out.onsetKeep = x.grip < grip && x.bal < bal ? 1 : 0;
  } else out.onsetKeep = Math.min(survives(mine.grip, null, grip, on.p, isA), survives(mine.bal, his.bal, bal, on.p, isA));
  return out;
}

/** The chance from keepThrough's pieces over `seconds`, before the clamp. */
function keepOf(k: KeepPieces, seconds: number): number {
  if (!(seconds > 0)) return 1;
  const pushed = k.grip - pushLoss(k, seconds, true) > 0 && k.bal - pushLoss(k, seconds, false) > 0 ? 1 : 0;
  return (k.onsetT <= seconds ? 1 - landsOf(k.onsetT, k.coming) * (1 - k.onsetKeep) : 1) * pushed;
}

const LANDS = TUNING.options.contact.lands;
/**
 * Fix round 2 (controller ruling): the chance a contact keepPiecesOf predicts `t` s off happens at all (the man it reads
 * keeps his velocity; in play he turns, stops or is taken off by another): logistic in t, with its own intercept when the
 * man is coming for him (finishing a check on him, or the man pressing him). TUNING.options.contact.lands, fitted by
 * scripts/fit-valuation.ts from play (the predicted contact against whether that pair touched within the horizon).
 */
export function landsOf(t: number, coming: boolean): number {
  return 1 / (1 + dexp(-((coming ? LANDS.coming : LANDS.free) + LANDS.perSecond * t)));
}

/** What the last keepRawOf / keepThrough call predicted: the contact about to land (when, by whom, coming), or null. */
export type KeepLook = { t: number; by: string; coming: boolean; lands: number; closing: number };
export function keepLookOf(state: GameState): KeepLook | null {
  const out: KeepLook = { t: 0, by: '', coming: false, lands: 0, closing: 0 };
  return keepLookInto(state, out) ? out : null;
}
/** keepLookOf into `out` (no allocation; review fix round 1): false, and `out` untouched, when it predicted none. */
export function keepLookInto(state: GameState, out: KeepLook): boolean {
  if (pieces.onsetBy < 0) return false;
  out.t = pieces.onsetT; out.by = state.skaters[pieces.onsetBy]!.id; out.coming = pieces.coming;
  out.lands = landsOf(pieces.onsetT, pieces.coming); out.closing = pieces.closing;
  return true;
}

/**
 * Task 10: the chance (clamped to [0.03, 0.97]) that carrier `s` still has the puck `seconds` from now as the contact model
 * will play it (keepPiecesOf), skating `intent` (fix round 1: each option its own; omitted, as he is now): (1) through the
 * onset predicted within `seconds`, 1 - lands * (1 - survives): survives the smaller of survives(grip) and
 * survives(balance) at the resolver's own onset, lands the chance that contact happens at all (landsOf; fix round 2);
 * (2) through the pushes he is under, his grip and his balance running down in a straight line at the rates sustain
 * takes them for as long as each lasts, kept while both stay above 0 for `seconds`. The product of the two. 0.97
 * with nobody on him or closing. Opponents are taken to keep their present velocities.
 */
export function keepThrough(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, seconds: number, intent: KeepIntent | null = null): number {
  const k = keepRawOf(state, defs, s, seconds, intent);
  return k < 0.03 ? 0.03 : k > 0.97 ? 0.97 : k;
}

/** keepThrough before its clamp (options.ts multiplies its chances by it and clamps them itself). */
export function keepRawOf(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, seconds: number, intent: KeepIntent | null = null): number {
  return keepOf(keepPiecesOf(state, defs, s, seconds, intent, pieces), seconds);
}

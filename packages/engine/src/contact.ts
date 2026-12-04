import { hasBadge } from './badges';
import { effective, winProb } from './contests/core';
import { DT } from './constants';
import { dcos, dsin } from './dmath';
import { gameEvent } from './events';
import { distToBoards } from './rink';
import type { Rng } from './rng';
import { stepBody, turnLoad, type Movement } from './skating';
import { TUNING } from './tuning';
import type { BodyState, Contact, ContactAmounts, ContactRecord, GameEvent, GameState, Landing, PlayerDef, SkaterState } from './types';
import { hypot2 } from './vec';

/**
 * The contact model (contact and flow, Task 5): two bodies newly touching exchange a real impulse along the line between
 * them. Where it lands on each man, how set he is for it and one draw scale what each takes: the knock (velocity change),
 * the turn (spin), balance and wind lost (and a carrier's grip, applied from Task 6). Nothing that follows is picked: a
 * fall is balance running out (skating.ts stepBody).
 */
const C = TUNING.contact;
/** A contact parted at most this many ticks ago is still the same contact (TUNING.contact.keepSeconds). */
const KEEP_TICKS = Math.round(C.keepSeconds / DT);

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
  const fx = dcos(s.facing), fy = dsin(s.facing);
  const cos = nx * fx + ny * fy, sin = ny * fx - nx * fy;
  return { front: Math.max(0, cos) + 0, side: Math.abs(sin) + 0, back: Math.max(0, -cos) + 0, stickSide: shoots === 'L' ? sin > 0 : sin < 0 };
}

/** The sign of the sine in a landing (+1: the other man is to his left), from its stickSide and his shot. */
const sideSign = (land: Landing, shoots: 'L' | 'R'): number => (land.stickSide === (shoots === 'L') ? 1 : -1);

/** 0..1: how set he is for it (TUNING.contact.brace); 1 when `checking`; 0 while he is down. */
export function braceOf(s: SkaterState, body: BodyState, m: Movement, land: Landing, checking: boolean): number {
  if (body.legs === 'down') return 0;
  if (checking) return 1;
  const load = turnLoad(s, m, hypot2(s.vel.x, s.vel.y));
  return land.front * C.brace.sawIt + clamp01(body.bal) * C.brace.set + (1 - load) * C.brace.edges;
}

/** His rating in a contact: the checker's when finishing a check (a Big Hitter's higher), else the stander's. */
function ratingOf(d: PlayerDef, s: SkaterState, checking: boolean): number {
  if (!checking) return effective(d, s, C.stander);
  return effective(d, s, C.checker) + (hasBadge(d, 'Big Hitter') ? TUNING.badges.bigHitterRating : 0);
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
export type RawContact = { impulse: number; landA: Landing; landB: Landing; braceA: number; braceB: number; a: ContactAmounts; b: ContactAmounts };

const zeroAmounts = (): ContactAmounts => ({ dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 });
const emptyLanding = (): Landing => ({ front: 0, side: 0, back: 0, stickSide: false });
export const emptyRaw = (): RawContact => ({ impulse: 0, landA: emptyLanding(), landB: emptyLanding(), braceA: 0, braceB: 0, a: zeroAmounts(), b: zeroAmounts() });

/**
 * What the impulse `J` does to one man (mass from `m`), pushed along (dx, dy) (the unit line away from the other man).
 * `glanceSpin`: the spin the other's sliding speed across the line gives him. `brush` (kg m/s): the impulse his edges
 * absorb with no cost to his balance, turn or grip (they take 1 - brush / J of their size, none at or below it) and the least
 * over which his wind goes (with windFrom). `down`: he is on the ice already and loses no more balance.
 */
function amountsOf(
  J: number, d: PlayerDef, m: Movement, land: Landing, brace: number, carrier: boolean, dx: number, dy: number, glanceSpin: number, brush: number, down: boolean,
  out: ContactAmounts,
): void {
  const a = d.attrs;
  // His edges hold some of it (into the ice): the braced, strong man is moved less than his mass alone says.
  const moved = J * (1 - C.hold * brace * a.strength / 100);
  const dv = Math.min(C.knockMax, moved / m.mass);
  out.dvx = dx * dv + 0; out.dvy = dy * dv + 0;
  // Turned: most on the shoulder (side and front both large), none dead centre; a hit on his left turns him to his left.
  const sin = land.side * sideSign(land, d.shoots);
  const kept = J > brush ? 1 - brush / J : 0;
  out.turn = ((J * C.lever * sin * (land.front + 0.5)) / (m.mass * C.gyration * C.gyration) + glanceSpin) * kept + 0;
  const zone = land.front * C.zone.front + land.side * C.zone.side + land.back * C.zone.back;
  const balAttr = C.balAt0 + (C.balAt100 - C.balAt0) * a.balance / 100;
  out.bal = down ? 0 : (dv / C.vRef) * zone * (1 - C.braceCut * brace) * balAttr * kept + 0;
  out.wind = (Math.max(0, J * (land.front + land.back) - Math.max(C.windFrom, brush)) / C.windScale) * (1 - (a.strength + a.fortitude) / 400) + 0;
  if (carrier) {
    const hands = C.gripAt0 + (C.gripAt100 - C.gripAt0) * a.puckHandling / 100;
    out.grip = (dv / C.gripRef) * (land.stickSide ? C.stickSide : 1) * (1 + Math.abs(out.turn) / C.spinRef) * hands * kept + 0;
  } else out.grip = 0;
}

function zeroInto(x: ContactAmounts): void { x.dvx = 0; x.dvy = 0; x.turn = 0; x.bal = 0; x.wind = 0; x.grip = 0; }

/**
 * The contact before the draw: its impulse and each man's physical amounts ((nx, ny): unit line from a to b). The
 * impulse is (1 + restitution) * closing * mA * mB / (mA + mB), equal and opposite on the two. Each man's brace absorbs
 * a brush (TUNING.contact.brush, times 0.5 + 0.5 * brace); two teammates absorb at least what they would bring at
 * mateClosing (they give way). A man who is down takes his knock and gives none (the other man's amounts are 0), and
 * loses no more balance. Pure: reads its arguments only, writes `out`.
 */
export function rawContact(
  a: PlayerDef, sa: SkaterState, ba: BodyState, ma: Movement, checkingA: boolean, carrierA: boolean,
  b: PlayerDef, sb: SkaterState, bb: BodyState, mb: Movement, checkingB: boolean, carrierB: boolean, nx: number, ny: number, out: RawContact = emptyRaw(),
): RawContact {
  const la = landingOf(sa, a.shoots, nx, ny), lb = landingOf(sb, b.shoots, -nx, -ny);
  out.landA = la; out.landB = lb;
  out.braceA = braceOf(sa, ba, ma, la, checkingA);
  out.braceB = braceOf(sb, bb, mb, lb, checkingB);
  const closing = Math.max(0, (sa.vel.x - sb.vel.x) * nx + (sa.vel.y - sb.vel.y) * ny);
  const J = (1 + C.restitution) * closing * ma.mass * mb.mass / (ma.mass + mb.mass);
  out.impulse = J + 0;
  // Glancing: the other's speed across the line rubs him round, the same way for both (the surfaces roll on each other).
  const slide = (sa.vel.x - sb.vel.x) * -ny + (sa.vel.y - sb.vel.y) * nx;
  const mates = sa.side === sb.side ? (1 + C.restitution) * C.mateClosing * ma.mass * mb.mass / (ma.mass + mb.mass) : 0;
  const brushA = Math.max(mates, C.brush * (0.5 + 0.5 * out.braceA)), brushB = Math.max(mates, C.brush * (0.5 + 0.5 * out.braceB));
  amountsOf(J, a, ma, la, out.braceA, carrierA, -nx, -ny, (-C.glance * slide) / ma.radius, brushA, ba.legs === 'down', out.a);
  amountsOf(J, b, mb, lb, out.braceB, carrierB, nx, ny, (-C.glance * slide) / mb.radius, brushB, bb.legs === 'down', out.b);
  if (ba.legs === 'down') zeroInto(out.b);
  if (bb.legs === 'down') zeroInto(out.a);
  return out;
}

/**
 * a's share of the contact's total balance, turn and wind (b takes the rest): from split.min at u = 0 up to 0.5 at
 * u = p and on to 1 - split.min at u = 1, in a straight line each side of p. Continuous and rising in u; under a half
 * (a comes off better) exactly when u < p, so with chance p.
 */
export function shareOf(p: number, u: number): number {
  const lo = C.split.min, half = 0.5 - lo;
  return u < p ? lo + half * (u / p) : 0.5 + half * ((u - p) / (1 - p));
}

/**
 * Splits the physical amounts between the two men by a's share `s`: balance and wind are pooled and split; the turn's
 * size is pooled and split, each man keeping his own sense of turn (the other's when his own is none); a carrier's grip
 * is his own times 2s (2(1 - s) for b). The velocity changes stay physical (equal and opposite impulse).
 */
function splitInto(ra: ContactAmounts, rb: ContactAmounts, s: number, a: ContactAmounts, b: ContactAmounts): void {
  a.dvx = ra.dvx; a.dvy = ra.dvy; b.dvx = rb.dvx; b.dvy = rb.dvy;
  const bal = ra.bal + rb.bal, wind = ra.wind + rb.wind, turn = Math.abs(ra.turn) + Math.abs(rb.turn);
  a.bal = s * bal + 0; b.bal = (1 - s) * bal + 0;
  a.wind = s * wind + 0; b.wind = (1 - s) * wind + 0;
  const sa = ra.turn !== 0 ? Math.sign(ra.turn) : rb.turn !== 0 ? Math.sign(rb.turn) : 1;
  const sb = rb.turn !== 0 ? Math.sign(rb.turn) : ra.turn !== 0 ? Math.sign(ra.turn) : 1;
  a.turn = sa * s * turn + 0; b.turn = sb * (1 - s) * turn + 0;
  a.grip = ra.grip * 2 * s + 0; b.grip = rb.grip * 2 * (1 - s) + 0;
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

/** `h` is finishing a check on `t`: a decided check (state.checks), or the hitter of a running hit contest on him. */
function checking(state: GameState, h: string, t: string): boolean {
  for (const k of state.checks) if (k.hitterId === h && k.targetId === t) return true;
  for (const c of state.contests) if (c.kind === 'hit' && c.roles.hitter === h && c.roles.target === t) return true;
  return false;
}

/** Applies `x` to the man: velocity, spin, balance (not below TUNING.body.balFloor), wind and the jolt (his velocity change). Grip from Task 6. */
function apply(s: SkaterState, body: BodyState, x: ContactAmounts): void {
  s.vel.x += x.dvx; s.vel.y += x.dvy;
  body.spin += x.turn;
  body.bal = Math.max(TUNING.body.balFloor, body.bal - x.bal);
  body.wind = Math.max(0, body.wind - x.wind);
  body.jolt = { x: x.dvx, y: x.dvy };
}

const raw = emptyRaw();

/**
 * A pair newly touching (sa first in state.skaters, ba and bb their bodies; (nx, ny) from a to b; `closing` m/s).
 * Finds or makes their Contact (one rng.next() when made, none when the pair parted less than keepSeconds ago), applies the
 * amounts to both men (the physical knock; balance, turn and wind split by the draw, shareOf; grip in Task 6; with a man
 * down, his physical amounts only), marks a fall, emits `contact` when it is worth drawing, and returns it. With closing
 * under minClosing: the Contact is made (with its draw) and no amounts are applied.
 */
export function resolveOnset(ctx: ContactCtx, sa: SkaterState, sb: SkaterState, ba: BodyState, bb: BodyState, ma: Movement, mb: Movement, nx: number, ny: number, closing: number): Contact {
  const state = ctx.state;
  const da = ctx.defs.get(sa.id)!, db = ctx.defs.get(sb.id)!;
  const downA = ba.legs === 'down', downB = bb.legs === 'down';
  const checkA = !downA && checking(state, sa.id, sb.id), checkB = !downB && checking(state, sb.id, sa.id);
  rawContact(da, sa, ba, ma, checkA, state.carrierId === sa.id, db, sb, bb, mb, checkB, state.carrierId === sb.id, nx, ny, raw);
  const ca = Math.max(0, sa.vel.x * nx + sa.vel.y * ny), cb = Math.max(0, -(sb.vel.x * nx + sb.vel.y * ny));
  const p = contactChance(da, sa, ba, raw.braceA, checkA, ma, ca, db, sb, bb, raw.braceB, checkB, mb, cb, state.teamJump[sa.side] - state.teamJump[sb.side]);

  let c = contactOf(state, sa.id, sb.id);
  if (c !== null && state.tick - c.lastTick > KEEP_TICKS) { state.contacts.splice(state.contacts.indexOf(c), 1); c = null; }
  if (c === null) {
    c = {
      a: sa.id, b: sb.id, driver: null, check: false, n: { x: 0, y: 0 }, point: { x: 0, y: 0 }, closing: 0, impulse: 0, boards: 0, margin: 0,
      landA: emptyLanding(), landB: emptyLanding(), amountsA: zeroAmounts(), amountsB: zeroAmounts(), fellA: false, fellB: false, puckLoose: false,
      sinceTick: state.tick, lastTick: state.tick, u: ctx.rng.next(), p: 0.5, push: 0,
    };
    state.contacts.push(c);
  }
  c.lastTick = state.tick;
  c.p = p;
  c.margin = p - c.u + 0;
  c.driver = closing > 0 && ca >= C.driverShare * closing ? sa.id : closing > 0 && cb >= C.driverShare * closing ? sb.id : null;
  c.check = c.driver === sa.id ? checkA : c.driver === sb.id ? checkB : false;
  c.n.x = nx + 0; c.n.y = ny + 0;
  c.point.x = sa.pos.x + nx * ma.radius + 0; c.point.y = sa.pos.y + ny * ma.radius + 0;
  c.boards = distToBoards(c.point);
  c.closing = closing + 0;
  copyLanding(raw.landA, c.landA); copyLanding(raw.landB, c.landB);
  c.fellA = false; c.fellB = false; c.puckLoose = false;
  if (closing < C.minClosing) {
    c.impulse = 0;
    zeroInto(c.amountsA); zeroInto(c.amountsB);
    return c;
  }
  c.impulse = raw.impulse;
  if (downA || downB) { copyInto(raw.a, c.amountsA); copyInto(raw.b, c.amountsB); }
  else splitInto(raw.a, raw.b, shareOf(p, c.u), c.amountsA, c.amountsB);
  apply(sa, ba, c.amountsA);
  apply(sb, bb, c.amountsB);
  // A fall is balance running out: a man on his feet at 0 or below goes down at once (stepBody's own rule, no time passing).
  if (!downA && ba.bal <= 0) { stepBody(sa, ba, ma, 0); c.fellA = true; }
  if (!downB && bb.bal <= 0) { stepBody(sb, bb, mb, 0); c.fellB = true; }
  if (c.fellA || c.fellB || c.puckLoose || worthMarking(c.amountsA) || worthMarking(c.amountsB)) {
    const by = c.driver === sb.id ? sb : sa, other = by === sa ? sb : sa;
    ctx.out.push(gameEvent(state, { type: 'contact', side: by.side, playerId: by.id, otherId: other.id, pos: c.point, detail: recordOf(c) }));
  }
  return c;
}

function copyLanding(from: Landing, to: Landing): void { to.front = from.front; to.side = from.side; to.back = from.back; to.stickSide = from.stickSide; }

/** The contact as an event carries it: a copy that shares nothing with the state. */
function recordOf(c: Contact): ContactRecord {
  return {
    a: c.a, b: c.b, driver: c.driver, check: c.check, n: { x: c.n.x, y: c.n.y }, point: { x: c.point.x, y: c.point.y },
    closing: c.closing, impulse: c.impulse, boards: c.boards, margin: c.margin,
    landA: { ...c.landA }, landB: { ...c.landB }, amountsA: { ...c.amountsA }, amountsB: { ...c.amountsB },
    fellA: c.fellA, fellB: c.fellB, puckLoose: c.puckLoose,
  };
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

import { DT } from './constants';
import { contactOf as contactOf_, hitFoulSource, skaterIndex as skaterIndex_ } from './contact';
import { drawScale, foulChance, foulCtxOf } from './penalties';
import { distToBoards } from './rink';
import { isFree as isFree_, onCooldown as onCooldown_, setCooldown as setCooldown_ } from './contests/core';
import type { Rng } from './rng';
import { TUNING as TUNING_ } from './tuning';
import type { Check, GameState, PlayerDef, SkaterState } from './types';
import { hypot2 as hypot2_ } from './vec';

// (Task 13 perf: imports read through local bindings, as game.ts does: an imported binding is a getter call.)
const contactOf = contactOf_;
const skaterIndex = skaterIndex_;
const isFree = isFree_;
const onCooldown = onCooldown_;
const setCooldown = setCooldown_;
const TUNING = TUNING_;
const hypot2 = hypot2_;

/**
 * Finishing a check (contact and flow, Task 8). A hit is a skater's decision to finish a check on a man with the puck (or
 * just rid of it), and the contact that follows: having decided, he drives through the man, braced; what it does to the
 * two of them is the contact model's (contact.ts resolveOnset, where the check ends). Nothing here is drawn but the decision.
 */
const T = TUNING.check;
/** The cooldown kind (state.contestCooldowns) of the decision: once per T.decideSeconds. */
const KIND = 'hit';
const WINDOW_TICKS = Math.round(T.releaseWindowSeconds / DT);

/** Chance a skater goes for a hit when one is on: tendencies.hit * aggression / 100, within [0.03, 0.97]. */
export function hitAttemptChance(d: PlayerDef): number {
  return Math.max(0.03, Math.min(0.97, (d.tendencies.hit * d.attrs.aggression) / 100));
}

/**
 * Penalties round, Task 4: the factor on the hit decision for the foul it risks (penalties.ts drawScale): the source and
 * its weight as the hit would be read if it landed now (contact.ts hitFoulSource with his distance to the boards for the
 * contact's: late on a man who let the puck go more than LATE_FROM of the release window ago, as the hit on him would be
 * read; else near the boards facing them; else high), its foulChance for `h`, times the cost of a penalty and the weight
 * of the moment.
 */
function hitFoulScale(state: GameState, defs: Map<string, PlayerDef>, d: PlayerDef, h: SkaterState, t: SkaterState): number {
  const f = hitFoulSource(state, defs, h, t, distToBoards(t.pos));
  return drawScale(state, h.side, foulChance(f.source, d, foulCtxOf(state, h, f.beaten)));
}

/** The check `id` is finishing, or null. */
export function checkOf(state: GameState, id: string): Check | null {
  for (const k of state.checks) if (k.hitterId === id) return k;
  return null;
}

/** `t` has the puck, or let it go within T.releaseWindowSeconds. */
function isHittable(state: GameState, t: SkaterState): boolean {
  if (state.carrierId === t.id) return true;
  const r = state.lastRelease;
  return r !== null && r.id === t.id && state.tick - r.tick <= WINDOW_TICKS;
}

/** Speed (m/s) at which `h` closes on `t` along the line between them (negative when parting). */
function closingSpeed(h: SkaterState, t: SkaterState): number {
  const dx = t.pos.x - h.pos.x, dy = t.pos.y - h.pos.y;
  const d = hypot2(dx, dy);
  if (d === 0) return 0;
  return ((h.vel.x - t.vel.x) * dx + (h.vel.y - t.vel.y) * dy) / d;
}

/** A contest is steering `s` (he is in one and not free in it). */
function steered(state: GameState, s: SkaterState): boolean {
  if (s.contestId === null) return false;
  for (const c of state.contests) if (c.id === s.contestId) return !c.freeIds.includes(s.id);
  return false;
}

/** Skater `id` (null: none), through the skaters' index cache (contact.ts skaterIndex). */
function skaterOf(state: GameState, id: string): SkaterState | null {
  const i = skaterIndex(state, id);
  return i < 0 ? null : state.skaters[i]!;
}

/** `s`'s body is on the ice (not down). */
function onFeet(state: GameState, s: SkaterState): boolean {
  return s.downT === 0 && state.bodies[skaterIndex(state, s.id)]!.legs !== 'down';
}

/** The check is over: contact made, the target no longer hittable, down or off the ice, the hitter down, off or no longer closing, or a contest steers either. */
function over(state: GameState, k: Check, h: SkaterState | null, t: SkaterState | null): boolean {
  if (h === null || t === null || !h.onIce || !t.onIce || h.leaving) return true;
  if (!onFeet(state, h) || !onFeet(state, t) || !isHittable(state, t)) return true;
  if (steered(state, h) || steered(state, t)) return true;
  const c = state.contacts.length > 0 ? contactOf(state, k.hitterId, k.targetId) : null;
  if (c !== null && c.lastTick >= state.tick - 1) return true;
  return closingSpeed(h, t) <= 0;
}

/** The hitter drives through the target at full effort, facing him: he aims T.through m beyond the man. */
function steerHitter(h: SkaterState, t: SkaterState): void {
  const dx = t.pos.x - h.pos.x, dy = t.pos.y - h.pos.y;
  const d = hypot2(dx, dy) || 1;
  h.target.x = t.pos.x + t.vel.x * 0.1 + (dx / d) * T.through;
  h.target.y = t.pos.y + t.vel.y * 0.1 + (dy / d) * T.through;
  if (h.faceTarget) { h.faceTarget.x = t.pos.x; h.faceTarget.y = t.pos.y; } else h.faceTarget = { x: t.pos.x, y: t.pos.y };
  h.speedCap = 1;
}

/** `t` is an opponent `h` could finish a check on now: free, on his feet, hittable, within T.triggerRange and closed on faster than T.minClosing, and nobody else's target. */
function inReach(state: GameState, h: SkaterState, t: SkaterState | null): t is SkaterState {
  // (Task 13 perf: the cheap geometric tests first; every test is pure, so the order changes nothing.)
  if (t === null || t.side === h.side) return false;
  if (hypot2(t.pos.x - h.pos.x, t.pos.y - h.pos.y) > T.triggerRange || closingSpeed(h, t) <= T.minClosing) return false;
  if (!isFree(t) || !onFeet(state, t) || !isHittable(state, t)) return false;
  for (const k of state.checks) if (k.targetId === t.id) return false;
  return true;
}

/**
 * Once per live tick after the brain: drops checks that are over (contact made, the target no longer hittable, down or off
 * the ice, the hitter no longer closing on him, either in a contest that steers him); steers each remaining hitter through
 * his man at full effort, facing him; then lets each free skater on his feet, off his cooldown, decide (one draw against
 * hitAttemptChance, at most once per decideSeconds) on a hittable opponent in reach.
 */
export function checkTick(state: GameState, defs: Map<string, PlayerDef>, rng: Rng): void {
  if (state.phase !== 'live') return;
  const ks = state.checks;
  for (let i = ks.length - 1; i >= 0; i--) {
    const k = ks[i]!;
    const h = skaterOf(state, k.hitterId), t = skaterOf(state, k.targetId);
    if (over(state, k, h, t)) { ks.splice(i, 1); continue; }
    steerHitter(h!, t!);
  }
  // Who could be hit now: the carrier, and the man who let the puck go within the window (if he is not the carrier).
  const carrier = state.carrierId === null ? null : skaterOf(state, state.carrierId);
  const r = state.lastRelease;
  const released = r !== null && r.id !== state.carrierId && state.tick - r.tick <= WINDOW_TICKS ? skaterOf(state, r.id) : null;
  if (carrier === null && released === null) return;
  for (const h of state.skaters) {
    if (!isFree(h)) continue;
    const t = inReach(state, h, carrier) ? carrier : inReach(state, h, released) ? released : null;
    if (t === null || !onFeet(state, h) || checkOf(state, h.id) !== null || onCooldown(state, h.id, KIND)) continue;
    setCooldown(state, h.id, KIND, T.decideSeconds);
    // (Penalties round, Task 4: times hitFoulScale, exactly 1 at strictness 0.)
    const d = defs.get(h.id)!;
    const p = TUNING.penalties.strictness > 0 ? hitAttemptChance(d) * hitFoulScale(state, defs, d, h, t) : hitAttemptChance(d);
    if (rng.next() >= p) continue;
    ks.push({ hitterId: h.id, targetId: t.id, sinceTick: state.tick });
    steerHitter(h, t);
  }
}

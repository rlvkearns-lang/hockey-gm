/**
 * A shot on its way (Task 7, moved out of goalie.ts): blocks, which stop the puck at the blocker, and the end of a shot
 * that does not reach the net (a miss or a post). A shot that reaches the net is goalie.ts resolveOnNet's.
 */
import { pressureOn, recordTouch as recordTouch_, reboundNow, shotRush, spreadOf, type ShotRush } from './actions';
import { DT as DT_ } from './constants';
import { gameEvent as gameEvent_ } from './events';
import { stepPuck as stepPuck_, type PuckEvent } from './puck';
import { faceShot as faceShot_, lateSave as lateSave_, resolveOnNet as resolveOnNet_ } from './goalie';
import { tryTip as tryTip_ } from './tips';
import { RINK as RINK_ } from './rink';
import type { Rng } from './rng';
import { TUNING as TUNING_ } from './tuning';
import type { GameEvent, GameState, PlayerDef, ShotType, Side, SkaterState } from './types';
import { dist as dist_, hypot2 as hypot2_, type Vec2 } from './vec';
import { datan2 as datan2_, dcos as dcos_, dexp, dsin as dsin_ } from './dmath';
import { clamp as clamp_, findSkater as findSkater_, goalieOf, other as other_, PUCK_RADIUS } from './util';
import { loadOf } from './engage-state';
import { hasBadge } from './badges';
import { bodyRadius } from './skating';
// Local bindings of the imports used in hot paths (a call through an imported binding costs more under the test runner).
const recordTouch = recordTouch_;
const stepPuck = stepPuck_;
const faceShot = faceShot_;
const lateSave = lateSave_;
const resolveOnNet = resolveOnNet_;
const tryTip = tryTip_;
const DT = DT_;
const gameEvent = gameEvent_;
const RINK = RINK_;
const TUNING = TUNING_;
const dist = dist_;
const hypot2 = hypot2_;
const datan2 = datan2_;
const dcos = dcos_;
const dsin = dsin_;
const clamp = clamp_;
const findSkater = findSkater_;
const other = other_;

const GOAL = RINK.goalLineX;
const BLOCK = TUNING.block;
/** A shot that slows below this (m/s), or is still going after this long (s), has missed. */
const MISS_SPEED = 3;
const SHOT_MAX_SECONDS = 3;

/**
 * Chance `d` blocks a shot whose path passes his body: BLOCK.base + shotBlocking * BLOCK.perPoint, plus BLOCK.perHabit *
 * (his block habit - 0.5) (how willing he is to get in front of it: a Defensive Defenceman's 0.85 about +0.07, a Sniper's
 * 0.2 -0.06), plus TUNING.badges.shotBlockerChance for a Shot Blocker (Task 12), within [0.03, 0.97].
 */
export function blockChance(d: PlayerDef): number {
  return clamp(BLOCK.base + d.attrs.shotBlocking * BLOCK.perPoint + BLOCK.perHabit * ((d.tendencies.block ?? 0.5) - 0.5)
    + (hasBadge(d, 'Shot Blocker') ? TUNING.badges.shotBlockerChance : 0), 0.03, 0.97);
}

/**
 * A shot in flight below BLOCK.maxZ: each defender whose body the puck's path this tick passes within BLOCK.path (0.55 m) of, more
 * than BLOCK.clearOfShooter from the shooter, gets one chance, `clamp(BLOCK.base + shotBlocking * BLOCK.perPoint, 0.03, 0.97)`.
 * On a block the puck is moved to the point of its path nearest him (it stops at the blocker) and leaves at BLOCK.keep of its
 * speed, turned by up to BLOCK.spread either side of straight back. A block emits `block` into `out` (at the blocker) and ends
 * the shot.
 */
export function tryBlock(state: GameState, defs: Map<string, PlayerDef>, rng: Rng, out: GameEvent[] = []): boolean {
  const shot = state.shotInFlight;
  const pk = state.puck;
  if (shot === null || shot.faced || shot.beat === true || pk.z >= BLOCK.maxZ) return false;
  const shooter = findSkater(state, shot.shooterId);
  const ax = pk.pos.x, ay = pk.pos.y, mx = pk.vel.x * DT, my = pk.vel.y * DT;
  const l2 = mx * mx + my * my;
  for (const s of state.skaters) {
    if (!s.onIce || s.leaving || s.side === shot.side || s.downT > 0 || shot.blockTried.includes(s.id)) continue;
    let u = l2 === 0 ? 0 : ((s.pos.x - ax) * mx + (s.pos.y - ay) * my) / l2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const qx = ax + mx * u, qy = ay + my * u;
    if (hypot2(s.pos.x - qx, s.pos.y - qy) > BLOCK.path) continue;
    if (shooter && dist(s.pos, shooter.pos) <= BLOCK.clearOfShooter) continue;
    shot.blockTried.push(s.id);
    if (!rng.chance(blockChance(defs.get(s.id)!))) continue;
    // It stops at him: at the point of its path nearest his body.
    pk.pos.x = qx;
    pk.pos.y = qy;
    const speed = hypot2(pk.vel.x, pk.vel.y) * rng.range(BLOCK.keep[0], BLOCK.keep[1]);
    const angle = datan2(pk.vel.y, pk.vel.x) + Math.PI + rng.range(-BLOCK.spread, BLOCK.spread);
    pk.vel.x = dcos(angle) * speed;
    pk.vel.y = dsin(angle) * speed;
    pk.z = 0;
    pk.vz = 0;
    state.shotInFlight = null;
    state.lastTouch = { id: s.id, side: s.side };
    recordTouch(state, s.id, s.side);
    out.push(gameEvent(state, { type: 'block', side: s.side, playerId: s.id, otherId: shot.shooterId, pos: pk.pos, detail: { distance: shot.fromDist, releaseTick: shot.tick } }));
    return true;
  }
  return false;
}

/** The standard normal distribution function (Abramowitz and Stegun 7.1.26: within 1.5e-7). */
function normalCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * dexp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/**
 * The chance a shot of `side` along the ice from `from`, aimed at `to` and off it there by a normal error of `sigma` (m,
 * across), is blocked in flight (penalties round, Task 3): tryBlock as it plays a shot below BLOCK.maxZ. Each standing,
 * not-leaving opponent between the two ends, more than BLOCK.clearOfShooter from `shooterPos`, gets his one try
 * (blockChance) if the shot's line passes within BLOCK.path of him: the error at his distance along the line is that
 * share of `sigma`, so that chance is a normal one round his offset from the aimed line. Against the rest, every one
 * missed it: 1 - the product of (1 - pass chance * block chance).
 */
export function laneBlockChance(state: GameState, side: Side, from: Vec2, to: Vec2, sigma: number, defs: Map<string, PlayerDef>, shooterPos: Vec2): number {
  const ax = to.x - from.x, ay = to.y - from.y, l2 = ax * ax + ay * ay;
  if (l2 === 0) return 0;
  const l = Math.sqrt(l2);
  let through = 1;
  for (const o of state.skaters) {
    if (!o.onIce || o.leaving || o.side === side || o.downT > 0) continue;
    if (dist(o.pos, shooterPos) <= BLOCK.clearOfShooter) continue;
    const u = ((o.pos.x - from.x) * ax + (o.pos.y - from.y) * ay) / l2;
    if (u <= 0 || u >= 1) continue;
    const off = ((o.pos.y - from.y) * ax - (o.pos.x - from.x) * ay) / l;
    const sd = sigma * u;
    const pass = sd < 1e-9 ? (Math.abs(off) <= BLOCK.path ? 1 : 0) : normalCdf((BLOCK.path - off) / sd) - normalCdf((-BLOCK.path - off) / sd);
    if (pass <= 0) continue;
    through *= 1 - pass * blockChance(defs.get(o.id)!);
  }
  return 1 - through;
}

/** A shot at an empty net, as shot resolution will play it (emptyNetShot). */
export type EmptyNetLook = {
  /** His spread at the net (m, actions.ts spreadOf), as executeShot reads it. */
  sigma: number;
  /** The chance the checker in stick reach gets his stick on it (blocked or deflected wide; shotRush). */
  stick: number;
  /** The chance it is on line between the posts (its spread inside the posts, less the puck's radius). */
  onNet: number;
  /** The chance a skater in the lane blocks it (laneBlockChance). */
  block: number;
  /** The chance it goes in: (1 - stick) * onNet * (1 - block). */
  chance: number;
};
const rushLook: ShotRush = { rushed: 0, checker: null, stick: 0 };

/**
 * A shot of `type` by `s` (`me`) from the puck now at the net he attacks with its goalie pulled (penalties round, Task
 * 3), as executeShot plays it: along the ice at the middle of the net, off by his spread (spreadOf, from the same
 * distance, pressure, rush, tie and rebound), the checker's stick on it with shotRush's chance (blocked, or deflected
 * wide), the skaters in its lane each with their one try (laneBlockChance), and in if it is on line between the posts:
 * with no goalie nothing else stops it (goalie.ts resolveOnNet). The valuation (options.ts) reads `chance` from here,
 * not an estimate of its own. Written into `out`.
 */
export function emptyNetShot(state: GameState, s: SkaterState, me: PlayerDef, defs: Map<string, PlayerDef>, type: ShotType, out: EmptyNetLook = { sigma: 0, stick: 0, onNet: 0, block: 0, chance: 0 }): EmptyNetLook {
  const dir = state.attackDir[s.side];
  const p = state.puck.pos;
  const netX = dir * GOAL;
  const d = hypot2(netX - p.x, p.y);
  const rush = shotRush(state, s, defs, rushLook);
  out.sigma = spreadOf(me, d, pressureOn(state, s), type, rush.rushed, loadOf(state, s.id), reboundNow(state, s.side));
  out.stick = rush.checker === null ? 0 : rush.stick;
  const h = RINK.netHalfWidth - PUCK_RADIUS;
  out.onNet = 2 * normalCdf(h / out.sigma) - 1;
  netAim.x = netX; netAim.y = 0;
  out.block = laneBlockChance(state, s.side, p, netAim, out.sigma, defs, s.pos);
  out.chance = (1 - out.stick) * out.onNet * (1 - out.block);
  return out;
}
const netAim: Vec2 = { x: 0, y: 0 };

/**
 * Ends a shot in flight that did not reach the net this tick: `post` when it hit a post of the attacked net, `miss`
 * when it went wide or over, hit the boards, turned away from the net, slowed below 3 m/s, was picked up, or is still
 * going after 3 s. Call after the puck step and pickup (an `onNet` goes to resolveOnNet instead).
 */
export function trackShot(state: GameState, puckEvents: PuckEvent[], out: GameEvent[] = [], defs?: Map<string, PlayerDef>, rng?: Rng): void {
  const shot = state.shotInFlight;
  if (shot === null) return;
  if (shot.faced) {
    // A shot past the goalie is on its way in (resolveOnNet scores it at the line); one that turns back or stops short
    // (a fallback) was saved after all.
    const pk0 = state.puck, end0 = state.attackDir[shot.side];
    if (state.carrierId !== null || pk0.vel.x * end0 <= 0 || hypot2(pk0.vel.x, pk0.vel.y) < MISS_SPEED || (state.tick - shot.tick) * DT > SHOT_MAX_SECONDS) lateSave(state, defs, out, rng);
    return;
  }
  const end = state.attackDir[shot.side];
  const pk = state.puck;
  let post = false, gone = false;
  for (const ev of puckEvents) {
    if (ev.kind === 'post' && ev.end === end) post = true;
    else if (ev.kind === 'boards' || ev.kind === 'overNet') gone = true;
  }
  if (!post) {
    gone = gone || state.carrierId !== null || pk.pos.x * end > GOAL || pk.vel.x * end <= 0
      || hypot2(pk.vel.x, pk.vel.y) < MISS_SPEED || (state.tick - shot.tick) * DT > SHOT_MAX_SECONDS;
    if (!gone) return;
  }
  state.shotInFlight = null;
  // After a tip it is the tipper's, from the shooter (Task 8). (Against an empty net, Task 3, against nobody.)
  const g = goalieOf(state, other(shot.side));
  const e = { side: shot.side, playerId: shot.tippedBy ?? shot.shooterId, otherId: g === null ? null : g.id, pos: pk.pos, detail: { distance: shot.fromDist, releaseTick: shot.tick, tippedFrom: shot.tippedBy !== null ? shot.shooterId : null } };
  out.push(post ? gameEvent(state, { type: 'post', ...e }) : gameEvent(state, { type: 'miss', ...e }));
}

const NO_PUCK_EVENTS: PuckEvent[] = [];

/**
 * The loose puck's move this tick (Task 8), in this order: a tip in front (tips.ts tryTip), a block (tryBlock), the goalie
 * facing a shot at his plane (goalie.ts faceShot), then the puck's step and, when it reaches the goal line, resolveOnNet.
 * After a tip or a save the puck has gone its way to the stick or the goalie and is not stepped again this tick (no
 * puck moves further in a tick than its speed allows). Writes the puck's position before the step into `prev` (the
 * stick, block or save point when there is one). Returns the step's puck events and whether it reached the net.
 */
const SCREEN = TUNING.goalie.screen;

/**
 * Task 13b: one tick of the goalie's sight of a shot on its way to him (state.shotInFlight, not yet faced): counted in
 * shot.sight.ticks, and in shot.sight.blocked when a skater's body, of either team (his radius plus SCREEN.pad), is across the line from
 * the goalie to the puck, more than SCREEN.near m in front of him and short of the puck (not the shooter, not the tipper).
 */
export function watchSight(state: GameState, defs: Map<string, PlayerDef>): void {
  const shot = state.shotInFlight;
  if (shot === null || shot.faced || shot.beat === true) return;
  // (An empty net, Task 3: nobody's sight to block.)
  const goalie = goalieOf(state, other(shot.side));
  if (goalie === null) return;
  const g = goalie.pos, p = state.puck.pos;
  const lx = p.x - g.x, ly = p.y - g.y, l = hypot2(lx, ly);
  const sight = shot.sight ?? (shot.sight = { ticks: 0, blocked: 0 });
  sight.ticks++;
  if (l <= SCREEN.near) return;
  const ux = lx / l, uy = ly / l;
  for (const s of state.skaters) {
    // (Task 14, Task 13b review Minor 8: his own defenders block his sight as an attacker does.)
    if (!s.onIce || s.downT > 0 || s.id === shot.shooterId || s.id === shot.tippedBy) continue;
    const dx = s.pos.x - g.x, dy = s.pos.y - g.y;
    const along = dx * ux + dy * uy;
    if (along < SCREEN.near || along > l) continue;
    const d = defs.get(s.id);
    if (Math.abs(dx * uy - dy * ux) <= (d ? bodyRadius(d.weightKg) : 0.38) + SCREEN.pad) { sight.blocked++; return; }
  }
}

export function moveLoosePuck(state: GameState, defs: Map<string, PlayerDef>, rng: Rng, out: GameEvent[], prev: Vec2): { puckEvents: PuckEvent[]; onNet: boolean } {
  const pk = state.puck;
  watchSight(state, defs);
  let moved = !tryTip(state, defs, rng, out);
  if (moved) {
    // A blocked shot stops at the blocker this tick: its path ended there (final review C(c): stepping it on a whole
    // tick at its new speed as well moved it 1.354 m in a tick at 35 m/s, a puck jump).
    if (tryBlock(state, defs, rng, out)) moved = false;
    else if (faceShot(state, defs, rng, out) && state.shotInFlight === null) moved = false;
  }
  prev.x = pk.pos.x;
  prev.y = pk.pos.y;
  if (!moved || state.phase !== 'live') return { puckEvents: NO_PUCK_EVENTS, onNet: false };
  const puckEvents = stepPuck(pk, DT);
  for (const ev of puckEvents) {
    if (ev.kind !== 'onNet') continue;
    resolveOnNet(state, ev, defs, rng, out);
    return { puckEvents, onNet: true };
  }
  return { puckEvents, onNet: false };
}

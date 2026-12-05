import { gameEvent as gameEvent_ } from './events';
import { stopPlay as stopPlay_ } from './faceoff';
import { FACEOFF_DOTS as FACEOFF_DOTS_, RINK as RINK_ } from './rink';
import { bodyRadius as bodyRadius_, movementOf as movementOf_ } from './skating';
import type { GameEvent, GameEventOf, GameState, PlayerDef, Side, SkaterState } from './types';
import { sendToBox } from './strength';
import type { Vec2 } from './vec';
import { findSkater as findSkater_, PUCK_RADIUS as PUCK_RADIUS_, SIDES as SIDES_ } from './util';
import { TUNING } from './tuning';
// Local bindings of the imports used in hot paths (a call through an imported binding costs more under the test runner).
const gameEvent = gameEvent_;
const stopPlay = stopPlay_;
const FACEOFF_DOTS = FACEOFF_DOTS_;
const RINK = RINK_;
const bodyRadius = bodyRadius_;
const movementOf = movementOf_;
const findSkater = findSkater_;
const PUCK_RADIUS = PUCK_RADIUS_;
const SIDES = SIDES_;

const BLUE = RINK.blueLineX;
const GOAL = RINK.goalLineX;
/** Attack-relative x of the end-zone faceoff dots: the line the hybrid-icing race is to. */
const DOT_LINE = Math.abs(FACEOFF_DOTS.end[0]!.x);
/** A typical skater (every attribute 70, 85 kg), used when refereeTick is given no player definitions (Task 13b: real speeds). */
const TYPICAL = { radius: 0.38, topSpeed: TUNING.skating.topSpeed.base + 70 * TUNING.skating.topSpeed.perPoint, accel: TUNING.skating.accel.base + 70 * TUNING.skating.accel.perPoint };

type Racer = { topSpeed: number; accel: number };

/** The dot of `dots` on the `end` side of centre (+1 or -1 along x) nearest to `y` across the ice. */
function dotNear(dots: Vec2[], end: 1 | -1, y: number): Vec2 {
  let best = dots[0]!, bestD = Infinity;
  for (const d of dots) {
    if (d.x * end <= 0) continue;
    const dd = Math.abs(d.y - y);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

/**
 * Seconds `s` needs to reach attack-relative x `line` (attacking toward `dir`): from where he is and his speed toward
 * it, accelerating at `m.accel` up to `m.topSpeed`. 0 if he is already there.
 */
function timeToLine(s: SkaterState, line: number, dir: 1 | -1, m: Racer): number {
  const d = line - s.pos.x * dir;
  if (d <= 0) return 0;
  const top = m.topSpeed, a = m.accel;
  const v0 = Math.max(-top, Math.min(top, s.vel.x * dir));
  const dAccel = (top * top - v0 * v0) / (2 * a);
  if (d <= dAccel) return (-v0 + Math.sqrt(v0 * v0 + 2 * a * d)) / a;
  return (top - v0) / a + (d - dAccel) / top;
}

/**
 * Offside, icing and their whistles, once per live tick after the puck has moved (prevPuckX is where it was before).
 * Does nothing unless play is live (a goal or freeze may already have stopped it this tick).
 *
 * - Offside: when the puck fully crosses a team's attacking blue line, last played by that team, with one of its
 *   skaters other than the carrier wholly in the zone (his centre past the line by more than his body radius), a
 *   delayed offside starts. That team touching the puck (having a carrier) stops play for a faceoff at the neutral
 *   dot outside that blue line nearest where the puck went in; so a puck carried in with a teammate ahead of it is
 *   whistled at once. The delayed offside is waved off when the puck fully leaves the zone or none of the team is
 *   wholly in it.
 * - Hybrid icing: a puck released from a team's own half (`state.icingWatch`) that fully crosses the far goal line
 *   untouched (a puck on net stops on the line instead) is icing when a defending skater, not the goalie, would reach
 *   the end-zone dot line no later than any of that team's skaters (men heading off for a change race for nobody);
 *   otherwise it is waved off. Faceoff at the
 *   offending team's end dot nearest the release, and that team may not change (`state.noChange`). With a delayed
 *   offside against the same team still on, the offside is called instead (it happened first).
 *
 * `defs` gives body radii and skating for the race; without it every skater is a typical one.
 */
export function refereeTick(state: GameState, prevPuckX: number, defs?: Map<string, PlayerDef>): GameEvent | null {
  if (state.phase !== 'live') return null;
  const puck = state.puck.pos;
  const carrier = findSkater(state, state.carrierId);
  const playedBy: Side | null = carrier ? carrier.side : state.lastTouch?.side ?? null;

  for (const side of SIDES) {
    const dir = state.attackDir[side];
    const prev = prevPuckX * dir, now = puck.x * dir;
    if (state.delayedOffside === null && playedBy === side && prev <= BLUE + PUCK_RADIUS && now > BLUE + PUCK_RADIUS
      && firstInZone(state, side, carrier, defs) !== null) state.delayedOffside = { side, y: puck.y };
    const watch = state.icingWatch;
    if (watch !== null && watch.side === side && prev <= GOAL + PUCK_RADIUS && now > GOAL + PUCK_RADIUS) {
      state.icingWatch = null;
      // A short-handed team may ice the puck (penalties round, Task 4): no race starts for it. Its strength is the one
      // at the clear (icingWatch), so a minor that ends while the puck is on its way changes nothing.
      if (watch.shortHanded) continue;
      const call = hybridIcing(state, side, dir, watch.fromY, defs);
      if (call) return call;
    }
  }

  const off = state.delayedOffside;
  if (off === null) return null;
  const dir = state.attackDir[off.side];
  if (carrier && carrier.side === off.side) {
    const offender = firstInZone(state, off.side, carrier, defs);
    const spot = dotNear(FACEOFF_DOTS.neutral, dir, off.y);
    const e = call(state, 'offside', off.side, carrier.id, offender?.id ?? null, spot);
    stopPlay(state, spot);
    return e;
  }
  if (puck.x * dir < BLUE - PUCK_RADIUS || firstInZone(state, off.side, null, defs) === null) state.delayedOffside = null;
  return null;
}

/**
 * The first on-ice skater of `side` other than `except` wholly inside its attacking zone (his centre past the blue
 * line by more than his body radius), or null.
 */
function firstInZone(state: GameState, side: Side, except: SkaterState | null, defs: Map<string, PlayerDef> | undefined): SkaterState | null {
  const dir = state.attackDir[side];
  for (const s of state.skaters) {
    if (!s.onIce || s.side !== side || s === except) continue;
    const r = defs ? bodyRadius(defs.get(s.id)!.weightKg) : TYPICAL.radius;
    if (s.pos.x * dir > BLUE + r) return s;
  }
  return null;
}

/**
 * The race for a puck iced by `side` (attacking toward `dir`, released at y = fromY): the icing call (the offside call
 * when a delayed offside against `side` is on), or null when one of its skaters would get to the dot line first.
 */
function hybridIcing(state: GameState, side: Side, dir: 1 | -1, fromY: number, defs: Map<string, PlayerDef> | undefined): GameEvent | null {
  const racer = (s: SkaterState): Racer => (defs ? movementOf(defs.get(s.id)!, s.energy) : TYPICAL);
  let defT = Infinity, attT = Infinity;
  let defender: string | null = null;
  for (const s of state.skaters) {
    // (Task 13b: a man heading off for a change is in no race.)
    if (!s.onIce || s.downT > 0 || s.leaving) continue;
    const t = timeToLine(s, DOT_LINE, dir, racer(s));
    if (s.side === side) attT = Math.min(attT, t);
    else if (t < defT) { defT = t; defender = s.id; }
  }
  if (defender === null || defT > attT) return null;
  // Untouched since the release, so the last touch is the releaser's.
  const shooter = state.lastTouch !== null && state.lastTouch.side === side ? state.lastTouch.id : null;
  const off = state.delayedOffside;
  if (off !== null && off.side === side) {
    // It went in offside first: the offside is the call.
    const offender = firstInZone(state, side, null, defs);
    const spot = dotNear(FACEOFF_DOTS.neutral, dir, off.y);
    const e = call(state, 'offside', side, shooter, offender?.id ?? null, spot);
    stopPlay(state, spot);
    return e;
  }
  const spot = dotNear(FACEOFF_DOTS.end, (-dir) as 1 | -1, fromY);
  const e = call(state, 'icing', side, shooter, defender, spot);
  stopPlay(state, spot);
  state.noChange = side;
  return e;
}

/** An offside or icing call against `side` (pos: the puck), with the faceoff `spot`. */
function call(state: GameState, type: 'offside' | 'icing', side: Side, playerId: string | null, otherId: string | null, spot: Vec2): GameEvent {
  const fields = { side, playerId, otherId, pos: state.puck.pos, detail: { spot: { x: spot.x, y: spot.y } } };
  return type === 'offside' ? gameEvent(state, { type: 'offside', ...fields }) : gameEvent(state, { type: 'icing', ...fields });
}

/** The dot of `dots` nearest to `p`. */
function nearestDot(dots: Vec2[], p: Vec2): Vec2 {
  let best = dots[0]!, bestD = Infinity;
  for (const d of dots) {
    const dd = (d.x - p.x) * (d.x - p.x) + (d.y - p.y) * (d.y - p.y);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

/**
 * The puck went out of play (puck.ts `outOfPlay`, `where` it went): play stops for a faceoff where the rules put it.
 * Where it was last played: where it was when last touched (state.lastPlayedAt: a release, a deflection, a save; Task
 * 13b), or else where its last toucher (a skater or a goalie) is. Put out by an attacker from the zone he
 * attacks: the neutral-zone dot outside that blue line on the side it was played. Otherwise the dot nearest where it was
 * last played: in an end zone that zone's dot, in the neutral zone a neutral-zone dot (never the centre dot).
 *
 * Delay of game (penalties round, Task 4): over the glass, last played by a skater from his own defensive zone and
 * untouched on the way (the last touch and where it was played are still his), it is always called: the foul is
 * recorded in `state.foul` (source `delayOfGame`, no victim) for callFoul, which the caller runs next. Not at strictness
 * 0 (the referee calls nothing), and never on a goalie (none is penalised in this round).
 */
export function puckOutOfPlay(state: GameState, where: 'glass' | 'netting' | 'bench'): GameEventOf<'outOfPlay'> {
  const t = state.lastTouch;
  let at: Vec2 = state.puck.pos;
  if (state.lastPlayedAt !== null) at = state.lastPlayedAt;
  else if (t !== null) {
    const s = findSkater(state, t.id);
    if (s) at = s.pos;
    else for (const side of SIDES) if (state.goalies[side].id === t.id) at = state.goalies[side].pos;
  }
  let spot: Vec2;
  const zoneEnd = at.x > BLUE ? 1 : at.x < -BLUE ? -1 : 0;
  if (t !== null && zoneEnd !== 0 && zoneEnd === state.attackDir[t.side]) spot = dotNear(FACEOFF_DOTS.neutral, zoneEnd, at.y);
  else if (zoneEnd !== 0) spot = dotNear(FACEOFF_DOTS.end, zoneEnd, at.y);
  else spot = nearestDot(FACEOFF_DOTS.neutral, at);
  if (where === 'glass' && TUNING.penalties.strictness > 0 && t !== null && state.foul === null && zoneEnd !== 0 && zoneEnd === -state.attackDir[t.side]
    && untouchedSinceRelease(state, t.id)) {
    const s = findSkater(state, t.id);
    if (s && s.onIce) {
      state.foul = { side: t.side, offender: t.id, victim: null, call: 'delayOfGame', minutes: 2, source: 'delayOfGame', pos: { x: at.x, y: at.y } };
    }
  }
  const e = gameEvent(state, {
    type: 'outOfPlay', side: t?.side ?? null, playerId: t?.id ?? null, otherId: null, pos: state.puck.pos, detail: { spot: { x: spot.x, y: spot.y }, where },
  });
  stopPlay(state, spot);
  return e;
}

/**
 * Whether the puck left `id`'s own stick (a release: actions.ts release) and nobody has touched it since: his release
 * is the last one and his touch at it is the last in the chain. A puck blocked (at the stick or off the body),
 * deflected or tipped records a touch by that man after the release, so it is never a delay of game (Task 4 fix 1).
 */
function untouchedSinceRelease(state: GameState, id: string): boolean {
  const r = state.lastRelease, k = state.touches;
  if (r === null || r.id !== id) return false;
  const n = k.ids.length;
  return n > 0 && k.ids[n - 1] === id && k.ticks[n - 1] === r.tick;
}

/**
 * The referee calls the foul seen this tick (`state.foul`, penalties.ts tryFoul or a delay of game), if any: a `penalty`
 * event, play stopped at once (if it is not already) for a faceoff at the dot in the offender's end nearest where it
 * happened, and the offender to the box (strength.ts sendToBox). Returns the event, or null with no foul.
 *
 * The one place a seen foul becomes a call: Task 5 (the delayed penalty) turns "stop now" into "pending" here.
 * A shot cut short by the whistle is the caller's to end (game.ts, as for any whistle).
 */
export function callFoul(state: GameState): GameEventOf<'penalty'> | null {
  const f = state.foul;
  if (f === null) return null;
  state.foul = null;
  const e = gameEvent(state, {
    type: 'penalty', side: f.side, playerId: f.offender, otherId: f.victim, pos: f.pos,
    detail: { offender: f.offender, victim: f.victim, call: f.call, minutes: f.minutes, source: f.source },
  });
  const spot = dotNear(FACEOFF_DOTS.end, (-state.attackDir[f.side]) as 1 | -1, f.pos.y);
  if (state.phase === 'live') stopPlay(state, spot);
  else state.faceoffSpot = { x: spot.x, y: spot.y };
  sendToBox(state, f.side, f.offender, f.call, f.minutes);
  return e;
}

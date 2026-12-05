import { blockPickup } from '../actions';
import { bladePos } from '../blade';
import { DT } from '../constants';
import { distToBoards, inNetFrame } from '../rink';
import { movementOf, wrapAngle, type Movement } from '../skating';
import { isTiedUp, steeredByContest } from '../team-play';
import { TUNING } from '../tuning';
import type { ContestOutcome, ContestStateOf, GameState, PlayerDef, SkaterState } from '../types';
import { dist, hypot2, type Vec2 } from '../vec';
import { PUCK_RADIUS } from '../util';
import {
  contestRating, enterStage, isFree, onCooldown, puckHeldByContest, setCooldown, skaterById, STAGE_EPS, winProb,
  type Contest, type ContestCtx, type ContestResult,
} from './core';
import { datan2, dcos, dsin } from '../dmath';
import { loadOf } from '../engage-state';

const KIND = 'looseRace';
const T = TUNING.looseRace;
/** A man this close (m) to the puck has reached it (the pickup radius). */
const REACH = 0.9;
/** `resolve` shows the outcome this long (s); a race not reached within RACE_MAX_SECONDS is off. */
const RESOLVE_SECONDS = 0.1;
const RACE_MAX_SECONDS = 2;
/** After the draw the winner has this long (s) to get his blade to the puck (canTake) and pick it up, or the race is off. */
const PICKUP_MAX_SECONDS = 1;
/**
 * In his feet (m from his centre), and the most a kick up to his blade moves it (m): as game.ts tryPickup, less 0.1 m
 * (Task 9): the race is taken before he moves on the tick, and his stride and turn carry the blade on a little before
 * the puck reaches it (two kicks in eight games went 1.21 m).
 */
const IN_FEET = 0.45;
const MAX_KICK = 1.0; // Task 14: as game.ts MAX_KICK (margin under the 1.2 m no-teleport bar; was 1.1)
/** The loser yields: he is steered this far (m) to his side of the winner's line to the puck. */
const YIELD_OFFSET = 1.5;
/** A bounce leaves the puck at this speed (m/s), any direction. */
const BOUNCE_SPEED: [number, number] = [1, 3];
/** Racers lead a moving puck by at most this long (s). */
const MAX_LEAD_SECONDS = 1;
/** Parity floor of each man's chance in a race. */
const MIN_RACE_CHANCE = 0.03;

/**
 * Seconds `s` (skating `m`) needs to get within REACH of `p`: the turn from his facing toward it (at `m.turnRate`),
 * then straight there from his speed toward it, accelerating at `m.accel` up to `m.topSpeed`. 0 if he is already there.
 */
export function timeToReach(s: SkaterState, m: Movement, p: Vec2): number {
  const dx = p.x - s.pos.x, dy = p.y - s.pos.y;
  const l = hypot2(dx, dy);
  const d = l - REACH;
  if (d <= 0) return 0;
  const turn = Math.abs(wrapAngle(datan2(dy, dx) - s.facing)) / m.turnRate;
  const top = m.topSpeed, a = m.accel;
  const v0 = Math.max(-top, Math.min(top, (s.vel.x * dx + s.vel.y * dy) / l));
  const dAccel = (top * top - v0 * v0) / (2 * a);
  if (d <= dAccel) return turn + (-v0 + Math.sqrt(v0 * v0 + 2 * a * d)) / a;
  return turn + (top - v0) / a + (d - dAccel) / top;
}

/** Each player's Movement, rebuilt only when his legs change (energy matters to it only below 0.5). */
let moves = new WeakMap<PlayerDef, { legs: number; m: Movement }>();
/** Forgets every def's race Movement (clearPlayerCaches, index.ts). */
export function clearRaceMoves(): void { moves = new WeakMap(); }

function etaOf(ctx: ContestCtx, s: SkaterState): number {
  const d = ctx.defs.get(s.id)!;
  const legs = s.energy >= 0.5 ? 1 : s.energy;
  let e = moves.get(d);
  if (e === undefined || e.legs !== legs) { e = { legs, m: movementOf(d, legs) }; moves.set(d, e); }
  return timeToReach(s, e.m, ctx.state.puck.pos);
}

/** The puck is loose and raceable: nobody has it, no pass or shot on its way, flat, slow enough, clear of the boards. */
function raceable(state: GameState): boolean {
  const p = state.puck;
  return state.carrierId === null && state.pendingPass === null && state.shotInFlight === null && p.z <= 0.3
    && hypot2(p.vel.x, p.vel.y) < T.maxPuckSpeed && distToBoards(p.pos) > T.boardsClear && !puckHeldByContest(state);
}

const RACEABLE = 'looseRace.raceable';

/** raceable, worked out once per round of triggers (`ctx.memo`). */
function raceableNow(ctx: ContestCtx): boolean {
  const m = ctx.memo.get(RACEABLE) as boolean | undefined;
  if (m !== undefined) return m;
  const ok = raceable(ctx.state);
  ctx.memo.set(RACEABLE, ok);
  return ok;
}

/** A skater busy in a contest that steers him is counted this much (s) later to the puck. */
const BUSY_SECONDS = 0.3;

/**
 * When `s` could have the puck (s from now), or Infinity if he cannot take it at all (off, heading off, his stick tied
 * up): his time to reach it, but no earlier than his pickup block or knock-down ends, and later while a contest
 * steers him.
 */
function takeTime(ctx: ContestCtx, s: SkaterState): number {
  const state = ctx.state;
  if (!s.onIce || s.leaving || isTiedUp(state, s.id)) return Infinity;
  let t = etaOf(ctx, s);
  const b = state.pickupBlock;
  if (b !== null && state.tick < b.untilTick && b.ids.includes(s.id)) t = Math.max(t, (b.untilTick - state.tick) * DT);
  if (s.downT > 0) t = Math.max(t, s.downT);
  if (steeredByContest(state, s)) t += BUSY_SECONDS;
  return t;
}

/** `s` can race now: in no other contest, not tied up, and has not just raced. */
const eligible = (state: GameState, s: SkaterState): boolean => isFree(s) && !isTiedUp(state, s.id) && !onCooldown(state, s.id, KIND);

type FirstMen = [{ id: string | null; eta: number }, { id: string | null; eta: number }];
const FIRST_MEN = 'looseRace.firstMen';

/**
 * Each side's first man to the puck (by takeTime) right now: [home, away]. Worked out once per round of triggers and
 * kept in `ctx.memo`, which is emptied whenever a contest starts, so it always reflects who is free at that moment.
 */
function firstMen(ctx: ContestCtx): FirstMen {
  const memo = ctx.memo.get(FIRST_MEN) as FirstMen | undefined;
  if (memo !== undefined) return memo;
  const out: FirstMen = [{ id: null, eta: Infinity }, { id: null, eta: Infinity }];
  for (const s of ctx.state.skaters) {
    if (!s.onIce) continue;
    const t = takeTime(ctx, s);
    const f = out[s.side === 'home' ? 0 : 1];
    if (t < f.eta) { f.eta = t; f.id = s.id; }
  }
  ctx.memo.set(FIRST_MEN, out);
  return out;
}

/**
 * Loose-puck race. Participants: one man of each team, both steered at the puck. `race` until one is within reach of
 * it (`leader`: the one who would get there first), then `resolve` (0.1 s; `leader`: the winner, null for a bounce).
 * The draw: winProb of the arrival-time difference times 130 per second, plus compete .4, agility .3,
 * balance .3, plus 10 for the man who just won the net-front battle. The winner skates to the puck (the loser yields,
 * steered aside) and takes it once he is within REACH of it, at least RESOLVE_SECONDS after the draw; if he is not
 * there within PICKUP_MAX_SECONDS the race is off. With chance 0.16 (twice T.bounceBand; see raceChances) it is a
 * bounce that stays loose. Someone else getting to it, a pass, or (before the draw) the puck speeding up or reaching
 * the boards ends it with no result.
 */
export const looseRaceContest: Contest<'looseRace'> = {
  kind: KIND,

  gate: (ctx) => raceableNow(ctx),

  trigger(ctx, s) {
    const state = ctx.state;
    if (!raceableNow(ctx) || !eligible(state, s)) return null;
    const first = firstMen(ctx);
    const mine = first[s.side === 'home' ? 0 : 1], theirs = first[s.side === 'home' ? 1 : 0];
    if (mine.id !== s.id || theirs.id === null) return null;
    if (Math.max(mine.eta, theirs.eta) > T.raceHorizon || Math.abs(mine.eta - theirs.eta) > T.raceWindow) return null;
    const o = skaterById(state, theirs.id);
    return eligible(state, o) ? [s.id, o.id] : null;
  },

  start(ctx, participants) {
    const state = ctx.state;
    const c: ContestStateOf<'looseRace'> = {
      id: -1, kind: KIND, stage: 'race', stageT: 0, participants: participants.slice(), leader: null,
      spot: { x: state.puck.pos.x, y: state.puck.pos.y }, freeIds: [], roles: { a: participants[0]!, b: participants[1]! },
      data: { outcome: 'undecided', gap: 0 },
    };
    steer(c, ctx);
    return c;
  },

  update(c, ctx) {
    const state = ctx.state;
    const a = skaterById(state, c.roles.a), b = skaterById(state, c.roles.b);
    const p = state.puck;
    c.spot.x = p.pos.x;
    c.spot.y = p.pos.y;
    // Someone else got there, or a board battle has the puck in its feet.
    if (state.carrierId !== null || state.pendingPass !== null || puckHeldByContest(state)) return end(c, ctx, null, 'off');
    if (c.stage === 'race') {
      if (!raceable(state) || c.stageT >= RACE_MAX_SECONDS - STAGE_EPS) return end(c, ctx, null, 'off');
      const ta = etaOf(ctx, a), tb = etaOf(ctx, b);
      c.leader = ta <= tb ? a.id : b.id;
      if (dist(a.pos, p.pos) <= REACH || dist(b.pos, p.pos) <= REACH) {
        decide(c, ctx, a, b, ta, tb);
        enterStage(c, 'resolve');
      }
      steer(c, ctx);
      return null;
    }
    steer(c, ctx);
    const o = c.data.outcome;
    if (o === 'a' || o === 'b') {
      // The winner skates to the puck and picks it up there; if he does not get there in time, the race is off.
      const w = o === 'a' ? a : b;
      if (c.stageT >= RESOLVE_SECONDS - STAGE_EPS && canTake(ctx, w, p.pos)) {
        for (const id of c.participants) setCooldown(state, id, KIND, T.cooldownSeconds);
        return { winnerId: w.id, puck: 'toWinner', outcome: 'won' };
      }
      if (c.stageT >= PICKUP_MAX_SECONDS - STAGE_EPS) return end(c, ctx, null, 'off');
      return null;
    }
    if (c.stageT < RESOLVE_SECONDS - STAGE_EPS) return null;
    // A bounce: off both sticks, it stays loose.
    const ang = ctx.rng.range(-Math.PI, Math.PI), v = ctx.rng.range(BOUNCE_SPEED[0], BOUNCE_SPEED[1]);
    p.vel.x = dcos(ang) * v;
    p.vel.y = dsin(ang) * v;
    blockPickup(state, c.participants.slice());
    return end(c, ctx, null, 'bounce');
  },
};

const bladeScratch: Vec2 = { x: 0, y: 0 };
/**
 * Whether the winner `w` can take the puck at `p` (Task 6, as game.ts tryPickup): his blade within
 * TUNING.blade.pickupReach of it, or it in his feet (centre within IN_FEET) with the blade within MAX_KICK of it; never a
 * puck or a blade inside a net frame.
 */
function canTake(ctx: ContestCtx, w: SkaterState, p: Vec2): boolean {
  // (Task 14b: as tryPickup, not a puck inside a net frame, nor with his blade inside one: taken there, the puck was put
  // on his blade outside the frame, a 1.56 m jump in the calibration set.)
  if (inNetFrame(p, PUCK_RADIUS)) return false;
  const b = bladePos(w.pos, w.facing, ctx.defs.get(w.id)!.shoots, bladeScratch);
  if (inNetFrame(b, PUCK_RADIUS)) return false;
  const db = dist(b, p);
  // A tied-up man (Task 10), or one pushed on (Task 7), reaches less far: times 1 - TUNING.engage.limits.reach * his load (loadOf).
  return db <= TUNING.blade.pickupReach * (1 - TUNING.engage.limits.reach * loadOf(ctx.state, w.id)) || (dist(w.pos, p) <= IN_FEET && db <= MAX_KICK);
}

function end(c: ContestStateOf<'looseRace'>, ctx: ContestCtx, winnerId: string | null, outcome: ContestOutcome): ContestResult {
  for (const id of c.participants) setCooldown(ctx.state, id, KIND, T.cooldownSeconds);
  return { winnerId, puck: 'unchanged', outcome };
}

/**
 * Chances of a race's outcomes when the first man (a) has `edge` rating points over the other (b), from w = winProb:
 * each man loses T.bounceBand of his chance to a bounce off both sticks (nobody gets it), but never so much that his
 * chance falls below 0.03 (the band narrows for a big underdog). Never certain, never below 0.03.
 */
export function raceChances(edge: number): { a: number; b: number; bounce: number } {
  const w = winProb(edge);
  const band = Math.min(T.bounceBand, Math.min(w, 1 - w) - MIN_RACE_CHANCE);
  return { a: w - band, b: 1 - w - band, bounce: 2 * band };
}

/** The draw when the first man reaches the puck; `ta`, `tb` are each man's time to it now. */
function decide(c: ContestStateOf<'looseRace'>, ctx: ContestCtx, a: SkaterState, b: SkaterState, ta: number, tb: number): void {
  const state = ctx.state;
  const rb = state.reboundEdge !== null && state.tick < state.reboundEdge.untilTick ? state.reboundEdge.id : null;
  const edge = (tb - ta) * T.edgePerSecond + contestRating(ctx, c, a.id, T.race) - contestRating(ctx, c, b.id, T.race)
    + (rb === a.id ? T.reboundEdge : 0) - (rb === b.id ? T.reboundEdge : 0);
  const u = ctx.rng.next();
  c.data.gap = tb - ta;
  const p = raceChances(edge);
  c.data.outcome = u < p.bounce ? 'bounce' : u < p.bounce + p.a ? 'a' : 'b';
  c.leader = c.data.outcome === 'a' ? a.id : c.data.outcome === 'b' ? b.id : null;
}

/**
 * Both skate flat out to where the puck will be. Once a winner is drawn, the loser yields: he is steered YIELD_OFFSET
 * m to his own side of the winner's line to the puck, level with where he is along it.
 */
function steer(c: ContestStateOf<'looseRace'>, ctx: ContestCtx): void {
  const state = ctx.state;
  const p = state.puck;
  const o = c.data.outcome;
  const winnerId = o === 'a' ? c.roles.a : o === 'b' ? c.roles.b : null;
  const w = winnerId === null ? null : skaterById(state, winnerId);
  for (const id of c.participants) {
    const s = skaterById(state, id);
    s.faceTarget = null;
    s.speedCap = 1;
    if (w !== null && s !== w) { yieldTo(s, w, p.pos); continue; }
    const t = Math.min(MAX_LEAD_SECONDS, dist(s.pos, p.pos) / 8);
    s.target.x = p.pos.x + p.vel.x * t;
    s.target.y = p.pos.y + p.vel.y * t;
  }
}

/** Steers `s` out of the way of `w` going to `puck`: YIELD_OFFSET m to his side of that line, level with him along it. */
function yieldTo(s: SkaterState, w: SkaterState, puck: Vec2): void {
  const lx = puck.x - w.pos.x, ly = puck.y - w.pos.y;
  const l = hypot2(lx, ly);
  const ux = l > 1e-9 ? lx / l : 1, uy = l > 1e-9 ? ly / l : 0;
  const along = Math.max(0, Math.min(l, (s.pos.x - w.pos.x) * ux + (s.pos.y - w.pos.y) * uy));
  const fx = w.pos.x + ux * along, fy = w.pos.y + uy * along;
  // His side of the line (to the winner's left when he is on it).
  const side = (s.pos.x - fx) * -uy + (s.pos.y - fy) * ux >= 0 ? 1 : -1;
  s.target.x = fx - uy * side * YIELD_OFFSET;
  s.target.y = fy + ux * side * YIELD_OFFSET;
}

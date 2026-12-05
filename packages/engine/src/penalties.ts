/**
 * Penalties out of real actions (penalties round, Task 4; design section 4). A penalty is never a dice roll on a timer:
 * it is a second outcome of an action the engine already resolves. Where the action resolves, its code calls tryFoul
 * with the action's PenaltySource; one draw against foulChance decides it, and a foul is recorded in `state.foul` for the
 * referee (referee.ts callFoul), who calls it later in the same tick. The valuation reads the same foulChance (foulCost,
 * drawScale): a check, hit, pin or hard clear that carries the risk is worth that much less.
 *
 * Nothing is drawn while TUNING.penalties.strictness is 0 (the referee calls nothing): the random stream is then exactly
 * what it was before penalties existed.
 *
 * Where each source hangs (the engine has no separate stick-lift action: it hangs on the board battle's dig, the stick
 * part of a battle):
 * - pokeBeaten: a poke check resolved `beaten` (he lunged and missed), how far behind the carrier he reached from in it;
 * - pokeBehind: a poke check that did not take the puck clean, reached from beside or behind the carrier;
 * - stickLift: the loser of a board battle's dig, the more so if he was pinned;
 * - hitBoards: a hit within BOARDS_WITHIN of the boards landing on the man's back (he faces them);
 * - hitLate: a hit on a man who no longer has the puck, more than half the release window after he let it go;
 * - hitHigh: any other hit, the more so the taller the hitter is than the man he hits;
 * - pin: the man who pins the other in a board battle;
 * - netFront: the defender in a net-front round, the more so if he lost it.
 * A goalie is never an offender or a victim (only skaters call tryFoul), and nothing is drawn during a stoppage.
 */
import { PERIODS } from './constants';
import { RINK } from './rink';
import type { Rng } from './rng';
import { TUNING } from './tuning';
import type { GameState, PenaltyCall, PenaltySource, PlayerDef, Side, SkaterState } from './types';

export type { PenaltySource } from './types';

const P = TUNING.penalties;
/** The hit sources: aggression counts in them. */
const HIT_SOURCES: readonly PenaltySource[] = ['hitBoards', 'hitLate', 'hitHigh'];
/** No term takes a chance below this share of its base. */
const MIN_FACTOR = 0.1;
/** No foul is more likely than this. */
const MAX_CHANCE = 0.9;
/** Threat near his own net: 1 at the net, 0 from OWN_NET_REACH (m) out (foulChance's poise term). */
const OWN_NET_REACH = 15;

/** What foulChance reads of the moment: the offender's energy (0 to 1), how beaten he was (0 to 1), the threat near his own net (0 to 1). */
export type FoulCtx = { energy: number; beaten: number; ownNetThreat: number };

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The chance `offender` fouls in the action `source` (TUNING.penalties): strictness * base * his discipline, his
 * aggression (hit rows), his tiredness, how beaten he was and, near his own net, his poise. Exactly 0 at strictness 0
 * or a base of 0. At most MAX_CHANCE.
 */
export function foulChance(source: PenaltySource, offender: PlayerDef, ctx: FoulCtx): number {
  if (P.strictness === 0) return 0;
  const base = P.base[source];
  if (base === 0) return 0;
  const a = offender.attrs;
  let f = P.strictness * base;
  f *= Math.max(MIN_FACTOR, 1 + (P.discipline * (50 - a.discipline)) / 50);
  if (HIT_SOURCES.includes(source)) f *= Math.max(MIN_FACTOR, 1 + (P.aggression * (a.aggression - 50)) / 50);
  f *= 1 + P.tired * clamp01(1 - ctx.energy);
  f *= 1 + P.beaten * clamp01(ctx.beaten);
  f *= 1 + (P.poise * clamp01(ctx.ownNetThreat) * (100 - a.poise)) / 100;
  return Math.min(MAX_CHANCE, f);
}

/** The call a foul in `source` gets (TUNING.penalties.calls, by weight; one draw) and its minutes (a high stick is a double minor doubleMinorHighStick of the time: a second draw). */
export function callFor(source: PenaltySource, rng: Rng): { call: PenaltyCall; minutes: 2 | 4 } {
  const ws = P.calls[source];
  let total = 0;
  for (const k in ws) total += ws[k as PenaltyCall] ?? 0;
  let r = rng.next() * total;
  let call: PenaltyCall | null = null;
  for (const k in ws) {
    const w = ws[k as PenaltyCall] ?? 0;
    call = k as PenaltyCall;
    if (r < w) break;
    r -= w;
  }
  if (call === null) throw new Error(`no calls for ${source}`);
  const minutes = call === 'highSticking' && rng.chance(P.doubleMinorHighStick) ? 4 : 2;
  return { call, minutes };
}

/** The threat near `s`'s own net (0 to 1): 1 at its centre, falling to 0 at OWN_NET_REACH. */
export function ownNetThreat(state: GameState, s: SkaterState): number {
  const nx = -state.attackDir[s.side] * RINK.goalLineX;
  const d = Math.sqrt((s.pos.x - nx) * (s.pos.x - nx) + s.pos.y * s.pos.y);
  return clamp01(1 - d / OWN_NET_REACH);
}

/** The FoulCtx of `s` now, with `beaten`. */
export function foulCtxOf(state: GameState, s: SkaterState, beaten: number): FoulCtx {
  return { energy: s.energy, beaten, ownNetThreat: ownNetThreat(state, s) };
}

/**
 * Skater `offenderIdx` (index into state.skaters) may foul skater `victimIdx` in the action `source`: one draw against
 * foulChance (his FoulCtx now, with `beaten`), and on a foul a second for the call (callFor), recorded in `state.foul`
 * for the referee (referee.ts callFoul). Returns whether he fouled. Nothing is drawn at strictness 0, during a stoppage,
 * with a foul already seen this tick, with either man off the ice, or between teammates.
 *
 * (The random stream is the game's: `rng` is the one the action itself draws from. Task 5, the delayed call, changes what
 * the referee does with the recorded foul, in callFoul; this function stays as it is.)
 */
export function tryFoul(state: GameState, defs: Map<string, PlayerDef>, rng: Rng, source: PenaltySource, offenderIdx: number, victimIdx: number, beaten = 0): boolean {
  if (P.strictness === 0 || state.phase !== 'live' || state.foul !== null) return false;
  const off = state.skaters[offenderIdx], vic = state.skaters[victimIdx];
  if (off === undefined || vic === undefined || !off.onIce || !vic.onIce || off.side === vic.side) return false;
  const chance = foulChance(source, defs.get(off.id)!, foulCtxOf(state, off, beaten));
  if (chance <= 0 || rng.next() >= chance) return false;
  const { call, minutes } = callFor(source, rng);
  state.foul = { side: off.side, offender: off.id, victim: vic.id, call, minutes, source, pos: { x: off.pos.x, y: off.pos.y } };
  return true;
}

/**
 * The weight of a penalty to `side` now: TUNING.penalties.lateClose in the third period (or later) with the score close
 * (as team-play.ts scoreMargin reads it, TUNING.scoreEffects), else 1. A penalty hurts most when the game is close and late.
 */
export function foulWeight(state: GameState, side: Side): number {
  if (state.period < PERIODS) return 1;
  const lead = state.score[side] - state.score[side === 'home' ? 'away' : 'home'];
  return Math.abs(lead) < TUNING.scoreEffects.lateLead ? P.lateClose : 1;
}

/** What risking a foul of `chance` costs `side` now (value units, goals): chance * TUNING.penalties.cost * foulWeight. */
export function foulCost(state: GameState, side: Side, chance: number): number {
  return chance === 0 ? 0 : chance * P.cost * foulWeight(state, side);
}

/**
 * The factor on a draw by tendency (a hit attempt, a poke attempt, a pin) that risks a foul of `chance`: 1 - foulCost,
 * at least 0. Exactly 1 when `chance` is 0 (always at strictness 0). The cost is in goals, so a draw is cut by the goals
 * the penalty it risks would cost: everyone tries a little less when a penalty would hurt most.
 */
export function drawScale(state: GameState, side: Side, chance: number): number {
  if (chance === 0) return 1;
  return Math.max(0, 1 - foulCost(state, side, chance));
}

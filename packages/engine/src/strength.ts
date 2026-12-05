/**
 * Strength and the penalty box (penalties round, Task 2; design sections 6 and 7).
 *
 * A penalised skater stays in `state.skaters` (the array never changes shape) with `onIce = false` and an entry in
 * `state.box[side]`. Strength is derived from the box, never stored: a side has five skaters less one for each penalty
 * running against it, and at most two run at once, so a side is never below three; a third waits its turn
 * (`startsAt: null`) while a substitute plays.
 *
 * The box clock is live game seconds counted from the opening faceoff (`liveSeconds`): it stops with the whistle and
 * carries over the end of a period.
 *
 * These are the regulation rules only. Task 8 (regular-season overtime) changes one thing: a penalty there adds a man
 * to the other side instead of taking one off the offender's; that rule belongs in `skatersOf` and `sendToBox`, where
 * the regulation counts are worked out (see REGULATION_SKATERS and MAX_RUNNING).
 */
import { indexOf } from './commit';
import { PERIOD_SECONDS } from './constants';
import { onHisFeet } from './skating';
import { TUNING } from './tuning';
import type { BoxEntry, GameState, PenaltyCall, Side } from './types';
import { other } from './util';
import type { Vec2 } from './vec';

/** Skaters a side has with nobody in the box (regulation; the pulled goalie, Task 3, and overtime, Task 8, change it). */
const REGULATION_SKATERS = 5;
/** Penalties that run at once against one side: a side is never below REGULATION_SKATERS - MAX_RUNNING = 3. */
const MAX_RUNNING = 2;
const EPS = 1e-6;

/** Where each side's penalty box lets a man out: on his bench side of the rink, at the red line (TUNING.box.door). */
export const BOX_DOORS: Record<Side, Vec2> = {
  home: { x: -TUNING.box.door.x, y: TUNING.box.door.y },
  away: { x: TUNING.box.door.x, y: TUNING.box.door.y },
};

/**
 * Live game seconds since the opening faceoff: the box clock (it runs only while play is live). It counts every period
 * as PERIOD_SECONDS long; Task 8 (overtime periods are shorter) must count an overtime period from its own length.
 */
export const liveSeconds = (state: GameState): number => (state.period - 1) * PERIOD_SECONDS + (PERIOD_SECONDS - state.clock);

const running = (e: BoxEntry): boolean => e.startsAt !== null;

/** Penalties running against `side` now. */
function runningCount(state: GameState, side: Side): number {
  let n = 0;
  for (const e of state.box[side]) if (running(e)) n++;
  return n;
}

/** Skaters `side` has on the ice by the rules now: five less one for each penalty running against it. */
export function skatersOf(state: GameState, side: Side): number {
  const box = state.box[side];
  return box.length === 0 ? REGULATION_SKATERS : REGULATION_SKATERS - runningCount(state, side);
}

/**
 * Skaters `side` plays with now: skatersOf (the box) plus one while its goalie is out of his net (Task 3: the extra
 * man; GoalieState.inNet). The count the bench deploys (bench.ts fitList's invariant).
 */
export function skaterCount(state: GameState, side: Side): number {
  return skatersOf(state, side) + (state.goalies[side].inNet ? 0 : 1);
}

/** Each side's skaters (skaterCount: the box, and the extra man while its goalie is out) and whether its goalie is in his net. */
export function strengthOf(state: GameState): Record<Side, { skaters: number; goalie: boolean }> {
  return {
    home: { skaters: skaterCount(state, 'home'), goalie: state.goalies.home.inNet },
    away: { skaters: skaterCount(state, 'away'), goalie: state.goalies.away.inNet },
  };
}

/**
 * `side`'s situation by skater count only (the box: skatersOf): more than the other side is a power play, fewer
 * short-handed, equal even. A sixth skater for a pulled goalie does not make a power play (Task 3).
 */
export function situationOf(state: GameState, side: Side): 'even' | 'powerPlay' | 'shortHanded' {
  const n = skatersOf(state, side), m = skatersOf(state, other(side));
  return n > m ? 'powerPlay' : n < m ? 'shortHanded' : 'even';
}

/**
 * The goalie of `side` comes out of his net for an extra skater (Task 3; design section 7). From now he takes no part
 * in play (util.ts goalieOf answers null) and skates to his bench door (goalie.ts goalieTick); `side` has one skater
 * more (skaterCount), and the bench sends the extra man on in slot X (bench.ts) once the goalie is within a change's
 * reach of the door, as a line change does. A goalie already out stays out (and is wanted out again). One pulled while a
 * shot he has faced is on its way in stays in for it (takeOut, fix round 1).
 */
export function pullGoalie(state: GameState, side: Side): void {
  state.bench[side].goaliePulled = true;
  takeOut(state, side);
}

/**
 * A shot has met `side`'s goalie in his net and beaten him (ShotInFlight.faced) and has not yet crossed the line (1 to 3
 * ticks): it is resolved with him, so its goal is not an empty-net goal and a late save or a whistle is his (Task 3 fix
 * round 1).
 */
export function facedAt(state: GameState, side: Side): boolean {
  const s = state.shotInFlight;
  return s !== null && s.faced && s.side !== side;
}

/**
 * The goalie of `side`, wanted out (bench.goaliePulled), leaves his net now unless a shot he has faced is still on its
 * way to the line (facedAt): then he waits for it, and goalie.ts goalieTick takes him out on the first tick after.
 */
export function takeOut(state: GameState, side: Side): void {
  const g = state.goalies[side];
  if (!g.inNet || !state.bench[side].goaliePulled || facedAt(state, side)) return;
  g.inNet = false;
  g.pose = 'stance';
  g.poseSince = state.tick;
  g.poseT = 0;
}

/**
 * The goalie of `side` is wanted back (Task 3): the extra man comes off as a man coming off for a change does (bench.ts),
 * and the goalie is back in his net (GoalieState.inNet) as soon as nobody of `side` is in slot X and it has no more
 * skaters on the ice than the box allows (at once when the extra man is not on). He skates back to his crease; at a faceoff he is put in it
 * (bench.ts finishChanges).
 */
export function returnGoalie(state: GameState, side: Side): void {
  state.bench[side].goaliePulled = false;
  const g = state.goalies[side];
  if (g.inNet || state.onIce[side].length > skatersOf(state, side)) return;
  for (const id of state.onIce[side]) if (state.skaters[indexOf(state, id)]!.slot === 'X') return;
  g.inNet = true;
}

/** Whether `skaterId` has a box entry (running or waiting). */
export function inBox(state: GameState, skaterId: string): boolean {
  for (const e of state.box.home) if (e.skaterId === skaterId) return true;
  for (const e of state.box.away) if (e.skaterId === skaterId) return true;
  return false;
}

/** Starts waiting entries of `side`, oldest first, while fewer than MAX_RUNNING run and the man has none running himself. */
function startWaiting(state: GameState, side: Side, at: number): void {
  const box = state.box[side];
  for (const e of box) {
    if (running(e)) continue;
    if (runningCount(state, side) >= MAX_RUNNING) return;
    if (box.some((o) => o !== e && running(o) && o.skaterId === e.skaterId)) continue;
    e.startsAt = at;
    e.endsAt = at + e.minutes * 60;
  }
}

/**
 * `skaterId` of `side` goes to the box for `minutes` for `call`. He comes off the ice at once (a penalty is called at a
 * stoppage; called live, he leaves the play as a man coming off does: no puck, no pass to him): off the ice, no slot,
 * standing at his side's box door. His penalty starts now, or waits if two are already running against his side (or one
 * of his own is): it starts when one of them ends.
 */
export function sendToBox(state: GameState, side: Side, skaterId: string, call: PenaltyCall, minutes: 2 | 4): void {
  const i = indexOf(state, skaterId);
  const s = state.skaters[i];
  if (s === undefined || s.side !== side) throw new Error(`no ${side} skater ${skaterId}`);
  const door = BOX_DOORS[side];
  if (s.onIce) {
    s.onIce = false;
    const ids = state.onIce[side];
    const k = ids.indexOf(s.id);
    if (k >= 0) ids.splice(k, 1);
  }
  if (state.carrierId === s.id) { state.carrierId = null; state.carrierPlan = null; }
  if (state.pendingPass !== null && state.pendingPass.toId === s.id) state.pendingPass = null;
  s.leaving = false;
  s.slot = null;
  s.pos = { x: door.x, y: door.y };
  s.vel = { x: 0, y: 0 };
  s.target = { x: door.x, y: door.y };
  s.faceTarget = null;
  s.contestId = null;
  onHisFeet(s, state.bodies[i]!);
  const now = liveSeconds(state);
  state.box[side].push({ skaterId, call, minutes, startsAt: null, endsAt: null });
  startWaiting(state, side, now);
}

/** Removes `e` from `side`'s box and starts any waiting entry from `at`. */
function end(state: GameState, side: Side, e: BoxEntry, at: number): void {
  const box = state.box[side];
  box.splice(box.indexOf(e), 1);
  startWaiting(state, side, at);
}

/**
 * Ends every penalty whose time is up (its end on the live clock reached), starts waiting ones in their place (from the
 * moment the one before ended), and returns the ids of the men whose penalty ended and who have no other entry: the
 * caller lets them out (bench.ts leaveBox).
 */
export function boxTick(state: GameState): string[] {
  if (state.box.home.length === 0 && state.box.away.length === 0) return [];
  const now = liveSeconds(state);
  const out: string[] = [];
  for (const side of ['home', 'away'] as const) {
    for (;;) {
      let first: BoxEntry | null = null;
      for (const e of state.box[side]) if (e.endsAt !== null && e.endsAt <= now + EPS && (first === null || e.endsAt < first.endsAt!)) first = e;
      if (first === null) break;
      end(state, side, first, first.endsAt!);
      out.push(first.skaterId);
    }
  }
  return out.filter((id) => !inBox(state, id));
}

/** When `e`'s current minor ends: a double minor in its first two minutes, at the end of the first; else at its end. */
function minorEnds(e: BoxEntry, now: number): number {
  return e.minutes === 4 && now - e.startsAt! < 120 - EPS ? e.startsAt! + 120 : e.endsAt!;
}

/**
 * A goal scored against `scoredAgainst`: if it was short-handed (fewer skaters than the scorers), the running minor
 * that would expire first ends (NHL rule 16.2: of several, the one with the least time left; a double minor counts as
 * its current minor; ties to the first called) and that man's id is returned (the caller lets him out). A double minor
 * in its first two minutes is not released: its first minor is wiped and it becomes its second, with exactly 2:00
 * left, and null is returned. Null at even strength or on the power play.
 */
export function releaseOnGoal(state: GameState, scoredAgainst: Side): string | null {
  if (skatersOf(state, scoredAgainst) >= skatersOf(state, other(scoredAgainst))) return null;
  const now = liveSeconds(state);
  let first: BoxEntry | null = null;
  for (const e of state.box[scoredAgainst]) if (running(e) && (first === null || minorEnds(e, now) < minorEnds(first, now) - EPS)) first = e;
  if (first === null) return null;
  if (first.minutes === 4 && now - first.startsAt! < 120 - EPS) {
    first.minutes = 2;
    first.startsAt = now;
    first.endsAt = now + 120;
    return null;
  }
  end(state, scoredAgainst, first, now);
  return inBox(state, first.skaterId) ? null : first.skaterId;
}

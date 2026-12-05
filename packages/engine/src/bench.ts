import { hasBadge } from './badges';
import { DT, PERIOD_SECONDS as PERIOD_SECONDS_ } from './constants';
import { gameEvent as gameEvent_ } from './events';
import { faceoffPosition as faceoffPosition_ } from './faceoff';
import { BENCH_DOORS, zoneOf as zoneOf_ } from './rink';
import { movementOf as movementOf_, onHisFeet } from './skating';
import { phaseFor as phaseFor_ } from './team-play';
import { holdJob as holdJob_, indexOf as indexOf_ } from './commit';
import { BOX_DOORS, inBox, skaterCount, skatersOf } from './strength';
import { TUNING as TUNING_ } from './tuning';
import type { BenchState, BenchUnit, Deployment, GameEvent, GameSetup, GameState, OnIceEntry, PlayerDef, Position, Side, SkaterState, SpecialBench } from './types';
import { unitRating, unitsFor, type UnitKind } from './units';
import { hypot2 as hypot2_, type Vec2 } from './vec';
import { dexp as dexp_, dlog as dlog_ } from './dmath';
import { other, SIDES as SIDES_, skaterById as skaterById_ } from './util';
// Local bindings of the imports used in hot paths (a call through an imported binding costs more under the test runner).
const PERIOD_SECONDS = PERIOD_SECONDS_;
const gameEvent = gameEvent_;
const faceoffPosition = faceoffPosition_;
const zoneOf = zoneOf_;
const movementOf = movementOf_;
const phaseFor = phaseFor_;
const holdJob = holdJob_;
const indexOf = indexOf_;
const TUNING = TUNING_;
const WIND_BENCH = TUNING.body.wind.benchRate;
const hypot2 = hypot2_;
const dexp = dexp_;
const dlog = dlog_;
const SIDES = SIDES_;
const skaterById = skaterById_;

export type Unit = 'forwards' | 'defence';

/** Where each team's skaters come off and step on (rink.ts; the benches do not move when the teams switch ends). */
export { BENCH_DOORS };
/** A leaving skater comes off, and his replacement steps on at the door, once he is this close to it (m). */
const DOOR_REACH = 1.5;
/** A replacement steps on only when no one on the ice is this close to the door (m): two body radii and a margin. */
const DOOR_CLEAR = 0.9;
/**
 * While play is stopped, only a man who would overlap him at the door (closer than this, m) keeps him off: the
 * winger lined up for a draw at the neutral dot by the bench stands 0.9 m from the door, and at 0.9 he kept the rest
 * of his line on the bench until the safety limit (Task 13).
 */
const DOOR_CLEAR_STOPPED = 0.7;
/** Target ice-time shares by line (forwards) and pair (defence), first unit first. */
const SHARES: Record<Unit, readonly number[]> = { forwards: [0.36, 0.3, 0.21, 0.13], defence: [0.41, 0.34, 0.25] };
const SLOTS: Record<Unit, readonly Position[]> = { forwards: ['LW', 'C', 'RW'], defence: ['LD', 'RD'] };
const UNITS: readonly Unit[] = ['forwards', 'defence'];

/** Energy drain and recovery (see TUNING.fatigue). With the defaults a 45 s shift flat out takes a stamina-50 player from 1.0 to 0.55. */
const F = TUNING.fatigue;
/** On the bench the gap to full energy keeps F.benchKeep of itself every F.benchSeconds s. */
const RECOVERY_RATE = -dlog(F.benchKeep) / F.benchSeconds;
/** A unit is due a change when its mean energy is below F.tired, or its shift has passed shiftSeconds; at a stoppage, this fraction of shiftSeconds is enough. */
const STOPPAGE_SHIFT_FRACTION = 0.5;
/** Attack-relative x (m) past which the puck is deep in a team's far end: it may change whoever has the puck. */
const DEEP_X = 20;

/** Target ice-time shares for a team with `n` units of this kind: the first n shares, rescaled to sum to 1 on a short bench. */
export function iceShares(unit: Unit, n: number): number[] {
  const all = SHARES[unit];
  if (n >= all.length) return all.slice();
  const s = all.slice(0, n);
  const total = s.reduce((a, b) => a + b, 0);
  return s.map((v) => v / total);
}

/** Energy drained per second at full effort by a skater of this stamina. */
const fullDrain = (stamina: number): number => F.fullDrain * (1 + (50 - stamina) * F.staminaPerPoint);
const drained = (energy: number, full: number, effort: number, dt: number): number =>
  Math.max(0, energy - full * (F.idleShare + (1 - F.idleShare) * effort) * dt);
/** `energy` after resting long enough to keep `factor` of the gap to full. */
const rested = (energy: number, factor: number): number => (energy >= 1 ? 1 : 1 - (1 - energy) * factor);

/** Energy drained per second at full effort by `d`: fullDrain for his stamina, a Tireless man's times TUNING.badges.tirelessDrain (Task 12). */
export function fullDrainOf(d: PlayerDef): number {
  return fullDrain(d.attrs.stamina) * (hasBadge(d, 'Tireless') ? TUNING.badges.tirelessDrain : 1);
}

/** Energy after `dt` seconds on the ice at `effort` (0 standing, 1 top speed) for a skater of this stamina. */
export function drainEnergy(energy: number, stamina: number, effort: number, dt: number): number {
  return drained(energy, fullDrain(stamina), effort, dt);
}

/** Energy after `dt` seconds of rest on the bench. */
export function recoverEnergy(energy: number, dt: number): number {
  return rested(energy, dexp(-RECOVERY_RATE * dt));
}

/** The special-teams side of a fresh bench: the lines deployed, no change under way. */
export const initialSpecial = (): SpecialBench => ({ kind: 'lines', cur: 0, changing: false, shiftStart: 0 });

/** A fresh bench: the first line and pair on, nobody credited with ice time yet. */
export function initialBench(setup: GameSetup): Record<Side, BenchState> {
  const unit = (n: number): BenchUnit => ({ cur: 0, changing: false, shiftStart: 0, toi: new Array<number>(n).fill(0) });
  const of = (side: Side): BenchState => ({
    forwards: unit(setup[side].lines.forwards.length), defence: unit(setup[side].lines.defence.length), special: initialSpecial(), deployed: null, offTick: {}, onTick: {}, goaliePulled: false,
  });
  return { home: of('home'), away: of('away') };
}

/** Clock seconds since the opening faceoff. */
const gameSeconds = (state: GameState): number => (state.period - 1) * PERIOD_SECONDS + (PERIOD_SECONDS - state.clock);

/** Full-effort drain (per second) and fresh top speed of each skater, parallel to the `state.skaters` array they were built for. */
type Info = { fullDrain: number; topSpeed: number };
let infoCache = new WeakMap<SkaterState[], Info[]>();
/** Forgets every skater list's bench info (clearPlayerCaches, index.ts). */
export function clearBenchInfo(): void { infoCache = new WeakMap(); }
function infoFor(setup: GameSetup, skaters: SkaterState[]): Info[] {
  let a = infoCache.get(skaters);
  if (!a) {
    const defs = new Map(setup.home.players.concat(setup.away.players).map((p) => [p.id, p]));
    a = skaters.map((s) => { const p = defs.get(s.id)!; return { fullDrain: fullDrainOf(p), topSpeed: movementOf(p, 1).topSpeed }; });
    infoCache.set(skaters, a);
  }
  return a;
}

const inUnit = (unit: Unit, slot: Position | null): boolean => slot !== null && SLOTS[unit].includes(slot);
/** Index of a side's unit in the per-tick scratch arrays. */
const unitIndex = (side: Side, unit: Unit): number => (side === 'home' ? 0 : 2) + (unit === 'forwards' ? 0 : 1);
const slotIndex = (side: Side, slot: Position | null): number =>
  (slot === null || slot === 'G' ? -1 : (side === 'home' ? 0 : 2) + (slot === 'LD' || slot === 'RD' ? 1 : 0));
/** Per-tick scratch: summed energy and head count of each side's on-ice units, by unitIndex. */
const energySum = [0, 0, 0, 0];
const headCount = [0, 0, 0, 0];

/**
 * Fatigue and line changes, once per tick in every phase but intermission (before team play, so a skater stepping on
 * gets his job the same tick). Emits a `lineChange` event into `out` when a unit change starts.
 *
 * - Energy: on the ice with play live it drains with effort (speed over top speed) and less with high stamina; on the
 *   bench it recovers, and on the ice while play is stopped it recovers at half that rate.
 * - Forward lines and defence pairs rotate: the incoming unit is the one furthest behind its target share of ice time.
 * - A unit is due when its shift passes `shiftSeconds` or its mean energy drops below 0.45. On the fly it changes only
 *   when its team has the puck outside its own zone, or the puck is deep in its far end, and only one unit of a team
 *   changes on the fly at a time. At a stoppage, half of `shiftSeconds` is enough, unless `noChange` names the team.
 * - A change sends every outgoing player but the puck carrier (who goes once he has let it go) to the bench door; he
 *   takes no further part in play. Within 1.5 m of the door he comes off, so the player nearest the bench goes first,
 *   and his replacement steps on there in his slot as soon as nobody else is in the doorway (one per tick).
 * - Penalties round, Task 2: all of this holds as written while both teams play their plain lines at full strength with
 *   nobody in either box. Otherwise a side's tick is situationTick's: the same change mechanics move its men towards
 *   wantedOnIce (a special-teams unit, fewer men, a substitute for a man in the box).
 */
export function benchTick(state: GameState, setup: GameSetup, dt: number, out: GameEvent[] = []): void {
  const skaters = state.skaters;
  const info = infoFor(setup, skaters);
  const live = state.phase === 'live';
  const benchRest = dexp(-RECOVERY_RATE * dt), iceRest = dexp(-RECOVERY_RATE * dt * F.stoppageRecovery);
  let carrierSide: Side | null = null;
  for (let u = 0; u < 4; u++) { energySum[u] = 0; headCount[u] = 0; }
  for (let k = 0; k < skaters.length; k++) {
    const s = skaters[k]!;
    if (!s.onIce) {
      s.energy = rested(s.energy, benchRest);
      // His wind comes back on the bench at TUNING.body.wind.benchRate per second (contact and flow, Task 4).
      const b = state.bodies[k]!;
      if (b.wind < 1) b.wind = Math.min(1, b.wind + WIND_BENCH * dt);
      continue;
    }
    if (live) {
      const i = info[k]!;
      s.energy = drained(s.energy, i.fullDrain, Math.min(1, hypot2(s.vel.x, s.vel.y) / i.topSpeed), dt);
    } else s.energy = rested(s.energy, iceRest);
    if (s.id === state.carrierId) carrierSide = s.side;
    const u = slotIndex(s.side, s.slot);
    if (u >= 0) { energySum[u] = energySum[u]! + s.energy; headCount[u] = headCount[u]! + 1; }
  }
  if (!live && state.phase !== 'stopped' && state.phase !== 'faceoffSetup') return;
  const now = gameSeconds(state);
  const boxEmpty = state.box.home.length === 0 && state.box.away.length === 0;
  for (const side of SIDES) {
    const bench = state.bench[side];
    // The plain lines at full strength with nobody in either box: the rotation as before the penalties round. Anything
    // else (a man in a box, a special-teams unit, fewer men, a deployment change under way) is situationTick's.
    // (Task 3: so is a side whose goalie is out of his net, or wanted out.)
    if (!boxEmpty || bench.deployed !== null || bench.special.kind !== 'lines' || bench.special.changing || bench.goaliePulled || !state.goalies[side].inNet) {
      situationTick(state, setup, side, dt, now, carrierSide, out);
      continue;
    }
    for (const unit of UNITS) {
      const b = bench[unit];
      if (live) b.toi[b.cur]! += dt;
      if (b.changing) continueChange(state, setup, side, unit, b, now, false);
      else if (isDue(state, setup, side, unit, b, now, bench[unit === 'forwards' ? 'defence' : 'forwards'].changing, carrierSide)) {
        startChange(state, setup, side, unit, b, now, out);
      }
    }
  }
}

/** Every change still under way finishes now: outgoing players off, replacements on at the door. Call before the drop. */
export function finishChanges(state: GameState, setup: GameSetup): void {
  const now = gameSeconds(state);
  for (const side of SIDES) {
    // A goalie wanted back (Task 3): the extra man comes off now and he is in his net (game.ts puts him in his crease).
    if (!state.goalies[side].inNet && !state.bench[side].goaliePulled) extraOff(state, setup, side, true);
    const sp = state.bench[side].special;
    if (sp.changing) continueList(state, setup, side, 'all', sp, now, true);
    for (const unit of UNITS) {
      const b = state.bench[side][unit];
      if (b.changing) continueAny(state, setup, side, unit, b, now, true);
    }
  }
}

/** A loose puck outside a team's zone going up ice at more than this (m/s) has been cleared: the team may change. */
const CLEARED_SPEED = TUNING.builder.clearedSpeed;

/** `b` should change now (its on-ice energy is in this tick's energySum and headCount). */
function isDue(state: GameState, setup: GameSetup, side: Side, unit: Unit, b: BenchUnit, now: number, otherChanging: boolean, carrierSide: Side | null): boolean {
  const shift = now - b.shiftStart;
  if (shift <= 0) return false;
  const limit = setup[side].tactics.shiftSeconds[unit];
  if (state.phase === 'live') {
    if (otherChanging || !mayChangeOnTheFly(state, side, carrierSide)) return false;
  } else if (state.noChange === side) return false;
  if (shift >= (state.phase === 'live' ? limit : limit * STOPPAGE_SHIFT_FRACTION)) return true;
  const u = unitIndex(side, unit);
  const n = headCount[u]!;
  return n > 0 && energySum[u]! / n < F.tired;
}

/**
 * The team has the puck in the neutral or offensive zone, or the puck is deep in its far end, or (Task 8b) it has been
 * cleared: loose outside the team's own zone and going up ice. (With shots at a realistic number there are half as many
 * whistles, and a line hemmed in its zone that cleared the puck without carrying it out never got off: a skater ran out
 * of energy 185 s after the last whistle.)
 */
function mayChangeOnTheFly(state: GameState, side: Side, carrierSide: Side | null): boolean {
  const dir = state.attackDir[side];
  const px = state.puck.pos.x;
  if (px * dir > DEEP_X || (carrierSide === side && zoneOf(px, dir) !== 'D')) return true;
  return carrierSide === null && zoneOf(px, dir) !== 'D' && state.puck.vel.x * dir > CLEARED_SPEED;
}

function startChange(state: GameState, setup: GameSetup, side: Side, unit: Unit, b: BenchUnit, now: number, out: GameEvent[], situational = false): void {
  const from = b.cur;
  const shares = iceShares(unit, b.toi.length);
  let total = 0;
  for (const t of b.toi) total += t;
  // The unit furthest behind its share; ties go to the next one in rotation order.
  let to = from, best = -Infinity;
  for (let k = 1; k < b.toi.length; k++) {
    const i = (from + k) % b.toi.length;
    const deficit = shares[i]! * total - b.toi[i]!;
    if (deficit > best) { best = deficit; to = i; }
  }
  b.cur = to;
  b.changing = true;
  b.shiftStart = now;
  out.push(gameEvent(state, {
    type: 'lineChange', side, playerId: null, otherId: null, pos: BENCH_DOORS[side],
    detail: { unit, from, to, onTheFly: state.phase === 'live', phase: phaseFor(state, side) },
  }));
  // With a man in a box (situationTick), the incoming line's part of the deployment is worked out afresh: a substitute
  // for a man in the box, a winger's slot left empty at 4-on-4.
  if (situational) state.bench[side].deployed = mergeGroup(state, setup, side, unit);
  continueAny(state, setup, side, unit, b, now, false);
}

/** `s` is one of the two men of a board battle (Task 9: called off mid-battle, he left it with no winner). */
function inBoardBattle(state: GameState, s: SkaterState): boolean {
  if (s.contestId === null) return false;
  for (const c of state.contests) if (c.id === s.contestId) return c.kind === 'boardBattle' && (c.roles.a === s.id || c.roles.b === s.id);
  return false;
}

/**
 * Sends the outgoing players of `b`'s change to the door (all but the carrier and the two men of a board battle, who
 * finish it first); each one within reach of it (every
 * one, with `force`) comes off. A replacement steps on at the door into an empty slot of the unit once nobody else on
 * the ice is within DOOR_CLEAR of it (with `force`, at once). The change ends when the incoming unit is all on.
 */
function continueChange(state: GameState, setup: GameSetup, side: Side, unit: Unit, b: BenchUnit, now: number, force: boolean): void {
  const incoming = setup[side].lines[unit][b.cur]!;
  const door = BENCH_DOORS[side];
  let busy = false;
  for (const s of state.skaters) {
    if (!s.onIce || s.side !== side || !inUnit(unit, s.slot) || incoming.includes(s.id)) continue;
    if (!s.leaving) {
      if ((s.id === state.carrierId || inBoardBattle(state, s)) && !force) { busy = true; continue; }
      s.leaving = true;
      holdJob(state, indexOf(state, s.id), 'change', null, 'stop');
      if (state.pendingPass !== null && state.pendingPass.toId === s.id) state.pendingPass = null;
    }
    if (force || hypot2(s.pos.x - door.x, s.pos.y - door.y) <= DOOR_REACH) comeOff(state, s, door);
    else {
      s.target.x = door.x;
      s.target.y = door.y;
      s.faceTarget = null;
      s.speedCap = TUNING.effort.sprint; // Task 14: he skates hard to the door, not flat out (it was 1)
      busy = true;
    }
  }
  for (let i = 0; i < incoming.length; i++) {
    const on = skaterById(state, incoming[i]!);
    if (on.onIce) continue;
    const slot = SLOTS[unit][i]!;
    if (slotTaken(state, side, slot) || (!force && !doorClear(state, door))) { busy = true; continue; }
    stepOn(state, on, slot, door, now);
  }
  if (!busy) b.changing = false;
}

function slotTaken(state: GameState, side: Side, slot: Position): boolean {
  for (const s of state.skaters) if (s.onIce && s.side === side && s.slot === slot) return true;
  return false;
}

/** Nobody on the ice within DOOR_CLEAR of the door (DOOR_CLEAR_STOPPED while play is stopped). */
function doorClear(state: GameState, door: Vec2): boolean {
  const clear = state.phase === 'live' ? DOOR_CLEAR : DOOR_CLEAR_STOPPED;
  for (const s of state.skaters) if (s.onIce && hypot2(s.pos.x - door.x, s.pos.y - door.y) < clear) return false;
  return true;
}

/** `off` leaves the ice at the door and waits there, on the bench. */
function comeOff(state: GameState, off: SkaterState, door: Vec2): void {
  off.onIce = false;
  off.leaving = false;
  off.slot = null;
  off.pos = { x: door.x, y: door.y };
  off.vel = { x: 0, y: 0 };
  off.target = { x: door.x, y: door.y };
  off.faceTarget = null;
  onHisFeet(off, state.bodies[indexOf(state, off.id)]!);
  off.contestId = null;
  const ids = state.onIce[off.side];
  ids.splice(ids.indexOf(off.id), 1);
  state.bench[off.side].offTick[off.id] = state.tick;
}

/** `on` steps on at the door into `slot` (heading for his faceoff spot if play is stopped). */
function stepOn(state: GameState, on: SkaterState, slot: Position, door: Vec2, now: number): void {
  on.onIce = true;
  on.leaving = false;
  on.slot = slot;
  on.pos = { x: door.x, y: door.y };
  on.vel = { x: 0, y: 0 };
  on.facing = Math.PI / 2;
  on.target = state.phase === 'live' ? { x: door.x, y: door.y } : faceoffPosition(state.faceoffSpot, slot, state.attackDir[on.side]);
  on.faceTarget = null;
  on.speedCap = TUNING.effort.sprint;
  on.contestId = null;
  on.shiftStart = now;
  // He steps on set and square, no knock, a full grip; his wind is what the bench gave back.
  onHisFeet(on, state.bodies[indexOf(state, on.id)]!);
  state.onIce[on.side].push(on.id);
  state.bench[on.side].onTick[on.id] = state.tick;
  // His plan starts afresh: a job from team play at once if play is live, else his place in the line-up.
  holdJob(state, indexOf(state, on.id), state.phase === 'live' ? 'change' : 'lineUp', 'steppedOn');
}

// ---- deployment by situation (penalties round, Task 2) ----

/** Slot order of a deployment list (lines order: LW, C, RW, then LD, RD; the extra attacker last). */
const SLOT_ORDER: readonly Position[] = ['LW', 'C', 'RW', 'LD', 'RD', 'X'];
const slotRank = (slot: Position): number => SLOT_ORDER.indexOf(slot);
/** A group of men changing together: a forward line, a defence pair, or (a deployment change, a special-teams unit) the whole team. */
type Group = Unit | 'all';
const isDSlot = (slot: Position | null): boolean => slot === 'LD' || slot === 'RD';
const inGroup = (group: Group, slot: Position | null): boolean =>
  slot !== null && slot !== 'G' && (group === 'all' || (group === 'defence') === isDSlot(slot));
/** Slots a man takes when he comes out of the box into an empty one, by his kind (forward first to the forwards' slots). */
const FREE_SLOTS: Record<Unit, readonly Position[]> = { forwards: ['C', 'LW', 'RW', 'RD', 'LD'], defence: ['LD', 'RD', 'RW', 'LW', 'C'] };
/** Slots of a special-teams unit's men by kind, in the order they are filled; overflow takes the other kind's free slots. */
const UNIT_SLOTS: Record<Unit, readonly Position[]> = { forwards: ['C', 'LW', 'RW'], defence: ['LD', 'RD'] };
const OVERFLOW: Record<Unit, readonly Position[]> = { forwards: ['RD', 'LD'], defence: ['RW', 'LW', 'C'] };

/** Whether `id` is on one of `side`'s forward lines (a forward) rather than a defence pair. */
const isForward = (setup: GameSetup, side: Side, id: string): boolean => setup[side].lines.forwards.some((l) => l.includes(id));
const kindOfMan = (setup: GameSetup, side: Side, id: string): Unit => (isForward(setup, side, id) ? 'forwards' : 'defence');

/**
 * What `side` should deploy now, by skater counts only: more than the other side, the power play; fewer, the kill;
 * equal, the lines (5-on-5 and 4-on-4) or the trios (3-on-3). The counts are the box's (skatersOf): a sixth skater for a
 * pulled goalie (Task 3) is no power play; he is the extra man in slot X on top of whatever the box calls for (the
 * plain line and pair, or the special unit), added by fitList (extraMan). (Task 8's overtime: its own rules come in here.)
 */
export function deploymentFor(state: GameState, side: Side): Deployment {
  const n = skatersOf(state, side), m = skatersOf(state, other(side));
  return n > m ? 'powerPlay' : n < m ? 'penaltyKill' : n >= 4 ? 'lines' : 'overtime';
}

/** `side`'s current forward line and defence pair in their slots (LW, C, RW, LD, RD), as before the penalties round. */
function plainList(state: GameState, setup: GameSetup, side: Side): OnIceEntry[] {
  const b = state.bench[side];
  const line = setup[side].lines.forwards[b.forwards.cur]!, pair = setup[side].lines.defence[b.defence.cur]!;
  return [{ slot: 'LW', id: line[0] }, { slot: 'C', id: line[1] }, { slot: 'RW', id: line[2] }, { slot: 'LD', id: pair[0] }, { slot: 'RD', id: pair[1] }];
}

/** The deployment `side` is moving men towards: its stored list, or the plain current line and pair. */
function listOf(state: GameState, setup: GameSetup, side: Side): OnIceEntry[] {
  return state.bench[side].deployed ?? plainList(state, setup, side);
}

/** True when `list` is exactly the plain current line and pair. */
function isRaw(state: GameState, setup: GameSetup, side: Side, list: OnIceEntry[]): boolean {
  if (list.length !== 5) return false;
  const raw = plainList(state, setup, side);
  for (let i = 0; i < 5; i++) if (raw[i]!.id !== list[i]!.id || raw[i]!.slot !== list[i]!.slot) return false;
  return true;
}

/**
 * The unit (forward line, defence pair) furthest behind its share of ice time, every unit counted (the deployment goes
 * back to the lines after special teams: the line rested longest comes on); ties to the lower index.
 */
function behind(unit: Unit, b: BenchUnit): number {
  const shares = iceShares(unit, b.toi.length);
  let total = 0;
  for (const t of b.toi) total += t;
  let best = 0, bestD = -Infinity;
  for (let i = 0; i < b.toi.length; i++) {
    const deficit = shares[i]! * total - b.toi[i]!;
    if (deficit > bestD) { bestD = deficit; best = i; }
  }
  return best;
}

/**
 * The man who takes `id`'s place while `id` is in the box: the next man of his kind (forward for forward, defenceman for
 * defenceman: the men on the forward lines, the men on the pairs) by ice-time share. Each free man of the kind (not in
 * the box, not in `taken`) is owed his line's (pair's) share (iceShares) of the kind's ice time so far, counted in
 * line-equivalents (the kind's men's time on ice, toiTicks, summed and divided by a line's or pair's size), less his own
 * time on ice (all of it, special teams too); the man owed most comes on (ties: the earlier line, then the earlier
 * place in it), a man on the bench before a man on the ice. With no man of his kind free (every one in the box or
 * already taken), the same choice among the other kind (a forward plays defence, or the reverse). Null if nobody is free.
 */
function substitute(state: GameState, setup: GameSetup, side: Side, id: string, taken: Set<string>): string | null {
  const own = kindOfMan(setup, side, id);
  for (const unit of [own, own === 'forwards' ? 'defence' : 'forwards'] as const) {
    const sub = substituteOf(state, setup, side, unit, taken);
    if (sub !== null) return sub;
  }
  return null;
}

/** substitute's choice among the men of `unit` (forwards or defencemen). */
function substituteOf(state: GameState, setup: GameSetup, side: Side, unit: Unit, taken: Set<string>): string | null {
  return pickOf(state, setup, side, unit, taken, 'bench') ?? pickOf(state, setup, side, unit, taken, 'ice') ?? pickOf(state, setup, side, unit, taken, 'justOff');
}

/** A man who came off the ice less than this long ago (s) is not sent back on by a new choice of men while another will do. */
const REST_SECONDS = 3;
const REST_TICKS = Math.round(REST_SECONDS / DT);
/** `id` is off the ice and came off less than REST_SECONDS ago. */
function justOff(state: GameState, side: Side, id: string): boolean {
  const t = state.bench[side].offTick[id];
  return t !== undefined && state.tick - t < REST_TICKS && !skaterById(state, id).onIce;
}

/** substituteOf's choice among one pool: men on the bench who have rested, men on the ice, or men just off. */
function pickOf(state: GameState, setup: GameSetup, side: Side, unit: Unit, taken: Set<string>, pool: 'bench' | 'ice' | 'justOff'): string | null {
  const groups: readonly (readonly string[])[] = setup[side].lines[unit];
  const shares = iceShares(unit, groups.length);
  const toi = (x: string): number => state.skaters[indexOf(state, x)]!.toiTicks;
  let total = 0;
  for (const line of groups) for (const x of line) total += toi(x);
  total /= groups[0]!.length;
  // A man on the bench first: one on the ice now has just played (he would stay on through the change); a man just off
  // only when nobody else will do.
  let best: string | null = null, owed = -Infinity;
  for (let i = 0; i < groups.length; i++) {
    for (const x of groups[i]!) {
      if (taken.has(x) || inBox(state, x)) continue;
      const on = state.skaters[indexOf(state, x)]!.onIce;
      if (pool === 'ice' ? !on : on || justOff(state, side, x) !== (pool === 'justOff')) continue;
      const o = shares[i]! * total - toi(x);
      if (o > owed) { owed = o; best = x; }
    }
  }
  return best;
}

/**
 * A new choice of men (freshList, mergeGroup) does not send a man straight off: each man of the side who stepped on
 * less than REST_SECONDS ago (out of the box, or in a change just made) and is not in `list` takes the place of a man of
 * his kind in it who is not on the ice (his slot kept), if there is one. Then (sparedJustOff) it does not send a man
 * straight back on.
 */
function keptJustOn(state: GameState, setup: GameSetup, side: Side, list: OnIceEntry[]): OnIceEntry[] {
  const out = list.map((e) => ({ slot: e.slot, id: e.id }));
  const listed = new Set(out.map((e) => e.id));
  const onTick = state.bench[side].onTick;
  for (const k of state.skaters) {
    if (k.side !== side || !k.onIce || k.leaving || listed.has(k.id) || inBox(state, k.id)) continue;
    const t = onTick[k.id];
    if (t === undefined || state.tick - t >= REST_TICKS) continue;
    const kind = kindOfMan(setup, side, k.id);
    const e = out.find((x) => kindOfMan(setup, side, x.id) === kind && !skaterById(state, x.id).onIce);
    if (e === undefined) continue;
    listed.delete(e.id);
    e.id = k.id;
    listed.add(k.id);
  }
  return out;
}

/**
 * A new choice of men (freshList, mergeGroup) does not send a man straight back on: each man in `list` who came off
 * less than REST_SECONDS ago is replaced by substitute's choice of his kind (or the other) among the others, if there is
 * one who is not just off himself; he keeps the slot.
 */
function sparedJustOff(state: GameState, setup: GameSetup, side: Side, list: OnIceEntry[]): OnIceEntry[] {
  const taken = new Set(list.map((e) => e.id));
  return list.map((e) => {
    if (!justOff(state, side, e.id)) return e;
    const sub = substitute(state, setup, side, e.id, taken);
    if (sub === null || justOff(state, side, sub)) return e;
    taken.add(sub);
    return { slot: e.slot, id: sub };
  });
}

/**
 * The lines' deployment for `n` skaters: the current line and pair; with fewer than five a forward's slot is left
 * empty (a man in the box's first, else the right wing's, then the left wing's); a man in the box left in it is
 * replaced (substitute); with the centre's slot empty a winger takes it (he takes the draw).
 */
function linesList(state: GameState, setup: GameSetup, side: Side, n: number): OnIceEntry[] {
  const list = plainList(state, setup, side);
  const fw = list.slice(0, 3), dm = list.slice(3);
  let drop = 5 - n;
  for (const pass of [true, false]) {
    for (const slot of ['RW', 'LW', 'C'] as const) {
      if (drop <= 0) break;
      const k = fw.findIndex((e) => e.slot === slot && (!pass || inBox(state, e.id)));
      if (k >= 0) { fw.splice(k, 1); drop--; }
    }
  }
  const out = [...fw, ...dm].map((e) => ({ slot: e.slot, id: e.id }));
  return fillBoxed(state, setup, side, out);
}

/** Replaces each man in the box in `list` by his substitute (or leaves his slot empty with none); a winger takes an empty centre's slot. */
function fillBoxed(state: GameState, setup: GameSetup, side: Side, list: OnIceEntry[]): OnIceEntry[] {
  const taken = new Set(list.map((e) => e.id));
  const out: OnIceEntry[] = [];
  for (const e of list) {
    if (!inBox(state, e.id)) { out.push(e); continue; }
    const sub = substitute(state, setup, side, e.id, taken);
    if (sub !== null) { taken.add(sub); out.push({ slot: e.slot, id: sub }); }
  }
  if (!out.some((e) => e.slot === 'C')) {
    const w = out.find((e) => e.slot === 'LW') ?? out.find((e) => e.slot === 'RW');
    if (w !== undefined) w.slot = 'C';
  }
  return out.sort((a, b) => slotRank(a.slot) - slotRank(b.slot));
}

/**
 * A special-teams unit's deployment for `n` skaters: the unit (a man in the box replaced by his substitute), cut to `n`
 * by leaving out its last forward while it has more than one, then its last defenceman (5-on-3: a kill of one forward
 * and two defencemen; 4-on-3: a power play of three forwards and a defenceman). Slots: the defencemen LD, RD; the
 * forward with the best faceoffs rating the centre's slot, the others LW, RW; any more of a kind the other kind's free slots.
 */
function unitList(state: GameState, setup: GameSetup, side: Side, kind: UnitKind, cur: number, n: number): OnIceEntry[] {
  const units = unitsFor(setup[side])[kind];
  if (units.length === 0) return linesList(state, setup, side, n);
  const unit = units[cur % units.length]!;
  const taken = new Set(unit);
  const men: string[] = [];
  for (const id of unit) {
    if (!inBox(state, id)) { men.push(id); continue; }
    const sub = substitute(state, setup, side, id, taken);
    if (sub !== null) { taken.add(sub); men.push(sub); }
  }
  while (men.length > n) {
    let k = -1;
    const fwd = men.filter((id) => isForward(setup, side, id)).length;
    for (let i = men.length - 1; i >= 0 && k < 0; i--) if (fwd > 1 ? isForward(setup, side, men[i]!) : !isForward(setup, side, men[i]!)) k = i;
    men.splice(k >= 0 ? k : men.length - 1, 1);
  }
  const defs = new Map(setup[side].players.map((p) => [p.id, p]));
  const fs = men.filter((id) => isForward(setup, side, id)), ds = men.filter((id) => !isForward(setup, side, id));
  // The forward with the best faceoffs rating takes the centre's slot (ties: the first listed).
  let c = 0;
  for (let i = 1; i < fs.length; i++) if (defs.get(fs[i]!)!.attrs.faceoffs > defs.get(fs[c]!)!.attrs.faceoffs) c = i;
  if (fs.length > 0) fs.unshift(fs.splice(c, 1)[0]!);
  const used = new Set<Position>();
  const out: OnIceEntry[] = [];
  const place = (id: string, unitKind: Unit): void => {
    const slot = [...UNIT_SLOTS[unitKind], ...OVERFLOW[unitKind]].find((x) => !used.has(x));
    if (slot === undefined) return;
    used.add(slot);
    out.push({ slot, id });
  };
  for (const id of ds) if (UNIT_SLOTS.defence.some((x) => !used.has(x))) place(id, 'defence');
  for (const id of fs) place(id, 'forwards');
  for (const id of ds) if (!out.some((e) => e.id === id)) place(id, 'defence');
  return out.sort((a, b) => slotRank(a.slot) - slotRank(b.slot));
}

/** `side`'s deployment for its current kind (state.bench[side].special.kind) and `n` skaters, worked out afresh (fitList: exactly `n` men); null for the plain lines. */
function freshList(state: GameState, setup: GameSetup, side: Side, n: number): OnIceEntry[] | null {
  const sp = state.bench[side].special;
  const made = sp.kind === 'lines' ? linesList(state, setup, side, n) : unitList(state, setup, side, sp.kind, sp.cur, n);
  const list = fitList(state, setup, side, sparedJustOff(state, setup, side, keptJustOn(state, setup, side, made)), n);
  return list;
}

/**
 * THE DEPLOYMENT INVARIANT: a side's deployment list (bench.deployed, or the plain line and pair when it is null)
 * always holds exactly strengthOf's count of skaters for the side, nobody in the box, nobody twice, each in his own
 * slot. Every list the bench stores goes through fitList, and fitCount restores the invariant on the events that break
 * it (the count changes, a listed man goes to the box). A list is never rebuilt while it holds, so the choice of men
 * is stable while nothing happens.
 *
 * fitList makes `list` hold that: it keeps every listed man still eligible (not in the box) in his slot. Too many: it
 * leaves out first men not on the ice, then (last first) a forward while two or more forwards remain, then anyone.
 * Too few: it adds `prefer` (a man just out of the box, on the ice) first, then men of the side on the ice and not on
 * their way off (they stay on: nobody is sent off for a list that has room for him), then the man owed most ice time
 * (substitute) of the kind the list lacks (defencemen up to two, one at three skaters; forwards otherwise), each into
 * a free slot of his kind. With no centre left, a winger takes the centre's slot.
 *
 * Task 3: while the goalie is out (the count is more than the box allows) exactly one listed man is in slot X, the extra
 * man (extraMan; his seat is filled before any other, so a list built as a full unit in position slots still has him),
 * and the rest, the box's count, are in position slots; with the goalie in, nobody is in X.
 */
function fitList(state: GameState, setup: GameSetup, side: Side, list: OnIceEntry[], n: number, prefer: string | null = null): OnIceEntry[] {
  // (Task 3: the extra man on his way off for his goalie keeps only his own slot X; no new choice takes him.)
  let goingOff: string | null = null;
  for (const k of state.skaters) if (k.side === side && k.onIce && extraGoingOff(state, k)) goingOff = k.id;
  const out = list.filter((e) => !inBox(state, e.id) && (e.id !== goingOff || e.slot === 'X')).map((e) => ({ slot: e.slot, id: e.id }));
  // (Task 3: with no extra man wanted, the man listed in slot X is listed in a free slot of his kind if he is on the ice
  // and staying on, else not at all: he has come off, or is on his way, for his goalie.)
  // Task 3: with the goalie out (n more than the box allows) exactly one listed man is in slot X and the rest, at most
  // the box's count, in position slots; with him in, nobody is in X.
  const wantX = n > skatersOf(state, side);
  for (let i = out.length - 1; i >= 0; i--) {
    const x = out[i]!;
    if (x.slot !== 'X') continue;
    // A second X entry, or any with no extra man wanted: out of X.
    if (wantX && out.findIndex((e) => e.slot === 'X') === i) continue;
    out.splice(i, 1);
    const man = skaterById(state, x.id);
    const slot = FREE_SLOTS[kindOfMan(setup, side, x.id)].find((p) => !out.some((e) => e.slot === p));
    if (slot !== undefined && man.onIce && !man.leaving) out.push({ slot, id: x.id });
  }
  const seats = wantX ? n - 1 : n;
  const positioned = (): number => out.filter((e) => e.slot !== 'X').length;
  const forwardsIn = (): number => out.filter((e) => e.slot !== 'X' && isForward(setup, side, e.id)).length;
  while (positioned() > seats) {
    let k = -1;
    for (let i = out.length - 1; i >= 0 && k < 0; i--) if (out[i]!.slot !== 'X' && !skaterById(state, out[i]!.id).onIce) k = i;
    for (let i = out.length - 1; i >= 0 && k < 0; i--) if (out[i]!.slot !== 'X' && forwardsIn() > 1 && isForward(setup, side, out[i]!.id)) k = i;
    for (let i = out.length - 1; i >= 0 && k < 0; i--) if (out[i]!.slot !== 'X') k = i;
    out.splice(k, 1);
  }
  const taken = new Set(out.map((e) => e.id));
  if (goingOff !== null) taken.add(goingOff);
  const used = new Set(out.map((e) => e.slot));
  // The extra man's seat first, so no fill below takes it (extraMan; anyone free when no forward is).
  if (wantX && !used.has('X')) {
    const x = extraMan(state, setup, side, taken) ?? substituteOf(state, setup, side, 'forwards', taken) ?? substituteOf(state, setup, side, 'defence', taken);
    if (x !== null) { used.add('X'); taken.add(x); out.push({ slot: 'X', id: x }); }
  }
  const add = (id: string): void => {
    if (positioned() >= seats) return;
    const slot = FREE_SLOTS[kindOfMan(setup, side, id)].find((x) => !used.has(x));
    if (slot === undefined) return;
    used.add(slot);
    taken.add(id);
    out.push({ slot, id });
  };
  if (out.length < n && prefer !== null && !taken.has(prefer) && !inBox(state, prefer) && skaterById(state, prefer).side === side) add(prefer);
  for (const k of state.skaters) {
    if (out.length >= n) break;
    if (k.side === side && k.onIce && !k.leaving && !taken.has(k.id) && !inBox(state, k.id) && k.slot !== null && k.slot !== 'X') add(k.id);
  }
  while (out.length < n && positioned() < seats) {
    const ds = positioned() - forwardsIn();
    const want: Unit = ds < (seats >= 4 ? 2 : 1) ? 'defence' : 'forwards';
    const sub = substituteOf(state, setup, side, want, taken) ?? substituteOf(state, setup, side, want === 'defence' ? 'forwards' : 'defence', taken);
    if (sub === null) break;
    add(sub);
  }
  if (!out.some((e) => e.slot === 'C')) {
    const w = out.find((e) => e.slot === 'LW') ?? out.find((e) => e.slot === 'RW');
    if (w !== undefined) w.slot = 'C';
  }
  return out.sort((a, b) => slotRank(a.slot) - slotRank(b.slot));
}

/**
 * The extra man for a pulled goalie (Task 3): the man of `side` on the ice in slot X if there is one (he stays, even
 * on his way off for the goalie's return), else the forward (a man on the forward lines) with the best power-play
 * rating (units.ts unitRating) not in `taken` (the deployment: the line on) and not in the box; a rested man on the
 * bench before a man on the ice, a man just off only when nobody else will do (as substitute picks); ties to the
 * earlier line, then the earlier place in it. Null if nobody is free.
 */
function extraMan(state: GameState, setup: GameSetup, side: Side, taken: Set<string>): string | null {
  for (const k of state.skaters) if (k.side === side && k.onIce && k.slot === 'X' && !taken.has(k.id) && !inBox(state, k.id)) return k.id;
  const byId = new Map(setup[side].players.map((p) => [p.id, p]));
  for (const pool of ['bench', 'ice', 'justOff'] as const) {
    let best: string | null = null, bestR = -Infinity;
    for (const line of setup[side].lines.forwards) {
      for (const x of line) {
        if (taken.has(x) || inBox(state, x)) continue;
        const on = skaterById(state, x).onIce;
        if (pool === 'ice' ? !on : on || justOff(state, side, x) !== (pool === 'justOff')) continue;
        const r = unitRating(byId.get(x)!, 'powerPlay');
        if (r > bestR) { bestR = r; best = x; }
      }
    }
    if (best !== null) return best;
  }
  return null;
}

/**
 * How many of `side` may be on the ice now (Task 3): skaterCount, less the extra man while its goalie is out of his net
 * and not yet within DOOR_REACH of its bench door (the extra man steps on once he is, as a man coming on for a man
 * coming off does).
 */
function onIceCap(state: GameState, side: Side): number {
  const n = skaterCount(state, side);
  const g = state.goalies[side];
  if (g.inNet) return n;
  const door = BENCH_DOORS[side];
  return hypot2(g.pos.x - door.x, g.pos.y - door.y) <= DOOR_REACH ? n : n - 1;
}

/** `s` is the extra man going off for his goalie's return (Task 3): the goalie is out and no longer wanted out. */
const extraGoingOff = (state: GameState, s: SkaterState): boolean =>
  s.slot === 'X' && !state.goalies[s.side].inNet && !state.bench[s.side].goaliePulled;

/**
 * The goalie of `side` is wanted back (strength.ts returnGoalie) and still out (Task 3): the extra man (the man in slot
 * X) goes to the door and comes off as a man coming off for a change does (the carrier and a man in a board battle once
 * they are done; with `force`, at once), and the goalie is back in his net (inNet) once nobody is in slot X and `side`
 * has no more men on the ice than the box allows (a change under way may still have men on their way off). The
 * deployment then drops the extra man (fitCount).
 */
function extraOff(state: GameState, setup: GameSetup, side: Side, force: boolean): void {
  const g = state.goalies[side];
  const door = BENCH_DOORS[side];
  let x: SkaterState | null = null;
  for (const k of state.skaters) if (k.side === side && k.onIce && k.slot === 'X') { x = k; break; }
  // The man in X wanted on in a position slot (a new unit called while the goalie was out lists him there): sending
  // him off would bring him back on within moments, so a man on the ice the deployment does not want (one already on
  // his way off first) swaps slots with him and is the extra man instead; with none, he goes.
  if (x !== null && !x.leaving) {
    const list = listOf(state, setup, side);
    const xid = x.id;
    const e = list.find((q) => q.id === xid);
    if (e !== undefined && e.slot !== 'X') {
      let swap: SkaterState | null = null;
      for (const k of state.skaters) {
        if (k.side !== side || !k.onIce || k === x || k.slot === null || list.some((q) => q.id === k.id)) continue;
        if (swap === null || (k.leaving && !swap.leaving)) swap = k;
      }
      if (swap !== null) { x.slot = swap.slot; swap.slot = 'X'; x = swap; }
    }
  }
  // Nobody in X but more men on than the box allows (a list built without the extra man in X, men changing): one of
  // them is the extra man. The goalie's return never waits on the box.
  if (x === null && state.onIce[side].length > skatersOf(state, side)) x = extraOnIce(state, setup, side);
  if (x !== null) {
    x.slot = 'X';
    if (!x.leaving) {
      if ((x.id === state.carrierId || inBoardBattle(state, x)) && !force) return;
      x.leaving = true;
      holdJob(state, indexOf(state, x.id), 'change', null, 'stop');
      if (state.pendingPass !== null && state.pendingPass.toId === x.id) state.pendingPass = null;
    }
    if (force || hypot2(x.pos.x - door.x, x.pos.y - door.y) <= DOOR_REACH) comeOff(state, x, door);
    else {
      x.target.x = door.x;
      x.target.y = door.y;
      x.faceTarget = null;
      x.speedCap = TUNING.effort.sprint;
      return;
    }
  }
  if (state.onIce[side].length > skatersOf(state, side)) return;
  g.inNet = true;
  fitCount(state, setup, side);
}

/**
 * The man of `side` on the ice to go off as the extra man when nobody is in slot X (extraOff, Task 3): the deployment's
 * X man if he is on; else a man already on his way off; else one the deployment does not want; else the last forward
 * on who is not carrying the puck; else the last man on.
 */
function extraOnIce(state: GameState, setup: GameSetup, side: Side): SkaterState | null {
  const list = listOf(state, setup, side);
  const xe = list.find((e) => e.slot === 'X');
  const on = state.skaters.filter((k) => k.side === side && k.onIce);
  if (xe !== undefined) { const m = on.find((k) => k.id === xe.id); if (m !== undefined) return m; }
  return on.find((k) => k.leaving)
    ?? on.find((k) => !list.some((e) => e.id === k.id))
    ?? [...on].reverse().find((k) => k.id !== state.carrierId && isForward(setup, side, k.id))
    ?? on[on.length - 1] ?? null;
}

/** After a line or pair change under special conditions: that group's part of the deployment afresh, the rest as deployed. */
function mergeGroup(state: GameState, setup: GameSetup, side: Side, unit: Unit): OnIceEntry[] | null {
  const old = listOf(state, setup, side);
  const fresh = sparedJustOff(state, setup, side, keptJustOn(state, setup, side, linesList(state, setup, side, skaterCount(state, side))));
  const inUnitSlot = (e: OnIceEntry): boolean => (unit === 'defence') === isDSlot(e.slot);
  const merged = [...fresh.filter(inUnitSlot), ...old.filter((e) => !inUnitSlot(e))];
  const seen = new Set<string>();
  const unique: OnIceEntry[] = [];
  for (const e of merged) if (!seen.has(e.id)) { seen.add(e.id); unique.push(e); }
  const list = fitList(state, setup, side, unique, skaterCount(state, side));
  return list;
}

/**
 * Who `side` should have on the ice now, and in which slots: the single answer to "who should be on now" (the change
 * mechanics move men towards it). Never a man in the box; as many men as strengthOf gives `side` skaters. Its
 * deployment (deploymentFor): at 5-on-5 the current forward line and defence pair as before the penalties round, at
 * 4-on-4 the same with a forward's slot empty, on a power play or a kill the current unit of its kind (units.ts; the
 * first unit when the kind is new), at 3-on-3 a trio; a man in the box is replaced by the next man of his kind.
 */
export function wantedOnIce(state: GameState, setup: GameSetup, side: Side): OnIceEntry[] {
  const b = state.bench[side];
  const n = skaterCount(state, side);
  const kind = deploymentFor(state, side);
  const list = listOf(state, setup, side);
  if (b.special.kind === kind && validFor(state, list, n)) return list.map((e) => ({ slot: e.slot, id: e.id }));
  // Not yet deployed: what the change to it will send (startSwitch).
  const probe = { ...state, bench: { ...state.bench, [side]: switched(b, kind) } } as GameState;
  return (freshList(probe, setup, side, n) ?? listOf(probe, setup, side)).map((e) => ({ slot: e.slot, id: e.id }));
}

/** A copy of bench `b` as it is once the deployment has changed to `kind` (startSwitch's choices, nothing stored). */
function switched(b: BenchState, kind: Deployment): BenchState {
  if (b.special.kind === kind) return { ...b, deployed: null };
  if (kind === 'lines') {
    return { ...b, deployed: null, special: { ...b.special, kind }, forwards: { ...b.forwards, cur: behind('forwards', b.forwards) }, defence: { ...b.defence, cur: behind('defence', b.defence) } };
  }
  return { ...b, deployed: null, special: { ...b.special, kind, cur: 0 } };
}

/** `list` has `n` men and nobody in the box, and a man in slot X only when `n` is more than the box allows (Task 3). */
function validFor(state: GameState, list: OnIceEntry[], n: number): boolean {
  if (list.length !== n) return false;
  for (const e of list) if (inBox(state, e.id) || (e.slot === 'X' && n <= skatersOf(state, skaterById(state, e.id).side))) return false;
  return true;
}

/** Everyone in `list` is on the ice in his slot, not leaving, and nobody else of `side` is on. */
function aligned(state: GameState, side: Side, list: OnIceEntry[]): boolean {
  if (state.onIce[side].length !== list.length) return false;
  for (const e of list) {
    const s = skaterById(state, e.id);
    if (!s.onIce || s.leaving || s.slot !== e.slot) return false;
  }
  return true;
}

/** A change of the whole deployment may start: on the fly when a line could change (mayChangeOnTheFly); at a stoppage unless `side` iced the puck. */
function maySwitch(state: GameState, side: Side, carrierSide: Side | null): boolean {
  return state.phase === 'live' ? mayChangeOnTheFly(state, side, carrierSide) : state.noChange !== side;
}

/**
 * One tick of `side`'s bench when the plain rotation does not hold (benchTick): a man in a box, a special-teams unit, a
 * deployment with fewer men or a substitute, or a deployment change under way.
 *
 * - When what is deployed no longer fits (another kind is called for, or its list has a man in the box or the wrong
 *   number of men), the whole deployment changes as soon as a change may start (maySwitch): running changes are called
 *   off and the team changes as one (startSwitch).
 * - Changes under way go on.
 * - Once nothing is changing: if the men on the ice are not the deployment (a man out of the box, a change cut short),
 *   the team realigns as one; else the lines rotate as at 5-on-5 and a special-teams unit makes way for the next of its
 *   kind after TUNING.units.shiftSeconds (half of it at a stoppage) or when it is tired.
 */
function situationTick(state: GameState, setup: GameSetup, side: Side, dt: number, now: number, carrierSide: Side | null, out: GameEvent[]): void {
  const bench = state.bench[side], sp = bench.special;
  const live = state.phase === 'live';
  if (live && sp.kind === 'lines') { bench.forwards.toi[bench.forwards.cur]! += dt; bench.defence.toi[bench.defence.cur]! += dt; }
  // The goalie wanted back (Task 3): the extra man goes off first, and the goalie goes in when he is off.
  if (!state.goalies[side].inNet && !bench.goaliePulled) extraOff(state, setup, side, false);
  const kind = deploymentFor(state, side);
  const n = skaterCount(state, side);
  fitCount(state, setup, side);
  const valid = sp.kind === kind && validFor(state, listOf(state, setup, side), n);
  const may = maySwitch(state, side, carrierSide);
  if (!valid && may) { startSwitch(state, setup, side, kind, n, now, out); return; }
  if (sp.changing) { continueList(state, setup, side, 'all', sp, now, false); return; }
  let changing = false;
  for (const unit of UNITS) {
    const b = bench[unit];
    if (b.changing) { continueAny(state, setup, side, unit, b, now, false); changing = true; }
  }
  if (changing) return;
  // A man short with no change running (a man out of the box who went to his bench, a change cut short): men of the
  // deployment step on until the side has its count, change allowed or not; nobody is sent off.
  if (state.onIce[side].length < n) { fillUp(state, setup, side, now); return; }
  if (!valid) return;
  const list = listOf(state, setup, side);
  if (!aligned(state, side, list)) {
    if (may) { sp.changing = true; continueList(state, setup, side, 'all', sp, now, false); }
    return;
  }
  // Back to the plain lines, every man on in his own slot and nothing changing: the rotation as before the penalties
  // round takes over (benchTick). Only from here: its change mechanics assume every man is in his line's slot.
  if (bench.deployed !== null && sp.kind === 'lines' && isRaw(state, setup, side, list)) { bench.deployed = null; return; }
  if (sp.kind === 'lines') {
    for (const unit of UNITS) {
      const b = bench[unit];
      if (!b.changing && isDue(state, setup, side, unit, b, now, bench[unit === 'forwards' ? 'defence' : 'forwards'].changing, carrierSide)) {
        startChange(state, setup, side, unit, b, now, out, true);
      }
    }
  } else if (isDueSpecial(state, setup, side, sp, now, carrierSide)) startSpecial(state, setup, side, now, out);
}

/**
 * Restores the deployment invariant (fitList) after an event broke it: the list no longer has strengthOf's count or
 * holds a man in the box. The listed men still eligible are kept (`prefer`, a man just out of the box, is added first
 * if there is room). A change of kind still waits for a change to be allowed (situationTick, startSwitch); a change
 * already under way goes on towards a list of the right size, so it never sends off a man the side needs nor puts one
 * too many on. While the list holds, nothing is rebuilt.
 */
function fitCount(state: GameState, setup: GameSetup, side: Side, prefer: string | null = null): void {
  const n = skaterCount(state, side);
  const list = listOf(state, setup, side);
  if (validFor(state, list, n)) return;
  const fitted = fitList(state, setup, side, list, n, prefer);
  state.bench[side].deployed = fitted;
}

/** Men of the deployment not on the ice step on at the door, each into his slot (or a free one of his kind), until `side` has its count. */
function fillUp(state: GameState, setup: GameSetup, side: Side, now: number): void {
  const n = onIceCap(state, side);
  const door = BENCH_DOORS[side];
  for (const e of listOf(state, setup, side)) {
    if (state.onIce[side].length >= n || !doorClear(state, door)) return;
    const man = skaterById(state, e.id);
    if (man.onIce || inBox(state, e.id)) continue;
    const slot = slotTaken(state, side, e.slot) ? FREE_SLOTS[kindOfMan(setup, side, e.id)].find((x) => !slotTaken(state, side, x)) : e.slot;
    if (slot !== undefined) stepOn(state, man, slot, door, now);
  }
}

/**
 * The deployment changes to `kind` (or, the same kind, is worked out afresh for `n` men and the box): to the lines, each
 * of the line and the pair furthest behind its share comes on; to a special-teams kind, its first unit. Any change under
 * way is called off; the whole team changes towards the new list at once. A change of kind is a `lineChange` event.
 */
function startSwitch(state: GameState, setup: GameSetup, side: Side, kind: Deployment, n: number, now: number, out: GameEvent[]): void {
  const bench = state.bench[side], sp = bench.special;
  const changed = sp.kind !== kind;
  if (changed) {
    const next = switched(bench, kind);
    sp.kind = kind;
    sp.cur = next.special.cur;
    sp.shiftStart = now;
    if (kind === 'lines') {
      bench.forwards.cur = next.forwards.cur;
      bench.defence.cur = next.defence.cur;
      bench.forwards.shiftStart = bench.defence.shiftStart = now;
    }
  }
  bench.deployed = freshList(state, setup, side, n);
  bench.forwards.changing = false;
  bench.defence.changing = false;
  sp.changing = true;
  if (changed) {
    out.push(gameEvent(state, {
      type: 'lineChange', side, playerId: null, otherId: null, pos: BENCH_DOORS[side],
      detail: { unit: kind, from: -1, to: kind === 'lines' ? bench.forwards.cur : sp.cur, onTheFly: state.phase === 'live', phase: phaseFor(state, side) },
    }));
  }
  continueList(state, setup, side, 'all', sp, now, false);
}

/** A special-teams unit is due a change (as isDue for a line: its kind's shift length, or tired, and only when a change may start). */
function isDueSpecial(state: GameState, setup: GameSetup, side: Side, sp: SpecialBench, now: number, carrierSide: Side | null): boolean {
  const shift = now - sp.shiftStart;
  if (shift <= 0 || sp.kind === 'lines') return false;
  if (unitsFor(setup[side])[sp.kind].length < 2) return false;
  const live = state.phase === 'live';
  if (live) { if (!mayChangeOnTheFly(state, side, carrierSide)) return false; } else if (state.noChange === side) return false;
  const limit = TUNING.units.shiftSeconds[sp.kind];
  if (shift >= (live ? limit : limit * STOPPAGE_SHIFT_FRACTION)) return true;
  const a = unitIndex(side, 'forwards'), d = unitIndex(side, 'defence');
  const heads = headCount[a]! + headCount[d]!;
  return heads > 0 && (energySum[a]! + energySum[d]!) / heads < F.tired;
}

/** The next unit of the kind on: a `lineChange` event, the whole team changing towards it. */
function startSpecial(state: GameState, setup: GameSetup, side: Side, now: number, out: GameEvent[]): void {
  const bench = state.bench[side], sp = bench.special;
  if (sp.kind === 'lines') return;
  const from = sp.cur;
  sp.cur = (from + 1) % unitsFor(setup[side])[sp.kind].length;
  sp.shiftStart = now;
  const next = freshList(state, setup, side, skaterCount(state, side));
  // With men in the box the next unit can come out as the same men (its own men replaced by the ones on now): no
  // change, the shift starts again.
  const cur = listOf(state, setup, side);
  if (next !== null && next.length === cur.length && next.every((e) => cur.some((c) => c.id === e.id))) { sp.cur = from; return; }
  bench.deployed = next;
  sp.changing = true;
  out.push(gameEvent(state, {
    type: 'lineChange', side, playerId: null, otherId: null, pos: BENCH_DOORS[side],
    detail: { unit: sp.kind, from, to: sp.cur, onTheFly: state.phase === 'live', phase: phaseFor(state, side) },
  }));
  continueList(state, setup, side, 'all', sp, now, false);
}

/** A line or pair change goes on: as before the penalties round for the plain lines, else towards the deployment list. */
function continueAny(state: GameState, setup: GameSetup, side: Side, unit: Unit, b: BenchUnit, now: number, force: boolean): void {
  if (state.bench[side].deployed === null && state.box.home.length === 0 && state.box.away.length === 0) continueChange(state, setup, side, unit, b, now, force);
  else continueList(state, setup, side, unit, b, now, force);
}

/**
 * continueChange towards `side`'s deployment list (listOf) for the men of `group` (by slot; `all`: the whole team): a man
 * on the ice in the group but not in the list goes to the door and comes off as there; a man in the list who was
 * leaving stays on; men in the list already on the ice take their slots in it (all at once, once nobody else holds
 * them); a man in the list on the bench steps on at the door into his slot as there, but never one in the box, and never
 * one too many: only while fewer of `side` are on the ice than the list holds and strengthOf allows. The list is first
 * kept at the count (fitCount).
 */
function continueList(state: GameState, setup: GameSetup, side: Side, group: Group, b: { changing: boolean }, now: number, force: boolean): void {
  fitCount(state, setup, side);
  const list = listOf(state, setup, side);
  const cap = Math.min(list.length, onIceCap(state, side));
  const door = BENCH_DOORS[side];
  let busy = false;
  for (const s of state.skaters) {
    if (!s.onIce || s.side !== side || !inGroup(group, s.slot)) continue;
    // A man the list wants (in any slot) is never sent off.
    let wanted = false;
    for (const e of list) if (e.id === s.id) { wanted = true; break; }
    // (Not the extra man going off for his goalie, Task 3: extraOff has him.)
    if (wanted) { if (s.leaving && !extraGoingOff(state, s)) rejoin(state, s); continue; }
    if (!s.leaving) {
      if ((s.id === state.carrierId || inBoardBattle(state, s)) && !force) { busy = true; continue; }
      s.leaving = true;
      holdJob(state, indexOf(state, s.id), 'change', null, 'stop');
      if (state.pendingPass !== null && state.pendingPass.toId === s.id) state.pendingPass = null;
    }
    if (force || hypot2(s.pos.x - door.x, s.pos.y - door.y) <= DOOR_REACH) comeOff(state, s, door);
    else {
      s.target.x = door.x;
      s.target.y = door.y;
      s.faceTarget = null;
      s.speedCap = TUNING.effort.sprint;
      busy = true;
    }
  }
  // Every group relabels (a defence-only change once waited forever for a slot its own man held).
  if (!relabel(state, side, list)) busy = true;
  for (const e of list) {
    if (!inGroup(group, e.slot)) continue;
    const on = skaterById(state, e.id);
    if (on.onIce || inBox(state, e.id)) continue;
    if (state.onIce[side].length >= cap || slotTaken(state, side, e.slot) || (!force && !doorClear(state, door))) { busy = true; continue; }
    stepOn(state, on, e.slot, door, now);
  }
  if (!busy) b.changing = false;
}

/**
 * The men of `list` on the ice (not leaving) in another slot than the list's take theirs, together, as soon as no one
 * else holds those slots (a man on his way off still holds his; men moving into each other's slots swap). Each move
 * that can be made is made: one blocked man (his slot held by a man who cannot leave yet, a puck carrier) does not
 * hold up the rest. Returns false while any is still waiting.
 */
function relabel(state: GameState, side: Side, list: OnIceEntry[]): boolean {
  let moves: { s: SkaterState; slot: Position }[] = [];
  for (const e of list) {
    const s = skaterById(state, e.id);
    if (s.onIce && !s.leaving && s.slot !== e.slot) moves.push({ s, slot: e.slot });
  }
  if (moves.length === 0) return true;
  const all = moves.length;
  for (;;) {
    const ok = moves.filter((m) => {
      for (const o of state.skaters) if (o.onIce && o.side === side && o.slot === m.slot && !moves.some((x) => x.s === o)) return false;
      return true;
    });
    if (ok.length === moves.length) break;
    moves = ok;
  }
  for (const m of moves) m.s.slot = m.slot;
  return moves.length === all;
}

/** A man on his way off who is wanted after all stays on: his plan starts afresh, as a man stepping on (stepOn). */
function rejoin(state: GameState, s: SkaterState): void {
  s.leaving = false;
  holdJob(state, indexOf(state, s.id), state.phase === 'live' ? 'change' : 'lineUp', 'steppedOn');
}

/**
 * `id`, whose penalty is over (strength.ts boxTick, releaseOnGoal), leaves the box: while his side has fewer men on the
 * ice than it may (strengthOf), he steps on at his box door (BOX_DOORS) as a man stepping on at the bench does (stepOn:
 * set and square, a fresh body, his plan afresh: no job until the next assignment), into an empty slot of his kind
 * (forward: C, LW, RW; defenceman: LD, RD; then any); otherwise (a third penalty starting in his place) he goes to his
 * bench. The deployment list takes him at once (fitCount: the invariant), and changes round him as soon as a change may
 * start (situationTick).
 */
export function leaveBox(state: GameState, setup: GameSetup, id: string): void {
  const s = skaterById(state, id);
  if (s.onIce || inBox(state, id)) return;
  const side = s.side;
  if (state.onIce[side].length >= onIceCap(state, side)) {
    const door = BENCH_DOORS[side];
    s.pos = { x: door.x, y: door.y };
    s.target = { x: door.x, y: door.y };
    return;
  }
  const slot = FREE_SLOTS[kindOfMan(setup, side, id)].find((x) => !slotTaken(state, side, x));
  if (slot === undefined) return;
  stepOn(state, s, slot, BOX_DOORS[side], gameSeconds(state));
  // He is on: the deployment, one short now, takes him first (fitList), so no change under way sends him off.
  fitCount(state, setup, side, id);
}

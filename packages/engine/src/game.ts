import { clearPlayerCaches } from './caches';
import { blockPickup as blockPickup_, recordTouch as recordTouch_, tryIntercept as tryIntercept_, tryKnockDown as tryKnockDown_ } from './actions';
import { bladePos as bladePos_ } from './blade';
import { comesFromBehind as comesFromBehind_, receiveChance as receiveChance_, receiverContest as receiverContest_ } from './passing';
import { BENCH_DOORS as BENCH_DOORS_, benchTick as benchTick_, finishChanges as finishChanges_, initialBench as initialBench_, initialSpecial, leaveBox as leaveBox_ } from './bench';
import { BOX_DOORS, boxTick as boxTick_ } from './strength';
import { netPushOn as netPushOn_, pruneContacts as pruneContacts_, regather as regather_, type ContactCtx } from './contact';
import { type EngagedPair, resolveBodies as resolveBodies_, resolveGoalies as resolveGoalies_, routeAroundDown as routeAroundDown_, routeAroundGoalies as routeAroundGoalies_, routeAroundMoving as routeAroundMoving_, meetTime as meetTime_ } from './bodies';
import { brainTick as brainTick_ } from './brain';
import { checkTick as checkTick_ } from './check';
import { resolveTactics } from './tactics';
import { pickupReachOf } from './engage-state';
import { BRAIN_INTERVAL_TICKS, DT as DT_, PERIOD_SECONDS as PERIOD_SECONDS_, PERIODS as PERIODS_ } from './constants';
import { clearContests as clearContests_, contestEndEvent as contestEndEvent_, contestTick as contestTick_, puckHeldByContest as puckHeldByContest_, type ContestRef } from './contests/core';
import { gameEvent as gameEvent_ } from './events';
import { dropPuck as dropPuck_, FACEOFF_MAX_SECONDS as FACEOFF_MAX_SECONDS_, FACEOFF_MIN_SECONDS as FACEOFF_MIN_SECONDS_, linedUp as linedUp_, lineupTick as lineupTick_, restPuck as restPuck_, setupFaceoff as setupFaceoff_, snapToLineup as snapToLineup_ } from './faceoff';
import { engagementTick as engagementTick_, engageSpeedFactor as engageSpeedFactor_, whistleEngagements as whistleEngagements_ } from './engagements';
import { loadOf as loadOf_ } from './engage-state';
import { goaliePlaysPass as goaliePlaysPass_, goalieTick as goalieTick_, putInCrease, scoreFacedShot as scoreFacedShot_, whistleFacedShot as whistleFacedShot_ } from './goalie';
import { moveLoosePuck as moveLoosePuck_, trackShot as trackShot_ } from './shots';
import type { PuckEvent } from './puck';
import { callFoul as callFoul_, puckOutOfPlay as puckOutOfPlay_, refereeTick as refereeTick_ } from './referee';
import { carryStep as carryStep_, clipToNets as clipToNets_, FACEOFF_DOTS as FACEOFF_DOTS_, inNetFrame as inNetFrame_, RINK as RINK_, resolveBoards as resolveBoards_, resolveNets as resolveNets_, routeAroundNets as routeAroundNets_ } from './rink';
import { createRng as createRng_, restoreRng as restoreRng_, type Rng } from './rng';
import { TUNING as TUNING_ } from './tuning';
import { initialBody, movementOf as movementOf_, stepSkater as stepSkater_, type Drive, type Movement } from './skating';
import { buildResult as buildResult_ } from './stats';
import { confirmTurnover as confirmTurnover_, stripPickup as stripPickup_ } from './turnovers';
import { assignJobs as assignJobs_, driveOf as driveOf_, isTiedUp as isTiedUp_, steeredByContest as steeredByContest_ } from './team-play';
import { initialPlans as initialPlans_, initialTeamPhase as initialTeamPhase_ } from './commit';
import type {
  ContactAmounts, ContestState, GameEvent, GameResult, GameSetup, GameState, GoalieState, Landing, PlayerDef, Position, ShotInFlight, Side, SkaterState, Tactics,
} from './types';
import { validateSetup as validateSetup_ } from './validate';
import { dist as dist_, hypot2 as hypot2_, segDistXY as segDistXY_, type Vec2 } from './vec';
import { datan2 as datan2_, dcos as dcos_, dsin as dsin_ } from './dmath';
import { goalieOf, PUCK_RADIUS as PUCK_RADIUS_, SIDES as SIDES_ } from './util';
// Local bindings of the imports used in hot paths (a call through an imported binding costs more under the test runner).
const blockPickup = blockPickup_;
const bladePos = bladePos_;
const comesFromBehind = comesFromBehind_;
const receiveChance = receiveChance_;
const receiverContest = receiverContest_;
const recordTouch = recordTouch_;
const tryIntercept = tryIntercept_;
const tryKnockDown = tryKnockDown_;
const BENCH_DOORS = BENCH_DOORS_;
const benchTick = benchTick_;
const finishChanges = finishChanges_;
const initialBench = initialBench_;
const leaveBox = leaveBox_;
const boxTick = boxTick_;
const resolveBodies = resolveBodies_;
const resolveGoalies = resolveGoalies_;
const routeAroundGoalies = routeAroundGoalies_;
const brainTick = brainTick_;
const checkTick = checkTick_;
const DT = DT_;
const PERIOD_SECONDS = PERIOD_SECONDS_;
const PERIODS = PERIODS_;
const clearContests = clearContests_;
const contestEndEvent = contestEndEvent_;
const contestTick = contestTick_;
const puckHeldByContest = puckHeldByContest_;
const gameEvent = gameEvent_;
const dropPuck = dropPuck_;
const FACEOFF_MAX_SECONDS = FACEOFF_MAX_SECONDS_;
const FACEOFF_MIN_SECONDS = FACEOFF_MIN_SECONDS_;
const linedUp = linedUp_;
const lineupTick = lineupTick_;
const restPuck = restPuck_;
const setupFaceoff = setupFaceoff_;
const snapToLineup = snapToLineup_;
const goalieTick = goalieTick_;
const goaliePlaysPass = goaliePlaysPass_;
const engagementTick = engagementTick_;
const engageSpeedFactor = engageSpeedFactor_;
const loadOf = loadOf_;
const whistleEngagements = whistleEngagements_;
const scoreFacedShot = scoreFacedShot_;
const whistleFacedShot = whistleFacedShot_;
const trackShot = trackShot_;
const moveLoosePuck = moveLoosePuck_;
const refereeTick = refereeTick_;
const puckOutOfPlay = puckOutOfPlay_;
const callFoul = callFoul_;
const clipToNets = clipToNets_;
const FACEOFF_DOTS = FACEOFF_DOTS_;
const RINK = RINK_;
const resolveBoards = resolveBoards_;
const resolveNets = resolveNets_;
const routeAroundNets = routeAroundNets_;
// (Task 13 perf: the contact-and-flow imports read through local bindings too, as the rest: an imported binding is a getter call.)
const routeAroundDown = routeAroundDown_;
const routeAroundMoving = routeAroundMoving_;
const meetTime = meetTime_;
const netPushOn = netPushOn_;
const pruneContacts = pruneContacts_;
const regather = regather_;
const carryStep = carryStep_;
const createRng = createRng_;
const restoreRng = restoreRng_;
const TUNING = TUNING_;
const movementOf = movementOf_;
const stepSkater = stepSkater_;
const buildResult = buildResult_;
const confirmTurnover = confirmTurnover_;
const stripPickup = stripPickup_;
const assignJobs = assignJobs_;
const driveOf = driveOf_;
const isTiedUp = isTiedUp_;
const steeredByContest = steeredByContest_;
const initialPlans = initialPlans_;
const initialTeamPhase = initialTeamPhase_;
const validateSetup = validateSetup_;
const dist = dist_;
const hypot2 = hypot2_;
const segDistXY = segDistXY_;
const datan2 = datan2_;
const dcos = dcos_;
const dsin = dsin_;
const PUCK_RADIUS = PUCK_RADIUS_;
const inNetFrame = inNetFrame_;
const SIDES = SIDES_;

export type Game = {
  readonly state: GameState;
  readonly done: boolean;
  step(): void;
  /** Events emitted since the last drain; clears that buffer. */
  drainEvents(): GameEvent[];
  result(): GameResult;
};

const PERIOD_TICKS = Math.round(PERIOD_SECONDS / DT);
const STOPPED_SECONDS = 1.5;
/** While play is stopped a skater in a goalie's way is moved out at most this far (m) a tick (bodies.ts resolveGoalies). */
const STOPPED_PUSH = TUNING_.builder.stoppedPush;
/** A loose puck is taken with the blade within his pickup reach of it (engage-state.ts pickupReachOf), or in his feet: his centre within IN_FEET (m). */
const IN_FEET = 0.45;
/** A puck in his feet goes to his stick only from within this far (m) of the blade (the most a pickup moves it). */
// Task 14 (thin guard): 1.0, not the 1.2 m no-teleport bar itself: he moves on the tick he takes it, so a kick from exactly 1.2 m read up to 1.3 m.
const MAX_KICK = 1.0;
/** The carried puck moves at most the carrier's own travel plus CARRY_TURN (m) a tick, and never more than CARRY_STEP (m). */
const CARRY_TURN = 0.2;
// Task 14 (Task 13b review, Minor 2): re-derived for real speeds from speed x DT: the fastest skater there is (a 99
// Burner, 11.28 m/s) travels 0.376 m a tick and nobody on his feet is above his top speed (skating.ts), so 0.4 m is
// his travel plus 0.024 m: the cap binds only on a blade swinging round (CARRY_TURN), never on straight skating.
const CARRY_STEP = 0.4;
const takenScratch = { x: 0, y: 0 };
const overFrameScratch = { x: 0, y: 0 };
const goalieLeg = { x: 0, y: 0 };
/** The point of the segment (ax, ay)-(bx, by) nearest (px, py), written into `out`. */
function nearestOnSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number, out: { x: number; y: number }): { x: number; y: number } {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let u = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  out.x = ax + dx * u; out.y = ay + dy * u;
  return out;
}
const PICKUP_MAX_SPEED = 12;
/** A loose puck higher than this (m) is out of a skater's reach: nobody takes it until it comes down. */
const PICKUP_MAX_Z = 1.6;
const HARD_CLEAR_LAND = TUNING.hardClear.landKeep;
/** A pass that comes off his stick (a bobble) leaves at BOBBLE_SPEED m/s, turned by up to BOBBLE_TURN rad. */
const BOBBLE_SPEED: [number, number] = [2, 4];
const BOBBLE_TURN = 1;
const EPS = 1e-9;
/** Scratch velocity for clamping the carried puck (its velocity is the carrier's, not bounced). */
const noVel = { x: 0, y: 0 };
/** Scratch: a skater's blade. */
const bladeScratch = { x: 0, y: 0 };
const NO_IDS: string[] = [];
const NO_PUCK_EVENTS: PuckEvent[] = [];
/** Where the puck went out of play in this step's puck events, or null. */
function outOfPlayIn(evs: readonly PuckEvent[]): 'glass' | 'netting' | 'bench' | null {
  for (const e of evs) if (e.kind === 'outOfPlay') return e.where;
  return null;
}
/** A skater routes round a net frame grown by his radius plus ROUTE_SLACK (m), via a corner ROUTE_ROUND (m) further out. */
const ROUTE_SLACK = 0.05;
const ROUTE_ROUND = 0.4;
/** Nobody whose position and target are both nearer centre ice than this (m) can have a net frame in his way. */
const ROUTE_CLEAR_X = RINK.goalLineX - 1;

/**
 * The energy his Movement is built from: 1 at 0.5 and above (where energy does not affect skating), else energy to the
 * nearest 0.005, so tired legs slow him without rebuilding his Movement every tick.
 */
const legs = (energy: number): number => (energy >= 0.5 ? 1 : Math.round(energy * 200) / 200);

const homeDirFor = (period: number): 1 | -1 => (period % 2 === 1 ? 1 : -1);

function goalieAt(id: string, dir: 1 | -1, tick: number): GoalieState {
  return { id, pos: { x: -dir * (RINK.goalLineX - 0.6), y: 0 }, vel: { x: 0, y: 0 }, facing: dir === 1 ? 0 : Math.PI, pose: 'stance', poseT: 0, poseSince: tick, inNet: true };
}

function initialState(setup: GameSetup): GameState {
  const skaters: SkaterState[] = [];
  const onIce = { home: [] as string[], away: [] as string[] };
  for (const side of SIDES) {
    const lines = setup[side].lines;
    const slotOf = new Map<string, Position>();
    const [lw, c, rw] = lines.forwards[0]!;
    const [ld, rd] = lines.defence[0]!;
    slotOf.set(lw, 'LW').set(c, 'C').set(rw, 'RW').set(ld, 'LD').set(rd, 'RD');
    for (const p of setup[side].players) {
      if (p.position === 'G') continue;
      const slot = slotOf.get(p.id) ?? null;
      const b = BENCH_DOORS[side];
      skaters.push({
        id: p.id, side, slot, pos: { x: b.x, y: b.y }, vel: { x: 0, y: 0 }, facing: 0, target: { x: b.x, y: b.y },
        faceTarget: null, mode: 'forward', speedCap: 1, energy: 1, onIce: slot !== null, leaving: false, downT: 0, contestId: null, shiftStart: 0, toiTicks: 0,
      });
      if (slot !== null) onIce[side].push(p.id);
    }
  }
  const dir = homeDirFor(1);
  return {
    tick: 0, period: 1, clock: PERIOD_SECONDS, phase: 'faceoffSetup', phaseT: 0,
    attackDir: { home: dir, away: dir === 1 ? -1 : 1 },
    puck: { pos: { x: 0, y: 0 }, z: 0, vel: { x: 0, y: 0 }, vz: 0 },
    carrierId: null, lastTouch: null, possession: null, skaters,
    goalies: { home: goalieAt(setup.home.lines.goalie, dir, 0), away: goalieAt(setup.away.lines.goalie, dir === 1 ? -1 : 1, 0) },
    contests: [], score: { home: 0, away: 0 }, faceoffSpot: { x: 0, y: 0 }, onIce, pickupBlock: null, pendingPass: null,
    shotInFlight: null, teamJump: { home: 0, away: 0 }, goalieNight: { home: 0, away: 0 }, screenedUntilTick: { home: 0, away: 0 }, touches: { side: null, ids: [], ticks: [] },
    lastAttackTouch: { home: null, away: null }, noChange: null, delayedOffside: null, icingWatch: null, hardClear: null, lastPlayedAt: null,
    lastRelease: null, foul: null, contestCooldowns: [], tiedUpUntil: [], staggered: [], engagements: [], reboundEdge: null, turnoverWatch: null, lastSave: null,
    bench: initialBench(setup),
    box: { home: [], away: [] },
    plans: initialPlans(skaters.length),
    carrierPlan: null,
    bodies: skaters.map(() => initialBody()),
    contacts: [],
    checks: [],
    strip: null,
    oneTimerTaken: null,
    teamPhase: initialTeamPhase(),
    seed: setup.seed,
    rng: [0, 0, 0, 1],
  };
}

/** Teams take their ends for `period`, every skater fully rested, and skate to their line-up for the centre-ice draw. */
function startPeriod(state: GameState, period: number): void {
  const dir = homeDirFor(period);
  state.period = period;
  state.clock = PERIOD_SECONDS;
  state.attackDir = { home: dir, away: dir === 1 ? -1 : 1 };
  for (const side of SIDES) {
    // A pulled goalie (penalties round, Task 3) stays out over the break, at his bench door; the coach puts him back.
    const was = state.goalies[side];
    const g = goalieAt(was.id, state.attackDir[side], state.tick);
    if (!was.inNet) { g.inNet = false; g.pos = { x: BENCH_DOORS[side].x, y: BENCH_DOORS[side].y }; }
    state.goalies[side] = g;
  }
  state.lastTouch = null;
  state.pickupBlock = null;
  state.pendingPass = null;
  for (const s of state.skaters) s.energy = 1; // rested over the intermission
  for (const b of state.bodies) b.wind = 1; // and his breath back
  restPuck(state);
  setupFaceoff(state, FACEOFF_DOTS.centre);
}

/** x + 0 is x, except that -0 becomes +0. */
const z = (v: { x: number; y: number }): void => { v.x += 0; v.y += 0; };

/**
 * Turns every -0 in the moving parts of the state into +0 (velocities pick up -0 from products like 0 * -0.4). JSON
 * drops the sign of zero, so this keeps a state that has been through JSON identical to the one that has not.
 */
function noNegativeZero(state: GameState, wasOn: boolean[]): void {
  const sk = state.skaters, bodies = state.bodies;
  for (let k = 0; k < sk.length; k++) {
    // Speed (Task 1 of the penalties round): an off-ice man does not move. Only men on the ice now, or at the last pass
    // (who left this tick), are turned: once off he is left as the pass he went off on left him (his wind only climbs
    // on the bench, never to -0). `wasOn` starts all true, so the first pass of a game, new or restored, turns everyone.
    const s = sk[k]!;
    // (Checked: a man steps on through stepOn and onHisFeet, which set bal, spin, jolt and grip afresh, so he carries no
    // -0 onto the ice. Any other way back to the ice (later: from the penalty box) must turn his fields too.)
    if (!s.onIce && !wasOn[k]) continue;
    wasOn[k] = s.onIce;
    z(s.pos); z(s.vel); s.facing += 0;
    const b = bodies[k]!;
    b.bal += 0; b.spin += 0; b.wind += 0; b.grip += 0; z(b.jolt);
  }
  const p = state.puck;
  z(p.pos); z(p.vel); p.z += 0; p.vz += 0;
  z(state.goalies.home.pos); z(state.goalies.home.vel); state.goalies.home.facing += 0;
  z(state.goalies.away.pos); z(state.goalies.away.vel); state.goalies.away.facing += 0;
  for (const c of state.contacts) {
    z(c.n); z(c.point);
    c.closing += 0; c.impulse += 0; c.boards += 0; c.margin += 0; c.push += 0; c.pushA += 0; c.pushB += 0; c.u += 0; c.p += 0;
    zLanding(c.landA); zLanding(c.landB); zAmounts(c.amountsA); zAmounts(c.amountsB);
  }
}
const zLanding = (l: Landing): void => { l.front += 0; l.side += 0; l.back += 0; };
const zAmounts = (a: ContactAmounts): void => { a.dvx += 0; a.dvy += 0; a.turn += 0; a.bal += 0; a.wind += 0; a.grip += 0; };

/**
 * Engine-internal options (not exported from index.ts): `lookTicks`, how often the carrier looks for a decision point
 * (default BRAIN_INTERVAL_TICKS). For tests only: it is not in GameState, so a game restored with restoreGame looks at
 * the default interval whatever the game it was saved from used (Task 8 review, Minor 7).
 */
export type GameOptions = { lookTicks?: number };

/** A new game of `setup` (validated first: a bad setup throws a SetupError naming the problem). */
export function createGame(setup: GameSetup): Game {
  return createGameWith(setup, {});
}

/** createGame with engine-internal options (test/play.test.ts: the result does not depend on the look interval). */
export function createGameWith(setup: GameSetup, opts: GameOptions): Game {
  validateSetup(setup);
  // A new game starts from fresh derived caches (a def changed in place since the last game is read anew; caches.ts).
  clearPlayerCaches();
  const rng = createRng(setup.seed);
  const state = initialState(setup);
  // How each side comes out on the night: a team's jump and its goalie's form (no game is decided by ratings alone).
  state.teamJump = { home: rng.gauss() * TUNING.night.teamJumpSd, away: rng.gauss() * TUNING.night.teamJumpSd };
  state.goalieNight = { home: rng.gauss() * TUNING.night.goalieSd, away: rng.gauss() * TUNING.night.goalieSd };
  startPeriod(state, 1);
  snapToLineup(state); // the opening line-up; later draws wait for players to skate there
  state.rng = rng.getState();
  return run(setup, state, rng, [], opts);
}

/**
 * A game of `setup` that carries on from `state`, a snapshot of `game.state` taken between steps (it may have been
 * through JSON), with `eventsSoFar` the events up to then (`game.result().events`). It plays out exactly as the game
 * it was taken from. The state and events are copied; drainEvents hands out only events after the snapshot.
 * Throws if the setup is invalid or the state is not one of its games.
 */
export function restoreGame(setup: GameSetup, state: GameState, eventsSoFar: readonly GameEvent[]): Game {
  validateSetup(setup);
  clearPlayerCaches();
  const own = JSON.parse(JSON.stringify(state)) as GameState;
  checkStateFits(setup, own);
  fillMissing(own);
  const events = JSON.parse(JSON.stringify(eventsSoFar)) as GameEvent[];
  return run(setup, own, restoreRng(own.rng), events);
}

/** Throws unless `state` is a state of a game of `setup`: its seed, and the same skaters and goalies. */
function checkStateFits(setup: GameSetup, state: GameState): void {
  const skaters = [...setup.home.players, ...setup.away.players].filter((p) => p.position !== 'G').map((p) => p.id);
  const ids = Array.isArray(state.skaters) ? state.skaters.map((s) => s.id) : [];
  if (state.seed !== setup.seed) throw new Error(`state is from a game with seed ${String(state.seed)}, not ${setup.seed}`);
  if (ids.length !== skaters.length || ids.some((id, i) => id !== skaters[i])) throw new Error('state does not hold this setup\'s skaters');
  for (const side of SIDES) {
    if (!setup[side].players.some((p) => p.id === state.goalies?.[side]?.id && p.position === 'G')) throw new Error(`state's ${side} goalie is not in this setup`);
  }
  if (!Array.isArray(state.rng) || state.rng.length !== 4) throw new Error('state has no random-number state');
  if (state.bodies !== undefined && (!Array.isArray(state.bodies) || state.bodies.length !== ids.length)) throw new Error('state\'s bodies do not match its skaters');
}

/** A snapshot from before a piece of state existed gets that piece's initial value (contact and flow: bodies, contacts, checks). */
function fillMissing(state: GameState): void {
  const s = state as Partial<GameState>;
  s.bodies ??= state.skaters.map(() => initialBody());
  s.contacts ??= [];
  // (Task 7: each man's push in a contact.)
  for (const c of s.contacts) { c.pushA ??= 0; c.pushB ??= 0; c.checker ??= c.check ? c.driver : null; }
  s.checks ??= [];
  s.strip ??= null;
  // (Penalties round, Task 4: a foul seen and not yet called.)
  s.foul ??= null;
  if (state.icingWatch !== null) state.icingWatch.shortHanded ??= false;
  // (Penalties round, Task 2: the box, and the bench's deployment.)
  s.box ??= { home: [], away: [] };
  for (const side of SIDES) {
    const b = state.bench[side] as Partial<GameState['bench']['home']>;
    b.special ??= initialSpecial();
    b.deployed ??= null;
    b.offTick ??= {};
    b.onTick ??= {};
    // (Task 3: the pulled goalie.)
    b.goaliePulled ??= false;
    (state.goalies[side] as Partial<GoalieState>).inNet ??= true;
  }
}

function run(setup: GameSetup, state: GameState, rng: Rng, events: GameEvent[], opts: GameOptions = {}): Game {
  const lookTicks = opts.lookTicks ?? BRAIN_INTERVAL_TICKS;
  const defs = new Map<string, PlayerDef>();
  for (const side of SIDES) for (const p of setup[side].players) defs.set(p.id, p);
  // Each side's tactics, resolved once (Task 11: the optional fields take their defaults).
  const tactics: Record<Side, Tactics> = { home: resolveTactics(setup.home.tactics), away: resolveTactics(setup.away.tactics) };
  let drained = events.length;

  // Per-skater bookkeeping (derived, rebuilt on restore), parallel to state.skaters (whose order never changes).
  // Movement is rebuilt only when the skater's legs change (see legs()).
  const bodies = state.skaters.map((sk) => ({ def: defs.get(sk.id)!, legs: legs(sk.energy), move: movementOf(defs.get(sk.id)!, legs(sk.energy)) }));
  const bodyById = new Map(state.skaters.map((sk, i) => [sk.id, bodies[i]!]));
  /** noNegativeZero's record of who was on the ice at its last pass (all at first: the first pass turns everyone). */
  const normWasOn: boolean[] = state.skaters.map(() => true);
  const move = (id: string): Movement => bodyById.get(id)!.move;
  /** On-ice skaters, refilled in place each tick, their Movements and their indexes in state.skaters (same order). */
  const onIceList: SkaterState[] = [];
  const onIceMoves: Movement[] = [];
  const onIceIdx: number[] = [];
  /** Loose puck position before this tick's step (scratch). */
  const prevPuck = { x: 0, y: 0 };
  const onIceSkaters = (): SkaterState[] => {
    onIceList.length = 0;
    onIceMoves.length = 0;
    onIceIdx.length = 0;
    const all = state.skaters;
    for (let i = 0; i < all.length; i++) {
      const sk = all[i]!;
      if (!sk.onIce) continue;
      const b = bodies[i]!;
      const l = legs(sk.energy);
      if (b.legs !== l) { b.legs = l; b.move = movementOf(b.def, l); }
      onIceList.push(sk);
      onIceMoves.push(b.move);
      onIceIdx.push(i);
    }
    return onIceList;
  };
  const toiMap = (): Map<string, number> => {
    const m = new Map<string, number>();
    for (const sk of state.skaters) if (sk.toiTicks > 0) m.set(sk.id, sk.toiTicks * DT);
    return m;
  };

  /**
   * Movement (each skater driven as his plan says: driveOf), body separation, boards and net frames for the on-ice
   * skaters (onIceSkaters(), with onIceMoves). The goalies' bodies come after the goalies move (settle).
   */
  /** The contact model's context (contact.ts), one reused object: passed to resolveBodies on live ticks only. */
  const contactCtx: ContactCtx = { state, defs, rng, out: events, index: onIceIdx };

  function moveSkaters(skaters: SkaterState[], contact?: ContactCtx): void {
    // The net push against each man out-pushed in a contact touching last tick (Task 7 fix round 1: contact.ts netPushOn,
    // the rule pushedOn reads), the largest over push.ref, marked once per tick by skater index.
    let nHeld = 0;
    if (state.contacts.length > 0) {
      heldStamp++;
      for (const c of state.contacts) {
        if (c.push === 0) continue;
        const id = c.push > 0 ? c.b : c.a;
        const f = netPushOn(c, id, state.tick) / TUNING.contact.push.ref;
        if (f === 0) continue;
        const k = indexOfId.get(id)!;
        if (heldAt[k] !== heldStamp) { heldAt[k] = heldStamp; heldBy[k] = f; nHeld++; } else heldBy[k] = Math.max(heldBy[k]!, f);
      }
    }
    // The men down (fix round 1): the others skate round them.
    let nDown = 0;
    for (let i = 0; i < skaters.length; i++) {
      if (state.bodies[onIceIdx[i]!]!.legs !== 'down') continue;
      downAt[nDown] = skaters[i]!.pos; downR[nDown] = onIceMoves[i]!.radius; nDown++;
    }
    for (let i = 0; i < skaters.length; i++) {
      const s = skaters[i]!;
      // With a net frame in his way he skates for its corner; his target itself stays what it is.
      const t = s.target;
      const nearNet = s.pos.x >= ROUTE_CLEAR_X || s.pos.x <= -ROUTE_CLEAR_X || t.x >= ROUTE_CLEAR_X || t.x <= -ROUTE_CLEAR_X;
      if (nearNet) {
        routeAroundNets(s.pos, t, onIceMoves[i]!.radius + ROUTE_SLACK, ROUTE_ROUND, waypoint);
        // Against his own goalie's body he goes round it too (else the goalie and the frame can pin him in the crease).
        if (waypoint.x === t.x && waypoint.y === t.y) {
          goaliePair[0] = state.goalies.home; goaliePair[1] = state.goalies.away;
          // Task 14: and the way round the goalie may itself graze a post (a man beside the net heading across the
          // front: he stood against the post for a whole faceoff setup, seed 1): that leg goes round the frame too.
          if (routeAroundGoalies(s.pos, t, onIceMoves[i]!.radius, goaliePair, waypoint)) {
            goalieLeg.x = waypoint.x; goalieLeg.y = waypoint.y;
            routeAroundNets(s.pos, goalieLeg, onIceMoves[i]!.radius + ROUTE_SLACK, ROUTE_ROUND, waypoint);
          }
        }
      }
      const cap = s.speedCap;
      // In an engagement (Task 10): times 1 - TUNING.engage.slow * his tie.
      if (state.engagements.length > 0) s.speedCap *= engageSpeedFactor(state, s.id);
      // His body steps with him (contact and flow, Task 4): balance, spin and wind; downT is its reading.
      const body = state.bodies[onIceIdx[i]!]!;
      let routed = nearNet && (waypoint.x !== t.x || waypoint.y !== t.y);
      if (!routed && nDown > 0 && body.legs !== 'down' && routeAroundDown(s.pos, t, onIceMoves[i]!.radius, downAt, downR, nDown, waypoint)) routed = true;
      // Task 13 (behaviour change): in play, a man not going for another skates round him (avoidersOf, routeAroundMoving).
      if (!routed && contact !== undefined && body.legs !== 'down') {
        const nAv = avoidedBy(skaters, i);
        if (nAv > 0 && routeAroundMoving(s.pos, s.vel, t, onIceMoves[i]!.radius, avPos, avVel, avR, nAv, waypoint, avT)) routed = true;
      }
      // Out-pushed in a contact (Task 7) he regains no balance.
      const held = nHeld > 0 && heldAt[onIceIdx[i]!] === heldStamp ? heldBy[onIceIdx[i]!]! : 0;
      if (!routed) stepSkater(s, onIceMoves[i]!, DT, driveOf(state, s, onIceIdx[i]!), body, held);
      else {
        const tx = t.x, ty = t.y;
        t.x = waypoint.x; t.y = waypoint.y;
        stepSkater(s, onIceMoves[i]!, DT, routeDrive(driveOf(state, s, onIceIdx[i]!)), body, held);
        t.x = tx; t.y = ty;
      }
      s.speedCap = cap;
    }
    resolveBodies(skaters, move, onIceMoves, engagedPairs, engagedPairsOf(skaters), contact);
    // The stored spin holds its documented range: stepBody caps it before use, so clamping after the tick's contacts
    // plays identically (final review I1).
    if (contact) {
      const sm = TUNING.body.spinMax;
      for (let i = 0; i < skaters.length; i++) {
        const b = state.bodies[onIceIdx[i]!]!;
        if (b.spin > sm) b.spin = sm; else if (b.spin < -sm) b.spin = -sm;
      }
    }
    for (let i = 0; i < skaters.length; i++) {
      const s = skaters[i]!;
      const r = onIceMoves[i]!.radius;
      resolveBoards(s.pos, s.vel, r, 0);
      resolveNets(s.pos, s.vel, r);
    }
  }

  /** Per skater index: the moveSkaters call (heldStamp) on which he was found out-pushed, and the net push against him over push.ref (derived scratch, refilled per tick). */
  const heldAt: number[] = [];
  const heldBy: number[] = [];
  let heldStamp = 0;
  /** The men skater i skates round this tick (scratch, refilled by avoidedBy): positions, velocities, radii, and when he meets each (meetTime). */
  const avPos: Vec2[] = [];
  const avVel: Vec2[] = [];
  const avR: number[] = [];
  const avT: number[] = [];
  /**
   * Task 13 (behaviour change): the on-ice men skater i (on-ice index) goes round if his way meets theirs (TUNING.body.avoid):
   * none when he is the carrier, finishing a check or steered by a contest; else everyone on his feet but the man he
   * marks, the man finishing a check on him, a man he is engaged with, and, for an opponent, the carrier (pressing or
   * hitting him is the play). Returns how many (avPos, avVel, avR, avT filled).
   */
  function avoidedBy(skaters: SkaterState[], i: number): number {
    const s = skaters[i]!;
    if (s.id === state.carrierId) return 0;
    if (s.contestId !== null) for (const c of state.contests) if (c.id === s.contestId && !c.freeIds.includes(s.id)) return 0;
    for (const k of state.checks) if (k.hitterId === s.id) return 0;
    const plan = state.plans[onIceIdx[i]!]!;
    const mark = plan.follow === 'man' ? plan.markId : null;
    const horizon = TUNING.body.avoid.horizon;
    let n = 0;
    for (let j = 0; j < skaters.length; j++) {
      if (j === i) continue;
      const o = skaters[j]!;
      // (Task 13 perf: only a man he would meet within the horizon (routeAroundMoving's own test) is looked at further.)
      const tm = meetTime(s.pos, s.vel, onIceMoves[i]!.radius, o.pos, o.vel, onIceMoves[j]!.radius);
      if (!(tm < horizon)) continue;
      if (o.id === mark || state.bodies[onIceIdx[j]!]!.legs === 'down') continue;
      if (o.side !== s.side && o.id === state.carrierId) continue;
      let skip = false;
      for (const k of state.checks) if (k.hitterId === o.id && k.targetId === s.id) { skip = true; break; }
      if (!skip) for (const e of state.engagements) if ((e.a === s.id && e.b === o.id) || (e.b === s.id && e.a === o.id)) { skip = true; break; }
      if (skip) continue;
      avPos[n] = o.pos; avVel[n] = o.vel; avR[n] = onIceMoves[j]!.radius; avT[n] = tm; n++;
    }
    return n;
  }
  /** Where the men down are this tick and their radii (scratch, refilled by moveSkaters). */
  const downAt: Vec2[] = [];
  const downR: number[] = [];

  /** Engaged pairs as indexes into the on-ice list (Task 10), refilled in place each tick; onIceAt[i]: skater i's on-ice index. */
  const engagedPairs: EngagedPair[] = [];
  const onIceAt: number[] = [];
  const indexOfId = new Map(state.skaters.map((sk, i) => [sk.id, i]));
  function engagedPairsOf(skaters: SkaterState[]): number {
    const es = state.engagements;
    if (es.length === 0) return 0;
    onIceAt.length = state.skaters.length;
    for (let i = 0; i < onIceAt.length; i++) onIceAt[i] = -1;
    for (let k = 0; k < onIceIdx.length; k++) onIceAt[onIceIdx[k]!] = k;
    let n = 0;
    for (const e of es) {
      const i = onIceAt[indexOfId.get(e.a)!]!, j = onIceAt[indexOfId.get(e.b)!]!;
      if (i < 0 || j < 0 || skaters[i]!.id !== e.a) continue;
      const p = engagedPairs[n] ?? (engagedPairs[n] = { i: 0, j: 0, tieI: 0, tieJ: 0 });
      p.i = i; p.j = j; p.tieI = e.tieA; p.tieJ = e.tieB;
      n++;
    }
    return n;
  }

  const waypoint = { x: 0, y: 0 };
  /** The two goalies, read from the state on every use (a restored or reset state holds new goalie objects). */
  const goaliePair: GoalieState[] = [];
  const routed: Drive = { slow: 'coast', through: true };
  /** On the way round a net he skates through the corner, slowing only as his plan says. */
  const routeDrive = (d: Drive): Drive => { routed.slow = d.slow; return routed; };

  /**
   * After the goalies have moved: keeps the on-ice skaters (moved by moveSkaters) out of the goalies, and anyone a
   * goalie pushed inside the boards and out of the net frames again.
   */
  function settle(skaters: SkaterState[]): void {
    if (resolveGoalies(skaters, onIceMoves, goalieList(), state.phase === 'live' ? Infinity : STOPPED_PUSH) === 0) return;
    for (let i = 0; i < skaters.length; i++) {
      const s = skaters[i]!;
      const r = onIceMoves[i]!.radius;
      resolveBoards(s.pos, s.vel, r, 0);
      resolveNets(s.pos, s.vel, r);
    }
  }
  const goalies: GoalieState[] = [];
  const goalieList = (): GoalieState[] => { goalies.length = 0; goalies.push(state.goalies.home, state.goalies.away); return goalies; };

  /** The carried puck sits on his blade (blade.ts bladePos), on his side of a net frame and inside the boards. */
  function carryPuck(carrier: SkaterState): void {
    const p = state.puck;
    const t = bladePos(carrier.pos, carrier.facing, bodyById.get(carrier.id)!.def.shoots, bladeScratch);
    // On his side of a net frame (his body is kept out of the frame by resolveNets).
    clipToNets(carrier.pos, t, PUCK_RADIUS);
    // The puck follows the blade as he skates and turns, but never jumps: at most his own travel plus CARRY_TURN a tick,
    // and never more than CARRY_STEP (where the blade swings past a post, it slides round it).
    carryStep(p.pos, t, Math.min(CARRY_STEP, hypot2(carrier.vel.x, carrier.vel.y) * DT + CARRY_TURN), PUCK_RADIUS);
    p.pos.x = t.x;
    p.pos.y = t.y;
    p.vel.x = carrier.vel.x;
    p.vel.y = carrier.vel.y;
    p.z = 0;
    p.vz = 0;
    // Never inside a frame: out through its back or a side, the nearest (never into the goal mouth). It slides round a
    // frame, a step at a time, toward a blade on his side of it.
    outOfFrame(p.pos);
    noVel.x = 0;
    noVel.y = 0;
    resolveBoards(p.pos, noVel, PUCK_RADIUS, 0);
  }

  /** Whether `q` is inside a net frame grown by the puck's radius. */
  function inFrame(q: { x: number; y: number }): boolean {
    return inNetFrame(q, PUCK_RADIUS);
  }

  /** Moves `q`, when it is inside a net frame grown by the puck's radius, out through the nearest of its back and sides. */
  function outOfFrame(q: { x: number; y: number }): void {
    const end = q.x >= 0 ? 1 : -1;
    const x = q.x * end, r = PUCK_RADIUS;
    const front = RINK.goalLineX - r, back = RINK.goalLineX + RINK.netDepth + r, half = RINK.netHalfWidth + r;
    if (x <= front || x >= back || q.y <= -half || q.y >= half) return;
    const toBack = back - x, toSide = half - Math.abs(q.y);
    if (toBack <= toSide) q.x = back * end;
    else q.y = (q.y >= 0 ? 1 : -1) * half;
  }

  /**
   * A pass's receiver takes it when it came within TUNING.blade.pickupReach of his blade this tick (from `prev` to now),
   * at any speed, after one draw against receiveChance (passing.ts; contested by the nearest opponent to his blade,
   * receiverContest): on a miss it bobbles off his stick (2 to 4 m/s,
   * turned up to 1 rad), pendingPass.bobbled is set, he cannot touch it for RELEASE_NO_PICKUP_SECONDS, and his next
   * touch takes it with no draw. A loose puck slower than PICKUP_MAX_SPEED goes to the nearest eligible skater whose
   * blade it came within pickupReach of this tick, or whose centre it is within IN_FEET of. Eligible: not down, not
   * leaving, not steered by a contest, not blocked, his stick not tied up. Nobody takes a puck a board battle holds.
   */
  function tryPickup(skaters: SkaterState[], prev: { x: number; y: number }): void {
    if (puckHeldByContest(state)) return;
    const p = state.puck;
    // A puck over or inside a net frame (a shot over the bar coming down on the netting) is nobody's to take until it is
    // out: taken there, the carried puck was pushed out of the frame, a 1.1 m jump (close-out, seed 2).
    if (inFrame(p.pos)) return;
    const block = state.pickupBlock;
    const blocked = block !== null && state.tick < block.untilTick ? block.ids : NO_IDS;
    let best: SkaterState | null = null;
    const pass = state.pendingPass;
    if (pass !== null) {
      for (const s of skaters) {
        if (s.id !== pass.toId) continue;
        if (s.downT > 0 || s.leaving || steeredByContest(state, s) || blocked.includes(s.id) || isTiedUp(state, s.id)) break;
        const d = bodyById.get(s.id)!.def;
        const b = bladePos(s.pos, s.facing, d.shoots, bladeScratch);
        // (Task 7: his load, a tie or a push on him, loadOf.)
        const tie = loadOf(state, s.id);
        // (A tied-up receiver's reach is not cut, Task 10 review Important 2: the shorter reach is for loose pucks; his
        // catch is cut by receiveChance below, the chance the carrier's valuation sees.)
        if (segDistXY(b.x, b.y, prev.x, prev.y, p.pos.x, p.pos.y) > pickupReachOf(state, s.id, true)) break;
        if (!pass.bobbled) {
          const speed = hypot2(p.vel.x, p.vel.y);
          // An opponent on him as it arrives contests the catch.
          let near = Infinity;
          for (const o of skaters) if (o.side !== s.side && o.downT === 0) { const od = dist(o.pos, b); if (od < near) near = od; }
          if (!rng.chance(receiveChance(d, speed, comesFromBehind(s.facing, p.vel.x, p.vel.y), receiverContest(near, 0), tie))) {
            // Off his stick: it bobbles away, and he needs a moment to get to it.
            const a = datan2(p.vel.y, p.vel.x) + rng.range(-BOBBLE_TURN, BOBBLE_TURN), v = rng.range(BOBBLE_SPEED[0], BOBBLE_SPEED[1]);
            p.vel.x = dcos(a) * v;
            p.vel.y = dsin(a) * v;
            pass.bobbled = true;
            blockPickup(state, [s.id]);
            return;
          }
        }
        best = s;
        break;
      }
    }
    let takenAt: Vec2 | null = null;
    let passSide: Side | null = null;
    if (pass !== null) for (const k of state.skaters) if (k.id === pass.fromId) passSide = k.side;
    // (Task 14: nor a puck above PICKUP_MAX_Z: one coming down over the net at 2.7 m was taken by a man beside the
    // frame and put on the ice a metre away, the one hand-over over the 1.2 m bar left in 300 games.)
    // (Nor one that is over a net frame in the air: taken there it was put on the ice outside the frame, a metre away.)
    if (!best && hypot2(p.vel.x, p.vel.y) < PICKUP_MAX_SPEED && p.z <= PICKUP_MAX_Z && !(p.z > 0 && inFrame(p.pos))) {
      let bestD = Infinity;
      for (const s of skaters) {
        if (s.downT > 0 || s.leaving || steeredByContest(state, s) || blocked.includes(s.id) || isTiedUp(state, s.id)) continue;
        // A pass's receiver takes it only as a pass (above, with its draw) until it has come off his stick, and an
        // opponent only by picking it off (actions.ts tryIntercept, his one try).
        if (pass !== null && !pass.bobbled && (s.id === pass.toId || s.side !== passSide)) continue;
        const b = bladePos(s.pos, s.facing, bodyById.get(s.id)!.def.shoots, bladeScratch);
        // (Task 14: not with his blade inside a net frame: the puck he took there was put outside the frame, a metre away.)
        if (inFrame(b)) continue;
        let db = segDistXY(b.x, b.y, prev.x, prev.y, p.pos.x, p.pos.y);
        const dc = dist(s.pos, p.pos);
        // A tied-up man (Task 10) reaches less far for it: times 1 - TUNING.engage.limits.reach * his tie.
        const reach = pickupReachOf(state, s.id, false);
        // (Task 13 fix round, defect A: where its path this tick passed his blade over a net frame (sliding off the netting
        // on top), it cannot be taken there: only where the tick left it, off the frame. Taken over the frame it was put
        // outside the side netting, 2.1 m from him, in calibration game 30.)
        let atEnd = false;
        if (db <= reach && inFrame(nearestOnSeg(b.x, b.y, prev.x, prev.y, p.pos.x, p.pos.y, overFrameScratch))) { db = dist(b, p.pos); atEnd = true; }
        // In his feet he kicks it up to his stick: only when the blade is within MAX_KICK of it.
        const d = db <= reach ? db : dc <= IN_FEET && dist(b, p.pos) <= MAX_KICK ? dc : Infinity;
        if (d < bestD) {
          bestD = d; best = s;
          // Task 14 (thin guard, hand-overs at the 1.2 m bar): a puck his blade reached on its way this tick is taken
          // where it passed his blade, the point of its path nearest it, not where the tick would have left it (a puck
          // coming off the boards at speed was "taken" up to 1.3 m past his blade and then carried back).
          takenAt = db <= reach && !atEnd ? nearestOnSeg(b.x, b.y, prev.x, prev.y, p.pos.x, p.pos.y, takenScratch) : null;
        }
      }
    }
    if (!best) return;
    if (takenAt !== null) { p.pos.x = takenAt.x; p.pos.y = takenAt.y; }
    // A one-timer pass taken by its receiver: he may shoot it at once (actions.ts shotTypeFor, options.ts).
    if (pass !== null && pass.oneTimer && best.id === pass.toId) state.oneTimerTaken = { id: best.id, tick: state.tick };
    state.pendingPass = null;
    state.carrierId = best.id;
    state.lastTouch = { id: best.id, side: best.side };
    recordTouch(state, best.id, best.side);
    state.possession = best.side;
    carryPuck(best);
  }


  /**
   * The referee calls the foul seen this tick (referee.ts callFoul: the `penalty` event, play stopped, the man to the
   * box). A shot on its way is ended as at any whistle: a miss, or (past the goalie) no goal (whistleFacedShot).
   */
  function whistleFoul(): void {
    const flying = state.shotInFlight;
    const e = callFoul(state);
    if (e === null) return;
    if (flying !== null && state.shotInFlight === null) {
      if (flying.faced) { state.shotInFlight = flying; whistleFacedShot(state, defs, events); } else missAtWhistle(flying);
    }
    events.push(e);
  }

  /** A shot cut short by a whistle or the horn ends as a `miss` (Task 7 review: every shot release has one outcome). */
  function missAtWhistle(shot: ShotInFlight): void {
    const g = goalieOf(state, shot.side === 'home' ? 'away' : 'home'); // (Task 3: against an empty net, nobody)
    events.push(gameEvent(state, { type: 'miss', side: shot.side, playerId: shot.tippedBy ?? shot.shooterId, otherId: g === null ? null : g.id, pos: state.puck.pos, detail: { distance: shot.fromDist, releaseTick: shot.tick, tippedFrom: shot.tippedBy !== null ? shot.shooterId : null } }));
  }

  /**
   * state.lastSave lasts while the puck is loose or the attackers have it in that zone, for TUNING.rebound.windowSeconds:
   * cleared when the goalie's side carries the puck or the puck leaves the zone (Task 8).
   */
  function watchLastSave(): void {
    const ls = state.lastSave;
    if (ls === null) return;
    const end = -state.attackDir[ls.side];
    const carrier = state.carrierId !== null ? state.skaters.find((k) => k.id === state.carrierId) : undefined;
    if ((carrier !== undefined && carrier.side === ls.side) || state.puck.pos.x * end < RINK.blueLineX
      || (state.tick - ls.tick) * DT > TUNING.rebound.windowSeconds) state.lastSave = null;
  }

  /**
   * A pickup this tick (the carrier's touch is on this tick: recordTouch is called at every pickup): his grip is 1 again,
   * and the strip watch is cleared, or watched as a takeaway when he is the man who stripped it (turnovers.ts
   * stripPickup). Called after the contests and after the loose puck's pickup; a second call in a tick finds nothing new.
   */
  function pickedUp(): void {
    const id = state.carrierId;
    if (id === null) return;
    const t = state.touches, k = t.ids.length - 1;
    if (k < 0 || t.ids[k] !== id || t.ticks[k] !== state.tick) return;
    const i = indexOfId.get(id)!;
    state.bodies[i]!.grip = 1;
    if (state.strip !== null) stripPickup(state, state.skaters[i]!);
  }

  function liveTick(): void {
    const prevPuckX = state.puck.pos.x;
    if (state.pickupBlock !== null && state.tick >= state.pickupBlock.untilTick) state.pickupBlock = null;
    if (state.pendingPass !== null && state.tick >= state.pendingPass.untilTick) state.pendingPass = null;
    benchTick(state, setup, DT, events);
    assignJobs(state, defs, tactics);
    brainTick(state, defs, rng, events, lookTicks, tactics);
    // Hitters finishing a check steer through their man; free skaters may decide to finish one (Task 8).
    checkTick(state, defs, rng);
    contestTick(state, defs, rng, DT, events, setup.chemistry);
    pickedUp();
    engagementTick(state, defs, rng, events);

    const skaters = onIceSkaters();
    // Contacts parted for longer than keepSeconds, or with a man gone off, are dropped before bodies meet (Task 5). A
    // whistle earlier in this tick (a contest's freeze) leaves the bodies to separate as at any stoppage: no contact.
    if (state.contacts.length > 0) pruneContacts(state);
    moveSkaters(skaters, state.phase === 'live' ? contactCtx : undefined);
    // A foul seen this tick (in a check, a contest or a hit: penalties.ts tryFoul) is called now: play stops at once
    // (penalties round, Task 4; Task 5 turns this into a delayed call in referee.ts callFoul).
    if (state.foul !== null) whistleFoul();
    // Between contacts the carrier regathers the puck (Task 6 fix round 2).
    if (state.phase === 'live') regather(state, defs);
    goalieTick(state, defs, DT, events);
    settle(skaters);

    if (state.phase === 'live') {
      let carrier: SkaterState | null = null;
      if (state.carrierId !== null) for (const sk of skaters) if (sk.id === state.carrierId) { carrier = sk; break; }
      if (carrier) {
        carryPuck(carrier);
        // A shot still in flight that someone has come away with (a contest's hand-over): it is over.
        if (state.shotInFlight !== null) trackShot(state, NO_PUCK_EVENTS, events, defs);
      } else {
        state.carrierId = null;
        // Tips, blocks, the goalie's save at his plane, the puck's step and the net (shots.ts moveLoosePuck).
        const wasUp = state.hardClear !== null && state.puck.z > 0;
        const { puckEvents, onNet } = moveLoosePuck(state, defs, rng, events, prevPuck);
        // A flipped clear lands on its edge and bounces (Task 13b): it keeps TUNING.hardClear.landKeep of its speed.
        if (wasUp && state.puck.z === 0 && state.hardClear !== null) { state.puck.vel.x *= HARD_CLEAR_LAND; state.puck.vel.y *= HARD_CLEAR_LAND; }
        // Over the glass, into the netting or a bench (Task 13): a shot on its way is a miss, and play stops.
        const out = onNet ? null : outOfPlayIn(puckEvents);
        if (out !== null && state.phase === 'live') {
          trackShot(state, puckEvents, events, defs, rng);
          events.push(puckOutOfPlay(state, out));
          // Over the glass from his own zone: a delay of game (referee.ts puckOutOfPlay records it).
          if (state.foul !== null) whistleFoul();
        }
        // A pass through the goalie's crease: he gets one try at it (Task 8b review, Important 2).
        if (!onNet && state.phase === 'live') goaliePlaysPass(state, defs, rng, prevPuck, events);
        if (!onNet && state.phase === 'live') {
          // Nobody touches a shot that is past the goalie on its way in, nor the puck on the tick of a save (it is at the
          // goalie; it comes out next tick).
          const savedNow = state.lastSave !== null && state.lastSave.tick === state.tick;
          if (!savedNow && (state.shotInFlight === null || !state.shotInFlight.faced)) {
            // A hard clear on its way: a man in its path may knock it down (Task 13b).
            if (state.hardClear !== null) { const kd = tryKnockDown(state, defs, rng, prevPuck); if (kd !== null) events.push(kd); }
            const caught = tryIntercept(state, defs, rng, prevPuck);
            if (caught) {
              events.push(caught.event);
              if (caught.taker) carryPuck(caught.taker);
              else tryPickup(skaters, prevPuck);
            } else tryPickup(skaters, prevPuck);
          }
          trackShot(state, puckEvents, events, defs, rng);
        }
      }
      pickedUp();
      watchLastSave();
    }
    const flying = state.shotInFlight;
    const call = refereeTick(state, prevPuckX, defs);
    // A whistle while a shot is still on its way ends it as a miss (every shot release has exactly one outcome).
    if (call && flying !== null && state.shotInFlight === null) {
      // One already past the goalie is no goal either: the whistle kills it (goalie.ts whistleFacedShot).
      if (flying.faced) { state.shotInFlight = flying; whistleFacedShot(state, defs, events); } else missAtWhistle(flying);
    }
    if (call) events.push(call);
    const turnover = confirmTurnover(state);
    if (turnover) events.push(turnover);

    for (const s of skaters) s.toiTicks++;
    const liveTicks = Math.round((PERIOD_SECONDS - state.clock) / DT) + 1;
    state.clock = Math.max(0, (PERIOD_TICKS - liveTicks) * DT);
    // The box clock runs with the game clock (penalties round, Task 2): a man whose time is up steps out of the box door.
    if (state.box.home.length !== 0 || state.box.away.length !== 0) {
      for (const id of boxTick(state)) {
        const k = indexOfId.get(id)!;
        events.push(gameEvent(state, { type: 'penaltyEnd', side: state.skaters[k]!.side, playerId: id, otherId: null, pos: BOX_DOORS[state.skaters[k]!.side], detail: { skaterId: id, reason: 'served' } }));
        leaveBox(state, setup, id);
      }
    }

    if (liveTicks >= PERIOD_TICKS) {
      // A shot still on its way at the horn is a miss (Task 7 review: every shot release has exactly one outcome).
      // (A shot already past the goalie is in: it counts.)
      if (state.shotInFlight !== null) { if (state.shotInFlight.faced) scoreFacedShot(state, events); else missAtWhistle(state.shotInFlight); }
      events.push(gameEvent(state, { type: 'periodEnd', side: null, playerId: null, otherId: null, pos: state.puck.pos, detail: { period: state.period } }));
      state.carrierId = null;
      state.carrierPlan = null;
      state.possession = null;
      state.pickupBlock = null;
      state.pendingPass = null;
      state.oneTimerTaken = null;
      state.shotInFlight = null;
      state.lastRelease = null;
      state.tiedUpUntil = [];
      state.staggered = [];
      state.engagements = [];
      state.reboundEdge = null;
      state.turnoverWatch = null;
      state.lastSave = null;
      // As at a whistle (faceoff.ts stopPlay), which a period's end does not go through: no contact or check carries
      // over the break, nor the spin, the last knock or the hold on the puck. Balance and wind carry over.
      state.contacts = [];
      state.checks = [];
      state.strip = null;
      for (const b of state.bodies) { b.spin = 0; b.jolt = { x: 0, y: 0 }; b.grip = 1; }
      clearContests(state);
      restPuck(state);
      state.phase = state.period >= PERIODS ? 'final' : 'intermission';
      state.phaseT = 0;
    }
  }

  function step(): void {
    if (state.phase === 'final') return;
    const before = state.contests.slice();
    const engaged = state.engagements;
    const mark = events.length;
    stepOnce();
    endCutContests(before, mark);
    // A goal against a short-handed side let a man out of the box (goalie.ts scoreGoal, strength.ts releaseOnGoal): he
    // steps out of the box door (bench.ts leaveBox; the setup is needed for that, so it is done here).
    for (let i = mark; i < events.length; i++) {
      const e = events[i]!;
      if (e.type === 'penaltyEnd' && e.detail.reason === 'goal') leaveBox(state, setup, e.detail.skaterId);
    }
    // Engagements a whistle or the period's end cleared this step (a new list) end `whistle` (Task 10).
    if (state.engagements !== engaged && engaged.length > 0) whistleEngagements(state, engaged, events);
    noNegativeZero(state, normWasOn);
    state.rng = rng.getState();
  }

  /**
   * A contest that a whistle or the end of a period cleared this step (it was running, or started this step, and is
   * gone without its own `contestEnd`) gets a `contestEnd` with result `whistle`, so the event log closes every contest.
   */
  function endCutContests(before: readonly ContestState[], mark: number): void {
    const open: ContestRef[] = before.slice();
    const ended = new Set<number>();
    const n = events.length;
    for (let i = mark; i < n; i++) {
      const e = events[i]!;
      if (e.type === 'contestEnd') ended.add(e.detail.contestId);
      else if (e.type === 'contestStart') open.push({ id: e.detail.contestId, kind: e.detail.kind, spot: e.pos });
    }
    for (const c of open) {
      if (ended.has(c.id) || state.contests.some((k) => k.id === c.id)) continue;
      ended.add(c.id);
      events.push(contestEndEvent(state, c, 'whistle', null, 'unchanged'));
    }
  }

  function stepOnce(): void {
    state.tick++;
    state.phaseT += DT;
    switch (state.phase) {
      case 'live':
        liveTick();
        break;
      case 'stopped':
        benchTick(state, setup, DT, events);
        lineupTick(state);
        moveSkaters(onIceSkaters());
        goalieTick(state, defs, DT, events);
        settle(onIceList);
        if (state.phaseT >= STOPPED_SECONDS - EPS) setupFaceoff(state, state.faceoffSpot);
        break;
      case 'faceoffSetup':
        benchTick(state, setup, DT, events);
        lineupTick(state);
        moveSkaters(onIceSkaters());
        goalieTick(state, defs, DT, events);
        settle(onIceList);
        // The puck drops when everyone is lined up (a change under way finishes by itself first); the safety limit
        // (FACEOFF_MAX_SECONDS) drops it anyway if someone cannot get to his spot, a change still under way finished then.
        if (state.phaseT >= FACEOFF_MIN_SECONDS - EPS && (linedUp(state) || state.phaseT >= FACEOFF_MAX_SECONDS - EPS)) {
          finishChanges(state, setup);
          // A goalie back from his bench (Task 3) is in his crease for the drop.
          putInCrease(state, 'home');
          putInCrease(state, 'away');
          const e = dropPuck(state, defs, rng);
          events.push(e);
          const ids = [e.playerId, e.otherId].filter((id): id is string => id !== null);
          blockPickup(state, ids);
        }
        break;
      case 'intermission':
        startPeriod(state, state.period + 1);
        break;
    }
  }

  return {
    state,
    get done() { return state.phase === 'final'; },
    step,
    drainEvents() {
      const out = events.slice(drained);
      drained = events.length;
      return out;
    },
    result: () => buildResult(setup, events, toiMap()),
  };
}

export function simulateGame(setup: GameSetup): GameResult {
  const game = createGame(setup);
  while (!game.done) game.step();
  return game.result();
}

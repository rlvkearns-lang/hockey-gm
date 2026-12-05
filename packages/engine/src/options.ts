/**
 * The carrier's options and what each is worth (Task 5). Every option he has (shoot, pass to each teammate he sees,
 * carry to a lane, rim it round the boards, dump it in, clear it, protect it) gets a value:
 *
 *   value = chance it works * (threat it leads to - threat here) - (1 - that chance) * what losing it here costs
 *
 * where `threat` is how much having the puck at a spot is worth (about its chance to score on this possession) and
 * losing it here costs the threat here plus TUNING.value.turnoverCost times the other side's threat from here. He then
 * picks the best value as he sees it (chooseOption: each value seen with an error that shrinks with IQ and poise and
 * grows with pressure; the option he is committed to is favoured by TUNING.value.stick).
 *
 * The situation removes options, it never picks one: on a breakaway (a clear path to the net) he shoots, goes at the
 * net or passes only to a teammate level or ahead who is better placed; on an odd-man rush he passes only across or
 * ahead; pressured below the dots he protects, cycles (rims), shoots or (less often: its value is lower) passes up to the point; behind the
 * net he holds it there, passes out front or wraps it round. And never an option that puts his own team offside.
 *
 * Task 8b. Patience (TUNING.patience, patienceOf): in the zone he attacks the puck is worth at least his patience times
 * the best look the possession can still produce, where he is and wherever an option leads, so a shot that does not
 * score gives up part of a possession worth that much and he waits for a good enough look. A pass or a carry is worth
 * the look it leads to (worthAt, lookLeft). A shot with a checker in stick reach is rushed (actions.ts shotRush) and
 * valued so. Pressured low he may also carry it wide to the corner; on an odd-man rush he may also shield it.
 *
 * Positions here are attack-relative for the carrier's side: rx toward the net he attacks (goal line 27.13, blue line
 * 7.62), ly to his left.
 */
import { loadOf, tiedChance } from './engage-state';
import { hasBadge } from './badges';
import { goalieShade as goalieShade_, hardClearPlan as hardClearPlan_, isOneTimerPass as isOneTimerPass_, oneTimerAccuracy as oneTimerAccuracy_, pressureOn as pressureOn_, shotKindAt as shotKindAt_, shotRush as shotRush_, shotTypeFor as shotTypeFor_, typeSpeedOf as typeSpeedOf_, type HardClearPlan } from './actions';
import { knockChance as knockChance_ } from './passing';
import { ICE_DECAY } from './puck';
import { GRAVITY } from './util';
import { accuracyFor as accuracyFor_, composite as composite_, powerFor as powerFor_, type SkaterAttrs } from './attributes';
import { DT as DT_, PERIOD_SECONDS as PERIOD_SECONDS_, PERIODS as PERIODS_ } from './constants';
import { planOf as planOf_ } from './commit';
import { clearPathToNet as clearPathToNet_, laneWidth as laneWidth_, spaceAt as spaceAt_ } from './lanes';
import { canReceivePass as canReceivePass_, planPass as planPass_, type PassPlan } from './passing';
import { distToBoards as distToBoards_, FACEOFF_DOTS, RINK as RINK_, resolveBoards as resolveBoards_ } from './rink';
import { bodyRadius as bodyRadius_ } from './skating';
import { scoreMargin as scoreMargin_ } from './team-play';
import { shotQuality as shotQuality_, threat as threat_ } from './threat';
import { TUNING } from './tuning';
import { dcos as dcos_, dexp as dexp_, dpow as dpow_, dsin as dsin_ } from './dmath';
import type { Rng } from './rng';
import { resolveTactics, entryFactors as entryFactors_, lineHabit as lineHabit_, offenceFactors as offenceFactors_, patienceFactor as patienceFactor_, shade as shade_, type ResolvedTactics } from './tactics';
import type { CarrierPlan, CarryLane, GameState, PlayerDef, SavePose, ShotType, Side, SkaterState, Tactics } from './types';
import { saveOutcomeChances } from './rebounds';
import { emptyNetShot, type EmptyNetLook } from './shots';
import { goalieOf } from './util';
import { foulCost } from './penalties';
import { situationOf } from './strength';
import { TIP_AT_NEUTRAL, tipChance } from './tips';
import { keepLookInto, keepRawOf as keepRawOf_, type KeepIntent, type KeepLook } from './contact';
import { bladePos as bladePos_, handSign as handSign_ } from './blade';
import { datan2 as datan2_ } from './dmath';
import { movementOf as movementOf_ } from './skating';
import type { Vec2 } from './vec';
// Local bindings of hot imports (a call through an imported binding costs more under the test runner). Never alias
// in a module on an import cycle: this one is not on one (options imports nothing that imports it).
const goalieShade = goalieShade_;
const hardClearPlan = hardClearPlan_;
const knockChance = knockChance_;
const bladePos = bladePos_;
const pressureOn = pressureOn_;
const shotRush = shotRush_;
const composite = composite_;
const accuracyFor = accuracyFor_;
const powerFor = powerFor_;
const isOneTimerPass = isOneTimerPass_;
const shotTypeFor = shotTypeFor_;
const shotKindAt = shotKindAt_;
const oneTimerAccuracy = oneTimerAccuracy_;
const typeSpeedOf = typeSpeedOf_;
const DT = DT_;
const PERIOD_SECONDS = PERIOD_SECONDS_;
const PERIODS = PERIODS_;
const planOf = planOf_;
const clearPathToNet = clearPathToNet_;
const laneWidth = laneWidth_;
const canReceivePass = canReceivePass_;
const planPass = planPass_;
const spaceAt = spaceAt_;
const RINK = RINK_;
const distToBoards = distToBoards_;
const bodyRadius = bodyRadius_;
const scoreMargin = scoreMargin_;
const dcos = dcos_;
const dexp = dexp_;
const dsin = dsin_;
const dpow = dpow_;
const shotQuality = shotQuality_;
const threat = threat_;
const entryFactors = entryFactors_;
const lineHabit = lineHabit_;
const offenceFactors = offenceFactors_;
const patienceFactor = patienceFactor_;
const shade = shade_;
const keepRawOf = keepRawOf_;
const resolveBoards = resolveBoards_;
const handSign = handSign_;
const datan2 = datan2_;
const movementOf = movementOf_;

export type Situation = {
  rx: number; ly: number; zone: 'D' | 'N' | 'O'; pressure: number;
  /** Nobody between him and the net (clearPathToNet), and no opponent skater nearer the net than he is, once he is past his own blue line. */
  breakaway: boolean;
  /** Attackers level with or ahead of the puck (within 5 m behind it) outnumber the defenders goal-side of it, two or fewer of them. */
  oddMan: boolean;
  /** Under pressure (0.5 or more) below the faceoff dots (rx > 21.03). */
  pressuredLow: boolean;
  /** Behind the goal line he attacks, within 4 m of the middle. */
  behindNet: boolean;
  /** Seconds he has had the puck (since his touch began), at most TUNING.value.holdCap. */
  held: number;
  /** The same seconds, uncapped (his read of the play refreshes every TUNING.value.noise.readSeconds for as long as he has it). */
  since: number;
};

/**
 * `chance` (Task 10, for reading the valuation against play: test/valuation-fit.ts): the chance the option works as it was
 * valued (a shot's: it scores; a pass's: it is completed; a carry's and protect's: he still has it), where the option has
 * one. `keep` (Task 10): the share of that chance that is contact.ts keepThrough (before its clamp), the chance the
 * contact model leaves him the puck for as long as the option keeps it on his blade, skating the option (fix round 1:
 * its own velocity and facing; 1: nothing can reach him).
 */
export type Option =
  | { kind: 'shoot'; value: number; chance?: number }
  | { kind: 'pass'; toId: string; value: number; chance?: number }
  | { kind: 'carry'; lane: CarryLane; to: Vec2; value: number; chance?: number; keep?: number; look?: KeepLook | null }
  | { kind: 'rim'; toId: string | null; value: number }
  | { kind: 'dump'; value: number } | { kind: 'protect'; value: number; chance?: number; keep?: number; look?: KeepLook | null } | { kind: 'clear'; value: number } | { kind: 'hardClear'; value: number };

const GOAL = RINK.goalLineX;
const BLUE = RINK.blueLineX;
const B = TUNING.brain;
const V = TUNING.value;
const L = TUNING.lanes;
/** The weights of the carrier's valuation (TUNING.options). */
const O = TUNING.options;
const RIM = TUNING.rim;
/** A clear is valued at the spot it is aimed at (TUNING.rim.clear.x), CLEAR_LY (m) out from the middle (off the boards). */
const CLEAR_LY = 10;
/** The faceoff dots' rx: below them is "down low". */
const DOTS = 21.03;
/** Behind the net: within this far (m) of the middle. */
const BEHIND_Y = 4;
/** Odd-man rush: attackers within this far (m) behind the puck count. */
const ODD_BEHIND = 5;
const ODD_NEAR = 8;
/** In the zone (no breakaway) a carry at the net goes no closer than the top of the slot: NET_LANE_OUT (m) out. */
const NET_LANE_OUT = 5;
/** A breakaway shoots from inside this far (m) of the net; inside DEKE_FROM (m) his carry at the net cuts DEKE_ACROSS (m) across the goalie. */
const BREAKAWAY_SHOT = 12;
/** A breakaway needs nobody within this far (m) of him, beside or behind him as well as ahead. */
const BREAKAWAY_ALONE = 4;
const DEKE_FROM = 6;
/** What a saved shot keeps of the possession on average (held, steered, rebound: TUNING.value.after, against a carry's). */
const SAVED_KEEP = (TUNING.value.after.held.keep + TUNING.value.after.steered.keep + TUNING.value.after.rebound.keep) / 3 / TUNING.value.after.carry.keep;
/** What the shot at the end of a breakaway carry keeps of the possession: wide (TUNING.shot.wild, no pressure) or saved. */
function endKeep(accuracy: number, d: number): number {
  const W = TUNING.shot.wild, AF = TUNING.value.after;
  const wide = clamp(W.base + (100 - accuracy) * W.perPoint + d * W.perMetre, 0.03, 0.97);
  return wide * (AF.wide.keep / AF.carry.keep) + (1 - wide) * SAVED_KEEP;
}
const DEKE_ACROSS = 1.5;
/** A pass on a rush goes only to a teammate no more than this far (m) behind him. */
const LEVEL = 1;
/** A defenceman above this rx counts as a point man (isPoint). */
const LOW_PASS_MIN_RX = 15;
/** From behind the net, passes go out front: to a teammate below this rx. */
const OUT_FRONT_MIN_RX = 15;
/** A rim is offered only within this far (m) of the boards, or from behind the goal line. */
const RIM_BOARDS = 3;
/** A teammate more than 100 degrees off his facing is behind his back: seen only with vision of BEHIND_VISION or more. */
const BEHIND_COS = -0.1736;
const BEHIND_VISION = 60;
/** Wraparound: to (WRAP_RX, +-WRAP_LY), the post the goalie is further from; a shot within WRAP_SHOT (m) of a post is a wrap shot. */
const WRAP_RX = 26.7;
const WRAP_LY = 1.3;
const WRAP_SHOT = 1.0;
/** The office: (OFFICE_RX, +-OFFICE_LY), for a carrier low on the wall (rx > DOTS, |ly| > OFFICE_WALL) with nobody behind the net. */
const OFFICE_RX = 28.3;
const OFFICE_LY = 1.5;
const OFFICE_WALL = 4;
/** Holding behind the net: at HOLD_RX, within HOLD_LY of the middle (the frame between him and the nearest opponent). */
const HOLD_RX = 28.7;
const HOLD_LY = 1.4;
/** TUNING.options.farShot: a shot from this far (m) or more is a point shot (Task 7; moved to tuning.ts, review Minor 5). */
const FAR_SHOT = O.farShot;
/** A rebound lands about REBOUND_OUT m out; each metre nearer it than the other side's nearest man is worth REBOUND_EDGE of the chance of getting it (shotAfter). */
const REBOUND_OUT = O.rebound.out;
const REBOUND_EDGE = O.rebound.edge;
/** TUNING.options.trafficNear: traffic is a teammate with job netFront within this far (m) of the net centre. */
const TRAFFIC_NEAR = O.trafficNear;
/** Carry lanes: how far (m) ahead he aims in the offensive zone, and up ice elsewhere. */
const CARRY_IN_ZONE = 5;
/** A carry lane is offered only when its end is at least this far (m) from him. */
const CARRY_MIN = TUNING.builder.carryMin;
/** The shooting skill's weights: his accuracy and power for the kind of shot (attributes.ts accuracyFor, powerFor). */
const SHOOTING = { accuracy: 0.6, power: 0.4 };
/**
 * His shooting skill for a shot of `type` (attribute changes, Task 1: slap ratings for a slapshot or one-timer, wrist
 * ratings for any other): B.shootSkill.base + perPoint * (0.6 accuracy + 0.4 power) of that kind. A one-timer's accuracy
 * is his hand-eye-scaled one (actions.ts oneTimerAccuracy, final review I2), as spreadOf plays it.
 */
const shootingOf = (a: SkaterAttrs, type: ShotType): number =>
  B.shootSkill.base + ((type === 'oneTimer' ? oneTimerAccuracy(a) : accuracyFor(a, type)) * SHOOTING.accuracy + powerFor(a, type) * SHOOTING.power) * B.shootSkill.perPoint;
/** Patience (Task 8b, TUNING.patience). */
const PT = TUNING.patience;
/** The best look a possession can realistically still produce: the worth of the puck in the low slot, PT.look m out. */
const PROSPECT = threat(GOAL - PT.look, 0);
/** The share of the possession a shot gives up when it does not score (a saved or wide shot against a carry: TUNING.value.after). */
const SHOT_GIVES_UP = 1 - (2 * SAVED_KEEP + TUNING.value.after.wide.keep / TUNING.value.after.carry.keep) / 3;
const RU = TUNING.shot.rushed;
const PROTECTING = { puckHandling: 0.5, strength: 0.5 };

const hyp = (x: number, y: number): number => Math.sqrt(x * x + y * y);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const sgn = (v: number): 1 | -1 => (v >= 0 ? 1 : -1);

export { shotQuality, threat } from './threat';

/** A spot is worth less with an opponent near it: O.openAt.min with one within `from` m, 1 with nobody within from + over. */
const openAt = (space: number): number => O.openAt.min + (1 - O.openAt.min) * clamp((space - O.openAt.from) / O.openAt.over, 0, 1);

export { canReceivePass } from './passing';

function findSkater(state: GameState, id: string): SkaterState | null {
  for (const s of state.skaters) if (s.id === id) return s;
  return null;
}

function readInto(state: GameState, s: SkaterState, out: Situation): Situation {
  const dir = state.attackDir[s.side];
  const p = state.puck.pos;
  const rx = p.x * dir, ly = p.y * dir;
  out.rx = rx;
  out.ly = ly;
  out.zone = rx > BLUE ? 'O' : rx < -BLUE ? 'D' : 'N';
  out.pressure = pressureOn(state, s);
  const srx = s.pos.x * dir;
  // A clear path with a man right on him (within BREAKAWAY_ALONE, from any side) is no breakaway: he is caught.
  out.breakaway = srx > -BLUE && srx < GOAL && clearPathToNet(state, s) && spaceAt(state, s.side, s.pos) > BREAKAWAY_ALONE && !defenderGoalSide(state, s);
  let att = 0, def = 0;
  if (!out.breakaway && srx > -BLUE) {
    // Goal-side: nearer the net centre than the puck (down low, the men in front of the net are goal-side of a puck on the wall).
    const pd = hyp(GOAL - rx, ly);
    for (const o of state.skaters) {
      if (!o.onIce || o.downT > 0) continue;
      const orx = o.pos.x * dir;
      if (o.side === s.side) { if (!o.leaving && orx >= rx - ODD_BEHIND) att++; }
      else if (hyp(GOAL - orx, o.pos.y * dir) < pd) def++;
    }
  }
  // A rush decision: within ODD_NEAR (m) of the net it is a scoring chance, not an odd-man rush.
  out.oddMan = !out.breakaway && srx > -BLUE && hyp(GOAL - rx, ly) > ODD_NEAR && def <= 2 && att > def;
  out.pressuredLow = out.pressure >= 0.5 && rx > DOTS;
  out.behindNet = rx > GOAL && Math.abs(ly) < BEHIND_Y;
  const t = state.touches;
  const since = t.side === s.side && t.ids[t.ids.length - 1] === s.id ? t.ticks[t.ticks.length - 1]! : state.tick;
  out.since = (state.tick - since) * DT;
  out.held = Math.min(V.holdCap, out.since);
  return out;
}

/** Whether a standing opponent skater is nearer the net `s` attacks than he is (goal-side of him, in or out of his path). */
function defenderGoalSide(state: GameState, s: SkaterState): boolean {
  const dir = state.attackDir[s.side];
  const me = hyp(GOAL - s.pos.x * dir, s.pos.y);
  for (const o of state.skaters) if (o.onIce && o.side !== s.side && o.downT === 0 && hyp(GOAL - o.pos.x * dir, o.pos.y) < me) return true;
  return false;
}

/**
 * How patient the carrier is with the puck in the zone he attacks (Task 8b, TUNING.patience): base less perShoot per
 * point of his shoot tendency over 0.5 (a shooter is less patient), times what the possession can still produce (on an
 * odd-man rush `situation.rush`; otherwise from `situation.alone`, nobody of his in the zone with him, up to
 * `situation.setUp` with `setUp` teammates in it), times `tacticFactor` (Task 11: his team's offensive-zone tactic,
 * tactics.ts patienceFactor; 1 for the default), within [0, max].
 * The puck in the zone is then worth at least patience * PROSPECT to him (listOptions).
 */
export function patienceOf(state: GameState, s: SkaterState, me: PlayerDef, oddMan: boolean, tacticFactor = 1): number {
  let by: number = PT.situation.rush;
  if (!oddMan) {
    const dir = state.attackDir[s.side];
    let mates = 0;
    for (const m of state.skaters) if (m.onIce && m.side === s.side && m !== s && !m.leaving && m.pos.x * dir > BLUE) mates++;
    by = PT.situation.alone + (PT.situation.setUp - PT.situation.alone) * clamp(mates / PT.setUp, 0, 1);
    // Task 14: at the point (TUNING.options.farShot m or more from the net) with his net-front man in front, the shot
    // through traffic is the look the possession was building: he is situation.pointTraffic times as patient.
    const rx = s.pos.x * dir, ly = s.pos.y * dir;
    if (hyp(GOAL - rx, ly) >= FAR_SHOT && netFrontMate(state, s) !== null) by *= PT.situation.pointTraffic;
  }
  return clamp((PT.base - PT.perShoot * (me.tendencies.shoot - 0.5)) * by * tacticFactor, 0, PT.max);
}

/**
 * What is left of a shot's chance to score for a man with his nearest opponent `space` m away (Task 8b): the calm and the
 * rush factors of the shot option (listOptions), for an average checker and a shooter of poise `poise`. A pass or a
 * carry that leads to a covered man's look is worth that look, not a free one.
 */
function lookLeft(space: number, poise: number): number {
  if (space >= TUNING.builder.pressure.from) return 1;
  const pressure = pressureFromSpace(space);
  const calm = 1 - pressure * (B.calm.base - poise * B.calm.perPoise);
  const r = clamp((RU.reach - space) / (RU.reach - RU.full), 0, 1);
  return dpow(calm, B.shootPressure) * (1 - RU.stick.base * r) * (1 - RU.value * r);
}

/**
 * The pressure a man with `space` m to his nearest opponent is under, as the valuation reads it (lookLeft): 0 from
 * TUNING.builder.pressure.from m, rising to 1 over `over` m nearer.
 */
function pressureFromSpace(space: number): number {
  const PR = TUNING.builder.pressure;
  return space >= PR.from ? 0 : clamp((PR.from - space) / PR.over, 0, 1);
}

/** Whether a teammate of `s` is wholly in the zone he attacks, or will be within TUNING.brain.offsideLookahead s at his speed. */
function mateInZone(state: GameState, s: SkaterState, defs: Map<string, PlayerDef>): boolean {
  const dir = state.attackDir[s.side];
  for (const m of state.skaters) {
    if (!m.onIce || m.side !== s.side || m === s) continue;
    const mx = (m.pos.x + Math.max(0, m.vel.x * dir) * dir * B.offsideLookahead) * dir;
    const def = defs.get(m.id);
    if (mx > BLUE + (def ? bodyRadius(def.weightKg) : 0.4)) return true;
  }
  return false;
}

/**
 * Whether the carry he is on (to `to`) would put his team offside now: the puck still outside the zone he attacks, his
 * target in it, and a teammate in it already (Task 8b: his plan has become impossible, a decision point; with decisions
 * no longer on a clock he carried it in on a plan made before his winger crossed the line).
 */
export function carryOffside(state: GameState, s: SkaterState, defs: Map<string, PlayerDef>, to: Vec2): boolean {
  const dir = state.attackDir[s.side];
  return state.puck.pos.x * dir <= BLUE && to.x * dir > BLUE - B.holdUpGap && mateInZone(state, s, defs);
}

/** The carrier's situation now, written into `out`. */
export function readSituationInto(state: GameState, s: SkaterState, out: Situation): Situation { return readInto(state, s, out); }

/** The carrier's situation now (a new object). */
export function readSituation(state: GameState, s: SkaterState): Situation {
  return readInto(state, s, { rx: 0, ly: 0, zone: 'N', pressure: 0, breakaway: false, oddMan: false, pressuredLow: false, behindNet: false, held: 0, since: 0 });
}

/** The tactics listOptions plays without a team's: the defaults (shiftSeconds is not read). */
const NO_TACTICS: Tactics = { forecheck: 'balanced', shiftSeconds: { forwards: 45, defence: 55 } };
/** A team's tactics resolved, kept per Tactics object (they never change during a game). */
let resolved = new WeakMap<Tactics, ResolvedTactics>();
function resolvedOf(t: Tactics): ResolvedTactics {
  let r = resolved.get(t);
  if (r === undefined) {
    r = resolveTactics(t);
    resolved.set(t, r);
  }
  return r;
}

/** listOptions' situation when its caller passes none (private scratch). */
const ownSituation: Situation = { rx: 0, ly: 0, zone: 'N', pressure: 0, breakaway: false, oddMan: false, pressuredLow: false, behindNet: false, held: 0, since: 0 };

/**
 * A habit multiplies a value (a positive one by 0.6 + 0.8 * tendency, a negative one is divided by it) and leans it by
 * TUNING.value.habitShift * (tendency - 0.5): a passer likes to pass even when nothing else is good either.
 */
const habit = (v: number, tendency: number): number => { const h = 0.6 + 0.8 * tendency; return (v >= 0 ? v * h : v / h) + V.habitShift * (tendency - 0.5); };

// Scratch for the passes he sees, best first (refilled on every call).
const passIds: string[] = [];
const passValues: number[] = [];
const passSeen: number[] = [];
const passChances: number[] = [];
const passKey: Extract<Option, { kind: 'pass' }> = { kind: 'pass', toId: '', value: 0 };
const planScratch = {} as PassPlan;
/** The best chance a receiver has of handling a pass (passing.ts receiveChance's ceiling). */
const RECEIVE_BEST = 0.97;
const tw: Vec2 = { x: 0, y: 0 };
const holdFace: Vec2 = { x: 0, y: 0 };

const SHIELD = TUNING.brain.shield;
/**
 * Task 10 fix round 1: the keep chance of each option is the contact model's (contact.ts keepRawOf) for him skating that
 * option: `intent` is written for each and asked over its horizon (TUNING.options.contact).
 */
const intent: KeepIntent = { vx: 0, vy: 0, facing: 0, tx: 0, ty: 0 };
const shieldAt: Vec2 = { x: 0, y: 0 };
/** Holding behind the net, he faces the slot at this rx (brain.ts faces him there; the hold's keep reads it too). */
export const HOLD_FACE_RX = 20;
/** Carrying on with it alone, he goes the way he is skating once faster than this (m/s); slower, the way he faces. */
const SHIELD_MOVING = 0.5;
/** A protecting carrier's target stays at least this far (m) on the puck's side of a goal line. */
const PROTECT_OFF_LINE = TUNING.builder.protectOffLine;

/**
 * The share of his top speed the brain skates a carry at (brain.ts sets his speedCap from it; the carry's keep reads it):
 * holding behind the net brain.holdSpeedCap; else his carrying speed (brain.carrySpeed, by his hands), T.carrySpeed.inZone
 * of it in the zone he attacks (but on a breakaway), at effort allOut on a breakaway or odd-man rush, else sprint.
 */
export function carrySpeedCap(me: PlayerDef, sit: Situation, lane: CarryLane): number {
  const T = TUNING.brain;
  return lane === 'hold' ? T.holdSpeedCap
    : clamp(T.carrySpeed.base + me.attrs.puckHandling * T.carrySpeed.perPoint, 0, 1) * (sit.zone === 'O' && !sit.breakaway ? T.carrySpeed.inZone : 1)
      * (sit.breakaway || sit.oddMan ? TUNING.effort.allOut : TUNING.effort.sprint);
}

/** Each def's Movement at full energy (its top speed for an option's intent), kept per def (derived). */
let intentMoves = new WeakMap<PlayerDef, ReturnType<typeof movementOf>>();
/** Forgets every def's intent Movement and every team's resolved tactics (clearPlayerCaches, index.ts). */
export function clearOptionCaches(): void { intentMoves = new WeakMap(); resolved = new WeakMap(); }
function topSpeedOf(d: PlayerDef): number {
  let m = intentMoves.get(d);
  if (m === undefined) { m = movementOf(d, 1); intentMoves.set(d, m); }
  return m.topSpeed;
}

/**
 * `intent` for skating from `s` toward (tx, ty) at `cap` of his top speed, facing where he goes (standing, the way he
 * faces); with `face` he faces that point instead.
 */
function intentTo(s: SkaterState, top: number, tx: number, ty: number, cap: number, face: Vec2 | null): KeepIntent {
  const dx = tx - s.pos.x, dy = ty - s.pos.y, l = hyp(dx, dy);
  const v = l > 0.05 ? top * cap : 0;
  intent.vx = v > 0 ? (dx / l) * v : 0; intent.vy = v > 0 ? (dy / l) * v : 0;
  intent.facing = face !== null ? datan2(face.y - s.pos.y, face.x - s.pos.x) : v > 0 ? datan2(dy, dx) : s.facing;
  intent.tx = tx; intent.ty = ty;
  return intent;
}

/** The standing opponent nearest `s` and how far he is (m), written into nearScratch. */
const nearScratch: { o: SkaterState | null; d: number } = { o: null, d: Infinity };
export function nearestChecker(state: GameState, s: SkaterState): { o: SkaterState | null; d: number } {
  let near: SkaterState | null = null, nd = Infinity;
  for (const o of state.skaters) {
    if (!o.onIce || o.side === s.side || o.downT > 0) continue;
    const d = hyp(o.pos.x - s.pos.x, o.pos.y - s.pos.y);
    if (d < nd) { nd = d; near = o; }
  }
  nearScratch.o = near; nearScratch.d = nd;
  return nearScratch;
}

/** Whether the last shieldTarget was held off a line (the blue line or a goal line): then he stops at it. Rebuilt each call. */
let shieldHeld = false;
export function shieldWasHeld(): boolean { return shieldHeld; }
const shieldVel: Vec2 = { x: 0, y: 0 };

/**
 * Where a shielding carrier skates (contact and flow, Task 9; moved here from brain.ts in Task 10 fix round 1, so protect's
 * keep reads where the shield takes him): `ahead` m along the direction 90 degrees off the line from
 * the nearest opponent (the turn that keeps his blade on the far side of his body from that man), bent away from the
 * boards, never over the blue line with a teammate in the zone nor across a goal line. Writes `out`.
 *
 * The turn: with u the unit vector from the man to him, he heads along u turned 90 degrees away from his blade side
 * (blade.ts handSign: a left shot's blade is on his left), so the man is on his off side and his body is between the man
 * and his blade, which is where contact.ts shieldOf reads a knock as shielded. With nobody standing within
 * TUNING.brain.shield.alone m he carries on with it the way he is going (the way he faces, standing) instead of standing.
 * The target is kept TUNING.brain.shield.offBoards m inside the boards (rink.ts resolveBoards).
 */
export function shieldTarget(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, out: Vec2): Vec2 {
  const near = nearestChecker(state, s);
  let dx: number, dy: number;
  if (near.o !== null && near.d <= SHIELD.alone && near.d > 0) {
    const ux = (s.pos.x - near.o.pos.x) / near.d, uy = (s.pos.y - near.o.pos.y) / near.d;
    const h = handSign(defs.get(s.id)!.shoots);
    // His left of the heading (dx, dy) is (-dy, dx) = h * u: his blade side is away from the man.
    dx = h * uy; dy = -h * ux;
  } else {
    const v = hyp(s.vel.x, s.vel.y);
    if (v > SHIELD_MOVING) { dx = s.vel.x / v; dy = s.vel.y / v; } else { dx = dcos(s.facing); dy = dsin(s.facing); }
  }
  out.x = s.pos.x + dx * SHIELD.ahead;
  out.y = s.pos.y + dy * SHIELD.ahead;
  shieldVel.x = 0; shieldVel.y = 0;
  resolveBoards(out, shieldVel, SHIELD.offBoards, 0);
  shieldHeld = false;
  // He never backs over the blue line with a teammate still in the zone (Task 8b: 20 of 47 offsides in four games were a
  // protecting carrier backing in).
  if (carryOffside(state, s, defs, out)) { out.x = (RINK.blueLineX - TUNING.brain.holdUpGap) * state.attackDir[s.side]; shieldHeld = true; }
  // Nor across a goal line: going round a post left the puck on the other side of the net frame from his blade (Task 8b:
  // 2.8 m from it, seed 12). He stays on the puck's side of the line.
  const gl = RINK.goalLineX, px = state.puck.pos.x, behind = Math.abs(px) > gl;
  if ((Math.abs(out.x) > gl) !== behind) { out.x = (px >= 0 ? 1 : -1) * (behind ? gl + PROTECT_OFF_LINE : gl - PROTECT_OFF_LINE); shieldHeld = true; }
  return out;
}

/**
 * Whether an opponent can reach carrier `s` (contact and flow, Task 9 fix round 1): one on his feet is within
 * TUNING.brain.shield.alone m of him, or is closing so as to be inside it within TUNING.brain.shield.closeSeconds (their
 * nearest approach over that time, from their positions and velocities now). Continuous geometry, no draw. With nobody
 * who can reach him shielding is the same act as carrying it, so `protect` is not offered (listOptions).
 */
export function shieldReachable(state: GameState, s: SkaterState): boolean {
  const r = SHIELD.alone, h = SHIELD.closeSeconds;
  for (const o of state.skaters) {
    if (!o.onIce || o.side === s.side || o.downT > 0) continue;
    const rx = o.pos.x - s.pos.x, ry = o.pos.y - s.pos.y;
    if (rx * rx + ry * ry <= r * r) return true;
    const vx = o.vel.x - s.vel.x, vy = o.vel.y - s.vel.y, vv = vx * vx + vy * vy;
    if (vv <= 0) continue;
    const t = Math.min(h, Math.max(0, -(rx * vx + ry * vy) / vv));
    const cx = rx + vx * t, cy = ry + vy * t;
    if (cx * cx + cy * cy <= r * r) return true;
  }
  return false;
}

/** `s` is the carrier of a board battle shielding the puck (its `protect` stage, Task 9): he holds it until it is decided. */
export function shieldingInBattle(state: GameState, s: SkaterState): boolean {
  if (s.contestId === null) return false;
  for (const c of state.contests) if (c.id === s.contestId) return c.kind === 'boardBattle' && c.stage === 'protect' && c.roles.carrier === s.id;
  return false;
}

/**
 * Every option he has, each with value = chance it works * (threat it leads to - threat here) - (1 - that chance) *
 * what losing it here costs. Refills and returns `out`, and writes his situation into `situation`. A carrier shielding the
 * puck in a board battle (`roles.carrier` of one in `protect`) has only `protect` (Task 9).
 *
 * His team's `tactics` (Task 11, tactics.ts; the defaults when absent, which change nothing) shade values, never the
 * list: in the neutral zone a carry toward the zone by entryFactors' carryIn and the dump by its dump (bent by the
 * forwards on the ice); in the zone he attacks (offenceFactors) a rim, a pass to a man below the dots and the office
 * carry by lowCycle, a pass to a point man by pointPass, a shot from TUNING.options.farShot m or more by pointShot, a
 * shot on an odd-man rush by rushShot, protecting it and holding it behind the net by hold; and his patience by
 * patienceFactor. A factor k shifts a value by his pick temperature * ln k (tactics.ts shade): the option's weight in
 * his draw is times k.
 */
export function listOptions(state: GameState, me: PlayerDef, defs: Map<string, PlayerDef>, out: Option[], situation: Situation = ownSituation, tactics: Tactics = NO_TACTICS): Option[] {
  out.length = 0;
  const s = findSkater(state, me.id);
  if (s === null) { out.push({ kind: 'protect', value: 0 }); return out; }
  const sit = readInto(state, s, situation);
  // Shielding it along the boards (Task 9): for that half second he holds it; the battle decides what happens to it.
  if (shieldingInBattle(state, s)) { out.push({ kind: 'protect', value: 0 }); return out; }
  const a = me.attrs, tend = me.tendencies;
  const side = s.side, dir = state.attackDir[side];
  // Task 10: the chance the contact model leaves him the puck for as long as an option keeps it on his blade, skating it
  // (contact.ts keepRawOf: the onset about to land and the pushes he is under, as the resolver plays them; fix round 1:
  // at the option's own velocity and facing). A carry's at its lane's direction and his carrying speed.
  const top = topSpeedOf(me), H = O.contact;
  // (`look`: the contact that keep predicts, for scripts/fit-valuation.ts's fit of when it lands; set by each keepTo,
  // into a slot of lookPool, reused from call to call: chooseOption copies the chosen option's.)
  let look: KeepLook | null = null;
  lookUsed = 0;
  const keepTo = (tx: number, ty: number, cap: number, face: Vec2 | null, horizon: number): number => {
    const k = keepRawOf(state, defs, s, horizon, intentTo(s, top, tx, ty, cap, face));
    const slot = lookPool[lookUsed] ?? (lookPool[lookUsed] = { t: 0, by: '', coming: false, lands: 0, closing: 0 });
    look = keepLookInto(state, slot) ? (lookUsed++, slot) : null;
    return k;
  };
  const p = state.puck.pos;
  const { rx, ly, pressure } = sit;
  const srx = s.pos.x * dir, sly = s.pos.y * dir;
  const outside = rx <= BLUE;
  const mode = sit.breakaway ? 'break' : sit.oddMan ? 'odd' : sit.behindNet ? 'behind' : sit.pressuredLow ? 'low' : 'normal';
  // Tactics (Task 11): in the zone he attacks, the offence factors; in the neutral zone, the entry factors.
  const tac = resolvedOf(tactics);
  const off = offenceFactors(tac);
  // His pick temperature at this decision: a tactic's factor k shifts a value by T0 * ln k (tactics.ts shade), so the
  // option's weight in his draw (chooseOption, at the same temperature) is times k.
  const T0 = pickTemperature(me, pressure);
  const inZone = rx > BLUE;
  let carryIn = 1, dumpK = 1;
  if (sit.zone === 'N' && tac.zoneEntry !== 'mixed') {
    const e = entryFactors(tac, lineHabit(state, side, defs, 'dump', 'F'), lineHabit(state, side, defs, 'carry', 'F'));
    carryIn = e.carryIn; dumpK = e.dump;
  }

  // Patience (Task 8b): in the zone he attacks (no breakaway: there his carry is worth the chance at its end) the puck is
  // worth at least `floor`, his patience times the best look the possession can still produce. The same floor holds for
  // every spot in the zone an option leads to (keepAt, worthAt), so it shifts every comparison alike: an option is worth
  // taking for what it adds to, or risks of, a possession worth that much.
  const floor = rx > BLUE && mode !== 'break' ? patienceOf(state, s, me, sit.oddMan, patienceFactor(tac.offence)) * PROSPECT : 0;
  const spot = threat(rx, ly) * (0.6 + 0.4 * (1 - pressure));
  const here = spot > floor ? spot : floor;
  /** A spot in the zone worth `v` by itself is worth at least the floor. */
  const keepAt = (v: number, drx: number): number => (drx > BLUE && v < floor ? floor : v);
  /**
   * What the puck is worth at a spot in the zone worth `v` by itself, from which a shot would score with chance `gd`: with
   * the floor, at least the floor plus what that shot adds to it (it gives up SHOT_GIVES_UP of the possession when it
   * does not score): he sees the good look a pass or a carry leads to.
   */
  const worthAt = (v: number, gd: number, drx: number): number => {
    if (floor === 0 || drx <= BLUE) return v;
    const w = floor + Math.max(0, gd - SHOT_GIVES_UP * floor);
    return w > v ? w : v;
  };
  // In the zone he attacks, a pass or carry that fails is often won back (Task 8 fix round, measured: TUNING.value.after):
  // it loses the share of the possession's continuation that a failed pass loses, and their rushes the other way.
  // Elsewhere it gives up what he has here and the other side's threat from the spot.
  const AF = V.after;
  // In his own zone (Task 13b) a tired line defends what it gives up worse: the other side's threat counts
  // 1 + TUNING.hardClear.tiredLoss * tired (lineTired: 0 fresh, 1 spent).
  const tired = sit.zone === 'D' ? lineTired(state, side) : 0;
  const loss = rx > BLUE
    ? here * (1 - AF.passFailed.keep / AF.carry.keep) + AF.passFailed.rush * V.turnoverCost * threat(0, 0)
    : here + V.turnoverCost * threat(-rx, -ly) * (1 + HC.tiredLoss * tired);
  const valueOf = (chance: number, to: number, lose: number = loss): number => chance * (to - here) - (1 - chance) * lose;

  // How long he has had it: the longer, the more he wants to move it on.
  const held = sit.held;
  const moveOn = V.hold * held;
  // Passing: worth less in his first O.pass.settle s with it (he has not settled it), more the longer he has it.
  // (Task 8b: the two sides have their own weights; before he has settled it the pass is held back by holdBoost.unsettled.)
  const passOn = V.hold * (held >= O.pass.settle ? B.holdBoost.pass : B.holdBoost.unsettled) * (held - O.pass.settle), shootOn = moveOn * B.holdBoost.shoot;
  const settled = O.pass.settleMin + (1 - O.pass.settleMin) * clamp(held / O.pass.settle, 0, 1);

  // Offside: with the puck outside the zone, any teammate wholly in it (or about to be) puts his team offside if the
  // puck goes in now.
  const mateOffside = outside && mateInZone(state, s, defs);

  // ---- shoot ----
  // (Attribute changes, Task 1: a wrap reads his wrist ratings. Final review I1: the shot at the end of a carry reads the
  // ratings of the kind he would take there, below.)
  const wristSkill = shootingOf(a, 'wrist');
  let g = 0, shootScore = 1, pBlock = 0, traffic = false;
  const rush = shotRush(state, s, defs);
  const rushed = rush.rushed, rushStick = rush.stick;
  const dNet = hyp(GOAL - rx, ly);
  const shootAllowed = mode === 'break' ? dNet < BREAKAWAY_SHOT : mode !== 'behind';
  if (shootAllowed) {
    // His own shot is valued by the kind he would take now (actions.ts shotTypeFor, as executeShot picks it) and his
    // ratings of that kind (attribute changes, Task 1).
    const shotKind = shotTypeFor(state, s, me.shoots, dNet, pressure);
    const shootSkill = shootingOf(a, shotKind);
    const q = shotQuality(rx, ly);
    // An empty net (penalties round, Task 3): from anywhere in front of his own goal line, its chance is the one shot
    // resolution plays (shots.ts emptyNetShot: his spread inside the posts, the checker's stick, the skaters in the
    // lane), no estimate of its own. From behind his own goal line there is no shot (his own net is in the way, and
    // emptyNetShot's lane does not see it). (The icing a long one risks is not valued yet: Task 7.)
    const empty = goalieOf(state, side === 'home' ? 'away' : 'home') === null;
    const look = empty && rx > -GOAL ? emptyNetShot(state, s, me, defs, shotKind, emptyLook) : null;
    if (empty && look === null) {
      // No shot at an empty net from behind his own goal line (g stays 0).
    } else if (look !== null) {
      g = look.chance;
      const se = TUNING.scoreEffects, margin = scoreMargin(state, side);
      shootScore = 1 + ((margin === 'ahead' ? se.leaderShoot : margin === 'behind' ? Math.min(se.maxShoot, se.trailerShoot) : 1) - 1) * O.scoreSoft;
    } else if (q > 0) {
      const open = clamp(Math.abs(goalieShade(state, side)) / B.openNetShade, 0, 1);
      const calm = 1 - pressure * (B.calm.base - a.poise * B.calm.perPoise);
      const se = TUNING.scoreEffects;
      const margin = scoreMargin(state, side);
      const lead = state.score[side] - state.score[side === 'home' ? 'away' : 'home'];
      const late = state.period >= PERIODS && lead === -1 ? 1 - state.clock / PERIOD_SECONDS : 0;
      const scoreShoot = margin === 'ahead' ? se.leaderShoot : Math.min(se.maxShoot, (margin === 'behind' ? se.trailerShoot : 1) * (1 + se.latePush * late));
      g = V.goal * q * shootSkill * (B.openNetWeight[0] + B.openNetWeight[1] * open) * dpow(calm, B.shootPressure);
      // A rushed shot (Task 8b, actions.ts shotRush: a checker in stick reach): his stick gets on it with chance
      // rush.stick, and what gets by him is slower, wilder and easier to save (RU.value of its chance at full rush).
      g *= (1 - rushStick) * (1 - RU.value * rushed);
      // A goalie still in his last save's pose is easier to beat (goalie.ts saveChance `recovering`; Task 8b: the
      // valuation did not see it, so a rebound in front was valued as any shot).
      const gs = state.goalies[side === 'home' ? 'away' : 'home']; // (in his net: an empty net is valued above)
      if (gs.pose !== 'stance' && gs.pose !== 'cover') g *= 1 + O.recovering * clamp(gs.poseT / TUNING.goalie.poseSeconds, 0, 1);
      tw.x = GOAL * dir; tw.y = 0;
      // (The men within TUNING.block.clearOfShooter of him cannot block it in flight: the checker on him is in `rush`.)
      const sw = laneWidth(state, side, p, tw, s.pos, TUNING.block.clearOfShooter);
      const front = netFrontMate(state, s);
      traffic = front !== null;
      g *= shotBadgeFactor(state, s, me, defs, dNet, pressure, front);
      if (dNet >= FAR_SHOT) {
        // From the point (11 m or more, Task 7): a teammate in front of the net screens the goalie (V.traffic), and
        // without a lane (under TUNING.block.path of clear ice) a defender's block chance stops it.
        if (traffic) g += V.traffic;
        if (sw < TUNING.block.path) pBlock = clamp(TUNING.block.base + TUNING.block.perPoint * 70, 0.03, 0.97);
      } else if (sw < O.shotLane[0]) pBlock = 1 - O.shotBlocked[0]; else if (sw < O.shotLane[1]) pBlock = 1 - O.shotBlocked[1];
      // Closer in, a defender in his shooting lane blocks or smothers it: under O.shotLane[1] m of clear ice only
      // O.shotBlocked[1] of it gets through, under O.shotLane[0] only O.shotBlocked[0].
      g *= 1 - pBlock;
      // Half the score effect's size: on a value near zero its full size would swing shooting by far more than real
      // teams change.
      shootScore = 1 + (scoreShoot - 1) * O.scoreSoft;
    }
    // Near a post (a wraparound's end): the chance comes from how far the goalie is from that post.
    const postLy = sgn(sly) * RINK.netHalfWidth;
    if (!empty && hyp(GOAL - srx, postLy - sly) <= WRAP_SHOT) {
      const gl = state.goalies[side === 'home' ? 'away' : 'home'].pos; // (in his net: not empty)
      const gd = hyp(gl.x * dir - GOAL, gl.y * dir - postLy);
      g = Math.max(g, V.goal * O.wrap.goal * clamp(gd / O.wrap.open, 0.1, 1) * wristSkill);
    }
    // A shot scores with chance g (xg). One that does not is worth what follows it (Task 7 review, Important 2; Task 8's
    // outcome model), from the same spot values as every other option (shotAfter). Score effects then scale its value as
    // a habit does (more eager when behind, less when comfortably ahead); on his first touch of a one-timer pass it is
    // worth TUNING.value.oneTimerBonus more.
    if (g > 0) {
      // (At an empty net the chance is execution's own, unclamped.)
      const gc = look !== null ? g : clamp(g, 0, 0.97);
      const fail = look !== null ? emptyNetAfter(look, here) : shotAfter(state, s, me, defs, gc, pBlock, traffic, dNet, pressure, here, rushed, rushStick, shotKind);
      let v = gc * (1 - here) + fail - (1 - gc) * here;
      v = habit(v, tend.shoot);
      v = v >= 0 ? v * shootScore : v / shootScore;
      // A tied-up shooter cannot get a clean shot off (Task 10): its value is times 1 - TUNING.engage.limits.shootValue *
      // his tie (a negative value grows as much the other way).
      // (Task 7: or one pushed on: his load, loadOf.)
      {
        const tie = loadOf(state, s.id);
        if (tie > 0) { const k = 1 - TUNING.engage.limits.shootValue * tie; v = v >= 0 ? v * k : v / k; }
      }
      // Tactics: a shot from the point, or one on an odd-man rush.
      if (inZone && dNet >= FAR_SHOT) v = shade(v, off.pointShot, T0);
      if (mode === 'odd') v = shade(v, off.rushShot, T0);
      const ot = state.oneTimerTaken;
      if (ot !== null && ot.id === s.id && state.tick - ot.tick <= TUNING.shot.types.oneTimerTicks) v += V.oneTimerBonus;
      out.push({ kind: 'shoot', value: v + shootOn, chance: gc });
    }
  }

  // ---- passes ----
  // (Task 12: Playmaker's Vision sees TUNING.badges.visionExtraPasses more.)
  const seen = 1 + Math.floor(a.vision / 25) + (hasBadge(me, "Playmaker's Vision") ? TUNING.badges.visionExtraPasses : 0);
  passIds.length = 0;
  passChances.length = 0;
  // A safe outlet (Task 13b): a pass that works HC.safePass of the time or more to a man with HC.openSpace m of ice.
  let safeOutlet = false;
  passValues.length = 0;
  passSeen.length = 0;
  const plan = state.carrierPlan !== null && state.carrierPlan.id === s.id ? state.carrierPlan : null;
  const fc = dcos(s.facing), fs = dsin(s.facing);
  const passSkill = a.passing;
  for (const m of state.skaters) {
    if (!m.onIce || m.side !== side || m === s || !canReceivePass(state, m)) continue;
    const mrx = m.pos.x * dir, mly = m.pos.y * dir;
    const dx = m.pos.x - p.x, dy = m.pos.y - p.y;
    const l = hyp(dx, dy);
    // Never one who would be offside: with the puck outside, nobody wholly in the zone (or about to be).
    if (outside) {
      const mx = (m.pos.x + Math.max(0, m.vel.x * dir) * dir * B.offsideLookahead) * dir;
      const def = defs.get(m.id);
      if (mx > BLUE + (def ? bodyRadius(def.weightKg) : 0.4)) continue;
    }
    if (mode === 'break' && (mrx < srx - LEVEL || threat(mrx, mly) <= threat(rx, ly))) continue;
    if (mode === 'odd' && mrx < srx - LEVEL) continue;
    // Pressured low (final review, Important 4): the pass up to the point or the high slot stays on his list at its honest
    // value (the lane, the pressure on his release, the receiver's situation, all below): a poorer choice under pressure,
    // not none. (It was removed: hockey's standard answer to pressure low.)
    if (mode === 'behind' && (mrx < OUT_FRONT_MIN_RX || mrx > GOAL)) continue;
    // Behind his back: seen only with good vision.
    if ((dx * fc + dy * fs) / (l || 1) < BEHIND_COS && a.vision < BEHIND_VISION) continue;
    // A pass he can make (passing.ts planPass: the receiver can take it, its hand's range, no body in the lane, not too
    // hard), aimed at the receiver's blade.
    const pp = planPass(state, s, m, defs, planScratch);
    if (pp === null) continue;
    const pl = hyp(pp.aim.x - p.x, pp.aim.y - p.y);
    let chance = O.pass.base - O.pass.perMetre * Math.max(0, pl - O.pass.from) - V.skill.pass * (100 - passSkill);
    // (Task 10 fix round 1: the flat pressure term, pressure * (0.3 - 0.002 * passing), is gone: refitted by
    // scripts/fit-valuation.ts to nothing. Passes under full pressure completed 0.674 against 0.520 valued, 0.784 against
    // 0.722 unpressured: it stood in for losing the puck before the release, which execution never plays, as the pass
    // goes on the tick he decides it. His pressure still reaches the pass through the lane and the checker's stick.)
    // Settled on it, and the chance he handles it (passing.ts receiveChance, against the best there is).
    chance *= settled * (pp.chance / RECEIVE_BEST) * O.pass.hand[pp.hand];
    // A lane an opponent can get his stick into first (pp.cover) is riskier, the less so the better he passes.
    // (Or the stick of the checker beside him: pp.checker.)
    chance *= 1 - Math.sqrt(pp.cover > pp.checker ? pp.cover : pp.checker) * clamp(O.pass.cover - O.pass.coverPerPoint * passSkill, 0, 1);
    // A man on the receiver as it arrives (pp.contest) can take it off him or knock it loose as he gets it.
    chance *= 1 - pp.contest * O.pass.contest;
    // The goalie and the net frames are in the way of a pass as much as a skater is (passLaneWidth, to the aim).
    const w = pp.lane;
    if (w < O.pass.narrow) chance *= O.pass.narrowFactor; else if (w < L.open) chance *= V.shadowed;
    const space = spaceAt(state, side, m.pos);
    if (space < L.space) chance *= O.pass.crowded + space / O.pass.crowdedPer;
    // Set from play (Task 8b, O.pass.fit): the product of the terms above understates how often a hard pass gets through.
    chance = clamp(O.pass.fit.base + O.pass.fit.slope * clamp(chance, 0, 1), 0.03, 0.97);
    // A tied-up receiver (Task 10 close-out): his catch is cut as execution cuts it (passing.ts receiveChance, tiedChance
    // with TUNING.engage.limits.receive), after the fit, so the carrier sees it whole and looks elsewhere or waits.
    { const tie = loadOf(state, m.id); if (tie > 0) chance = tiedChance(chance, tie, TUNING.engage.limits.receive); } // (Task 7: loadOf)
    if (chance >= HC.safePass && space >= HC.openSpace) safeOutlet = true;
    // A pass across the front of the net makes the goalie move: the receiver's shot is worth more (O.pass.across).
    const qm = shotQuality(mrx, mly), opn = openAt(space);
    let to = threat(mrx, mly) * opn;
    if (qm > 0 && rx > BLUE) {
      const rd = defs.get(m.id);
      // His shot off it (attribute changes, Task 1; final review I1): by his ratings of the kind he would take there
      // (actions.ts shotKindAt, as shotTypeFor picks it): a one-timer when it would be a one-timer pass (isOneTimerPass, as
      // executePass marks it), else a slapshot or a wrist shot by his distance and the pressure his space implies.
      const kind = shotKindAt(hyp(GOAL - mrx, mly), pressureFromSpace(space), isOneTimerPass(state, s, pp.aim));
      const gm = V.goal * qm * (rd ? shootingOf(rd.attrs, kind) : 1);
      to = worthAt(to, gm * B.openNetWeight[0] * lookLeft(space, rd ? rd.attrs.poise : 70), mrx);
      to += gm * O.pass.across * clamp(Math.abs(mly - ly) / O.pass.acrossFull, 0, 1);
    } else to = keepAt(to, mrx);
    let v = valueOf(chance, to);
    // From inside the zone, a pass out to a man at or outside the line, who will carry it back in while the passer
    // (and whoever else) is still inside, puts them offside.
    if (!outside && mrx < BLUE + 1) v -= V.offside;
    v = habit(v, tend.pass);
    // Tactics: a pass to the point, or one low (the cycle).
    if (inZone) v = shade(v, isPoint(state, m) ? off.pointPass : mrx > DOTS ? off.lowCycle : 1, T0);
    v += passOn;
    // Vision: he sees the best `seen` passes as he reads them (value plus the error of his read, fixed for the possession).
    passKey.toId = m.id;
    const sv = v + readError(plan, passKey, T0, sit.since, me);
    let i = passSeen.length;
    while (i > 0 && passSeen[i - 1]! < sv) i--;
    if (i >= seen) continue;
    passSeen.splice(i, 0, sv);
    passValues.splice(i, 0, v);
    passIds.splice(i, 0, m.id);
    passChances.splice(i, 0, chance);
    if (passValues.length > seen) { passValues.length = seen; passIds.length = seen; passSeen.length = seen; passChances.length = seen; }
  }
  for (let i = 0; i < passIds.length; i++) out.push({ kind: 'pass', toId: passIds[i]!, value: passValues[i]!, chance: passChances[i]! });

  // ---- carry lanes ----
  const ph = a.puckHandling;
  const carryCap = carrySpeedCap(me, sit, 'net');
  const carry = (lane: CarryLane, trx: number, tly: number): void => {
    trx = clamp(trx, -GOAL, GOAL + 2.2);
    tly = clamp(tly, -RINK.halfWidth + 1.5, RINK.halfWidth - 1.5);
    // A lane that ends where he already is (in a corner, against the boards) is no carry: he would arrive at once and
    // choose again (Task 8b: 1,100 such arrivals a game with the carry wide down low).
    // (Only in the zone: outside it, held up at the line, a short carry back is his way to wait for his team to tag up.)
    if (!outside && hyp(trx - srx, tly - sly) < CARRY_MIN) return;
    // Never carry the puck in while a teammate is still in the zone.
    if (outside && mateOffside && trx > BLUE - B.holdUpGap) trx = BLUE - B.holdUpGap;
    tw.x = trx * dir; tw.y = tly * dir;
    const w = laneWidth(state, side, s.pos, tw);
    const block = w < O.carry.laneFrom ? ((O.carry.laneFrom - w) / O.carry.laneFrom) * O.carry.laneCost : 0;
    // Task 10: times keepCarry, the contact model's chance he still has it over TUNING.options.contact.carry, skating
    // this lane (fix round 1).
    const keepCarry = keepTo(tw.x, tw.y, carryCap, null, H.carry), lookCarry = look;
    // (Task 10 review fix round 1: the flat pressure term, pressure * (carry.pressure or pressureOut - pressurePerPoint *
    // puckHandling), is gone: with keepThrough in place it refitted to nothing, in the zone and out of it
    // (scripts/fit-valuation.ts; it had stood in for losing the puck to the checker, which keepThrough now reads).)
    const chance = clamp(clamp(O.carry.base - V.skill.carry * (100 - ph) - block, 0.03, 0.97) * keepCarry, 0.03, 0.97);
    // On a breakaway a carry at the net leads to the shot or deke at its end: worth that chance to score (the goalie
    // square to him), not the threat of the spot.
    // A carry that ends inside DEKE_FROM of the net ends in a deke, with the goalie to beat at close range: V.deke of it.
    // (Task 8 fix round 2: valued as the shot is, so the shot that ends it keeps what a saved shot keeps, not nothing.)
    // (Final review I1: the shot at its end is valued by his ratings of the kind he would take there, actions.ts
    // shotKindAt, from its distance and the pressure the space there implies.)
    const sp = spaceAt(state, side, tw), endD = hyp(GOAL - trx, tly);
    const endKind = shotKindAt(endD, pressureFromSpace(sp), false);
    const gEnd = V.goal * shotQuality(trx, tly) * shootingOf(a, endKind) * B.openNetWeight[0] * (endD < DEKE_FROM ? V.deke : 1);
    let to: number;
    // (Task 8b: what the shot at its end keeps is a share of the possession he has now, `here`, as for the shot option;
    // the worth of the spot at its end counted that shot a second time.)
    if (mode === 'break') to = gEnd + (1 - gEnd) * endKeep(accuracyFor(a, endKind), endD) * here;
    else to = worthAt(threat(trx, tly) * openAt(sp), gEnd * lookLeft(sp, a.poise), trx);
    let v = valueOf(chance, to);
    v = habit(v, tend.carry);
    // Tactics: a carry toward the zone from the neutral zone (entry), the office (the cycle).
    if (sit.zone === 'N' && trx > srx) v = shade(v, carryIn, T0);
    else if (lane === 'office') v = shade(v, off.lowCycle, T0);
    v -= moveOn;
    out.push({ kind: 'carry', lane, to: { x: tw.x + 0, y: tw.y + 0 }, value: v, chance, keep: keepCarry, look: lookCarry });
  };
  const ps = sgn(sly);
  if (mode === 'break') {
    if (dNet < DEKE_FROM) {
      // (Round the goalie; at an empty net, Task 3, round the middle of it.)
      const gn = goalieOf(state, side === 'home' ? 'away' : 'home');
      const gly = gn === null ? 0 : gn.pos.y * dir;
      carry('net', GOAL - 1.2, gly + (sly >= gly ? -DEKE_ACROSS : DEKE_ACROSS));
    } else {
      const tx = GOAL - 1.5, l = hyp(tx - srx, -sly) || 1, k = Math.min(1, 6 / l);
      carry('net', srx + (tx - srx) * k, sly - sly * k);
    }
  } else if (mode === 'behind') {
    // Hold: the frame between him and the nearest opponent.
    let oly = 0, od = Infinity;
    for (const o of state.skaters) {
      if (!o.onIce || o.side === side || o.downT > 0) continue;
      const d = hyp(o.pos.x - s.pos.x, o.pos.y - s.pos.y);
      if (d < od) { od = d; oly = o.pos.y * dir; }
    }
    // Holding, the frame shields him and the passes out front stay open to him: he keeps O.hold.keep of the best one's worth.
    const hy = Math.abs(oly) > RINK.netHalfWidth ? -sgn(oly) * HOLD_LY : clamp(sly, -HOLD_LY, HOLD_LY);
    tw.x = HOLD_RX * dir; tw.y = hy * dir;
    // (Fix round 1: holding, he is standing, facing out front where brain.ts faces him.)
    holdFace.x = HOLD_FACE_RX * dir; holdFace.y = 0;
    // (Review fix round 1: skating to the hold spot at the hold's speed cap, as brain.ts skates him there, facing out front.)
    const keepHold = keepTo(tw.x, tw.y, carrySpeedCap(me, sit, 'hold'), holdFace, H.carry), lookHold = look;
    const keep = clamp((O.hold.base - pressure * O.hold.pressure) * keepHold, 0.03, 0.97);
    let bestPass = -Infinity;
    for (const pv of passValues) if (pv > bestPass) bestPass = pv;
    const kept = passValues.length > 0 ? Math.max(0, bestPass - passOn) * O.hold.keep : 0;
    out.push({ kind: 'carry', lane: 'hold', to: { x: tw.x + 0, y: tw.y + 0 }, value: shade(keep * kept - (1 - keep) * loss, off.hold, T0) - moveOn, chance: keep, keep: keepHold, look: lookHold });
    // Wrap: to the post the goalie is further from, worth what a shot from there would be.
    // (At an empty net, Task 3, either post is open: the wrap's chance is its most, O.wrap.open or more from a goalie.)
    const gn = goalieOf(state, side === 'home' ? 'away' : 'home');
    const grx = gn === null ? GOAL : gn.pos.x * dir, gly = gn === null ? 0 : gn.pos.y * dir;
    const wy = hyp(grx - GOAL, gly - RINK.netHalfWidth) >= hyp(grx - GOAL, gly + RINK.netHalfWidth) ? 1 : -1;
    const gd = gn === null ? O.wrap.open : hyp(grx - GOAL, gly - wy * RINK.netHalfWidth);
    tw.x = WRAP_RX * dir; tw.y = wy * WRAP_LY * dir;
    const w = laneWidth(state, side, s.pos, tw);
    const keepWrap = keepTo(tw.x, tw.y, carryCap, null, H.carry), lookWrap = look;
    // (Task 10 review fix round 1: no pressure term: wrap.pressure refitted to nothing with keepThrough in place.)
    const chance = clamp((O.wrap.base - (w < O.wrap.laneFrom ? (O.wrap.laneFrom - w) * O.wrap.laneCost : 0)) * keepWrap, 0.03, 0.97);
    const wrapG = V.goal * O.wrap.goal * clamp(gd / O.wrap.open, 0.1, 1) * wristSkill;
    // A wrap ends in a shot: it scores, or keeps what a shot that does not score keeps of the possession (Task 8b).
    const v = habit(valueOf(chance, wrapG + (1 - wrapG) * (1 - SHOT_GIVES_UP) * here), tend.carry) - moveOn;
    out.push({ kind: 'carry', lane: 'wrap', to: { x: tw.x + 0, y: tw.y + 0 }, value: v, chance, keep: keepWrap, look: lookWrap });
  } else {
    // Pressured low (Task 8b): he can skate it away from the man on him toward the corner (it was shoot or protect only
    // off the wall: 97 attempts a game came from there).
    if (mode === 'low') carry('wide', Math.min(srx + CARRY_IN_ZONE, GOAL - 1), ps * Math.min(Math.abs(sly) + 3, 10.5));
    else {
      if (sit.zone === 'O') {
        const tx = GOAL - NET_LANE_OUT, l = hyp(tx - srx, -sly) || 1, k = Math.min(1, CARRY_IN_ZONE / l);
        carry('net', srx + (tx - srx) * k, sly - sly * k);
        carry('wide', Math.min(srx + CARRY_IN_ZONE, GOAL - 1), ps * Math.min(Math.abs(sly) + 1.5, 10.5));
        if (mode === 'normal') carry('middle', Math.min(srx + 3, 20), sly * 0.4);
      } else {
        carry('net', srx + B.carryAhead, sly * 0.6);
        carry('wide', srx + B.carryAhead, ps * 9);
        if (mode === 'normal') carry('middle', srx + B.carryAhead, 0);
      }
    }
    // The office: low on the wall with nobody of his behind the net.
    if (mode !== 'odd' && rx > DOTS && Math.abs(sly) > OFFICE_WALL && !teammateBehind(state, s)) carry('office', OFFICE_RX, ps * OFFICE_LY);
  }

  // ---- rim (the cycle) ----
  // Only along the boards (within RIM_BOARDS m of them) or from behind the goal line: from the slot a rim goes at the net.
  if ((mode === 'low' || mode === 'behind') && (distToBoards(p) <= RIM_BOARDS || rx > GOAL)) {
    let to: SkaterState | null = null;
    for (let k = 0; k < state.skaters.length; k++) {
      const m = state.skaters[k]!;
      if (!m.onIce || m.side !== side || m === s || !canReceivePass(state, m)) continue;
      const j = planOf(state, m.id).job;
      if (j === 'lowSupport' || j === 'office') { to = m; break; }
    }
    let drx: number, dly: number;
    if (to !== null) { drx = to.pos.x * dir; dly = to.pos.y * dir; } else { drx = GOAL - RIM.corner.back; dly = -ps * RIM.corner.y; }
    tw.x = drx * dir; tw.y = dly * dir;
    // Round the boards to nobody is a puck thrown away unless his team is nearer it: O.blindRim of the race.
    // (Task 8b close-out, O.rimFit, set from play: after a rim in the zone the other side has the puck within 4 s 0.23 to
    // 0.34 of the time, about as after a carry; the race alone valued it lost half the time or more.)
    const chance = clamp(O.rimFit.base + O.rimFit.slope * race(state, s, tw, to) * (to === null ? O.blindRim : 1), 0.03, 0.97);
    const v = habit(valueOf(chance, keepAt(threat(drx, dly) * openAt(spaceAt(state, side, tw)), drx)), tend.pass);
    out.push({ kind: 'rim', toId: to === null ? null : to.id, value: inZone ? shade(v, off.lowCycle, T0) : v });
  }

  // ---- dump (neutral zone) or clear (own zone) ----
  if (mode === 'normal' && sit.zone === 'N' && !mateOffside) {
    const D = TUNING.dump.spot;
    tw.x = D.x * dir; tw.y = D.y * dir;
    let chance = race(state, s, tw, null);
    tw.y = -tw.y;
    chance = (chance + race(state, s, tw, null)) / 2;
    let v = valueOf(chance, threat(D.x, D.y), here + V.turnoverCost * threat(-D.x, D.y));
    // (Penalties round, Task 4: a short-handed team may ice it.)
    if (rx < 0 && !shortHanded(state, side)) v -= V.icing;
    out.push({ kind: 'dump', value: shade(habit(v, tend.dump), dumpK, T0) });
  }
  if (mode === 'normal' && sit.zone === 'D') {
    const cx = RIM.clear.x;
    tw.x = cx * dir; tw.y = ps * CLEAR_LY * dir;
    const chance = race(state, s, tw, null);
    const v = valueOf(chance, threat(cx, ps * CLEAR_LY), here + V.turnoverCost * threat(-cx, -ps * CLEAR_LY) * (1 + HC.tiredLoss * tired));
    // Unpressured, a clear throws away a puck he could carry or pass out: it costs O.clearIdle * (1 - pressure).
    out.push({ kind: 'clear', value: habit(v - O.clearIdle * (1 - pressure), tend.dump) });
  }

  // ---- the hard clear (own zone, Task 13b) ----
  // Only under pressure (HC.pressureFrom or more) and with no safe outlet: then he moves the puck on another way.
  // Task 14 (a last resort he can physically play): he has had the puck HC.settle s (two thirds were fired the tick he
  // got it), and where it must go is within HC.turn (rad) of the way he faces (over a third went more than 90 degrees
  // off his facing: behind him).
  if (sit.zone === 'D' && mode === 'normal' && pressure >= HC.pressureFrom && !safeOutlet && sit.since >= HC.settle && canFireHardClear(state, s, me)) {
    const v = hardClearValue(state, s, me, defs, here, tired);
    out.push({ kind: 'hardClear', value: habit(v - O.clearIdle * (1 - pressure), tend.dump) });
  }

  // ---- protect ----
  // (Task 8b: on an odd-man rush too. With a man on him he can shield it and wait for help; it was shoot or carry on.)
  // Contact and flow, Task 9 fix round 1: offered only when an opponent can reach him (shieldReachable): with nobody near,
  // shielding is the same act as carrying it, so it is no option. An availability rule, not a value term.
  if ((mode === 'normal' || mode === 'low' || mode === 'odd') && shieldReachable(state, s)) {
    // (Contact and flow, Task 9: the open-ice battle's keep chance, openIceKeep, went with the battle; Task 10 values
    // shielding through the contact it will meet.)
    // Task 10: and no more than keepThrough over TUNING.options.contact.protect gives him (the contact model's chance,
    // within [0.03, 0.97]), shielding as the brain will: to shieldTarget at the shield's speed, facing it (fix round 1).
    shieldTarget(state, defs, s, shieldAt);
    const keepProtect = keepTo(shieldAt.x, shieldAt.y, SHIELD.speed, null, H.protect), lookProtect = look;
    const keep = Math.min(clamp(O.protect.base - pressure * ((outside ? O.protect.lossOut : O.protect.loss) - O.protect.lossPerPoint * composite(a, PROTECTING)), 0.03, 0.97), clamp(keepProtect, 0.03, 0.97));
    // Unpressured, shielding it buys him nothing a carry would not (Task 9: the shield moves; it no longer stands still):
    // it costs O.protect.idle * (1 - pressure).
    const pv = valueOf(keep, here);
    out.push({ kind: 'protect', value: (inZone ? shade(pv, off.hold, T0) : pv) - moveOn - O.protect.idle * (1 - pressure), chance: keep, keep: keepProtect, look: lookProtect });
  }
  if (out.length === 0) out.push({ kind: 'protect', value: 0 });
  return out;
}

const HC = TUNING.hardClear;
/** How tired `side`'s men on the ice are (Task 13b): 0 at full energy, 1 at TUNING.hardClear.tiredSpan below it (mean). */
function lineTired(state: GameState, side: Side): number {
  let energy = 0, n = 0;
  for (const m of state.skaters) if (m.onIce && m.side === side) { energy += m.energy; n++; }
  return n > 0 ? clamp((1 - energy / n) / HC.tiredSpan, 0, 1) : 0;
}
const hcPlan: HardClearPlan = { glass: false, aim: { x: 0, y: 0 }, speed: 0, vz: 0 };
const PICKUP_SPEED = HC.knock.minSpeed;
/** Scratch for a knocker's blade (hardClearOutlook). */
const knockBlade: Vec2 = { x: 0, y: 0 };
/** The end-zone faceoff dots (rx, |ly|): the line the hybrid-icing race is to (referee.ts), and the icing faceoff. */
const DOT_LINE = Math.abs(FACEOFF_DOTS.end[0]!.x), DOT_LY = Math.abs(FACEOFF_DOTS.end[0]!.y);
/** Icing (Task 13b): a faceoff at his own end's dot that the other team wins half the time, valued from there. */
const ICING_LOSS = 0.5 * V.turnoverCost * threat(DOT_LINE, DOT_LY);

/**
 * What the hard clear `s` would fire now is worth (Task 13b; actions.ts hardClearPlan fires the same). It flies (no
 * friction) for its flight time, lands keeping TUNING.hardClear.landKeep of its speed, then slides (ICE_DECAY) and can
 * be played once under PICKUP_SPEED m/s: `pick` is how
 * far along it gets that far, `stop` how far it would go untouched (off the glass, along the boards at
 * TUNING.boards.along of its speed after it meets them). Before that:
 * - knocked down: each opponent within his reach of its line (not over his head on a flip, not the checkers within
 *   TUNING.pass.clearOfPasser of him) whose blade is within TUNING.pass.stickLane of its line tries off the stick, else
 *   one whose body is within TUNING.pass.interceptRange tries with the body, with passing.ts knockChance (hand-eye in
 *   it), as tryKnockDown does; then it
 *   is theirs where he stands (the turnover cost from there).
 * - icing: when it would stop beyond the far goal line, the other team's nearest man to the dot line against his team's
 *   nearest (0.5 + V.racePerMetre per metre between them, read through TUNING.hardClear.fit.ice, set from play); it costs a faceoff at his own end's dot
 *   that the other team wins half the time (ICING_LOSS, from the threat there), defended by the same men (no change: times
 *   1 + tiredLoss * `tired`, as every loss in his own zone).
 * - otherwise it is played at `pick` (the far corner when it reaches the line, and then his team's fit.played of the
 *   time, measured): his team's first with the race chance times fit.race (measured),
 *   worth the threat there plus a clean change (`change` times how tired his line is) and the late-lead bonus; else the
 *   other team's there (the turnover cost from there).
 * `here` and `tired` (lineTired) are listOptions'.
 */
/** Whether the hard clear's aim (actions.ts hardClearPlan) is within TUNING.hardClear.turn of the way he faces. */
function canFireHardClear(state: GameState, s: SkaterState, me: PlayerDef): boolean {
  const plan = hardClearPlan(state, s, me, hcPlan);
  const ax = plan.aim.x - state.puck.pos.x, ay = plan.aim.y - state.puck.pos.y, al = hyp(ax, ay);
  if (al <= 0) return false;
  return (dcos(s.facing) * ax + dsin(s.facing) * ay) / al >= dcos(HC.turn);
}

/** hardClearOutlook's result: the chances it is knocked down, iced and (played) his team's, and where it is played. */
export type HardClearOutlook = { knocked: number; knockRx: number; knockLy: number; reaches: boolean; ice: number; win: number; rx: number; ly: number };
const outlookScratch: HardClearOutlook = { knocked: 0, knockRx: 0, knockLy: 0, reaches: false, ice: 0, win: 0, rx: 0, ly: 0 };

/** What hardClearValue expects of the hard clear `s` would fire now (attack-relative spots), written into `out`. */
export function hardClearOutlook(state: GameState, s: SkaterState, me: PlayerDef, defs: Map<string, PlayerDef>, out: HardClearOutlook = outlookScratch): HardClearOutlook {
  const side = s.side, dir = state.attackDir[side];
  const p = state.puck.pos;
  const plan = hardClearPlan(state, s, me, hcPlan);
  const h = plan.speed, tf = (2 * plan.vz) / GRAVITY;
  const ax = plan.aim.x - p.x, ay = plan.aim.y - p.y, al = hyp(ax, ay) || 1;
  const ux = ax / al, uy = ay / al;
  // Along-the-ice progress (rx, attack-relative) of its first playable spot and of where it would stop.
  const air = h * tf;
  // It lands on its edge (game.ts: TUNING.hardClear.landKeep of its speed), then slides.
  const slideV = (plan.glass ? h * TUNING.boards.along : h) * HC.landKeep;
  const cosx = plan.glass ? 1 : ux * dir;
  const pickD = air + Math.max(0, slideV - PICKUP_SPEED) / ICE_DECAY, stopD = air + slideV / ICE_DECAY;
  const rx0 = p.x * dir, ly0 = p.y * dir;
  out.reaches = rx0 + stopD * cosx > GOAL + 0.5;
  // Knocked down on its way (as tryKnockDown).
  let through = 1, knockRx = 0, knockLy = 0, knockW = 0;
  const lowUntil = plan.glass ? Infinity : h * ((plan.vz - Math.sqrt(Math.max(0, plan.vz * plan.vz - 2 * GRAVITY * HC.knock.maxZ))) / GRAVITY);
  const lowFrom = plan.glass ? Infinity : air - lowUntil;
  // Off the glass it runs to the boards, then along them (up ice) from where it meets them.
  const toBoards = plan.glass ? al : Infinity;
  // How far (m) the point (x, y) is off its path where it is low enough to knock down, or Infinity where it is not.
  const offPath = (x: number, y: number): number => {
    const ox = x - p.x, oy = y - p.y;
    let along = ox * ux + oy * uy, off = Math.abs(ox * uy - oy * ux);
    if (along > toBoards) { const bx = (x - plan.aim.x) * dir; along = toBoards + bx; off = Math.abs(y - plan.aim.y); if (bx < 0) return Infinity; }
    // A stick at the puck as it leaves his blade reaches it too (along a little below 0).
    if (along <= -TUNING.pass.stickLane || along > pickD || (along > lowUntil && along < lowFrom)) return Infinity;
    return off;
  };
  for (const o of state.skaters) {
    if (!o.onIce || o.side === side || o.downT > 0) continue;
    // (The checkers within clearOfPasser of him as he lets it go get no try: actions.ts checkersOf.)
    if (hyp(o.pos.x - s.pos.x, o.pos.y - s.pos.y) <= TUNING.pass.clearOfPasser) continue;
    const d = defs.get(o.id);
    if (d === undefined) continue;
    // As tryKnockDown decides it (attribute changes, Task 2 fix round 1): his stick blade within TUNING.pass.stickLane of
    // its path tries off the stick, else his body within TUNING.pass.interceptRange of it tries with the body, else no try;
    // the chance is the one execution draws against (passing.ts knockChance, his hand-eye in it).
    const b = bladePos(o.pos, o.facing, d.shoots, knockBlade);
    let stick: boolean;
    if (offPath(b.x, b.y) <= TUNING.pass.stickLane) stick = true;
    else if (offPath(o.pos.x, o.pos.y) <= TUNING.pass.interceptRange) stick = false;
    else continue;
    const c = knockChance(d, h, stick);
    knockW += through * c; knockRx += through * c * o.pos.x * dir; knockLy += through * c * o.pos.y * dir;
    through *= 1 - c;
  }
  out.knocked = 1 - through;
  out.knockRx = knockW > 0 ? knockRx / knockW : 0; out.knockLy = knockW > 0 ? knockLy / knockW : 0;
  // Where it is first played, and the icing race.
  out.ice = 0;
  if (out.reaches) {
    out.rx = GOAL - 1; out.ly = sgn(ly0) * 8;
    let ours = Infinity, theirs = Infinity;
    for (const o of state.skaters) {
      // (Task 14, Task 13b review Minor 6: a man heading off for a change is in no icing race, as in referee.ts.)
      if (!o.onIce || o.downT > 0 || o.leaving) continue;
      const dd = Math.max(0, DOT_LINE - o.pos.x * dir);
      if (o.side === side) ours = Math.min(ours, dd); else theirs = Math.min(theirs, dd);
    }
    out.ice = theirs === Infinity ? 0 : clamp(HC.fit.ice.base + HC.fit.ice.slope * clamp(0.5 + V.racePerMetre * (ours - theirs), 0, 1), 0.03, 0.97);
  } else {
    out.rx = clamp(rx0 + pickD * cosx, -GOAL, GOAL - 1);
    out.ly = plan.glass ? sgn(ly0) * (RINK.halfWidth - 1.5) : clamp(ly0 + pickD * uy * dir, -RINK.halfWidth + 1.5, RINK.halfWidth - 1.5);
  }
  tw.x = out.rx * dir; tw.y = out.ly * dir;
  // Reaching the far end and not iced: his team's HC.fit.played of the time (measured).
  out.win = out.reaches ? HC.fit.played : HC.fit.race * race(state, s, tw, null);
  return out;
}

/** `side` is short-handed now (strength.ts situationOf; penalties round, Task 4): it may ice the puck. */
function shortHanded(state: GameState, side: Side): boolean {
  return state.box[side].length > 0 && situationOf(state, side) === 'shortHanded';
}

function hardClearValue(state: GameState, s: SkaterState, me: PlayerDef, defs: Map<string, PlayerDef>, here: number, tired: number): number {
  const side = s.side;
  const o = hardClearOutlook(state, s, me, defs);
  // Penalties round, Task 4: short-handed it cannot be iced (referee.ts: no race starts), so no ICING_LOSS: it is played
  // at the far end as a clear that is not iced. And fired from his own zone it may leave the rink over the glass, a delay
  // of game, always called: TUNING.penalties.glassOut of the time (off the glass, or flipped; hcPlan is the plan the
  // outlook just read), at the cost of a penalty (penalties.ts foulCost). Nothing at strictness 0.
  const ice = shortHanded(state, side) ? 0 : o.ice;
  const out = TUNING.penalties.strictness > 0 ? (hcPlan.glass ? TUNING.penalties.glassOut.glass : TUNING.penalties.glassOut.flip) : 0;
  // Task 14 (Task 13b review Minor 5): every losing branch gives up what he has here too, as valueOf charges a loss
  // (they left `here` out, so both clears were valued above passes and carries by about a third of a pick temperature).
  const knockCost = o.knocked > 0 ? here + V.turnoverCost * threat(-o.knockRx, -o.knockLy) * (1 + HC.tiredLoss * tired) : 0;
  // A clean clear: a change for a tired line, time off the clock with a lead late.
  const lead = state.score[side] - state.score[side === 'home' ? 'away' : 'home'];
  const late = state.period >= PERIODS && lead > 0 ? 1 - state.clock / PERIOD_SECONDS : 0;
  const clean = HC.change * tired + HC.lateLead * late;
  const played = o.win * (threat(o.rx, o.ly) - here + clean) - (1 - o.win) * (here + V.turnoverCost * threat(-o.rx, -o.ly) - clean);
  // Iced: a faceoff in his end (ICING_LOSS), defended by the same men (no change).
  return (1 - o.knocked) * ((1 - ice) * played - ice * (here + ICING_LOSS * (1 + HC.tiredLoss * tired))) - o.knocked * knockCost - foulCost(state, side, out);
}

/** Whether a teammate of `s` with job netFront stands within TRAFFIC_NEAR (m) of the centre of the net `s` attacks. */
/** The nearest on-ice skater of `side` (not down) to the attack-relative spot (rx, ly) of `att`'s attack (m). */
function nearestTo(state: GameState, side: Side, att: Side, rx: number, ly: number): number {
  const dir = state.attackDir[att];
  const x = rx * dir, y = ly * dir;
  let best = Infinity;
  for (const m of state.skaters) {
    if (!m.onIce || m.side !== side || m.downT > 0) continue;
    const d = hyp(m.pos.x - x, m.pos.y - y);
    if (d < best) best = d;
  }
  return best;
}

const POSES_ALL: readonly SavePose[] = ['glove', 'blocker', 'pad', 'butterfly'];

/**
 * What a shot by `s` that does not score is worth (Task 7 review, Important 2; Task 8 fix round): the sum over what can
 * follow it of its chance times its value. Each outcome keeps a measured share of the possession's continuation (`here`,
 * the same spot value every option uses) and gives the other side a measured share of rushes the other way, worth their
 * threat from centre ice times turnoverCost (TUNING.value.after, measured in play: what follows a carry in the zone is the
 * baseline). The shot is of `kind` (attribute changes, Task 1): its accuracy and its type's speed (actions.ts typeSpeedOf) are
 * that kind's. The outcomes: blocked (`laneBlock`, or by the stick of the checker rushing him); wide (TUNING.shot.wild's chance for him here; a miss or a post); saved,
 * split as rebounds.ts saveOutcomeChances does for this goalie (averaged over his poses; screened with a teammate in
 * front): held, steered, or a rebound, whose share is scaled by who is nearer the rebound spot now (0.5 + REBOUND_EDGE
 * per metre, within [0.1, 0.9], against an even 0.5).
 */
function shotAfter(state: GameState, s: SkaterState, me: PlayerDef, defs: Map<string, PlayerDef>, gc: number, laneBlock: number, traffic: boolean, dNet: number, pressure: number, here: number, rushed: number, rushStick: number, kind: ShotType): number {
  const side = s.side, opp: Side = side === 'home' ? 'away' : 'home';
  const a = me.attrs, W = TUNING.shot.wild, AF = V.after;
  // A rushed shot (Task 8b): the checker's stick blocks RU.stick.block of the shots it gets on and deflects the rest wide;
  // what gets by him is wilder (RU.wild) and slower (RU.speed).
  const pBlock = rushStick * RU.stick.block + (1 - rushStick) * laneBlock;
  const wide = rushStick * (1 - RU.stick.block)
    + (1 - rushStick) * (1 - laneBlock) * clamp(W.base + (100 - accuracyFor(a, kind)) * W.perPoint + pressure * W.pressure + dNet * W.perMetre + rushed * RU.wild, 0.03, 0.97);
  const saved = Math.max(0, 1 - gc - pBlock - wide);
  const gd = defs.get(state.goalies[opp].id); // (shotAfter values a shot at a goalie in his net; an empty net: emptyNetAfter)
  const rc = gd?.goalie?.reboundControl ?? 70;
  const speed = typeSpeedOf(a, kind) * (1 - RU.speed * rushed);
  let held = 0, steered = 0, rebound = 0;
  for (const pose of POSES_ALL) {
    const c = saveOutcomeChances({ pose, speed, screened: traffic, tipped: false, reboundControl: rc });
    held += c.held / 4; steered += c.steered / 4; rebound += c.rebound / 4;
  }
  const rushCost = V.turnoverCost * threat(0, 0);
  const val = (o: { keep: number; rush: number }, scale = 1): number => here * Math.min(1, (o.keep * scale) / AF.carry.keep) - o.rush * rushCost;
  const ours = clamp(0.5 + REBOUND_EDGE * (nearestTo(state, opp, side, GOAL - REBOUND_OUT, 0) - nearestTo(state, side, side, GOAL - REBOUND_OUT, 0)), 0.1, 0.9);
  return pBlock * val(AF.blocked) + wide * val(AF.wide)
    + saved * (held * val(AF.held) + steered * val(AF.steered) + rebound * val(AF.rebound, ours / 0.5));
}

const emptyLook: EmptyNetLook = { sigma: 0, stick: 0, onNet: 0, block: 0, chance: 0 };

/**
 * What a shot at an empty net that does not score is worth (penalties round, Task 3), from shotAfter's outcome values:
 * blocked (the checker's stick, RU.stick.block of the shots it gets on, or a skater in the lane) or wide (the rest of
 * what the stick gets on, and what is off line between the posts). Nothing is saved. (The icing a long one risks is
 * the late pull's to value, Task 7.)
 */
function emptyNetAfter(look: EmptyNetLook, here: number): number {
  const AF = V.after;
  const blocked = look.stick * RU.stick.block + (1 - look.stick) * look.block;
  const wide = look.stick * (1 - RU.stick.block) + (1 - look.stick) * (1 - look.block) * (1 - look.onNet);
  const rushCost = V.turnoverCost * threat(0, 0);
  const val = (o: { keep: number; rush: number }): number => here * Math.min(1, o.keep / AF.carry.keep) - o.rush * rushCost;
  return blocked * val(AF.blocked) + wide * val(AF.wide);
}

function netFrontMate(state: GameState, s: SkaterState): SkaterState | null {
  const nx = state.attackDir[s.side] * GOAL;
  for (const m of state.skaters) {
    if (!m.onIce || m.side !== s.side || m === s || m.downT > 0) continue;
    if (hyp(m.pos.x - nx, m.pos.y) <= TRAFFIC_NEAR && planOf(state, m.id).job === 'netFront') return m;
  }
  return null;
}

/**
 * Task 12 close-out: the shot badges as execution plays them, so that the carrier's valuation matches it. Each factor
 * is the badge's measured lift in the chance a shot scores (TUNING.badges.value, set from executed shots): a One-Timer
 * man's one-timer, a Heavy Slapshot man's slapshot (from slapFrom m or more under slapPressure), a Quick Release man's
 * shot (Task 13b: quickReleaseCalm with nobody near him, the goalie's slower reaction, times 1 + quickRelease * pressure), a Net-Front Finisher's rebound shot, and a shot from the point with a man
 * screening in front (his tips: final review I3, read from his tip chance).
 */
function shotBadgeFactor(state: GameState, s: SkaterState, me: PlayerDef, defs: Map<string, PlayerDef>, dNet: number, pressure: number, front: SkaterState | null): number {
  const BV = TUNING.badges.value, ST = TUNING.shot.types;
  let k = 1;
  if (me.badges !== undefined && me.badges.length > 0) {
    const ot = state.oneTimerTaken;
    if (ot !== null && ot.id === s.id && state.tick - ot.tick <= ST.oneTimerTicks) { if (hasBadge(me, 'One-Timer')) k *= BV.oneTimer; }
    else if (dNet >= ST.slapFrom && pressure < ST.slapPressure && hasBadge(me, 'Heavy Slapshot')) k *= BV.heavySlap;
    if (hasBadge(me, 'Quick Release')) k *= BV.quickReleaseCalm * (1 + BV.quickRelease * pressure);
    const ls = state.lastSave;
    if (ls !== null && ls.side !== s.side && (state.tick - ls.tick) * DT <= TUNING.rebound.windowSeconds && hasBadge(me, 'Net-Front Finisher')) k *= BV.finisherRebound;
  }
  // A man screening a point shot tips it with his tip chance (tips.ts tipChance, the function play draws against: hand-eye,
  // iq, the Finisher's and the Tip badge's bonus, his tie). finisherScreen is the Finisher's measured lift on such a shot,
  // where his only badge effect is +finisherTip on that chance, so each point of tip chance over an all-70 man's is worth
  // (finisherScreen - 1) / finisherTip of lift (final review I3, 2026-12-05): an all-70 Finisher keeps finisherScreen, a
  // Tip man the same, a man with both twice the step (+0.16 in play), and the lift follows his hand-eye.
  if (front !== null && dNet >= FAR_SHOT) {
    const fd = defs.get(front.id);
    if (fd !== undefined) k *= 1 + ((BV.finisherScreen - 1) / TUNING.badges.finisherTip) * (tipChance(fd, loadOf(state, front.id)) - TIP_AT_NEUTRAL);
  }
  return k;
}

/** Whether `m` is one of his team's point men (job pointStrong or pointWeak, or a defenceman at the point). */
function isPoint(state: GameState, m: SkaterState): boolean {
  const j = planOf(state, m.id).job;
  return j === 'pointStrong' || j === 'pointWeak' || ((m.slot === 'LD' || m.slot === 'RD') && m.pos.x * state.attackDir[m.side] < LOW_PASS_MIN_RX);
}

/** Whether a teammate of `s` is behind the net he attacks. */
function teammateBehind(state: GameState, s: SkaterState): boolean {
  const dir = state.attackDir[s.side];
  for (const m of state.skaters) if (m.onIce && m.side === s.side && m !== s && m.pos.x * dir > GOAL && Math.abs(m.pos.y) < BEHIND_Y) return true;
  return false;
}

/**
 * Chance a puck sent to `to` ends with his team: raceBase + racePerMetre * (how much nearer his nearest teammate, or
 * the man named, is than their nearest man), within [0.03, raceMax].
 */
function race(state: GameState, s: SkaterState, to: Vec2, named: SkaterState | null): number {
  let mate = Infinity, opp = Infinity;
  for (const o of state.skaters) {
    if (!o.onIce || o.downT > 0 || o === s) continue;
    const d = hyp(o.pos.x - to.x, o.pos.y - to.y);
    if (o.side === s.side) { if (named === null || o === named) mate = Math.min(mate, d); } else opp = Math.min(opp, d);
  }
  if (mate === Infinity) return 0.03;
  if (opp === Infinity) return V.raceMax;
  return clamp(V.raceBase + V.racePerMetre * (opp - mate), 0.03, V.raceMax);
}

/** The standard deviation of the softmax draw's implied (Gumbel) error, in units of its temperature: pi / sqrt(6). */
const GUMBEL_SD = 1.2825498301618641;
const LANE_KEY: Record<CarryLane, number> = { net: 1, wide: 2, middle: 3, office: 4, wrap: 5, hold: 6 };
const KIND_KEY: Record<Option['kind'], number> = { shoot: 1, pass: 2, carry: 3, rim: 4, dump: 5, protect: 6, clear: 7, hardClear: 8 };

/** A 32-bit integer hash step (deterministic, integer maths only). */
function mix(h: number, v: number): number {
  h = Math.imul(h ^ v, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/** A standard-normal-like error (sum of four uniforms, scaled) for option `o`, fixed for `seed`. */
function seenError(seed: number, o: Option): number {
  let h = mix(seed >>> 0, KIND_KEY[o.kind]);
  if (o.kind === 'carry') h = mix(h, LANE_KEY[o.lane]);
  if ((o.kind === 'pass' || o.kind === 'rim') && o.toId !== null) for (let i = 0; i < o.toId.length; i++) h = mix(h, o.toId.charCodeAt(i));
  let sum = 0;
  for (let k = 0; k < 4; k++) { h = mix(h, k + 1); sum += h / 4294967296; }
  return (sum - 2) * 1.7320508075688772;
}

/** Whether option `o` is what `plan` has him doing. */
function committed(o: Option, plan: CarrierPlan | null): boolean {
  if (plan === null || plan.kind !== o.kind) return false;
  if (o.kind === 'carry') return plan.lane === o.lane;
  if (o.kind === 'pass' || o.kind === 'rim') return plan.toId === o.toId;
  return true;
}

/** Scratch for chooseOption: each option's weight and each kind's total. */
const pickW: number[] = [];
const kindW: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/**
 * His pick, a fresh draw weighted by value every time he chooses: option i is taken with weight exp(seen_i / T), where
 * seen_i is its value as he reads it (plus his read's error, which stays with him for TUNING.value.noise.readSeconds at a
 * time while he has the puck: readError) plus TUNING.value.stick when it is what he is committed to (fading over holdCap
 * seconds with the puck). The temperature T (TUNING.value.pick: base + perPoint * (100 - iq) + pressure * his pressure -
 * perPoise * poise, at least `min`) is lower for a smart, poised player, who usually takes the best option, and higher
 * for a limited one; it is the same at every look (commitment, not a cooler draw, keeps him from flip-flopping: see
 * brain.ts). In an ordinary state (no breakaway, odd-man rush, play behind the net or pressure down low) no kind of
 * option is taken more than TUNING.brain.maxShare of the time when there is another kind on the list: the rest goes to
 * the other kinds by weight (a backstop that rarely binds).
 */
export function chooseOption(options: readonly Option[], me: PlayerDef, sit: Situation, plan: CarrierPlan | null, rng: Rng): Option {
  lastPick = pickOf(options, me, sit, plan, rng);
  // (The pool slot its look sits in is reused by the next listOptions: the pick keeps a copy.)
  const l = lastPick.kind === 'carry' || lastPick.kind === 'protect' ? lastPick.look : null;
  lastLook = l == null ? null : { ...l };
  return lastPick;
}
function pickOf(options: readonly Option[], me: PlayerDef, sit: Situation, plan: CarrierPlan | null, rng: Rng): Option {
  const n = options.length;
  if (n === 1) return options[0]!;
  const total = weigh(options, me, sit, plan, true);
  let r = rng.next() * total;
  for (let i = 0; i < n; i++) {
    const w = pickW[i]!;
    if (r < w) return options[i]!;
    r -= w;
  }
  return options[n - 1]!;
}
let lastPick: Option | null = null;
/** The option the last chooseOption call took (test/valuation-fit.ts reads the carrier's own pick and its keep with it). */
export function lastPickedOption(): Option | null { return lastPick; }
/** The contact the last chosen option's keep predicted (its `look`, copied when it was chosen), or null. */
let lastLook: KeepLook | null = null;
export function lastPickedLook(): KeepLook | null { return lastLook; }
/** listOptions' looks (keepTo), reused from call to call. */
const lookPool: KeepLook[] = [];
let lookUsed = 0;

/**
 * The share of chooseOption's draw that goes to its most likely kind of option before the kind cap (1 with a single
 * kind on the list); with `capped`, after it.
 */
export function topKindShare(options: readonly Option[], me: PlayerDef, sit: Situation, plan: CarrierPlan | null, capped = false): number {
  if (options.length <= 1) return 1;
  const total = weigh(options, me, sit, plan, capped);
  for (let k = 0; k < kindW.length; k++) kindW[k] = 0;
  for (let i = 0; i < options.length; i++) kindW[KIND_KEY[options[i]!.kind]]! += pickW[i]!;
  let top = 0;
  for (let k = 1; k < kindW.length; k++) if (kindW[k]! > top) top = kindW[k]!;
  return top / total;
}

/**
 * Whether an option he sees (its value plus the error of his read) is worth more than the plan he is carrying out by
 * `margin`, or his plan is no longer on his list (brain.ts: a decision point).
 */
export function planBeaten(options: readonly Option[], me: PlayerDef, sit: Situation, plan: CarrierPlan, margin: number): boolean {
  const T = pickTemperature(me, sit.pressure);
  let cur = -Infinity, best = -Infinity;
  for (const o of options) {
    const v = o.value + readError(plan, o, T, sit.since, me);
    if (committed(o, plan) && v > cur) cur = v;
    if (v > best) best = v;
  }
  return cur === -Infinity || best > cur + margin;
}

/** His pick's temperature (TUNING.value.pick): lower for a smart, poised player, higher under pressure. */
export function pickTemperature(me: PlayerDef, pressure: number): number {
  const P = V.pick, a = me.attrs;
  return Math.max(P.min, P.base + P.perPoint * (100 - a.iq) + P.pressure * pressure - P.perPoise * a.poise);
}

/**
 * The error in his read of option `o`: persist * T0 * GUMBEL_SD * a normal keyed by his plan's seed and how many
 * TUNING.value.noise.readSeconds he has had the puck (`since`, uncapped: his read of the play holds that long, then he
 * reads it again); 0 with no seed. Playmaker's Vision reads it times TUNING.badges.visionReadError (Task 12).
 */
function readError(plan: CarrierPlan | null, o: Option, T0: number, since: number, me: PlayerDef): number {
  if (plan === null || plan.seed === undefined) return 0;
  return V.noise.persist * GUMBEL_SD * seenError(mix(plan.seed, Math.floor(since / V.noise.readSeconds) + 1), o) * T0
    * (hasBadge(me, "Playmaker's Vision") ? TUNING.badges.visionReadError : 1);
}

/** Fills pickW with each option's weight in the draw (with `cap`, the kind cap applied); returns their total. */
function weigh(options: readonly Option[], me: PlayerDef, sit: Situation, plan: CarrierPlan | null, cap: boolean): number {
  const T = pickTemperature(me, sit.pressure);
  const n = options.length;
  let vmax = -Infinity;
  pickW.length = n;
  for (let i = 0; i < n; i++) {
    const o = options[i]!;
    const z = readError(plan, o, T, sit.since, me);
    // His commitment to what he is doing fades over TUNING.value.holdCap seconds with the puck.
    const v = o.value + (committed(o, plan) ? V.stick * (1 - sit.held / V.holdCap) : 0) + z;
    pickW[i] = v;
    if (v > vmax) vmax = v;
  }
  for (let k = 0; k < kindW.length; k++) kindW[k] = 0;
  let total = 0, kinds = 0;
  for (let i = 0; i < n; i++) {
    const w = dexp((pickW[i]! - vmax) / T);
    pickW[i] = w;
    const k = KIND_KEY[options[i]!.kind];
    // A kind counts once it has weight (an underflowed weight adds nothing).
    if (kindW[k] === 0 && w > 0) kinds++;
    kindW[k]! += w;
    total += w;
  }
  if (!cap) return total;
  // The parity cap, in an ordinary state (no breakaway, odd-man rush, play behind the net or pressure down low, whose
  // rules narrow his list on purpose): with more than one kind on the list, no kind gets more than maxShare of the draw.
  let top = 0;
  for (let k = 1; k < kindW.length; k++) if (kindW[k]! > kindW[top]!) top = k;
  // (Task 7 review: the cap holds under pressure down low and on an odd-man rush too, so no kind is certain there.)
  const ordinary = !sit.breakaway && !sit.behindNet;
  if (ordinary && kinds > 1 && kindW[top]! > B.maxShare * total) {
    let rest = 0;
    for (let k = 1; k < kindW.length; k++) if (k !== top) rest += kindW[k]!;
    const topScale = (B.maxShare * total) / kindW[top]!, restScale = ((1 - B.maxShare) * total) / rest;
    for (let i = 0; i < n; i++) pickW[i]! *= KIND_KEY[options[i]!.kind] === top ? topScale : restScale;
  }
  return total;
}

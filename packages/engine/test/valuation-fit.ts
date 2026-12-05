/**
 * Task 13b items 3 and 4: the valuation (options.ts) read against execution. Every shot attempt of a game is recorded
 * with what the valuation looks at when it values a shot (distance, traffic in front, type, pressure, the shooter's and
 * the screener's badges, a rebound) and what became of it (blocked, wide, saved held / steered / rebound, goal), and
 * what followed (his team still with the puck in the zone 6 s on; the other team carrying it out past centre within
 * 6 s). scripts/fit-valuation.ts prints the fits; test/valuation-calibration.test.ts (slow suite) asserts them.
 */
import { createGame } from '../src/game';
import { planOf } from '../src/commit';
import { DT } from '../src/constants';
import { hasBadge } from '../src/badges';
import { RINK } from '../src/rink';
import { TUNING } from '../src/tuning';
import { shotQuality } from '../src/threat';
import { accuracyFor, powerFor, type SkaterAttrs } from '../src/attributes';
import { oneTimerAccuracy } from '../src/actions';
import { TIP_AT_NEUTRAL, tipChance } from '../src/tips';
import { lastPickedLook, lastPickedOption, listOptions, readSituation, type Option } from '../src/options';
import type { GameSetup, GameState, PlayerDef, ShotType, Side, SkaterState } from '../src/types';
import { KEPT_IN_RX, POINT_PASS_BEHIND, POINT_PASS_FROM_RX } from './measures';

const B = TUNING.brain;
/** options.ts SHOOTING: the shooting skill's weights, of his accuracy and power for the kind of shot (attribute changes, Task 1). */
const SHOOTING = { accuracy: 0.6, power: 0.4 };
/** options.ts shootingOf: his shooting skill for a shot of `type` (a one-timer's accuracy hand-eye-scaled, final review I2). */
const shootingOf = (a: SkaterAttrs, type: ShotType): number =>
  B.shootSkill.base + ((type === 'oneTimer' ? oneTimerAccuracy(a) : accuracyFor(a, type)) * SHOOTING.accuracy + powerFor(a, type) * SHOOTING.power) * B.shootSkill.perPoint;

export type Attempt = {
  side: Side; shooter: string; tick: number; dNet: number; traffic: boolean; type: ShotType; pressure: number; rebound: boolean;
  /** Badges of the shooter, and whether the man in front (traffic) is a Net-Front Finisher. */
  oneTimerBadge: boolean; heavySlap: boolean; quickRelease: boolean; finisher: boolean; screenerFinisher: boolean;
  /** The man in front's tip chance over an all-70 man's (tips.ts tipChance - TIP_AT_NEUTRAL; null with nobody in front). */
  screenerTipExcess: number | null;
  /** The valuation's chance a free shot from there scores (V.goal * shot quality * his shooting skill * the closed-net weight). */
  g0: number;
  outcome: 'blocked' | 'wide' | 'held' | 'steered' | 'rebound' | 'goal' | 'other';
  /** 6 s after the outcome: his team (or nobody) has it in the zone he attacks; the other team carried it past centre within the 6 s. */
  keep: boolean; rush: boolean;
};

const KEEP_TICKS = Math.round(6 / DT);
/** The outcomes TUNING.value.after describes (a goal ends the possession). */
export const AFTER_KEYS = ['blocked', 'wide', 'held', 'steered', 'rebound'] as const;
export type AfterKey = (typeof AFTER_KEYS)[number];
const GOAL = RINK.goalLineX;
const TRAFFIC_NEAR = TUNING.options.trafficNear;

/** One game of `setup` played to the end: its attempts. */
export function attemptsOf(setup: GameSetup): Attempt[] {
  const defs = new Map<string, PlayerDef>([...setup.home.players, ...setup.away.players].map((p) => [p.id, p]));
  const g = createGame(setup);
  const out: Attempt[] = [];
  const open = new Map<number, Attempt>(); // by release tick
  const watching: { a: Attempt; until: number; wait: boolean }[] = [];
  // The release tick of the last shot on goal (its save names no release tick). Per game (Task 13b review, Minor 10:
  // it was module state shared between games).
  let lastShotTick: number | null = null;
  while (!g.done) {
    g.step();
    const st = g.state;
    for (const e of g.drainEvents()) {
      if (e.type === 'release' && e.detail.kind === 'shot' && e.playerId !== null && e.side !== null) {
        const a = attempt(st, defs, e.side, e.playerId, e.pos, e.detail.shotType ?? 'wrist');
        open.set(st.tick, a); out.push(a);
      } else if ((e.type === 'block' || e.type === 'miss' || e.type === 'post' || e.type === 'goal' || e.type === 'save') && 'detail' in e) {
        const rt = e.type === 'save' ? lastShotTick : (e.detail as { releaseTick: number | null }).releaseTick;
        const a = rt === null ? undefined : open.get(rt);
        if (a === undefined) continue;
        a.outcome = e.type === 'block' ? 'blocked' : e.type === 'miss' || e.type === 'post' ? 'wide' : e.type === 'goal' ? 'goal' : (e.detail as { kind: 'held' | 'steered' | 'rebound' }).kind;
        open.delete(rt!);
        // (A held save is followed from its faceoff, as Task 8 measured TUNING.value.after.)
        if (a.outcome !== 'goal') watching.push({ a, until: st.tick + KEEP_TICKS, wait: a.outcome === 'held' });
      }
      if (e.type === 'faceoff') for (const w of watching) if (w.wait) { w.wait = false; w.until = st.tick + KEEP_TICKS; }
      if (e.type === 'shot') lastShotTick = e.detail.releaseTick;
    }
    for (let i = watching.length - 1; i >= 0; i--) {
      const w = watching[i]!;
      if (w.wait) continue;
      const dir = st.attackDir[w.a.side];
      const carrier = st.carrierId === null ? null : st.skaters.find((s) => s.id === st.carrierId) ?? null;
      if (carrier !== null && carrier.side !== w.a.side && st.puck.pos.x * dir < 0) w.a.rush = true;
      if (st.tick >= w.until || g.done || st.phase !== 'live') {
        // (A whistle in between ends it: not kept, as Task 8 counted a stoppage.)
        w.a.keep = st.phase === 'live' && (carrier === null || carrier.side === w.a.side) && st.puck.pos.x * dir > RINK.blueLineX;
        watching.splice(i, 1);
      }
    }
  }
  return out;
}

function attempt(st: GameState, defs: Map<string, PlayerDef>, side: Side, shooter: string, pos: { x: number; y: number }, type: ShotType): Attempt {
  const dir = st.attackDir[side];
  const nx = dir * GOAL;
  const me = defs.get(shooter)!;
  let near = Infinity, screener: string | null = null;
  const s = st.skaters.find((k) => k.id === shooter)!;
  for (const o of st.skaters) {
    if (!o.onIce) continue;
    if (o.side !== side && o.downT === 0) near = Math.min(near, Math.hypot(o.pos.x - s.pos.x, o.pos.y - s.pos.y));
    if (o.side === side && o.id !== shooter && o.downT === 0 && Math.hypot(o.pos.x - nx, o.pos.y) <= TRAFFIC_NEAR && planOf(st, o.id).job === 'netFront') screener = o.id;
  }
  const ls = st.lastSave;
  return {
    side, shooter, tick: st.tick, dNet: Math.hypot(nx - pos.x, pos.y), traffic: screener !== null, type,
    pressure: Math.min(1, Math.max(0, (5 - near) / 4)),
    rebound: ls !== null && ls.side !== side && (st.tick - ls.tick) * DT <= TUNING.rebound.windowSeconds,
    oneTimerBadge: hasBadge(me, 'One-Timer'), heavySlap: hasBadge(me, 'Heavy Slapshot'), quickRelease: hasBadge(me, 'Quick Release'),
    finisher: hasBadge(me, 'Net-Front Finisher'), screenerFinisher: screener !== null && hasBadge(defs.get(screener)!, 'Net-Front Finisher'),
    screenerTipExcess: screener === null ? null : tipChance(defs.get(screener)!) - TIP_AT_NEUTRAL,
    g0: TUNING.value.goal * shotQuality(pos.x * dir, pos.y * dir) * shootingOf(me.attrs, type) * B.openNetWeight[0],
    outcome: 'other', keep: false, rush: false,
  };
}

/** Goals per attempt of `as` that pass `f`, and how many (a binomial standard error with it). */
export function rate(as: readonly Attempt[], f: (a: Attempt) => boolean): { n: number; p: number; se: number } {
  let n = 0, k = 0;
  for (const a of as) if (f(a)) { n++; if (a.outcome === 'goal') k++; }
  const p = n > 0 ? k / n : 0;
  return { n, p, se: n > 0 ? Math.sqrt((p * (1 - p)) / n) : 0 };
}

/**
 * The traffic lift the valuation adds to a far shot's chance (TUNING.value.traffic) as execution gives it: goals per
 * unblocked attempt from TUNING.options.farShot m or more with a man in front, less without.
 */
export function trafficLift(as: readonly Attempt[]): { lift: number; se: number; with: ReturnType<typeof rate>; without: ReturnType<typeof rate> } {
  const far = (a: Attempt): boolean => a.dNet >= TUNING.options.farShot && a.outcome !== 'blocked';
  const w = rate(as, (a) => far(a) && a.traffic), wo = rate(as, (a) => far(a) && !a.traffic);
  return { lift: w.p - wo.p, se: Math.hypot(w.se, wo.se), with: w, without: wo };
}

/** What follows each outcome (TUNING.value.after's keep and rush), measured: share kept and share rushed. */
export function afterShares(as: readonly Attempt[]): Record<AfterKey, { n: number; keep: number; rush: number }> {
  const r = {} as Record<AfterKey, { n: number; keep: number; rush: number }>;
  for (const k of AFTER_KEYS) {
    const xs = as.filter((a) => a.outcome === k);
    r[k] = { n: xs.length, keep: xs.filter((a) => a.keep).length / Math.max(1, xs.length), rush: xs.filter((a) => a.rush).length / Math.max(1, xs.length) };
  }
  return r;
}

/** A badge's lift in goals per attempt on the shots it acts on: holders' rate over the others' (and their sizes). */
export type Lift = { factor: number; holders: number; others: number; valued: number };
function lift(as: readonly Attempt[], on: (a: Attempt) => boolean, holder: (a: Attempt) => boolean, valued: number): Lift {
  const h = rate(as, (a) => on(a) && holder(a)), o = rate(as, (a) => on(a) && !holder(a));
  return { factor: o.p > 0 ? h.p / o.p : NaN, holders: h.n, others: o.n, valued };
}

/**
 * The shot badges' lifts (TUNING.badges.value) as execution gives them: One-Timer on one-timers, Heavy Slapshot on
 * slapshots, Quick Release unpressured (pressure under 0.25) and pressured (0.5 or more), Net-Front Finisher on his rebound
 * shots and in front of a far shot (traffic). `valued` is what the valuation uses (Quick Release at the bin's mean pressure).
 */
export function badgeLifts(as: readonly Attempt[]): Record<string, Lift> {
  const BV = TUNING.badges.value;
  return {
    oneTimer: lift(as, (a) => a.type === 'oneTimer', (a) => a.oneTimerBadge, BV.oneTimer),
    heavySlap: lift(as, (a) => a.type === 'slap', (a) => a.heavySlap, BV.heavySlap),
    quickReleaseCalm: lift(as, (a) => a.pressure < 0.25, (a) => a.quickRelease, quickReleaseValued(0.1)),
    quickReleasePressed: lift(as, (a) => a.pressure >= 0.5, (a) => a.quickRelease, quickReleaseValued(0.75)),
    finisherRebound: lift(as, (a) => a.rebound, (a) => a.finisher, BV.finisherRebound),
    finisherScreen: lift(as, (a) => a.dNet >= TUNING.options.farShot && a.traffic, (a) => a.screenerFinisher, BV.finisherScreen),
  };
}
/**
 * Final review I3: far shots with a man in front, binned by his tip chance over an all-70 man's. Each bin's goals per
 * attempt over the middle bin's (around zero) against the lift the valuation gives at the bin's mean excess
 * (options.ts shotBadgeFactor: 1 + (finisherScreen - 1) / finisherTip * excess), so the re-tune can measure the slope.
 */
export function screenTipCohorts(as: readonly Attempt[]): { from: number; to: number; n: number; factor: number; valued: number }[] {
  const BV = TUNING.badges.value;
  const bins = [[-1, -0.03], [-0.03, 0.03], [0.03, 0.09], [0.09, 1]] as const;
  const on = (a: Attempt, from: number, to: number): boolean =>
    a.dNet >= TUNING.options.farShot && a.screenerTipExcess !== null && a.screenerTipExcess >= from && a.screenerTipExcess < to;
  const mid = rate(as, (a) => on(a, -0.03, 0.03));
  return bins.map(([from, to]) => {
    const xs = as.filter((a) => on(a, from, to));
    const r = rate(as, (a) => on(a, from, to));
    const mean = xs.reduce((t, a) => t + a.screenerTipExcess!, 0) / Math.max(1, xs.length);
    return { from, to, n: r.n, factor: mid.p > 0 ? r.p / mid.p : NaN, valued: 1 + ((BV.finisherScreen - 1) / TUNING.badges.finisherTip) * mean };
  });
}

/** The valuation's Quick Release factor at `pressure` (options.ts shotBadgeFactor). */
function quickReleaseValued(pressure: number): number { return TUNING.badges.value.quickReleaseCalm * (1 + TUNING.badges.value.quickRelease * pressure); }

/** Goals per unpressured, unblocked attempt (no checker within 5 m, not a rebound, nobody in front) by distance against the valuation's g0. */
export function distanceFit(as: readonly Attempt[]): { from: number; to: number; n: number; measured: number; valued: number }[] {
  const bins = [[0, 5], [5, 8], [8, 11], [11, 16], [16, 30]] as const;
  return bins.map(([from, to]) => {
    const xs = as.filter((a) => a.dNet >= from && a.dNet < to && a.pressure === 0 && !a.rebound && !a.traffic && a.outcome !== 'blocked');
    return { from, to, n: xs.length, measured: xs.filter((a) => a.outcome === 'goal').length / Math.max(1, xs.length), valued: xs.reduce((t, a) => t + a.g0, 0) / Math.max(1, xs.length) };
  });
}

/**
 * Task 10 (contact and flow): every carrier decision of `setup`'s game with a contact imminent (an opponent on his feet
 * touching him, or within 2.5 m and closing at 2 m/s or more) on which he chose to keep the puck on his blade (a carry,
 * a hold, a wrap or protect: the options with a `keep`). Fix round 1 (per-option keep): `valued` is the CHOSEN option's
 * keep (options.ts lastPickedOption: contact.ts keepRawOf skating that option, clamped as keepThrough clamps it), over
 * that option's horizon (TUNING.options.contact: carry 0.6 s, protect 1.0 s), and `kept` whether he still had the puck at
 * that horizon; `released` when he let it go by his own pass, shot, dump, rim or clear before then, or a whistle cut it
 * short (left out of the fit). A decision is a tick on which his plan was written; the contact counts as imminent on the
 * state the decision is made from (the end of the tick before: the brain decides first). A pass, shot, dump, rim or
 * clear is released on the decision tick and is not recorded.
 */
export type ContactKeep = { valued: number; kept: boolean; released: boolean; kind?: string };
/** An opponent on his feet touching him (a contact touching this tick), or within 2.5 m and closing at 2 m/s or more. */
function contactImminent(st: GameState, s: SkaterState): boolean {
  for (const c of st.contacts) {
    if (c.lastTick < st.tick || (c.a !== s.id && c.b !== s.id)) continue;
    const o = st.skaters.find((k) => k.id === (c.a === s.id ? c.b : c.a));
    if (o !== undefined && o.side !== s.side && o.downT === 0) return true;
  }
  for (const o of st.skaters) {
    if (!o.onIce || o.side === s.side || o.downT > 0) continue;
    const dx = o.pos.x - s.pos.x, dy = o.pos.y - s.pos.y, d = Math.hypot(dx, dy);
    if (d > 2.5 || d === 0) continue;
    if (((s.vel.x - o.vel.x) * dx + (s.vel.y - o.vel.y) * dy) / d >= 2) return true;
  }
  return false;
}
export function contactKeepsOf(setup: GameSetup): ContactKeep[] {
  return contactReadsOf(setup).keeps;
}

/**
 * Task 10 fix round 2: every carrier decision of `setup`'s game whose chosen carry or protect predicted a contact within
 * its horizon (options.ts lastPickedLook: the chosen option's `look`, contact.ts keepLookInto: the man the keep reads as reaching him, `t` s off at
 * present velocities, and whether he is coming for him), with the chance the valuation gave it of landing (contact.ts
 * landsOf) and whether that pair touched (a contact between them touching on a tick) from the decision tick to the
 * horizon. Cut short by a whistle before the horizon with no contact yet: left out.
 */
export type LandRead = {
  t: number; coming: boolean; lands: number; happened: boolean;
  /** Fix round 3: the closing speed predicted (before TUNING.options.contact.closing), and the one the resolver met it at
   * (ContactRecord.closing on the first tick they touch: the pair was apart at the decision, so that tick is an onset),
   * when it happened (else null). */
  closing: number; actual: number | null;
};

/**
 * Task 10 review fix round 1 (Important 1): every chosen carry (a lane, the hold or the wrap) with the valuation's
 * chance for it (the option's `chance`: its flat terms, the pressure term among them, times keepThrough), his pressure
 * (Situation.pressure), his puckHandling, whether he was outside the zone he attacks (where carry.pressureOut applies),
 * keepThrough's own share (`keep`), and what became of it: `lost`, the other side had the puck within 2 s of the
 * decision (Task 8b's definition, which set these terms), and `lost06` within 0.6 s (the carry's contact horizon). A
 * whistle inside 2 s with the puck not lost: left out.
 */
export type CarryRead = { kind: 'carry' | 'hold' | 'wrap'; chance: number; keep: number; pressure: number; ph: number; outside: boolean; lost: boolean; lost06: boolean };

/** contactKeepsOf's cases, contactLandsOf's and the carries (CarryRead), from one play of the game. */
export function contactReadsOf(setup: GameSetup): { keeps: ContactKeep[]; lands: LandRead[]; carries: CarryRead[] } {
  const defs = new Map<string, PlayerDef>([...setup.home.players, ...setup.away.players].map((p) => [p.id, p]));
  const g = createGame(setup);
  const out: ContactKeep[] = [], lands: LandRead[] = [];
  const open: { id: string; until: number; k: ContactKeep }[] = [];
  const watch: { a: string; b: string; until: number; r: LandRead }[] = [];
  const carries: CarryRead[] = [];
  const carrying: { side: Side; tick: number; r: CarryRead }[] = [];
  while (!g.done) {
    const st = g.state;
    let pre: string | null = null, prePressure = 0, preOutside = false;
    if (st.phase === 'live' && st.carrierId !== null) {
      const s = st.skaters.find((k) => k.id === st.carrierId);
      if (s !== undefined && s.onIce && s.downT === 0 && contactImminent(st, s)) pre = s.id;
      if (s !== undefined) { const sit = readSituation(st, s); prePressure = sit.pressure; preOutside = sit.rx <= RINK.blueLineX; }
    }
    g.step();
    const events = g.drainEvents();
    const plan = st.carrierPlan;
    const pick = lastPickedOption();
    const decided = plan !== null && plan.tick === st.tick && pick !== null && (pick.kind === 'carry' || pick.kind === 'protect');
    if (decided && pre !== null && plan.id === pre && pick.keep !== undefined) {
      const raw = pick.keep, horizon = pick.kind === 'protect' ? TUNING.options.contact.protect : TUNING.options.contact.carry;
      const k: ContactKeep = { valued: raw < 0.03 ? 0.03 : raw > 0.97 ? 0.97 : raw, kept: false, released: false, kind: pick.kind === 'carry' ? pick.lane : 'protect' };
      out.push(k); open.push({ id: pre, until: st.tick + Math.round(horizon / DT), k });
    }
    if (decided && pick.kind === 'carry' && pick.chance !== undefined && pick.keep !== undefined && st.phase === 'live') {
      const s = st.skaters.find((k) => k.id === plan.id)!;
      const r: CarryRead = { kind: pick.lane === 'hold' ? 'hold' : pick.lane === 'wrap' ? 'wrap' : 'carry', chance: pick.chance, keep: pick.keep, pressure: prePressure, ph: defs.get(plan.id)!.attrs.puckHandling, outside: preOutside, lost: false, lost06: false };
      carrying.push({ side: s.side, tick: st.tick, r });
    }
    const look = decided ? lastPickedLook() : null;
    if (decided && look !== null) {
      const horizon = pick.kind === 'protect' ? TUNING.options.contact.protect : TUNING.options.contact.carry;
      watch.push({ a: plan.id, b: look.by, until: st.tick + Math.round(horizon / DT), r: { t: look.t, coming: look.coming, lands: look.lands, happened: false, closing: look.closing, actual: null } });
    }
    for (const e of events) if (e.type === 'release' && e.playerId !== null) for (const o of open) if (o.id === e.playerId) o.k.released = true;
    for (let i = open.length - 1; i >= 0; i--) {
      const o = open[i]!;
      if (st.phase !== 'live') { o.k.released = true; open.splice(i, 1); continue; }
      if (st.tick >= o.until) { o.k.kept = st.carrierId === o.id; open.splice(i, 1); }
    }
    for (let i = watch.length - 1; i >= 0; i--) {
      const w = watch[i]!;
      for (const c of st.contacts) if (c.lastTick === st.tick && ((c.a === w.a && c.b === w.b) || (c.a === w.b && c.b === w.a))) { w.r.happened = true; w.r.actual = c.closing; break; }
      if (w.r.happened || st.tick >= w.until) { lands.push(w.r); watch.splice(i, 1); }
      else if (st.phase !== 'live') watch.splice(i, 1);
    }
    for (let i = carrying.length - 1; i >= 0; i--) {
      const c = carrying[i]!, dt = (st.tick - c.tick) * DT;
      const theirs = st.carrierId !== null && st.skaters.find((k) => k.id === st.carrierId)!.side !== c.side;
      if (theirs) { c.r.lost = true; if (dt <= 0.6 + 1e-9) c.r.lost06 = true; carries.push(c.r); carrying.splice(i, 1); }
      else if (dt >= 2 - 1e-9) { carries.push(c.r); carrying.splice(i, 1); }
      else if (st.phase !== 'live') carrying.splice(i, 1);
    }
  }
  return { keeps: out, lands, carries };
}

/** Task 10 fix round 1: a pass as the valuation saw it at the decision and how it went (passesOf). */
export type PassRead = {
  /** The valuation's completion chance for that pass (options.ts listOptions, the pass option's `chance`). */
  valued: number;
  /** The receiver had it next, before anyone else touched it. */
  completed: boolean;
  /** The passer's pressure (Situation.pressure) and whether he was pressured low (mode `low`). */
  pressure: number; low: boolean;
  /** A low-to-high point pass (test/measures.ts's), and whether the point man took it with the puck still in the zone. */
  lowHigh: boolean; lowHighCompleted: boolean;
};

/**
 * Every pass of `setup`'s game (a `pass` event of kind pass) with the valuation's completion chance for it, read on the
 * state the decision is made from (listOptions at the end of the tick before: the brain decides first), the passer's
 * pressure, and whether the receiver had it next. A point pass (test/measures.ts: from above POINT_PASS_FROM_RX to a
 * defenceman at least POINT_PASS_BEHIND m further out) from mode `low` is marked lowHigh, completed when the point man
 * took it with the puck still in the zone (measures.ts pointPassesLowCompleted).
 */
export function passesOf(setup: GameSetup): PassRead[] {
  const defs = new Map<string, PlayerDef>([...setup.home.players, ...setup.away.players].map((p) => [p.id, p]));
  const g = createGame(setup);
  const out: PassRead[] = [];
  const opts: Option[] = [];
  const chances = new Map<string, number>();
  let open: { from: string; to: string; side: Side; tick: number; rec: PassRead; inZone: boolean } | null = null;
  while (!g.done) {
    const st = g.state;
    let from: string | null = null, pressure = 0, low = false;
    chances.clear();
    if (st.phase === 'live' && st.carrierId !== null) {
      const s = st.skaters.find((k) => k.id === st.carrierId);
      if (s !== undefined && s.onIce && s.downT === 0) {
        const sit = readSituation(st, s);
        from = s.id; pressure = sit.pressure; low = !sit.breakaway && !sit.oddMan && !sit.behindNet && sit.pressuredLow;
        listOptions(st, defs.get(s.id)!, defs, opts);
        for (const o of opts) if (o.kind === 'pass' && o.chance !== undefined) chances.set(o.toId, o.chance);
      }
    }
    g.step();
    const events = g.drainEvents();
    for (const e of events) {
      if (e.type !== 'pass' || e.detail.kind !== 'pass' || e.playerId === null || e.otherId === null || e.playerId !== from) continue;
      const valued = chances.get(e.otherId);
      if (valued === undefined) continue;
      const f = st.skaters.find((k) => k.id === e.playerId)!, t = st.skaters.find((k) => k.id === e.otherId)!;
      const dir = st.attackDir[f.side], fromRx = f.pos.x * dir, toRx = t.pos.x * dir;
      const lowHigh = low && fromRx > POINT_PASS_FROM_RX && (t.slot === 'LD' || t.slot === 'RD') && toRx <= fromRx - POINT_PASS_BEHIND;
      const rec: PassRead = { valued, completed: false, pressure, low, lowHigh, lowHighCompleted: false };
      out.push(rec);
      open = { from: f.id, to: t.id, side: f.side, tick: st.tick, rec, inZone: true };
    }
    if (open !== null) {
      if (st.puck.pos.x * st.attackDir[open.side] <= KEPT_IN_RX) open.inZone = false;
      if (st.phase !== 'live') open = null;
      else if (st.carrierId !== null && (st.tick > open.tick || st.carrierId !== open.from)) {
        open.rec.completed = st.carrierId === open.to;
        open.rec.lowHighCompleted = open.rec.completed && open.inZone;
        open = null;
      }
    }
  }
  return out;
}

/** Task 10: pressured low-to-high point passes (passesOf's lowHigh): the valuation's completion chance at the decision and whether the point man took it. */
export function lowHighPassesOf(setup: GameSetup): { valued: number; completed: boolean }[] {
  return passesOf(setup).filter((p) => p.lowHigh).map((p) => ({ valued: p.valued, completed: p.lowHighCompleted }));
}

/**
 * Free shots' goal chance refitted by likelihood with V.goal alone: the k (0.2 to 3 by 0.01) that best explains which
 * of `as` scored with chance k * g0, held within GOAL_FIT_FLOOR and 0.999. (Task 13 fix round, defect B: without the
 * floor one goal from a shot valued 0 (from beside or behind the goal line, shotQuality's cosine) made every candidate's
 * log-likelihood -Infinity, no candidate beat the start, and the refit read x 1.00 whatever play did.)
 */
export const GOAL_FIT_FLOOR = 1e-4;
export function fitGoalScale(as: readonly Pick<Attempt, 'g0' | 'outcome'>[]): number {
  let bk = { ll: -Infinity, k: 1 };
  for (let k = 0.2; k <= 3; k += 0.01) {
    let ll = 0;
    for (const a of as) { const g = Math.min(0.999, Math.max(GOAL_FIT_FLOOR, k * a.g0)); ll += a.outcome === 'goal' ? Math.log(g) : Math.log(1 - g); }
    if (ll > bk.ll) bk = { ll, k };
  }
  return bk.k;
}

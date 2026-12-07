/**
 * A skater's 28 ratings and his habits from his real stats (packages/sim reads each rating as noted in TUNING and
 * ratings.ts there). Each real count enters the sim once: his scoring through his finishing and his shoot and pass habits,
 * which the build solves through the sim (calibrate.ts); the other ratings read other evidence.
 *
 * Stat ratings (rates.ts: two seasons blended, pulled to the replacement-level prior, ranked within forwards or
 * defencemen, curve):
 *   wristAccuracy  wrist/snap/backhand shooting %, on one scale for forwards and defencemen (rateFinishPooled:
 *                  ranked among the men of both groups with TUNING.accuracyPool.floor shots, a defenceman's value
 *                  shrunk by goals' worth of evidence and centred on the forwards; a man under the floor pulled
 *                  harder and capped); the calibration nudges it at most TUNING.calibrate.accuracy.reach from that
 *                  plus the league's level, above the curve's top only for the pool's top twentieth
 *   slapAccuracy   slapshot shooting %, ranked within the group (rateFinish), nudged with wristAccuracy
 *   wristPower     tracking: average shot speed .5, top shot speed .5
 *   slapPower      tracking: top shot speed .6, share of attempts over 80 mph .4
 *   passing        primary assists per 60 .6, assists per 60 .4
 *   vision         assists per 60 .5, power-play points per 60 of power-play time .3, primary assists per 60 .2
 *   iq             ice time a game .4, power-play time a game .2, takeaways per 60 .2, giveaways per 60 (fewer) .2
 *   poise          power-play time a game .4, on net per attempt .3, giveaways per 60 (fewer) .3
 *   fortitude      penalties drawn per 60 .6, ice time a game .4
 *   compete        takeaways per 60 .3, blocks per 60 .2, hits per 60 .2, short-handed time a game .3
 *   stamina        ice time a game
 *   puckHandling   points per 60 .85, giveaways per 60 (fewer) .15
 *   deking         shootout shots a shootout game .30 (picked for the shootout),
 *                  shootout shooting % pulled to the league's with TUNING.deking.soK shots, on a line (not ranked) .15,
 *                  shots on net of the dekes' kinds (backhand, wraparound, between the legs, cradle) per 60 .25, penalties drawn per 60 .20, share of attempts not blocked .10 (TUNING.deking.weights); the shootout
 *                  numbers are his career's (all five parts and the blend are ranked among all skaters, forwards and defencemen
 *                  together: dekingScale) (the NHL's shootout report, read on his newest season)
 *   handEye        tip and deflection shots per 60 .6, on net per attempt .4
 *   stickChecking  takeaways per 60 .7, short-handed time a game .3
 *   bodyChecking   hits per 60
 *   aggression     hits per 60 .5, minors per 60 .3, majors per 60 .2
 *   shotBlocking   blocks per 60
 *   faceoffs       faceoff share (a man who takes none sits at the prior)
 *   discipline     minors per 60 (fewer is better)
 *   defensivePositioning  forwards: short-handed time a game .5, ice time a game .3, takeaways per 60 .2;
 *                  defencemen: ice time a game .4, short-handed time a game .4, blocks per 60 .2
 *   speed          tracking: top skating speed .7, bursts over 22 mph per 60 .3
 *   acceleration   tracking: bursts over 20 mph per 60 .6, top skating speed .4
 *   fighting       majors per 60 pulled towards none (fighting())
 * A man the tracking service never measured gets speed and acceleration from his build, centred at
 * TUNING.build.untracked. Build ratings (agility, balance, strength; no stat) from height, weight, age and style, with noise
 * seeded by his NHL id (TUNING.build). Durability from games missed (durability()).
 *
 * His style is read once (engine styleOf, no declared type), from his stat ratings (finishing ranked among all the
 * group's regulars, the other ratings' scale), his build ratings without noise or style, and his habits; its bias then
 * shades the build ratings. Habits: his styles' blend (engine blendHabits), with
 * shoot, hit and block set so that his pick weight in the sim (habit plus base, times the rating factors the sim
 * multiplies in) stands to the group's reference as his real attempts, hits and blocks per 60 stand to the regulars'
 * mean (solveHabit); the calibration then solves shoot and pass for the men who dress.
 */
import { SKATER_ATTRS, STYLES, styleOf, type PlayerDef, type SkaterAttrs, type Style, type Tendencies } from '@hockey/engine';
import { blendHabits, stylesOf } from '@hockey/engine/src/styles';
import { TUNING as SIM, createRng } from '@hockey/sim';
import type { Shootout, SkaterSeason } from './load';
import type { Target } from './calibrate';
import { blend, curve, curveInverse, groupMean, normalQuantile, percentiles, plain, prior, rateFinish, rateFinishPooled, rateGroup, rating, shrunk, shrunkAll, type Stat, type Two } from './rates';
import { TUNING } from './tuning';

const K = TUNING.k;
const min = (s: SkaterSeason) => s.toi / 60;
const per60 = (f: (s: SkaterSeason) => number, k: number, sign: 1 | -1 = 1): Stat => ({ num: f, den: min, k, sign });

/** Every stat the ratings read. */
export const STATS = {
  goals60: per60((s) => s.goals, K.goals60),
  assists60: per60((s) => s.assists, K.assists60),
  primary60: per60((s) => s.primaryAssists, K.primary60),
  points60: per60((s) => s.points, K.points60),
  attempts60: per60((s) => s.attempts, K.attempts60),
  shots60: per60((s) => s.shots, K.shots60),
  tipGoals60: per60((s) => s.goalsTip, K.tipGoals60),
  tipShots60: per60((s) => s.shotsTip, K.tipShots60),
  slapGoals60: per60((s) => s.goalsSlap, K.slapGoals60),
  hits60: per60((s) => s.hits, K.hits60),
  blocks60: per60((s) => s.blocks, K.blocks60),
  takeaways60: per60((s) => s.takeaways, K.takeaways60),
  giveawaysFew: per60((s) => s.giveaways, K.giveaways60, -1),
  drawn60: per60((s) => s.drawn, K.drawn60),
  minors60: per60((s) => s.minors, K.minors60),
  minorsFew: per60((s) => s.minors, K.minors60, -1),
  majors60: per60((s) => s.majors, K.majors60),
  ppPoints60: { num: (s) => s.ppPoints, den: (s) => s.ppToi / 60, k: K.ppPoints60 } as Stat,
  shPct: { num: (s) => s.goals, den: (s) => s.shots, k: K.shPct } as Stat,
  goalsPerAttempt: { num: (s) => s.goals, den: (s) => s.attempts, k: K.goalsPerAttempt } as Stat,
  wristPct: { num: (s) => s.goalsWrist, den: (s) => s.shotsWrist, k: K.wristPct } as Stat,
  slapPct: { num: (s) => s.goalsSlap, den: (s) => s.shotsSlap, k: K.slapPct } as Stat,
  onNet: { num: (s) => s.shots, den: (s) => s.attempts, k: K.onNet } as Stat,
  faceoffPct: { num: (s) => s.faceoffsWon, den: (s) => s.faceoffs, k: K.faceoffPct } as Stat,
  toiPerGame: { num: min, den: (s) => s.gp, k: K.toiPerGame } as Stat,
  ppPerGame: { num: (s) => s.ppToi / 60, den: (s) => s.gp, k: K.ppPerGame } as Stat,
  shPerGame: { num: (s) => s.shToi / 60, den: (s) => s.gp, k: K.shPerGame } as Stat,
  // Tracking (EDGE): a season counts only where the service gave the number.
  speedMax: { num: (s) => (s.edge?.speedMax ?? 0) * s.gp, den: (s) => (s.edge?.speedMax != null ? s.gp : 0), k: K.speedMax } as Stat,
  bursts22: { num: (s) => s.edge?.bursts22 ?? 0, den: (s) => (s.edge?.bursts22 != null ? min(s) : 0), k: K.bursts22 } as Stat,
  bursts20: { num: (s) => (s.edge?.bursts22 ?? 0) + (s.edge?.bursts20To22 ?? 0), den: (s) => (s.edge?.bursts20To22 != null ? min(s) : 0), k: K.bursts20 } as Stat,
  topShot: { num: (s) => (s.edge?.topShotSpeed ?? 0) * s.gp, den: (s) => (s.edge?.topShotSpeed != null ? s.gp : 0), k: K.topShot } as Stat,
  avgShot: { num: (s) => (s.edge?.avgShotSpeed ?? 0) * s.shots, den: (s) => (s.edge?.avgShotSpeed != null ? s.shots : 0), k: K.avgShot } as Stat,
  // Deking. The shootout counts are his career's, held on his newest season alone (load.ts), so a blend counts them once.
  soPicked: { num: (s) => s.shootout?.shots ?? 0, den: (s) => s.shootout?.games ?? 0, k: K.soPicked } as Stat,
  dekeShots60: per60((s) => s.shotsDeke, K.dekeShots60),
  unblocked: { num: (s) => s.attempts - s.blockedAttempts, den: (s) => s.attempts, k: K.unblocked } as Stat,
  hardShots: { num: (s) => s.edge?.shots80Plus ?? 0, den: (s) => (s.edge?.shots80Plus != null ? s.attempts : 0), k: K.hardShots } as Stat,
} satisfies Record<string, Stat>;
type StatName = keyof typeof STATS | 'soRate';

type Parts = [StatName, number][];
const BOTH: Partial<Record<keyof SkaterAttrs, Parts>> = {
  wristPower: [['avgShot', 0.5], ['topShot', 0.5]],
  slapPower: [['topShot', 0.6], ['hardShots', 0.4]],
  passing: [['primary60', 0.6], ['assists60', 0.4]],
  vision: [['assists60', 0.5], ['ppPoints60', 0.3], ['primary60', 0.2]],
  iq: [['toiPerGame', 0.4], ['ppPerGame', 0.2], ['takeaways60', 0.2], ['giveawaysFew', 0.2]],
  poise: [['ppPerGame', 0.4], ['onNet', 0.3], ['giveawaysFew', 0.3]],
  fortitude: [['drawn60', 0.6], ['toiPerGame', 0.4]],
  compete: [['takeaways60', 0.3], ['blocks60', 0.2], ['hits60', 0.2], ['shPerGame', 0.3]],
  stamina: [['toiPerGame', 1]],
  puckHandling: [['points60', 0.85], ['giveawaysFew', 0.15]],
  handEye: [['tipShots60', 0.6], ['onNet', 0.4]],
  deking: [['soPicked', TUNING.deking.weights.soPicked], ['soRate', TUNING.deking.weights.soRate], ['dekeShots60', TUNING.deking.weights.dekeShots], ['drawn60', TUNING.deking.weights.drawn], ['unblocked', TUNING.deking.weights.unblocked]],
  stickChecking: [['takeaways60', 0.7], ['shPerGame', 0.3]],
  bodyChecking: [['hits60', 1]],
  aggression: [['hits60', 0.5], ['minors60', 0.3], ['majors60', 0.2]],
  shotBlocking: [['blocks60', 1]],
  faceoffs: [['faceoffPct', 1]],
  discipline: [['minorsFew', 1]],
  speed: [['speedMax', 0.7], ['bursts22', 0.3]],
  acceleration: [['bursts20', 0.6], ['speedMax', 0.4]],
};
/** Ratings read from tracking: a man the service never tracked gets the build estimate instead (TUNING.build.untracked). */
const TRACKED = ['speed', 'acceleration'] as const;
/** Stat parts of each stat rating, by group. */
export const PARTS: Record<'F' | 'D', Partial<Record<keyof SkaterAttrs, Parts>>> = {
  F: { ...BOTH, defensivePositioning: [['shPerGame', 0.5], ['toiPerGame', 0.3], ['takeaways60', 0.2]] },
  D: { ...BOTH, defensivePositioning: [['toiPerGame', 0.4], ['shPerGame', 0.4], ['blocks60', 0.2]] },
};
export const BUILD_ATTRS = ['speed', 'acceleration', 'agility', 'balance', 'strength'] as const;
/** Whether the tracking service has his skating in either season. */
const tracked = (t: Two): boolean => t.cur?.edge?.speedMax != null || t.prev?.edge?.speedMax != null;

/** One skater going into the group rating: his seasons, build and age, his NHL id (the noise seed). */
export type SkaterIn = { nhlId: number; two: Two; heightCm: number; weightKg: number; age: number; clubGames: number; position: PlayerDef['position'] };

/** Weighted games over the two seasons (this season's at TUNING.thisSeasonWeight). */
export const weightedGames = (t: Two): number => blend(t, (s) => s.gp);
export const isRegular = (t: Two): boolean => weightedGames(t) >= TUNING.regularGames;

/** The sim's neutral rating on the tuned scale the build works on (ratings leave the build through the rating map: build.ts). */
const TUNED_NEUTRAL = 70;
const SIM_UP = (r: number, slope: number): number => Math.max(SIM.minFactor, 1 + slope * SIM.ratingScale * (r - TUNED_NEUTRAL));

/** The habit h (0..1) with (base + h) * factor = ratio * (base + ref) * refFactor. */
export function solveHabit(ratio: number, base: number, ref: number, factor: number, refFactor: number): number {
  return Math.max(0, Math.min(1, (ratio * (base + ref) * refFactor) / factor - base));
}

/** Mean habit `h` over the styles of `group` (or every style). */
function styleMean(h: keyof Required<Tendencies>, group?: 'F' | 'D'): number {
  const list = group ? stylesOf(group) : (Object.keys(STYLES) as Style[]);
  return list.reduce((a, k) => a + STYLES[k].habits[h], 0) / list.length;
}

/** The sim's shooter factor (ratings.ts skaterRates shootW, without the habit and position weight). */
export function shootFactor(a: SkaterAttrs): number {
  const S = SIM.shooter;
  const talent = (a.wristAccuracy + a.wristPower + a.slapAccuracy + a.slapPower) / 4;
  return SIM_UP(a.speed, S.speed) * SIM_UP(a.iq, S.iq) * SIM_UP(a.acceleration, S.acceleration) * SIM_UP(talent, S.talent);
}
export function hitFactor(a: SkaterAttrs): number {
  const H = SIM.hits;
  return SIM_UP(a.bodyChecking, H.bodyChecking) * SIM_UP(a.aggression, H.aggression) * SIM_UP(a.strength, H.strength);
}
/** The sim's takeaway factor (ratings.ts skaterRates takeF, without badges). */
export function takeFactor(a: SkaterAttrs): number {
  const T = SIM.takeaways;
  return SIM_UP(a.stickChecking, T.stickChecking) * SIM_UP(a.compete, T.compete) * SIM_UP(a.acceleration, T.acceleration) * SIM_UP(a.iq, T.iq);
}
export function blockFactor(a: SkaterAttrs): number {
  const B = SIM.block;
  return SIM_UP(a.shotBlocking, B.pickShotBlocking) * SIM_UP(a.compete, B.pickCompete);
}
const flat = (v: number): SkaterAttrs => Object.fromEntries(SKATER_ATTRS.map((k) => [k, v])) as SkaterAttrs;

/** Bias of his styles (primary plus secondaryBias of the secondary), as the engine builds a generated player. */
export function styleBias(primary: Style, secondary: Style | null): Partial<SkaterAttrs> {
  const out: Partial<SkaterAttrs> = { ...STYLES[primary].attrBias };
  if (secondary !== null) for (const [k, v] of Object.entries(STYLES[secondary].attrBias) as [keyof SkaterAttrs, number][]) out[k] = (out[k] ?? 0) + 0.5 * v;
  return out;
}

/** His style as styleOf reads it from `attrs` and `tendencies` (no declared type, so the best match). */
export function readStyle(position: PlayerDef['position'], attrs: SkaterAttrs, tendencies: Tendencies): { primary: Style; secondary: Style | null } {
  const def = { position, type: '', attrs, tendencies } as unknown as PlayerDef;
  const s = styleOf(def)!;
  return { primary: s.primary, secondary: s.secondary };
}

/** The group's mean habits (every habit, from its styles), the starting point before his style is read. */
function meanHabits(group: 'F' | 'D'): Required<Tendencies> {
  const out = {} as Required<Tendencies>;
  for (const h of ['shoot', 'pass', 'carry', 'dump', 'hit', 'forecheck', 'netFront', 'joinRush', 'block'] as const) out[h] = styleMean(h, group);
  return out;
}

/** Build ratings: base plus height and weight terms (z within the group), age, style bias and seeded noise. */
function buildRatings(p: SkaterIn, hz: number, wz: number, bias: Partial<SkaterAttrs>, noise: number[], base: number = TUNING.build.base): Record<(typeof BUILD_ATTRS)[number], number> {
  const B = TUNING.build;
  const ageTerm = -B.age.perYear * (Math.max(0, p.age - B.age.peak) + Math.max(0, B.age.young - p.age));
  const out = {} as Record<(typeof BUILD_ATTRS)[number], number>;
  BUILD_ATTRS.forEach((a, i) => {
    const t = B[a];
    const age = a === 'strength' || a === 'balance' ? 0 : ageTerm;
    out[a] = (a === 'speed' || a === 'acceleration' ? base : B.base) + t.height * hz + t.weight * wz + age + B.styleShare * (bias[a] ?? 0) + B.noise * noise[i]!;
  });
  return out;
}

export type SkaterOut = { attrs: SkaterAttrs; tendencies: Required<Tendencies>; style: { primary: Style; secondary: Style | null }; target: Target };

/**
 * His real attempts, goals and assists a minute on the ice for the calibration (calibrate.ts): attempts and assists a
 * minute pulled with TUNING.calibrate.k minutes (a regular's to the regulars' mean, anyone else's to the
 * replacement-level prior), goals as those attempts times his goals per attempt pulled the same way with k attempts
 * (one season's hot shooting is partly luck); his minutes a game (two seasons, this one weighted); his wrist and slap
 * shots on goal over the two seasons (plain); and his hits and takeaways a minute, shrunk as the ranks are, over the
 * league's mean (for the hit and forecheck habits).
 */
function targets(two: Two[], regular: boolean[]): Target[] {
  const C = TUNING.calibrate.k;
  const hits = shrunkAll(two, regular, STATS.hits60), take = shrunkAll(two, regular, STATS.takeaways60);
  // A regular's rate is pulled to the regulars' pooled rate (what a regular does), anyone else's to the
  // replacement-level prior (a man the stats say little about is a depth man).
  // The k of the stats in calibrate.ease eases with the evidence: a man with more than calibrate.kGames games over the
  // two seasons has them pulled with k times kGames over his games (a proven finisher or set-up man keeps more of his
  // level). Attempts keep their k.
  const of = (stat: Stat, k: number, ease = false) => {
    const st = { ...stat, k };
    const to = prior(two, regular, st), mean = groupMean(two.filter((_, i) => regular[i]), st);
    return two.map((t, i) => {
      const games = plain(t, (x) => x.gp);
      return shrunk(t, { ...st, k: ease ? k * Math.min(1, TUNING.calibrate.kGames / Math.max(1, games)) : k }, regular[i] ? mean : to);
    });
  };
  const E = TUNING.calibrate.ease;
  const a = of(STATS.attempts60, C.attempts, E.attempts), g = of(STATS.goalsPerAttempt, C.goalsPerAttempt, E.goalsPerAttempt), s = of(STATS.assists60, C.assists, E.assists);
  return two.map((t, i) => ({
    attempts: a[i]!, goals: a[i]! * g[i]!, assists: s[i]!, toi: blend(t, (x) => x.toi / 60) / Math.max(1e-9, blend(t, (x) => x.gp)),
    shots: { wrist: plain(t, (x) => x.shotsWrist), slap: plain(t, (x) => x.shotsSlap) },
    hits: hits.values[i]! / hits.mean, takeaways: take.values[i]! / take.mean,
  }));
}

/** A man's career shootout (load.ts keeps it on his newest season only); none when the report has no row for him. */
export function shootoutOf(t: Two): Shootout | undefined {
  return t.cur?.shootout ?? t.prev?.shootout ?? (t.older ?? []).find((o) => o.s.shootout !== undefined)?.s.shootout;
}

/**
 * The two shootout parts of deking, on one scale for forwards and defencemen together (the groups given). Returns for each
 * group, man by man, the normal score each part adds to deking's weighted sum, and the rate part's rating.
 *   picked      career shots over career games, pulled to the pooled replacement-level prior (a man with no shootout game
 *               has 0, the bottom tie), ranked among the regulars of all the groups, as every part's score is.
 *   rate        NOT ranked (half the league ties at the league's rate): pulled rate (goals + soK x league rate) / (shots +
 *               soK), the league rate being every goal over every shot (`league`; else these men's), read on a straight
 *               line: the rating of the prior at the league rate (where the regulars' pulled rates put the league rate on
 *               the curve) plus TUNING.deking.soRatePoints for each percentage point above it, within the curve's range.
 *               A man with no shot is exactly at the prior's rating. Its score is the normal score of that rating's percentile.
 */
export function shootoutScale(groups: { two: Two[]; regular: boolean[] }[], league?: number): { picked: number[][]; rate: number[][]; rateRating: number[][] } {
  const D = TUNING.deking;
  const two = groups.flatMap((g) => g.two), regular = groups.flatMap((g) => g.regular);
  const split = <T>(xs: T[]): T[][] => { let at = 0; return groups.map((g) => { const out = xs.slice(at, at + g.two.length); at += g.two.length; return out; }); };
  // Picked: one pooled ranking.
  const to = prior(two, regular, STATS.soPicked);
  const picked = two.map((t) => (blend(t, STATS.soPicked.den) > 0 ? shrunk(t, STATS.soPicked, to) : 0));
  const pool = picked.filter((_, i) => regular[i]);
  const pickedScore = percentiles(picked, pool).map(normalQuantile);
  // Rate: a line, on the league's rate.
  let shots = 0, goals = 0;
  for (const t of two) { const so = shootoutOf(t); shots += so?.shots ?? 0; goals += so?.goals ?? 0; }
  const L = league ?? (shots > 0 ? goals / shots : 0);
  const pulled = two.map((t) => { const so = shootoutOf(t); return ((so?.goals ?? 0) + D.soK * L) / ((so?.shots ?? 0) + D.soK); });
  const base = curve(percentiles([L], pulled.filter((_, i) => regular[i]))[0]!);
  const lo = curve(0), hi = curve(1);
  const rateRating = pulled.map((v) => Math.max(lo, Math.min(hi, base + D.soRatePoints * 100 * (v - L))));
  const edge = 0.5 / (pool.length + 1);
  const rateScore = rateRating.map((r) => normalQuantile(Math.max(edge, Math.min(1 - edge, curveInverse(r)))));
  return { picked: split(pickedScore), rate: split(rateScore), rateRating: split(rateRating) };
}

/**
 * Deking of every skater on ONE scale (forwards and defencemen together): each of the five parts is ranked among all the
 * regulars (the two shootout parts as shootoutScale makes them), the blend is ranked among all of them, the same curve.
 * Unrounded, by group.
 */
export function dekingScale(groups: { two: Two[]; regular: boolean[] }[], league?: number): number[][] {
  const two = groups.flatMap((g) => g.two), regular = groups.flatMap((g) => g.regular);
  const so = shootoutScale(groups, league);
  const parts = PARTS.F.deking!.map(([s, w]) => ({ stat: STATS[s as keyof typeof STATS], w, ...(s === 'soPicked' ? { scores: so.picked.flat() } : s === 'soRate' ? { scores: so.rate.flat() } : {}) }));
  const all = rateGroup(two, regular, parts);
  let at = 0;
  return groups.map((g) => { const out = all.slice(at, at + g.two.length); at += g.two.length; return out; });
}

/**
 * Ratings and habits of one group (all forwards or all defencemen with a game in either season). `finish` is the
 * finishing and shootout scales made over all the groups (finishingScale); without it the group is ranked on its own.
 * `durability` is filled by the caller's durability(); here it is left at the curve's centre.
 */
export function rateSkaters(players: SkaterIn[], group: 'F' | 'D', finish?: { wrist: number[]; slap: number[]; deking?: number[] }): SkaterOut[] {
  const two = players.map((p) => p.two);
  const regular = two.map(isRegular);
  const attrs: SkaterAttrs[] = players.map(() => flat(TUNING.build.base));
  for (const [attr, parts] of Object.entries(PARTS[group]) as [keyof SkaterAttrs, Parts][]) {
    if (attr === 'deking') continue; // one scale for all skaters: dekingScale
    const r = rateGroup(two, regular, parts.map(([s, w]) => ({ stat: STATS[s as keyof typeof STATS], w })));
    r.forEach((x, i) => { attrs[i]![attr] = x; });
  }
  (finish?.deking ?? dekingScale([{ two, regular }])[0]!).forEach((x, i) => { attrs[i]!.deking = x; });
  // Finishing: each shooting percentage ranked among the men with enough shots of its kind (TUNING.accuracyPool), on
  // one scale for all skaters when the caller gives it (finishingScale), else within the group.
  const F = TUNING.accuracyPool.floor;
  (finish?.wrist ?? rateFinish(two, regular, STATS.wristPct, F.wrist)).forEach((x, i) => { attrs[i]!.wristAccuracy = x; });
  (finish?.slap ?? rateFinish(two, regular, STATS.slapPct, F.slap)).forEach((x, i) => { attrs[i]!.slapAccuracy = x; });
  // The style matcher reads each rating against his own mean, so it reads finishing on the scale of the other ratings
  // (ranked among all the group's regulars): the pool's scale puts the many men with no slapshots low, a matter of
  // evidence, not a sign of an Enforcer.
  const scaleWrist = rateGroup(two, regular, [{ stat: STATS.wristPct, w: 1 }]);
  const scaleSlap = rateGroup(two, regular, [{ stat: STATS.slapPct, w: 1 }]);
  const fight = fighting(players);
  fight.forEach((x, i) => { attrs[i]!.fighting = x; });
  // Build: z of height and weight within the group's regulars.
  const zOf = (f: (p: SkaterIn) => number) => {
    const xs = players.filter((_, i) => regular[i]).map(f);
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1;
    return (p: SkaterIn) => (f(p) - m) / sd;
  };
  const hz = zOf((p) => p.heightCm), wz = zOf((p) => p.weightKg);
  const noise = players.map((p) => { const rng = createRng(p.nhlId); return BUILD_ATTRS.map(() => rng.gauss()); });

  // Real rates for the habits: attempts and blocks against the group's regulars, hits against every regular skater
  // (the sim picks a hitter from all five men by weight alone).
  const attempts = shrunkAll(two, regular, STATS.attempts60), blocks = shrunkAll(two, regular, STATS.blocks60), hits = shrunkAll(two, regular, STATS.hits60);
  const takeaways = shrunkAll(two, regular, STATS.takeaways60);
  const HB = SIM.habitBase;
  const base = meanHabits(group);
  const refShoot = shootFactor(flat(TUNING.build.base)), refHit = hitFactor(flat(TUNING.build.base)), refBlock = blockFactor(flat(TUNING.build.base));
  const hitRef = styleMean('hit');
  const target = targets(two, regular);

  return players.map((p, i) => {
    const a = attrs[i]!;
    const isTracked = tracked(p.two);
    // Build ratings: agility, balance and strength always; speed and acceleration only for a man never tracked (centred
    // at TUNING.build.untracked, below the tracked regulars). His style is read once, from his stat ratings, the build
    // ratings without noise or bias, and his own habits; its bias then shades the build ratings, with his noise.
    const builtNow = (bias: Partial<SkaterAttrs>, nz: number[]) => {
      const b = buildRatings(p, hz(p), wz(p), bias, nz, TUNING.build.untracked);
      for (const k of BUILD_ATTRS) if (!isTracked || !(TRACKED as readonly string[]).includes(k)) a[k] = b[k];
    };
    const zero = BUILD_ATTRS.map(() => 0);
    builtNow({}, zero);
    const habits = (): Required<Tendencies> => ({
      shoot: solveHabit(attempts.values[i]! / attempts.mean, HB.shoot, base.shoot, shootFactor(roundAll(a)), refShoot),
      hit: solveHabit(hits.values[i]! / hits.mean, HB.hit, hitRef, hitFactor(roundAll(a)), refHit),
      block: solveHabit(blocks.values[i]! / blocks.mean, HB.block, base.block, blockFactor(roundAll(a)), refBlock),
    } as Required<Tendencies>);
    const style = readStyle(p.position, roundAll({ ...a, wristAccuracy: scaleWrist[i]!, slapAccuracy: scaleSlap[i]! }), { ...base, ...habits() });
    builtNow(styleBias(style.primary, style.secondary), noise[i]!);
    // The sim's club hit and takeaway rates read the men's pick weights (factor times habit base plus habit) over its
    // reference weight, so the hit and forecheck habits are solved against that: a man who hits (takes the puck) at
    // his group's regular rate has the reference weight, and the league's totals come out at the NHL's.
    const weight = (ratio: number, base: number, ref: number, factor: number) => Math.max(0, Math.min(1, (ratio * ref) / factor - base));
    const ra = roundAll(a);
    const tendencies = {
      ...blendHabits(style.primary, style.secondary), ...habits(),
      hit: weight(hits.values[i]! / hits.mean, HB.hit, SIM.hits.reference, hitFactor(ra)),
      forecheck: weight(takeaways.values[i]! / takeaways.mean, HB.forecheck, SIM.takeaways.reference, takeFactor(ra)),
    };
    return { attrs: roundAll(a), tendencies: roundHabits(tendencies), style, target: target[i]! };
  });
}

/**
 * Wrist accuracy of the forwards and the defencemen on one scale (rates.ts rateFinishPooled), and deking on one scale (dekingScale; `shootoutRate`: the league's career shootout rate, load.ts): a defenceman's shooting
 * percentage is read against the forwards' (the point's distance is the sim's), so a defenceman who scores little does
 * not read as an elite shooter. Slap accuracy stays ranked within the group: the slapshot is the defencemen's shot, and
 * most forwards have too few for a common pool (their slap evidence sits at the prior either way).
 */
export function finishingScale(groups: SkaterIn[][], shootoutRate?: number): { wrist: number[]; slap: number[]; deking: number[] }[] {
  const g = groups.map((ps) => { const two = ps.map((p) => p.two); return { two, regular: two.map(isRegular) }; });
  const F = TUNING.accuracyPool.floor;
  const wrist = rateFinishPooled(g, STATS.wristPct, F.wrist);
  const dk = dekingScale(g, shootoutRate);
  return g.map(({ two, regular }, i) => ({ wrist: wrist[i]!, slap: rateFinish(two, regular, STATS.slapPct, F.slap), deking: dk[i]! }));
}

/** Ratings rounded to integers 1..100. */
export function roundAll(a: SkaterAttrs): SkaterAttrs {
  return Object.fromEntries(SKATER_ATTRS.map((k) => [k, rating(a[k])])) as SkaterAttrs;
}
/** Habits to three decimals (the league file stays small). */
export function roundHabits(t: Required<Tendencies>): Required<Tendencies> {
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v * 1000) / 1000])) as Required<Tendencies>;
}

/**
 * Durability from games missed: in each season he was a regular (TUNING.durability: enough games and ice time a game),
 * his games over his club's; the share over those seasons, pulled to the mean, on the curve among the players who have
 * one. Anyone else: the curve's centre with seeded noise.
 */
export function durability(players: SkaterIn[], group: 'F' | 'D'): number[] {
  const D = TUNING.durability;
  const minToi = D.regularToi[group] * 60;
  const share: (number | null)[] = players.map((p) => {
    let gp = 0, games = 0;
    const take = (s: SkaterSeason | undefined, clubGames: number, weight: number) => {
      if (!s || s.gp < D.minGames || s.toi / s.gp < minToi || clubGames <= 0) return;
      gp += weight * Math.min(s.gp, clubGames);
      games += weight * clubGames;
    };
    // This season only with one club (a traded man's club games are not known); last season a full 82.
    if (p.two.cur && p.two.cur.teams.length === 1) take(p.two.cur, p.clubGames, TUNING.thisSeasonWeight);
    take(p.two.prev, 82, 1);
    return games > 0 ? gp / games : null;
  });
  const have = share.map((s) => s !== null);
  const vals = share.map((s) => s ?? 0);
  const pct = percentiles(vals, vals.filter((_, i) => have[i]));
  return players.map((p, i) => {
    if (have[i]) return rating(curve(pct[i]!));
    const rng = createRng(p.nhlId + 0.5);
    return rating(TUNING.build.base + D.noise * rng.gauss());
  });
}

/**
 * Fighting: most men never fight, and one fight says little. His majors per 60 are pulled towards none with
 * TUNING.fighting.k minutes (so a heavyweight's dozen fights in a few hundred minutes reads high and one scrap in two
 * seasons reads near nothing), then mapped linearly from `none` (no fight) to `top` at `full` majors per 60 and beyond;
 * seeded noise of `noise` points.
 */
function fighting(players: SkaterIn[]): number[] {
  const F = TUNING.fighting;
  return players.map((p) => {
    const majors = (p.two.cur?.majors ?? 0) + (p.two.prev?.majors ?? 0);
    const minutes = ((p.two.cur?.toi ?? 0) + (p.two.prev?.toi ?? 0)) / 60;
    const v = (60 * majors) / (minutes + F.k);
    return F.none + (F.top - F.none) * Math.min(1, v / F.full) + F.noise * createRng(p.nhlId + 0.25).gauss();
  });
}

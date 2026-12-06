/**
 * A skater's 27 ratings and his habits from his real stats (packages/sim reads each rating as noted in TUNING and
 * ratings.ts there; the map below sends each real stat to the ratings that produce it in the sim).
 *
 * Stat ratings (rates.ts: two seasons blended, pulled to the group mean, ranked within forwards or defencemen, curve):
 *   wristAccuracy  goals per attempt .4, wrist/snap/backhand shooting % .35, goals per 60 .25
 *   wristPower     goals per 60 .5, shots per 60 .3, wrist shooting % .2
 *   slapAccuracy   slapshot shooting % .4, goals per 60 .2, all shooting % .2, on net per attempt .2
 *   slapPower      slapshot goals per 60 .4, shots per 60 .3, all shooting % .3
 *   passing        primary assists per 60 .6, assists per 60 .4
 *   vision         assists per 60 .5, power-play points per 60 of power-play time .3, primary assists per 60 .2
 *   iq             points per 60 .4, ice time a game .4, takeaways per 60 .2
 *   poise          power-play time a game .4, on net per attempt .3, points per 60 .3
 *   fortitude      penalties drawn per 60 .6, ice time a game .4
 *   compete        takeaways per 60 .3, blocks per 60 .2, hits per 60 .2, short-handed time a game .3
 *   stamina        ice time a game
 *   puckHandling   points per 60 .7, giveaways per 60 (fewer is better) .3
 *   handEye        tip and deflection goals per 60 .35, goals per 60 .4, shooting % .25
 *   stickChecking  takeaways per 60 .7, short-handed time a game .3
 *   bodyChecking   hits per 60
 *   aggression     hits per 60 .5, minors per 60 .3, majors per 60 .2
 *   shotBlocking   blocks per 60
 *   faceoffs       faceoff share (a man who takes none sits at the mean)
 *   discipline     minors per 60 (fewer is better)
 *   defensivePositioning  forwards: short-handed time a game .5, ice time a game .3, takeaways per 60 .2;
 *                  defencemen: ice time a game .4, short-handed time a game .4, blocks per 60 .2
 *   fighting       majors per 60 among the men with a major (fighting()); a man with none sits low (TUNING.fighting)
 * Build ratings (no stat): speed, acceleration, agility, balance, strength from height, weight, age and style, with noise
 * seeded by his NHL id (TUNING.build). Durability from games missed (durability()).
 *
 * Habits: his styles' blend (engine blendHabits), with shoot, hit and block set so that his pick weight in the sim
 * (habit plus base, times the rating factors the sim multiplies in) stands to the group's reference as his real attempts,
 * hits and blocks per 60 stand to the mean (solveHabit).
 */
import { SKATER_ATTRS, STYLES, styleOf, type PlayerDef, type SkaterAttrs, type Style, type Tendencies } from '@hockey/engine';
import { blendHabits, stylesOf } from '@hockey/engine/src/styles';
import { TUNING as SIM, createRng } from '@hockey/sim';
import type { SkaterSeason } from './load';
import { blend, curve, percentiles, rateGroup, rating, shrunkAll, type Stat, type Two } from './rates';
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
} satisfies Record<string, Stat>;
type StatName = keyof typeof STATS;

type Parts = [StatName, number][];
const BOTH: Partial<Record<keyof SkaterAttrs, Parts>> = {
  wristAccuracy: [['goalsPerAttempt', 0.4], ['wristPct', 0.35], ['goals60', 0.25]],
  wristPower: [['goals60', 0.5], ['shots60', 0.3], ['wristPct', 0.2]],
  slapAccuracy: [['slapPct', 0.4], ['goals60', 0.2], ['shPct', 0.2], ['onNet', 0.2]],
  slapPower: [['slapGoals60', 0.4], ['shots60', 0.3], ['shPct', 0.3]],
  passing: [['primary60', 0.6], ['assists60', 0.4]],
  vision: [['assists60', 0.5], ['ppPoints60', 0.3], ['primary60', 0.2]],
  iq: [['points60', 0.4], ['toiPerGame', 0.4], ['takeaways60', 0.2]],
  poise: [['ppPerGame', 0.4], ['onNet', 0.3], ['points60', 0.3]],
  fortitude: [['drawn60', 0.6], ['toiPerGame', 0.4]],
  compete: [['takeaways60', 0.3], ['blocks60', 0.2], ['hits60', 0.2], ['shPerGame', 0.3]],
  stamina: [['toiPerGame', 1]],
  puckHandling: [['points60', 0.7], ['giveawaysFew', 0.3]],
  handEye: [['tipGoals60', 0.35], ['goals60', 0.4], ['shPct', 0.25]],
  stickChecking: [['takeaways60', 0.7], ['shPerGame', 0.3]],
  bodyChecking: [['hits60', 1]],
  aggression: [['hits60', 0.5], ['minors60', 0.3], ['majors60', 0.2]],
  shotBlocking: [['blocks60', 1]],
  faceoffs: [['faceoffPct', 1]],
  discipline: [['minorsFew', 1]],
};
/** Stat parts of each stat rating, by group. */
export const PARTS: Record<'F' | 'D', Partial<Record<keyof SkaterAttrs, Parts>>> = {
  F: { ...BOTH, defensivePositioning: [['shPerGame', 0.5], ['toiPerGame', 0.3], ['takeaways60', 0.2]] },
  D: { ...BOTH, defensivePositioning: [['toiPerGame', 0.4], ['shPerGame', 0.4], ['blocks60', 0.2]] },
};
export const BUILD_ATTRS = ['speed', 'acceleration', 'agility', 'balance', 'strength'] as const;

/** One skater going into the group rating: his seasons, build and age, his NHL id (the noise seed). */
export type SkaterIn = { nhlId: number; two: Two; heightCm: number; weightKg: number; age: number; clubGames: number; position: PlayerDef['position'] };

/** Weighted games over the two seasons (this season's at TUNING.thisSeasonWeight). */
export const weightedGames = (t: Two): number => blend(t, (s) => s.gp);
export const isRegular = (t: Two): boolean => weightedGames(t) >= TUNING.regularGames;

const SIM_UP = (r: number, slope: number): number => Math.max(SIM.minFactor, 1 + slope * SIM.ratingScale * (r - SIM.neutral));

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
function buildRatings(p: SkaterIn, hz: number, wz: number, bias: Partial<SkaterAttrs>, noise: number[]): Record<(typeof BUILD_ATTRS)[number], number> {
  const B = TUNING.build;
  const ageTerm = -B.age.perYear * (Math.max(0, p.age - B.age.peak) + Math.max(0, B.age.young - p.age));
  const out = {} as Record<(typeof BUILD_ATTRS)[number], number>;
  BUILD_ATTRS.forEach((a, i) => {
    const t = B[a];
    const age = a === 'strength' || a === 'balance' ? 0 : ageTerm;
    out[a] = B.base + t.height * hz + t.weight * wz + age + B.styleShare * (bias[a] ?? 0) + B.noise * noise[i]!;
  });
  return out;
}

export type SkaterOut = { attrs: SkaterAttrs; tendencies: Required<Tendencies>; style: { primary: Style; secondary: Style | null } };

/**
 * Ratings and habits of one group (all forwards or all defencemen with a game in either season). `durability` is filled
 * by the caller's durability(); here it is left at the curve's centre.
 */
export function rateSkaters(players: SkaterIn[], group: 'F' | 'D'): SkaterOut[] {
  const two = players.map((p) => p.two);
  const regular = two.map(isRegular);
  const attrs: SkaterAttrs[] = players.map(() => flat(TUNING.build.base));
  for (const [attr, parts] of Object.entries(PARTS[group]) as [keyof SkaterAttrs, Parts][]) {
    const r = rateGroup(two, regular, parts.map(([s, w]) => ({ stat: STATS[s], w })));
    r.forEach((x, i) => { attrs[i]![attr] = x; });
  }
  const fight = fighting(players, regular);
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
  const HB = SIM.habitBase;
  const base = meanHabits(group);
  const refShoot = shootFactor(flat(TUNING.build.base)), refHit = hitFactor(flat(TUNING.build.base)), refBlock = blockFactor(flat(TUNING.build.base));
  const hitRef = styleMean('hit');

  return players.map((p, i) => {
    const a = attrs[i]!;
    const pre = buildRatings(p, hz(p), wz(p), {}, noise[i]!);
    for (const k of BUILD_ATTRS) a[k] = pre[k];
    const habits = (): Required<Tendencies> => ({
      shoot: solveHabit(attempts.values[i]! / attempts.mean, HB.shoot, base.shoot, shootFactor(roundAll(a)), refShoot),
      hit: solveHabit(hits.values[i]! / hits.mean, HB.hit, hitRef, hitFactor(roundAll(a)), refHit),
      block: solveHabit(blocks.values[i]! / blocks.mean, HB.block, base.block, blockFactor(roundAll(a)), refBlock),
    } as Required<Tendencies>);
    // First read of his style with the group's mean habits and the build ratings without style; then the build ratings
    // with his style's bias, and his style read again with his own habits.
    let style = readStyle(p.position, roundAll(a), { ...base, ...habits() });
    const built = buildRatings(p, hz(p), wz(p), styleBias(style.primary, style.secondary), noise[i]!);
    for (const k of BUILD_ATTRS) a[k] = built[k];
    style = readStyle(p.position, roundAll(a), { ...blendHabits(style.primary, style.secondary), ...habits() });
    const tendencies = { ...blendHabits(style.primary, style.secondary), ...habits() };
    return { attrs: roundAll(a), tendencies: roundHabits(tendencies), style };
  });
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
 * Fighting: most men never fight, so a rank over everyone would set the non-fighters at the middle. A man with a major in
 * either season is ranked by majors per 60 (pulled to the fighters' mean) among the regulars with one, onto the top of
 * the curve from TUNING.fighting.from; a man with none gets TUNING.fighting.none with seeded noise.
 */
function fighting(players: SkaterIn[], regular: boolean[]): number[] {
  const F = TUNING.fighting;
  const majors = (p: SkaterIn) => (p.two.cur?.majors ?? 0) + (p.two.prev?.majors ?? 0);
  const fighter = players.map((p) => majors(p) > 0);
  const two = players.map((p) => p.two);
  const { values } = shrunkAll(two, fighter.map((f, i) => f && regular[i]!), STATS.majors60);
  const ref = values.filter((_, i) => fighter[i] && regular[i]);
  const pct = percentiles(values, ref.length > 0 ? ref : values);
  return players.map((p, i) => {
    if (fighter[i]) return curve(F.from + (1 - F.from) * pct[i]!);
    return F.none + F.noise * createRng(p.nhlId + 0.25).gauss();
  });
}

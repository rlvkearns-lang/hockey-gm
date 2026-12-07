/**
 * Real rates, blended over two seasons, pulled towards the group's mean, ranked and put on the rating curve.
 *
 * A stat is a numerator and a denominator over a player's season (goals over minutes, goals over shots, faceoffs won over
 * faceoffs). Over two seasons each sums this season's times TUNING.thisSeasonWeight and last season's. The rate is then
 * pulled towards a replacement-level prior by n / (n + k), n the two seasons' plain denominator (a man with a thin
 * recent sample also has older seasons at a lower weight, withOlder and TUNING.older):
 * (n * rate + k * prior) / (n + k). The prior (`prior`) is what the group's low-ice-time men do (their pooled rate:
 * depth men and call-ups), but never better than the regulars' median: a man the stats say little about is taken for a
 * depth man, not for an average regular.
 *
 * A rating made of several stats combines their normal scores (the inverse normal of each one's percentile among the
 * group's regulars) with weights, and its own percentile among the regulars sets the rating on TUNING.curve. Anyone who
 * is not a regular is placed among the regulars by value.
 */
import type { SkaterSeason } from './load';
import { TUNING } from './tuning';

export type Stat = {
  /** Numerator and denominator over one season. */
  num: (s: SkaterSeason) => number;
  den: (s: SkaterSeason) => number;
  k: number;
  /** -1 when a low value is good (penalties, giveaways). */
  sign?: 1 | -1;
};

/**
 * A player's two recent seasons (either may be missing) and, when they hold few games, older seasons at a weight
 * (withOlder).
 */
export type Two = { cur: SkaterSeason | undefined; prev: SkaterSeason | undefined; older?: { s: SkaterSeason; w: number }[] };

const W = TUNING.thisSeasonWeight;

/**
 * The weights of older seasons that fill a recent sample of `recent` up to `target` (TUNING.older): each season's
 * `weights` share, all scaled down together when they hold more than the gap (`evidence` is each season's sample in the
 * same unit, games or shots). Nothing when the recent sample is full.
 */
export function olderWeights(recent: number, target: number, evidence: number[]): number[] {
  const d = TUNING.older.weights;
  const gap = Math.max(0, target - recent);
  const raw = evidence.reduce((a, e, i) => a + (d[i] ?? 0) * e, 0);
  const c = raw > 0 ? Math.min(1, gap / raw) : 0;
  return evidence.map((_, i) => c * (d[i] ?? 0));
}

/** `t` with its older seasons (the season before last first) filling a thin recent sample (TUNING.older.games). */
export function withOlder(t: Two, older: (SkaterSeason | undefined)[]): Two {
  // Weights by position first (a missing season is no evidence but keeps its place), then the empty seasons dropped.
  const w = olderWeights((t.cur?.gp ?? 0) + (t.prev?.gp ?? 0), TUNING.older.games, older.map((s) => s?.gp ?? 0));
  const list = older.flatMap((s, i) => (s !== undefined && s.gp > 0 && w[i]! > 0 ? [{ s, w: w[i]! }] : []));
  return list.length > 0 ? { ...t, older: list } : { cur: t.cur, prev: t.prev };
}

/** The older seasons' weighted sum of `f`. */
const olderSum = (t: Two, f: (s: SkaterSeason) => number): number => (t.older ?? []).reduce((a, o) => a + o.w * f(o.s), 0);

/** Sum over the seasons, this season weighted (older seasons at their weight). */
export function blend(t: Two, f: (s: SkaterSeason) => number): number {
  return (t.cur ? W * f(t.cur) : 0) + (t.prev ? f(t.prev) : 0) + olderSum(t, f);
}

/** Plain sum over the two recent seasons, plus older seasons at their weight (the evidence a rate is pulled by). */
export function plain(t: Two, f: (s: SkaterSeason) => number): number {
  return (t.cur ? f(t.cur) : 0) + (t.prev ? f(t.prev) : 0) + olderSum(t, f);
}

/** Pooled mean of `stat` over `group`. */
export function groupMean(group: Two[], stat: Stat): number {
  let n = 0, d = 0;
  for (const t of group) { n += blend(t, stat.num); d += blend(t, stat.den); }
  return d > 0 ? n / d : 0;
}

/** The median of `xs` (0 for none). */
export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * The replacement-level prior of `stat` over `group`: the pooled rate of the group's low-ice-time men (ice time a game
 * under the regulars' lower quartile: fourth-liners, third-pair men, call-ups), capped at the regulars' median rate (the
 * worse of the two: lower, or higher for a stat where low is good); the regulars' median when the low-ice-time men's
 * plain denominator is under `stat.k` (too little to read). `regular[i]` marks the regulars.
 */
export function prior(group: Two[], regular: boolean[], stat: Stat): number {
  const sign = stat.sign ?? 1;
  const toiPerGame = group.map((t) => { const gp = blend(t, (s) => s.gp); return gp > 0 ? blend(t, (s) => s.toi) / gp : 0; });
  const regToi = toiPerGame.filter((_, i) => regular[i]).sort((a, b) => a - b);
  const low = regToi.length > 0 ? regToi[Math.floor(regToi.length / 4)]! : 0;
  const rates: number[] = [];
  let n = 0, d = 0, evidence = 0;
  group.forEach((t, i) => {
    const den = blend(t, stat.den);
    if (regular[i] && den > 0) rates.push(blend(t, stat.num) / den);
    if (!(toiPerGame[i]! > 0) || toiPerGame[i]! >= low) return;
    n += blend(t, stat.num); d += den;
    evidence += plain(t, stat.den);
  });
  const med = median(rates);
  if (!(d > 0) || evidence < stat.k) return med;
  const pooled = n / d;
  return sign > 0 ? Math.min(pooled, med) : Math.max(pooled, med);
}

/**
 * His rate pulled towards `mean` by n / (n + k): the rate is the blend's (this season weighted), n the plain sum of the
 * two recent seasons' denominators plus the older seasons' at their weight (plain(); this season's 1.5 says which season
 * counts more, not that there is more evidence).
 */
export function shrunk(t: Two, stat: Stat, mean: number): number {
  const d = blend(t, stat.den);
  const n = plain(t, stat.den);
  if (!(d > 0) || !(n > 0)) return mean;
  const rate = blend(t, stat.num) / d;
  return (n * rate + stat.k * mean) / (n + stat.k);
}

/** Inverse of the standard normal distribution function (Acklam's approximation). */
export function normalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1); }
  if (p > 1 - lo) return -normalQuantile(1 - p);
  const q = p - 0.5, r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/**
 * Percentile of each value among the reference values `ref` (sorted ascending): (number below + half the number equal +
 * 0.5) / (N + 1), so it lies strictly between 0 and 1 and ties share one percentile.
 */
export function percentiles(values: number[], ref: number[]): number[] {
  const sorted = [...ref].sort((a, b) => a - b);
  const n = sorted.length;
  const lower = (x: number): number => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m]! < x) lo = m + 1; else hi = m; } return lo; };
  const upper = (x: number): number => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m]! <= x) lo = m + 1; else hi = m; } return lo; };
  return values.map((x) => { const below = lower(x), equal = upper(x) - below; return (below + equal / 2 + 0.5) / (n + 1); });
}

/** The rating curve: percentile to rating (TUNING.curve, linear between knots), not rounded. */
export function curve(p: number): number {
  const k = TUNING.curve;
  if (p <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    const [x1, y1] = k[i]!, [x0, y0] = k[i - 1]!;
    if (p <= x1) return y0 + ((y1 - y0) * (p - x0)) / (x1 - x0);
  }
  return k[k.length - 1]![1];
}

/** The percentile that `curve` maps to `rating` (the curve's inverse; a rating outside its range gives 0 or 1). */
export function curveInverse(rating: number): number {
  const k = TUNING.curve;
  if (rating <= k[0]![1]) return k[0]![0];
  for (let i = 1; i < k.length; i++) {
    const [x1, y1] = k[i]!, [x0, y0] = k[i - 1]!;
    if (rating <= y1) return x0 + ((x1 - x0) * (rating - y0)) / (y1 - y0);
  }
  return k[k.length - 1]![0];
}

/** A rating, an integer 1..100. */
export const rating = (x: number): number => Math.max(1, Math.min(100, Math.round(x)));

/**
 * Ratings of `group` from weighted stats: each stat's value pulled to its prior, its normal score among the regulars, the weighted
 * sum, then its percentile among the regulars' sums on the curve. `regular[i]` marks the regulars. Returns unrounded
 * ratings and each player's shrunk values (by stat name) for later use. A part with `scores` (a normal score for each man,
 * made on a wider scale than this group: the shootout parts, skater-ratings.ts shootoutScale) takes them in place of its stat.
 */
export function rateGroup(group: Two[], regular: boolean[], parts: { stat: Stat; w: number; scores?: number[] }[]): number[] {
  const scores = new Array<number>(group.length).fill(0);
  for (const { stat, w, scores: given } of parts) {
    if (given) { given.forEach((x, i) => { scores[i] = scores[i]! + w * x; }); continue; }
    const to = prior(group, regular, stat);
    const vals = group.map((t) => (stat.sign ?? 1) * shrunk(t, stat, to));
    const p = percentiles(vals, vals.filter((_, i) => regular[i]));
    p.forEach((x, i) => { scores[i] = scores[i]! + w * normalQuantile(x); });
  }
  const p = percentiles(scores, scores.filter((_, i) => regular[i]));
  return p.map(curve);
}

/**
 * The values of one stat over `group` pulled to its replacement-level prior, and the regulars' pooled mean (the
 * reference a habit's ratio is taken against).
 */
export function shrunkAll(group: Two[], regular: boolean[], stat: Stat): { values: number[]; mean: number } {
  const mean = groupMean(group.filter((_, i) => regular[i]), stat);
  const to = prior(group, regular, stat);
  return { values: group.map((t) => shrunk(t, stat, to)), mean };
}

/**
 * A shooting percentage's rating, ranked among a pool with enough shots (TUNING.accuracyPool): the pool is the regulars
 * with at least `floor` shots of the kind over the two seasons (the stat's plain denominator); each value is pulled to
 * the replacement-level prior with the stat's k, and the rating is its percentile among the pool's values, on the
 * curve. A man under the floor is pulled with `thinK` times k and placed among the pool by that value, at most at the
 * pool's `thinCap` percentile. Unrounded.
 */
export function rateFinish(group: Two[], regular: boolean[], stat: Stat, floor: number): number[] {
  const P = TUNING.accuracyPool;
  const dens = group.map((t) => plain(t, stat.den));
  const to = prior(group, regular, stat);
  const thin = dens.map((n) => n < floor);
  const vals = group.map((t, i) => shrunk(t, thin[i] ? { ...stat, k: stat.k * P.thinK } : stat, to));
  const pool = vals.filter((_, i) => regular[i] && !thin[i]);
  return percentiles(vals, pool).map((p, i) => curve(thin[i] ? Math.min(p, P.thinCap) : p));
}

/**
 * Shooting percentages on one scale for all skaters (Task 6). Each group's values are pulled to its replacement-level
 * prior as in rateFinish, with k counted in goals, not shots (k times the first group's regulars' pooled rate over the
 * group's: a defenceman's hundred shots at six per cent are half the evidence of a forward's at thirteen); then shifted
 * so the median of the group's pool sits on the first group's (the point's distance is the sim's to carry, TUNING
 * goal.defence there, so a defenceman reads as a shooter among shooters, not among defencemen); every man is ranked
 * among the pool of all groups (regulars with at least `floor` shots of the kind), on the curve. A man under the floor
 * is pulled with thinK times k and capped at the pool's thinCap percentile. Unrounded, by group.
 */
export function rateFinishPooled(groups: { two: Two[]; regular: boolean[] }[], stat: Stat, floor: number): number[][] {
  const P = TUNING.accuracyPool;
  const ref = groupMean(groups[0]!.two.filter((_, i) => groups[0]!.regular[i]), stat);
  const per = groups.map(({ two, regular }) => {
    const dens = two.map((t) => plain(t, stat.den));
    const k = stat.k * ref / groupMean(two.filter((_, i) => regular[i]), stat);
    const st = { ...stat, k };
    const to = prior(two, regular, st);
    const thin = dens.map((n) => n < floor);
    const vals = two.map((t, i) => shrunk(t, thin[i] ? { ...st, k: k * P.thinK } : st, to));
    const pool = vals.filter((_, i) => regular[i] && !thin[i]);
    return { vals, thin, pool };
  });
  const centre = median(per[0]!.pool);
  for (const g of per) {
    const shift = centre - median(g.pool);
    g.vals = g.vals.map((v) => v + shift);
    g.pool = g.pool.map((v) => v + shift);
  }
  const pool = per.flatMap((g) => g.pool);
  return per.map((g) => percentiles(g.vals, pool).map((p, i) => curve(g.thin[i] ? Math.min(p, P.thinCap) : p)));
}

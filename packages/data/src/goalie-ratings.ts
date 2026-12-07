/**
 * A goalie's ratings from his save percentage. Over two seasons (this season's shots weighted TUNING.thisSeasonWeight)
 * his saves and shots are pulled towards the league's save percentage with TUNING.goalie.k shots. His rating is then
 * the one at which the sim's goal-chance factors (packages/sim ratings.ts goalieRates: reflexes, positioning, poise, the
 * mean of glove and blocker, lateral on one-timers, tips and rebounds) stand to a goalie at TUNING.goalie.centre as his
 * goals against per shot stand to the league's: a goalie keeps his real save percentage in the sim, and the league's
 * save percentage sits at the centre (68, where the skaters' median is). Each save rating is that plus seeded noise;
 * puck handling, which no stat shows, is the centre with wider noise.
 *
 * (Not the skaters' rank curve: the sim's goalie factors are steep, about 1.7% of the goal chance a rating point, so the
 * curve's best goalie at 97 would stop 94% in the sim against a real best of 92%.)
 */
import { GOALIE_ATTRS, SKATER_ATTRS, type GoalieAttrs, type SkaterAttrs } from '@hockey/engine';
import { TUNING as SIM, createRng } from '@hockey/sim';
import type { GoalieSeason } from './load';
import { olderWeights, rating } from './rates';
import { TUNING } from './tuning';

const W = TUNING.thisSeasonWeight;
const G = TUNING.goalie;

/** Share of shots on goal of the kinds that read lateral (one-timers, tips, rebounds), about the sim's mix. */
export const LATERAL_SHARE = 0.3;

/** The sim's neutral rating on the tuned scale the build works on (ratings leave the build through the rating map: build.ts). */
const TUNED_NEUTRAL = 70;
const down = (r: number, slope: number): number => Math.max(SIM.minFactor, 1 - slope * SIM.ratingScale * (r - TUNED_NEUTRAL));

/** The sim's factor on a shot's goal chance for a goalie with every rating at r. */
export function goalFactor(r: number): number {
  const g = SIM.goalie;
  return down(r, g.reflexes) * down(r, g.positioning) * down(r, g.poise) * (down(r, g.glove) + down(r, g.blocker)) / 2 *
    (1 - LATERAL_SHARE + LATERAL_SHARE * down(r, g.lateral));
}

/** The rating whose goal factor is `ratio` times the centre's (bisection; the factor falls as the rating rises). */
export function ratingForRatio(ratio: number): number {
  const target = ratio * goalFactor(G.centre);
  let lo = 1, hi = 100;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (goalFactor(m) > target) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export type GoalieIn = { nhlId: number; cur: GoalieSeason | undefined; prev: GoalieSeason | undefined; older?: { s: GoalieSeason; w: number }[] };

/**
 * `g` with his older seasons (the season before last first) filling a thin recent sample of shots against up to
 * TUNING.older.goalieShots, at TUNING.older.weights (rates.ts olderWeights).
 */
export function withOlderGoalie(g: GoalieIn, older: (GoalieSeason | undefined)[]): GoalieIn {
  // Weights by position first (a missing season keeps its place), then the empty seasons dropped.
  const w = olderWeights((g.cur?.shotsAgainst ?? 0) + (g.prev?.shotsAgainst ?? 0), TUNING.older.goalieShots, older.map((s) => s?.shotsAgainst ?? 0));
  const list = older.flatMap((s, i) => (s !== undefined && s.shotsAgainst > 0 && w[i]! > 0 ? [{ s, w: w[i]! }] : []));
  return list.length > 0 ? { ...g, older: list } : { nhlId: g.nhlId, cur: g.cur, prev: g.prev };
}

/** Weighted saves and shots over the two seasons (and older seasons at their weight). */
export function goalieTotals(g: GoalieIn): { saves: number; shots: number } {
  const older = (f: (s: GoalieSeason) => number) => (g.older ?? []).reduce((a, o) => a + o.w * f(o.s), 0);
  return {
    saves: (g.cur ? W * g.cur.saves : 0) + (g.prev ? g.prev.saves : 0) + older((s) => s.saves),
    shots: (g.cur ? W * g.cur.shotsAgainst : 0) + (g.prev ? g.prev.shotsAgainst : 0) + older((s) => s.shotsAgainst),
  };
}

/** The league's save percentage over every goalie of both seasons (weighted as a goalie's own). */
export function leagueSavePct(all: GoalieIn[]): number {
  let s = 0, n = 0;
  for (const g of all) { const t = goalieTotals(g); s += t.saves; n += t.shots; }
  return s / n;
}

/** His save percentage pulled to the league's by shots / (shots + k). */
export function shrunkSavePct(g: GoalieIn, league: number): number {
  const t = goalieTotals(g);
  return (t.saves + G.k * league) / (t.shots + G.k);
}

/** Goalie ratings, a low skater set (he never skates; durability, not a skill, at the centre) and the save-rating base. */
export function rateGoalie(g: GoalieIn, league: number, baseOverride?: number): { goalie: GoalieAttrs; attrs: SkaterAttrs; base: number } {
  const sv = shrunkSavePct(g, league);
  const base = baseOverride ?? ratingForRatio((1 - sv) / (1 - league));
  const rng = createRng(g.nhlId);
  const goalie = {} as GoalieAttrs;
  for (const k of GOALIE_ATTRS) goalie[k] = rating(k === 'puckHandling' ? G.centre + G.puckHandlingNoise * rng.gauss() : base + G.noise * rng.gauss());
  const attrs = {} as SkaterAttrs;
  for (const k of SKATER_ATTRS) if (k !== 'deking') attrs[k] = rating(G.skaterAttrs + G.skaterNoise * rng.gauss());
  attrs.durability = rating(TUNING.build.base + TUNING.durability.noise * rng.gauss());
  // Deking is made as his other skater attributes are; drawn last so none of the draws above moves.
  attrs.deking = rating(G.skaterAttrs + G.skaterNoise * rng.gauss());
  return { goalie, attrs, base };
}

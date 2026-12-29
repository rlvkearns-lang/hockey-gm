/**
 * A player's overall, 1 to 99: a weighted mean of his ratings, stretched about TUNING.overall.centre (`above` times the
 * distance above it, `below` times the distance below, so the bottom is not pulled down as far as the top is pushed up).
 *
 * Skaters: the weights of his position group (puck handling split 0.7 puck handling and 0.3 deking in every row) (forwards lean on playmaking, puck skill and finishing; defencemen on
 * playmaking, sense and defending; a centre adds faceoffs), plus his styles' attribute bias at styleWeight a bias point
 * where the bias is positive (a Grinder's overall leans on his compete, stamina and checking; a Shutdown man's on his
 * defending). He is rated in his better role: his primary style leading, or his secondary; a defenceman whose styles
 * include Offensive or Defensive Defenceman also roleShare of the way to that role's profile. Fighting and durability
 * count for nothing. Goalies: their save ratings, puck handling a little, with their own stretch (the best near 90).
 */
import { STYLES, styleOf, type PlayerDef, type SkaterAttrs, type GoalieAttrs, type Style } from '@hockey/engine';
import { TUNING } from './tuning';

type SW = Partial<Record<keyof SkaterAttrs, number>>;
/** Share of a weight row's puck handling that goes to deking (the rest stays on puck handling). */
const DEKING_SHARE = 0.3;
/** A weight row with its puck handling split: `puckHandling` becomes 0.7 w and `deking` 0.3 w. */
const splitDeking = (row: SW): SW => {
  const w = row.puckHandling;
  return w === undefined ? row : { ...row, puckHandling: (1 - DEKING_SHARE) * w, deking: DEKING_SHARE * w };
};
/** Each role's weight row with its puck handling split. */
const withDeking = (rows: Partial<Record<Style, SW>>): Partial<Record<Style, SW>> => Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, splitDeking(r)]));
const FORWARD: SW = splitDeking({
  wristAccuracy: 1.2, wristPower: 0.6, slapAccuracy: 0.2, slapPower: 0.1, passing: 2.2, vision: 2.2, iq: 0.5, poise: 0.2,
  speed: 0.6, acceleration: 0.3, agility: 0.3, balance: 0.2, strength: 0.3, fortitude: 0.2, compete: 0.2, stamina: 0.2,
  puckHandling: 3.2, handEye: 0.2, stickChecking: 0.2, bodyChecking: 0.1, shotBlocking: 0.1, faceoffs: 0.1, discipline: 0.1,
  defensivePositioning: 0.3,
});
const DEFENCE: SW = splitDeking({
  wristAccuracy: 0.2, wristPower: 0.2, slapAccuracy: 0.3, slapPower: 0.3, passing: 2, vision: 2, iq: 2, poise: 1.2,
  speed: 0.6, acceleration: 0.5, agility: 0.5, balance: 0.2, strength: 0.4, fortitude: 0.3, compete: 0.1, stamina: 0.6,
  puckHandling: 2, handEye: 0.2, stickChecking: 0.4, bodyChecking: 0.15, shotBlocking: 0.3, discipline: 0.3,
  defensivePositioning: 0.7,
});
/**
 * A defenceman's role profiles: one whose styles include the role is also rated `roleShare` of the way from his general
 * reading to its profile, and keeps the better (an elite puck-mover is elite though he blocks few shots; a shutdown man
 * though he scores little).
 */
const D_ROLES: Partial<Record<Style, SW>> = withDeking({
  'Offensive Defenceman': {
    passing: 2, vision: 2, iq: 2, poise: 1.2, puckHandling: 2, speed: 0.8, acceleration: 0.6, agility: 0.6, stamina: 0.6,
    fortitude: 0.3, wristAccuracy: 0.3, slapAccuracy: 0.3, slapPower: 0.3, wristPower: 0.2, defensivePositioning: 0.3,
    stickChecking: 0.2, discipline: 0.2,
  },
  'Defensive Defenceman': {
    defensivePositioning: 2, stickChecking: 1.2, shotBlocking: 1.2, bodyChecking: 0.8, strength: 0.8, compete: 0.8, iq: 1.2,
    passing: 0.6, vision: 0.4, poise: 0.6, puckHandling: 0.4, speed: 0.4, acceleration: 0.3, agility: 0.3, balance: 0.4,
    stamina: 0.6, discipline: 0.3, fortitude: 0.3,
  },
});

/**
 * A forward's scoring role profiles (Task 6 fix round 1): one whose styles include Sniper or Playmaker is also rated
 * `forwardRoleShare` of the way from his general reading to the profile, and keeps the better (a finisher or a set-up
 * man is rated on what he produces, not dragged down by the checking and skating the general weights also read).
 */
const F_ROLES: Partial<Record<Style, SW>> = withDeking({
  Sniper: {
    wristAccuracy: 2.5, wristPower: 1.5, slapAccuracy: 0.5, slapPower: 0.3, handEye: 1, poise: 1, iq: 1, puckHandling: 1.5,
    passing: 0.5, vision: 0.5, speed: 0.3, acceleration: 0.3,
  },
  Playmaker: {
    passing: 2.5, vision: 2.5, puckHandling: 2, iq: 1.5, poise: 0.7, wristAccuracy: 0.7, agility: 0.4, speed: 0.3, handEye: 0.3,
  },
});

export const GOALIE: Record<keyof GoalieAttrs, number> = { reflexes: 1, positioning: 1, reboundControl: 0.5, glove: 0.5, blocker: 0.5, lateral: 0.6, puckHandling: 0.2, poise: 0.4 };

const O = TUNING.overall;
const clampOverall = (x: number): number => Math.max(1, Math.min(99, Math.round(x)));

/**
 * The weights for skater `def` as style `lead` with `other` (position group, centre's faceoffs, the positive bias of
 * `lead` in full and of `other` at secondaryShare).
 */
export function overallWeights(def: PlayerDef, lead?: Style, other?: Style | null): SW {
  const isD = def.position === 'LD' || def.position === 'RD';
  const w: SW = { ...(isD ? DEFENCE : FORWARD) };
  if (def.position === 'C') w.faceoffs = 0.3;
  const style = styleOf(def);
  const primary = lead ?? style?.primary, secondary = lead ? other ?? null : style?.secondary ?? null;
  const add = (bias: Partial<SkaterAttrs>, share: number) => {
    for (const [k, b] of Object.entries(bias) as [keyof SkaterAttrs, number][]) if (b > 0 && w[k] !== undefined) w[k] = w[k]! + O.styleWeight * share * b;
  };
  if (primary) add(STYLES[primary].attrBias, 1);
  if (secondary) add(STYLES[secondary].attrBias, O.secondaryShare);
  return w;
}

// Monthly updates reuse the same position and style weights across the league.
// Cache only the model coefficients, never a player's ratings or score.
const weightRows = new Map<string, SW>();
function weightsFor(def: PlayerDef, lead?: Style, other?: Style | null): SW {
  const key = def.position + '|' + lead + '|' + other;
  let weights = weightRows.get(key);
  if (!weights) {
    weights = overallWeights(def, lead, other);
    weightRows.set(key, weights);
  }
  return weights;
}

const terms = new WeakMap<SW, [keyof SkaterAttrs, number][]>();
function weightedMean(def: PlayerDef, w: SW): number {
  let entries = terms.get(w);
  if (!entries) {
    entries = Object.entries(w) as [keyof SkaterAttrs, number][];
    terms.set(w, entries);
  }
  let s = 0, t = 0;
  for (const [k, x] of entries) { s += def.attrs[k] * x; t += x; }
  return s / t;
}

/**
 * `production`: his production on the scale of his group's readings (build.ts productionReadings), blended into a
 * skater's reading at TUNING.production.share of his group before the stretch. Without it, the reading alone.
 */
export function overall(def: PlayerDef, production?: number): number {
  return clampOverall(overallRaw(def, production));
}

/** `overall` before rounding and clamping (tuned scale). `overall(def, p) === clampOverall(overallRaw(def, p))`. */
export function overallRaw(def: PlayerDef, production?: number): number {
  if (def.position === 'G' && def.goalie) {
    let s = 0, t = 0;
    for (const [k, w] of Object.entries(GOALIE) as [keyof GoalieAttrs, number][]) { s += def.goalie[k] * w; t += w; }
    return stretch(s / t, O.goalieStretch);
  }
  const isD = def.position === 'LD' || def.position === 'RD';
  const best = reading(def);
  const share = production === undefined ? 0 : TUNING.production.share[isD ? 'D' : 'F'];
  return stretch(best + share * ((production ?? best) - best), isD ? O.defenceStretch : O.stretch);
}

/** A skater's reading before the stretch: the weighted mean of his ratings in his better role. */
export function reading(def: PlayerDef): number {
  // Rated in his better role: his primary style leading, or his secondary leading (an elite offensive defenceman read as
  // two-way first is still rated as the offensive defenceman he also is).
  const style = styleOf(def);
  const isD = def.position === 'LD' || def.position === 'RD';
  const general = weightedMean(def, weightsFor(def, style?.primary, style?.secondary));
  let best = general;
  if (style?.secondary) best = Math.max(best, weightedMean(def, weightsFor(def, style.secondary, style.primary)));
  for (const k of [style?.primary, style?.secondary]) {
    const role = k ? (isD ? D_ROLES[k] : F_ROLES[k]) : undefined;
    if (role) best = Math.max(best, general + (isD ? O.roleShare : O.forwardRoleShare) * (weightedMean(def, role) - general));
  }
  return best;
}

/** A weighted mean stretched about the centre: `above` times its distance above, `below` times its distance below. */
function stretch(x: number, k: { above: number; below: number }): number {
  return O.centre + (x >= O.centre ? k.above : k.below) * (x - O.centre);
}

/**
 * A player's overall, 1 to 99: a weighted mean of his ratings, stretched about TUNING.overall.centre so the overalls
 * spread about as the ratings do (a mean of many ratings is narrower than any one).
 *
 * Skaters: the weights of his position group (forwards, defencemen; a centre adds faceoffs), plus his styles' attribute
 * bias (his primary's, and secondaryShare of his secondary's) at styleWeight a bias point where the bias is positive: a
 * Sniper's overall leans on his shooting, a Shutdown Defenceman's on his defending. Fighting and durability count for
 * nothing. Goalies: their save ratings, puck handling a little, with their own stretch.
 */
import { STYLES, styleOf, type PlayerDef, type SkaterAttrs, type GoalieAttrs } from '@hockey/engine';
import { TUNING } from './tuning';

type SW = Partial<Record<keyof SkaterAttrs, number>>;
const FORWARD: SW = {
  wristAccuracy: 1.2, wristPower: 1, slapAccuracy: 0.2, slapPower: 0.2, passing: 1.4, vision: 1.3, iq: 2, poise: 0.8,
  speed: 0.6, acceleration: 0.4, agility: 0.4, balance: 0.2, strength: 0.3, fortitude: 0.2, compete: 0.2, stamina: 0.2,
  puckHandling: 1.5, handEye: 0.5, stickChecking: 0.2, bodyChecking: 0.1, shotBlocking: 0.1, faceoffs: 0.1, discipline: 0.1,
  defensivePositioning: 0.3,
};
const DEFENCE: SW = {
  wristAccuracy: 0.4, wristPower: 0.3, slapAccuracy: 0.6, slapPower: 0.6, passing: 1, vision: 0.8, iq: 1.2, poise: 0.8,
  speed: 0.5, acceleration: 0.4, agility: 0.5, balance: 0.4, strength: 0.7, fortitude: 0.3, compete: 0.6, stamina: 0.5,
  puckHandling: 0.7, handEye: 0.2, stickChecking: 0.9, bodyChecking: 0.5, shotBlocking: 0.8, discipline: 0.3,
  defensivePositioning: 1.4,
};
const GOALIE: Record<keyof GoalieAttrs, number> = { reflexes: 1, positioning: 1, reboundControl: 0.5, glove: 0.5, blocker: 0.5, lateral: 0.6, puckHandling: 0.2, poise: 0.4 };

const O = TUNING.overall;
const clampOverall = (x: number): number => Math.max(1, Math.min(99, Math.round(x)));

/** The weights for skater `def` (position group, centre's faceoffs, his styles' positive bias). */
export function overallWeights(def: PlayerDef): SW {
  const isD = def.position === 'LD' || def.position === 'RD';
  const w: SW = { ...(isD ? DEFENCE : FORWARD) };
  if (def.position === 'C') w.faceoffs = 0.3;
  const style = styleOf(def);
  if (style) {
    const add = (bias: Partial<SkaterAttrs>, share: number) => {
      for (const [k, b] of Object.entries(bias) as [keyof SkaterAttrs, number][]) if (b > 0 && w[k] !== undefined) w[k] = w[k]! + O.styleWeight * share * b;
    };
    add(STYLES[style.primary].attrBias, 1);
    if (style.secondary) add(STYLES[style.secondary].attrBias, O.secondaryShare);
  }
  return w;
}

export function overall(def: PlayerDef): number {
  if (def.position === 'G' && def.goalie) {
    let s = 0, t = 0;
    for (const [k, w] of Object.entries(GOALIE) as [keyof GoalieAttrs, number][]) { s += def.goalie[k] * w; t += w; }
    return clampOverall(O.centre + O.goalieStretch * (s / t - O.centre));
  }
  const w = overallWeights(def);
  let s = 0, t = 0;
  for (const [k, x] of Object.entries(w) as [keyof SkaterAttrs, number][]) { s += def.attrs[k] * x; t += x; }
  return clampOverall(O.centre + O.stretch * (s / t - O.centre));
}

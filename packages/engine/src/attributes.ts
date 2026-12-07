import { TUNING } from './tuning';
import type { ShotType } from './types';

/**
 * The skater ratings, 1 to 100 (28; deking, beating a man one-on-one, is the last: arrays in saves are indexed by this list) (attribute changes, Task 1: shooting is split into wrist and slap accuracy and power, read
 * by the kind of shot through accuracyFor / powerFor; handEye is meeting a moving puck with the stick; durability, high
 * is good, is read by nothing yet: there are no injuries).
 */
export const SKATER_ATTRS = [
  'wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower',
  'passing', 'vision', 'iq', 'poise',
  'speed', 'acceleration', 'agility', 'balance', 'strength', 'fortitude',
  'compete', 'stamina', 'puckHandling', 'handEye', 'stickChecking', 'bodyChecking', 'aggression',
  'shotBlocking', 'faceoffs', 'discipline', 'defensivePositioning', 'fighting', 'durability', 'deking',
] as const;
export type SkaterAttrs = Record<(typeof SKATER_ATTRS)[number], number>;

/** Whether a shot of `type` reads the slap ratings (a slapshot or a one-timer); every other kind reads the wrist ratings. */
const slapKind = (type: ShotType): boolean => type === 'slap' || type === 'oneTimer';
/** His accuracy for a shot of `type`: slapAccuracy for a slapshot or one-timer, else wristAccuracy (wrist, backhand, wraparound). */
export function accuracyFor(attrs: SkaterAttrs, type: ShotType): number {
  return slapKind(type) ? attrs.slapAccuracy : attrs.wristAccuracy;
}
/** His power for a shot of `type`: slapPower for a slapshot or one-timer, else wristPower (wrist, backhand, wraparound). */
export function powerFor(attrs: SkaterAttrs, type: ShotType): number {
  return slapKind(type) ? attrs.slapPower : attrs.wristPower;
}

/**
 * A hand-eye factor on a penalty or a spread (attribute changes, Task 2): 1 + perPoint * (TUNING.handEye.neutral - rating),
 * 1 at 70, above 1 for a poor rating.
 */
export function handEyeFactor(rating: number, perPoint: number): number {
  return 1 + perPoint * (TUNING.handEye.neutral - rating);
}
/** Its mirror for a chance: 1 + perPoint * (rating - TUNING.handEye.neutral), above 1 for a good rating. */
export function handEyeChance(rating: number, perPoint: number): number {
  return 1 + perPoint * (rating - TUNING.handEye.neutral);
}

export const GOALIE_ATTRS = [
  'reflexes', 'positioning', 'reboundControl', 'glove', 'blocker', 'lateral', 'puckHandling', 'poise',
] as const;
export type GoalieAttrs = Record<(typeof GOALIE_ATTRS)[number], number>;

/** Weighted mean of the named attributes; weights need not sum to 1. */
export function composite(attrs: SkaterAttrs, weights: Partial<Record<keyof SkaterAttrs, number>>): number {
  let sum = 0;
  let total = 0;
  for (const k of SKATER_ATTRS) {
    const w = weights[k];
    if (w === undefined) continue;
    sum += attrs[k] * w;
    total += w;
  }
  return total === 0 ? 0 : sum / total;
}

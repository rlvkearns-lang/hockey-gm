/**
 * The engine's rules (badges: "slapPower at least 88"; styles: how far each rating sits from his own mean, over a span of
 * 40 points) are written in points of the scale the model was tuned on. The shown scale is that scale moved by the sim's
 * RATING_MAP (Task 12: new = 99 - 0.7 * (99 - old)), so a rule is read on the tuned scale: the same men earn the same
 * badges and read as the same styles as before the scale was raised, and the games do not change. (The engine is not
 * touched; a rating enters the build and the league file on the shown scale only.)
 */
import { earnedBadges } from '@hockey/engine/src/badges';
import type { Badge, PlayerDef } from '@hockey/engine';
import { unmapLevel } from '@hockey/sim';

const back = <T extends Record<string, number>>(r: T, lift: number): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, unmapLevel(v + lift)])) as T;

/** `def` with every skater and goalie rating on the tuned scale (habits, build and everything else as they are). */
export function onTunedScale<T extends PlayerDef>(def: T, lift = 0): T {
  return { ...def, attrs: back(def.attrs, lift), goalie: def.goalie === null || def.goalie === undefined ? def.goalie : back(def.goalie, lift) };
}

/**
 * The badges his ratings earn, by the engine's rules on the tuned scale. A rule is a threshold ("at least 88"): a man whose
 * unrounded rating reaches it on the shown scale (89.2 for an 85) has a whole rating of round(that), so a whole rating r
 * earns it when r is at least round(threshold) (read as r + 0.5 on the tuned scale), not when it is at least the threshold
 * itself, which would take the badge from the men who round down (an eighth of all badges).
 */
export const badgesOf = (def: PlayerDef): Badge[] => earnedBadges(onTunedScale(def, 0.5));

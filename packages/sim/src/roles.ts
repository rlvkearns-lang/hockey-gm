/**
 * Role values (Task 6 fix round 1): what a coach ranks men by, as weighted means of ratings (TUNING.roles; no real
 * stats, no names). The coaches share them: the sim's special-teams coach (units.ts), the league's coach (packages/league
 * coach.ts) and the data build's calibration line-up (packages/data season.ts).
 *
 * - `evenValue`: forward lines and defence pairs. Offence (puck skill, sense, playmaking, finishing for a forward; sense
 *   and the outlet pass for a defenceman), defence (positioning; a defenceman's stick and mobility) and stamina (the
 *   man who can carry the minutes), weighted so the lines' order follows the NHL's ice time.
 * - `ppValue`: the power-play units: offence only (a forward's hands, vision and shot; a defenceman's vision and his
 *   point shot).
 * - The kill keeps its defensive composite (TUNING.units.penaltyKill, units.ts).
 *
 * The weights were fitted on the 2025-26 NHL's deployment: each club's dressed men ordered by the value into lines and
 * units, against their real even-strength and power-play ice time (Task 6 fix round 1 report).
 */
import type { PlayerDef } from '@hockey/engine';
import { TUNING, tuned } from './tuning';

const isD = (p: PlayerDef) => p.position === 'LD' || p.position === 'RD';

function weighted(p: PlayerDef, w: Record<string, number>): number {
  const a = p.attrs as Record<string, number>;
  let s = 0, t = 0;
  for (const k in w) { s += (a[k] === undefined ? TUNING.neutral : tuned(a[k]!)) * w[k]!; t += w[k]!; }
  return s / t;
}

/** His even-strength value (rating points): where he plays in the lines and pairs. */
export const evenValue = (p: PlayerDef): number => weighted(p, isD(p) ? TUNING.roles.even.defence : TUNING.roles.even.forward);

/** His power-play value (rating points): who goes on the power-play units. */
export const ppValue = (p: PlayerDef): number => weighted(p, isD(p) ? TUNING.roles.powerPlay.defence : TUNING.roles.powerPlay.forward);

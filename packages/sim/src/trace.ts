/**
 * A test-only trace of the game loop: when `trace.hook` is set, game.ts calls it after every stretch with who was on
 * the ice for each side, the seconds played, whether each goalie was out, the goal that ended the stretch (if any) and
 * the calls of the whistle that did (if any).
 * Not exported from the package index; with no hook set the game pays one null check a stretch.
 */
import type { GoalSummary, PenaltySummary, Strength } from './types';

export type TraceStretch = {
  period: number;
  start: number;
  played: number;
  /** Skater ids on the ice (extra attacker included). */
  home: string[];
  away: string[];
  homePulled: boolean;
  awayPulled: boolean;
  homeStrength: Strength;
  awayStrength: Strength;
  /** Running totals including any penalty shot taken at the whistle. */
  homeAttempts: number;
  awayAttempts: number;
  goal: GoalSummary | null;
  /** The calls of the whistle that ended this stretch (none when a goal or the clock did). */
  penalties: PenaltySummary[];
};

export const trace: { hook: ((s: TraceStretch) => void) | null } = { hook: null };

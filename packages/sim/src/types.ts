/**
 * The stats sim's public types: what goes in (SimSetup) and what comes out (SimResult). The league layer only ever sees
 * these and `GameSimulator`, so another simulator (the detailed engine behind an adapter) can stand in for this one.
 */
import type { Side, TeamDef } from '@hockey/engine';

export type Strength = 'even' | 'powerPlay' | 'shortHanded';

/**
 * A club as the stats sim takes it: the engine's TeamDef, plus special-teams units (read from Task 2 on) and the
 * players the coach has scratched (not dressed).
 */
export type SimTeam = TeamDef & {
  units?: { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] };
  scratches?: string[];
};

export type SimSetup = { home: SimTeam; away: SimTeam; seed: number; kind: 'regular' | 'playoff' };

export type SimSkaterLine = {
  id: string; side: Side;
  goals: number; assists: number; shots: number; attempts: number;
  hits: number; blocks: number; giveaways: number; takeaways: number;
  faceoffsWon: number; faceoffsLost: number; plusMinus: number; pim: number;
  ppGoals: number; ppAssists: number; shGoals: number; shAssists: number; gwg: number;
  /** Seconds on the ice, all strengths; toiPp and toiSh the seconds of them on the power play and short-handed. */
  toi: number; toiPp: number; toiSh: number;
  soAttempts: number; soGoals: number;
};

export type SimGoalieLine = {
  id: string; side: Side;
  shotsAgainst: number; saves: number; goalsAgainst: number;
  /** Seconds in net. */
  toi: number;
  decision: 'W' | 'L' | 'OTL' | null;
  shutout: boolean;
};

export type SimTeamLine = {
  goals: number; shots: number; attempts: number; hits: number; blocks: number;
  giveaways: number; takeaways: number; faceoffsWon: number; pim: number;
  ppOpportunities: number; ppGoals: number; shGoals: number; enGoals: number;
};

/** One goal: `clock` is seconds elapsed in the period. */
export type GoalSummary = {
  period: number; clock: number; side: Side; scorer: string; assists: string[];
  strength: Strength; emptyNet: boolean;
  kind: 'wrist' | 'slap' | 'oneTimer' | 'tip' | 'rebound' | 'backhand';
};

/**
 * One penalty. `coincidental`: one of a pair of minors called on a man of each side at the same moment at full strength,
 * served without a power play (present only when true).
 */
export type PenaltySummary = { period: number; clock: number; side: Side; player: string; call: string; minutes: 2 | 4; coincidental?: true };

export type SimResult = {
  score: Record<Side, number>;
  winner: Side;
  decidedIn: 'regulation' | 'overtime' | 'shootout';
  periods: number;
  team: Record<Side, SimTeamLine>;
  skaters: SimSkaterLine[];
  goalies: SimGoalieLine[];
  goals: GoalSummary[];
  penalties: PenaltySummary[];
  shootout: { side: Side; shooter: string; goal: boolean }[];
  /** Player ids, first star first. */
  stars: string[];
  seed: number;
};

export type GameSimulator = (setup: SimSetup) => SimResult;

export type ShotKind = GoalSummary['kind'];

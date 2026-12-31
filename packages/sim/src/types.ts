/**
 * The stats sim's public types: what goes in (SimSetup) and what comes out (SimResult). The league layer only ever sees
 * these and `GameSimulator`, so another simulator (the detailed engine behind an adapter) can stand in for this one.
 */
import type { Side, TeamDef } from '@hockey/engine';
import type { KINDS } from './ratings';

// Event evidence for medical assessment. No medical RNG in the scoring stream.
export type ContactPlay = {
  kind: 'save' | 'hit' | 'block'; side: Side; id: string; other: string;
  period: number; elapsed: number; shot?: ShotKind;
};

export type Strength = 'even' | 'powerPlay' | 'shortHanded';

/** The blocking side's lead at the attempt, with elapsed seconds measured from the start of this period. */
export type BlockPlay = {
  side: Side; blocker: string; shooter: string; kind: typeof KINDS[number];
  period: number; elapsed: number; margin: number;
};

/**
 * A club as the stats sim takes it: the engine's TeamDef, plus special-teams units (read from Task 2 on) and the
 * players the coach has scratched (not dressed).
 */
export type SimTeam = TeamDef & {
  units?: { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] };
  scratches?: string[];
};

/**
 * `heat`: how much hotter than usual the game starts (rivals, a playoff series): 0 or absent for none; the game starts at
 * 1 + heat (TUNING.heat), and heat makes scrums and fights likelier.
 */
export type SimSetup = {
  home: SimTeam; away: SimTeam; seed: number; kind: 'regular' | 'playoff'; heat?: number;
  /** Keep five-on-five results for this side's forward lines and defence pairs. */
  trackUnits?: Side;
  /** Keep the in-depth lines too (depth.ts). The game is the same with or without them. */
  depth?: true;
  /** Observe credited hits, blocks and saves. */
  onContact?: (play: ContactPlay) => void;
  /** Contact observers may queue a skater. Confirm departure only when play continues. */
  withdrawals?: { pending: Set<string>; onExit: (id: string, period: number, elapsed: number) => void };
  /** A goalie injury only becomes a departure once a dressed backup enters. */
  relief?: { pending: Set<string>; onChange: (id: string, replacement: string, period: number, elapsed: number) => void };
  /** Observe credited blocks without keeping a play log in the box score. */
  onBlock?: (play: BlockPlay) => void;
};

/** The skaters who actually played together, their ids sorted within a line or pair. */
export type SimUnit = {
  ids: string[]; seconds: number;
  attemptsFor: number; attemptsAgainst: number;
  goalsFor: number; goalsAgainst: number;
};

export type SimSkaterLine = {
  id: string; side: Side;
  goals: number; assists: number; shots: number; attempts: number;
  hits: number; blocks: number; giveaways: number; takeaways: number;
  faceoffsWon: number; faceoffsLost: number; plusMinus: number; pim: number;
  /** Fighting majors (a skater's fights). */
  fights: number;
  ppGoals: number; ppAssists: number; shGoals: number; shAssists: number; gwg: number;
  /** Seconds on the ice, all strengths; toiPp and toiSh the seconds of them on the power play and short-handed. */
  toi: number; toiPp: number; toiSh: number;
  soAttempts: number; soGoals: number;
};

/** Five-on-five play with a team (or a man) on the ice: seconds, then for and against. c: shot attempts, f: attempts not blocked, s: shots on goal, g: goals, x: expected goals in thousandths. */
export type SimFive = { toi: number; cf: number; ca: number; ff: number; fa: number; sf: number; sa: number; gf: number; ga: number; xf: number; xa: number };
/** A skater's in-depth line of a game (depth.ts). Lists are by kind of shot, in KINDS order. */
export type SimDepthSkater = {
  id: string; side: Side;
  /** First assists, all strengths. */
  a1: number;
  /** Expected goals of his own shots, in thousandths. */
  xg: number;
  /** His attempts that missed the net, and that were blocked. */
  missed: number; stopped: number;
  /** Penalties taken (no fights or misconducts). */
  taken: number;
  /** Five-on-five goals, first assists and second assists. */
  g5: number; a15: number; a25: number;
  toi5: number; cf: number; ca: number; ff: number; fa: number; sf: number; sa: number; gf: number; ga: number; xf: number; xa: number;
  /** Goals for with him on the power play; goals against with him killing a penalty. */
  ppGf: number; pkGa: number;
  kindS: number[]; kindG: number[];
};
/** A goalie's: expected goals against (thousandths), shots and goals against at even strength, with his team killing a penalty and on its own power play, and by kind of shot. */
export type SimDepthGoalie = {
  id: string; side: Side; xga: number;
  evSa: number; evGa: number; pkSa: number; pkGa: number; shSa: number; shGa: number;
  kindSa: number[]; kindGa: number[];
};

export type SimGoalieLine = {
  /** Absence means a start, including in older boxes. */
  relief?: true;
  id: string; side: Side;
  shotsAgainst: number; saves: number; goalsAgainst: number;
  /** Seconds in net. */
  toi: number;
  decision: 'W' | 'L' | 'OTL' | null;
  shutout: boolean;
  /** Penalty minutes (a goalie's own calls). */
  pim: number;
};

export type SimTeamLine = {
  goals: number; shots: number; attempts: number; hits: number; blocks: number;
  giveaways: number; takeaways: number; faceoffsWon: number; pim: number;
  /** Penalty minutes of bench minors (in `pim`, in no player's). */
  benchPim: number;
  ppOpportunities: number; ppGoals: number; shGoals: number; enGoals: number;
};

/** One goal: `clock` is seconds elapsed in the period. */
export type GoalSummary = {
  period: number; clock: number; side: Side; scorer: string; assists: string[];
  strength: Strength; emptyNet: boolean;
  kind: 'wrist' | 'slap' | 'oneTimer' | 'tip' | 'rebound' | 'backhand';
  /** Scored on a penalty shot (present only when true). */
  penaltyShot?: true;
};

export type PenaltyKind = 'minor' | 'double' | 'bench' | 'major' | 'fight' | 'misconduct' | 'game' | 'match' | 'shot';

/**
 * One penalty (`call` as the NHL words it; `minutes` as it books them: 2, 4, 5, 10, or 0 for a penalty shot). `player`
 * is '' for a bench penalty. `kind` is absent in a box score from before majors and the like (read it as a minor).
 * `servedBy`: the man who sits it when that is not the offender (the bench, a goalie, an ejected man). `ejected`: the
 * man is out of the game. `answer`: a fight that answered a hit. `coincidental`: one of a pair of minors called on a man
 * of each side at the same moment at full strength, served without a power play (present only when true).
 */
export type PenaltySummary = {
  period: number; clock: number; side: Side; player: string; call: string; minutes: number;
  kind?: PenaltyKind; servedBy?: string; ejected?: true; answer?: true; coincidental?: true;
};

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
  units?: SimUnit[];
  /** With SimSetup.depth: one line a man (by id), and each team's five-on-five play. */
  deep?: SimDepthSkater[]; deepGoalies?: SimDepthGoalie[]; five?: Record<Side, SimFive>;
};

export type GameSimulator = (setup: SimSetup) => SimResult;

export type ShotKind = GoalSummary['kind'];

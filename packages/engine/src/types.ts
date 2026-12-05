import type { Vec2 } from './vec';
import type { Puck } from './puck';
import type { GoalieAttrs, SkaterAttrs } from './attributes';

/**
 * A player's position, and the slot a skater fills on the ice. `X` is the extra attacker's slot (a sixth skater with the
 * goalie on the bench, penalties round): a slot only, never a player's position (validate.ts rejects it).
 */
export type Position = 'C' | 'LW' | 'RW' | 'LD' | 'RD' | 'G' | 'X';
export type Side = 'home' | 'away';

/** Each value 0 to 1. */
export type Tendencies = {
  shoot: number;
  pass: number;
  carry: number;
  dump: number;
  hit: number;
  forecheck: number;
  netFront: number;
  joinRush: number;
  /** Getting in front of shots (Task 12, styles.ts). Default 0.5. */
  block?: number;
};

/** A forward's style (Task 12, styles.ts). */
export type ForwardStyle = 'Sniper' | 'Playmaker' | 'Power Forward' | 'Two-Way Forward' | 'Shutdown Forward' | 'Speedster' | 'Grinder' | 'Enforcer';
/** A defenceman's style. */
export type DefenceStyle = 'Offensive Defenceman' | 'Defensive Defenceman' | 'Two-Way Defenceman';
/** How a skater plays: his primary style, and an optional secondary one of the same group (styles.ts). */
export type Style = ForwardStyle | DefenceStyle;
/**
 * A trait a player has earned by being clearly good at one thing (Task 12, badges.ts): each has one small effect in play.
 * Rebound Control and Glove Hand are goalies' badges.
 */
export type Badge =
  | 'Heavy Slapshot' | 'One-Timer' | 'Quick Release' | 'Net-Front Finisher' | 'Burner' | 'Elusive' | 'Tireless'
  | "Playmaker's Vision" | 'Stickhandler' | 'Breakout Passer' | 'Shot Blocker' | 'Stick Checker' | 'Big Hitter' | 'Shutdown'
  | 'Board Battler' | 'Net-Front Presence' | 'Faceoff Specialist' | 'Tip' | 'Rebound Control' | 'Glove Hand';

export type PlayerDef = {
  id: string;
  name: string;
  number: number;
  position: Position;
  /** The side his stick blade is on: 'L' his left (facing + PI/2). */
  shoots: 'L' | 'R';
  /** A goalie's catching hand (his glove), 'L' when absent. Ignored for skaters. */
  catches?: 'L' | 'R';
  heightCm: number;
  weightKg: number;
  /** A PLAYER_TYPES key (for a generated player, his primary style's: styles.ts STYLES[..].typeKey). */
  type: string;
  /** Kept for old setups; null for generated players (badges replace it). */
  subType: string | null;
  /** His style, when set by hand (the override); when absent it is worked out from his attributes and habits (styles.ts styleOf). */
  style?: { primary: Style; secondary: Style | null };
  /** Badges he has earned (badges.ts). Default none. */
  badges?: Badge[];
  attrs: SkaterAttrs;
  goalie: GoalieAttrs | null;
  tendencies: Tendencies;
  /**
   * -1..1, default 0. Not yet fully effective: it moves his contest ratings only (up to 4 rating points in hits, poke
   * checks, battles, races and faceoffs), not his shooting, passing, skating, decisions or (for a goalie) saves.
   */
  form: number;
  /** -1..1, default 0. Like `form`, it moves his contest ratings only (up to 4 rating points). */
  morale: number;
  /** 0..1, default 0. Not read yet: every skater starts a game with full energy (validated, kept for stage 2). */
  fatigue: number;
};

export type Lines = {
  /** Lines in LW, C, RW order. */
  forwards: [string, string, string][];
  /** Pairs in LD, RD order. */
  defence: [string, string][];
  goalie: string;
  /**
   * Special-teams units (penalties round, Task 2), each optional: when absent the coach picks them (units.ts unitsFor).
   * Power-play units of five, penalty-kill units of four, overtime trios of three; every man a dressed skater (on a
   * forward line or a defence pair), nobody twice in a unit.
   */
  powerPlay?: string[][];
  penaltyKill?: string[][];
  overtime?: string[][];
};

/** The calls of the penalties round (minors; a high stick may be a double minor). */
export type PenaltyCall =
  | 'tripping' | 'hooking' | 'slashing' | 'highSticking' | 'holding' | 'interference' | 'roughing' | 'boarding'
  | 'crossChecking' | 'delayOfGame';

/**
 * A man in the penalty box (strength.ts): his call and minutes, and when his time runs on the live game clock (seconds
 * since the opening faceoff, stopped with the whistle). `startsAt` and `endsAt` are null while it waits behind two others.
 */
export type BoxEntry = { skaterId: string; call: PenaltyCall; minutes: 2 | 4; startsAt: number | null; endsAt: number | null };

/**
 * The action a penalty came out of (penalties round, Task 4; penalties.ts): a poke check that missed (`pokeBeaten`) or
 * reached from behind (`pokeBehind`); a stick lift (hung on the board battle's dig: `stickLift`); a hit near the boards on a
 * man facing them (`hitBoards`), on a man who had not had the puck inside the release window (`hitLate`), or landed high
 * (`hitHigh`); a pin in a board battle (`pin`); a net-front round (`netFront`).
 */
export type PenaltySource = 'pokeBeaten' | 'pokeBehind' | 'stickLift' | 'hitBoards' | 'hitLate' | 'hitHigh' | 'pin' | 'netFront';

/**
 * A foul the referee has seen and not yet called (penalties.ts tryFoul records it; referee.ts callFoul calls it): the
 * offender of `side`, the man fouled (null: a delay of game), the call, its minutes, the action it came from and where.
 */
export type Foul = {
  side: Side; offender: string; victim: string | null; call: PenaltyCall; minutes: 2 | 4; source: PenaltySource | 'delayOfGame'; pos: Vec2;
};

/**
 * A team's tactics (Task 11, tactics.ts). They shade the carrier's option values and the jobs; they never decide a play.
 * The four optional fields default as noted (tactics.ts resolveTactics); with the defaults the carrier values his options
 * as before tactics existed, but three job rules are new for every team (pinching, collapse holding the front of the
 * net, the post held for the whole wait: TUNING.tactics). Per team only for now: per line and per game situation is a later step.
 */
export type Tactics = {
  forecheck: 'passive' | 'balanced' | 'aggressive';
  shiftSeconds: { forwards: number; defence: number };
  /** How the team gets into the offensive zone. Default 'mixed'. */
  zoneEntry?: 'carry' | 'dump' | 'mixed';
  /** What it does once there: cycle low, shoot from the point, or attack off the rush. Default 'cycle'. */
  offence?: 'cycle' | 'pointShots' | 'rush';
  /** In its own zone: collapse to the net or pressure the puck. Default 'collapse'. */
  defence?: 'collapse' | 'pressure';
  /** How readily its point men go down the wall for a loose or contested puck. Default 'sometimes'. */
  pinch?: 'often' | 'sometimes' | 'rarely';
};

export type TeamDef = {
  id: string;
  name: string;
  abbr: string;
  players: PlayerDef[];
  lines: Lines;
  tactics: Tactics;
};

export type GameSetup = {
  home: TeamDef;
  away: TeamDef;
  seed: number;
  chemistry: { a: string; b: string; value: number }[];
};

/** See SkaterState.mode. */
export type SkatingMode = 'forward' | 'backward' | 'crossover';
/** How a skater slows when he is going faster than he wants: glide on (`coast`), light braking (`ease`) or a hard stop (`stop`). */
export type SlowMode = 'coast' | 'ease' | 'stop';

/** Every job a skater can hold. No two skaters of a team hold the same one, except the utility jobs change, lineUp, tagUp, contest, down. */
export type Job =
  | 'carrier'
  | 'lowSupport' | 'netFront' | 'highForward' | 'pointStrong' | 'pointWeak' | 'office'          // with the puck, offensive zone
  | 'driveWide' | 'driveMiddle' | 'trailer' | 'dJoin' | 'dHold' | 'dHoldWeak'                    // with the puck, rush
  | 'outlet' | 'centreLow' | 'stretch' | 'dPartner'                                              // with the puck, breakout
  | 'f1' | 'f2' | 'f3' | 'dLineStrong' | 'dLineWeak'                                             // without it, their zone
  | 'backcheckA' | 'backcheckB' | 'dGapStrong' | 'dGapWeak'                                      // without it, neutral zone
  | 'dCorner' | 'dNet' | 'dzCentre' | 'wingStrong' | 'wingWeak'                                  // without it, own zone
  | 'chase' | 'receive' | 'battleSupport'                                                        // the puck is loose or on its way
  | 'change' | 'lineUp' | 'tagUp' | 'contest' | 'down';                                          // utility
/** How hard he skates: the share of his top speed he wants (TUNING.effort). */
export type Effort = 'glide' | 'skate' | 'sprint';
/**
 * Why a target was last issued. `review` is the routine one (minimum hold passed and the spot moved enough); the rest
 * are triggers. `newJob`: team play gave him another job (a job changes inside the hold only on another trigger, or
 * when the job he holds is gone from his team's list).
 */
export type ReplanReason = 'start' | 'possession' | 'passToMe' | 'loosePuckMine' | 'phase' | 'whistle' | 'contestEnd' | 'gotUp' | 'steppedOn' | 'offside' | 'newJob' | 'review';
/** What a skater has committed to (commit.ts). `state.plans[i]` belongs to `state.skaters[i]`. */
export type SkaterPlan = {
  job: Job; jobTick: number;
  /** When his target was last issued and why; the side that had possession then. */
  targetTick: number; reason: ReplanReason; possession: Side | null;
  /** `spot`: a held place on the ice; `puck` / `man`: he tracks it every tick (`markId` for a man). */
  follow: 'spot' | 'puck' | 'man'; markId: string | null;
  /** How hard he skates, how he slows when going faster than that, and whether he skates through his target. */
  effort: Effort; slow: SlowMode; through: boolean;
};
/** Where a carrier carries the puck (options.ts): at the net, wide down the boards, through the middle, to the office behind the net, round the net on a wraparound, or holding behind it. */
export type CarryLane = 'net' | 'wide' | 'middle' | 'office' | 'wrap' | 'hold';
/** What the carrier has committed to (the brain looks for a decision point every BRAIN_INTERVAL_TICKS; the committed option gets TUNING.value.stick). */
export type CarrierPlan = {
  id: string; kind: 'carry' | 'pass' | 'shoot' | 'dump' | 'protect' | 'rim' | 'clear' | 'hardClear'; lane: CarryLane | null; toId: string | null; to: Vec2 | null; tick: number;
  /** Drawn when he gets the puck: keys the part of his error in judging each option that stays with him while he has it (builder's addition). */
  seed?: number;
  /**
   * The situation he chose in (brain.ts: 'break', 'odd', 'behind', 'low' or 'normal', then the zone, e.g. 'normal:O'):
   * a change of it is a decision point (Task 7, Task 6 review; Task 8 fix round 2).
   */
  read?: string;
  /** Task 8 fix round 2: he holds this plan until this tick unless an event makes a decision point (brain.ts). */
  until?: number;
  /** No longer written (Task 13b: dead since pressure got its own trigger, Task 8b review Minor 2); kept so old snapshots still type. */
  pressed?: boolean;
  /**
   * Task 8b: what made his last decision (brain.ts): 'gain' (he got the puck), 'read' (his situation changed), 'hold'
   * (his plan's minimum hold ran out), 'pressure' (a checker arrived), 'arrive' (his carry's target reached) or 'better'
   * (an option clearly better than his plan, or his plan gone from his list).
   */
  why?: 'gain' | 'read' | 'hold' | 'pressure' | 'arrive' | 'better';
  /**
   * Task 8b: the checker on him (an opponent who came within TUNING.brain.decide.pressIn m and has not gone beyond
   * pressOut m since), or null. Pressure arriving is a decision point once: not again while this man stays on him, and
   * not before tick `pressUntil` (the trigger's cooldown).
   */
  checker?: string | null;
  pressUntil?: number;
  /** Close-out: the last TUNING.brain.decide.betterEvery window (counted from `tick`) in which he weighed his plan against the rest inside its hold. */
  looked?: number;
};
/** A team's committed phase (commit.ts): it follows the raw phase only once that has differed for TUNING.commit.phaseDelay (`pending` since `pendingTick`). */
export type TeamPhaseState = { phase: TeamPhase; sinceTick: number; pending: TeamPhase | null; pendingTick: number };

export type SkaterState = {
  id: string;
  side: Side;
  slot: Position | null;
  pos: Vec2;
  vel: Vec2;
  /** Radians; direction the body points. */
  facing: number;
  /** Where he is trying to go. */
  target: Vec2;
  /** When set, he keeps his body pointed at this spot (skating backward if need be). */
  faceTarget: Vec2 | null;
  /**
   * How he is skating: `forward` (facing his travel), `backward` (squared up to faceTarget, travelling more than 120
   * degrees off his facing) or `crossover` (squared up, travelling sideways or at an angle). Squared up means he keeps
   * his body to faceTarget; he squares up once his travel is more than 65 degrees off it and stops below 45.
   */
  mode: SkatingMode;
  /** 0..1 share of his top speed he wants now (his effort; see commit.ts speedFor), not a cap by job. */
  speedCap: number;
  energy: number;
  onIce: boolean;
  leaving: boolean;
  /** Seconds left knocked down; above 0 means no control. Decremented by the caller. */
  downT: number;
  contestId: number | null;
  /** Game clock seconds (counted from the opening faceoff) when he last stepped on the ice. */
  shiftStart: number;
  /** Live ticks he has spent on the ice (time on ice is toiTicks * DT seconds). */
  toiTicks: number;
};

export type Phase = 'faceoffSetup' | 'live' | 'stopped' | 'intermission' | 'final';

export type GoaliePose = 'stance' | 'butterfly' | 'glove' | 'blocker' | 'pad' | 'cover';

/** `vel` is his movement this tick (m/s); `pose` shows a save (or a cover) for `poseT` more seconds, then `stance`. */
export type GoalieState = {
  id: string; pos: Vec2; vel: Vec2; facing: number; pose: GoaliePose; poseT: number;
  /** The tick his pose last changed. */
  poseSince?: number;
  /**
   * Penalties round, Task 3: he is playing goal. False from the moment he is pulled (strength.ts pullGoalie) until he is
   * back (the extra man off after returnGoalie): he is on his way to his bench door or at it, and takes no part in
   * saves, covers, body contact or lanes (util.ts goalieOf answers null). He stays in `state.goalies` all the while.
   */
  inNet: boolean;
};

/** What his legs are doing this tick (skating.ts): for a viewer's gait. */
export type LegState = 'push' | 'glide' | 'brake' | 'stumble' | 'down';
/** A skater's body between and in contacts. `state.bodies[i]` belongs to `state.skaters[i]`. */
export type BodyState = {
  /** Balance reserve: 1 set and square, 0 falling (it can go to TUNING.body.balFloor while he is down). */
  bal: number;
  /** Turning he did not choose (rad/s, + counter-clockwise). */
  spin: number;
  /** Breath, 0 to 1. */
  wind: number;
  /** The last knock: the velocity change his last contact gave him (m/s), fading. */
  jolt: Vec2;
  /** His hold on the puck while he carries it, 0 to 1; 1 when he picks it up. */
  grip: number;
  legs: LegState;
};
/** Where a contact landed on a man: weights in 0..1 from the angle between his facing and the direction to the other. */
export type Landing = { front: number; side: number; back: number; /** On the side his stick blade is on. */ stickSide: boolean };
/** What a contact did to one man, after the draw: velocity change (m/s), spin gained (rad/s), balance, wind and grip lost. */
export type ContactAmounts = { dvx: number; dvy: number; turn: number; bal: number; wind: number; grip: number };
/** A contact as an event carries it and a viewer draws it. `a` comes first in `state.skaters`; `n` is the unit vector from a to b. */
export type ContactRecord = {
  a: string; b: string;
  /** Who drove into whom (the man bringing TUNING.contact.driverShare of the closing speed or more), or null. */
  driver: string | null;
  /** A check's pair met: one of them was finishing a check on the other (state.checks), whoever drove (Task 8 fix round 1). */
  check: boolean;
  /** The man finishing that check (the hitter), or null: `check` is checker !== null. */
  checker: string | null;
  n: Vec2; point: Vec2;
  /** Closing speed along n (m/s), the impulse (kg m/s), and the distance from the point to the boards (m). */
  closing: number; impulse: number; boards: number;
  /** p - u: above 0 the draw favoured `a`. */
  margin: number;
  landA: Landing; landB: Landing; amountsA: ContactAmounts; amountsB: ContactAmounts;
  fellA: boolean; fellB: boolean;
  /** The carrier among them lost the puck at this contact's onset. */
  puckLoose: boolean;
};
/** A pair of bodies touching (contact.ts). `u` is its one draw, against `p`, a's chance to come off better. */
export type Contact = ContactRecord & { sinceTick: number; lastTick: number; u: number; p: number; /** This tick's net push along n (N), 0 while they part; above 0, a is driving b back. */ push: number;
  /** This tick's push of each man along the line into the other (N, 0 or more; Task 7 sustain): what each is under from the other (contactLoad). */
  pushA: number; pushB: number;
};
/** A hitter who has decided to finish a check on `targetId` (check.ts). */
export type Check = { hitterId: string; targetId: string; sinceTick: number };

/**
 * How a shot is taken (actions.ts executeShot): a wrist shot, a slapshot (from 11 m or more with time), a one-timer (off
 * a pass flagged oneTimer, at once), a backhand (the net on his backhand side), a wraparound (from the wrap at a post).
 */
export type ShotType = 'wrist' | 'slap' | 'oneTimer' | 'backhand' | 'wraparound';

/** What a save does with the puck (rebounds.ts): the goalie holds it, steers it to a corner, or leaves a rebound in front. */
export type SaveKind = 'held' | 'steered' | 'rebound';
/** Where the puck met the goalie: `side` metres from his centre toward his left (negative: his right), `height` metres above the ice. */
export type Crossing = { side: number; height: number };

/** A shot on its way, from its release until the puck reaches the net, misses, hits a post or is blocked. */
export type ShotInFlight = {
  shooterId: string;
  side: Side;
  /** Where it was released (after a tip: where it was tipped), and how far that was from the net centre (m). */
  from: Vec2;
  fromDist: number;
  /** The tick of the shooter's release (a tip keeps it). */
  tick: number;
  /** Defenders who have already had their one chance to block it. */
  blockTried: string[];
  shotType: ShotType;
  /** The attacker who tipped it in front (tips.ts; it is then his shot), or null. */
  tippedBy: string | null;
  /** Attackers who have already had their one chance to tip it. */
  tipTried: string[];
  /** Released within TUNING.rebound.windowSeconds of a save on that net (state.lastSave still set). */
  rebound: boolean;
  /** The goalie was screened when it reached him (set when he faces it). Task 14: his sight of it was blocked for half its flight or more (TUNING.goalie.screen.flag) by a skater of either team. */
  screened: boolean;
  /**
   * Task 13b: his sight of it on its way: the ticks he watched it and the ticks a skater's body (of either team since
   * Task 14: his own defenders screen him too; not the shooter or the tipper) was in his sight line to it (shots.ts
   * watchSight). Absent on a shot built without it (counted as unseen-blocked 0).
   */
  sight?: { ticks: number; blocked: number };
  /** The goalie has faced it at his plane and it beat him: it goes on into the net (goalie.ts faceShot). */
  faced: boolean;
  /** Where it met him, once faced (for its `goal` event). */
  cross?: Crossing;
  /**
   * It beat him at his plane on its way to within a post's or the bar's reach (no `shot` yet): in, its `shot` and `goal`
   * come at the line; off the post, it is a `post`.
   */
  beat?: boolean;
};

/** How hard a landed hit was (Task 9): a bump (a nudge), a stagger (he keeps his feet and loses a step) or a knockdown. */
export type HitDegree = 'bump' | 'stagger' | 'knockdown';

/** The kinds of staged contest (contests/*.ts). */
export type ContestKind = 'hit' | 'pokeCheck' | 'boardBattle' | 'netFront' | 'looseRace';

/** The stages of each kind, in the order they can come (see each contest's module for what happens in each). */
export type ContestStages = {
  hit: 'close' | 'impact' | 'recover';
  pokeCheck: 'reach' | 'resolve' | 'beaten';
  boardBattle: 'protect' | 'arrive' | 'pin' | 'dig' | 'resolve';
  netFront: 'jostle' | 'free' | 'tied';
  looseRace: 'race' | 'resolve';
};

/** Who plays which part in each kind of contest (skater ids; null while nobody has that part). */
export type ContestRoles = {
  hit: { hitter: string; target: string };
  pokeCheck: { checker: string; carrier: string };
  boardBattle: {
    /** The two men in it (participants 0 and 1). */
    a: string;
    b: string;
    /** The carrier while he shields a carried puck (`protect`). */
    carrier: string | null;
    /** A carrier who lost the puck into their feet (a win by the other man is a turnover). */
    stripped: string | null;
    /** The first man in (+6 for the rest of it). */
    first: string | null;
    /** The man held on the boards, and whoever won the last dig round. */
    pinned: string | null;
    digLast: string | null;
    /** Each side's supporting player (a's side, b's side). */
    supportA: string | null;
    supportB: string | null;
    /** The dig winner, once decided. */
    winner: string | null;
  };
  netFront: { attacker: string; defender: string };
  looseRace: { a: string; b: string };
};

/** Each kind's own working values. */
export type ContestData = {
  /** `p`: the hitter's chance once contact is made; `recover`: how long he regathers; `result` once decided. */
  hit: { p: number; recover: number; result: 'pending' | 'landed' | 'absorbed' | 'bounced' | 'missed'; /** How hard a landed hit was; null until then, or otherwise. */ degree: HitDegree | null };
  pokeCheck: { outcome: 'undecided' | 'take' | 'loose' | 'kept' | 'beaten' };
  boardBattle: {
    /** The puck is in their feet at `spot` (sliding there for `slide` more ticks): nobody may pick it up. */
    holdsPuck: boolean;
    slide: number;
    /** How long (s) the stripped carrier had had the puck when it went into their feet. */
    held: number;
    /** Whether the first man in is settled. */
    firstSet: boolean;
    /** Pin draws won by `a` less those won by `b`. */
    balance: number;
    /** stageT of the next pin or dig draw, and dig rounds so far. */
    nextAt: number;
    digRounds: number;
    /** The winner comes away with it clean (else it squirts loose). */
    clean: boolean;
    /**
     * Final-review fix 1: the battle is away from the boards (a carrier shielding the puck in open ice, battled by an
     * opponent in contact with or engaged with him). No wall: no `pin` stage (`arrive` goes straight to `dig`; nobody is
     * pinned), the last dig round's winner takes it when neither wins two in a row (no `trapped` whistle), and a winner
     * comes away from the loser rather than off the boards. Absent or false: an ordinary battle along the boards.
     */
    openIce?: boolean;
  };
  /** `inside` (Task 10): the man who had inside position in an engagement the battle took over (+TUNING.engage.insideEdge in its first round), else absent or null. */
  netFront: { rounds: number; outX: number; outY: number; inside?: string | null };
  looseRace: { outcome: 'undecided' | 'a' | 'b' | 'bounce'; gap: number };
};

/** How a contest ended (the `contestEnd` event); `abandoned`: a player in it left the ice; `whistle`: play stopped. */
export type ContestOutcome =
  | 'landed' | 'absorbed' | 'bounced' | 'missed' // hit
  | 'take' | 'loose' | 'kept' | 'beaten' | 'released' | 'outOfReach' // poke check (released: he let the puck go)
  | 'protected' | 'pinned' | 'stick' | 'support' | 'scramble' | 'trapped' | 'lostTouch' // board battle
  | 'attacker' | 'defender' | 'noRound' // net-front battle
  | 'won' | 'bounce' | 'off' // loose-puck race
  | 'abandoned' | 'whistle';

/**
 * A contest under way (see contests/core.ts), what a viewer animates from. `stage` and `stageT` (seconds into that
 * stage) are kept current every tick; `leader` is whoever is ahead (null while undecided); `participants` are the
 * skaters in it now (each has `contestId` = `id`); `roles` says who plays which part; `spot` is where it happens.
 * `freeIds` are the participants who keep their normal steering (team-play job, carrier decisions, may receive a pass)
 * while in it; the contest steers the rest. `data` is the kind's own working values.
 */
export type ContestStateOf<K extends ContestKind> = {
  id: number;
  kind: K;
  stage: ContestStages[K];
  stageT: number;
  participants: string[];
  leader: string | null;
  spot: Vec2;
  freeIds: string[];
  roles: ContestRoles[K];
  data: ContestData[K];
};

export type ContestState = { [K in ContestKind]: ContestStateOf<K> }[ContestKind];

/**
 * Two opponents battling for position (engagements.ts, Task 10). Lighter than a contest: nobody is steered; both are
 * slowed and limited. A viewer draws the lean and the shove from it.
 */
export type Engagement = {
  /** The pair; `a` comes first in `state.skaters`. */
  a: string;
  b: string;
  /** The tick it began. */
  sinceTick: number;
  /** boxOut: near a net, one keeping the other from it; tieUp: a defender on the man he covers; ride: one of them has the puck; lean: anything else. */
  kind: 'boxOut' | 'tieUp' | 'ride' | 'lean';
  /** Who has inside position (between the other man and the net or puck they both want); null while it is even. */
  inside: string | null;
  /** How tied up each is, 0 (free) to 1 (stick and body held). */
  tieA: number;
  tieB: number;
  /** Who won the last draw (null before the first), and the tick of the next. */
  lastWon: string | null;
  nextDrawTick: number;
};

/**
 * Plain JSON data only: a viewer reads it between steps, and it holds everything that decides the rest of the game, so
 * a snapshot of it resumes exactly (restoreGame).
 */
export type GameState = {
  tick: number;
  period: number;
  /** Seconds left in the period; runs only while live. */
  clock: number;
  phase: Phase;
  /** Seconds spent in the current phase. */
  phaseT: number;
  attackDir: { home: 1 | -1; away: 1 | -1 };
  puck: Puck;
  carrierId: string | null;
  lastTouch: { id: string; side: Side } | null;
  possession: Side | null;
  skaters: SkaterState[];
  goalies: { home: GoalieState; away: GoalieState };
  contests: ContestState[];
  score: { home: number; away: number };
  faceoffSpot: Vec2;
  onIce: { home: string[]; away: string[] };
  /** Players who just released the puck and may not pick it up before tick `untilTick`. */
  pickupBlock: { ids: string[]; untilTick: number } | null;
  /**
   * A pass on its way: its intended receiver skates onto it and may take it at any speed until tick `untilTick`.
   * `tried` lists the opponents who have had their one chance to intercept it; `clear`, the passer's checkers, who get no
   * try on its first tick or ticks (actions.ts checkersOf; Task 8 review). `aim` is where it was aimed (his blade
   * where he would be when it arrived); `bobbled` is set once it has come off his stick (he takes it at the next touch).
   * `cover` (0 to 1) is how well an opponent could get his stick into its lane when it was thrown (passing.ts PassPlan.cover;
   * 0 for a rim). `oneTimer`: a pass across the slot to a man in a scoring area (actions.ts executePass), which he may shoot
   * at once.
   */
  pendingPass: { fromId: string; toId: string; untilTick: number; tried: string[]; clear?: string[]; pressure: number; aim: Vec2; bobbled: boolean; cover: number; oneTimer: boolean } | null;
  /** The last one-timer pass taken: by whom and on which tick (Task 7; null when none, cleared at a whistle). */
  oneTimerTaken: { id: string; tick: number } | null;
  /**
   * A turnover that may still go in the box score (see turnovers.ts): `side`'s `playerId` won the puck off `otherId`
   * (a takeaway) or `otherId` gave it to him (a giveaway, credited to `otherId`) on `tick`; it counts once `side` has
   * kept the puck for TUNING.boxScore.keepSeconds.
   */
  turnoverWatch: {
    kind: 'takeaway' | 'giveaway'; side: Side; playerId: string; otherId: string; how: 'poke' | 'battle' | 'intercepted' | 'contact'; tick: number; pos: Vec2;
  } | null;
  /**
   * The last puck stripped in contact: if `by` is the next to carry it within TUNING.contact.stripSeconds it is watched
   * as his takeaway (turnovers.ts). Cleared at any pickup and at a whistle. `held`: the seconds `from` had carried it.
   */
  strip: { by: string; from: string; tick: number; held: number } | null;
  /** The last skater to let the puck go (pass, shot, dump) and the tick he did; a hit on him counts for a moment after. */
  lastRelease: { id: string; tick: number } | null;
  /**
   * A foul seen this tick and not yet called (penalties round, Task 4: penalties.ts tryFoul records it, referee.ts
   * callFoul calls it later in the same tick: play stops at once). At most one at a time; null otherwise.
   */
  foul: Foul | null;
  /** Skater `id` may not start a contest of `kind` before tick `untilTick` (expired entries are dropped). */
  contestCooldowns: { id: string; kind: string; untilTick: number }[];
  shotInFlight: ShotInFlight | null;
  /** Each team's jump on the night: rating points added to all its players' contest ratings (not faceoffs; drawn at the start). */
  teamJump: Record<Side, number>;
  /** Each goalie's night: added to his save chance's log-odds for the whole game (drawn at the start; a hot or cold night). */
  goalieNight: Record<Side, number>;
  /**
   * The last save that left the puck in play or was held: by the goalie of `side`, on `tick`, of `kind` (rebounds.ts).
   * Cleared when that side carries the puck, the puck leaves that zone, TUNING.rebound.windowSeconds pass, or play stops.
   */
  lastSave: { side: Side; tick: number; kind: SaveKind } | null;
  /** Unused since Task 14 (kept so the state's shape is additive): a screen is the sight-line share (ShotInFlight.sight), not a timer. Always 0. */
  screenedUntilTick: Record<Side, number>;
  /** Skater `id` has his stick tied up (no pass reception, no loose-puck pickup or race) while tick < `tick` (net-front). */
  tiedUpUntil: { id: string; tick: number }[];
  /** Skaters staggered by a hit (Task 9). Unused since contact and flow (a stagger is little balance; Task 8 removed the hit contest); kept, empty, in the shape. */
  staggered: { id: string; untilTick: number }[];
  /**
   * Pairs of opponents battling for position (engagements.ts, Task 10): lighter than a contest. Nobody is steered; both
   * are slowed and the tied-up man is limited. Each skater is in at most one. Cleared at a whistle.
   */
  engagements: Engagement[];
  /** Skater `id` won his last net-front round: +10 in a loose-puck race (a rebound) while tick < `untilTick`. */
  reboundEdge: { id: string; untilTick: number } | null;
  /**
   * Skaters who had the puck since the last change of team or stoppage, oldest first, by `side`: the scorer's
   * assists come from here. Pickups, releases, faceoff wins and blocks count; a goalie's save does not. `ticks[i]` is
   * the last tick `ids[i]` had the puck.
   */
  touches: { side: Side | null; ids: string[]; ticks: number[] };
  /** The last skater of each side to touch the puck since the last stoppage (credited with a goal the defenders put in). */
  lastAttackTouch: Record<Side, string | null>;
  /** The side that iced the puck: it may not change lines before the next faceoff drop (set by an icing, cleared by dropPuck). */
  noChange: Side | null;
  /**
   * Delayed offside against `side`: the puck went into its attacking zone with one of its skaters already wholly in it.
   * Play goes on until that team touches the puck (whistle) or the puck leaves the zone or all of them leave it
   * (waved off). `y` is where the puck went in, for the faceoff dot.
   */
  delayedOffside: { side: Side; y: number } | null;
  /**
   * A puck released by `side` from its own half at y = fromY, untouched since: icing if it crosses the far goal line,
   * unless `side` was short-handed when it let the puck go (Task 4: judged at the clear, not at the line).
   */
  icingWatch: { side: Side; fromY: number; shortHanded: boolean } | null;
  /**
   * A hard clear (Task 13b) by `side` (fromId) still on its way, untouched: each opponent whose stick or glove it passes
   * within reach gets one try to knock it down (`tried`). Cleared at any touch and at a whistle.
   */
  hardClear: { side: Side; fromId: string; tried: string[] } | null;
  /**
   * Where the puck was last played (Task 13b, Task 13 review Minor 3): the puck's position at the last touch (a release,
   * a deflection, a pickup) or a goalie's save. Read for the faceoff spot when it goes out of play. Null after a whistle.
   */
  lastPlayedAt: Vec2 | null;
  /** Each team's line rotation (see bench.ts). */
  bench: Record<Side, BenchState>;
  /** Each side's penalty box, oldest first (strength.ts; penalties round, Task 2). Strength is derived from it. */
  box: Record<Side, BoxEntry[]>;
  /** What each skater has committed to: `plans[i]` belongs to `skaters[i]` (commit.ts). */
  plans: SkaterPlan[];
  /** What the carrier has committed to and when he last decided (brain.ts); null while nobody carries. */
  carrierPlan: CarrierPlan | null;
  /** Each skater's body: `bodies[i]` belongs to `skaters[i]` (skating.ts, contact.ts). */
  bodies: BodyState[];
  /** Pairs of bodies touching (contact.ts). Cleared at a whistle. */
  contacts: Contact[];
  /** Hitters finishing a check (check.ts). Cleared at a whistle. */
  checks: Check[];
  /** Each team's committed phase, which lags the raw one by TUNING.commit.phaseDelay (commit.ts). */
  teamPhase: Record<Side, TeamPhaseState>;
  /** The game's seed (GameSetup.seed). */
  seed: number;
  /** The random-number generator's state after the last step: with it a snapshot resumes exactly (restoreGame). */
  rng: [number, number, number, number];
};

/** One kind of unit of a team: its forward lines or its defence pairs. */
export type BenchUnit = {
  /** Index (into Lines.forwards or Lines.defence) of the unit on the ice, or coming on while `changing`. */
  cur: number;
  /** True from the start of a change until the outgoing unit is all off and the incoming one all on. */
  changing: boolean;
  /** Game clock seconds (counted from the opening faceoff) when the unit's current shift began. */
  shiftStart: number;
  /** Live seconds each unit has been credited with, by index. */
  toi: number[];
};

/**
 * What a team deploys (penalties round, Task 2): its forward lines and defence pairs (`lines`, at 5-on-5 and 4-on-4), or a
 * special-teams kind (units.ts unitsFor): the power play, the kill, the 3-on-3 trios.
 */
export type Deployment = 'lines' | 'powerPlay' | 'penaltyKill' | 'overtime';

/** The special-teams side of the bench: the deployment on now and, for a special-teams kind, which of its units. */
export type SpecialBench = {
  kind: Deployment;
  /** Index into that kind's units (unused for `lines`). */
  cur: number;
  /** True from the start of a change of the whole team (a new deployment, or the next unit) until it is done. */
  changing: boolean;
  /** Game clock seconds when the current special-teams unit's shift began. */
  shiftStart: number;
};

/** One man the bench wants on the ice, and his slot (bench.ts wantedOnIce). */
export type OnIceEntry = { slot: Position; id: string };

export type BenchState = {
  forwards: BenchUnit;
  defence: BenchUnit;
  special: SpecialBench;
  /**
   * Who is deployed, when it is not the plain current forward line and defence pair (a special-teams unit, fewer men, a
   * substitute for a man in the box); null for the plain lines.
   */
  deployed: OnIceEntry[] | null;
  /** The tick each of the side's skaters last came off the ice (bench.ts comeOff): a man just off is not sent straight back on. */
  offTick: Record<string, number>;
  /** The tick each of the side's skaters last stepped on (bench.ts stepOn): a man just on is not sent straight off. */
  onTick: Record<string, number>;
  /**
   * Penalties round, Task 3: the coach wants the goalie out for an extra skater (strength.ts pullGoalie; false again at
   * returnGoalie). While it is false and the goalie is still out, the extra man is on his way off: the goalie goes back
   * in once he is off (GoalieState.inNet).
   */
  goaliePulled: boolean;
};

/** A team's situation, as team play sees it (team-play.ts). */
export type TeamPhase = 'breakout' | 'rush' | 'ozone' | 'forecheck' | 'neutralDefence' | 'dzone' | 'looseChase';

/** A goalie's save poses. */
export type SavePose = 'glove' | 'blocker' | 'pad' | 'butterfly';

/** How a turnover happened (`turnover`); a box-score takeaway or giveaway keeps the turnover's `how`. */
/** How a pass is played: off the forehand, the backhand, or behind him (blade.ts handFor). */
export type PassHand = 'forehand' | 'backhand' | 'behind';

export type TurnoverHow = 'poke' | 'pokeLoose' | 'hit' | 'battle' | 'battleLoose' | 'intercepted' | 'deflected' | 'contact';

/**
 * The structured detail of each event type. Distances are metres from the net centre to where a shot was let go;
 * `releaseTick` is the tick of the matching `release` event (the shooting animation starts there).
 */
export type EventDetails = {
  /** The draw (side, playerId: the winning team and centre; otherId: the losing centre). */
  faceoff: { spot: Vec2 };
  /** playerId let the puck go (every pass, shot and dump): velocity (m/s, z up) as it left his stick. */
  release: { kind: 'pass' | 'shot' | 'dump'; toId: string | null; vel: { x: number; y: number; z: number }; shotType: ShotType | null };
  /**
   * A pass (otherId: its intended receiver), a dump-in (no receiver), a rim (hard round the boards, to a man or an area;
   * otherId the man or null) or a clear (out of his own zone, no receiver), at its release. `hand`: how a pass was
   * played (null for a dump, rim or clear).
   */
  pass: {
    kind: 'pass' | 'dump' | 'rim' | 'clear'; distance: number | null; hand: PassHand | null;
    /** Task 13b: a clear fired or flipped down the ice (off the glass, or up the middle) rather than chipped off the boards. */
    hard?: boolean;
  };
  /**
   * A shot on goal reached the goalie (otherId: the goalie; null at an empty net, penalties round Task 3, where `pos` is the puck at the goal line): `pos` is where it met him (at his plane; for a shot that beat him by a post, or that he played on the goal line, the puck at the goal line), `cross` where on
   * him, `speed` its speed then (m/s). Followed by `save` (same tick) or `goal` (up to 4 ticks later, when it crosses the
   * line). After a tip, playerId is the tipper and `tippedFrom` the shooter; `releaseTick` is the shooter's release.
   * `screened`: the goalie's sight of it was blocked for half its flight or more (TUNING.goalie.screen.flag) by a
   * skater of either team (Task 14: his own defenders screen him too); `rebound`: released within 3 s of a save on that net.
   * `releaseTick` is never null: only a released shot has a `shot` event (a puck that slides in with no shot has none).
   */
  shot: {
    distance: number; releaseTick: number; speed: number; cross: Crossing; shotType: ShotType | null; tippedFrom: string | null; screened: boolean; rebound: boolean;
    /** Task 13b: the share (0 to 1) of its flight a skater's body (either team, Task 14) blocked the goalie's sight of it. */
    screen?: number;
  };
  /** The goalie (playerId) stopped otherId's shot with `pose`, where it met him (`cross`, `pos`), and held it, steered it to a corner or left a rebound (`kind`). */
  save: { pose: SavePose; kind: SaveKind; cross: Crossing };
  /** releaseTick null: it went in with no shot (a pass or loose puck): then `cross` is where it crossed the line, against the goalie. */
  /**
   * `emptyNet` (penalties round, Task 3): nobody was in the net (its goalie pulled, GoalieState.inNet false); otherId is
   * then null and no goalie is charged with it.
   */
  goal: { distance: number; releaseTick: number | null; cross: Crossing; shotType: ShotType | null; tippedFrom: string | null; screened: boolean; rebound: boolean; emptyNet: boolean };
  miss: { distance: number; releaseTick: number; tippedFrom: string | null };
  post: { distance: number; releaseTick: number; tippedFrom: string | null };
  /** playerId deflected otherId's shot in front (pos: where); `vel` is the puck's velocity after it (m/s, z up). */
  tip: { releaseTick: number; vel: { x: number; y: number; z: number } };
  /**
   * The goalie (playerId) stopped a puck that was not shot (otherId: who last let it go) as it slid over his goal line
   * between the posts: a pass, a centring feed or a loose puck (Task 8b review, Important 2). It is no shot on goal (only
   * a released shot is an attempt), so no `save`: he covered it (`held`, followed by a `freeze` with cause 'cover'),
   * steered it to a corner or left it loose in front (`rebound`). `speed`: its speed then (m/s).
   */
  stop: { pose: SavePose; kind: SaveKind; speed: number };
  /** playerId blocked otherId's shot. */
  block: { distance: number; releaseTick: number };
  /**
   * Contact and flow, Task 8: a finished check whose impulse reached TUNING.check.hitImpulse (playerId the hitter, the
   * contact's `checker`, whoever drove; otherId the man hit; pos the point of contact). `result` and `degree` are read from the contact's amounts (contact.ts
   * hitResultOf); `contestId` is -1 (a hit is no contest).
   */
  hit: {
    result: 'landed' | 'absorbed' | 'bounced'; contestId: number; /** How hard a landed hit was; null otherwise. */ degree: HitDegree | null;
    /** The contact itself (absent in games recorded before it). */
    contact?: ContactRecord;
  };
  /** A contact worth marking (contact.ts): playerId the driver (else `a`), otherId the other man, pos its point. */
  contact: ContactRecord;
  /** playerId won the puck off otherId (shown, not counted in the box score). */
  turnover: { how: TurnoverHow };
  /** Box score: playerId took it off otherId at `atTick` (pos is where), and his team kept it. */
  takeaway: { how: 'poke' | 'battle' | 'contact'; atTick: number };
  /** Box score: playerId's pass was picked off by otherId at `atTick` (pos is where), under little pressure. */
  giveaway: { how: 'intercepted'; atTick: number };
  /**
   * An engagement (Task 10) that lasted 0.3 s or more ended: playerId had inside position at the end (null: nobody),
   * otherId is the other man (with nobody inside: playerId null and otherId null; `a` and `b` always name the pair, `a`
   * first in state.skaters). `seconds`: how long it lasted. `result`: heldPosition (the inside man's opponent gave up: his
   * job changed), foughtThrough (a man got loose nearer the puck or the net he attacks), spunOff (he got loose, not nearer),
   * released (they came apart, or one went down, left the ice or changed his job with nobody inside), contest (a staged
   * contest took one of them), whistle.
   */
  engagement: { kind: Engagement['kind']; seconds: number; result: 'heldPosition' | 'foughtThrough' | 'spunOff' | 'released' | 'contest' | 'whistle'; a: string; b: string };
  /** playerId beat otherId in a board battle (how it was won) or a net-front battle (`netFront`). */
  battle: {
    how: 'protect' | 'pinned' | 'stick' | 'support' | 'scramble' | 'netFront'; contestId: number;
    /** Each side's supporting player in a board battle (null: none, or not a board battle). */
    winnerSupportId: string | null; loserSupportId: string | null;
    /** Final-review fix 1: true for a board battle away from the boards (a shielding carrier battled in open ice; ContestData boardBattle.openIce); absent otherwise. */
    openIce?: boolean;
  };
  /**
   * Penalties round, Task 4: `offender` (playerId, of `side`) is called for `call` (`minutes`: 2, or 4 for a double-minor
   * high stick) on `victim` (otherId; null for a delay of game), out of the action `source`. pos: where it happened.
   */
  penalty: { offender: string; victim: string | null; call: PenaltyCall; minutes: 2 | 4; source: PenaltySource | 'delayOfGame' };
  /** `skaterId` (playerId, of `side`) leaves the box: his time `served` (strength.ts boxTick), or a power-play `goal` against his side (releaseOnGoal). */
  penaltyEnd: { skaterId: string; reason: 'served' | 'goal' };
  /** Offside against `side`; faceoff at `spot`. */
  offside: { spot: Vec2 };
  /** Icing by `side`; faceoff at `spot`. */
  icing: { spot: Vec2 };
  /**
   * The puck went out of play (Task 13): over the glass, into the netting behind a goal line, or over the boards into a
   * bench (`where`). playerId (of `side`) last played it; `pos` is where it left; faceoff at `spot`: at the neutral-zone
   * dot outside the blue line when an attacker put it out from the zone he attacks, else at the dot nearest where it was
   * last played (an end-zone dot in an end zone, a neutral-zone dot in the neutral zone).
   */
  outOfPlay: { spot: Vec2; where: 'glass' | 'netting' | 'bench' };
  /** Play stopped: the goalie (playerId) held a save or covered a loose puck, or the puck was trapped in a board battle. */
  freeze: { cause: 'save' | 'cover' | 'trapped' };
  /** `side` started changing a unit from line/pair `from` to `to` (0-based), on the fly or at a stoppage. */
  /**
   * `unit` is the forward lines or the defence pairs; or (penalties round, Task 2) a change of what the team deploys for
   * its situation, `lines` back to even strength or a special-teams kind (`from`/`to` index that kind's units; a change
   * of kind has `from` -1), or one special-teams unit for the next of its kind.
   */
  lineChange: { unit: 'forwards' | 'defence' | Deployment; from: number; to: number; onTheFly: boolean; phase: TeamPhase };
  periodEnd: { period: number };
  /** A contest began (pos: its spot). */
  contestStart: { contestId: number; kind: ContestKind; participants: string[] };
  /** A contest ended: how, who won it, and what happened to the puck. */
  contestEnd: {
    contestId: number; kind: ContestKind; result: ContestOutcome; winnerId: string | null; puck: 'toWinner' | 'loose' | 'unchanged';
    /** Who has or is being passed the puck as a result (null: nobody). */
    puckTo: string | null;
    /** With `puck` 'loose': the speed (m/s) it was knocked loose at (Task 11 close-out). */
    looseSpeed?: number;
  };
};

export type GameEventType = keyof EventDetails;

/** What every event has. `pos` is where on the ice it happened (m). `side` is null only for periodEnd and contest events. */
export type GameEventBase = {
  tick: number;
  period: number;
  clock: number;
  side: Side | null;
  playerId: string | null;
  otherId: string | null;
  assistIds: string[];
  pos: Vec2;
  /** On a goal: the skaters of each side on the ice when it went in (for plus/minus). */
  onIce?: { home: string[]; away: string[] };
};

export type GameEventOf<T extends GameEventType> = GameEventBase & { type: T; detail: EventDetails[T] };

export type GameEvent = { [T in GameEventType]: GameEventOf<T> }[GameEventType];

export type PlayerLine = {
  id: string;
  goals: number;
  assists: number;
  shots: number;
  hits: number;
  blocks: number;
  takeaways: number;
  giveaways: number;
  faceoffsWon: number;
  faceoffsLost: number;
  plusMinus: number;
  toiSeconds: number;
  battlesWon: number;
  battlesLost: number;
  saves: number;
  shotsAgainst: number;
  /** Shot attempts: shots on goal + missedShots + shotsBlocked (Task 7). */
  attempts: number;
  /** His shots that missed the net or hit a post (`miss` and `post` events). */
  missedShots: number;
  /** His shots that a defender blocked (`blocks` is the ones he blocked). */
  shotsBlocked: number;
};

/** `attempts` = shots + missedShots + shotsBlocked; `shotsBlocked` is this team's attempts that were blocked, `blocks` the other team's it blocked. */
export type TeamLine = { shots: number; hits: number; blocks: number; faceoffsWon: number; giveaways: number; takeaways: number; attempts: number; missedShots: number; shotsBlocked: number };

export type GameResult = {
  score: { home: number; away: number };
  tied: boolean;
  team: Record<Side, TeamLine>;
  players: PlayerLine[];
  events: GameEvent[];
  seed: number;
};

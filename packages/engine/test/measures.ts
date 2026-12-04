/**
 * "Looks like hockey" measures: a per-tick observer that counts what players do while play is live, and the measures
 * built from those counts. Test code only (it never changes play): playRecord runs it in every calibration game, and
 * the scorecard and test/play.test.ts read its measures.
 *
 * A "counted skater" on a tick is on the ice, not the carrier, not down (`downT === 0`), not leaving, and not steered by
 * a contest (in a contest and not in its `freeIds`). `rx` is a position's distance toward the net a side attacks
 * (`x * attackDir[side]`).
 *
 * The definitions are the round-2a plan's (Task 1), with one reading made explicit: a point pass counts as completed
 * (`pointPassesCompleted`) when its receiver is the next carrier and the puck stayed in the zone (rx above 7.57) until
 * he took it; a point pass that slides out and is picked up outside is a completed pass but not a completed point pass.
 */
import { createGame } from '../src/game';
import { FACEOFF_MAX_SECONDS } from '../src/faceoff';
import { movementOf, bodyRadius } from '../src/skating';
import { RINK, distToBoards } from '../src/rink';
import { TUNING } from '../src/tuning';
import { listOptions, readSituation, shieldingInBattle, topKindShare, type Option } from '../src/options';
import { BRAIN_INTERVAL_TICKS } from '../src/constants';
import { bladePos } from '../src/blade';
import { DT } from '../src/constants';
import type { ContactAmounts, GameEvent, GameSetup, GameState, PlayerDef, Side, SkaterState } from '../src/types';
import { gameSetup } from './helpers';
import { generateTeam } from '../src/roster-gen';
import type { Tactics } from '../src/types';

/** Raw sums over one game; every field is a count or a sum so games add up field by field. */
export type PlayCounters = Record<PlayCounterKey, number>;
export type PlayCounterKey =
  | 'liveTicks' | 'skaterTicks' | 'stationaryTicks' | 'glideTicks' | 'topSpeedTicks' | 'sprintRuns' | 'sprintRunTicks' | 'cruiseTicks' | 'hardTicks'
  | 'backwardTicksWithPuck' | 'ticksWithPuck' | 'spotTicks' | 'retargets'
  | 'passes' | 'passesCompleted' | 'pointPasses' | 'pointPassesKept' | 'pointPassesCompleted'
  | 'pointPassesOpen' | 'pointPassesOpenCompleted' | 'pointPassesLow' | 'pointPassesLowCompleted'
  | 'attempts' | 'defenceAttempts' | 'saves' | 'reboundChances' | 'goals'
  | 'battlesDecided' | 'battleWinnerCameAway' | 'battleToWinner' | 'battleToWinnerIsWinner' | 'battlesNoWinner'
  | 'hitsLanded' | 'hitsKnockdown'
  | 'ozonePossessions' | 'ozoneTicks' | 'ozoneAttempts' | 'ozoneSamples' | 'ozoneTwoOpen' | 'ozoneDangerShadowed'
  | 'behindNetPossessions' | 'passesOutFront' | 'wrapAttempts'
  | 'contactOver03' | 'puckJumpTicks'
  | 'goalieOverlapTicks' | 'raceJumpTicks'
  | 'duplicateJobTicks' | 'netFrontDefenderTicks' | 'netFrontDefenderInside'
  | 'engagedTicks' | 'contactOver03Free' | 'contactOver03Engaged' | 'coverTicks' | 'coverDist' | 'coverNearTicks' | 'coverNearDist' | 'engagements' | 'engagementsResumed'
  | 'ozoneCarrierTicks' | 'ozoneCarrierPressed'
  | 'breakawayBackPasses' | 'carrierDecisions' | 'carrierFlips' | 'normalDecisionPoints' | 'normalCertain' | 'normalCapBinds'
  | 'carryTicks' | 'carryWrongSide' | 'pickupSnapMax' | 'carryStepMax' | 'passGoals' | 'icings' | 'hardClears' | 'faceoffs' | 'faceoffCapped' | 'longestLiveTicks' | 'liveOver240'
  | 'fastestMph' | 'bursts20' | 'bursts22' | 'shotsWrist' | 'shotsSlap' | 'shotsOneTimer' | 'shotsBackhand'
  | 'mphWrist' | 'mphSlap' | 'mphOneTimer' | 'mphBackhand' | 'maxMphWrist' | 'maxMphSlap' | 'maxMphOneTimer' | 'maxMphBackhand'
  | 'tips' | 'savesHeld' | 'savesSteered' | 'savesRebound' | 'saveJumpTicks' | 'goalsFromRebound' | 'goalsFromTip'
  | 'netFrontHolds' | 'netFrontHoldsLong' | 'netFrontPassEnds' | 'netFrontPassEndsLong' | 'pointShotSaves' | 'pointShotSavesNear'
  | 'protectSpells' | 'protectEngaged'
  | 'attemptsBackhand' | 'attemptsInReach' | 'attemptsOddManFar' | 'attemptsOddManClose' | 'attemptsLowClose' | 'attemptsLowFar' | 'attemptsNormalFar' | 'attemptsNormalFarBare' | 'attemptsNormalClose' | 'attemptsBreakaway' | 'attemptsOther'
  | 'carrierSeatedTicks' | 'carrierEngagedTicks' | 'puckInBattleTicks'
  | 'standBoardsTicks' | 'standOpenTicks' | 'standNetTicks' | 'standSpells1s' | 'standRideTicks' | 'standShieldAloneTicks' | 'standOpenBattleTicks'
  | 'openIceBattles' | 'boardBattlesOnCarrier' | 'boardBattleOnCarrierTicks'
  | 'oiEpisodes' | 'oiMoving' | 'oiThrough' | 'oiStopped' | 'oiToBattle'
  | 'falls' | 'fallsNearFall' | 'downTicks' | 'maxDownTicks' | 'minFallTicks' | 'maxFallTicks'
  | 'hitsOnCarrier' | 'hitsOnCarrierLoose'
  | 'cherryHalfTicks' | 'cherryHalfBeyond' | 'cherryZoneTicks' | 'cherryZoneBeyond' | 'cherryLowTicks' | 'cherryLowBeyondLast' | 'cherrySpells2s'
  | 'cherryHalfLoiter'
  // Contact and flow, Task 8: hits are finished checks resolved by the contact model.
  | 'hits' | 'contactsMarked' | 'checksFinished' | 'comparable' | 'comparableStrongerWon'
  | 'balBin0' | 'balBin1' | 'balBin2' | 'balBin3' | 'balBin4' | 'balBin5' | 'balBin6' | 'balBin7' | 'balBin8' | 'balBin9'
  | 'knockBin0' | 'knockBin1' | 'knockBin2' | 'knockBin3' | 'knockBin4' | 'knockBin5' | 'knockBin6' | 'knockBin7' | 'knockBin8' | 'knockBin9'
  | 'carrierJ0' | 'carrierJ0Lost' | 'carrierJ1' | 'carrierJ1Lost' | 'carrierJ2' | 'carrierJ2Lost';

export const PLAY_COUNTER_KEYS: readonly PlayCounterKey[] = [
  'liveTicks', 'skaterTicks', 'stationaryTicks', 'glideTicks', 'topSpeedTicks', 'sprintRuns', 'sprintRunTicks', 'cruiseTicks', 'hardTicks',
  'backwardTicksWithPuck', 'ticksWithPuck', 'spotTicks', 'retargets',
  'passes', 'passesCompleted', 'pointPasses', 'pointPassesKept', 'pointPassesCompleted',
  'pointPassesOpen', 'pointPassesOpenCompleted', 'pointPassesLow', 'pointPassesLowCompleted',
  'attempts', 'defenceAttempts', 'saves', 'reboundChances', 'goals',
  'battlesDecided', 'battleWinnerCameAway', 'battleToWinner', 'battleToWinnerIsWinner', 'battlesNoWinner',
  'hitsLanded', 'hitsKnockdown',
  'ozonePossessions', 'ozoneTicks', 'ozoneAttempts', 'ozoneSamples', 'ozoneTwoOpen', 'ozoneDangerShadowed',
  'behindNetPossessions', 'passesOutFront', 'wrapAttempts',
  'contactOver03', 'puckJumpTicks',
  'goalieOverlapTicks', 'raceJumpTicks',
  'duplicateJobTicks', 'netFrontDefenderTicks', 'netFrontDefenderInside',
  'engagedTicks', 'contactOver03Free', 'contactOver03Engaged', 'coverTicks', 'coverDist', 'coverNearTicks', 'coverNearDist', 'engagements', 'engagementsResumed',
  'ozoneCarrierTicks', 'ozoneCarrierPressed',
  'breakawayBackPasses', 'carrierDecisions', 'carrierFlips', 'normalDecisionPoints', 'normalCertain', 'normalCapBinds',
  'carryTicks', 'carryWrongSide', 'pickupSnapMax', 'carryStepMax', 'passGoals', 'icings', 'hardClears', 'faceoffs', 'faceoffCapped', 'longestLiveTicks', 'liveOver240',
  'fastestMph', 'bursts20', 'bursts22', 'shotsWrist', 'shotsSlap', 'shotsOneTimer', 'shotsBackhand',
  'mphWrist', 'mphSlap', 'mphOneTimer', 'mphBackhand', 'maxMphWrist', 'maxMphSlap', 'maxMphOneTimer', 'maxMphBackhand',
  'tips', 'savesHeld', 'savesSteered', 'savesRebound', 'saveJumpTicks', 'goalsFromRebound', 'goalsFromTip',
  'netFrontHolds', 'netFrontHoldsLong', 'netFrontPassEnds', 'netFrontPassEndsLong', 'pointShotSaves', 'pointShotSavesNear',
  'protectSpells', 'protectEngaged',
  'attemptsBackhand', 'attemptsInReach', 'attemptsOddManFar', 'attemptsOddManClose', 'attemptsLowClose', 'attemptsLowFar', 'attemptsNormalFar', 'attemptsNormalFarBare', 'attemptsNormalClose', 'attemptsBreakaway', 'attemptsOther',
  'carrierSeatedTicks', 'carrierEngagedTicks', 'puckInBattleTicks',
  'standBoardsTicks', 'standOpenTicks', 'standNetTicks', 'standSpells1s', 'standRideTicks', 'standShieldAloneTicks', 'standOpenBattleTicks',
  'openIceBattles', 'boardBattlesOnCarrier', 'boardBattleOnCarrierTicks',
  'oiEpisodes', 'oiMoving', 'oiThrough', 'oiStopped', 'oiToBattle',
  'falls', 'fallsNearFall', 'downTicks', 'maxDownTicks', 'minFallTicks', 'maxFallTicks',
  'hitsOnCarrier', 'hitsOnCarrierLoose',
  'cherryHalfTicks', 'cherryHalfBeyond', 'cherryZoneTicks', 'cherryZoneBeyond', 'cherryLowTicks', 'cherryLowBeyondLast', 'cherrySpells2s',
  'cherryHalfLoiter',
  'hits', 'contactsMarked', 'checksFinished', 'comparable', 'comparableStrongerWon',
  'balBin0', 'balBin1', 'balBin2', 'balBin3', 'balBin4', 'balBin5', 'balBin6', 'balBin7', 'balBin8', 'balBin9',
  'knockBin0', 'knockBin1', 'knockBin2', 'knockBin3', 'knockBin4', 'knockBin5', 'knockBin6', 'knockBin7', 'knockBin8', 'knockBin9',
  'carrierJ0', 'carrierJ0Lost', 'carrierJ1', 'carrierJ1Lost', 'carrierJ2', 'carrierJ2Lost',
];

/** Counters that hold a largest value, not a sum: games combine by taking the largest. */
const MAX_KEYS: ReadonlySet<PlayCounterKey> = new Set<PlayCounterKey>(['pickupSnapMax', 'carryStepMax', 'longestLiveTicks', 'fastestMph', 'maxMphWrist', 'maxMphSlap', 'maxMphOneTimer', 'maxMphBackhand', 'maxDownTicks', 'maxFallTicks']);
/** Counters that hold a smallest value (0: none yet): games combine by taking the smallest of those they have. */
const MIN_KEYS: ReadonlySet<PlayCounterKey> = new Set<PlayCounterKey>(['minFallTicks']);
/** Adds counter `k` of one game (`v`) into the running total `c`. */
const addInto = (c: PlayCounters, k: PlayCounterKey, v: number): void => {
  c[k] = MAX_KEYS.has(k) ? Math.max(c[k], v) : MIN_KEYS.has(k) ? (c[k] === 0 ? v : v === 0 ? c[k] : Math.min(c[k], v)) : c[k] + v;
};

export type PlayMeasures = {
  stationaryShare: number; glideShare: number; topSpeedShare: number; sprintRunSeconds: number; backwardShareWithPuck: number; retargetShare: number;
  /**
   * Real effort (Task 14): the share of live skater time under CRUISE_SHARE (0.75) of his own top speed (gliding,
   * cruising, battling), and from there up to TOP_SPEED_SHARE (0.9) of it (skating hard); topSpeedShare is the rest.
   */
  cruiseShare: number; hardShare: number;
  /**
   * Real-world scale (Task 13b): the fastest skater's top speed in a game (mph, held for SUSTAIN_TICKS: a push or a hit
   * does not count), the mean of the games' and the largest; bursts over 20 and over 22 mph a game (both teams: a skater
   * going over the speed, again after dropping 1 mph under it); mean and largest release speed (mph) by shot type.
   */
  fastestSkaterMph: number; fastestSkaterMphMax: number; bursts20PerGame: number; bursts22PerGame: number;
  shotMphWrist: number; shotMphSlap: number; shotMphOneTimer: number; shotMphBackhand: number;
  shotMphMaxWrist: number; shotMphMaxSlap: number; shotMphMaxOneTimer: number; shotMphMaxBackhand: number;
  passCompletion: number; pointPassesPerGame: number; pointPassKeptShare: number; pointPassCompletion: number;
  /**
   * Point passes split by the passer's pressure where he decided it (the end of the tick before the pass; owner-approved
   * 2026-12-03, final re-review C, A3): `Open`, an unpressured passer (options.ts pressureOn under 0.5, the engine's own
   * line for pressured); `Low`, the pressured low-to-high pass (his situation in mode `low`: pressured, the puck below the
   * dots, not behind the net, no rush). The rest (pressured above the dots or behind the net, or a passer who was not
   * the carrier on the tick before) are in pointPassCompletion only.
   */
  pointPassesOpenPerGame: number; pointPassOpenCompletion: number; pointPassesLowPerGame: number; pointPassLowCompletion: number;
  /** Task 14: the longest live stretch without a whistle in the set (s), and stretches over four minutes per game. */
  longestLiveSeconds: number; liveOver240PerGame: number; hardClearsPerGame: number;
  attemptsPerTeam: number; defenceAttemptsPerTeam: number; reboundChancesPerGame: number;
  battleWinnerCameAwayShare: number; battleToWinnerIsWinnerShare: number; battlesNoWinnerPerGame: number; knockdownShare: number;
  ozoneSecondsPerPossession: number; attemptsPerOzonePossession: number; twoOpenShare: number; dangerShadowedShare: number;
  behindNetPossessionsPerGame: number; passesOutFrontPerGame: number; wrapAttemptsPerGame: number;
  contactsOver03PerGame: number; puckJumpsPerGame: number; maxPuckJump: number;
  /** Live ticks a carrier has the puck in the zone he attacks: share with a standing defender within 3 m of him. */
  carrierPressedShare: number;
  /**
   * Contact and flow (Task 1; the findings' section 1 definitions, createObserver `flow`). Shares of live time: the carrier
   * seated in a board battle or a hit (not free in it); the carrier in any contest or engagement; the puck fought over
   * (that, or a board battle holding a loose puck in their feet).
   */
  carrierSeatedShare: number; carrierEngagedShare: number; puckInBattleShare: number;
  /** Standstill (a slow puck on the ice with a slow carrier, or with two slow battlers over it): share of live time, all and by where the puck is. */
  standstillShare: number; standstillOpenIceShare: number; standstillBoardsShare: number; standstillNetFrontShare: number;
  /** Standstill spells of 1 s or more a game; seconds a game of open-ice and net-front standstill in a ride, in an open-ice battle, and of any standstill shielding alone. */
  standstillSpells1sPerGame: number; rideStandSecondsPerGame: number; shieldAloneStandSecondsPerGame: number; openBattleStandSecondsPerGame: number;
  /** Open-ice board battles started a game; the mean length (s) of a board battle (along the boards) begun on a carrier. */
  openIceBattlesPerGame: number; boardBattleOnCarrierSeconds: number;
  /** Open-ice contact episodes begun at 2 m/s or more: never under 2 m/s, under 1 m/s at some tick; of all episodes, those an open-ice battle took. */
  carrierThroughContactShare: number; carrierStoppedInContactShare: number; contactToBattleShare: number;
  /** Falls a game, the share within 1 s and 3 m of another man's fall, mean and longest time down (s). */
  fallsPerGame: number; fallClusterShare: number; meanDownSeconds: number; maxDownSeconds: number;
  /**
   * The shortest and longest fall (Task 5): from the tick he went down on a live tick to the tick he is up, every tick
   * counted (a stoppage while he is down too); a spell ended by his leaving the ice is not counted. 0 with no fall.
   */
  minFallSeconds: number; maxFallSeconds: number;
  /** Of hits on the man who carried the puck the tick before, the share that knocked it loose that tick. */
  hitPuckLooseShare: number;
  /**
   * Cherry picking: of the time the other team's carrier is in our half, in our zone, and below our circle tops, the
   * share with a forward of ours beyond the red line (beyond their last man, for the last); spells of 2 s or more a game
   * of one forward beyond the red line while their carrier is in our half.
   * cherryLoiterShare (Task 2 fix round 1): of the time their carrier is in our half, the share with a forward of ours
   * beyond the red line who is loitering: not skating back toward his own end at CHERRY_BACK m/s or more, and not on the
   * f1 job (chasing the carrier). The half share counts the trip back as well.
   */
  cherryHalfShare: number; cherryZoneShare: number; cherryLowBeyondLastShare: number; cherrySpells2sPerGame: number;
  cherryLoiterShare: number;
  /**
   * Contact and flow, Task 8. strongerWinsShare: of comparable contacts (a `contact` event at TUNING.check.hitImpulse or
   * more, neither man down before it, both landings front 0.3 or more, neither bringing more than 0.75 of the closing
   * speed, the two men's 0.4 * strength + 0.35 * balance + 0.25 * (weightKg - 60) 8 or more apart), the share the higher
   * of them lost less balance in. Among `hit` events, the target's balance lost in ten bins over 0 to 1 and his speed
   * knocked off line in ten bins over 0 to 5 m/s: how many bins hold 2% or more, and the largest bin's share.
   * puckLossByImpulse: of the contacts begun on a carrier at TUNING.contact.minClosing or more, under 150, 150 to 300 and
   * 300 kg m/s or more of impulse, the share that knocked the puck off him.
   */
  strongerWinsShare: number; balBinsFilled: number; balMaxBinShare: number; knockBinsFilled: number; knockMaxBinShare: number;
  puckLossByImpulse: [number, number, number];
};

export type Observer = { tick(state: GameState, events: readonly GameEvent[]): void; counters(): PlayCounters; maxPuckJump(): number };

export const emptyCounters = (): PlayCounters => Object.fromEntries(PLAY_COUNTER_KEYS.map((k) => [k, 0])) as PlayCounters;

// ---- definitions ----
const STATIONARY_SPEED = 0.5;
/** Task 14: a live stretch this long (four minutes) without a whistle is counted (liveOver240). */
const LONG_LIVE_TICKS = Math.round(240 / DT);
const TOP_SPEED_SHARE = 0.9;
/** Task 14: under this share of his own top speed he is gliding or cruising. */
const CRUISE_SHARE = 0.75;
const GLIDE_MIN_SPEED = 2;
/** m/s per second: a glide changes speed by less than this. */
const GLIDE_MAX_ACCEL = 1;
const RETARGET_M = 0.05;
/** Real-world scale (Task 13b): metres per second to miles per hour, and how long (ticks) a speed must be held to count as his top speed. */
const MPH = 2.23694;
const SUSTAIN_TICKS = 30;
export const POINT_PASS_FROM_RX = RINK.blueLineX;
export const POINT_PASS_BEHIND = 3;
/** A passer is pressured at options.ts pressureOn 0.5 or more (the line its readSituation draws for `pressuredLow`). */
const PRESSURED = 0.5;
/** The puck is still in while its rx is above this (the blue line less the puck's width). */
export const KEPT_IN_RX = 7.57;
const ticksOf = (s: number): number => Math.round(s / DT);
const POINT_PASS_TICKS = ticksOf(3);
const REBOUND_TICKS = ticksOf(3);
/** Net-front measures (Task 8 fix round 2): a long hold (s), a point shot (m), near the net (m). */
const NET_FRONT_LONG = 2.5;
/** A resumed engagement starts on the tick the battle that took it over ends, or the next (engagementCount). */
const RESUME_TICKS = 1;
const POINT_SHOT = 11;
const NET_NEAR = 4;
const CAME_AWAY_TICKS = ticksOf(1.5);
const OZONE_SAMPLE_EVERY = 6;
const LANE_CLEAR = 1.0;
const MAN_CLEAR = 1.5;
const DANGER_LANE = 1.2;
const DANGER_SCALE = 9;
const BEHIND_RX = 27.43;
/** Jobs any number of a team's skaters may hold at once. */
const UTILITY = new Set(['change', 'lineUp', 'tagUp', 'contest', 'down']);
/**
 * A net-front defender "has" his man within NET_FRONT_MAN (m); he has inside position when he is nearer the net centre
 * than his man and within NET_FRONT_INSIDE (m) of him.
 */
const NET_FRONT_MAN = 2;
/** Covering jobs (job-targets.ts MARKING, and dNet) whose distance to their man is measured; near the net: within COVER_NEAR (m). */
const COVERING = new Set(['backcheckA', 'backcheckB', 'wingStrong', 'wingWeak', 'dzCentre', 'dGapWeak', 'dNet']);
const COVER_NEAR = 10;
const NET_FRONT_INSIDE = 1.6;
/** A goalie's body radius (TUNING.goalieBody.radius). */
const GOALIE_RADIUS = 0.55;
/**
 * A race win moves the puck at most the most a pickup moves it (a kick from his feet to his blade, 1.2 m: Task 6) plus
 * his stride that tick, with slack (0.5 m), beyond the puck's own travel that tick. (Before Task 6: the pickup radius
 * 0.9 plus the carry reach 0.6, plus 0.2.)
 */
const RACE_JUMP_MAX = 1.2 + 0.5;
const BEHIND_Y = 4;
/** A carrier in the zone he attacks is pressed with a standing defender within this far (m) of him. */
const CARRIER_PRESSED = 3;
/** A breakaway pass is backward when its receiver is more than this (m) behind the passer (rx). */
const BREAKAWAY_BEHIND = 1;
const BEHIND_TICKS = ticksOf(0.5);
const OUT_FRONT = { rxMin: 15.13, rxMax: 26.13, y: 6 };
const WRAP_TICKS = ticksOf(1.5);
const CONTACT_SLACK = 0.25;
const CONTACT_TICKS = 10;
/** Task 7: two opponents in a contact touching this tick that began CONTACT_TICKS ticks ago or more (a sustained contact). */
function sustainedContact(st: GameState): boolean {
  for (const k of st.contacts) {
    if (k.lastTick !== st.tick || st.tick - k.sinceTick + 1 < CONTACT_TICKS) continue;
    const a = st.skaters.find((s) => s.id === k.a), b = st.skaters.find((s) => s.id === k.b);
    if (a !== undefined && b !== undefined && a.side !== b.side) return true;
  }
  return false;
}
/**
 * The puck's teleport check (Task 9, Review Focus 4): on a live tick after a live tick, it moves no further than its speed
 * allows (the largest of its speed before and after the tick, a release's that tick, and the carrier's, times DT) plus
 * JUMP_SLACK (m). A carried puck rides the blade, which may swing CARRY_TURN (m) a tick beyond what his speed allows as he
 * turns (game.ts carryPuck). On a hand-over (a new carrier) its move beyond its speed plus what is left to his blade
 * (where it is carried to over the next ticks) is at most HAND_OVER (m): a pickup's kick.
 */
const JUMP_SLACK = 0.05;
/**
 * A protecting carrier is engaged (close-out of Task 9) when he is in a contest with an opponent (a poke check, a battle),
 * or (contact and flow, Task 9) in a contact with an opponent touching this tick, within PROTECT_TICKS of starting to
 * protect. Spells that end unengaged sooner (he moved on) do not count. (It was a standing opponent within 1.5 m.)
 */
const CARRY_TURN = 0.2;
const HAND_OVER = 1.2;
const DECIDED = new Set(['pinned', 'stick', 'support', 'scramble']);
const NO_WINNER = new Set(['released', 'lostTouch', 'abandoned', 'trapped']);

/**
 * Contact and flow (Task 1): a standstill is the puck on the ice under STAND_SPEED with the carrier (or both men of a
 * board battle holding it) under STAND_SPEED (m/s); on the boards with the puck within STAND_BOARDS (m) of them; at the
 * net front within NET_FRONT_AREA (m) of a net centre and no more than NET_FRONT_BEHIND (m) behind its goal line. A
 * spell of STAND_SPELL ticks counts as one of 1 s or more. A lone shield has no standing opponent within SHIELD_ALONE (m).
 */
const STAND_SPEED = 1;
const STAND_BOARDS = 1.5;
const NET_FRONT_AREA = 6;
const NET_FRONT_BEHIND = 0.5;
const STAND_SPELL = ticksOf(1);
const SHIELD_ALONE = 1.5;
/**
 * An open-ice contact: a carrier more than OI_BOARDS (m) off the boards, out of the net-front area, with a standing
 * opponent within their two radii plus OI_REACH (m), or in a contest or engagement, for OI_MIN_TICKS or more. Moving as
 * it began at OI_MOVING (m/s) or more; through when never under it; stopped when under STAND_SPEED at some tick.
 */
const OI_BOARDS = 1.5;
const OI_REACH = 0.3;
const OI_MIN_TICKS = 2;
const OI_MOVING = 2;
/** A fall within FALL_NEAR_TICKS and FALL_NEAR_M (m) of another man's fall is a cluster. */
const FALL_NEAR_TICKS = ticksOf(1);
const FALL_NEAR_M = 3;
/** Cherry picking: their carrier in our zone (rx past our blue line), below our circle tops (rx > 16.46); a spell of CHERRY_SPELL ticks. */
const CHERRY_ZONE_RX = RINK.blueLineX;
const CHERRY_LOW_RX = 16.46;
const CHERRY_SPELL = ticksOf(2);
const FORWARD_SLOTS = new Set(['LW', 'C', 'RW']);
/** A forward beyond the red line skating back toward his own end at this speed (m/s) or more is not loitering. */
const CHERRY_BACK = 2;

const speedOf = (v: { x: number; y: number }): number => Math.hypot(v.x, v.y);
const otherSide = (s: Side): Side => (s === 'home' ? 'away' : 'home');

/** Distance from p to the segment a-b. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Call `tick` after every `game.step()` with `game.drainEvents()`. */
export function createObserver(setup: GameSetup): Observer {
  const defs = new Map<string, PlayerDef>([...setup.home.players, ...setup.away.players].map((p) => [p.id, p]));
  const topSpeed = new Map<string, number>(), radius = new Map<string, number>();
  for (const [id, d] of defs) { if (d.position !== 'G') { topSpeed.set(id, movementOf(d, 1).topSpeed); radius.set(id, bodyRadius(d.weightKg)); } }

  const c = emptyCounters();
  let maxJump = 0;
  const rings = new Map<string, { v: Float64Array; i: number; n: number; b20: boolean; b22: boolean }>();
  let setupTicks = 0, prevPhase: GameState['phase'] = 'faceoffSetup';
  /** Each skater's speed and target on the tick he was last seen on the ice. */
  const prev = new Map<string, { tick: number; speed: number; tx: number; ty: number }>();
  /** Last tick each skater was counted at top speed (a run goes on while this is the previous tick). */
  const lastTop = new Map<string, number>();
  /** The pass on its way; `point` stays true while it is a point pass whose puck has stayed in the zone. */
  let openPass: { from: string; to: string; side: Side; tick: number; point: boolean; group: 'open' | 'low' | null } | null = null;
  let openPoint: { from: string; side: Side; tick: number } | null = null;
  let lastSave: { attack: Side; tick: number } | null = null;
  let liveRun = 0;
  const openBattles: { winner: string; tick: number }[] = [];
  let ozone: { side: Side; k: number } | null = null;
  let behind: { id: string; ticks: number } | null = null;
  /** Last tick each player was the carrier of a behind-the-net possession (0.5 s or more there). */
  const lastBehind = new Map<string, number>();
  let contacts = new Map<string, number>(), freeContacts = new Map<string, number>();
  /** The puck at the end of the last tick: where, its speed (on the ice, and with z), whether play was live, and its carrier then (where he stood). */
  let prevPuck: { x: number; y: number; speed: number; speed3: number; live: boolean; carrier: string | null } | null = null;
  /** The puck at the end of the tick before (where this tick's contests saw it), for classing a board battle's start. */
  const battlePuck = { x: 0, y: 0 };
  let battlePuckSeen = false;
  /** The carrier at the end of the last tick, and whether he was on a breakaway then. */
  let prevBreakaway: { id: string; rx: number; clear: boolean; mates: Map<string, number> } | null = null;
  const optionScratch: Option[] = [];
  /** The last release (its side and kind), for a goal with no shot. */
  let lastRel: { side: Side | null; kind: string } | null = null;
  /** Whether play was live with nobody carrying at the end of the last tick. */
  let wasLoose = false;
  const shoots = new Map<string, 1 | -1>();
  for (const [id, d] of defs) shoots.set(id, d.shoots === 'L' ? 1 : -1);
  /** The carrier's plan at the end of the last tick. */
  let prevPlan: { id: string; kind: string; lane: string | null } | null = null;

  const steered = (st: GameState, s: SkaterState): boolean => {
    if (s.contestId === null) return false;
    const ct = st.contests.find((k) => k.id === s.contestId);
    return ct !== undefined && !ct.freeIds.includes(s.id);
  };
  const counted = (st: GameState, s: SkaterState): boolean =>
    s.onIce && s.id !== st.carrierId && s.downT === 0 && !s.leaving && !steered(st, s);
  const skaterById = (st: GameState, id: string | null): SkaterState | undefined => (id === null ? undefined : st.skaters.find((k) => k.id === id));
  const rxOf = (st: GameState, side: Side, x: number): number => x * st.attackDir[side];

  /** Whether some skater of `opp` is within `lane` of the segment from the puck to `m`, or (manClear > 0) within manClear of him. */
  function covered(st: GameState, opp: Side, m: SkaterState, lane: number, manClear: number): boolean {
    const p = st.puck.pos;
    for (const o of st.skaters) {
      if (!o.onIce || o.side !== opp) continue;
      if (segDist(o.pos.x, o.pos.y, p.x, p.y, m.pos.x, m.pos.y) < lane) return true;
      if (manClear > 0 && Math.hypot(o.pos.x - m.pos.x, o.pos.y - m.pos.y) < manClear) return true;
    }
    return false;
  }

  function ozoneSample(st: GameState, side: Side, carrier: SkaterState): void {
    c.ozoneSamples++;
    const opp = otherSide(side);
    let open = 0, best: SkaterState | null = null, bestV = -Infinity;
    for (const m of st.skaters) {
      if (!m.onIce || m.side !== side || m.id === carrier.id) continue;
      if (!covered(st, opp, m, LANE_CLEAR, MAN_CLEAR)) open++;
      const dx = RINK.goalLineX - rxOf(st, side, m.pos.x), dy = m.pos.y;
      const d = Math.hypot(dx, dy) || 1e-9;
      const v = Math.exp(-d / DANGER_SCALE) * dx / d;
      if (v > bestV) { bestV = v; best = m; }
    }
    if (open >= 2) c.ozoneTwoOpen++;
    if (best !== null && covered(st, opp, best, DANGER_LANE, 0)) c.ozoneDangerShadowed++;
  }

  function onEvents(st: GameState, events: readonly GameEvent[]): void {
    const tick = st.tick;
    for (const e of events) {
      switch (e.type) {
        case 'icing': c.icings++; break;
        case 'faceoff': c.faceoffs++; break;
        case 'pass': {
          if (e.detail.kind === 'clear' && e.detail.hard === true) c.hardClears++;
          if (e.detail.kind !== 'pass' || e.playerId === null || e.otherId === null) break;
          c.passes++;
          const from = skaterById(st, e.playerId), to = skaterById(st, e.otherId);
          let point = false, group: 'open' | 'low' | null = null;
          if (from && to) {
            const fromRx = rxOf(st, from.side, from.pos.x), toRx = rxOf(st, from.side, to.pos.x);
            point = fromRx > POINT_PASS_FROM_RX && (to.slot === 'LD' || to.slot === 'RD') && toRx <= fromRx - POINT_PASS_BEHIND;
            if (point) {
              c.pointPasses++; openPoint = { from: from.id, side: from.side, tick };
              const sit = prevShooter !== null && prevShooter.id === from.id ? prevShooter : null;
              group = sit === null ? null : sit.mode === 'low' ? 'low' : sit.pressure < PRESSURED ? 'open' : null;
              if (group === 'open') c.pointPassesOpen++; else if (group === 'low') c.pointPassesLow++;
            }
            if ((lastBehind.get(from.id) ?? -Infinity) >= tick - 1 && toRx > OUT_FRONT.rxMin && toRx < OUT_FRONT.rxMax && Math.abs(to.pos.y) < OUT_FRONT.y) c.passesOutFront++;
          }
          // Where the receiver was when the pass was decided (the end of the tick before), against the passer then.
          if (prevBreakaway !== null && prevBreakaway.clear && prevBreakaway.id === e.playerId
            && (prevBreakaway.mates.get(e.otherId) ?? Infinity) < prevBreakaway.rx - BREAKAWAY_BEHIND) c.breakawayBackPasses++;
          openPass = { from: e.playerId, to: e.otherId, side: from?.side ?? e.side ?? 'home', tick, point, group };
          break;
        }
        case 'release': {
          lastRel = { side: e.side, kind: e.detail.kind };
          if (e.detail.kind !== 'shot' || e.playerId === null) break;
          c.attempts++;
          {
            // Real-world scale (Task 13b): release speed by type.
            const v = Math.hypot(e.detail.vel.x, e.detail.vel.y, e.detail.vel.z) * MPH, t = e.detail.shotType;
            if (t === 'wrist') { c.shotsWrist++; c.mphWrist += v; c.maxMphWrist = Math.max(c.maxMphWrist, v); }
            else if (t === 'slap') { c.shotsSlap++; c.mphSlap += v; c.maxMphSlap = Math.max(c.maxMphSlap, v); }
            else if (t === 'oneTimer') { c.shotsOneTimer++; c.mphOneTimer += v; c.maxMphOneTimer = Math.max(c.maxMphOneTimer, v); }
            else if (t === 'backhand') { c.shotsBackhand++; c.mphBackhand += v; c.maxMphBackhand = Math.max(c.maxMphBackhand, v); }
          }
          if (e.detail.shotType === 'backhand') c.attemptsBackhand++;
          // Task 8b: its source (the shooter's situation on the tick before he let it go: carrierMind) and whether a checker
          // was within stick reach of him then.
          if (prevShooter !== null && prevShooter.id === e.playerId) {
            if (prevShooter.near <= TUNING.shot.rushed.reach) c.attemptsInReach++;
            const far = prevShooter.dNet >= TUNING.options.farShot;
            c[prevShooter.mode === 'break' ? 'attemptsBreakaway' : prevShooter.mode === 'odd' ? (far ? 'attemptsOddManFar' : 'attemptsOddManClose')
              : prevShooter.mode === 'low' ? (far ? 'attemptsLowFar' : 'attemptsLowClose') : prevShooter.mode === 'normal' ? (far ? 'attemptsNormalFar' : 'attemptsNormalClose') : 'attemptsOther']++;
            // Close-out: a far shot in normal play with no teammate at the net or in the goalie's sight line is unscreened.
            if (prevShooter.mode === 'normal' && far && !prevShooter.front) c.attemptsNormalFarBare++;
          } else c.attemptsOther++;
          const s = skaterById(st, e.playerId);
          if (s && (s.slot === 'LD' || s.slot === 'RD')) c.defenceAttempts++;
          if (lastSave !== null && e.side === lastSave.attack && tick - lastSave.tick <= REBOUND_TICKS) c.reboundChances++;
          if (ozone !== null && e.side === ozone.side) c.ozoneAttempts++;
          if ((lastBehind.get(e.playerId) ?? -Infinity) >= tick - WRAP_TICKS) c.wrapAttempts++;
          break;
        }
        case 'tip':
          c.tips++;
          break;
        case 'save':
          c.saves++;
          // Task 8: what the save did with the puck.
          if (e.detail.kind === 'held') c.savesHeld++; else if (e.detail.kind === 'steered') c.savesSteered++; else c.savesRebound++;
          if (e.side !== null) lastSave = { attack: otherSide(e.side), tick };
          break;
        case 'goal':
          c.goals++;
          if (e.detail.rebound) c.goalsFromRebound++;
          if (e.detail.tippedFrom !== null) c.goalsFromTip++;
          // A puck its own side let go without shooting (a pass, rim, dump or clear) that went in with no shot.
          if (e.detail.releaseTick === null && lastRel !== null && lastRel.kind !== 'shot' && lastRel.side === e.side) c.passGoals++;
          break;
        case 'battle':
          if (DECIDED.has(e.detail.how) && e.playerId !== null) { c.battlesDecided++; openBattles.push({ winner: e.playerId, tick }); }
          break;
        case 'contestEnd': {
          if (e.detail.kind === 'looseRace' && e.detail.result === 'won' && prevPuck !== null
            && Math.hypot(st.puck.pos.x - prevPuck.x, st.puck.pos.y - prevPuck.y) - prevPuck.speed * DT > RACE_JUMP_MAX) c.raceJumpTicks++;
          if (e.detail.kind !== 'boardBattle') break;
          if (NO_WINNER.has(e.detail.result)) c.battlesNoWinner++;
          if (e.detail.puck === 'toWinner') {
            c.battleToWinner++;
            const id = e.detail.contestId;
            const b = events.find((x) => x.type === 'battle' && x.detail.contestId === id);
            if (b !== undefined && b.playerId !== null && st.carrierId === b.playerId) c.battleToWinnerIsWinner++;
          }
          break;
        }
        case 'hit':
          if (e.detail.result === 'landed') {
            c.hitsLanded++;
            // Task 9: a landed hit has a degree; only a knockdown puts him down.
            if (e.detail.degree === 'knockdown') c.hitsKnockdown++;
          }
          break;
        default:
          break;
      }
    }
  }

  function afterEvents(st: GameState): void {
    const tick = st.tick, live = st.phase === 'live', carrier = st.carrierId;
    // passes: completed when the next carrier (not the passer on the pass's own tick) is the receiver; a point pass
    // counts as completed only if the puck stayed in the zone until he took it
    if (openPass !== null && openPass.point && rxOf(st, openPass.side, st.puck.pos.x) <= KEPT_IN_RX) openPass.point = false;
    if (openPass !== null) {
      if (!live) openPass = null;
      else if (carrier !== null && (tick > openPass.tick || carrier !== openPass.from)) {
        if (carrier === openPass.to) {
          c.passesCompleted++;
          if (openPass.point) {
            c.pointPassesCompleted++;
            if (openPass.group === 'open') c.pointPassesOpenCompleted++; else if (openPass.group === 'low') c.pointPassesLowCompleted++;
          }
        }
        openPass = null;
      }
    }
    if (openPoint !== null) {
      if (rxOf(st, openPoint.side, st.puck.pos.x) <= KEPT_IN_RX) openPoint = null;
      else if (!live || tick - openPoint.tick >= POINT_PASS_TICKS || (carrier !== null && (tick > openPoint.tick || carrier !== openPoint.from))) {
        c.pointPassesKept++;
        openPoint = null;
      }
    }
    if (lastSave !== null) {
      const cs = skaterById(st, carrier);
      if (!live || (cs !== undefined && cs.side !== lastSave.attack) || tick - lastSave.tick > REBOUND_TICKS) lastSave = null;
    }
    for (let i = openBattles.length - 1; i >= 0; i--) {
      const b = openBattles[i]!;
      if (carrier !== null) { if (carrier === b.winner) c.battleWinnerCameAway++; openBattles.splice(i, 1); }
      else if (!live || tick - b.tick >= CAME_AWAY_TICKS) openBattles.splice(i, 1);
    }
  }

  function skaters(st: GameState): void {
    const tick = st.tick, live = st.phase === 'live';
    for (const s of st.skaters) {
      if (!s.onIce) continue;
      const speed = speedOf(s.vel);
      if (live) {
        // Real-world scale (Task 13b): his speed held over the last SUSTAIN_TICKS, and his bursts over 20 and 22 mph.
        let r = rings.get(s.id);
        if (r === undefined) { r = { v: new Float64Array(SUSTAIN_TICKS), i: 0, n: 0, b20: false, b22: false }; rings.set(s.id, r); }
        // Task 14: skating speed is read on his feet (a man knocked down slides at whatever the hit gave him), and a
        // burst is a speed sustained over the threshold for SUSTAIN_TICKS (NHL EDGE: "a sustained speed above a given
        // threshold"), not one tick above it.
        if (s.downT > 0) r.n = 0;
        else {
          r.v[r.i] = speed; r.i = (r.i + 1) % SUSTAIN_TICKS; if (r.n < SUSTAIN_TICKS) r.n++;
          let lo = 0;
          if (r.n === SUSTAIN_TICKS) { lo = Infinity; for (let k = 0; k < SUSTAIN_TICKS; k++) if (r.v[k]! < lo) lo = r.v[k]!; if (lo * MPH > c.fastestMph) c.fastestMph = lo * MPH; }
          const held = lo * MPH, mph = speed * MPH;
          if (held > 20 && !r.b20) { c.bursts20++; r.b20 = true; } else if (mph < 19) r.b20 = false;
          if (held > 22 && !r.b22) { c.bursts22++; r.b22 = true; } else if (mph < 21) r.b22 = false;
        }
      } else { const r = rings.get(s.id); if (r !== undefined) r.n = 0; }
      const p = prev.get(s.id);
      const before = p !== undefined && p.tick === tick - 1 ? p : null;
      const i = st.skaters.indexOf(s);
      const plan = st.plans[i]!;
      const spot = plan.follow === 'spot';
      if (live) {
        for (const g of [st.goalies.home, st.goalies.away]) {
          if (Math.hypot(s.pos.x - g.pos.x, s.pos.y - g.pos.y) < GOALIE_RADIUS + (radius.get(s.id) ?? 0.38) - 1e-6) c.goalieOverlapTicks++;
        }
      }
      if (live && counted(st, s)) {
        c.skaterTicks++;
        if (spot) c.spotTicks++;
        if (speed < STATIONARY_SPEED) c.stationaryTicks++;
        const ownTop = topSpeed.get(s.id) ?? Infinity;
        if (speed < CRUISE_SHARE * ownTop) c.cruiseTicks++; else if (speed < TOP_SPEED_SHARE * ownTop) c.hardTicks++;
        if (speed >= TOP_SPEED_SHARE * (topSpeed.get(s.id) ?? Infinity)) {
          c.topSpeedTicks++;
          // Task 10 close-out ruling 2: a sprint run counts only free skating: not while he is in an engagement or a
          // contest (a tick there ends the run).
          if (s.contestId === null && !st.engagements.some((e) => e.a === s.id || e.b === s.id)) {
            c.sprintRunTicks++;
            if (lastTop.get(s.id) !== tick - 1) c.sprintRuns++;
            lastTop.set(s.id, tick);
          }
        }
        if (before !== null) {
          if (speed >= GLIDE_MIN_SPEED && Math.abs(speed - before.speed) < GLIDE_MAX_ACCEL * DT) c.glideTicks++;
          if (spot && Math.hypot(s.target.x - before.tx, s.target.y - before.ty) > RETARGET_M) c.retargets++;
        }
        // Backward skating: mode backward while moving (a man standing on his spot, shuffling within a few centimetres
        // of it, is standing still, counted by stationaryTicks; Task 6, when point men started holding the line longer).
        if (st.possession === s.side) { c.ticksWithPuck++; if (s.mode === 'backward' && speed >= STATIONARY_SPEED) c.backwardTicksWithPuck++; }
      }
      if (p === undefined) prev.set(s.id, { tick, speed, tx: s.target.x, ty: s.target.y });
      else { p.tick = tick; p.speed = speed; p.tx = s.target.x; p.ty = s.target.y; }
    }
  }

  /** Jobs: a team never has two men on the same job; the net-front defender has inside position on his man. */
  function jobs(st: GameState): void {
    if (st.phase !== 'live') return;
    for (const side of ['home', 'away'] as const) {
      const seen = new Set<string>();
      let dup = false;
      st.skaters.forEach((s, i) => {
        if (!s.onIce || s.side !== side) return;
        const plan = st.plans[i]!;
        const job = plan.job;
        if (!UTILITY.has(job)) { if (seen.has(job)) dup = true; seen.add(job); }
        // Task 10: how far a covering defender (a marking job following a man) is from his man, and when that man is
        // within COVER_NEAR of the net the defender defends.
        if (COVERING.has(job) && plan.follow === 'man' && plan.markId !== null) {
          const m = skaterById(st, plan.markId);
          if (m !== undefined && m.onIce) {
            const d = Math.hypot(m.pos.x - s.pos.x, m.pos.y - s.pos.y);
            c.coverTicks++; c.coverDist += d;
            if (Math.hypot(m.pos.x + st.attackDir[side] * RINK.goalLineX, m.pos.y) <= COVER_NEAR) { c.coverNearTicks++; c.coverNearDist += d; }
          }
        }
        if (job !== 'dNet' || plan.markId === null) return;
        const m = skaterById(st, plan.markId);
        if (m === undefined || Math.hypot(m.pos.x - s.pos.x, m.pos.y - s.pos.y) > NET_FRONT_MAN) return;
        c.netFrontDefenderTicks++;
        const nx = -st.attackDir[side] * RINK.goalLineX;
        const nearer = Math.hypot(s.pos.x - nx, s.pos.y) < Math.hypot(m.pos.x - nx, m.pos.y);
        if (nearer && Math.hypot(m.pos.x - s.pos.x, m.pos.y - s.pos.y) <= NET_FRONT_INSIDE) c.netFrontDefenderInside++;
      });
      if (dup) c.duplicateJobTicks++;
    }
  }

  function zonePlay(st: GameState): void {
    const live = st.phase === 'live', S = st.possession;
    const active = live && S !== null && rxOf(st, S, st.puck.pos.x) > RINK.blueLineX;
    if (!active) ozone = null;
    else if (ozone === null || ozone.side !== S) { ozone = { side: S, k: 0 }; c.ozonePossessions++; }
    else ozone.k++;
    const cs = skaterById(st, st.carrierId);
    if (live && cs !== undefined && rxOf(st, cs.side, cs.pos.x) > RINK.blueLineX) {
      c.ozoneCarrierTicks++;
      for (const o of st.skaters) {
        if (o.onIce && o.side !== cs.side && o.downT === 0 && Math.hypot(o.pos.x - cs.pos.x, o.pos.y - cs.pos.y) <= CARRIER_PRESSED) { c.ozoneCarrierPressed++; break; }
      }
    }
    if (ozone !== null) {
      c.ozoneTicks++;
      if (ozone.k % OZONE_SAMPLE_EVERY === 0 && cs !== undefined && cs.side === ozone.side) ozoneSample(st, ozone.side, cs);
    }
    // behind the net
    if (live && cs !== undefined && rxOf(st, cs.side, cs.pos.x) > BEHIND_RX && Math.abs(cs.pos.y) < BEHIND_Y) {
      if (behind !== null && behind.id === cs.id) behind.ticks++;
      else behind = { id: cs.id, ticks: 1 };
      if (behind.ticks === BEHIND_TICKS) c.behindNetPossessions++;
      if (behind.ticks >= BEHIND_TICKS) lastBehind.set(cs.id, st.tick);
    } else behind = null;
  }

  /**
   * The carrier's decisions: a decision is a tick on which his plan was written (carrierPlan.tick is this tick); a flip
   * is one whose kind or carry lane differs from his plan on the tick before. Also notes whether the carrier is on a
   * breakaway (options.ts readSituation: a clear path to the net past his own blue line, nobody within 4 m of him)
   * for the next tick's passes.
   */
  let prevShooter: { id: string; mode: string; dNet: number; near: number; front: boolean; pressure: number } | null = null;
  function carrierMind(st: GameState): void {
    const plan = st.phase === 'live' ? st.carrierPlan ?? null : null;
    if (plan !== null && plan.tick === st.tick) {
      c.carrierDecisions++;
      if (prevPlan !== null && prevPlan.id === plan.id && (prevPlan.kind !== plan.kind || prevPlan.lane !== plan.lane)) c.carrierFlips++;
    }
    prevPlan = plan === null ? null : { id: plan.id, kind: plan.kind, lane: plan.lane };
    const cs = st.phase === 'live' ? skaterById(st, st.carrierId) : undefined;
    if (cs === undefined) { prevBreakaway = null; prevShooter = null; return; }
    const rx = rxOf(st, cs.side, cs.pos.x);
    const sit = readSituation(st, cs);
    let near = Infinity;
    for (const o of st.skaters) if (o.onIce && o.side !== cs.side && o.downT === 0) near = Math.min(near, Math.hypot(o.pos.x - cs.pos.x, o.pos.y - cs.pos.y));
    // A teammate in front: within NET_NEAR (4 m) of the centre of the net he attacks, or within 0.6 m of the line from the
    // puck to the goalie and 0.8 to 4 m out from him (the screen's geometry, goalie.ts screenedOnLine).
    let front = false;
    {
      const nx = st.attackDir[cs.side] * RINK.goalLineX, gl = st.goalies[otherSide(cs.side)].pos;
      const lx = gl.x - st.puck.pos.x, ly2 = gl.y - st.puck.pos.y, ll = Math.hypot(lx, ly2) || 1;
      for (const k of st.skaters) {
        if (!k.onIce || k.side !== cs.side || k === cs || k.downT > 0) continue;
        if (Math.hypot(k.pos.x - nx, k.pos.y) < NET_NEAR) { front = true; break; }
        const dx = k.pos.x - gl.x, dy = k.pos.y - gl.y, along = -(dx * lx + dy * ly2) / ll;
        if (along >= 0.8 && along <= 4 && Math.abs(dx * ly2 - dy * lx) / ll < 0.6) { front = true; break; }
      }
    }
    prevShooter = { id: cs.id, mode: sit.breakaway ? 'break' : sit.oddMan ? 'odd' : sit.behindNet ? 'behind' : sit.pressuredLow ? 'low' : 'normal', dNet: Math.hypot(RINK.goalLineX - sit.rx, sit.ly), near, front, pressure: sit.pressure };
    const clear = sit.breakaway;
    // A decision point in normal mode (no situation rule applies), sampled on the brain's cadence: the share of the
    // draw its most likely kind of option gets.
    // (Final-review fix 1: not while he shields it in a battle's protect stage: he makes no decision then, brain.ts, and
    // protect is all his list holds. Those stages were rare along the boards; in open ice they are common.)
    if (st.tick % BRAIN_INTERVAL_TICKS === 0 && !sit.breakaway && !sit.oddMan && !sit.behindNet && !sit.pressuredLow && !shieldingInBattle(st, cs)) {
      const me = defs.get(cs.id)!;
      // (Task 11: with his team's tactics, as the brain values them.)
      listOptions(st, me, defs, optionScratch, undefined, setup[cs.side].tactics);
      c.normalDecisionPoints++;
      // Before the kind cap (Task 6 review): certain when one kind gets over 0.97 of the draw; the cap binds when that
      // happens with another kind on the list.
      if (topKindShare(optionScratch, me, sit, st.carrierPlan) > 0.97 + 1e-9) {
        c.normalCertain++;
        if (new Set(optionScratch.map((o) => o.kind)).size > 1) c.normalCapBinds++;
      }
    }
    const mates = new Map<string, number>();
    if (clear) for (const m of st.skaters) if (m.onIce && m.side === cs.side && m !== cs) mates.set(m.id, rxOf(st, m.side, m.pos.x));
    prevBreakaway = { id: cs.id, rx, clear, mates };
  }

  function bodies(st: GameState): void {
    const next = new Map<string, number>(), nextFree = new Map<string, number>();
    if (st.phase === 'live') {
      const home = st.skaters.filter((s) => s.onIce && s.side === 'home'), away = st.skaters.filter((s) => s.onIce && s.side === 'away');
      for (const a of home) for (const b of away) {
        const reach = (radius.get(a.id) ?? 0.4) + (radius.get(b.id) ?? 0.4) + CONTACT_SLACK;
        if (Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) >= reach) continue;
        const key = `${a.id}|${b.id}`;
        const run = (contacts.get(key) ?? 0) + 1;
        if (run === CONTACT_TICKS) c.contactOver03++;
        next.set(key, run);
        // Task 10: the same run with neither steered by a contest (it starts again after one), and whether, on its 10th
        // tick, the two are engaged with each other.
        const freeRun = !steered(st, a) && !steered(st, b) ? (freeContacts.get(key) ?? 0) + 1 : 0;
        if (freeRun === CONTACT_TICKS) {
          // Task 10 close-out ruling 5: a man already engaged with someone else, or in a staged contest, cannot take this
          // engagement: such a contact is left out.
          // (Task 7: engaged with each other, or in a recorded contact touching now.)
          const withEach = st.engagements.some((e) => (e.a === a.id && e.b === b.id) || (e.a === b.id && e.b === a.id))
            || st.contacts.some((k) => k.lastTick === st.tick && ((k.a === a.id && k.b === b.id) || (k.a === b.id && k.b === a.id)));
          const taken = !withEach && (a.contestId !== null || b.contestId !== null || st.engagements.some((e) => e.a === a.id || e.b === a.id || e.a === b.id || e.b === b.id));
          if (!taken) { c.contactOver03Free++; if (withEach) c.contactOver03Engaged++; }
        }
        if (freeRun > 0) nextFree.set(key, freeRun);
      }
    }
    contacts = next;
    freeContacts = nextFree;
  }

  /**
   * The carried puck: a live tick with a carrier counts (carryTicks), and is on the wrong side when the puck is not on
   * his shooting side of his facing (cross(facing, puck - him) * handSign < 0). A tick on which someone takes a loose
   * puck (tryPickup or an interception: no contest ended that tick, as contest hand-overs have their own measures): how
   * far the puck moved beyond its own travel that tick (pickupSnapMax, the largest). Call before puck(), which moves
   * prevPuck on.
   */
  let prevCarry: { id: string; x: number; y: number } | null = null;
  function carry(st: GameState, events: readonly GameEvent[]): void {
    const live = st.phase === 'live';
    const cs = live ? skaterById(st, st.carrierId) : undefined;
    // carryStepMax (Task 8 review, Minor 3): the furthest a puck moved in a tick while the same man carried it.
    if (cs !== undefined) {
      if (prevCarry !== null && prevCarry.id === cs.id) { const d = Math.hypot(st.puck.pos.x - prevCarry.x, st.puck.pos.y - prevCarry.y); if (d > c.carryStepMax) c.carryStepMax = d; }
      prevCarry = { id: cs.id, x: st.puck.pos.x, y: st.puck.pos.y };
    } else prevCarry = null;
    if (cs !== undefined) {
      c.carryTicks++;
      const dx = st.puck.pos.x - cs.pos.x, dy = st.puck.pos.y - cs.pos.y;
      if ((Math.cos(cs.facing) * dy - Math.sin(cs.facing) * dx) * (shoots.get(cs.id) ?? 1) < 0) c.carryWrongSide++;
      if (wasLoose && prevPuck !== null && prevPuck.live && !events.some((e) => e.type === 'contestEnd')) {
        const move = Math.hypot(st.puck.pos.x - prevPuck.x, st.puck.pos.y - prevPuck.y) - prevPuck.speed * DT;
        if (move > c.pickupSnapMax) c.pickupSnapMax = move;
      }
    }
    wasLoose = live && cs === undefined;
  }

  /** The carrier protecting now: who, since which tick, and whether he has been engaged. */
  let protecting: { id: string; tick: number; engaged: boolean } | null = null;
  const PROTECT_TICKS = ticksOf(3);
  function protect(st: GameState): void {
    const plan = st.phase === 'live' ? st.carrierPlan ?? null : null;
    const cs = plan !== null && plan.kind === 'protect' && plan.id === st.carrierId ? skaterById(st, plan.id) : undefined;
    if (cs === undefined) {
      if (protecting !== null && protecting.engaged) { c.protectSpells++; c.protectEngaged++; }
      protecting = null;
      return;
    }
    if (protecting === null || protecting.id !== cs.id) protecting = { id: cs.id, tick: st.tick, engaged: false };
    if (protecting.engaged || st.tick - protecting.tick > PROTECT_TICKS) return;
    let engaged = false;
    if (cs.contestId !== null) {
      const ct = st.contests.find((k) => k.id === cs.contestId);
      if (ct !== undefined && ct.participants.some((id) => skaterById(st, id)?.side !== cs.side)) engaged = true;
    }
    // (Contact and flow, Task 9: an opponent's body touching his, a contact of state.contacts this tick, not a man near him.)
    if (!engaged) for (const k of st.contacts) {
      if (k.lastTick !== st.tick || (k.a !== cs.id && k.b !== cs.id)) continue;
      if (skaterById(st, k.a === cs.id ? k.b : k.a)?.side !== cs.side) { engaged = true; break; }
    }
    if (engaged) protecting.engaged = true;
    else if (st.tick - protecting.tick === PROTECT_TICKS) c.protectSpells++; // 3 s protecting and nobody on him
  }

  const bladeAt = { x: 0, y: 0 };
  function puck(st: GameState, events: readonly GameEvent[]): void {
    const live = st.phase === 'live', p = st.puck, speed = speedOf(p.vel);
    const cs = live ? skaterById(st, st.carrierId) : undefined;
    // Task 8: on a tick with a save or a tip (the puck is moved to where it met the goalie or the stick), it moves no
    // further than its speed before the tick allows (with 0.05 m slack).
    // (A shot released on the same tick moves at its release speed.)
    if (live && prevPuck !== null && prevPuck.live && events.some((e) => e.type === 'save' || e.type === 'tip')) {
      let v = prevPuck.speed3;
      for (const e of events) if (e.type === 'release') v = Math.max(v, Math.hypot(e.detail.vel.x, e.detail.vel.y, e.detail.vel.z));
      if (Math.hypot(p.pos.x - prevPuck.x, p.pos.y - prevPuck.y) > v * DT + 0.05) c.saveJumpTicks++;
    }
    if (live && prevPuck !== null && prevPuck.live) {
      // Its speed this tick: before and after it, a release's (a pass or shot let go and stopped, deflected or taken on the
      // same tick moved at its release speed), and a carrier's.
      let vmax = Math.max(prevPuck.speed, speed, cs !== undefined ? speedOf(cs.vel) : 0);
      for (const e of events) if (e.type === 'release') vmax = Math.max(vmax, Math.hypot(e.detail.vel.x, e.detail.vel.y));
      // A puck a contest knocked loose this tick moved at its loose speed (it may have slowed off a post or a body since).
      for (const e of events) if (e.type === 'contestEnd' && e.detail.looseSpeed !== undefined) vmax = Math.max(vmax, e.detail.looseSpeed);
      const move = Math.hypot(p.pos.x - prevPuck.x, p.pos.y - prevPuck.y);
      let excess: number, limit = JUMP_SLACK;
      if (cs !== undefined && cs.id === prevPuck.carrier) {
        // Carried on: as fast as he skates, plus the blade's swing (game.ts carryPuck).
        excess = move - vmax * DT - CARRY_TURN;
      } else if (cs !== undefined) {
        // A hand-over: how far it moved beyond its speed plus how far it still is from his blade (where it is carried to).
        const b = bladePos(cs.pos, cs.facing, shoots.get(cs.id) === 1 ? 'L' : 'R', bladeAt);
        excess = Math.max(0, move - vmax * DT) + Math.hypot(b.x - p.pos.x, b.y - p.pos.y);
        limit = HAND_OVER;
      } else {
        // (Task 12 close-out: a board battle's winner coming away with it moves it toward his blade a carried step a tick
        // (board-battle.ts holdPuck: his speed times DT plus BLADE_TURN, 0.2 m), with no carrier yet: read as a carry. On
        // seed 1 after the close-out the first such step, 0.21 m, met the back of the net and slowed to 3.6 m/s within the tick.)
        const bb = st.contests.find((k) => k.kind === 'boardBattle' && k.stage === 'resolve');
        let w = bb !== undefined && bb.kind === 'boardBattle' && bb.roles.winner !== null ? skaterById(st, bb.roles.winner) : undefined;
        // Task 14: the same on the tick that battle ends with the puck squirting off his blade (beyond the hand-over
        // reach, board-battle.ts HAND_OVER): its last carried step was made this tick, before the contest was removed.
        if (w === undefined) for (const e of events) if (e.type === 'contestEnd' && e.detail.kind === 'boardBattle' && e.detail.winnerId !== null && e.detail.puck === 'unchanged') w = skaterById(st, e.detail.winnerId);
        // Task 14: and on the tick a carrier loses it (a hit, a poke): the puck made its last carried step on his blade
        // this tick before it came loose (one such tick in 300 games read 0.051 m over its loose speed).
        const lost = prevPuck.carrier !== null ? skaterById(st, prevPuck.carrier) : undefined;
        excess = w !== undefined ? move - Math.max(vmax, speedOf(w.vel)) * DT - CARRY_TURN
          : lost !== undefined ? move - Math.max(vmax, speedOf(lost.vel)) * DT - CARRY_TURN : move - vmax * DT;
      }
      if (excess > limit + 1e-9) c.puckJumpTicks++;
      if (excess > maxJump) maxJump = excess;
    }
    prevPuck = { x: p.pos.x, y: p.pos.y, speed, speed3: Math.hypot(p.vel.x, p.vel.y, p.vz), live, carrier: cs !== undefined ? cs.id : null };
  }

  /**
   * Task 8 fix round 2. Net-front holds: a skater's spell with job netFront (a net-front battle, job `contest`, continues
   * it) that ends while play is live and his team's committed phase is still ozone; long when it lasted NET_FRONT_LONG s
   * or more (the median hold is NET_FRONT_LONG or more when over half are long). `netFrontPassEnds` (and its long ones):
   * those of the spells that end because he is receiving a pass, one on its way to him or one made to him during the
   * spell that he has taken (owner-approved 2026-12-03: the guard leaves them out). Saves of shots from POINT_SHOT m or more:
   * whether an attacker stood within NET_NEAR m of the net centre on the tick before.
   */
  const nfSince = new Map<number, number>();
  /** The tick of the last pass made to each skater (by id). */
  const nfPassTo = new Map<string, number>();
  let prevAtt: { side: Side; x: number; y: number }[] = [];
  let lastShotDist = 0;
  function netFront(st: GameState, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'pass' && e.detail.kind === 'pass' && e.otherId !== null) nfPassTo.set(e.otherId, st.tick);
      if (e.type === 'shot') lastShotDist = e.detail.distance;
      if (e.type !== 'save' || e.side === null || lastShotDist < POINT_SHOT) continue;
      const att = otherSide(e.side), nx = -st.attackDir[e.side] * RINK.goalLineX;
      c.pointShotSaves++;
      if (prevAtt.some((k) => k.side === att && Math.hypot(k.x - nx, k.y) < NET_NEAR)) c.pointShotSavesNear++;
    }
    const live = st.phase === 'live';
    st.plans.forEach((p, i) => {
      const held = live && (p.job === 'netFront' || (nfSince.has(i) && p.job === 'contest'));
      if (held && !nfSince.has(i)) nfSince.set(i, st.tick);
      else if (!held && nfSince.has(i)) {
        if (live && st.teamPhase[st.skaters[i]!.side].phase === 'ozone') {
          const long = (st.tick - nfSince.get(i)!) * DT >= NET_FRONT_LONG;
          c.netFrontHolds++;
          if (long) c.netFrontHoldsLong++;
          // The spell ended because he is receiving a pass: one is on its way to him, or he has just taken one made to
          // him during the spell (owner-approved 2026-12-03: these are left out of the hold share).
          const id = st.skaters[i]!.id;
          if (st.pendingPass?.toId === id || (st.carrierId === id && (nfPassTo.get(id) ?? -Infinity) >= nfSince.get(i)!)) {
            c.netFrontPassEnds++;
            if (long) c.netFrontPassEndsLong++;
          }
        }
        nfSince.delete(i);
      }
    });
    prevAtt = [];
    for (const k of st.skaters) if (k.onIce) prevAtt.push({ side: k.side, x: k.pos.x, y: k.pos.y });
  }

  /**
   * Engagements, a battle's takeover counted once (owner-approved 2026-12-03; final re-review C, A5): an `engagement`
   * event is one engagement, except one that resumes a fight a battle took over. When a board battle or net-front battle
   * takes both men of an engagement (it ends `contest` with them in the same contest) and the same pair is engaged again
   * on the tick that battle ends or the next (RESUME_TICKS), the ride, the battle and the resumed engagement are one fight:
   * the resumed engagement is not counted again (`engagementsResumed` counts those left out). An engagement under 0.3 s
   * emits no event, so a takeover of one leaves nothing counted and the resumed one counts.
   */
  const takenOver = new Map<string, number>();
  const battleEnd = new Map<number, number>();
  function engagementCount(st: GameState, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'contestEnd' && (e.detail.kind === 'boardBattle' || e.detail.kind === 'netFront')) battleEnd.set(e.detail.contestId, st.tick);
      if (e.type !== 'engagement') continue;
      const key = e.detail.a < e.detail.b ? `${e.detail.a}|${e.detail.b}` : `${e.detail.b}|${e.detail.a}`;
      const start = st.tick - Math.round(e.detail.seconds / DT);
      const cid = takenOver.get(key), end = cid === undefined ? undefined : battleEnd.get(cid);
      if (end !== undefined && start >= end && start - end <= RESUME_TICKS) c.engagementsResumed++; else c.engagements++;
      takenOver.delete(key);
      if (e.detail.result === 'contest') {
        const a = skaterById(st, e.detail.a), b = skaterById(st, e.detail.b);
        if (a !== undefined && b !== undefined && a.contestId !== null && a.contestId === b.contestId) takenOver.set(key, a.contestId);
      }
    }
  }

  /**
   * Contact and flow (Task 1): the carrier in contact, standstill, open-ice battles, open-ice contact episodes, falls,
   * hits on the carrier, and cherry picking (the definitions of the plan's Task 1, the findings' section 1).
   */
  let standRun = 0;
  /** Board battles along the boards begun on a carrier (contest ids). */
  const carrierBattles = new Set<number>();
  /** The open-ice contact episode under way. */
  let oi: { id: string; ticks: number; moving: boolean; min: number; toBattle: boolean } | null = null;
  /** Each man down: his live ticks down so far (present while downT > 0); recent falls. */
  const downRun = new Map<string, number>();
  /** Each man down after a fall (begun on a live tick): every tick down so far. */
  const fallSpell = new Map<string, number>();
  const recentFalls: { id: string; tick: number; x: number; y: number; counted: boolean }[] = [];
  /** The carrier at the end of the last tick (for hits on the carrier). */
  let prevCarrierId: string | null = null;
  /** Each forward's run of ticks beyond the red line while their carrier is in our half. */
  const cherryRun = new Map<string, number>();
  const nearNetFront = (p: { x: number; y: number }): boolean => {
    for (const end of [1, -1]) {
      const nx = end * RINK.goalLineX;
      if (Math.hypot(p.x - nx, p.y) <= NET_FRONT_AREA && p.x * end <= RINK.goalLineX + NET_FRONT_BEHIND) return true;
    }
    return false;
  };
  const inEngagement = (st: GameState, id: string, kind?: string): boolean =>
    st.engagements.some((e) => (e.a === id || e.b === id) && (kind === undefined || e.kind === kind));
  const inContest = (st: GameState, id: string): GameState['contests'][number] | undefined => st.contests.find((k) => k.participants.includes(id));
  /** Touching an opponent this tick in a contact that cost either man something (not a brush: balance, turn, wind or grip). */
  const costs = (x: ContactAmounts): boolean => x.bal !== 0 || x.turn !== 0 || x.wind !== 0 || x.grip !== 0;
  const sideOf = (st: GameState, id: string): string | undefined => st.skaters.find((s) => s.id === id)?.side;
  const inContact = (st: GameState, id: string): boolean => st.contacts.some((k) => k.lastTick === st.tick && (k.a === id || k.b === id)
    && sideOf(st, k.a) !== sideOf(st, k.b) && (costs(k.amountsA) || costs(k.amountsB)));
  /** Adds the episode `e` to `to` if it is long enough to be one. */
  function countOi(e: NonNullable<typeof oi>, to: PlayCounters): void {
    if (e.ticks < OI_MIN_TICKS) return;
    to.oiEpisodes++;
    if (e.moving) { to.oiMoving++; if (e.min >= OI_MOVING) to.oiThrough++; if (e.min < STAND_SPEED) to.oiStopped++; }
    if (e.toBattle) to.oiToBattle++;
  }
  function endOi(): void {
    if (oi !== null) countOi(oi, c);
    oi = null;
  }
  /**
   * Contact and flow, Task 8: hits, marked contacts, finished checks, comparable contacts and who won them, the hits'
   * balance and knock bins, and contacts begun on a carrier by impulse (see PlayMeasures). Runs before flow, which moves
   * prevCarrierId on.
   */
  const strengthOf = (id: string): number => { const d = defs.get(id)!; return 0.4 * d.attrs.strength + 0.35 * d.attrs.balance + 0.25 * (d.weightKg - 60); };
  const seenOnsets = new Set<string>();
  function contactsSeen(st: GameState, events: readonly GameEvent[]): void {
    const finished = new Set<string>();
    for (const e of events) {
      if (e.type === 'hit') {
        c.hits++;
        const r = e.detail.contact;
        if (r === undefined) continue;
        finished.add(`${r.a}|${r.b}`);
        const x = e.otherId === r.a ? r.amountsA : r.amountsB;
        c[`balBin${Math.min(9, Math.max(0, Math.floor(x.bal * 10)))}` as PlayCounterKey]++;
        c[`knockBin${Math.min(9, Math.floor(Math.hypot(x.dvx, x.dvy) / 0.5))}` as PlayCounterKey]++;
      } else if (e.type === 'contact') {
        const r = e.detail;
        c.contactsMarked++;
        if (r.check) finished.add(`${r.a}|${r.b}`);
        if (r.impulse < TUNING.check.hitImpulse) continue;
        const a = skaterById(st, r.a), b = skaterById(st, r.b);
        if (a === undefined || b === undefined) continue;
        if ((a.downT > 0 && !r.fellA) || (b.downT > 0 && !r.fellB)) continue;
        if (r.landA.front < 0.3 || r.landB.front < 0.3) continue;
        // Each man's own speed toward the other before the knock (his velocity now less the knock).
        const ca = Math.max(0, (a.vel.x - r.amountsA.dvx) * r.n.x + (a.vel.y - r.amountsA.dvy) * r.n.y);
        const cb = Math.max(0, -((b.vel.x - r.amountsB.dvx) * r.n.x + (b.vel.y - r.amountsB.dvy) * r.n.y));
        if (ca > 0.75 * r.closing || cb > 0.75 * r.closing) continue;
        const sa = strengthOf(r.a), sb = strengthOf(r.b);
        if (Math.abs(sa - sb) < 8) continue;
        c.comparable++;
        if (sa > sb ? r.amountsA.bal < r.amountsB.bal : r.amountsB.bal < r.amountsA.bal) c.comparableStrongerWon++;
      }
    }
    c.checksFinished += finished.size;
    if (st.phase !== 'live' && st.contacts.length === 0) return;
    for (const k of st.contacts) {
      if (k.sinceTick !== k.lastTick || k.lastTick < st.tick - 1 || k.closing < TUNING.contact.minClosing) continue;
      const key = `${k.a}|${k.b}|${k.sinceTick}`;
      if (seenOnsets.has(key)) continue;
      seenOnsets.add(key);
      const carrier = (id: string | null): boolean => id !== null && (id === k.a || id === k.b);
      if (!carrier(st.carrierId) && !carrier(prevCarrierId)) continue;
      const j = k.impulse < 150 ? 0 : k.impulse < 300 ? 1 : 2;
      c[`carrierJ${j}` as PlayCounterKey]++;
      if (k.puckLoose) c[`carrierJ${j}Lost` as PlayCounterKey]++;
    }
    if (seenOnsets.size > 4096) seenOnsets.clear();
  }
  function flow(st: GameState, events: readonly GameEvent[]): void {
    const live = st.phase === 'live';
    const cs = live ? skaterById(st, st.carrierId) : undefined;
    if (live) {
      // events: open-ice battles and board battles begun on a carrier; hits on the carrier of the tick before
      for (const e of events) {
        if (e.type === 'contestStart' && e.detail.kind === 'boardBattle') {
          // Classed by where it began (board-battle.ts start: the puck more than triggerBoards off the boards), so a battle
          // begun and ended on the same tick (no longer in st.contests) is classed as one still running is.
          // (Task 9 fix round 1: by position only, not by data.openIce, which nothing sets any more: the puck where the
          // contests saw it, i.e. at the end of the tick before (the event's spot on the first tick observed).)
          const openIce = distToBoards(battlePuckSeen ? battlePuck : e.pos) > TUNING.boardBattle.triggerBoards;
          if (openIce) c.openIceBattles++;
          else if (e.detail.participants.some((id) => id === st.carrierId || id === prevCarrierId)) { c.boardBattlesOnCarrier++; carrierBattles.add(e.detail.contestId); }
        }
        if (e.type === 'hit' && e.otherId !== null && e.otherId === prevCarrierId) {
          c.hitsOnCarrier++;
          if (events.some((x) => x.type === 'turnover' && x.detail.how === 'hit' && x.playerId === e.playerId && x.otherId === e.otherId)) c.hitsOnCarrierLoose++;
        }
      }
      for (const ct of st.contests) if (carrierBattles.has(ct.id)) c.boardBattleOnCarrierTicks++;
      // the carrier in contact: in a contest, an engagement, or a contact touching this tick (Task 5)
      const ct = cs !== undefined ? inContest(st, cs.id) : undefined;
      const engaged = cs !== undefined && (ct !== undefined || inEngagement(st, cs.id) || inContact(st, cs.id));
      if (cs !== undefined && ct !== undefined && (ct.kind === 'boardBattle' || ct.kind === 'hit') && !ct.freeIds.includes(cs.id)) c.carrierSeatedTicks++;
      if (engaged) c.carrierEngagedTicks++;
      const feetBattle = cs === undefined ? st.contests.find((k) => k.kind === 'boardBattle' && k.data.holdsPuck) : undefined;
      if (engaged || feetBattle !== undefined) c.puckInBattleTicks++;
      // standstill
      let stand = false;
      if (st.puck.z <= 0 && speedOf(st.puck.vel) < STAND_SPEED) {
        if (cs !== undefined) stand = speedOf(cs.vel) < STAND_SPEED;
        else if (feetBattle !== undefined && feetBattle.kind === 'boardBattle') {
          const a = skaterById(st, feetBattle.roles.a), b = skaterById(st, feetBattle.roles.b);
          stand = a !== undefined && b !== undefined && speedOf(a.vel) < STAND_SPEED && speedOf(b.vel) < STAND_SPEED;
        }
      }
      if (stand) {
        const where = distToBoards(st.puck.pos) <= STAND_BOARDS ? 'boards' : nearNetFront(st.puck.pos) ? 'net' : 'open';
        c[where === 'boards' ? 'standBoardsTicks' : where === 'net' ? 'standNetTicks' : 'standOpenTicks']++;
        standRun++;
        if (standRun === STAND_SPELL) c.standSpells1s++;
        if (cs !== undefined) {
          if (where !== 'boards') {
            if (inEngagement(st, cs.id, 'ride')) c.standRideTicks++;
            if (ct !== undefined && ct.kind === 'boardBattle' && ct.data.openIce === true) c.standOpenBattleTicks++;
          }
          if (st.carrierPlan?.kind === 'protect' && ct === undefined && !inEngagement(st, cs.id)
            && !st.skaters.some((o) => o.onIce && o.side !== cs.side && o.downT === 0 && Math.hypot(o.pos.x - cs.pos.x, o.pos.y - cs.pos.y) <= SHIELD_ALONE)) c.standShieldAloneTicks++;
        }
      } else standRun = 0;
      // open-ice contact episodes
      let touching = false;
      if (cs !== undefined && distToBoards(cs.pos) > OI_BOARDS && !nearNetFront(cs.pos)) {
        touching = engaged;
        if (!touching) {
          const rc = radius.get(cs.id) ?? 0.4;
          for (const o of st.skaters) {
            if (!o.onIce || o.side === cs.side || o.downT > 0) continue;
            if (Math.hypot(o.pos.x - cs.pos.x, o.pos.y - cs.pos.y) < rc + (radius.get(o.id) ?? 0.4) + OI_REACH) { touching = true; break; }
          }
        }
      }
      if (cs === undefined || !touching || (oi !== null && oi.id !== cs.id)) endOi();
      if (cs !== undefined && touching) {
        const v = speedOf(cs.vel);
        if (oi === null) oi = { id: cs.id, ticks: 0, moving: v >= OI_MOVING, min: v, toBattle: false };
        oi.ticks++; oi.min = Math.min(oi.min, v);
        if (ct !== undefined && ct.kind === 'boardBattle' && ct.data.openIce === true) oi.toBattle = true;
      }
      // cherry picking: the defending team is the side without the puck's carrier
      if (cs !== undefined) {
        const D = otherSide(cs.side), crx = rxOf(st, cs.side, cs.pos.x);
        if (crx > 0) {
          let lastOpp = -Infinity;
          for (const o of st.skaters) if (o.onIce && o.side === cs.side) lastOpp = Math.max(lastOpp, rxOf(st, D, o.pos.x));
          let beyond = false, beyondLast = false, loiter = false;
          for (let k = 0; k < st.skaters.length; k++) {
            const f = st.skaters[k]!;
            if (!f.onIce || f.side !== D || f.leaving || !FORWARD_SLOTS.has(f.slot ?? '')) { cherryRun.delete(f.id); continue; }
            const frx = rxOf(st, D, f.pos.x);
            if (frx > 0) {
              beyond = true;
              if (frx > lastOpp) beyondLast = true;
              if (rxOf(st, D, f.vel.x) > -CHERRY_BACK && st.plans[k]!.job !== 'f1') loiter = true;
              const r = (cherryRun.get(f.id) ?? 0) + 1;
              cherryRun.set(f.id, r);
              if (r === CHERRY_SPELL) c.cherrySpells2s++;
            } else cherryRun.delete(f.id);
          }
          for (const f of st.skaters) if (f.side !== D) cherryRun.delete(f.id);
          c.cherryHalfTicks++; if (beyond) c.cherryHalfBeyond++; if (loiter) c.cherryHalfLoiter++;
          if (crx > CHERRY_ZONE_RX) { c.cherryZoneTicks++; if (beyond) c.cherryZoneBeyond++; }
          if (crx > CHERRY_LOW_RX) { c.cherryLowTicks++; if (beyondLast) c.cherryLowBeyondLast++; }
        } else cherryRun.clear();
      } else cherryRun.clear();
    } else { standRun = 0; endOi(); cherryRun.clear(); }
    // falls and time down: a fall is downT leaving 0 on a live tick; a spell's live ticks down (it ends when he is up)
    for (const s of st.skaters) {
      const spell = fallSpell.get(s.id);
      if (spell !== undefined) {
        if (!s.onIce) fallSpell.delete(s.id);
        else if (s.downT <= 0) {
          fallSpell.delete(s.id);
          c.minFallTicks = c.minFallTicks === 0 ? spell : Math.min(c.minFallTicks, spell);
          c.maxFallTicks = Math.max(c.maxFallTicks, spell);
        } else fallSpell.set(s.id, spell + 1);
      } else if (live && s.onIce && s.downT > 0 && !downRun.has(s.id)) fallSpell.set(s.id, 1);

      const run = downRun.get(s.id);
      if (s.downT <= 0) { if (run !== undefined) downRun.delete(s.id); continue; }
      if (!live || !s.onIce) { if (run === undefined) downRun.set(s.id, 0); continue; }
      if (run === undefined) {
        c.falls++;
        let near = false;
        for (const f of recentFalls) {
          if (f.id === s.id || st.tick - f.tick > FALL_NEAR_TICKS || Math.hypot(f.x - s.pos.x, f.y - s.pos.y) > FALL_NEAR_M) continue;
          near = true;
          if (!f.counted) { f.counted = true; c.fallsNearFall++; }
        }
        recentFalls.push({ id: s.id, tick: st.tick, x: s.pos.x, y: s.pos.y, counted: near });
        if (near) c.fallsNearFall++;
      }
      const n = (run ?? 0) + 1;
      downRun.set(s.id, n);
      c.downTicks++;
      if (n > c.maxDownTicks) c.maxDownTicks = n;
    }
    while (recentFalls.length > 0 && st.tick - recentFalls[0]!.tick > FALL_NEAR_TICKS) recentFalls.shift();
    for (const id of carrierBattles) if (!st.contests.some((k) => k.id === id)) carrierBattles.delete(id);
    prevCarrierId = live ? st.carrierId : null;
  }

  return {
    tick(st, events) {
      // A setup that ran to the safety limit (faceoff.ts FACEOFF_MAX_SECONDS) before the drop (Task 13b, review Minor 4).
      if (st.phase === 'faceoffSetup') setupTicks++;
      else { if (prevPhase === 'faceoffSetup' && st.phase === 'live' && setupTicks * DT >= FACEOFF_MAX_SECONDS - 1e-6) c.faceoffCapped++; setupTicks = 0; }
      prevPhase = st.phase;
      // (Task 7: a tick counts as engaged with an engagement, or with a contact between opponents touching for
      // CONTACT_TICKS ticks or more: a sustained contact.)
      if (st.phase === 'live') { c.liveTicks++; if (st.engagements.length > 0 || sustainedContact(st)) c.engagedTicks++; }
      // Task 14: the longest stretch of live play without a whistle, and how many stretches ran over four minutes.
      if (st.phase === 'live') { liveRun++; if (liveRun > c.longestLiveTicks) c.longestLiveTicks = liveRun; if (liveRun === LONG_LIVE_TICKS) c.liveOver240++; } else liveRun = 0;
      engagementCount(st, events);
      netFront(st, events);
      skaters(st);
      jobs(st);
      const wasOzone = ozone;
      zonePlay(st);
      // an attempt counts for the offensive-zone possession it ended, too
      const nowOzone = ozone;
      ozone = nowOzone ?? wasOzone;
      onEvents(st, events);
      ozone = nowOzone;
      afterEvents(st);
      carrierMind(st);
      bodies(st);
      carry(st, events);
      protect(st);
      puck(st, events);
      contactsSeen(st, events);
      flow(st, events);
      battlePuck.x = st.puck.pos.x; battlePuck.y = st.puck.pos.y; battlePuckSeen = true;
    },
    // An open-ice episode still under way when the observation ends is counted as it stands (Task 1 review, Minor 1).
    counters: () => { const out = { ...c }; if (oi !== null) countOi(oi, out); return out; },
    maxPuckJump: () => maxJump,
  };
}

const ratio = (a: number, b: number): number => (b === 0 ? 0 : a / b);

/** Of ten bins `<pre>0..9`: how many hold 2% or more of their total, and the largest one's share (Task 8). */
function binStats<K extends 'bal' | 'knock'>(c: PlayCounters, pre: 'balBin' | 'knockBin', k: K): Record<`${K}BinsFilled` | `${K}MaxBinShare`, number> {
  let total = 0, top = 0, filled = 0;
  for (let i = 0; i < 10; i++) total += c[`${pre}${i}` as PlayCounterKey];
  for (let i = 0; i < 10; i++) { const sh = ratio(c[`${pre}${i}` as PlayCounterKey], total); if (sh >= 0.02) filled++; top = Math.max(top, sh); }
  return { [`${k}BinsFilled`]: filled, [`${k}MaxBinShare`]: top } as Record<`${K}BinsFilled` | `${K}MaxBinShare`, number>;
}

export function measuresOf(games: { counters: PlayCounters; maxPuckJump: number }[]): PlayMeasures {
  const c = emptyCounters();
  for (const g of games) for (const k of PLAY_COUNTER_KEYS) addInto(c, k, g.counters[k] ?? 0);
  const n = games.length, perGame = (x: number): number => ratio(x, n), perTeam = (x: number): number => ratio(x, 2 * n);
  return {
    stationaryShare: ratio(c.stationaryTicks, c.skaterTicks),
    glideShare: ratio(c.glideTicks, c.skaterTicks),
    topSpeedShare: ratio(c.topSpeedTicks, c.skaterTicks),
    cruiseShare: ratio(c.cruiseTicks, c.skaterTicks), hardShare: ratio(c.hardTicks, c.skaterTicks),
    longestLiveSeconds: c.longestLiveTicks * DT, liveOver240PerGame: perGame(c.liveOver240), hardClearsPerGame: perGame(c.hardClears),
    sprintRunSeconds: ratio(c.sprintRunTicks * DT, c.sprintRuns),
    backwardShareWithPuck: ratio(c.backwardTicksWithPuck, c.ticksWithPuck),
    retargetShare: ratio(c.retargets, c.spotTicks),
    passCompletion: ratio(c.passesCompleted, c.passes),
    pointPassesPerGame: perGame(c.pointPasses),
    pointPassKeptShare: ratio(c.pointPassesKept, c.pointPasses),
    pointPassCompletion: ratio(c.pointPassesCompleted, c.pointPasses),
    pointPassesOpenPerGame: perGame(c.pointPassesOpen), pointPassOpenCompletion: ratio(c.pointPassesOpenCompleted, c.pointPassesOpen),
    pointPassesLowPerGame: perGame(c.pointPassesLow), pointPassLowCompletion: ratio(c.pointPassesLowCompleted, c.pointPassesLow),
    attemptsPerTeam: perTeam(c.attempts),
    defenceAttemptsPerTeam: perTeam(c.defenceAttempts),
    reboundChancesPerGame: perGame(c.reboundChances),
    battleWinnerCameAwayShare: ratio(c.battleWinnerCameAway, c.battlesDecided),
    battleToWinnerIsWinnerShare: ratio(c.battleToWinnerIsWinner, c.battleToWinner),
    battlesNoWinnerPerGame: perGame(c.battlesNoWinner),
    knockdownShare: ratio(c.hitsKnockdown, c.hitsLanded),
    ozoneSecondsPerPossession: ratio(c.ozoneTicks * DT, c.ozonePossessions),
    attemptsPerOzonePossession: ratio(c.ozoneAttempts, c.ozonePossessions),
    twoOpenShare: ratio(c.ozoneTwoOpen, c.ozoneSamples),
    dangerShadowedShare: ratio(c.ozoneDangerShadowed, c.ozoneSamples),
    behindNetPossessionsPerGame: perGame(c.behindNetPossessions),
    passesOutFrontPerGame: perGame(c.passesOutFront),
    wrapAttemptsPerGame: perGame(c.wrapAttempts),
    contactsOver03PerGame: perGame(c.contactOver03),
    puckJumpsPerGame: perGame(c.puckJumpTicks),
    maxPuckJump: games.reduce((a, g) => Math.max(a, g.maxPuckJump), 0),
    carrierPressedShare: ratio(c.ozoneCarrierPressed, c.ozoneCarrierTicks),
    fastestSkaterMph: ratio(games.reduce((a, g) => a + (g.counters.fastestMph ?? 0), 0), n), fastestSkaterMphMax: c.fastestMph,
    bursts20PerGame: perGame(c.bursts20), bursts22PerGame: perGame(c.bursts22),
    shotMphWrist: ratio(c.mphWrist, c.shotsWrist), shotMphSlap: ratio(c.mphSlap, c.shotsSlap), shotMphOneTimer: ratio(c.mphOneTimer, c.shotsOneTimer), shotMphBackhand: ratio(c.mphBackhand, c.shotsBackhand),
    shotMphMaxWrist: c.maxMphWrist, shotMphMaxSlap: c.maxMphSlap, shotMphMaxOneTimer: c.maxMphOneTimer, shotMphMaxBackhand: c.maxMphBackhand,
    carrierSeatedShare: ratio(c.carrierSeatedTicks, c.liveTicks), carrierEngagedShare: ratio(c.carrierEngagedTicks, c.liveTicks), puckInBattleShare: ratio(c.puckInBattleTicks, c.liveTicks),
    standstillShare: ratio(c.standBoardsTicks + c.standOpenTicks + c.standNetTicks, c.liveTicks),
    standstillOpenIceShare: ratio(c.standOpenTicks, c.liveTicks), standstillBoardsShare: ratio(c.standBoardsTicks, c.liveTicks), standstillNetFrontShare: ratio(c.standNetTicks, c.liveTicks),
    standstillSpells1sPerGame: perGame(c.standSpells1s), rideStandSecondsPerGame: perGame(c.standRideTicks * DT),
    shieldAloneStandSecondsPerGame: perGame(c.standShieldAloneTicks * DT), openBattleStandSecondsPerGame: perGame(c.standOpenBattleTicks * DT),
    openIceBattlesPerGame: perGame(c.openIceBattles), boardBattleOnCarrierSeconds: ratio(c.boardBattleOnCarrierTicks * DT, c.boardBattlesOnCarrier),
    carrierThroughContactShare: ratio(c.oiThrough, c.oiMoving), carrierStoppedInContactShare: ratio(c.oiStopped, c.oiMoving), contactToBattleShare: ratio(c.oiToBattle, c.oiEpisodes),
    fallsPerGame: perGame(c.falls), fallClusterShare: ratio(c.fallsNearFall, c.falls), meanDownSeconds: ratio(c.downTicks * DT, c.falls), maxDownSeconds: c.maxDownTicks * DT,
    minFallSeconds: c.minFallTicks * DT, maxFallSeconds: c.maxFallTicks * DT,
    hitPuckLooseShare: ratio(c.hitsOnCarrierLoose, c.hitsOnCarrier),
    cherryHalfShare: ratio(c.cherryHalfBeyond, c.cherryHalfTicks), cherryZoneShare: ratio(c.cherryZoneBeyond, c.cherryZoneTicks),
    cherryLowBeyondLastShare: ratio(c.cherryLowBeyondLast, c.cherryLowTicks), cherrySpells2sPerGame: perGame(c.cherrySpells2s),
    cherryLoiterShare: ratio(c.cherryHalfLoiter, c.cherryHalfTicks),
    strongerWinsShare: ratio(c.comparableStrongerWon, c.comparable),
    ...binStats(c, 'balBin', 'bal'), ...binStats(c, 'knockBin', 'knock'),
    puckLossByImpulse: [ratio(c.carrierJ0Lost, c.carrierJ0), ratio(c.carrierJ1Lost, c.carrierJ1), ratio(c.carrierJ2Lost, c.carrierJ2)],
  };
}

/** One game of `setup` played to the end under an observer: its counters and largest puck jump. */
export function observeGame(setup: GameSetup): { counters: PlayCounters; maxPuckJump: number } {
  const game = createGame(setup);
  const obs = createObserver(setup);
  while (!game.done) { game.step(); obs.tick(game.state, game.drainEvents()); }
  return { counters: obs.counters(), maxPuckJump: obs.maxPuckJump() };
}

const bySeed = new Map<number, { counters: PlayCounters; maxPuckJump: number }>();
const observeSeed = (seed: number): { counters: PlayCounters; maxPuckJump: number } => {
  let r = bySeed.get(seed);
  if (!r) { r = observeGame(gameSetup(seed)); bySeed.set(seed, r); }
  return r;
};

/** Plays `gameSetup(seed)` for each seed under an observer (each seed once per process). */
export function measureGames(seeds: number[]): PlayMeasures {
  return measuresOf(seeds.map(observeSeed));
}

/** Generated team pairs (teams 2k+1 v 2k+2, k = 1..CERTAINTY_PAIRS) for the certainty guards (Task 12 close-out). */
export const CERTAINTY_PAIRS = 6;
const pairCache = new Map<string, number>();
/**
 * Certainty before the cap (normalCertain / normalDecisionPoints) for each of CERTAINTY_PAIRS generated team pairs, games
 * seeds 1 and 2 pooled per pair, with tactics `t` for the home team (and the away team too with `both`) (Task 12
 * close-out ruling 1: read over many rosters, not one pair that happens to sit high). `pairs`: the first that many
 * pairs only (the fast suite's cheap version, Task 14b).
 */
export function pairCertainty(t: Partial<Tactics> = {}, both = false, pairs = CERTAINTY_PAIRS): number[] {
  const out: number[] = [];
  for (let k = 1; k <= pairs; k++) {
    const key = JSON.stringify([t, both, k]);
    let v = pairCache.get(key);
    if (v === undefined) {
      const home = generateTeam(2 * k + 1, 'A', 'AAA'), away = generateTeam(2 * k + 2, 'B', 'BBB');
      let a = 0, b = 0;
      for (const seed of [1, 2]) {
        const s: GameSetup = { home: { ...home, tactics: { ...home.tactics, ...t } }, away: both ? { ...away, tactics: { ...away.tactics, ...t } } : away, seed, chemistry: [] };
        const c = observeGame(s).counters; a += c.normalCertain; b += c.normalDecisionPoints;
      }
      v = a / b;
      pairCache.set(key, v);
    }
    out.push(v);
  }
  return out;
}

/** The same games' counters, summed field by field. */
export function countGames(seeds: number[]): PlayCounters {
  const c = emptyCounters();
  for (const r of seeds.map(observeSeed)) for (const k of PLAY_COUNTER_KEYS) addInto(c, k, r.counters[k]);
  return c;
}

// ---- one team's tactics (Task 11) ----

/**
 * One team's numbers, the ones its tactics move (Task 11), as sums over games. `side` is the team watched; rx is toward
 * the net it attacks.
 * - carryIns: its carrier takes the puck over the offensive blue line (the same man carrying on both ticks).
 *   dumpIns: a dump or a rim it releases in the neutral zone.
 * - ozonePossessions / ozoneTicks: as the play measures (its possession, the puck in the offensive zone), for it alone;
 *   ozoneLowTicks: of those, with the puck below the faceoff dots (rx > 21.03); lowPasses: a pass or rim it releases
 *   below the dots, a pass going to a teammate also below them (the cycle).
 * - shotsOnGoal / goals: its `shot` and `goal` events.
 * - attempts / pointAttempts (released from the point: above the tops of the circles, rx < 14) / defenceAttempts.
 * - forecheckTicks: live ticks 2 s or more into its committed forecheck phase (its men have taken their spots) with the opposing carrier deep in its offensive zone
 *   (below the far hash marks, rx > 21: where a forecheck is one man or two); forecheckTwoDeep: of those, with two or more of its forwards below the hash
 *   marks too; forecheckDeep: the number of them summed.
 * - dzoneCarrierTicks: live ticks with an opposing carrier in its own zone; dzoneCarrierPressed: one of its skaters
 *   (standing) within 3 m of him; dzoneCarrierTwo: two of them.
 * - allowedSlot / allowedPoint: the other side's attempts released in the slot (rx > 17, |ly| < 4.3, the shooter's
 *   frame) and from 11 m or more.
 * - behindSpells: an opposing carrier behind its net (beyond rx 27.43 of his attack, within 4 m of the middle) for
 *   1 s, or chased sooner; behindChased: of those, one of its skaters who was in front of the goal line when the
 *   spell began came behind it within 3 m of him in its first second (he went round after him; holding the post, a
 *   man stays in front of the goal line; a man who was back there already, following him or tied up, is no chase).
 * - pinches: one of its defencemen, standing in the offensive zone (rx > 6.62) with the puck loose there and more than
 *   TUNING.tactics.pinchDepth (3 m) deeper than him, is given the
 *   loose-puck job (chase or battleSupport) he did not hold; pinchesWithoutCover: of those, with no teammate holding job
 *   highForward nearer the blue line than the puck (each read from the tick before, when the jobs were handed out).
 */
export type TacticCounters = Record<TacticCounterKey, number>;
export type TacticCounterKey =
  | 'games' | 'carryIns' | 'dumpIns' | 'ozonePossessions' | 'ozoneTicks' | 'ozoneLowTicks' | 'lowPasses'
  | 'attempts' | 'shotsOnGoal' | 'goals' | 'pointAttempts' | 'defenceAttempts' | 'forecheckTicks' | 'forecheckTwoDeep' | 'forecheckDeep'
  | 'dzoneCarrierTicks' | 'dzoneCarrierPressed' | 'dzoneCarrierTwo' | 'allowedSlot' | 'allowedPoint' | 'behindSpells' | 'behindChased'
  | 'pinches' | 'pinchesWithoutCover' | 'ozoneLowSupportTicks' | 'pointShotSaves' | 'pointShotSavesNear';
const TACTIC_KEYS: readonly TacticCounterKey[] = [
  'games', 'carryIns', 'dumpIns', 'ozonePossessions', 'ozoneTicks', 'ozoneLowTicks', 'lowPasses',
  'attempts', 'shotsOnGoal', 'goals', 'pointAttempts', 'defenceAttempts', 'forecheckTicks', 'forecheckTwoDeep', 'forecheckDeep',
  'dzoneCarrierTicks', 'dzoneCarrierPressed', 'dzoneCarrierTwo', 'allowedSlot', 'allowedPoint', 'behindSpells', 'behindChased',
  'pinches', 'pinchesWithoutCover', 'ozoneLowSupportTicks', 'pointShotSaves', 'pointShotSavesNear',
];
const DOTS_RX = 21.03;
const HASH_RX = 21;
/** The forecheck is set (its men have had time to take their spots) this long (s) into the phase. */
const FORECHECK_SET = 2;
/** A carrier behind the net is chased with a man behind the goal line within this far (m) of him. */
const CHASED = 3;
/** ... within this long (s) of his getting there (a collapsing team's man waits 1.5 s at the post). */
const CHASE_WITHIN = 1;
/** An attempt from the point: released above the tops of the circles (rx under 14). */
const POINT_RX = 14;
const PUCK_JOBS = new Set(['chase', 'battleSupport', 'receive']);

/** Call `tick` after every `game.step()` with `game.drainEvents()`; `counters()` gives `side`'s TacticCounters for the game. */
export function createTacticObserver(setup: GameSetup, side: Side): { tick(state: GameState, events: readonly GameEvent[]): void; counters(): TacticCounters } {
  const c = Object.fromEntries(TACTIC_KEYS.map((k) => [k, 0])) as TacticCounters;
  c.games = 1;
  const opp = otherSide(side);
  const BLUE = RINK.blueLineX, GOAL = RINK.goalLineX;
  const isDslot = (s: SkaterState): boolean => s.slot === 'LD' || s.slot === 'RD';
  let prev: { carrier: string | null; puckRx: number; puckLy: number; live: boolean; jobs: string[]; rx: number[]; ly: number[]; down: boolean[]; onIce: boolean[] } | null = null;
  let inZone = false;
  let behind: { id: string; ticks: number; chased: boolean; front: Set<string> } | null = null;
  let lastShotDist = 0, nearBefore = false;
  return {
    tick(st, events) {
      const dir = st.attackDir[side], live = st.phase === 'live';
      for (const e of events) {
        if (e.type === 'shot') lastShotDist = e.detail.distance;
        if (e.type === 'save' && e.side === opp && lastShotDist >= POINT_SHOT) { c.pointShotSaves++; if (nearBefore) c.pointShotSavesNear++; }
      }
      nearBefore = st.skaters.some((k) => k.onIce && k.side === side && Math.hypot(k.pos.x - dir * GOAL, k.pos.y) < NET_NEAR);
      const prx = st.puck.pos.x * dir;
      const cs = live && st.carrierId !== null ? st.skaters.find((k) => k.id === st.carrierId) : undefined;
      for (const e of events) {
        if (e.type === 'pass' && e.side === side && (e.detail.kind === 'dump' || e.detail.kind === 'rim')) {
          const rx = e.pos.x * dir;
          if (rx > -BLUE && rx <= BLUE) c.dumpIns++;
        }
        if (e.type === 'pass' && e.side === side && (e.detail.kind === 'pass' || e.detail.kind === 'rim') && e.pos.x * dir > DOTS_RX) {
          const to = e.otherId === null ? undefined : st.skaters.find((k) => k.id === e.otherId);
          if (e.detail.kind === 'rim' || (to !== undefined && to.pos.x * dir > DOTS_RX)) c.lowPasses++;
        }
        if (e.type === 'shot' && e.side === side) c.shotsOnGoal++;
        if (e.type === 'goal' && e.side === side) c.goals++;
        if (e.type === 'release' && e.detail.kind === 'shot' && e.side !== null) {
          const d = st.attackDir[e.side], rx = e.pos.x * d, ly = e.pos.y * d, far = Math.hypot(GOAL - rx, ly) >= TUNING.options.farShot;
          if (e.side === side) {
            c.attempts++;
            if (rx < POINT_RX) c.pointAttempts++;
            const s = st.skaters.find((k) => k.id === e.playerId);
            if (s && isDslot(s)) c.defenceAttempts++;
          } else {
            if (far) c.allowedPoint++;
            if (rx > 17 && Math.abs(ly) < 4.3) c.allowedSlot++;
          }
        }
      }
      // entries
      if (live && prev !== null && prev.live && cs !== undefined && cs.side === side && prev.carrier === cs.id && prev.puckRx <= BLUE && prx > BLUE) c.carryIns++;
      // offensive-zone possessions
      const mine = live && st.possession === side && prx > BLUE;
      if (mine) {
        if (!inZone) c.ozonePossessions++; c.ozoneTicks++; if (prx > DOTS_RX) c.ozoneLowTicks++;
        if (st.skaters.some((k, i) => k.onIce && k.side === side && (st.plans[i]!.job === 'lowSupport' || st.plans[i]!.job === 'office'))) c.ozoneLowSupportTicks++;
      }
      inZone = mine;
      if (live && cs !== undefined && cs.side === opp) {
        const crx = cs.pos.x * dir;
        if (crx > HASH_RX && st.teamPhase[side].phase === 'forecheck' && st.tick - st.teamPhase[side].sinceTick >= ticksOf(FORECHECK_SET)) {
          c.forecheckTicks++;
          let deep = 0;
          for (const s of st.skaters) if (s.onIce && s.side === side && !isDslot(s) && s.downT === 0 && s.pos.x * dir > HASH_RX) deep++;
          c.forecheckDeep += deep;
          if (deep >= 2) c.forecheckTwoDeep++;
        }
        if (crx < -BLUE) {
          c.dzoneCarrierTicks++;
          let near = 0;
          for (const s of st.skaters) if (s.onIce && s.side === side && s.downT === 0 && Math.hypot(s.pos.x - cs.pos.x, s.pos.y - cs.pos.y) <= 3) near++;
          if (near >= 1) c.dzoneCarrierPressed++;
          if (near >= 2) c.dzoneCarrierTwo++;
        }
        // behind its own net
        if (crx < -27.43 && Math.abs(cs.pos.y) < 4) {
          if (behind === null || behind.id !== cs.id) behind = { id: cs.id, ticks: 0, chased: false, front: new Set(st.skaters.filter((s) => s.onIce && s.side === side && s.pos.x * dir >= -GOAL).map((s) => s.id)) };
          behind.ticks++;
          if (behind.ticks <= ticksOf(CHASE_WITHIN) && !behind.chased) {
            for (const s of st.skaters) {
              if (!s.onIce || s.side !== side || s.downT > 0) continue;
              if (behind.front.has(s.id) && s.pos.x * dir < -GOAL && Math.hypot(s.pos.x - cs.pos.x, s.pos.y - cs.pos.y) <= CHASED) { behind.chased = true; break; }
            }
            // A spell counts once he is chased or has been there CHASE_WITHIN s.
            if (behind.chased || behind.ticks === ticksOf(CHASE_WITHIN)) { c.behindSpells++; if (behind.chased) c.behindChased++; }
          }
        } else behind = null;
      } else behind = null;
      // pinches, against the tick before (when this tick's jobs were handed out)
      if (live && prev !== null && prev.live && prev.carrier === null && prev.puckRx > BLUE) {
        st.skaters.forEach((s, i) => {
          if (s.side !== side || !isDslot(s) || !prev!.onIce[i] || prev!.down[i] || prev!.rx[i]! <= BLUE - 1 || prev!.puckRx <= prev!.rx[i]! + TUNING.tactics.pinchDepth) return;
          const job = st.plans[i]!.job;
          if ((job !== 'chase' && job !== 'battleSupport') || PUCK_JOBS.has(prev!.jobs[i]!)) return;
          c.pinches++;
          let cover = false;
          st.skaters.forEach((m, k) => { if (m.side === side && k !== i && prev!.onIce[k] && prev!.jobs[k] === 'highForward' && prev!.rx[k]! < prev!.puckRx) cover = true; });
          if (!cover) c.pinchesWithoutCover++;
        });
      }
      prev = {
        carrier: live ? st.carrierId : null, puckRx: prx, puckLy: st.puck.pos.y * dir, live,
        jobs: st.plans.map((p) => p.job), rx: st.skaters.map((s) => s.pos.x * dir), ly: st.skaters.map((s) => s.pos.y * dir),
        down: st.skaters.map((s) => s.downT > 0), onIce: st.skaters.map((s) => s.onIce),
      };
    },
    counters: () => ({ ...c }),
  };
}

const tacticCache = new Map<string, TacticCounters>();
/**
 * `side`'s TacticCounters over games with `setup`'s teams on seeds 1..n (each game played once per process for the same
 * setup and side), summed.
 */
export function tacticCounts(setup: GameSetup, side: Side, n: number, seeds: readonly number[] = Array.from({ length: n }, (_, i) => i + 1)): TacticCounters {
  const sum = Object.fromEntries(TACTIC_KEYS.map((k) => [k, 0])) as TacticCounters;
  for (const seed of seeds) {
    const key = JSON.stringify([setup.home, setup.away, side, seed]);
    let r = tacticCache.get(key);
    if (r === undefined) {
      const s = { ...setup, seed };
      const game = createGame(s);
      const obs = createTacticObserver(s, side);
      while (!game.done) { game.step(); obs.tick(game.state, game.drainEvents()); }
      r = obs.counters();
      tacticCache.set(key, r);
    }
    for (const k of TACTIC_KEYS) sum[k] += r[k];
  }
  return sum;
}

/** The measures read from TacticCounters. */
export function tacticMeasures(c: TacticCounters): {
  dumpInShare: number; ozoneSecondsPerPossession: number; lowSecondsPerPossession: number; lowPassesPerPossession: number;
  pointAttemptShare: number; defenceAttemptsPerGame: number; attemptsPerGame: number; twoDeepShare: number; meanDeep: number;
  dzonePressedShare: number; dzoneTwoShare: number; slotToPoint: number; allowedSlotPerGame: number; allowedPointPerGame: number;
  chaseShare: number; pinchesPerGame: number; lowSupportShare: number; pointShotNearShare: number;
} {
  return {
    dumpInShare: ratio(c.dumpIns, c.dumpIns + c.carryIns),
    ozoneSecondsPerPossession: ratio(c.ozoneTicks * DT, c.ozonePossessions),
    lowSecondsPerPossession: ratio(c.ozoneLowTicks * DT, c.ozonePossessions),
    lowPassesPerPossession: ratio(c.lowPasses, c.ozonePossessions),
    pointAttemptShare: ratio(c.pointAttempts, c.attempts),
    defenceAttemptsPerGame: ratio(c.defenceAttempts, c.games),
    attemptsPerGame: ratio(c.attempts, c.games),
    twoDeepShare: ratio(c.forecheckTwoDeep, c.forecheckTicks),
    meanDeep: ratio(c.forecheckDeep, c.forecheckTicks),
    dzonePressedShare: ratio(c.dzoneCarrierPressed, c.dzoneCarrierTicks),
    dzoneTwoShare: ratio(c.dzoneCarrierTwo, c.dzoneCarrierTicks),
    slotToPoint: ratio(c.allowedSlot, c.allowedPoint),
    allowedSlotPerGame: ratio(c.allowedSlot, c.games),
    allowedPointPerGame: ratio(c.allowedPoint, c.games),
    chaseShare: ratio(c.behindChased, c.behindSpells),
    pinchesPerGame: ratio(c.pinches, c.games),
    lowSupportShare: ratio(c.ozoneLowSupportTicks, c.ozoneTicks),
    pointShotNearShare: ratio(c.pointShotSavesNear, c.pointShotSaves),
  };
}

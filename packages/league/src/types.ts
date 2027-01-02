/**
 * The season's state and what the page reads from it. Everything here is plain JSON: a save is `JSON.stringify` of a
 * LeagueState. `packages/league` imports types from `@hockey/sim` plus a few values (`coachUnits`, see coach.ts, and the
 * rating scale's `mapLevel`, `mapDiff` and `tuned`, used by growth.ts) and plays games through the `GameSimulator` it is handed.
 */
import type { SimResult, SimTeam } from '@hockey/sim';
import type { PlayerDef } from '@hockey/engine';
import type { TalkState } from './talk';

/**
 * The league file (packages/data, `@hockey/data` LeagueFile), restated here so the season layer and the page do not pull
 * in the data package's build code (it reads files with node:fs); test/types.test.ts checks the two stay the same.
 */
export type RealLine = { gp: number; goals: number; assists: number; shots: number; toi: number; shotsAgainst?: number; saves?: number };
/** One real season's line: the season ("2025-26"); the season in progress when the data was taken also says the date it runs to. */
export type RealSeason = RealLine & { season: string; through?: string };
/** The league file's player: the engine's PlayerDef plus nhlId, age, overall and his real stats line (or null). */
export type LeaguePlayer = PlayerDef & { nhlId: number; age: number; overall: number; real: RealLine | null; realSeasons?: RealSeason[]; contract: Contract | null; /** True from the summer a contract ends until he is re-signed or sent to the free-agent pool (a market league only). */ expiring?: true; /** Where he was drafted ([year, round, pick (overall), team id]); set from the prospects file only. */ drafted?: [year: number, round: number, pick: number, club: string] };
export type ClubFile = { id: string; name: string; conference: string; division: string; colour: string; players: LeaguePlayer[]; cap: ClubCap };
export type LeagueFile = { season: string; snapshot: string; clubs: ClubFile[]; schedule: { id: string; date: string; home: string; away: string }[] | null; capLimits: { upper: number; lower: number } };

/** One season of a skater: [first year of the season (2005 for 2005-06), team or teams ("EDM" or "EDM,LAK"), gp, g, a, plus-minus, pim, shots, ice time in seconds]. */
export type SkaterLine = [number, string, number, number, number, number, number, number, number];
/** One season of a goalie: [first year, team or teams, gp, w, l, otl (ties in old seasons), shots against, goals against, shutouts, ice time in seconds]. */
export type GoalieLine = [number, string, number, number, number, number, number, number, number, number];
/** A man's seasons, oldest first: `r` regular season, `p` playoffs. */
export type CareerBook = { r: (SkaterLine | GoalieLine)[]; p: (SkaterLine | GoalieLine)[] };
/** The real careers of the league file's players through `through` ("2025-26"), by NHL id (packages/data restates this; test/types.test.ts checks they match). */
/** `splits`: the regular seasons a trade split, one line a team in the order he played for them (the combined line stays in `players`), by NHL id. */
export type CareersFile = { through: string; players: Record<string, CareerBook>; splits?: Record<string, (SkaterLine | GoalieLine)[]> };

/** A real drafted player who is not in the league file (packages/data restates this; test/types.test.ts checks they match). */
export type RealProspect = {
  nhlId: number; name: string; position: string;        // position as the league file writes positions (C, LW, RW, LD, RD, G)
  born: string;                                          // 'YYYY-MM-DD'
  country: string; birthplace: string;                   // 'CAN', 'Hamilton, ON'
  height: number; weight: number;                        // inches, pounds
  shoots: 'L' | 'R';
  club: string;                                          // the drafting team's id in the league file ('ARI' becomes 'UTA')
  team: string; league: string;                          // junior team and league at the draft
  year: number; round: number; pick: number;             // pick = overall number
};
export type ProspectsFile = {
  through: number;                                       // 2026
  players: RealProspect[];                               // by year, then pick
  /** Every league-file player who was drafted (1995 to 2026), by NHL id: [year, round, overall pick, drafting team's id]. Undrafted players have no entry. */
  drafted: Record<string, [year: number, round: number, pick: number, club: string]>;
  shares: { leagues: [string, number][]; countries: [string, number][]; positions: [string, number][]; ages: [number, number][] };   // from the real 2021 to 2025 drafts, shares summing to 1, largest first
};

export type RecordStat = 'goals' | 'assists' | 'points' | 'pim' | 'wins' | 'shutouts';
/** A real mark: the man, his NHL id, the value; `season` (first year) and `team` for a single season. */
export type RealMark = { name: string; nhlId: number; value: number; season?: number; team?: string };
/** The NHL's real records through 2025-26 (packages/data restates this; test/types.test.ts checks they match). Seasons are first years (2022 is 2022-23). */
export type RecordsFile = {
  through: string;
  /** The champion's full name as it was then, oldest first. */
  cups: { season: number; team: string }[];
  /** By AwardKey (not 'defD'), winners only, oldest first; a shared award has an entry for each winner. */
  awards: Record<string, { season: number; name: string; nhlId: number | null; team: string }[]>;
  presidents: { season: number; team: string }[];
  /** The best 25 single seasons, best first (`team` is the report's abbreviation text, "EDM" or "EDM,LAK"). */
  season: Record<RecordStat, RealMark[]>;
  /** The best 25 careers, best first. */
  career: Record<RecordStat, RealMark[]>;
};

/** One season of a contract (whole dollars): cap hit, salary paid, the clause that season (null when none). */
export type Clause = 'NMC' | 'M-NMC' | 'NTC' | 'M-NTC';
export type ContractYear = { season: string; capHit: number; salary: number; clause: Clause | null; /** How many teams are on his list that season (a modified clause; absent: ten). */ list?: number };
/** A real contract, display only (the sim never reads it): this season's cap hit, UFA or RFA after it, the last season, the clause now, every season from now on. */
export type Contract = { capHit: number; expiry: 'UFA' | 'RFA'; through: string; clause: Clause | null; years: ContractYear[]; /** The share of the cap hit another team keeps, set by a trade (his `capHit` is already the reduced hit). */ kept?: number; /** The team that gave him the clause in this deal, when it was signed in the game. */ by?: string; /** The season his next deal starts in, when he signed it ahead (the years before it are the old deal's). */ ext?: string };
/** What a deal asks or offers: years and the yearly cap hit in whole dollars. */
export type Terms = { years: number; capHit: number };
/** Where a team stands for a summer's market (value.ts `directionOf`). */
export type Direction = 'contending' | 'bubble' | 'retooling' | 'rebuilding';
/** A club's cap summary in whole dollars: total hit, dead cap inside it, space left (negative when over). */
export type ClubCap = { hit: number; dead: number; space: number };

/** Hidden. `pot`: a ceiling per attribute on the shown scale, one decimal, in SKATER_ATTRS order (GOALIE_ATTRS for a goalie). */
export type Dev = {
  pot: number[];
  /** Years his peak ages shift: -2 (early) to +2 (late). */
  timing: number;
  /** 0.6 (ages gracefully) to 1.6 (falls off a cliff). */
  fade: number;
  /** 0.5 to 1.5: how much of the gap he closes in a year. */
  drive: number;
  /** Shown overall minus the formula's value at the start (his production share and rounding), kept through growth. */
  offset: number;
  /** A skater's own shoot and pass habits and the overall they were set at (goalies: none). Above `at` they move toward
   *  the league's usual habit for his level (growth.ts habitsAt). */
  habits?: { at: number; shoot: number; pass: number };
};

/** One habit's usual value on overall: `mean` + `slope` * (overall - `at`), kept inside `min`..`max`. */
export type HabitFit = { at: number; mean: number; slope: number; min: number; max: number };
/** The usual shoot and pass habit by overall for forwards and defencemen, fitted on the league's skaters when it was made. */
export type HabitLine = { F: { shoot: HabitFit; pass: HabitFit }; D: { shoot: HabitFit; pass: HabitFit } };

export type Tier = 'Franchise' | 'Elite' | 'Top line' | 'Top pair' | 'Starter' | 'Top 6' | 'Top 4' | 'Top 9' | 'Bottom pair' | 'Backup' | 'Depth';
/** What the page shows, fixed for a season. `stars` 0.5 to 5 in halves; `range` shown overalls; `locked`: grey, reads as what he is now. `pot`: the per-attribute estimate, in `dev.pot` order. */
export type ShownPotential = { stars: number; tier: Tier; sure: 'high' | 'medium' | 'low' | null; range: [number, number] | null; locked: boolean; pot: number[] | null };

export type ClubState = {
  id: string; name: string; conference: string; division: string; colour: string;
  players: LeaguePlayer[];
  cap: ClubCap;
  /** Old saves infer shared control from existing orders. Manual control
   * leaves the coach out of decisions about overruling his recommendation. */
  lineControl?: 'coach' | 'shared' | 'manual';
  /** The owner's lines; null = the coach decides. */
  lines: SimTeam['lines'] | null;
  /** The owner's special-teams units; null = the coach decides. */
  units: SimTeam['units'] | null;
  tactics: SimTeam['tactics'] | null;
  /** The owner's starting goalie; null = the coach rotates. */
  goalie: string | null;
  /** Players the owner sits (never dressed). */
  scratches: string[];
  /** Players pinned to a slot of a group the coach decides: `lockKey(group, unit, slot)` -> player id. Absent = none. */
  locks?: Record<string, string>;
  /** Cap money still counted against this team (a bought-out man), market leagues only. Absent reads as none. */
  deadMoney?: DeadMoney[];
};

/** One game on the calendar. `day` counts calendar days from the season's first day (day 0 = `LeagueState.start`). */
export type GameSlot = { id: string; day: number; date: string; home: string; away: string; round?: number; series?: string };

/**
 * A played game. Kept in full for the user's club and for the last 7 days; older games are trimmed (`trimmed: true`) to
 * the score, winner, how it was decided, the goals, the stars and the seed (TrimmedResult).
 */
export type TrimmedResult = Pick<SimResult, 'score' | 'winner' | 'decidedIn' | 'periods' | 'goals' | 'stars' | 'seed'>;
export type GameRecord = { id: string; result: SimResult; trimmed?: undefined } | {
  id: string; result: TrimmedResult; trimmed: true;
  /** Retain the actual goalie changes after the full lines age out. */
  relief?: [starter: string, replacement: string][];
  /** Home's league ranks need the box totals after trimming. Absent in older archives. */
  pp?: readonly [homeGoals: number, homeChances: number, awayGoals: number, awayChances: number];
};

/** A club's regular-season record, kept as running sums. `last`: one letter a game, oldest first (W, L, O). */
export type ClubRecord = {
  gp: number; w: number; l: number; otl: number;
  /** Regulation wins; regulation plus overtime wins (not shootout). */
  rw: number; row: number;
  gf: number; ga: number;
  homeW: number; homeL: number; homeOtl: number; awayW: number; awayL: number; awayOtl: number;
  last: string;
};

export type StandingRow = {
  club: string; name: string; conference: string; division: string;
  gp: number; w: number; l: number; otl: number; pts: number;
  /** Points over points available (0 when no game played). */
  pointsPct: number;
  rw: number; row: number; gf: number; ga: number; diff: number;
  home: string; away: string;
  /** Last ten as W-L-OTL, and the current streak like "W3" ("" before the first game). */
  last10: string; streak: string;
  /** 1-based places, by the NHL order (points, then the tie-breakers in standings.ts). */
  leagueRank: number; conferenceRank: number; divisionRank: number;
  /** Where he would stand if the season ended now: a top-three division place, a wild card, or out (null). */
  place: 'division' | 'wildcard' | 'top16' | null;
  /** Wild-card order among the conference's non-division clubs (1-based; null for a division place). */
  wildcardRank: number | null;
};

/** Raw running sums for one skater in one phase (regular season or playoffs). Seconds for ice time. */
export type SkaterSums = {
  club: string;
  /** The teams he played for earlier this season, in order (a trade moves `club` to the new team). Absent: none. */
  teams?: string[];
  gp: number; g: number; a: number; pm: number; pim: number;
  /** Fighting majors; absent in a save from before fights (read as 0). */
  fights?: number;
  ppg: number; ppa: number; shg: number; sha: number; gwg: number;
  s: number; hits: number; blk: number; fow: number; fol: number; gv: number; tk: number;
  toi: number; toiPp: number; toiSh: number;
  /** His in-depth sums, one list (SKATER_DEPTH in depth-stats.ts). Absent: no game counted in depth. */
  d?: number[];
  /** What he did with each earlier team this season, in the order of `teams` (a trade adds one). Absent: no trade, or a save from before parts were kept. */
  parts?: SkaterPart[];
};
/** A skater's sums with one team: what he did there before a trade took him away. */
export type SkaterPart = Omit<SkaterSums, 'teams' | 'parts'>;
export type GoalieSums = { club: string; /** As on `SkaterSums`. */ teams?: string[]; gp: number; gs: number; w: number; l: number; otl: number; ga: number; sa: number; sv: number; so: number; toi: number; /** GOALIE_DEPTH. */ d?: number[]; /** As on `SkaterSums`. */ parts?: GoaliePart[] };
export type GoaliePart = Omit<GoalieSums, 'teams' | 'parts'>;
export type StatBook = { skaters: Record<string, SkaterSums>; goalies: Record<string, GoalieSums>; /** Each team's in-depth sums (TEAM_DEPTH), once a game was counted in depth. */ teams?: Record<string, number[]> };

/** A skater's line as an NHL stats page shows it. `toiPerGame` in seconds. */
export type SkaterTotal = {
  id: string; name: string; number: number; position: string; club: string;
  gp: number; g: number; a: number; p: number; plusMinus: number; pim: number;
  /** Fighting majors (FGT). */
  fights: number;
  ppg: number; ppp: number; shg: number; shp: number; gwg: number;
  shots: number; shootingPct: number; hits: number; blocks: number;
  faceoffsWon: number; faceoffsLost: number; faceoffPct: number;
  giveaways: number; takeaways: number;
  toi: number; toiPerGame: number;
};

/** A goalie's line as an NHL stats page shows it. `toi` in seconds; GAA per 60 minutes. */
export type GoalieTotal = {
  id: string; name: string; number: number; club: string;
  gp: number; gs: number; w: number; l: number; otl: number;
  ga: number; sa: number; saves: number; savePct: number; gaa: number; shutouts: number; toi: number;
};

/** One best-of-seven. `high` has home ice (games 1, 2, 5 and 7). */
export type Series = {
  id: string; round: number;
  /** The conference for an NHL-format series in rounds 1 to 3; null in the final and in the top-sixteen format. */
  conference: string | null;
  high: string; low: string;
  /** Seed labels like "A1", "WC2" or "3" (top-sixteen). */
  highSeed: string; lowSeed: string;
  winsHigh: number; winsLow: number;
  /** Game ids in order. */
  games: string[];
  winner: string | null;
};

export type PlayoffState = {
  format: 'nhl' | 'top16';
  /** The round being played (1-based); `rounds` in all. */
  round: number; rounds: number;
  /** Series of every round so far; within a round in bracket order (the winners of 2k and 2k+1 meet next). */
  series: Series[];
  /** Regular-season order of the qualifiers (best first): home ice after the first round. */
  order: string[];
  champion: string | null;
};

export type NewsItem = {
  day: number; date: string;
  kind: 'result' | 'hatTrick' | 'shutout' | 'milestone' | 'lineup' | 'playoffs' | 'series' | 'champion' | 'streak' | 'stars' | 'clinch' | 'eliminated' | 'trade';
  text: string;
  club?: string; player?: string; game?: string;
  /** Regular season only. Prior seasons plus this season through the game can exceed the target on a multi-point night. */
  careerMark?: { stat: 'games' | 'wins' | 'shutouts' | 'goals' | 'points'; target: number; prior: number; thisSeason: number };
  /** A trade's item: the `tradeStamp` and the step of the calendar when it was made (the summer's days share one `day`). */
  stamp?: number; step?: 'season' | 'draft' | 'resign' | 'fa' | 'close';
};

/** A player in the off-season's lists (retired, signed as a rookie). */
/** A retired man's last regular season (a goalie also has `w` and `svPct`, 0..1). Absent in a save whose summer was worked out before it was recorded. */
export type LastSeason = { gp: number; g: number; a: number; p: number; w?: number; svPct?: number };
export type OffseasonPlayer = {
  id: string; name: string; club: string; age: number; position: string; overall: number; last?: LastSeason;
  /** A retired man's regular-season career, real plus sim, the season just played included (`w`: a goalie's wins). */
  career?: { gp: number; g: number; a: number; p: number; w?: number };
};
/** A man who retired in this save, kept for good. `last`: the last season he played ("2031-32"). */
export type Alumnus = { name: string; position: string; nhlId: number; club: string; last: string; /** 'released': pushed out by an arrival; 'unsigned': left the free-agent pool unsigned; 'reserve': returned to minors after playing; absent: retired. */ left?: 'released' | 'unsigned' | 'reserve'; drafted?: [year: number, round: number, pick: number, club: string] };
export type Mover = { id: string; name: string; from: number; to: number };
/** What the summer did, kept from `closeSeason` until `startNextSeason`. Clubs are ids. */
export type OffseasonSummary = {
  season: string; next: string;
  champion: string; finalist: string;
  retired: OffseasonPlayer[];
  /** The user's club, five each by summer change in overall (men who stayed). */
  risers: Mover[]; fallers: Mover[];
  rookies: OffseasonPlayer[];
  /** Men a prospect's arrival pushed out (they leave the league like a retired man; not among `retired`). */
  released?: OffseasonPlayer[];
  /** The user's team's picks of this summer's draft. */
  drafted?: { id: string; name: string; position: string; round: number; overall: number }[];
  resigned: { id: string; name: string; club: string; years: number; capHit: number }[];
  /** One line for each slot of the user's own lines, units or goalie a retirement left empty ("Line 2 C: Name retired"). */
  holes: string[];
  /** The season's awards (absent in a summer worked out before they existed). */
  awards?: AwardYear;
};
/** One finished season, kept for good: a few hundred bytes of numbers and names. */
export type HistoryEntry = {
  season: string; champion: string; finalist: string;
  clubs: { id: string; w: number; l: number; otl: number; pts: number }[];
  scorers: { id: string; name: string; club: string; gp: number; g: number; a: number; p: number }[];
  retired: string[];
  /** The playoffs, a row a series: [round, high, low, wins of high, wins of low]. Absent in a season finished before they were kept. */
  series?: [number, string, string, number, number][];
  /** The GM's own trades of the year (the league-wide record keeps only the latest). Absent as above. */
  mine?: { date: string; from: string; to: string; gives: MovedAsset[]; gets: MovedAsset[] }[];
  /** The year's biggest trades and signings, whole league (absent when there were none, and in a save made before they were kept). */
  moves?: YearMoves;
};
/** One draft, kept for good: a row a pick, [overall, round, team that picked, player id, name, position, team whose pick it was ('' when its own)]. */
export type PastDraft = { year: number; picks: [number, number, string, string, string, string, string][] };
/** The five biggest trades of a season and the five biggest signings of the year (the summer before it and the season itself). */
export type YearMoves = {
  trades: { date: string; from: string; to: string; gives: MovedAsset[]; gets: MovedAsset[] }[];
  signings: { id: string; name: string; position: string; from: string | null; to: string; years: number; capHit: number; kind: 'resign' | 'fa' }[];
};

export type AwardKey = 'artRoss' | 'richard' | 'hart' | 'lindsay' | 'norris' | 'vezina' | 'calder' | 'selke' | 'byng' | 'smythe' | 'jennings' | 'defD';
/** `line`: a skater's "52-71-123" (goals-assists-points), a goalie's "41 W, .921". */
export type AwardPick = { id: string; name: string; club: string; position: string; line: string };
export type AwardYear = {
  season: string;
  /** Winner first, then up to two finalists. Jennings: the winning team's goalies with 25+ games, no finalists. */
  awards: Record<AwardKey, AwardPick[]>;
  /** Team id of the best regular-season record. */
  presidents: string;
  /** Centre, left wing, right wing, two defencemen, goalie, in that order. */
  allStar: { first: AwardPick[]; second: AwardPick[] };
  /** Three forwards, two defencemen, a goalie. */
  allRookie: AwardPick[];
};

export type Injury = {
  id: string; name: string; team: string; season: string; game: string;
  day: number; period: number; elapsed: number; other: string;
  kind: 'block' | 'hit' | 'save'; region: 'Upper body' | 'Lower body';
  /** Actual departure, in seconds from the start of the period. Separate from the contact. */
  exit?: { period: number; elapsed: number; replacement?: string };
  diagnosis: string; cleared: number; missed: string[];
  /** It ended his career: he does not come back, and retires in the summer. */
  ending?: true;
  /** Subset of missed games spent with a club other than the one at injury. */
  missedElsewhere?: string[];
};
export type Health = {
  cases: Injury[]; latest: Record<string, number>; reserves: Record<string, LeaguePlayer[]>;
};

/** The rules the GM can set (rules.ts); one left out plays as normal. */
export type LeagueRules = {
  /** A percentage of normal (0 off, 100 normal), or the word an older save holds. */
  injuries?: number | 'off' | 'rare' | 'normal' | 'often'; ending?: number | 'off' | 'rare' | 'normal' | 'often'; draft?: 'weak' | 'normal' | 'strong' | 'mixed';
  growth?: 'slow' | 'normal' | 'fast'; aging?: 'gentle' | 'normal' | 'harsh'; trades?: 'quiet' | 'normal' | 'busy'; cap?: 'flat' | 'normal' | 'fast';
};

export type LeagueState = {
  rules?: LeagueRules;
  /** The Inbox rows (injuries, returns) the GM has opened, oldest first. Absent: none. */
  inboxRead?: string[];
  /** The front page's words as they were written, by story, oldest first; a story without them shows its plain headline. */
  fronts?: { key: string; head: string; deck?: string }[];
  /** Absent in older or injury-free careers. All dates use the season day index. */
  health?: Health;
  /** 3: growth fields added (a version 2 save is converted on load); a version 1 save holds the old rating scale and is refused. */
  version: 3;
  season: string;
  seed: number;
  userClub: string;
  /** The next calendar day to play: every game on an earlier day has been played. The day itself is open when only some of its games are (the user's game alone). */
  day: number;
  /** The date of day 0 (YYYY-MM-DD). */
  start: string;
  clubs: ClubState[];
  /** The cap limits of the season (whole dollars). */
  capLimits: { upper: number; lower: number };
  schedule: GameSlot[];
  results: Record<string, GameRecord>;
  playoffs: PlayoffState | null;
  phase: 'regular' | 'playoffs' | 'done';
  /** Newest first, at most TUNING.newsCap items. */
  news: NewsItem[];
  /** Regular-season records, running sums. */
  records: Record<string, ClubRecord>;
  /** Player totals, running sums. */
  stats: { regular: StatBook; playoffs: StatBook };
  /** Growth, ageing and the off-season are on (off: the season plays as stage 1 did). */
  growth: boolean;
  /** Hidden values by player id (empty when growth is off). */
  dev: Record<string, Dev>;
  /** The usual habit by overall (growth on only; absent when growth is off). */
  habitLine?: HabitLine;
  /** Overalls before the latest growth step and the day it ran (the first of that month): the page's up and down marks. */
  trend: { day: number; overall: Record<string, number>; /** Each player's ratings just before that step (one decimal, SKATER_ATTRS order, GOALIE_ATTRS for a goalie); absent in a save made before it was kept. */ attrs?: Record<string, number[]> } | null;
  /** What the page shows of each player's potential, by id, fixed for the season (empty when growth is off). */
  shown: Record<string, ShownPotential>;
  /** The summer after the final, from `closeSeason` until `startNextSeason` (null otherwise). */
  offseason: OffseasonSummary | null;
  /** NHL games (regular season and playoffs) before the current season, by player id: the file's games plus every finished season of this save (empty when growth is off). */
  gamesBefore: Record<string, number>;
  /** One entry for each finished season, oldest first. */
  history: HistoryEntry[];
  /** Each man's sim seasons, one line a season, by player id (kept for good, retired men too). Absent reads as empty. */
  careers?: Record<string, CareerBook>;
  /** The regular seasons he split between teams: one line a team, the season's first year as the career line's (the combined line stays in `careers`). Absent reads as empty. */
  careerSplits?: Record<string, (SkaterLine | GoalieLine)[]>;
  /** Finished regular seasons in depth (`depthLines`), by player id, oldest first. Absent reads as empty. */
  careerDepth?: Record<string, number[][]>;
  /** The drafts held in this save, oldest first. Absent in a save from before they were kept (`pastDrafts` works those out from the men still known). */
  drafts?: PastDraft[];
  /** Every man who retired in this save, by player id. Absent reads as empty. */
  alumni?: Record<string, Alumnus>;
  /** Regular-season sums before the current season (real seasons plus sim seasons), men on a roster only: skater [gp, g, a], goalie [gp, w, so]. Absent reads as zeros. */
  careerBase?: Record<string, number[]>;
  /** One entry for each finished season of this save, oldest first. Absent reads as empty. */
  awards?: AwardYear[];
  /** Every prospect (real and generated; the next draft's class too). Absent in a save from before the draft; `withProspects` fills it on load. */
  prospects?: Prospect[];
  /** Prospect ids the user has starred. */
  starred?: string[];
  /** The draft that ends the season in progress: set when the season closes (only with prospects), kept until the next season starts. */
  draft?: DraftState | null;
  /** The draft years each team won a lottery draw (moved up), by team id. */
  lotteryWins?: Record<string, number[]>;
  /** Games of each prospect a scout of the user's attended, by prospect id: one count for each scout (by index). Absent reads as none. */
  viewings?: Record<string, number[]>;
  /** This season's viewings of each prospect by month step (0 to 5), by prospect id (all scouts together, trailing zeros trimmed): the games `lastGames` marks seen. Written by `scoutMonth`, emptied when the next season starts. Absent reads as none. */
  seenIn?: Record<string, number[]>;
  /** The user's scouts (hidden: nobody outside packages/league reads a scout's ability, leaning or sureness). Absent in a save from before scouting; `withScouts` fills it on load. */
  scouts?: Scout[];
  /** The people who write to the GM, what they remember and the scouts' calls (talk.ts). Absent: no talk, and the league plays as before. Loading does not fill it: the page's worker calls `withTalk` on a league with scouts. */
  talk?: TalkState;
  /** Public opinions about completed selections, independent of private scouting. */
  publicPicks?: { rank: number; year: number; overall: number; team: string; id: string; name: string; date: string; handle: string; text: string; position: string }[];
  /** Prospect ids the user has sent a scout to see: each gets his region's scout at least `sentViews` games the next month, then leaves the list. */
  sent?: string[];
  /** The focus of each pending trip, by prospect id (a prospect in `sent` with no entry has a plain trip). Absent reads as none. */
  sentFor?: Record<string, Focus>;
  /** Quick looks at men already drafted (scout-look.ts): who went, and the date he is back (that day he is still spoken for). Absent reads as none. */
  looks?: { id: string; scout: string; back: string; done?: true }[];
  /** What trips have taught, by prospect id: letters `t` type, `g` game (traits, likes, worries), `c` comp, `h` character, in that order, each once. Absent reads as none. */
  learned?: Record<string, string>;
  /** Auto scouting: the staff spread their viewings over the class. Absent reads as on. */
  autoScout?: boolean;
  /** The market (contracts that end, the free-agent pool, the cap as a rule). Absent: contracts re-sign by themselves as before. */
  market?: MarketState;
  contractHistory?: { id: string; season: string; team: string; years: number; capHit: number }[];
  /** Men without a team (market leagues only). */
  freeAgents?: FreeAgent[];
  /** Trades (needs the market): owned draft picks, offers, the block, the record. Absent: no trades and the draft is as before. */
  trade?: TradeState;
  /** What the AI voice wrote, by prospect id; `k` is the state of knowledge the text was written for. Absent: nothing written. Play never reads it (an old save's `ai` flag is ignored). */
  voice?: { said?: Record<string, { k: string; text: string }> };
};

/** `original` is the team whose finish places the pick; `owner` is who uses it. */
export type OwnedPick = { year: number; round: number; original: string; owner: string };
/** The real owners of the next three drafts' picks (packages/data/picks.json; packages/data restates this): only the picks whose owner differs from the original team are listed. */
export type PicksFile = { snapshot: string; picks: OwnedPick[] };

/** One thing in a deal. A player may be sent with part of his cap hit kept by the sender (`keep`, a share of it). */
export type Asset =
  | { kind: 'player'; id: string; /** The share of his cap hit his old team keeps: a whole percent, 0 to 0.5. */ keep?: number }
  | { kind: 'prospect'; id: string }
  | { kind: 'pick'; year: number; round: number; original: string };
export type Need = 'F1' | 'F2' | 'D1' | 'D2' | 'G1' | 'G2' | 'picks';
export type Deal = { from: string; to: string; gives: Asset[]; gets: Asset[] };   // `from` gives `gives` to `to` and gets `gets` from it
export type MovedAsset = { kind: Asset['kind']; id?: string; text: string; keep?: number };
export type TradeRecord = { id: number; day: number; date: string; season: string; from: string; to: string; gives: MovedAsset[]; gets: MovedAsset[]; /** What kind of attempt a computer team's own trade was (trade-day.ts); absent on the GM's own trades. */ kind?: 'rental' | 'hockey' | 'cap' | 'draft'; /** Made while the draft was on: the overall number of the pick on the clock. */ pick?: number; /** The `tradeStamp` when it was made, and the step of the calendar (the summer's days all share one `day`); absent in a save made before they were kept. */ stamp?: number; step?: 'season' | 'draft' | 'resign' | 'fa' | 'close'; /** How big it was: the larger of the two sides, each the sum of what the team receiving it makes of each piece (the positive part), whole points, worked out before the trade. Absent in an older save (counts 0). */ size?: number };
/** An offer to the GM: `deal.from` is the computer team, `deal.to` the GM's; it waits to the end of day `until`. */
export type TradeOffer = { id: number; from: string; deal: Deal; day: number; until: number; /** What the GM has said back about it (trade-back.ts): each thing once, carried on when he changes the offer. */ said?: string[]; /** Made on the draft floor: gone once this pick (its overall number) is made. */ pick?: number };
/** Why a computer team says no (a rule's own text, such as `Same team`, passes through as it is). */
export type Refusal = 'Not enough' | 'Not for sale' | 'No cap room' | 'No roster room' | 'He will not waive' | 'Window closed' | 'Not today' | 'Nothing in it for us';
/** A computer team's answer to a deal as proposed to it; `counter` is one more asset of the asker's that would make it yes. */
export type Answer = { yes: true } | { yes: false; reason: Refusal | string; counter?: Asset };
/** A man a team would move: `wants` is "A 1st", "A 2nd", "A pick", "A young F", "A young D", "A goalie", "Cap space" (a burden) or, on the GM's own block, "Anything". */
export type BlockEntry = { id: string; wants: string };

/** One man asked to go to one team: his answer stands for the season. */
export type WaiveAsk = { id: string; to: string; season: string; date: string; yes: boolean; /** Teams he said he would go to instead. */ would?: string[] };

export type TradeState = {
  /** Every pick of the next three drafts (3 x 7 x 32 = 672), sorted by year, round, original. */
  picks: OwnedPick[];
  offers: TradeOffer[];
  block: string[];
  done: TradeRecord[];
  refused: { day: number; keys: string[] };
  /** The GM's men who were asked to waive a clause for a team, and what they said (trade-waive.ts). */
  asked?: WaiveAsk[];
  /** The no-trade lists handed in for `season` (trade-list.ts), by man; `through` the last season of the deal it is for. */
  lists?: { season: string; by: Record<string, { through: string; teams: string[] }> };
  /** The latest calls other teams made about a man (trade-calls.ts): who, about whom, when (`tradeStamp`), and whether it was a fair offer. */
  calls?: { team: string; id: string; season: string; stamp: number; fair: boolean }[];
  got: Record<string, { from: string; day: number; season: string }>;
  /** The next trade / offer id. */
  next: number;
  /** The last step `tradeDay` ran for, `season:stamp:step` (it never runs twice for one). Absent: none yet. */
  ran?: string;
};

/** A man in the free-agent pool (`player.contract` is his last contract, kept for display only and never counted): `from` the team he left (null: none), what he asks, the free-agency day he joined (0: the re-signing window, 11: after day 10), `barred` a team id that cannot sign him. */
export type FreeAgent = { player: LeaguePlayer; from: string | null; ask: Terms; day: number; barred?: string };
/** One signing of the summer. `day` is the free-agency day of the signing: 0 outside free agency (the re-signing window, a signing in the season). */
export type Signing = { id: string; name: string; position: string; from: string | null; to: string; years: number; capHit: number; day: number; kind: 'resign' | 'fa' | 'qualify' | 'fill' };
/** Cap money a team still carries for a man it no longer has, through the season labelled `through`. */
export type DeadMoney = { id: string; name: string; hit: number; through: string; /** Salary kept by this team in a trade (not a buy-out). */ kept?: true };
/** A computer team's standing offer to a free agent. */
export type MarketBid = { player: string; club: string; terms: Terms };
/** Where the GM's offer to a free agent stands today. */
export type OfferStand = 'leading' | 'mix' | 'behind';
/** The largest gap between the offer that won and the GM's: more money, longer or shorter term, a bigger role, a contender, his old team, or no gap over 2%. */
export type LostReason = 'money' | 'longer' | 'shorter' | 'role' | 'contender' | 'home' | 'close';
/** The GM's offer to a free agent and where it stands; `lost` once the man signed elsewhere. Kept until the next season starts. */
export type GmOffer = { player: string; name: string; terms: Terms; clause?: ClauseTerms; stand?: OfferStand; lost?: { to: string; terms: Terms; reason: LostReason } };
export type MarketState = {
  /** 'season': outside the summer's market (also the summer before the draft ends). 'resign', 'fa': the two windows. 'done': the summer is finished. */
  step: 'season' | 'resign' | 'fa' | 'done';
  /** The open day: 1 to `resign.days` while `step` is 'resign', 1 to 10 while 'fa'; 0 otherwise. */
  day: number;
  /** Auto contracts: the staff act for the user's team. */
  auto: boolean;
  directions: Record<string, Direction>;
  /** Computer teams' standing offers to free agents. */
  bids: MarketBid[];
  /** The GM's offers (and, with the staff acting, the user's team's bids). */
  offers: GmOffer[];
  /** This summer's signings, whole league. Emptied when the next season starts. */
  signed: Signing[];
  /** The summer's ten biggest signings (re-signed and free agents, by years times hit), kept when the next season starts, for the year's summary. Replaced each summer. */
  before?: Signing[];
  /** Men who signed their next deal with their own team before this summer's windows, oldest first. Emptied when the next season starts. */
  ahead?: { id: string; name: string; position: string; team: string; years: number; capHit: number; date: string }[];
  /** The GM's re-signing talks of this summer. Emptied when the next season starts. */
  talks: ResignTalk[];
  /** The GM's expiring restricted men whose rights he gives up: they go to the pool when the window closes. Emptied when the next season starts. */
  unqualified: string[];
};
/** A re-signing talk with one of the GM's expiring men this summer: how many offers he refused and his last answer (`counter` the terms he would take, `short` what was wrong). */
export type Want = 'money' | 'term' | 'winning' | 'staying';
/** Cold, cool, open, warm, keen. */
export type Mood = -2 | -1 | 0 | 1 | 2;
/** What the GM can say to an expiring man (each once a summer). */
export type Said = 'wants' | 'direction' | 'stay' | 'last';
/** A clause in an offer: a full one, or a list of `list` teams he can turn down; `years` the first seasons of the deal it covers (absent: all of them). */
export type ClauseTerms = { kind: 'NTC' | 'NMC' | 'M-NTC'; list?: number; years?: number };
/** As it is offered and kept in a talk; an older save holds only the kind of a full one. */
export type GivenClause = 'NTC' | 'NMC' | ClauseTerms;
export type ResignTalk = {
  player: string; refused: number; counter?: Terms; /** The clause his counter has in it. */ counterClause?: ClauseTerms; short?: 'money' | 'longer' | 'shorter' | 'clause';
  mood?: Mood;            // absent = his starting mood
  said?: Said[];          // what was said this summer
  talked?: number;        // the re-signing day of the last talk
  offered?: number;       // the re-signing day of the last offer
  ease?: number;          // factor on his ask from the talks (absent = 1)
  last?: { terms: Terms; clause?: GivenClause };      // his last offer from the GM
  thinking?: { terms: Terms; clause?: GivenClause };  // an offer he answers next morning
  off?: number;           // a day he will not talk
  broke?: true;           // he will not talk until free agency
};

/** Where a scout works (the head scout, `any`, works anywhere). */
export type Region = 'west' | 'ontario' | 'quebec' | 'usa' | 'nordic' | 'east' | 'any';
/** What a scout tends to over-rate (hidden). */
export type Leaning = 'size' | 'skill' | 'numbers' | 'small' | 'home' | 'none';
/** The only scout fields a view may carry. */
export type PublicScout = { id: string; name: string; region: Region };
/** A scout of the user's: `ability` (0 to 1) how well he reads a player, `sure` how sure he sounds (under 1 = too sure); both hidden. */
export type Scout = { id: string; name: string; region: Region; ability: number; leaning: Leaning; sure: number };

/** One pick of the draft; `prospect` is null until it is made. */
/** `club` is the team that uses the pick (the owner when trades are on); `from` the team whose finish placed it, set only when that is another team. */
export type DraftPick = { round: number; overall: number; club: string; prospect: string | null; from?: string };
export type DraftState = {
  /** The index of the last pick the floor was asked about (draft-floor.ts): once a pick. */
  floor?: number;
  /** The GM entered the live draft, including manual pace before the very first pick. */
  interviewsClosed?: true;
  year: number;
  /** The 16 teams that missed the playoffs, by pick after the draws; `before` and `after` are pick numbers. */
  lottery: { club: string; before: number; after: number }[];
  /** All picks, in order. */
  picks: DraftPick[];
  /** Index of the pick on the clock; `picks.length` when the draft is over. */
  at: number;
  /** The user's picks are made by the staff. */
  auto: boolean;
  /** The summer after the draft has been run. */
  done: boolean;
  /** How many places of the lottery the user has turned over, from the 16th up (absent: none). */
  shown?: number;
};

/** [first year of the season, league, games, goals, assists]; a goalie: [year, league, games, save percentage × 1000, 0]. */
export type ProspectLine = [number, string, number, number, number];
export type Prospect = {
  id: string;                 // String(nhlId) for a real one; `p${year}-${n}` for a generated one
  name: string; position: string; shoots: 'L' | 'R';
  born: string; country: string; birthplace: string; height: number; weight: number;   // born 'YYYY-MM-DD'; inches and pounds
  team: string; league: string;                       // where he plays now (as a person reads it)
  club: string | null;        // who holds his rights; null: in the class, not picked
  year: number;               // his draft class
  picked: [round: number, overall: number] | null;
  level: number; ceil: number;                        // hidden: read only inside packages/league (one decimal)
  lines: ProspectLine[];      // seasons played inside the save, oldest first
};
/** What the page may read of a prospect: everything but the hidden `level` and `ceil`. */
export type ProspectFacts = Omit<Prospect, 'level' | 'ceil'>;
export type Estimate = { stars: number; range: [number, number]; sure: 1 | 2 | 3 | 4 | 5; role: string };

/** What a scout sent to a prospect is asked to learn: his ceiling (more games, a narrower range), his type, his game (traits, likes and worries), a comp or his character. */
export type Focus = 'potential' | 'type' | 'game' | 'comp' | 'character';

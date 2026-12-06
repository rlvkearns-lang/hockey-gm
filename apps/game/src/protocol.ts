/**
 * The worker's message protocol and the view-models it sends. The main thread never holds the league state or the
 * simulator: it sends a request with an id, gets progress messages while a sim runs, then one reply with that id. Every
 * view-model is plain data (structured-clone safe), already trimmed to what a page shows, with players by name.
 */
import type { ClubPatch, LeagueFile, NewsItem, SimStop, StandingRow } from '@hockey/league';

export type ClubTag = { id: string; name: string; colour: string; conference: string; division: string };

export type ViewRequest =
  | { kind: 'clubs' }
  | { kind: 'summary' }
  | { kind: 'home' }
  | { kind: 'standings' }
  /** Games on a date (YYYY-MM-DD); without one, the last day played (or the first day, before any). */
  | { kind: 'day'; date?: string }
  | { kind: 'clubSchedule' }
  | { kind: 'box'; id: string }
  /** The save, as JSON text. */
  | { kind: 'save' };

export type Request =
  /** First message: the league file (the page bundles it once and hands it over). */
  | { type: 'init'; file: LeagueFile }
  | { type: 'new'; club: string; seed: number }
  | { type: 'load'; json: string }
  | { type: 'sim'; stop: SimStop }
  | { type: 'setClub'; club: string; patch: ClubPatch }
  | { type: 'get'; view: ViewRequest };
export type ToWorker = Request & { id: number };

export type FromWorker =
  | { type: 'progress'; id: number; done: number; total: number }
  | { type: 'reply'; id: number; ok: true; data: unknown }
  | { type: 'reply'; id: number; ok: false; error: string };

export type StopButton = { stop: SimStop; label: string };

/** The top bar: the user club's record, the date, the phase and the sim buttons it allows. */
export type Summary = {
  season: string; seed: number; userClub: string;
  record: { gp: number; w: number; l: number; otl: number; pts: number };
  /** The next day to play (YYYY-MM-DD); after the final, the day after it. */
  date: string;
  phase: 'regular' | 'playoffs' | 'done';
  /** The current playoff round (1-based) and how many there are; null in the regular season. */
  round: number | null; rounds: number | null;
  /** Whether the user club has a game still to come. */
  userAlive: boolean;
  champion: string | null;
  stops: StopButton[];
  /** Place in the division and the conference (1-based). */
  divisionRank: number; conferenceRank: number;
};

export type SimReply = { summary: Summary; played: number; ms: number };

/** One game as a schedule line. `score` only once played. */
export type GameLine = {
  id: string; date: string; home: string; away: string;
  score?: { home: number; away: number };
  decidedIn?: 'regulation' | 'overtime' | 'shootout';
  /** "Round 1, game 3" for a playoff game. */
  label?: string;
  /** A full box score is kept (otherwise only the scoring summary). */
  full?: boolean;
};

export type Leader = { id: string; name: string; club: string; position: string; gp: number; value: string };

export type HomeView = {
  summary: Summary;
  /** The user club's last game played, and its last five (newest first). */
  last: GameLine | null; recent: GameLine[];
  /** The user club's games in the next seven days (from `summary.date`). */
  next: GameLine[];
  /** The days the next-seven list covers. */
  from: string; to: string;
  /** Ranked: the user club's items first (see views.ts rankNews). */
  news: NewsItem[];
  /** The last day's scores around the league. */
  lastNight: { date: string; games: GameLine[] } | null;
  division: StandingRow[];
  divisionName: string;
  leaders: { points: Leader[]; goals: Leader[]; assists: Leader[]; savePct: Leader[] };
  /** The user club's top scorers (regular season). */
  topScorers: { id: string; name: string; club: string; position: string; gp: number; g: number; a: number; p: number; plusMinus: number }[];
};

export type StandingsView = {
  rows: StandingRow[];
  format: 'nhl' | 'top16';
  conferences: { name: string; divisions: string[] }[];
};

export type DayView = { date: string; prev: string | null; next: string | null; games: GameLine[] };
export type ClubScheduleView = { club: string; games: GameLine[] };

export type BoxSkater = { id: string; name: string; number: number; position: string; g: number; a: number; p: number; plusMinus: number; pim: number; s: number; hits: number; blocks: number; fow: number; fol: number; toi: number; ppToi: number; shToi: number };
export type BoxGoalie = { id: string; name: string; number: number; shotsAgainst: number; saves: number; goalsAgainst: number; savePct: number; toi: number; decision: 'W' | 'L' | 'OTL' | null };
export type BoxGoal = {
  clock: string; side: 'home' | 'away'; club: string;
  scorer: string; scorerId: string; assists: string[];
  /** PP, SH, EN or EV (as a box score shows them). */
  strength: string;
  /** The score after the goal, away first ("1-2"). */
  score: string;
  /** The game-winning goal. */
  gwg: boolean;
};
export type BoxView = {
  id: string; date: string; label: string | null;
  home: string; away: string;
  score: { home: number; away: number };
  decidedIn: 'regulation' | 'overtime' | 'shootout';
  /** Only the score, goals and stars are kept for this game. */
  trimmed: boolean;
  /** Column labels: 1st, 2nd, 3rd, OT…, SO. */
  periods: string[];
  /** Goals a column (the shootout column: 1 for its winner). */
  byPeriod: { home: number[]; away: number[] };
  scoring: { period: string; goals: BoxGoal[] }[];
  penalties: { period: string; items: { clock: string; club: string; player: string; call: string; minutes: number }[] }[];
  shootout: { club: string; shooter: string; goal: boolean }[];
  /** Team totals: [label, away, home] as strings. */
  team: { label: string; away: string; home: string }[];
  skaters: { home: BoxSkater[]; away: BoxSkater[] };
  goalies: { home: BoxGoalie[]; away: BoxGoalie[] };
  stars: { id: string; name: string; club: string; line: string }[];
  /** The goalies of record with their record this season (or these playoffs) after the game. */
  decisions: { side: 'home' | 'away'; club: string; name: string; decision: 'W' | 'L' | 'OTL'; record: string }[];
  /** Shots on goal for the game (the sim keeps no per-period shots); null for a trimmed game. */
  shots: { home: number; away: number } | null;
};

export type Views = {
  clubs: ClubTag[];
  summary: Summary;
  home: HomeView;
  standings: StandingsView;
  day: DayView;
  clubSchedule: ClubScheduleView;
  box: BoxView;
  save: string;
};

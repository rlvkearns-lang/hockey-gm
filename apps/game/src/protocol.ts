/**
 * The worker's message protocol and the view-models it sends. The main thread never holds the league state or the
 * simulator: it sends a request with an id, gets progress messages while a sim runs, then one reply with that id. Every
 * view-model is plain data (structured-clone safe), already trimmed to what a page shows, with players by name.
 */
import type { CompsFile } from '@hockey/data';
import type { LeagueRules, DepthRow, PastDepth, Asset, Choice, Deal, DeadMoney, PicksFile, Feeling, Focus, GameLine as ProspectGame, LostReason, OfferStand, Report, CareersFile, ClubCap, ClubPatch, Contract, Terms, GoalieTotal, LeagueFile, NewsItem, NamedStop, ProspectsFile, RealLine, RecordsFile, Said, SimStop, SkaterTotal, StandingRow } from '@hockey/league';
import type { SimTeam } from '@hockey/sim';

/** A news line: the league's kinds, and 'signing' (a signing of note in the summer's market, told by the page from the market's list). */
export type NewsLine = Omit<NewsItem, 'kind'> & { kind: NewsItem['kind'] | 'signing' };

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
  | { kind: 'save' }
  /** A club's roster and record (any club; the user club's with its line-up). */
  | { kind: 'roster'; club?: string }
  /** The user club's lines, units and goalie: the owner's choices and who plays. */
  /** `club`: another team's lines as its coach plays them (read only on its page); without it the owner's. */
  | { kind: 'lines'; club?: string }
  | { kind: 'tactics' }
  | { kind: 'player'; id: string }
  /** The small card shown when a name is hovered. */
  | { kind: 'playerCard'; id: string }
  | { kind: 'stats'; query: StatsQuery }
  /** Every team's numbers (Stats, Teams). */
  | { kind: 'teamStats'; playoffs: boolean }
  /** Past seasons, drafts and trades (History). */
  | { kind: 'history' }
  | { kind: 'playoffs' }
  /** The summer after the final: who retired, who moved, the team's rookies and re-signings. Only in the off-season. */
  | { kind: 'offseason' }
  /** Cup champions, award winners, best seasons and careers: the real ones with the save's own among them. */
  | { kind: 'records' }
  /** The Draft board: this summer's undrafted class by public rank, with the user's staff's estimate. */
  | { kind: 'draftBoard' }
  /** Draft day alone (no rows): the clock's page-side reads it to know whether the user's team is on the clock. Null when there is no draft. */
  | { kind: 'draftDay' }
  /** One team's prospects (the user's team without an id). */
  | { kind: 'prospects'; club?: string }
  /** A prospect's card. */
  | { kind: 'prospect'; id: string }
  /** The panel of one prospect: what the user's staff knows of him, his report and his games. */
  | { kind: 'prospectPanel'; id: string }
  /** The Staff page: the seven scouts with their viewings and trips, the season's totals and the Auto scouting switch. */
  | { kind: 'staff' }
  /** The men a scout can be sent to: the undrafted class of his region, our staff's order first. */
  | { kind: 'staffPicker'; scout: string }
  /** The top bar's two tickers: the next seven days of the user's team and the social posts. */
  | { kind: 'tickers' }
  /** The user team's contracts, cap and (in the summer) the expiring men. */
  | { kind: 'contracts' }
  /** The free-agent pool with the GM's offers. */
  | { kind: 'freeAgents' }
  /** What buying out one of the user team's men would cost: the dead money a season, the last season it runs through and the seasons it runs. */
  | { kind: 'buyOutCost'; player: string }
  /** The Talk page: a thread for each person, newest first. */
  | { kind: 'talkList' }
  | { kind: 'inbox' }
  /** One person's lines, oldest first. */
  | { kind: 'talkThread'; who: string }
  | { kind: 'people' }
  /** The GM's people at a glance: where he stands with each, what is on their minds, what he promised. */
  | { kind: 'board' }
  /** The Trades page: the GM's team, the other team's assets (`with`: its id; null: none chosen), the offers, the block, the league's last trades. */
  | { kind: 'trades'; with: string | null }
  /** What a deal as built comes to: the sums by the GM's staff, the cap before and after, the rule that bars it, the clauses. */
  | { kind: 'tradeTargets'; team: string; assets: Asset[] }
  | { kind: 'dealCheck'; deal: Deal };

export type StatsQuery = {
  who: 'skaters' | 'goalies';
  playoffs: boolean;
  club?: string;
  /** Include listed secondary positions in individual position filters. */
  includeSecondary?: boolean;
  /** F (forwards), D (defencemen), or one position. */
  pos?: string;
  /** Minimum games for a rate stat to rank (default: about a third of the most games a club has played). */
  minGp?: number;
  /** A page of in-depth columns (stat-keys.ts); absent: the plain line. */
  set?: string;
  /** Only rookies (the league's `isRookie`, for the season being shown). */
  rookies?: boolean;
  sort: string;
  desc: boolean;
  /** 0-based; PAGE_SIZE rows a page. */
  page: number;
};
export const PAGE_SIZE = 50;

export type Request =
  /** First message: the league file (the page bundles it once and hands it over). */
  | { type: 'init'; file: LeagueFile; careers?: CareersFile; prospects?: ProspectsFile; records?: RecordsFile; comps?: CompsFile; picks?: PicksFile }
  /** `keep`: carry the user club's lines, units, goalie, scratches and tactics over from the game in progress. */
  | { type: 'new'; club: string; seed: number; keep?: boolean; injuries?: boolean; rules?: LeagueRules }
  | { type: 'rules'; change: LeagueRules }
  | { type: 'load'; json: string }
  /** Home needs the rival PP counts after full box scores expire. Other callers keep the league's default archive. */
  | { type: 'sim'; stop: SimStop; archiveSpecialTeams?: boolean }
  /** Begin the next season (only in the off-season); replies with the summary of its first day. */
  | { type: 'nextSeason' }
  | { type: 'setClub'; club: string; patch: ClubPatch }
  /** Scratch or dress one of the user club's men; a scratched man's slots are left to the coach. */
  | { type: 'scratch'; player: string; scratched: boolean }
  /** Star or unstar a prospect (a toggle); replies with where it stands. */
  | { type: 'star'; prospect: string }
  /** Send a scout to see a prospect next month, to learn one part of him (`focus`; none: a plain trip); replies with whether he is on the list now. */
  | { type: 'sendScout'; prospect: string; focus?: Focus }
  /** A quick look at another team's prospect. */
  | { type: 'look'; prospect: string }
  /** Change what a pending trip is for (null: a plain trip). */
  | { type: 'setSendFocus'; prospect: string; focus: Focus | null }
  /** Take a pending trip off the list. */
  | { type: 'cancelSend'; prospect: string }
  /** Auto scouting on or off; replies with where it stands. */
  | { type: 'autoScout'; on: boolean }
  /** What the AI wrote for a prospect, for the state of knowledge `k` (stored cleaned). */
  | { type: 'saidAi'; prospect: string; k: string; text: string }
  /** The GM's pick (his team on the clock); a refused pick changes nothing and the reply says so. */
  | { type: 'draftPick'; prospect: string }
  /** 'mine': rivals pick to his pick (or the end when he has none left); 'end': the staff make his picks too; 'next': one pick by the team on the clock. */
  | { type: 'draftSim'; until: 'mine' | 'end' | 'next' }
  /** The staff make his picks (on) or he does (off). */
  | { type: 'draftAuto'; on: boolean }
  /** His clock ran out: the staff make this one pick for his team (exactly the pick auto draft would make); auto draft stays as it was. */
  | { type: 'draftStaffPick' }
  /** A pick of the open draft: for the GM's own, what the teams would give for it; for another team's, what that team would take. `packages`, each one the other side says yes to. */
  | { type: 'pickDeals'; pick: { year: number; round: number; original: string } }
  /** Turn over the next place of the lottery (all of them with `all`). */
  | { type: 'lotteryReveal'; all?: boolean }
  /** Re-sign one of the GM's expiring men on these terms: he signs, or the reply's views carry his counter. */
  | { type: 'offerResign'; player: string; terms: Terms; clause?: ClauseView }
  /** Say one thing to one of the GM's expiring men (the re-signing window): one talk a man a day, each thing once a summer. */
  | { type: 'talkResign'; player: string; say: Said }
  /** Let one of the GM's expiring men go today, in the summer: nothing is owed. */
  | { type: 'letGo'; player: string }
  /** Open a thread: everything he said is read. Replies with the summary (the unread number). */
  | { type: 'talkRead'; who: string }
  /** Inbox rows opened; every row and conversation with `all`. */
  | { type: 'inboxRead'; ids: string[]; all?: true }
  /** The front page's words for one story. */
  | { type: 'front'; key: string; head: string; deck: string }
  /** The draft band painted these scouts' lines (message ids): they count as read. Replies with the summary. */
  | { type: 'talkHeard'; ids: number[] }
  /** Answer a letter by one of its choices (`key` is the choice's key); a refused answer changes nothing and the reply says why in a few words. */
  | { type: 'talkAnswer'; msg: number; key: string }
  /** Ask the scout who knows a man best what he makes of him; a refusal says why in a few words. `who` is the scout asked. */
  | { type: 'reviewFilm'; player: string; key: string }
  | { type: 'askFilm'; player: string; key: string }
  | { type: 'askCoach'; player: string; key: string }
  | { type: 'promiseRole'; player: string; key: string }
  | { type: 'startDraft' }
  | { type: 'privateLines'; who?: string; skip: number[] }
  | { type: 'interviewVoice'; prospect: string; key: string }
  | { type: 'interviewRepeat'; prospect: string; key: string; k: string; text: string }
  | { type: 'interviewOptions'; prospect: string; key: string }
  | { type: 'interview'; prospect: string; key: string; check?: boolean; choice?: number; generated?: { k: string; text: string } }
  /** Ask the scout who knows a man best what he makes of him; a refusal says why in a few words. */
  | { type: 'talkAsk'; prospect: string }
  /** Say one of the rows of a talk (`TalkThreadView.say`) to a player, the coach or a scout. */
  | { type: 'talkSay'; who: string; key: string }
  /** The assistant GM looks after the men who come in: on or off. */
  | { type: 'talkAuto'; on: boolean }
  /** (The message is `msg`, not `id`: `id` is the request's own.) What the AI wrote for message `msg`, for the facts `k` (stored cleaned, silently refused when the message or its facts moved). */
  | { type: 'talkAi'; msg: number; k: string; text: string }
  /** Keep (`on`) or give up the rights to an expiring restricted man (the re-signing window). */
  | { type: 'qualify'; player: string; on: boolean }
  | { type: 'buyOut'; player: string }
  /** Place or replace the GM's offer to a free agent (free agency). */
  | { type: 'bid'; player: string; terms: Terms; clause?: ClauseView }
  | { type: 'withdrawBid'; player: string }
  | { type: 'autoContracts'; on: boolean }
  /** The next step of the summer's market (the window closes, or one day of free agency). */
  | { type: 'marketNext' }
  /** The rest of the summer's market. */
  | { type: 'marketSim' }
  /** Sign a free agent for a season at today's ask (in the season, or after the summer). */
  | { type: 'signFreeAgent'; player: string }
  /** Trades: put a deal to a team (it answers at once; yes carries it out), ask what a man would take, ask who a team is moving, find every team's best offer for one of the GM's men, answer an offer to the GM, set a man on or off the GM's block. Each replies `TradeReply`. */
  | { type: 'proposeTrade'; deal: Deal }
  | { type: 'whatItTakes'; player: string; /** The share his team is asked to keep: a whole percent, up to 0.5. */ keep?: number }
  | { type: 'askWaive'; player: string; to: string }
  | { type: 'whoMoving'; team: string }
  | { type: 'findTrade'; assets: Asset[] }
  /** `offer` is the offer's id (a request's own `id` is taken by the message envelope). */
  | { type: 'answerOffer'; offer: number; accept: boolean }
  | { type: 'tradeBlock'; player: string; on: boolean }
  | { type: 'get'; view: ViewRequest };
export type ToWorker = Request & { id: number };

export type FromWorker =
  | { type: 'progress'; id: number; done: number; total: number }
  | { type: 'reply'; id: number; ok: true; data: unknown }
  | { type: 'reply'; id: number; ok: false; error: string };

/** What a page shows of a man's potential (the save's `shown`, whole numbers): stars, tier, how sure, a range; `locked`: he has stopped growing. */
export type Potential = { stars: number; tier: string; sure: 'high' | 'medium' | 'low' | null; range: [number, number] | null; locked: boolean };
/** His whole-number overall changed in the latest growth step, within 30 days. */
export type Trend = 'up' | 'down' | null;

export type StopButton = { stop: NamedStop; label: string };

/** The top bar: the user club's record, the date, the phase and the sim buttons it allows. */
export type Summary = {
  season: string; seed: number; userClub: string; injuries?: boolean; /** What each league rule stands at (Settings). */ rules?: Required<LeagueRules>;
  record: { gp: number; w: number; l: number; otl: number; pts: number };
  /** The next day to play (YYYY-MM-DD); after the final, the day after it. */
  date: string;
  phase: 'regular' | 'playoffs' | 'done' | 'offseason';
  /** The season that Start would begin ("2027-28") in the off-season, otherwise null. */
  nextSeason: string | null;
  /** The summer's next step: the lottery to turn over, the draft to make, the re-signing window, free agency, or ready for the next season; null outside the off-season. */
  summer: 'lottery' | 'draft' | 'resign' | 'fa' | 'ready' | null;
  /** The lottery is over and the draft has not opened: the combine. */
  combine?: true;
  /** The league has the contracts market (a new game, or a save that was given it). */
  market: boolean;
  /** Free agency only: the day it is (1 to 10). */
  faDay?: number;
  /** Ready, but the team cannot start the season: the first of the reasons (as the Contracts page lists them). */
  problem?: string;
  /** The current playoff round (1-based) and how many there are; null in the regular season. */
  round: number | null; rounds: number | null;
  /** Whether the user club has a game still to come. */
  userAlive: boolean;
  champion: string | null;
  stops: StopButton[];
  /** Place in the division and the conference (1-based). */
  divisionRank: number; conferenceRank: number;
  /** Messages from people not read yet (0: none). */
  unread: number;
  /** Only in the answer to an advance: what to stop him for, the biggest first. */
  loud?: LoudAlert[];
  /** Everything in the Inbox not opened yet: the messages, our injuries and returns. */
  inbox?: number;
  /** Trades: whether the window is open, the deadline ("Mar 5") and the days left to it while it is open in the season (null otherwise), and the offers waiting; null for a league without trades. */
  trade?: { open: boolean; deadline: string | null; daysLeft: number | null; offers: number } | null;
};

/**
 * Something that happened in the days just played and is worth stopping for (loud.ts): `over` a career ended by an injury, `hurt` one of the GM's men out for a while, `star` another
 * team's star the same, `talk` a man who has come to see him and `scout` one back from a quick look (`message` is what he said), `trade` a big one between two other teams, `mark` a career mark, and his playoff place.
 */
export type LoudAlert = {
  kind: 'over' | 'hurt' | 'star' | 'talk' | 'scout' | 'trade' | 'mark' | 'clinch' | 'eliminated';
  team: string; title: string; go: { href: string; label: string };
  face?: Face; sub?: string; medical?: string; quote?: string; message?: number; /** What a scout's look found: the man's stars and what he is worth in a trade. */ kid?: KidMark; value?: number;
  trade?: { team: string; gets: string[] }[];
};
/** `game`: after Play next game, the id of the user's game it just played (the page opens its box score). */
export type SimReply = { summary: Summary; played: number; ms: number; game?: string; alerts?: SimAlerts };
export type ClubInjury = { id: string; name: string; game: string; out: boolean; departed?: true };
/** New notices for this advance only. A player may have recovered during a long sim. */
export type SimAlerts = {
  injuries?: ClubInjury[];
  offers: { id: number; team: string }[];
  talks: { who: string; name: string; about: string }[];
};
/** After a draft command: the top bar's summary and the Draft board as it stands (a refused pick: `refused` says why, nothing changed). */
export type DraftReply = { summary: Summary; board: DraftBoardView; refused?: string; /** `draftStaffPick`: the name of the man the staff took. */ staffPick?: string };
/** After a send: whether a scout is sent for him now. */
export type SendScoutReply = { sent: boolean };
export type LookReply = { summary: Summary; refused?: string };
/** A quick look at another team's prospect: a scout can go; one is out, `back` that day; or the ones who could go are out (`back` absent: for the day, in the summer). */
export type LookView = { state: 'can' | 'out' | 'busy'; back?: string };
/** A prospect in a deal: our staff's stars (null: nobody has seen him) and the look; null for one of ours. */
export type KidMark = { id: string; name: string; stars: number | null; sure: ProspectRow['sure']; look: LookView | null };
/** After the Auto scouting switch: whether it is on now. */
export type AutoScoutReply = { auto: boolean };
/** After the AI wrote a paragraph: whether it was kept. */
export type SaidAiReply = { kept: boolean };
/** After a star: whether he is starred now. */
export type StarReply = { starred: boolean };
/** After a scratch: where he was (now the coach's to fill). */
export type ScratchReply = { summary: Summary; freed: string[]; dressed: Dressed };
/** How many dress for the next game (a full bench: 18 skaters and 2 goalies). */
export type Dressed = { skaters: number; goalies: number };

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

/** Whose picture a story carries: a photo when he has one, else his sweater. */
export type StoryFace = { id: string; name: string; team: string; number?: number; nhlId?: number; prospect?: true };
/** A front page story. `ask` is there only while its words may still be written: the prompt and the facts they are checked against. */
export type Story = {
  key: string; head: string; deck: string; href: string; who?: StoryFace; team: string; vs?: string;
  ask?: { prompt: string; facts: string[] };
};
export type InboxItem = {
  id: string; kind: 'person' | 'gm' | 'injury' | 'back' | 'team'; title: string; sub: string; date: string; day: string; unread: boolean;
  who?: string; job?: string; count?: number; waiting?: true; team?: string; href?: string; game?: string;
  player?: { id: string; name: string; number?: number; position?: string; nhlId?: number };
  injury?: { what: string; out: boolean; missed: number; until?: string; /** It ended his career. */ over?: true };
};
export type InboxView = { items: InboxItem[]; unread: number };
/** After the front page's words were sent: whether they were kept. */
export type FrontReply = { kept: boolean };

export type HomeView = {
  /** The lead story, then up to three more. */
  stories?: Story[];
  /** The Inbox's newest rows. */
  inbox?: InboxItem[];
  /** The user team's games from two days before today to five after it, for the week strip. */
  strip?: GameLine[];
  out?: number;
  summary: Summary;
  /** The user club's last game played. */
  last: GameLine | null;
  /** The user club's games in the next seven days (from `summary.date`): the week strip. */
  week: GameLine[];
  /** The user club's next game still to play, with both clubs' records (win-loss-overtime loss); null when none is left. */
  matchup: { game: GameLine; homeRecord: string; awayRecord: string } | null;
  /** The first day of the week strip. */
  from: string;
  /** The date of the last game on the schedule: days after it cannot be simmed to. */
  lastDate: string;
  /** Ranked: the user club's items first (see views.ts rankNews), without the last game (the headline shows it). */
  news: (NewsLine & { playerName?: string; href?: string })[];
  /** The last day's scores around the league. */
  lastNight: { date: string; games: GameLine[] } | null;
  /** Regular season, like the division table. Null when a box score is incomplete. */
  specialTeams: { goals: number; chances: number; allowed: number; penalties: number; ppRank?: number; pkRank?: number } | null;
  division: StandingRow[];
  divisionName: string;
  leaders: { points: Leader[]; goals: Leader[]; assists: Leader[]; savePct: Leader[]; rookies: Leader[] };
  /** The same five lists for the user's team only. */
  teamLeaders: { points: Leader[]; goals: Leader[]; assists: Leader[]; savePct: Leader[]; rookies: Leader[] };
  /** Minimum appearances for each Home save percentage board, including the team fallback. */
  goalieMinGp?: { league: number; team: number };
  /** What `leaders` counts: playoff scoring once a playoff game is in the books, else the regular season. */
  scoring: 'regular' | 'playoffs';
  /** What `teamLeaders` and `topScorers` count: playoffs when `scoring` is and the user's team has played in them. */
  teamScoring: 'regular' | 'playoffs';
  /** The user team's top scorers (what `teamScoring` says). */
  topScorers: ScorerRow[];
  /** The user club's last five games played (oldest first) and its scorers over them. */
  last5: { games: GameLine[]; scorers: ScorerRow[] };
};

export type ScorerRow = { id: string; name: string; club: string; position: string; gp: number; g: number; a: number; p: number; plusMinus: number };

export type StandingsView = {
  rows: StandingRow[];
  format: 'nhl' | 'top16';
  conferences: { name: string; divisions: string[] }[];
};

export type DayView = { date: string; prev: string | null; next: string | null; games: GameLine[] };
/** The season's marked dates on the Calendar: the opener, the trade deadline (a league with trades), the last regular-season day, the first playoff game, and the summer's steps. */
export type KeyKind = 'opener' | 'deadline' | 'seasonEnd' | 'playoffs' | 'lottery' | 'combine' | 'draft' | 'resign' | 'freeAgency';
/** `date` is null for a date the game does not have (the playoffs before the bracket exists; the summer of a league with no draft). `done`: already past. */
export type KeyDate = { kind: KeyKind; label: string; date: string | null; done: boolean };
export type ClubScheduleView = {
  club: string; games: GameLine[]; keyDates: KeyDate[];
  injuries?: (ClubInjury & { missed: number })[];
};

export type BoxSkater = { /** In depth (stat-keys BOX_SKATER). */ deep?: DepthRow; id: string; name: string; number: number; position: string; g: number; a: number; p: number; plusMinus: number; pim: number; s: number; hits: number; blocks: number; fow: number; fol: number; toi: number; ppToi: number; shToi: number };
/** One line of the box score's penalties. `playerId` is '' for a bench penalty; `minutes` is m:ss (`<n> min` for a penalty from a save with no kind, '' for a penalty shot). */
export type PenaltyItem = {
  clock: string; club: string; player: string; playerId: string; call: string; minutes: string;
  servedBy: { id: string; name: string } | null; ejected: boolean; answered: boolean; shot: 'scored' | 'saved' | null;
};
export type BoxGoalie = { /** In depth (stat-keys BOX_GOALIE). */ deep?: DepthRow; relief?: true; id: string; name: string; number: number; shotsAgainst: number; saves: number; goalsAgainst: number; savePct: number; toi: number; decision: 'W' | 'L' | 'OTL' | null; pim: number };
export type BoxGoal = {
  clock: string; side: 'home' | 'away'; club: string;
  scorer: string; scorerId: string; assists: string[]; assistIds: string[];
  /** PP, SH, EN or EV (as a box score shows them). */
  strength: string;
  /** The score after the goal, away first ("1-2"). */
  score: string;
  /** The game-winning goal. */
  gwg: boolean;
};
export type BoxView = {
  injuries?: { id: string; name: string; team: string; period: string; clock: string; play: string; other: string; otherName: string; region: string; exit?: { period: string; clock: string; replacement?: { id: string; name: string } } }[];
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
  penalties: { period: string; items: PenaltyItem[] }[];
  shootout: { club: string; shooter: string; shooterId: string; goal: boolean }[];
  /** Team totals: [label, away, home] as strings. */
  team: { label: string; away: string; home: string }[];
  skaters: { home: BoxSkater[]; away: BoxSkater[] };
  goalies: { home: BoxGoalie[]; away: BoxGoalie[] };
  stars: { id: string; name: string; club: string; line: string }[];
  /** The goalies of record, with that game's decision. */
  decisions: { side: 'home' | 'away'; club: string; id: string; name: string; decision: 'W' | 'L' | 'OTL' }[];
  /** Shots on goal for the game (the sim keeps no per-period shots); null for a trimmed game. */
  shots: { home: number; away: number } | null;
};

/** The counts of one season line on the roster (regular season, or the playoffs): a skater's numbers or a goalie's. */
export type RosterStats = {
  gp: number; g: number; a: number; p: number; plusMinus: number; pim: number; fights: number; shots: number; toiPerGame: number;
  /** The skater's other counts: shooting and faceoff percentages are 0..1 (0 with no shot or faceoff); power-play and short-handed ice time are seconds a game. */
  shootingPct: number; hits: number; blocks: number; takeaways: number; giveaways: number; faceoffPct: number; faceoffs: number;
  ppg: number; ppp: number; shg: number; gwg: number; toiPpPerGame: number; toiShPerGame: number;
  w: number; l: number; otl: number; savePct: number; gaa: number; shutouts: number;
  gs: number; shotsAgainst: number; saves: number;
};
/** A man's season line on the roster: skaters' numbers, or a goalie's. */
export type RosterRow = RosterStats & {
  id: string; name: string; number: number; position: string; age: number; overall: number; shoots: string;
  style: string | null; secondary: string | null; badges: string[];
  /** Scratched by the owner; dressed (in the line-up); or not dressed (the coach or the owner's lines leave him out). */
  status: 'dressed' | 'scratched' | 'reserve' | 'injured';
  medical?: string;
  recall?: boolean;
  /** Where he plays: "Line 1 C", "Pair 2 RD", "Starter", "Backup". */
  slot: string | null;
  /** The same counts from this season's playoffs; null for a man with no playoff game. */
  playoffs: RosterStats | null;
  /** The contract's cap hit in dollars and the year it ends in (2032 for "2031-32"); null with none on file. */
  cap: number | null; until: number | null;
  /** The years left on it, this season counted as 1 (the contract chip's count); null with no contract. */
  yearsLeft: number | null;
  /** Null for every row when the save has growth off. */
  potential: Potential | null; trend: Trend;
};
export type RosterView = {
  club: string; mine: boolean;
  record: StandingRow;
  /** The club's cap summary and the season's cap limit, in dollars. */
  cap: ClubCap; capLimit: number;
  rows: RosterRow[];
  /** True when any row has playoff numbers. */
  hasPlayoffs: boolean;
  /** Whose line-up: the owner's lines (some groups may be the coach's) or all the coach's. */
  lineup: 'owner' | 'coach';
  /** What the coach changed from the owner's choices for the next game. */
  notes: string[];
  dressed: Dressed;
  recent: GameLine[];
  next: GameLine[];
};

/** `style`: his type, "secondary primary" ("Playmaker Sniper"), the primary alone when pure, null for a goalie or a man with none. `record`: a goalie's "W-L-OTL · .917" once he has played, else ''. */
export type LineOption = {
  recall?: boolean;
  roleStatus?: string;
  id: string; name: string; nhlId?: number;
  /** Display label, primary first (e.g. RW/LW). The actual slot has its own label. */
  position: string; /** Which hand: his `shoots`; a goalie's catching hand. */ shoots: 'L' | 'R'; overall: number; points: number; record: string; style: string | null; scratched: boolean; potential: Potential | null; trend: Trend;
  /** This season as the Stats page counts it (0 before a game); a goalie's `gp` is his games, `wins` his wins and `svPct` his save % (".917", '' before a shot faced); skaters have wins 0 and ''. */
  gp: number; g: number; a: number; wins: number; svPct: string; gaa?: string;
  /** The same counts from this season's playoffs; null for a man with no playoff game. */
  playoffs: { gp: number; g: number; a: number; wins: number; svPct: string; gaa?: string } | null;
  /** His age this season. */
  age: number;
  /** `yearsLeft` counts this season as 1; null: no contract on file. */
  contract: { capHit: number; yearsLeft: number; expiry: 'UFA' | 'RFA' } | null;
};
/** `off`: the man playing it is out of position (a defenceman at forward or a forward on defence). */
export type LineSlot = { label: string; own: string; playing: string; off: boolean; /** The man locked into this slot ('' none). The coach may skip a lock he cannot honour: `playing` is who plays. */ lock: string };
export type LineGroupKey = 'forwards' | 'defence' | 'powerPlay' | 'penaltyKill' | 'overtime';
export type LineGroup = { key: LineGroupKey; label: string; coach: boolean; units: { label: string; slots: LineSlot[] }[] };
export type UnitResults = NonNullable<import('@hockey/sim').SimResult['units']>;
export type LinesView = {
  injured?: { id: string; name: string; medical: string }[];
  control?: ClubPatch['lineControl'];
  together?: { regular: UnitResults; playoffs: UnitResults };
  club: string;
  skaters: LineOption[]; goalies: LineOption[];
  groups: LineGroup[];
  /**
   * The owner's starter (null: the coach rotates), and the coach's choice; `backupEvery`: the backup starts one game in
   * this many besides back-to-backs (the league's backupEvery for the gap between the two goalies' overalls).
   */
  goalie: { own: string | null; returning?: string; starter: string; backup: string | null; backupEvery: number };
  notes: string[];
  /** A man of this team has played a playoff game this season; `inPlayoffs`: and the playoffs are on now (the chips show playoff numbers first). */
  hasPlayoffs: boolean; inPlayoffs: boolean;
};
export type TacticKey = 'forecheck' | 'defence' | 'offence' | 'zoneEntry' | 'pinch';
/** A team stat a tactic's marker row names (see views-club.ts TACTIC_CHOICES and tactics.test.ts). */
export type TacticStat = 'hits' | 'takeaways' | 'blocks' | 'pim' | 'shotsFor' | 'shotsAgainst' | 'goalsFor' | 'goalsAgainst' | 'defenceShots' | 'forwardShots';
/** One tactic as the sim reads it: each option's tested claims. `active: false`: the stats sim does not read it. `offered: false`: worse on goals, never drawn unless saved. */
export type TacticDef = {
  key: TacticKey; label: string; default: string;
  options: { value: string; label: string; active: boolean; offered?: boolean; claims: { stat: TacticStat; dir: 'up' | 'down' }[] }[];
};
/** One tactic as the page draws it: `marks` is the short row built from the claims ('' for the default). */
export type TacticChoice = {
  key: TacticKey; label: string; default: string;
  options: { value: string; label: string; marks: string }[];
};
export type TacticsView = {
  club: string; own: SimTeam['tactics'] | null; defaults: SimTeam['tactics'];
  choices: TacticChoice[];
};

/** `potential`: his estimated attribute, a whole number above `value` (the outline of the two-part bar); null when he is locked, growth is off or it is not above the value. */
export type RatingGroup = { group: string; stars: number; /** The whole-number mean of the items: the number beside the group's heading (the one source; the card uses it too). */ average: number; /** The number and stars before the latest growth step: present only when either differs now and the step is within 30 days. */ was?: { average: number; stars: number }; items: { key: string; label: string; value: number; potential: number | null; /** His whole-number rating before the latest growth step when that was within 30 days and it differs now; else null. */ was: number | null }[] };
export type GameLogRow = {
  id: string; date: string; label: string | null; opp: string; home: boolean; result: string; outcome: 'W' | 'L' | 'OTL';
  g: number; a: number; plusMinus: number; shots: number; pim: number; fights: number; hits: number; blocks: number; toi: number;
  sa: number; sv: number; ga: number; decision: string | null;
};
/** One row of the seasons table: `kind` 'real' (the careers file), 'part' (the real part-season of the save's first year), 'sim', 'now' (this season so far) or 'total'. */
/** `split`: his line with one team in a season a trade split (the season's own row, team TOT, holds the whole of it). */
export type CareerRow = { label: string; team: string; kind: 'real' | 'part' | 'sim' | 'now' | 'split' | 'total'; cells: string[] };
type FilmSample = { games: number; seconds: number; for: number; against: number };
export type PlayerView = {
  film?: { veteran: string; name: string; requested: string; run: FilmSample; since?: FilmSample; review?: { date: string; game: string; opponent: string; played: string; focus: 'for' | 'against'; checked?: string; ready?: boolean; after?: FilmSample } };
  medical?: string;
  assignment?: 'Emergency recall' | 'Minors';
  injuryGame?: { game: string; date: string };
  /** What he is worth in a trade as the GM's own staff see it, and what makes it up (points that add up to `total`). */
  value?: import('@hockey/league').ValueParts;
  /** One of the GM's own whose next deal can be talked about now. */
  canSign?: true;
  roleOffer?: { key: string; label: string }; roleStatus?: string;
  interview?: import('@hockey/league').InterviewTurn[];
  deployment?: { label: string; members: { id: string; name: string; role: string }[] };
  nhlId?: number;
  signings?: { season: string; team: string; years: number; capHit: number }[];
  moves?: { date: string; from: string; to: string }[];
  id: string; name: string; number: number; position: string; age: number; shoots: string; catches: string | null;
  heightCm: number; weightKg: number; overall: number; club: string; mine: boolean;
  /** Same combined player type as the Lineup chip. */
  styleLabel?: string | null;
  style: { primary: string; secondary: string | null } | null; badges: string[];
  status: RosterRow['status']; slot: string | null;
  potential: Potential | null; trend: Trend;
  /** Where he was drafted; null: a real player with no draft slot (undrafted); absent: a man the save invented. */
  drafted?: { year: number; round: number; pick: number; club: string } | null;
  /** His real contract (display only), or null: not on file. */
  contract: Contract | null;
  /** The teams on his no-trade list this season, for the GM's own men with one. */
  noTrade?: string[];
  ratings: RatingGroup[];
  real: RealLine | null;
  /** His seasons: real and the save's, the Career row last; `cells` follow `columns` after Season and Team. */
  career: { regular: CareerRow[]; playoffs: CareerRow[]; columns: string[] };
  /** A man in the free-agent pool: `club` is '' and this carries his ask (years and cap hit today) and the team he left. */
  freeAgent?: { ask: Terms; from: string | null };
  /** A man who retired this summer: the page shows only what the summary knows. */
  retired?: boolean;
  /** With `retired`: he was released (an arrival pushed him out), not retired. */
  released?: boolean;
  unsigned?: boolean;
  /** His awards in the save's closed seasons, newest first (empty when none). */
  awards: { season: string; label: string; place: 'winner' | 'finalist' | 'first team' | 'second team' | 'all-rookie' }[];
  regular: SkaterTotal | GoalieTotal | null; playoffs: SkaterTotal | GoalieTotal | null;
  /** In depth, this season and the finished ones kept. */
  deep?: { regular: DeepView | null; playoffs: DeepView | null; past: PastDepth[] };
  /** The teams he has played for this season, in order, his team now last; only when more than one. */
  teams?: string[];
  log: GameLogRow[];
  /** 'all': every appearance is accounted for. 'recent': available box scores only, possibly including older games against the user's team. */
  logCovers: 'all' | 'recent';
};

/** What the hover card shows: the player page's own numbers in short. `season` is null before he has played; `categories` are the player page's group headings (label, whole rating). A man who retired this summer has `retired: true` and nothing else to show. */
export type PlayerCard = {
  medical?: string;
  assignment?: 'Emergency recall' | 'Minors';
  id: string; name: string; number: number; position: string; /** His `shoots`; a goalie's catching hand. */ shoots: 'L' | 'R'; age: number; club: string; overall: number; trend: Trend;
  retired: boolean;
  /** With `retired`: released, not retired. */
  released?: boolean;
  unsigned?: boolean;
  /** A man in the free-agent pool: `club` is '' and this carries his ask and the team he left. */
  freeAgent?: { ask: Terms; from: string | null };
  potential: Potential | null;
  contract: { capHit: number; yearsLeft: number; expiry: 'UFA' | 'RFA' } | null;
  season: { gp: number; g: number; a: number; p: number } | { gp: number; w: number; svPct: string; gaa: string } | null;
  categories: [string, number][];
};

export type StatsView = {
  query: StatsQuery & { minGp: number };
  rows: (SkaterTotal | GoalieTotal)[];
  /** With `query.set`: each row's in-depth numbers, and how many of the most games played were counted in depth (absent: all of them). */
  deep?: DepthRow[]; counted?: number;
  /** The first-column number of each row: its place in the whole league for the sorted column (every filter but the club's applies). */
  ranks: number[];
  total: number; pages: number;
  /** Rate stats: they rank only men with at least minGp games. */
  rates: string[];
};

export type TeamStatsView = { playoffs: boolean; rows: { club: string; deep: DepthRow }[] };
/** A player's in-depth numbers of a phase, with his place among the men of his kind (forwards, defencemen, goalies) with enough games. `of` 0: he has too few. */
export type DeepView = { row: DepthRow; plain: SkaterTotal | GoalieTotal; places: Record<string, number>; of: number; kind: string; counted?: number };

/** One finished season. */
export type PastSeason = {
  season: string; champion: string; finalist: string;
  mine: { club: string; w: number; l: number; otl: number; pts: number; place: number; finish: string } | null;
  clubs: { club: string; w: number; l: number; otl: number; pts: number }[];
  scorers: { id: string; name: string; club: string; gp: number; g: number; a: number; p: number }[];
  /** Rounds, first to last; empty in a season from before they were kept. */
  rounds: { high: string; low: string; winsHigh: number; winsLow: number }[][];
  awards: { label: string; winners: { id: string | null; name: string; club: string; line: string }[] }[];
  allStars: { first: { id: string | null; name: string; club: string; position: string }[]; second: { id: string | null; name: string; club: string; position: string }[] } | null;
  trades: PastTrade[]; signings: { id: string | null; name: string; position: string; from: string | null; to: string; years: number; capHit: number; kind: 'resign' | 'fa' }[];
};
export type PastTrade = { date: string; from: string; to: string; gives: { text: string; id: string | null }[]; gets: { text: string; id: string | null }[] };
/** A drafted man and what became of him: his games, goals, assists and points (a goalie's wins), his team now. `at`: 'nhl', 'prospect', 'retired', 'gone'. */
export type PastPick = {
  overall: number; round: number; club: string; from: string | null; id: string | null; name: string; position: string; mine: boolean;
  at: 'nhl' | 'prospect' | 'retired' | 'gone'; now: string | null; age: number | null; overallNow: number | null; gp: number; g: number; a: number; p: number; w: number | null;
};
export type HistoryView = {
  user: string;
  seasons: PastSeason[];
  /** `whole`: every pick of it is known. */
  drafts: { year: number; whole: boolean; picks: PastPick[] }[];
  /** The GM's own trades, newest first, by season. */
  trades: { season: string; trades: PastTrade[] }[];
};

export type SeriesView = {
  id: string; round: number; conference: string | null;
  high: string; low: string; highSeed: string; lowSeed: string; winsHigh: number; winsLow: number; winner: string | null;
  status: string; games: GameLine[];
};
export type PlayoffsView = {
  started: boolean; format: 'nhl' | 'top16'; rounds: number; round: number; champion: string | null;
  series: SeriesView[];
  /** Before the playoffs: who is in if the season ended today, and the closest clubs out, by conference. */
  picture: { conference: string; in: StandingRow[]; out: StandingRow[] }[] | null;
};

export type OffseasonView = {
  season: string; next: string; champion: ClubTag; finalist: ClubTag;
  /** The team's year as labels: "50-25-7", "6th Pacific" (as the top bar writes it), "Champions" / "Out in round 2" / "Missed". */
  club: { record: string; rank: string; playoffs: string };
  /** Everyone who retired in the league (`mine`: from the user's team). */
  /** `last`: his final regular season (GP, G, A, P); absent for a man whose summer was saved before it was recorded. */
  retired: { id: string; name: string; club: string; age: number; position: string; overall: number; mine: boolean; last?: { gp: number; g: number; a: number; p: number; w?: number }; /** Regular-season career, real plus sim (`w`: a goalie's wins); absent in a summer worked out before it was kept. */ career?: { gp: number; g: number; a: number; p: number; w?: number } }[];
  /** Everyone a new player's arrival pushed out of the league this summer (as `retired`); absent in a summer saved before the draft arrivals. */
  released?: OffseasonView['retired'];
  risers: { id: string; name: string; from: number; to: number }[]; fallers: { id: string; name: string; from: number; to: number }[];
  /** The user's team only. */
  rookies: { id: string; name: string; age: number; position: string; overall: number; potential: Potential }[];
  resigned: { id: string; name: string; years: number; capHit: number }[];
  /** The summer's market: who joined the user's team (re-signings are not here), who left it (`to` null while unsigned), the steps with the current one lit, why the team cannot start the season. Empty in a league with no market. */
  signed: { id: string; name: string; position: string; from: string | null; years: number; capHit: number }[];
  left: { id: string; name: string; position: string; to: string | null; years: number | null; capHit: number | null }[];
  steps: { key: 'lottery' | 'draft' | 'resign' | 'fa' | 'ready'; label: string; on: boolean; done: boolean }[];
  problems: string[];
  /** The slots of the owner's lines a retirement left empty. */
  holes: string[];
  /** The closed season's awards; all four are absent in a summer saved before awards existed. `team` is an abbreviation; `winners`: how many leading picks won (the rest are finalists; a Jennings has several winners). */
  awards?: { label: string; winners: number; picks: AwardPickView[] }[];
  /** The team id with the best regular-season record. */
  presidents?: { id: string; mine: boolean };
  allStar?: { first: AwardPickView[]; second: AwardPickView[] };
  allRookie?: AwardPickView[];
  /** The lottery and the draft; absent in a league with no prospects. */
  draft?: DraftDayView;
  /** The user's team's picks of this summer's draft (once the draft is done). `player`: he now stands on a roster (else he is a prospect). */
  drafted?: { id: string; name: string; position: string; round: number; overall: number; player: boolean }[];
  /** The year's five biggest trades and signings, whole league (absent in a summer saved before they were kept). A name has an `id` only while the man can still be opened. */
  moves?: {
    trades: { date: string; a: ClubTag; b: ClubTag; aGets: { text: string; id?: string }[]; bGets: { text: string; id?: string }[]; mine: boolean }[];
    signings: { id: string | null; name: string; position: string; team: ClubTag; from: ClubTag | null; years: number; capHit: number; kind: 'resign' | 'fa'; mine: boolean }[];
  };
};
export type AwardPickView = { id: string; name: string; team: string; position: string; line: string; mine: boolean };

/** One day of the calendar ticker. `opp` is a team abbreviation; `result` reads "W 4-2" once played. */
export type TickerDay = { date: string; label: string;
  today: boolean; game: { id: string; opp: string; home: boolean; played: boolean; result?: string } | null };
/** A post of the social ticker. `mine`: about the user's team. */
export type SocialPost = { id: string; handle: string; text: string; date: string; mine: boolean };
/** `days`: today and the next six (none in the off-season, after the season, or once the team is out of the playoffs); `posts`: newest first, at most 20. */
export type TickersView = { days: TickerDay[]; posts: SocialPost[] };

export type Views = {
  clubs: ClubTag[];
  summary: Summary;
  home: HomeView;
  standings: StandingsView;
  day: DayView;
  clubSchedule: ClubScheduleView;
  box: BoxView;
  save: string;
  roster: RosterView;
  lines: LinesView;
  tactics: TacticsView;
  player: PlayerView;
  playerCard: PlayerCard;
  stats: StatsView;
  teamStats: TeamStatsView;
  history: HistoryView;
  playoffs: PlayoffsView;
  offseason: OffseasonView;
  records: RecordsView;
  draftBoard: DraftBoardView;
  draftDay: DraftDayView | null;
  prospects: ProspectsView;
  prospect: ProspectView;
  prospectPanel: ProspectPanelView;
  staff: StaffPageView;
  staffPicker: StaffPickerView;
  tickers: TickersView;
  contracts: ContractsView;
  freeAgents: FreeAgentsView;
  talkList: TalkListView;
  inbox: InboxView;
  talkThread: TalkThreadView;
  people: PeopleView;
  board: BoardView;
  trades: TradesView;
  tradeTargets: { cards: CardView[]; compensated?: CardView; refused?: string };
  dealCheck: DealCheck;
  buyOutCost: { hit: number; through: string; seasons: number };
};

/** A clause in an offer or a deal: `list` the teams on it (a list only), `years` the first seasons it covers (absent: every one). */
export type ClauseView = { kind: ClauseKindOffered; list?: number; years?: number };
export type ClauseKindOffered = 'M-NTC' | 'NTC' | 'NMC';
/** The Contracts page: one row for each man signed for the coming season (an expiring man is in `expiring`, not here). `hits`: the cap hit in each of `seasons`, null where his deal does not cover it. `expiring` (row): his deal ends with the first season. */
export type ContractRow = {
  medical?: string;
  id: string; name: string; age: number; position: string; overall: number; hits: (number | null)[]; expiry: 'UFA' | 'RFA'; expiring: boolean;
  /** This season's clause, else the deal's. */
  clause: 'NMC' | 'NTC' | 'M-NTC' | 'M-NMC' | null;
  /** How many teams are on his list (a modified clause). */
  list?: number;
  /** His potential as the player page shows it (null in a league without growth). */
  potential: { stars: number; tone: 'low' | 'mid' | 'high' | 'locked' } | null;
};
/**
 * An expiring man (the summer's two windows only). `ask`: what he wants; `qualified`: a restricted man's rights kept (null for an unrestricted one); `refused`, `counter`, `short`: the talk
 * so far (`short` what was wrong with the last offer); `signed`: the terms once he signed (`ask` and `lastHit` then read his new deal).
 */
export type MoodWord = 'Cold' | 'Cool' | 'Open' | 'Warm' | 'Keen';
export type ExpiringRow = {
  medical?: string;
  id: string; name: string; age: number; position: string; overall: number; /** His last cap hit; null for a man re-signed this summer (the old deal is gone). */ lastHit: number | null; status: 'UFA' | 'RFA'; ask: Terms; qualified: boolean | null; refused: number; counter: Terms | null; counterClause: ClauseView | null; short: 'money' | 'longer' | 'shorter' | 'clause' | null; talks: boolean; signed: Terms | null; /** The clause he signed with (null when none or not signed). */ signedClause: ClauseView | null; /** The highest cap hit the cap rule accepts for him now. */ room: number;
  mood: MoodWord;
  /** His two wants and the years he prefers: null until "What matters" was said to him. */
  wants: ('Money' | 'Term' | 'Winning' | 'Staying')[] | null; prefer: number | null;
  /** The whole percent his ask moved through the talks (-6, 0). */
  askMove: number;
  /** An offer he answers tomorrow. */
  thinking: { years: number; capHit: number; clause: ClauseView | null } | null;
  canOffer: boolean; canTalk: boolean;
  /** Will not talk today / until free agency. */
  closed: 'today' | 'fa' | null;
  /** His deal is up: he can be let go now for nothing. */
  canRelease?: true;
  say: { key: Said; label: string; on: boolean }[];
  /** The clauses that may be offered with a deal ([] for a young man). */
  clauses: ClauseKindOffered[];
};
/** `held`: what the team holds back in the two windows (kept restricted men and rookie hits for spots short); space = upper − hit − dead − offers − held. */
export type CapView = { hit: number; dead: number; space: number; upper: number; lower: number; offers: number; held: number };
export type ContractsView = {
  /** The next five season labels, the one a deal signed now starts in first. */
  seasons: string[];
  rows: ContractRow[]; totals: number[];
  cap: CapView;
  counts: { F: number; D: number; G: number };
  /** Buy-outs and kept salary: the hit in each of `seasons` (null once it is paid off). */
  dead: { name: string; kept: boolean; hits: (number | null)[] }[];
  step: 'season' | 'resign' | 'fa' | 'done';
  expiring: ExpiringRow[];
  /** The re-signing day (1 to `days`) in the window; 0 outside it. */
  day: number; days: number;
  /** Other teams' re-signings of this window, newest day first, at most 30 (only in the window). */
  signedLeague: { day: number; name: string; team: string; years: number; capHit: number }[];
  auto: boolean; problems: string[];
  canBuyOut: boolean;
  /** Before the summer's windows: the men in the last year of their deals can sign their next one already, against next season's cap (`next`). */
  early?: { next: string; hit: number; dead: number; space: number; upper: number };
  /** The league has people: a man is talked to in his thread. */
  people?: true;
};
/** A man in the pool. `offers`: how many computer teams have an offer to him; `mine`: the GM's own offer and where it stands; `lost`: a man the GM bid for who signed elsewhere (he is not in the pool any more: `ask` is what he signed for). */
export type FreeAgentRow = {
  medical?: string; id: string; name: string; age: number; position: string; type: string | null; overall: number; potential: Potential | null; from: string | null; ask: Terms; offers: number; mine: { terms: Terms; clause: ClauseView | null; stand: OfferStand | null } | null; clauses: ClauseKindOffered[]; lost: { to: string; terms: Terms; reason: LostReason } | null; fits: boolean; barred: boolean; /** The highest cap hit the cap rule accepts for him now. */ room: number };
export type FreeAgentsView = { step: 'season' | 'resign' | 'fa' | 'done'; day: number; days: number; rows: FreeAgentRow[]; cap: CapView; auto: boolean; canBid: boolean; canSign: boolean };
/** The reply to each market request: the fresh views, and the refusal's words when the league said no (the state is then unchanged). */
export type MarketReply = { summary: Summary; contracts: ContractsView; freeAgents: FreeAgentsView; refused?: string };

/** The Records page. Seasons read "1985-86"; `team` is the NHL's text as given (a save's team is its id, drawn as a chip: `sim` rows). Lists are best first. */
export type RecordsView = {
  /** Newest first; `finalist` only for the save's years. */
  champions: { season: string; team: string; finalist: string | null; sim: boolean }[];
  /** The twelve awards in the page's order, then the Presidents' Trophy; years newest first, a shared award one row a winner. */
  awards: { key: string; label: string; years: { season: string; winner: string; id: string | null; team: string; finalists: string[]; sim: boolean }[] }[];
  season: { stat: string; label: string; rows: { rank: number; name: string; id: string | null; value: number; season: string; team: string; sim: boolean }[] }[];
  career: { stat: string; label: string; rows: { rank: number; name: string; id: string | null; value: number; sim: boolean }[] }[];
};

/**
 * One prospect as a table row: his facts, this season's line and what the user's staff knows of him. Nothing hidden: no level, no ceiling, no make-up.
 * A prospect no scout of the team has watched has `scouted: false` and no stars, range, role, type, `now` or `sure`.
 */
export type ProspectRow = {
  interviewed?: true;
  id: string; name: string; position: string; age: number; country: string;
  team: string; league: string; grade: 'A' | 'B' | 'C' | 'D';
  /** This season: a skater's games, goals, assists and points; a goalie's games and save percentage. gp 0: no line yet. */
  gp: number; g: number; a: number; p: number; savePct: number | null;
  /** Shots, plus-minus and penalty minutes so far; null from the summer step until the next season starts. */
  s: number | null; plusMinus: number | null; pim: number | null;
  /** Public rank in his whole class (drafted men included: it does not move during the draft); null once he is drafted. */
  rank: number | null;
  /** The staff's reading: null until a scout has watched him. `now` is his level now (the tick of the range bar). */
  type: string | null; stars: number | null; range: [number, number] | null; role: string | null; now: number | null; sure: 'low' | 'medium' | 'high' | null;
  /** How often our scouts saw him; whether the staff has a read; a gem; a bust (the lists have him high and the staff does not); the lead scout has a note on him; a scout is sent for him. */
  seen: number; scouted: boolean; gem: boolean; gemKind: string | null; bust: boolean; word: boolean; sent: boolean;
  /** The Gem / Bust column's sort value: the spots above the lists for a gem, the spots below as a negative for a bust, null for neither. */
  call: number | null;
  /** Who holds his rights (a team id); null: not picked. */
  club: string | null; picked: { year: number; round: number; overall: number } | null;
  starred: boolean; mine: boolean;
  /** A real prospect (an id of digits): numbers only, no type, no comp, no written report. */
  real: boolean;
  /** The comp's name once the staff knows it (4 viewings or a trip); null while it does not, for an unscouted man and for a real prospect. */
  comp: string | null;
  /** Our staff's rank in his whole class (the staff's own order; it does not move during the draft); null while he is not scouted. */
  ourRank: number | null;
  /** What the pending trip to see him is for; null when none is sent or it is a plain trip. */
  sentFor: Focus | null;
};
/** One game line of a prospect (the league's `GameLine`: a skater's `sa`/`ga` are 0, a goalie's `g`/`a`/`s` are 0). */
export type PanelGame = ProspectGame;
/**
 * A prospect's panel: `headline` is the short marks above his name ("◆ SLEEPER", "9 SPOTS HIGHER", "SEEN 14×", "NORDIC SCOUT"; or "NOT SCOUTED"); a leading "◆" says the man is a
 * gem, and the panel draws the green stone (`gemMark`) in its place, never the character. `report` is null when no scout has seen him and for a real prospect (`real`: numbers
 * only, no written part); a man already picked has no note, facts or bust mark (the league's `report`). `games` is his last seven (empty from the summer step); `season` the cells of his line.
 */
export type ProspectPanelView = {
  interview?: import('@hockey/league').InterviewView & { check?: { who: string; label: string; key: string } };
  /** Only fictional, unpicked members of the current class. */
  interviewYear?: number;
  interviewStage?: 'ready' | 'live';
  row: ProspectRow; headline: string[]; ourRank: number | null; consensus: number | null; report: Report | null; real: boolean;
  bio: { height: number; weight: number; shoots: 'L' | 'R' };
  games: PanelGame[]; season: { k: string; v: string }[]; league: { name: string; grade: string; ppg: string };
  /** A trip can be sent (or, once sent, changed or cancelled): a monthly step is left and he is a class member or one of ours. */
  canSend: boolean; canDraft: boolean;
  /** Another team's prospect: where a quick look at him stands. What a man with a team is worth in a trade, as the trade screens have it. */
  look: LookView | null; worth: number | null;
  /** What a trip for him can be for, by what the staff does not know yet: Potential is always there. */
  sendMenu: Focus[];
  /** The AI's note: null when the man has no note; else `k` (what the text was written for), the text kept for it (null: not written yet) and the prompt that asks for it. */
  ai: { k: string; text: string | null; prompt: string } | null;
  /** The lead scout's latest letter about him when it was written from what the staff knows now: the note box shows its words and the AI's answer is kept on it. */
  letter: { id: number; text: string; by: string } | null;
  /** The scout who knows him best (the one "Ask" goes to), when anyone has seen him and he can still be asked about; null otherwise. */
  ask: { who: string; last: string } | null;
};
/** The class of this summer's draft, undrafted, by public rank. */
export type DraftBoardView = {
  year: number; rows: ProspectRow[]; leagues: string[];
  /** The overall numbers of the picks the user's team still holds in this draft, once the lottery is turned over; else empty. */
  picks: number[];
  /** Draft day; absent when there is no draft. */ day?: DraftDayView;
};

/**
 * Draft day. `lottery` holds the places turned over so far, the 16th first (best place last), `lotteryOf` how many there are; until all are turned over
 * (and the draft has not begun) `picks` is empty and `onClock` and `mineNext` are null: nothing is given away early. `picks` is the whole order once shown
 * (`prospect` null: not made yet); `at` is the index of the pick on the clock.
 */
export type DraftDayView = {
  interviewsClosed?: true;
  year: number;
  /** `heldBy`: the team that holds this team's first-round pick, when it is another one. */
  lottery: { club: string; name: string; before: number; after: number; mine: boolean; heldBy?: string }[];
  lotteryOf: number;
  /** The lottery's teams before it is drawn, worst first: the chance of the first pick in percent, and who holds the pick when another team does. */
  odds: { club: string; name: string; odds: number; mine: boolean; heldBy?: string }[];
  /** `from`: the team whose finish placed the pick, when it was traded ("TOR": read "from TOR"). */
  picks: { round: number; overall: number; club: string; mine: boolean; from?: string; prospect: { id: string; name: string; position: string; /** He now stands on a roster (else he is still a prospect). */ player: boolean } | null }[];
  at: number;
  onClock: { round: number; overall: number; club: string; mine: boolean } | null;
  /** The user's next pick still to make (the one on the clock included). */
  mineNext: { round: number; overall: number } | null;
  auto: boolean; done: boolean;
  /** How long the computer team on the clock takes (seconds, and whether it calls a time out); null when the pick on the clock is his, the draft is over or has not begun. */
  wait: { seconds: number; timeout: boolean } | null;
  /** What the scouts say about the pick now on the clock (the GM's own, auto off): strongest first. `who`: the scout's id, `name` his name; `ai` while the AI may still be asked for the line. */
  voices: { id: number; who: string; name: string; text: string; prospect: { id: string; name: string }; ai: { k: string; prompt: string } | null }[];
  /** What the scouts said while another team is on the clock (`near`, `gone`): those made since the GM's last pick, newest first, at most three; none while his team is on the clock. */
  waiting: DraftDayView['voices'];
  /** The trades made during this draft, oldest first: `pick` is the one that was on the clock; each side with what it got. */
  trades: { id: number; pick: number; sides: { team: string; name: string; receives: string }[] }[];
  /** The teams that have called the GM about a pick and still wait for an answer. */
  calls: OfferRow[];
  /** The league trades, so a pick can be. */
  canTrade: boolean;
};
/** One team's prospects, best estimate first. */
export type ProspectsView = { club: string; name: string; rows: ProspectRow[] };
export type ProspectView = ProspectRow & {
  born: string; birthplace: string; height: number; weight: number; shoots: 'L' | 'R';
  lines: { season: string; league: string; gp: number; g: number; a: number; p: number; savePct: number | null }[];
};

/**
 * The Staff page. A scout's `views` and `players` are this season's class (the viewings of the men of this draft's class, and the players seen at least once);
 * `trips` are the trips sent for next month, in the order sent, each under the scout of the man's region (the head scout for a league nobody covers); `owed`
 * is the games his trips are owed, `month` the games he has in a month (a trip over it is carried to the next month), `canPick` that his picker has a man. No scout's ability, leaning or sureness is here. `canSend`: a monthly step is left, so a trip can be sent.
 */
/**
 * One of a scout's calls: the man, how he felt, where he went ("2027 R1 #14 TOR"), what he is now ("212 GP, 131 PTS, 81"; a goalie "58 GP, 31 W, 79"; null when he is not in the league) and `nowTeam`, the team he plays for, and whether it came good or bad (only once enough time has passed).
 * `said`: his words in the letter his feeling stood in; absent for a call kept before calls kept words.
 */
export type StaffCall = {
  name: string; feeling: Feeling; pick: string; now: string | null; nowTeam: string | null; mark: 'good' | 'bad' | null;
  said?: string;
  letterDate?: string;
  profile?: { kind: 'player' | 'prospect'; id: string };
};
export type StaffPageView = {
  scouts: { id: string; name: string; region: string; views: number; players: number; trips: { id: string; name: string; focus: Focus | null }[]; owed: number; month: number; canPick: boolean; /** His calls, newest first. */ calls: StaffCall[] }[];
  auto: boolean; canSend: boolean;
  season: { views: number; players: number; gems: number };
};
/** The men a scout can be sent to, our staff's order first (`ourRank`), then the rest by `rank` (the consensus order of the whole class). `known`: the parts of him the staff already has; `menu`: what a trip can still be for (Potential always). */
export type StaffPickerView = {
  scout: string;
  rows: { id: string; name: string; position: string; rank: number; ourRank: number | null; known: Focus[]; menu: Focus[] }[];
};

/** The Talk page. `date`: the last line's date as the page shows it ("Dec 14", "Off-season", "Draft 2027"); `last`: the start of what he said last (the AI's words when kept). */
export type TalkListView = { threads: { who: string; name: string; job: string; last: string; date: string; unread: number; waiting?: boolean }[] };
/** One line of a thread; `prospect.id` is null when he can no longer be opened; `ai` is there only while the AI may still be asked for it (the facts it was written from still stand). */
export type TalkLine = {
  id: number; date: string; mine: boolean; text: string; prospect: { id: string | null; name: string; player?: true } | null;
  choices: Choice[]; picked: string | null; ai: { k: string; prompt: string } | null; /** Part of a talk that goes back and forth. */ back?: true; /** The GM's own line gave his word on something: how it stands. */ word?: PromiseRow;
  /** A GM's line: what it is (`offer`, `proposal`, `answer`, `ask`, `packages`, `moving`), the trade cards it carries, what he decided, the man asked about, the men he would move. Absent on a scout's line. */
  kind?: string; cards?: CardView[]; yes?: boolean; reason?: string; about?: { id: string; name: string }; men?: { id: string; name: string; wants: string }[];
};
export type TalkThreadView = {
  filmOptions?: { key: string; label: string; destination: string }[];
  filmOffer?: { key: string; label: string; veteran: string }; coachOffer?: { key: string; label: string }; who: string; name: string; job: string; lines: TalkLine[];
  /** What the GM can say now, a row each; `promise`: he gives his word on something; `pick`: he goes on to choose one of `men`. */
  say?: { key: string; text: string; promise?: true; pick?: true; /** Opens the offer form (`deal`). */ offer?: true }[]; men?: Face[];
  /** Another GM's pieces the GM can ask to have put in his offer (the choices of a `pick` row in a GM's thread). */
  pieces?: { key: string; text: string; kind: 'player' | 'prospect' | 'pick' }[];
  /** A man whose next deal can be talked about now, or who has just signed it. */
  deal?: DealView;
  /** A player: his face, what is known of him and what he was promised, the newest first. */
  man?: { face: Face; known: KnownRow[]; promises: PromiseRow[] } };
/** One of the GM's people on a page: enough to draw his face. */
export type Face = { id: string; name: string; position: string; number?: number; nhlId?: number };
/** Something learned about a man: a mark (good, bad, or neither), two or three words, who said it and when. */
export type KnownRow = { label: string; tone: 'good' | 'bad' | 'even'; by: string; date: string };
/** A promise: what, when, and how it stands (`left`: games left before it is judged). */
export type PromiseRow = {
  label: string; date: string; state: 'open' | 'kept' | 'broke' | 'off'; left?: number;
  /** An open one: on its way, not on its way, or neither yet; a few words of where it is; how far along (`ice`). */
  going?: 'good' | 'bad' | 'even'; note?: string; bar?: { done: number; of: number };
};
/** A man's next deal as the talks have it: what he asks, his last answer, what the GM may offer. */
export type DealView = { status: 'UFA' | 'RFA'; now: number | null; ask: Terms; counter: Terms | null; counterClause: ClauseView | null; short: 'money' | 'longer' | 'shorter' | 'clause' | null; thinking: (Terms & { clause: ClauseView | null }) | null; refused: number; clauses: ClauseKindOffered[]; room: number; canOffer: boolean; maxYears: number };
/** A promise on the board: whose, and where to go to do something about it. */
export type BoardPromise = PromiseRow & { who: string; face: Face; act?: { label: string; href: string } };
/** `mood`: how he has seemed lately (null: nobody has heard); `trust`: where the GM stands with him. Both -2 to 2, drawn as faces. `words`: the last thing he said to the GM. */
export type BoardMan = { who: string; face: Face; mood: number | null; trust: number; words?: { text: string; date: string }; known: KnownRow[]; promises: number; asked?: true; new?: true };
export type BoardView = { men: BoardMan[]; staff: { who: string; name: string; job: string; trust: number; words?: { text: string; date: string }; new?: true }[]; promises: BoardPromise[] };
/** Who the GM can talk to: his team, his staff, the other GMs. */
export type PeopleView = { auto: boolean; team: (Face & { new?: true; known?: KnownRow })[]; staff: { who: string; name: string; job: string; new?: true }[]; gms: { team: string; name: string; teamName: string }[] };
/** After `talkRead`, `talkAnswer`, `talkAsk`: the summary (the unread number), and why nothing was done when it was refused. */
export type TalkReply = { summary: Summary; refused?: string; /** `talkAsk`: the scout asked. */ who?: string };
/** After `talkAi`: whether the words were kept. */
export type TalkAiReply = { kept: boolean; repeated?: true };


/**
 * The trade views. Values are the GM's own staff's, whole numbers; nothing of another team's own numbers is here. `sub`: "RW · 30 · 83 · $6.0M · 6 YR" for a man, "Own" or "From TOR" for a pick (a prospect: position, age and his team);
 * `blocked`: why this one cannot be asked for, in the rule's words ("Not for sale", "His contract is ending", "He will not waive", "Cannot go straight back").
 */
/** `over`: the GM's own staff would pay him less than 90% of his cap hit (after any share kept); a flag, no number. */
export type AssetRow = {
  medical?: string;
  player?: { pos: string; age: number; ovr: number; pot: string; gp: number; /** A goalie's season; the skater's numbers beside it are 0. */ net?: { w: number; svPct: number | null; gaa: number | null }; g: number; a: number; pts: number; salary: number; years: number; photo: number | null;
    /** His potential as the player page draws it (stars, certainty, locked); null when none is shown. His clause now, and the last season of his contract. */
    potential: Potential | null; clause: string | null; until: string | null };
 asset: Asset; text: string; sub: string; value: number; blocked?: string; over?: true; /** A prospect's stars and the look at him. */ kid?: KidMark };
/** A piece of a deal as it stands: its value (with the share kept that is chosen for him) and the `over` flag. */
export type RowMark = { value: number; over?: true };
export type TradeTeam = {
  id: string; name: string; gm: { id: string; name: string } | null; direction: string; needs: string[]; capSpace: number; capLimit: number;
  players: AssetRow[]; prospects: AssetRow[]; picks: AssetRow[];
  block: { id: string; name: string; line: string; wants: string }[];
};
/** A trade as it was said: the lines as said (`gives`: what the sender's side gives), the deal, the offer's id when it is an offer, and where an offer stands (null for a card that is not an offer). */
/** `left`: the days an open offer still waits (0: today), set on an open offer's card only. */
export type CardView = { gives: string[]; gets: string[]; deal: Deal; /** An offer that ran out or was declined: what both teams still have of it, to propose again. */ again?: { gives: string[]; gets: string[]; deal: Deal }; /** Current values from our staff, in the order of the pieces, including retained salary. */ values?: { gives: number[]; gets: number[] }; /** The prospects in an open offer. */ kids?: KidMark[]; offer?: number; state: 'open' | 'done' | 'declined' | 'lapsed' | null; left?: number; /** A package, counter or found deal that cannot be made as it stands (a piece is no longer where the card has it): no Load. */ stale?: true; /** An open offer while the window is shut: it cannot be accepted. */ shut?: true };
/** A GM's message: the built-in or kept AI words; `ask` while the AI has not written it yet (its key and the prompt). */
export type SaidLine = { id: number; who: string; text: string; ask: { k: string; prompt: string } | null };
export type OfferRow = { id: number; from: string; fromName: string; gm: string; card: CardView; until: string; said: SaidLine | null; /** A man of his in it has a clause and has not been asked yet. */ ask?: true };
export type TradesView = {
  open: boolean; deadline: string | null; daysLeft: number | null;
  mine: TradeTeam; other: TradeTeam | null; teams: { id: string; name: string; /** Room under the cap now, and where the team is going. */ space?: number; direction?: string }[];
  /** Every team's record (W-L-OTL) and its place in the league, by team. */
  standing: Record<string, { record: string; rank: number }>;
  offers: OfferRow[]; myBlock: string[]; blocks: { team: string; row: AssetRow; id: string; name: string; line: string; wants: string }[];
  /** The league's trades still on record, newest first: `date` is "Mar 5" for a trade in the season and "Draft", "Re-signing", "Free agency" or "Summer" for one in the summer. */
  recent: { date: string; text: string; sides?: { team: string; name: string; receives: string; /** The pieces, for a link to a man. */ pieces: { kind: Asset['kind']; id?: string; text: string }[] }[] }[];
  kept: { used: number; max: 3 };
};
export type DealCheck = {
  give: number; get: number;
  problem: string | null;
  cap: { mine: [before: number, after: number]; other: [before: number, after: number] };
  /** The men with a clause. `ask`: the GM's own man, not asked yet; `yes`: whether he would go (his own man once asked, another team's as his GM reads him). */
  clause: { id: string; name: string; text: string; ask?: true; yes?: boolean; mine?: true; /** Teams he said he would go to. */ would?: string[] }[];
  /** Each piece of the deal in the order given: `gives` and `gets` as they stand (the share kept counted). */
  rows: { gives: RowMark[]; gets: RowMark[] };
};
/**
 * The reply to each trade request: the summary and the Trades view as they stand. `said`: his new message in his thread; `yes`: what the other team decided (a proposal) or whether he has packages (`whatItTakes`);
 * `counter`: the one more piece of the GM's that would make it yes; `packages`: the cards he offered; `found`: each team's best offer (`findTrade`); `refused`: the words of a rule or of the league's no,
 * when nothing was done (a deal a rule forbids, a stale offer, a no the other GM did not say).
 */
export type TradeReply = { summary: Summary; trades: TradesView; said?: SaidLine; yes?: boolean; counter?: AssetRow; packages?: CardView[]; found?: { team: string; teamName: string; card: CardView }[]; /** `whoMoving`: the men of his message. */ men?: { id: string; name: string; wants: string }[]; /** `askWaive`: his answer. */ waive?: { id: string; name: string; yes: boolean; text: string }; refused?: string };

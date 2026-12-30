/**
 * The multi-season scorecard (seasons roll over, Task 5): the real league file (packages/data/league.json), the real
 * stats sim, growth on, every team left to the coach (the user team is the first and gets no hand-set lines). Each
 * season: the regular season, the playoffs, `closeSeason`, `startNextSeason`. One seed a worker. Prints a row per
 * measure with its band and IN or OUT, and exits 1 if any is OUT.
 *
 *   npm run seasons:scorecard -- [seeds=3] [seasons=10] [workers=4] [firstSeed=1]
 *   LEAGUE=<path> reads another league file.
 *   TUNE='{"growth":{"gapPerYear":1.2}}' merges values into the league's TUNING first (for fitting; every worker too).
 *   MARKET=0 runs the leagues without the contracts market (the old summers); the market rows are then left out.
 *   PEOPLE=1 runs them with talk and the GM's own people on (feelings move how the user team plays; nobody is ever answered).
 *   TRADES=0 runs the leagues with the market but without trades (as before the trades plan); the trade rows are then left out.
 *
 * How each row is read (per seed, that is per league; a row is IN when every seed is IN). The ten-season rows read the
 * first ten seasons (all of them in a shorter run); the rows marked "every season" read every season played:
 * - goals a game (every season): regular-season goals (the score, so a shootout winner counts) over team-games;
 * - scoring leader: the regular season's most points on an 82-game pace (times 82/84), the mean over the seasons;
 * - dressed players: every man with regular-season games, weighted by his games, with his overall and age at the
 *   season's start; the mean overall each season against season 1 (the worst season is the reading), the mean age and
 *   the share 35 or older as the mean over the seasons;
 * - the ten best skaters: the ten highest overalls among skaters at the season's start, each season against season 1;
 * - the 50 top scorers: the regular season's 50 most points, mean age, the mean over the seasons;
 * - yearly change in overall: every man (skaters and goalies) at the start of a season and of the next, by his age in
 *   the first, pooled over the seasons;
 * - rookies (generated men) who played a season at or past their lock age: their first shown estimate (made when they
 *   were signed) against the best overall they ended a season with; the share 8 or more away (read over every season
 *   played; in ten seasons only rookies signed at about 21 to 23 reach their lock, so the row leans to them);
 * - the shown tier at 20 (unlocked) against the tier shown the first season he is locked, for every man seen at both
 *   (every season played);
 * - retired skaters aged 37 or younger with 50+ points in their last season (% of retired skaters) and the yearly retirement rate of skaters rated
 *   84+ aged 34 to 37: pooled over summers 2 to 10;
 * - retirements a year: the mean of summers 2 to 10 (summer 1 clears the real file's old men and is printed alone);
 * - awards (every season of every seed pooled): the Hart, Norris, Vezina, Calder, Conn Smythe, Selke and Defensive Defenceman winners against the bars of the awards design (a share of the seasons each);
 * - the closed-season save (JSON right after `closeSeason`, the season's results still in it; the careers file is passed to `newLeague`, and the "after season 10 against season 1" row reads the save without `careers`, `alumni`, `careerBase` and `awards`, which have a row of their own, KB a season): every season under
 *   6 MB, and after season 10 no more than 3% larger than after season 1 (the prospects and the draft are in it);
 * - the draft lottery (every season of every seed pooled): the worst team picks first in 12 to 40% of the lotteries, nobody moves up more than ten places;
 * - the first overall pick's league grade (the first ten drafts of a seed): A or B in at least 7 of 10, never D;
 * - fights (season 10, the mean over the seeds; the first season's are printed beside them in the details): players
 *   with a fight and with five or more against the ranges of the sim's SEASON_ROWS, fights a game within 15% of 0.233;
 * - runaway guards (every season): the largest one-year gain in overall, the most points and the most goals by one
 *   player in a regular season (raw counts over 84 games);
 * - shown tiers of a new league (growth on, each seed's league): of unlocked men, Franchise 1% to 6% in each league and
 *   1% to 5% as the mean over the seeds; Franchise and Elite at most 15%; in each group no tier above Top line / Top
 *   pair / Starter over a quarter;
 * - the market (a league made with `market: true`; every season of every seed unless said): teams over the upper limit, teams short of 12 F / 6 D / 2 G, teams under
 *   the lower limit, the league's payroll and the lowest payroll, the highest cap hit, contracts within 20% of the minimum, the median cap share of men rated 82 to 85,
 *   players changing teams by free agency, restricted men rated 88 or more changing teams, the 20 best free agents signed by day 2, the years of new deals (mean, longest),
 *   and the summer rerun step by step ending as the one run;
 * - trades (a league made with `trades: true` and the carried picks; the GM's team trades as a computer team, so every step is passed `staff`). A league year here is a regular season plus the summer
 *   that follows it (year k = season k, then summer k: from the first day of season k to the day season k + 1 starts), so ten seasons give ten whole years of one season and one summer each, the same
 *   content as "from one summer's opening to the next" shifted half a year; season 1's summer is the first summer, the last year's summer is summer 10. The regular season is played a day at a time
 *   (`simUntil 'day'`) and the summer a step at a time (the measuring pass), and `breaches` is read on the state after each. Rows, each read on the first ten years:
 *     trades a year (mean; season and summer together); the share of a season's trades made in the last 14 days up to and including deadline day (the seasons pooled); first-round picks changing
 *     hands a year (every pick of round 1 in a deal, whoever's it was); trades with salary kept a year (one or more men kept; band 3 to 26); at the deadline (the last 14 days) the picks and prospects that move
 *     to teams then in the bottom half of the league order, as a share of all that move (pooled); teams with no trade in a year (the worst year); the most players one team trades for in a year (any
 *     year); breaches (all days and summer steps of all years); champions who received a man by trade in the regular season and still have him at the end of the playoffs, of the ten seasons.
 *     Then (prices a fan believes): first-round picks given for a man rated under 82 a year (a first in the side that
 *     got such a man, the man not a prospect); pieces a side (mean, each side of each trade, empty sides left out);
 *     trades with a side of four or more pieces (% of trades); men of 23 or under rated 88 or more traded in the ten
 *     years (0); men rated 84 or more with term given for a depth rental in the ten years (round 2, at most 1: the side that gets a man
 *     rated under 80 on an ending contract and no other man rated 80 or more, no prospect and no first gives a man rated 84 or more with two or more seasons after this one). In the details: for trades in the last 14 days the median plain value returned for a man under 82 /
 *     82 to 86 / 87 or more and the share with a first, and twenty trades of year 1 in words, evenly spaced; men rated 90 or more on ending deals sold for one prospect or one pick not a first; the five
 *     trades of the ten years in which a side loses most by plain value, what it gets counted with its own spring.
 * - long run (only with 20 or more seasons): the ten best skaters, mean of the last three seasons, within 1.5 of season
 *   1; the mean scoring leader of seasons 11 to 20 in 120 to 145.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { PENALTY_FACTS, simulateQuick, type SimResult, type SimSetup } from '@hockey/sim';
import { advanceMarket, breaches, closeSeason, deadlineDay, leagueOrder, isRookie, draftSim, goalieTotals, marketHit, minimumHit, nextUpper, openSummer, setDraftAuto, prospectAge, lockAge, newLeague, potentialOverall, saveToJson, simUntil, skaterTotals, startNextSeason, TUNING, type AwardPick, type CareersFile, type LeagueFile, type LeagueState, type PicksFile, type Prospect, type ProspectsFile, type Tier, type TradeRecord, type Asset, type LeaguePlayer, type MovedAsset } from '../src/index';
import { gauss, streamOf } from '../src/growth';
import { listOf } from '../src/trade';
import { plainValue, springValue } from '../src/trade-value';
import { firstYear, nextSeasonLabel } from '../src/labels';
import { gradeOfLeague } from '../src/places';
import { draftYear } from '../src/draft';
import { makeupOf, styleName } from '../src/makeup';
import { estimatedCeil, isRealProspect, levelAt } from '../src/prospects';
import { report as scoutReport } from '../src/report';
import { readOf, staffView } from '../src/scouting';
import { SEASON_ROWS } from '@hockey/sim/scripts/penalty-scorecard';

const ROOT = resolve(import.meta.dirname, '../../..');
const LEAGUE_PATH = process.env.LEAGUE ?? resolve(ROOT, 'packages/data/league.json');
const CAREERS_PATH = resolve(ROOT, 'packages/data/careers.json');
const PROSPECTS_PATH = resolve(ROOT, 'packages/data/prospects.json');
const PICKS_PATH = resolve(ROOT, 'packages/data/picks.json');
/** The fields the careers and awards plans add to the save: the size rows read the closed-season save without them, and one row measures them (the prospects, which have their own row, are left out the same way). */
const CAREER_FIELDS = ['careers', 'alumni', 'careerBase', 'awards'] as const;
/** The closed state's save size in bytes: whole, without the career fields, and the career fields alone. */
function saveSizes(st: LeagueState): { whole: number; plain: number; career: number; prospects: number } {
  const whole = saveToJson(st).length;
  // The prospects as the save writes them (rows), key and all.
  const prospects = whole - saveToJson({ ...st, prospects: undefined }).length;
  const rest: Record<string, unknown> = { ...st };
  const career: Record<string, unknown> = {};
  for (const k of CAREER_FIELDS) { if (k in rest) career[k] = rest[k]; delete rest[k]; }
  return { whole, plain: JSON.stringify(rest).length, career: JSON.stringify(career).length, prospects };
}
const PACE = 82 / 84;
/** The NHL's fights a game (0.233, the data file's; penalty-leaders.ts prints the same figure). */
const NHL_FIGHTS_A_GAME = PENALTY_FACTS.fights;
export const BANDS = [['19-22', 19, 22], ['23-26', 23, 26], ['27-30', 27, 30], ['31-34', 31, 34], ['35+', 35, 99]] as const;
type BandKey = (typeof BANDS)[number][0];

export type SeasonRec = {
  goals: number; teamGames: number; leader: number;
  dressedOverall: number; dressedAge: number; share35: number; share32: number; top10: number; top50age: number;
  retired: number; rookies: number;
  /** The Calder's rookies (`isRookie`), skaters: the top scorer on an 82-game pace with his name, age, games and points, and how many have 40 or more (pace). */
  topRookie: { name: string; age: number; gp: number; p: number; pace: number }; rookies40: number;
  /** Those rookies by the age the league shows (18, 19, 20, 21 and older): who played half a season or more (42 of 84 games), and who had 40 or more (pace). */
  rookHalf: number[]; rook40: number[];
  /** The summer's arrivals from prospects by the age they play next season (18, 19, 20, 21, 22 and older). */
  arrivedAge: number[];
  /** This summer's class: members with a level at 18 within 9 of a ceiling of `gap.ready.ceil` or more ("ready"), and their lines for reading. */
  ready: number; readyKids: string[];
  /** For reading: this season's rookies with half a season who arrived from prospects at 20 or older (name, age, pick, overall at arrival, line). */
  lateLines: string[];
  /** The summer's new players: from prospects (`arrived`), made for a hole (`freeAgents`), and men released. */
  arrived: number; freeAgents: number; released: number;
  /** After the summer: the largest roster of any team, and the mean roster size. */
  biggestRoster: number; meanRoster: number;
  /** Fights (rows of the players' penalty bars, read like packages/league/scripts/penalty-leaders.ts): players with a fight, players with five or more, fights a game. */
  withFight: number; withFive: number; fightsAGame: number;
  /** Retired skaters aged 37 or younger with 50+ points in their last season [those, all retired skaters]; skaters rated 84+ aged 34 to 37 [retired, all]. */
  retiredHot: [number, number]; vetRetire: [number, number];
  /** Most points and most goals by one player in the regular season (raw), the closed-season save (bytes). */
  maxPoints: number; maxGoals: number; saveClosed: number;
  /** The closed-season save without careers, alumni, careerBase and awards; those four fields alone (bytes). */
  savePlain: number; careerBytes: number;
  /** The prospects in the closed-season save, written as rows (bytes). */
  prospectBytes: number;
  /** This season's viewings by the user's scouts (`seenIn`, at the final), and the scouting state's text in bytes (the larger of the finished season and the closed one). */
  viewings: number; scoutBytes: number;
  /**
   * What the staff knew at the final: the gems on the class's board and how many have a true ceiling above the public estimate; invented prospects (class and held) with 10 or more viewings, and how
   * many have the true primary or secondary style as the stated type; the summed distance of the staff's ceiling from the truth over the class if an average scout had watched
   * each member 0, 5 and 15 times (members counted in `errN`).
   */
  staff: { gems: number; gemsReal: number; typeN: number; typeRight: number; err: [number, number, number]; errN: number };
  /** The summer's draft lottery: the worst team got the first pick; the most places any team moved up. */
  lottery?: { worstFirst: boolean; maxJump: number; firstGrade: string };
  /** Over the men at this season's start and the next: the largest gain, and the change by age band [sum, men]. */
  maxGain: number; change: Record<BandKey, [number, number]>;
  /** The season's award winners against the bars (true = the winner passes), and the winners' lines for reading. */
  awardRead: AwardRead; winners: string[];
  /** The market's readings (a league made with `market: true` only). */
  mk?: MarketRec;
  /** The year's trades (a league made with `trades: true` only). */
  tr?: TradeRec;
};
/** One league year of trades (the season, then the summer after it). */
export type TradeRec = {
  season: number; summer: number; last14: number; onDeadlineDay: number;
  kinds: { rental: number; hockey: number; cap: number; draft: number };
  firstRound: number; kept: number;
  /** At the deadline (last 14 days): picks and prospects that moved to a team then in the bottom half [those, all]. */
  dlMoves: [number, number];
  noTrade: number; /** Men traded two times or more in the season's regular-season trades. */ twice: number; mostFor: number; mostForName: string; forTop: string; champTraded: boolean; champ: string;
  /** Rules broken on a state after a day or a summer step, in words. */
  breaches: string[];
  /** Every trade as a line (kept for the first two years only). */
  lines: string[];
  /** Task 4: trades in which a side gives a first-round pick and gets no man rated 82 or more and no prospect; pieces a side summed over the sides, the sides; trades with a side of four or more. */
  lowFirst: number; pieces: number; sides: number; big: number;
  /** Men of 23 or under rated 88 or more traded (name, age, rating, date). */
  youngStars: string[];
  /** The last 14 days to the deadline: for each side giving a man on an ending contract, his rating group (0: under 82, 1: 82 to 86, 2: 87 or more), the return in plain points, whether it holds a first. */
  ending: { g: number; ret: number; first: boolean }[];
  /** The year's trades in words with each man's position, age, rating and contract (kept for the first year only). */
  words: string[];
  /** Round 2: men rated 84 or more with two or more seasons after this one given by a side that gets only a depth rental (name, rating, date); the year's five trades in which a side loses most by plain value, what it gets counted with its own spring. */
  termForDepth: string[];
  /** Men rated 90 or more on an ending contract sold for one piece that is a prospect or a pick other than a first (in words). */
  cheapStar: string[];
  worst: { loss: number; give: number; side: string; words: string }[];
};
/** What the market did: the season start after the summer (teams' caps, contracts), and the summer's signings. */
export type MarketRec = {
  /** Season start: teams over the upper limit, teams short of 12 F / 6 D / 2 G signed, teams under the lower limit; mean and lowest payroll (cap hit plus dead money) as a share of the upper; the highest cap hit as a share of the upper; the share of contracts within 20% of the minimum; the median cap share of men rated 82 to 85 aged 25 to 31 (NaN when none). */
  over: number; short: number; underLower: number; payMean: number; payMin: number; topHit: number; nearMin: number; medMid: number;
  /** The summer: men who changed teams by free agency ('fa' or 'fill', from another team); of the 20 best free agents (market hit on day 1) signed by day 2 [signed, counted]; the new deals' years ('resign' and 'fa') and the longest with a new team; men leaving unsigned rated 80+ aged 32 or younger. */
  moved: number; top20: [number, number]; years: number[]; longestNew: number; eliteUnsigned: number;
  /** For reading: the pool at day 1, 'fa' signings by day (1 to 10), 'qualify' and 'fill' signings, buy-outs, men left unsigned, the five largest new deals. */
  /** Breaches of the trade rules read after each step of the summer's measuring pass (read in every league, so a league without trades shows what the market alone does). */
  breaches: string[];
  pool: number; rfaPool85: number; rfaMoved88: number; faByDay: number[]; qualify: number; fill: number; buyouts: number; unsigned: number; big5: string[]; same: boolean;
};
export type AwardRead = { hart: boolean; hartGoalie: boolean; norris: boolean; vezina: boolean; calder: boolean; smythe: boolean; selke: boolean; defD: boolean };
export type SeedRec = {
  seed: number; seasons: SeasonRec[];
  /** Per band: [sum of changes, men] for all, skaters, goalies. */
  change: Record<BandKey, { all: [number, number]; skaters: [number, number]; goalies: [number, number] }>;
  rookieMiss: [number, number]; tierDiff: [number, number]; saveBytes: number; secs: number;
  /** Rookies: mean of best minus first estimate; tier at the lock above / below the tier at 20 (rungs counted on the man's ladder). */
  rookieBias: number; tierMoves: { up: number; down: number };
  /** Save sizes (bytes) for comparison: after season 1 is closed, and at the start of the season after the last. */
  saveFirst: number; saveNext: number;
  /** The largest yearly gain in overall, and how many yearly gains were 8 or more. */
  bigGain: { max: number; over8: number; n: number };
  /** Shown tiers of the new league: group -> tier -> count of unlocked men. */
  tiers: Record<'F' | 'D' | 'G', Record<string, number>>;
  /** The first five drafts: each pick's round and whether he played an NHL game within five years (seasons after the draft). */
  picks: { round: number; played: boolean; cls: number }[];
  /** The first pick of each summer whose 22nd season falls inside the run: his overall at the start of it (0 when he is not on a team). */
  firstAt22: { year: number; overall: number }[];
  /** Each summer's first overall pick: the age he arrived at, or where he is at the end of the run ('held' with rights, 'gone' when he left unplayed). */
  firstFate: string[];
};

const groupOf = (pos: string): 'F' | 'D' | 'G' => (pos === 'G' ? 'G' : pos === 'LD' || pos === 'RD' ? 'D' : 'F');
const mean = (v: number[]) => (v.length === 0 ? NaN : v.reduce((a, b) => a + b, 0) / v.length);
const players = (st: LeagueState) => st.clubs.flatMap((c) => c.players);
const round1 = (x: number) => Math.round(x * 10) / 10;
const f1 = (x: number) => x.toFixed(1);
/** The ten-season rows read this many seasons at most. */
export const TEN = 10;

const median = (v: number[]): number => { if (v.length === 0) return NaN; const a = [...v].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 === 1 ? a[m]! : (a[m - 1]! + a[m]!) / 2; };

/** The season's start after a market summer: caps and contracts of every team. */
function startRead(st: LeagueState): Pick<MarketRec, 'over' | 'short' | 'underLower' | 'payMean' | 'payMin' | 'topHit' | 'nearMin' | 'medMid'> {
  const { upper, lower } = st.capLimits, min = minimumHit(upper);
  const pay = st.clubs.map((c) => c.cap.hit + c.cap.dead);
  const all = st.clubs.flatMap((c) => c.players);
  const need = { F: 12, D: 6, G: 2 };
  const short = st.clubs.filter((c) => (['F', 'D', 'G'] as const).some((g) => c.players.filter((p) => groupOf(p.position) === g && p.contract !== null).length < need[g])).length;
  const mid = all.filter((p) => p.overall >= 82 && p.overall < 86 && p.age >= 25 && p.age <= 31 && p.contract !== null).map((p) => p.contract!.capHit / upper);
  return {
    over: pay.filter((x) => x > upper).length, short, underLower: pay.filter((x) => x < lower).length,
    payMean: mean(pay) / upper, payMin: Math.min(...pay) / upper,
    topHit: Math.max(...all.map((p) => p.contract?.capHit ?? 0)) / upper,
    nearMin: all.filter((p) => (p.contract?.capHit ?? 0) <= 1.2 * min).length / all.length, medMid: median(mid),
  };
}

/**
 * The summer's market from the closed state (the summer `closeSeason` ran) and the end-of-season state before it. The 20 best free agents are read in a separate pass that
 * runs the same summer step by step (`openSummer`, the staff's draft, `advanceMarket` with the staff) and looks at the pool on day 1; it must end with the same signings.
 */
function summerRead(before: LeagueState, closed: LeagueState): Omit<MarketRec, 'over' | 'short' | 'underLower' | 'payMean' | 'payMin' | 'topHit' | 'nearMin' | 'medMid'> {
  const signed = closed.market!.signed;
  const by = new Map(closed.clubs.flatMap((c) => c.players).map((p) => [p.id, p] as const));
  const newDeals = signed.filter((x) => x.kind === 'resign' || x.kind === 'fa');
  const moved = signed.filter((x) => (x.kind === 'fa' || x.kind === 'fill') && x.from !== null && x.from !== x.to).length;
  const faByDay = Array.from({ length: 10 }, (_, d) => signed.filter((x) => x.kind === 'fa' && x.day === d + 1).length);
  const key = (c: { id: string; deadMoney?: { id: string; through: string }[] }) => (c.deadMoney ?? []).map((d) => `${c.id}:${d.id}:${d.through}`);
  const had = new Set(before.clubs.flatMap(key));
  const buyouts = closed.clubs.flatMap(key).filter((k) => !had.has(k)).length;
  const left = closed.freeAgents ?? [];
  // The measuring pass.
  const bre: string[] = [];
  const check = (x: LeagueState, prev: LeagueState | undefined, what: string): void => { for (const b of breaches(x, prev)) bre.push(`${before.season} summer, ${what}: ${b}`); };
  let s = openSummer(before, { staff: true });
  check(s, undefined, 'draft opens');
  if (s.draft !== undefined && s.draft !== null) s = draftSim(setDraftAuto(s, true), 'end');
  for (let g = 0; g < 40 && s.market!.step === 'resign'; g++) { const was = s; s = advanceMarket(s, { staff: true }); check(s, was, `re-signing ${g + 1}`); }
  const pool = s.freeAgents ?? [], up = nextUpper(s);
  const rfaIds = new Set(pool.filter((f) => f.player.contract?.expiry === 'RFA' && f.player.overall >= 85).map((f) => f.player.id));
  const rfaAll = new Set(pool.filter((f) => f.player.contract?.expiry === 'RFA').map((f) => f.player.id));
  const top = [...pool].sort((a, b) => marketHit(b.player, s, up) - marketHit(a.player, s, up) || (a.player.id < b.player.id ? -1 : 1)).slice(0, 20).map((f) => f.player.id);
  for (let g = 0; g < 40 && s.market!.step !== 'done'; g++) { const was = s; s = advanceMarket(s, { staff: true }); check(s, was, `free agency ${g + 1}`); }
  const same = JSON.stringify(s.market!.signed) === JSON.stringify(signed);
  const quick = new Set(s.market!.signed.filter((x) => x.day >= 1 && x.day <= 2 && x.kind === 'fa').map((x) => x.id));
  const limit = closed.capLimits.upper;
  const big5 = [...newDeals].sort((a, b) => b.capHit - a.capHit).slice(0, 5).map((x) => { const p = by.get(x.id); return `${x.name} (${p?.age ?? '?'}, ovr ${p === undefined ? '?' : p.overall.toFixed(0)}) ${x.years}y ${(100 * x.capHit / limit).toFixed(1)}%${x.kind === 'resign' ? ' re' : ''}`; });
  return {
    moved, top20: [top.filter((id) => quick.has(id)).length, top.length], years: newDeals.map((x) => x.years),
    longestNew: Math.max(0, ...newDeals.filter((x) => x.from !== x.to).map((x) => x.years)), eliteUnsigned: left.filter((f) => f.player.overall >= 80 && f.player.age <= 32).length,
    breaches: bre, pool: pool.length, rfaPool85: rfaIds.size, rfaMoved88: signed.filter((x) => rfaAll.has(x.id) && x.from !== null && x.from !== x.to && (by.get(x.id)?.overall ?? 0) >= 88).length, faByDay, qualify: signed.filter((x) => x.kind === 'qualify').length, fill: signed.filter((x) => x.kind === 'fill').length, buyouts, unsigned: left.length, big5, same,
  };
}

/** The shown estimate a man gets with no `prev` (what potential.ts showPotential draws before any one-rung hold). */
function firstEstimate(st: LeagueState, id: string, season: string): number {
  const p = players(st).find((q) => q.id === id)!, d = st.dev[id]!, P = TUNING.potential;
  const err = Math.max(P.err.min, P.err.base - P.err.perYear * Math.max(0, p.age - 18));
  const z0 = gauss(streamOf(st.seed, id, `shown:${season}`));
  return round1(Math.min(99, Math.max(p.overall, potentialOverall(p, d) + z0 * err)));
}

function newTiers(st: LeagueState): SeedRec['tiers'] {
  const out: SeedRec['tiers'] = { F: {}, D: {}, G: {} };
  for (const p of players(st)) { const s = st.shown[p.id]; if (s === undefined || s.locked) continue; const g = out[groupOf(p.position)]; g[s.tier] = (g[s.tier] ?? 0) + 1; }
  return out;
}

/** The season's winners against the bars; `st` is the finished season, `closed` the same after `closeSeason`, `start` the men's age and position at the season's start. */
function readAwards(st: LeagueState, closed: LeagueState, start: Map<string, { age: number; pos: string }>): { read: AwardRead; winners: string[] } {
  const y = closed.offseason!.awards!;
  const sk = skaterTotals(st), gl = goalieTotals(st);
  const first = (k: keyof typeof y.awards) => y.awards[k][0];
  const hart = first('hart')!, norris = first('norris')!, vezina = first('vezina')!, calder = first('calder')!, smythe = first('smythe')!, selke = first('selke')!, defD = first('defD')!;
  const topFive = (list: { id: string }[], id: string) => list.slice(0, 5).some((x) => x.id === id);
  const sv = gl.filter((g) => g.gp >= TUNING.awards.vezina.minGames).sort((a, b) => b.savePct - a.savePct || (a.id < b.id ? -1 : 1));
  const line = (p: AwardPick | undefined) => (p === undefined ? '-' : `${p.name} (${p.club} ${p.position}, ${start.get(p.id)?.age ?? '?'}) ${p.line}`);
  const read: AwardRead = {
    hart: hart.position === 'G' || topFive(sk, hart.id), hartGoalie: hart.position === 'G',
    norris: topFive(sk.filter((t) => t.position === 'LD' || t.position === 'RD'), norris.id),
    vezina: topFive(sv, vezina.id),
    calder: (start.get(calder.id)?.age ?? 99) <= 24,
    smythe: smythe.club === closed.offseason!.champion,
    selke: (sk.find((t) => t.id === selke.id)?.p ?? 0) >= 40,
    defD: defD.id !== norris.id,
  };
  const winners = [`${st.season}`, ...(['hart', 'norris', 'vezina', 'calder', 'selke', 'smythe', 'defD'] as const).map((k) => `${k}: ${line(first(k))}`)];
  return { read, winners };
}

/** Plays `seasons` seasons of `file` on league seed `seed`. `onDayZero` sees the state at the start of every season (the first, and each after `startNextSeason`, the last included). */
export function playSeed(file: LeagueFile, seed: number, seasons: number, onDayZero?: (st: LeagueState) => void, careers?: CareersFile, prospects?: ProspectsFile, market = false, pickFile?: PicksFile): SeedRec {
  const t0 = performance.now();
  let goals = 0, teamGames = 0;
  const sim = (setup: SimSetup): SimResult => {
    const r = simulateQuick(setup);
    if (setup.kind === 'regular') { goals += r.score.home + r.score.away; teamGames += 2; }
    return r;
  };
  let st = newLeague(file, file.clubs[0]!.id, seed, { growth: true, careers, prospects, ...(process.env.PEOPLE === '1' ? { talk: true, people: true } : {}), ...(market ? { market: true } : {}), ...(market && pickFile !== undefined ? { trades: true, picks: pickFile } : {}) });
  const tiers = newTiers(st);
  const change = Object.fromEntries(BANDS.map(([k]) => [k, { all: [0, 0], skaters: [0, 0], goalies: [0, 0] }])) as SeedRec['change'];
  const recs: SeasonRec[] = [];
  const estimate = new Map<string, number>(), best = new Map<string, number>(), lockedPlayed = new Set<string>();
  const at20 = new Map<string, Tier>(), atLock = new Map<string, Tier>();
  let saveBytes = 0, saveFirst = 0;
  const bigGain = { max: 0, over8: 0, n: 0 };
  const firstGame = new Map<string, number>(), classes: { round: number; id: string }[][] = [];
  const firsts: { id: string; born: string; year: number; overall?: number }[] = [];
  // Every prospect's pick number (0: undrafted), and each arrival's age and overall when he arrived.
  const slotOf = new Map<string, number>((st.prospects ?? []).map((q) => [q.id, q.picked?.[1] ?? 0]));
  const arrival = new Map<string, { age: number; overall: number }>();
  const bucket = (age: number, top: number) => Math.min(top, Math.max(18, age)) - 18;
  // Trades: the highest trade id seen; each year's trades are read as they are made.
  let lastTrade = 0;
  for (let s = 0; s < seasons; s++) {
    onDayZero?.(st);
    for (const f of firsts) if (f.overall === undefined) {
      const m = players(st).find((p) => p.id === f.id);
      if (m !== undefined && m.age === 22) f.overall = m.overall;
      else if (prospectAge({ born: f.born } as Prospect, st.season) === 22) f.overall = 0;
    }
    const start = new Map(players(st).map((p) => [p.id, { overall: p.overall, age: p.age, pos: p.position }]));
    for (const p of players(st)) {
      const sh = st.shown[p.id];
      if (sh === undefined) continue;
      if (!sh.locked && p.age === 20 && !at20.has(p.id)) at20.set(p.id, sh.tier);
      if (sh.locked && at20.has(p.id) && !atLock.has(p.id)) atLock.set(p.id, sh.tier);
      if (estimate.has(p.id) && p.age >= lockAge(st.dev[p.id]!)) lockedPlayed.add(p.id);
    }
    goals = 0; teamGames = 0;
    // Trades: the regular season a day at a time (the GM's team trades as a computer team), each new trade read on the state it was made in, the trade rules read after every day.
    const trading = st.trade !== undefined;
    const names = new Map(st.clubs.map((c) => [c.id, c.name] as const));
    const seasonTrades: TradeRecord[] = [], lines: string[] = [], bre: string[] = [], dlMoves: [number, number] = [0, 0];
    const looks: ReturnType<typeof readTrade>[] = [], endingRet: { g: number; ret: number; first: boolean }[] = [];
    const dl = trading ? deadlineDay(st) : 0;
    if (trading) {
      for (;;) {
        const was = st, next = simUntil(st, sim, 'day', undefined, { staff: true });
        if (next === st) break;
        st = next;
        const fresh = st.trade!.done.filter((r) => r.id > lastTrade);
        if (fresh.length > 0) {
          lastTrade = fresh[fresh.length - 1]!.id;
          const order = leagueOrder(st), rank = (id: string) => order.indexOf(id) + 1;
          for (const r of fresh) {
            seasonTrades.push(r);
            const look = readTrade(st, r, was);
            looks.push(look);
            if (r.day >= dl - 13 && r.day <= dl) endingRet.push(...look.ending);
            lines.push(`${r.date} (#${rank(r.from)}) ${names.get(r.from)} trade ${listOf(r.gives)} to (#${rank(r.to)}) ${names.get(r.to)} for ${listOf(r.gets)} [${r.kind ?? '-'}]`);
            if (r.day >= dl - 13 && r.day <= dl) {
              for (const [assets, to] of [[r.gives, r.to], [r.gets, r.from]] as const) for (const a of assets) if (a.kind !== 'player') { dlMoves[1]++; if (rank(to) > order.length / 2) dlMoves[0]++; }
            }
          }
        }
        for (const b of breaches(st, was)) bre.push(`${st.season} day ${st.day}: ${b}`);
        if (st.phase !== 'regular') break;
      }
    }
    const beforePlayoffs = st;
    st = simUntil(st, sim, 'end', undefined, trading ? { staff: true } : undefined);
    if (trading) for (const b of breaches(st, beforePlayoffs)) bre.push(`${st.season} playoffs: ${b}`);
    for (const p of players(st)) if (estimate.has(p.id)) best.set(p.id, Math.max(best.get(p.id) ?? -Infinity, p.overall));
    const book = st.stats.regular;
    let w = 0, wo = 0, wa = 0, w35 = 0, w32 = 0;
    for (const [id, x] of start) {
      const gp = (x.pos === 'G' ? book.goalies[id]?.gp : book.skaters[id]?.gp) ?? 0;
      if (gp === 0) continue;
      w += gp; wo += gp * x.overall; wa += gp * x.age; if (x.age >= 35) w35 += gp; if (x.age >= 32) w32 += gp;
    }
    const top10 = mean([...start.values()].filter((x) => x.pos !== 'G').map((x) => x.overall).sort((a, b) => b - a).slice(0, 10));
    const totals = skaterTotals(st);
    const top50 = [...totals].sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : 1)).slice(0, 50);
    const leader = Math.max(...totals.map((t) => t.p)) * PACE;
    const rooks = totals.filter((t) => t.position !== 'G' && isRookie(st, { id: t.id, age: start.get(t.id)?.age ?? 99 })).sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : 1));
    const topRookie = { name: rooks[0]?.name ?? '-', age: start.get(rooks[0]?.id ?? '')?.age ?? 0, gp: rooks[0]?.gp ?? 0, p: rooks[0]?.p ?? 0, pace: (rooks[0]?.p ?? 0) * PACE };
    const rookies40 = rooks.filter((t) => t.p * PACE >= 40).length;
    const rookHalf = [0, 0, 0, 0], rook40 = [0, 0, 0, 0], lateLines: string[] = [];
    for (const t of rooks) {
      const age = start.get(t.id)?.age ?? 99;
      if (t.gp >= 42) rookHalf[bucket(age, 21)]!++;
      if (t.p * PACE >= 40) rook40[bucket(age, 21)]!++;
      const a = arrival.get(t.id);
      if (t.gp >= 42 && a !== undefined && a.age >= 20) lateLines.push(`${t.name} ${age} (pick ${slotOf.get(t.id) || '-'}, arrived ${f1(a.overall)}) ${t.gp}gp ${t.g}-${t.a}-${t.p}`);
    }
    const RD = TUNING.prospects.gap.ready, readyKids: string[] = [];
    for (const q of st.prospects ?? []) {
      if (q.year !== draftYear(st) || q.ceil < RD.ceil) continue;
      const l18 = levelAt(st.seed, q.id, q.ceil, 18, q.position);
      if (q.ceil - l18 <= 9) readyKids.push(`${draftYear(st)} ${q.name} (${q.id}) ceil ${f1(q.ceil)} at 18 ${f1(l18)}`);
    }
    for (const [id, x] of [...Object.entries(book.skaters), ...Object.entries(book.goalies)]) if (x.gp > 0 && !firstGame.has(id)) firstGame.set(id, s);
    const closed = closeSeason(st);
    const mkSummer = closed.market !== undefined ? summerRead(st, closed) : undefined;
    let tr: TradeRec | undefined;
    if (trading) {
      const summerTrades = closed.trade!.done.filter((r) => r.id > lastTrade);
      if (summerTrades.length > 0) lastTrade = summerTrades[summerTrades.length - 1]!.id;
      for (const r of summerTrades) if (s < 2) lines.push(`${r.date} summer ${r.step ?? '-'} ${names.get(r.from)} trade ${listOf(r.gives)} to ${names.get(r.to)} for ${listOf(r.gets)} [${r.kind ?? '-'}]`);
      const all = [...seasonTrades, ...summerTrades];
      for (const r of summerTrades) looks.push(readTrade(closed, r, closed));
      const involved = new Set(all.flatMap((r) => [r.from, r.to]));
      const forCount = new Map<string, number>();
      const forKind = new Map<string, string>();
      for (const r of all) {
        const mark = (id: string): void => { forCount.set(id, (forCount.get(id) ?? 0) + 1); forKind.set(id, (forKind.get(id) ?? '') + (r.kind ?? '-')[0]); };
        for (const a of r.gives) if (a.kind === 'player') mark(r.to);
        for (const a of r.gets) if (a.kind === 'player') mark(r.from);
      }
      const champ = st.playoffs!.champion!;
      const champRoster = new Set(st.clubs.find((c) => c.id === champ)!.players.map((p) => p.id));
      const champTraded = seasonTrades.some((r) => (r.to === champ && r.gives.some((a) => a.kind === 'player' && champRoster.has(a.id!))) || (r.from === champ && r.gets.some((a) => a.kind === 'player' && champRoster.has(a.id!))));
      const kinds = { rental: 0, hockey: 0, cap: 0, draft: 0 };
      for (const r of all) if (r.kind !== undefined) kinds[r.kind]++;
      tr = {
        season: seasonTrades.length, summer: summerTrades.length, last14: seasonTrades.filter((r) => r.day >= dl - 13 && r.day <= dl).length, onDeadlineDay: seasonTrades.filter((r) => r.day === dl).length, kinds,
        firstRound: all.reduce((a, r) => a + [...r.gives, ...r.gets].filter((x) => x.kind === 'pick' && / 1st \(/.test(x.text)).length, 0),
        kept: all.filter((r) => [...r.gives, ...r.gets].some((x) => x.keep !== undefined)).length,
        dlMoves, twice: twiceOf(seasonTrades), noTrade: st.clubs.filter((c) => !involved.has(c.id)).length, mostFor: Math.max(0, ...forCount.values()), mostForName: names.get([...forCount.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '') ?? '-', forTop: [...forCount.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 6).map(([id, n]) => `${id} ${n} ${[...(forKind.get(id) ?? '')].sort().join('')}`).join(', '), champTraded, champ: names.get(champ) ?? champ,
        breaches: [...bre, ...(mkSummer?.breaches ?? [])], lines,
        lowFirst: looks.filter((x) => x.lowFirst).length, pieces: looks.reduce((a, x) => a + x.pieces[0] + x.pieces[1], 0), sides: 2 * looks.length,
        big: looks.filter((x) => x.pieces[0] >= 4 || x.pieces[1] >= 4).length, youngStars: looks.flatMap((x) => x.young), ending: endingRet,
        words: s < 1 ? looks.map((x) => x.words) : [],
        termForDepth: looks.flatMap((x) => x.termForDepth), cheapStar: looks.flatMap((x) => x.cheapStar),
        worst: looks.map((x) => x.worst).sort((a, b) => b.loss - a.loss).slice(0, 5),
      };
    }
    if (s < 5) classes.push(closed.draft!.picks.map((k) => ({ round: k.round, id: k.prospect! })));
    for (const k of closed.draft!.picks) if (k.prospect !== null) slotOf.set(k.prospect, k.overall);
    for (let i = 0; i < readyKids.length; i++) { const id = /\((.+?)\)/.exec(readyKids[i]!)![1]!; readyKids[i] += `, pick ${slotOf.get(id) || '-'}`; }
    { const top = closed.draft!.picks[0]!, pr = st.prospects?.find((q) => q.id === top.prospect) ?? null; if (pr !== null) firsts.push({ id: pr.id, born: pr.born, year: s }); }
    const { read: awardRead, winners } = readAwards(st, closed, start);
    const sizes = saveSizes(closed);
    const scoutText = (x: LeagueState): number => JSON.stringify({ scouts: x.scouts, viewings: x.viewings, seenIn: x.seenIn, sent: x.sent, autoScout: x.autoScout }).length;
    const viewings = Object.values(st.seenIn ?? {}).reduce((a, v) => a + v.reduce((b, n) => b + n, 0), 0);
    const staff: SeasonRec['staff'] = { gems: 0, gemsReal: 0, typeN: 0, typeRight: 0, err: [0, 0, 0], errN: 0 };
    for (const q of st.prospects ?? []) {
      const v = staffView(st, q);
      if (!v.scouted) continue;
      if (q.club === null && q.year === draftYear(st) && v.gem !== null) { staff.gems++; if (q.ceil > estimatedCeil(q, 'public', st.seed, st.season).value) staff.gemsReal++; }
      if (v.seen >= 10 && !isRealProspect(q)) {
        const m = makeupOf(q, st.seed), r = scoutReport(st, q);
        if (m.primary !== null && r !== null) { staff.typeN++; if (r.type === styleName(m.primary) || (m.secondary !== null && r.type === styleName(m.secondary))) staff.typeRight++; }
      }
    }
    // An average scout (the staff's mean ability, no leaning, as sure as his reading deserves) watching each class member 0, 5 and 15 times.
    const avg = { id: 'avg', name: 'Average', region: 'any', ability: TUNING.scouting.ability.mean, leaning: 'none', sure: 1 } as const;
    for (const q of st.prospects ?? []) {
      if (q.club !== null || q.year !== draftYear(st)) continue;
      const read = (n: number): number => readOf({ ...st, scouts: [avg], viewings: { [q.id]: [n] } }, q)!.ceil;
      staff.err[0] += Math.abs(estimatedCeil(q, 'public', st.seed, st.season).value - q.ceil);
      staff.err[1] += Math.abs(read(5) - q.ceil); staff.err[2] += Math.abs(read(15) - q.ceil); staff.errN++;
    }
    const saveClosed = sizes.whole;
    if (s === seasons - 1) saveBytes = saveClosed;
    if (s === 0) saveFirst = saveClosed;
    const o = closed.offseason!;
    for (const r of o.rookies) estimate.set(r.id, firstEstimate(closed, r.id, o.next));
    const goneIds = new Set(o.retired.map((r) => r.id));
    const fa = o.rookies.filter((r) => /^r\d+-\d+$/.test(r.id)).length;
    const arrivedAge = [0, 0, 0, 0, 0];
    for (const r of o.rookies) if (!/^r\d+-\d+$/.test(r.id)) { arrivedAge[bucket(r.age, 22)]!++; arrival.set(r.id, { age: r.age, overall: r.overall }); }
    const gone = o.retired.filter((r) => r.position !== 'G');
    const vets = st.clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G' && p.overall >= 84 && p.age >= 34 && p.age <= 37);
    const rec: SeasonRec = {
      topRookie, rookies40, rookHalf, rook40, arrivedAge, ready: readyKids.length, readyKids, lateLines,
      retiredHot: [gone.filter((r) => (r.last?.p ?? 0) >= 50 && r.age <= 37).length, gone.length], vetRetire: [vets.filter((p) => goneIds.has(p.id)).length, vets.length],
      goals, teamGames, leader, dressedOverall: wo / w, dressedAge: wa / w, share35: w35 / w, share32: w32 / w, top10,
      top50age: mean(top50.map((t) => start.get(t.id)?.age ?? NaN)), retired: o.retired.length, rookies: o.rookies.length, arrived: o.rookies.length - fa, freeAgents: fa, released: o.released?.length ?? 0,
      biggestRoster: Math.max(...closed.clubs.map((c) => c.players.length)), meanRoster: mean(closed.clubs.map((c) => c.players.length)),
      withFight: totals.filter((t) => t.fights >= 1).length, withFive: totals.filter((t) => t.fights >= 5).length,
      fightsAGame: totals.reduce((a, t) => a + t.fights, 0) / teamGames,
      maxPoints: Math.max(...totals.map((t) => t.p)), maxGoals: Math.max(...totals.map((t) => t.g)), saveClosed, savePlain: sizes.plain, careerBytes: sizes.career, prospectBytes: sizes.prospects, viewings, scoutBytes: Math.max(scoutText(st), scoutText(closed)), staff,
      lottery: { firstGrade: gradeOfLeague(st.prospects?.find((q) => q.id === closed.draft!.picks[0]!.prospect)?.league ?? ''), worstFirst: closed.draft!.lottery.find((l) => l.after === 1)!.before === 1, maxJump: Math.max(...closed.draft!.lottery.map((l) => l.before - l.after)) },
      maxGain: -Infinity, change: Object.fromEntries(BANDS.map(([k]) => [k, [0, 0]])) as SeasonRec['change'], awardRead, winners,
    };
    rec.tr = tr;
    recs.push(rec);
    st = startNextSeason(closed);
    if (mkSummer !== undefined) rec.mk = { ...mkSummer, ...startRead(st) };
    for (const p of players(st)) {
      const x = start.get(p.id);
      if (x === undefined) continue;
      const band = BANDS.find(([, lo, hi]) => x.age >= lo && x.age <= hi);
      if (band === undefined) continue;
      const c = change[band[0]], d = p.overall - x.overall;
      bigGain.max = Math.max(bigGain.max, d); bigGain.n++; if (d >= 8) bigGain.over8++;
      rec.maxGain = Math.max(rec.maxGain, d); rec.change[band[0]][0] += d; rec.change[band[0]][1]++;
      c.all[0] += d; c.all[1]++;
      const k = x.pos === 'G' ? c.goalies : c.skaters; k[0] += d; k[1]++;
    }
  }
  onDayZero?.(st);
  const rk = [...lockedPlayed].filter((id) => best.has(id));
  const rookieMiss: [number, number] = [rk.filter((id) => Math.abs(best.get(id)! - estimate.get(id)!) >= 8).length, rk.length];
  const rookieBias = mean(rk.map((id) => best.get(id)! - estimate.get(id)!));
  const both = [...atLock.keys()];
  const order = ['Franchise', 'Elite', 'Top line', 'Top pair', 'Starter', 'Top 6', 'Top 4', 'Top 9', 'Bottom pair', 'Backup', 'Depth'];
  const tierMoves = { up: both.filter((id) => order.indexOf(atLock.get(id)!) < order.indexOf(at20.get(id)!)).length, down: both.filter((id) => order.indexOf(atLock.get(id)!) > order.indexOf(at20.get(id)!)).length };
  const tierDiff: [number, number] = [both.filter((id) => atLock.get(id) !== at20.get(id)).length, both.length];
  const picks = classes.flatMap((cl, k) => cl.map((x) => ({ round: x.round, played: (firstGame.get(x.id) ?? Infinity) <= k + 5, cls: k })));
  const firstAt22 = firsts.filter((f) => f.overall !== undefined).map((f) => ({ year: f.year, overall: f.overall! }));
  const firstFate = firsts.map((x) => { const a = arrival.get(x.id); return `${2026 + x.year}: ${a !== undefined ? `arrived at ${a.age}` : st.prospects?.some((q) => q.id === x.id) ? 'held' : 'gone'}`; });
  return { seed, seasons: recs, picks, firstAt22, firstFate, change, rookieMiss, tierDiff, rookieBias, tierMoves, saveFirst, saveNext: saveToJson(st).length, bigGain, saveBytes, secs: (performance.now() - t0) / 1000, tiers };
}

/** Plays the seeds on worker threads (one seed a worker at a time); the records in seed order. */
export async function playSeedsParallel(seeds: number[], seasons: number, workers: number, leaguePath = LEAGUE_PATH): Promise<SeedRec[]> {
  const parts: number[][] = Array.from({ length: Math.max(1, Math.min(workers, seeds.length)) }, () => []);
  seeds.forEach((s, i) => parts[i % parts.length]!.push(s));
  const out = await Promise.all(parts.map((part) => new Promise<SeedRec[]>((ok, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seasonsScorecard: true, seeds: part, seasons, leaguePath, market: process.env.MARKET !== '0', trades: process.env.MARKET !== '0' && process.env.TRADES !== '0' } });
    w.once('message', ok);
    w.once('error', fail);
  })));
  return out.flat().sort((a, b) => a.seed - b.seed);
}

// ---------------------------------------------------------------------------------------------------------------------
// The rows.

export type Row = { key: string; band: string; readings: string[]; ok: boolean };

export function rows(recs: SeedRec[]): Row[] {
  const out: Row[] = [];
  const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');
  const sg = (x: number, d = 2) => (x >= 0 ? '+' : '') + f(x, d);
  const per = (key: string, band: string, lo: number, hi: number, read: (r: SeedRec) => number, fmt: (x: number) => string = (x) => f(x)) => {
    const v = recs.map(read);
    out.push({ key, band, readings: v.map((x) => fmt(x)), ok: v.every((x) => x >= lo && x <= hi) });
  };
  const ten = (r: SeedRec) => r.seasons.slice(0, TEN);
  const tenMean = (fn: (x: SeasonRec) => number) => (r: SeedRec) => mean(ten(r).map(fn));
  // Goals a game: every season.
  const gpg = recs.map((r) => r.seasons.map((s) => s.goals / s.teamGames));
  out.push({ key: 'Goals a game, every season', band: '2.90 to 3.25', readings: gpg.map((v) => `${f(Math.min(...v))}–${f(Math.max(...v))}`), ok: gpg.every((v) => v.every((x) => x >= 2.9 && x <= 3.25)) });
  per('Mean scoring leader (82-game pace)', '120 to 145', 120, 145, tenMean((s) => s.leader), (x) => f(x, 1));
  const worst = (v: number[]) => v.slice(1).reduce((a, x) => (Math.abs(x - v[0]!) > Math.abs(a) ? x - v[0]! : a), 0);
  per('Mean overall of dressed players, against season 1 (worst season)', 'within 1.0', -1, 1, (r) => worst(ten(r).map((s) => s.dressedOverall)), sg);
  per('Mean overall of the ten best skaters, against season 1 (worst season)', 'within 1.5', -1.5, 1.5, (r) => worst(ten(r).map((s) => s.top10)), sg);
  per('Mean age of dressed players', '26.5 to 28.5', 26.5, 28.5, tenMean((s) => s.dressedAge));
  per('Share of dressed players 35 or older (%)', '4 to 11', 4, 11, (r) => 100 * tenMean((s) => s.share35)(r), (x) => f(x, 1));
  per('Mean age of the 50 top scorers', '27.4 to 30.4', 27.4, 30.4, tenMean((s) => s.top50age));
  const ch = (band: BandKey) => (r: SeedRec) => { const v = ten(r).map((s) => s.change[band]); return v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0); };
  // Rookies (the Calder's), seasons 2 to 10 of every seed pooled, points on an 82-game pace.
  {
    const rs = recs.flatMap((r) => r.seasons.slice(1, TEN)), n = Math.max(1, rs.length);
    const topMean = mean(rs.map((s) => s.topRookie.pace)), share = (lim: number) => (100 * rs.filter((s) => s.topRookie.pace >= lim).length) / n;
    out.push({ key: `Top rookie's points, mean (82-game pace, ${rs.length} seasons)`, band: '55 to 72', readings: [f(topMean, 1)], ok: topMean >= 55 && topMean <= 72 });
    out.push({ key: `Seasons with a rookie at 70 or more (${rs.length} seasons, %)`, band: '15 to 45', readings: [f(share(70), 1)], ok: share(70) >= 15 && share(70) <= 45 });
    out.push({ key: `Seasons with a rookie at 80 or more (${rs.length} seasons, %)`, band: '5 to 25', readings: [f(share(80), 1)], ok: share(80) >= 5 && share(80) <= 25 });
    // When they arrive: the NHL's 2.95 rookies a season aged 18 with half a season, 68% of them 21 or older, the top rookie 18 in 35% of seasons.
    const half = [0, 1, 2, 3].map((k) => rs.reduce((a, s) => a + s.rookHalf[k]!, 0)), all = half.reduce((a, x) => a + x, 0);
    const h18 = half[0]! / n, old = (100 * half[3]!) / Math.max(1, all), top18 = (100 * rs.filter((s) => s.topRookie.age === 18).length) / n;
    out.push({ key: `Rookies aged 18 with half a season or more, a season (${rs.length} seasons)`, band: '1.5 to 5', readings: [f(h18, 2)], ok: h18 >= 1.5 && h18 <= 5 });
    out.push({ key: `Rookies with half a season or more aged 21 or older (%)`, band: '50 to 80', readings: [f(old, 1)], ok: old >= 50 && old <= 80 });
    out.push({ key: `Top-scoring rookies aged 18 (%)`, band: '15 to 55', readings: [f(top18, 1)], ok: top18 >= 15 && top18 <= 55 });
  }
  per('Mean yearly change in overall, ages 19 to 22', '+1.5 to +4', 1.5, 4, ch('19-22'), sg);
  per('Mean yearly change in overall, ages 23 to 26', '0 to +1.5', 0, 1.5, ch('23-26'), sg);
  per('Mean yearly change in overall, ages 27 to 30', '−0.5 to +0.5', -0.5, 0.5, ch('27-30'), sg);
  per('Mean yearly change in overall, ages 31 to 34', '−1.5 to −0.3', -1.5, -0.3, ch('31-34'), sg);
  per('Mean yearly change in overall, ages 35 and up', '−3 to −1', -3, -1, ch('35+'), sg);
  const share = (x: [number, number]) => (100 * x[0]) / x[1];
  per('Rookies whose best season ends 8+ overall from the first estimate (%)', '5 to 20', 5, 20, (r) => share(r.rookieMiss), (x) => f(x, 1));
  per('Players whose shown tier at the lock differs from the tier at 20 (%)', '35 to 65', 35, 65, (r) => share(r.tierDiff), (x) => f(x, 1));
  per(`Retirements a year (summers 2 to ${Math.min(...recs.map((r) => r.seasons.length))})`, '50 to 110', 50, 110, (r) => mean(r.seasons.slice(1).map((s) => s.retired)), (x) => f(x, 1));
  // Arrivals and releases: the mean of the ten summers on each seed, with the smallest and largest single summer beside it.
  const summers = (r: SeedRec, pick: (x: SeasonRec) => number) => ten(r).map(pick);
  const spread = (name: string, band: string, pick: (x: SeasonRec) => number, ok: (m: number, lo: number, hi: number) => boolean) => {
    const v = recs.map((r) => summers(r, pick));
    out.push({ key: name, band, readings: v.map((x) => `${f(mean(x), 1)} (${Math.min(...x)}–${Math.max(...x)})`), ok: v.every((x) => ok(mean(x), Math.min(...x), Math.max(...x))) });
  };
  spread('Players arriving a year (mean of ten summers, smallest–largest summer)', '70 to 130, no summer over 150', (x) => x.arrived, (m, _lo, hi) => m >= 70 && m <= 130 && hi <= 150);
  spread('Players released a year (mean of ten summers, smallest–largest summer)', 'at most 60', (x) => x.released, (m) => m <= 60);
  // The classes drafted in the first five summers: an NHL game within five years of the draft.
  const rate = (r: SeedRec, lo: number, hi: number) => { const v = r.picks.filter((k) => k.round >= lo && k.round <= hi); return (100 * v.filter((k) => k.played).length) / Math.max(1, v.length); };
  per('First-round picks with an NHL game within five years (%)', '70 to 95', 70, 95, (r) => rate(r, 1, 1), (x) => f(x, 1));
  {
    const v = recs.map((r) => summers(r, (x) => x.biggestRoster)), m = recs.map((r) => summers(r, (x) => x.meanRoster));
    out.push({ key: 'Largest roster, any team, any summer (mean roster size beside it)', band: 'at most 28', readings: v.map((x, i) => `${Math.max(...x)} (mean ${f(mean(m[i]!), 1)})`), ok: v.every((x) => Math.max(...x) <= 28) });
  }
  per('Rounds 2 and 3 with an NHL game within five years (%)', '18 to 45', 18, 45, (r) => rate(r, 2, 3), (x) => f(x, 1));
  per('Rounds 4 to 7 with an NHL game within five years (%)', '5 to 20', 5, 20, (r) => rate(r, 4, 7), (x) => f(x, 1));
  const at22 = recs.flatMap((r) => r.firstAt22);
  const good = at22.filter((k) => k.overall >= 80).length;
  out.push({ key: `First overall pick's overall at 22, 80 or more (${at22.length} classes that reach 22 inside the run, %)`, band: 'at least 70', readings: [f((100 * good) / Math.max(1, at22.length), 1)], ok: at22.length > 0 && good / at22.length >= 0.7 });
  const pooled = (pick: (s: SeasonRec) => [number, number]) => (r: SeedRec) => { const v = r.seasons.slice(1, TEN).map(pick); return (100 * v.reduce((a, x) => a + x[0], 0)) / v.reduce((a, x) => a + x[1], 0); };
  per('Retired skaters aged 37 or younger with 50 or more points in their last season (% of retired skaters)', '0 to 6', 0, 6, pooled((s) => s.retiredHot), (x) => f(x, 1));
  per('Yearly retirement rate of skaters rated 84 or more aged 34 to 37 (%)', '0 to 15', 0, 15, pooled((s) => s.vetRetire), (x) => f(x, 1));
  per('Closed-season save, largest of every season (MB)', 'under 6', 0, 6, (r) => Math.max(...r.seasons.map((s) => s.saveClosed)) / 1e6);
  if (recs.every((r) => r.seasons.length >= TEN)) {
    per('Closed-season save after season 10 against season 1 (%)', 'at most +3', -Infinity, 3, (r) => 100 * (r.seasons[TEN - 1]!.savePlain / r.seasons[0]!.savePlain - 1), (x) => sg(x, 1));
    per('Prospects in the save (KB)', 'at most 300', -Infinity, 300, (r) => r.seasons[TEN - 1]!.prospectBytes / 1000, (x) => f(x, 1));
    per('Careers and awards a season (KB)', 'at most 90', -Infinity, 90, (r) => (r.seasons[TEN - 1]!.careerBytes - r.seasons[0]!.careerBytes) / (TEN - 1) / 1000, (x) => f(x, 1));
  }
  // Awards: every season of every seed pooled.
  const seasonsAll = recs.flatMap((r) => r.seasons);
  // The draft lottery: every season of every seed pooled.
  const lotteries = seasonsAll.filter((x) => x.lottery !== undefined);
  const worstShare = (100 * lotteries.filter((x) => x.lottery!.worstFirst).length) / Math.max(1, lotteries.length);
  out.push({ key: `The worst team picks first (${lotteries.length} lotteries, %)`, band: '12 to 40', readings: [f(worstShare, 1)], ok: lotteries.length > 0 && worstShare >= 12 && worstShare <= 40 });
  const jumps = lotteries.filter((x) => x.lottery!.maxJump > TUNING.draft.maxJump).length;
  out.push({ key: `A team moves up more than ten places (${lotteries.length} lotteries)`, band: '0', readings: [String(jumps)], ok: jumps === 0 });
  {
    const reads = recs.map((r) => { const g = ten(r).filter((x) => x.lottery !== undefined).map((x) => x.lottery!.firstGrade); return { n: g.length, ab: g.filter((x) => x === 'A' || x === 'B').length, d: g.filter((x) => x === 'D').length }; });
    out.push({ key: "First overall pick's league grade (A or B, drafts of ten)", band: 'at least 7 of 10, never D', readings: reads.map((x) => `${x.ab}/${x.n}${x.d > 0 ? ` (${x.d} D)` : ''}`), ok: reads.every((x) => x.n > 0 && x.ab >= Math.ceil(0.7 * x.n) && x.d === 0) });
  }
  out.push({ key: 'Viewings a season by the scouts (every season, smallest–largest)', band: '500 to 800', readings: recs.map((r) => `${Math.min(...r.seasons.map((s) => s.viewings))}–${Math.max(...r.seasons.map((s) => s.viewings))}`), ok: recs.every((r) => r.seasons.every((s) => s.viewings >= 500 && s.viewings <= 800)) });
  out.push({ key: 'Scouting in the save, largest of every season (KB)', band: 'at most 40', readings: recs.map((r) => f(Math.max(...r.seasons.map((s) => s.scoutBytes)) / 1000, 1)), ok: recs.every((r) => r.seasons.every((s) => s.scoutBytes <= 40_000)) });
  {
    const typeReads = recs.map((r) => { const n = r.seasons.reduce((a, x) => a + x.staff.typeN, 0), ok = r.seasons.reduce((a, x) => a + x.staff.typeRight, 0); return { n, share: (100 * ok) / Math.max(1, n) }; });
    out.push({ key: 'Stated type is right at 10+ viewings (primary or secondary, every season pooled, %)', band: 'at least 70', readings: typeReads.map((x) => `${f(x.share, 1)} (${x.n})`), ok: typeReads.every((x) => x.n > 0 && x.share >= 70) });
    out.push({ key: "Gems on the board at season's end (every season, smallest–largest)", band: '5 to 25', readings: recs.map((r) => `${Math.min(...r.seasons.map((s) => s.staff.gems))}–${Math.max(...r.seasons.map((s) => s.staff.gems))}`), ok: recs.every((r) => r.seasons.every((s) => s.staff.gems >= 5 && s.staff.gems <= 25)) });
    const gems = recs.reduce((a, r) => a + r.seasons.reduce((b, x) => b + x.staff.gems, 0), 0), gemsReal = recs.reduce((a, r) => a + r.seasons.reduce((b, x) => b + x.staff.gemsReal, 0), 0);
    out.push({ key: `Gems that are real (true ceiling above the public estimate, ${gems} gems of every season and seed, %)`, band: '55 to 85', readings: [f((100 * gemsReal) / Math.max(1, gems), 1)], ok: gems > 0 && gemsReal / gems >= 0.55 && gemsReal / gems <= 0.85 });
    const errs = recs.map((r) => [0, 1, 2].map((k) => r.seasons.reduce((a, x) => a + x.staff.err[k]!, 0) / Math.max(1, r.seasons.reduce((a, x) => a + x.staff.errN, 0))));
    out.push({ key: 'Estimate error at 0 / 5 / 15 viewings (class, points)', band: 'falling; last at most half of the first', readings: errs.map((e) => e.map((x) => f(x)).join(' / ')), ok: errs.every((e) => e[1]! < e[0]! && e[2]! < e[1]! && e[2]! <= e[0]! / 2) });
  }
  const awardShare = (pick: (a: AwardRead) => boolean) => (100 * seasonsAll.filter((x) => pick(x.awardRead)).length) / seasonsAll.length;
  const awardRow = (key: string, band: string, pick: (a: AwardRead) => boolean, lo: number, hi: number) => {
    const v = awardShare(pick);
    out.push({ key: `${key} (${seasonsAll.length} seasons, %)`, band, readings: [f(v, 1)], ok: v >= lo && v <= hi });
  };
  awardRow('Hart winner a top-five scorer or a goalie', 'at least 80', (a) => a.hart, 80, 100);
  awardRow('A goalie wins the Hart', 'at most 20', (a) => a.hartGoalie, 0, 20);
  awardRow('Norris winner a top-five scorer among defencemen', 'at least 70', (a) => a.norris, 70, 100);
  awardRow('Vezina winner top five in save percentage (25+ games)', 'at least 80', (a) => a.vezina, 80, 100);
  awardRow('Calder winner 24 or younger', 'at least 80', (a) => a.calder, 80, 100);
  awardRow('Conn Smythe winner on the champion', 'at least 80', (a) => a.smythe, 80, 100);
  awardRow('Selke winner has 40 or more points', 'at least 70', (a) => a.selke, 70, 100);
  awardRow('Defensive Defenceman is not the Norris winner', 'at least 70', (a) => a.defD, 70, 100);
  per('Largest one-year gain in overall, any player (every season)', 'at most 16', -Infinity, 16, (r) => Math.max(...r.seasons.map((s) => s.maxGain)), (x) => f(x, 1));
  per('Most points by one player in a season (raw, every season)', 'at most 165', -Infinity, 165, (r) => Math.max(...r.seasons.map((s) => s.maxPoints)), (x) => f(x, 0));
  per('Most goals by one player in a season (raw, every season)', 'at most 85', -Infinity, 85, (r) => Math.max(...r.seasons.map((s) => s.maxGoals)), (x) => f(x, 0));
  // Fights in season 10 (the mean over the seeds), against the design's ranges (the sim's SEASON_ROWS) and the NHL's rate.
  if (recs.every((r) => r.seasons.length >= TEN)) {
    const last = (r: SeedRec) => r.seasons[TEN - 1]!;
    for (const row of SEASON_ROWS) {
      if (row.key !== 'withFight' && row.key !== 'withFive') continue;
      const m = mean(recs.map((r) => last(r)[row.key]));
      out.push({ key: `Fights, season ${TEN}: ${row.name}, mean over the seeds`, band: `${row.low} to ${row.high}`, readings: [f(m, 1)], ok: m >= row.low && m <= row.high });
    }
    const fg = mean(recs.map((r) => last(r).fightsAGame));
    out.push({ key: `Fights, season ${TEN}: fights a game, mean over the seeds`, band: `${f(NHL_FIGHTS_A_GAME, 3)} ±15%`, readings: [f(fg, 3)], ok: Math.abs(fg / NHL_FIGHTS_A_GAME - 1) <= 0.15 });
  }
  // Shown tiers of a new league, per league.
  const unlocked = (r: SeedRec) => (['F', 'D', 'G'] as const).reduce((a, g) => a + Object.values(r.tiers[g]).reduce((x, y) => x + y, 0), 0);
  const count = (r: SeedRec, tier: string) => (['F', 'D', 'G'] as const).reduce((a, g) => a + (r.tiers[g][tier] ?? 0), 0);
  const fr = (r: SeedRec) => (100 * count(r, 'Franchise')) / unlocked(r);
  per('New league, shown Franchise of unlocked (%)', '1 to 6', 1, 6, fr, (x) => f(x, 1));
  const frMean = mean(recs.map(fr));
  out.push({ key: 'New league, shown Franchise of unlocked, mean over the seeds (%)', band: '1 to 5', readings: [f(frMean, 1)], ok: frMean >= 1 && frMean <= 5 });
  per('New league, shown Franchise + Elite of unlocked (%)', 'at most 15', -Infinity, 15, (r) => (100 * (count(r, 'Franchise') + count(r, 'Elite'))) / unlocked(r), (x) => f(x, 1));
  for (const [g, name] of [['F', 'forwards'], ['D', 'defencemen'], ['G', 'goalies']] as const) {
    const n = (r: SeedRec) => Object.values(r.tiers[g]).reduce((x, y) => x + y, 0);
    const pct = (r: SeedRec, t: string) => (100 * (r.tiers[g][t] ?? 0)) / n(r);
    const v = recs.map((r) => [pct(r, 'Franchise'), pct(r, 'Elite')] as const);
    out.push({ key: `New league, ${name}: Franchise / Elite share (%)`, band: 'each at most 25', readings: v.map(([a, b]) => `${f(a, 1)} / ${f(b, 1)}`), ok: v.every(([a, b]) => a <= 25 && b <= 25) });
  }
  // The market (a league made with `market: true`): every season of every seed unless said.
  if (recs.every((r) => r.seasons.every((x) => x.mk !== undefined))) {
    const mk = (r: SeedRec) => r.seasons.map((x) => x.mk!);
    const range = (name: string, band: string, lo: number, hi: number, pick: (m: MarketRec) => number, fmt: (x: number) => string = (x) => f(x)) => {
      const v = recs.map((r) => mk(r).map(pick));
      out.push({ key: name, band, readings: v.map((x) => `${fmt(Math.min(...x))}–${fmt(Math.max(...x))}`), ok: v.every((x) => x.every((y) => y >= lo && y <= hi)) });
    };
    const pc = (x: number) => f(100 * x, 1);
    range('Teams over the upper limit at a season start (smallest–largest a season)', '0', 0, 0, (m) => m.over, (x) => String(x));
    range('Teams short of 12 F / 6 D / 2 G signed at a season start', '0', 0, 0, (m) => m.short, (x) => String(x));
    range('Teams under the lower limit at a season start (most in a season)', 'at most 2', 0, 2, (m) => m.underLower, (x) => String(x));
    range('Payroll of the league, share of the upper limit (mean of the teams)', '88 to 98 %', 0.88, 0.98, (m) => m.payMean, pc);
    range('Lowest payroll, share of the upper limit', 'at least 74 %', 0.74, Infinity, (m) => m.payMin, pc);
    range('Highest cap hit, share of the limit', '13 to 20 %', 0.13, 0.20, (m) => m.topHit, pc);
    range('Contracts within 20% of the minimum, share', '22 to 38 %', 0.22, 0.38, (m) => m.nearMin, pc);
    range('Median cap share, overall 82 to 85, ages 25 to 31', '4.5 to 6.5 %', 0.045, 0.065, (m) => m.medMid, pc);
    {
      const v = recs.map((r) => mk(r).map((m) => m.moved));
      out.push({ key: 'Players changing teams by free agency a summer (mean of the summers; smallest summer)', band: '40 to 130, no summer under 20', readings: v.map((x) => `${f(mean(x), 1)} (${Math.min(...x)})`), ok: v.every((x) => mean(x) >= 40 && mean(x) <= 130 && Math.min(...x) >= 20) });
    }
    range('Restricted men rated 88 or more changing teams, any summer (smallest–largest)', 'at most 1', 0, 1, (m) => m.rfaMoved88, (x) => String(x));
    {
      const v = recs.map((r) => mk(r).map((m) => m.top20[0]));
      out.push({ key: 'Of the 20 best free agents, signed by day 2 (mean of the summers; smallest summer)', band: 'at least 14', readings: v.map((x) => `${f(mean(x), 1)} (${Math.min(...x)})`), ok: v.every((x) => mean(x) >= 14) });
    }
    {
      const v = recs.map((r) => mean(mk(r).flatMap((m) => m.years)));
      out.push({ key: 'New deals, mean years (re-signed and free agents)', band: '2.0 to 3.4', readings: v.map((x) => f(x)), ok: v.every((x) => x >= 2 && x <= 3.4) });
      const l = recs.map((r) => Math.max(...mk(r).flatMap((m) => m.years)));
      out.push({ key: 'Longest new deal (years)', band: 'at most 7', readings: l.map((x) => String(x)), ok: l.every((x) => x <= 7) });
      const n = recs.map((r) => Math.max(...mk(r).map((m) => m.longestNew)));
      out.push({ key: 'Longest new deal with a new team (years)', band: 'at most 6', readings: n.map((x) => String(x)), ok: n.every((x) => x <= 6) });
    }
    range('Unsigned men leaving, rated 80+ and 32 or younger, a year', 'at most 3', 0, 3, (m) => m.eliteUnsigned, (x) => String(x));
    out.push({ key: "The measuring pass of the summer ends with the closeSeason's signings (every summer)", band: 'same', readings: recs.map((r) => (mk(r).every((m) => m.same) ? 'same' : 'DIFFERENT')), ok: recs.every((r) => mk(r).every((m) => m.same)) });
  }
  // Trades (a league made with `trades: true`): a league year is a season and the summer after it, the first ten years.
  if (recs.every((r) => r.seasons.every((x) => x.tr !== undefined))) {
    const tr = (r: SeedRec) => ten(r).map((x) => x.tr!);
    const sum = (v: TradeRec[], pick: (x: TradeRec) => number) => v.reduce((a, x) => a + pick(x), 0);
    per('Trades a league year (mean of the years; season and summer)', '40 to 100', 40, 100, (r) => mean(tr(r).map((x) => x.season + x.summer)), (x) => f(x, 1));
    per("Share of a season's trades made in the last 14 days up to the deadline (%)", '20 to 50', 20, 50, (r) => (100 * sum(tr(r), (x) => x.last14)) / Math.max(1, sum(tr(r), (x) => x.season)), (x) => f(x, 1));
    per('First-round picks changing hands a year', '4 to 15', 4, 15, (r) => mean(tr(r).map((x) => x.firstRound)), (x) => f(x, 1));
    per('Trades with salary kept a year', '3 to 26', 3, 26, (r) => mean(tr(r).map((x) => x.kept)), (x) => f(x, 1));
    per('At the deadline, picks and prospects moving to teams in the bottom half (%)', 'at least 65', 65, Infinity, (r) => (100 * sum(tr(r), (x) => x.dlMoves[0])) / Math.max(1, sum(tr(r), (x) => x.dlMoves[1])), (x) => f(x, 1));
    per('Teams with no trade in a year (the worst year)', 'at most 8', -Infinity, 8, (r) => Math.max(...tr(r).map((x) => x.noTrade)), (x) => f(x, 0));
    per('Most players one team trades for in a year (any year)', 'at most 9', -Infinity, 9, (r) => Math.max(...tr(r).map((x) => x.mostFor)), (x) => f(x, 0));
    per('Breaches of the trade rules after every day and summer step (all years)', '0', 0, 0, (r) => sum(tr(r), (x) => x.breaches.length), (x) => f(x, 0));
    per('Champions with a player traded for that season (of the seasons)', '3 to 10 of ten', 3, 10, (r) => tr(r).filter((x) => x.champTraded).length, (x) => f(x, 0));
    per('First-round picks given for a man rated under 82 a year', 'at most 1.0', -Infinity, 1.0, (r) => mean(tr(r).map((x) => x.lowFirst)), (x) => f(x, 1));
    per('Pieces a side (mean)', 'at most 2.0', -Infinity, 2.0, (r) => sum(tr(r), (x) => x.pieces) / Math.max(1, sum(tr(r), (x) => x.sides)), (x) => f(x, 2));
    per('Trades with a side of four or more pieces (%)', 'at most 10', -Infinity, 10, (r) => (100 * sum(tr(r), (x) => x.big)) / Math.max(1, sum(tr(r), (x) => x.sides / 2)), (x) => f(x, 1));
    per('Men of 23 or under rated 88 or more traded, in ten years', '0', 0, 0, (r) => sum(tr(r), (x) => x.youngStars.length), (x) => f(x, 0));
    per('Men rated 84 or more with term given for a depth rental, in ten years', 'at most 1', -Infinity, 1, (r) => sum(tr(r), (x) => x.termForDepth.length), (x) => f(x, 0));
  }
  // The long run.
  if (recs.every((r) => r.seasons.length >= 20)) {
    per('Long run: ten best skaters, mean of the last three seasons, against season 1', 'within 1.5', -1.5, 1.5, (r) => mean(r.seasons.slice(-3).map((s) => s.top10)) - r.seasons[0]!.top10, sg);
    per('Long run: mean scoring leader, seasons 11 to 20 (82-game pace)', '120 to 145', 120, 145, (r) => mean(r.seasons.slice(10, 20).map((s) => s.leader)), (x) => f(x, 1));
  }
  return out;
}

/** A man in the league today, or undefined. */
const manIn = (s: LeagueState, id: string | undefined): LeaguePlayer | undefined => {
  if (id === undefined) return undefined;
  for (const c of s.clubs) { const p = c.players.find((x) => x.id === id); if (p !== undefined) return p; }
  return undefined;
};
const FIRST = / 1st \(/;
/** Contract seasons left from the season being played (in the summer: from the next one). */
const yearsLeft = (s: LeagueState, p: LeaguePlayer): number => (p.contract === null ? 0 : firstYear(p.contract.through) - firstYear(s.offseason !== null ? nextSeasonLabel(s.season) : s.season) + 1);
/** A moved asset as an Asset (a pick from its words: "2027 1st (CAR)"). */
function assetOf(a: MovedAsset): Asset | null {
  if (a.kind === 'player') return { kind: 'player', id: a.id!, ...(a.keep !== undefined ? { keep: a.keep as 0.25 | 0.5 } : {}) };
  if (a.kind === 'prospect') return { kind: 'prospect', id: a.id! };
  const m = /^(\d{4}) (\d)\w\w \((\w+)\)$/.exec(a.text);
  return m === null ? null : { kind: 'pick', year: Number(m[1]), round: Number(m[2]), original: m[3]! };
}
const plainOf = (s: LeagueState, list: MovedAsset[]): number => list.reduce((t, a) => { const x = assetOf(a); if (x === null) return t; try { return t + plainValue(s, x); } catch { return t; } }, 0);
/** One trade read on the state after it (the summer's on the closed state): task 4's readings; `v`, the state its values are read on (the season's: the morning of its day, the men still with their teams and contracts). */
function readTrade(s: LeagueState, r: TradeRecord, v: LeagueState): { lowFirst: boolean; pieces: [number, number]; young: string[]; ending: { g: number; ret: number; first: boolean }[]; words: string; termForDepth: string[]; cheapStar: string[]; worst: { loss: number; give: number; side: string; words: string } } {
  const rated = (id: string | undefined): number => Math.round(manIn(s, id)?.overall ?? 0);
  const lowSide = (given: MovedAsset[], got: MovedAsset[]): boolean => got.some((a) => a.kind === 'player') && given.some((a) => a.kind === 'pick' && FIRST.test(a.text)) && !got.some((a) => a.kind === 'prospect' || (a.kind === 'player' && rated(a.id) >= 82));
  const young: string[] = [];
  for (const a of [...r.gives, ...r.gets]) {
    const p = manIn(s, a.kind === 'player' ? a.id : undefined);
    if (p !== undefined && p.age <= 23 && Math.round(p.overall) >= 88) young.push(`${p.name} ${p.age} ${Math.round(p.overall)} ${r.date}`);
  }
  const ending: { g: number; ret: number; first: boolean }[] = [];
  if (s.offseason === null) {
    for (const [given, got] of [[r.gives, r.gets], [r.gets, r.gives]] as const) {
      const men = given.map((a) => manIn(s, a.kind === 'player' ? a.id : undefined)).filter((p): p is LeaguePlayer => p !== undefined && yearsLeft(s, p) === 1);
      if (men.length === 0) continue;
      const top = Math.max(...men.map((p) => Math.round(p.overall)));
      ending.push({ g: top < 82 ? 0 : top <= 86 ? 1 : 2, ret: plainOf(s, got), first: got.some((a) => a.kind === 'pick' && FIRST.test(a.text)) });
    }
  }
  const cheapStar: string[] = [];
  for (const [given, got] of [[r.gives, r.gets], [r.gets, r.gives]] as const) {
    const star = given.map((a) => manIn(s, a.kind === 'player' ? a.id : undefined)).find((p) => p !== undefined && Math.round(p.overall) >= 90 && yearsLeft(s, p) <= 1);
    if (star !== undefined && got.length === 1 && (got[0]!.kind === 'prospect' || (got[0]!.kind === 'pick' && !FIRST.test(got[0]!.text)))) cheapStar.push(`${star.name} ${Math.round(star.overall)} ${r.date} for ${got[0]!.text}`);
  }
  const say = (a: MovedAsset): string => {
    if (a.kind === 'pick') return a.text;
    if (a.kind === 'prospect') return `${a.text} (prospect)`;
    const p = manIn(s, a.id);
    if (p === undefined) return a.text;
    const n = yearsLeft(s, p);
    const c = p.contract === null ? 'none' : `${(p.contract.capHit / 1e6).toFixed(1)}M ${n <= 1 ? 'ending' : `${n} yrs`}${p.contract.expiry === 'RFA' ? ' RFA' : ''}`;
    return `${a.text} (${p.position} ${p.age}, ${Math.round(p.overall)}, ${c}${a.keep !== undefined ? `, ${a.keep * 100}% kept` : ''})`;
  };
  const words = `${r.date}${r.step !== undefined && r.step !== 'season' ? ' ' + r.step : ''} ${r.from} give ${r.gives.map(say).join(' + ')} to ${r.to} for ${r.gets.map(say).join(' + ')} [${r.kind ?? '-'}]`;
  // A depth rental bought with a good man with term: the side gets a man rated under 80 on an ending contract and no other man rated 80 or more, no prospect, no first, and gives a man rated
  // 84 or more with two or more seasons after this one (in the summer: after the coming one).
  const termForDepth: string[] = [];
  for (const [given, got] of [[r.gives, r.gets], [r.gets, r.gives]] as const) {
    const men = got.map((a) => (a.kind === 'player' ? manIn(s, a.id) : undefined));
    const depth = men.some((p) => p !== undefined && Math.round(p.overall) < 80 && yearsLeft(s, p) <= 1);
    const more = men.some((p) => p !== undefined && Math.round(p.overall) >= 80) || got.some((a) => a.kind === 'prospect' || (a.kind === 'pick' && FIRST.test(a.text)));
    if (!depth || more) continue;
    for (const a of given) { const p = manIn(s, a.kind === 'player' ? a.id : undefined); if (p !== undefined && Math.round(p.overall) >= 84 && yearsLeft(s, p) >= 3) termForDepth.push(`${p.name} ${Math.round(p.overall)} ${r.date}`); }
  }
  // The side that loses most by plain value, what it gets with its own spring (`springValue`), read on `v`.
  const one = (t: string, list: MovedAsset[], get: boolean): number => list.reduce((sum, a) => { const x = assetOf(a); if (x === null) return sum; try { return sum + (get ? springValue(v, t, x) : plainValue(v, x)); } catch { return sum; } }, 0);
  const sides = [{ t: r.from, give: one(r.from, r.gives, false), get: one(r.from, r.gets, true) }, { t: r.to, give: one(r.to, r.gets, false), get: one(r.to, r.gives, true) }].map((x) => ({ ...x, loss: x.give - x.get }));
  const w = sides[0]!.loss >= sides[1]!.loss ? sides[0]! : sides[1]!;
  const worst = { loss: w.loss, give: w.give, side: w.t, words };
  return { lowFirst: lowSide(r.gives, r.gets) || lowSide(r.gets, r.gives), pieces: [r.gives.length, r.gets.length], young, ending, words, termForDepth, cheapStar, worst };
}

/** Men who are in two or more of the trades. */
function twiceOf(list: TradeRecord[]): number {
  const n = new Map<string, number>();
  for (const r of list) for (const a of [...r.gives, ...r.gets]) if (a.kind === 'player' && a.id !== undefined) n.set(a.id, (n.get(a.id) ?? 0) + 1);
  return [...n.values()].filter((x) => x >= 2).length;
}

/** Extra readings (not bars): per-season series and splits, for fitting. */
export function details(recs: SeedRec[]): string {
  const out: string[] = [];
  const f = (x: number, d = 2) => x.toFixed(d);
  for (const r of recs) {
    out.push(`seed ${r.seed} (${f(r.secs, 1)} s): goals ${r.seasons.map((s) => f(s.goals / s.teamGames)).join(' ')}`);
    out.push(`  leader ${r.seasons.map((s) => f(s.leader, 0)).join(' ')}; dressed overall ${r.seasons.map((s) => f(s.dressedOverall, 1)).join(' ')}; top10 ${r.seasons.map((s) => f(s.top10, 1)).join(' ')}`);
    out.push(`  dressed age ${r.seasons.map((s) => f(s.dressedAge, 1)).join(' ')}; 35+ % ${r.seasons.map((s) => f(100 * s.share35, 1)).join(' ')}; top50 age ${r.seasons.map((s) => f(s.top50age, 1)).join(' ')}`);
    out.push(`  retired ${r.seasons.map((s) => s.retired).join(' ')} (summer 1 alone: ${r.seasons[0]?.retired}); rookies ${r.seasons.map((s) => s.rookies).join(' ')}`);
    out.push(`  NHL game within five years by class (rounds 1 | 2-3 | 4-7, %): ${[0, 1, 2, 3, 4].map((k) => [[1, 1], [2, 3], [4, 7]].map(([lo, hi]) => { const v = r.picks.filter((x) => x.cls === k && x.round >= lo! && x.round <= hi!); return f((100 * v.filter((x) => x.played).length) / Math.max(1, v.length), 0); }).join('/')).join(' ; ')}`);
    out.push(`  arrived ${r.seasons.map((s) => s.arrived).join(' ')}; free agents ${r.seasons.map((s) => s.freeAgents).join(' ')}; released ${r.seasons.map((s) => s.released).join(' ')}; first picks at 22: ${r.firstAt22.map((k) => `${2026 + k.year} ${f(k.overall, 1)}`).join(', ')}`);
    out.push(`  dressed 32+ % ${r.seasons.map((s) => f(100 * s.share32, 1)).join(' ')}`);
    out.push(`  most points ${r.seasons.map((s) => s.maxPoints).join(' ')}; most goals ${r.seasons.map((s) => s.maxGoals).join(' ')}; largest gain ${r.seasons.map((s) => f(s.maxGain, 1)).join(' ')}`);
    out.push(`  fights: players with one ${r.seasons.map((s) => s.withFight).join(' ')}; with five or more ${r.seasons.map((s) => s.withFive).join(' ')}; a game ${r.seasons.map((s) => f(s.fightsAGame, 3)).join(' ')}`);
    if (r.seasons[0]?.mk !== undefined) {
      const m = r.seasons.map((x) => x.mk!);
      out.push(`  market, season starts: payroll mean ${m.map((x) => f(100 * x.payMean, 1)).join(' ')}; lowest ${m.map((x) => f(100 * x.payMin, 1)).join(' ')}; top hit ${m.map((x) => f(100 * x.topHit, 1)).join(' ')}; near minimum ${m.map((x) => f(100 * x.nearMin, 1)).join(' ')}; median 82-85 ${m.map((x) => f(100 * x.medMid, 1)).join(' ')}; under lower ${m.map((x) => x.underLower).join(' ')}`);
      out.push(`  restricted men rated 85+ who reached the pool ${m.map((x) => x.rfaPool85).join(' ')}; restricted men rated 88+ changing teams ${m.map((x) => x.rfaMoved88).join(' ')}`);
      out.push(`  market, summers: moved ${m.map((x) => x.moved).join(' ')}; top20 by day 2 ${m.map((x) => x.top20[0]).join(' ')}; mean years ${m.map((x) => f(mean(x.years), 1)).join(' ')}; unsigned elite ${m.map((x) => x.eliteUnsigned).join(' ')}; pool ${m.map((x) => x.pool).join(' ')}; qualify ${m.map((x) => x.qualify).join(' ')}; fill ${m.map((x) => x.fill).join(' ')}; buy-outs ${m.map((x) => x.buyouts).join(' ')}; unsigned ${m.map((x) => x.unsigned).join(' ')}`);
      for (let k = 0; k < Math.min(3, m.length); k++) {
        out.push(`  summer ${k + 1}: pool at the window ${m[k]!.pool}; 'fa' signings by day ${m[k]!.faByDay.join(' ')}; qualify ${m[k]!.qualify}; fill ${m[k]!.fill}; buy-outs ${m[k]!.buyouts}; left unsigned ${m[k]!.unsigned}`);
        out.push(`    largest new deals: ${m[k]!.big5.join('; ')}`);
      }
    }
    if (r.seasons[0]?.tr !== undefined) {
      const t = r.seasons.map((x) => x.tr!);
      out.push(`  trades a year (season + summer): ${t.map((x) => `${x.season}+${x.summer}`).join(' ')}; last 14 days ${t.map((x) => x.last14).join(' ')}; deadline day ${t.map((x) => x.onDeadlineDay).join(' ')}`);
      out.push(`  kinds a year (rental/hockey/cap): ${t.map((x) => `${x.kinds.rental}/${x.kinds.hockey}/${x.kinds.cap}`).join(' ')}; first-round picks ${t.map((x) => x.firstRound).join(' ')}; salary kept ${t.map((x) => x.kept).join(' ')}`);
      out.push(`  deadline picks and prospects to the bottom half ${t.map((x) => `${x.dlMoves[0]}/${x.dlMoves[1]}`).join(' ')}; teams with no trade ${t.map((x) => x.noTrade).join(' ')}; most players one team got ${t.map((x) => `${x.mostFor} ${x.mostForName}`).join(', ')}; champion traded for ${t.map((x) => (x.champTraded ? 'y' : 'n')).join('')}`);
      out.push(`  players got, the six most (team count) a year: ${t.map((x) => x.forTop).join(' | ')}`);
      out.push(`  men traded twice or more in a season, a year: ${t.map((x) => x.twice).join(' ')} (mean ${f(mean(t.map((x) => x.twice)), 1)})`);
      out.push(`  breaches ${t.map((x) => x.breaches.length).join(' ')}${t.some((x) => x.breaches.length > 0) ? ': ' + t.flatMap((x) => x.breaches).slice(0, 12).join('; ') : ''}`);
      const med = (v: number[]): number => { const w = v.slice().sort((a, b) => a - b); return w.length === 0 ? NaN : w.length % 2 === 1 ? w[(w.length - 1) / 2]! : (w[w.length / 2 - 1]! + w[w.length / 2]!) / 2; };
      const ends = t.flatMap((x) => x.ending);
      out.push(`  last 14 days, men on ending contracts (pooled): ${['under 82', '82 to 86', '87 or more'].map((name, g) => { const v = ends.filter((e) => e.g === g); return `${name}: ${v.length} sold, median return ${f(med(v.map((e) => e.ret)), 1)} plain points, ${f((100 * v.filter((e) => e.first).length) / Math.max(1, v.length), 0)}% with a first`; }).join('; ')}`);
      out.push(`  men rated 84+ with term given for a depth rental: ${t.flatMap((x) => x.termForDepth).join(', ') || 'none'}; men rated 90+ on ending deals sold for one prospect or one pick not a first: ${t.flatMap((x) => x.cheapStar).join(', ') || 'none'}`);
      out.push(`  five trades in which a side loses most by plain value (its gets with its own spring), ten years: ${t.flatMap((x) => x.worst).sort((a, b) => b.loss - a.loss).slice(0, 5).map((x) => `\n    ${x.side} loses ${f(x.loss, 1)} of ${f(x.give, 1)}: ${x.words}`).join('')}`);
      out.push(`  first-round picks for a man under 82 a year ${t.map((x) => x.lowFirst).join(' ')}; pieces a side ${t.map((x) => f(x.pieces / Math.max(1, x.sides), 2)).join(' ')}; trades with a side of 4+ ${t.map((x) => x.big).join(' ')}; young stars traded: ${t.flatMap((x) => x.youngStars).join(', ') || 'none'}`);
    } else if (r.seasons[0]?.mk !== undefined) out.push(`  rule checks without trades, summers: ${r.seasons.map((x) => x.mk!.breaches.length).join(' ')}${r.seasons.some((x) => x.mk!.breaches.length > 0) ? ': ' + r.seasons.flatMap((x) => x.mk!.breaches).slice(0, 8).join('; ') : ''}`);
    out.push(`  top rookie (name, age, games, points; 82-game pace): ${r.seasons.map((s) => `${s.topRookie.name} ${s.topRookie.age} ${s.topRookie.gp}gp ${s.topRookie.p}p (${f(s.topRookie.pace, 0)})`).join('; ')}; rookies with 40+ ${r.seasons.map((s) => s.rookies40).join(' ')}`);
    const sum = (pick: (x: SeasonRec) => number[]) => r.seasons.slice(1, TEN).reduce((a, x) => a.map((v, k) => v + pick(x)[k]!), pick(r.seasons[0]!).map(() => 0)).map((v) => f(v / Math.max(1, Math.min(TEN, r.seasons.length) - 1), 2)).join(' / ');
    out.push(`  rookies with 40 or more a season (82-game pace; a reading, not a row: the NHL's is 7.2), seasons 2 to ${Math.min(TEN, r.seasons.length)}: ${f(mean(r.seasons.slice(1, TEN).map((s) => s.rookies40)), 1)}`);
    out.push(`  rookies with half a season a season, by age 18 / 19 / 20 / 21+: ${sum((x) => x.rookHalf)}; with 40+: ${sum((x) => x.rook40)}; top rookie's age ${r.seasons.map((s) => s.topRookie.age).join(' ')}`);
    out.push(`  arrivals from prospects a summer, by age 18 / 19 / 20 / 21 / 22+: ${sum((x) => x.arrivedAge)} (all ten summers: ${r.seasons.map((s) => s.arrivedAge.join('/')).join(' ')})`);
    out.push(`  ready kids by class ${r.seasons.map((s) => s.ready).join(' ')} (mean ${f(mean(r.seasons.map((s) => s.ready)), 2)}); first overall picks: ${r.firstFate.join(', ')}`);
    for (const [k, x] of r.seasons.entries()) {
      if (x.readyKids.length > 0) out.push(`  ready (class, name, id, ceiling, level at 18, pick), summer ${k + 1}: ${x.readyKids.join('; ')}`);
      if (x.lateLines.length > 0) out.push(`  arrived at 20+, rookie season ${k + 1}: ${x.lateLines.slice(0, 4).join('; ')}`);
    }
    for (const x of r.seasons) out.push(`  awards ${x.winners.join(' | ')}`);
    out.push(`  closed-season save (MB) ${r.seasons.map((s) => f(s.saveClosed / 1e6)).join(' ')}`);
    out.push(`  yearly gains: largest ${f(r.bigGain.max, 1)}, 8 or more ${r.bigGain.over8} of ${r.bigGain.n}`);
    out.push(`  save (MB): season 1 closed ${f(r.saveFirst / 1e6)}, last season closed ${f(r.saveBytes / 1e6)}, next season's start ${f(r.saveNext / 1e6)}`);
    out.push(`  change skaters ${BANDS.map(([k]) => `${k} ${f(r.change[k].skaters[0] / r.change[k].skaters[1])}`).join(', ')}; goalies ${BANDS.map(([k]) => `${k} ${f(r.change[k].goalies[0] / r.change[k].goalies[1])} (${r.change[k].goalies[1]})`).join(', ')}`);
    out.push(`  rookies 8+ ${r.rookieMiss[0]}/${r.rookieMiss[1]} (best - estimate ${f(r.rookieBias)}); tier differs ${r.tierDiff[0]}/${r.tierDiff[1]} (up ${r.tierMoves.up}, down ${r.tierMoves.down}); tiers ${(['F', 'D', 'G'] as const).map((g) => `${g} ${JSON.stringify(r.tiers[g])}`).join(' ')}`);
  }
  const lead = recs[0];
  if (lead !== undefined && lead.seasons[0]?.tr !== undefined) {
    for (const k of [0, 1]) {
      const t = lead.seasons[k]?.tr;
      if (t === undefined) continue;
      out.push(`\nseed ${lead.seed}, year ${k + 1}: ${t.season} trades in the season, ${t.summer} in the summer after it; champion ${t.champ} (#rank in brackets is the league order that day)`);
      out.push(...t.lines.map((l) => '  ' + l));
    }
    // Twenty trades of year 1, spread through it, in words: each man's position, age, rating and contract.
    const w = lead.seasons[0]?.tr?.words ?? [];
    if (w.length > 0) {
      const n = Math.min(20, w.length);
      out.push(`\nseed ${lead.seed}, year 1: twenty trades of ${w.length} in words`);
      for (let i = 0; i < n; i++) out.push(`  ${w[Math.floor((i * w.length) / n)]}`);
    }
  }
  return out.join('\n');
}

export function report(recs: SeedRec[]): { text: string; ok: boolean } {
  const rs = rows(recs);
  const lines = [`| measure | band | ${recs.map((r) => `seed ${r.seed}`).join(' | ')} | |`, `|---|---|${recs.map(() => '---:|').join('')}:-:|`];
  for (const r of rs) {
    const cells = r.readings.length === recs.length ? r.readings : [r.readings[0]!, ...recs.slice(1).map(() => '')];
    if (r.readings.length !== recs.length && recs.length > 1) cells[0] = `${r.readings[0]} (all seeds)`;
    lines.push(`| ${r.key} | ${r.band} | ${cells.join(' | ')} | ${r.ok ? 'IN' : '**OUT**'} |`);
  }
  return { text: lines.join('\n'), ok: rs.every((r) => r.ok) };
}

/** Deep-merges `TUNE` (JSON) into TUNING: a fitting aid, so a value can be tried without editing tuning.ts. */
function applyTune(): void {
  const raw = process.env.TUNE;
  if (raw === undefined || raw === '') return;
  const merge = (into: Record<string, unknown>, from: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(from)) {
      if (v !== null && typeof v === 'object' && !Array.isArray(v) && typeof into[k] === 'object') merge(into[k] as Record<string, unknown>, v as Record<string, unknown>);
      else into[k] = v;
    }
  };
  merge(TUNING as unknown as Record<string, unknown>, JSON.parse(raw) as Record<string, unknown>);
}

if (!isMainThread && workerData?.seasonsScorecard === true) {
  applyTune();
  const file = JSON.parse(readFileSync(workerData.leaguePath, 'utf8')) as LeagueFile;
  const careers = JSON.parse(readFileSync(CAREERS_PATH, 'utf8')) as CareersFile;
  const prospects = JSON.parse(readFileSync(PROSPECTS_PATH, 'utf8')) as ProspectsFile;
  const pickFile = workerData.trades === true ? (JSON.parse(readFileSync(PICKS_PATH, 'utf8')) as PicksFile) : undefined;
  parentPort!.postMessage((workerData.seeds as number[]).map((s) => playSeed(file, s, workerData.seasons as number, undefined, careers, prospects, workerData.market === true, pickFile)));
} else if (isMainThread && import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const n = Number(process.argv[2] ?? 3), seasons = Number(process.argv[3] ?? 10), workers = Number(process.argv[4] ?? 4), first = Number(process.argv[5] ?? 1);
  applyTune();
  if (process.env.TUNE) console.log(`TUNE ${process.env.TUNE}`);
  const t0 = performance.now();
  const recs = await playSeedsParallel(Array.from({ length: n }, (_, i) => first + i), seasons, workers);
  console.log(`Multi-season scorecard: ${LEAGUE_PATH}; ${n} seeds from ${first}, ${seasons} seasons each, ${workers} workers, ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
  const { text, ok } = report(recs);
  console.log(text);
  console.log('\n' + details(recs));
  process.exit(ok ? 0 : 1);
}

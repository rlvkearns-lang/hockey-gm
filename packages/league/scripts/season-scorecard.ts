/**
 * The real-league scorecard (Task 6): plays N regular seasons (default 100) of the real league file
 * (packages/data/league.json) with the stats sim through the season layer (newLeague, simUntil, the league's coach and
 * the real 84-game schedule), on worker threads, and reports against the NHL:
 *
 * - the Task 3 league rows (packages/sim reference.ts), pooled over every game, each in or out of its band;
 * - club points: the standard deviation (a season's 84-game points scaled to 82, then the mean over seasons), the best
 *   and the worst club;
 * - the scoring leader's points, how many 100-point, 50-goal and 40-goal seasons, the best save percentage (30+ games),
 *   shutouts (all counts on an 82-game pace: a season's totals times 82/84);
 * - the distribution of ice time a game (forwards and defencemen with 40+ games), starters' save percentage range,
 *   goals by position;
 * - every regular (40+ games in the NHL's last full season): simulated against real goals, assists, points and shots a
 *   game, the correlations and the twenty worst misses;
 * - each real club's mean simulated points beside its real points pace.
 *
 * The NHL values are read from the snapshot (data/nhl/<date>/season-20252026: the 2025-26 regular season; the club pace
 * from standings.json, this season to the snapshot's date).
 *
 *   npm run season:scorecard -- [seasons=100] [workers=4] [firstSeed=1]
 *   LEAGUE=<path> reads another league file (a run-only build).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { simulateQuick, type SimResult, type SimSetup } from '@hockey/sim';
import { REFERENCE, type ReferenceKey } from '@hockey/sim/src/reference';
import { newLeague, simUntil, type LeagueFile } from '../src/index';

const ROOT = resolve(import.meta.dirname, '../../..');
export const SNAPSHOT = resolve(ROOT, 'data/nhl/2026-12-05');
const LEAGUE_PATH = process.env.LEAGUE ?? resolve(ROOT, 'packages/data/league.json');
/** A season's counts are put on an 82-game pace (the real season the references come from) by this factor. */
export const PACE = 82 / 84;
/** Regulars, in the sim and in the NHL: this many games in the season. */
export const REGULAR_GAMES = 40;

// ---------------------------------------------------------------------------------------------------------------------
// One season.

/** A skater's season: games, goals, assists, shots, seconds on the ice (all, power play, short-handed). */
export type SkaterRow = [gp: number, g: number, a: number, s: number, toi: number, toiPp: number, toiSh: number];
/** A goalie's season: games, shots against, saves, shutouts, starts. Older tallies had only starters. */
export type GoalieRow = [gp: number, sa: number, sv: number, so: number, gs?: number];

export type SeasonTally = {
  seed: number;
  games: number;
  /** Sums over every team-game. */
  team: Record<'goals' | 'shots' | 'attempts' | 'hits' | 'blocks' | 'giveaways' | 'takeaways' | 'faceoffsWon' | 'pim' | 'pp' | 'ppGoals' | 'sh' | 'en', number>;
  saves: number; shotsAgainst: number; foLost: number; past: number; so: number; soShots: number; soGoals: number;
  homeWins: number; shutouts: number;
  /** Goals and assists in play by the scorer's position (C, LW, RW, D). */
  goalsBy: Record<string, number>;
  assistsBy: Record<string, number>;
  /** Club id -> points over its 84 games. */
  points: Record<string, number>;
  skaters: Record<string, SkaterRow>;
  goalies: Record<string, GoalieRow>;
};

const emptyTeam = (): SeasonTally['team'] => ({ goals: 0, shots: 0, attempts: 0, hits: 0, blocks: 0, giveaways: 0, takeaways: 0, faceoffsWon: 0, pim: 0, pp: 0, ppGoals: 0, sh: 0, en: 0 });

/** Plays one regular season of `file` with league seed `seed` and tallies every game. */
export function playSeason(file: LeagueFile, seed: number): SeasonTally {
  const pos = new Map<string, string>();
  for (const c of file.clubs) for (const p of c.players) pos.set(p.id, p.position === 'LD' || p.position === 'RD' ? 'D' : p.position);
  const t: SeasonTally = {
    seed, games: 0, team: emptyTeam(), saves: 0, shotsAgainst: 0, foLost: 0, past: 0, so: 0, soShots: 0, soGoals: 0,
    homeWins: 0, shutouts: 0, goalsBy: { C: 0, LW: 0, RW: 0, D: 0 }, assistsBy: { C: 0, LW: 0, RW: 0, D: 0 }, points: {}, skaters: {}, goalies: {},
  };
  for (const c of file.clubs) t.points[c.id] = 0;
  const sim = (setup: SimSetup): SimResult => {
    const r = simulateQuick(setup);
    if (setup.kind !== 'regular') return r;
    t.games++;
    for (const s of ['home', 'away'] as const) {
      const x = r.team[s];
      t.team.goals += x.goals; t.team.shots += x.shots; t.team.attempts += x.attempts; t.team.hits += x.hits; t.team.blocks += x.blocks;
      t.team.giveaways += x.giveaways; t.team.takeaways += x.takeaways; t.team.faceoffsWon += x.faceoffsWon;
      // The penaltyMinutes row is minor minutes (all minutes less majors, misconducts, game misconducts and match penalties): kinds minor, double, bench.
      for (const p of r.penalties) if (p.side === s && (p.kind === undefined || p.kind === 'minor' || p.kind === 'double' || p.kind === 'bench')) t.team.pim += p.minutes;
      t.team.pp += x.ppOpportunities; t.team.ppGoals += x.ppGoals; t.team.sh += x.shGoals; t.team.en += x.enGoals;
    }
    for (const g of r.goalies) {
      t.saves += g.saves; t.shotsAgainst += g.shotsAgainst; if (g.shutout) t.shutouts++;
      const row = (t.goalies[g.id] ??= [0, 0, 0, 0, 0]);
      row[0]++; row[1] += g.shotsAgainst; row[2] += g.saves; row[3] += g.shutout ? 1 : 0;
      if (!g.relief) row[4]!++;
    }
    for (const l of r.skaters) {
      t.foLost += l.faceoffsLost;
      const row = (t.skaters[l.id] ??= [0, 0, 0, 0, 0, 0, 0]);
      row[0]++; row[1] += l.goals; row[2] += l.assists; row[3] += l.shots; row[4] += l.toi; row[5] += l.toiPp; row[6] += l.toiSh;
    }
    for (const goal of r.goals) {
      t.goalsBy[pos.get(goal.scorer) ?? 'C']!++;
      for (const a of goal.assists) t.assistsBy[pos.get(a) ?? 'C']!++;
    }
    if (r.decidedIn !== 'regulation') t.past++;
    if (r.decidedIn === 'shootout') t.so++;
    t.soShots += r.shootout.length;
    for (const s of r.shootout) if (s.goal) t.soGoals++;
    if (r.winner === 'home') t.homeWins++;
    const win = r.winner === 'home' ? setup.home.abbr : setup.away.abbr, lose = r.winner === 'home' ? setup.away.abbr : setup.home.abbr;
    t.points[win]! += 2;
    if (r.decidedIn !== 'regulation') t.points[lose]! += 1;
    return r;
  };
  simUntil(newLeague(file, file.clubs[0]!.id, seed), sim, 'seasonEnd');
  return t;
}

/** Plays seasons seeded first..first+n-1 in this thread. */
export function playSeasons(file: LeagueFile, n: number, first = 1): SeasonTally[] {
  const out: SeasonTally[] = [];
  for (let i = 0; i < n; i++) out.push(playSeason(file, first + i));
  return out;
}

/** Plays the same seasons on `workers` worker threads (each a share of the seeds); the tallies in seed order. */
export async function playSeasonsParallel(n: number, workers: number, first = 1, leaguePath = LEAGUE_PATH): Promise<SeasonTally[]> {
  const seeds = Array.from({ length: n }, (_, i) => first + i);
  const parts: number[][] = Array.from({ length: Math.max(1, Math.min(workers, n)) }, () => []);
  seeds.forEach((s, i) => parts[i % parts.length]!.push(s));
  const results = await Promise.all(parts.map((part) => new Promise<SeasonTally[]>((ok, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seasonScorecard: true, seeds: part, leaguePath } });
    w.once('message', ok);
    w.once('error', fail);
  })));
  return results.flat().sort((a, b) => a.seed - b.seed);
}

// ---------------------------------------------------------------------------------------------------------------------
// The NHL side, from the snapshot.

type Row = Record<string, unknown>;
const json = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));
const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

/** A real 2025-26 skater; toi, toiPp and toiEs are seconds over the season. */
export type RealSkater = {
  id: string; name: string; position: string; gp: number; g: number; a: number; s: number; toi: number; toiPp: number; toiEs: number;
  /** This season to the snapshot's date (2026-27): games, goals, assists, ice time a game (all, power play; minutes). */
  cur: { gp: number; g: number; a: number; toi: number; pp: number };
  /** Ice time a game (minutes; all, power play, even strength) over both seasons, this season's games weighted CUR_WEIGHT (as the ratings blend them), and the weighted games. */
  blend: { gp: number; toi: number; pp: number; es: number };
};
/** This season's games count this much against last season's in the blended ice time (packages/data blends the ratings so). */
export const CUR_WEIGHT = 1.5;
export type Nhl = {
  skaters: RealSkater[];
  goalies: { id: string; name: string; gp: number; gs: number; savePct: number; shutouts: number; club: string }[];
  /** Club id -> points pace over 84 games (this season to the snapshot's date) and games played. */
  pace: Record<string, { pts: number; gp: number }>;
};

/** The NHL's 2025-26 skaters and goalies and this season's club paces, from the snapshot. */
export function readNhl(dir = SNAPSHOT): Nhl {
  const sum = json(resolve(dir, 'season-20252026/skater-summary.json')) as Row[];
  const skaters = sum.map((r) => ({
    id: String(r.playerId), name: String(r.skaterFullName), position: String(r.positionCode), gp: num(r.gamesPlayed),
    g: num(r.goals), a: num(r.assists), s: num(r.shots), toi: num(r.timeOnIcePerGame) * num(r.gamesPlayed), toiPp: 0, toiEs: 0,
    cur: { gp: 0, g: 0, a: 0, toi: 0, pp: 0 }, blend: { gp: 0, toi: 0, pp: 0, es: 0 },
  }));
  const byId = new Map(skaters.map((k) => [k.id, k]));
  for (const r of json(resolve(dir, 'season-20252026/skater-timeonice.json')) as Row[]) {
    const k = byId.get(String(r.playerId));
    if (k) { k.toiPp = num(r.ppTimeOnIcePerGame) * num(r.gamesPlayed); k.toiEs = num(r.evTimeOnIcePerGame) * num(r.gamesPlayed); }
  }
  // This season (the snapshot's top-level files), and the blend.
  const curSum = new Map((json(resolve(dir, 'skater-summary.json')) as Row[]).map((r) => [String(r.playerId), r]));
  const curToi = new Map((json(resolve(dir, 'skater-timeonice.json')) as Row[]).map((r) => [String(r.playerId), r]));
  for (const k of skaters) {
    const c = curSum.get(k.id), t = curToi.get(k.id);
    const cgp = num(t?.gamesPlayed);
    if (c) k.cur = { gp: num(c.gamesPlayed), g: num(c.goals), a: num(c.assists), toi: num(t?.timeOnIcePerGame) / 60, pp: num(t?.ppTimeOnIcePerGame) / 60 };
    const w = k.gp + CUR_WEIGHT * cgp;
    if (w > 0) k.blend = {
      gp: w,
      toi: (k.toi + CUR_WEIGHT * num(t?.timeOnIcePerGame) * cgp) / w / 60,
      pp: (k.toiPp + CUR_WEIGHT * num(t?.ppTimeOnIcePerGame) * cgp) / w / 60,
      es: (k.toiEs + CUR_WEIGHT * num(t?.evTimeOnIcePerGame) * cgp) / w / 60,
    };
  }
  const gs = json(resolve(dir, 'season-20252026/goalie-summary.json')) as Row[];
  const goalies = gs.map((r) => ({ id: String(r.playerId), name: String(r.goalieFullName), gp: num(r.gamesPlayed), gs: num(r.gamesStarted), savePct: num(r.savePct), shutouts: num(r.shutouts), club: String(r.teamAbbrevs).split(',').pop()!.trim() }));
  const st = json(resolve(dir, 'standings.json')) as { standings: Row[] };
  const pace: Nhl['pace'] = {};
  for (const s of st.standings) pace[String((s.teamAbbrev as Row).default)] = { pts: (84 * num(s.points)) / Math.max(1, num(s.gamesPlayed)), gp: num(s.gamesPlayed) };
  return { skaters, goalies, pace };
}

// ---------------------------------------------------------------------------------------------------------------------
// The scorecard.

const mean = (v: number[]) => (v.length === 0 ? 0 : v.reduce((a, b) => a + b, 0) / v.length);
const sdOf = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))); };
export function corr(a: number[], b: number[]): number {
  const ma = mean(a), mb = mean(b);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < a.length; i++) { sxy += (a[i]! - ma) * (b[i]! - mb); sxx += (a[i]! - ma) ** 2; syy += (b[i]! - mb) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}
const isD = (p: string) => p === 'D' || p === 'LD' || p === 'RD';
/** The k-th (1-based) largest of xs, or NaN. */
const kth = (xs: number[], k: number) => [...xs].sort((a, b) => b - a)[k - 1] ?? NaN;

export const TOI_RANKS = { F: [1, 30, 90, 180], D: [1, 30, 60, 120] } as const;
/** Ranks read of power-play ice time a game among the regulars (forwards and defencemen together). */
export const PP_RANKS = [1, 10, 30, 60, 120] as const;
/** Ranks of the scoring table read beside the leader (ruling T6.5: the 2nd, 3rd and 5th scorers). */
export const SCORER_RANKS = [2, 3, 5] as const;
/** The real scoring table's top this many (2025-26) are read man by man against their blended real pace (ruling T6.5). */
export const TOP_SCORERS = 10;
/** The names a fan checks first (the document's table; none of them is special to the sim). */
export const FAN_NAMES = ['Connor McDavid', 'Nathan MacKinnon', 'Leon Draisaitl', 'Nikita Kucherov', 'Auston Matthews', 'David Pastrnak', 'Cale Makar', 'Quinn Hughes', 'Brady Tkachuk', 'Sidney Crosby', 'Alex Ovechkin', 'Nazem Kadri', 'Elias Pettersson', 'Macklin Celebrini'] as const;
/** The deployment examples the Task 6 review named (veterans and promoted men), read the same way. */
export const REVIEW_NAMES = ['Alex Ovechkin', 'Nazem Kadri', 'Zach Hyman', 'Trevor Zegras', 'Corey Perry', 'Sidney Crosby', 'Vasily Podkolzin', 'Ryan Leonard', 'Jamie Oleksiak'] as const;

/** Mean over clubs of the club's most-used goalie's share of its games (percent). */
function starterShare(t: SeasonTally, file: LeagueFile): number {
  const v = file.clubs.map((c) => {
    const gs = c.players.filter((p) => p.position === 'G').map((p) => t.goalies[p.id]?.[4] ?? t.goalies[p.id]?.[0] ?? 0);
    const all = gs.reduce((a, b) => a + b, 0);
    return all > 0 ? (100 * Math.max(...gs)) / all : NaN;
  }).filter(Number.isFinite);
  return mean(v);
}
/** The NHL's: each club's goalie with the most starts over its games (standings), the mean over clubs (percent). */
function realStarterShare(nhl: Nhl): number {
  const v = Object.keys(nhl.pace).map((club) => {
    const gs = nhl.goalies.filter((g) => g.club === club).map((g) => g.gs);
    const all = gs.reduce((a, b) => a + b, 0);
    return all > 0 ? (100 * Math.max(...gs)) / all : NaN;
  }).filter(Number.isFinite);
  return mean(v);
}

/** One reported row with its NHL value: `sim` is the mean over seasons, `lo`..`hi` the range over seasons. */
export type Shape = { key: string; nhl: number; sim: number; lo: number; hi: number; note: string };
export type Miss = { name: string; club: string; position: string; realGp: number; real: number[]; sim: number[] };
/** A named man: G-A-P per 82 and ice time, power-play ice time a game (minutes), real against sim. */
export type Named = Miss & { toi: [number, number]; toiPp: [number, number]; last: { toi: number; pp: number }; cur: RealSkater['cur'] };

export type Scorecard = {
  seasons: number; games: number;
  rows: (typeof REFERENCE.rows[number] & { reading: number; inBand: boolean })[];
  shape: Shape[];
  regulars: { n: number; corr: { g: number; a: number; p: number; s: number }; realMean: number; simMean: number; realSd: number; simSd: number };
  misses: Miss[];
  /** Over the regulars: correlation of simulated and real ice time a game (all, even strength) among forwards and among
   * defencemen, power-play ice time a game over all of them; and the gaps' links: the correlation of the points gap with
   * the ice-time gap and with the power-play ice-time gap. */
  deployment: { fToi: number; fEs: number; dToi: number; dEs: number; pp: number; gapToi: number; gapPp: number };
  /** Seasons whose scoring leader is over 150 points (82-game pace), and their share. */
  leaderOver150: { n: number; share: number };
  named: Named[];
  examples: Named[];
  /** The real 2025-26 top scorers: points per 82 (2025-26; blended over both seasons, this one weighted CUR_WEIGHT) and
   * points a 60 minutes (blended real; sim), ice time a game (blended real; sim), against the sim's per 82. */
  topScorers: { name: string; club: string; real: number; blend: number; sim: number; per60: [number, number]; toi: [number, number]; pp: [number, number] }[];
  clubs: { id: string; sim: number; lo: number; hi: number; pace: number; gp: number }[];
  bestClub: { id: string; pts: number }; worstClub: { id: string; pts: number };
};

/** Reads `tallies` (seasons of `file`) against the NHL (`nhl`). */
export function scorecard(file: LeagueFile, tallies: SeasonTally[], nhl: Nhl = readNhl()): Scorecard {
  const players = new Map(file.clubs.flatMap((c) => c.players.map((p) => [p.id, { p, club: c.id }] as const)));
  const posOf = (id: string) => players.get(id)?.p.position ?? '';
  // League rows, pooled.
  const T = emptyTeam();
  let saves = 0, sa = 0, foLost = 0, past = 0, so = 0, soShots = 0, soGoals = 0, homeWins = 0, shutouts = 0, games = 0;
  const goalsBy: Record<string, number> = { C: 0, LW: 0, RW: 0, D: 0 }, assistsBy: Record<string, number> = { C: 0, LW: 0, RW: 0, D: 0 };
  for (const t of tallies) {
    for (const k of Object.keys(T) as (keyof typeof T)[]) T[k] += t.team[k];
    saves += t.saves; sa += t.shotsAgainst; foLost += t.foLost; past += t.past; so += t.so; soShots += t.soShots; soGoals += t.soGoals;
    homeWins += t.homeWins; shutouts += t.shutouts; games += t.games;
    for (const k in goalsBy) { goalsBy[k]! += t.goalsBy[k]!; assistsBy[k]! += t.assistsBy[k]!; }
  }
  const tg = 2 * games;
  const ptsSd = tallies.map((t) => sdOf(Object.values(t.points).map((x) => x * PACE)));
  const gAll = Object.values(goalsBy).reduce((a, b) => a + b, 0), aAll = Object.values(assistsBy).reduce((a, b) => a + b, 0);
  const reading: Record<ReferenceKey, number> = {
    goals: T.goals / tg, shots: T.shots / tg, shotAttempts: T.attempts / tg, savePct: (100 * saves) / sa,
    powerPlays: T.pp / tg, powerPlayPct: (100 * T.ppGoals) / T.pp, shortHandedGoals: T.sh / tg, emptyNetGoals: T.en / tg,
    penaltyMinutes: T.pim / tg, hits: T.hits / tg, blocks: T.blocks / tg, giveaways: T.giveaways / tg, takeaways: T.takeaways / tg,
    faceoffsWon: T.faceoffsWon / tg, faceoffShare: (100 * T.faceoffsWon) / (T.faceoffsWon + foLost),
    pastRegulation: (100 * past) / games, toShootout: (100 * so) / past, shootoutSuccess: (100 * soGoals) / soShots,
    homeWins: (100 * homeWins) / games, shutoutsPerSeason: (shutouts / tg) * 82, pointsSd: mean(ptsSd),
    defenceGoalShare: (100 * goalsBy.D!) / gAll, defenceAssistShare: (100 * assistsBy.D!) / aAll,
  };
  const rows = REFERENCE.rows.map((r) => ({ ...r, reading: reading[r.key], inBand: reading[r.key] >= r.low && reading[r.key] <= r.high }));

  // Season shapes: each season's reading (82-game pace), then the mean and range over seasons.
  const per = (f: (t: SeasonTally) => number) => { const v = tallies.map(f); return { sim: mean(v), lo: Math.min(...v), hi: Math.max(...v) }; };
  const pts = (r: SkaterRow) => (r[1] + r[2]) * PACE, gls = (r: SkaterRow) => r[1] * PACE;
  const sk = (t: SeasonTally) => Object.entries(t.skaters);
  const toi = (t: SeasonTally, d: boolean) => sk(t).filter(([id, r]) => r[0] >= REGULAR_GAMES && isD(posOf(id)) === d).map(([, r]) => r[4] / r[0] / 60);
  const starters = (t: SeasonTally) => Object.values(t.goalies).filter((g) => g[0] >= 30).map((g) => g[2] / g[1]);
  const R = nhl.skaters, RF = R.filter((r) => r.gp >= REGULAR_GAMES && !isD(r.position)), RD = R.filter((r) => r.gp >= REGULAR_GAMES && isD(r.position));
  const realStarters = nhl.goalies.filter((g) => g.gp >= 30).map((g) => g.savePct);
  const realGoals = R.reduce((a, r) => a + r.g, 0);
  const realPos = (code: string) => (100 * R.filter((r) => r.position === code).reduce((a, r) => a + r.g, 0)) / realGoals;
  const shape: Shape[] = [
    { key: 'scoring leader (points)', nhl: Math.max(...R.map((r) => r.g + r.a)), ...per((t) => Math.max(...Object.values(t.skaters).map(pts))), note: 'most points, 82-game pace' },
    ...SCORER_RANKS.map((k) => ({ key: `${k === 2 ? '2nd' : k === 3 ? '3rd' : `${k}th`} scorer (points)`, nhl: kth(R.map((r) => r.g + r.a), k), ...per((t) => kth(Object.values(t.skaters).map(pts), k)), note: '82-game pace' })),
    { key: '100-point players', nhl: R.filter((r) => r.g + r.a >= 100).length, ...per((t) => Object.values(t.skaters).filter((r) => pts(r) >= 100).length), note: '' },
    { key: '50-goal players', nhl: R.filter((r) => r.g >= 50).length, ...per((t) => Object.values(t.skaters).filter((r) => gls(r) >= 50).length), note: '' },
    { key: '40-goal players', nhl: R.filter((r) => r.g >= 40).length, ...per((t) => Object.values(t.skaters).filter((r) => gls(r) >= 40).length), note: '' },
    { key: 'goal leader', nhl: Math.max(...R.map((r) => r.g)), ...per((t) => Math.max(...Object.values(t.skaters).map(gls))), note: '' },
    ...TOI_RANKS.F.map((k) => ({ key: `forward ice time a game, ${k === 1 ? 'top' : `${k}th`} (min)`, nhl: kth(RF.map((r) => r.toi / r.gp / 60), k), ...per((t) => kth(toi(t, false), k)), note: `${REGULAR_GAMES}+ games` })),
    ...TOI_RANKS.D.map((k) => ({ key: `defenceman ice time a game, ${k === 1 ? 'top' : `${k}th`} (min)`, nhl: kth(RD.map((r) => r.toi / r.gp / 60), k), ...per((t) => kth(toi(t, true), k)), note: `${REGULAR_GAMES}+ games` })),
    ...PP_RANKS.map((k) => ({ key: `power-play ice time a game, ${k === 1 ? 'top' : `${k}th`} (min)`, nhl: kth(R.filter((r) => r.gp >= REGULAR_GAMES).map((r) => r.toiPp / r.gp / 60), k), ...per((t) => kth(sk(t).filter(([, r]) => r[0] >= REGULAR_GAMES).map(([, r]) => r[5] / r[0] / 60), k)), note: `${REGULAR_GAMES}+ games` })),
    { key: 'best save % (30+ games)', nhl: Math.max(...realStarters), ...per((t) => Math.max(...starters(t))), note: '' },
    { key: 'worst save % (30+ games)', nhl: Math.min(...realStarters), ...per((t) => Math.min(...starters(t))), note: '' },
    { key: 'goalies with 30+ games', nhl: realStarters.length, ...per((t) => starters(t).length), note: '' },
    { key: "club's busiest goalie, share of starts (%)", nhl: realStarterShare(nhl), ...per((t) => starterShare(t, file)), note: 'mean over clubs' },
    { key: 'most shutouts', nhl: Math.max(...nhl.goalies.map((g) => g.shutouts)), ...per((t) => Math.max(...Object.values(t.goalies).map((g) => g[3])) * PACE), note: '' },
    ...(['C', 'LW', 'RW', 'D'] as const).map((p) => ({
      key: `share of goals: ${p}`, nhl: realPos(p === 'LW' ? 'L' : p === 'RW' ? 'R' : p),
      ...per((t) => (100 * t.goalsBy[p]!) / Object.values(t.goalsBy).reduce((a, b) => a + b, 0)), note: 'percent',
    })),
  ];

  // Regulars: NHL 2025-26 players with 40+ games who are in the league file and dressed in the sim (40+ games a season on average).
  const simOf = new Map<string, number[]>();
  for (const t of tallies) for (const [id, r] of sk(t)) { const s = simOf.get(id) ?? [0, 0, 0, 0]; s[0]! += r[0]; s[1]! += r[1]; s[2]! += r[2]; s[3]! += r[3]; simOf.set(id, s); }
  const regs = R.filter((r) => r.gp >= REGULAR_GAMES && players.has(r.id) && (simOf.get(r.id)?.[0] ?? 0) >= REGULAR_GAMES * tallies.length);
  const realPg = regs.map((r) => [r.g / r.gp, r.a / r.gp, (r.g + r.a) / r.gp, r.s / r.gp]);
  const simPg = regs.map((r) => { const s = simOf.get(r.id)!; return [s[1]! / s[0]!, s[2]! / s[0]!, (s[1]! + s[2]!) / s[0]!, s[3]! / s[0]!]; });
  const col = (m: number[][], i: number) => m.map((x) => x[i]!);
  const misses: Miss[] = regs.map((r, i) => ({
    name: r.name, club: players.get(r.id)!.club, position: players.get(r.id)!.p.position, realGp: r.gp,
    real: realPg[i]!.map((x) => 82 * x), sim: simPg[i]!.map((x) => 82 * x),
  })).sort((a, b) => Math.abs(b.sim[2]! - b.real[2]!) - Math.abs(a.sim[2]! - a.real[2]!)).slice(0, 20);

  // Deployment: each regular's ice time a game over all seasons, against his real.
  const toiOf = new Map<string, number[]>();
  for (const t of tallies) for (const [id, r] of sk(t)) { const s = toiOf.get(id) ?? [0, 0, 0, 0]; s[0]! += r[0]; s[1]! += r[4]; s[2]! += r[5]; s[3]! += r[6]; toiOf.set(id, s); }
  const simToi = (id: string) => { const s = toiOf.get(id)!; return { all: s[1]! / s[0]! / 60, pp: s[2]! / s[0]! / 60, es: (s[1]! - s[2]! - s[3]!) / s[0]! / 60 }; };
  // Against the blended real ice time (both seasons, this one weighted CUR_WEIGHT), as the ratings read a man.
  const realToi = (r: RealSkater) => ({ all: r.blend.toi, pp: r.blend.pp, es: r.blend.es });
  const cOf = (rs: RealSkater[], k: 'all' | 'pp' | 'es') => corr(rs.map((r) => realToi(r)[k]), rs.map((r) => simToi(r.id)[k]));
  const rF = regs.filter((r) => !isD(r.position)), rD = regs.filter((r) => isD(r.position));
  const gapP = regs.map((_, i) => simPg[i]![2]! - realPg[i]![2]!);
  const deployment = {
    fToi: cOf(rF, 'all'), fEs: cOf(rF, 'es'), dToi: cOf(rD, 'all'), dEs: cOf(rD, 'es'), pp: cOf(regs, 'pp'),
    gapToi: corr(gapP, regs.map((r) => simToi(r.id).all - realToi(r).all)), gapPp: corr(gapP, regs.map((r) => simToi(r.id).pp - realToi(r).pp)),
  };
  const over = tallies.filter((t) => Math.max(...Object.values(t.skaters).map(pts)) > 150).length;
  const namedOf = (names: readonly string[]) => { const named: Named[] = [];
  for (const name of names) for (const r of R.filter((x) => x.name === name && players.has(x.id) && toiOf.has(x.id) && x.gp > 0)) {
    const s = simOf.get(r.id)!;
    named.push({
      name: r.name, club: players.get(r.id)!.club, position: players.get(r.id)!.p.position, realGp: r.gp,
      real: [r.g, r.a, r.g + r.a, r.s].map((x) => (82 * x) / r.gp), sim: [s[1]!, s[2]!, s[1]! + s[2]!, s[3]!].map((x) => (82 * x) / s[0]!),
      toi: [realToi(r).all, simToi(r.id).all], toiPp: [realToi(r).pp, simToi(r.id).pp], last: { toi: r.toi / r.gp / 60, pp: r.toiPp / r.gp / 60 }, cur: r.cur,
    });
  }
  return named; };
  const named = namedOf(FAN_NAMES), examples = namedOf(REVIEW_NAMES);
  const topScorers = [...R].sort((a, b) => b.g + b.a - (a.g + a.a)).slice(0, TOP_SCORERS).filter((r) => toiOf.has(r.id)).map((r) => {
    const s = simOf.get(r.id)!, w = r.gp + CUR_WEIGHT * r.cur.gp, wp = r.g + r.a + CUR_WEIGHT * (r.cur.g + r.cur.a);
    const simP = s[1]! + s[2]!, simMin = toiOf.get(r.id)![1]! / 60;
    return {
      name: r.name, club: players.get(r.id)?.club ?? '', real: (82 * (r.g + r.a)) / r.gp, blend: (82 * wp) / w, sim: (82 * simP) / s[0]!,
      per60: [(60 * wp) / (w * r.blend.toi), (60 * simP) / simMin] as [number, number], toi: [r.blend.toi, simToi(r.id).all] as [number, number], pp: [r.blend.pp, simToi(r.id).pp] as [number, number],
    };
  });

  // Clubs.
  const clubs = file.clubs.map((c) => {
    const v = tallies.map((t) => t.points[c.id]!);
    return { id: c.id, sim: mean(v), lo: Math.min(...v), hi: Math.max(...v), pace: nhl.pace[c.id]?.pts ?? NaN, gp: nhl.pace[c.id]?.gp ?? 0 };
  }).sort((a, b) => b.sim - a.sim);

  return {
    seasons: tallies.length, games, rows, shape,
    regulars: {
      n: regs.length,
      corr: { g: corr(col(realPg, 0), col(simPg, 0)), a: corr(col(realPg, 1), col(simPg, 1)), p: corr(col(realPg, 2), col(simPg, 2)), s: corr(col(realPg, 3), col(simPg, 3)) },
      realMean: 82 * mean(col(realPg, 2)), simMean: 82 * mean(col(simPg, 2)), realSd: 82 * sdOf(col(realPg, 2)), simSd: 82 * sdOf(col(simPg, 2)),
    },
    misses, clubs, deployment, leaderOver150: { n: over, share: over / tallies.length }, named, examples, topScorers,
    bestClub: { id: clubs[0]!.id, pts: clubs[0]!.sim }, worstClub: { id: clubs[clubs.length - 1]!.id, pts: clubs[clubs.length - 1]!.sim },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Printing.

const f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2), f3 = (x: number) => x.toFixed(3);
const fmtShape = (s: Shape, x: number) => (s.key.includes('save %') ? f3(x).replace(/^0/, '') : s.key.includes('ice time') ? f2(x) : f1(x));

/** The scorecard as markdown. */
export function report(c: Scorecard): string {
  const out: string[] = [];
  out.push(`${c.seasons} seasons, ${c.games} regular-season games.`, '');
  out.push('### League rows (Task 3 reference, 2025-26)', '', '| row | NHL | band | sim | in band |', '|---|---:|---:|---:|:-:|');
  for (const r of c.rows) {
    const d = r.value >= 10 ? 2 : 3;
    out.push(`| ${r.key} | ${r.value.toFixed(d)} | ${r.low.toFixed(d)}–${r.high.toFixed(d)} | ${r.reading.toFixed(d)} | ${r.inBand ? 'in' : '**OUT**'} |`);
  }
  out.push('', `pointsSd is each season's 84-game points times 82/84; best club ${c.bestClub.id} ${f1(c.bestClub.pts)}, worst ${c.worstClub.id} ${f1(c.worstClub.pts)} (mean 84-game points over the seasons).`, '');
  out.push('### Season shape (82-game pace; NHL 2025-26 from the snapshot)', '', '| reading | NHL | sim mean | sim range over seasons | note |', '|---|---:|---:|---:|---|');
  for (const s of c.shape) out.push(`| ${s.key} | ${fmtShape(s, s.nhl)} | ${fmtShape(s, s.sim)} | ${fmtShape(s, s.lo)}–${fmtShape(s, s.hi)} | ${s.note} |`);
  const R = c.regulars;
  out.push('', `### Regulars (${R.n}: 40+ NHL games in 2025-26, dressed in the sim)`, '');
  out.push(`Correlation of simulated and real per-game: goals ${f3(R.corr.g)}, assists ${f3(R.corr.a)}, points ${f3(R.corr.p)}, shots ${f3(R.corr.s)}. Points per 82: real mean ${f1(R.realMean)} sd ${f1(R.realSd)}, sim mean ${f1(R.simMean)} sd ${f1(R.simSd)}.`, '');
  out.push('Twenty worst misses (points per 82, then goals-assists-points-shots per 82, real -> sim):', '', '| player | club | pos | real GP | real G-A-P-S | sim G-A-P-S | points gap |', '|---|---|---|---:|---|---|---:|');
  const gaps = (v: number[]) => v.map((x) => x.toFixed(0)).join('-');
  for (const m of c.misses) out.push(`| ${m.name} | ${m.club} | ${m.position} | ${m.realGp} | ${gaps(m.real)} | ${gaps(m.sim)} | ${(m.sim[2]! - m.real[2]!).toFixed(0)} |`);
  const D = c.deployment;
  out.push('', `Deployment over the regulars: correlation of simulated and blended real ice time a game (2025-26 and 2026-27 to date, this season's games weighted 1.5), forwards ${f3(D.fToi)} (even strength ${f3(D.fEs)}), defencemen ${f3(D.dToi)} (even strength ${f3(D.dEs)}); power-play ice time a game ${f3(D.pp)}. The points gap correlates ${f3(D.gapToi)} with the ice-time gap and ${f3(D.gapPp)} with the power-play ice-time gap.`);
  out.push('', `Seasons with a scoring leader over 150 points: ${c.leaderOver150.n} of ${c.seasons} (${f1(100 * c.leaderOver150.share)}%).`);
  out.push('', '### Names a fan checks', '', 'Per 82 games: G-A-P (2025-26, and 2026-27 to date: games, then G-A-P as counted). Ice time and power-play ice time a game in minutes: 2025-26, 2026-27 to date, the blend (this season weighted 1.5, as the ratings are), and the sim.', '', '| player | club | pos | 2025-26 GP, G-A-P/82 | 2026-27 GP, G-A-P | sim G-A-P/82 | ice time 25-26 / 26-27 / blend / sim | PP time 25-26 / 26-27 / blend / sim |', '|---|---|---|---|---|---|---|---|');
  const g3 = (v: number[]) => v.slice(0, 3).map((x) => x.toFixed(0)).join('-');
  for (const m of [...c.named, { name: '**The review\'s examples**' } as Named, ...c.examples]) if (!m.cur) out.push(`| ${m.name} | | | | | | | |`); else out.push(`| ${m.name} | ${m.club} | ${m.position} | ${m.realGp}, ${g3(m.real)} | ${m.cur.gp}, ${m.cur.g}-${m.cur.a}-${m.cur.g + m.cur.a} | ${g3(m.sim)} | ${f2(m.last.toi)} / ${f2(m.cur.toi)} / ${f2(m.toi[0])} / ${f2(m.toi[1])} | ${f2(m.last.pp)} / ${f2(m.cur.pp)} / ${f2(m.toiPp[0])} / ${f2(m.toiPp[1])} |`);
  out.push('', '### The real top ten scorers (face check, ruling T6.5)', '', 'Points per 82: 2025-26, the blend of both seasons (this one weighted 1.5), and the sim; points a 60 minutes and ice time a game (minutes), blended real against the sim. The aim is each within about 15% of the blend.', '', '| player | club | 2025-26 /82 | blend /82 | sim /82 | sim v blend | points/60 blend / sim | ice time blend / sim | PP time blend / sim |', '|---|---|---:|---:|---:|---:|---|---|---|');
  for (const t of c.topScorers) {
    const gap = 100 * (t.sim / t.blend - 1);
    out.push(`| ${t.name} | ${t.club} | ${f1(t.real)} | ${f1(t.blend)} | ${f1(t.sim)} | ${Math.abs(gap) > 15 ? '**' : ''}${gap >= 0 ? '+' : ''}${f1(gap)}%${Math.abs(gap) > 15 ? '**' : ''} | ${f2(t.per60[0])} / ${f2(t.per60[1])} | ${f2(t.toi[0])} / ${f2(t.toi[1])} | ${f2(t.pp[0])} / ${f2(t.pp[1])} |`);
  }
  out.push('', '### Clubs: mean simulated points (84 games) beside the real pace (this season to date, scaled to 84)', '', '| club | sim | sim range | real pace | real GP |', '|---|---:|---:|---:|---:|');
  for (const k of c.clubs) out.push(`| ${k.id} | ${f1(k.sim)} | ${k.lo}–${k.hi} | ${f1(k.pace)} | ${k.gp} |`);
  const ok = c.clubs.filter((k) => Number.isFinite(k.pace));
  out.push('', `Correlation of the clubs' simulated points with their real pace: ${f3(corr(ok.map((k) => k.sim), ok.map((k) => k.pace)))}.`);
  return out.join('\n');
}

export function loadLeague(path = LEAGUE_PATH): LeagueFile {
  return json(path) as LeagueFile;
}

if (!isMainThread && workerData?.seasonScorecard === true) {
  const file = loadLeague(workerData.leaguePath);
  parentPort!.postMessage((workerData.seeds as number[]).map((s) => playSeason(file, s)));
} else if (isMainThread && import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const n = Number(process.argv[2] ?? 100), workers = Number(process.argv[3] ?? 4), first = Number(process.argv[4] ?? 1);
  const t0 = performance.now();
  const tallies = await playSeasonsParallel(n, workers, first);
  const secs = (performance.now() - t0) / 1000;
  console.log(`Real-league scorecard: ${LEAGUE_PATH}; ${n} seasons on ${workers} workers in ${secs.toFixed(1)} s\n`);
  console.log(report(scorecard(loadLeague(), tallies)));
}

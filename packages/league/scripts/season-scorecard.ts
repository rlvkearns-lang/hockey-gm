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
/** A goalie's season: games, shots against, saves, shutouts. */
export type GoalieRow = [gp: number, sa: number, sv: number, so: number];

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
      t.team.giveaways += x.giveaways; t.team.takeaways += x.takeaways; t.team.faceoffsWon += x.faceoffsWon; t.team.pim += x.pim;
      t.team.pp += x.ppOpportunities; t.team.ppGoals += x.ppGoals; t.team.sh += x.shGoals; t.team.en += x.enGoals;
    }
    for (const g of r.goalies) {
      t.saves += g.saves; t.shotsAgainst += g.shotsAgainst; if (g.shutout) t.shutouts++;
      const row = (t.goalies[g.id] ??= [0, 0, 0, 0]);
      row[0]++; row[1] += g.shotsAgainst; row[2] += g.saves; row[3] += g.shutout ? 1 : 0;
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

export type RealSkater = { id: string; name: string; position: string; gp: number; g: number; a: number; s: number; toi: number };
export type Nhl = {
  skaters: RealSkater[];
  goalies: { id: string; name: string; gp: number; gs: number; savePct: number; shutouts: number }[];
  /** Club id -> points pace over 84 games (this season to the snapshot's date) and games played. */
  pace: Record<string, { pts: number; gp: number }>;
};

/** The NHL's 2025-26 skaters and goalies and this season's club paces, from the snapshot. */
export function readNhl(dir = SNAPSHOT): Nhl {
  const sum = json(resolve(dir, 'season-20252026/skater-summary.json')) as Row[];
  const skaters = sum.map((r) => ({
    id: String(r.playerId), name: String(r.skaterFullName), position: String(r.positionCode), gp: num(r.gamesPlayed),
    g: num(r.goals), a: num(r.assists), s: num(r.shots), toi: num(r.timeOnIcePerGame) * num(r.gamesPlayed),
  }));
  const gs = json(resolve(dir, 'season-20252026/goalie-summary.json')) as Row[];
  const goalies = gs.map((r) => ({ id: String(r.playerId), name: String(r.goalieFullName), gp: num(r.gamesPlayed), gs: num(r.gamesStarted), savePct: num(r.savePct), shutouts: num(r.shutouts) }));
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

/** One reported row with its NHL value: `sim` is the mean over seasons, `lo`..`hi` the range over seasons. */
export type Shape = { key: string; nhl: number; sim: number; lo: number; hi: number; note: string };
export type Miss = { name: string; club: string; position: string; realGp: number; real: number[]; sim: number[] };

export type Scorecard = {
  seasons: number; games: number;
  rows: (typeof REFERENCE.rows[number] & { reading: number; inBand: boolean })[];
  shape: Shape[];
  regulars: { n: number; corr: { g: number; a: number; p: number; s: number }; realMean: number; simMean: number; realSd: number; simSd: number };
  misses: Miss[];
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
    { key: '100-point players', nhl: R.filter((r) => r.g + r.a >= 100).length, ...per((t) => Object.values(t.skaters).filter((r) => pts(r) >= 100).length), note: '' },
    { key: '50-goal players', nhl: R.filter((r) => r.g >= 50).length, ...per((t) => Object.values(t.skaters).filter((r) => gls(r) >= 50).length), note: '' },
    { key: '40-goal players', nhl: R.filter((r) => r.g >= 40).length, ...per((t) => Object.values(t.skaters).filter((r) => gls(r) >= 40).length), note: '' },
    { key: 'goal leader', nhl: Math.max(...R.map((r) => r.g)), ...per((t) => Math.max(...Object.values(t.skaters).map(gls))), note: '' },
    ...TOI_RANKS.F.map((k) => ({ key: `forward ice time a game, ${k === 1 ? 'top' : `${k}th`} (min)`, nhl: kth(RF.map((r) => r.toi / r.gp / 60), k), ...per((t) => kth(toi(t, false), k)), note: `${REGULAR_GAMES}+ games` })),
    ...TOI_RANKS.D.map((k) => ({ key: `defenceman ice time a game, ${k === 1 ? 'top' : `${k}th`} (min)`, nhl: kth(RD.map((r) => r.toi / r.gp / 60), k), ...per((t) => kth(toi(t, true), k)), note: `${REGULAR_GAMES}+ games` })),
    { key: 'best save % (30+ games)', nhl: Math.max(...realStarters), ...per((t) => Math.max(...starters(t))), note: '' },
    { key: 'worst save % (30+ games)', nhl: Math.min(...realStarters), ...per((t) => Math.min(...starters(t))), note: '' },
    { key: 'goalies with 30+ games', nhl: realStarters.length, ...per((t) => starters(t).length), note: '' },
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
    misses, clubs,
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

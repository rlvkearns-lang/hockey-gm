/**
 * The stats sim's scorecard: plays N games (default 20,000) in a league of 32 generated clubs (test/helpers averageTeam)
 * whose overalls are spread round 70, and prints each NHL reference row (src/reference.ts): the sim's reading, the
 * band, in or out.
 *
 *   npm run sim:scorecard -- [games=20000]
 *
 * The clubs meet in rounds (the circle method: every club plays once a round, everyone once every 31 rounds, home and
 * away swapped each cycle); a season is 82 rounds, and the points spread is read over each whole season played (scaled
 * to 82 games when fewer rounds than a season were played). Overalls: 70 plus CLUB_SPREAD times evenly spaced normal
 * quantiles, so the clubs' overalls have a standard deviation of about CLUB_SPREAD. The spread is a stand-in for the
 * real clubs' (Task 6 fits TUNING.ratingScale with the real rosters).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { simulateQuick } from '../src/game';
import { PERCENT_KEYS, REFERENCE, type ReferenceKey, type ReferenceRow } from '../src/reference';
import type { SimResult, SimTeam } from '../src/types';
import { averageTeam } from '../test/helpers';

export const CLUBS = 32;
/** Standard deviation of the clubs' overalls (rating points). */
export const CLUB_SPREAD = 0.9;
const SEASON_ROUNDS = 82;

/** Inverse of the standard normal distribution function (Acklam's approximation; plenty for spacing 32 clubs). */
function normalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1); }
  if (p > 1 - lo) return -normalQuantile(1 - p);
  const q = p - 0.5, r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/**
 * The fighting ratings of each real club's dressed skaters (packages/data/league.json: forwards then defencemen, each by
 * overall, best first, as the league's coach lines them up: 12 and 6). The engine's generated clubs have no such
 * distribution (their fighting is about as high as their other ratings), and fights are drawn by it, so the scorecard's
 * clubs take the real clubs' ratings line by line (club i the real club i, wrapping): a few heavyweights on third and
 * fourth lines, nearly everyone else average.
 */
function realFighting(): { F: number[]; D: number[] }[] {
  const file = JSON.parse(readFileSync(fileURLToPath(new URL('../../data/league.json', import.meta.url)), 'utf8')) as {
    clubs: { players: { position: string; overall: number; id: string; attrs: { fighting: number } }[] }[];
  };
  const top = (ps: typeof file.clubs[number]['players'], n: number) => ps.sort((x, y) => y.overall - x.overall || (x.id < y.id ? -1 : 1)).slice(0, n).map((p) => p.attrs.fighting);
  return file.clubs.map((c) => ({
    F: top(c.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)), 12),
    D: top(c.players.filter((p) => ['LD', 'RD'].includes(p.position)), 6),
  }));
}

/** The league: CLUBS generated clubs, overalls 70 + spread * z; skaters' fighting from the real clubs' lines. */
export function league(spread = CLUB_SPREAD, clubs = CLUBS): SimTeam[] {
  const real = realFighting();
  const out: SimTeam[] = [];
  for (let i = 0; i < clubs; i++) {
    const z = normalQuantile((i + 0.5) / clubs);
    const abbr = `C${String(i + 1).padStart(2, '0')}`;
    const t = averageTeam(1000 + i, `Club ${i + 1}`, abbr, 70 + spread * z);
    const r = real[i % real.length]!;
    const fighting = new Map<string, number>();
    t.lines.forwards.flat().forEach((id, k) => { if (r.F[k] !== undefined) fighting.set(id, r.F[k]!); });
    t.lines.defence.flat().forEach((id, k) => { if (r.D[k] !== undefined) fighting.set(id, r.D[k]!); });
    out.push({ ...t, players: t.players.map((p) => (fighting.has(p.id) ? { ...p, attrs: { ...p.attrs, fighting: fighting.get(p.id)! } } : p)) });
  }
  return out;
}

/** The games of round `r` (circle method) as [home, away] club indices. */
export function round(r: number, clubs = CLUBS): [number, number][] {
  const m = clubs - 1, k = r % m, cycle = Math.floor(r / m);
  const at = (j: number) => (j === 0 ? 0 : 1 + ((j - 1 + k) % m));
  const games: [number, number][] = [];
  for (let j = 0; j < clubs / 2; j++) {
    const x = at(j), y = at(clubs - 1 - j);
    games.push((j + cycle + k) % 2 === 0 ? [x, y] : [y, x]);
  }
  return games;
}

export type Reading = ReferenceRow & { reading: number; inBand: boolean };

/**
 * Plays `n` games (whole rounds, at least n) from seed `seed` on; returns every reference row with the sim's reading (and
 * the results themselves when `keep`).
 */
export function playScorecard(n = 20000, seed = 1, spread = CLUB_SPREAD, keep = false): { games: number; rows: Reading[]; results: SimResult[] } {
  const clubs = league(spread);
  const isD = new Map<string, boolean>();
  for (const c of clubs) for (const p of c.players) isD.set(p.id, p.position === 'LD' || p.position === 'RD');
  const rounds = Math.ceil(n / (CLUBS / 2));
  const t = { goals: 0, shots: 0, attempts: 0, hits: 0, blocks: 0, giveaways: 0, takeaways: 0, faceoffsWon: 0, pim: 0, minor: 0, pp: 0, ppGoals: 0, sh: 0, en: 0 };
  let saves = 0, shotsAgainst = 0, foLost = 0, past = 0, so = 0, soShots = 0, soGoals = 0, homeWins = 0, shutouts = 0;
  let goalsAll = 0, goalsD = 0, assistsAll = 0, assistsD = 0;
  const sds: number[] = [];
  let points = new Array<number>(CLUBS).fill(0), inSeason = 0;
  const closeSeason = () => {
    if (inSeason === 0) return;
    const scaled = points.map((p) => (p * SEASON_ROUNDS) / inSeason);
    const mean = scaled.reduce((a, b) => a + b, 0) / CLUBS;
    sds.push(Math.sqrt(scaled.reduce((a, p) => a + (p - mean) ** 2, 0) / CLUBS));
    points = new Array<number>(CLUBS).fill(0);
    inSeason = 0;
  };
  const results: SimResult[] = [];
  let g = 0;
  for (let r = 0; r < rounds; r++) {
    for (const [hi, ai] of round(r)) {
      const res = simulateQuick({ home: clubs[hi]!, away: clubs[ai]!, seed: seed + g++, kind: 'regular' });
      if (keep) results.push(res);
      for (const s of ['home', 'away'] as const) {
        const x = res.team[s];
        t.goals += x.goals; t.shots += x.shots; t.attempts += x.attempts; t.hits += x.hits; t.blocks += x.blocks;
        t.giveaways += x.giveaways; t.takeaways += x.takeaways; t.faceoffsWon += x.faceoffsWon; t.pim += x.pim;
        t.pp += x.ppOpportunities; t.ppGoals += x.ppGoals; t.sh += x.shGoals; t.en += x.enGoals;
      }
      // Minor minutes as the row means them: all minutes less majors, misconducts, game misconducts and match penalties.
      for (const p of res.penalties) { const k = p.kind ?? 'minor'; if (k === 'minor' || k === 'double' || k === 'bench') t.minor += p.minutes; }
      for (const gl of res.goalies) { saves += gl.saves; shotsAgainst += gl.shotsAgainst; if (gl.shutout) shutouts++; }
      for (const l of res.skaters) foLost += l.faceoffsLost;
      for (const goal of res.goals) {
        goalsAll++;
        if (isD.get(goal.scorer)) goalsD++;
        for (const a of goal.assists) { assistsAll++; if (isD.get(a)) assistsD++; }
      }
      if (res.decidedIn !== 'regulation') past++;
      if (res.decidedIn === 'shootout') so++;
      soShots += res.shootout.length;
      for (const s of res.shootout) if (s.goal) soGoals++;
      if (res.winner === 'home') homeWins++;
      const winner = res.winner === 'home' ? hi : ai, loser = res.winner === 'home' ? ai : hi;
      points[winner]! += 2;
      if (res.decidedIn !== 'regulation') points[loser]! += 1;
    }
    if (++inSeason === SEASON_ROUNDS) closeSeason();
  }
  if (sds.length === 0) closeSeason();
  const tg = 2 * g;
  const reading: Record<ReferenceKey, number> = {
    goals: t.goals / tg, shots: t.shots / tg, shotAttempts: t.attempts / tg,
    savePct: (100 * saves) / shotsAgainst,
    powerPlays: t.pp / tg, powerPlayPct: (100 * t.ppGoals) / t.pp,
    shortHandedGoals: t.sh / tg, emptyNetGoals: t.en / tg, penaltyMinutes: t.minor / tg,
    hits: t.hits / tg, blocks: t.blocks / tg, giveaways: t.giveaways / tg, takeaways: t.takeaways / tg,
    faceoffsWon: t.faceoffsWon / tg, faceoffShare: (100 * t.faceoffsWon) / (t.faceoffsWon + foLost),
    pastRegulation: (100 * past) / g, toShootout: (100 * so) / past, shootoutSuccess: (100 * soGoals) / soShots,
    homeWins: (100 * homeWins) / g,
    shutoutsPerSeason: (shutouts / tg) * SEASON_ROUNDS,
    pointsSd: sds.reduce((a, b) => a + b, 0) / sds.length,
    defenceGoalShare: (100 * goalsD) / goalsAll, defenceAssistShare: (100 * assistsD) / assistsAll,
  };
  const rows = REFERENCE.rows.map((row) => ({ ...row, reading: reading[row.key], inBand: reading[row.key] >= row.low && reading[row.key] <= row.high }));
  return { games: g, rows, results };
}

const fmt = (key: ReferenceKey, x: number): string => (PERCENT_KEYS.includes(key) ? x.toFixed(1) : x >= 10 ? x.toFixed(2) : x.toFixed(3));

/** The scorecard as a markdown table. */
export function table(rows: Reading[]): string {
  const out = ['| row | NHL | band | sim | in band | source |', '|---|---:|---:|---:|:-:|---|'];
  for (const r of rows) out.push(`| ${r.key} | ${fmt(r.key, r.value)} | ${fmt(r.key, r.low)}–${fmt(r.key, r.high)} | ${fmt(r.key, r.reading)} | ${r.inBand ? 'in' : '**OUT**'} | ${r.source} |`);
  return out.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const n = Number(process.argv[2] ?? 20000);
  const spread = process.argv[3] === undefined ? CLUB_SPREAD : Number(process.argv[3]);
  const t0 = performance.now();
  const { games, rows } = playScorecard(n, 1, spread);
  const ms = performance.now() - t0;
  console.log(`Stats sim scorecard: ${games} games, ${CLUBS} clubs (overall spread ${spread}), NHL ${REFERENCE.season} reference; ${(ms / 1000).toFixed(1)} s, ${(ms / games).toFixed(3)} ms a game\n`);
  console.log(table(rows));
  const out = rows.filter((r) => !r.inBand);
  console.log(`\n${rows.length - out.length} of ${rows.length} rows in band${out.length ? `; out: ${out.map((r) => r.key).join(', ')}` : ''}`);
}

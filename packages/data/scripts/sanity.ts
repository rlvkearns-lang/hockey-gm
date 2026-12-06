/**
 * A sanity check of the league file in the stats sim (not a test): every club plays GAMES games (default 200) against
 * the others in rotation (circle method, home and away alternating) with simulateQuick. Each club dresses its twelve
 * forwards, six defencemen and two goalies with the most real ice time (two seasons), the goalie with the most ice time
 * starting every game; the sim's coach makes the lines and units. Prints the league's goals a team a game, the top
 * scorers' points per 82 games against their real points per 82, and the best and worst clubs' points percentage.
 *
 *   npm -w packages/data run sanity -- [games=200] [ratingScale]
 *
 * A second argument sets the sim's TUNING.ratingScale for this run only (the knob Task 6 fits), to see how far the
 * spread of the readings comes from the ratings' spread.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { simulateQuick, TUNING as SIM, type SimResult, type SimTeam } from '@hockey/sim';
import type { ClubFile, LeagueFile, LeaguePlayer } from '../src/build';
import { loadSnapshot } from '../src/load';

const here = dirname(fileURLToPath(import.meta.url));
const league = JSON.parse(readFileSync(join(here, '..', 'league.json'), 'utf8')) as LeagueFile;
const GAMES = Number(process.argv[2] ?? 200);
if (process.argv[3] !== undefined) (SIM as { ratingScale: number }).ratingScale = Number(process.argv[3]);

const toi = (p: LeaguePlayer) => p.real?.toi ?? 0;
const isF = (p: LeaguePlayer) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const isD = (p: LeaguePlayer) => p.position === 'LD' || p.position === 'RD';

function simTeam(c: ClubFile): SimTeam {
  const most = (f: (p: LeaguePlayer) => boolean, n: number) => c.players.filter(f).sort((a, b) => toi(b) - toi(a) || b.overall - a.overall).slice(0, n);
  const goalies = most((p) => p.position === 'G', 2);
  const dressed = new Set([...most(isF, 12), ...most(isD, 6), ...goalies].map((p) => p.id));
  return {
    id: c.id.toLowerCase(), name: c.name, abbr: c.id, players: c.players,
    lines: { forwards: [], defence: [], goalie: goalies[0]!.id },
    tactics: { forecheck: 'balanced', shiftSeconds: { forwards: 45, defence: 55 } },
    scratches: c.players.filter((p) => !dressed.has(p.id)).map((p) => p.id),
  };
}

const teams = league.clubs.map(simTeam);
const n = teams.length;
/** Round r of the circle method: [home, away] pairs (n even). */
function round(r: number): [number, number][] {
  const m = n - 1, k = r % m;
  const at = (j: number) => (j === 0 ? 0 : 1 + ((j - 1 + k) % m));
  const out: [number, number][] = [];
  for (let j = 0; j < n / 2; j++) { const x = at(j), y = at(n - 1 - j); out.push((j + r) % 2 === 0 ? [x, y] : [y, x]); }
  return out;
}

type Tally = { gp: number; goals: number; assists: number; shots: number; hits: number; blocks: number; pim: number; toi: number };
const skaters = new Map<string, Tally>();
const clubPts = new Array<number>(n).fill(0), clubGp = new Array<number>(n).fill(0);
let goals = 0, teamGames = 0, shots = 0, saves = 0, sa = 0, ppGoals = 0, ppOpp = 0;
const t0 = performance.now();
for (let r = 0; r < GAMES; r++) {
  for (const [h, a] of round(r)) {
    const res: SimResult = simulateQuick({ home: teams[h]!, away: teams[a]!, seed: 1 + r * 1000 + h, kind: 'regular' });
    for (const [side, i] of [['home', h], ['away', a]] as const) {
      const t = res.team[side];
      goals += t.goals; shots += t.shots; ppGoals += t.ppGoals; ppOpp += t.ppOpportunities; teamGames++;
      clubGp[i]!++;
      clubPts[i]! += res.winner === side ? 2 : res.decidedIn === 'regulation' ? 0 : 1;
    }
    for (const g of res.goalies) { saves += g.saves; sa += g.shotsAgainst; }
    for (const l of res.skaters) {
      const s = skaters.get(l.id) ?? { gp: 0, goals: 0, assists: 0, shots: 0, hits: 0, blocks: 0, pim: 0, toi: 0 };
      s.gp++; s.goals += l.goals; s.assists += l.assists; s.shots += l.shots; s.hits += l.hits; s.blocks += l.blocks; s.pim += l.pim; s.toi += l.toi;
      skaters.set(l.id, s);
    }
  }
}
const secs = (performance.now() - t0) / 1000;
const byId = new Map(league.clubs.flatMap((c) => c.players.map((p) => [p.id, { p, club: c.id }] as const)));
const per82 = (x: number, gp: number) => (gp > 0 ? (82 * x) / gp : 0);
console.log(`${teamGames / 2} games in ${secs.toFixed(1)} s (ratingScale ${SIM.ratingScale})`);
console.log(`(a) goals a team a game: ${(goals / teamGames).toFixed(2)} (NHL 2025-26 reference row 'goals'); shots ${(shots / teamGames).toFixed(1)}; save % ${(saves / sa).toFixed(4)}; PP% ${(100 * ppGoals / ppOpp).toFixed(1)}`);
const rows = [...skaters.entries()].map(([id, s]) => ({ id, s, ...byId.get(id)! })).sort((a, b) => per82(b.s.goals + b.s.assists, b.s.gp) - per82(a.s.goals + a.s.assists, a.s.gp));
console.log('(b) top 15 scorers in the sim: sim G-A-P per 82 | real G-A-P per 82 (two seasons) | overall');
for (const r of rows.slice(0, 15)) {
  const real = r.p.real!;
  console.log(`  ${(r.p.name + ' ' + r.club).padEnd(28)} ${per82(r.s.goals, r.s.gp).toFixed(0).padStart(3)}-${per82(r.s.assists, r.s.gp).toFixed(0).padStart(3)}-${per82(r.s.goals + r.s.assists, r.s.gp).toFixed(0).padStart(3)} | ${per82(real.goals, real.gp).toFixed(0).padStart(3)}-${per82(real.assists, real.gp).toFixed(0).padStart(3)}-${per82(real.goals + real.assists, real.gp).toFixed(0).padStart(3)} | ${r.p.overall}`);
}
const realTop = rows.filter((r) => r.p.real && r.p.real.gp >= 40).sort((a, b) => (b.p.real!.goals + b.p.real!.assists) / b.p.real!.gp - (a.p.real!.goals + a.p.real!.assists) / a.p.real!.gp).slice(0, 15);
console.log('    and the top 15 real point-a-game regulars (40+ games) dressed: real P/82 -> sim P/82');
console.log('   ', realTop.map((r) => `${r.p.name} ${per82(r.p.real!.goals + r.p.real!.assists, r.p.real!.gp).toFixed(0)}->${per82(r.s.goals + r.s.assists, r.s.gp).toFixed(0)}`).join(', '));
// Every dressed regular: mean real and sim points per 82, and the correlation.
const reg = rows.filter((r) => r.p.real && r.p.real.gp >= 40);
const xs = reg.map((r) => per82(r.p.real!.goals + r.p.real!.assists, r.p.real!.gp)), ys = reg.map((r) => per82(r.s.goals + r.s.assists, r.s.gp));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const mx = mean(xs), my = mean(ys);
const cov = mean(xs.map((x, i) => (x - mx) * (ys[i]! - my))), sx = Math.sqrt(mean(xs.map((x) => (x - mx) ** 2))), sy = Math.sqrt(mean(ys.map((y) => (y - my) ** 2)));
console.log(`    dressed regulars (${reg.length}): real P/82 mean ${mx.toFixed(1)} sd ${sx.toFixed(1)}, sim mean ${my.toFixed(1)} sd ${sy.toFixed(1)}, correlation ${(cov / (sx * sy)).toFixed(3)}`);
const pct = teams.map((t, i) => ({ club: t.abbr, pct: clubPts[i]! / (2 * clubGp[i]!) })).sort((a, b) => b.pct - a.pct);
const ptsSd = Math.sqrt(pct.reduce((a, x) => a + (82 * 2 * x.pct - mean(pct.map((y) => 82 * 2 * y.pct))) ** 2, 0) / n);
console.log(`(c) points %: best ${pct[0]!.club} ${pct[0]!.pct.toFixed(3)}, worst ${pct[n - 1]!.club} ${pct[n - 1]!.pct.toFixed(3)}; sd of 82-game points ${ptsSd.toFixed(1)} (NHL 2025-26 13.0, with luck); all: ${pct.map((x) => `${x.club} ${x.pct.toFixed(3)}`).join(', ')}`);

// (d) Beyond the three readings: defencemen's shares, and other stats per 82 against the real ones (two seasons, from the
// snapshot) over the dressed regulars.
const snap = loadSnapshot(join(here, '../../../data/nhl', league.snapshot));
const realOf = (id: number, f: (s: NonNullable<ReturnType<typeof snap.skaters.cur.get>>) => number) => {
  const a = snap.skaters.cur.get(id), b = snap.skaters.prev.get(id);
  return ((a ? f(a) : 0) + (b ? f(b) : 0)) / ((a?.gp ?? 0) + (b?.gp ?? 0));
};
const sd = (v: number[]) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)));
const corr = (a: number[], b: number[]) => { const ma = mean(a), mb = mean(b); return mean(a.map((x, i) => (x - ma) * (b[i]! - mb))) / (sd(a) * sd(b)); };
const dRows = rows.filter((r) => r.p.position === 'LD' || r.p.position === 'RD');
const sumOf = (list: typeof rows, f: (t: Tally) => number) => list.reduce((x, r) => x + f(r.s), 0);
console.log(`(d) defencemen's share of goals ${(100 * sumOf(dRows, (t) => t.goals) / sumOf(rows, (t) => t.goals)).toFixed(1)}% (NHL 15.2), of assists ${(100 * sumOf(dRows, (t) => t.assists) / sumOf(rows, (t) => t.assists)).toFixed(1)}% (NHL 31.3)`);
const lines: [string, (t: Tally) => number, (id: number) => number][] = [
  ['goals per 82', (t) => (82 * t.goals) / t.gp, (id) => 82 * realOf(id, (s) => s.goals)],
  ['assists per 82', (t) => (82 * t.assists) / t.gp, (id) => 82 * realOf(id, (s) => s.assists)],
  ['shots per 82', (t) => (82 * t.shots) / t.gp, (id) => 82 * realOf(id, (s) => s.shots)],
  ['hits per 82', (t) => (82 * t.hits) / t.gp, (id) => 82 * realOf(id, (s) => s.hits)],
  ['blocks per 82', (t) => (82 * t.blocks) / t.gp, (id) => 82 * realOf(id, (s) => s.blocks)],
  ['ice time a game (min)', (t) => t.toi / t.gp / 60, (id) => realOf(id, (s) => s.toi / 60)],
];
for (const [what, sim, real] of lines) {
  const a = reg.map((r) => real(r.p.nhlId)), b = reg.map((r) => sim(r.s));
  console.log(`    ${what}: real mean ${mean(a).toFixed(1)} sd ${sd(a).toFixed(1)}, sim mean ${mean(b).toFixed(1)} sd ${sd(b).toFixed(1)}, correlation ${corr(a, b).toFixed(3)}`);
}

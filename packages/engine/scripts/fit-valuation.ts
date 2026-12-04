/**
 * Task 13b: the valuation's measured numbers read again from play (test/valuation-fit.ts): the traffic lift
 * (TUNING.value.traffic), what follows a shot (TUNING.value.after), the shot badges (TUNING.badges.value) and the goal
 * chance by distance; and (Task 10) the carrier's keep through contact by valued band, and the pressured low-to-high
 * point pass's valued completion, each beside what play realized. Runs gameSetup(seed) for the seeds given, in four processes.
 * Usage: npx tsx scripts/fit-valuation.ts [1-32]
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gameSetup } from '../test/helpers';
import { TUNING } from '../src/tuning';
import { afterShares, attemptsOf, badgeLifts, contactKeepsOf, distanceFit, passesOf, trafficLift, type Attempt, type ContactKeep, type PassRead } from '../test/valuation-fit';

type Part = { as: Attempt[]; keeps: ContactKeep[]; ps: PassRead[] };

const args = process.argv.slice(2);
if (args[0] === '--worker') {
  // (Exit only once the pipe has taken it all: a large write is flushed asynchronously.)
  const seeds = args[1]!.split(',').map(Number);
  const part: Part = { as: seeds.flatMap((s) => attemptsOf(gameSetup(s))), keeps: seeds.flatMap((s) => contactKeepsOf(gameSetup(s))), ps: seeds.flatMap((s) => passesOf(gameSetup(s))) };
  process.stdout.write(JSON.stringify(part), () => process.exit(0));
} else {
const [a, b] = (args[0] ?? '1-32').split('-').map(Number);
const seeds = Array.from({ length: b! - a! + 1 }, (_, i) => a! + i);
const groups: number[][] = [[], [], [], []];
seeds.forEach((s, i) => groups[i % 4]!.push(s));
const self = fileURLToPath(import.meta.url);
const parts = await Promise.all(groups.filter((g) => g.length).map((g) => new Promise<Part>((res, rej) => {
  const p = spawn('npx', ['tsx', self, '--worker', g.join(',')], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', (code) => (code === 0 ? res(JSON.parse(out)) : rej(new Error(`worker ${code}`))));
})));
const as = parts.flatMap((p) => p.as);
console.log(`${seeds.length} games, ${as.length} attempts`);
console.log('traffic lift', JSON.stringify(trafficLift(as)));
console.log('after', JSON.stringify(afterShares(as)));
console.log('badges', JSON.stringify(badgeLifts(as)));
console.log('distance', JSON.stringify(distanceFit(as)));
const ks = parts.flatMap((p) => p.keeps).filter((k) => !k.released);
for (const [lo, hi] of [[0, 0.5], [0.5, 0.8], [0.8, 1.01]] as const) {
  const b = ks.filter((k) => k.valued >= lo && k.valued < hi), n = b.length || 1;
  const valued = b.reduce((t, k) => t + k.valued, 0) / n, kept = b.filter((k) => k.kept).length / n;
  console.log(`contact keep ${lo}-${hi}: n ${b.length}, valued ${valued.toFixed(3)}, kept ${kept.toFixed(3)} (se ${Math.sqrt((kept * (1 - kept)) / n).toFixed(3)})`);
}
const ps = parts.flatMap((p) => p.ps);
const lh = ps.filter((p) => p.lowHigh), ln = lh.length || 1;
console.log(`low-to-high pass: n ${lh.length}, valued ${(lh.reduce((t, x) => t + x.valued, 0) / ln).toFixed(3)}, completed ${(lh.filter((x) => x.lowHighCompleted).length / ln).toFixed(3)}`);
// Every pass by the passer's pressure (TUNING.options.pass.pressure is the term that reads it): valued beside realized.
for (const [lo, hi] of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1.01]] as const) {
  const b = ps.filter((p) => p.pressure >= lo && p.pressure < hi), n = b.length || 1;
  console.log(`passes, pressure ${lo}-${hi}: n ${b.length}, valued ${(b.reduce((t, x) => t + x.valued, 0) / n).toFixed(3)}, completed ${(b.filter((x) => x.completed).length / n).toFixed(3)}`);
}
// TUNING.options.pass.fit (chance = fit.base + fit.slope * the product of the pass terms) refitted by least squares of
// completed on that product (read back from the chance; passes at the 0.03 / 0.97 clamps left out).
{
  const F = TUNING.options.pass.fit;
  const xs = ps.filter((p) => p.valued > 0.0301 && p.valued < 0.9699).map((p) => ({ x: (p.valued - F.base) / F.slope, y: p.completed ? 1 : 0 }));
  const n = xs.length, mx = xs.reduce((t, a) => t + a.x, 0) / n, my = xs.reduce((t, a) => t + a.y, 0) / n;
  const sxy = xs.reduce((t, a) => t + (a.x - mx) * (a.y - my), 0), sxx = xs.reduce((t, a) => t + (a.x - mx) * (a.x - mx), 0);
  const slope = sxy / sxx, base = my - slope * mx;
  console.log(`pass fit refit: base ${base.toFixed(3)}, slope ${slope.toFixed(3)} (now ${F.base}, ${F.slope}); n ${n}`);
}
// Free shots: the goal chance V.goal * shotQuality (exp(-d / shotDistanceScale) * cos) * skill refitted by likelihood:
// each attempt's valued g0 rescaled to k * g0 * exp(-d * (1/s - 1/s0)) over a grid of (k, s); the best printed with the bands it gives.
{
  const free = as.filter((a) => a.pressure === 0 && !a.rebound && !a.traffic && a.outcome !== 'blocked');
  const s0 = TUNING.brain.shotDistanceScale;
  let best = { ll: -Infinity, k: 1, s: s0 };
  for (let s = 4; s <= 80; s += 0.5) for (let k = 0.2; k <= 3; k += 0.01) {
    let ll = 0;
    for (const a of free) { const g = Math.min(0.999, k * a.g0 * Math.exp(-a.dNet * (1 / s - 1 / s0))); ll += a.outcome === 'goal' ? Math.log(g) : Math.log(1 - g); }
    if (ll > best.ll) best = { ll, k, s };
  }
  let bk = { ll: -Infinity, k: 1 };
  for (let k = 0.2; k <= 3; k += 0.01) {
    let ll = 0;
    for (const a of free) { const g = Math.min(0.999, k * a.g0); ll += a.outcome === 'goal' ? Math.log(g) : Math.log(1 - g); }
    if (ll > bk.ll) bk = { ll, k };
  }
  console.log(`goal chance refit, V.goal alone: x ${bk.k.toFixed(2)} (${(TUNING.value.goal * bk.k).toFixed(4)})`);
  console.log(`goal chance refit: V.goal x ${best.k.toFixed(2)} (${(TUNING.value.goal * best.k).toFixed(4)}), shotDistanceScale ${best.s} (was ${s0}); n ${free.length}`);
  const bands = [[0, 5], [5, 8], [8, 11], [11, 16], [16, 30]] as const;
  for (const [lo, hi] of bands) {
    const b = free.filter((a) => a.dNet >= lo && a.dNet < hi), n = b.length || 1;
    const v = b.reduce((t, a) => t + best.k * a.g0 * Math.exp(-a.dNet * (1 / best.s - 1 / s0)), 0) / n;
    console.log(`  ${lo}-${hi} m: n ${b.length}, measured ${(b.filter((a) => a.outcome === 'goal').length / n).toFixed(3)}, valued now ${(b.reduce((t, a) => t + a.g0, 0) / n).toFixed(3)}, refit ${v.toFixed(3)}`);
  }
}
}

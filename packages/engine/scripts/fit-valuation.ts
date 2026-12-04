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
import { afterShares, attemptsOf, badgeLifts, contactKeepsOf, distanceFit, lowHighPassesOf, trafficLift, type Attempt, type ContactKeep } from '../test/valuation-fit';

type Part = { as: Attempt[]; keeps: ContactKeep[]; lh: { valued: number; completed: boolean }[] };

const args = process.argv.slice(2);
if (args[0] === '--worker') {
  // (Exit only once the pipe has taken it all: a large write is flushed asynchronously.)
  const seeds = args[1]!.split(',').map(Number);
  const part: Part = { as: seeds.flatMap((s) => attemptsOf(gameSetup(s))), keeps: seeds.flatMap((s) => contactKeepsOf(gameSetup(s))), lh: seeds.flatMap((s) => lowHighPassesOf(gameSetup(s))) };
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
const lh = parts.flatMap((p) => p.lh), ln = lh.length || 1;
console.log(`low-to-high pass: n ${lh.length}, valued ${(lh.reduce((t, x) => t + x.valued, 0) / ln).toFixed(3)}, completed ${(lh.filter((x) => x.completed).length / ln).toFixed(3)}`);
}

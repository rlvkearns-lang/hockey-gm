/**
 * Task 13b: the valuation's measured numbers read again from play (test/valuation-fit.ts): the traffic lift
 * (TUNING.value.traffic), what follows a shot (TUNING.value.after), the shot badges (TUNING.badges.value) and the goal
 * chance by distance; and (Task 10) the carrier's keep through contact by valued band, and the pressured low-to-high
 * point pass's valued completion, each beside what play realized; (Task 10 fix round 2) the chance a predicted contact
 * lands (TUNING.options.contact.lands) refitted by likelihood. Runs gameSetup(seed) for the seeds given, in four processes.
 * Usage: npx tsx scripts/fit-valuation.ts [1-32] [--contact: the contact readings only]
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gameSetup } from '../test/helpers';
import { TUNING } from '../src/tuning';
import { afterShares, attemptsOf, badgeLifts, screenTipCohorts, contactReadsOf, distanceFit, fitGoalScale, GOAL_FIT_FLOOR, passesOf, trafficLift, type Attempt, type CarryRead, type ContactKeep, type LandRead, type PassRead } from '../test/valuation-fit';

type Part = { as: Attempt[]; keeps: ContactKeep[]; lands: LandRead[]; carries: CarryRead[]; ps: PassRead[] };

const args = process.argv.slice(2);
if (args[0] === '--worker') {
  // (Exit only once the pipe has taken it all: a large write is flushed asynchronously.)
  const seeds = args[1]!.split(',').map(Number), all = args[2] !== '--contact';
  const reads = seeds.map((s) => contactReadsOf(gameSetup(s)));
  const part: Part = {
    as: all ? seeds.flatMap((s) => attemptsOf(gameSetup(s))) : [], keeps: reads.flatMap((r) => r.keeps), lands: reads.flatMap((r) => r.lands), carries: reads.flatMap((r) => r.carries),
    ps: all ? seeds.flatMap((s) => passesOf(gameSetup(s))) : [],
  };
  process.stdout.write(JSON.stringify(part), () => process.exit(0));
} else {
const contactOnly = args.includes('--contact');
const [a, b] = (args.find((x) => !x.startsWith('--')) ?? '1-32').split('-').map(Number);
const seeds = Array.from({ length: b! - a! + 1 }, (_, i) => a! + i);
const groups: number[][] = [[], [], [], []];
seeds.forEach((s, i) => groups[i % 4]!.push(s));
const self = fileURLToPath(import.meta.url);
const parts = await Promise.all(groups.filter((g) => g.length).map((g) => new Promise<Part>((res, rej) => {
  const p = spawn('npx', ['tsx', self, '--worker', g.join(','), ...(contactOnly ? ['--contact'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', (code) => (code === 0 ? res(JSON.parse(out)) : rej(new Error(`worker ${code}`))));
})));
const as = parts.flatMap((p) => p.as);
console.log(`${seeds.length} games, ${as.length} attempts`);
if (!contactOnly) {
  console.log('traffic lift', JSON.stringify(trafficLift(as)));
  console.log('after', JSON.stringify(afterShares(as)));
  console.log('badges', JSON.stringify(badgeLifts(as)));
  console.log('screener tip chance', JSON.stringify(screenTipCohorts(as)));
  console.log('distance', JSON.stringify(distanceFit(as)));
}
// Task 10 fix round 2: TUNING.options.contact.lands, the chance a predicted contact happens (logit = free or coming +
// perSecond * t), refitted by likelihood (Newton's method) on every carry and protect decision with a predicted contact.
{
  const ls = parts.flatMap((p) => p.lands), L = TUNING.options.contact.lands;
  let w = [0, 0, 0];
  const x = (r: LandRead): number[] => [r.coming ? 0 : 1, r.coming ? 1 : 0, r.t];
  for (let it = 0; it < 50; it++) {
    const g = [0, 0, 0], H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const r of ls) {
      const xi = x(r), p = 1 / (1 + Math.exp(-(w[0]! * xi[0]! + w[1]! * xi[1]! + w[2]! * xi[2]!))), y = r.happened ? 1 : 0;
      for (let i = 0; i < 3; i++) { g[i]! += (y - p) * xi[i]!; for (let j = 0; j < 3; j++) H[i]![j]! += p * (1 - p) * xi[i]! * xi[j]!; }
    }
    // Solve H d = g (3 x 3, Cramer's rule).
    const det = (m: number[][]): number => m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
    const D = det(H), d = [0, 1, 2].map((k) => det(H.map((row, i) => row.map((v, j) => (j === k ? g[i]! : v)))) / D);
    w = w.map((v, i) => v + d[i]!);
    if (Math.max(...d.map(Math.abs)) < 1e-9) break;
  }
  console.log(`contact lands refit: free ${w[0]!.toFixed(3)}, coming ${w[1]!.toFixed(3)}, perSecond ${w[2]!.toFixed(3)} (now ${L.free}, ${L.coming}, ${L.perSecond}); n ${ls.length} (coming ${ls.filter((r) => r.coming).length})`);
  const fitted = (r: LandRead): number => 1 / (1 + Math.exp(-((r.coming ? w[1]! : w[0]!) + w[2]! * r.t)));
  for (const [name, f] of [['coming', (r: LandRead) => r.coming], ['free', (r: LandRead) => !r.coming]] as const) {
    for (const [lo, hi] of [[0, 0.15], [0.15, 0.3], [0.3, 0.6], [0.6, 1.01]] as const) {
      const b = ls.filter((r) => f(r) && r.t >= lo && r.t < hi), n = b.length || 1;
      console.log(`  ${name} t ${lo}-${hi} s: n ${b.length}, happened ${(b.filter((r) => r.happened).length / n).toFixed(3)}, valued now ${(b.reduce((s, r) => s + r.lands, 0) / n).toFixed(3)}, refit ${(b.reduce((s, r) => s + fitted(r), 0) / n).toFixed(3)}`);
    }
  }
  // Fix round 3: TUNING.options.contact.closing, the actual over the predicted closing speed of predicted contacts that
  // landed (the ratio of the means, so the scaled mean matches), coming and free, and both together.
  const C = TUNING.options.contact.closing;
  for (const [name, f] of [['coming', (r: LandRead) => r.coming], ['free', (r: LandRead) => !r.coming], ['all', () => true]] as const) {
    const b = ls.filter((r) => f(r) && r.actual !== null && r.closing > 0), n = b.length || 1;
    const pred = b.reduce((s, r) => s + r.closing, 0) / n, act = b.reduce((s, r) => s + r.actual!, 0) / n;
    const scaled = b.reduce((s, r) => s + r.closing * C, 0) / n;
    const ratios = b.map((r) => r.actual! / r.closing).sort((x, y) => x - y);
    console.log(`contact closing ${name}: n ${b.length}, predicted ${pred.toFixed(2)} m/s, scaled now ${scaled.toFixed(2)}, actual ${act.toFixed(2)}; refit ${(act / pred).toFixed(3)} (median ratio ${(ratios[Math.floor(ratios.length / 2)] ?? 0).toFixed(3)}; now ${C})`);
  }
  for (const [lo, hi] of [[0, 0.5], [0.5, 0.8], [0.8, 1.01]] as const) {
    const b = ls.filter((r) => r.lands >= lo && r.lands < hi), n = b.length || 1;
    console.log(`  lands valued ${lo}-${hi}: n ${b.length}, valued ${(b.reduce((s, r) => s + r.lands, 0) / n).toFixed(3)}, happened ${(b.filter((r) => r.happened).length / n).toFixed(3)}`);
  }
}
// Task 10 review fix round 1 (Important 1): the carry, hold and wrap pressure terms (TUNING.options.carry.pressure /
// pressureOut, hold.pressure, wrap.pressure), which stood in for losing the puck to a checker before keepThrough
// modelled it, refitted by likelihood against "the other side had it within 2 s" (Task 8b's definition), with
// keepThrough in place. Each case's chance is read back without its term (cases at a 0.03 / 0.97 clamp left out), the
// term put back at a coefficient c, and c fitted over a grid from 0; valued and realized printed by pressure for each.
{
  const cs = parts.flatMap((p) => p.carries), O = TUNING.options;
  const clampC = (x: number): number => (x < 0.03 ? 0.03 : x > 0.97 ? 0.97 : x);
  type Fit = { name: string; rows: CarryRead[]; now: number; per: (r: CarryRead) => number };
  const fits: Fit[] = [
    // (carry.pressure, pressureOut and pressurePerPoint were refitted away in the review fix round: read at 0.)
    { name: 'carry pressure term (in the zone)', rows: cs.filter((r) => r.kind === 'carry' && !r.outside), now: 0, per: () => 0 },
    { name: 'carry pressure term (outside it)', rows: cs.filter((r) => r.kind === 'carry' && r.outside), now: 0, per: () => 0 },
    { name: 'hold.pressure', rows: cs.filter((r) => r.kind === 'hold'), now: O.hold.pressure, per: () => 0 },
    { name: 'wrap pressure term (refitted away)', rows: cs.filter((r) => r.kind === 'wrap'), now: 0, per: () => 0 },
  ];
  for (const f of fits) {
    // The flat part without the term, read back from the chance (unclamped cases only).
    const rows = f.rows.filter((r) => r.chance > 0.0301 && r.chance < 0.9699 && r.keep > 0 && r.chance / r.keep > 0.0301 && r.chance / r.keep < 0.9699)
      .map((r) => ({ r, x0: r.chance / r.keep + r.pressure * (f.now - f.per(r)) }));
    const valuedAt = (c: number, a: { r: CarryRead; x0: number }): number => clampC(clampC(a.x0 - a.r.pressure * (c - f.per(a.r))) * a.r.keep);
    const ll = (c: number): number => rows.reduce((t, a) => { const v = Math.min(0.999, valuedAt(c, a)); return t + (a.r.lost ? Math.log(1 - v) : Math.log(v)); }, 0);
    let best = { c: 0, ll: -Infinity };
    for (let c = 0; c <= 0.6 + 1e-9; c += 0.005) { const l = ll(c); if (l > best.ll) best = { c, ll: l }; }
    // With no term at all (nor its per-point part).
    const llNone = rows.reduce((t, a) => { const v = Math.min(0.999, clampC(clampC(a.x0) * a.r.keep)); return t + (a.r.lost ? Math.log(1 - v) : Math.log(v)); }, 0);
    // The same term as one flat coefficient q (no per-point part), over a grid that may go below 0.
    const valuedQ = (q: number, a: { r: CarryRead; x0: number }): number => clampC(clampC(a.x0 - a.r.pressure * q) * a.r.keep);
    let bq = { q: 0, ll: -Infinity };
    for (let q = -0.3; q <= 0.6 + 1e-9; q += 0.005) { const l = rows.reduce((t, a) => { const v = Math.min(0.999, valuedQ(q, a)); return t + (a.r.lost ? Math.log(1 - v) : Math.log(v)); }, 0); if (l > bq.ll) bq = { q, ll: l }; }
    console.log(`${f.name}: as one flat coefficient q (no per-point part): refit ${bq.q.toFixed(3)} (log-likelihood ${bq.ll.toFixed(1)})`);
    console.log(`${f.name}: now ${f.now}, refit ${best.c.toFixed(3)} (log-likelihood ${best.ll.toFixed(1)}; with no term ${llNone.toFixed(1)}; at now ${ll(f.now).toFixed(1)}); n ${f.rows.length}, ${rows.length} unclamped`);
    for (const [lo, hi] of [[0, 1e-9], [1e-9, 0.5], [0.5, 1.01]] as const) {
      const b = f.rows.filter((r) => r.pressure >= lo && r.pressure < hi), n = b.length || 1;
      const ba = rows.filter((a) => a.r.pressure >= lo && a.r.pressure < hi), na = ba.length || 1;
      console.log(`  pressure ${lo === 0 && hi < 1e-8 ? '0' : `${lo.toFixed(1)}-${hi.toFixed(1)}`}: n ${b.length}, valued ${(b.reduce((t, r) => t + r.chance, 0) / n).toFixed(3)}, keepThrough ${(b.reduce((t, r) => t + r.keep, 0) / n).toFixed(3)}, kept 2 s ${(1 - b.filter((r) => r.lost).length / n).toFixed(3)}, kept 0.6 s ${(1 - b.filter((r) => r.lost06).length / n).toFixed(3)}; refit valued ${(ba.reduce((t, a) => t + valuedAt(best.c, a), 0) / na).toFixed(3)} (unclamped ${ba.length})`);
    }
  }
}
const ks = parts.flatMap((p) => p.keeps).filter((k) => !k.released);
for (const [lo, hi] of [[0, 0.5], [0.5, 0.8], [0.8, 1.01]] as const) {
  const b = ks.filter((k) => k.valued >= lo && k.valued < hi), n = b.length || 1;
  const valued = b.reduce((t, k) => t + k.valued, 0) / n, kept = b.filter((k) => k.kept).length / n;
  console.log(`contact keep ${lo}-${hi}: n ${b.length}, valued ${valued.toFixed(3)}, kept ${kept.toFixed(3)} (se ${Math.sqrt((kept * (1 - kept)) / n).toFixed(3)})`);
}
if (!contactOnly) {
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
  // (Task 13 fix round, defect B: each chance is held above GOAL_FIT_FLOOR (test/valuation-fit.ts fitGoalScale).)
  const G_FLOOR = GOAL_FIT_FLOOR;
  console.log(`goal chance refit: ${free.filter((a) => a.outcome === 'goal' && a.g0 <= 0).length} free-shot goals valued 0`);
  let best = { ll: -Infinity, k: 1, s: s0 };
  for (let s = 4; s <= 80; s += 0.5) for (let k = 0.2; k <= 3; k += 0.01) {
    let ll = 0;
    for (const a of free) { const g = Math.min(0.999, Math.max(G_FLOOR, k * a.g0 * Math.exp(-a.dNet * (1 / s - 1 / s0)))); ll += a.outcome === 'goal' ? Math.log(g) : Math.log(1 - g); }
    if (ll > best.ll) best = { ll, k, s };
  }
  const bk = { k: fitGoalScale(free) };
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
}

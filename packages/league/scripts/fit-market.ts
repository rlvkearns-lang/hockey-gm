/**
 * Fits the value model to the real contracts in packages/data/league.json (reads only that file) and prints the tables
 * to paste into TUNING.market (`curve`, `age`, `rfa`). Usage: npm run market:fit
 * The knots set by hand (F and D from 93 up, G from 86 up) are printed from TUNING as they are, marked "set by hand": a re-fit does not overwrite them.
 *
 * curve: per position group, [overall, share of the upper limit] knots through the medians of the nearest men aged 25 to 31
 *   whose contract ends UFA, made not to fall as overall rises (pool adjacent violators).
 * age: [age, factor] knots, the median of real share / curve share by age (three-year window), smoothed, 1.0 at 27.
 * rfa: a factor by overall on the position curve, set by hand (TUNING.market.rfa); this script prints the measured medians as a check
 *   (men aged 22 to 25 past an entry deal: real share above 0.97% of the limit).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TUNING } from '../src/tuning';
import type { LeagueFile } from '../src/types';

const file = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/league.json'), 'utf8')) as LeagueFile;
const upper = file.capLimits.upper;
const men = file.clubs.flatMap((c) => c.players).map((p) => ({ g: p.position === 'G' ? 'G' : p.position === 'LD' || p.position === 'RD' ? 'D' : 'F', age: p.age, o: p.overall, share: p.contract!.capHit / upper, expiry: p.contract!.expiry }));

const KNOTS: Record<string, number[]> = { F: [71, 73, 74, 75, 76, 77, 79, 81, 83, 85, 88, 91, 95], D: [69, 72, 74, 75, 76, 77, 78, 81, 84, 87, 90, 95], G: [70, 74, 78, 82, 86, 90] };
const NEAR = { F: 10, D: 8, G: 8 } as const;
const MIN_SHARE = 0.0085;

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n === 0 ? NaN : n % 2 ? s[n >> 1]! : (s[n / 2 - 1]! + s[n / 2]!) / 2; };
const read = (k: [number, number][], x: number) => {
  if (x <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) if (x <= k[i]![0]) { const [x0, y0] = k[i - 1]!, [x1, y1] = k[i]!; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return k[k.length - 1]![1];
};
/** Non-decreasing least squares (pool adjacent violators). */
function pav(y: number[]): number[] {
  const blocks: { v: number; n: number }[] = [];
  for (const v of y) { blocks.push({ v, n: 1 }); while (blocks.length > 1 && blocks[blocks.length - 2]!.v > blocks[blocks.length - 1]!.v) { const b = blocks.pop()!, a = blocks.pop()!; blocks.push({ v: (a.v * a.n + b.v * b.n) / (a.n + b.n), n: a.n + b.n }); } }
  return blocks.flatMap((b) => new Array<number>(b.n).fill(b.v));
}
function fit(pool: typeof men, knots: number[], near: number): [number, number][] {
  const meds = knots.map((k) => median([...pool].sort((a, b) => Math.abs(a.o - k) - Math.abs(b.o - k)).slice(0, near).map((m) => m.share)));
  const mono = pav(meds);
  return knots.map((k, i) => [k, Math.max(MIN_SHARE, mono[i]!)] as [number, number]);
}
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

const prime = men.filter((m) => m.age >= 25 && m.age <= 31 && m.expiry === 'UFA');
const curve = Object.fromEntries((['F', 'D', 'G'] as const).map((g) => [g, fit(prime.filter((m) => m.g === g), KNOTS[g]!, NEAR[g])]));

// Age factor: median of real / curve, three-year window, then a gentle smoothing, scaled to 1.0 at 27.
const ratio = (m: (typeof men)[number]) => m.share / read(curve[m.g]!, m.o);
const raw: Record<number, number> = {};
for (let a = 25; a <= 40; a++) {
  const w = men.filter((m) => Math.abs(m.age - a) <= 1 && m.expiry === 'UFA');
  raw[a] = w.length >= 6 ? median(w.map(ratio)) : NaN;
}
const ages = Object.keys(raw).map(Number);
const filled = ages.map((a) => { if (!Number.isNaN(raw[a]!)) return raw[a]!; const near = ages.filter((b) => !Number.isNaN(raw[b]!)).sort((x, y) => Math.abs(x - a) - Math.abs(y - a))[0]!; return raw[near]!; });
const smooth = filled.map((_, i) => { const lo = Math.max(0, i - 1), hi = Math.min(filled.length - 1, i + 1); const w = filled.slice(lo, hi + 1); return w.reduce((s, x) => s + x, 0) / w.length; });
const at27 = smooth[ages.indexOf(27)]!;
// Men of 26 or younger are not fitted (only young stars hold UFA deals): factor 1.0 up to 26.
const age: [number, number][] = [[26, 1], ...ages.filter((a) => a >= 27).map((a) => [a, smooth[ages.indexOf(a)]! / at27] as [number, number])];

// The age factor is 1.0 at 27 and not 1 across 25 to 31, so scale the curves until the prime men's median ratio is 1.
const ageAt = (a: number) => read(age, a);
const scale = median(prime.map((m) => m.share / (read(curve[m.g]!, m.o) * ageAt(m.age))));
for (const g of Object.keys(curve)) curve[g] = curve[g]!.map(([x, y]) => [x, Math.max(MIN_SHARE, y * scale)] as [number, number]);
console.log(`// curve scale after the age factor: ${scale.toFixed(4)}`);

// Knots set by hand (the fit has too few men up there, and highly rated backups pull the goalies' medians down): from this overall up, the curve in TUNING is kept.
const BY_HAND: Record<string, number> = { F: 93, D: 93, G: 86 };
for (const g of Object.keys(curve)) curve[g] = [...curve[g]!.filter(([x]) => x < BY_HAND[g]!), ...(TUNING.market.curve[g as 'F' | 'D' | 'G'] as unknown as [number, number][]).filter(([x]) => x >= BY_HAND[g]!)];

const lit = (k: [number, number][]) => `[${k.map(([x, y]) => `[${Number.isInteger(x) ? x : r4(x)}, ${r4(y)}]`).join(', ')}]`;
console.log(`// men: ${men.length}; prime (25-31 UFA): F ${prime.filter((m) => m.g === 'F').length}, D ${prime.filter((m) => m.g === 'D').length}, G ${prime.filter((m) => m.g === 'G').length}`);
console.log('curve: {');
for (const g of ['F', 'D', 'G']) console.log(`  ${g}: ${lit(curve[g]!)},  // fitted below ${BY_HAND[g]}; set by hand from ${BY_HAND[g]} up (the curve in TUNING is kept)`);
console.log('},');
console.log(`age: ${lit(age)},`);
console.log(`rfa: ${lit(TUNING.market.rfa as unknown as [number, number][])},  // set by hand (TUNING.market.rfa); check below`);
console.log('// real / curve median, men aged 22-25 with share > 0.0097:');
for (const [lo, hi] of [[76, 80], [80, 84], [84, 88], [88, 100]] as const) {
  const w = men.filter((m) => m.age >= 22 && m.age <= 25 && m.share > 0.0097 && m.o >= lo && m.o < hi);
  console.log(`//   ${lo}-${hi === 100 ? '+' : hi}: ${w.length} men, ${median(w.map(ratio)).toFixed(2)}`);
}
console.log('\n// age   raw ratio  factor  (men in window)');
for (let i = 0; i < ages.length; i++) console.log(`// ${ages[i]}  ${raw[ages[i]!]!.toFixed(3)}  ${ageAt(ages[i]!).toFixed(3)}`);

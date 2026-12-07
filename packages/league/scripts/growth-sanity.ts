import { readFileSync } from 'node:fs';
import type { LeagueFile } from '../src/types';
import { growthStep, makeDev, rerate } from '../src/growth';
const all = (JSON.parse(readFileSync(new URL('../../data/league.json', import.meta.url), 'utf8')) as LeagueFile).clubs.flatMap((c) => c.players);
const bands: [string, number, number][] = [['19-22', 19, 22], ['23-26', 23, 26], ['27-30', 27, 30], ['31-34', 31, 34], ['35+', 35, 99]];
for (const pos of ['skaters', 'goalies']) {
  for (const [name, lo, hi] of bands) {
    const ps = all.filter((p) => (pos === 'goalies') === (p.position === 'G') && p.age >= lo && p.age <= hi);
    const ch = ps.map((p) => { const d = makeDev(p, 7); let q = p; [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.52].forEach((s, i) => { q = rerate(growthStep(q, d, s, 1, 7, `y${i}`), d); }); return q.overall - p.overall; });
    console.log(pos, name, ps.length, (ch.reduce((a, b) => a + b, 0) / Math.max(1, ch.length)).toFixed(2));
  }
}

/**
 * Plays one real season with the stats sim and prints a sanity read: timings, the save's size (peak over the season and
 * at the end), each division's leader, the scoring and goalie leaders, the playoff series and the champion.
 * Usage: npm -w packages/league run season -- [seed] [userClub]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { simulateQuick } from '@hockey/sim';
import { goalieTotals, newLeague, saveToJson, simUntil, skaterTotals, standings, type LeagueFile } from '../src/index';

const seed = Number(process.argv[2] ?? 2026);
const user = process.argv[3] ?? 'TOR';
const file = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../data/league.json'), 'utf8')) as LeagueFile;

let st = newLeague(file, user, seed);
let t0 = performance.now();
const once = simUntil(st, simulateQuick, 'seasonEnd');
const regularSecs = (performance.now() - t0) / 1000;
t0 = performance.now();
const done = simUntil(once, simulateQuick, 'end');
const playoffSecs = (performance.now() - t0) / 1000;

// Peak save size, sampled after every week.
let peak = 0, peakDay = 0;
while (st.phase !== 'done') {
  st = simUntil(st, simulateQuick, 'week');
  const n = saveToJson(st).length;
  if (n > peak) { peak = n; peakDay = st.day; }
}
const mb = (n: number) => (n / 1e6).toFixed(2);
const fmt = (x: number, d = 3) => x.toFixed(d).replace(/^0/, '');
console.log(`seed ${seed}, user ${user}`);
console.log(`regular season (1,344 games): ${regularSecs.toFixed(2)} s; playoffs: ${playoffSecs.toFixed(2)} s; total ${(regularSecs + playoffSecs).toFixed(2)} s`);
console.log(`save: ${mb(saveToJson(once).length)} MB at the regular season's end, ${mb(saveToJson(done).length)} MB at the end, peak ${mb(peak)} MB (day ${peakDay}); same as straight through: ${saveToJson(st) === saveToJson(done)}`);

const rows = standings(once);
console.log('\nDivision leaders (and the last club in each division):');
for (const div of [...new Set(rows.map((r) => r.division))].sort()) {
  const d = rows.filter((r) => r.division === div);
  const line = (r: (typeof rows)[number]) => `${r.club} ${r.w}-${r.l}-${r.otl} ${r.pts} pts (${fmt(r.pointsPct)}) GF ${r.gf} GA ${r.ga}`;
  console.log(`  ${div.padEnd(13)} ${line(d[0]!)}   | last: ${line(d[d.length - 1]!)}`);
}
const gpg = rows.reduce((n, r) => n + r.gf, 0) / (rows.reduce((n, r) => n + r.gp, 0) / 2);
console.log(`  goals a game (both clubs, shootout winners included): ${gpg.toFixed(2)}; points % range ${fmt(rows[rows.length - 1]!.pointsPct)}-${fmt(rows[0]!.pointsPct)}`);

console.log('\nScoring leaders (regular season):');
for (const s of skaterTotals(once).slice(0, 10)) console.log(`  ${s.name.padEnd(22)} ${s.club} ${s.position.padEnd(2)} GP ${s.gp} G ${s.g} A ${s.a} P ${s.p} +/- ${s.plusMinus} PPP ${s.ppp} S ${s.shots} (${(100 * s.shootingPct).toFixed(1)}%) TOI ${(s.toiPerGame / 60).toFixed(1)}`);
const goalsLeaders = [...skaterTotals(once)].sort((a, b) => b.g - a.g).slice(0, 3).map((s) => `${s.name} ${s.g}`);
console.log(`  goals: ${goalsLeaders.join(', ')}`);
console.log('Goalies (by wins):');
for (const g of goalieTotals(once).slice(0, 5)) console.log(`  ${g.name.padEnd(22)} ${g.club} GP ${g.gp} W ${g.w} L ${g.l} OTL ${g.otl} SV% ${fmt(g.savePct)} GAA ${g.gaa.toFixed(2)} SO ${g.shutouts}`);
const starts = goalieTotals(once).filter((g) => g.gs > 0).map((g) => g.gs).sort((a, b) => b - a);
console.log(`  most starts ${starts[0]}, 32nd most ${starts[31]}, 33rd ${starts[32]}`);

console.log('\nPlayoffs:');
for (const s of done.playoffs!.series) console.log(`  R${s.round} ${s.conference ?? ''} ${s.highSeed} ${s.high} v ${s.lowSeed} ${s.low}: ${s.winner} in ${s.winsHigh + s.winsLow} (${s.winsHigh}-${s.winsLow})`);
console.log(`Champion: ${done.playoffs!.champion}`);
console.log(`News items: ${done.news.length}; latest: ${done.news.slice(0, 3).map((n) => n.text).join(' | ')}`);

// The NHL's tracking numbers (EDGE) for every rostered skater of a snapshot, two seasons: top skating speed, speed
// bursts, top and average shot speed. Compact rows only (no payloads, no logo links).
//
//   node scripts/fetch-nhl-edge.mjs <snapshot-dir> [seasons=20252026,20262027]
//
// Writes <snapshot-dir>/edge-skaters.json: { fetched, rows: { playerId, season, speedMax, bursts22, bursts20To22,
// bursts18To20, topShotSpeed, avgShotSpeed, shots80Plus }[] } (mph; a missing number is null; a player the service has
// no tracking for has no row). Four requests at a time, a generic client name, no personal details.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';

const dir = process.argv[2];
const seasons = (process.argv[3] ?? '20252026,20262027').split(',');
if (!dir) throw new Error('usage: fetch-nhl-edge.mjs <snapshot-dir> [seasons]');
const UA = 'hockey-sim-reference';
const WEB = 'https://api-web.nhle.com/v1/edge';
const get = (url) => new Promise((resolve) => {
  execFile('curl', ['-sL', '-m', '60', '-A', UA, '-w', '\n%{http_code}', url], { maxBuffer: 1 << 26 }, (err, out) => {
    if (err) { resolve({ status: 0, body: null }); return; }
    const i = out.lastIndexOf('\n');
    const status = Number(out.slice(i + 1));
    let body = null;
    try { body = status === 200 ? JSON.parse(out.slice(0, i)) : null; } catch { body = null; }
    resolve({ status, body });
  });
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ids = [];
for (const f of readdirSync(dir).filter((f) => /^roster-[A-Z]{3}\.json$/.test(f)).sort()) {
  const r = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  for (const p of [...r.forwards, ...r.defensemen]) ids.push(p.id);
}
ids.sort((a, b) => a - b);
const jobs = [];
for (const id of ids) for (const s of seasons) jobs.push([id, s]);

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const rows = [];
let failed = 0, done = 0;
async function one([id, season]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [sk, sh] = await Promise.all([get(`${WEB}/skater-skating-speed-detail/${id}/${season}/2`), get(`${WEB}/skater-shot-speed-detail/${id}/${season}/2`)]);
    if ((sk.status === 200 || sk.status === 404) && (sh.status === 200 || sh.status === 404)) {
      const s = sk.body?.skatingSpeedDetails, t = sh.body?.shotSpeedDetails;
      const row = {
        playerId: id, season: Number(season),
        speedMax: num(s?.maxSkatingSpeed?.imperial), bursts22: num(s?.burstsOver22?.value), bursts20To22: num(s?.bursts20To22?.value), bursts18To20: num(s?.bursts18To20?.value),
        topShotSpeed: num(t?.topShotSpeed?.imperial), avgShotSpeed: num(t?.avgShotSpeed?.imperial),
        shots80Plus: t ? (num(t.shotAttemptsOver100?.value) ?? 0) + (num(t.shotAttempts90To100?.value) ?? 0) + (num(t.shotAttempts80To90?.value) ?? 0) : null,
      };
      if (row.speedMax !== null || row.topShotSpeed !== null) rows.push(row);
      return;
    }
    await sleep(2000);
  }
  failed++;
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length > 0) { const j = queue.shift(); await one(j); done++; if (done % 200 === 0) console.log(`${done}/${jobs.length}`); await sleep(100); }
}));
rows.sort((a, b) => a.playerId - b.playerId || a.season - b.season);
const keys = new Set(rows.map((r) => `${r.playerId}|${r.season}`));
if (keys.size !== rows.length) throw new Error('duplicate rows');
if (failed > 0) throw new Error(`${failed} requests failed after retries`);
writeFileSync(join(dir, 'edge-skaters.json'), JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), seasons: seasons.map(Number), rows }));
console.log(`${ids.length} skaters, ${jobs.length} player-seasons, ${rows.length} rows with tracking`);

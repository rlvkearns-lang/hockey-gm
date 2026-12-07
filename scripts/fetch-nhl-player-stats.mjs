// The paged player stat reports of one season, re-read with a stable sort so no row is lost or doubled (the snapshot's
// first read paged without a sort: the service's order is unstable, pages overlapped and rows went missing).
//
//   node scripts/fetch-nhl-player-stats.mjs <out-dir> <seasonId> [lastGameDate] [onlyReport]
//
// With `lastGameDate` (YYYY-MM-DD) only games up to that day count (so a re-read matches the day the snapshot was taken).
// With `onlyReport` (e.g. shootout) only that skater report is read (and the goalie reports are skipped).
// Every request sorts by player and team; the rows must be unique and as many as the service's `total`. Requests send a
// generic client name only.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [out, season, lastDayArg, only] = process.argv.slice(2);
const lastDay = lastDayArg === '' || lastDayArg === '-' ? undefined : lastDayArg;
if (!out || !season) throw new Error('usage: fetch-nhl-player-stats.mjs <out-dir> <seasonId> [lastGameDate]');
mkdirSync(out, { recursive: true });
const UA = 'hockey-sim-reference';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));
const STATS = 'https://api.nhle.com/stats/rest/en';
const current = lastDay !== undefined;

const SKATER = current
  ? ['summary', 'realtime', 'bios', 'faceoffpercentages', 'timeonice', 'penalties', 'puckPossessions', 'shottype', 'scoringpergame', 'shootout']
  : ['summary', 'realtime', 'timeonice', 'faceoffpercentages', 'penalties', 'shottype', 'scoringpergame', 'shootout'];
const GOALIE = current ? ['summary', 'bios', 'advanced'] : ['summary'];

async function report(kind, name) {
  // A bios row is one a player (no team column); every other row is one a player and his clubs.
  const keys = name === 'bios' ? ['playerId'] : ['playerId', 'teamAbbrevs'];
  const sort = encodeURIComponent(JSON.stringify(keys.map((property) => ({ property, direction: 'ASC' }))));
  let cond = `seasonId=${season} and gameTypeId=2`;
  // The bios reports take no game-date condition (a player's bio is not a sum over games).
  if (current && name !== 'bios') cond += ` and gameDate<="${lastDay} 23:59:59"`;
  const filter = `cayenneExp=${encodeURIComponent(cond)}`;
  const rows = [];
  let total = 0;
  for (let start = 0; ; start += 100) {
    const d = get(`${STATS}/${kind}/${name}?isAggregate=false&isGame=false&sort=${sort}&start=${start}&limit=100&${filter}`);
    total = d.total;
    rows.push(...d.data);
    if (rows.length >= d.total || d.data.length === 0) break;
    await sleep(300);
  }
  const ids = new Set(rows.map((r) => keys.map((k) => r[k]).join('|')));
  if (ids.size !== rows.length || rows.length !== total) throw new Error(`${kind}/${name}: ${rows.length} rows, ${ids.size} unique, total ${total}`);
  writeFileSync(`${out}/${kind}-${name}.json`, JSON.stringify(rows));
  console.log(`${kind}/${name}: ${rows.length} rows (unique, = total)`);
}

for (const n of SKATER) { if (only && n !== only) continue; await report('skater', n); await sleep(300); }
for (const n of GOALIE) { if (only) break; await report('goalie', n); await sleep(300); }

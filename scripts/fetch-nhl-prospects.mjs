// Every pick of the 1995 to 2026 NHL drafts, for the prospects file.
//
//   node scripts/fetch-nhl-prospects.mjs [out-dir=data/nhl/2026-12-05/prospects]
//
// records.nhl.com draft, cayenneExp=draftYear=YYYY, sorted by overallPickNumber. Each year must return as many rows as the
// service's `total` (the reply does not page), each overall number once. Years may hold forfeited picks or extra picks, so the
// count is reported, not forced. Only the fields used are kept. Requests send a generic client name only.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05/prospects');
mkdirSync(out, { recursive: true });
const UA = 'hockey-sim-reference';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));
const KEEP = ['draftYear', 'roundNumber', 'pickInRound', 'overallPickNumber', 'triCode', 'playerId', 'playerName', 'position', 'birthDate', 'birthPlace', 'countryCode', 'height', 'weight', 'shootsCatches', 'amateurClubName', 'amateurLeague'];
const log = [];
for (let year = 1995; year <= 2026; year++) {
  const d = get(`https://records.nhl.com/site/api/draft?cayenneExp=draftYear=${year}&sort=overallPickNumber`);
  const overall = d.data.map((r) => r.overallPickNumber);
  if (d.data.length !== d.total) throw new Error(`${year}: ${d.data.length} rows of ${d.total}`);
  if (new Set(overall).size !== overall.length) throw new Error(`${year}: an overall number repeats`);
  if (d.data.some((r) => r.draftYear !== year)) throw new Error(`${year}: a row of another year`);
  const rows = d.data.map((r) => Object.fromEntries(KEEP.map((k) => [k, r[k] ?? null])));
  writeFileSync(join(out, `draft-${year}.json`), JSON.stringify(rows));
  const missing = []; for (let i = 1; i <= Math.max(...overall); i++) if (!overall.includes(i)) missing.push(i);
  const line = `draft ${year}: ${rows.length} rows (= total, overall numbers unique, highest ${Math.max(...overall)}, missing ${missing.length ? missing.join(',') : 'none'}, no player id ${rows.filter((r) => !r.playerId).length})`;
  log.push(line); console.log(line);
  await sleep(300);
}
writeFileSync(join(out, 'fetch-log.txt'), log.join('\n') + '\n');

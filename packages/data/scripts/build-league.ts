/**
 * Builds packages/data/league.json from the real-league snapshot.
 *
 *   npm run data:build -- [dataDir=data/nhl/2026-12-05]
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFrom, shortfalls, unjoined } from '../src/build';
import { loadSnapshot } from '../src/load';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const dataDir = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05');
const snap = loadSnapshot(dataDir);
const league = buildFrom(snap);
const out = join(here, '..', 'league.json');
const text = JSON.stringify(league);
writeFileSync(out, text + '\n');
const players = league.clubs.reduce((a, c) => a + c.players.length, 0);
console.log(`league.json: ${league.clubs.length} clubs, ${players} players, ${league.schedule?.length ?? 0} games, ${(text.length / 1024 / 1024).toFixed(2)} MB`);
const short = shortfalls(league);
console.log(short.length === 0 ? 'every club has 12 forwards, 6 defencemen and 2 goalies' : `shortfalls:\n  ${short.join('\n  ')}`);
const un = unjoined(snap);
console.log(un.length === 0 ? 'every roster player joined to the contracts pages' : `not joined to the contracts pages:\n  ${un.join('\n  ')}`);

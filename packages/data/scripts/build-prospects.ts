/**
 * Builds packages/data/prospects.json from the kept draft records (data/nhl/2026-12-05/prospects) and the league file.
 *
 *   npm run data:prospects -- [dataDir=data/nhl/2026-12-05]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProspects } from '../src/prospects';
import type { LeagueFile } from '../src/build';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '../../..', process.argv[2] ?? 'data/nhl/2026-12-05');
const league: LeagueFile = JSON.parse(readFileSync(join(here, '..', 'league.json'), 'utf8'));
const file = buildProspects(dataDir, league);
const out = join(here, '..', 'prospects.json');
const text = JSON.stringify(file);
writeFileSync(out, text + '\n');
const years = new Map<number, number>();
for (const p of file.players) years.set(p.year, (years.get(p.year) ?? 0) + 1);
console.log(`${out}: ${file.players.length} players (${[...years].map(([y, n]) => `${y} ${n}`).join(', ')}), ${text.length + 1} bytes`);

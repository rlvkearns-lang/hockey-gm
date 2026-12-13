/**
 * Builds packages/data/picks.json (the owners of the 2027 to 2029 draft picks) from the cap pages (data/nhl/2026-12-05/cap), by the team names of league.json.
 *
 *   npm run data:picks -- [dataDir=data/nhl/2026-12-05]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPicks } from '../src/picks';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '../../..', process.argv[2] ?? 'data/nhl/2026-12-05');
const league = JSON.parse(readFileSync(join(here, '..', 'league.json'), 'utf8'));
const { stats, ...file } = buildPicks(dataDir, league);
const out = join(here, '..', 'picks.json');
const text = JSON.stringify(file);
writeFileSync(out, text + '\n');
const byYear = [2027, 2028, 2029].map((y) => `${y}: ${file.picks.filter((p) => p.year === y).length}`).join(', ');
console.log(`${out}: ${file.picks.length} traded picks of 672 (${byYear}); ${stats.held} picks listed as held, ${stats.fallback} placed by "Traded to" alone, ${stats.passedOn} traded on again; ${text.length} bytes`);

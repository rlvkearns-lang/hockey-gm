/**
 * Builds packages/data/careers.json from the kept history reports (data/nhl/2026-12-05/history).
 *
 *   npm run data:careers -- [dataDir=data/nhl/2026-12-05]
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCareers } from '../src/careers';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '../../..', process.argv[2] ?? 'data/nhl/2026-12-05');
const careers = buildCareers(dataDir);
const out = join(here, '..', 'careers.json');
const text = JSON.stringify(careers);
writeFileSync(out, text + '\n');
const books = Object.values(careers.players);
const lines = books.reduce((a, b) => a + b.r.length + b.p.length, 0);
const first = Math.min(...books.flatMap((b) => [...b.r, ...b.p].map((l) => l[0])));
console.log(`${out}: ${books.length} players, ${lines} lines, earliest season ${first}-${String(first + 1).slice(2)}, ${(text.length / 1024 / 1024).toFixed(2)} MB`);

/**
 * Builds packages/data/records.json from the kept records reports (data/nhl/2026-12-05/records).
 *
 *   npm run data:records -- [dataDir=data/nhl/2026-12-05]
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRecords } from '../src/records';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '../../..', process.argv[2] ?? 'data/nhl/2026-12-05');
const records = buildRecords(dataDir);
const out = join(here, '..', 'records.json');
const text = JSON.stringify(records);
writeFileSync(out, text + '\n');
console.log(`${out}: ${records.cups.length} cups, ${Object.values(records.awards).reduce((a, b) => a + b.length, 0)} award winners, ${records.presidents.length} presidents, ${text.length} bytes`);

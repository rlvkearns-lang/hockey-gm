/**
 * Builds packages/data/comps.json (past players for comps) from the kept reports (data/nhl/2026-12-05/past), the league file,
 * the careers file and the records file. Prints the pool's size, the share of each type and the file's size.
 *
 *   npm run data:comps -- [dataDir=data/nhl/2026-12-05]
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCompsDetail } from '../src/comps';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '../../..', process.argv[2] ?? 'data/nhl/2026-12-05');
const { file, rows } = buildCompsDetail(dataDir);
const out = join(here, '..', 'comps.json');
const text = JSON.stringify(file);
writeFileSync(out, text + '\n');
console.log(`${out}: ${file.players.length} players, ${text.length} bytes`);
for (const g of ['C', 'W', 'D', 'G']) {
  const list = rows.filter((r) => r.group === g);
  const share = new Map<string, number>();
  for (const r of list) share.set(String(r.type), (share.get(String(r.type)) ?? 0) + 1);
  console.log(`${g} (${list.length}): ` + [...share].sort((a, b) => b[1] - a[1]).map(([t, k]) => `${t} ${((100 * k) / list.length).toFixed(1)}%`).join(', '));
}

/**
 * Builds packages/data/league.json from the real-league snapshot.
 *
 *   npm run data:build -- [dataDir=data/nhl/2026-12-05]
 *
 * For an experiment only (the committed file is built at the sim's own scale): RATING_SCALE=<x> builds with the sim's
 * TUNING.ratingScale set to x for this run (the goalie mapping, the habits and the calibration all read it), and
 * OUT=<path> writes there instead of packages/data/league.json.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TUNING as SIM } from '@hockey/sim';
import { buildFrom, shortfalls, unjoined, withoutContract } from '../src/build';
import { loadSnapshot } from '../src/load';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const dataDir = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05');
if (process.env.RATING_SCALE !== undefined) (SIM as { ratingScale: number }).ratingScale = Number(process.env.RATING_SCALE);
const snap = loadSnapshot(dataDir);
const league = buildFrom(snap, (r) => {
  console.log(`calibration: ${r.moved} men moved, ${r.atReach} with accuracy at the reach; goals per attempt left over (log, sim/real): mean ${r.goalGap.mean.toFixed(3)}, mean abs ${r.goalGap.meanAbs.toFixed(3)}, largest ${r.goalGap.max.toFixed(3)}; league level of finishing ${r.level.toFixed(2)} points; common gaps (log) goals ${r.common.goals.toFixed(3)}, attempts ${r.common.attempts.toFixed(3)}, assists ${r.common.assists.toFixed(3)}`);
});
const out = process.env.OUT ?? join(here, '..', 'league.json');
const text = JSON.stringify(league);
writeFileSync(out, text + '\n');
const players = league.clubs.reduce((a, c) => a + c.players.length, 0);
console.log(`${out}: ratingScale ${SIM.ratingScale}, ${league.clubs.length} clubs, ${players} players, ${league.schedule?.length ?? 0} games, ${(text.length / 1024 / 1024).toFixed(2)} MB`);
const short = shortfalls(league);
console.log(short.length === 0 ? 'every club has 12 forwards, 6 defencemen and 2 goalies' : `shortfalls:\n  ${short.join('\n  ')}`);
const un = unjoined(snap);
console.log(un.length === 0 ? 'every roster player joined to the contracts pages' : `not joined to the contracts pages:\n  ${un.join('\n  ')}`);
const nc = withoutContract(league, snap);
console.log(`contracts: ${players - nc.length} of ${players} players (${(100 * (players - nc.length) / players).toFixed(1)}%)${nc.length > 0 ? `; none for:\n  ${nc.join('\n  ')}` : ''}`);

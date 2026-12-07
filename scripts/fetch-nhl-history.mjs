// Every NHL season (regular season and playoffs) of the league file's players, through 2025-26, from the stats reports.
//
//   node scripts/fetch-nhl-history.mjs [out-dir=data/nhl/2026-12-05/history]
//
// One row a player, season and team set (isAggregate=false, isGame=false). Requests ask for batches of the league's player
// ids, sort stably by player, season and team, page by 100, and each series must read unique rows as many as the service's
// `total`. Only the fields the careers lines need are kept, each row marked with its game type (2 regular, 3 playoffs).
// Requests send a generic client name only.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05/history');
mkdirSync(out, { recursive: true });
const UA = 'hockey-sim-reference';
const STATS = 'https://api.nhle.com/stats/rest/en';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));

const league = JSON.parse(readFileSync(join(root, 'packages/data/league.json'), 'utf8'));
const all = league.clubs.flatMap((c) => c.players);
const goalieIds = all.filter((p) => p.position === 'G').map((p) => p.nhlId).sort((a, b) => a - b);
const skaterIds = all.filter((p) => p.position !== 'G').map((p) => p.nhlId).sort((a, b) => a - b);

const SKATER = ['playerId', 'seasonId', 'teamAbbrevs', 'gamesPlayed', 'goals', 'assists', 'plusMinus', 'penaltyMinutes', 'shots', 'timeOnIcePerGame'];
const GOALIE = ['playerId', 'seasonId', 'teamAbbrevs', 'gamesPlayed', 'wins', 'losses', 'otLosses', 'ties', 'shotsAgainst', 'goalsAgainst', 'shutouts', 'timeOnIce'];
const sort = encodeURIComponent(JSON.stringify(['playerId', 'seasonId', 'teamAbbrevs'].map((property) => ({ property, direction: 'ASC' }))));
const log = [];

async function series(kind, fields, ids, gameType) {
  const rows = [];
  let requests = 0;
  for (let i = 0; i < ids.length; i += 40) {
    const batch = ids.slice(i, i + 40);
    const cond = encodeURIComponent(`gameTypeId=${gameType} and seasonId<=20252026 and playerId in (${batch.join(',')})`);
    const got = [];
    let total = 0;
    for (let start = 0; ; start += 100) {
      const d = get(`${STATS}/${kind}/summary?isAggregate=false&isGame=false&sort=${sort}&start=${start}&limit=100&cayenneExp=${cond}`);
      requests++;
      total = d.total;
      got.push(...d.data);
      if (got.length >= d.total || d.data.length === 0) break;
      await sleep(300);
    }
    const uniq = new Set(got.map((r) => `${r.playerId}|${r.seasonId}|${r.teamAbbrevs}`));
    if (uniq.size !== got.length || got.length !== total) throw new Error(`${kind} type ${gameType} batch ${i}: ${got.length} rows, ${uniq.size} unique, total ${total}`);
    for (const r of got) rows.push({ type: gameType, ...Object.fromEntries(fields.map((f) => [f, r[f] ?? null])) });
    await sleep(300);
  }
  log.push(`${kind} gameTypeId=${gameType}: ${ids.length} players, ${requests} requests, ${rows.length} rows (unique per batch, = total)`);
  console.log(log[log.length - 1]);
  return rows;
}

const skaters = [...(await series('skater', SKATER, skaterIds, 2)), ...(await series('skater', SKATER, skaterIds, 3))];
const goalies = [...(await series('goalie', GOALIE, goalieIds, 2)), ...(await series('goalie', GOALIE, goalieIds, 3))];
writeFileSync(join(out, 'skaters.json'), JSON.stringify(skaters));
writeFileSync(join(out, 'goalies.json'), JSON.stringify(goalies));
writeFileSync(join(out, 'fetch-log.txt'), log.join('\n') + '\n');

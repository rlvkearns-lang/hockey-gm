// Past NHL players for the game's comps (retired men, last season 1979-80 or later), from the NHL's public stats reports.
//
//   node scripts/fetch-nhl-past.mjs [out-dir=data/nhl/2026-12-05/past]
//
// Career lists (aggregate, regular season): every skater with 500+ games and every goalie with 300+. Then, for those not in the
// league file, every season from 1979-80 (one row a player and season), the bios of the men who have one (height, weight,
// position), and each team's season totals (goals, shots against) from 1979-80 for the league's scoring and save percentage.
// Every request sorts stably, pages by 100 and each series must read unique rows as many as the service's `total`; a pause
// between requests. Requests send a generic client name only.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05/past');
mkdirSync(out, { recursive: true });
const UA = 'hockey-sim-reference';
const STATS = 'https://api.nhle.com/stats/rest/en';
const SKATER_BAR = 500;
const GOALIE_BAR = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));
const sortOf = (...props) => encodeURIComponent(JSON.stringify(props.map((property) => ({ property, direction: 'ASC' }))));
const log = [];
const note = (s) => { log.push(s); console.log(s); };

const league = JSON.parse(readFileSync(join(root, 'packages/data/league.json'), 'utf8'));
const inLeague = new Set(league.clubs.flatMap((c) => c.players).map((p) => p.nhlId));

/** Every row of one report for a condition, sorted by `keys`, paged by 100; throws unless the rows are unique by `keys` and = total. */
async function series(label, report, params, cond, keys, fields) {
  const rows = [];
  let total = 0;
  let requests = 0;
  for (let start = 0; ; start += 100) {
    const d = get(`${STATS}/${report}?${params}&sort=${sortOf(...keys)}&start=${start}&limit=100&cayenneExp=${encodeURIComponent(cond)}`);
    requests++;
    total = d.total;
    rows.push(...d.data);
    if (rows.length >= d.total || d.data.length === 0) break;
    await sleep(250);
  }
  const uniq = new Set(rows.map((r) => keys.map((k) => r[k]).join('|')));
  if (uniq.size !== rows.length || rows.length !== total) throw new Error(`${label}: ${rows.length} rows, ${uniq.size} unique, total ${total}`);
  await sleep(250);
  return { rows: rows.map((r) => Object.fromEntries(fields.map((f) => [f, r[f] ?? null]))), requests, total };
}

/** `series` for ids in batches of 40. */
async function batched(label, report, params, base, ids, keys, fields) {
  const rows = [];
  let requests = 0;
  for (let i = 0; i < ids.length; i += 40) {
    const r = await series(`${label} batch ${i}`, report, params, `${base} and playerId in (${ids.slice(i, i + 40).join(',')})`, keys, fields);
    rows.push(...r.rows);
    requests += r.requests;
  }
  note(`${label}: ${ids.length} players, ${requests} requests, ${rows.length} rows (unique per batch, = total)`);
  return rows;
}

const CAREER = ['playerId', 'gamesPlayed', 'positionCode', 'skaterFullName', 'goalieFullName'];
const skaterCareer = await series('skater career', 'skater/summary', 'isAggregate=true&isGame=false', `gameTypeId=2 and gamesPlayed>=${SKATER_BAR}`, ['playerId'], CAREER);
note(`skater career list, 500+ games: ${skaterCareer.requests} requests, ${skaterCareer.rows.length} rows (unique, = total ${skaterCareer.total})`);
const goalieCareer = await series('goalie career', 'goalie/summary', 'isAggregate=true&isGame=false', `gameTypeId=2 and gamesPlayed>=${GOALIE_BAR}`, ['playerId'], CAREER);
note(`goalie career list, 300+ games: ${goalieCareer.requests} requests, ${goalieCareer.rows.length} rows (unique, = total ${goalieCareer.total})`);
writeFileSync(join(out, 'skater-career.json'), JSON.stringify(skaterCareer.rows));
writeFileSync(join(out, 'goalie-career.json'), JSON.stringify(goalieCareer.rows));

const skIds = skaterCareer.rows.map((r) => r.playerId).filter((id) => !inLeague.has(id)).sort((a, b) => a - b);
const goIds = goalieCareer.rows.map((r) => r.playerId).filter((id) => !inLeague.has(id)).sort((a, b) => a - b);
note(`not in the league file: ${skIds.length} skaters, ${goIds.length} goalies`);

const SKATER = ['playerId', 'seasonId', 'teamAbbrevs', 'gamesPlayed', 'goals', 'assists', 'plusMinus', 'penaltyMinutes', 'shots', 'timeOnIcePerGame'];
const GOALIE = ['playerId', 'seasonId', 'teamAbbrevs', 'gamesPlayed', 'wins', 'shotsAgainst', 'saves'];
const KEYS = ['playerId', 'seasonId', 'teamAbbrevs'];
const FROM = 'gameTypeId=2 and seasonId>=19791980 and seasonId<=20252026';
const skSeasons = await batched('skater seasons', 'skater/summary', 'isAggregate=false&isGame=false', FROM, skIds, KEYS, SKATER);
const goSeasons = await batched('goalie seasons', 'goalie/summary', 'isAggregate=false&isGame=false', FROM, goIds, KEYS, GOALIE);
writeFileSync(join(out, 'skater-seasons.json'), JSON.stringify(skSeasons));
writeFileSync(join(out, 'goalie-seasons.json'), JSON.stringify(goSeasons));

const poolSk = [...new Set(skSeasons.map((r) => r.playerId))].sort((a, b) => a - b);
const poolGo = [...new Set(goSeasons.map((r) => r.playerId))].sort((a, b) => a - b);
note(`men with a season from 1979-80: ${poolSk.length} skaters, ${poolGo.length} goalies`);
const BIOS = ['playerId', 'positionCode', 'height', 'weight', 'skaterFullName', 'goalieFullName'];
const skBios = await batched('skater bios', 'skater/bios', 'isAggregate=true', 'gameTypeId=2', poolSk, ['playerId'], BIOS);
const goBios = await batched('goalie bios', 'goalie/bios', 'isAggregate=true', 'gameTypeId=2', poolGo, ['playerId'], BIOS);
writeFileSync(join(out, 'skater-bios.json'), JSON.stringify(skBios));
writeFileSync(join(out, 'goalie-bios.json'), JSON.stringify(goBios));

const teams = await series('team seasons', 'team/summary', 'isAggregate=false&isGame=false', 'gameTypeId=2 and seasonId>=19791980 and seasonId<=20252026', ['seasonId', 'teamId'], ['seasonId', 'teamId', 'gamesPlayed', 'goalsFor', 'goalsAgainst', 'shotsAgainstPerGame']);
note(`team seasons: ${teams.requests} requests, ${teams.rows.length} rows (unique, = total ${teams.total})`);
writeFileSync(join(out, 'team-seasons.json'), JSON.stringify(teams.rows));
writeFileSync(join(out, 'fetch-log.txt'), log.join('\n') + '\n');

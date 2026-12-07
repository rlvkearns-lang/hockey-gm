// The NHL's records for the Records page, through 2025-26: trophy winners and the best single seasons and careers.
//
//   node scripts/fetch-nhl-records.mjs [out-dir=data/nhl/2026-12-05/records]
//
// Winners come from records.nhl.com award-details (status WINNER, seasonId<=20252026) with the team list for names; marks
// come from the stats reports (regular season, seasonId<=20252026), sorted by the stat best first, then fewest games, name,
// season and id, so the service's own order is fixed. Each series must read unique rows and, for award-details, as many as the
// service's `total`. Only the fields used are kept. Requests send a generic client name only.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05/records');
mkdirSync(out, { recursive: true });
const UA = 'hockey-sim-reference';
const SITE = 'https://records.nhl.com/site/api';
const STATS = 'https://api.nhle.com/stats/rest/en';
const KEEP = 40; // rows kept of each list; the build takes the best 25 (spare rows only settle ties)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));
const sortOf = (...props) => encodeURIComponent(JSON.stringify(props.map(([property, direction]) => ({ property, direction }))));
const log = [];
const note = (s) => { log.push(s); console.log(s); };

// Trophies: Stanley Cup 1, Lady Byng 3, Calder 4, Conn Smythe 7, Hart 8, Jennings 9, Norris 11, Ted Lindsay 13, Presidents' 14, Richard 15, Art Ross 16, Selke 17, Vezina 18.
const TROPHIES = [1, 3, 4, 7, 8, 9, 11, 13, 14, 15, 16, 17, 18];
{
  const cond = encodeURIComponent(`trophyId in (${TROPHIES.join(',')}) and status="WINNER" and seasonId<=20252026`);
  const d = get(`${SITE}/award-details?limit=-1&sort=${sortOf(['id', 'ASC'])}&cayenneExp=${cond}`);
  if (d.data.length !== d.total || new Set(d.data.map((r) => r.id)).size !== d.data.length) throw new Error(`award-details: ${d.data.length} rows of ${d.total}, not unique`);
  // The Cup is listed a row for each man on the winning roster: keep one row for each season and team.
  const seen = new Set();
  const rows = d.data
    .filter((r) => r.trophyId !== 1 || (!seen.has(`${r.seasonId}|${r.teamId}`) && seen.add(`${r.seasonId}|${r.teamId}`)))
    .map((r) => (r.trophyId === 1 ? { trophyId: 1, seasonId: r.seasonId, teamId: r.teamId } : { id: r.id, trophyId: r.trophyId, seasonId: r.seasonId, fullName: r.fullName, playerId: r.playerId, teamId: r.teamId }));
  writeFileSync(join(out, 'awards.json'), JSON.stringify(rows));
  note(`award-details winners of trophies ${TROPHIES.join(',')}: ${d.data.length} rows (unique ids, = total), kept ${rows.length} (the Cup once for each season and team)`);
  const teamIds = new Set(rows.map((r) => r.teamId));
  await sleep(300);
  const t = get(`${SITE}/team?limit=-1&sort=${sortOf(['id', 'ASC'])}`);
  if (t.data.length !== t.total || new Set(t.data.map((r) => r.teamId)).size !== t.data.length) throw new Error('team list not unique');
  const teams = t.data.filter((r) => teamIds.has(r.teamId)).map((r) => ({ teamId: r.teamId, fullName: r.fullName }));
  for (const id of teamIds) if (!teams.some((x) => x.teamId === id)) throw new Error(`no team ${id}`);
  writeFileSync(join(out, 'teams.json'), JSON.stringify(teams));
  note(`team list: ${t.data.length} teams, ${teams.length} named by a winner`);
}

async function marks(kind, stat, aggregate) {
  await sleep(300);
  const nameField = kind === 'skater' ? 'skaterFullName' : 'goalieFullName';
  const sort = sortOf([stat, 'DESC'], ['gamesPlayed', 'ASC'], [nameField, 'ASC'], ...(aggregate ? [] : [['seasonId', 'ASC']]), ['playerId', 'ASC']);
  const cond = encodeURIComponent('gameTypeId=2 and seasonId<=20252026');
  const d = get(`${STATS}/${kind}/summary?isAggregate=${aggregate}&isGame=false&sort=${sort}&start=0&limit=${KEEP}&cayenneExp=${cond}`);
  const key = (r) => (aggregate ? `${r.playerId}` : `${r.playerId}|${r.seasonId}|${r.teamAbbrevs}`);
  if (d.data.length !== KEEP || new Set(d.data.map(key)).size !== KEEP) throw new Error(`${kind} ${stat} ${aggregate}: ${d.data.length} rows, not unique`);
  const rows = d.data.map((r) => ({ playerId: r.playerId, name: r[nameField], ...(aggregate ? {} : { seasonId: r.seasonId, teamAbbrevs: r.teamAbbrevs }), gamesPlayed: r.gamesPlayed, [stat]: r[stat] }));
  writeFileSync(join(out, `${aggregate ? 'career' : 'season'}-${stat}.json`), JSON.stringify(rows));
  note(`${kind} ${aggregate ? 'careers' : 'seasons'} by ${stat}: ${rows.length} rows kept of ${d.total} (best ${rows[0].name} ${rows[0][stat]})`);
}
for (const aggregate of [false, true]) {
  for (const stat of ['goals', 'assists', 'points', 'penaltyMinutes']) await marks('skater', stat, aggregate);
  for (const stat of ['wins', 'shutouts']) await marks('goalie', stat, aggregate);
}
writeFileSync(join(out, 'fetch-log.txt'), log.join('\n') + '\n');

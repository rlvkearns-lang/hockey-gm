// The real regular seasons a trade split between teams, one row a team, for every player whose careers line names more than one team.
//
//   node scripts/fetch-nhl-splits.mjs [history-dir=data/nhl/2026-12-05/history]
//
// The stats reports (scripts/fetch-nhl-history.mjs) give one row a season for a traded man ("DET,VAN"). The player's own page data
// (api-web.nhle.com/v1/player/<id>/landing, seasonTotals) has a row for each team, in the order he played for them. Team names map to
// codes through the stats service's team list. A season is kept only when its teams are the combined line's teams and the games add up.
// Requests send a generic client name only.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = resolve(root, process.argv[2] ?? 'data/nhl/2026-12-05/history');
const UA = 'hockey-sim-reference';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));

const careers = JSON.parse(readFileSync(join(root, 'packages/data/careers.json'), 'utf8')).players;
const league = JSON.parse(readFileSync(join(root, 'packages/data/league.json'), 'utf8'));
const goalies = new Set(league.clubs.flatMap((c) => c.players).filter((p) => p.position === 'G').map((p) => String(p.nhlId)));
const code = new Map(get('https://api.nhle.com/stats/rest/en/team').data.map((t) => [t.fullName, t.triCode]));

const wanted = Object.entries(careers)
  .map(([id, b]) => [id, b.r.filter((l) => l[1].includes(','))])
  .filter(([, lines]) => lines.length > 0)
  .sort((a, b) => Number(a[0]) - Number(b[0]));

const rows = [];
const log = [];
let kept = 0, skipped = 0;
for (const [id, lines] of wanted) {
  const totals = get(`https://api-web.nhle.com/v1/player/${id}/landing`).seasonTotals ?? [];
  for (const l of lines) {
    const season = l[0] * 10000 + l[0] + 1;
    const parts = totals.filter((s) => s.leagueAbbrev === 'NHL' && s.gameTypeId === 2 && s.season === season).sort((a, b) => a.sequence - b.sequence);
    const teams = parts.map((s) => code.get(s.teamName?.default) ?? '?');
    const same = [...teams].sort().join(',') === l[1].split(',').sort().join(',');
    const games = parts.reduce((t, s) => t + (s.gamesPlayed ?? 0), 0);
    if (!same || games !== l[2]) {
      skipped++;
      log.push(`skip ${id} ${season}: line ${l[1]} ${l[2]} GP, page ${teams.join(',')} ${games} GP`);
      continue;
    }
    kept++;
    for (const [i, s] of parts.entries()) {
      rows.push(goalies.has(id)
        ? { playerId: Number(id), seasonId: season, sequence: i + 1, team: teams[i], goalie: true, gamesPlayed: s.gamesPlayed, wins: s.wins ?? 0, losses: s.losses ?? 0, otLosses: (s.otLosses ?? 0) + (s.ties ?? 0), shotsAgainst: s.shotsAgainst ?? 0, goalsAgainst: s.goalsAgainst ?? 0, shutouts: s.shutouts ?? 0, timeOnIce: s.timeOnIce ?? null }
        : { playerId: Number(id), seasonId: season, sequence: i + 1, team: teams[i], goalie: false, gamesPlayed: s.gamesPlayed, goals: s.goals ?? 0, assists: s.assists ?? 0, plusMinus: s.plusMinus ?? 0, pim: s.pim ?? 0, shots: s.shots ?? 0, avgToi: s.avgToi ?? null });
    }
  }
  await sleep(250);
}
log.unshift(`${wanted.length} players, ${kept + skipped} split seasons: ${kept} kept (${rows.length} team rows), ${skipped} skipped`);
console.log(log.join('\n'));
writeFileSync(join(dir, 'splits.json'), JSON.stringify(rows));
writeFileSync(join(dir, 'splits-log.txt'), log.join('\n') + '\n');

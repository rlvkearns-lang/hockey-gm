// node --import tsx apps/game/scripts/check-goalie-relief.ts
// 2024–25 regular season exposure for comparison with check-injuries.ts.
// GP minus starts counts goalies appearing in relief, not every switch,
// unused backups, injury diagnoses or subsequent games missed.
import assert from 'node:assert/strict';
import goalies from '../../../data/nhl/2026-12-05/season-20242025/goalie-summary.json';
import seasons from '../../../data/nhl/2026-12-05/past/team-seasons.json';

// NHL player and team tables linked in docs/living-league-direction.md.
// The frozen summary combines traded goalies. Do not count either club
// twice or assign a whole season to whichever team had him last.
type Split = [team: string, appearances: number, starts: number];
const traded = new Map<number, Split[]>([
  [8473503, [['ANA', 2, 2], ['BUF', 22, 19]]], // Reimer
  [8475809, [['NSH', 5, 4], ['COL', 19, 18]]], // Wedgewood
  [8475852, [['CHI', 33, 33], ['DET', 5, 5]]], // Mrazek
  [8477970, [['SJS', 18, 17], ['FLA', 7, 7]]], // Vanecek
  [8478024, [['DET', 9, 8], ['ANA', 4, 3]]], // Husso
  [8478406, [['SJS', 19, 17], ['COL', 37, 36]]], // Blackwood
  [8480382, [['COL', 18, 17], ['SJS', 31, 30]]], // Georgiev
  [8481020, [['COL', 11, 9], ['NSH', 23, 20]]], // Annunen
  [8481519, [['FLA', 23, 21], ['CHI', 15, 15]]], // Knight
]);

const clubs = seasons.filter(t => t.seasonId === 20242025);
assert.equal(new Set(clubs.map(t => t.teamId)).size, 32);
assert.equal(clubs.length, 32);
assert.ok(clubs.every(t => t.gamesPlayed === 82));
assert.equal(new Set(goalies.map(g => g.playerId)).size, goalies.length);
const byTeam = new Map<string, { starts: number; relief: number }>();
const byGoalie = new Map<string, { starts: number; relief: number }>();
for (const g of goalies) {
  assert.equal(g.seasonId, 20242025);
  const rows: Split[] = traded.get(g.playerId) ?? [[g.teamAbbrevs, g.gamesPlayed, g.gamesStarted]];
  assert.deepEqual(rows.map(([team]) => team).sort(), g.teamAbbrevs.split(',').sort(), g.goalieFullName);
  assert.equal(rows.reduce((sum, row) => sum + row[1], 0), g.gamesPlayed, g.goalieFullName);
  assert.equal(rows.reduce((sum, row) => sum + row[2], 0), g.gamesStarted, g.goalieFullName);
  traded.delete(g.playerId);
  for (const [team, gp, gs] of rows) {
    assert.ok(Number.isInteger(gp) && Number.isInteger(gs) && gp >= gs && gs >= 0);
    byGoalie.set(team + g.playerId, { starts: gs, relief: gp - gs });
    const totals = byTeam.get(team) ?? { starts: 0, relief: 0 };
    totals.starts += gs;
    totals.relief += gp - gs;
    byTeam.set(team, totals);
  }
}
assert.equal(traded.size, 0);
assert.equal(byTeam.size, clubs.length);
let teamGames = 0, relief = 0;
for (const team of [...byTeam.keys()].sort()) {
  const totals = byTeam.get(team)!;
  assert.equal(totals.starts, 82, team);
  teamGames += totals.starts;
  relief += totals.relief;
  console.log(team, totals.starts, totals.relief);
}
assert.equal(teamGames, clubs.reduce((sum, t) => sum + t.gamesPlayed, 0));
assert.equal(relief + teamGames, goalies.reduce((sum, g) => sum + g.gamesPlayed, 0));
console.log({ teamGames, relief, perThousandTeamGames: 1000 * relief / teamGames });

// Only include a team once every appearance in relief is matched to
// a dated sheet and report. See the director log for evidence and gaps.
// Returning to the net doesn't give the starter a second appearance.
const checked: [team: string, game: number, starter: number, replacement: number][] = [
  ['TBL', 2024020091, 8476883, 8477992], // Vasilevskiy to Johansson
  ['WSH', 2024020665, 8479292, 8480313], // Lindgren to Thompson
  ['WPG', 2024021072, 8477480, 8476945], // Comrie to Hellebuyck and back
  ['CGY', 2024021076, 8481692, 8478435], // Wolf to Vladar
  ['WSH', 2024021193, 8480313, 8479292], // Thompson to Lindgren
  ['FLA', 2024020093, 8475683, 8481519], // Bobrovsky to Knight
  ['FLA', 2024020710, 8475683, 8481519],
  ['VGK', 2024020244, 8478499, 8481033], // Hill to Schmid
  ['VGK', 2024021204, 8478499, 8481033],
  ['TOR', 2024020459, 8476932, 8479361], // Stolarz to Woll
  ['TOR', 2024020985, 8479361, 8476932], // Woll to Stolarz
  ['CBJ', 2024021199, 8478007, 8480193], // Merzlikins to Tarasov
  ['CBJ', 2024021224, 8480193, 8478007], // Tarasov to Merzlikins
];
const reviewed = new Set(checked.map(([team]) => team));
const seen = new Set<string>();
for (const [team, game, starter, replacement] of checked) {
  const key = [team, game, replacement].join();
  assert.ok(!seen.has(key) && starter !== replacement && String(game).startsWith('202402'), key);
  seen.add(key);
  const first = byGoalie.get(team + starter), second = byGoalie.get(team + replacement);
  assert.ok(first && first.starts > 0 && second && second.relief > 0, key);
  first.starts--;
  second.relief--;
}
for (const team of reviewed) {
  assert.equal(checked.filter(row => row[0] === team).length, byTeam.get(team)!.relief, team);
}
console.log({ teamsReconciled: reviewed.size, matched: seen.size, outsideReconciledTeams: relief - seen.size });

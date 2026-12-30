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

// Each team’s appearances in relief are matched to
// dated sheets in docs/goalie-relief.md. Availability is a separate check.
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
  ['BOS', 2024020165, 8480280, 8476914], // Swayman to Korpisalo
  ['BOS', 2024020758, 8480280, 8476914],
  ['BOS', 2024021041, 8480280, 8476914],
  ['CAR', 2024020254, 8481611, 8477484], // Kochetkov to Martin
  ['CAR', 2024020328, 8481611, 8477484],
  ['CAR', 2024020377, 8477484, 8484293], // Martin to Perets
  ['DAL', 2024020230, 8479979, 8479193], // Oettinger to DeSmith
  ['DAL', 2024020508, 8479979, 8479193],
  ['DAL', 2024021304, 8479979, 8479193],
  ['BUF', 2024020239, 8480045, 8482221], // Luukkonen to Levi
  ['BUF', 2024020497, 8480045, 8473503], // Luukkonen to Reimer
  ['BUF', 2024020521, 8480045, 8473503],
  ['BUF', 2024020940, 8480045, 8473503],
  ['CHI', 2024020427, 8475852, 8482821], // Mrazek to Soderblom
  ['CHI', 2024020464, 8482821, 8482123], // Soderblom to Commesso
  ['CHI', 2024020558, 8475852, 8482821],
  ['CHI', 2024020943, 8475852, 8482821],
  ['LAK', 2024020058, 8479496, 8477831], // Rittich to Copley
  ['LAK', 2024020255, 8475311, 8479496], // Kuemper to Rittich
  ['LAK', 2024020370, 8481707, 8479496], // Portillo to Rittich and back
  ['LAK', 2024021289, 8475311, 8479496],
  ['MIN', 2024020467, 8479406, 8470594], // Gustavsson to Fleury
  ['MIN', 2024020646, 8479406, 8470594],
  ['MIN', 2024021264, 8479406, 8470594],
  ['MIN', 2024021298, 8479406, 8470594],
  ['NJD', 2024020758, 8474593, 8474596], // Markstrom to Allen
  ['NJD', 2024020835, 8474596, 8482076], // Allen to Daws
  ['NJD', 2024020931, 8474596, 8482076],
  ['NJD', 2024021238, 8474593, 8474596],
  ['NSH', 2024020336, 8477424, 8475809], // Saros to Wedgewood
  ['NSH', 2024020562, 8477424, 8481020], // Saros to Annunen
  ['NSH', 2024020752, 8477424, 8481020],
  ['NSH', 2024021185, 8477424, 8481020],
  ['NYR', 2024020213, 8478048, 8471734], // Shesterkin to Quick
  ['NYR', 2024020475, 8478048, 8471734],
  ['NYR', 2024020572, 8478048, 8471734],
  ['NYR', 2024020895, 8478048, 8471734],
  ['SEA', 2024020660, 8475831, 8478916], // Grubauer to Daccord
  ['SEA', 2024020684, 8475831, 8478916],
  ['SEA', 2024020926, 8478916, 8483668], // Daccord to Kokko
  ['SEA', 2024021243, 8478916, 8484910], // Daccord to Ostman
  ['VAN', 2024020235, 8480947, 8481668],
  ['VAN', 2024020613, 8477967, 8480947],
  ['VAN', 2024020884, 8477967, 8480947],
  ['VAN', 2024021305, 8480947, 8484268],
  ['STL', 2024020150, 8480981, 8476412],
  ['STL', 2024020512, 8476412, 8480981],
  ['STL', 2024020796, 8476412, 8480981],
  ['STL', 2024020964, 8480981, 8476412],
  ['STL', 2024021044, 8476412, 8480981],
  ['UTA', 2024020104, 8478971, 8478872],
  ['UTA', 2024020292, 8478971, 8478872],
  ['UTA', 2024020890, 8478971, 8478872],
  ['UTA', 2024021085, 8478872, 8483530],
  ['UTA', 2024021145, 8478872, 8483530],
  ['COL', 2024020010, 8480382, 8481020],
  ['COL', 2024020034, 8480382, 8481020],
  ['COL', 2024020268, 8481020, 8481529],
  ['COL', 2024020334, 8481020, 8480382],
  ['COL', 2024020397, 8480382, 8475809],
  ['COL', 2024020610, 8475809, 8478406],
  ['DET', 2024020014, 8478024, 8475660],
  ['DET', 2024020063, 8475660, 8479312],
  ['DET', 2024020388, 8475660, 8478024],
  ['DET', 2024020443, 8478024, 8482657],
  ['DET', 2024020559, 8475660, 8479312],
  ['DET', 2024020642, 8479312, 8475660],
  ['DET', 2024020727, 8475660, 8479312],
  ['DET', 2024020877, 8479312, 8475660],
  ['DET', 2024021128, 8475852, 8479312],
  ['DET', 2024021144, 8479312, 8475660],
  ['OTT', 2024020043, 8476341, 8481544],
  ['OTT', 2024020139, 8476341, 8476999],
  ['OTT', 2024020544, 8476999, 8482447],
  ['OTT', 2024020750, 8482447, 8476341],
  ['OTT', 2024020901, 8476999, 8476341],
  ['OTT', 2024021089, 8476999, 8476341],
  ['EDM', 2024020008, 8479973, 8475717],
  ['EDM', 2024020641, 8479973, 8475717],
  ['EDM', 2024020874, 8479973, 8475717],
  ['EDM', 2024020981, 8475717, 8479973],
  ['EDM', 2024021099, 8479973, 8475717],
  ['EDM', 2024021141, 8479973, 8475717],
  ['EDM', 2024021151, 8475717, 8480885],
  ['ANA', 2024020557, 8476434, 8480843],
  ['ANA', 2024020661, 8480843, 8476434],
  ['ANA', 2024020787, 8476434, 8480843],
  ['ANA', 2024020899, 8476434, 8480843],
  ['ANA', 2024020986, 8476434, 8480843],
  ['ANA', 2024021068, 8480843, 8478024],
  ['ANA', 2024021203, 8476434, 8480843],
  ['MTL', 2024020096, 8478470, 8480051],
  ['MTL', 2024020149, 8478470, 8480051],
  ['MTL', 2024020239, 8480051, 8478470],
  ['MTL', 2024020322, 8478470, 8480051],
  ['MTL', 2024020460, 8478470, 8480051],
  ['MTL', 2024020891, 8482487, 8478470],
  ['MTL', 2024021133, 8478470, 8482487],
  ['NYI', 2024020416, 8478009, 8477405],
  ['NYI', 2024020500, 8478009, 8477405],
  ['NYI', 2024020785, 8477405, 8478009],
  ['NYI', 2024020925, 8478009, 8480819],
  ['NYI', 2024021139, 8478009, 8477405],
  ['NYI', 2024021241, 8478009, 8477405],
  ['NYI', 2024021254, 8477405, 8482668], // Hogberg returned after Lennox
  ['PIT', 2024020057, 8477465, 8482446],
  ['PIT', 2024020241, 8482446, 8477968],
  ['PIT', 2024020671, 8477968, 8477465],
  ['PIT', 2024020893, 8477968, 8482446],
  ['PIT', 2024020938, 8477968, 8482446],
  ['PIT', 2024021131, 8477465, 8477968],
  ['PIT', 2024021143, 8477465, 8477968],
  ['SJS', 2024020073, 8478406, 8477970],
  ['SJS', 2024020279, 8477970, 8478406],
  ['SJS', 2024020413, 8477970, 8478406],
  ['SJS', 2024020788, 8480382, 8482137],
  ['SJS', 2024020821, 8482137, 8480382],
  ['SJS', 2024021057, 8480382, 8484312],
  ['SJS', 2024021221, 8480382, 8484312],
  ['PHI', 2024020071, 8478905, 8481035],
  ['PHI', 2024020175, 8481035, 8482783],
  ['PHI', 2024020414, 8478905, 8482783],
  ['PHI', 2024020550, 8481035, 8482783],
  ['PHI', 2024020599, 8481035, 8482783],
  ['PHI', 2024020809, 8481035, 8478905],
  ['PHI', 2024020977, 8481035, 8478905],
  ['PHI', 2024021105, 8478905, 8481035],
];
const reviewed = new Set(checked.map(([team]) => team));
const seen = new Set<string>();
for (const [team, game, starter, replacement] of checked) {
  const key = [team, game, replacement].join();
  assert.ok(!seen.has(key) && starter !== replacement && String(game).startsWith('202402'), key);
  assert.ok(Number.isInteger(game) && game >= 2024020001 && game <= 2024020000 + teamGames / 2, key);
  seen.add(key);
  const first = byGoalie.get(team + starter), second = byGoalie.get(team + replacement);
  assert.ok(first && first.starts > 0 && second && second.relief > 0, key);
  first.starts--;
  second.relief--;
}
for (const team of reviewed) {
  assert.equal(checked.filter(row => row[0] === team).length, byTeam.get(team)!.relief, team);
}
assert.equal(reviewed.size, 32);
assert.equal(relief, 140);
assert.equal(seen.size, relief);
for (const [teamAndId, remaining] of byGoalie) assert.equal(remaining.relief, 0, teamAndId);
console.log({ teamsReconciled: reviewed.size, matched: seen.size, outsideReconciledTeams: relief - seen.size });

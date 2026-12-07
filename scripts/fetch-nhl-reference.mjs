// NHL reference numbers for the stats sim's scorecard (a team a game unless said), from the NHL's public stats service,
// and the real regular-season schedule of the season in progress if the service gives it.
//
//   node scripts/fetch-nhl-reference.mjs [season=20252026] [scheduleSeason=20262027] [scheduleOut=data/nhl/2026-12-05/schedule.json]
//
// Writes data/nhl-reference-2025-26.json: { season, fetched, rows: { key, value, low, high, source, note }[] }. Rates have
// a band of the value +- 6%, percentages (value in percent) +- 1.5 points. Every row here is read from the service
// (source 'api'); a number it cannot give would be marked 'estimate'. Requests send a generic client name only.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const season = process.argv[2] ?? '20252026';
const scheduleSeason = process.argv[3] ?? '20262027';
const scheduleOut = process.argv[4] ?? 'data/nhl/2026-12-05/schedule.json';
const UA = 'hockey-sim-reference';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));
const log = (s) => console.log(s);
const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);

const STATS = 'https://api.nhle.com/stats/rest/en';
const WEB = 'https://api-web.nhle.com/v1';
const filter = `cayenneExp=seasonId=${season}%20and%20gameTypeId=2`;

/**
 * All rows of a report, paged. The service's order is unstable without a sort (pages overlap and rows go missing), so
 * every request sorts by the row's id (and team for players, whose rows are one a club), and the rows must be unique
 * and as many as `total`.
 */
async function report(kind, name) {
  const keys = kind === 'team' ? ['teamId'] : ['playerId', 'teamAbbrevs'];
  const sort = encodeURIComponent(JSON.stringify(keys.map((property) => ({ property, direction: 'ASC' }))));
  const rows = [];
  let total = 0;
  for (let start = 0; ; start += 100) {
    const d = get(`${STATS}/${kind}/${name}?isAggregate=false&isGame=false&sort=${sort}&start=${start}&limit=100&${filter}`);
    total = d.total;
    rows.push(...d.data);
    if (rows.length >= d.total || d.data.length === 0) break;
    await sleep(300);
  }
  const ids = new Set(rows.map((r) => keys.map((k) => r[k]).join('|')));
  if (ids.size !== rows.length || rows.length !== total) throw new Error(`${kind}/${name}: ${rows.length} rows, ${ids.size} unique, total ${total}`);
  log(`${kind}/${name}: ${rows.length} rows (unique, = total)`);
  return rows;
}

const team = {};
for (const n of ['summary', 'realtime', 'penalties', 'powerplay', 'penaltykill', 'shootout', 'faceoffwins']) { team[n] = await report('team', n); await sleep(300); }
const goalies = await report('goalie', 'summary');
const skaters = await report('skater', 'summary');
const seasons = get(`${WEB}/standings-season`).seasons;
const end = seasons.find((s) => String(s.id) === season).standingsEnd;
const standings = get(`${WEB}/standings/${end}`).standings;
log(`standings at ${end}: ${standings.length} clubs`);

const gp = sum(team.summary, 'gamesPlayed');
const games = gp / 2;
const perTeamGame = (x) => x / gp;
const rows = [];
const rate = (key, value, note) => rows.push({ key, value: round(value, 4), low: round(value * 0.94, 4), high: round(value * 1.06, 4), source: 'api', note });
const pct = (key, value, note) => rows.push({ key, value: round(100 * value, 2), low: round(100 * value - 1.5, 2), high: round(100 * value + 1.5, 2), source: 'api', note });
function round(x, d) { const f = 10 ** d; return Math.round(x * f) / f; }

const R = team.realtime, P = team.penalties, S = team.summary;
rate('goals', perTeamGame(sum(S, 'goalsFor')), 'team/summary goalsFor / games played; shootout winners are not in it (sum of goalsFor = sum of goals by period, P1-OT)');
rate('shots', perTeamGame(sum(R, 'shots')), 'team/realtime shots on goal');
rate('shotAttempts', perTeamGame(sum(R, 'totalShotAttempts')), `team/realtime totalShotAttempts: shots on goal + missed + blocked, all situations. The service's attempts blocked (${round(perTeamGame(sum(R, 'shotAttemptsBlocked')), 2)}) and blocked shots (${round(perTeamGame(sum(R, 'blockedShots')), 2)}) differ, and the sim has one number for both, so with attempts and blocks in band its missed shots read about 16.6 against the NHL's ${round(perTeamGame(sum(R, 'missedShots')), 2)}`);
const saves = sum(goalies, 'saves'), shotsAgainst = sum(goalies, 'shotsAgainst');
pct('savePct', saves / shotsAgainst, 'goalie/summary: sum of saves / sum of shots against (empty-net goals and shots excluded)');
const ppOpp = sum(team.powerplay, 'ppOpportunities');
rate('powerPlays', perTeamGame(ppOpp), 'team/powerplay ppOpportunities (each minor not offset by a coincidental minor; a double minor two: see the report)');
pct('powerPlayPct', sum(team.powerplay, 'powerPlayGoalsFor') / ppOpp, 'team/powerplay powerPlayGoalsFor / ppOpportunities');
rate('shortHandedGoals', perTeamGame(sum(team.penaltykill, 'shGoalsFor')), 'team/penaltykill shGoalsFor (empty-net goals while short-handed included)');
rate('emptyNetGoals', perTeamGame(sum(R, 'emptyNetGoals')), 'team/realtime emptyNetGoals');
const pim = sum(P, 'penaltyMinutes'), majors = sum(P, 'majors'), tens = sum(P, 'misconducts') + sum(P, 'gameMisconducts') + sum(P, 'matchPenalties');
rate('penaltyMinutes', perTeamGame(pim - 5 * majors - 10 * tens),
  `minors only: team/penalties penaltyMinutes less 5 a major and 10 a misconduct, game misconduct or match penalty (all PIM ${round(perTeamGame(pim), 2)}; 2 x minors ${round(perTeamGame(2 * sum(P, 'minors')), 2)}; the rest is double minors and bench minors)`);
rate('hits', perTeamGame(sum(R, 'hits')), 'team/realtime hits');
rate('blocks', perTeamGame(sum(R, 'blockedShots')), "team/realtime blockedShots (the opponents' attempts this club blocked)");
rate('giveaways', perTeamGame(sum(R, 'giveaways')), 'team/realtime giveaways');
rate('takeaways', perTeamGame(sum(R, 'takeaways')), 'team/realtime takeaways');
const foWon = sum(team.faceoffwins, 'faceoffsWon');
rate('faceoffsWon', perTeamGame(foWon), 'team/faceoffwins faceoffsWon (each faceoff has one winner, so the league share is 50%)');
pct('faceoffShare', foWon / (foWon + sum(team.faceoffwins, 'faceoffsLost')), 'team/faceoffwins won / (won + lost)');
const otl = sum(S, 'otLosses');
pct('pastRegulation', otl / games, 'team/summary otLosses / games (each regular-season game past regulation has one overtime or shootout loser)');
const soGames = sum(team.shootout, 'shootoutGamesPlayed') / 2;
pct('toShootout', soGames / otl, 'team/shootout shootoutGamesPlayed / 2, over the games past regulation');
pct('shootoutSuccess', sum(team.shootout, 'shootoutGoals') / sum(team.shootout, 'shootoutShots'), 'team/shootout shootoutGoals / shootoutShots');
pct('homeWins', sum(standings, 'homeWins') / sum(standings, 'homeGamesPlayed'), `standings at ${end}: homeWins / homeGamesPlayed (overtime and shootout wins included)`);
rate('shutoutsPerSeason', sum(S, 'teamShutouts') / S.length * (82 / (gp / S.length)), 'team/summary teamShutouts a club an 82-game season');
const pts = standings.map((t) => t.points), mean = pts.reduce((a, b) => a + b, 0) / pts.length;
rate('pointsSd', Math.sqrt(pts.reduce((a, p) => a + (p - mean) ** 2, 0) / pts.length), `standings at ${end}: standard deviation of club points over the season (population, ${pts.length} clubs); fitted in Task 6 with the real rosters`);
const isD = (r) => r.positionCode === 'D';
pct('defenceGoalShare', sum(skaters.filter(isD), 'goals') / sum(skaters, 'goals'), "skater/summary: defencemen's share of skaters' goals, all situations");
pct('defenceAssistShare', sum(skaters.filter(isD), 'assists') / sum(skaters, 'assists'), "skater/summary: defencemen's share of skaters' assists, all situations");

// How the NHL counts a power-play opportunity: on a sample of games, the box score's opportunities against (a) onsets
// of a man advantage read from the play-by-play situation codes and (b) minors not offset by a coincidental minor at
// the same moment, a double minor counted twice.
async function ppCheck(n) {
  const sched = get(`${WEB}/club-schedule-season/BOS/${season}`).games.filter((g) => g.gameType === 2).slice(0, n);
  let opp = 0, onsets = 0, minors = 0, gamesAgree = 0, onsetAgree = 0, sides = 0;
  for (const g of sched) {
    const rr = get(`${WEB}/gamecenter/${g.id}/right-rail`);
    await sleep(250);
    const pbp = get(`${WEB}/gamecenter/${g.id}/play-by-play`);
    await sleep(250);
    const pp = rr.teamGameStats.find((x) => x.category === 'powerPlay');
    const box = { away: Number(pp.awayValue.split('/')[1]), home: Number(pp.homeValue.split('/')[1]) };
    const homeId = pbp.homeTeam.id;
    const adv = { home: false, away: false }, on = { home: 0, away: 0 };
    const at = new Map();
    for (const p of pbp.plays) {
      if (p.periodDescriptor?.periodType === 'SO') continue;
      if (p.typeDescKey === 'penalty' && ['MIN', 'BEN'].includes(p.details?.typeCode)) {
        const drawn = p.details.eventOwnerTeamId === homeId ? 'away' : 'home';
        const k = `${p.periodDescriptor.number} ${p.timeInPeriod}`;
        const v = at.get(k) ?? { home: 0, away: 0 };
        v[drawn] += p.details.duration === 4 ? 2 : 1;
        at.set(k, v);
      }
      const sc = p.situationCode;
      if (typeof sc !== 'string' || sc.length !== 4) continue;
      const [ag, as, hs, hg] = [...sc].map(Number);
      const a = as - (1 - ag), h = hs - (1 - hg);
      for (const [side, now] of [['home', h > a], ['away', a > h]]) { if (now && !adv[side]) on[side]++; adv[side] = now; }
    }
    const counted = { home: 0, away: 0 };
    for (const v of at.values()) { const m = Math.min(v.home, v.away); counted.home += v.home - m; counted.away += v.away - m; }
    for (const s of ['home', 'away']) {
      sides++; opp += box[s]; onsets += on[s]; minors += counted[s];
      if (counted[s] === box[s]) gamesAgree++;
      if (on[s] === box[s]) onsetAgree++;
    }
  }
  return { games: sched.length, opportunities: opp, onsets, unoffsetMinors: minors, sidesMatchingMinors: gamesAgree, sidesMatchingOnsets: onsetAgree, sides };
}
const ppCount = await ppCheck(40);
log(`power-play count check: ${JSON.stringify(ppCount)}`);

const out = { season: Number(season), fetched: new Date().toISOString(), games, ppCountCheck: ppCount, rows };
writeFileSync('data/nhl-reference-2025-26.json', JSON.stringify(out, null, 2) + '\n');
for (const r of rows) log(`${r.key.padEnd(20)} ${String(r.value).padStart(9)}  [${r.low}, ${r.high}]  ${r.source}`);

// The schedule of the season in progress, regular season only, from every club's season schedule.
try {
  const clubs = get(`${WEB}/standings/now`).standings.map((t) => t.teamAbbrev.default);
  const byId = new Map();
  for (const abbr of clubs) {
    for (const g of get(`${WEB}/club-schedule-season/${abbr}/${scheduleSeason}`).games) {
      if (g.gameType !== 2 || String(g.season) !== scheduleSeason) continue;
      byId.set(g.id, { id: g.id, date: g.gameDate, home: g.homeTeam.abbrev, away: g.awayTeam.abbrev });
    }
    await sleep(300);
  }
  const list = [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  const per = new Map();
  for (const g of list) for (const c of [g.home, g.away]) per.set(c, (per.get(c) ?? 0) + 1);
  log(`schedule ${scheduleSeason}: ${list.length} games, ${clubs.length} clubs, games a club ${Math.min(...per.values())}-${Math.max(...per.values())}`);
  mkdirSync(dirname(scheduleOut), { recursive: true });
  writeFileSync(scheduleOut, JSON.stringify({ games: list }) + '\n');
} catch (e) {
  log(`schedule ${scheduleSeason} NOT fetched: ${String(e).slice(0, 200)}`);
}

// node --import tsx apps/game/scripts/check-injuries.ts [seed ...]
// Paired careers, same staff settings and play engine. Count regular season only.
import assert from 'node:assert/strict';
import { coachSetup, groupOf, newLeague, simUntil, skaterTotals, goalieTotals } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from '../src/league-file';
import { prospectsFile } from '../src/prospects-file';
import { careersFile } from '../src/careers-file';
import { picksFile } from '../src/picks-file';

function season(seed: number, injuries: boolean) {
  const st = newLeague(leagueFile, 'NYI', seed, { growth: true, careers: careersFile, prospects: prospectsFile,
    market: true, trades: true, picks: picksFile, talk: true, injuries });
  let games = 0, goals = 0, shots = 0, blocks = 0, hits = 0, pim = 0, pp = 0, ppg = 0, recalls = 0, sa = 0, sv = 0;
  const teams = new Set<string>();
  // Freeze the starting lineup before a single injury or trade. A veteran
  // spare is a different source of replacement minutes from an emergency call.
  const starters = new Set<string>();
  for (const club of st.clubs) {
    const { lines } = coachSetup(club, { backToBack: false, gameSeed: 0 });
    for (const id of [...lines.forwards.flat(), ...lines.defence.flat()]) starters.add(id);
  }
  const usage = () => ({ dressed: 0, usedOnPK: 0, seconds: 0, hits: 0, ppSeconds: 0, pkSeconds: 0, ppGoals: 0 });
  const minutes = { opening: usage(), depth: usage(), emergency: usage() };
  const teamGames = new Map(st.clubs.map(c => [c.id, { gp: 0, changes: 0, exits: 0 }]));
  let emergencyStarts = 0, emergencyRelief = 0;
  const start = performance.now();
  const cpu = process.cpuUsage();
  let relief = 0;
  let reserveHits = 0, reserveTime = 0, totalTime = 0;
  const end = simUntil(st, setup => {
    const box = simulateQuick(setup);
    games++;
    for (const side of ['home', 'away'] as const) {
      const line = box.team[side];
      const goalies = box.goalies.filter(g => g.side === side);
      const replacements = goalies.filter(g => g.relief);
      const team = teamGames.get(setup[side].abbr)!;
      team.gp++;
      team.changes += replacements.length;
      relief += replacements.length;
      assert.equal(goalies.filter(g => !g.relief).length, 1);
      assert.ok(replacements.length <= 1 && replacements.every(g => g.toi > 0));
      assert.equal(goalies.filter(g => g.decision !== null).length, 1);
      assert.equal(goalies.some(g => g.decision === 'W'), side === box.winner);
      if (replacements.length) assert.ok(goalies.every(g => !g.shutout));
      const opponent = box.team[side === 'home' ? 'away' : 'home'];
      assert.equal(goalies.reduce((n,g) => n + g.goalsAgainst, 0), opponent.goals - opponent.enGoals);
      assert.equal(goalies.reduce((n,g) => n + g.shotsAgainst, 0), opponent.shots - opponent.enGoals);
      goals += line.goals; shots += line.shots; hits += line.hits; blocks += line.blocks;
      pim += line.pim; pp += line.ppOpportunities; ppg += line.ppGoals;
      assert.equal(box.skaters.filter(p => p.side === side).length, 18);
    }
    for (const p of box.skaters) {
      const group = p.id.startsWith('emergency-') ? minutes.emergency : starters.has(p.id) ? minutes.opening : minutes.depth;
      group.dressed++;
      if (p.toiSh > 0) group.usedOnPK++;
      group.seconds += p.toi;
      group.hits += p.hits;
      group.ppSeconds += p.toiPp;
      group.pkSeconds += p.toiSh;
      group.ppGoals += p.ppGoals;
      totalTime += p.toi;
      if (p.id.startsWith('emergency-')) { reserveHits += p.hits; reserveTime += p.toi; }
    }
    for (const g of box.goalies) {
      sa += g.shotsAgainst; sv += g.saves;
      if (g.id.startsWith('emergency-')) {
        if (g.relief) emergencyRelief++;
        else emergencyStarts++;
      }
    }
    for (const p of [...box.skaters, ...box.goalies]) {
      if (p.id.startsWith('emergency-')) { teams.add(setup[p.side].abbr); recalls++; }
    }
    return box;
  }, 'seasonEnd', undefined, { archiveSpecialTeams: true });
  const seconds = (performance.now() - start) / 1000;
  const used = process.cpuUsage(cpu);
  assert.equal(games, 1344);
  const cases = end.health?.cases ?? [];
  const departed = cases.filter(c => c.exit && !c.exit.replacement);
  const changes = cases.filter(c => c.exit?.replacement);
  assert.equal(relief, changes.length);
  assert.ok(changes.every(c => c.kind === 'save' && c.id !== c.exit!.replacement && !c.missed.includes(c.game)));
  const totals = Object.values(end.stats.regular.goalies);
  assert.equal(totals.reduce((n, g) => n + g.gs, 0), games * 2);
  assert.equal(totals.reduce((n, g) => n + g.gp, 0), games * 2 + relief);
  if (injuries) {
    assert.ok(departed.length > 0);
    assert.ok(departed.every(c => c.kind !== 'save' && !c.missed.includes(c.game)));
    assert.ok(departed.every(c => c.exit!.period > c.period ||
      (c.exit!.period === c.period && c.exit!.elapsed >= c.elapsed)));
  } else assert.equal(cases.length, 0);
  const lost = cases.reduce((a, c) => a + c.missed.length, 0);
  // Use the player's position, not the event or his last team. A case
  // can cost his new team games, and a returned recall may miss none.
  const position = new Map(st.clubs.flatMap(c => c.players.map(p => [p.id, groupOf(p.position)] as const)));
  for (const pool of Object.values(end.health?.reserves ?? {})) {
    for (const p of pool) position.set(p.id, groupOf(p.position));
  }
  const count = () => ({ gp: 0, cases: 0, exits: 0, noMiss: 0, missed: 0, fivePlus: 0, emergencyGP: 0 });
  const byPosition = { F: count(), D: count(), G: count() };
  // A goalie may finish the night and still miss games, or be replaced
  // without missing the next one. A recall can go back to the minors.
  // Count only actual NHL absences through the end of this regular season.
  const goalieGroup = () => ({ cases: 0, anyMiss: 0, missed: 0, recalls: 0, recallMissed: 0, reliefInjured: 0 });
  const changesMade = goalieGroup(), noChange = goalieGroup();
  const reliefGoalies = new Set(changes.map(c => c.game + '|' + c.exit!.replacement));
  for (const [id, line] of Object.entries({ ...end.stats.regular.skaters, ...end.stats.regular.goalies })) {
    const pos = position.get(id);
    assert.ok(pos, `No position for ${id}`);
    byPosition[pos].gp += line.gp;
    if (id.startsWith('emergency-')) byPosition[pos].emergencyGP += line.gp;
  }
  for (const c of cases) {
    const pos = position.get(c.id);
    assert.ok(pos);
    assert.equal(pos === 'G', c.kind === 'save');
    assert.equal(new Set(c.missed).size, c.missed.length);
    assert.ok(!c.missed.includes(c.game));
    const group = byPosition[pos];
    group.cases++;
    if (c.exit) group.exits++;
    group.missed += c.missed.length;
    if (!c.missed.length) group.noMiss++;
    if (c.missed.length >= 5) group.fivePlus++;
    if (pos === 'G') {
      const replacement = c.exit?.replacement;
      const cohort = replacement ? changesMade : noChange;
      cohort.cases++;
      cohort.missed += c.missed.length;
      if (c.missed.length) cohort.anyMiss++;
      if (c.id.startsWith('emergency-')) {
        cohort.recalls++;
        cohort.recallMissed += c.missed.length;
      }
      if (reliefGoalies.has(c.game + '|' + c.id)) cohort.reliefInjured++;
      if (replacement) {
        teamGames.get(c.team)!.exits++;
        const record = end.results[c.game]!;
        if (record.trimmed) {
          assert.ok(record.relief?.some(([out, entered]) => out === c.id && entered === replacement));
        } else {
          const starter = record.result.goalies.find(g => g.id === c.id && !g.relief);
          assert.ok(starter && starter.saves > 0);
          assert.ok(record.result.goalies.some(g => g.side === starter.side && g.id === replacement && g.relief && g.toi > 0));
        }
      }
    }
  }
  assert.equal(teamGames.size, 32);
  for (const [team, counts] of teamGames) {
    assert.equal(counts.gp, 84, team);
    assert.equal(counts.changes, counts.exits, team);
  }
  assert.equal(byPosition.F.gp + byPosition.D.gp, games * 36);
  assert.equal(byPosition.G.gp, games * 2 + relief);
  assert.equal(byPosition.G.exits, relief);
  assert.equal(changesMade.cases, relief);
  assert.equal(changesMade.reliefInjured, 0);
  assert.equal(changesMade.cases + noChange.cases, byPosition.G.cases);
  assert.equal(changesMade.missed + noChange.missed, byPosition.G.missed);
  assert.equal(changesMade.anyMiss + noChange.anyMiss, byPosition.G.cases - byPosition.G.noMiss);
  assert.equal(byPosition.G.emergencyGP, emergencyStarts + emergencyRelief);
  assert.equal(byPosition.F.emergencyGP + byPosition.D.emergencyGP, minutes.emergency.dressed);
  assert.equal(Object.values(byPosition).reduce((n, p) => n + p.emergencyGP, 0), recalls);
  assert.equal(Object.values(byPosition).reduce((n, p) => n + p.missed, 0), lost);
  assert.equal(Object.values(minutes).reduce((n, p) => n + p.dressed, 0), games * 36);
  if (injuries) assert.equal(new Set(cases.filter(c => c.missed.length).map(c => c.team)).size, 32);
  assert.ok([...skaterTotals(end), ...goalieTotals(end)].every(p => !p.name.startsWith('emergency-')));
  assert.equal(Object.values(minutes).reduce((n, group) => n + group.hits, 0), hits);
  assert.equal(Object.values(minutes).reduce((n, group) => n + group.ppGoals, 0), ppg);
  const per = (n: number) => +(n / games).toFixed(3);
  // PK seconds per game (both benches) = appearances per game × seconds
  // per dressed skater. Include zeros when a player never joined the kill.
  const pk = Object.fromEntries(Object.entries(minutes).map(([key, g]) => [key, {
    dressedPerGame: per(g.dressed), secondsPerGame: per(g.pkSeconds),
    secondsPerDressed: g.dressed ? +(g.pkSeconds / g.dressed).toFixed(3) : null,
    secondsPerUser: g.usedOnPK ? +(g.pkSeconds / g.usedOnPK).toFixed(3) : null,
  }]));
  return { seed, injuries, games, lost, perTeam: lost / 32, perSide: per(lost / 2), cases: cases.length,
    goalieWorkload: { teamGames: 2 * games, substitutionsPerThousandTeamGames: per(500 * relief), changesMade, noChange },
    byPosition, pk, emergencyStarts, emergencyRelief, goalieCasesWithoutChange: byPosition.G.cases - relief,
    relief, exits: departed.length, skaterCases: cases.filter(c => c.kind !== 'save').length,
    exitsByTeam: new Set(departed.map(c => c.team)).size,
    goals: per(goals), shots: per(shots), hits: per(hits), blocks: per(blocks), pim: per(pim),
    pp: +(100 * ppg / pp).toFixed(2), save: +(sv / sa).toFixed(4), recalls, teams: teams.size, seconds: +seconds.toFixed(2),
    cpuSeconds: +((used.user + used.system) / 1e6).toFixed(2),
    minutes, opportunities: pp, conversions: ppg, reserveHits, hitTotal: hits, reserveTime: +(100 * reserveTime / totalTime).toFixed(2) };
}
const seeds = process.argv.slice(2).map(Number);
for (const seed of seeds.length ? seeds : [3, 7, 14]) {
  for (const on of (seed % 2 ? [true, false] : [false, true])) console.log(JSON.stringify(season(seed, on)));
}

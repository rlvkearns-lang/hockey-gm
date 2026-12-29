// node --import tsx apps/game/scripts/check-injuries.ts [seed ...]
// Paired careers, same staff settings and play engine. Count regular season only.
import assert from 'node:assert/strict';
import { coachSetup, newLeague, simUntil, skaterTotals, goalieTotals } from '@hockey/league';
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
  const usage = () => ({ seconds: 0, hits: 0, ppSeconds: 0, pkSeconds: 0, ppGoals: 0 });
  const minutes = { opening: usage(), depth: usage(), emergency: usage() };
  const start = performance.now();
  const cpu = process.cpuUsage();
  let reserveHits = 0, reserveTime = 0, totalTime = 0;
  const end = simUntil(st, setup => {
    const box = simulateQuick(setup);
    games++;
    for (const side of ['home', 'away'] as const) {
      const line = box.team[side];
      goals += line.goals; shots += line.shots; hits += line.hits; blocks += line.blocks;
      pim += line.pim; pp += line.ppOpportunities; ppg += line.ppGoals;
      assert.equal(box.skaters.filter(p => p.side === side).length, 18);
    }
    for (const p of box.skaters) {
      const group = p.id.startsWith('emergency-') ? minutes.emergency : starters.has(p.id) ? minutes.opening : minutes.depth;
      group.seconds += p.toi;
      group.hits += p.hits;
      group.ppSeconds += p.toiPp;
      group.pkSeconds += p.toiSh;
      group.ppGoals += p.ppGoals;
      totalTime += p.toi;
      if (p.id.startsWith('emergency-')) { reserveHits += p.hits; reserveTime += p.toi; }
    }
    for (const g of box.goalies) { sa += g.shotsAgainst; sv += g.saves; }
    for (const p of [...box.skaters, ...box.goalies]) {
      if (p.id.startsWith('emergency-')) { teams.add(setup[p.side].abbr); recalls++; }
    }
    return box;
  }, 'seasonEnd', undefined, { archiveSpecialTeams: true });
  const seconds = (performance.now() - start) / 1000;
  const used = process.cpuUsage(cpu);
  assert.equal(games, 1344);
  const cases = end.health?.cases ?? [];
  const departed = cases.filter(c => c.exit);
  if (injuries) {
    assert.ok(departed.length > 0);
    assert.ok(departed.every(c => c.kind !== 'save' && !c.missed.includes(c.game)));
    assert.ok(departed.every(c => c.exit!.period > c.period ||
      (c.exit!.period === c.period && c.exit!.elapsed >= c.elapsed)));
  } else assert.equal(cases.length, 0);
  const lost = cases.reduce((a, c) => a + c.missed.length, 0);
  if (injuries) assert.equal(new Set(cases.filter(c => c.missed.length).map(c => c.team)).size, 32);
  assert.ok([...skaterTotals(end), ...goalieTotals(end)].every(p => !p.name.startsWith('emergency-')));
  assert.equal(Object.values(minutes).reduce((n, group) => n + group.hits, 0), hits);
  assert.equal(Object.values(minutes).reduce((n, group) => n + group.ppGoals, 0), ppg);
  const per = (n: number) => +(n / games).toFixed(3);
  return { seed, injuries, games, lost, perTeam: lost / 32, perSide: per(lost / 2), cases: cases.length,
    exits: departed.length, skaterCases: cases.filter(c => c.kind !== 'save').length,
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

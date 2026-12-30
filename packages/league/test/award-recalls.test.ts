import { expect, it } from 'vitest';
import { loadFromJson, newLeague, recallsFor, saveToJson, seasonAwards, TUNING, type SkaterSums } from '../src';
import { prepareReserves } from '../src/medical-roster';
import { leagueFile } from './helpers';

// Controlled award race. Generate emergency cover for a short bench, then
// put the full roster back before the ballot, as after medical clearance.
function ballot() {
  const st = newLeague(leagueFile(), 'OTT', 7, { injuries: true });
  const team = st.clubs.find(c => c.id === 'OTT')!;
  prepareReserves(st, { ...team, players: team.players.filter(p => p.position !== 'G' && p.position !== 'C') });
  const pool = st.health!.reserves.OTT!;
  const forward = pool.find(p => p.position === 'C')!, goalie = pool.find(p => p.position === 'G')!;
  st.phase = 'done';
  st.playoffs = { format: 'nhl', round: 4, rounds: 4, order: ['OTT', 'VAN'], champion: 'OTT',
    series: [{ id: 'final', round: 4, conference: null, high: 'OTT', low: 'VAN', highSeed: 'A1', lowSeed: 'P1',
      winsHigh: 4, winsLow: 2, games: [], winner: 'OTT' }] };
  for (const record of Object.values(st.records)) record.ga = 230;
  st.records.OTT!.ga = 190;
  return { st, team, forward, goalie };
}

const line = (gp: number, g: number, club = 'OTT'): SkaterSums => ({
  club, gp, g, a: 0, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: g * 5,
  hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: gp * 750, toiPp: 0, toiSh: 0,
});

it('keeps a returned scorer alongside the roster leader and respects the rookie rule on reload', () => {
  const { st, team, forward } = ballot();
  expect(recallsFor(st, team)).toEqual([]);
  const first = team.players.find(p => p.position === 'C')!;
  st.stats.regular.skaters[first.id] = line(80, 32);
  st.stats.regular.skaters[forward.id] = line(21, 6);
  const result = seasonAwards(loadFromJson(saveToJson(st)));
  expect(result.awards.richard).toMatchObject([{ id: first.id, name: first.name },
    { id: forward.id, name: forward.name, club: 'OTT', line: '6-0-6' }]);
  expect(result.allRookie.some(p => p.id === forward.id)).toBe(true);
  st.gamesBefore[forward.id] = TUNING.awards.calder.maxGames + 1;
  expect(seasonAwards(st).allRookie.some(p => p.id === forward.id)).toBe(false);
});

it('uses playoff appearances only for the playoff race and counts relief appearances toward the regular goalie minimum', () => {
  const { st, goalie, forward } = ballot();
  st.stats.playoffs.goalies[goalie.id] = { club: 'OTT', gp: 1, gs: 0, w: 1, l: 0, otl: 0, ga: 0, sa: 10, sv: 10, so: 0, toi: 960 };
  st.stats.playoffs.skaters[forward.id] = line(2, 1);
  const { awards } = seasonAwards(st);
  expect(awards.smythe.map(p => p.id).sort()).toEqual([forward.id, goalie.id].sort());
  expect([...awards.vezina, ...awards.jennings, ...awards.artRoss]).toEqual([]);
  const gp = TUNING.awards.vezina.minGames;
  const g = st.stats.regular.goalies[goalie.id] = { club: 'OTT', gp: gp - 1, gs: gp - 1, w: 13, l: 9, otl: 2,
    ga: 52, sa: 690, sv: 638, so: 1, toi: (gp - 1) * 3600 };
  expect(seasonAwards(st).awards.jennings).toEqual([]);
  g.gp++; g.toi += 120;
  const eligible = seasonAwards(st).awards;
  expect(eligible.jennings).toMatchObject([{ id: goalie.id, name: goalie.name, club: 'OTT' }]);
  expect(eligible.vezina[0]?.id).toBe(goalie.id);
});

it('ignores an unused, mismatched or unidentified reserve without suppressing a roster player', () => {
  const { st, team, forward, goalie } = ballot();
  const star = team.players.find(p => p.position === 'RW')!;
  st.health!.reserves.OTT!.push({ ...forward, id: star.id });
  st.stats.regular.skaters[star.id] = line(70, 25);
  st.stats.regular.skaters[forward.id] = line(0, 0);
  st.stats.playoffs.skaters[forward.id] = line(3, 2, 'VAN');
  st.stats.playoffs.goalies[goalie.id] = { club: 'VAN', gp: 1, gs: 1, w: 1, l: 0, otl: 0, ga: 0, sa: 30, sv: 30, so: 1, toi: 3600 };
  const result = seasonAwards(st);
  expect(result.awards.artRoss).toMatchObject([{ id: star.id, name: star.name, position: star.position }]);
  expect(result.awards.smythe).toEqual([]);
  expect(seasonAwards({ ...st, health: undefined })).toEqual(result);
});

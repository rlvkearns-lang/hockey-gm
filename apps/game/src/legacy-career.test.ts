import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { careerRows } from './career-rows';
import { playerCard, playerView } from './views-club';

const goalie = 'released-goalie';
const skater = 'retired-skater';

function summer() {
  const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 1, { growth: true });
  st.season = '2028-29';
  st.phase = 'done';
  st.offseason = {
    season: st.season, next: '2029-30', champion: 'VAN', finalist: 'TOR',
    released: [{ id: goalie, name: 'Alex Lane', position: 'G', club: 'VAN', age: 28, overall: 70 }],
    retired: [{ id: skater, name: 'Sam Jones', position: 'C', club: 'VAN', age: 39, overall: 72 }],
    risers: [], fallers: [], rookies: [], resigned: [], holes: [],
  };
  delete st.alumni;
  delete st.careers;
  return st;
}

it('reads a released goalie’s archived wins and save rate without an alumni entry', () => {
  const st = summer();
  st.careers = { [goalie]: { r: [[2027, 'TOR', 4, 2, 1, 1, 100, 10, 0, 14400]], p: [] } };
  const career = playerView(st, goalie).career;
  expect(career.columns).toContain('SV%');
  expect(career.regular.at(-1)?.cells).toEqual(['4', '2', '1', '1', '.900', '2.50', '0']);
});

it('uses the summer release list on the profile and preview when the departure flag is missing', () => {
  const st = summer();
  for (const read of [playerView, playerCard]) {
    expect(read(st, goalie).released).toBe(true);
    expect(read(st, skater).released).toBeUndefined();
  }
});

it('keeps an explicit unsigned departure on both surfaces even with a summer release entry', () => {
  const st = summer();
  st.alumni = { [goalie]: { name: 'Alex Lane', position: 'G', nhlId: 0, club: 'VAN', last: st.season, left: 'unsigned' } };
  for (const read of [playerView, playerCard]) {
    const profile = read(st, goalie);
    expect(profile.unsigned).toBe(true);
    expect(profile.released).toBeUndefined();
  }
});

it('shows a completed goalie season from the stats book without a career archive', () => {
  const st = summer();
  st.stats.regular.goalies[goalie] = {
    club: 'TOR', gp: 2, gs: 2, w: 1, l: 1, otl: 0, sa: 60, ga: 3, sv: 57, so: 1, toi: 7200,
  };
  const cells = ['2', '1', '1', '0', '.950', '1.50', '1'];
  expect(careerRows(st, undefined, goalie).regular).toMatchObject([
    { kind: 'sim', label: '2028-29', team: 'TOR', cells }, { kind: 'total', cells },
  ]);
  expect(st.careers).toBeUndefined();
});

it('counts a missing split season once alongside previous seasons and keeps the archived playoffs', () => {
  const st = summer();
  st.careers = { [skater]: {
    r: [[2027, 'SEA', 10, 3, 1, 0, 0, 20, 9000]],
    p: [[2028, 'VAN', 1, 0, 1, 1, 0, 2, 900]],
  } };
  const part = { club: 'TOR', gp: 2, g: 1, a: 1, pm: 0, pim: 0, s: 4, toi: 1800,
    ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toiPp: 0, toiSh: 0 };
  st.stats.regular.skaters[skater] = { ...part, club: 'VAN', teams: ['TOR'], parts: [part], gp: 5, g: 2, a: 3, s: 9, toi: 4500 };
  const rows = careerRows(st, undefined, skater);
  expect(rows.regular.map(r => [r.label, r.team, r.cells[0], r.cells[3]])).toEqual([
    ['2027-28', 'SEA', '10', '4'], ['2028-29', 'TOR', '2', '2'], ['2028-29', 'VAN', '3', '3'],
    ['2028-29', 'TOT', '5', '5'], ['Career', '', '15', '9'],
  ]);
  expect(rows.playoffs.map(r => r.cells[0])).toEqual(['1', '1']);
});

it('keeps the archived regular season when the stats book also has a line for that year', () => {
  const st = summer();
  st.careers = { [skater]: { r: [[2028, 'VAN', 6, 2, 2, 0, 0, 8, 5400]], p: [] } };
  st.stats.regular.skaters[skater] = { club: 'VAN', gp: 5, g: 1, a: 2, pm: 0, pim: 0, s: 7, toi: 4500,
    ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toiPp: 0, toiSh: 0 };
  expect(careerRows(st, undefined, skater).regular.map(r => [r.kind, r.cells[0]])).toEqual([['sim', '6'], ['total', '6']]);
});

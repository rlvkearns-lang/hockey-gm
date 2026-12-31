import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { careerRows } from './career-rows';

function playoffDebuts(closed: boolean) {
  const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 1, { growth: true });
  const club = st.clubs.find(c => c.id === 'VAN')!;
  const skater = club.players.find(p => p.position !== 'G')!.id;
  const goalie = club.players.find(p => p.position === 'G')!.id;
  club.players = club.players.map(p => ({ ...p, realSeasons: undefined }));
  st.season = '2028-29';
  st.phase = closed ? 'done' : 'playoffs';
  if (closed) st.offseason = {
    season: st.season, next: '2029-30', champion: 'VAN', finalist: 'TOR',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [],
  };
  st.stats.playoffs.skaters[skater] = {
    club: 'VAN', gp: 2, g: 1, a: 2, pm: 1, pim: 2, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0,
    s: 5, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 1800, toiPp: 0, toiSh: 0,
  };
  st.stats.playoffs.goalies[goalie] = {
    club: 'VAN', gp: 1, gs: 1, w: 1, l: 0, otl: 0, ga: 2, sa: 40, sv: 38, so: 0, toi: 3600,
  };
  return { st, skater, goalie };
}

for (const closed of [false, true]) {
  const label = closed ? '2028-29' : 'This season';
  const kind = closed ? 'sim' : 'now';

  it(`counts a playoff-only skater in ${label} and adds his previous playoff games once`, () => {
    const { st, skater } = playoffDebuts(closed);
    st.careers = { [skater]: { r: [], p: [[2027, 'TOR', 3, 1, 0, 0, 0, 4, 2700]] } };
    const rows = careerRows(st, undefined, skater);
    expect(rows.regular).toEqual([]);
    expect(rows.playoffs).toMatchObject([
      { kind: 'sim', label: '2027-28', team: 'TOR' },
      { kind, label, team: 'VAN', cells: ['2', '1', '2', '3', '+1', '5', '15:00', '2'] },
      { kind: 'total', cells: ['5', '2', '2', '4', '+1', '9', '15:00', '2'] },
    ]);
  });

  it(`counts the first goalie start in ${label} without inventing a regular season`, () => {
    const { st, goalie } = playoffDebuts(closed);
    const rows = careerRows(st, undefined, goalie);
    const cells = ['1', '1', '0', '0', '.950', '2.00', '0'];
    expect(rows.regular).toEqual([]);
    expect(rows.playoffs).toMatchObject([{ kind, label, team: 'VAN', cells }, { kind: 'total', cells }]);
  });
}

it('keeps a playoff season already recorded in the summer career book exactly once', () => {
  const { st, goalie } = playoffDebuts(true);
  st.careers = { [goalie]: { r: [], p: [[2028, 'VAN', 1, 1, 0, 0, 40, 2, 0, 3600]] } };
  const rows = careerRows(st, undefined, goalie);
  expect(rows.playoffs.map(r => [r.label, r.cells[0]])).toEqual([['2028-29', '1'], ['Career', '1']]);
});

it('does not infer a missing playoff season after rollover clears the game totals', () => {
  const { st, skater } = playoffDebuts(true);
  st.season = '2029-30';
  st.phase = 'regular';
  st.offseason = null;
  st.stats.playoffs = { skaters: {}, goalies: {} };
  expect(careerRows(st, undefined, skater).playoffs).toEqual([]);
});

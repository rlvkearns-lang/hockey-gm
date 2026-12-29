import { expect, it } from 'vitest';
import { loadFromJson, newLeague, recallsFor, saveToJson } from '@hockey/league';
import { prepareReserves } from '@hockey/league/src/medical-roster';
import { leagueFile } from './league-file';
import { recordsFile } from './records-file';
import { recordsView } from './views-records';
import { playerView } from './views-club';

it('keeps a recalled goalie’s career columns and totals after clearance and reload', () => {
  const st = newLeague(leagueFile, 'OTT', 7, { injuries: true });
  const club = st.clubs.find(c => c.id === st.userClub)!;
  const h = st.health!;
  for (const p of club.players.filter(p => p.position === 'G').slice(1)) {
    h.latest[p.id] = h.cases.length;
    h.cases.push({ id: p.id, name: p.name, team: club.id, season: st.season, game: 'earlier',
      day: 0, period: 1, elapsed: 1, kind: 'save', other: 'shooter', region: 'Lower body',
      diagnosis: 'Groin strain', cleared: 9, missed: [] });
  }
  prepareReserves(st, club);
  const reserve = recallsFor(st, club).find(p => p.position === 'G')!;
  // Two starts and a relief appearance with no decision.
  st.stats.regular.goalies[reserve.id] = {
    club: club.id, gp: 3, gs: 2, w: 1, l: 1, otl: 0, ga: 5, sa: 48, sv: 43, so: 0, toi: 7150,
  };
  const called = playerView(st, reserve.id);
  expect(called.assignment).toBe('Emergency recall');
  expect(called.career.columns).toEqual(['Season', 'Team', 'GP', 'W', 'L', 'OTL', 'SV%', 'GAA', 'SO']);
  const cells = ['3', '1', '1', '0', '.896', '2.52', '0'];
  expect(called.career.regular).toMatchObject([{ team: club.id, cells }, { kind: 'total', cells }]);

  const loaded = loadFromJson(saveToJson({ ...st, day: 9 }));
  const returned = playerView(loaded, reserve.id);
  expect(returned).toMatchObject({ name: reserve.name, position: 'G', assignment: 'Minors' });
  expect(returned.career).toEqual(called.career);

  // Isolate one season to exercise record eligibility with a single win.
  loaded.careers = { [reserve.id]: { r: [[2026, club.id, 3, 1, 1, 0, 48, 5, 0, 7150]], p: [] } };
  const records = recordsView(loaded, { ...recordsFile, season: { ...recordsFile.season, wins: [] } }, undefined);
  expect(records.season.find(s => s.stat === 'wins')!.rows[0]).toMatchObject({
    id: reserve.id, name: reserve.name, team: club.id, value: 1, sim: true,
  });
});

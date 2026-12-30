import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { loadFromJson, newLeague, saveToJson, simUntil, TUNING, type LeagueFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { Client } from './client';
import { addDays } from './format';
import { home, specialTeams } from './views';

type Box = [day: number, home: string, away: string, homeGoals: number, homeChances: number, awayGoals: number, awayChances: number];

// One game per listed day. Leave a future game so the league stays in the regular season.
function season(...boxes: Box[]) {
  let st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
  const slot = (day: number, home: string, away: string) => ({ id: 'g' + day, day, date: addDays(st.start, day), home, away });
  st.schedule = boxes.map(([day, home, away]) => slot(day, home, away));
  st.schedule.push(slot(100, 'VAN', 'EDM'));
  for (const [, , , hg, hc, ag, ac] of boxes) {
    st = simUntil(st, setup => {
      const result = simulateQuick(setup);
      Object.assign(result.team.home, { ppGoals: hg, ppOpportunities: hc });
      Object.assign(result.team.away, { ppGoals: ag, ppOpportunities: ac });
      return result;
    }, 'day', undefined, { archiveSpecialTeams: true });
  }
  return st;
}

describe('Home special teams league ranks', () => {
  it('the game client retains rival counts through Week, Day and reload without changing the results', async () => {
    const file = leagueJson as unknown as LeagueFile;
    const client = new Client({ file, makeWorker: () => { throw new Error('Offline'); } });
    await client.newGame('VAN', 3);   // no offer stops these two Weeks
    for (const stop of ['week', 'week', 'day'] as const) {
      const before = loadFromJson(await client.get({ kind: 'save' }));
      const expected = simUntil(before, simulateQuick, stop, undefined, { archiveSpecialTeams: true });
      await client.sim(stop);
      const json = await client.get({ kind: 'save' });
      expect(json).toBe(saveToJson(expected));
    }
    const saved = await client.get({ kind: 'save' });
    const trimmed = Object.values(loadFromJson(saved).results).filter(g => g.trimmed);
    expect(trimmed.length).toBeGreaterThan(0);
    expect(trimmed.every(g => g.trimmed && g.pp?.length === 4)).toBe(true);
    const ranks = (await client.get({ kind: 'home' })).specialTeams;
    expect(ranks).toMatchObject({ ppRank: expect.any(Number), pkRank: expect.any(Number) });
    await client.load(saved);
    expect((await client.get({ kind: 'home' })).specialTeams).toEqual(ranks);
  }, 60000);

  it('shares a place for equal rates and counts both tied teams ahead of the next team', () => {
    const st = season([0, 'VAN', 'TOR', 1, 4, 1, 5], [1, 'EDM', 'CGY', 2, 8, 2, 10], [2, 'SEA', 'WPG', 2, 5, 0, 3]);
    expect(home(st).specialTeams).toEqual({ goals: 1, chances: 4, allowed: 1, penalties: 5, ppRank: 2, pkRank: 2 });
    expect(specialTeams({ ...st, userClub: 'TOR' })).toMatchObject({ ppRank: 4, pkRank: 4 });
  });

  it('orders rates before rounding them for display', () => {
    // 7/36 and 6/31 both display as 19.4%, but Toronto has the edge on both units.
    const st = season([0, 'TOR', 'VAN', 7, 36, 6, 31]);
    expect(specialTeams(st)).toMatchObject({ ppRank: 2, pkRank: 2 });
  });

  it('combines home and road opportunities and excludes playoff results from the ranks', () => {
    const st = season([0, 'VAN', 'TOR', 1, 1, 0, 3], [1, 'EDM', 'VAN', 1, 2, 0, 3]);
    st.schedule.push({ ...st.schedule[0]!, id: 'R1-G1', round: 1 });
    st.results['R1-G1'] = { ...st.results.g0!, id: 'R1-G1' };
    expect(specialTeams(st)).toStrictEqual({ goals: 1, chances: 4, allowed: 1, penalties: 5, ppRank: 2, pkRank: 2 });
  });

  it('ranks a scoreless unit but leaves a unit with no opportunities unranked', () => {
    expect(specialTeams(season())).toStrictEqual({ goals: 0, chances: 0, allowed: 0, penalties: 0 });
    const st = season([0, 'VAN', 'TOR', 0, 0, 0, 3]);
    expect(specialTeams(st)).toStrictEqual({ goals: 0, chances: 0, allowed: 0, penalties: 3, pkRank: 1 });
    expect(specialTeams({ ...st, userClub: 'TOR' })).toStrictEqual({ goals: 0, chances: 3, allowed: 0, penalties: 0, ppRank: 1 });
  });

  it('keeps both sides of a trimmed rival box through a save and reload', () => {
    const st = season([0, 'EDM', 'CGY', 2, 5, 0, 3], [TUNING.keepFullDays, 'VAN', 'TOR', 1, 4, 1, 5]);
    const loaded = loadFromJson(saveToJson(st));
    expect(loaded.results.g0).toMatchObject({ trimmed: true, pp: [2, 5, 0, 3] });
    expect(home(loaded).specialTeams).toEqual({ goals: 1, chances: 4, allowed: 1, penalties: 5, ppRank: 2, pkRank: 2 });
  });

  it('keeps team totals without league ranks when an old archive lacks rival opportunities', () => {
    const st = season([0, 'EDM', 'CGY', 2, 5, 0, 3], [TUNING.keepFullDays, 'VAN', 'TOR', 1, 4, 1, 5]);
    const archive = st.results.g0!;
    if (!archive.trimmed) throw new Error('Expected a trimmed game');
    delete archive.pp;
    expect(specialTeams(loadFromJson(saveToJson(st)))).toStrictEqual({ goals: 1, chances: 4, allowed: 1, penalties: 5 });
  });

  it('discards malformed opportunity counts instead of ranking from a partial league', () => {
    const st = season([0, 'EDM', 'CGY', 2, 5, 0, 3], [TUNING.keepFullDays, 'VAN', 'TOR', 1, 4, 1, 5]);
    const archive = st.results.g0!;
    if (!archive.trimmed) throw new Error('Expected a trimmed game');
    archive.pp = [2, -1, 0, 3];
    expect(specialTeams(st)).toStrictEqual({ goals: 1, chances: 4, allowed: 1, penalties: 5 });
  });

  it('withholds partial totals when a team box is missing', () => {
    const st = season([0, 'EDM', 'VAN', 1, 5, 2, 4], [1, 'VAN', 'TOR', 1, 4, 1, 5]);
    delete st.results.g0;
    expect(specialTeams(st)).toBeNull();
  });
});

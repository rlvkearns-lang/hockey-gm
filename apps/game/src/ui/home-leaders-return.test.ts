import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, simUntil, type LeagueFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { addDays } from '../format';
import type { HomeView, StatsQuery } from '../protocol';
import { home } from '../views';
import { statsView } from '../views-stats';
import type { App } from './app';
import { homePage } from './home';
import { presetStats, statsPage } from './stats';

const fresh = () => newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);

function summer() {
  const start = fresh();
  start.schedule = [0, 1].map(day => ({
    id: 'g' + day, day, date: addDays(start.start, day), home: 'VAN', away: 'EDM',
  }));
  const st = simUntil(start, simulateQuick, 'day');
  st.schedule = st.schedule.slice(0, 1);
  st.phase = 'done';
  st.offseason = { season: st.season, next: '2027-28', champion: 'VAN', finalist: 'TOR',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  const before = home(st);
  const team = st.clubs.find(c => c.id === 'VAN')!;
  const ids = [before.topScorers[0]!.id, before.teamLeaders.savePct[0]!.id];
  st.freeAgents = team.players.filter(p => ids.includes(p.id)).map(player => ({
    player, from: team.id, day: 0, ask: { years: 1, capHit: 1e6 },
  }));
  team.players = team.players.filter(p => !ids.includes(p.id));
  return { st, before, ids };
}

it('keeps unsigned skater and goalie names, positions, team and results on Home during free agency', () => {
  const { st, before, ids } = summer();
  const after = home(st);
  expect(after.topScorers).toEqual(before.topScorers);
  expect(after.last5.scorers).toEqual(before.last5.scorers);
  for (const key of ['points', 'goals', 'assists', 'savePct'] as const) {
    expect(after.leaders[key]).toEqual(before.leaders[key]);
    expect(after.teamLeaders[key]).toEqual(before.teamLeaders[key]);
  }
  expect(after.teamLeaders.points[0]?.id).toBe(ids[0]);
  expect(after.teamLeaders.savePct[0]?.id).toBe(ids[1]);
});

it('keeps the recorded lines when an older save has no free agent pool', () => {
  const { st, before } = summer();
  delete st.freeAgents;
  const after = home(st);
  const lines = (v: HomeView) => [...v.teamLeaders.points, ...v.teamLeaders.savePct].map(({ id, club, gp, value }) => ({ id, club, gp, value }));
  expect(lines(after)).toEqual(lines(before));
});

it.each([false, true])('keeps the unsigned Home scorer on the same Stats line with position filtering %s', filtered => {
  const { st } = summer();
  const scorer = home(st).topScorers[0]!;
  const view = statsView(st, { who: 'skaters', club: scorer.club, sort: 'p', desc: true, page: 0,
    playoffs: false, pos: filtered ? scorer.position : undefined });
  expect(view.rows.find(row => row.id === scorer.id)).toMatchObject(scorer);
});

it('keeps the unsigned Home goalie’s name, team, shots and saves in Stats', () => {
  const { st } = summer();
  const { id, name, club, gp } = home(st).teamLeaders.savePct[0]!;
  const { sa, sv, ga, w } = st.stats.regular.goalies[id]!;
  const view = statsView(st, { who: 'goalies', club, sort: 'savePct', desc: true, page: 0, playoffs: false });
  expect(view.rows.find(row => row.id === id)).toMatchObject({ id, name, club, gp, sa, saves: sv, ga, w });
});

function unsignedRookies(age = 25, priorGames = 25) {
  const { st, before } = summer();
  // Only the two unsigned players qualify. The summer career totals include this season's game.
  st.careerBase = {};
  for (const team of st.clubs) for (const p of team.players) st.careerBase[p.id] = [100, 0, 0];
  for (const entry of st.freeAgents!) {
    const { player } = entry;
    entry.player = { ...player, age };
    const line = st.stats.regular.skaters[player.id] ?? st.stats.regular.goalies[player.id]!;
    st.careerBase[player.id] = [priorGames + line.gp, 0, 0];
    st.gamesBefore[player.id] = priorGames + line.gp;
  }
  const rookies = (who: StatsQuery['who']) => statsView(st, {
    who, club: 'VAN', sort: who === 'skaters' ? 'p' : 'w', desc: true, page: 0, playoffs: false, rookies: true,
  }).rows;
  return { st, before, rookies };
}

it('keeps the unsigned rookie on both Home scoring boards for the season just played', () => {
  const { st, before } = unsignedRookies();
  const after = home(st);
  expect(after.leaders.rookies).toEqual([before.teamLeaders.points[0]]);
  expect(after.teamLeaders.rookies).toEqual(after.leaders.rookies);
});

it.each(['skaters', 'goalies'] as const)('keeps unsigned rookie %s in Stats with and without career totals', who => {
  const { st, before, rookies } = unsignedRookies();
  const { id, name, club, gp } = who === 'skaters' ? before.topScorers[0]! : before.teamLeaders.savePct[0]!;
  expect(rookies(who)).toMatchObject([{ id, name, club, gp }]);
  delete st.careerBase;
  expect(rookies(who).find(row => row.id === id)).toMatchObject({ id, name, club, gp });
});

it.each([[26, 25], [25, 26]])('excludes unsigned veterans at age %i with %i prior games', (age, games) => {
  const { st, rookies } = unsignedRookies(age, games);
  expect(home(st).leaders.rookies).toEqual([]);
  expect(rookies('skaters')).toEqual([]);
  expect(rookies('goalies')).toEqual([]);
});

it('preserves roster identities and recorded stats when the free agent pool is absent', () => {
  const { st, before } = summer();
  delete st.freeAgents;
  const view = statsView(st, { who: 'skaters', club: 'VAN', sort: 'p', desc: true, page: 0, playoffs: false });
  const { id, club, gp, p } = before.topScorers[0]!;
  expect(view.rows.find(row => row.id === id)).toMatchObject({ id, club, gp, p });
  expect(view.rows[1]).toMatchObject(before.topScorers[1]!);
});

async function jump(scoring: HomeView['scoring'], modified = false, heading?: string, keys: MouseEventInit = {}) {
  const st = fresh();
  const v = home(st);
  // A team that missed the playoffs still has a regular-season scoring board.
  v.summary.phase = 'playoffs';
  v.scoring = scoring;
  let query: StatsQuery | undefined;
  const app = { summary: v.summary, client: { get: async (view: { kind: string; query?: StatsQuery }) => {
    if (view.kind === 'home') return v;
    if (view.kind === 'clubs') return [];
    query = view.query!;
    return statsView(st, query);
  } } } as unknown as App;
  presetStats({ who: 'skaters', club: 'VAN', rookies: true, sort: 'g' }, scoring !== 'playoffs');
  const root = document.createElement('div');
  await homePage(app, root);
  const link = root.querySelector<HTMLAnchorElement>(heading ?? '.home-jumps a[href^="#/stats"]')!;
  if (heading) expect(link.getAttribute('href')).toBe('#/stats/skaters');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: modified, ...keys });
  link.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(false);
  await statsPage(app, document.createElement('div'), []);
  return query;
}

it.each(['regular', 'playoffs'] as const)('League leaders opens all skaters by points for the %s board', async scoring => {
  expect(await jump(scoring)).toMatchObject({
    who: 'skaters', club: undefined, rookies: undefined, sort: 'p', desc: true, page: 0, playoffs: scoring === 'playoffs',
  });
});

it('a modified League leaders click leaves the current Stats filters untouched', async () => {
  expect(await jump('playoffs', true)).toMatchObject({ club: 'VAN', rookies: true, sort: 'g', playoffs: false });
});

for (const { title, selector, club, playoffs } of [
  { title: 'team scoring', selector: '.home-grid .col .panel-head a[href^="#/stats"]', club: 'VAN', playoffs: false },
  { title: 'league scoring', selector: '.leaders .board:first-child h2 a', club: undefined, playoffs: true },
]) {
  it.each(['ctrlKey', 'metaKey', 'shiftKey'])(`leaves Stats untouched on a %s click on ${title}`, async key => {
    expect(await jump('playoffs', false, selector, { [key]: true })).toMatchObject({
      club: 'VAN', rookies: true, sort: 'g', playoffs: false,
    });
  });

  it(`opens ${title} for the board's season on ordinary activation`, async () => {
    expect(await jump('playoffs', false, selector)).toMatchObject({
      who: 'skaters', club, rookies: undefined, sort: 'p', desc: true, page: 0, playoffs,
    });
  });
}

import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import type { StatsQuery, StatsView } from '../protocol';
import { home } from '../views';
import { statsView } from '../views-stats';
import type { App } from './app';
import { homePage } from './home';
import { statsPage } from './stats';

async function open(team: boolean, qualified = false, playoffs = false) {
  const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
  st.records.VAN!.gp = 20;
  const goalie = (club: string, gp: number, sv: number) => ({
    club, gp, gs: gp, w: 0, l: gp, otl: 0, ga: 100 - sv, sa: 100, sv, so: 0, toi: gp * 3600,
  });
  // 6 GP on Home, 4 GP by default on Stats. The team's fallback includes both goalies.
  st.stats.regular.goalies = { a: goalie('TOR', 12, 90), b: goalie('VAN', qualified ? 7 : 4, 95), c: goalie('VAN', 2, 98) };
  st.stats.playoffs.goalies = { a: goalie('TOR', 2, 91) };
  const v = home(st);
  v.summary.phase = 'playoffs';
  if (playoffs) {
    v.scoring = 'playoffs';
    v.goalieMinGp = { league: 1, team: 1 };
  }
  let result: StatsView;
  const app = { summary: v.summary, client: { get: async (view: { kind: string; query?: StatsQuery }) => {
    if (view.kind === 'home') return v;
    if (view.kind === 'clubs') return [{ id: 'VAN', name: 'Vancouver' }];
    result = statsView(st, view.query!);
    return result;
  } } } as unknown as App;
  const dashboard = document.createElement('div');
  await homePage(app, dashboard);
  const heading = dashboard.querySelector<HTMLAnchorElement>('.leaders h2 a[href="#/stats/goalies"]')!;
  heading.closest('.board')!.querySelectorAll<HTMLButtonElement>('.dot')[team ? 1 : 0]!.click();
  heading.click();
  const root = document.createElement('div');
  const tab = async (name: string) => {
    root.replaceChildren();
    await statsPage(app, root, [name]);
  };
  await tab('goalies');
  const change = async (id: string, value: string) => {
    const field = root.querySelector<HTMLInputElement | HTMLSelectElement>('#st-' + id)!;
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await Promise.resolve();
  };
  return { app, v, change, tab, stats: () => result };
}

it.each([
  { team: false, qualified: false, min: 6 },
  { team: true, qualified: true, min: 6 },
  { team: true, qualified: false, min: 1 },
])('Save % opens the same goalies as Home (team $team, qualifier $qualified)', async ({ team, qualified, min }) => {
  const { v, stats } = await open(team, qualified);
  expect(stats().query).toMatchObject({ minGp: min, playoffs: false, sort: 'savePct', club: team ? 'VAN' : undefined });
  expect(stats().rows.map(r => r.id)).toEqual((team ? v.teamLeaders : v.leaders).savePct.map(r => r.id));
});

it('leaves the team fallback behind when switching to all teams', async () => {
  const { change, stats } = await open(true);
  await change('club', '');
  expect(stats().query.minGp).toBe(4);
});

it('keeps the board cutoff on return until the game advances', async () => {
  const { app, tab, stats } = await open(false);
  await tab('goalies');
  expect(stats().query.minGp).toBe(6);
  app.summary = { ...app.summary!, season: '2027-28' };
  await tab('goalies');
  expect(stats().query.minGp).toBe(4);
});

it('clears the team fallback after a change of club in Skaters', async () => {
  const { tab, change, stats } = await open(true);
  await tab('skaters');
  await change('club', '');
  await tab('goalies');
  expect(stats().query.minGp).toBe(4);
});

it('does not apply a playoff cutoff to the regular season or override a manual minimum', async () => {
  const { change, stats } = await open(false, false, true);
  expect(stats().query).toMatchObject({ playoffs: true, minGp: 1 });
  await change('phase', 'regular');
  expect(stats().query.minGp).toBe(4);
  await change('min', '8');
  await change('phase', 'playoffs');
  expect(stats().query.minGp).toBe(8);
});

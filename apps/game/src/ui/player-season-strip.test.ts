import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { playerView } from '../views-club';
import type { App } from './app';
import { clubName } from './dom';
import { playerPage } from './player';

const state = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
const team = state.clubs.find(c => c.id === 'VAN')!;
const skater = team.players.find(p => p.position !== 'G')!.id;
const goalie = team.players.find(p => p.position === 'G')!.id;
const sk = { club: 'VAN', gp: 30, g: 8, a: 9, pm: 1, pim: 4, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0,
  s: 60, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 30000, toiPp: 0, toiSh: 0 };
const gl = { club: 'VAN', gp: 10, gs: 10, w: 7, l: 3, otl: 0, ga: 24, sa: 300, sv: 276, so: 1, toi: 36000 };

async function profile(id: string, traded: boolean, postseason = false) {
  const regular = {
    skaters: { [skater]: traded ? { ...sk, teams: ['TOR'], parts: [{ ...sk, club: 'TOR', gp: 20, g: 5, a: 6, toi: 20000, s: 40 }] } : sk },
    goalies: { [goalie]: traded ? { ...gl, teams: ['TOR'] } : gl },
  };
  const playoffs = postseason ? { skaters: {}, goalies: { [goalie]: { ...gl, gp: 2, gs: 2, w: 2, l: 0, ga: 3, sa: 60, sv: 57, toi: 7200 } } } : state.stats.playoffs;
  const view = playerView({ ...state, stats: { regular, playoffs } }, id);
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [id]);
  expect(root.querySelector('.pl-bio')!.textContent).toContain(clubName('VAN'));
  return root;
}

it('labels a split regular season with the same TOT as Career and keeps the combined numbers', async () => {
  const root = await profile(skater, true);
  expect(root.querySelector('.career-now')!.textContent).toContain('TOT');
  expect(root.querySelector('.strip-team b')!.textContent).toBe('TOT');
  expect(root.querySelector('.pl-strip')!.textContent).toContain('GP30G8A9PTS17');
});

it('labels combined goalie totals even when the save lacks individual team parts', async () => {
  const root = await profile(goalie, true);
  expect(root.querySelector('.strip-team b')!.textContent).toBe('TOT');
  expect(root.querySelector('.pl-strip')!.textContent).toContain('SV%.920GAA2.40');
});

it('keeps the team on a single-team season and on playoff numbers after a trade', async () => {
  expect((await profile(skater, false)).querySelector('.strip-team b')!.textContent).toBe('VAN');
  const root = await profile(goalie, true, true);
  expect(root.querySelector('.strip-team b')!.textContent).toBe('VAN');
  expect(root.querySelector('.pl-strip')!.textContent).toContain('SV%.950GAA1.50');
});

it('links each team behind an unsigned player’s combined line and keeps the asking terms', async () => {
  const view = playerView(state, skater);
  const unsigned = { ...view, club: '', mine: false, deployment: undefined, teams: ['TOR', 'VAN'],
    freeAgent: { from: 'VAN', ask: { years: 2, capHit: 3_000_000 } } };
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => unsigned }, summary: null } as unknown as App, root, [skater]);
  const teams = root.querySelectorAll<HTMLAnchorElement>('.pl-facts .teams-season a');
  expect([...teams].map(a => a.hash)).toEqual(['#/club/TOR', '#/club/VAN']);
  expect(root.querySelector('.pl-facts')!.textContent).toContain('Asks');
  expect(root.querySelector('.pl-facts')!.textContent).toContain('Last team');
  expect(root.querySelector('.pl-facts')!.textContent).not.toContain('Next game');
});

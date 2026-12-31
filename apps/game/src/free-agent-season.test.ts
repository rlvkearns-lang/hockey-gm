import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, simUntil, type LeagueFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { addDays } from './format';
import { playerCard, playerView } from './views-club';
import { playerPage } from './ui/player';
import type { App } from './ui/app';

function summer() {
  const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
  st.phase = 'done';
  st.offseason = { season: st.season, next: '2027-28', champion: 'VAN', finalist: 'TOR',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  const team = st.clubs.find(c => c.id === 'VAN')!;
  const skater = team.players.find(p => p.position !== 'G')!;
  const goalie = team.players.find(p => p.position === 'G')!;
  const idle = { ...skater, id: 'other' };
  team.players = team.players.filter(p => p !== skater && p !== goalie);
  const ask = { years: 2, capHit: 2_000_000 };
  st.freeAgents = [idle, skater, goalie].map(player => ({ player, from: team.id, day: 0, ask }));
  st.stats.regular.skaters[skater.id] = { club: 'VAN', teams: ['SEA'], gp: 20, g: 4, a: 6, pm: 1, pim: 4,
    ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 36, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0,
    toi: 12000, toiPp: 0, toiSh: 0 };
  st.stats.regular.goalies[goalie.id] = { club: 'VAN', gp: 2, gs: 2, w: 1, l: 1, otl: 0, ga: 6, sa: 60, sv: 54, so: 0, toi: 7200 };
  st.stats.playoffs.goalies[goalie.id] = { club: 'VAN', gp: 1, gs: 1, w: 1, l: 0, otl: 0, ga: 2, sa: 40, sv: 38, so: 0, toi: 3600 };
  return { st, skater, goalie, idle, ask };
}

async function strip(view: ReturnType<typeof playerView>) {
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [view.id]);
  expect(root.querySelector('.pl-bio')!.textContent).toContain('Free agent');
  return root.querySelector('.pl-strip')?.textContent;
}

it('keeps a split season on the unsigned player profile without making him a roster member', async () => {
  const { st, skater, ask } = summer();
  const view = playerView(st, skater.id);
  expect(view).toMatchObject({ club: '', mine: false, slot: null, freeAgent: { ask, from: 'VAN' },
    teams: ['SEA', 'VAN'], regular: { name: skater.name, position: skater.position, club: 'VAN', gp: 20, p: 10 }, playoffs: null });
  expect(await strip(view)).toContain('TOTGP20G4A6P10');
});

it('shows the recorded playoff team and goalie numbers on the unsigned player profile', async () => {
  const { st, goalie } = summer();
  const view = playerView(st, goalie.id);
  expect(view).toMatchObject({ club: '', regular: { gp: 2 }, playoffs: { name: goalie.name, club: 'VAN', gp: 1, saves: 38 } });
  expect(await strip(view)).toContain('PlayoffsVANGP1W1L0OT0SV38SV%.950GAA2.00');
});

it('uses the finished regular season on unsigned skater and goalie cards alongside asking terms', () => {
  const { st, skater, goalie, ask } = summer();
  expect(playerCard(st, skater.id)).toMatchObject({ club: '', freeAgent: { ask }, season: { gp: 20, g: 4, a: 6, p: 10 } });
  expect(playerCard(st, goalie.id)).toMatchObject({ club: '', freeAgent: { ask }, season: { gp: 2, w: 1, svPct: '.900', gaa: '3.00' } });
});

it('never borrows a namesake’s games for an unsigned player', async () => {
  const { st, idle } = summer();
  const view = playerView(st, idle.id);
  expect(view).toMatchObject({ regular: null, playoffs: null });
  expect(view.teams).toBeUndefined();
  expect(await strip(view)).toBeUndefined();
  expect(playerCard(st, idle.id).season).toBeNull();
});

it('keeps only saved appearances in a free agent’s game log, with the actual opponent and result', () => {
  const start = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
  start.schedule = [0, 1].map(day => ({ id: 'g' + day, day, date: addDays(start.start, day), home: 'VAN', away: 'EDM' }));
  const st = simUntil(start, simulateQuick, 'day');
  const team = st.clubs.find(c => c.id === 'VAN')!;
  const player = team.players.find(p => st.stats.regular.skaters[p.id]?.gp)!;
  const before = playerView(st, player.id).log;
  expect(before).toMatchObject([{ id: 'g0', opp: 'EDM', home: true }]);
  st.phase = 'done';
  st.offseason = { season: st.season, next: '2027-28', champion: 'VAN', finalist: 'TOR',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  team.players = team.players.filter(p => p.id !== player.id);
  st.freeAgents = [{ player, from: team.id, day: 0, ask: { years: 1, capHit: 1_000_000 } }];
  expect(playerView(st, player.id).log).toEqual(before);
  st.results.g0 = { id: 'g0', trimmed: true, result: st.results.g0!.result };
  expect(playerView(st, player.id)).toMatchObject({ log: [], logCovers: 'recent', regular: { gp: 1 } });
});

it('shows playoff context on unsigned Game log links without losing the calendar date', async () => {
  const { st, goalie } = summer();
  const view = playerView(st, goalie.id);
  const row = { opp: 'SEA', home: true, result: 'W 3–2', outcome: 'W' as const, g: 0, a: 0, plusMinus: 0, shots: 0,
    pim: 0, fights: 0, hits: 0, blocks: 0, toi: 3600, sa: 40, sv: 38, ga: 2, decision: 'W' };
  view.log = [{ ...row, id: 'R1-A-G3', label: 'R1 G3', date: '2027-04-24' },
    { ...row, id: 'g0', label: null, date: '2026-10-06' }];
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [view.id, 'game-log']);
  const links = root.querySelectorAll('.player-log tbody td:first-child a');
  expect(links[0]?.textContent).toContain('R1 G3');
  expect(links[0]?.getAttribute('aria-label')).toBe('R1 G3, Saturday, April 24, 2027');
  expect(links[1]?.textContent).toContain('Tue');
  expect(links[1]?.getAttribute('aria-label')).toBe('Tuesday, October 6, 2026');
});

import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { linesView, playerCard, playerView, rosterView } from './views-club';
import { tradesView } from './views-trade';
import { rig } from './ui/test-rig';

// Both joined Vancouver this summer. The finished season's books stay with Toronto.
function summer(st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7)) {
  st.phase = 'done';
  st.offseason = { season: st.season, next: '2027-28', champion: 'TOR', finalist: 'EDM',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  const players = st.clubs.find(c => c.id === 'VAN')!.players;
  const [skater, idle] = players.filter(p => p.position !== 'G').map(p => p.id);
  const goalie = players.find(p => p.position === 'G')!.id;
  const sk = { club: 'TOR', gp: 4, g: 1, a: 2, pm: 0, pim: 2, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0,
    s: 7, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 3600, toiPp: 120, toiSh: 0 };
  st.stats.regular.skaters[skater!] = { ...sk, teams: ['SEA'] };
  st.stats.playoffs.skaters[skater!] = { ...sk, gp: 2, g: 2, a: 0 };
  st.stats.regular.goalies[goalie] = { club: 'TOR', gp: 2, gs: 2, w: 1, l: 1, otl: 0, ga: 6, sa: 60, sv: 54, so: 0, toi: 7200 };
  st.stats.playoffs.goalies[goalie] = { club: 'TOR', gp: 1, gs: 1, w: 1, l: 0, otl: 0, ga: 2, sa: 40, sv: 38, so: 0, toi: 3600 };
  return { st, skater: skater!, goalie, idle: idle! };
}

it('shows both phases for summer acquisitions on Lineup', () => {
  const { st, skater, goalie } = summer();
  const view = linesView(st);
  expect(view.skaters.find(p => p.id === skater)).toMatchObject({ gp: 4, g: 1, a: 2, points: 3, playoffs: { gp: 2, g: 2, a: 0 } });
  expect(view.goalies.find(p => p.id === goalie)).toMatchObject({ gp: 2, wins: 1, svPct: '.900', gaa: '3.00',
    playoffs: { gp: 1, wins: 1, svPct: '.950', gaa: '2.00' } });
  expect(view.hasPlayoffs).toBe(true);
  expect(view.inPlayoffs).toBe(false);
});

it('uses the same recorded appearances on the new roster, without putting the player on his old roster', () => {
  const { st, skater, goalie } = summer();
  const view = rosterView(st);
  expect(view.rows.find(p => p.id === skater)).toMatchObject({ gp: 4, p: 3, toiPpPerGame: 30, playoffs: { gp: 2, p: 2 } });
  expect(view.rows.find(p => p.id === goalie)).toMatchObject({ gp: 2, savePct: .9, gaa: 3, playoffs: { gp: 1, savePct: .95, gaa: 2 } });
  expect(view.hasPlayoffs).toBe(true);
  expect(rosterView(st, 'TOR').rows.some(p => p.id === skater || p.id === goalie)).toBe(false);
});

it('keeps the profile on the new team and credits only the teams in the finished season', () => {
  const { st, skater, goalie } = summer();
  expect(playerView(st, skater)).toMatchObject({ club: 'VAN', mine: true, teams: ['SEA', 'TOR'],
    regular: { club: 'TOR', gp: 4, p: 3 }, playoffs: { club: 'TOR', gp: 2, p: 2 }, logCovers: 'recent' });
  const keeper = playerView(st, goalie);
  expect(keeper).toMatchObject({ club: 'VAN', mine: true, regular: { club: 'TOR', gp: 2, w: 1 }, playoffs: { club: 'TOR', gp: 1, w: 1 } });
  expect(keeper.teams).toBeUndefined();
});

it('pairs current team and recorded regular season on hover cards', () => {
  const { st, skater, goalie } = summer();
  expect(playerCard(st, skater)).toMatchObject({ club: 'VAN', season: { gp: 4, g: 1, a: 2, p: 3 } });
  expect(playerCard(st, goalie)).toMatchObject({ club: 'VAN', season: { gp: 2, w: 1, svPct: '.900', gaa: '3.00' } });
});

it('leaves an unused player without a season line or playoff games', () => {
  const { st, idle } = summer();
  expect(linesView(st).skaters.find(p => p.id === idle)).toMatchObject({ gp: 0, playoffs: null });
  expect(rosterView(st).rows.find(p => p.id === idle)).toMatchObject({ gp: 0, playoffs: null });
  expect(playerView(st, idle)).toMatchObject({ regular: null, playoffs: null, log: [] });
  expect(playerCard(st, idle).season).toBeNull();
});

it.each(['VAN', 'TOR'])('shows summer acquisitions’ regular-season scoring in the trade picker as %s', userClub => {
  const game = rig();
  game.call({ type: 'new', club: userClub, seed: 7 });
  const { st, skater, idle } = summer(game.handler.state()!);
  const { mine, other } = tradesView(st, userClub === 'VAN' ? 'TOR' : 'VAN');
  const [van, tor] = userClub === 'VAN' ? [mine, other!] : [other!, mine];
  const player = (id: string) => van!.players.find(r => r.asset.kind === 'player' && r.asset.id === id)?.player;
  expect(player(skater)).toMatchObject({ g: 1, a: 2, pts: 3 });
  expect(player(idle)).toMatchObject({ g: 0, a: 0, pts: 0 });
  expect(tor!.players.some(r => r.asset.kind === 'player' && r.asset.id === skater)).toBe(false);
});

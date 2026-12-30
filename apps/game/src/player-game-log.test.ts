import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, TUNING, type LeagueFile, type LeagueState } from '@hockey/league';
import type { SimResult } from '@hockey/sim';
import { addDays } from './format';
import type { App } from './ui/app';
import { playerPage } from './ui/player';
import { playerView } from './views-club';

function season() {
  const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
  st.day = TUNING.keepFullDays + 3;
  st.schedule = [];
  const roster = (team: string) => st.clubs.find(c => c.id === team)!.players;
  return {
    st, skater: roster('VAN').find(p => p.position !== 'G')!.id,
    goalie: roster('VAN').find(p => p.position === 'G')!.id,
    rival: roster('TOR').find(p => p.position !== 'G')!.id,
  };
}

// Retained boxes with a 4–3 home overtime win. Only the appearances under test are listed.
function box(st: LeagueState, day: number, home: string, away: string, id: string, side: 'home' | 'away', role: 'skater' | 'goalie' = 'skater') {
  const game = 'g' + day;
  st.schedule.push({ id: game, day, date: addDays(st.start, day), home, away });
  const totals = { shots: 30, attempts: 50, hits: 0, blocks: 0, giveaways: 0, takeaways: 0, faceoffsWon: 0, pim: 0,
    benchPim: 0, ppOpportunities: 0, ppGoals: 0, shGoals: 0, enGoals: 0 };
  const result: SimResult = {
    team: { home: { ...totals, goals: 4 }, away: { ...totals, goals: 3 } }, shootout: [], penalties: [],
    score: { home: 4, away: 3 }, winner: 'home', decidedIn: 'overtime', periods: 4, goals: [], stars: [], seed: 1,
    skaters: role === 'skater' ? [{ id, side, goals: 1, assists: 2, toi: 1100, attempts: 6, shots: 3, hits: 0, blocks: 1,
      giveaways: 0, takeaways: 0, faceoffsWon: 0, faceoffsLost: 0, plusMinus: 1, pim: 0, fights: 0, ppGoals: 0, ppAssists: 0,
      shGoals: 0, shAssists: 0, gwg: 0, toiPp: 0, toiSh: 0, soAttempts: 0, soGoals: 0 }] : [],
    goalies: role === 'skater' ? [] : [{ id, side, shutout: false, pim: 0, toi: 3660, shotsAgainst: 30, saves: 27, goalsAgainst: 3, decision: 'W' }],
  };
  st.results[game] = { id: game, result };
}

it('reads the skater’s side before a trade to his opponent and includes his other retained appearances', () => {
  const { st, skater } = season();
  box(st, 1, 'VAN', 'TOR', skater, 'away');
  box(st, 4, 'TOR', 'CGY', skater, 'home');
  box(st, 7, 'VAN', 'SEA', skater, 'home');
  expect(playerView(st, skater).log).toMatchObject([
    { id: 'g7', home: true, opp: 'SEA', result: 'W 4-3 OT' },
    { id: 'g4', home: true, opp: 'CGY', result: 'W 4-3 OT' },
    { id: 'g1', home: false, opp: 'VAN', outcome: 'OTL', result: 'L 3-4 OT', g: 1, a: 2 },
  ]);
});

it('keeps a goalie’s result consistent with his decision after joining the other team and skips an unused backup', () => {
  const { st, goalie } = season();
  box(st, 5, 'TOR', 'VAN', goalie, 'home', 'goalie');
  box(st, 7, 'VAN', 'SEA', 'another-goalie', 'home', 'goalie');
  expect(playerView(st, goalie).log).toMatchObject([
    { id: 'g5', home: true, opp: 'VAN', outcome: 'W', decision: 'W', result: 'W 4-3 OT', sa: 30, sv: 27, ga: 3 },
  ]);
});

it('keeps existing rival rows but only adds prior-team games inside the recent window', () => {
  const { st, rival } = season();
  // He played for VAN before joining TOR. Only the first game involved his current team.
  box(st, 1, 'VAN', 'TOR', rival, 'home');
  box(st, 2, 'VAN', 'SEA', rival, 'home');
  box(st, 3, 'VAN', 'MTL', rival, 'home');
  box(st, 5, 'TOR', 'MTL', rival, 'home');
  st.results.g5 = { id: 'g5', trimmed: true, result: st.results.g5!.result };
  const view = playerView(st, rival);
  expect(view.logCovers).toBe('recent');
  expect(view.log).toMatchObject([
    { id: 'g3', home: true, opp: 'MTL' },
    { id: 'g1', home: true, opp: 'TOR' },
  ]);
});

it('distinguishes an incomplete log after a trade from a full season or no appearances', async () => {
  const { st, goalie } = season();
  const profile = async () => {
    const view = playerView(st, goalie);
    const root = document.createElement('div');
    await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [goalie]);
    return { coverage: view.logCovers, overview: root.querySelector('[data-panel=overview]')!.textContent,
      log: root.querySelector('[data-panel=game-log]')!.textContent };
  };
  const empty = await profile();
  expect(empty.coverage).toBe('all');
  expect(empty.log).toContain('No games played yet.');
  const totals = { club: 'VAN', gp: 1, gs: 1, w: 1, l: 0, otl: 0, ga: 3, sa: 30, sv: 27, so: 0, toi: 3660 };
  st.stats.regular.goalies[goalie] = { ...totals, teams: ['TOR'] };
  box(st, 1, 'TOR', 'CGY', goalie, 'home', 'goalie');
  st.results.g1 = { id: 'g1', trimmed: true, result: st.results.g1!.result };
  const missing = await profile();
  expect(missing.coverage).toBe('recent');
  expect(missing.log).toContain('No game logs available');
  st.stats.playoffs.goalies[goalie] = totals;
  box(st, 7, 'VAN', 'SEA', goalie, 'home', 'goalie');
  st.schedule[1]!.round = 1;
  const partial = await profile();
  expect(partial.coverage).toBe('recent');
  expect(partial.overview).toContain('Recent games');
  expect(partial.log).toContain('Available games');
  expect(partial.log).toContain('SEA');
  delete st.stats.regular.goalies[goalie];
  const full = await profile();
  expect(full.coverage).toBe('all');
  expect(full.overview).toContain('Last five');
  expect(full.log).not.toContain('Available games');
});

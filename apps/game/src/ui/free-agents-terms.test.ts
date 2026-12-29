import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { playerCard, playerView } from '../views-club';
import { freeAgentsView } from '../views-market';
import type { App } from './app';
import { freeAgentsPage } from './free-agents';

function market(step: 'season' | 'fa' | 'done') {
  const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7, { growth: true, market: true });
  st.market!.step = step;
  if (step === 'fa') st.market!.day = 1;
  const club = st.clubs.find(c => c.id === 'TOR')!;
  const player = club.players[0]!;
  club.players = club.players.slice(1);
  st.freeAgents = [{ player, from: club.id, day: 0, ask: { years: 4, capHit: 4e6 } }];
  return { st, id: player.id };
}

it.each(['season', 'done', 'fa'] as const)('shows the same offer length on the market, profile and hover card during %s', step => {
  const { st, id } = market(step);
  const { ask } = freeAgentsView(st).rows[0]!;
  expect(ask.years).toBe(step === 'fa' ? 4 : 1);
  expect(playerView(st, id).freeAgent).toEqual({ from: 'TOR', ask });
  expect(playerCard(st, id).freeAgent).toEqual({ from: 'TOR', ask });
  expect(st.freeAgents![0]!.ask.years).toBe(4);
});

it('shows a lost bid as signed with its destination, accepted terms and reason, without a current ask', async () => {
  const { st } = market('fa');
  const other = st.clubs.find(c => c.id === 'EDM')!.players[0]!;
  st.market!.offers = [{ player: other.id, name: other.name, terms: { years: 2, capHit: 3e6 },
    lost: { to: 'EDM', terms: { years: 3, capHit: 3.5e6 }, reason: 'longer' } }];
  const root = document.createElement('div');
  await freeAgentsPage({ client: { get: async () => freeAgentsView(st) } } as unknown as App, root);
  const row = root.querySelector('tr.lost-row')!;
  expect(row.querySelector('.c-status')?.textContent).toBe('Signed');
  expect(row.querySelector('.c-ask')?.textContent).toBe('—');
  expect(row.querySelector('.c-mine')?.textContent).toContain('EDM · 3 yrs · $3.5M · Longer term');
  expect(row.querySelector('.fa-terms, [data-act="sign"]')).toBeNull();
  expect(root.querySelector('tr[data-id]:not(.lost-row) .c-status .bx-ufa')).not.toBeNull();
  const sortAsk = root.querySelector<HTMLButtonElement>('th[data-key="ask"] button')!;
  for (let i = 0; i < 2; i++) {
    sortAsk.click();
    expect(root.querySelector('tr[data-id]')?.classList.contains('lost-row')).toBe(false);
  }
});

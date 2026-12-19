import { expect, it } from 'vitest';
import league from '@hockey/data/league.json';
import prospects from '@hockey/data/prospects.json';
import { estimate, newLeague, staffView, type Deal, type LeagueFile, type ProspectsFile } from '@hockey/league';
import { assetRow, cardOfDeal } from './views-trade';
import { tradeCard } from './ui/trade-card';

it('shows public potential and current stats on a live offer without inventing a scouting visit', () => {
  const st = newLeague(league as unknown as LeagueFile, 'VAN', 3, {
    growth: true, prospects: prospects as unknown as ProspectsFile, market: true, trades: true,
  });
  const p = st.prospects!.find(p => p.club === 'ANA' && p.position !== 'G' && !staffView(st, p).scouted)!;
  const year = Number(st.season.slice(0, 4));
  p.lines = [[year, p.league, 23, 8, 12]];
  const a = { kind: 'prospect' as const, id: p.id };
  const deal: Deal = { from: 'ANA', to: 'VAN', gives: [a], gets: [] };
  const view = cardOfDeal(st, deal, 'open');
  const note = tradeCard(view).querySelector('.tc-prospect')!.textContent;
  expect(note).toBe(assetRow(st, a, 'ANA').sub);
  expect(note).toContain('Est. ' + estimate(p, 'public', st.seed, st.season).stars + '★');
  expect(note).toContain('low confidence');
  expect(note).toContain('23 GP · 8 G · 12 A · 20 PTS');
  expect(staffView(st, p).scouted).toBe(false);
  expect(JSON.stringify(view)).not.toMatch(/"(ceil|level|dev)":/);
  expect(cardOfDeal(st, deal, 'done').prospectNotes).toBeUndefined();
});

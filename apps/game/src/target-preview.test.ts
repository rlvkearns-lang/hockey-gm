import { expect, it } from 'vitest';
import { answer, type Asset, type Deal } from '@hockey/league';
import { rig } from './ui/test-rig';
import { tradeTargets, tradesView } from './views-trade';

it('Find checks an exact salary dump, including a selected sweetener, before asking for payment', () => {
  const r = rig();
  r.call({ type: 'new', club: 'SJS', seed: 7 });
  const st = r.handler.state()!;
  const before = r.call<string>({ type: 'get', view: { kind: 'save' } });
  const matched = new Set<number>();
  for (const t of st.clubs) {
    if (t.id === st.userClub) continue;
    const team = tradesView(st, t.id).other!;
    for (const player of team.players.filter(p => p.value < 0 && !p.blocked)) {
      const packages: Asset[][] = [[player.asset], ...team.picks.filter(p => !p.blocked).map(p => [player.asset, p.asset])];
      for (const gets of packages) {
        if (matched.has(gets.length)) continue;
        const exact: Deal = { from: st.userClub, to: t.id, gives: [], gets };
        if (!answer(st, t.id, exact, { counter: false }).yes) continue;
        const { cards } = tradeTargets(st, t.id, gets);
        expect(cards[0]!.deal).toEqual(exact);
        matched.add(gets.length);
      }
      if (matched.size === 2) break;
    }
    if (matched.size === 2) break;
  }
  expect([...matched].sort()).toEqual([1, 2]);
  expect(r.call({ type: 'get', view: { kind: 'save' } }) === before).toBe(true);
});

it('does not fabricate a free return if the seller or roster rules refuse', () => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  const st = r.handler.state()!;
  const team = tradesView(st, 'ANA').other!;
  const asset = team.players.find(row => row.text === 'Frank Vatrano')!.asset;
  const exact: Deal = { from: st.userClub, to: 'ANA', gives: [], gets: [asset] };
  expect(answer(st, 'ANA', exact, { counter: false }).yes).toBe(false);
  for (const card of tradeTargets(st, 'ANA', [asset]).cards) expect(card.deal.gives.length).toBeGreaterThan(0);
});

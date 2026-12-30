import { expect, it } from 'vitest';
import type { LeagueState } from '@hockey/league';
import { profileHistory } from './views-club';

it('tracks both sides of player trades, newest first, without changing the ledger', () => {
  const man = { kind: 'player', id: '42' };
  const done = [
    { date: '2026-11-01', from: 'VAN', to: 'SEA', gives: [man], gets: [] },
    { date: '2026-12-02', from: 'MTL', to: 'SEA', gives: [], gets: [man] },
    { date: '2026-12-03', from: 'TOR', to: 'OTT', gives: [{ kind: 'pick', id: '42' }], gets: [] },
  ];
  const before = JSON.stringify(done);
  const state = { trade: { done } } as unknown as LeagueState;
  expect(profileHistory(state, '42', 123)).toEqual({
    nhlId: 123,
    moves: [
      { date: '2026-12-02', from: 'SEA', to: 'MTL' },
      { date: '2026-11-01', from: 'VAN', to: 'SEA' },
    ],
  });
  expect(profileHistory(state, '43')).toEqual({ moves: [] });
  expect(JSON.stringify(done)).toBe(before);
});

it('leaves missing history and photo IDs empty in older saves', () => {
  expect(profileHistory({} as LeagueState, '42')).toEqual({ moves: [] });
});

it('shows only this player’s agreements, newest first', () => {
  const first = { id: '42', season: '2026-27', team: 'VAN', years: 1, capHit: 950000 };
  const next = { ...first, season: '2027-28', team: 'SEA' };
  const state = { contractHistory: [first, { ...first, id: '43' }, next] } as LeagueState;
  expect(profileHistory(state, '42').signings).toEqual([next, first]);
  expect(state.contractHistory?.[0]).toBe(first);
});

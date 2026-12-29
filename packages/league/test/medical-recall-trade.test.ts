import { expect, it } from 'vitest';
import { prepareReserves, recallsFor } from '../src/medical-roster';
import { loadFromJson, saveToJson } from '../src/save';
import { newLeague } from '../src/season';
import { makeTrade } from '../src/trade';
import type { LeagueState } from '../src/types';
import { leagueFile, picksFile } from './helpers';

it('keeps the same emergency goalie in a free jersey after a trade and reload', () => {
  const s = newLeague(leagueFile(), 'VAN', 7, {
    growth: true, market: true, trades: true, picks: picksFile(), injuries: true,
  });
  const van = (state: LeagueState) => state.clubs.find(c => c.id === 'VAN')!;
  const club = van(s);
  const h = s.health!;
  for (const p of club.players.filter(p => p.position === 'G').slice(1)) {
    h.latest[p.id] = h.cases.length;
    h.cases.push({ id: p.id, name: p.name, team: club.id, season: s.season, game: 'earlier',
      day: 0, period: 1, elapsed: 1, kind: 'save', other: 'shooter', region: 'Lower body',
      diagnosis: 'Groin strain', cleared: 9, missed: [] });
  }
  prepareReserves(s, club);
  const before = recallsFor(s, club)[0]!;
  const after = makeTrade(s, { from: 'VAN', to: 'ANA',
    gives: [{ kind: 'player', id: '8478465' }], gets: [{ kind: 'player', id: '8483482' }] });
  const arrival = van(after).players.find(p => p.id === '8483482')!;
  expect(arrival.number).toBe(67);
  expect(before.number).toBe(arrival.number);
  const cover = recallsFor(after, van(after))[0]!;
  expect(cover.id).toBe(before.id);
  expect(van(after).players.map(p => p.number)).not.toContain(cover.number);
  expect(recallsFor(s, club)[0]!.number).toBe(67);
  const loaded = loadFromJson(saveToJson(after));
  expect(recallsFor(loaded, van(loaded))).toEqual([cover]);
  expect(recallsFor({ ...loaded, day: 9 }, van(loaded))).toEqual([]);
});

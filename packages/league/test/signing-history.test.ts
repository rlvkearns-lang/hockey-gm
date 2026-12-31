import { expect, it } from 'vitest';
import { loadFromJson, newLeague, nextSeasonLabel, saveToJson } from '../src/index';
import { signTo } from '../src/market';
import { leagueFile } from './helpers';

it('keeps agreed terms after the summer list clears and the save reloads', () => {
  const st = newLeague(leagueFile(), 'VAN', 3, { growth: true, market: true });
  const id = st.clubs.find(c => c.id === 'VAN')!.players[0]!.id;
  const terms = { years: 3, capHit: 3000000 };
  const signed = signTo(st, 'VAN', id, terms, 'resign');
  // Signed during the season, so the deal is for the next one.
  const saved = saveToJson({ ...signed, market: { ...signed.market!, signed: [] } });
  expect(loadFromJson(saved).contractHistory).toEqual([{ id, season: nextSeasonLabel(st.season), team: 'VAN', ...terms }]);
  expect(st.contractHistory).toBeUndefined();
});

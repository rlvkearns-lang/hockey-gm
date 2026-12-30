/** Find a trade for a group of the GM's assets: two men, a man and a pick, a pick alone. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { newLeague, simUntil, type Asset, type LeaguePlayer, type LeagueState, type ProspectsFile } from '../src/index';
import { answer, bestOffers, bestOffersFor, offerFor, offerForAll, ownAssets } from '../src/trade-ai';
import { cannotTrade } from '../src/trade';
import { assetValue } from '../src/trade-value';
import { fakeSim, leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const key = (a: Asset): string => (a.kind === 'pick' ? `k:${a.year}:${a.round}:${a.original}` : `${a.kind}:${a.id}`);
const plainMan = (p: LeaguePlayer): boolean => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && p.expiring !== true;
let st: LeagueState;

beforeAll(() => {
  const s0 = newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, market: true, trades: true, picks: picksFile() });
  st = simUntil(s0, fakeSim(), { date: s0.schedule[640]!.date }, () => {});
}, 120000);

const V = (t: string, a: Asset): number => assetValue(st, t, a);
const men = (): LeaguePlayer[] => st.clubs.find((c) => c.id === 'VAN')!.players.filter(plainMan).sort((a, b) => V('VAN', { kind: 'player', id: b.id }) - V('VAN', { kind: 'player', id: a.id }));
const picks = (): Asset[] => ownAssets(st, 'VAN').filter((a) => a.kind === 'pick');

/** Every offer in the list: legal, the buyer says yes, it gives exactly the group, best first by what VAN makes of it. */
function sound(list: { club: string; deal: { from: string; to: string; gives: Asset[]; gets: Asset[] } }[], group: Asset[]): void {
  let last = Infinity;
  for (const { club, deal } of list) {
    expect(deal.from).toBe('VAN');
    expect(deal.to).toBe(club);
    expect(deal.gives.map(key).sort()).toEqual(group.map(key).sort());
    expect(deal.gets.length).toBeGreaterThan(0);
    expect(cannotTrade(st, deal)).toBeNull();
    expect(answer(st, club, deal)).toEqual({ yes: true });
    const net = deal.gets.reduce((s, a) => s + V('VAN', a), 0) - deal.gives.reduce((s, a) => s + V('VAN', a), 0);
    expect(net).toBeLessThanOrEqual(last + 1e-9);
    last = net;
  }
}

describe('find a trade for a group', () => {
  it('one man alone is the same as before', () => {
    for (const m of men().slice(0, 4)) {
      expect(bestOffersFor(st, [{ kind: 'player', id: m.id }])).toEqual(bestOffers(st, m.id));
      for (const t of ['TOR', 'EDM', 'CHI']) expect(offerForAll(st, 'VAN', t, [{ kind: 'player', id: m.id }], false)).toEqual(offerFor(st, 'VAN', t, m.id, false));
    }
  });

  it('two men: each offer gives both, is legal and a yes for the buyer, best first', () => {
    let seen = 0;
    const list = men();
    for (let i = 0; i + 1 < Math.min(list.length, 8) && seen === 0; i += 2) {
      const group: Asset[] = [{ kind: 'player', id: list[i]!.id }, { kind: 'player', id: list[i + 1]!.id }];
      const found = bestOffersFor(st, group);
      expect(found.length).toBeLessThanOrEqual(5);
      sound(found, group);
      seen += found.length;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a man and a pick: each offer gives both', () => {
    let seen = 0;
    for (const m of men().slice(0, 6)) {
      const group: Asset[] = [{ kind: 'player', id: m.id }, picks()[0]!];
      const found = bestOffersFor(st, group);
      sound(found, group);
      seen += found.length;
      if (seen > 0) break;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a pick alone: offers of picks and prospects, no men', () => {
    const group = [picks()[0]!];
    const found = bestOffersFor(st, group);
    expect(found.length).toBeGreaterThan(0);
    sound(found, group);
    for (const f of found) expect(f.deal.gets.every((a) => a.kind !== 'player')).toBe(true);
  });

  it('nothing for a group with an asset that is not his, or the same asset twice', () => {
    const tor = st.clubs.find((c) => c.id === 'TOR')!.players[0]!;
    const m = men()[0]!;
    expect(bestOffersFor(st, [{ kind: 'player', id: m.id }, { kind: 'player', id: tor.id }])).toEqual([]);
    expect(bestOffersFor(st, [{ kind: 'player', id: m.id }, { kind: 'player', id: m.id }])).toEqual([]);
    expect(bestOffersFor(st, [])).toEqual([]);
  });
});

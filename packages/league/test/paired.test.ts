import { it, expect } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { bestOffers, answerOffer, deadlineDay, loadFromJson, newLeague, saveToJson, tradeDay, type ProspectsFile } from '../src/index';
import { answer } from '../src/trade-ai';
import { blockSale } from '../src/trade-day';
import { makeTrade, cannotTrade } from '../src/trade';
import { fills } from '../src/trade-value';
import { groupOf } from '../src/value';
import { leagueFile, picksFile } from './helpers';

const fresh = () => newLeague(leagueFile(), 'ANA', 3, {
  growth: true, prospects: prospectsJson as unknown as ProspectsFile, market: true, trades: true, picks: picksFile(),
});

it('a deadline call can ask for two separate needs and both players move only on acceptance', () => {
  const st = fresh();
  const roster = st.clubs.find(c => c.id === st.userClub)!.players;
  const day = { ...st, day: deadlineDay(st), seed: 10, trade: { ...st.trade!, block: ['8476316', '8484859'] } };
  const after = tradeDay(day);
  const offer = after.trade!.offers.find(o => o.deal.gets.filter(a => a.kind === 'player').length === 2)!;
  expect(offer).toBeDefined();
  const { deal } = offer;
  const asked = roster.filter(p => deal.gets.some(a => a.kind === 'player' && a.id === p.id));
  expect(new Set(asked.map(p => groupOf(p.position))).size).toBe(2);
  expect(asked.every(p => fills(after, offer.from, p))).toBe(true);
  expect(cannotTrade(after, deal)).toBeNull();
  expect(answer(after, offer.from, deal).yes).toBe(true);
  expect(tradeDay(day).trade!.offers).toEqual(after.trade!.offers);
  const loaded = loadFromJson(saveToJson(after), leagueFile());
  const declined = answerOffer(loaded, offer.id, false);
  const accepted = answerOffer(loaded, offer.id, true);
  for (const p of asked) {
    expect(declined.clubs.find(c => c.players.some(q => q.id === p.id))!.id).toBe(st.userClub);
    expect(accepted.clubs.find(c => c.players.some(q => q.id === p.id))!.id).toBe(offer.from);
  }
}, 30000);

it('a block with only forwards still gets ordinary single-player calls', () => {
  const st = fresh();
  const block = st.clubs.find(c => c.id === st.userClub)!.players.filter(p => groupOf(p.position) === 'F').map(p => p.id);
  const listed = { ...st, trade: { ...st.trade!, block } };
  const calls = block.map((_, i) => {
    let draw = 0;
    return blockSale(listed, () => draw++ === 0 ? (i + .5) / block.length : 0, 'season', () => 1);
  });
  expect(calls.some(c => c !== null)).toBe(true);
  for (const call of calls) if (call) expect(call.deal.gives).toHaveLength(1);
}, 30000);

it('shops one exact package including a pick and keeps the selected salary share on acceptance', () => {
  const st = fresh();
  const team = st.clubs.find(c => c.id === st.userClub)!;
  const pick = st.trade!.picks.find(p => p.owner === team.id && p.round === 4)!;
  const asset = { kind: 'pick' as const, original: pick.original, round: pick.round, year: pick.year };
  const players = team.players.filter(p => p.contract && p.contract.kept === undefined);
  const lead = players.find(p => bestOffers(st, [{ kind: 'player', id: p.id, keep: 0.25 }, asset]).length)!;
  expect(lead).toBeDefined();
  const retained = { kind: 'player' as const, id: lead.id, keep: 0.25 as const };
  const list = bestOffers(st, [retained, asset]);
  expect(list.length).toBeGreaterThan(0);
  for (const { deal, club } of list) {
    expect(deal.gives).toEqual([retained, asset]);
    expect(cannotTrade(st, deal)).toBeNull();
    expect(answer(st, club, deal).yes).toBe(true);
  }
  const { club, deal } = list[0]!;
  const out = makeTrade(st, deal);
  const acquired = out.clubs.find(c => c.id === club)!.players.find(p => p.id === lead.id)!;
  expect(acquired.contract!.capHit).toBe(Math.round(lead.contract!.capHit * 0.75));
  expect(out.trade!.picks.find(p => p.original === pick.original && p.year === pick.year && p.round === pick.round)!.owner).toBe(club);
  expect(bestOffers(st, [retained, { kind: 'player', id: lead.id }])).toEqual([]);
  expect(bestOffers(st, [retained, asset, asset])).toEqual([]);
  expect(bestOffers(st, [retained, { kind: 'player', id: 'missing' }])).toEqual([]);
  const both = players.filter(p => ['8476316', '8484859'].includes(p.id)).map(p => ({ kind: 'player' as const, id: p.id }));
  expect(both).toHaveLength(2);
  const pairs = bestOffers(st, both);
  expect(pairs.length).toBeGreaterThan(0);
  for (const found of pairs) expect(found.deal.gives).toEqual(both);
}, 30000);

it('a retained contract cannot draw three or four firsts in the same bid', () => {
  const st = fresh();
  const top = st.clubs.find(c => c.id === st.userClub)!.players.slice().sort((a,b) => b.overall - a.overall)[0]!;
  const offers = bestOffers(st, [{ kind: 'player', id: top.id, keep: 0.5 }]);
  expect(offers.length).toBeGreaterThan(0);
  for (const { deal } of offers) {
    expect(deal.gets.filter(a => a.kind === 'pick' && a.round === 1).length).toBeLessThanOrEqual(2);
    expect(deal.gives).toEqual([{ kind: 'player', id: top.id, keep: 0.5 }]);
  }
});

import { answer, assetValue, capNext, newLeague, saveToJson } from '@hockey/league';
import { expect, it } from 'vitest';
import type { TradeReply, Views } from './protocol';
import { picksFile } from './picks-file';
import { FILE, noClause, PROS, rig } from './ui/test-rig';
import { gmFactsOf, tradeTargets, tradesView } from './views-trade';

it.each([0, 0.25, 0.5] as const)('keeps Anaheim’s share of Vatrano’s contract (%s) from preview to the signed deal', keep => {
  const r = rig();
  r.call({ type: 'new', club: 'SJS', seed: 3 });
  r.call({ type: 'load', json: noClause(r.call<string>({ type: 'get', view: { kind: 'save' } }), '8478366') });
  const save = () => r.call<string>({ type: 'get', view: { kind: 'save' } });
  const reload = () => r.call({ type: 'load', json: save() });
  const thread = () => r.call<Views['talkThread']>({ type: 'get', view: { kind: 'talkThread', who: 'gm:ANA' } });
  const before = r.handler.state()!;
  const man = before.clubs.find(c => c.id === 'ANA')!.players.find(p => p.name === 'Frank Vatrano')!;
  const player = { kind: 'player', id: man.id, keep } as const;
  const value = Math.round(assetValue(before, 'SJS', player));
  const initial = save();
  const preview = r.call<Views['tradeTargets']>({ type: 'get', view: { kind: 'tradeTargets', team: 'ANA', assets: [player] } });
  expect(save() === initial).toBe(true);
  expect(preview.cards.length).toBeGreaterThan(0);

  const quote = r.call<TradeReply>({ type: 'whatItTakes', player: man.id, keep });
  expect(quote.yes).toBe(true);
  expect(quote.packages).toEqual(preview.cards);
  reload();
  const line = thread().lines.find(l => l.id === quote.said!.id)!;
  const st = r.handler.state()!;
  const facts = gmFactsOf(st, st.talk!.messages.find(m => m.id === line.id)!)!;
  const spoken = man.name + (keep ? ' (' + keep * 100 + '% retained by sender)' : '');
  expect(line.cards!.map(c => c.deal)).toEqual(preview.cards.map(c => c.deal));
  expect(facts.packages!.length).toBe(preview.cards.length);
  for (const [i, card] of preview.cards.entries()) {
    expect(card.deal.gets).toEqual([{ kind: 'player', id: man.id, ...(keep ? { keep } : {}) }]);
    expect(card.values!.gets).toEqual([value]);
    expect(facts.packages![i]!.ours).toEqual([spoken]);
    if (keep === 0) expect(card.deal.gives).toEqual([]);
    if (keep === 0.5) expect(card.deal.gives.length).toBeGreaterThan(0);
  }

  const deal = line.cards![0]!.deal;
  const check = r.call<Views['dealCheck']>({ type: 'get', view: { kind: 'dealCheck', deal } });
  expect(check.problem).toBeNull();
  expect(check.get).toBe(value);
  const result = r.call<TradeReply>({ type: 'proposeTrade', deal });
  expect(result.yes).toBe(true);
  reload();
  const after = r.handler.state()!;
  expect(gmFactsOf(after, after.talk!.messages.find(m => m.id === result.said!.id)!)!.deal!.ours).toEqual([spoken]);
  expect(capNext(after, 'SJS')).toBe(check.cap.mine[1]);
  expect(capNext(after, 'ANA')).toBe(check.cap.other[1]);
  const moved = after.clubs.find(c => c.id === 'SJS')!.players.find(p => p.id === man.id)!;
  expect(moved.contract!.capHit).toBe(Math.round(man.contract!.capHit * (1 - keep)));
  expect(thread().lines.find(l => l.id === line.id)!.cards![0]!.stale).toBe(true);
});

it('prices the chosen share on the same player when a pick joins the request', () => {
  const r = rig();
  r.call({ type: 'new', club: 'SJS', seed: 3 });
  r.call({ type: 'load', json: noClause(r.call<string>({ type: 'get', view: { kind: 'save' } }), '8478366') });
  const st = r.handler.state()!;
  const team = tradesView(st, 'ANA').other!;
  const player = team.players.find(row => row.text === 'Frank Vatrano')!.asset;
  if (player.kind !== 'player') throw Error('No contract');
  const target = { ...player, keep: 0.5 as const };
  const pick = team.picks.find(p => !p.blocked && p.asset.kind === 'pick' && p.asset.round === 7)!.asset;
  const cards = tradeTargets(st, 'ANA', [pick, target]).cards;
  expect(cards.length).toBeGreaterThan(0);
  for (const { deal } of cards) {
    expect(deal.gets).toEqual([target, pick]);
    expect(answer(st, 'ANA', deal, { counter: false }).yes).toBe(true);
  }
});

// The regular rig starts with every team's own picks. Load actual traded
// pick ownership so the available bids match the standalone game.
function sharks() {
  const r = rig();
  const st = newLeague(FILE, 'SJS', 3, {
    growth: true, market: true, trades: true, prospects: PROS, picks: picksFile, talk: true, injuries: true,
  });
  r.call({ type: 'load', json: noClause(saveToJson(st), '8478366') });
  return r;
}

it('lets San Jose keep its first without changing the requested pick or salary split', () => {
  const r = sharks();
  const pick = (year: number, round: number, original = 'SJS') => ({ kind: 'pick', year, round, original } as const);
  const assets = [{ kind: 'player', id: '8478366', keep: 0.5 } as const, pick(2027, 7, 'ANA')];
  const preview = () => r.call<Views['tradeTargets']>({ type: 'get', view: { kind: 'tradeTargets', team: 'ANA', assets } });
  const cards = preview().cards;
  expect(cards.map(c => c.deal.gives)).toEqual([[pick(2028, 2), pick(2029, 3)], [pick(2029, 1)]]);
  const costs = cards.map(({ deal }) => {
    expect(deal.gets).toEqual(assets);
    const check = r.call<Views['dealCheck']>({ type: 'get', view: { kind: 'dealCheck', deal } });
    expect(check.problem).toBeNull();
    return check.give;
  });
  expect(costs[0]).toBeLessThan(costs[1]!);
  expect(r.call<TradeReply>({ type: 'proposeTrade', deal: cards[0]!.deal }).yes).toBe(true);
  r.call({ type: 'load', json: r.call<string>({ type: 'get', view: { kind: 'save' } }) });
  expect(preview().cards).toEqual([]);
  expect(tradesView(r.handler.state()!, 'ANA').mine.picks.map(p => p.asset)).toContainEqual(pick(2029, 1));
});

it('quotes two picks if no single payment covers the requested pair', () => {
  const r = sharks();
  const pick = (year: number, round: number, original = 'SJS') => ({ kind: 'pick', year, round, original } as const);
  const assets = [pick(2027, 1, 'ANA'), pick(2027, 2, 'ANA')];
  const { cards } = tradeTargets(r.handler.state()!, 'ANA', assets);
  expect(cards.map(c => c.deal.gives)).toContainEqual([pick(2028, 1), pick(2029, 1)]);
  expect(cards[0]!.deal.gets).toEqual(assets);
});

import { answer, assetValue, capNext } from '@hockey/league';
import { expect, it } from 'vitest';
import type { TradeReply, Views } from './protocol';
import { rig } from './ui/test-rig';
import { gmFactsOf, tradeTargets, tradesView } from './views-trade';

it.each([0, 0.25, 0.5] as const)('keeps Anaheim’s share of Vatrano’s contract (%s) from preview to the signed deal', keep => {
  const r = rig();
  r.call({ type: 'new', club: 'SJS', seed: 3 });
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

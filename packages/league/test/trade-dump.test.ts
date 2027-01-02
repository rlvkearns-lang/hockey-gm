import { describe, expect, it } from 'vitest';
import { assetValue, capNext, loadFromJson, newLeague, saveToJson, upperFor, type Deal } from '../src/index';
import { answer } from '../src/trade-ai';
import { proposeTalk } from '../src/trade-talk';
import { leagueFile, noClause, picksFile } from './helpers';

describe('the team taking the contract', () => {
  const st = noClause(newLeague(leagueFile(), 'ANA', 3, {
    growth: true, market: true, trades: true, picks: picksFile(), talk: true,
  }), '8478366');
  const player = { kind: 'player', id: '8478366' } as const;
  const dump: Deal = { from: 'ANA', to: 'SJS', gives: [player], gets: [] };

  it('asks for compensation in Talk and still honors the counter after reload', () => {
    expect(upperFor(st) - capNext(st, 'SJS')).toBeGreaterThan(4_571_189);
    expect(assetValue(st, 'SJS', player)).toBeLessThan(0);
    const refused = proposeTalk(st, dump);
    const pick = { kind: 'pick', original: 'ANA', year: 2029, round: 2 };
    expect(refused.answer).toEqual({ yes: false, reason: 'Not enough', counter: pick });
    const saved = loadFromJson(saveToJson(refused.state));
    const deal = saved.talk!.messages.at(-1)!.cards![0]!.deal;
    expect(deal).toEqual({ ...dump, gives: [player, pick] });
    const accepted = proposeTalk(saved, deal);
    expect(accepted.answer.yes).toBe(true);
    expect(accepted.state.trade!.picks).toContainEqual({ original: 'ANA', year: 2029, round: 2, owner: 'SJS' });
    expect(capNext(accepted.state, 'SJS') - capNext(st, 'SJS')).toBe(4_571_189);
  });

  it('judges the salary actually moving, including on an AI cap deal', () => {
    for (const keep of [0, 0.25, 0.5] as const) {
      const deal = { ...dump, gives: [{ ...player, keep }] };
      expect(answer(st, 'SJS', deal, { floor: true }).yes).toBe(keep === 0.5);
      expect(answer(st, 'SJS', deal, { counter: false }).yes).toBe(keep === 0.5);
    }
  });
});

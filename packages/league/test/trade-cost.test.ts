import { describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, type Deal } from '../src/index';
import { answer, whatItTakes } from '../src/trade-ai';
import { proposeTrade } from '../src/trade-gm';
import { askTalk } from '../src/trade-talk';
import { leagueFile, noClause, picksFile } from './helpers';

describe('asking the seller for a price on a cap dump', () => {
  const game = (team = 'SJS') => newLeague(leagueFile(), team, 3, {
    growth: true, market: true, trades: true, picks: picksFile(), talk: true,
  });
  const player = { kind: 'player', id: '8478366' } as const;
  const st = noClause(game(), player.id);
  const full: Deal = { from: 'SJS', to: 'ANA', gives: [], gets: [player] };

  it('quotes the same salary-only deal that Anaheim accepts, including after reload', () => {
    expect(answer(st, 'ANA', full)).toEqual({ yes: true });
    expect(whatItTakes(st, player.id)).toEqual([full]);
    const ask = askTalk(st, player.id);
    expect(ask.packages).toEqual([full]);
    const saved = loadFromJson(saveToJson(ask.state));
    const card = saved.talk!.messages.at(-1)!.cards![0]!;
    expect(card.deal).toEqual(full);
    const accepted = proposeTrade(saved, card.deal);
    expect(accepted.answer).toEqual({ yes: true });
    expect(accepted.state.clubs.find(c => c.id === 'SJS')!.players.some(p => p.id === player.id)).toBe(true);
    expect(accepted.state.trade!.picks).toEqual(st.trade!.picks);
  });

  it('re-prices the same man if Anaheim must pay half and records the exact terms', () => {
    const gets = [{ ...player, keep: 0.5 as const }];
    expect(answer(st, 'ANA', { ...full, gets }).yes).toBe(false);
    const ask = askTalk(st, player.id, 0.5);
    if (typeof ask.packages === 'string') throw new Error(ask.packages);
    expect(ask.packages.length).toBeGreaterThan(0);
    expect(ask.state.talk!.messages.at(-2)!.text).toContain('50%');
    expect(ask.state.talk!.messages.at(-1)!.cards!.map(c => c.deal)).toEqual(ask.packages);
    for (const deal of ask.packages) {
      expect(deal.gets).toEqual(gets);
      expect(deal.gives.length).toBeGreaterThan(0);
      expect(proposeTrade(ask.state, deal).answer).toEqual({ yes: true });
    }
  });

  it('does not offer a salary-only deal when the buyer needs room under the cap', () => {
    const buyer = game('CBJ');
    const deal = { ...full, from: buyer.userClub };
    expect(answer(buyer, 'ANA', deal)).toEqual({ yes: false, reason: 'No cap room' });
    const offers = whatItTakes(buyer, player.id);
    if (typeof offers === 'string') expect(offers).toBe('Over the cap');
    else {
      expect(offers.length).toBeGreaterThan(0);
      for (const offer of offers) {
        expect(offer.gives.length).toBeGreaterThan(0);
        expect(answer(buyer, 'ANA', offer)).toEqual({ yes: true });
      }
    }
  });

  it('respects a blocked destination and rejects malformed shares without making a call', () => {
    expect(whatItTakes(game('SJS'), player.id)).toBe('He will not waive');
    for (const keep of [-1, 0.105, 0.51, 1, NaN]) {
      const result = askTalk(st, player.id, keep);
      expect(result.state).toBe(st);
      expect(result.packages).toBe('Not his');
    }
  });
});

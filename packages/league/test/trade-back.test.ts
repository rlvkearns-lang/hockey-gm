/** Saying something back to another GM's offer: what can be said, what he makes of it, and that what he answers is what his team would do. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { answerOfferTalk, backRows, cardState, gmId, newLeague, offersNow, piecesOf, sayBack, simUntil, threadOf, type LeagueState, type ProspectsFile, type TradeOffer } from '../src/index';
import { answer, offerFor } from '../src/trade-ai';
import { offerSaid } from '../src/trade-talk';
import { cannotTrade, tradeStamp } from '../src/trade';
import { fakeSim, leagueFile } from './helpers';

let base: LeagueState;
const given: { st: LeagueState; offer: TradeOffer }[] = [];
beforeAll(() => {
  base = simUntil(newLeague(leagueFile(), 'VAN', 5, { growth: true, prospects: prospectsJson as unknown as ProspectsFile, market: true, trades: true, talk: true }), fakeSim(), { date: '2026-12-01' });
  base = { ...base, trade: { ...base.trade!, offers: [] } };
  const mine = base.clubs.find((c) => c.id === base.userClub)!;
  for (const c of base.clubs) {
    if (c.id === base.userClub || given.length >= 24) continue;
    for (const p of mine.players) {
      const made = offerFor(base, base.userClub, c.id, p.id, false);
      if (made === null) continue;
      const offer: TradeOffer = { id: base.trade!.next, from: c.id, deal: { from: c.id, to: base.userClub, gives: made.deal.gets, gets: made.deal.gives }, day: tradeStamp(base), until: tradeStamp(base) + 3 };
      given.push({ offer, st: offerSaid({ ...base, trade: { ...base.trade!, next: offer.id + 1, offers: [offer] } }, offer) });
      break;
    }
  }
}, 240000);

const last = (st: LeagueState, team: string) => threadOf(st, gmId(team)).at(-1)!;

describe('saying something back', () => {
  it('there is something to say to an open offer, and nothing without one', () => {
    expect(given.length).toBeGreaterThan(10);
    for (const { st, offer } of given) {
      const keys = backRows(st, offer.from).map((r) => r.key);
      expect(keys).toEqual(expect.arrayContaining(['more', 'ask', 'why', 'other', 'wait']));
      expect(piecesOf(st, offer.from).length).toBeGreaterThan(3);
      expect(backRows(answerOfferTalk(st, offer.id, false), offer.from)).toEqual([]);
    }
    expect(backRows(base, 'TOR')).toEqual([]);
    expect(() => sayBack(base, 'gm:TOR', 'more')).toThrow('Nothing to say');
  });

  it('asked for more, some add to it and some do not; what they add they would really give', () => {
    let better = 0, firm = 0;
    for (const { st, offer } of given) {
      const out = sayBack(st, gmId(offer.from), 'more'), now = offersNow(out);
      expect(now).toHaveLength(1);
      expect(last(out, offer.from).from).toBe('them');
      expect(backRows(out, offer.from).some((r) => r.key === 'more')).toBe(false);
      if (now[0]!.id === offer.id) { firm++; expect(now[0]!.deal).toEqual(offer.deal); continue; }
      better++;
      expect(now[0]!.deal.gives.length).toBe(offer.deal.gives.length + 1);
      expect(now[0]!.until).toBe(offer.until);
      expect(answer(out, offer.from, now[0]!.deal, { counter: false }).yes).toBe(true);
      // The old card no longer stands; the new one does.
      const cards = threadOf(out, gmId(offer.from)).filter((m) => m.kind === 'offer').slice(-2);
      expect(cards.map((m) => cardState(out, m))).toEqual(['lapsed', 'open']);
      expect(offersNow(answerOfferTalk(out, now[0]!.id, true))).toHaveLength(0);
    }
    expect(better).toBeGreaterThan(0);
    expect(firm).toBeGreaterThan(0);
  });

  it('asked for a piece of his, he puts it in, wants something for it, or says no', () => {
    let changed = 0, no = 0;
    for (const { st, offer } of given) for (const x of piecesOf(st, offer.from).filter((_, i) => i % 4 === 0)) {
      const out = sayBack(st, gmId(offer.from), x.key), now = offersNow(out)[0]!;
      if (now.id === offer.id) { no++; expect(last(out, offer.from).kind).toBe('answer'); continue; }
      changed++;
      expect(now.deal).not.toEqual(offer.deal);
      expect(cannotTrade(out, now.deal)).toBeNull();
      expect(answer(out, offer.from, now.deal, { counter: false }).yes).toBe(true);
    }
    expect(changed).toBeGreaterThan(0);
    expect(no).toBeGreaterThan(0);
  });

  it('not him: he asks about another man, or the offer is gone', () => {
    for (const { st, offer } of given) {
      const out = sayBack(st, gmId(offer.from), 'other'), now = offersNow(out), man = offer.deal.gets.find((a) => a.kind === 'player')! as { id: string };
      if (now.length === 0) { expect(backRows(out, offer.from)).toEqual([]); continue; }
      expect(now[0]!.deal.gets.some((a) => a.kind === 'player' && a.id === man.id)).toBe(false);
      expect(answer(out, offer.from, now[0]!.deal, { counter: false }).yes).toBe(true);
    }
  });

  it('why has a reason and changes nothing; asking for time keeps it open longer, once; he does not talk forever', () => {
    for (const { st, offer } of given) {
      const who = gmId(offer.from), why = sayBack(st, who, 'why');
      expect(offersNow(why)[0]!.deal).toEqual(offer.deal);
      expect(last(why, offer.from).text.length).toBeGreaterThan(8);
      const wait = sayBack(why, who, 'wait');
      expect(offersNow(wait)[0]!.until).toBeGreaterThanOrEqual(offer.until);
      expect(() => sayBack(wait, who, 'wait')).toThrow('Nothing to say');
      let s = wait;
      for (let i = 0; i < 8; i++) { const r = backRows(s, offer.from).find((x) => x.pick !== true); if (r !== undefined) s = sayBack(s, who, r.key); }
      expect(offersNow(s)[0]?.said?.length ?? 4).toBeLessThanOrEqual(4);
    }
  });
});

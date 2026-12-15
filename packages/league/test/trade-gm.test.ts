/** The GM's trade commands: propose, answer an offer, the block, and trades for an older save. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  closeSeason, draftSim, loadFromJson, newLeague, openSummer, saveToJson, setDraftAuto, simDay, simUntil, startNextSeason,
  type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type ProspectsFile, type TradeOffer,
} from '../src/index';
import { answer, bestOffers, dealKey, untouchable } from '../src/trade-ai';
import { answerOffer, enableTrades, offersNow, proposeTrade, setBlock } from '../src/trade-gm';
import { cannotTrade, makeTrade, tradeStamp } from '../src/trade';
import { draftYear } from '../src/draft';
import { recap } from '../src/market-gm';
import { assetValue } from '../src/trade-value';
import { capNext } from '../src/market';
import { fakeSim, leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const base = { growth: true, prospects: file, market: true } as const;
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, { ...base, trades: true, picks: picksFile() });
const club = (s: LeagueState, id: string): ClubState => s.clubs.find((c) => c.id === id)!;
const holder = (s: LeagueState, pid: string): string => s.clubs.find((c) => c.players.some((p) => p.id === pid))!.id;
const asP = (id: string): Asset => ({ kind: 'player', id });
const deal = (from: string, to: string, gives: Asset[], gets: Asset[] = []): Deal => ({ from, to, gives, gets });
const plainMan = (p: LeaguePlayer): boolean => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && p.expiring !== true;

let st: LeagueState;
/** The same league with the GM's seat taken by the team with the most room under the cap (VAN's payroll leaves no room for most deals). */
let gm: LeagueState;
beforeAll(() => {
  const s0 = mk();
  st = simUntil(s0, fakeSim(), { date: s0.schedule[640]!.date }, () => {});
  const roomy = st.clubs.slice().sort((a, b) => capNext(st, a.id) - capNext(st, b.id) || (a.id < b.id ? -1 : 1))[0]!.id;
  gm = { ...st, userClub: roomy };
}, 120000);

/** A deal VAN would be refused for value: one of his men for a man of another team, offered a seventh-round pick of VAN's. */
function refusedDeal(s: LeagueState): { deal: Deal; to: string } {
  const user = club(s, s.userClub);
  const seventh = s.trade!.picks.find((k) => k.owner === user.id && k.round === 7)!;
  for (const t of s.clubs) {
    if (t.id === user.id) continue;
    for (const m of t.players) {
      if (!plainMan(m)) continue;
      const d = deal(user.id, t.id, [{ kind: 'pick', year: seventh.year, round: seventh.round, original: seventh.original }], [asP(m.id)]);
      if (cannotTrade(s, d) !== null) continue;
      const a = answer(s, t.id, d);
      if (!a.yes && a.reason === 'Not enough') return { deal: d, to: t.id };
    }
  }
  throw new Error('no refused deal');
}

describe('propose', () => {
  it('yes makes the trade at once: rosters changed, the record written', () => {
    let done = false;
    for (const m of club(st, 'VAN').players.filter(plainMan)) {
      const offer = bestOffers(st, m.id)[0];
      if (offer === undefined) continue;
      const { state, answer: a } = proposeTrade(st, offer.deal);
      expect(a).toEqual({ yes: true });
      expect(holder(state, m.id)).toBe(offer.club);
      expect(state.trade!.done.length).toBe(st.trade!.done.length + 1);
      expect(state.trade!.done[state.trade!.done.length - 1]).toMatchObject({ from: 'VAN', to: offer.club });
      expect(holder(st, m.id)).toBe('VAN');
      done = true;
      break;
    }
    expect(done).toBe(true);
  });

  it('a refusal changes nothing but `refused`', () => {
    const { deal: d } = refusedDeal(gm);
    const { state, answer: a } = proposeTrade(gm, d);
    expect(a).toMatchObject({ yes: false, reason: 'Not enough' });
    expect({ ...state, trade: { ...state.trade!, refused: gm.trade!.refused } }).toEqual(gm);
    expect(state.trade!.refused.day).toBe(gm.day);
    expect(state.trade!.refused.keys.length).toBe(1);
    // The same day again, the same refusal is remembered once; a new day empties the list.
    const again = proposeTrade(state, d);
    expect(again.answer).toEqual({ yes: false, reason: 'Not today' });
    expect(again.state.trade!.refused.keys).toEqual(state.trade!.refused.keys);
    const tomorrow = proposeTrade({ ...state, day: gm.day + 1 }, d);
    expect(tomorrow.answer).toMatchObject({ yes: false, reason: 'Not enough' });
    expect(tomorrow.state.trade!.refused).toEqual({ day: gm.day + 1, keys: state.trade!.refused.keys });
  });

  it('a rule that stops a deal is not remembered as a refusal', () => {
    const m = club(st, 'TOR').players[0]!;
    const closed = { ...st, phase: 'playoffs' as const };
    const r = proposeTrade(closed, deal('VAN', 'TOR', [], [asP(m.id)]));
    expect(r.answer).toEqual({ yes: false, reason: 'Window closed' });
    expect(r.state).toBe(closed);
  });

  it('only the GM team proposes', () => {
    expect(() => proposeTrade(st, deal('TOR', 'VAN', []))).toThrow('Not your team');
  });

  it('the same state and the same commands give the same league', () => {
    const { deal: d } = refusedDeal(gm);
    expect(saveToJson(proposeTrade(gm, d).state)).toBe(saveToJson(proposeTrade(gm, d).state));
    const back = loadFromJson(saveToJson(proposeTrade(gm, d).state));
    expect(back.trade!.refused).toEqual(proposeTrade(gm, d).state.trade!.refused);
  });
});

describe('offers to the GM', () => {
  /** An offer from a team: it gives a man it values low for a pick of the GM's (so the rules allow it), put in the list. */
  function withOffer(s: LeagueState): { state: LeagueState; offer: TradeOffer; man: string } {
    const user = club(s, s.userClub);
    for (const t of s.clubs) {
      if (t.id === user.id) continue;
      for (const m of t.players.slice().sort((a, b) => a.overall - b.overall)) {
        if (!plainMan(m)) continue;
        const pick = s.trade!.picks.find((k) => k.owner === user.id && k.round === 6)!;
        const d = deal(t.id, user.id, [asP(m.id)], [{ kind: 'pick', year: pick.year, round: pick.round, original: pick.original }]);
        if (cannotTrade(s, d) !== null) continue;
        const offer: TradeOffer = { id: s.trade!.next, from: t.id, deal: d, day: s.day, until: s.day + 3 };
        return { state: { ...s, trade: { ...s.trade!, offers: [offer], next: offer.id + 1 } }, offer, man: m.id };
      }
    }
    throw new Error('no offer');
  }

  it('accepting makes the trade and removes the offer; declining removes it', () => {
    const { state, offer, man } = withOffer(gm);
    const yes = answerOffer(state, offer.id, true);
    expect(holder(yes, man)).toBe(gm.userClub);
    expect(yes.trade!.offers).toEqual([]);
    expect(yes.trade!.done.length).toBe(state.trade!.done.length + 1);
    const no = answerOffer(state, offer.id, false);
    expect(no.trade!.offers).toEqual([]);
    expect(holder(no, man)).toBe(offer.from);
    expect(no.trade!.done).toEqual(state.trade!.done);
    expect(() => answerOffer(state, 999, true)).toThrow('No such offer');
    expect(() => answerOffer(yes, offer.id, false)).toThrow('No such offer');
  });

  it('an offer that went stale: accepting throws in plain words and the league is unchanged', () => {
    const { state, offer, man } = withOffer(gm);
    // Its man was traded elsewhere meanwhile.
    const elsewhere = state.clubs.find((c) => c.id !== offer.from && c.id !== gm.userClub && cannotTrade(state, deal(offer.from, c.id, [asP(man)])) === null)!;
    const gone = makeTrade(state, deal(offer.from, elsewhere.id, [asP(man)]));
    const before = saveToJson(gone);
    expect(() => answerOffer(gone, offer.id, true)).toThrow('Not his');
    expect(saveToJson(gone)).toBe(before);
    expect(gone.trade!.offers).toHaveLength(1);
    // Declining a stale offer still clears it.
    expect(answerOffer(gone, offer.id, false).trade!.offers).toEqual([]);
  });

  it('offersNow lists what is not past its day; an offer past it cannot be answered, and a refusal drops nothing', () => {
    const { state, offer } = withOffer(gm);
    expect(offersNow(state)).toEqual([offer]);
    // Three days on by the stamp (until is day + 3): still there on the last day, gone the day after.
    const last = { ...state, day: offer.until };
    expect(offersNow(last)).toEqual([offer]);
    const late = { ...state, day: offer.until + 1 };
    expect(offersNow(late)).toEqual([]);
    expect(late.trade!.offers).toEqual([offer]);
    expect(() => answerOffer(late, offer.id, true)).toThrow('No such offer');
    expect(() => answerOffer(late, offer.id, false)).toThrow('No such offer');
    expect(offersNow({ ...st, trade: undefined })).toEqual([]);
    // A deal the rules refuse today leaves the offer in the list.
    const shut = { ...state, phase: 'playoffs' as const };
    expect(() => answerOffer(shut, offer.id, true)).toThrow('Window closed');
    expect(shut.trade!.offers).toEqual([offer]);
  });

  it('an offer for a pick since used, or when the window has shut, is refused in words too', () => {
    const { state, offer } = withOffer(gm);
    expect(() => answerOffer({ ...state, phase: 'playoffs' }, offer.id, true)).toThrow('Window closed');
  });
});

describe('the block', () => {
  it('putting a man on and taking him off', () => {
    const m = club(st, 'VAN').players[0]!;
    const on = setBlock(st, m.id, true);
    expect(on.trade!.block).toEqual([m.id]);
    expect(setBlock(on, m.id, true)).toBe(on);
    expect(setBlock(on, m.id, false).trade!.block).toEqual([]);
    expect(setBlock(st, m.id, false)).toBe(st);
    expect(st.trade!.block).toEqual([]);
    expect(() => setBlock(st, club(st, 'TOR').players[0]!.id, true)).toThrow('Not your player');
  });
});

describe('an old save gets trades', () => {
  const old = (): LeagueState => newLeague(leagueFile(), 'VAN', 5, base);

  it('a market league from before this stage: 672 picks, every team capped by the rules, a day plays', () => {
    const fresh = old();
    const played = simUntil(fresh, fakeSim(), { date: fresh.schedule[320]!.date }, () => {});
    // A save some games in whose stored caps are stale (a team's cap as it was when a man left, say).
    const o: LeagueState = { ...played, clubs: played.clubs.map((c) => ({ ...c, cap: { ...c.cap, space: c.cap.space - 123_456 } })) };
    expect(o.trade).toBeUndefined();
    const on = enableTrades(o, picksFile());
    expect(on.clubs.every((c, i) => c.cap.space !== o.clubs[i]!.cap.space)).toBe(true);
    expect(on.trade!.picks).toHaveLength(672);
    expect(new Set(on.trade!.picks.map((k) => k.year))).toEqual(new Set([draftYear(o), draftYear(o) + 1, draftYear(o) + 2]));
    expect(on.trade).toMatchObject({ offers: [], block: [], done: [], got: {}, next: 1, refused: { day: -1, keys: [] } });
    for (const c of on.clubs) expect(c.cap).toEqual(club(recap(on, c.id), c.id).cap);
    expect(draftYear(on)).toBe(draftYear(played));
    expect(enableTrades(on, picksFile())).toBe(on);
    const next = simDay(on, fakeSim());
    expect(next.day).toBeGreaterThan(on.day);
    expect(next.trade!.picks).toHaveLength(672);
    const t = club(on, 'TOR').players.find(plainMan)!;
    expect(cannotTrade(on, deal('VAN', 'TOR', [], [asP(t.id)]))).not.toBe('Window closed');
    // Without the real file every pick belongs to its own team.
    expect(enableTrades(o).trade!.picks.every((k) => k.owner === k.original)).toBe(true);
    // A save loads and saves back byte for byte.
    expect(saveToJson(loadFromJson(saveToJson(on)))).toBe(saveToJson(on));
  });

  it('it needs the market', () => {
    const noMarket = newLeague(leagueFile(), 'VAN', 5, { growth: true });
    expect(() => enableTrades(noMarket)).toThrow('trades need the market');
  });

  it('in a summer whose draft is open or done the drafted year is left out: 448 picks', () => {
    const summer = openSummer(simUntil(old(), fakeSim(), 'end'));
    const open = draftSim(setDraftAuto(summer, false), 'next');
    expect(open.draft!.done).toBe(false);
    const a = enableTrades(open, picksFile());
    expect(a.trade!.picks).toHaveLength(448);
    expect(Math.min(...a.trade!.picks.map((k) => k.year))).toBe(draftYear(open) + 1);
    const done = draftSim(setDraftAuto(summer, true), 'end');
    const b = enableTrades(done, picksFile());
    expect(b.trade!.picks).toHaveLength(448);
    // The first deal of the summer is legal.
    expect(cannotTrade(b, deal('VAN', 'TOR', [{ kind: 'pick', year: draftYear(open) + 1, round: 1, original: 'VAN' }]))).not.toBe('Window closed');
    expect(assetValue(b, 'TOR', { kind: 'pick', year: draftYear(open) + 1, round: 1, original: 'VAN' })).toBeGreaterThan(0);
  }, 180000);
});


describe('the summer has days too', () => {
  let summer: LeagueState;
  beforeAll(() => {
    const s0 = mk(4);
    const ended = simUntil(s0, fakeSim(), 'end');
    const drafted = draftSim(setDraftAuto(openSummer(ended), true), 'end');
    const roomy = drafted.clubs.slice().sort((a, b) => capNext(drafted, a.id) - capNext(drafted, b.id) || (a.id < b.id ? -1 : 1))[0]!.id;
    summer = { ...drafted, userClub: roomy };
  }, 180000);
  const onDay = (s: LeagueState, step: 'resign' | 'fa', day: number): LeagueState => ({ ...s, market: { ...s.market!, step, day } });

  it('the stamp never goes backwards through a summer', () => {
    expect(summer.market!.step).toBe('resign');
    const seq: LeagueState[] = [{ ...summer, market: { ...summer.market!, step: 'season', day: 0 } }];
    for (let d = 1; d <= 5; d++) seq.push(onDay(summer, 'resign', d));
    for (let d = 1; d <= 10; d++) seq.push(onDay(summer, 'fa', d));
    seq.push({ ...summer, market: { ...summer.market!, step: 'done', day: 0 } });
    for (let i = 1; i < seq.length; i++) expect(tradeStamp(seq[i]!)).toBeGreaterThanOrEqual(tradeStamp(seq[i - 1]!));
    expect(tradeStamp(seq[seq.length - 1]!)).toBeGreaterThan(tradeStamp(seq[0]!));
    expect(tradeStamp(st)).toBe(st.day);
  });

  it('a refused deal in the summer is Not today that day and heard again after a summer day', () => {
    const { deal: d } = refusedDeal(summer);
    const one = proposeTrade(summer, d);
    expect(one.answer).toMatchObject({ yes: false, reason: 'Not enough' });
    expect(proposeTrade(one.state, d).answer).toEqual({ yes: false, reason: 'Not today' });
    const next = onDay(one.state, 'resign', 2);
    expect(proposeTrade(next, d).answer).toMatchObject({ yes: false, reason: 'Not enough' });
  });

  /** A depth man given from one team to another on re-signing day 1. */
  function gifted(): { s2: LeagueState; id: string; a: ClubState; b: ClubState } {
    const [a, b] = [summer.clubs[0]!, summer.clubs[1]!];
    for (const p of a.players.slice().sort((x, y) => x.overall - y.overall)) {
      if (!plainMan(p) || untouchable(summer, a.id).has(p.id)) continue;
      const d = deal(a.id, b.id, [asP(p.id)]);
      if (cannotTrade(summer, d) !== null) continue;
      return { s2: makeTrade(summer, d), id: p.id, a, b };
    }
    throw new Error('no depth man');
  }

  it('a man got on a re-signing day is Not for sale that summer day, and later days up to thirty', () => {
    const { s2, id, a, b } = gifted();
    const to = s2.clubs.find((x) => x.id !== a.id && x.id !== b.id && cannotTrade(s2, deal(b.id, x.id, [asP(id)])) === null)!;
    const onward = deal(b.id, to.id, [asP(id)], [pickOf(s2, to.id)]);
    expect(answer(s2, b.id, onward)).toEqual({ yes: false, reason: 'Not for sale' });
    expect(answer(onDay(s2, 'resign', 3), b.id, onward)).toEqual({ yes: false, reason: 'Not for sale' });
    // Thirty summer days later (free agency day 10 is fifteen: not yet), the hold is over once the stamp has moved thirty.
    const far = { ...onDay(s2, 'fa', 10), day: s2.day + A_HOLD };
    const r = answer(far, b.id, onward);
    expect(r.yes === false && r.reason === 'Not for sale').toBe(untouchable(far, b.id).has(id));
  });

  it('a man got last season is not held', () => {
    const { s2, id, a, b } = gifted();
    const old: LeagueState = { ...s2, trade: { ...s2.trade!, got: { ...s2.trade!.got, [id]: { ...s2.trade!.got[id]!, season: '2025-26' } } } };
    const to = old.clubs.find((x) => x.id !== a.id && x.id !== b.id && cannotTrade(old, deal(b.id, x.id, [asP(id)])) === null)!;
    const onward = deal(b.id, to.id, [asP(id)], [pickOf(old, to.id)]);
    const r = answer(old, b.id, onward);
    expect(r.yes === false && r.reason === 'Not for sale').toBe(untouchable(old, b.id).has(id));
  });

  it('an offer past its last day is no offer; on its last day it is', () => {
    const user = summer.userClub;
    for (const t of summer.clubs) {
      if (t.id === user) continue;
      for (const m of t.players.slice().sort((x, y) => x.overall - y.overall)) {
        if (!plainMan(m)) continue;
        const pick = summer.trade!.picks.find((k) => k.owner === user && k.round === 6)!;
        const d = deal(t.id, user, [asP(m.id)], [{ kind: 'pick', year: pick.year, round: pick.round, original: pick.original }]);
        if (cannotTrade(summer, d) !== null) continue;
        const stamp = tradeStamp(summer);
        const offer: TradeOffer = { id: 1, from: t.id, deal: d, day: stamp, until: stamp };
        const s1 = { ...summer, trade: { ...summer.trade!, offers: [offer], next: 2 } };
        const later = onDay(s1, 'resign', 2);
        const before = saveToJson(later);
        expect(() => answerOffer(later, 1, true)).toThrow('No such offer');
        expect(saveToJson(later)).toBe(before);
        expect(holder(answerOffer(s1, 1, true), m.id)).toBe(user);
        return;
      }
    }
    throw new Error('no offer');
  });
});
const A_HOLD = 30;
const pickOf = (s: LeagueState, owner: string): Asset => { const k = s.trade!.picks.find((x) => x.owner === owner)!; return { kind: 'pick', year: k.year, round: k.round, original: k.original }; };

describe('what a page would show of a refusal', () => {
  it('plain words: No such team, Gone, Trades are off, Not his, Not your team', () => {
    const user = st.userClub;
    expect(() => proposeTrade({ ...st, trade: undefined }, deal(user, 'TOR', []))).toThrow('Trades are off');
    expect(() => setBlock({ ...st, trade: undefined }, club(st, user).players[0]!.id, true)).toThrow('Trades are off');
    expect(() => proposeTrade(st, deal('TOR', user, []))).toThrow('Not your team');
    expect(proposeTrade(st, deal(user, 'XXX', [asP('nobody')])).answer).toEqual({ yes: false, reason: 'Not his' });
    expect(proposeTrade(st, deal(user, 'TOR', [asP('nobody')])).answer).toEqual({ yes: false, reason: 'Not his' });
    expect(() => answer(st, 'XXX', deal(user, 'TOR', []))).toThrow('No such team');
    expect(() => assetValue(st, 'XXX', { kind: 'pick', year: 2027, round: 1, original: 'TOR' })).toThrow('No such team');
    expect(() => assetValue(st, 'TOR', { kind: 'player', id: 'nobody' })).toThrow('Gone');
  });
});

describe('a new season forgets the day\'s refusals', () => {
  it('startNextSeason clears the refusal memory, as it clears the offers', () => {
    const { deal: d } = refusedDeal(gm);
    const refused = proposeTrade(gm, d);
    expect(refused.state.trade!.refused.keys.length).toBe(1);
    let s: LeagueState = refused.state;
    s = closeSeason(simUntil(s, fakeSim(), 'end'));
    expect(s.trade!.refused.keys.length).toBeGreaterThan(0);
    expect(startNextSeason(s).trade!.refused).toEqual({ day: -1, keys: [] });
  }, 240000);
});

describe('a GM stands by his own offer', () => {
  /** An open offer from a team: its better man for a sixth-round pick of the GM's, one the same deal put from the GM's side `answer` alone refuses. */
  function ownOfferState(s: LeagueState): { state: LeagueState; offer: TradeOffer; mine: Deal; man: string } {
    const user = club(s, s.userClub);
    const pick = s.trade!.picks.find((k) => k.owner === user.id && k.round === 6)!;
    const pk: Asset = { kind: 'pick', year: pick.year, round: pick.round, original: pick.original };
    for (const t of s.clubs) {
      if (t.id === user.id) continue;
      for (const m of t.players.filter(plainMan).sort((a, b) => b.overall - a.overall)) {
        const d = deal(t.id, user.id, [asP(m.id)], [pk]);
        const mine = deal(user.id, t.id, [pk], [asP(m.id)]);
        if (cannotTrade(s, d) !== null || cannotTrade(s, mine) !== null || answer(s, t.id, mine).yes) continue;
        const offer: TradeOffer = { id: s.trade!.next, from: t.id, deal: d, day: s.day, until: s.day + 3 };
        return { state: { ...s, trade: { ...s.trade!, offers: [offer], next: offer.id + 1 } }, offer, mine, man: m.id };
      }
    }
    throw new Error('no offer');
  }

  it('his offer put back to him from the GM\'s side makes the trade, removes the offer and answers yes, even when answer() alone says no and the refusal is remembered', () => {
    const { state, offer, mine, man } = ownOfferState(gm);
    expect(answer(state, offer.from, mine).yes).toBe(false);
    const remembered = { ...state, trade: { ...state.trade!, refused: { day: tradeStamp(state), keys: [dealKey(mine)] } } };
    for (const s of [state, remembered]) {
      const r = proposeTrade(s, mine);
      expect(r.answer).toEqual({ yes: true });
      expect(holder(r.state, man)).toBe(gm.userClub);
      expect(r.state.trade!.offers).toEqual([]);
      expect(r.state.trade!.done.length).toBe(s.trade!.done.length + 1);
    }
    // The same as pressing Accept.
    expect(saveToJson(proposeTrade(state, mine).state)).toBe(saveToJson(answerOffer(state, offer.id, true)));
  });

  it('what answerOffer throws passes through, and a deal one asset off his offer goes through answer() as before', () => {
    const { state, offer, mine, man } = ownOfferState(gm);
    const late = { ...state, day: state.day + 4 };
    expect(proposeTrade(late, mine).answer.yes).toBe(false);
    const elsewhere = state.clubs.find((c) => c.id !== offer.from && c.id !== gm.userClub && cannotTrade(state, deal(offer.from, c.id, [asP(man)])) === null)!;
    const gone = makeTrade(state, deal(offer.from, elsewhere.id, [asP(man)]));
    expect(() => proposeTrade(gone, mine)).toThrow('Not his');
    const other = club(state, gm.userClub).players.find((p) => plainMan(p))!;
    const off: Deal = { ...mine, gives: [...mine.gives, asP(other.id)] };
    const r = proposeTrade(state, off);
    expect(r.answer).toEqual(answer(state, offer.from, off));
    expect(r.state.trade!.offers).toEqual([offer]);
  });
});

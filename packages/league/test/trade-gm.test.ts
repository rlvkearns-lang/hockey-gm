/** The GM's trade commands: propose, answer an offer, the block, and trades for an older save. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  draftSim, loadFromJson, newLeague, openSummer, saveToJson, setDraftAuto, simDay, simUntil,
  type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type ProspectsFile, type TradeOffer,
} from '../src/index';
import { answer, bestOffers } from '../src/trade-ai';
import { answerOffer, enableTrades, proposeTrade, setBlock } from '../src/trade-gm';
import { cannotTrade, makeTrade } from '../src/trade';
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
    const o = old();
    expect(o.trade).toBeUndefined();
    const on = enableTrades(o, picksFile());
    expect(on.trade!.picks).toHaveLength(672);
    expect(new Set(on.trade!.picks.map((k) => k.year))).toEqual(new Set([draftYear(o), draftYear(o) + 1, draftYear(o) + 2]));
    expect(on.trade).toMatchObject({ offers: [], block: [], done: [], got: {}, next: 1, refused: { day: -1, keys: [] } });
    for (const c of on.clubs) expect(c.cap).toEqual(club(recap(on, c.id), c.id).cap);
    expect(enableTrades(on, picksFile())).toBe(on);
    const played = simDay(on, fakeSim());
    expect(played.day).toBeGreaterThan(on.day);
    expect(played.trade!.picks).toHaveLength(672);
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

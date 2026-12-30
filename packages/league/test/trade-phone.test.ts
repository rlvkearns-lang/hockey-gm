/** The trades stage: any whole percent kept, the other GMs' calls, and asking a man to waive. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  answer, askWaive, assetValue, bestOffersFor, callsMean, cannotTrade, capNext, clauseStand, deadlineDay, loadFromJson, makeTrade, newLeague, noGo, saveToJson, simUntil, supposeYes, toAsk, tradeDay, TUNING, upperFor, waives,
  type Asset, type Deal, type LeagueState, type ProspectsFile,
} from '../src/index';
import { recap } from '../src/market-gm';
import { moodOf } from '../src/resign-talk';
import { threadOf } from '../src/talk';
import { fakeSim, leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
let st: LeagueState;
beforeAll(() => {
  const s0 = newLeague(leagueFile(), 'VAN', 3, { growth: true, talk: true, prospects: file, market: true, trades: true, picks: picksFile() });
  st = simUntil(s0, fakeSim(), { date: s0.schedule[640]!.date }, () => {});
}, 120000);

const mine = (s: LeagueState) => s.clubs.find((c) => c.id === s.userClub)!.players;
const free = (s: LeagueState) => mine(s).filter((p) => p.contract !== null && p.contract.clause === null && p.contract.kept === undefined && p.contract.capHit > 2_000_000 && p.contract.years.every((y) => y.clause === null));

describe('salary kept', () => {
  it('any whole percent up to half; the two caps add up to his cap hit', () => {
    const p = free(st)[0]!;
    const to = st.clubs.find((c) => c.id !== 'VAN' && cannotTrade(st, { from: 'VAN', to: c.id, gives: [{ kind: 'player', id: p.id, keep: 0.37 }], gets: [] }) === null)!;
    const deal = (keep: number): Deal => ({ from: 'VAN', to: to.id, gives: [{ kind: 'player', id: p.id, keep }], gets: [] });
    for (let k = 0; k <= 50; k++) expect(cannotTrade(st, deal(k / 100)), String(k)).not.toBe('Not his');
    for (const k of [0.51, 0.375, -0.01, NaN]) expect(cannotTrade(st, deal(k))).toBe('Not his');
    const after = makeTrade(st, deal(0.37));
    const there = after.clubs.find((c) => c.id === to.id)!.players.find((x) => x.id === p.id)!;
    const dead = after.clubs.find((c) => c.id === 'VAN')!.deadMoney!.find((d) => d.id === p.id)!;
    expect(there.contract!.capHit).toBe(Math.round(p.contract!.capHit * 0.63));
    expect(there.contract!.capHit + dead.hit).toBe(p.contract!.capHit);
  });

  it('Find a trade at a share he set: every offer has it and the other team takes it', () => {
    const some = new Map<number, number>();
    for (const p of free(st).slice(0, 5)) {
      for (const keep of [0, 0.15, 0.4]) {
        for (const o of bestOffersFor(st, [{ kind: 'player', id: p.id, keep }])) {
          some.set(keep, (some.get(keep) ?? 0) + 1);
          expect((o.deal.gives[0] as Extract<Asset, { kind: 'player' }>).keep).toBe(keep);
          expect(answer(st, o.club, o.deal)).toEqual({ yes: true });
        }
      }
    }
    for (const keep of [0, 0.15, 0.4]) expect(some.get(keep) ?? 0, String(keep)).toBeGreaterThan(0);
  });

  it('a team short of room asks for no more than it needs', () => {
    const p = free(st).sort((a, b) => assetValue(st, 'VAN', { kind: 'player', id: b.id }) - assetValue(st, 'VAN', { kind: 'player', id: a.id }))[0]!;
    const step = TUNING.trade.ai.keepStep;
    let short = 0;
    // Every other team has a little less room than he costs.
    let tight: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === 'VAN' ? c : { ...c, deadMoney: [...(c.deadMoney ?? []), { id: 'x', name: 'X', hit: Math.max(0, upperFor(st) - capNext(st, c.id) - Math.round(p.contract!.capHit * 0.8)), through: st.season }] })) };
    for (const c of st.clubs) tight = recap(tight, c.id);
    for (const o of bestOffersFor(tight, [{ kind: 'player', id: p.id }], 31)) {
      const keep = (o.deal.gives[0] as Extract<Asset, { kind: 'player' }>).keep ?? 0;
      expect(Math.abs(keep / step - Math.round(keep / step))).toBeLessThan(1e-6);
      if (keep > 0) short++;
    }
    expect(short).toBeGreaterThan(0);
  });
});

describe('the phone', () => {
  const walk = (s: LeagueState): { s: LeagueState; early: number; late: number } => {
    const dl = deadlineDay(s), seen = new Set<number>();
    let early = 0, late = 0;
    for (let d = s.day; d <= dl; d++) {
      s = tradeDay({ ...s, day: d });
      expect(s.trade!.offers.length).toBeLessThanOrEqual(TUNING.trade.day.maxOffers);
      for (const o of s.trade!.offers) if (!seen.has(o.id)) { seen.add(o.id); expect(cannotTrade(s, o.deal)).toBeNull(); if (dl - d <= TUNING.trade.calls.lastDays) late++; else early++; }
    }
    return { s, early, late };
  };

  it('other teams call through the season, more near the deadline and more with men on the block', () => {
    const { s, early, late } = walk(st);
    expect(early + late).toBeGreaterThanOrEqual(5);
    expect(s.trade!.calls!.length).toBeGreaterThan(0);
    const dl = deadlineDay(st);
    expect(callsMean({ ...st, day: dl })).toBeGreaterThan(callsMean({ ...st, day: dl - 40 }));
    const block = { ...st, trade: { ...st.trade!, block: mine(st).slice(0, 2).map((p) => p.id) } };
    expect(callsMean(block)).toBeGreaterThan(callsMean(st));
    // Nothing of his moved without him, and the calls survive a save.
    expect(s.trade!.done.filter((r) => r.from === 'VAN' || r.to === 'VAN')).toEqual(st.trade!.done.filter((r) => r.from === 'VAN' || r.to === 'VAN'));
    expect(loadFromJson(saveToJson(s)).trade).toEqual(s.trade);
  });

  it('a league run by its staff gets none, and its trades are the same', () => {
    const day = deadlineDay(st);
    const staff = tradeDay({ ...st, day }, { staff: true });
    expect(staff.trade!.offers).toEqual([]);
    expect(staff.trade!.calls).toEqual(st.trade!.calls);
  });
});

describe('asking a man to waive', () => {
  /** One of his men with a full no-move clause for every season left. */
  const withClause = (s: LeagueState, clause: 'NMC' | 'M-NTC'): { s: LeagueState; id: string } => {
    const p = free(s)[0]!;
    return { id: p.id, s: { ...s, clubs: s.clubs.map((c) => (c.id !== 'VAN' ? c : { ...c, players: c.players.map((x) => (x.id === p.id ? { ...x, contract: { ...x.contract!, clause, years: x.contract!.years.map((y) => ({ ...y, clause })) } } : x)) })) } };
  };

  it('he has to be asked, he answers in his thread, and the answer stands', () => {
    const { s, id } = withClause(st, 'NMC');
    const man = mine(s).find((p) => p.id === id)!;
    let yes = 0, no = 0, now = s;
    for (const c of st.clubs.filter((x) => x.id !== 'VAN')) {
      const deal: Deal = { from: 'VAN', to: c.id, gives: [{ kind: 'player', id }], gets: [] };
      expect(clauseStand(s, man, c.id)).toBe('ask');
      expect(toAsk(s, deal).map((p) => p.id)).toEqual([id]);
      expect(cannotTrade(supposeYes(s, deal), deal)).not.toBe('He will not waive');
      const r = askWaive(s, id, c.id);
      if (r.yes) yes++; else no++;
      expect(waives(r.state, man, c.id)).toBe(r.yes);
      expect(toAsk(r.state, deal)).toEqual([]);
      if (!r.yes) expect(cannotTrade(r.state, deal)).toBe('He will not waive');
      const thread = threadOf(r.state, 'player:' + id);
      expect(thread.map((m) => m.from)).toEqual(['me', 'them']);
      expect(thread[1]!.text).not.toMatch(/[{}]|club/i);
      // Asked again he does not say it twice.
      expect(askWaive(r.state, id, c.id)).toEqual({ state: r.state, yes: r.yes });
      now = r.state;
    }
    expect(yes).toBeGreaterThan(0);
    expect(no).toBeGreaterThan(0);
    expect(moodOf(now, id)).toBeLessThan(moodOf(s, id));
  });

  it('a modified clause: only the teams on his list need asking', () => {
    const { s, id } = withClause(st, 'M-NTC');
    const man = mine(s).find((p) => p.id === id)!, list = noGo(s, man);
    for (const c of s.clubs) if (c.id !== 'VAN') expect(clauseStand(s, man, c.id)).toBe(list.includes(c.id) ? 'ask' : 'free');
  });
});

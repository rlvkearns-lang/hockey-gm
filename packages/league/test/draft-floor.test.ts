/** Trades on the draft floor, the calls to the GM, and the summer's dates. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  advanceMarket, answerOffer, calendarDate, cannotTrade, draftPick, draftSim, newLeague, offersForPick, offersNow, openSummer, proposeTrade, publicRank, revealLottery, saveToJson, loadFromJson, setDraftAuto, simUntil, summerDays,
  whatPickTakes, TUNING, type LeagueState, type ProspectsFile,
} from '../src/index';
import { dayNumber } from '../src/util';
import { fakeSim, leagueFile, picksFile } from './helpers';

const sim = fakeSim();
let summer: LeagueState;
beforeAll(() => {
  const st = newLeague(leagueFile(), 'VAN', 5, { growth: true, prospects: prospectsJson as unknown as ProspectsFile, market: true, trades: true, picks: picksFile(), talk: true });
  summer = openSummer(simUntil(st, sim, 'end'));
}, 240000);

/** The same summer with other draws. */
const seeded = (seed: number): LeagueState => ({ ...summer, seed });
const floor = (st: LeagueState) => st.trade!.done.filter((r) => r.pick !== undefined);
const best = (st: LeagueState): string => publicRank(st, st.draft!.year).find((id) => st.prospects!.find((p) => p.id === id)!.club === null)!;
/** To the next time the draft waits for him: his pick, or a call. */
function* stops(from: LeagueState): Generator<LeagueState> {
  let st = from;
  for (let i = 0; i < 80; i++) {
    st = draftSim(st, 'mine');
    if (st.draft!.at >= st.draft!.picks.length) return;
    yield st;
    if (st.draft!.picks[st.draft!.at]!.club === st.userClub) st = draftPick(st, best(st));
  }
}

describe('the draft floor', () => {
  it('teams trade during the draft: legal pieces, the pick on the clock in the record, the team that got it picks', () => {
    const counts: number[] = [];
    for (const seed of [1, 2, 3]) {
      const st = draftSim(setDraftAuto(seeded(seed), true), 'end');
      const made = floor(st);
      counts.push(made.length);
      for (const r of made) {
        const pk = st.draft!.picks[r.pick! - 1]!;
        expect(r.kind).toBe('draft');
        expect(r.step).toBe('draft');
        expect([...r.gives, ...r.gets].some((a) => a.kind === 'pick' && a.text.startsWith(`${st.draft!.year} `))).toBe(true);
        expect([r.from, r.to]).not.toContain(st.userClub);
        expect(pk.prospect).not.toBeNull();
      }
      // Every pick was used by the team that owned it at the end.
      for (const pk of st.draft!.picks) expect(st.prospects!.find((p) => p.id === pk.prospect)?.picked?.[1]).toBe(pk.overall);
    }
    for (const n of counts) { expect(n).toBeGreaterThanOrEqual(8); expect(n).toBeLessThanOrEqual(40); }
  });

  it('one pick at a time ends as the whole run at once', () => {
    const start = setDraftAuto(seeded(7), true);
    let st = start;
    for (let i = 0; i < 400 && st.draft!.at < st.draft!.picks.length && !st.draft!.done; i++) st = draftSim(st, 'next');
    const whole = draftSim(start, 'mine');
    expect(st.draft).toEqual(whole.draft);
    expect(st.trade).toEqual(whole.trade);
  });

  it('nobody calls him while his staff make his picks', () => {
    const st = draftSim(seeded(4), 'end');
    expect(st.trade!.offers.filter((o) => o.pick !== undefined)).toEqual([]);
  });

  it('teams call him about his pick; the offer is legal, goes with the pick, and moves it when he takes it', () => {
    let calls = 0, taken = 0;
    for (const seed of [1, 2, 3, 4]) {
      let last: { id: number } | null = null;
      for (const st of stops(seeded(seed))) {
        const on = st.draft!.picks[st.draft!.at]!;
        if (last !== null) { const gone = last.id; expect(offersNow(st).some((o) => o.id === gone)).toBe(false); }
        const mine = offersNow(st).filter((o) => o.pick !== undefined);
        last = mine[0] ?? null;
        if (on.club !== st.userClub) expect(mine.length).toBe(1);
        for (const o of mine) {
          calls++;
          expect(o.pick).toBe(on.overall);
          expect(cannotTrade(st, o.deal)).toBeNull();
          expect(st.talk!.messages.some((m) => m.kind === 'offer' && m.cards?.[0]?.offer === o.id)).toBe(true);
          const after = answerOffer(st, o.id, true);
          const now = after.draft!.picks[after.draft!.at]!;
          expect(now.club).toBe(on.club === st.userClub ? o.from : st.userClub);
          expect(after.trade!.done.at(-1)!.pick).toBe(on.overall);
          taken++;
        }
      }
    }
    expect(calls).toBeGreaterThan(5);
    expect(taken).toBe(calls);
  }, 60000);

  it('says what a pick would take, and the team says yes to it; a made pick is gone', () => {
    const st = [...stops(seeded(2))][1]!;
    const d = st.draft!;
    const theirs = d.picks.slice(d.at + 1).filter((k) => k.club !== st.userClub).slice(0, 12);
    let priced = 0;
    for (const k of theirs) {
      const r = whatPickTakes(st, { kind: 'pick', year: d.year, round: k.round, original: k.from ?? k.club });
      if (typeof r === 'string') continue;
      for (const deal of r) { priced++; expect(proposeTrade(st, deal).answer.yes).toBe(true); }
    }
    expect(priced).toBeGreaterThan(0);
    const made = d.picks.find((k, i) => i < d.at && k.club !== st.userClub)!;
    expect(whatPickTakes(st, { kind: 'pick', year: d.year, round: made.round, original: made.from ?? made.club })).toBe('The pick is gone');
  }, 60000);

  it('every offer for a pick of his is one the team says yes to, and moves the pick', () => {
    const st = draftSim(seeded(4), 'mine');
    const d = st.draft!, his = d.picks.slice(d.at).filter((k) => k.club === st.userClub);
    let seen = 0;
    for (const k of his) {
      const deals = offersForPick(st, { kind: 'pick', year: d.year, round: k.round, original: k.from ?? k.club });
      seen += deals.length;
      for (const deal of deals) {
        expect(deal.from).toBe(st.userClub);
        const r = proposeTrade(st, deal);
        expect(r.answer.yes, `${k.overall} to ${deal.to}`).toBe(true);
        expect(r.state.draft!.picks[k.overall - 1]!.club).toBe(deal.to);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(his.length);
    // A team’s own pick, or one already made, has none.
    const other = d.picks.slice(d.at).find((k) => k.club !== st.userClub)!;
    expect(offersForPick(st, { kind: 'pick', year: d.year, round: other.round, original: other.from ?? other.club })).toEqual([]);
    if (d.at > 0) expect(offersForPick(st, { kind: 'pick', year: d.year, round: 1, original: d.picks[0]!.from ?? d.picks[0]!.club })).toEqual([]);
  });
  it('a save in the middle of it goes on the same', () => {
    const st = draftSim(setDraftAuto(seeded(9), true), 'next');
    expect(draftSim(loadFromJson(saveToJson(st)), 'end').draft).toEqual(draftSim(st, 'end').draft);
  });
});

describe('the summer has dates', () => {
  it('each step after the one before, the draft a Friday in June, free agency July 1', () => {
    for (const season of ['2026-27', '2027-28', '2028-29', '2030-31']) {
      const start = `${season.slice(0, 4)}-10-01`, d = summerDays({ season, start }, 244);
      const days = [d.lottery, d.combine, d.draft, d.draftLast, d.resign, d.freeAgency, d.end].map(dayNumber);
      expect(days).toEqual([...days].sort((a, b) => a - b));
      expect(new Set(days).size).toBe(7);
      expect((dayNumber(d.draft) + 4) % 7).toBe(5);
      expect(d.freeAgency.slice(5)).toBe('07-01');
    }
  });

  it('a late final pushes what comes after it', () => {
    const d = summerDays({ season: '2026-27', start: '2026-10-01' }, 268);
    const days = [d.lottery, d.combine, d.draft, d.draftLast, d.resign, d.freeAgency, d.end].map(dayNumber);
    expect(days[0]).toBe(dayNumber('2026-10-01') + 268 + TUNING.summerDates.rest);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });

  it('the date moves with the steps and never back; news, talk and trades carry it', () => {
    const d = summerDays(summer, summer.day);
    expect(calendarDate(summer)).toBe(d.lottery);
    let st = revealLottery(summer, 16);
    expect(calendarDate(st)).toBe(d.combine);
    const seen: string[] = [calendarDate(summer), calendarDate(st)];
    st = setDraftAuto(st, true);
    while (st.draft!.at < 40) { st = draftSim(st, 'next'); seen.push(calendarDate(st)); }
    expect(seen).toContain(d.draft);
    expect(seen.at(-1)).toBe(d.draftLast);
    st = draftSim(st, 'end');
    for (let i = 0; i < 40 && st.market!.step !== 'done'; i++) { seen.push(calendarDate(st)); st = advanceMarket(st, { staff: true }); }
    seen.push(calendarDate(st));
    expect(seen).toContain(d.resign);
    expect(seen).toContain(d.freeAgency);
    expect(seen.at(-1)).toBe(d.end);
    expect(seen).toEqual([...seen].sort());
    for (const r of floor(st)) expect(r.date).toBe(r.pick! <= 32 ? d.draft : d.draftLast);
    const first = st.news.find((n) => / first overall$/.test(n.text))!;
    expect(first.date).toBe(d.draft);
  });
});

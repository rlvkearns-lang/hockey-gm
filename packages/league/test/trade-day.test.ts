/** Computer teams' own trades through the calendar, and their offers to the GM. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  answerOffer, offersNow, closeSeason, draftSim, loadFromJson, newLeague, openSummer, saveToJson, setDraftAuto, simDay, simUntil, startNextSeason, attemptsToday, tradeDay, TUNING,
  type ClubState, type Deal, type LeagueState, type ProspectsFile, type TradeOffer,
} from '../src/index';
import { advanceMarket, capNext, releaseWithDeadMoney, upperFor } from '../src/market';
import { marketProblems } from '../src/market-gm';
import { answer } from '../src/trade-ai';
import { blockSale } from '../src/trade-day';
import { cannotTrade, deadlineDay, tradeOpen, tradeStamp } from '../src/trade';
import { coreOf } from '../src/trade-ai';
import { assetValue, directionIn } from '../src/trade-value';
import { makeTrade } from '../src/trade';
import { addDays } from '../src/util';
import { groupOf, lowerOf } from '../src/value';
import { fakeSim, leagueFile, picksFile } from './helpers';

/** Every deal `makeTrade` was given, with the state it was given. */
const seen = vi.hoisted(() => ({ list: [] as { pre: unknown; deal: unknown }[] }));
vi.mock('../src/trade', async (orig) => {
  const real = await orig<typeof import('../src/trade')>();
  return { ...real, makeTrade: (s: unknown, d: unknown) => { seen.list.push({ pre: s, deal: d }); return (real.makeTrade as (a: unknown, b: unknown) => unknown)(s, d); } };
});

/** Every step `tradeDay` ran for (its key changed), in order. */
const ran = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock('../src/trade-day', async (orig) => {
  const real = await orig<typeof import('../src/trade-day')>();
  return {
    ...real,
    tradeDay: (state: { trade?: { ran?: string } }, o?: { staff?: boolean }) => {
      const out = (real.tradeDay as (a: unknown, b: unknown) => { trade?: { ran?: string } })(state, o);
      if (out.trade?.ran !== undefined && out.trade.ran !== state.trade?.ran) ran.list.push(out.trade.ran);
      return out;
    },
  };
});

const T = TUNING.trade.day;
const file = prospectsJson as unknown as ProspectsFile;
const opts = { growth: true, prospects: file, market: true, trades: true, picks: picksFile() };
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, opts);
const club = (s: LeagueState, id: string): ClubState => s.clubs.find((c) => c.id === id)!;
const sim = fakeSim();
const LIMIT = { F: 16, D: 9, G: 3 };
const DRESS = { F: 12, D: 6, G: 2 };
const count = (c: ClubState, g: 'F' | 'D' | 'G'): number => c.players.filter((p) => groupOf(p.position) === g && p.expiring !== true).length;
const dayTo = (s: LeagueState, day: number): LeagueState => simUntil(s, sim, { date: addDays(s.start, day) });
const text = (s: LeagueState): string => saveToJson(s);

/** One staffed regular season, day by day: the final state, and for each day that made trades the state before it. */
function season(seed: number, staff: boolean): { end: LeagueState; days: { pre: LeagueState; made: number }[]; all: LeagueState[] } {
  let s = mk(seed);
  const days: { pre: LeagueState; made: number }[] = [];
  const all: LeagueState[] = [s];
  while (s.phase === 'regular') {
    const pre = s;
    s = simDay(s, sim, { staff });
    const made = s.trade!.done.length - pre.trade!.done.length;
    if (made > 0) days.push({ pre, made });
    all.push(s);
  }
  return { end: s, days, all };
}

let run: ReturnType<typeof season>;
let recorded: { pre: LeagueState; deal: Deal }[];
beforeAll(() => {
  seen.list.length = 0;
  run = season(3, true);
  recorded = seen.list.map((x) => ({ pre: x.pre as LeagueState, deal: x.deal as Deal }));
}, 240000);

describe('the window', () => {
  it('no trade when the window is closed', () => {
    const dl = deadlineDay(run.end);
    const after = run.all.filter((s) => s.day > dl);
    expect(after.length).toBeGreaterThan(10);
    const n = after[0]!.trade!.done.length;
    for (const s of after) { expect(s.trade!.done.length).toBe(n); expect(tradeOpen(s)).toBe(false); expect(attemptsToday(s)).toBe(0); }
    expect(run.end.phase).toBe('playoffs');
    // The playoffs too, and the final: nothing more is made.
    const done = simUntil(run.end, sim, 'end', undefined, { staff: true });
    expect(done.phase).toBe('done');
    expect(done.trade!.done.length).toBe(n);
  });

  it('attempts a day: seeded, few early, more through the last days, most on deadline day, none when closed', () => {
    const s0 = mk(3);
    const dl = deadlineDay(s0);
    const mean = (day: number, n = 3000): number => { let sum = 0; for (let i = 0; i < n; i++) sum += attemptsToday({ ...s0, day, seed: i }); return sum / n; };
    expect(mean(0)).toBeCloseTo(T.early, 1);
    expect(mean(dl - T.lastDays)).toBeCloseTo(T.early, 1);
    expect(mean(dl - 5)).toBeCloseTo(T.early + ((T.late - T.early) * 5) / T.lastDays, 0);
    expect(mean(dl - 1)).toBeGreaterThan(mean(dl - 5));
    expect(mean(dl)).toBeCloseTo(T.deadline, 0);
    expect(attemptsToday({ ...s0, day: dl + 1 })).toBe(0);
    expect(attemptsToday({ ...s0, phase: 'playoffs' })).toBe(0);
    expect(attemptsToday({ ...s0, trade: undefined })).toBe(0);
    // The same state gives the same number.
    expect(attemptsToday({ ...s0, day: dl })).toBe(attemptsToday({ ...s0, day: dl }));
  });

  it('the rate rises to the deadline', () => {
    const dl = deadlineDay(run.end);
    const done = run.end.trade!.done;
    expect(done.length).toBeGreaterThanOrEqual(8);
    const late = done.filter((r) => r.day >= dl - 13).length;
    expect(late / done.length).toBeGreaterThanOrEqual(0.2);
    expect(done.filter((r) => r.day === dl).length).toBeGreaterThanOrEqual(1);
    console.log(`seed 3: ${done.length} trades, ${late} in the last 14 days, ${done.filter((r) => r.day === dl).length} on deadline day`);
  });
});

describe('what they make', () => {
  it('rentals go from teams out of it to teams in it', () => {
    let rentals = 0;
    for (const { pre, made } of run.days) {
      const next = run.all[run.all.indexOf(pre) + 1]!;
      for (const r of next.trade!.done.slice(-made).filter((x) => x.kind === 'rental')) {
        rentals++;
        // The seller gives a man; the buyer gives picks, prospects and men. A day's attempts are made when the day begins (after the day before's games, or at the first game of day 0):
        // the direction read is the one of the state the trade was made in, which is the state after the day (a trade changes no points rank), or the one before it on day 0.
        const dir = (id: string): string => (pre.day === 0 ? directionIn(pre, id) : directionIn(next, id));
        expect(dir(r.from)).not.toBe('contending');
        expect(['contending', 'bubble']).toContain(dir(r.to));
        expect(r.gives.length).toBe(1);
        expect(r.gives[0]!.kind).toBe('player');
      }
    }
    expect(rentals).toBeGreaterThan(3);
  });

  it('every trade made was legal and wanted', () => {
    const done = run.end.trade!.done;
    expect(recorded.length).toBe(done.length);
    expect(done.every((r) => r.kind !== undefined)).toBe(true);
    recorded.forEach(({ pre, deal }, i) => {
      expect(cannotTrade(pre, deal)).toBeNull();
      const kind = done[i]!.kind;
      if (kind === 'cap') {
        // The team at its limit only sheds; the taker says yes counting salary under the lower limit as a gain.
        expect(answer(pre, deal.to, deal, { floor: true })).toEqual({ yes: true });
        expect(deal.gives.reduce((sum, a) => sum + assetValue(pre, deal.from, a), 0)).toBeLessThanOrEqual(0);
      } else {
        expect(answer(pre, deal.from, deal)).toEqual({ yes: true });
        expect(answer(pre, deal.to, deal)).toEqual({ yes: true });
      }
    });
    // Afterwards: nobody over the roster limits or under the dressing numbers (every team started within them), at most three kept contracts, and nobody back to a team that traded him this season.
    const start = mk(3);
    for (const c of run.end.clubs) {
      for (const g of ['F', 'D', 'G'] as const) {
        expect(count(c, g)).toBeLessThanOrEqual(Math.max(LIMIT[g], count(club(start, c.id), g)));
        expect(count(c, g)).toBeGreaterThanOrEqual(DRESS[g]);
      }
      expect((c.deadMoney ?? []).filter((d) => d.kept === true).length).toBeLessThanOrEqual(3);
      expect(capNext(run.end, c.id)).toBeLessThanOrEqual(Math.max(upperFor(run.end), capNext(start, c.id)));
    }
    const seenAt = new Map<string, string[]>();
    for (const r of done) for (const [side, from, to] of [[r.gives, r.from, r.to], [r.gets, r.to, r.from]] as const) {
      for (const m of side) {
        if (m.id === undefined) continue;
        const path = seenAt.get(m.id) ?? [from];
        expect(path.slice(0, -1)).not.toContain(to);
        seenAt.set(m.id, [...path, to]);
      }
    }
  });

  it('a trade is one news line that says team and holds no id', () => {
    const news = run.all.flatMap((s, i) => (i === 0 ? [] : s.news.filter((n) => n.kind === 'trade' && !run.all[i - 1]!.news.includes(n))));
    expect(news.length).toBeGreaterThanOrEqual(run.end.trade!.done.length);
    for (const n of news) { expect(n.text).not.toMatch(/club/i); expect(n.text).not.toMatch(/\b\d{7}\b/); }
  });
});

/** A gift to the GM that is always legal: a pick of another team. */
function gift(s: LeagueState, from: string, n = 0): Deal {
  const k = s.trade!.picks.filter((p) => p.owner === from)[n]!;
  return { from, to: s.userClub, gives: [{ kind: 'pick', year: k.year, round: k.round, original: k.original }], gets: [] };
}

describe('calling the GM', () => {
  it('the GM is called, not traded for', () => {
    // A season with no staff: his roster changes only by his own commands (none here).
    const gm = season(3, false);
    const start = mk(3);
    const ids = (s: LeagueState): string[] => club(s, 'VAN').players.map((p) => p.id).sort();
    expect(ids(gm.end)).toEqual(ids(start));
    expect(gm.end.trade!.done.some((r) => r.from === 'VAN' || r.to === 'VAN')).toBe(false);
    let max = 0, offered = 0;
    const lastSeen = new Map<number, number>();
    gm.all.forEach((s, i) => {
      max = Math.max(max, s.trade!.offers.length);
      const stamp = i === 0 ? 0 : gm.all[i - 1]!.day;
      for (const o of s.trade!.offers) {
        expect(o.deal.to).toBe('VAN');
        expect(o.from).toBe(o.deal.from);
        expect(o.until).toBeGreaterThanOrEqual(stamp);
        expect(o.until - o.day).toBeLessThanOrEqual(T.maxOffers);
        expect(cannotTrade(s, o.deal)).toBeNull();
        if (!lastSeen.has(o.id)) offered++;
        lastSeen.set(o.id, stamp);
      }
    });
    expect(max).toBeLessThanOrEqual(T.maxOffers);
    console.log(`seed 3 without staff: ${offered} offers over the season, ${max} at most waiting, ${gm.end.trade!.done.length} trades among computer teams`);
  });

  it('a man of his on the block draws offers: a rental offered, never made without him', () => {
    let s = dayTo(mk(3), 120);
    const mine = club(s, 'VAN').players.filter((p) => p.contract !== null && p.age >= T.rentalAge && p.contract.through === s.season);
    expect(mine.length).toBeGreaterThan(0);
    // The block is set on every such man; a day with a rental attempt among those teams out of it makes an offer to him.
    s = { ...s, trade: { ...s.trade!, block: mine.map((p) => p.id) } };
    let got: { at: LeagueState; offer: TradeOffer } | undefined;
    for (let day = 121; day <= deadlineDay(s) && got === undefined; day++) {
      const t = { ...s, day, trade: { ...s.trade!, offers: [] } };
      // Many seeded attempts: the day's stream is the state's seed, day and step.
      for (let k = 0; k < 40 && got === undefined; k++) {
        const at = tradeDay({ ...t, seed: t.seed + 1000 * k });
        if (at.trade!.offers.length > 0) got = { at, offer: at.trade!.offers[0]! };
      }
    }
    expect(got).toBeDefined();
    const { at, offer } = got!;
    expect(offer.deal.to).toBe('VAN');
    expect(offer.deal.from).not.toBe('VAN');
    expect(offer.until - offer.day).toBeLessThanOrEqual(T.maxOffers);
    expect(at.news.some((n) => n.kind === 'trade' && n.club === 'VAN' && / offer /.test(n.text) && !/club/i.test(n.text))).toBe(true);
    // His answer: a yes carries the deal out (and no trade was made before it), a no drops the offer.
    expect(at.trade!.done.length).toBe(s.trade!.done.length);
    const yes = answerOffer(at, offer.id, true);
    expect(yes.trade!.offers.some((o) => o.id === offer.id)).toBe(false);
    expect(yes.trade!.done.length).toBe(at.trade!.done.length + 1);
    expect(answerOffer(at, offer.id, false).trade!.done.length).toBe(at.trade!.done.length);
  });

  it('offers lapse after three days, and when no longer legal; at most three wait', () => {
    const s = dayTo(mk(3), 40);
    const offers: TradeOffer[] = ['TOR', 'MTL', 'BOS', 'NYR'].map((t, i) => ({ id: 100 + i, from: t, deal: gift(s, t), day: s.day, until: s.day + T.maxOffers }));
    const base: LeagueState = { ...s, trade: { ...s.trade!, offers, next: 200 } };
    // On day 3 after the offer they still wait; on day 4 they are gone.
    for (const [k, left] of [[0, 4], [1, 4], [3, 4], [4, 0]] as const) {
      const out = tradeDay({ ...base, day: s.day + k }, { staff: true });
      expect(out.trade!.offers.length).toBe(left);
    }
    // One whose pick has been traded away is dropped at once.
    const moved: LeagueState = { ...base, trade: { ...base.trade!, picks: base.trade!.picks.map((p) => (p.owner === 'TOR' ? { ...p, owner: 'CGY' } : p)) } };
    expect(tradeDay(moved).trade!.offers.map((o) => o.id)).not.toContain(100);
    // The GM already has `maxOffers` waiting: no day makes another.
    const full = { ...base, trade: { ...base.trade!, offers: offers.slice(0, T.maxOffers) } };
    for (let day = s.day; day < s.day + 3; day++) expect(tradeDay({ ...full, day }).trade!.offers.length).toBeLessThanOrEqual(T.maxOffers);
  });

  it('a save on deadline day with offers waiting finishes the same', () => {
    const dl = deadlineDay(mk(3));
    let s = dayTo(mk(3), dl);
    expect(s.day).toBe(dl);
    const offers: TradeOffer[] = ['TOR', 'MTL'].map((t, i) => ({ id: 100 + i, from: t, deal: gift(s, t, i), day: dl - 1, until: dl }));
    s = { ...s, trade: { ...s.trade!, offers, next: 200 } };
    const straight = simUntil(s, sim, 'end');
    const back = loadFromJson(saveToJson(s));
    expect(saveToJson(back)).toBe(saveToJson(s));
    expect(text(simUntil(back, sim, 'end'))).toBe(text(straight));
    // After deadline day the offers lapse in both.
    expect(straight.trade!.offers).toEqual([]);
    // And the same with a staffed run.
    expect(text(simUntil(loadFromJson(saveToJson(s)), sim, 'end', undefined, { staff: true }))).toBe(text(simUntil(s, sim, 'end', undefined, { staff: true })));
  });
});

describe('the same calendar, the same trades', () => {
  it('the same seed gives the same trades; another seed gives others', () => {
    const again = season(3, true);
    expect(JSON.stringify(again.end.trade!.done)).toBe(JSON.stringify(run.end.trade!.done));
    const other = season(5, true);
    expect(other.end.trade!.done.length).toBeGreaterThan(0);
    expect(JSON.stringify(other.end.trade!.done.map((r) => [r.from, r.to, r.gives, r.gets]))).not.toBe(JSON.stringify(run.end.trade!.done.map((r) => [r.from, r.to, r.gives, r.gets])));
  });

  it('a step runs once for a (season, day, step): a second call changes nothing', () => {
    const s = dayTo(mk(3), 100);
    const once = tradeDay(s, { staff: true });
    expect(once.trade!.ran).toBe(`${s.season}:${tradeStamp(s)}:season`);
    expect(tradeDay(once, { staff: true })).toBe(once);
    // The day left open (his game played, the rest not) is not a new day for trades.
    const open = simUntil(s, sim, 'nextUserGame');
    const again = simUntil(open, sim, 'day', undefined, { staff: true });
    expect(again.trade!.done.length).toBeGreaterThanOrEqual(open.trade!.done.length);
  });
});

/** `TUNING.trade.day` with some values replaced for the call (put back after, whatever happens). */
function withDay<X>(over: Record<string, number>, fn: () => X): X {
  const d = T as unknown as Record<string, number>;
  const old = { ...d };
  Object.assign(d, over);
  try { return fn(); } finally { Object.assign(d, old); }
}
/** The day numbers the busy tests run at (a busy rule's own busy and busier ones). */
const DAY_BUSY = { early: 0.45, late: 5, deadline: 16, draft: 14, hockey: 1, pairs: 50, hockeyTries: 6 };
const fingerprint = (s: LeagueState): string => { let h = 2166136261; for (const ch of JSON.stringify(s.trade!.done)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return `${s.trade!.done.length}:${h}`; };
/** The most men (players only) one team received in the season's trades. */
const mostMen = (s: LeagueState): number => {
  const n = new Map<string, number>();
  for (const r of s.trade!.done) {
    n.set(r.to, (n.get(r.to) ?? 0) + r.gives.filter((a) => a.kind === 'player').length);
    n.set(r.from, (n.get(r.from) ?? 0) + r.gets.filter((a) => a.kind === 'player').length);
  }
  return Math.max(0, ...n.values());
};

describe('busy teams are asked less', () => {
  it('a low busy lowers the most men one team trades for in a season', () => {
    // Seed 3 ties at six since men write their own no-trade lists; five of the seeds 3 to 8 are lower.
    const rows = [4, 5].map((seed) => {
      const free = withDay({ ...DAY_BUSY, busy: 1 }, () => mostMen(season(seed, true).end));
      const damped = withDay({ ...DAY_BUSY, busy: 0.3 }, () => mostMen(season(seed, true).end));
      return { seed, free, damped };
    });
    for (const x of rows) expect(x.damped).toBeLessThan(x.free);
  }, 240000);

  it('the same seed gives the same trades twice with a busy below 1', () => {
    const a = withDay({ ...DAY_BUSY, busy: 0.5 }, () => season(3, true).end);
    const b = withDay({ ...DAY_BUSY, busy: 0.5 }, () => season(3, true).end);
    expect(a.trade!.done.length).toBeGreaterThan(0);
    expect(JSON.stringify(a.trade!.done)).toBe(JSON.stringify(b.trade!.done));
    expect(fingerprint(a)).not.toBe(withDay({ ...DAY_BUSY, busy: 1 }, () => fingerprint(season(3, true).end)));
  }, 240000);
});

describe('the summer', () => {
  it('a summer has trades too, once for the draft and each free-agency day, and ends legal', () => {
    const rows: string[] = [];
    let total = 0;
    for (const seed of [3, 5, 9]) {
      const seasonDone = simUntil(seed === 3 ? run.end : season(seed, true).end, sim, 'end', undefined, { staff: true });
      const before = seasonDone.trade!.done.length;
      const calls: string[] = [];
      let s = openSummer(seasonDone, { staff: true });
      calls.push(s.trade!.ran!);
      s = draftSim(setDraftAuto(s, true), 'end');
      expect(s.trade!.ran).toBe(calls[0]);
      for (let guard = 0; guard < 40 && s.market!.step !== 'done'; guard++) {
        s = advanceMarket(s, { staff: true });
        if (s.trade!.ran !== calls[calls.length - 1]) calls.push(s.trade!.ran!);
      }
      expect(s.market!.step).toBe('done');
      const steps = calls.map((k) => k.split(':')[2]);
      // The draft once, a free-agency day each (the tenth is replaced by the completion's key before it can be seen), the completion once, each on a later day than the one before.
      expect(steps.filter((x) => x === 'draft')).toHaveLength(1);
      expect(steps.filter((x) => x === 'fa')).toHaveLength(TUNING.market.fa.days - 1);
      expect(steps.filter((x) => x === 'done')).toHaveLength(1);
      expect(new Set(calls).size).toBe(calls.length);
      const fa = calls.filter((k) => k.endsWith(':fa')).map((k) => Number(k.split(':')[1]));
      fa.slice(1).forEach((x, i) => expect(x).toBe(fa[i]! + 1));
      expect(Number(calls[calls.length - 1]!.split(':')[1])).toBe(fa[fa.length - 1]! + 1);
      expect(fa[0]).toBe(Number(calls[0]!.split(':')[1]) + TUNING.market.resign.days + 1);
      const made = s.trade!.done.length - before;
      total += made;
      rows.push(`seed ${seed}: ${made} summer trades (${s.trade!.done.slice(before).map((r) => r.kind).join(', ')})`);
      // Legal for every team (the GM's team too: the same check as his start-of-season one, for each).
      for (const c of s.clubs) expect(marketProblems({ ...s, userClub: c.id })).toEqual([]);
      for (const c of s.clubs) for (const g of ['F', 'D', 'G'] as const) expect(count(c, g)).toBeLessThanOrEqual(LIMIT[g]);
      // The new season starts: no offers carried over, and the teams are playable.
      const next = startNextSeason(s);
      expect(next.trade!.offers).toEqual([]);
      expect(next.phase).toBe('regular');
    }
    console.log(rows.join('; '));
    expect(total).toBeGreaterThan(0);
  });

  it('closeSeason (a run with no human) trades in the summer too, the GM as a computer team', () => {
    const closed = closeSeason(simUntil(run.end, sim, 'end', undefined, { staff: true }));
    expect(closed.market!.step).toBe('done');
    expect(closed.trade!.ran).toBe(`${closed.season}:${tradeStamp(closed)}:done`);
    expect(closed.trade!.offers).toEqual([]);
  });

  it('the GM is offered in the summer and the offer waits in summer days', () => {
    let s = simUntil(run.end, sim, 'end', undefined, { staff: true });
    // The staffed season before may have traded for him; the draft's opening adds none of his (only offers, never trades of his roster).
    const hisBefore = s.trade!.done.filter((r) => r.from === 'VAN' || r.to === 'VAN').length;
    s = openSummer(s);
    const d = s.draft!;
    expect(d.picks.length).toBeGreaterThan(0);
    expect(s.trade!.ran).toBe(`${s.season}:${tradeStamp(s)}:draft`);
    expect(s.trade!.done.filter((r) => r.from === 'VAN' || r.to === 'VAN').length).toBe(hisBefore);
    expect(s.trade!.offers.length).toBeLessThanOrEqual(T.maxOffers);
    for (const o of s.trade!.offers) expect(o.until - o.day).toBeLessThanOrEqual(T.maxOffers);
  });
});

describe('a taker under the lower limit', () => {
  it('counts salary as a gain: a man worth a little less than a roster spot is a yes for it with the floor option, not without', () => {
    const s = dayTo(mk(3), 60);
    const upper = upperFor(s);
    // Task 4: the season's trades left TOR with no roster room at day 60; the taker is the first team (TOR, then by id) with room for one of MTL's men.
    const giver = 'MTL';
    const roomFor = (id: string): boolean => club(s, giver).players.filter((p) => p.contract !== null && p.expiring !== true).slice(0, 12)
      .some((m) => cannotTrade(s, { from: giver, to: id, gives: [{ kind: 'player', id: m.id }], gets: [] }) === null);
    const taker = ['TOR', ...s.clubs.map((c) => c.id).filter((id) => id !== 'TOR' && id !== giver).sort()].find(roomFor)!;
    const withHit = (st: LeagueState, id: string, hit: number): LeagueState => ({
      ...st, clubs: st.clubs.map((c) => (c.id !== id ? c : { ...c, players: c.players.map((p) => (p.contract === null ? p : { ...p, contract: { ...p.contract, capHit: hit, years: p.contract.years.map((y) => ({ ...y, capHit: hit })) } })) })),
    });
    // The taker's payroll well under the lower limit: every man of his at the same hit, scaled to a payroll 7M under it.
    const n = club(s, taker).players.length;
    const low = withHit(s, taker, Math.floor((lowerOf(upper) - 8_000_000) / n / 25_000) * 25_000);   // round 2: 8M under (task 4: 7M, before: 6M), the taker carries dead money
    expect(capNext(low, taker)).toBeLessThan(lowerOf(upper) - 5_000_000);
    const atFloor = withHit(s, taker, Math.ceil(lowerOf(upper) / n / 25_000) * 25_000);
    expect(capNext(atFloor, taker)).toBeGreaterThanOrEqual(lowerOf(upper));
    let found = 0, checked = 0;
    for (const m of club(low, giver).players.filter((p) => p.contract !== null && p.expiring !== true).slice(0, 12)) {
      for (const hit of [1_000_000, 2_000_000, 3_000_000, 4_000_000, 5_000_000]) {
        const t = { ...low, clubs: low.clubs.map((c) => (c.id !== giver ? c : { ...c, players: c.players.map((p) => (p.id !== m.id ? p : { ...p, overall: 62, age: 34, contract: { ...p.contract!, capHit: hit, years: p.contract!.years.map((y) => ({ ...y, capHit: hit })) } })) })) };
        const dl: Deal = { from: giver, to: taker, gives: [{ kind: 'player', id: m.id }], gets: [] };
        if (cannotTrade(t, dl) !== null) continue;
        checked++;
        const plain = answer(t, taker, dl), floor = answer(t, taker, dl, { floor: true });
        // The option never says no to what the plain answer takes.
        if (plain.yes) expect(floor.yes).toBe(true);
        if (!plain.yes && floor.yes) found++;
        // A team at the floor already gets nothing from it.
        const same = { ...atFloor, clubs: atFloor.clubs.map((c) => (c.id !== giver ? c : t.clubs.find((x) => x.id === giver)!)) };
        expect(answer(same, taker, dl, { floor: true }).yes).toBe(answer(same, taker, dl).yes);
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(found).toBeGreaterThan(0);
  });
});

describe('a league without trades', () => {
  it('plays as before: no trade state, the same season with or without the staff flag', () => {
    const plain = newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, market: true });
    const a = simUntil(dayTo(plain, 0), sim, 'seasonEnd');
    const b = simUntil(dayTo(plain, 0), sim, 'seasonEnd', undefined, { staff: true });
    expect(a.trade).toBeUndefined();
    expect(text(a)).toBe(text(b));
    expect(tradeDay(plain)).toBe(plain);
    expect(attemptsToday(plain)).toBe(0);
  });
});

/** The GM's best forward that no rule keeps from a trade, a plain contract: the man he puts on his block. */
function wanted(s: LeagueState): string {
  return club(s, 'VAN').players.filter((p) => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && groupOf(p.position) === 'F')
    .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1))[1]!.id;
}
const withBlock = (s: LeagueState, ids: string[]): LeagueState => ({ ...s, trade: { ...s.trade!, block: ids } });

describe('the GM\'s block', () => {
  it('a wanted man on his block from day 0 draws an offer over a season; nothing of his changes but by his own commands; never more than maxOffers', () => {
    const s0 = mk(3);
    const man = wanted(s0);
    const start = withBlock(s0, [man]);
    let s = start, max = 0;
    const named: TradeOffer[] = [];
    while (s.phase === 'regular') {
      s = simDay(s, sim);
      max = Math.max(max, s.trade!.offers.length);
      for (const o of s.trade!.offers) if (o.deal.gets.some((a) => a.kind === 'player' && a.id === man) && !named.some((x) => x.id === o.id)) named.push(o);
    }
    console.log(`seed 3, a wanted man on the block: ${named.length} offers for him over the season, ${max} waiting at most`);
    expect(named.length).toBeGreaterThanOrEqual(1);
    expect(max).toBeLessThanOrEqual(T.maxOffers);
    for (const o of named) { expect(o.deal.to).toBe('VAN'); expect(o.deal.from).not.toBe('VAN'); expect(o.until - o.day).toBeLessThanOrEqual(T.maxOffers); }
    // His roster, his picks and his cap are as they were (nobody traded for him, nobody traded him).
    expect(club(s, 'VAN').players.map((p) => p.id).sort()).toEqual(club(start, 'VAN').players.map((p) => p.id).sort());
    expect(s.trade!.picks.filter((k) => k.owner === 'VAN')).toEqual(start.trade!.picks.filter((k) => k.owner === 'VAN'));
    expect(capNext(s, 'VAN')).toBe(capNext(start, 'VAN'));
    expect(s.trade!.done.some((r) => r.from === 'VAN' || r.to === 'VAN')).toBe(false);
  });

  it('an empty block and a contending team: no offer through this route', () => {
    let s = mk(3), max = 0;
    const seenDirs = new Set<string>();
    const states: LeagueState[] = [];
    while (s.phase === 'regular') {
      s = simDay(s, sim); max = Math.max(max, s.trade!.offers.length); seenDirs.add(directionIn(s, 'VAN'));
      if (s.day % 10 === 0) states.push(s);
    }
    expect(seenDirs.has('contending')).toBe(true);
    // An offer from a hockey partner (a man of his for a man of theirs) is a true offer and may come; the block-sale route itself makes nothing with the block empty.
    expect(max).toBeLessThanOrEqual(T.maxOffers);
    expect(states.length).toBeGreaterThan(5);
    for (const x of states) expect(blockSale(withBlock(x, []), () => 0.5, 'season', () => 1)).toBeNull();
    // The same states with one wanted man on the block: the route makes an offer naming him.
    const start = mk(3);
    const man = wanted(start);
    const named = [start, ...states].filter((x) => {
      const plan = blockSale(withBlock(x, [man]), () => 0.5, 'season', () => 1);
      return plan !== null && plan.deal.from === 'VAN' && plan.deal.gives.some((a) => a.kind === 'player' && a.id === man);
    });
    expect(named.length).toBeGreaterThan(0);
  });

  it('with staff the block is not read: his team trades as any computer team', () => {
    const s0 = mk(3);
    let s = withBlock(s0, [wanted(s0)]);
    while (s.phase === 'regular') s = simDay(s, sim, { staff: true });
    expect(s.trade!.offers).toEqual([]);
  });
});

describe('the morning', () => {
  it('standing at deadline day the day\'s trades are made and its offers can still be answered; once it is played the window is closed and the offers are gone', () => {
    const dl = deadlineDay(mk(3));
    const s = dayTo(mk(3), dl);
    expect(s.day).toBe(dl);
    expect(s.trade!.ran).toBe(`${s.season}:${dl}:season`);
    expect(s.trade!.done.filter((r) => r.day === dl).length).toBeGreaterThanOrEqual(1);
    expect(tradeOpen(s)).toBe(true);
    const offer: TradeOffer = { id: 900, from: 'TOR', deal: gift(s, 'TOR'), day: dl, until: dl };
    const offered: LeagueState = { ...s, trade: { ...s.trade!, offers: [offer], next: 901 } };
    expect(answerOffer(offered, 900, true).trade!.picks.find((k) => k.owner === 'VAN')).toBeDefined();
    const after = simDay(offered, sim);
    expect(after.day).toBeGreaterThan(dl);
    expect(tradeOpen(after)).toBe(false);
    expect(after.trade!.offers).toEqual([]);
    expect(() => answerOffer(after, 900, true)).toThrow('No such offer');
  });

  it('every day of the window gets its attempts once, in order, even a deadline day with no games', () => {
    const s0 = mk(3);
    const dl = deadlineDay(s0);
    // A calendar with no game on deadline day (and the day before): the games go with the days.
    const dry: LeagueState = { ...s0, schedule: s0.schedule.filter((g) => g.day !== dl && g.day !== dl - 1) };
    for (const start of [s0, dry]) {
      ran.list.length = 0;
      const end = simUntil(start, sim, 'seasonEnd', undefined, { staff: true });
      expect(end.phase).toBe('playoffs');
      const days = ran.list.filter((k) => k.endsWith(':season')).map((k) => Number(k.split(':')[1]));
      expect(days).toEqual(Array.from({ length: dl + 1 }, (_, i) => i));
      expect(new Set(ran.list).size).toBe(ran.list.length);
    }
  });

  it('a season in one call equals the same season day by day with a save and a load on the morning of deadline day', () => {
    const s0 = mk(3);
    const start = withBlock(s0, [wanted(s0)]);
    const straight = simUntil(start, sim, 'end');
    let s = dayTo(start, deadlineDay(start));
    s = loadFromJson(saveToJson(s));
    const piece = simUntil(s, sim, 'end');
    expect(text(piece)).toBe(text(straight));
    // And day by day to deadline day, then a save and a load, then on.
    let t = start;
    while (t.day < deadlineDay(start)) t = simDay(t, sim);
    expect(text(simUntil(loadFromJson(saveToJson(t)), sim, 'end'))).toBe(text(straight));
  });
});

describe('offers that name what is gone', () => {
  /** A deal of TOR's: one of its plain men to the GM for nothing (legal), and the offer that holds it. */
  const base = (): { s: LeagueState; man: string; offer: TradeOffer } => {
    const s60 = dayTo(mk(3), 60);
    // Room on his team: his two lowest forwards are gone.
    const low = new Set(club(s60, 'VAN').players.filter((p) => groupOf(p.position) === 'F').sort((a, b) => a.overall - b.overall).slice(0, 2).map((p) => p.id));
    const s: LeagueState = { ...s60, clubs: s60.clubs.map((c) => (c.id !== 'VAN' ? c : { ...c, players: c.players.filter((p) => !low.has(p.id)) })) };
    const to = (id: string, to: string): Deal => ({ from: 'TOR', to, gives: [{ kind: 'player', id }], gets: [] });
    const man = club(s, 'TOR').players.find((p) => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && s.trade!.got[p.id] === undefined
      && groupOf(p.position) === 'F' && cannotTrade(s, to(p.id, 'VAN')) === null && cannotTrade(s, to(p.id, 'CGY')) === null)!.id;
    const deal = to(man, 'VAN');
    const offer: TradeOffer = { id: 900, from: 'TOR', deal, day: s.day, until: s.day + T.maxOffers };
    return { s: { ...s, trade: { ...s.trade!, offers: [offer], next: 901 } }, man, offer };
  };
  const dropped = (s: LeagueState): boolean => { const out = tradeDay(s); return !out.trade!.offers.some((o) => o.id === 900); };

  it('stays while it is whole, goes when the man was traded, retired or bought out', () => {
    const { s, man } = base();
    expect(dropped(s)).toBe(false);
    const traded = makeTrade(s, { from: 'TOR', to: 'CGY', gives: [{ kind: 'player', id: man }], gets: [] });
    expect(traded.trade!.offers).toHaveLength(1);
    expect(dropped(traded)).toBe(true);
    const retired: LeagueState = { ...s, clubs: s.clubs.map((c) => (c.id !== 'TOR' ? c : { ...c, players: c.players.filter((p) => p.id !== man) })) };
    expect(dropped(retired)).toBe(true);
    const bought = releaseWithDeadMoney(s, 'TOR', man);
    expect(club(bought, 'TOR').players.some((p) => p.id === man)).toBe(false);
    expect(dropped(bought)).toBe(true);
    // With the staff flag and when the window is shut the same, and nothing throws.
    expect(() => tradeDay(retired, { staff: true })).not.toThrow();
    expect(tradeDay({ ...retired, phase: 'playoffs' }).trade!.offers).toEqual([]);
  });

  it('goes when the pick it names has been used', () => {
    let s = openSummer(simUntil(run.end, sim, 'end', undefined, { staff: true }));
    const d = s.draft!;
    const k = d.picks[2]!;
    const owner = k.club;
    const pick = { kind: 'pick' as const, year: d.year, round: k.round, original: k.from ?? k.club };
    const deal: Deal = { from: owner, to: owner === 'VAN' ? 'TOR' : 'VAN', gives: [pick], gets: [] };
    expect(cannotTrade(s, deal)).toBeNull();
    const offer: TradeOffer = { id: 900, from: owner, deal, day: tradeStamp(s), until: tradeStamp(s) + T.maxOffers };
    s = { ...s, trade: { ...s.trade!, offers: [offer], next: 901 } };
    expect(tradeDay(s).trade!.offers).toHaveLength(1);
    // The clock passes the pick (the staff makes every pick, his too): the offer is dropped at the next step, with no throw.
    s = draftSim(setDraftAuto(s, true), 'next');
    s = draftSim(s, 'next');
    s = draftSim(s, 'next');
    expect(s.draft!.at).toBeGreaterThan(2);
    expect(s.trade!.offers).toHaveLength(1);
    expect(tradeDay(s).trade!.offers).toEqual([]);
  });
});

describe('a cap trade', () => {
  it('is a man (and a pick) its sender values at nothing or less, to a taker that says yes', () => {
    // The deadline day's burst, over many seeded days, until one is a cap trade.
    const dl = deadlineDay(mk(3));
    const s = dayTo(mk(3), dl - 1);
    const open: LeagueState = { ...s, day: dl, trade: { ...s.trade!, ran: undefined } };
    let found: { pre: LeagueState; deal: Deal } | undefined;
    for (let k = 0; k < 80 && found === undefined; k++) {
      seen.list.length = 0;
      const out = tradeDay({ ...open, seed: open.seed + 7919 * k }, { staff: true });
      const done = out.trade!.done.slice(open.trade!.done.length);
      done.forEach((r, i) => { if (r.kind === 'cap' && found === undefined) found = { pre: seen.list[i]!.pre as LeagueState, deal: seen.list[i]!.deal as Deal }; });
    }
    expect(found).toBeDefined();
    const { pre, deal } = found!;
    // The rule coded: what the sender gives is worth nothing to it; the taker answers yes counting salary under the lower limit as a gain.
    expect(deal.gets).toEqual([]);
    expect(deal.gives.reduce((sum, a) => sum + assetValue(pre, deal.from, a), 0)).toBeLessThanOrEqual(0);
    expect(answer(pre, deal.to, deal, { floor: true })).toEqual({ yes: true });
    expect(cannotTrade(pre, deal)).toBeNull();
  });
});

describe('the core is not shopped', () => {
  it('no cap trade of a season sends a core man, and no hockey trade pairs men more than `like` overall points apart', () => {
    let cap = 0, hockey = 0;
    recorded.forEach(({ pre, deal }, i) => {
      const kind = run.end.trade!.done[i]!.kind;
      if (kind === 'cap') {
        cap++;
        const core = coreOf(pre, deal.from);
        for (const a of deal.gives) if (a.kind === 'player') expect(core.has(a.id)).toBe(false);
      } else if (kind === 'hockey') {
        hockey++;
        const men = [...deal.gives, ...deal.gets].filter((a) => a.kind === 'player').map((a) => pre.clubs.flatMap((c) => c.players).find((p) => p.id === (a as { id: string }).id)!.overall);
        expect(men).toHaveLength(2);
        expect(Math.abs(men[0]! - men[1]!)).toBeLessThanOrEqual(T.like);
      }
    });
    console.log(`season 3 (staffed): ${cap} cap trades, ${hockey} hockey trades read`);
    expect(cap + hockey).toBeGreaterThan(0);
  });
});

describe('a summer trade says when', () => {
  it('records and news carry the stamp and step: the draft, free-agency days, the completion, each later than the one before; a saved league keeps them', () => {
    const seasonDone = simUntil(run.end, sim, 'end', undefined, { staff: true });
    const before = seasonDone.trade!.done.length;
    let s = openSummer(seasonDone, { staff: true });
    const base = tradeStamp(s);
    s = draftSim(setDraftAuto(s, true), 'end');
    for (let guard = 0; guard < 40 && s.market!.step !== 'done'; guard++) s = advanceMarket(s, { staff: true });
    const made = s.trade!.done.slice(before);
    expect(made.length).toBeGreaterThan(0);
    const order = ['draft', 'resign', 'fa', 'close'];
    let last = -1;
    for (const r of made) {
      expect(r.stamp).toBeDefined();
      expect(order).toContain(r.step);
      expect(r.stamp!).toBeGreaterThanOrEqual(last);
      last = r.stamp!;
      if (r.step === 'draft') expect(r.stamp).toBe(base);
      if (r.step === 'fa') { expect(r.stamp!).toBeGreaterThan(base + TUNING.market.resign.days); expect(r.stamp!).toBeLessThanOrEqual(base + TUNING.market.resign.days + TUNING.market.fa.days); }
      if (r.step === 'close') expect(r.stamp).toBe(base + TUNING.market.resign.days + TUNING.market.fa.days);
    }
    expect(made.map((r) => order.indexOf(r.step!))).toEqual(made.map((r) => order.indexOf(r.step!)).sort((a, b) => a - b));
    // The season's own trades say `season`; every item of the news about a summer trade says the same as its record.
    for (const r of seasonDone.trade!.done) { expect(r.step).toBe('season'); expect(r.stamp).toBe(r.day); }
    const items = s.news.filter((n) => n.kind === 'trade' && n.step !== undefined && n.step !== 'season');
    expect(items.length).toBeGreaterThan(0);
    for (const n of items) expect(made.some((r) => r.step === n.step && r.stamp === n.stamp)).toBe(true);
    console.log('summer trades:', made.map((r) => `${r.step}@${r.stamp}`).join(' '));
    const again = loadFromJson(saveToJson(s));
    expect(again.trade!.done.slice(before)).toEqual(made);
  });
});

describe('once the summer is complete', () => {
  it('a deal that leaves a team short of the dressing numbers is refused, the GM\'s too; before that step the same deal is not refused for it', () => {
    const closed = closeSeason(simUntil(run.end, sim, 'end', undefined, { staff: true }));
    expect(closed.market!.step).toBe('done');
    // VAN is left with exactly twelve forwards; one of them goes to a team with room.
    const keep = new Set(club(closed, 'VAN').players.filter((p) => groupOf(p.position) === 'F').sort((a, b) => b.overall - a.overall).slice(0, 12).map((p) => p.id));
    const thin: LeagueState = { ...closed, clubs: closed.clubs.map((c) => (c.id !== 'VAN' ? c : { ...c, players: c.players.filter((p) => groupOf(p.position) !== 'F' || keep.has(p.id)) })) };
    const man = club(thin, 'VAN').players.filter((p) => groupOf(p.position) === 'F' && p.contract !== null && p.expiring !== true).sort((a, b) => a.overall - b.overall)[0]!;
    const reasons = thin.clubs.filter((c) => c.id !== 'VAN').map((c) => cannotTrade(thin, { from: 'VAN', to: c.id, gives: [{ kind: 'player', id: man.id }], gets: [] }));
    expect(reasons).toContain('Too few to dress');
    expect(reasons).not.toContain(null);
    const during: LeagueState = { ...thin, market: { ...thin.market!, step: 'fa', day: 3 } };
    const before = during.clubs.filter((c) => c.id !== 'VAN').map((c) => cannotTrade(during, { from: 'VAN', to: c.id, gives: [{ kind: 'player', id: man.id }], gets: [] }));
    expect(before).not.toContain('Too few to dress');
  });
});

describe('deadline day (task 4)', () => {
  it('an offer made on deadline day can be accepted that day', () => {
    const dl = deadlineDay(mk(3));
    const before = dayTo(mk(3), dl - 1);
    // Every man of his who can be had on the block: some team calls on deadline day's morning.
    const mine = club(before, 'VAN').players.filter((p) => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null)).map((p) => p.id);
    let got: { s: LeagueState; offer: TradeOffer } | undefined;
    for (let k = 0; k < 30 && got === undefined; k++) {
      const s = dayTo(withBlock({ ...before, seed: before.seed + 1000 * k }, mine), dl);
      expect(s.day).toBe(dl);
      const offer = s.trade!.offers.find((o) => o.day === dl);
      if (offer !== undefined) got = { s, offer };
    }
    expect(got).toBeDefined();
    const { s, offer } = got!;
    expect(offer.until).toBe(dl);
    expect(tradeOpen(s)).toBe(true);
    expect(offersNow(s).map((o) => o.id)).toContain(offer.id);
    const yes = answerOffer(s, offer.id, true);
    expect(yes.trade!.done.length).toBe(s.trade!.done.length + 1);
    expect(yes.trade!.done[yes.trade!.done.length - 1]!.day).toBe(dl);
    // The next day the window is shut and the offer is gone.
    const after = simDay(s, sim);
    expect(after.trade!.offers.some((o) => o.id === offer.id)).toBe(false);
    expect(() => answerOffer(after, offer.id, true)).toThrow('No such offer');
  }, 240000);
});

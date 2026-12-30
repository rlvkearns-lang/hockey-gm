/** The year's biggest trades and signings: a trade's size, the summer's signings kept for the year, and the five of each kept with the season. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { closeSeason, loadFromJson, newLeague, openSummer, saveToJson, simUntil, startNextSeason, TUNING, type Deal, type LeagueState, type ProspectsFile, type Signing } from '../src/index';
import { cannotTrade, makeTrade } from '../src/trade';
import { assetValue } from '../src/trade-value';
import { fakeSim, leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const opts = { growth: true, prospects: file, market: true, trades: true, picks: picksFile() };
const mk = (): LeagueState => newLeague(leagueFile(), 'VAN', 3, opts);
const pick = (year: number, round: number, original: string) => ({ kind: 'pick' as const, year, round, original });
const give = (from: string, to: string, round: number): Deal => ({ from, to, gives: [pick(2028, round, from)], gets: [] });
const fake = (id: string, years: number, capHit: number, kind: Signing['kind'], to = 'TOR'): Signing => ({ id, name: `Man ${id}`, position: 'C', from: null, to, years, capHit, day: 0, kind });

let first: LeagueState;       // the first season, three trades made in it, played to the end
let closed: LeagueState;      // its close
let second: LeagueState;      // the second season started
let secondClosed: LeagueState;
beforeAll(() => {
  let s = mk();
  s = makeTrade(s, give('ANA', 'BUF', 7));   // small, early
  s = makeTrade(s, give('CBJ', 'CHI', 1));   // big
  s = makeTrade(s, give('DET', 'EDM', 4));   // middle
  first = s;
  closed = closeSeason(simUntil(s, fakeSim(), 'end'));
  // A trade of the summer, made after the close: it belongs to no season's list.
  second = startNextSeason(closed);
  secondClosed = closeSeason(simUntil(second, fakeSim(), 'end'));
}, 300000);

describe('a trade\'s size', () => {
  it('is the larger side by what each receiver makes of the pieces', () => {
    const s = mk();
    const d: Deal = { from: 'ANA', to: 'BUF', gives: [pick(2028, 1, 'ANA')], gets: [pick(2029, 3, 'BUF')] };
    expect(cannotTrade(s, d)).toBeNull();
    const toSide = d.gives.reduce((n, a) => n + Math.max(0, assetValue(s, 'BUF', a)), 0);
    const fromSide = d.gets.reduce((n, a) => n + Math.max(0, assetValue(s, 'ANA', a)), 0);
    const out = makeTrade(s, d);
    const rec = out.trade!.done[out.trade!.done.length - 1]!;
    expect(rec.size).toBe(Math.round(Math.max(toSide, fromSide)));
    expect(rec.size!).toBeGreaterThan(0);
  });
  it('a pick for nothing is sized by what the taker makes of it', () => {
    const rec = first.trade!.done.map((t) => t.size!);
    expect(rec[1]!).toBeGreaterThan(rec[0]!);
  });
});

describe('the close of a season', () => {
  it('lists the biggest first, then the earlier day, then the lower id', () => {
    const season = closed.history[0]!;
    const mine = closed.trade!.done.filter((t) => t.season === season.season && t.step === 'season');
    expect(mine.length).toBeGreaterThan(3);
    const want = mine.slice().sort((x, y) => y.size! - x.size! || (x.date < y.date ? -1 : x.date > y.date ? 1 : 0) || x.id - y.id).slice(0, 5);
    expect(season.moves!.trades).toEqual(want.map((t) => ({ date: t.date, from: t.from, to: t.to, gives: t.gives, gets: t.gets })));
    const sizes = want.map((t) => t.size!);
    expect(sizes).toEqual(sizes.slice().sort((x, y) => y - x));
  });
  it('two trades of different size: the bigger first; the summers either side are left out', () => {
    const s = simUntil(first, fakeSim(), 'end');
    const rec = (id: number, size: number, step: 'season' | 'draft' | 'resign' | 'fa' | 'close', season: string, date: string) =>
      ({ id, day: 5, date, season, from: 'TOR', to: 'BOS', gives: [{ kind: 'pick' as const, text: `T${id}` }], gets: [], stamp: 5, step, size });
    const done = [rec(901, 50, 'season', s.season, '2026-11-01'), rec(902, 900, 'season', s.season, '2026-12-01'), rec(903, 5000, 'fa', '2025-26', '2026-07-10'), rec(904, 5000, 'draft', s.season, '2027-06-28')];
    const out = closeSeason({ ...s, trade: { ...s.trade!, done } }).history[0]!.moves!.trades;
    expect(out.map((t) => t.gives[0]!.text)).toEqual(['T902', 'T901']);
  });
  it('keeps at most five trades', () => {
    expect(closed.history[0]!.moves!.trades.length).toBeLessThanOrEqual(5);
    expect(secondClosed.history[1]!.moves!.trades.length).toBeLessThanOrEqual(5);
  });
  it('leaves the trades of the summer out of the season\'s list', () => {
    // A summer trade made after the final belongs to neither the year just closed nor the one after.
    let s = closed;
    expect(s.offseason).not.toBeNull();
    // A team that still has its own first of 2028.
    const own = s.trade!.picks.find((p) => p.year === 2028 && p.round === 1 && p.owner === p.original && p.original !== 'WSH' && p.original !== s.userClub)!.original;
    const big = give(own, 'WSH', 1);
    expect(cannotTrade(s, big)).toBeNull();
    s = makeTrade(s, big);
    expect(s.trade!.done[s.trade!.done.length - 1]!.step).not.toBe('season');
    const next = closeSeason(simUntil(startNextSeason(s), fakeSim(), 'end'));
    const texts = next.history[1]!.moves?.trades.map((x) => x.gives.map((g) => g.text).join()) ?? [];
    expect(texts).not.toContain(`2028 1st (${own})`);
  });
  it('the second season lists only its own trades', () => {
    for (const t of secondClosed.history[1]!.moves?.trades ?? []) expect(t.date >= second.start).toBe(true);
  });
});

describe('the signings of the year', () => {
  it('`before` holds the summer\'s ten biggest re-signs and free agents when the next season starts', () => {
    const summerSigned = secondClosed.market === undefined ? [] : second.market!.before!;
    expect(summerSigned.length).toBeGreaterThan(0);
    expect(summerSigned.length).toBeLessThanOrEqual(10);
    for (const s of summerSigned) expect(['resign', 'fa']).toContain(s.kind);
    const sizes = summerSigned.map((s) => s.years * s.capHit);
    expect(sizes).toEqual(sizes.slice().sort((a, b) => b - a));
    expect(second.market!.signed).toEqual([]);
  });
  it('the close lists the five biggest of `before` and the season\'s own, never a fill or a qualify', () => {
    const before = second.market!.before!;
    const huge = [fake('x1', 8, 20_000_000, 'fa'), fake('x2', 8, 30_000_000, 'fill'), fake('x3', 8, 30_000_000, 'qualify'), fake('x4', 1, 100_000, 'resign')];
    const s = { ...simUntil(second, fakeSim(), 'end') };
    const withIn = { ...s, market: { ...s.market!, signed: [...s.market!.signed, ...huge] } };
    const out = closeSeason(withIn).history[1]!.moves!.signings;
    expect(out.length).toBe(5);
    expect(out.map((x) => x.id)).toContain('x1');
    expect(out.map((x) => x.id)).not.toContain('x2');
    expect(out.map((x) => x.id)).not.toContain('x3');
    const pool = [...before, fake('x1', 8, 20_000_000, 'fa')].sort((a, b) => b.years * b.capHit - a.years * a.capHit || b.years - a.years || (a.name < b.name ? -1 : 1)).slice(0, 5);
    expect(out.map((x) => x.id)).toEqual(pool.map((x) => x.id));
    for (const o of out) expect(['resign', 'fa']).toContain(o.kind);
  });
  it('a first season has only its own signings; a league with neither has no moves', () => {
    const plain = closeSeason(simUntil(newLeague(leagueFile(), 'VAN', 3, { growth: true }), fakeSim(), 'end'));
    expect(plain.history[0]!.moves).toBeUndefined();
  });
});

describe('old saves', () => {
  it('a state with no size and no before closes a season without throwing', () => {
    const s = simUntil(second, fakeSim(), 'end');
    const { before: _b, ...market } = s.market!;
    const old: LeagueState = { ...s, market, trade: { ...s.trade!, done: s.trade!.done.map(({ size: _z, ...t }) => t) } };
    expect(() => closeSeason(old)).not.toThrow();
  });
  it('save and load keep the moves', () => {
    const back = loadFromJson(saveToJson(closed));
    expect(back.history[0]!.moves).toEqual(closed.history[0]!.moves);
    expect(back.market!.before).toEqual(closed.market!.before);
  });
});

describe('the record of trades', () => {
  it('holds more than a year of them', () => {
    expect(TUNING.trade.deal.record).toBe(120);
  });
});

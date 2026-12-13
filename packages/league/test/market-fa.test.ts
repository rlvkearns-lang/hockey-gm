/** Free agency: ten days between the re-signing window and the end of the summer. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { advanceMarket, skipResign, draftSim, loadFromJson, marketSim, newLeague, openSummer, saveToJson, setDraftAuto, simUntil, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { askToday, cannotSign, capNext, fitOf, fitParts, gmStanding, nextUpper, playFaDay, reasonOf, releaseWithDeadMoney, settleFa, standOf } from '../src/market';
import { standings } from '../src/standings';
import { flatContract, nextSeasonLabel } from '../src/labels';
import { groupOf, marketHit, minimumHit, preferredYears, teamPays } from '../src/value';
import type { FreeAgent, LeaguePlayer } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const men = (st: LeagueState) => st.clubs.flatMap((c) => c.players);
const snap = (x: number) => Math.round(x / TUNING.market.round) * TUNING.market.round;
const maxHit = (upper: number) => Math.floor((TUNING.market.maxShare * upper) / TUNING.market.round) * TUNING.market.round;

let drafted: LeagueState, fa1: LeagueState, summer: LeagueState, upper: number;
const days: LeagueState[] = [];

beforeAll(() => {
  const done = simUntil(newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, market: true }), fakeSim(), 'end');
  drafted = draftSim(setDraftAuto(openSummer(done), true), 'end');
  upper = nextUpper(drafted);
  fa1 = skipResign(drafted, { staff: true });
  days[1] = fa1;
  for (let d = 2; d <= 10; d++) days[d] = advanceMarket(days[d - 1]!, { staff: true });
  summer = advanceMarket(days[10]!, { staff: true });
}, 240000);

describe('the ten days', () => {
  it('free agency runs ten days and ends the summer', () => {
    expect(drafted.market!.step).toBe('resign');
    let st = drafted;
    const seen: number[] = [];
    for (let i = 0; i < 15; i++) {
      st = advanceMarket(st, { staff: true });
      if (st.market!.step === 'fa') seen.push(st.market!.day);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(st.market!.step).toBe('done');
    expect(advanceMarket(st, { staff: true })).toBe(st);
    expect(saveToJson(st)).toBe(saveToJson(summer));
  });

  it('the best men go early', () => {
    const top = fa1.freeAgents!.map((f) => ({ id: f.player.id, hit: marketHit(f.player, fa1, upper) })).sort((a, b) => b.hit - a.hit || (a.id < b.id ? -1 : 1)).slice(0, 20);
    expect(top).toHaveLength(20);
    const early = new Set(summer.market!.signed.filter((s) => s.kind === 'fa' && s.day <= 2).map((s) => s.id));
    expect(top.filter((t) => early.has(t.id)).length).toBeGreaterThanOrEqual(12);
  });

  it('nobody breaks the rules', () => {
    const lo = minimumHit(upper), hi = maxHit(upper);
    const fas = summer.market!.signed.filter((s) => s.kind === 'fa');
    expect(fas.length).toBeGreaterThan(20);
    for (const s of fas) {
      expect(s.years, s.name).toBeGreaterThanOrEqual(1);
      expect(s.years, s.name).toBeLessThanOrEqual(s.to === s.from ? 7 : 6);
      expect(s.capHit % TUNING.market.round).toBe(0);
      expect(s.capHit).toBeGreaterThanOrEqual(lo);
      expect(s.capHit).toBeLessThanOrEqual(hi);
      expect(s.day).toBeGreaterThanOrEqual(1);
      expect(s.day).toBeLessThanOrEqual(11);
    }
    const arrived = new Set(summer.offseason!.rookies.map((r) => r.id));
    for (const c of summer.clubs) {
      expect(c.cap.hit + c.cap.dead, c.id).toBeLessThanOrEqual(summer.capLimits.upper);
      const n = { F: 0, D: 0, G: 0 }, before = { F: 0, D: 0, G: 0 };
      for (const p of c.players) { n[groupOf(p.position)]++; if (!arrived.has(p.id)) before[groupOf(p.position)]++; }
      expect(n.F, c.id).toBeGreaterThanOrEqual(14); expect(n.D, c.id).toBeGreaterThanOrEqual(8); expect(n.G, c.id).toBeGreaterThanOrEqual(3);
      expect(before.F, c.id).toBeLessThanOrEqual(16); expect(before.D, c.id).toBeLessThanOrEqual(9); expect(before.G, c.id).toBeLessThanOrEqual(3);
    }
  });

  it('asks fall from day 4', () => {
    // A man still in the pool on the last day of the pool's life with a real ask.
    let last = 0, pick: string | null = null;
    for (let d = 10; d >= 1 && pick === null; d--) {
      const f = days[d]!.freeAgents!.filter((x) => x.ask.capHit >= 1_500_000).sort((a, b) => b.ask.capHit - a.ask.capHit || (a.player.id < b.player.id ? -1 : 1))[0];
      if (f !== undefined) { pick = f.player.id; last = d; }
    }
    expect(pick).not.toBeNull();
    expect(last).toBeGreaterThanOrEqual(5);
    let prev = Infinity;
    for (let d = 1; d <= last; d++) {
      const st = days[d]!;
      const f = st.freeAgents!.find((x) => x.player.id === pick)!;
      const today = askToday(st, f);
      const floor = Math.max(minimumHit(upper), 0.85 * marketHit(f.player, st, upper));
      if (d <= 3) expect(today).toBe(f.ask.capHit);
      else expect(today).toBeLessThan(prev);
      expect(today).toBeGreaterThanOrEqual(floor);
      expect(today % TUNING.market.round).toBe(0);
      prev = today;
    }
  });

  it('fit is steady and bounded', () => {
    const pool = fa1.freeAgents!.slice(0, 30);
    const F = TUNING.market.fa.fit;
    for (const f of pool) {
      for (const c of fa1.clubs) {
        const a = fitOf(fa1, c.id, f);
        expect(fitOf(fa1, c.id, f)).toBe(a);
        expect(a).toBeGreaterThanOrEqual(1 - F.contend - F.personal);
        expect(a).toBeLessThanOrEqual(1 + F.role + F.contend + F.home + F.personal);
      }
      if (f.from !== null) {
        const away = { ...f, from: null };
        expect(fitOf(fa1, f.from, f) - fitOf(fa1, f.from, away)).toBeCloseTo(F.home, 9);
      }
    }
  });

  it('a save on day 4 finishes the same', () => {
    const fa4 = days[4]!;
    expect(fa4.market!.day).toBe(4);
    const one = saveToJson(summer);
    expect(saveToJson(marketSim(fa4, { staff: true }))).toBe(one);
    expect(saveToJson(marketSim(loadFromJson(saveToJson(fa4), leagueFile(), undefined, file), { staff: true }))).toBe(one);
  });
});

describe('after day 10', () => {
  it('no team stays short while a man it could sign is left', () => {
    // Right after day 10's settling, before the summer completes (arrivals not yet signed).
    const settled = settleFa(playFaDay(days[10]!, true), true);
    expect(settled.market!.step).toBe('fa');
    const min = { years: 1, capHit: minimumHit(nextUpper(settled)) };
    for (const c of settled.clubs) {
      const n = { F: 0, D: 0, G: 0 };
      for (const p of c.players) n[groupOf(p.position)]++;
      const need = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };
      for (const g of ['F', 'D', 'G'] as const) {
        if (n[g] >= need[g]) continue;
        const could = settled.freeAgents!.filter((f) => groupOf(f.player.position) === g && f.barred !== c.id && cannotSign(settled, c.id, f.player, min, f.from === c.id) === null);
        expect(could.map((f) => f.player.name), `${c.id} ${g}`).toEqual([]);
      }
    }
    for (const c of summer.clubs) {
      const n = { F: 0, D: 0, G: 0 };
      for (const p of c.players) n[groupOf(p.position)]++;
      expect(n.F).toBeGreaterThanOrEqual(14); expect(n.D).toBeGreaterThanOrEqual(8); expect(n.G).toBeGreaterThanOrEqual(3);
      expect(c.cap.hit + c.cap.dead).toBeLessThanOrEqual(summer.capLimits.upper);
    }
  });

  it('floors are chased', () => {
    expect(summer.clubs.filter((c) => c.cap.hit + c.cap.dead < summer.capLimits.lower).length).toBeLessThanOrEqual(2);
  });

  it('a kept RFA signs for one year at market', () => {
    const kept = men(fa1).filter((p) => p.expiring === true);
    expect(kept.length).toBeGreaterThan(5);
    const q = summer.market!.signed.filter((s) => s.kind === 'qualify');
    expect(q.length).toBe(kept.length);
    const byId = new Map(kept.map((p) => [p.id, p] as const));
    for (const s of q) {
      const p = byId.get(s.id)!;
      expect(s.years).toBe(1);
      expect(s.capHit).toBe(marketHit(p, fa1, upper, true));
      expect(s.to).toBe(fa1.clubs.find((c) => c.players.some((x) => x.id === s.id))!.id);
    }
    expect(men(summer).some((p) => p.expiring !== undefined)).toBe(false);
  });

  it('a team over the limit buys out', () => {
    const tor = days[10]!.clubs.find((c) => c.id === 'TOR')!;
    const star = tor.players.filter((p) => p.expiring !== true && p.contract !== null).sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0]!;
    const need = upper + 5_000_000 - capNext(days[10]!, 'TOR');
    const years = Math.max(2, star.contract!.years.filter((y) => y.season >= '2027-28').length);
    const hit = star.contract!.capHit + need;
    const edited: LeagueState = { ...days[10]!, clubs: days[10]!.clubs.map((c) => (c.id === 'TOR' ? { ...c, players: c.players.map((p) => (p.id === star.id ? { ...p, contract: flatContract('2027-28', years, hit, 'UFA') } : p)) } : c)) };
    expect(capNext(edited, 'TOR')).toBe(upper + 5_000_000);
    const out = advanceMarket(edited, { staff: true });
    const t = out.clubs.find((c) => c.id === 'TOR')!;
    expect(t.cap.hit + t.cap.dead).toBeLessThanOrEqual(out.capLimits.upper);
    const gone = out.freeAgents!.filter((f) => f.barred === 'TOR');
    expect(gone.map((f) => f.player.id)).toContain(star.id);
    expect(t.deadMoney!.length).toBe(gone.length);
    const d = t.deadMoney!.find((x) => x.id === star.id)!;
    expect(d.hit).toBe(snap(hit / (star.age < 26 ? 6 : 3)));
    let through = '2027-28';
    for (let i = 1; i < 2 * years; i++) through = nextSeasonLabel(through);
    expect(d.through).toBe(through);
    expect(gone.find((f) => f.player.id === star.id)!.from).toBe('TOR');
  });
});

describe("the GM's offers", () => {
  const room = (st: LeagueState, left: number): LeagueState => {
    const van = st.clubs.find((c) => c.id === 'VAN')!;
    const mine = van.players.filter((p) => p.expiring !== true);
    const each = Math.floor((upper - left) / mine.length / 25_000) * 25_000;
    const ids = new Set(mine.map((p) => p.id));
    return { ...st, clubs: st.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((p) => (ids.has(p.id) ? { ...p, contract: flatContract('2027-28', 2, each, 'UFA') } : p)) } : c)) };
  };
  const topMen = (st: LeagueState, n: number, g?: 'F' | 'D' | 'G') => st.freeAgents!.filter((f) => g === undefined || groupOf(f.player.position) === g)
    .sort((a, b) => marketHit(b.player, st, upper) - marketHit(a.player, st, upper) || (a.player.id < b.player.id ? -1 : 1)).slice(0, n);
  const offer = (f: { player: { id: string; name: string } }, terms: { years: number; capHit: number }) => ({ player: f.player.id, name: f.player.name, terms });

  it('an offer far above every bid wins on the day his bar is met', () => {
    const f = topMen(fa1, 40).find((x) => 2 * marketHit(x.player, fa1, upper) <= maxHit(upper) && groupOf(x.player.position) !== 'G')!;
    const terms = { years: Math.min(6, preferredYears(f.player, fa1)), capHit: Math.min(maxHit(upper), snap(2 * f.ask.capHit)) };
    const st = { ...room(fa1, 30_000_000), market: { ...fa1.market!, offers: [offer(f, terms)] } };
    const out = advanceMarket(st);
    const s = out.market!.signed.find((x) => x.id === f.player.id)!;
    expect(s.to).toBe('VAN');
    expect(s.day).toBe(1);
    expect(s.capHit).toBe(terms.capHit);
    expect(out.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === f.player.id)).toBe(true);
    expect(out.market!.offers.some((o) => o.player === f.player.id)).toBe(false);
  });

  it('an offer of the minimum to a top man loses for money', () => {
    const f = topMen(fa1, 3)[0]!;
    const st = { ...room(fa1, 30_000_000), market: { ...fa1.market!, offers: [offer(f, { years: 1, capHit: minimumHit(upper) })] } };
    const out = advanceMarket(st);
    const s = out.market!.signed.find((x) => x.id === f.player.id)!;
    expect(s.to).not.toBe('VAN');
    const o = out.market!.offers.find((x) => x.player === f.player.id)!;
    expect(o.lost!.reason).toBe('money');
    expect(o.lost!.to).toBe(s.to);
    expect(o.lost!.terms).toEqual({ years: s.years, capHit: s.capHit });
  });

  it('an offer that no longer fits after another signing is dropped, not lost', () => {
    const [a, b] = topMen(fa1, 60).filter((x) => 2 * marketHit(x.player, fa1, upper) <= maxHit(upper) && groupOf(x.player.position) === 'F');
    const hit = (f: typeof a) => Math.min(maxHit(upper), snap(2 * f!.ask.capHit));
    const mk = (f: typeof a) => offer(f!, { years: Math.min(6, preferredYears(f!.player, fa1)), capHit: hit(f) });
    // The user's kept restricted men and the roster spots he is short of are held back from his room (Task 4): the room is that plus the two offers' hits.
    const held = gmStanding(fa1, 'F', a!.player.id, false, [mk(b)]);
    const left = Math.floor((hit(a) + hit(b) / 2 + held) / 25_000) * 25_000;
    const st = { ...room(fa1, left), market: { ...fa1.market!, offers: [mk(a), mk(b)] } };
    expect(capNext(st, 'VAN') + hit(a)).toBeLessThanOrEqual(upper);
    const out = advanceMarket(st);
    expect(out.market!.signed.find((x) => x.id === a!.player.id)!.to).toBe('VAN');
    expect(out.market!.offers.some((o) => o.player === b!.player.id)).toBe(false);
    expect(out.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === b!.player.id)).toBe(false);
  });

  it('where an offer stands', () => {
    expect(standOf(100, [])).toBe('mix');
    expect(standOf(100, [90, 80])).toBe('leading');
    expect(standOf(100, [100])).toBe('leading');
    expect(standOf(96, [100])).toBe('mix');
    expect(standOf(94, [100])).toBe('behind');
  });
});

describe('settling, by hand', () => {
  const payrollTo = (st: LeagueState, id: string, target: number): LeagueState => {
    const c = st.clubs.find((x) => x.id === id)!;
    const star = c.players.filter((p) => p.contract !== null).sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0]!;
    const hit = star.contract!.capHit + target - capNext(st, id);
    return { ...st, clubs: st.clubs.map((x) => (x.id === id ? { ...x, players: x.players.map((p) => (p.id === star.id ? { ...p, contract: flatContract('2027-28', 2, hit, 'UFA') } : p)) } : x)) };
  };
  /** Day 10's state with the pool emptied; `first` is the worst team (settled first), `last` the best (made the user's, so nothing of his interferes). */
  const base = (): { st: LeagueState; first: string; last: string; lower: number } => {
    const d = days[10]!;
    const order = standings(d).map((r) => r.club).reverse();
    const first = order[0]!, last = order[order.length - 1]!;
    const lower = Math.floor((upper * TUNING.capLimits.lower) / 100_000) * 100_000;
    const st = { ...d, userClub: last, freeAgents: [], market: { ...d.market!, bids: [], offers: [] } };
    // Every team sits between the limits, so only the team a test shapes has anything to do.
    let shaped: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === first ? { ...c, players: c.players.filter((p) => p.expiring !== true) } : c)) };
    for (const c of shaped.clubs) shaped = payrollTo(shaped, c.id, Math.floor((lower + upper) / 2 / 25_000) * 25_000);
    return { st: shaped, first, last, lower };
  };
  /** Takes men (by predicate, best first) off their teams (not `except`) into the pool at `askCap`. */
  const toPool = (st: LeagueState, except: string, pick: (p: LeaguePlayer) => boolean, n: number, askCap: number): { st: LeagueState; men: FreeAgent[] } => {
    const found = st.clubs.filter((c) => c.id !== except).flatMap((c) => c.players.filter((p) => p.expiring !== true && pick(p)).map((p) => ({ p, from: c.id })))
      .sort((a, b) => b.p.overall - a.p.overall || (a.p.id < b.p.id ? -1 : 1)).slice(0, n);
    const ids = new Set(found.map((x) => x.p.id));
    const men = found.map((x) => ({ player: x.p, from: x.from, ask: { years: 1, capHit: askCap }, day: 0 }));
    return { st: { ...st, clubs: st.clubs.map((c) => ({ ...c, players: c.players.filter((p) => !ids.has(p.id)) })), freeAgents: men }, men };
  };
  const goalieCase = () => {
    const b = base();
    let st = b.st;
    const t = st.clubs.find((c) => c.id === b.first)!;
    const keep = t.players.find((p) => p.position === 'G')!;
    st = { ...st, clubs: st.clubs.map((c) => (c.id === b.first ? { ...c, players: c.players.filter((p) => p.position !== 'G' || p.id === keep.id) } : c)) };
    st = payrollTo(st, b.first, Math.floor((b.lower + upper) / 2 / 25_000) * 25_000);
    const r = toPool(st, b.first, (p) => p.position === 'G', 1, minimumHit(upper));
    return { ...b, st: r.st, goalie: r.men[0]! };
  };

  it('a short team fills a goalie from the pool at the minimum for a year', () => {
    const { st, first, goalie } = goalieCase();
    const out = settleFa(st, true);
    const s = out.market!.signed.find((x) => x.id === goalie.player.id)!;
    expect(s.kind).toBe('fill');
    expect(s.to).toBe(first);
    expect(s.years).toBe(1);
    expect(s.capHit).toBe(minimumHit(upper));
    expect(out.freeAgents!.some((f) => f.player.id === goalie.player.id)).toBe(false);
  });

  it("a man signed while settling ends the GM's offer to him", () => {
    const { st, first, goalie } = goalieCase();
    const terms = { years: 3, capHit: 3_000_000 };
    const withOffer = { ...st, market: { ...st.market!, offers: [{ player: goalie.player.id, name: goalie.player.name, terms }] } };
    const out = settleFa(withOffer, true);
    const o = out.market!.offers.find((x) => x.player === goalie.player.id)!;
    expect(o.lost!.to).toBe(first);
    expect(o.lost!.terms).toEqual({ years: 1, capHit: minimumHit(upper) });
    expect(['money', 'longer', 'shorter', 'role', 'contender', 'home', 'close']).toContain(o.lost!.reason);
    // His own team's signing removes the offer instead.
    const mine = settleFa({ ...withOffer, userClub: first }, true);
    expect(mine.market!.offers.some((x) => x.player === goalie.player.id)).toBe(false);
  });

  it('a team under the lower limit overpays by at most 15% and stops at the floor', () => {
    const b = base();
    let st = payrollTo(b.st, b.first, b.lower - 1_000_000);
    expect(capNext(st, b.first)).toBe(b.lower - 1_000_000);
    const r = toPool(st, b.first, (p) => p.position !== 'G' && groupOf(p.position) === 'F', 2, 2_000_000);
    st = r.st;
    const out = settleFa(st, true);
    const ids = new Set(r.men.map((x) => x.player.id));
    const mine = out.market!.signed.filter((x) => x.to === b.first && x.kind === 'fa' && ids.has(x.id));
    expect(mine).toHaveLength(1);
    const f = r.men.find((x) => x.player.id === mine[0]!.id)!;
    expect(mine[0]!.years).toBe(1);
    expect(mine[0]!.capHit).toBeGreaterThanOrEqual(askToday(st, f));
    expect(mine[0]!.capHit).toBeLessThanOrEqual(askToday(st, f) * (1 + TUNING.market.floorOver));
    expect(capNext(out, b.first)).toBeGreaterThanOrEqual(b.lower);
    // The other man was not chased for.
    expect(out.market!.signed.filter((x) => x.to === b.first && x.kind === 'fa' && ids.has(x.id) && x.id !== mine[0]!.id)).toHaveLength(0);
  });

  /** Day 1 of free agency with the pool the test sets; every team but `first` and the user is full to the limit, so only `first` can bid. */
  const dayOne = (st: LeagueState, first: string): LeagueState => {
    let s: LeagueState = { ...st, market: { ...st.market!, step: 'fa', day: 1, bids: [], offers: [] } };
    for (const c of s.clubs) if (c.id !== first && c.id !== s.userClub) s = payrollTo(s, c.id, upper - 100_000);
    return s;
  };

  it('a team bids on the best man first, not on the biggest surplus', () => {
    const b = base();
    const forwards = b.st.clubs.filter((c) => c.id !== b.first).flatMap((c) => c.players.filter((p) => p.expiring !== true && groupOf(p.position) === 'F' && p.position !== 'G').map((p) => ({ p, from: c.id })))
      .sort((x, y) => y.p.overall - x.p.overall || (x.p.id < y.p.id ? -1 : 1));
    const star = forwards[25]!, cheap = forwards[100]!;
    const upperNow = nextUpper(b.st);
    const ids = new Set([star.p.id, cheap.p.id]);
    const clubs = b.st.clubs.map((c) => ({ ...c, players: c.players.filter((p) => !ids.has(p.id)) }));
    // The star asks a fair price below what teams pay; the cheaper man asks the league minimum, so his room (pay minus ask) is the larger.
    const pool = [
      { player: star.p, from: star.from, ask: { years: 1, capHit: snap(marketHit(star.p, b.st, upperNow) * 0.9) }, day: 0 },
      { player: cheap.p, from: cheap.from, ask: { years: 1, capHit: minimumHit(upperNow) }, day: 0 },
    ];
    expect(marketHit(star.p, b.st, upperNow)).toBeGreaterThan(marketHit(cheap.p, b.st, upperNow));
    const st = dayOne({ ...b.st, clubs, freeAgents: pool }, b.first);
    const out = playFaDay(st, false);
    const bidOn = (id: string) => out.market!.bids.some((x) => x.player === id) || out.market!.signed.some((x) => x.id === id);
    expect(bidOn(star.p.id)).toBe(true);
    expect(bidOn(cheap.p.id)).toBe(false);
  });

  it('a team under the lower limit bids up to floorOver above what it would pay', () => {
    const b = base();
    const man = b.st.clubs.filter((c) => c.id !== b.first).flatMap((c) => c.players.filter((p) => p.expiring !== true && groupOf(p.position) === 'F')
      .map((p) => ({ p, from: c.id }))).sort((x, y) => y.p.overall - x.p.overall || (x.p.id < y.p.id ? -1 : 1))[25]!;
    const upperNow = nextUpper(b.st);
    const clubs = b.st.clubs.map((c) => ({ ...c, players: c.players.filter((p) => p.id !== man.p.id) }));
    const mid = { ...b.st, clubs };
    const pays = teamPays(mid, b.first, mid.market!.directions[b.first]!, man.p, upperNow);
    const ask = snap(pays * 1.1);
    expect(ask).toBeGreaterThan(pays);
    const pool = [{ player: man.p, from: man.from, ask: { years: 1, capHit: ask }, day: 0 }];
    const signedTo = (s0: LeagueState) => playFaDay(dayOne({ ...s0, freeAgents: pool }, b.first), false).market!.signed.find((x) => x.id === man.p.id);
    // At a middle payroll he asks more than the team would pay: no bid.
    expect(signedTo(mid)).toBeUndefined();
    // Under the lower limit the team bids what he asks (at most `floorOver` over its price) and he signs.
    const low = payrollTo(mid, b.first, b.lower - 5_000_000);
    const got = signedTo(low);
    expect(got?.to).toBe(b.first);
    expect(got!.capHit).toBeGreaterThanOrEqual(ask);
    expect(got!.capHit).toBeLessThanOrEqual(pays * (1 + TUNING.market.floorOver) + TUNING.market.round);
  });

  it('dead money for a man under 26 is one sixth', () => {
    const d = days[10]!;
    const c = d.clubs.find((x) => x.id === 'TOR')!;
    const man = c.players.find((p) => p.expiring !== true && p.contract !== null && p.contract.capHit > 2_000_000)!;
    const young = { ...d, clubs: d.clubs.map((x) => (x.id === 'TOR' ? { ...x, players: x.players.map((p) => (p.id === man.id ? { ...p, age: 24 } : p)) } : x)) };
    const out = releaseWithDeadMoney(young, 'TOR', man.id);
    const dead = out.clubs.find((x) => x.id === 'TOR')!.deadMoney!.find((x) => x.id === man.id)!;
    expect(dead.hit).toBe(snap(man.contract!.capHit / 6));
    const old = releaseWithDeadMoney({ ...d, clubs: d.clubs.map((x) => (x.id === 'TOR' ? { ...x, players: x.players.map((p) => (p.id === man.id ? { ...p, age: 30 } : p)) } : x)) }, 'TOR', man.id);
    expect(old.clubs.find((x) => x.id === 'TOR')!.deadMoney!.find((x) => x.id === man.id)!.hit).toBe(snap(man.contract!.capHit / 3));
  });
});

describe('why an offer was lost', () => {
  let st: LeagueState, free: FreeAgent, prefer: number;
  const hit = 3_000_000;
  beforeAll(() => {
    st = fa1;
    free = { ...fa1.freeAgents!.find((f) => f.player.age >= 26 && f.player.position !== 'G')!, from: null };
    prefer = preferredYears(free.player, st);
  });
  /** A pair of teams (winner, mine) whose fit parts differ as `want` says for the man `f` (the others equal). */
  const pair = (f: FreeAgent, want: (a: ReturnType<typeof fitParts>, b: ReturnType<typeof fitParts>) => boolean): [string, string] => {
    for (const a of st.clubs) for (const b of st.clubs) {
      if (a.id === b.id) continue;
      if (want(fitParts(st, a.id, f), fitParts(st, b.id, f))) return [a.id, b.id];
    }
    throw new Error('no such pair of teams');
  };
  const same = (a: ReturnType<typeof fitParts>, b: ReturnType<typeof fitParts>, skip: 'role' | 'winning' | 'home' | null) =>
    (skip === 'role' || a.role === b.role) && (skip === 'winning' || a.winning === b.winning) && (skip === 'home' || a.home === b.home);
  const t = (years: number, capHit = hit) => ({ years, capHit });

  it('longer and shorter', () => {
    const [w, m] = pair(free, (a, b) => same(a, b, null));
    expect(reasonOf(st, free, { club: w, terms: t(prefer) }, { club: m, terms: t(prefer - 3) })).toBe('longer');
    expect(reasonOf(st, free, { club: w, terms: t(prefer) }, { club: m, terms: t(prefer + 3) })).toBe('shorter');
  });
  it('role', () => {
    const [w, m] = pair(free, (a, b) => a.role - b.role > 0.05 && same(a, b, 'role'));
    expect(reasonOf(st, free, { club: w, terms: t(prefer) }, { club: m, terms: t(prefer) })).toBe('role');
  });
  it('contender', () => {
    const [w, m] = pair(free, (a, b) => a.winning - b.winning > 0.03 && same(a, b, 'winning'));
    expect(reasonOf(st, free, { club: w, terms: t(prefer) }, { club: m, terms: t(prefer) })).toBe('contender');
  });
  it('home', () => {
    const [w, m] = pair(free, (a, b) => same(a, b, null));
    expect(reasonOf(st, { ...free, from: w }, { club: w, terms: t(prefer) }, { club: m, terms: t(prefer) })).toBe('home');
  });
  it('close', () => {
    const [w, m] = pair(free, (a, b) => same(a, b, null));
    expect(reasonOf(st, free, { club: w, terms: t(prefer) }, { club: m, terms: t(prefer) })).toBe('close');
    expect(reasonOf(st, free, { club: w, terms: t(prefer, hit * 1.015) }, { club: m, terms: t(prefer) })).toBe('close');
    expect(reasonOf(st, free, { club: w, terms: t(prefer, hit * 1.1) }, { club: m, terms: t(prefer) })).toBe('money');
  });
});

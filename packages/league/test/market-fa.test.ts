/** Free agency: ten days between the re-signing window and the end of the summer. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { advanceMarket, draftSim, loadFromJson, marketSim, newLeague, openSummer, saveToJson, setDraftAuto, simUntil, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { askToday, cannotSign, capNext, fitOf, gmStanding, nextUpper, standOf } from '../src/market';
import { flatContract, nextSeasonLabel } from '../src/labels';
import { groupOf, marketHit, minimumHit, preferredYears } from '../src/value';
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
  fa1 = advanceMarket(drafted, { staff: true });
  days[1] = fa1;
  for (let d = 2; d <= 10; d++) days[d] = advanceMarket(days[d - 1]!, { staff: true });
  summer = advanceMarket(days[10]!, { staff: true });
}, 240000);

describe('the ten days', () => {
  it('free agency runs ten days and ends the summer', () => {
    expect(drafted.market!.step).toBe('resign');
    let st = drafted;
    const seen: number[] = [];
    for (let i = 0; i < 11; i++) {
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
    const arrived = new Set(summer.offseason!.rookies.map((r) => r.id));
    const min = { years: 1, capHit: minimumHit(summer.capLimits.upper) };
    // The men left from free agency itself (not those an arrival or a buy-out pushed out afterwards, who joined on day 11).
    const left = summer.freeAgents!.filter((f) => f.day < 11);
    for (const c of summer.clubs) {
      const n = { F: 0, D: 0, G: 0 };
      for (const p of c.players) if (!arrived.has(p.id)) n[groupOf(p.position)]++;
      const need = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };
      for (const g of ['F', 'D', 'G'] as const) {
        if (n[g] >= need[g]) continue;
        const could = left.filter((f) => groupOf(f.player.position) === g && f.barred !== c.id && cannotSign(summer, c.id, f.player, min, f.from === c.id) === null);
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

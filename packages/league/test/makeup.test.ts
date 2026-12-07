/** A prospect's make-up, the class's leagues by rank, the lottery's winners. */
import { createHash } from 'node:crypto';
import { GOALIE_ATTRS, SKATER_ATTRS, STYLES } from '@hockey/engine';
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeClass, makeRookie, newLeague, openSummer, simUntil, type LeagueState, type ProspectsFile } from '../src/index';
import { draftYear, drawLottery, lotteryOrder, openDraft } from '../src/draft';
import { streamOf } from '../src/growth';
import { makeupOf, styleName } from '../src/makeup';
import { arrive } from '../src/rookies';
import { gradeOfLeague } from '../src/places';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const POSITIONS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'] as const;

describe('makeupOf', () => {
  it('is the same for the same id and seed, differs between ids, and a goalie has no style', () => {
    const a = makeupOf({ id: 'p2027-5', position: 'C' }, 9), b = makeupOf({ id: 'p2027-5', position: 'C' }, 9);
    expect(a).toEqual(b);
    expect(makeupOf({ id: 'p2027-6', position: 'C' }, 9)).not.toEqual(a);
    expect(makeupOf({ id: 'p2027-5', position: 'C' }, 10)).not.toEqual(a);
    const g = makeupOf({ id: 'p2027-7', position: 'G' }, 9);
    expect(g.primary).toBeNull();
    expect(g.secondary).toBeNull();
    expect(g.gNoise).toHaveLength(GOALIE_ATTRS.length);
    expect(a.noise).toHaveLength(SKATER_ATTRS.length);
    expect(a.primary).not.toBeNull();
  });

  it('names every style, and the names are all different', () => {
    const names = (Object.keys(STYLES) as (keyof typeof STYLES)[]).map((k) => styleName(k));
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice().sort()).toEqual(['Sniper', 'Playmaker', 'Power forward', 'Two-way forward', 'Grinder', 'Offensive defenceman', 'Two-way defenceman', 'Defensive defenceman', 'Shutdown forward', 'Speedster', 'Enforcer'].sort());
  });
});

describe('an arriving prospect', () => {
  let st: LeagueState;
  beforeAll(() => { st = newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }); }, 60000);

  it('has the same style and the same five best attributes whichever season he arrives in', () => {
    const club = st.clubs[0]!;
    const sample = st.prospects!.filter((p) => p.position !== 'G').slice(0, 40);
    for (const p of sample) {
      const x = arrive(p, club, '2027-28', st.seed), y = arrive(p, club, '2029-30', st.seed);
      expect(y.style).toEqual(x.style);
      const best = (q: typeof x) => SKATER_ATTRS.slice().sort((a, b) => q.attrs[b] - q.attrs[a] || (a < b ? -1 : 1)).slice(0, 5);
      expect(best(y)).toEqual(best(x));
    }
  });
});

describe('makeRookie without a make-up', () => {
  it('returns what it returned before the make-up existed (50 rookies; the hash was taken from the code before the change)', () => {
    const out: string[] = [];
    for (let i = 0; i < 50; i++) out.push(JSON.stringify(makeRookie(streamOf(11, `mk${i}`, 'test'), 'TOR', POSITIONS[i % 6]!, 64 + (i % 20), `r2027-${i}`, '2027-28')));
    expect(createHash('sha256').update(out.join('\n')).digest('hex')).toBe('b405039fc5d84f75fd048bed4cbc799c70998c154725020520bafd7d10848819');
  });

  it('with a make-up uses its style and does not draw its own', () => {
    const m = makeupOf({ id: 'x1', position: 'C' }, 4);
    const p = makeRookie(streamOf(1, 'a', 'b'), 'TOR', 'C', 70, 'x1', '2027-28', undefined, m);
    expect(p.style).toEqual({ primary: m.primary, secondary: m.secondary });
    const q = makeRookie(streamOf(2, 'c', 'd'), 'TOR', 'C', 70, 'x1', '2027-28', undefined, m);
    expect(q.style).toEqual(p.style);
    const best = (x: typeof p) => SKATER_ATTRS.slice().sort((a, b) => x.attrs[b] - x.attrs[a] || (a < b ? -1 : 1)).slice(0, 5);
    expect(best(q)).toEqual(best(p));
    const other = makeupOf({ id: 'x2', position: 'C' }, 4);
    const r = makeRookie(streamOf(1, 'a', 'b'), 'TOR', 'C', 70, 'x1', '2027-28', undefined, { ...m, noise: other.noise });
    expect(r.style).toEqual(p.style);
    expect(r.attrs).not.toEqual(p.attrs);
  });
});

describe('the class by rank', () => {
  it("shares of leagues are as before; of the 32 best ceilings none is in a grade D league and at most 6 in grade C", () => {
    const counts: Record<string, number>[] = [];
    for (let s = 1; s <= 20; s++) {
      const c = makeClass(s, 2027, file.shares, new Set());
      const m: Record<string, number> = {};
      for (const p of c) m[p.league] = (m[p.league] ?? 0) + 1;
      counts.push(Object.fromEntries(Object.entries(m).sort()));
      const top = c.slice().sort((a, b) => b.ceil - a.ceil).slice(0, 32);
      expect(top.filter((p) => gradeOfLeague(p.league) === 'D')).toHaveLength(0);
      expect(top.filter((p) => gradeOfLeague(p.league) === 'C').length).toBeLessThanOrEqual(6);
    }
    expect(createHash('sha256').update(JSON.stringify(counts)).digest('hex')).toBe('31e0ddf99345d82292e9aebe79afc16ab41c076fe8cb84e9a1e6c1bb0decde47');
  });
});

describe('the lottery winners', () => {
  let done: LeagueState;
  beforeAll(() => { done = openSummer(simUntil(newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }), fakeSim(), 'end')); }, 120000);

  it('lists the draw winners, the worst team included, and openDraft records every one', () => {
    const order = lotteryOrder(done).sort((a, b) => a.before - b.before).map((x) => x.club);
    const worst = order[0]!;
    let seed = 1;
    for (; seed < 5000; seed++) if (drawLottery(order, seed, 2027, {}).winners[0] === worst) break;
    const r = drawLottery(order, seed, 2027, {});
    expect(r.winners[0]).toBe(worst);
    expect(r.order).toHaveLength(16);
    expect(r.winners.length).toBe(2);
    expect(r.order.find((x) => x.club === worst)!.after).toBe(1);
    const base = { ...done, lotteryWins: {} as Record<string, number[]> };
    let s2 = 1;
    for (; s2 < 5000; s2++) if (drawLottery(missedOf(base, s2), s2, draftYear(base), {}).winners[0] === worstOf(base)) break;
    const opened = openDraft({ ...base, seed: s2 });
    expect(opened.lotteryWins![worstOf(base)]).toContain(draftYear(base));
  });

  it('leaves out of the next draw a team with two wins in the window', () => {
    const order = lotteryOrder(done).sort((a, b) => a.before - b.before).map((x) => x.club);
    const worst = order[0]!;
    for (let seed = 1; seed < 400; seed++) {
      const r = drawLottery(order, seed, 2027, { [worst]: [2026, 2025] });
      expect(r.winners).not.toContain(worst);
    }
  });
});

function worstOf(st: LeagueState): string { return lotteryOrder(st).sort((a, b) => a.before - b.before)[0]!.club; }
function missedOf(st: LeagueState, seed: number): string[] { return lotteryOrder({ ...st, seed }).sort((a, b) => a.before - b.before).map((x) => x.club); }

/** The value model: what a player is worth, what he asks, what a team would pay (fitted to the real contracts in the league file). */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { newLeague, simUntil, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { askOf, directionOf, directionsOf, groupOf, marketHit, marketShare, minimumHit, preferredYears, teamPays, worth } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

const M = TUNING.market;
let st: LeagueState;
const upper = () => st.capLimits.upper;
const everyone = () => st.clubs.flatMap((c) => c.players);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]!; };

beforeAll(() => { st = newLeague(leagueFile(), 'VAN', 3, { growth: true }); }, 120000);

describe('the minimum', () => {
  it('the minimum is 0.85% of the cap in steps of 25,000', () => {
    expect(minimumHit(104_000_000)).toBe(875_000);
    expect(minimumHit(120_000_000)).toBe(1_025_000);
  });
});

describe('the fit', () => {
  it('the model sits on the real medians', () => {
    const bands: [number, number][] = [[72, 76], [76, 79], [79, 82], [82, 85], [85, 88], [88, 91], [91, 94], [94, 100]];
    const men = everyone().filter((p) => p.age >= 25 && p.age <= 31);
    for (const [lo, hi] of bands) {
      const inBand = men.filter((p) => p.overall >= lo && p.overall < hi);
      expect(inBand.length, `${lo}-${hi}`).toBeGreaterThan(0);
      const real = median(inBand.map((p) => p.contract!.capHit / upper()));
      const model = median(inBand.map((p) => marketShare(p, st)));
      expect(Math.abs(model / real - 1), `${lo}-${hi}: model ${model} real ${real}`).toBeLessThanOrEqual(0.25);
    }
  });

  it("the league's payroll comes out right", () => {
    // Entry-level deals (aged 24 or less, a real share of 0.0097 or less) are left out.
    const all = everyone().filter((p) => !(p.age <= 24 && p.contract!.capHit / upper() <= 0.0097));
    const model = all.reduce((s, p) => s + marketHit(p, st, upper(), p.contract!.expiry === 'RFA' && p.age <= 24), 0);
    const real = all.reduce((s, p) => s + p.contract!.capHit, 0);
    expect(model / real).toBeGreaterThanOrEqual(0.88);
    expect(model / real).toBeLessThanOrEqual(1.12);
  });

  it('young men past their entry deal are priced like the real ones', () => {
    const men = everyone().filter((p) => p.age >= 22 && p.age <= 25 && p.contract!.capHit / upper() > 0.0097);
    const model = men.reduce((s, p) => s + marketHit(p, st, upper(), true), 0);
    const real = men.reduce((s, p) => s + p.contract!.capHit, 0);
    expect(model / real).toBeGreaterThanOrEqual(0.8);
    expect(model / real).toBeLessThanOrEqual(1.15);
  });

  it('a restricted man never costs more than the same man unrestricted, and a good one never the minimum', () => {
    for (const p of everyone().filter((q) => q.age <= 26)) expect(marketShare(p, st, true)).toBeLessThanOrEqual(marketShare(p, st, false));
    const star = { ...everyone().find((q) => q.position === 'C')!, age: 22, overall: 84 };
    expect(marketHit(star, st, upper(), true)).toBeGreaterThanOrEqual(3 * minimumHit(upper()));
  });

  it('nobody is priced outside the limits', () => {
    for (const p of everyone()) for (const rfa of [false, true]) {
      const s = marketShare(p, st, rfa);
      expect(s).toBeGreaterThanOrEqual(M.minShare);
      expect(s).toBeLessThanOrEqual(M.maxShare);
      const h = marketHit(p, st, upper(), rfa);
      expect(h % M.round).toBe(0);
      expect(h).toBeGreaterThanOrEqual(minimumHit(upper()));
      expect(h).toBeLessThanOrEqual(M.maxShare * upper());
    }
  });

  it('better never costs less', () => {
    for (const base of [everyone().find((p) => p.position === 'C')!, everyone().find((p) => p.position === 'LD')!, everyone().find((p) => p.position === 'G')!]) {
      let last = 0;
      for (let o = 60; o <= 99; o++) {
        const s = marketShare({ ...base, overall: o }, st);
        expect(s).toBeGreaterThanOrEqual(last);
        last = s;
      }
    }
  });

  it('a young man with shown potential above his overall is priced above the same man locked', () => {
    const p = { ...everyone().find((q) => q.position === 'C' && q.age <= 22)!, overall: 78 };
    const open = { ...st, shown: { ...st.shown, [p.id]: { stars: 4.5, tier: 'Top line', sure: 'medium', range: [86, 92], locked: false, pot: null } } } as LeagueState;
    const locked = { ...st, shown: { ...st.shown, [p.id]: { stars: 4.5, tier: 'Top line', sure: 'medium', range: [86, 92], locked: true, pot: null } } } as LeagueState;
    expect(marketShare(p, open)).toBeGreaterThan(marketShare(p, locked));
  });

  it('the position group is G, D or F', () => {
    expect([groupOf('G'), groupOf('LD'), groupOf('RD'), groupOf('C'), groupOf('LW'), groupOf('RW')]).toEqual(['G', 'D', 'D', 'F', 'F', 'F']);
  });
});

describe('what he asks', () => {
  it('asks are steady and spread', () => {
    const all = everyone();
    let sum = 0;
    for (const p of all) {
      const a = askOf(p, st, upper()), b = askOf(p, st, upper());
      expect(a).toEqual(b);
      const ratio = a.capHit / marketHit(p, st, upper());
      expect(ratio).toBeGreaterThanOrEqual(M.askSpread[0]);
      expect(ratio).toBeLessThanOrEqual(M.askSpread[1]);
      sum += ratio;
      expect(a.years).toBeGreaterThanOrEqual(1);
      expect(a.years).toBeLessThanOrEqual(M.maxYears.own);
      expect(a.capHit % M.round).toBe(0);
    }
    expect(sum / all.length).toBeGreaterThanOrEqual(0.99);
    expect(sum / all.length).toBeLessThanOrEqual(1.03);
    const old = { ...all[0]!, age: 36 };
    expect(askOf(old, st, upper()).years).toBe(1);
    for (const p of all.filter((q) => q.age >= 35)) expect(preferredYears(p, st)).toBe(1);
    for (const p of all.filter((q) => q.age >= 32 && q.age <= 34)) expect(preferredYears(p, st)).toBeLessThanOrEqual(2);
  });

  it('a different summer is a different draw', () => {
    const next = { ...st, season: '2027-28' };
    const differ = everyone().filter((p) => askOf(p, st, upper()).capHit !== askOf(p, next, upper()).capHit).length;
    expect(differ).toBeGreaterThan(100);
  });

  it('worth falls 4% a year away from the years he prefers', () => {
    expect(worth({ years: 3, capHit: 1_000_000 }, 5)).toBe(920_000);
    expect(worth({ years: 5, capHit: 1_000_000 }, 5)).toBe(1_000_000);
    expect(worth({ years: 7, capHit: 1_000_000 }, 5)).toBe(920_000);
  });
});

describe('teams', () => {
  let played: LeagueState;
  beforeAll(() => { played = simUntil(newLeague(leagueFile(), 'VAN', 3, { growth: true }), fakeSim(), 'seasonEnd'); }, 120000);

  it('directions cover the league', () => {
    const rows = [...played.clubs].map((c) => ({ id: c.id, pts: 2 * played.records[c.id]!.w + played.records[c.id]!.otl }));
    const dirs = new Map(rows.map((r) => [r.id, directionOf(played, r.id)]));
    const top = [...rows].sort((a, b) => b.pts - a.pts).slice(0, 10);
    expect([...dirs.values()].filter((d) => d === 'contending').length).toBe(10);
    for (const r of top) expect(dirs.get(r.id), r.id).toBe('contending');
    const kinds = new Set(dirs.values());
    expect(kinds.has('bubble')).toBe(true);
    expect(kinds.has('retooling') || kinds.has('rebuilding')).toBe(true);
  });

  it('a direction follows the state it is asked about', () => {
    expect(directionsOf(st)).toEqual(directionsOf(st));
    const before = directionsOf(st);
    expect(directionOf(st, 'VAN')).toBe(before['VAN']);
    const after = directionsOf(played);
    const moved = st.clubs.filter((c) => before[c.id] !== after[c.id]);
    expect(moved.length).toBeGreaterThan(0);
    const id = moved[0]!.id;
    expect(directionOf(st, id)).not.toBe(directionOf(played, id));
    expect(directionOf(played, id)).toBe(directionOf(played, id));
  });

  it('a fresh league, before any game, still has directions', () => {
    const kinds = new Set(st.clubs.map((c) => directionOf(st, c.id)));
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  });

  it('a league with prospects sorts its teams the same way, counting the prospect pool', () => {
    const withPros = newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: prospectsJson as unknown as ProspectsFile });
    const kinds = withPros.clubs.map((c) => directionOf(withPros, c.id));
    expect(kinds.filter((k) => k === 'contending').length).toBe(10);
    expect(kinds.filter((k) => k === 'bubble').length).toBe(8);
    expect(kinds.filter((k) => k === 'retooling' || k === 'rebuilding').length).toBe(14);
  });

  it('teams disagree, within 6% and the bend', () => {
    const p = everyone().find((q) => q.position === 'C' && q.overall > 80 && q.age >= 28)!;
    const m = marketHit(p, st, upper());
    const seen = new Set<number>();
    for (const c of st.clubs) {
      for (const dir of ['contending', 'bubble', 'retooling', 'rebuilding'] as const) {
        const v = teamPays(st, c.id, dir, p, upper());
        expect(v).toBeGreaterThanOrEqual(m * 0.94 * M.heat - 1);
        expect(v).toBeLessThanOrEqual(m * 1.06 * 1.08 * M.heat + 1);
      }
      seen.add(teamPays(st, c.id, directionOf(st, c.id), p, upper()));
    }
    expect(seen.size).toBeGreaterThanOrEqual(20);
  });

  it('contenders pay old men more and rebuilders young men, the others pay market', () => {
    const old = { ...everyone().find((q) => q.position === 'C' && q.overall > 80)!, age: 30 };
    const young = { ...old, age: 22 };
    const c = st.clubs[0]!.id;
    const meanOf = (dir: 'contending' | 'bubble' | 'retooling' | 'rebuilding', p: typeof old) => st.clubs.reduce((s, k) => s + teamPays(st, k.id, dir, p, upper()), 0) / st.clubs.length;
    expect(meanOf('contending', old)).toBeGreaterThan(meanOf('bubble', old) * 1.04);
    expect(meanOf('rebuilding', young)).toBeGreaterThan(meanOf('bubble', young) * 1.04);
    expect(meanOf('rebuilding', old)).toBeLessThan(meanOf('contending', old));
    expect(teamPays(st, c, 'bubble', old, upper())).toBe(teamPays(st, c, 'bubble', old, upper()));
  });
});

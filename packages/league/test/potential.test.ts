import { describe, expect, it } from 'vitest';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { TUNING } from '../src/tuning';
import { lockAge, potentialOverall, showPotential, starsOf, tierOf } from '../src/potential';
import { makeDev } from '../src/growth';
import { newLeague } from '../src/season';
import { loadFromJson, saveToJson } from '../src/save';
import type { Dev, LeaguePlayer, ShownPotential } from '../src/types';
import { leagueFile } from './helpers';

const all: LeaguePlayer[] = leagueFile().clubs.flatMap((c) => c.players);
const devOf = (p: LeaguePlayer): Dev => makeDev(p, 7);
const d: Dev = { pot: [], timing: 0, fade: 1, drive: 1, offset: 0 };
const skater = (age: number) => all.find((p) => p.position !== 'G' && p.age === age && p.overall < 90)!;
const p28 = all.find((p) => p.position !== 'G' && p.age === 28)!;
const young = all.filter((p) => p.position !== 'G' && p.age <= 22);
const isF = (p: LeaguePlayer) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const SEASON = '2026-27';

describe('potential as shown', () => {
  it('locks at 26 for an early developer and 27 otherwise', () => {
    expect(lockAge({ ...d, timing: -1.5 })).toBe(26);
    expect(lockAge({ ...d, timing: -1 })).toBe(26);
    expect(lockAge({ ...d, timing: -0.5 })).toBe(27);
    expect(lockAge({ ...d, timing: 0 })).toBe(27);
  });

  it('a locked player shows the tier of what he is, no range, no certainty, no bar estimate', () => {
    const s = showPotential(p28, devOf(p28), 400, 7, SEASON);
    expect(s).toMatchObject({ locked: true, tier: tierOf(p28.position, p28.overall), range: null, sure: null, pot: null });
    expect(s.stars).toBe(starsOf(p28.overall));
  });

  it('the estimate is the same all season and can differ the next', () => {
    const p = skater(19), dv = devOf(p);
    const a = showPotential(p, dv, 0, 7, SEASON);
    expect(showPotential(p, dv, 0, 7, SEASON)).toEqual(a);
    const others = young.map((q) => [showPotential(q, devOf(q), 0, 7, SEASON), showPotential(q, devOf(q), 0, 7, '2027-28')] as const);
    expect(others.filter(([x, y]) => JSON.stringify(x) !== JSON.stringify(y)).length).toBeGreaterThan(others.length / 2);
  });

  it('an 18-year-old with no games is low certainty with a wide range; a 25-year-old with 400 games is high', () => {
    const p18 = { ...skater(19), age: 18 }, p25 = { ...skater(25), age: 25, overall: 80 };
    const a = showPotential(p18, devOf(p18), 0, 7, SEASON), b = showPotential(p25, { ...devOf(p25), timing: 0 }, 400, 7, SEASON);
    expect(a.sure).toBe('low');
    expect(a.range![1] - a.range![0]).toBeGreaterThan(b.range![1] - b.range![0] + 5);
    expect(b.sure).toBe('high');
  });

  it('the shown range never starts below his overall and never ends above 99', () => {
    for (const p of all) {
      const s = showPotential(p, devOf(p), p.real?.gp ?? 0, 7, SEASON);
      if (s.range === null) continue;
      expect(s.range[0]).toBeGreaterThanOrEqual(p.overall);
      expect(s.range[1]).toBeLessThanOrEqual(99);
      expect(s.range[0]).toBeLessThanOrEqual(s.range[1]);
    }
  });

  it('with prev given, the tier moves at most one step', () => {
    const names = ['Franchise', 'Elite', 'Top line', 'Top 6', 'Top 9', 'Depth'];
    let moved = 0;
    for (const p of young) {
      const dv = devOf(p), free = showPotential(p, dv, 0, 7, SEASON);
      if (free.locked) continue;
      const prev: ShownPotential = { ...free, tier: 'Depth' };
      const s = showPotential(p, dv, 0, 7, SEASON, !isF(p) ? undefined : prev);
      if (!isF(p)) continue;
      // one step from Depth is Top 9, unless his current overall is already above it (it wins)
      expect(names.indexOf(s.tier)).toBeGreaterThanOrEqual(Math.min(names.indexOf('Top 9'), names.indexOf(tierOf(p.position, p.overall))));
      if (s.tier !== free.tier) moved++;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('tier names follow position: a defenceman is Top pair / Top 4 / Bottom pair, a goalie Starter / Backup', () => {
    expect([90, 86, 82, 78, 70].map((o) => tierOf('LD', o))).toEqual(['Elite', 'Top pair', 'Top 4', 'Bottom pair', 'Depth']);
    expect([95, 91, 86, 82, 80, 78, 70].map((o) => tierOf('G', o))).toEqual(['Franchise', 'Elite', 'Starter', 'Starter', 'Backup', 'Backup', 'Depth']);
    expect([94, 90, 86, 82, 78, 70].map((o) => tierOf('C', o))).toEqual(['Franchise', 'Elite', 'Top line', 'Top 6', 'Top 9', 'Depth']);
    expect(tierOf('LW', 86)).toBe('Top line');
    expect(tierOf('RD', 86)).toBe('Top pair');
  });

  it('every player in a new league has a shown potential (none with growth off)', () => {
    const st = newLeague(leagueFile(), leagueFile().clubs[0]!.id, 7, { growth: true });
    for (const c of st.clubs) for (const p of c.players) expect(st.shown[p.id], p.id).toBeDefined();
    expect(newLeague(leagueFile(), leagueFile().clubs[0]!.id, 7).shown).toEqual({});
  });

  it('stars match the page scale', () => {
    expect([66, 79, 85, 90, 93, 96, 50, 99].map(starsOf)).toEqual([0.5, 2.5, 3.5, 4, 4.5, 5, 0.5, 5]);
  });

  it('pot: same order and length as dev.pot, never below the current attribute, top 99, one decimal, no -0 (new league, real file)', () => {
    const st = newLeague(leagueFile(), leagueFile().clubs[0]!.id, 7, { growth: true });
    let n = 0;
    for (const c of st.clubs) for (const p of c.players) {
      const s = st.shown[p.id]!;
      if (s.locked) continue;
      n++;
      const cur = p.position === 'G' ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]);
      expect(s.pot!.length).toBe(st.dev[p.id]!.pot.length);
      expect(cur.length).toBe(s.pot!.length);
      s.pot!.forEach((v, i) => {
        expect(v, `${p.id} ${i}`).toBeGreaterThanOrEqual(cur[i]!);
        expect(v).toBeLessThanOrEqual(Math.max(99, cur[i]!));
        expect(Math.abs(v * 10 - Math.round(v * 10))).toBeLessThan(1e-6);
        expect(Object.is(v, -0)).toBe(false);
      });
    }
    expect(n).toBeGreaterThan(100);
  });

  it('the hidden truth is not reachable from shown: the shown pot differs from dev.pot for most unlocked young players', () => {
    let diff = 0, n = 0;
    for (const p of young) {
      const dv = devOf(p), s = showPotential(p, dv, 0, 7, SEASON);
      if (s.pot === null) continue;
      n++; if (s.pot.some((v, i) => v !== dv.pot[i])) diff++;
    }
    expect(n).toBeGreaterThan(20);
    expect(diff / n).toBeGreaterThan(0.8);
  });

  it('showPotential is pure: same arguments, same result, inputs untouched', () => {
    const p = skater(20), dv = devOf(p), before = JSON.stringify([p, dv]);
    expect(showPotential(p, dv, 30, 7, SEASON)).toEqual(showPotential(p, dv, 30, 7, SEASON));
    expect(JSON.stringify([p, dv])).toBe(before);
  });

  it('the state with shown is plain JSON and survives a save', () => {
    const st = newLeague(leagueFile(), leagueFile().clubs[0]!.id, 7, { growth: true });
    expect(JSON.parse(JSON.stringify(st))).toEqual(st);
    expect(loadFromJson(saveToJson(st), leagueFile())).toEqual(st);
  });

  it('a version 3 save without shown loads with it filled (growth on) or empty (off); a version 2 save gets it too', () => {
    const on = newLeague(leagueFile(), leagueFile().clubs[0]!.id, 7, { growth: true });
    const { shown, ...rest } = on;
    expect(shown).toBeDefined();
    expect(loadFromJson(JSON.stringify(rest), leagueFile()).shown).toEqual(on.shown);
    const off = newLeague(leagueFile(), leagueFile().clubs[0]!.id, 7);
    const { shown: _s, ...restOff } = off;
    expect(loadFromJson(JSON.stringify(restOff), leagueFile()).shown).toEqual({});
    const v2 = { ...rest, version: 2 } as Record<string, unknown>;
    delete v2.growth; delete v2.dev; delete v2.trend;
    const l = loadFromJson(JSON.stringify(v2), leagueFile());
    expect(l.growth).toBe(true);
    expect(Object.keys(l.shown).length).toBe(Object.keys(l.dev).length);
    expect(Object.keys(l.shown).length).toBeGreaterThan(700);
  });

  describe('prev holds the tier within one rung', () => {
    const lad = (p: LeaguePlayer) => (p.position === 'G' ? TUNING.potential.ladders.G : p.position === 'LD' || p.position === 'RD' ? TUNING.potential.ladders.D : TUNING.potential.ladders.F);
    const names = (p: LeaguePlayer) => lad(p).map(([t]) => t as string);
    const group = (pos: string) => all.filter((p) => p.position === pos && p.age <= 24 && !showPotential(p, devOf(p), 0, 7, SEASON).locked);
    const withPrev = (p: LeaguePlayer, tier: ShownPotential['tier']) => showPotential(p, devOf(p), 0, 7, SEASON, { ...showPotential(p, devOf(p), 0, 7, SEASON), tier });
    // One rung of `rung`, except that his current overall wins: he is never shown below what he is.
    const near = (p: LeaguePlayer, tier: ShownPotential['tier'], rung: number): boolean => { const i = names(p).indexOf(tier); return Math.abs(i - rung) <= 1 || i === names(p).indexOf(tierOf(p.position, p.overall)); };
    const band = (p: LeaguePlayer, tier: string): [number, number] => { const l = lad(p), i = names(p).indexOf(tier); return [l[i]![1], i === 0 ? 99 : l[i - 1]![1] - 0.1]; };

    for (const pos of ['LD', 'G', 'C']) {
      it(`${pos}: a prev two rungs away moves exactly one rung, both directions, and the stars agree with the held tier`, () => {
        let held = 0;
        for (const p of group(pos)) {
          const free = showPotential(p, devOf(p), 0, 7, SEASON), ns = names(p), at = ns.indexOf(free.tier);
          for (const d of [-2, 2]) {
            const from = at + d;
            if (from < 0 || from >= ns.length) continue;
            const s = withPrev(p, ns[from] as ShownPotential['tier']);
            expect(ns.indexOf(s.tier)).toBe(Math.min(from - Math.sign(d), ns.indexOf(tierOf(p.position, p.overall))));
            const [lo, hi] = band(p, s.tier);
            // stars come from the clamped estimate: inside the held tier's band, or at his current overall if he is past it
            expect(s.stars).toBeLessThanOrEqual(starsOf(Math.max(hi, p.overall)));
            expect(s.stars).toBeGreaterThanOrEqual(starsOf(Math.min(lo, p.overall)));
            expect(s.range![0]).toBeGreaterThanOrEqual(p.overall);
            held++;
          }
        }
        expect(held).toBeGreaterThan(3);
      });
    }

    it('a prev from another ladder still limits the move to one rung', () => {
      let n = 0;
      for (const p of group('LD')) { const s = withPrev(p, 'Top 6'); expect(near(p, s.tier, 3)).toBe(true); n++; }
      for (const p of group('C')) { const s = withPrev(p, 'Starter'); expect(near(p, s.tier, 2)).toBe(true); n++; }
      for (const p of group('G')) { const s = withPrev(p, 'Top 4'); expect(near(p, s.tier, 3)).toBe(true); n++; }
      expect(n).toBeGreaterThan(20);
    });

    it('a held player already past the band shows the tier of his current overall', () => {
      let n = 0;
      for (const p of all.filter((q) => q.position !== 'G' && q.overall >= 86 && q.age <= 24 && !showPotential(q, devOf(q), 0, 7, SEASON).locked)) {
        const s = withPrev(p, 'Depth');
        expect(s.stars).toBeGreaterThanOrEqual(starsOf(p.overall));
        expect(names(p).indexOf(s.tier)).toBeLessThanOrEqual(names(p).indexOf(tierOf(p.position, p.overall)));
        n++;
      }
      expect(n).toBeGreaterThan(0);
    });
  });
});

import { describe, expect, it } from 'vitest';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { GOALIE_KIND, KIND_OF, growthStep, makeDev, rerate, toolOf } from '../src/growth';
import { TUNING } from '../src/tuning';
import type { Dev, LeaguePlayer } from '../src/types';
import { leagueFile } from './helpers';

const all: LeaguePlayer[] = leagueFile().clubs.flatMap((c) => c.players);
const attrsOf = (p: LeaguePlayer): number[] => (p.position === 'G' ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]));
const IDX = Object.fromEntries(SKATER_ATTRS.map((k, i) => [k, i])) as Record<(typeof SKATER_ATTRS)[number], number>;
const SHARES = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.52];

/** A year of steps (seven shares, re-rated after each) at the given share of games played. */
function yearOf(p: LeaguePlayer, played = 1, dev: Dev = makeDev(p, 7), seed = 7, label = 'y'): LeaguePlayer {
  let q = p;
  SHARES.forEach((s, i) => { q = rerate(growthStep(q, dev, s, played, seed, `${label}${i}`), dev); });
  return q;
}
const withAge = (p: LeaguePlayer, age: number): LeaguePlayer => ({ ...p, age });
const skaters = all.filter((p) => p.position !== 'G');
const meanOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const inRange = (p: LeaguePlayer) => attrsOf(p).every((v) => v >= 40 && v <= 99 && Number.isFinite(v)) && p.overall >= 40 && p.overall <= 99;
const startsInRange = (p: LeaguePlayer) => attrsOf(p).every((v) => v >= 40);

describe('growth', () => {
  const young = skaters.find((p) => p.age === 20 && p.overall < 85)!;
  const vet = skaters.find((p) => p.age === 36)!;

  it('names a kind for every attribute', () => {
    for (const k of SKATER_ATTRS) expect(KIND_OF[k], k).toBeDefined();
    for (const k of GOALIE_ATTRS) expect(GOALIE_KIND[k], k).toBe('goalie');
    expect(Object.keys(KIND_OF)).toHaveLength(28);
    expect(Object.keys(GOALIE_KIND)).toHaveLength(8);
    expect(KIND_OF.speed).toBe('legs');
    expect(KIND_OF.iq).toBe('head');
  });

  it('makeDev is the same for the same seed and differs by seed', () => {
    const p = all[10]!;
    expect(makeDev(p, 7)).toEqual(makeDev(p, 7));
    expect(makeDev(p, 7)).not.toEqual(makeDev(p, 8));
  });

  it('makeDev draws inside the ranges and lengths the type promises', () => {
    for (const p of all) {
      const d = makeDev(p, 7);
      expect(d.pot).toHaveLength(p.position === 'G' ? GOALIE_ATTRS.length : SKATER_ATTRS.length);
      expect(d.timing).toBeGreaterThanOrEqual(-2); expect(d.timing).toBeLessThanOrEqual(2);
      expect(d.fade).toBeGreaterThanOrEqual(0.6); expect(d.fade).toBeLessThanOrEqual(1.6);
      expect(d.drive).toBeGreaterThanOrEqual(0.5); expect(d.drive).toBeLessThanOrEqual(1.5);
      for (const v of d.pot) expect(Math.round(v * 10) / 10).toBe(v);
    }
  });

  it('potential is never below what he is, and equals it past the peak of that kind', () => {
    for (const p of all) { const d = makeDev(p, 7); attrsOf(p).forEach((v, i) => { expect(d.pot[i]).toBeGreaterThanOrEqual(v); expect(d.pot[i]).toBeLessThanOrEqual(Math.max(99, v)); }); }
    const old = all.find((p) => p.age >= 33 && p.position !== 'G')!;
    expect(makeDev(old, 7).pot[IDX.speed]).toBe(old.attrs.speed);
  });

  it('a young player has room above him, a tool player a lot more', () => {
    const youths = skaters.filter((p) => p.age <= 21);
    const rooms = youths.map((p) => meanOf(makeDev(p, 7).pot.map((v, i) => v - attrsOf(p)[i]!)));
    expect(meanOf(rooms)).toBeGreaterThan(2);
    const maxGap = youths.map((p) => Math.max(...makeDev(p, 7).pot.map((v, i) => v - attrsOf(p)[i]!)));
    expect(maxGap.filter((g) => g >= 8).length).toBeGreaterThan(0);
  });

  it('rerate of an unchanged player returns his overall', () => {
    for (const p of all) expect(rerate(p, makeDev(p, 7)).overall).toBe(p.overall);
  });

  it('a 20-year-old regular gains over a full year of steps; a 36-year-old loses', () => {
    expect(yearOf(young).overall).toBeGreaterThan(young.overall);
    expect(yearOf(vet).overall).toBeLessThan(vet.overall);
  });

  it('a player who sat grows less than one who played', () => {
    expect(yearOf(young, 0).overall).toBeLessThan(yearOf(young, 1).overall);
  });

  it('the same step repeated gives the same player, and growthStep never changes dev', () => {
    const d = makeDev(young, 7);
    const copy = structuredClone(d);
    expect(growthStep(young, d, 0.08, 1, 7, 'a')).toEqual(growthStep(young, d, 0.08, 1, 7, 'a'));
    expect(d).toEqual(copy);
  });

  it('twenty years of steps keep every rating in 40..99 and finite', () => {
    const youngest = skaters.find((p) => p.age <= 19 && startsInRange(p))!;
    const oldest = skaters.find((p) => p.age >= 38 && startsInRange(p))!;
    const goalie = all.find((p) => p.position === 'G' && startsInRange(p))!;
    for (const base of [withAge(youngest, 18), withAge(oldest, 41), goalie]) {
      const dev = makeDev(base, 7);
      let q = base;
      for (let y = 0; y < 20; y++) { q = withAge(yearOf(q, 1, dev, 7, `y${y}-`), q.age + 1); expect(inRange(q), `${base.name} year ${y}`).toBe(true); }
    }
  });

  it('legs fade before head: at 33 speed has fallen and hockey sense has not', () => {
    const p = withAge(skaters.find((x) => x.age >= 30 && x.attrs.speed < 90 && x.attrs.iq < 95)!, 33);
    const dev: Dev = { ...makeDev(p, 7), timing: 0, fade: 1 };
    const q = yearOf(p, 1, dev);
    expect(q.attrs.speed).toBeLessThan(p.attrs.speed);
    expect(q.attrs.iq).toBeGreaterThanOrEqual(p.attrs.iq);
  });

  it('a step never lifts an attribute above its potential', () => {
    for (const p of all.filter((x) => x.age <= 24).slice(0, 80)) {
      const dev = makeDev(p, 7);
      let q = p;
      for (let i = 0; i < 40; i++) {
        q = growthStep(q, dev, 0.5, 1, 7, `s${i}`);
        attrsOf(q).forEach((v, j) => expect(v).toBeLessThanOrEqual(Math.max(dev.pot[j]!, attrsOf(p)[j]!)));
      }
    }
  });

  it('a goalie moves his goalie ratings and keeps his skater attributes, style and habits', () => {
    const g = all.find((p) => p.position === 'G' && p.age <= 24)!;
    const q = yearOf(g);
    expect(q.attrs).toEqual(g.attrs);
    expect(q.tendencies).toEqual(g.tendencies);
    expect(q.goalie).not.toEqual(g.goalie);
    expect(q.id).toBe(g.id);
  });

  it('a Dev and a player after a year of steps survive a JSON round trip exactly (no -0)', () => {
    const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    for (const p of all) {
      const d = makeDev(p, 7);
      expect(json(d), p.name).toEqual(d);
      const q = yearOf(p, 1, d);
      expect(json(q), p.name).toEqual(q);
    }
    expect(all.some((p) => makeDev(p, 7).timing === 0)).toBe(true);
  });

  it('an attribute above 99 moves only by the step on a loss; one under 40 neither rises nor falls', () => {
    const base = skaters.find((p) => p.age >= 33)!;
    const p = withAge({ ...base, attrs: { ...base.attrs, strength: 99.7, fighting: 31.8, durability: 31.8 } }, 40);
    const dev: Dev = { ...makeDev(p, 7), timing: 0, fade: 1 };
    const q = growthStep(p, dev, 0.08, 1, 7, 'a');
    expect([99.7, 99.6]).toContain(q.attrs.strength);
    expect(q.attrs.fighting).toBe(31.8);
    expect(q.attrs.durability).toBe(31.8);
    const young2 = withAge({ ...base, attrs: { ...base.attrs, speed: 31.8 } }, 19);
    const d2 = makeDev(young2, 7);
    for (let i = 0; i < 20; i++) expect(growthStep(young2, d2, 0.5, 1, 7, `g${i}`).attrs.speed).toBeLessThanOrEqual(Math.max(31.8, d2.pot[IDX.speed]!));
  });

  it('twenty years with a 31.8 and a 99.7 attribute stay finite and never jump to the clamp', () => {
    const base = skaters.find((p) => p.age >= 30 && startsInRange(p))!;
    const p = { ...base, attrs: { ...base.attrs, strength: 99.7, fighting: 31.8 } };
    const dev = makeDev(p, 7);
    let q = p;
    for (let y = 0; y < 20; y++) { q = withAge(yearOf(q, 1, dev, 7, `y${y}-`), q.age + 1); expect(Object.values(q.attrs).every((v) => Number.isFinite(v) && v <= 99.7 && v >= 31.8)).toBe(true); }
    expect(q.attrs.fighting).toBe(31.8);
  });

  it('two different stamps give different results; the stochastic rounding is unbiased', () => {
    const d = makeDev(vet, 7);
    const results = new Set(Array.from({ length: 20 }, (_, i) => JSON.stringify(growthStep(vet, d, 0.52, 1, 7, `s${i}`).attrs)));
    expect(results.size).toBeGreaterThan(1);
    // A fading veteran, one tiny step: speed's unrounded delta is the loss formula.
    const age = vet.age - d.timing, G = { base: 0.55, per: 0.22, from: 29 };
    const share = 0.02, expected = G.base * (1 + G.per * (age - G.from)) * d.fade * share;
    let sum = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) sum += vet.attrs.speed - growthStep(vet, d, share, 1, 7, `t${i}`).attrs.speed;
    expect(sum / n).toBeGreaterThan(expected * 0.95);
    expect(sum / n).toBeLessThan(expected * 1.05);
  });

  it('a tool: about 15% of skaters under 23 get one legs/hands/head attribute with 8 to 14 more potential', () => {
    const youths = skaters.filter((p) => p.age < 23);
    const tooled = youths.filter((p) => toolOf(p, 7) !== null);
    expect(tooled.length).toBeGreaterThan(0);
    // The share over ten seeds (one seed of about 100 players is too few to pin).
    let n = 0;
    for (let seed = 1; seed <= 10; seed++) n += youths.filter((p) => toolOf(p, seed) !== null).length;
    expect(n / (10 * youths.length)).toBeGreaterThan(0.1);
    expect(n / (10 * youths.length)).toBeLessThan(0.2);
    for (const p of tooled) {
      const t = toolOf(p, 7)!;
      expect(['legs', 'hands', 'head']).toContain(KIND_OF[t.key]);
      expect(t.gain).toBeGreaterThanOrEqual(8); expect(t.gain).toBeLessThanOrEqual(14);
      const i = SKATER_ATTRS.indexOf(t.key as (typeof SKATER_ATTRS)[number]);
      expect(makeDev(p, 7).pot[i]! - p.attrs[t.key as (typeof SKATER_ATTRS)[number]]).toBeGreaterThanOrEqual(Math.min(t.gain, 99 - p.attrs[t.key as (typeof SKATER_ATTRS)[number]]) - 0.1);
    }
    expect(all.filter((p) => p.age >= 23 || p.position === 'G').every((p) => toolOf(p, 7) === null)).toBe(true);
  });

  it('fade has mean 1 and a goalie pot lists the goalie ratings in order', () => {
    const fades = all.map((p) => makeDev(p, 7).fade);
    for (const f of fades) { expect(f).toBeGreaterThanOrEqual(0.6); expect(f).toBeLessThanOrEqual(1.6); }
    const pooled = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((seed) => all.map((p) => makeDev(p, seed).fade));
    expect(meanOf(pooled)).toBeGreaterThan(0.97);
    expect(meanOf(pooled)).toBeLessThan(1.03);
    expect(pooled.filter((f) => f > 1.4).length / pooled.length).toBeGreaterThanOrEqual(0.03);
    expect(pooled.filter((f) => f < 0.75).length / pooled.length).toBeGreaterThanOrEqual(0.03);
    const g = all.find((p) => p.position === 'G' && p.age <= 22)!;
    const d = makeDev(g, 7);
    expect(d.pot).toHaveLength(GOALIE_ATTRS.length);
    GOALIE_ATTRS.forEach((k, i) => expect(d.pot[i]).toBeGreaterThanOrEqual(g.goalie![k]));
  });

  /** Runs `f` with TUNING.growth's `key` set to `value`, then puts it back. */
  const withGrowth = <T,>(key: 'headroom' | 'goalieGapPerYear', value: number, f: () => T): T => {
    const g = TUNING.growth as unknown as Record<string, number>, old = g[key]!;
    g[key] = value;
    try { return f(); } finally { g[key] = old; }
  };

  it('headroom: an attribute within `headroom` of 99 gets less potential, one further below the same', () => {
    expect(TUNING.growth.headroom).toBeGreaterThan(0);
    const base = skaters.find((p) => p.age <= 20 && toolOf(p, 7) === null)!;
    const p = { ...base, attrs: { ...base.attrs, speed: 92, agility: 99 - TUNING.growth.headroom - 5 } };
    const on = makeDev(p, 7), off = withGrowth('headroom', 0, () => makeDev(p, 7));
    const gap = (d: Dev, k: (typeof SKATER_ATTRS)[number]) => d.pot[IDX[k]]! - p.attrs[k];
    expect(gap(off, 'speed')).toBeGreaterThan(0);
    expect(gap(on, 'speed')).toBeLessThan(gap(off, 'speed'));
    // Both are stored to one decimal, so the scaled gap matches to within two roundings.
    expect(Math.abs(gap(on, 'speed') - gap(off, 'speed') * (7 / TUNING.growth.headroom))).toBeLessThanOrEqual(0.15);
    expect(gap(on, 'agility')).toBe(gap(off, 'agility'));
  });

  it("goalieGapPerYear sets a goalie's room; a skater's is unchanged", () => {
    const g = all.find((p) => p.position === 'G' && p.age <= 22)!;
    const none = withGrowth('goalieGapPerYear', 0, () => makeDev(g, 7));
    GOALIE_ATTRS.forEach((k, i) => expect(none.pot[i]).toBe(g.goalie![k]));
    expect(makeDev(g, 7).pot.some((v, i) => v > g.goalie![GOALIE_ATTRS[i]!])).toBe(true);
    expect(withGrowth('goalieGapPerYear', 0, () => makeDev(young, 7))).toEqual(makeDev(young, 7));
  });
});

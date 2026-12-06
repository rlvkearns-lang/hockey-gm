import { describe, expect, it } from 'vitest';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { KIND_OF, growthStep, makeDev, rerate } from '../src/growth';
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
    for (const k of [...SKATER_ATTRS, ...GOALIE_ATTRS]) expect(KIND_OF[k], k).toBeDefined();
    expect(KIND_OF.speed).toBe('legs');
    expect(KIND_OF.iq).toBe('head');
    expect(KIND_OF.reflexes).toBe('goalie');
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
});

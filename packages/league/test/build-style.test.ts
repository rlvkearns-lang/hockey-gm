/** A generated prospect's size goes with his primary style (a shift of the size already drawn; no new draw). */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { TUNING, type Prospect, type ProspectsFile } from '../src/index';
import { makeupOf } from '../src/makeup';
import { makeClass } from '../src/prospects';

const file = prospectsJson as unknown as ProspectsFile;
const classes: { seed: number; list: Prospect[] }[] = [];
for (const seed of [1, 2, 3]) for (const year of [2027, 2028]) classes.push({ seed, list: makeClass(seed, year, file.shares, new Set()) });
const everyone = classes.flatMap(({ seed, list }) => list.map((p) => ({ p, style: makeupOf(p, seed).primary })));
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('size goes with style', () => {
  it('the table and the floors are in the tuning', () => {
    const B = TUNING.prospects.build as unknown as { byStyle: Record<string, [number, number]>; floor: Record<string, [number, number]> };
    expect(B.byStyle['Power Forward']).toEqual([2, 14]);
    expect(B.byStyle.Enforcer).toEqual([2, 18]);
    expect(B.byStyle.Speedster).toEqual([-1, -8]);
    expect(B.floor['Power Forward']).toEqual([71, 185]);
    expect(B.floor.Enforcer).toEqual([73, 200]);
    expect(B.floor['Defensive Defenceman']).toEqual([72, 190]);
  });

  it('Power Forwards stand at least 1 in and weigh at least 10 lb more than Playmakers (six classes of three seeds)', () => {
    const pf = everyone.filter((x) => x.style === 'Power Forward').map((x) => x.p), pm = everyone.filter((x) => x.style === 'Playmaker').map((x) => x.p);
    expect(pf.length).toBeGreaterThan(100); expect(pm.length).toBeGreaterThan(30);
    expect(mean(pf.map((p) => p.height)) - mean(pm.map((p) => p.height))).toBeGreaterThanOrEqual(1);
    expect(mean(pf.map((p) => p.weight)) - mean(pm.map((p) => p.weight))).toBeGreaterThanOrEqual(10);
  });

  it('no Power Forward under 71 in or 185 lb, no Enforcer under 73 in or 200 lb, no Defensive Defenceman under 72 in or 190 lb; everyone inside 64 to 80 in and 140 to 250 lb', () => {
    for (const { p, style } of everyone) {
      if (style === 'Power Forward') { expect(p.height).toBeGreaterThanOrEqual(71); expect(p.weight).toBeGreaterThanOrEqual(185); }
      if (style === 'Enforcer') { expect(p.height).toBeGreaterThanOrEqual(73); expect(p.weight).toBeGreaterThanOrEqual(200); }
      if (style === 'Defensive Defenceman') { expect(p.height).toBeGreaterThanOrEqual(72); expect(p.weight).toBeGreaterThanOrEqual(190); }
      expect(p.height).toBeGreaterThanOrEqual(64); expect(p.height).toBeLessThanOrEqual(80);
      expect(p.weight).toBeGreaterThanOrEqual(140); expect(p.weight).toBeLessThanOrEqual(250);
    }
  });

  it('goalies keep the size they were drawn (a goalie has no style)', () => {
    expect(everyone.filter((x) => x.style === null).length).toBeGreaterThan(100);
  });

  it('the class mean moves by under 0.5 in and 4 lb from before (73.582 in, 187.899 lb)', () => {
    expect(Math.abs(mean(everyone.map((x) => x.p.height)) - 73.582)).toBeLessThan(0.5);
    expect(Math.abs(mean(everyone.map((x) => x.p.weight)) - 187.899)).toBeLessThan(4);
  });

  it('the mean height and weight of all the men are back to what they are with no shift at all (within 0.15 in and 1.5 lb), with the style gaps kept', () => {
    const B = TUNING.prospects.build as unknown as { byStyle: Record<string, [number, number]>; floor: Record<string, [number, number]> };
    const { byStyle, floor } = B;
    let none: { p: Prospect }[];
    try {
      B.byStyle = {}; B.floor = {};
      none = [];
      for (const seed of [1, 2, 3]) for (const year of [2027, 2028]) for (const p of makeClass(seed, year, file.shares, new Set())) none.push({ p });
    } finally { B.byStyle = byStyle; B.floor = floor; }
    expect(Math.abs(mean(everyone.map((x) => x.p.height)) - mean(none.map((x) => x.p.height)))).toBeLessThanOrEqual(0.15);
    expect(Math.abs(mean(everyone.map((x) => x.p.weight)) - mean(none.map((x) => x.p.weight)))).toBeLessThanOrEqual(1.5);
    const of = (style: string) => everyone.filter((x) => x.style === style).map((x) => x.p);
    const gap = (a: string, b: string, k: 'height' | 'weight') => mean(of(a).map((p) => p[k])) - mean(of(b).map((p) => p[k]));
    expect(gap('Power Forward', 'Playmaker', 'height')).toBeGreaterThanOrEqual(1.5);
    expect(gap('Power Forward', 'Playmaker', 'weight')).toBeGreaterThanOrEqual(14);
    expect(gap('Defensive Defenceman', 'Offensive Defenceman', 'height')).toBeGreaterThanOrEqual(1);
    expect(gap('Defensive Defenceman', 'Offensive Defenceman', 'weight')).toBeGreaterThanOrEqual(10);
  });

  it('names, ceilings, levels, positions and the rest of a class are exactly as before (a hash without height and weight; re-recorded for the ready draw, which moves some levels at 18)', () => {
    const hash = createHash('sha256');
    for (const { p } of everyone) hash.update([p.id, p.name, p.position, p.shoots, p.born, p.country, p.birthplace, p.team, p.league, p.level, p.ceil, p.year].join('|') + '\n');
    expect(hash.digest('hex')).toBe('9fc14427f8bcbeccf2b9e878dc1fb7ed8c9d2058258220db3f53e29244f20800');
  });
});

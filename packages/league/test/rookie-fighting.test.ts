import { describe, expect, it } from 'vitest';
import { groupOf } from '@hockey/engine/src/styles';
import { makeRookie } from '../src/index';
import { streamOf } from '../src/growth';
import { takeFighting } from '../src/rookies';
import TABLE from '../src/fighting-table.json';
import { TUNING } from '../src/tuning';
import { leagueFile } from './helpers';

const skaters = () => leagueFile().clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G');
const ratings = (g: 'F' | 'D') => skaters().filter((p) => groupOf(p.position) === g).map((p) => p.attrs.fighting).sort((a, b) => a - b);
const at = (v: number[], q: number) => { const x = q * (v.length - 1), i = Math.floor(x); return v[i]! + (x - i) * ((v[Math.min(i + 1, v.length - 1)]!) - v[i]!); };

describe('the fighting table', () => {
  it("equals the sorted fighting ratings of the league file's forwards and defencemen (regenerate it when they change)", () => {
    expect(TABLE).toEqual({ F: ratings('F'), D: ratings('D') });
  });
});

describe("a rookie's fighting is drawn from the league file's ratings of his group", () => {
  for (const [g, positions] of [['F', ['C', 'LW', 'RW']], ['D', ['LD', 'RD']]] as const) {
    it(`2,000 ${g === 'F' ? 'forwards' : 'defencemen'}: the file's quartiles within 2 points, 3 to 7% at or above its 95th percentile`, () => {
      const file = TABLE[g];
      const made = Array.from({ length: 2000 }, (_, i) => {
        const id = `r2027-${i}`;
        const p = makeRookie(streamOf(7, id, 'rookie:test'), 'TOR', positions[i % positions.length]!, 66 + (i % 12), id, '2027-28');
        return takeFighting(p, streamOf(7, id, 'rookie-fighting:test'));
      });
      const got = made.map((p) => p.attrs.fighting).sort((a, b) => a - b);
      for (const q of [0.25, 0.5, 0.75]) expect(Math.abs(at(got, q) - at(file, q)), `quantile ${q}`).toBeLessThanOrEqual(2);
      const top = at(file, 0.95);
      const share = (100 * got.filter((x) => x >= top).length) / got.length;
      expect(share).toBeGreaterThanOrEqual(3);
      expect(share).toBeLessThanOrEqual(7);
    });
  }

  it('rookie Enforcers among 9,000 forwards: median fighting 65 or more; the forwards\' whole spread is still the table\'s', () => {
    const all = Array.from({ length: 9000 }, (_, i) => {
      const id = `r2027-${i}`;
      const p = makeRookie(streamOf(7, id, 'rookie:test'), 'TOR', (['C', 'LW', 'RW'] as const)[i % 3]!, 66 + (i % 12), id, '2027-28');
      return takeFighting(p, streamOf(7, id, 'rookie-fighting:test'));
    });
    const enf = all.filter((p) => p.style?.primary === 'Enforcer').map((p) => p.attrs.fighting).sort((a, b) => a - b);
    expect(enf.length).toBeGreaterThan(500);
    expect(at(enf, 0.5)).toBeGreaterThanOrEqual(65);
    const rest = all.filter((p) => p.style?.primary !== 'Enforcer').map((p) => p.attrs.fighting).sort((a, b) => a - b);
    expect(at(rest, 0.99)).toBeLessThan(at(TABLE.F, 1 - TUNING.rookies.enforcerShare.F) + 1);
    const got = all.map((p) => p.attrs.fighting).sort((a, b) => a - b);
    for (const q of [0.5, 0.95]) expect(Math.abs(at(got, q) - at(TABLE.F, q)), `quantile ${q}`).toBeLessThanOrEqual(3);
  });

  it('`tough`: a Grinder with a chance of 1 draws from the top share as an Enforcer does, with 0 or none from below it, and a style not named is untouched', () => {
    const share = { F: 0.05, D: 0 }, cut = at(TABLE.F, 1 - share.F);
    const men = Array.from({ length: 300 }, (_, i) => ({ ...makeRookie(streamOf(7, `t${i}`, 'x'), 'TOR', 'C', 70, `t${i}`, '2027-28'), style: { primary: 'Grinder' as const, secondary: null } }));
    const draw = (tough?: Record<string, number>) => men.map((p, i) => takeFighting(p, streamOf(7, `t${i}`, 'f'), share, tough).attrs.fighting);
    for (const v of draw({ Grinder: 1 })) expect(v).toBeGreaterThanOrEqual(cut - 0.1);
    for (const v of draw({ Grinder: 0 })) expect(v).toBeLessThanOrEqual(cut + 0.1);
    expect(draw({ Grinder: 0 })).toEqual(draw());
    expect(draw({ 'Power Forward': 1 })).toEqual(draw());
    const half = draw({ Grinder: 0.5 }).filter((v) => v >= cut).length / men.length;
    expect(half).toBeGreaterThanOrEqual(0.4);
    expect(half).toBeLessThanOrEqual(0.6);
  });

  it('leaves his overall, a goalie and the other attributes alone, and the same stream gives the same rating', () => {
    const p = makeRookie(streamOf(7, 'a', 'x'), 'TOR', 'C', 70, 'r1', '2027-28');
    const q = takeFighting(p, streamOf(7, 'a', 'f'));
    expect(q.overall).toBe(p.overall);
    expect({ ...q.attrs, fighting: 0 }).toEqual({ ...p.attrs, fighting: 0 });
    expect(takeFighting(p, streamOf(7, 'a', 'f'))).toEqual(q);
    const g = makeRookie(streamOf(7, 'g', 'x'), 'TOR', 'G', 70, 'r2', '2027-28');
    expect(takeFighting(g, streamOf(7, 'g', 'f'))).toBe(g);
  });
});

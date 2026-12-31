import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { newLeague, plainValue, simUntil, valueParts, type LeagueFile, type LeagueState, type LeaguePlayer } from '../src/index';
import { simulateQuick } from '@hockey/sim';
import { formFactor } from '../src/trade-form';

const FILE = JSON.parse(readFileSync(new URL('../../data/league.json', import.meta.url), 'utf8')) as LeagueFile;
const fresh = newLeague(FILE, 'VAN', 3, { growth: true, market: true, trades: true });
let half = fresh;
while (half.day < 90) half = simUntil(half, simulateQuick, 'week');
const men = (st: LeagueState): LeaguePlayer[] => st.clubs.flatMap((c) => c.players);
/** The same league with one man's goals and assists set. */
const scoring = (st: LeagueState, id: string, g: number, a: number): LeagueState => ({ ...st, stats: { ...st.stats, regular: { ...st.stats.regular, skaters: { ...st.stats.regular.skaters, [id]: { ...st.stats.regular.skaters[id]!, g, a } } } } });

describe('what his scoring does to his trade value', () => {
  const mid = men(half).filter((p) => p.position !== 'G' && Math.round(p.overall) === 84 && p.contract !== null && (half.stats.regular.skaters[p.id]?.gp ?? 0) >= 25)[0]!;
  const gp = half.stats.regular.skaters[mid.id]!.gp;

  it('nothing before games are played, and nothing for a goalie', () => {
    for (const p of men(fresh).slice(0, 60)) expect(formFactor(fresh, p)).toBe(1);
    for (const p of men(half).filter((x) => x.position === 'G')) expect(formFactor(half, p)).toBe(1);
  });

  it('a goal a game makes an 84 worth far more; a cold year costs him less than a hot one gains', () => {
    const of = (g: number, a: number) => plainValue(scoring(half, mid.id, g, a), { kind: 'player', id: mid.id });
    const hot = scoring(half, mid.id, gp, Math.round(gp / 2)), cold = scoring(half, mid.id, 0, 1);
    expect(of(gp, Math.round(gp / 2))).toBeGreaterThan(1.5 * of(5, 8));
    expect(formFactor(hot, mid)).toBeGreaterThan(1.5);
    expect(formFactor(cold, mid)).toBeLessThan(1);
    expect(1 - formFactor(cold, mid)).toBeLessThan(formFactor(hot, mid) - 1);
  });

  it('more games behind it count for more', () => {
    const st = scoring(half, mid.id, gp, gp);
    const few = { ...st, stats: { ...st.stats, regular: { ...st.stats.regular, skaters: { ...st.stats.regular.skaters, [mid.id]: { ...st.stats.regular.skaters[mid.id]!, gp: 11, g: 11, a: 11 } } } } };
    expect(formFactor(few, mid)).toBeLessThan(formFactor(st, mid));
    expect(formFactor(few, mid)).toBeGreaterThan(1);
  });

  it('the parts add up to the value', () => {
    for (const p of men(half).filter((x) => x.contract !== null).slice(0, 200)) {
      const v = valueParts(half, 'VAN', p);
      expect(v.rating + v.years + v.scoring + v.price + v.injury + v.need).toBeCloseTo(v.total, 6);
    }
  });
});

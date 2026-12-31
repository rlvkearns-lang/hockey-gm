import { describe, expect, it } from 'vitest';
import { simulateQuick, type SimResult, type SimSetup } from '../src';
import { averageTeam } from './helpers';

const home = averageTeam(1, 'Home', 'HOM'), away = averageTeam(2, 'Away', 'AWY');
const setup = (seed: number, kind: 'regular' | 'playoff' = 'regular'): SimSetup => ({ home, away, seed, kind });
const games: SimResult[] = Array.from({ length: 300 }, (_, i) => simulateQuick({ ...setup(i + 1, i % 10 === 0 ? 'playoff' : 'regular'), depth: true }));
const total = (l: number[]) => l.reduce((a, b) => a + b, 0);

describe('the in-depth lines', () => {
  it('change nothing in the game', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { deep, deepGoalies, five, ...rest } = games[seed - 1]!;
      expect(deep && deepGoalies && five).toBeTruthy();
      expect(rest).toEqual(simulateQuick(setup(seed, (seed - 1) % 10 === 0 ? 'playoff' : 'regular')));
    }
  });

  it('agree with the plain lines, man by man', () => {
    for (const g of games) {
      const shots = g.penalties.filter((p) => p.kind === 'shot').length;
      const tries = { home: 0, away: 0 };
      for (const l of g.skaters) {
        const d = g.deep!.find((x) => x.id === l.id)!;
        const off = g.goals.filter((x) => x.penaltyShot && x.scorer === l.id).length;
        expect(total(d.kindG)).toBe(l.goals - off);
        expect(d.a1).toBe(g.goals.filter((x) => x.assists[0] === l.id).length);
        expect(d.toi5).toBeLessThanOrEqual(l.toi + 1e-6);
        expect(d.g5 + d.a15 + d.a25).toBeLessThanOrEqual(l.goals + l.assists);
        const own = l.attempts - (total(d.kindS) + d.missed + d.stopped);
        expect(own).toBeGreaterThanOrEqual(0);
        tries[l.side] += own;
      }
      // What is left over is the penalty shots.
      expect(tries.home + tries.away).toBe(shots);
      for (const side of ['home', 'away'] as const) {
        const other = side === 'home' ? 'away' : 'home', nets = g.goalies.filter((x) => x.side === side), deep = g.deepGoalies!.filter((x) => x.side === side);
        expect(deep.map((x) => x.id).sort()).toEqual(nets.map((x) => x.id).sort());
        const shotGoals = g.goals.filter((x) => x.penaltyShot && x.side === other && !x.emptyNet).length;
        expect(total(deep.map((x) => x.evGa + x.pkGa + x.shGa))).toBe(total(nets.map((x) => x.goalsAgainst)) - shotGoals);
        expect(total(deep.map((x) => total(x.kindSa)))).toBe(total(deep.map((x) => x.evSa + x.pkSa + x.shSa)));
      }
    }
  });

  it('counts five-on-five play the same from both benches and from the men on the ice', () => {
    for (const g of games) {
      const { home: h, away: a } = g.five!;
      for (const k of ['c', 'f', 's', 'g', 'x'] as const) {
        expect(h[`${k}f`]).toBe(a[`${k}a`]);
        expect(a[`${k}f`]).toBe(h[`${k}a`]);
        for (const side of ['home', 'away'] as const) expect(total(g.deep!.filter((x) => x.side === side).map((x) => x[`${k}f`]))).toBe(5 * g.five![side][`${k}f`]);
      }
      expect(h.cf).toBeGreaterThanOrEqual(h.ff); expect(h.ff).toBeGreaterThanOrEqual(h.sf); expect(h.sf).toBeGreaterThanOrEqual(h.gf);
      expect(h.toi).toBeCloseTo(a.toi, 6);
      expect(total(g.deep!.filter((x) => x.side === 'home').map((x) => x.toi5))).toBeCloseTo(5 * h.toi, 4);
    }
  });

  it('expects about as many goals as average men score on an average goalie', () => {
    const xg = total(games.flatMap((g) => g.deep!.map((d) => d.xg))) / 1000;
    const goals = games.flatMap((g) => g.goals).filter((x) => !x.emptyNet && !x.penaltyShot).length;
    expect(goals / xg).toBeGreaterThan(0.93);
    expect(goals / xg).toBeLessThan(1.07);
  });
});

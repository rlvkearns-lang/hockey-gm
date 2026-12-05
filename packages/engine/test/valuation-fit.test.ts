import { describe, it, expect } from 'vitest';
import { fitGoalScale } from './valuation-fit';

// Contact and flow, Task 13 fix round (defect B): scripts/fit-valuation.ts read V.goal x 1.00 while free shots scored
// 0.5 to 0.7 of their value: one goal from a shot valued 0 made every candidate's likelihood -Infinity.
describe('the goal-chance refit (scripts/fit-valuation.ts)', () => {
  const shots = (n: number, g0: number, goals: number): Parameters<typeof fitGoalScale>[0][number][] =>
    Array.from({ length: n }, (_, i) => ({ g0, outcome: i < goals ? 'goal' : 'held' }));
  it('reads the scale play shows: shots valued 0.10 that score 0.07 refit to about x 0.7', () => {
    expect(fitGoalScale(shots(1000, 0.1, 70))).toBeCloseTo(0.7, 1);
  });
  it('one goal from a shot the valuation gives 0 does not stop the fit', () => {
    expect(fitGoalScale([...shots(1000, 0.1, 70), { g0: 0, outcome: 'goal' as const }])).toBeLessThan(0.8);
  });
});

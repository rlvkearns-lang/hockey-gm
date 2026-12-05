/**
 * The NHL scorecard (Task 3): over 2,000 games in the scorecard's league every reference row read from the NHL's stats
 * service (source 'api') is inside its band (the value +- 6% for a rate, +- 1.5 points for a percentage). The spread of
 * club points (pointsSd) is recorded but fitted in Task 6 with the real rosters, so it is printed, not asserted.
 */
import { describe, expect, it } from 'vitest';
import { playScorecard, table } from '../scripts/scorecard';

/** Rows recorded but fitted in a later task. */
const LATER = new Set(['pointsSd']);

describe('the NHL scorecard over 2,000 games', () => {
  const { rows } = playScorecard(2000);

  it('prints the scorecard', () => {
    console.log(table(rows));
    expect(rows.length).toBeGreaterThan(0);
  });

  for (const r of rows.filter((x) => x.source === 'api' && !LATER.has(x.key))) {
    it(`${r.key}: ${r.value} (${r.low} to ${r.high})`, () => {
      expect(r.reading, r.key).toBeGreaterThanOrEqual(r.low);
      expect(r.reading, r.key).toBeLessThanOrEqual(r.high);
    });
  }
});

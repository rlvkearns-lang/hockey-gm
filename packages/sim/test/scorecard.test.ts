/**
 * The NHL scorecard (Task 3): over GAMES games in the scorecard's league every reference row read from the NHL's stats
 * service (source 'api') is inside its band (the value +- 6% for a rate, +- 1.5 points for a percentage). The spread of
 * club points (pointsSd) is recorded but fitted in Task 6 with the real rosters, so it is printed, not asserted.
 *
 * The brief asked for 2,000 games; at 2,000 the sampling noise of three rows is as wide as their bands (standard
 * deviation over ten 2,000-game blocks: share of overtime games reaching a shootout 2.3 points against a band of +- 1.5,
 * shutouts 9% against +- 6%, short-handed goals 5% against +- 6%), so the test would pass or fail by the seeds, not the
 * model. 20,000 games (the scorecard document's run) bring that noise well inside the bands; the bands are unchanged.
 */
import { describe, expect, it } from 'vitest';
import { playScorecard, table } from '../scripts/scorecard';

/** Rows recorded but fitted in a later task. */
const LATER = new Set(['pointsSd']);
const GAMES = 20000;

describe(`the NHL scorecard over ${GAMES} games`, () => {
  const { rows } = playScorecard(GAMES);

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

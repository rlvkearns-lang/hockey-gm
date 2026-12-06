/**
 * The real league looks like the NHL (Task 6): twenty regular seasons of the committed league file through the season
 * layer and the stats sim (scripts/season-scorecard.ts, played here in-process), read against the NHL.
 *
 * Bars (the brief's, and the scorecard document's held rows):
 * - every Task 3 league row read from the NHL's service inside its band (pointsSd has its own bar);
 * - club points' standard deviation within 20% of the reference (12.97);
 * - every season's scoring leader between 100 and 150 points (82-game pace);
 * - over the regulars (40+ NHL games in 2025-26, dressed in the sim), the correlation of simulated and real points a
 *   game at least 0.80, of goals a game at least 0.70;
 * - 100-point players a season (mean over the seasons, 82-game pace) within 5 to 15: the NHL had 8 in 2025-26 and 10
 *   on an 82-game pace among men with 40+ games (the sim's men miss no games);
 * - ice time a game: the top forward within 1.5 minutes of the NHL's (22.99), the 30th forward within 1.5 (20.18), the
 *   top defenceman within 2 (27.74), the 30th defenceman within 1.5 (23.09); the 90th forward within 1 (18.23), the
 *   180th within 1.5 (15.89), the 60th and 120th defencemen within 1 (21.62, 18.75);
 * - 50-goal players a season 1 to 4 (NHL 2), 40-goal players 10 to 22 (NHL 15; 19 on an 82-game pace);
 * - the best and worst save % among goalies with 30+ games each within .010 of the NHL's (.921, .870);
 * - each position's share of the goals (C, LW, RW, D) within 2.5 points of the NHL's.
 * The NHL readings are the snapshot's 2025-26 season (data/nhl/2026-12-05; scripts/season-scorecard.ts readNhl).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { playSeasons, readNhl, scorecard, type Scorecard } from '../scripts/season-scorecard';
import { leagueFile } from './helpers';

const SEASONS = 20;
let card: Scorecard;
const shape = (key: string) => card.shape.find((s) => s.key === key)!;

beforeAll(() => {
  const file = leagueFile();
  card = scorecard(file, playSeasons(file, SEASONS), readNhl());
}, 300_000);

describe(`the real league over ${SEASONS} seasons`, () => {
  it('has every Task 3 league row read from the NHL service inside its band (pointsSd apart)', () => {
    const out = card.rows.filter((r) => r.source === 'api' && r.key !== 'pointsSd' && !r.inBand).map((r) => `${r.key} ${r.reading.toFixed(3)} (${r.low.toFixed(3)}-${r.high.toFixed(3)})`);
    expect(out).toEqual([]);
  });

  it('spreads club points within 20% of the NHL (standard deviation)', () => {
    const r = card.rows.find((x) => x.key === 'pointsSd')!;
    expect(r.reading).toBeGreaterThanOrEqual(0.8 * r.value);
    expect(r.reading).toBeLessThanOrEqual(1.2 * r.value);
  });

  it('crowns a scoring leader with 100 to 150 points every season', () => {
    const s = shape('scoring leader (points)');
    expect(s.lo).toBeGreaterThanOrEqual(100);
    expect(s.hi).toBeLessThanOrEqual(150);
  });

  it("follows the regulars' real scoring: points a game correlation >= 0.80, goals >= 0.70", () => {
    expect(card.regulars.n).toBeGreaterThanOrEqual(400);
    expect(card.regulars.corr.p).toBeGreaterThanOrEqual(0.8);
    expect(card.regulars.corr.g).toBeGreaterThanOrEqual(0.7);
  });

  it('has 5 to 15 hundred-point players a season', () => {
    const s = shape('100-point players');
    expect(s.sim).toBeGreaterThanOrEqual(5);
    expect(s.sim).toBeLessThanOrEqual(15);
  });

  it("plays its top forwards and defencemen the NHL's ice time", () => {
    const near = (key: string, within: number) => { const s = shape(key); expect(Math.abs(s.sim - s.nhl), `${key}: sim ${s.sim.toFixed(2)}, NHL ${s.nhl.toFixed(2)}`).toBeLessThanOrEqual(within); };
    near('forward ice time a game, top (min)', 1.5);
    near('forward ice time a game, 30th (min)', 1.5);
    near('defenceman ice time a game, top (min)', 2);
    near('defenceman ice time a game, 30th (min)', 1.5);
    near('forward ice time a game, 90th (min)', 1);
    near('forward ice time a game, 180th (min)', 1.5);
    near('defenceman ice time a game, 60th (min)', 1);
    near('defenceman ice time a game, 120th (min)', 1);
  });

  it('has 1 to 4 fifty-goal and 10 to 22 forty-goal players a season', () => {
    expect(shape('50-goal players').sim).toBeGreaterThanOrEqual(1);
    expect(shape('50-goal players').sim).toBeLessThanOrEqual(4);
    expect(shape('40-goal players').sim).toBeGreaterThanOrEqual(10);
    expect(shape('40-goal players').sim).toBeLessThanOrEqual(22);
  });

  it("spans the NHL's range of starters' save % (best and worst with 30+ games within .010)", () => {
    for (const key of ['best save % (30+ games)', 'worst save % (30+ games)']) {
      const s = shape(key);
      expect(Math.abs(s.sim - s.nhl), `${key}: sim ${s.sim.toFixed(3)}, NHL ${s.nhl.toFixed(3)}`).toBeLessThanOrEqual(0.01);
    }
  });

  it("shares the goals by position as the NHL does (within 2.5 points)", () => {
    for (const pos of ['C', 'LW', 'RW', 'D']) {
      const s = shape(`share of goals: ${pos}`);
      expect(Math.abs(s.sim - s.nhl), `${pos}: sim ${s.sim.toFixed(1)}, NHL ${s.nhl.toFixed(1)}`).toBeLessThanOrEqual(2.5);
    }
  });
});

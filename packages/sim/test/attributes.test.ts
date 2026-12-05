/**
 * Every rating moves an outcome the way its name says (design section 3): one player's rating at 50, then at 95, all
 * else equal, the same 2,000 seeds each time; the named outcome must move in the stated direction. The measured change
 * is printed (the task report's table).
 */
import { describe, expect, it } from 'vitest';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { simulateQuick } from '../src/index';
import type { SimResult, SimTeam } from '../src/types';
import { averageTeam, withAttr } from './helpers';

const GAMES = 2000;
const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');
const C1 = HOME.lines.forwards[0]![1];
const LD1 = HOME.lines.defence[0]![0];
const G = HOME.lines.goalie;

type Who = 'C1' | 'LD1' | 'G';
type Tally = { num: number; den: number };
/** Adds this game's numerator and denominator for player `id` to `t`. */
type Measure = (r: SimResult, id: string, t: Tally) => void;

const skater = (r: SimResult, id: string) => r.skaters.find((l) => l.id === id)!;
const goalie = (r: SimResult, id: string) => r.goalies.find((l) => l.id === id)!;
const perGame = (f: (r: SimResult, id: string) => number): Measure => (r, id, t) => { t.num += f(r, id); t.den += 1; };
const ratio = (n: (r: SimResult, id: string) => number, d: (r: SimResult, id: string) => number): Measure => (r, id, t) => { t.num += n(r, id); t.den += d(r, id); };

const goalsPerShot = ratio((r, id) => skater(r, id).goals, (r, id) => skater(r, id).shots);
const goals = perGame((r, id) => skater(r, id).goals);
const assists = perGame((r, id) => skater(r, id).assists);
const attempts = perGame((r, id) => skater(r, id).attempts);
const onNet = ratio((r, id) => skater(r, id).shots, (r, id) => skater(r, id).attempts);
const hits = perGame((r, id) => skater(r, id).hits);
const blocks = perGame((r, id) => skater(r, id).blocks);
const giveaways = perGame((r, id) => skater(r, id).giveaways);
const takeaways = perGame((r, id) => skater(r, id).takeaways);
const toi = perGame((r, id) => skater(r, id).toi);
const faceoffShare = ratio((r, id) => skater(r, id).faceoffsWon, (r, id) => skater(r, id).faceoffsWon + skater(r, id).faceoffsLost);
const opponentShots = perGame((r) => r.team.away.shots);
const savePct = ratio((r, id) => goalie(r, id).saves, (r, id) => goalie(r, id).shotsAgainst);
const reboundGoalsAgainst = perGame((r) => r.goals.filter((g) => g.side === 'away' && g.kind === 'rebound').length);
const shotsAgainst = perGame((r, id) => goalie(r, id).shotsAgainst);

type Row = { rating: string; goalieRating?: true; who: Who; outcome: string; measure: Measure; up: boolean; todo?: true };
const ROWS: Row[] = [
  { rating: 'wristAccuracy', who: 'C1', outcome: 'his goals per shot', measure: goalsPerShot, up: true },
  { rating: 'wristPower', who: 'C1', outcome: 'his goals per shot', measure: goalsPerShot, up: true },
  { rating: 'slapAccuracy', who: 'LD1', outcome: 'his goals', measure: goals, up: true },
  { rating: 'slapPower', who: 'LD1', outcome: 'his goals', measure: goals, up: true },
  { rating: 'passing', who: 'C1', outcome: 'his assists', measure: assists, up: true },
  { rating: 'vision', who: 'C1', outcome: 'his assists', measure: assists, up: true },
  { rating: 'iq', who: 'C1', outcome: 'his shot attempts', measure: attempts, up: true },
  { rating: 'poise', who: 'C1', outcome: 'his shots on goal per attempt', measure: onNet, up: true },
  { rating: 'speed', who: 'C1', outcome: 'his shot attempts', measure: attempts, up: true },
  { rating: 'acceleration', who: 'C1', outcome: 'his takeaways', measure: takeaways, up: true },
  { rating: 'agility', who: 'C1', outcome: 'his giveaways', measure: giveaways, up: false },
  { rating: 'balance', who: 'C1', outcome: 'his giveaways', measure: giveaways, up: false },
  { rating: 'strength', who: 'C1', outcome: 'his hits', measure: hits, up: true },
  { rating: 'fortitude', who: 'C1', outcome: 'his giveaways', measure: giveaways, up: false },
  { rating: 'compete', who: 'C1', outcome: 'his takeaways', measure: takeaways, up: true },
  { rating: 'stamina', who: 'C1', outcome: 'his time on ice', measure: toi, up: true },
  { rating: 'puckHandling', who: 'C1', outcome: 'his giveaways', measure: giveaways, up: false },
  { rating: 'handEye', who: 'C1', outcome: 'his goals per shot', measure: goalsPerShot, up: true },
  { rating: 'stickChecking', who: 'C1', outcome: 'his takeaways', measure: takeaways, up: true },
  { rating: 'bodyChecking', who: 'C1', outcome: 'his hits', measure: hits, up: true },
  { rating: 'aggression', who: 'C1', outcome: 'his hits', measure: hits, up: true },
  { rating: 'shotBlocking', who: 'LD1', outcome: 'his blocks', measure: blocks, up: true },
  { rating: 'faceoffs', who: 'C1', outcome: 'his faceoff share', measure: faceoffShare, up: true },
  { rating: 'discipline', who: 'C1', outcome: 'his penalty minutes (Task 2)', measure: perGame((r, id) => skater(r, id).pim), up: false, todo: true },
  { rating: 'defensivePositioning', who: 'LD1', outcome: "opponents' shots", measure: opponentShots, up: false },
  { rating: 'reflexes', goalieRating: true, who: 'G', outcome: 'his save percentage', measure: savePct, up: true },
  { rating: 'positioning', goalieRating: true, who: 'G', outcome: 'his save percentage', measure: savePct, up: true },
  { rating: 'reboundControl', goalieRating: true, who: 'G', outcome: 'rebound goals against', measure: reboundGoalsAgainst, up: false },
  { rating: 'glove', goalieRating: true, who: 'G', outcome: 'his save percentage', measure: savePct, up: true },
  { rating: 'blocker', goalieRating: true, who: 'G', outcome: 'his save percentage', measure: savePct, up: true },
  { rating: 'lateral', goalieRating: true, who: 'G', outcome: 'his save percentage', measure: savePct, up: true },
  { rating: 'puckHandling', goalieRating: true, who: 'G', outcome: 'shots against him', measure: shotsAgainst, up: false },
  { rating: 'poise', goalieRating: true, who: 'G', outcome: 'his save percentage', measure: savePct, up: true },
];

const idOf = (w: Who): string => (w === 'C1' ? C1 : w === 'LD1' ? LD1 : G);

function measureAt(row: Row, value: number): number {
  const id = idOf(row.who);
  const home: SimTeam = withAttr(HOME, id, row.rating, value);
  const t: Tally = { num: 0, den: 0 };
  for (let seed = 1; seed <= GAMES; seed++) row.measure(simulateQuick({ home, away: AWAY, seed, kind: 'regular' }), id, t);
  return t.num / t.den;
}

describe('every rating moves its outcome', () => {
  it('covers every skater rating but fighting and durability, and every goalie rating', () => {
    const skaterRows = ROWS.filter((r) => !r.goalieRating).map((r) => r.rating);
    const goalieRows = ROWS.filter((r) => r.goalieRating).map((r) => r.rating);
    expect(new Set(skaterRows)).toEqual(new Set(SKATER_ATTRS.filter((a) => a !== 'fighting' && a !== 'durability')));
    expect(new Set(goalieRows)).toEqual(new Set(GOALIE_ATTRS));
  });

  for (const row of ROWS) {
    const name = `${row.goalieRating ? 'goalie ' : ''}${row.rating} 50 -> 95: ${row.outcome} ${row.up ? 'up' : 'down'}`;
    if (row.todo) { it.todo(name); continue; }
    it(name, () => {
      const lo = measureAt(row, 50), hi = measureAt(row, 95);
      const change = (hi - lo) / lo;
      console.log(`| ${row.goalieRating ? 'goalie ' : ''}${row.rating} | ${row.who} | ${row.outcome} | ${lo.toPrecision(4)} | ${hi.toPrecision(4)} | ${(change * 100).toFixed(1)}% |`);
      if (row.up) expect(hi).toBeGreaterThan(lo); else expect(hi).toBeLessThan(lo);
    });
  }
});

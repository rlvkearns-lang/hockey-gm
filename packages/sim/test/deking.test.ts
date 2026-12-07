/**
 * Deking (beating a man one-on-one): the sim reads it in the shootout and on penalty shots, in the share of a skater's
 * attempts that are blocked, in the goal chance of his quick-release and wrist shots, and in the attack composite.
 * Average teams as the scorecard makes them; one side's skaters at deking 90, the other's at 50, everything else equal.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PlayerDef, Side } from '@hockey/engine';
import { simulateQuick, createRng, TUNING } from '../src/index';
import type { SimTeam } from '../src/types';
import type { TeamState } from '../src/play';
import { shootout, shotChance } from '../src/overtime';
import { goalieRates, skaterRates } from '../src/ratings';
import { averageTeam, renamed } from './helpers';

const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = renamed(HOME, 'AWY');

/** A copy of `team` whose skaters all have deking `value`. */
function withDeking(team: SimTeam, value: number): SimTeam {
  return { ...team, players: team.players.map((p) => (p.goalie !== null ? p : { ...p, attrs: { ...p.attrs, deking: value } })) };
}
const HI = withDeking(HOME, 90);
const LO = withDeking(AWAY, 50);

/** Just enough of a side for the shootout and `shotChance`: the team's twelve forwards and its goalie. */
function stateOf(team: SimTeam, side: Side): TeamState {
  const skaters: PlayerDef[] = team.lines.forwards.flat().map((id) => team.players.find((p) => p.id === id)!);
  const g = team.players.find((p) => p.id === team.lines.goalie)!;
  return {
    side,
    rates: skaters.map(skaterRates),
    lines: skaters.map((p) => ({ id: p.id, side, soAttempts: 0, soGoals: 0 })),
    goalie: goalieRates(g),
    goalieNight: 1,
  } as unknown as TeamState;
}

describe('deking in the shootout and on penalty shots', () => {
  it('the side at 90 wins 52 to 62% of 4,000 shootouts against a side at 50', () => {
    let wins = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const hiHome = i % 2 === 0;
      const hi = stateOf(HI, hiHome ? 'home' : 'away'), lo = stateOf(LO, hiHome ? 'away' : 'home');
      const home = hiHome ? hi : lo, away = hiHome ? lo : hi;
      const winner = shootout(createRng(i + 1), home, away, home.rates.map(() => 0), away.rates.map(() => 0), []);
      if (winner === hi.side) wins++;
    }
    console.log(`deking 90 v 50: shootouts won ${((100 * wins) / N).toFixed(1)}%`);
    expect(wins / N).toBeGreaterThanOrEqual(0.52);
    expect(wins / N).toBeLessThanOrEqual(0.62);
  });

  it('a penalty shot by a man at 90 scores more often than one by a man at 50 (2,000 shots each)', () => {
    const opp = stateOf(HOME, 'home');
    const hi = stateOf(HI, 'away'), lo = stateOf(LO, 'away');
    const rng = createRng(77);
    let a = 0, b = 0;
    for (let i = 0; i < 2000; i++) {
      if (rng.next() < shotChance(hi, 0, opp)) a++;
      if (rng.next() < shotChance(lo, 0, opp)) b++;
    }
    console.log(`penalty shots: deking 90 ${a}/2000, deking 50 ${b}/2000`);
    expect(a).toBeGreaterThan(b);
    expect(shotChance(hi, 0, opp)).toBeGreaterThan(shotChance(lo, 0, opp));
  });
});

describe('deking in games', () => {
  const N = 4000, N_GOALS = 20000;
  const tally = { hiBlocked: 0, hiAttempts: 0, loBlocked: 0, loAttempts: 0 };
  const goals = { hi: 0, lo: 0, relSe: 0 };
  const attack = TUNING.attack as Record<string, number>;
  const otRating = (TUNING as unknown as { units: { overtime: Record<string, number> } }).units.overtime;
  const saved = { attack: { ...attack }, ot: { ...otRating } };

  beforeAll(() => {
    // Blocked share: the whole model as it is. Alternate the home side so home ice cancels.
    for (let seed = 1; seed <= N; seed++) {
      const hiHome = seed % 2 === 1;
      const r = simulateQuick({ home: hiHome ? HI : LO, away: hiHome ? LO : HI, seed, kind: 'regular' });
      const hi = hiHome ? r.team.home : r.team.away, lo = hiHome ? r.team.away : r.team.home;
      tally.hiAttempts += hi.attempts; tally.hiBlocked += lo.blocks;
      tally.loAttempts += lo.attempts; tally.loBlocked += hi.blocks;
    }
    // Goals: deking is part of the attack composite (0.1) and the 3-on-3 composite, which move the whole side's share of
    // the play; that is a team effect shared with puck handling, not what the two deking slopes add. Take deking out of
    // both composites for this run (puck handling carries the old weight), so the sides differ only through
    // block.shooterDeking and goal.deking. Restored in afterAll.
    attack.puckHandling = 0.2; attack.deking = 0;
    otRating.puckHandling = 0.15; otRating.deking = 0;
    const d: number[] = [];
    for (let seed = 1; seed <= N_GOALS; seed++) {
      const hiHome = seed % 2 === 1;
      const r = simulateQuick({ home: hiHome ? HI : LO, away: hiHome ? LO : HI, seed, kind: 'regular' });
      const h = hiHome ? r.team.home.goals : r.team.away.goals, l = hiHome ? r.team.away.goals : r.team.home.goals;
      goals.hi += h; goals.lo += l; d.push(h - l);
    }
    const m = d.reduce((x, y) => x + y, 0) / d.length;
    const sd = Math.sqrt(d.reduce((x, y) => x + (y - m) ** 2, 0) / (d.length - 1));
    goals.relSe = sd / Math.sqrt(d.length) / (goals.lo / N_GOALS);
  }, 300_000);
  afterAll(() => {
    Object.assign(attack, saved.attack); Object.assign(otRating, saved.ot);
  });

  it('the side at 90 has a lower share of its attempts blocked, by 5 to 15% (relative)', () => {
    const hi = tally.hiBlocked / tally.hiAttempts, lo = tally.loBlocked / tally.loAttempts;
    const rel = (lo - hi) / lo;
    console.log(`blocked share: deking 90 ${(100 * hi).toFixed(2)}%, deking 50 ${(100 * lo).toFixed(2)}%, relative ${(100 * rel).toFixed(1)}%`);
    expect(rel).toBeGreaterThanOrEqual(0.05);
    expect(rel).toBeLessThanOrEqual(0.15);
  });

  it('the side at 90 scores 1 to 6% more goals a game (deking out of the attack composites; 20,000 games)', () => {
    const rel = (goals.hi - goals.lo) / goals.lo;
    console.log(`goals a game, slopes only: deking 90 ${(goals.hi / N_GOALS).toFixed(3)}, deking 50 ${(goals.lo / N_GOALS).toFixed(3)}, relative ${(100 * rel).toFixed(2)}% (standard error ${(100 * goals.relSe).toFixed(2)}%)`);
    expect(rel).toBeGreaterThanOrEqual(0.01);
    expect(rel).toBeLessThanOrEqual(0.06);
  });
});

/**
 * Deking (beating a man one-on-one): the sim reads it in the shootout and on penalty shots, in the share of a skater's
 * attempts that are blocked, in the goal chance of his quick-release and wrist shots, and in the attack composite.
 * Average teams as the scorecard makes them; one side's skaters at deking 90, the other's at 50, everything else equal.
 */
import { describe, expect, it } from 'vitest';
import type { Side } from '@hockey/engine';
import { simulateQuick, createRng } from '../src/index';
import type { PlayerDef, SimTeam } from '../src/types';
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

/**
 * Deking is part of the attack composite (weight 0.1), which moves the whole side's share of the play and goal chance;
 * that is a team effect shared with puck handling, not what the two deking slopes add. The goals test keeps the two
 * sides' attack composites equal (puck handling, also 0.1, swapped the other way: 50 for the 90 side, 90 for the 50
 * side) so that it measures what the slopes themselves do.
 */
const withPuck = (team: SimTeam, value: number): SimTeam => ({ ...team, players: team.players.map((p) => (p.goalie !== null ? p : { ...p, attrs: { ...p.attrs, puckHandling: value } })) });
const HI_EQ = withPuck(HI, 50);
const LO_EQ = withPuck(LO, 90);

/** Just enough of a side for the shootout and `shotChance`: the team's six best forwards and its goalie. */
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
  const N = 4000;
  const tally = { hiBlocked: 0, hiAttempts: 0, loBlocked: 0, loAttempts: 0, hiGoals: 0, loGoals: 0 };
  const goals = { hi: 0, lo: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const hiHome = seed % 2 === 1;
    const r = simulateQuick({ home: hiHome ? HI_EQ : LO_EQ, away: hiHome ? LO_EQ : HI_EQ, seed, kind: 'regular' });
    goals.hi += hiHome ? r.team.home.goals : r.team.away.goals;
    goals.lo += hiHome ? r.team.away.goals : r.team.home.goals;
  }
  for (let seed = 1; seed <= N; seed++) {
    // Alternate the home side so home ice cancels.
    const hiHome = seed % 2 === 1;
    const r = simulateQuick({ home: hiHome ? HI : LO, away: hiHome ? LO : HI, seed, kind: 'regular' });
    const hi = hiHome ? r.team.home : r.team.away, lo = hiHome ? r.team.away : r.team.home;
    tally.hiAttempts += hi.attempts; tally.hiBlocked += lo.blocks;
    tally.loAttempts += lo.attempts; tally.loBlocked += hi.blocks;
    tally.hiGoals += hi.goals; tally.loGoals += lo.goals;
  }

  it('the side at 90 has a lower share of its attempts blocked, by 5 to 15% (relative)', () => {
    const hi = tally.hiBlocked / tally.hiAttempts, lo = tally.loBlocked / tally.loAttempts;
    const rel = (lo - hi) / lo;
    console.log(`blocked share: deking 90 ${(100 * hi).toFixed(2)}%, deking 50 ${(100 * lo).toFixed(2)}%, relative ${(100 * rel).toFixed(1)}%`);
    expect(rel).toBeGreaterThanOrEqual(0.05);
    expect(rel).toBeLessThanOrEqual(0.15);
  });

  it('the side at 90 scores 1 to 6% more goals a game', () => {
    const rel = (goals.hi - goals.lo) / goals.lo;
    console.log(`goals a game, attack composites equal: deking 90 ${(goals.hi / N).toFixed(3)}, deking 50 ${(goals.lo / N).toFixed(3)}, relative ${(100 * rel).toFixed(1)}%; with puck handling alike: ${(100 * (tally.hiGoals - tally.loGoals) / tally.loGoals).toFixed(1)}%`);
    expect(rel).toBeGreaterThanOrEqual(0.01);
    expect(rel).toBeLessThanOrEqual(0.06);
  });
});

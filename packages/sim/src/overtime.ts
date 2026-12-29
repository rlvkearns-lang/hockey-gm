/**
 * The shootout (regular season, tied after five minutes of 3-on-3). Shooters go in order of the shootout composite
 * (TUNING.shootout.rating), best first, nobody twice before every eligible man has shot (a man in the box at the end of
 * overtime is not eligible, unless nobody else is). The away club shoots first (the home club's choice). Three rounds,
 * ended early once one side cannot be caught, then sudden-death rounds. A shot scores with base * up(composite) times
 * the goalie's wrist-shot factor, his mean glove and blocker factor and his night (`shotChance`, which a penalty shot
 * uses too). Shootout shots are not shots on goal
 * and not goals: they go to soAttempts and soGoals only.
 */
import type { Side } from '@hockey/engine';
import type { TeamState } from './play';
import { up, WRIST } from './ratings';
import type { Rng } from './rng';
import { TUNING } from './tuning';
import type { SimResult } from './types';

const S = TUNING.shootout;

function shooters(t: TeamState, box: number[], withdrawn?: ReadonlySet<number>): number[] {
  // Even the all-in-the-box fallback can only use players still in the game.
  const all = t.rates.map((_, i) => i).filter(i => !withdrawn?.has(i)).sort((x, y) => t.rates[y]!.so - t.rates[x]!.so || x - y);
  const free = all.filter((i) => box[i] === 0);
  return free.length > 0 ? free : all;
}

/**
 * The chance that skater `i` of `t` beats the goalie of `opp` in a one-on-one: the shootout's shot and a penalty shot.
 */
export function shotChance(t: TeamState, i: number, opp: TeamState): number {
  const gl = opp.goalie;
  return Math.min(S.max, Math.max(S.min, S.base * up(t.rates[i]!.so, S.slope) * gl.kindF[WRIST]! * ((gl.gloveF + gl.blockerF) / 2) * opp.goalieNight));
}

/** Plays the shootout; returns the winning side. */
export function shootout(rng: Rng, home: TeamState, away: TeamState, homeBox: number[], awayBox: number[], out: SimResult['shootout'],
  homeWithdrawn?: ReadonlySet<number>, awayWithdrawn?: ReadonlySet<number>): Side {
  const order = { home: shooters(home, homeBox, homeWithdrawn), away: shooters(away, awayBox, awayWithdrawn) };
  const goals = { home: 0, away: 0 }, taken = { home: 0, away: 0 };
  const shoot = (t: TeamState, opp: TeamState): void => {
    const list = order[t.side];
    const i = list[taken[t.side] % list.length]!;
    taken[t.side]++;
    const goal = rng.next() < shotChance(t, i, opp);
    const line = t.lines[i]!;
    line.soAttempts++;
    if (goal) { line.soGoals++; goals[t.side]++; }
    out.push({ side: t.side, shooter: line.id, goal });
  };
  const decided = (): boolean =>
    goals.away > goals.home + (S.rounds - taken.home) || goals.home > goals.away + (S.rounds - taken.away);
  for (let r = 0; r < S.rounds; r++) {
    shoot(away, home);
    if (decided()) break;
    shoot(home, away);
    if (decided()) break;
  }
  while (goals.home === goals.away) {
    shoot(away, home);
    shoot(home, away);
  }
  return goals.home > goals.away ? 'home' : 'away';
}

/**
 * Penalties-real Tasks 2 and 3: the sim draws whole calls, scrums and fights from the NHL's table of moments
 * (penalty-data.ts). This file checks (1) how a moment's calls are given to men, on a hand-made side; (2) the mix over
 * 20,000 games between the scorecard's average clubs against every bar of the design's table (the tally and the bands are
 * the scorecard's, scripts/penalty-scorecard.ts: `npm run sim:penalties` prints them); (3) that discipline and aggression
 * act as they should. The season rows of the table (a player's fights and minutes) are read from the real league by
 * packages/league/scripts/penalty-leaders.ts (`npm run season:penalties`).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlayerDef } from '@hockey/engine';
import { simulateQuick } from '../src/index';
import { CALL_SPLIT, callLabel, MOMENTS, PENALTY_FACTS, type CallItem, type CallType } from '../src/penalty-data';
import { assignSide, periodFactors } from '../src/penalties';
import type { GameState, TeamState } from '../src/play';
import { createRng } from '../src/rng';
import { TUNING } from '../src/tuning';
import { inBand, playPenalties, scrumsIn } from '../scripts/penalty-scorecard';
import type { SimTeam } from '../src/types';
import { averageTeam } from './helpers';

// --- 1. Giving a moment's calls to men ----------------------------------------------------------------------------------

const item = (key: string, type: CallType, minutes: number, bench = false): CallItem => ({ key, type, minutes, label: callLabel(key, type, minutes), bench });

/** A side with `n` men on: the first `d` are defencemen. Every man has the same penalty factor unless `penF` says. */
function fake(n: number, d: number, penF: (i: number) => number = () => 1, fightF: (i: number) => number = () => 1): TeamState {
  const rates = Array.from({ length: 8 }, (_, i) => ({ isD: i < d, penF: penF(i), roughF: 1, fightF: fightF(i) }));
  return {
    side: 'home', n, on: [0, 1, 2, 3, 4, 5, 6, 7], rates,
    lines: rates.map((_, i) => ({ id: `h${i}` })),
    goalieLine: { id: 'hg' }, totals: {},
  } as unknown as TeamState;
}
const gs = (seed: number): GameState => ({ rng: createRng(seed), w: [0, 0, 0, 0, 0, 0, 0, 0] }) as unknown as GameState;

describe('assignSide: whom a call goes to', () => {
  it('gives two player items to two different men, over many draws', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('slashing', 'MIN', 2), item('cross-checking', 'MIN', 2)]);
      expect(out).toHaveLength(2);
      expect(out[0]!.who).not.toBe(out[1]!.who);
      expect(out.every((c) => c.who >= 0 && c.who < 5 && c.servedBy === -1)).toBe(true);
    }
  });

  it('gives a misconduct, a game misconduct and a match penalty to the man of the side\'s first item', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('slashing', 'MIN', 2), item('misconduct', 'MIS', 10), item('game-misconduct', 'GAM', 10)]);
      expect(out[1]!.who).toBe(out[0]!.who);
      expect(out[2]!.who).toBe(out[0]!.who);
      // He is ejected: someone else serves his minor.
      expect(out[0]!.servedBy).toBeGreaterThanOrEqual(0);
      expect(out[0]!.servedBy).not.toBe(out[0]!.who);
    }
    const mat = assignSide(gs(7), fake(5, 2), [item('slashing', 'MIN', 2), item('match-penalty', 'MAT', 5)]);
    expect(mat[1]!.who).toBe(mat[0]!.who);
    expect(mat[1]!.servedBy).not.toBe(mat[1]!.who);
    expect(mat[1]!.servedBy).toBeGreaterThanOrEqual(0);
  });

  it('(a) gives a bench item no player: a bench minor is served by a forward, a bench misconduct or game misconduct by nobody', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('too-many-men-on-the-ice', 'BEN', 2, true), item('unsportsmanlike-conduct-bench', 'MIS', 10, true), item('game-misconduct-head-coach', 'GAM', 10, true)]);
      expect(out.map((c) => c.who)).toEqual([-1, -1, -1]);
      expect(out[0]!.servedBy).toBeGreaterThanOrEqual(2); // men 0 and 1 are defencemen
      expect(out[0]!.servedBy).toBeLessThan(5);
      expect(out[1]!.servedBy).toBe(-1);
      expect(out[2]!.servedBy).toBe(-1);
    }
  });

  it('(d) never has a bench minor served by a man called at the same whistle (a forward who is free is chosen)', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('too-many-men-on-the-ice', 'BEN', 2, true), item('slashing', 'MIN', 2), item('hooking', 'MIN', 2)]);
      const called = out.filter((c) => c.who >= 0).map((c) => c.who);
      // (A call's group split can give one of the two to the goalie, who is no man of the ten.)
      expect(called.length).toBeGreaterThanOrEqual(1);
      expect(new Set(called).size).toBe(called.length);
      expect(called).not.toContain(out[0]!.servedBy);
      expect(out[0]!.servedBy).toBeGreaterThanOrEqual(2);
    }
    // Two bench minors at one whistle have two different servers while forwards are free.
    for (let seed = 1; seed <= 100; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('too-many-men-on-the-ice', 'BEN', 2, true), item('delaying-game-unsuccessful-challenge', 'BEN', 2, true)]);
      expect(out[0]!.servedBy).not.toBe(out[1]!.servedBy);
    }
    // The server of an ejected man's minor is not a called man either.
    for (let seed = 1; seed <= 200; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('slashing', 'MIN', 2), item('game-misconduct', 'GAM', 10), item('hooking', 'MIN', 2)]);
      const called = out.filter((c) => c.who >= 0).map((c) => c.who);
      expect(called).not.toContain(out[0]!.servedBy);
    }
  });

  it('serves a bench minor with any man when no forward is on', () => {
    const out = assignSide(gs(3), fake(2, 2), [item('too-many-men-on-the-ice', 'BEN', 2, true)]);
    expect(out[0]!.servedBy === 0 || out[0]!.servedBy === 1).toBe(true);
  });

  it('(b) gives a goalie item to the goalie, served by a forward; a goalie\'s game misconduct is served by nobody', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('delaying-game-puck-over-glass', 'MIN', 2), item('goalie-leave-crease', 'MIN', 2), item('game-misconduct', 'GAM', 10)]);
      for (const c of out.slice(0, 2)) if (c.who === -2) expect(c.servedBy).toBeGreaterThanOrEqual(2);
    }
    // 'goalie-leave-crease' is the goalie's alone in the table.
    const g = assignSide(gs(1), fake(5, 2), [item('goalie-leave-crease', 'MIN', 2)]);
    expect(g[0]!.who).toBe(-2);
    expect(g[0]!.servedBy).toBeGreaterThanOrEqual(2);
    expect(g[0]!.servedBy).toBeLessThan(5);
  });

  it('picks the group by the call\'s real split: goalie interference is mostly forwards, puck over the glass often a defenceman', () => {
    const N = 4000;
    const share = (it: CallItem): number => {
      let d = 0;
      for (let seed = 1; seed <= N; seed++) { const c = assignSide(gs(seed), fake(5, 2), [it])[0]!; if (c.who >= 0 && c.who < 2) d++; }
      return d / N;
    };
    const gi = CALL_SPLIT['interference-goalkeeper|MIN|2']!, pog = CALL_SPLIT['delaying-game-puck-over-glass|MIN|2']!;
    // Two of five on are defencemen, so a man is picked within his group: the group's share is the split's.
    expect(share(item('interference-goalkeeper', 'MIN', 2))).toBeGreaterThan(gi.D - 0.03);
    expect(share(item('interference-goalkeeper', 'MIN', 2))).toBeLessThan(gi.D + 0.03);
    expect(share(item('delaying-game-puck-over-glass', 'MIN', 2))).toBeGreaterThan(pog.D - 0.03);
    expect(share(item('delaying-game-puck-over-glass', 'MIN', 2))).toBeLessThan(pog.D + 0.03);
  });

  it('falls back to any man on the ice when none of the group is on, and weights a group by penF', () => {
    // No defenceman on: a call that is mostly a defenceman's still goes to a man on the ice.
    const out = assignSide(gs(2), fake(5, 0), [item('delaying-game-puck-over-glass', 'MIN', 2)]);
    expect(out[0]!.who === -2 || (out[0]!.who >= 0 && out[0]!.who < 5)).toBe(true);
    // Among forwards, the man with the larger penF is called more.
    let hi = 0;
    for (let seed = 1; seed <= 2000; seed++) if (assignSide(gs(seed), fake(5, 0, (i) => (i === 0 ? 4 : 1)), [item('slashing', 'MIN', 2)])[0]!.who === 0) hi++;
    expect(hi / 2000).toBeGreaterThan(0.45);
  });

  it('takes a man for each item while there are men: five items on five men are five men', () => {
    const items = Array.from({ length: 5 }, () => item('roughing', 'MIN', 2));
    const out = assignSide(gs(9), fake(5, 2), items);
    expect(new Set(out.map((c) => c.who)).size).toBe(5);
    // Six items on five men still go to men.
    const six = assignSide(gs(9), fake(5, 2), [...items, item('roughing', 'MIN', 2)]);
    expect(six.every((c) => c.who >= 0 && c.who < 5)).toBe(true);
  });
});

describe('assignSide in a fight: fighters by fightF, an instigator on the same man, the rest by roughF', () => {
  const fight = item('fighting', 'MAJ', 5);
  it('gives the fighting major to the man with the big fightF, steeply', () => {
    let hi = 0;
    for (let seed = 1; seed <= 2000; seed++) if (assignSide(gs(seed), fake(5, 2, undefined, (i) => (i === 4 ? 20 : 1)), [fight], 'fight')[0]!.who === 4) hi++;
    expect(hi / 2000).toBeGreaterThan(0.75);
  });

  it('puts an instigator minor and misconduct on the fighter, and the other calls on other men', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [item('roughing', 'MIN', 2), fight, item('instigator', 'MIN', 2), item('instigator-misconduct', 'MIS', 10)], 'fight');
      expect(out).toHaveLength(4);
      expect(out[0]!.item.key).toBe('roughing');
      expect(out[1]!.who).toBe(out[2]!.who);
      expect(out[1]!.who).toBe(out[3]!.who);
      expect(out[0]!.who).not.toBe(out[1]!.who);
    }
  });

  it('gives two fighting majors of one side to two different men, and a game misconduct to the first fighter', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const out = assignSide(gs(seed), fake(5, 2), [fight, fight, item('game-misconduct', 'GAM', 10)], 'fight');
      expect(out[0]!.who).not.toBe(out[1]!.who);
      expect(out[2]!.who).toBe(out[0]!.who);
    }
  });
});

describe('periodFactors', () => {
  it('gives the period\'s calls over the mean of the three, the overtime factor in regular-season overtime, the third\'s in playoff overtime', () => {
    const f = [1, 2, 3].map((p) => periodFactors(p, false));
    expect((f[0]!.call + f[1]!.call + f[2]!.call) / 3).toBeCloseTo(1, 9);
    // The rough clock's factor is the period's scrums plus fights over the mean of the three periods.
    expect((f[0]!.rough + f[1]!.rough + f[2]!.rough) / 3).toBeCloseTo(1, 9);
    expect(f[1]!.call).toBeGreaterThan(f[0]!.call);
    expect(f[2]!.rough).toBeGreaterThan(f[0]!.rough);
    expect(periodFactors(4, true).call).toBe(TUNING.penalties.overtime);
    expect(periodFactors(4, true).rough).toBe(TUNING.penalties.rough.overtime);
    expect(periodFactors(4, false)).toEqual(f[2]);
    expect(periodFactors(5, false)).toEqual(f[2]);
    // The share of the rough clock's fires that are fights, by period: first period high, third low; none in regular-season overtime.
    expect(f[0]!.fight).toBeGreaterThan(f[1]!.fight);
    expect(f[1]!.fight).toBeGreaterThan(f[2]!.fight);
    expect(periodFactors(4, true).fight).toBe(0);
  });
});

// --- 2. The mix over 20,000 games -----------------------------------------------------------------------------------

/** One play of 20,000 games between the scorecard's clubs; the bars (every row of the design's table that one run of games can read) are the scorecard's. */
let played: ReturnType<typeof playPenalties>;
beforeAll(() => { played = playPenalties(20000); }, 900000);

/** Every bar whose name matches is in its band (and at least `min` of them exist). */
function expectInBand(match: RegExp, min = 1): void {
  const bars = played.bars.filter((b) => match.test(b.name));
  expect(bars.length, `bars matching ${match}`).toBeGreaterThanOrEqual(min);
  for (const b of bars) expect(inBand(b), `${b.name}: ${b.sim} not in ${b.low}..${b.high}`).toBe(true);
}

describe('the penalty mix over 20,000 games between the scorecard\'s clubs', () => {
  it('has the NHL\'s power plays and minor minutes (the existing rows) and all penalty minutes (within 6%)', () => {
    expectInBand(/^Power plays/);
    expectInBand(/^Minor minutes/);
    expectInBand(/^All penalty minutes/);
  });

  it('has the NHL\'s fights: a game, games with one, with two or more, and by period', () => {
    expectInBand(/^Fights a game/);
    expectInBand(/^Games with a fight/);
    expectInBand(/^Games with two or more fights/);
    expectInBand(/^Fights in period/, 3);
  });

  it('has the NHL\'s misconducts, game misconducts, bench minors, double minors, other majors, penalty shots and goalies\' penalties', () => {
    expectInBand(/^Misconducts a game/);
    expectInBand(/^Game misconducts/);
    expectInBand(/^Bench minors/);
    expectInBand(/^Double minors/);
    expectInBand(/^Majors other than fighting/);
    expectInBand(/^Penalty shots/);
    expectInBand(/^Goalies/);
  });

  it('calls each call of 1.5% or more of all calls at its share (within 12%)', () => expectInBand(/^Call: /, Object.keys(PENALTY_FACTS.callShares).length));
  it('spreads calls by period as the NHL does (within 1.5 points)', () => expectInBand(/^Calls in period/, 3));
  it('has the NHL\'s share of defencemen among players\' calls (within 2 points)', () => expectInBand(/^Defencemen/));

  it('draws scrums at a plausible rate: the real table has 567 of them in 1,312 games', () => {
    const real = MOMENTS.scrum.reduce((s, m) => s + m.n, 0) / PENALTY_FACTS.games;
    expect(played.scrums).toBeGreaterThan(real * 0.85);
    expect(played.scrums).toBeLessThan(real * 1.15);
  });
});

// --- 3. Discipline and aggression ----------------------------------------------------------------------------------

const withAll = (team: SimTeam, attr: string, value: number): SimTeam => ({
  ...team, players: team.players.map((p: PlayerDef) => (p.position === 'G' ? p : { ...p, attrs: { ...p.attrs, [attr]: value } })),
});
const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');

describe('discipline and aggression', () => {
  it('calls more penalties on a club of all-30 discipline than on one of all-90', () => {
    const count = (home: SimTeam) => {
      let c = 0;
      for (let seed = 1; seed <= 2000; seed++) c += simulateQuick({ home, away: AWAY, seed, kind: 'regular' }).penalties.filter((p) => p.side === 'home').length;
      return c / 2000;
    };
    const lo = count(withAll(HOME, 'discipline', 30)), hi = count(withAll(HOME, 'discipline', 90));
    expect(lo).toBeGreaterThan(hi * 1.15);
  });

  it('puts a club of all-90 aggression in more scrums than one of all-30', () => {
    const scrums = (home: SimTeam) => {
      let c = 0;
      for (let seed = 1; seed <= 6000; seed++) c += scrumsIn(simulateQuick({ home, away: AWAY, seed, kind: 'regular' }));
      return c / 6000;
    };
    const lo = scrums(withAll(HOME, 'aggression', 30)), hi = scrums(withAll(HOME, 'aggression', 90));
    expect(hi).toBeGreaterThan(lo * 1.1);
  });
});


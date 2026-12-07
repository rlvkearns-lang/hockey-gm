/**
 * Penalties-real Task 2: the sim draws whole calls and scrums from the NHL's table of moments (penalty-data.ts). This file
 * checks (1) how a moment's calls are given to men, on a hand-made side; (2) the mix over 20,000 games between the
 * scorecard's average clubs against the real numbers; (3) that discipline and aggression act as they should.
 *
 * What is drawn in this task: moments of the `call` and `scrum` families, without a penalty shot (Task 3 adds fights, their
 * heat and the penalty shot). So the bars are read on that part of the real table ("the basis"): the real count of a call is
 * its count in call and scrum moments with no penalty shot. Bars that need fights (all penalty minutes, fights, misconducts
 * a game, game misconducts, penalty shots, the season rows) are not asserted here: `npm run sim:penalties` prints them.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlayerDef } from '@hockey/engine';
import { simulateQuick } from '../src/index';
import { CALL_SPLIT, callLabel, MOMENTS, PENALTY_FACTS, type CallItem, type CallType } from '../src/penalty-data';
import { assignSide, periodFactors } from '../src/penalties';
import type { GameState, TeamState } from '../src/play';
import { referenceRow } from '../src/reference';
import { createRng } from '../src/rng';
import { league, round } from '../scripts/scorecard';
import type { SimResult, SimTeam } from '../src/types';
import { averageTeam } from './helpers';

// --- 1. Giving a moment's calls to men ----------------------------------------------------------------------------------

const item = (key: string, type: CallType, minutes: number, bench = false): CallItem => ({ key, type, minutes, label: callLabel(key, type, minutes), bench });

/** A side with `n` men on: the first `d` are defencemen. Every man has the same penalty factor unless `penF` says. */
function fake(n: number, d: number, penF: (i: number) => number = () => 1): TeamState {
  const rates = Array.from({ length: 8 }, (_, i) => ({ isD: i < d, penF: penF(i), roughF: 1 }));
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

describe('periodFactors', () => {
  it('gives the period\'s calls over the mean of the three, the overtime factor in regular-season overtime, the third\'s in playoff overtime', () => {
    const f = [1, 2, 3].map((p) => periodFactors(p, false));
    expect((f[0]!.call + f[1]!.call + f[2]!.call) / 3).toBeCloseTo(1, 9);
    expect((f[0]!.rough + f[1]!.rough + f[2]!.rough) / 3).toBeCloseTo(1, 9);
    expect(f[1]!.call).toBeGreaterThan(f[0]!.call);
    expect(f[2]!.rough).toBeGreaterThan(f[0]!.rough);
    expect(periodFactors(4, true).call).toBe(periodFactors(4, true).rough);
    expect(periodFactors(4, false)).toEqual(f[2]);
    expect(periodFactors(5, false)).toEqual(f[2]);
  });
});

// --- 2. The mix over 20,000 games -----------------------------------------------------------------------------------

const GAMES = 20000;
const SIDES = ['home', 'away'] as const;
const KEYS_NOT_ASSERTED = new Set(['fighting|MAJ|5', 'instigator|MIN|2', 'instigator-misconduct|MIS|10', 'misconduct|MIS|10']);

const hasPs = (m: { a: CallItem[]; b: CallItem[] }): boolean => [...m.a, ...m.b].some((c) => c.type === 'PS');
const BASIS = [...MOMENTS.call, ...MOMENTS.scrum].filter((m) => !hasPs(m));
const keyOf = (c: CallItem): string => `${c.key}|${c.type}|${c.minutes}`;
const REAL: Record<string, number> = {};
let REAL_CALLS = 0;
const REAL_PERIOD = [0, 0, 0, 0];
for (const m of BASIS) for (const c of [...m.a, ...m.b]) {
  REAL[keyOf(c)] = (REAL[keyOf(c)] ?? 0) + m.n; REAL_CALLS += m.n;
  for (let i = 0; i < 4; i++) REAL_PERIOD[i]! += m.byPeriod[i]!;
}

type Mix = {
  n: number; teamGames: number; ppOpp: number; minorMinutes: number; calls: number;
  byLabel: Map<string, number>; byPeriod: number[]; d: number; f: number; goalies: number; bench: number; benchMinors: number; doubles: number; majors: number;
  scrums: number; moments: number; pim: number; ejected: number;
};
const mix: Mix = { n: 0, teamGames: 0, ppOpp: 0, minorMinutes: 0, calls: 0, byLabel: new Map(), byPeriod: [0, 0, 0, 0], d: 0, f: 0, goalies: 0, bench: 0, benchMinors: 0, doubles: 0, majors: 0, scrums: 0, moments: 0, pim: 0, ejected: 0 };

/** Scrums (whistles with both sides called and no fight) and whistles in one game. */
function momentsOf(r: SimResult): { scrums: number; whistles: number } {
  const seen = new Map<string, Set<string>>();
  for (const p of r.penalties) {
    const k = `${p.period}:${p.clock}`;
    if (!seen.has(k)) seen.set(k, new Set());
    seen.get(k)!.add(p.side);
  }
  let scrums = 0;
  for (const s of seen.values()) if (s.size === 2) scrums++;
  return { scrums, whistles: seen.size };
}

beforeAll(() => {
  const clubs = league();
  const goalie = new Set<string>(), defence = new Set<string>();
  for (const c of clubs) for (const p of c.players) {
    if (p.position === 'G') goalie.add(p.id);
    if (p.position === 'LD' || p.position === 'RD') defence.add(p.id);
  }
  for (let k = 0; mix.n < GAMES; k++) {
    for (const [hi, ai] of round(k)) {
      const r = simulateQuick({ home: clubs[hi]!, away: clubs[ai]!, seed: ++mix.n, kind: 'regular' });
      mix.teamGames += 2;
      for (const s of SIDES) { mix.ppOpp += r.team[s].ppOpportunities; mix.pim += r.team[s].pim; }
      for (const p of r.penalties) {
        mix.calls++;
        mix.byLabel.set(p.call, (mix.byLabel.get(p.call) ?? 0) + 1);
        mix.byPeriod[Math.min(p.period, 4) - 1]!++;
        const kind = p.kind ?? 'minor';
        if (kind === 'minor' || kind === 'double' || kind === 'bench') mix.minorMinutes += p.minutes;
        if (p.player === '') mix.bench++;
        else if (goalie.has(p.player)) mix.goalies++;
        else if (defence.has(p.player)) mix.d++;
        else mix.f++;
        if (kind === 'bench') mix.benchMinors++;
        if (kind === 'double') mix.doubles++;
        if (kind === 'major' || kind === 'match') mix.majors++;
        if (p.ejected) mix.ejected++;
      }
      const m = momentsOf(r);
      mix.scrums += m.scrums; mix.moments += m.whistles;
    }
  }
}, 600000);

const within = (x: number, low: number, high: number, what: string) => {
  expect(x, `${what} ${x} not in ${low}..${high}`).toBeGreaterThanOrEqual(low);
  expect(x, `${what} ${x} not in ${low}..${high}`).toBeLessThanOrEqual(high);
};

describe('the penalty mix over 20,000 games between the scorecard\'s clubs', () => {
  it('has the NHL\'s power plays and minor minutes (the existing rows)', () => {
    const pp = referenceRow('powerPlays'), mm = referenceRow('penaltyMinutes');
    console.log(`power plays ${(mix.ppOpp / mix.teamGames).toFixed(3)} (${pp.low}..${pp.high}), minor minutes ${(mix.minorMinutes / mix.teamGames).toFixed(3)} (${mm.low}..${mm.high}), all minutes ${(mix.pim / mix.teamGames).toFixed(3)} a team a game`);
    within(mix.ppOpp / mix.teamGames, pp.low, pp.high, 'power plays');
    within(mix.minorMinutes / mix.teamGames, mm.low, mm.high, 'minor minutes');
  });

  it('calls each call of 1.5% or more of all calls at its share of the calls drawn (within 12%)', () => {
    const rows: string[] = [];
    for (const key of Object.keys(PENALTY_FACTS.callShares)) {
      if (KEYS_NOT_ASSERTED.has(key)) continue;
      const [k, type, min] = key.split('|') as [string, CallType, string];
      const label = callLabel(k, type, Number(min));
      const real = (100 * (REAL[key] ?? 0)) / REAL_CALLS, sim = (100 * (mix.byLabel.get(label) ?? 0)) / mix.calls;
      rows.push(`${label} ${sim.toFixed(2)} (real ${real.toFixed(2)})`);
      within(sim, real * 0.88, real * 1.12, label);
    }
    console.log(rows.join('; '));
  });

  it('spreads calls by period as the NHL does (within 1.5 points)', () => {
    const sim = mix.byPeriod.map((x) => (100 * x) / mix.calls);
    console.log(`calls by period ${sim.map((x) => x.toFixed(1)).join(" / ")} (real ${PENALTY_FACTS.callsByPeriod.slice(0, 3).map((x) => x.toFixed(1)).join(' / ')})`);
    for (let p = 0; p < 3; p++) within(sim[p]!, PENALTY_FACTS.callsByPeriod[p]! - 1.5, PENALTY_FACTS.callsByPeriod[p]! + 1.5, `period ${p + 1}`);
  });

  it('has the NHL\'s share of defencemen among players\' calls (within 2 points)', () => {
    const d = (100 * mix.d) / (mix.d + mix.f);
    console.log(`defencemen ${d.toFixed(1)}% of players' calls (real ${PENALTY_FACTS.defenceShare.toFixed(1)})`);
    within(d, PENALTY_FACTS.defenceShare - 2, PENALTY_FACTS.defenceShare + 2, 'defence share');
  });

  it('calls bench minors, double minors, goalies\' penalties and other majors as the NHL does', () => {
    const per = (x: number) => x / mix.n;
    console.log(`bench minors ${per(mix.benchMinors).toFixed(3)} a game (real ${PENALTY_FACTS.benchMinors.toFixed(3)}), double minors ${per(mix.doubles).toFixed(3)} (${PENALTY_FACTS.doubleMinors.toFixed(3)}), goalies ${(100 * per(mix.goalies)).toFixed(2)} a 100 games (${PENALTY_FACTS.goalieCallsPer100.toFixed(2)}), other majors and match ${(100 * per(mix.majors)).toFixed(2)} a 100 (${PENALTY_FACTS.otherMajorsPer100.toFixed(2)}), bench items ${per(mix.bench).toFixed(3)} a game`);
    within(per(mix.benchMinors), PENALTY_FACTS.benchMinors * 0.88, PENALTY_FACTS.benchMinors * 1.12, 'bench minors');
    within(per(mix.doubles), PENALTY_FACTS.doubleMinors * 0.8, PENALTY_FACTS.doubleMinors * 1.2, 'double minors');
    within(100 * per(mix.goalies), PENALTY_FACTS.goalieCallsPer100 * 0.65, PENALTY_FACTS.goalieCallsPer100 * 1.35, 'goalies\' penalties a 100 games');
    within(100 * per(mix.majors), PENALTY_FACTS.otherMajorsPer100 * 0.65, PENALTY_FACTS.otherMajorsPer100 * 1.35, 'other majors a 100 games');
  });

  it('draws scrums at a plausible rate: the real table has 567 of them in 1,312 games', () => {
    const real = MOMENTS.scrum.reduce((s, m) => s + m.n, 0) / PENALTY_FACTS.games;
    console.log(`scrums ${(mix.scrums / mix.n).toFixed(3)} a game (real ${real.toFixed(3)})`);
    within(mix.scrums / mix.n, real * 0.85, real * 1.15, 'scrums a game');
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
    console.log(`penalties a game: discipline 30 ${lo.toFixed(2)}, 90 ${hi.toFixed(2)}`);
    expect(lo).toBeGreaterThan(hi * 1.15);
  });

  it('puts a club of all-90 aggression in more scrums than one of all-30', () => {
    const scrums = (home: SimTeam) => {
      let c = 0;
      for (let seed = 1; seed <= 6000; seed++) c += momentsOf(simulateQuick({ home, away: AWAY, seed, kind: 'regular' })).scrums;
      return c / 6000;
    };
    const lo = scrums(withAll(HOME, 'aggression', 30)), hi = scrums(withAll(HOME, 'aggression', 90));
    console.log(`scrums a game: aggression 30 ${lo.toFixed(3)}, 90 ${hi.toFixed(3)}`);
    expect(hi).toBeGreaterThan(lo * 1.1);
  });
});


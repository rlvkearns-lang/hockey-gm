/**
 * Overtime, the shootout and playoff overtime (Task 2): every game has a winner the way the NHL decides it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Side } from '@hockey/engine';
import { simulateQuick } from '../src/index';
import type { SimResult } from '../src/types';
import { averageTeam } from './helpers';

const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');
const N = 2000;
const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');

let regular: SimResult[] = [];
let playoff: SimResult[] = [];
beforeAll(() => {
  regular = [];
  playoff = [];
  for (let seed = 1; seed <= N; seed++) regular.push(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' }));
  for (let seed = 1; seed <= 1000; seed++) playoff.push(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'playoff' }));
});

/** Goals of `side` scored in play (regulation and overtime). */
const inPlay = (r: SimResult, side: Side) => r.goals.filter((g) => g.side === side).length;

describe('regular-season games', () => {
  it('always have a winner; about a fifth go past regulation and about a third of those reach the shootout', () => {
    let past = 0, so = 0, homeWins = 0;
    for (const r of regular) {
      expect(r.score[r.winner]).toBeGreaterThan(r.score[other(r.winner)]);
      if (r.winner === 'home') homeWins++;
      if (r.decidedIn !== 'regulation') past++;
      if (r.decidedIn === 'shootout') so++;
    }
    console.log(`past regulation ${((100 * past) / N).toFixed(1)}%, of those to a shootout ${((100 * so) / past).toFixed(1)}%, home wins ${((100 * homeWins) / N).toFixed(1)}%`);
    expect(past / N).toBeGreaterThanOrEqual(0.18);
    expect(past / N).toBeLessThanOrEqual(0.28);
    expect(so / past).toBeGreaterThanOrEqual(0.25);
    expect(so / past).toBeLessThanOrEqual(0.45);
  });

  it('ends overtime on the first goal, within five minutes of 3-on-3', () => {
    for (const r of regular) {
      if (r.decidedIn === 'regulation') {
        expect(r.periods).toBe(3);
        expect(r.goals.every((g) => g.period <= 3)).toBe(true);
        continue;
      }
      expect(r.periods).toBe(4);
      const ot = r.goals.filter((g) => g.period === 4);
      if (r.decidedIn === 'overtime') {
        expect(ot).toHaveLength(1);
        expect(ot[0]!.side).toBe(r.winner);
        expect(ot[0]!.clock).toBeLessThanOrEqual(300);
        expect(r.score[r.winner]).toBe(r.score[other(r.winner)] + 1);
        expect(r.shootout).toEqual([]);
      } else {
        expect(ot).toHaveLength(0);
      }
    }
  });

  it('settles a shootout: the winner by exactly one, no player goals, shooters credited, the loser goalie OTL', () => {
    let shots = 0, made = 0, games = 0;
    for (const r of regular) {
      const w = r.winner, l = other(w);
      const winG = r.goalies.find((g) => g.side === w)!, loseG = r.goalies.find((g) => g.side === l)!;
      expect(winG.decision).toBe('W');
      expect(loseG.decision).toBe(r.decidedIn === 'regulation' ? 'L' : 'OTL');
      for (const s of [w, l]) {
        const lines = r.skaters.filter((x) => x.side === s);
        expect(lines.reduce((a, x) => a + x.goals, 0)).toBe(inPlay(r, s));
        const taken = r.shootout.filter((x) => x.side === s);
        expect(lines.reduce((a, x) => a + x.soAttempts, 0)).toBe(taken.length);
        expect(lines.reduce((a, x) => a + x.soGoals, 0)).toBe(taken.filter((x) => x.goal).length);
      }
      const gwg = r.skaters.reduce((a, x) => a + x.gwg, 0);
      if (r.decidedIn !== 'shootout') {
        expect(r.score[w]).toBe(inPlay(r, w));
        expect(gwg).toBe(1);
        const decider = r.goals.filter((g) => g.side === w)[r.score[l]]!;
        expect(r.skaters.find((x) => x.id === decider.scorer)!.gwg).toBe(1);
        continue;
      }
      games++;
      expect(gwg).toBe(0);
      expect(inPlay(r, w)).toBe(inPlay(r, l));
      expect(r.score[w]).toBe(inPlay(r, w) + 1);
      expect(r.score[l]).toBe(inPlay(r, l));
      const goalsW = r.shootout.filter((x) => x.side === w && x.goal).length, goalsL = r.shootout.filter((x) => x.side === l && x.goal).length;
      expect(goalsW).toBeGreaterThan(goalsL);
      expect(r.shootout.filter((x) => x.side === 'home').length).toBeGreaterThanOrEqual(r.shootout.filter((x) => x.side === 'away').length - 1);
      shots += r.shootout.length;
      made += r.shootout.filter((x) => x.goal).length;
    }
    console.log(`shootout success ${((100 * made) / shots).toFixed(1)}% over ${shots} attempts in ${games} shootouts`);
    expect(games).toBeGreaterThan(0);
    expect(made / shots).toBeGreaterThanOrEqual(0.26);
    expect(made / shots).toBeLessThanOrEqual(0.38);
  });

  it('gives a shutout to a goalie who allowed no goal in play, both goalies in a game 0-0 after overtime', () => {
    let n = 0, both = 0;
    for (const r of regular) {
      for (const g of r.goalies) {
        const against = inPlay(r, other(g.side));
        expect(g.shutout).toBe(against === 0);
        if (g.shutout) n++;
      }
      if (r.decidedIn === 'shootout' && r.goals.length === 0) {
        both++;
        for (const g of r.goalies) expect(g.shutout).toBe(true);
        expect(r.goalies.find((g) => g.side !== r.winner)!.decision).toBe('OTL');
      }
    }
    console.log(`${n} shutouts, ${both} games 0-0 to a shootout`);
    expect(n).toBeGreaterThan(0);
    expect(both).toBeGreaterThan(0);
  });
});

describe('playoff games', () => {
  it('play 5-on-5 periods of twenty minutes until a goal, never a shootout', () => {
    let ot = 0, multi = 0;
    for (const r of playoff) {
      expect(r.decidedIn).not.toBe('shootout');
      expect(r.shootout).toEqual([]);
      expect(r.score[r.winner]).toBeGreaterThan(r.score[other(r.winner)]);
      if (r.decidedIn === 'overtime') {
        ot++;
        if (r.periods > 4) multi++;
        const last = r.goals[r.goals.length - 1]!;
        expect(last.side).toBe(r.winner);
        expect(last.period).toBe(r.periods);
        expect(r.goals.filter((g) => g.period > 3)).toHaveLength(1);
        expect(r.score[r.winner]).toBe(r.score[other(r.winner)] + 1);
        // The NHL keeps no overtime losses in the playoffs: a loss is a loss.
        expect(r.goalies.find((g) => g.side !== r.winner)!.decision).toBe('L');
      }
    }
    console.log(`playoff overtime ${ot} of ${playoff.length}, ${multi} past one overtime period`);
    expect(ot).toBeGreaterThan(0);
  });
});

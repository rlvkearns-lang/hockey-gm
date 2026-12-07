/**
 * Penalties-real Task 3: fights, the game's heat and penalty shots. How the NHL's numbers of them come out over 20,000
 * games is in penalty-mix.test.ts (the scorecard's bars); here are the mechanisms: who fights, what heat does, what a
 * fight and a penalty shot write into the box score, and that an ejected man does not play on.
 */
import { describe, expect, it } from 'vitest';
import type { PlayerDef } from '@hockey/engine';
import { simulateQuick } from '../src/index';
import { TUNING } from '../src/tuning';
import { trace } from '../src/trace';
import type { SimResult, SimSetup, SimTeam } from '../src/types';
import { scrumsIn } from '../scripts/penalty-scorecard';
import { averageTeam } from './helpers';

const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');
const fightsIn = (r: SimResult): number => r.penalties.filter((p) => p.kind === 'fight').length / 2;

/** `team` with the skaters' fighting set by `rating(player index among the skaters)`. */
const withFighting = (team: SimTeam, rating: (i: number) => number): SimTeam => {
  let i = 0;
  return { ...team, players: team.players.map((p: PlayerDef) => (p.position === 'G' ? p : { ...p, attrs: { ...p.attrs, fighting: rating(i++) } })) };
};

describe('who fights', () => {
  it('has a club with a fighting-95 man on every line and pair fight more than a club of all-40', () => {
    // One skater in three (spread over the roster, so on every line and pair) fights at 95.
    const goons = withFighting(HOME, (i) => (i % 3 === 0 ? 95 : 40));
    const soft = withFighting(HOME, () => 40);
    let a = 0, b = 0;
    for (let seed = 1; seed <= 4000; seed++) {
      a += fightsIn(simulateQuick({ home: goons, away: AWAY, seed, kind: 'regular' }));
      b += fightsIn(simulateQuick({ home: soft, away: AWAY, seed, kind: 'regular' }));
    }
    expect(a).toBeGreaterThan(b * 1.3);
  });

  it('gives the fighting majors to the club\'s fighters: the man with fighting 95 fights far more than a man with 30', () => {
    const team = withFighting(HOME, (i) => (i === 11 ? 95 : i === 0 ? 30 : 50));
    const hi = team.players.filter((p) => p.position !== 'G')[11]!.id, lo = team.players.filter((p) => p.position !== 'G')[0]!.id;
    let nh = 0, nl = 0;
    for (let seed = 1; seed <= 4000; seed++) {
      const r = simulateQuick({ home: team, away: AWAY, seed, kind: 'regular' });
      nh += r.skaters.find((l) => l.id === hi)!.fights;
      nl += r.skaters.find((l) => l.id === lo)!.fights;
    }
    expect(nh).toBeGreaterThan(nl * 3);
  });
});

describe('what a fight writes', () => {
  const games: SimResult[] = [];
  for (let seed = 1; seed <= 3000; seed++) games.push(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' }));

  it('is a fighting major of five minutes for a man of each side at the same whistle, counted in each man\'s fights', () => {
    let fights = 0;
    for (const r of games) {
      const fs = r.penalties.filter((p) => p.kind === 'fight');
      const counted = new Map<string, number>();
      for (const p of fs) { expect(p.minutes).toBe(5); expect(p.call).toBe('Fighting (major)'); counted.set(p.player, (counted.get(p.player) ?? 0) + 1); }
      for (const l of r.skaters) expect(l.fights, `${l.id}'s fights`).toBe(counted.get(l.id) ?? 0);
      fights += fs.length;
      // Both sides fight at a whistle (a lone fighter is the table's one rare moment).
      const at = new Map<string, Set<string>>();
      for (const p of fs) { const k = `${p.period}:${p.clock}`; (at.get(k) ?? at.set(k, new Set()).get(k)!).add(p.side); }
      // (the table's rare one-sided moment, a lone fighter with the aggressor's game misconduct, is one side)
      for (const [k, sides] of at) {
        if (sides.size === 1) { const here = r.penalties.filter((p) => `${p.period}:${p.clock}` === k); expect(here.some((p) => p.call === 'Aggressor')).toBe(true); } else expect(sides.size).toBe(2);
      }
    }
    expect(fights).toBeGreaterThan(0);
  });

  it('marks the calls of a fight that answered a hit with answer, and no other call', () => {
    let answers = 0;
    for (const r of games) {
      const byWhistle = new Map<string, typeof r.penalties>();
      for (const p of r.penalties) { const k = `${p.period}:${p.clock}`; byWhistle.set(k, [...(byWhistle.get(k) ?? []), p]); }
      for (const w of byWhistle.values()) {
        const flagged = w.filter((p) => p.answer).length;
        // (Two whistles can fall in one rounded second, so a flagged call is only required to share its second with a fight.)
        if (flagged > 0) { answers++; expect(w.some((p) => p.kind === 'fight')).toBe(true); }
      }
    }
    expect(answers).toBeGreaterThan(0);
  });
});

describe('heat', () => {
  it('gives a game started hot more scrums and more fights than the same seeds at 0', () => {
    let s0 = 0, s1 = 0, f0 = 0, f1 = 0;
    for (let seed = 1; seed <= 6000; seed++) {
      const cold = simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' });
      const hot = simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular', heat: 0.5 });
      s0 += scrumsIn(cold); s1 += scrumsIn(hot); f0 += fightsIn(cold); f1 += fightsIn(hot);
    }
    expect(s1).toBeGreaterThan(s0 * 1.15);
    expect(f1).toBeGreaterThan(f0 * 1.15);
  });

  it('leaves a game with heat 0 as a game with no heat given', () => {
    expect(simulateQuick({ home: HOME, away: AWAY, seed: 5, kind: 'regular', heat: 0 })).toEqual(simulateQuick({ home: HOME, away: AWAY, seed: 5, kind: 'regular' }));
  });

  it('keeps TUNING.heat in order: it rises and cools, never past its maximum', () => {
    const H = TUNING.heat;
    expect(H.max).toBeGreaterThan(1);
    for (const k of ['rival', 'series', 'scrum', 'fight', 'major'] as const) expect(H[k]).toBeGreaterThan(0);
    expect(H.halfLife).toBeGreaterThan(0);
    expect(H.blowout).toBeGreaterThan(1);
  });
});

describe('the playoffs', () => {
  it('have fewer fights a game than the regular season over 5,000 seeds', () => {
    let reg = 0, po = 0;
    for (let seed = 1; seed <= 5000; seed++) {
      reg += fightsIn(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' }));
      po += fightsIn(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'playoff' }));
    }
    expect(po).toBeLessThan(reg * 0.6);
  });

  it('have more scrums a game than the regular season', () => {
    let reg = 0, po = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      reg += scrumsIn(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' }));
      po += scrumsIn(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'playoff' }));
    }
    expect(po).toBeGreaterThan(reg * 1.3);
  });
});

describe('a penalty shot', () => {
  /** Games with a penalty shot goal, found over seeds, each with the trace of who was on the ice. */
  const found: { r: SimResult; s: SimSetup }[] = [];
  let shots = 0, scored = 0;
  for (let seed = 1; seed <= 12000 && found.length < 12; seed++) {
    const s: SimSetup = { home: HOME, away: AWAY, seed, kind: seed % 5 === 0 ? 'playoff' : 'regular' };
    const r = simulateQuick(s);
    shots += r.penalties.filter((p) => p.kind === 'shot').length;
    const goals = r.goals.filter((g) => g.penaltyShot);
    scored += goals.length;
    if (goals.length > 0) found.push({ r, s });
  }

  it('is taken, and scores about as often as the shootout\'s shooters do', () => {
    expect(shots).toBeGreaterThan(20);
    expect(scored / shots).toBeGreaterThan(0.15);
    expect(scored / shots).toBeLessThan(0.6);
  });

  it('is a goal with no assists at even strength, in the score, the scorer\'s goals and shots and the goalie\'s goals against', () => {
    expect(found.length).toBeGreaterThan(0);
    for (const { r } of found) {
      const goal = r.goals.find((g) => g.penaltyShot)!;
      expect(goal.assists).toEqual([]);
      expect(goal.strength).toBe('even');
      expect(goal.penaltyShot).toBe(true);
      const side = goal.side, against = side === 'home' ? 'away' : 'home';
      expect(r.score[side]).toBeGreaterThanOrEqual(1);
      const sc = r.skaters.find((l) => l.id === goal.scorer)!;
      expect(sc.side).toBe(side);
      expect(sc.goals).toBeGreaterThanOrEqual(1);
      expect(sc.shots).toBeGreaterThanOrEqual(1);
      const gl = r.goalies.find((l) => l.side === against)!;
      expect(gl.goalsAgainst).toBeGreaterThanOrEqual(1);
      expect(gl.saves + gl.goalsAgainst).toBe(gl.shotsAgainst);
      expect(r.goals.length).toBe(r.score.home + r.score.away - (r.decidedIn === 'shootout' ? 1 : 0));
    }
  });

  it('changes nobody\'s plus-minus: the plus-minus of every man is what the other goals made', () => {
    expect(found.length).toBeGreaterThan(0);
    for (const { r, s } of found) {
      const pm = new Map<string, number>();
      const stretches: { home: string[]; away: string[]; goal: { side: string; strength: string } | null }[] = [];
      trace.hook = (x) => { stretches.push(x); };
      try { simulateQuick(s); } finally { trace.hook = null; }
      for (const l of r.skaters) pm.set(l.id, 0);
      for (const x of stretches) {
        if (x.goal === null || x.goal.strength === 'powerPlay') continue;
        const mine = x.goal.side === 'home' ? x.home : x.away, theirs = x.goal.side === 'home' ? x.away : x.home;
        for (const id of mine) pm.set(id, pm.get(id)! + 1);
        for (const id of theirs) pm.set(id, pm.get(id)! - 1);
      }
      for (const l of r.skaters) expect(l.plusMinus, `${l.id} plus/minus`).toBe(pm.get(l.id));
    }
  });
});

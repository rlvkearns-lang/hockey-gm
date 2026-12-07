import { describe, expect, it } from 'vitest';
import raw from '../../../data/nhl-penalties-2025-26.json';
import { CALL_SPLIT, MOMENTS, PENALTY_FACTS, PLAYOFF_FACTS, callLabel, type CallItem, type Moment } from '../src/penalty-data';

const file = raw as unknown as {
  games: number; penalties: number; pim: number; fights: { total: number };
};
const all: Moment[] = [...MOMENTS.call, ...MOMENTS.scrum, ...MOMENTS.fight];
const items = (m: Moment): CallItem[] => [...m.a, ...m.b];
const TYPES = ['MIN', 'BEN', 'MAJ', 'MIS', 'GAM', 'MAT', 'PS'];
const fighting = (c: CallItem) => c.key === 'fighting' && c.type === 'MAJ';

describe('the moment table', () => {
  it('holds every call of the file once', () => {
    expect(all.reduce((s, m) => s + m.n * items(m).length, 0)).toBe(file.penalties);
  });

  it('holds the fighting majors: twice the fights of the file', () => {
    const n = MOMENTS.fight.reduce((s, m) => s + m.n * items(m).filter(fighting).length, 0);
    expect(n).toBe(2 * file.fights.total);
    // And no fighting major is left in the other families.
    expect([...MOMENTS.call, ...MOMENTS.scrum].some((m) => items(m).some(fighting))).toBe(false);
  });

  it('sorts a moment by who was called: one side a call, fighting on both a fight, else a scrum', () => {
    for (const m of MOMENTS.call) expect(m.a.length > 0 && m.b.length === 0).toBe(true);
    for (const m of MOMENTS.scrum) expect(m.a.length > 0 && m.b.length > 0 && !(m.a.some(fighting) && m.b.some(fighting))).toBe(true);
    for (const m of MOMENTS.fight) expect(items(m).some(fighting)).toBe(true);
    // Every moment with fighting on both sides is a fight.
    for (const m of all) if (m.a.some(fighting) && m.b.some(fighting)) expect(MOMENTS.fight).toContain(m);
    for (const m of all) expect(m.family).toBe(MOMENTS.call.includes(m) ? 'call' : MOMENTS.scrum.includes(m) ? 'scrum' : 'fight');
  });

  it('splits each moment by period into its count', () => {
    for (const m of all) expect(m.byPeriod.reduce((s, x) => s + x, 0)).toBe(m.n);
  });

  it('gives each call one of the seven types and a label of its own', () => {
    for (const m of all) for (const c of items(m)) {
      expect(TYPES).toContain(c.type);
      expect(c.label).not.toBe(c.key);
      expect(c.label.length).toBeGreaterThan(0);
      expect(c.label).toBe(callLabel(c.key, c.type, c.minutes));
      expect(c.minutes).toBeGreaterThanOrEqual(0);
    }
  });

  it('marks the benches: too many men, a challenge and a coach', () => {
    const bench = new Set<string>();
    for (const m of all) for (const c of items(m)) if (c.bench) bench.add(`${c.key}|${c.type}`);
    expect(bench.has('too-many-men-on-the-ice|BEN')).toBe(true);
    expect(bench.has('tripping|MIN')).toBe(false);
    for (const m of all) for (const c of items(m)) if (c.type === 'BEN') expect(c.bench).toBe(true);
  });

  it('marks a fight as the answer to a hit exactly when a hit or a non-fighting major comes with it', () => {
    const HITS = ['boarding', 'charging', 'elbowing', 'kneeing', 'clipping', 'checking-from-behind', 'illegal-check-to-head'];
    let some = 0;
    for (const m of all) {
      const want = m.family === 'fight' && items(m).some((c) => HITS.includes(c.key) || (c.type === 'MAJ' && c.key !== 'fighting'));
      expect(m.answer).toBe(want);
      if (want) some++;
    }
    expect(some).toBeGreaterThan(0);
  });
});

describe('who commits a call', () => {
  it('shares each call between forwards, defencemen and goalies', () => {
    const keys = Object.keys(CALL_SPLIT);
    expect(keys.length).toBeGreaterThan(40);
    for (const k of keys) {
      const s = CALL_SPLIT[k]!;
      expect(s.F + s.D + s.G).toBeCloseTo(1, 9);
    }
    expect(CALL_SPLIT['interference-goalkeeper|MIN|2']!.F).toBeGreaterThan(0.9);
    expect(CALL_SPLIT['delaying-game-puck-over-glass|MIN|2']!.D).toBeGreaterThan(0.5);
  });

  it('has a split for every call a man commits', () => {
    for (const m of all) for (const c of items(m)) if (!c.bench) expect(CALL_SPLIT[`${c.key}|${c.type}|${c.minutes}`], c.key).toBeDefined();
  });
});

describe('the facts', () => {
  it('equal the design table', () => {
    const F = PENALTY_FACTS;
    expect(F.games).toBe(file.games);
    expect(F.penalties).toBe(file.penalties);
    expect(F.pim).toBe(file.pim);
    expect(F.callsPerTeamGame).toBeCloseTo(3.69, 2);
    expect(F.pimPerTeamGame).toBeCloseTo(8.98, 2);
    expect(F.minorMinutesPerTeamGame).toBeCloseTo(6.77, 1);
    expect(F.fights).toBeCloseTo(0.233, 3);
    expect(F.gamesWithFight).toBeCloseTo(19.5, 1);
    expect(F.gamesWithTwoFights).toBeCloseTo(3.2, 1);
    expect(F.fightsByPeriod.map((x) => Math.round(x))).toEqual([44, 32, 24]);
    expect(F.misconducts).toBeCloseTo(0.177, 3);
    expect(F.benchMinors).toBeCloseTo(0.203, 3);
    expect(F.doubleMinors).toBeCloseTo(0.085, 3);
    expect(F.otherMajorsPer100).toBeCloseTo(1.9, 1);
    expect(F.gameMisconductsPer100).toBeCloseTo(2.5, 1);
    expect(F.penaltyShotsPer100).toBeCloseTo(2.7, 1);
    expect(F.goalieCallsPer100).toBeCloseTo(6.8, 1);
    expect(F.callsByPeriod.slice(0, 3).map((x) => +x.toFixed(1))).toEqual([31.3, 36.5, 31.2]);
    expect(F.callsByPeriod[3]).toBeCloseTo(0.9, 1);
    expect(F.defenceShare).toBeCloseTo(38.5, 1);
    expect(F.mostFights).toBe(10);
    expect(F.playersWithFight).toBe(287);
    expect(F.playersWithFiveFights).toBe(36);
    expect(F.mostPim).toBe(152);
    expect(F.tenthPim).toBe(107);
  });

  it('gives the share of each call with 1.5% or more of all calls', () => {
    const S = PENALTY_FACTS.callShares;
    expect(S['tripping|MIN|2']).toBeCloseTo(17.6, 1);
    expect(S['roughing|MIN|2']).toBeCloseTo(12.7, 1);
    expect(S['fighting|MAJ|5']).toBeCloseTo(6.3, 1);
    expect(S['too-many-men-on-the-ice|BEN|2']).toBeCloseTo(1.8, 1);
    for (const v of Object.values(S)) expect(v).toBeGreaterThanOrEqual(1.5);
    expect(S['kneeing|MIN|2']).toBeUndefined();
  });

  it('count the playoffs: 82 games, 4 fights', () => {
    expect(PLAYOFF_FACTS.games).toBe(82);
    expect(PLAYOFF_FACTS.fights).toBe(4);
    expect(PLAYOFF_FACTS.scrums).toBeGreaterThan(0);
  });
});

describe('callLabel', () => {
  it('words a call as the NHL does', () => {
    expect(callLabel('fighting', 'MAJ', 5)).toBe('Fighting (major)');
    expect(callLabel('misconduct', 'MIS', 10)).toBe('Misconduct');
    expect(callLabel('too-many-men-on-the-ice', 'BEN', 2)).toBe('Too many men on the ice (bench)');
    expect(callLabel('high-sticking-double-minor', 'MIN', 4)).toBe('High-sticking (double minor)');
    expect(callLabel('game-misconduct', 'GAM', 10)).toBe('Game misconduct');
    expect(callLabel('tripping', 'MIN', 2)).toBe('Tripping');
  });
});

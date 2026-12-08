/**
 * Goalies in the draft go later than their talent, as in the NHL (2010 to 2025: about 0.7 a first round and none in half the drafts, almost never in
 * the top ten, about 2 in round 2 and 3 in round 3, about 21 a draft). The owner, 2026-12-08: "a bit too many goalies in the first round, try to match it to nhl".
 */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { draftSim, newLeague, openSummer, revealLottery, setDraftAuto, simUntil, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { estimatedCeil, goalieSqueeze, makeClass, publicScore } from '../src/prospects';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const D = TUNING.draft;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe('the goalie squeeze', () => {
  it('counts half of a goalie\'s score above 75 and all of it below', () => {
    expect(D.goalieTop).toEqual({ from: 75, keep: 0.5 });
    expect(goalieSqueeze(70)).toBe(70);
    expect(goalieSqueeze(75)).toBe(75);
    expect(goalieSqueeze(85)).toBe(80);
  });

  it('the public score of a goalie is his blend squeezed, then eased; a skater\'s is his blend', () => {
    const st = { seed: 5, season: '2027-28' } as never;
    const sk = makeClass(5, 2028, undefined, new Set()).find((p) => p.position !== 'G')!;
    const g = { ...sk, position: 'G' };
    const blend = 0.8 * estimatedCeil(sk, 'public', 5, '2027-28').value + 0.2 * sk.level;
    expect(publicScore(st, sk)).toBeCloseTo(blend, 9);
    expect(publicScore(st, g)).toBeCloseTo(goalieSqueeze(blend) - D.goalieEase, 9);
  });

  it('by public order, over 90 classes, the top of a class has about the NHL\'s goalies', () => {
    const classes: boolean[][] = [];
    for (let seed = 1; seed <= 30; seed++) for (const year of [2028, 2029, 2030]) {
      const st = { seed, season: `${year - 1}-${String(year).slice(2)}` } as never;
      classes.push(makeClass(seed, year, undefined, new Set()).map((p) => [publicScore(st, p), p.position === 'G'] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1]));
    }
    const top = (k: number) => mean(classes.map((c) => c.slice(0, k).filter(Boolean).length));
    expect(top(32)).toBeGreaterThanOrEqual(0.4); expect(top(32)).toBeLessThanOrEqual(1.0);
    expect(top(10)).toBeLessThanOrEqual(0.08);
    expect(top(64)).toBeGreaterThanOrEqual(2.2); expect(top(64)).toBeLessThanOrEqual(3.6);
    expect(top(96)).toBeGreaterThanOrEqual(4.2); expect(top(96)).toBeLessThanOrEqual(6.5);
    expect(classes.filter((c) => !c.slice(0, 32).some(Boolean)).length / classes.length).toBeGreaterThanOrEqual(1 / 3);
  });
});

describe('goalies in drafts run by the teams', () => {
  let open: LeagueState;
  beforeAll(() => {
    open = setDraftAuto(revealLottery(openSummer(simUntil(newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }), fakeSim(), 'end')), true), true);
  }, 120000);

  it('twenty drafts (one league\'s summer, twenty classes): few goalies early, no flood in round 3, about the NHL\'s number in all, at most two a team', () => {
    const year = open.draft!.year;
    const rows = Array.from({ length: 20 }, (_, i) => {
      const cls = makeClass(101 + i, year, file.shares, new Set());
      // The class's own seed also seeds every team's reading of it (the readings are drawn by seed and prospect id: one seed would give all twelve classes the same luck).
      const out = draftSim({ ...open, seed: 101 + i, prospects: [...(open.prospects ?? []).filter((p) => p.year !== year), ...cls] }, 'end');
      // Positions from the class itself: after the last pick the summer goes on, and a man who comes to the league is no longer among the prospects.
      const pos = new Map(cls.map((p) => [p.id, p.position]));
      return out.draft!.picks.map((pk) => ({ round: pk.round, overall: pk.overall, club: pk.club, g: pk.prospect !== null && pos.get(pk.prospect) === 'G' }));
    });
    const inR = (r: number) => mean(rows.map((p) => p.filter((x) => x.round === r && x.g).length));
    const t = {
      r1: inR(1), r2: inR(2), r3: inR(3), all: mean(rows.map((p) => p.filter((x) => x.g).length)),
      noneInR1: rows.filter((p) => !p.some((x) => x.round === 1 && x.g)).length,
      topFive: rows.filter((p) => p.some((x) => x.overall <= 5 && x.g)).length,
      mostByOneTeam: Math.max(...rows.map((p) => { const by = new Map<string, number>(); for (const x of p) if (x.g) by.set(x.club, (by.get(x.club) ?? 0) + 1); return Math.max(0, ...by.values()); })),
    };
    expect(t.r1).toBeGreaterThanOrEqual(0.3); expect(t.r1).toBeLessThanOrEqual(1.3);
    expect(t.r1 + t.r2).toBeGreaterThanOrEqual(1.5); expect(t.r1 + t.r2).toBeLessThanOrEqual(4.0);
    expect(t.r3).toBeLessThanOrEqual(5.5);
    expect(t.all).toBeGreaterThanOrEqual(16); expect(t.all).toBeLessThanOrEqual(26);
    expect(t.noneInR1).toBeGreaterThanOrEqual(6);
    expect(t.topFive).toBeLessThanOrEqual(1);
    expect(t.mostByOneTeam).toBeLessThanOrEqual(D.goalieMax);
  }, 120000);

  /** A class whose best hundred are all goalies: the cap is what stops a team from taking a third. */
  const goalieHeavy = (): LeagueState => {
    const year = open.draft!.year;
    const cls = makeClass(77, year, file.shares, new Set());
    const best = new Set([...cls].sort((a, b) => b.ceil + b.level - (a.ceil + a.level)).slice(0, 100).map((p) => p.id));
    return { ...open, prospects: [...(open.prospects ?? []).filter((p) => p.year !== year), ...cls.map((p) => (best.has(p.id) ? { ...p, position: 'G' as const } : p))] };
  };
  const mostGoalies = (st: LeagueState, before: LeagueState): number => {
    const pos = new Map((before.prospects ?? []).map((p) => [p.id, p.position]));
    const by = new Map<string, number>();
    for (const pk of st.draft!.picks) if (pk.prospect !== null && pos.get(pk.prospect) === 'G') by.set(pk.club, (by.get(pk.club) ?? 0) + 1);
    return Math.max(0, ...by.values());
  };

  it('no team takes a third goalie while skaters are left, even when the best hundred of a class are goalies; without the cap one does', () => {
    const st = goalieHeavy();
    expect(mostGoalies(draftSim(st, 'end'), st)).toBe(D.goalieMax);
    const was = D.goalieMax;
    try {
      (D as { goalieMax: number }).goalieMax = 99;
      expect(mostGoalies(draftSim(st, 'end'), st)).toBeGreaterThan(was);
    } finally { (D as { goalieMax: number }).goalieMax = was; }
  }, 120000);

  it('a draft stopped after every pick and read back from its save text makes the same picks as one run', () => {
    const st = goalieHeavy();
    const whole = draftSim(st, 'end').draft!.picks.map((pk) => pk.prospect);
    let part = st;
    for (let i = 0; i < 80; i++) part = draftSim(JSON.parse(JSON.stringify(part)) as LeagueState, 'next');
    expect(draftSim(part, 'end').draft!.picks.map((pk) => pk.prospect)).toEqual(whole);
  }, 120000);
});

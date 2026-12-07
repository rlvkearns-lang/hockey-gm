/**
 * Face validity of the league file (Task 4 fix round 1): small samples sit below the regulars, depth players in the
 * sixties, elite offensive defencemen at the top, the fastest skaters fast, a fan's scale for goalies, few Enforcers.
 * Read from the committed league.json (league.test.ts checks it is the build's output).
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LeagueFile, LeaguePlayer } from '../src/build';
import { loadSnapshot, type Snapshot } from '../src/load';
import { mapDiff, mapLevel } from '@hockey/sim';
import { TUNING } from '../src/tuning';

const DATA = resolve(__dirname, '../../../data/nhl/2026-12-05');
let league: LeagueFile;
let snap: Snapshot;
let all: LeaguePlayer[];
const isF = (p: LeaguePlayer) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const isD = (p: LeaguePlayer) => p.position === 'LD' || p.position === 'RD';
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const gp = (p: LeaguePlayer) => p.real?.gp ?? 0;

beforeAll(() => {
  snap = loadSnapshot(DATA);
  league = JSON.parse(readFileSync(join(__dirname, '..', 'league.json'), 'utf8')) as LeagueFile;
  all = league.clubs.flatMap((c) => c.players);
});

describe('small samples', () => {
  it('rate players with 1-9 games below the regulars (60+ games), by median overall', () => {
    const few = all.filter((p) => p.position !== 'G' && gp(p) >= 1 && gp(p) <= 9).map((p) => p.overall);
    const regulars = all.filter((p) => p.position !== 'G' && gp(p) >= 60).map((p) => p.overall);
    expect(few.length).toBeGreaterThanOrEqual(10);
    expect(median(few)).toBeLessThan(median(regulars));
  });

  it('do not rate a forward with no faceoff above the median regular centre in faceoffs', () => {
    const faceoffs = (id: number) => (snap.skaters.cur.get(id)?.faceoffs ?? 0) + (snap.skaters.prev.get(id)?.faceoffs ?? 0);
    const none = all.filter((p) => isF(p) && p.real !== null && faceoffs(p.nhlId) === 0);
    const centres = median(all.filter((p) => p.position === 'C' && gp(p) >= 60).map((p) => p.attrs.faceoffs));
    expect(none.length).toBeGreaterThan(0);
    for (const p of none) expect(p.attrs.faceoffs, p.name).toBeLessThanOrEqual(centres);
  });
});

describe('the overall', () => {
  it('rates every skater with 60+ games above the median player with no NHL game', () => {
    // No NHL game in any season of the snapshot: `real` (the two recent seasons) is null also for a man who played only
    // in the two seasons before them (Task 11), and he is rated from those.
    const noGame = (p: LeaguePlayer) => p.real === null && snap.older.skaters.every((m) => !m.has(p.nhlId)) && snap.older.goalies.every((m) => !m.has(p.nhlId));
    const rookies = median(all.filter(noGame).map((p) => p.overall));
    for (const p of all.filter((x) => x.position !== 'G' && gp(x) >= 60)) expect(p.overall, p.name).toBeGreaterThan(rookies);
  });

  it('puts depth forwards (60+ games, under 0.2 points a game) at a median between 58 and 68 (shown on the raised scale: mapLevel)', () => {
    const depth = all.filter((p) => isF(p) && gp(p) >= 60 && (p.real!.goals + p.real!.assists) / gp(p) < 0.2).map((p) => p.overall);
    expect(depth.length).toBeGreaterThanOrEqual(10);
    expect(median(depth)).toBeGreaterThanOrEqual(mapLevel(58));
    expect(median(depth)).toBeLessThanOrEqual(mapLevel(68));
  });

  it('has Quinn Hughes and Cale Makar among the top five defencemen', () => {
    const top = all.filter(isD).sort((a, b) => b.overall - a.overall).slice(0, 5).map((p) => p.name);
    expect(top).toContain('Quinn Hughes');
    expect(top).toContain('Cale Makar');
  });

  it("puts the best goalies' overalls in the best skaters' range (high 80s to mid 90s)", () => {
    const g = all.filter((p) => p.position === 'G').map((p) => p.overall).sort((a, b) => b - a);
    expect(g[0]!).toBeGreaterThanOrEqual(mapLevel(86));
    expect(g[0]!).toBeLessThanOrEqual(mapLevel(96));
  });
});

describe('skating and style', () => {
  it('has Connor McDavid and Nathan MacKinnon among the ten fastest skaters', () => {
    const fastest = all.filter((p) => p.position !== 'G').sort((a, b) => b.attrs.speed - a.attrs.speed || a.nhlId - b.nhlId).slice(0, 10).map((p) => p.name);
    expect(fastest).toContain('Connor McDavid');
    expect(fastest).toContain('Nathan MacKinnon');
  });

  it('labels a dozen or two forwards Enforcers, real fighters', () => {
    const fights = (id: number) => (snap.skaters.cur.get(id)?.majors ?? 0) + (snap.skaters.prev.get(id)?.majors ?? 0);
    const enforcers = all.filter((p) => p.style?.primary === 'Enforcer');
    expect(enforcers.length).toBeGreaterThanOrEqual(8);
    expect(enforcers.length).toBeLessThanOrEqual(30);
    for (const p of enforcers) expect(fights(p.nhlId), p.name).toBeGreaterThanOrEqual(3);
  });
});

/** Spearman rank correlation (average ranks for ties). */
function spearman(x: number[], y: number[]): number {
  const rank = (v: number[]) => {
    const idx = v.map((_, i) => i).sort((a, b) => v[a]! - v[b]!);
    const r = new Array<number>(v.length);
    for (let i = 0; i < idx.length; ) {
      let j = i;
      while (j + 1 < idx.length && v[idx[j + 1]!] === v[idx[i]!]) j++;
      for (let k = i; k <= j; k++) r[idx[k]!] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const rx = rank(x), ry = rank(y), n = x.length;
  const mx = rx.reduce((a, b) => a + b, 0) / n, my = ry.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (rx[i]! - mx) * (ry[i]! - my); sxx += (rx[i]! - mx) ** 2; syy += (ry[i]! - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}

describe('shooting ratings a fan can read', () => {
  const two = (id: number, f: (s: NonNullable<ReturnType<Snapshot['skaters']['cur']['get']>>) => number) => {
    const a = snap.skaters.cur.get(id), b = snap.skaters.prev.get(id);
    return (a ? f(a) : 0) + (b ? f(b) : 0);
  };
  it('ranks forwards (60+ games) by wristAccuracy with their goals a game (Spearman >= 0.5) and shooting % (>= 0.7)', () => {
    const f = all.filter((p) => isF(p) && gp(p) >= 60);
    const acc = f.map((p) => p.attrs.wristAccuracy);
    expect(spearman(acc, f.map((p) => p.real!.goals / p.real!.gp))).toBeGreaterThanOrEqual(0.5);
    expect(spearman(acc, f.map((p) => p.real!.goals / Math.max(1, p.real!.shots)))).toBeGreaterThanOrEqual(0.7);
  });

  it('rates no skater with fewer than 10 goals over the two seasons at wristAccuracy 95 or more', () => {
    for (const p of all.filter((x) => x.position !== 'G' && x.real !== null && x.real.goals < 10)) expect(p.attrs.wristAccuracy, p.name).toBeLessThan(mapLevel(95));
  });

  it('rates every forward with 35+ goals in a season at wristAccuracy 60 or more', () => {
    const big = all.filter((p) => isF(p) && ((snap.skaters.cur.get(p.nhlId)?.goals ?? 0) >= 35 || (snap.skaters.prev.get(p.nhlId)?.goals ?? 0) >= 35));
    expect(big.length).toBeGreaterThanOrEqual(10);
    for (const p of big) expect(p.attrs.wristAccuracy, p.name).toBeGreaterThanOrEqual(mapLevel(60));
  });

  it('puts no more than 10 skaters at wristAccuracy 99', () => {
    expect(all.filter((p) => p.position !== 'G' && p.attrs.wristAccuracy >= 99).length).toBeLessThanOrEqual(10);
  });

  it('does not rate a defenceman with under 10 goals in 100+ games at slapAccuracy 95+ unless his slapshot finishing is top-decile', () => {
    const d = all.filter((p) => isD(p) && gp(p) >= 100);
    const slap = (p: LeaguePlayer) => two(p.nhlId, (s) => s.goalsSlap) / Math.max(1, two(p.nhlId, (s) => s.shotsSlap));
    const sorted = d.map(slap).sort((a, b) => b - a);
    const topDecile = sorted[Math.floor(sorted.length / 10)]!;
    // Top-decile evidence only counts with at least the rank pool's floor of slap shots (3 goals on 9 shots is not evidence).
    const enough = (p: LeaguePlayer) => two(p.nhlId, (s) => s.shotsSlap) >= TUNING.accuracyPool.floor.slap;
    for (const p of d.filter((x) => x.real!.goals < 10 && !(slap(x) >= topDecile && enough(x)))) expect(p.attrs.slapAccuracy, p.name).toBeLessThan(mapLevel(95));
  });

  it('rates no skater with under 20 slap shots over the two seasons at slapAccuracy 90 or more', () => {
    for (const p of all.filter((x) => x.position !== 'G' && two(x.nhlId, (s) => s.shotsSlap) < 20)) expect(p.attrs.slapAccuracy, p.name).toBeLessThan(mapLevel(90));
  });

  it('rates no skater with under 60 wrist, snap and backhand shots over the two seasons at wristAccuracy 90 or more', () => {
    for (const p of all.filter((x) => x.position !== 'G' && two(x.nhlId, (s) => s.shotsWrist) < 60)) expect(p.attrs.wristAccuracy, p.name).toBeLessThan(mapLevel(90));
  });

  // One scale for all skaters (Task 6): a defenceman's finishing is read on the forwards' scale, the point's distance
  // carried by the sim, so a defenceman who scores little does not read as an elite shooter.
  it('rates no defenceman with under 12 goals a season (per 82 games, two seasons) at wristAccuracy 90 or more', () => {
    for (const p of all.filter((x) => isD(x) && x.real !== null && x.real.gp > 0 && (82 * x.real.goals) / x.real.gp < 12)) expect(p.attrs.wristAccuracy, p.name).toBeLessThan(mapLevel(90));
  });

  it('puts the median regular defenceman within 6 points of the median regular forward in wristAccuracy (one scale)', () => {
    const f = median(all.filter((p) => isF(p) && gp(p) >= 60).map((p) => p.attrs.wristAccuracy));
    const d = median(all.filter((p) => isD(p) && gp(p) >= 60).map((p) => p.attrs.wristAccuracy));
    expect(Math.abs(f - d)).toBeLessThanOrEqual(mapDiff(6));
  });

  it('caps shown accuracy at 99', () => {
    for (const p of all.filter((x) => x.position !== 'G')) {
      expect(p.attrs.wristAccuracy, p.name).toBeLessThanOrEqual(99);
      expect(p.attrs.slapAccuracy, p.name).toBeLessThanOrEqual(99);
    }
  });
});

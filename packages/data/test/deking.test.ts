/**
 * Deking, the 28th attribute: a real rating on every skater of the built league file, made from shootout use and success,
 * shots of the dekes' kinds (backhand, wraparound, between the legs, cradle), penalties drawn and the share of attempts
 * not blocked (skater-ratings.ts). The sim does not read it yet.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SKATER_ATTRS } from '@hockey/engine';
import { tuned } from '@hockey/sim';
import type { LeagueFile } from '../src/build';
import { loadSnapshot, type Snapshot } from '../src/load';
import { withOlder } from '../src/rates';
import { isRegular, shootoutScale } from '../src/skater-ratings';

const DATA = resolve(__dirname, '../../../data/nhl/2026-12-05');
let league: LeagueFile;
let snap: Snapshot;
const players = () => league.clubs.flatMap((c) => c.players);
const isForward = (p: { position: string }) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]!; };

const topTwenty = () => players().filter((p) => p.position !== 'G').sort((a, b) => b.attrs.deking - a.attrs.deking || a.nhlId - b.nhlId).slice(0, 20);
/** A man's career shootout shots, from the newest season file that has him (the report's career counts). */
const careerShots = (id: number): number | undefined =>
  [snap.skaters.cur.get(id), snap.skaters.prev.get(id), ...snap.older.skaters.map((m) => m.get(id))].find((s) => s?.shootout !== undefined)?.shootout?.shots;

beforeAll(() => {
  league = JSON.parse(readFileSync(resolve(__dirname, '../league.json'), 'utf8')) as LeagueFile;
  snap = loadSnapshot(DATA);
});

describe('deking in the league file', () => {
  it('is the last of the skater attributes', () => {
    expect(SKATER_ATTRS[SKATER_ATTRS.length - 1]).toBe('deking');
    expect(SKATER_ATTRS.length).toBe(28);
  });

  it('every skater has deking between 40 and 99 (a goalie\'s skater ratings are low by design: his are 37 to 40)', () => {
    for (const p of players().filter((q) => q.position !== 'G')) {
      expect(p.attrs.deking, p.name).toBeGreaterThanOrEqual(40);
      expect(p.attrs.deking, p.name).toBeLessThanOrEqual(99);
    }
  });

  it('the median among all skaters is 66 to 70 (tuned scale; one scale for forwards and defencemen) and the best skater 95 or more (shown)', () => {
    const regular = players().filter((p) => p.position !== 'G' && p.real !== null && p.real.gp > 0);
    const m = median(regular.map((p) => tuned(p.attrs.deking)));
    console.log('deking medians (tuned): all', m, 'forwards', median(regular.filter(isForward).map((p) => tuned(p.attrs.deking))), 'defencemen', median(regular.filter((p) => !isForward(p)).map((p) => tuned(p.attrs.deking))));
    expect(m).toBeGreaterThanOrEqual(66);
    expect(m).toBeLessThanOrEqual(70);
    expect(Math.max(...players().filter((p) => p.position !== 'G').map((p) => p.attrs.deking))).toBeGreaterThanOrEqual(95);
  });

  it('the active man with the most career shootout goals is in the top 20 by deking', () => {
    const rows = JSON.parse(readFileSync(resolve(DATA, 'skater-shootout.json'), 'utf8')) as { playerId: number; careerShootoutGoals: number }[];
    const ids = new Set(players().map((p) => p.nhlId));
    const best = rows.filter((r) => ids.has(r.playerId)).sort((a, b) => b.careerShootoutGoals - a.careerShootoutGoals || a.playerId - b.playerId)[0]!;
    expect(topTwenty().map((p) => p.nhlId)).toContain(best.playerId);
  });

  it('no defenceman with fewer than 10 career shootout shots is in the top 20 by deking', () => {
    for (const p of topTwenty().filter((q) => q.position === 'LD' || q.position === 'RD')) {
      expect(careerShots(p.nhlId) ?? 0, `${p.name} (${p.position})`).toBeGreaterThanOrEqual(10);
    }
  });

  it('a man with 0 career shootout shots and a man with exactly 1 are within 6 rating points on the shootout-rate part', () => {
    const skaters = snap.roster.filter((r) => r.positionCode !== 'G');
    const twoOf = (id: number) => withOlder({ cur: snap.skaters.cur.get(id), prev: snap.skaters.prev.get(id) }, snap.older.skaters.map((m) => m.get(id)));
    const groups = [skaters.filter((r) => r.positionCode !== 'D'), skaters.filter((r) => r.positionCode === 'D')].map((g) => {
      const two = g.map((r) => twoOf(r.id));
      return { ids: g.map((r) => r.id), two, regular: two.map(isRegular) };
    });
    const part = shootoutScale(groups, snap.shootoutRate);
    const rating = new Map<number, number>();
    groups.forEach((g, gi) => g.ids.forEach((id, i) => rating.set(id, part.rateRating[gi]![i]!)));
    const ids = skaters.map((r) => r.id);
    const none = ids.filter((id) => careerShots(id) === 0), one = ids.filter((id) => careerShots(id) === 1);
    expect(none.length).toBeGreaterThan(0);
    expect(one.length).toBeGreaterThan(0);
    for (const a of none) for (const b of one) expect(Math.abs(rating.get(a)! - rating.get(b)!), `${a} v ${b}`).toBeLessThanOrEqual(6);
  });

  it('goalies have a deking made like their other skater attributes, and their goalie ratings are those of the file before', () => {
    const goalies = players().filter((p) => p.position === 'G');
    expect(goalies.length).toBeGreaterThan(0);
    for (const g of goalies) {
      expect(g.attrs.deking).toBeGreaterThanOrEqual(1);
      expect(Math.abs(g.attrs.deking - g.attrs.puckHandling)).toBeLessThan(40);
    }
    // The goalie ratings of the file before this task (git show HEAD:packages/data/league.json), by id.
    const before = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/goalies-before-deking.json'), 'utf8')) as Record<string, unknown>;
    for (const g of goalies) expect(g.goalie, g.name).toEqual(before[g.id]);
  });
});

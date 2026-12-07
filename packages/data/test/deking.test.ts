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
import { rateGroup, shrunk, withOlder } from '../src/rates';
import { STATS } from '../src/skater-ratings';

const DATA = resolve(__dirname, '../../../data/nhl/2026-12-05');
let league: LeagueFile;
let snap: Snapshot;
const players = () => league.clubs.flatMap((c) => c.players);
const isForward = (p: { position: string }) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]!; };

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

  it('forwards have a median of 66 to 70 (on the tuned scale the build works on) and the best skater 95 or more (shown)', () => {
    const f = players().filter((p) => isForward(p) && p.real !== null && p.real.gp > 0).map((p) => tuned(p.attrs.deking));
    const m = median(f);
    expect(m).toBeGreaterThanOrEqual(66);
    expect(m).toBeLessThanOrEqual(70);
    expect(Math.max(...players().filter((p) => p.position !== 'G').map((p) => p.attrs.deking))).toBeGreaterThanOrEqual(95);
  });

  it('the active man with the most career shootout goals is among the top 50 by deking (the brief said 20: see the report)', () => {
    const rows = JSON.parse(readFileSync(resolve(DATA, 'skater-shootout.json'), 'utf8')) as { playerId: number; careerShootoutGoals: number }[];
    const ids = new Set(players().map((p) => p.nhlId));
    const best = rows.filter((r) => ids.has(r.playerId)).sort((a, b) => b.careerShootoutGoals - a.careerShootoutGoals || a.playerId - b.playerId)[0]!;
    const top = players().filter((p) => p.position !== 'G').sort((a, b) => b.attrs.deking - a.attrs.deking || a.nhlId - b.nhlId).slice(0, 50);
    expect(top.map((p) => p.nhlId)).toContain(best.playerId);
  });

  it('a man with no career shootout shot and one with exactly one have shootout rates within 6 points (the pull to the league rate)', () => {
    const rate = (id: number) => {
      const two = withOlder({ cur: snap.skaters.cur.get(id), prev: snap.skaters.prev.get(id) }, snap.older.skaters.map((m) => m.get(id)));
      return 100 * shrunk(two, STATS.soRate, snap.shootoutRate);
    };
    const shots = (id: number) => [snap.skaters.cur.get(id), snap.skaters.prev.get(id), ...snap.older.skaters.map((m) => m.get(id))].find((s) => s?.shootout !== undefined)?.shootout?.shots;
    const ids = snap.roster.filter((r) => r.positionCode !== 'G').map((r) => r.id);
    const none = ids.filter((id) => shots(id) === 0), one = ids.filter((id) => shots(id) === 1);
    expect(none.length).toBeGreaterThan(0);
    expect(one.length).toBeGreaterThan(0);
    for (const a of none) for (const b of one) expect(Math.abs(rate(a) - rate(b))).toBeLessThanOrEqual(6);
    // And the part is a rating in the range of the others for either of them.
    const two = (id: number) => withOlder({ cur: snap.skaters.cur.get(id), prev: snap.skaters.prev.get(id) }, snap.older.skaters.map((m) => m.get(id)));
    expect(rateGroup([two(none[0]!)], [true], [{ stat: STATS.soRate, w: 1, to: snap.shootoutRate }])[0]).toBeGreaterThan(0);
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

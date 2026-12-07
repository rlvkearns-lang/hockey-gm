/** The real records file (packages/data/records.json): built from data/nhl/2026-12-05/records. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildRecords, type RecordsFile, type RecordStat } from '../src/records';

const dataDir = resolve(__dirname, '../../../data/nhl/2026-12-05');
const rec: RecordsFile = JSON.parse(readFileSync(join(__dirname, '../records.json'), 'utf8'));
const STATS: RecordStat[] = ['goals', 'assists', 'points', 'pim', 'wins', 'shutouts'];
const KEYS = ['artRoss', 'richard', 'hart', 'lindsay', 'norris', 'vezina', 'calder', 'selke', 'byng', 'smythe', 'jennings'];

describe('records file', () => {
  it('equals a fresh build', () => {
    expect(buildRecords(dataDir)).toEqual(rec);
    expect(rec.through).toBe('2025-26');
  });

  it('holds the cups: Florida 2023, nobody in 2004, one a season, oldest first', () => {
    expect(rec.cups.find((c) => c.season === 2023)?.team).toBe('Florida Panthers');
    expect(rec.cups.some((c) => c.season === 2004)).toBe(false);
    expect(rec.cups.some((c) => c.season === 2025)).toBe(true);
    expect(rec.cups.some((c) => c.season > 2025)).toBe(false);
    for (let i = 1; i < rec.cups.length; i++) expect(rec.cups[i]!.season).toBeGreaterThan(rec.cups[i - 1]!.season);
  });

  it('has the most points in a season: Gretzky, 215, 1985, EDM', () => {
    expect(rec.season.points[0]).toEqual({ name: 'Wayne Gretzky', nhlId: 8447400, value: 215, season: 1985, team: 'EDM' });
  });

  it('has career goals of at least 894 at the top', () => {
    expect(rec.career.goals[0]!.value).toBeGreaterThanOrEqual(894);
    expect(rec.career.goals[0]!.season).toBeUndefined();
  });

  it("reads McDavid as the 2022 Hart winner with his id", () => {
    const w = rec.awards.hart!.filter((a) => a.season === 2022);
    expect(w).toEqual([{ season: 2022, name: 'Connor McDavid', nhlId: 8478402, team: 'Edmonton Oilers' }]);
  });

  it('keeps the eleven trophies (not defD), the Presidents\' Trophy, and no 2004 winner', () => {
    expect(Object.keys(rec.awards).sort()).toEqual([...KEYS].sort());
    for (const k of KEYS) expect(rec.awards[k]!.some((a) => a.season === 2004), k).toBe(false);
    expect(rec.presidents.some((p) => p.season === 2004)).toBe(false);
    expect(rec.presidents.find((p) => p.season === 2019)?.team).toBe('Boston Bruins');
  });

  it('is sorted: cups, presidents and awards oldest first; marks best first, 25 each', () => {
    for (let i = 1; i < rec.presidents.length; i++) expect(rec.presidents[i]!.season).toBeGreaterThan(rec.presidents[i - 1]!.season);
    for (const k of KEYS) {
      const a = rec.awards[k]!;
      for (let i = 1; i < a.length; i++) expect(a[i]!.season, k).toBeGreaterThanOrEqual(a[i - 1]!.season);
    }
    for (const part of [rec.season, rec.career]) {
      for (const s of STATS) {
        expect(part[s].length).toBe(25);
        for (let i = 1; i < 25; i++) expect(part[s][i]!.value, s).toBeLessThanOrEqual(part[s][i - 1]!.value);
      }
    }
  });

  it('has no null name, no missing team, no NaN, and every mark an id', () => {
    for (const k of KEYS) for (const a of rec.awards[k]!) {
      expect(a.name.length).toBeGreaterThan(0);
      expect(a.team.length).toBeGreaterThan(0);
      expect(a.season).toBeLessThanOrEqual(2025);
      expect(a.nhlId === null || Number.isInteger(a.nhlId)).toBe(true);
    }
    for (const c of [...rec.cups, ...rec.presidents]) { expect(c.team.length).toBeGreaterThan(0); expect(Number.isInteger(c.season)).toBe(true); }
    for (const part of [rec.season, rec.career]) for (const s of STATS) for (const m of part[s]) {
      expect(m.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(m.nhlId)).toBe(true);
      expect(Number.isFinite(m.value)).toBe(true);
      if (part === rec.season) { expect(m.season).toBeLessThanOrEqual(2025); expect(m.team!.length).toBeGreaterThan(0); }
    }
  });

  it('reads known goalie marks', () => {
    expect(rec.career.wins[0]).toMatchObject({ name: 'Martin Brodeur', value: 691 });
    expect(rec.season.wins[0]).toMatchObject({ name: 'Braden Holtby', value: 48 });
  });
});

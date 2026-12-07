/** The real prospects file (packages/data/prospects.json): built from data/nhl/2026-12-05/prospects, in step with the league file. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildProspects, type ProspectsFile } from '../src/prospects';
import type { LeagueFile } from '../src/build';

const dataDir = resolve(__dirname, '../../../data/nhl/2026-12-05');
const file: ProspectsFile = JSON.parse(readFileSync(join(__dirname, '../prospects.json'), 'utf8'));
const league: LeagueFile = JSON.parse(readFileSync(join(__dirname, '../league.json'), 'utf8'));
const leaguePlayers = league.clubs.flatMap((c) => c.players);
const clubIds = new Set(league.clubs.map((c) => c.id));

describe('prospects file', () => {
  it('equals a fresh build', () => {
    expect(buildProspects(dataDir, league)).toEqual(file);
    expect(file.through).toBe(2026);
  });

  it('holds nobody who is in the league file, and no man twice', () => {
    const ids = new Set(leaguePlayers.map((p) => p.nhlId));
    const seen = new Set<number>();
    for (const p of file.players) {
      expect(ids.has(p.nhlId)).toBe(false);
      expect(seen.has(p.nhlId)).toBe(false);
      seen.add(p.nhlId);
    }
  });

  it("names one of the league file's 32 ids for every club, never ARI", () => {
    expect(clubIds.size).toBe(32);
    for (const p of file.players) {
      expect(clubIds.has(p.club)).toBe(true);
      expect(p.club).not.toBe('ARI');
    }
  });

  it('knows whether the 2025 first pick is in the league file', () => {
    const schaefer = leaguePlayers.find((p) => p.name === 'Matthew Schaefer');
    const inFile = file.players.find((p) => p.name === 'Matthew Schaefer');
    // The league file holds him (he made the New York Islanders at 18), so the prospects file does not.
    expect(schaefer?.nhlId).toBeDefined();
    expect(inFile).toBeUndefined();
  });

  it('covers 2022 to 2026, each year in pick order, with whole rows', () => {
    expect([...new Set(file.players.map((p) => p.year))]).toEqual([2022, 2023, 2024, 2025, 2026]);
    for (let i = 1; i < file.players.length; i++) {
      const a = file.players[i - 1]!, b = file.players[i]!;
      expect(a.year < b.year || (a.year === b.year && a.pick < b.pick)).toBe(true);
    }
    for (const p of file.players) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.country.length).toBeGreaterThan(0);
      expect(p.league.length).toBeGreaterThan(0);
      expect(['C', 'LW', 'RW', 'LD', 'RD', 'G']).toContain(p.position);
      expect(['L', 'R']).toContain(p.shoots);
      expect(p.born).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.height).toBeGreaterThan(55);
      expect(p.weight).toBeGreaterThan(100);
      expect(p.round).toBeGreaterThanOrEqual(1);
      expect(p.pick).toBeGreaterThanOrEqual(1);
    }
  });

  it('sets a defenceman by his shot and a winger by his shot', () => {
    const d = file.players.filter((p) => p.position === 'LD' || p.position === 'RD');
    expect(d.length).toBeGreaterThan(100);
    for (const p of d) expect(p.position).toBe(p.shoots === 'L' ? 'LD' : 'RD');
  });

  it('measures four shares that each sum to 1, largest first, Other last', () => {
    for (const list of [file.shares.leagues, file.shares.countries, file.shares.positions, file.shares.ages]) {
      expect(list.length).toBeGreaterThan(2);
      expect(Math.abs(list.reduce((a, [, s]) => a + s, 0) - 1)).toBeLessThan(0.001);
      const body = list.filter(([k]) => k !== 'Other');
      for (let i = 1; i < body.length; i++) expect(body[i]![1]).toBeLessThanOrEqual(body[i - 1]![1]);
      for (const [k, s] of list) { expect(String(k).length).toBeGreaterThan(0); expect(s).toBeGreaterThan(0); }
    }
    expect(file.shares.positions.map(([k]) => k).sort()).toEqual(['C', 'G', 'LD', 'LW', 'RD', 'RW']);
    for (const [age] of file.shares.ages) expect(age).toBeGreaterThanOrEqual(17);
  });

  it('records the draft of every drafted league player', () => {
    const ids = new Set(leaguePlayers.map((p) => String(p.nhlId)));
    for (const [id, [year, round, pick, club]] of Object.entries(file.drafted)) {
      expect(ids.has(id)).toBe(true);
      expect(clubIds.has(club)).toBe(true);
      expect(year).toBeGreaterThanOrEqual(1995);
      expect(round).toBeGreaterThanOrEqual(1);
      expect(pick).toBeGreaterThanOrEqual(1);
    }
    expect(file.drafted['8478402']).toEqual([2015, 1, 1, 'EDM']);
    expect(file.drafted['8471675']).toEqual([2005, 1, 1, 'PIT']);
    expect(Object.keys(file.drafted).length).toBeLessThan(leaguePlayers.length);
  });

  it('leaves an undrafted league player without an entry', () => {
    const bob = leaguePlayers.find((p) => p.nhlId === 8475683);
    if (bob) expect(file.drafted['8475683']).toBeUndefined();
    else expect(Object.keys(file.drafted).length).toBeGreaterThan(300);
  });
});

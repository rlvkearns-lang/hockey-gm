/** The real careers file (packages/data/careers.json): built from data/nhl/2026-12-05/history, in step with the league file. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCareers, type CareersFile } from '../src/careers';
import type { LeagueFile } from '../src/build';

const dataDir = resolve(__dirname, '../../../data/nhl/2026-12-05');
const careers: CareersFile = JSON.parse(readFileSync(join(__dirname, '../careers.json'), 'utf8'));
const league: LeagueFile = JSON.parse(readFileSync(join(__dirname, '../league.json'), 'utf8'));
const players = league.clubs.flatMap((c) => c.players);
const byName = (n: string) => players.find((p) => p.name === n)!;

describe('careers file', () => {
  it('every traded regular season has a line a team: the teams are the season line\'s and the games, goals (wins) and assists (losses) add up', () => {
    const splits = careers.splits ?? {};
    let seasons = 0;
    for (const [id, book] of Object.entries(careers.players)) {
      for (const l of book.r.filter((x) => x[1].includes(','))) {
        const parts = (splits[id] ?? []).filter((x) => x[0] === l[0]);
        expect(parts.map((x) => x[1]).sort()).toEqual(l[1].split(',').sort());
        for (const k of [2, 3, 4]) expect(parts.reduce((a, x) => a + (x[k] as number), 0)).toBe(l[k]);
        seasons++;
      }
    }
    expect(seasons).toBe(323);
    for (const id of Object.keys(splits)) expect(careers.players[id]).toBeDefined();
  });

  it('equals a fresh build', () => {
    expect(buildCareers(dataDir)).toEqual(careers);
    expect(careers.through).toBe('2025-26');
  });

  it('holds only league players who have a line', () => {
    const ids = new Set(players.map((p) => p.id));
    for (const [id, book] of Object.entries(careers.players)) {
      expect(ids.has(id)).toBe(true);
      expect(book.r.length + book.p.length).toBeGreaterThan(0);
    }
  });

  it('has lines oldest first, no season twice, none after 2025, no NaN or null', () => {
    for (const book of Object.values(careers.players)) {
      for (const lines of [book.r, book.p]) {
        for (let i = 0; i < lines.length; i++) {
          const l = lines[i]!;
          expect(l[0]).toBeLessThanOrEqual(2025);
          if (i > 0) expect(l[0]).toBeGreaterThan(lines[i - 1]![0]);
          expect(typeof l[1]).toBe('string');
          for (let k = 0; k < l.length; k++) if (k !== 1) expect(Number.isFinite(l[k])).toBe(true);
          expect(l.every((v) => v !== null && !Number.isNaN(v))).toBe(true);
        }
      }
    }
  });

  it('agrees with the league file on 2025-26 games, goals and assists', () => {
    let checked = 0;
    for (const p of players) {
      if (p.position === 'G') continue;
      const rs = p.realSeasons?.find((s) => s.season === '2025-26');
      if (!rs) continue;
      const line = careers.players[p.id]?.r.find((l) => l[0] === 2025);
      expect(line, p.name).toBeDefined();
      expect([line![2], line![3], line![4]], p.name).toEqual([rs.gp, rs.goals, rs.assists]);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('reads Crosby and Ovechkin as the NHL does', () => {
    expect(careers.players[byName('Sidney Crosby').id]!.r[0]!.slice(0, 5)).toEqual([2005, 'PIT', 81, 39, 63]);
    expect(careers.players[byName('Alex Ovechkin').id]!.r[0]!.slice(0, 5)).toEqual([2005, 'WSH', 81, 52, 54]);
  });

  it('gives goalies ten-number lines and skaters nine', () => {
    let goalies = 0;
    for (const p of players) {
      const book = careers.players[p.id];
      if (!book) continue;
      for (const l of [...book.r, ...book.p]) expect(l.length, p.name).toBe(p.position === 'G' ? 10 : 9);
      if (p.position === 'G') goalies++;
    }
    expect(goalies).toBeGreaterThan(30);
  });

  it('shows a traded man with both teams in one row', () => {
    const traded = Object.values(careers.players).some((b) => b.r.some((l) => l[1].includes(',')));
    expect(traded).toBe(true);
  });
});

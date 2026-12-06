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
    const rookies = median(all.filter((p) => p.real === null).map((p) => p.overall));
    for (const p of all.filter((x) => x.position !== 'G' && gp(x) >= 60)) expect(p.overall, p.name).toBeGreaterThan(rookies);
  });

  it('puts depth forwards (60+ games, under 0.2 points a game) at a median between 58 and 68', () => {
    const depth = all.filter((p) => isF(p) && gp(p) >= 60 && (p.real!.goals + p.real!.assists) / gp(p) < 0.2).map((p) => p.overall);
    expect(depth.length).toBeGreaterThanOrEqual(10);
    expect(median(depth)).toBeGreaterThanOrEqual(58);
    expect(median(depth)).toBeLessThanOrEqual(68);
  });

  it('has Quinn Hughes and Cale Makar among the top five defencemen', () => {
    const top = all.filter(isD).sort((a, b) => b.overall - a.overall).slice(0, 5).map((p) => p.name);
    expect(top).toContain('Quinn Hughes');
    expect(top).toContain('Cale Makar');
  });

  it("puts the best goalies' overalls in the best skaters' range (high 80s to mid 90s)", () => {
    const g = all.filter((p) => p.position === 'G').map((p) => p.overall).sort((a, b) => b - a);
    expect(g[0]!).toBeGreaterThanOrEqual(86);
    expect(g[0]!).toBeLessThanOrEqual(96);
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

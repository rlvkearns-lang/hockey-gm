/** A prospect's games: his season line is the sum of generated games; last games, seen marks, extra stats. */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { newLeague, prospectMonth, type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import { extraStats, gameOf, lastGames, opponentsOf } from '../src/games';
import { closeSeason, finishSummer, openSummer, startNextSeason } from '../src/offseason';
import { LEAGUES, TEAMS, displayLeague, displayTeam } from '../src/places';
import { gauss, streamOf } from '../src/growth';
import { TUNING } from '../src/tuning';
import { monthGames } from '../src/games';
import { fakeSim, leagueFile } from './helpers';
import { firstYear } from '../src/labels';
import { draftSim } from '../src/draft';
import { simUntil } from '../src/index';

const file = prospectsJson as unknown as ProspectsFile;
let st0: LeagueState;
beforeAll(() => { st0 = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }); }, 60000);

const leagues = ['OHL', 'WHL', 'AHL', 'USHL', 'SHL', 'NCAA', 'J20 Nationell', 'MHL', 'USHS-MN', 'BCHL'];
/** 200 seeded prospects, skaters and goalies, across the leagues. */
function sample(n = 200): Prospect[] {
  const base = st0.prospects!;
  const skater = base.find((p) => p.position === 'C')!, goalie = base.find((p) => p.position === 'G')!;
  return Array.from({ length: n }, (_, i) => {
    const t = i % 5 === 0 ? goalie : skater;
    const pos: string = t.position === 'G' ? 'G' : (['C', 'LW', 'RW', 'LD', 'RD'] as const)[i % 5]!;
    return { ...t, id: `t${i}`, position: pos, level: 40 + (i * 7) % 50, league: leagues[i % leagues.length]!, club: 'TOR', born: '2008-03-01', team: 'Test', lines: [] };
  });
}
const withProspects = (list: Prospect[], extra: Partial<LeagueState> = {}): LeagueState => ({ ...st0, prospects: list, ...extra });
const months = (st: LeagueState, k: number): LeagueState => { let s = st; for (let i = 0; i < k; i++) s = { ...s, prospects: prospectMonth(s, TUNING.prospects.line.monthShare) }; return s; };
const Y = 2026, season = '2026-27';

describe('a season line is the sum of his games', () => {
  for (const k of [1, 4, 7]) {
    it(`after ${k} months`, () => {
      const s = months(withProspects(sample()), k);
      for (const p of s.prospects!) {
        const line = p.lines[p.lines.length - 1]!;
        const gp = line[2];
        const games = Array.from({ length: gp }, (_, i) => gameOf(p, s.seed, season, i));
        if (p.position === 'G') {
          const sa = games.reduce((t, g) => t + g.sa, 0), ga = games.reduce((t, g) => t + g.ga, 0);
          expect(line[3]).toBe(Math.round((1000 * (sa - ga)) / sa));
          expect(line[4]).toBe(0);
        } else {
          expect(line[3]).toBe(games.reduce((t, g) => t + g.g, 0));
          expect(line[4]).toBe(games.reduce((t, g) => t + g.a, 0));
        }
        expect(lastGames(s, p, 1000)).toHaveLength(gp);
      }
    });
  }
  it('keeps the stored line the same shape and size', () => {
    const s = months(withProspects(sample(20)), 3);
    for (const p of s.prospects!) { expect(p.lines).toHaveLength(1); expect(p.lines[0]).toHaveLength(5); expect(Object.keys(p).sort()).toEqual(Object.keys(sample(1)[0]!).sort()); }
  });
});

describe('a game', () => {
  it('shown once is the same game a month later; fixed by his id, the season and the index', () => {
    const s1 = months(withProspects(sample(40)), 2), s2 = months(s1, 1);
    for (let i = 0; i < 40; i++) {
      const a = lastGames(s1, s1.prospects![i]!, 1000), b = lastGames(s2, s2.prospects![i]!, 1000);
      expect(b.slice(b.length - a.length)).toEqual(a);
      expect(gameOf(s1.prospects![i]!, s1.seed, season, 3)).toEqual(gameOf(s2.prospects![i]!, s2.seed, season, 3));
      expect(gameOf(s1.prospects![i]!, s1.seed, season, 3).seen).toBe(false);
    }
  });
  it('is never before the season starts, nor in the off-season, and games run in date order', () => {
    const s = months(withProspects(sample(60)), 6);
    for (const p of s.prospects!) {
      const gs = lastGames(s, p, 1000).slice().reverse();
      for (const g of gs) { expect(g.date >= `${Y}-10-01`).toBe(true); expect(g.date <= `${Y + 1}-03-31`).toBe(true); expect(g.date >= s.start).toBe(true); }
      for (let i = 1; i < gs.length; i++) expect(gs[i]!.date >= gs[i - 1]!.date).toBe(true);
    }
  });
  it('is played against another team of his league, never his own', () => {
    const s = months(withProspects(sample(100)), 4);
    for (const p of s.prospects!) {
      const own = p.team;
      for (const g of lastGames(s, p, 1000)) { expect(g.opponent).not.toBe(own); expect(g.opponent.length).toBeGreaterThan(0); expect(opponentsOf(p.league).includes(g.opponent)).toBe(true); }
    }
  });
  it('has teams to play against in every league a prospect can be in', () => {
    const names = new Set<string>([...Object.values(LEAGUES).map((l) => l.name), ...Object.keys(TEAMS).map((k) => displayLeague(k))]);
    for (const l of names) expect(opponentsOf(l).length, l).toBeGreaterThanOrEqual(3);
    expect(opponentsOf('Not A League').length).toBeGreaterThanOrEqual(3);
    expect(displayTeam('X')).toBe('X');
  });
  it('gives a goalie 60:00 and a skater no saves, and the goalie\'s saves, shots and save percentage agree', () => {
    const s = months(withProspects(sample(100)), 6);
    for (const p of s.prospects!) for (const g of lastGames(s, p, 1000)) {
      if (p.position === 'G') {
        expect(g.toi).toBe('60:00'); expect([g.g, g.a, g.s]).toEqual([0, 0, 0]);
        expect(g.sa).toBeGreaterThan(0); expect(g.ga).toBeGreaterThanOrEqual(0); expect(g.ga).toBeLessThanOrEqual(g.sa);
      } else {
        expect([g.sa, g.ga]).toEqual([0, 0]); expect(g.s).toBeGreaterThanOrEqual(g.g); expect(g.toi).toMatch(/^\d{1,2}:\d\d$/);
      }
    }
    // the line's save percentage is his saves over his shots, to three places
    for (const p of s.prospects!.filter((q) => q.position === 'G')) {
      const gs = lastGames(s, p, 1000), sa = gs.reduce((t, g) => t + g.sa, 0), ga = gs.reduce((t, g) => t + g.ga, 0);
      expect(p.lines[0]![3] / 1000).toBeCloseTo((sa - ga) / sa, 3);
    }
  });
});

describe('last games', () => {
  it('is newest first, at most n, and empty for a prospect with no games', () => {
    const s = months(withProspects(sample(30)), 3);
    for (const p of s.prospects!) {
      const gp = p.lines[0]![2], all = lastGames(s, p, 1000), seven = lastGames(s, p);
      expect(seven).toHaveLength(Math.min(7, gp));
      expect(seven).toEqual(all.slice(0, seven.length));
      expect(all.map((g) => g.date)).toEqual(all.map((g) => g.date).slice().sort().reverse());
    }
    expect(lastGames(withProspects(sample(3)), sample(3)[0]!)).toEqual([]);
  });
  it('marks, in each month played, the smaller of that month\'s viewings and games; none without seenIn', () => {
    const s = months(withProspects(sample(60)), 4);
    const none = s.prospects!.map((p) => lastGames(s, p, 1000).filter((g) => g.seen).length);
    expect(none.every((n) => n === 0)).toBe(true);
    const seenIn: Record<string, number[]> = {};
    s.prospects!.forEach((p, i) => { seenIn[p.id] = i % 3 === 0 ? [2, 1, 0, 3] : i % 3 === 1 ? [0, 0] : [500, 1, 1, 1, 9, 9]; });
    const v = { ...s, seenIn, viewings: { t1: [999] } };
    for (const p of v.prospects!) {
      const gs = lastGames(v, p, 1000), size = monthGames(p), gp = p.lines[0]![2];
      let want = 0;
      for (let m = 0; m < 6; m++) want += Math.min(seenIn[p.id]![m] ?? 0, Math.max(0, Math.min(gp, (m + 1) * size) - m * size));
      expect(gs.filter((g) => g.seen).length).toBe(want);
    }
  });
  it('keeps a played month\'s marks after later months are played and after later months get viewings', () => {
    const base = months(withProspects(sample(40)), 2);
    const seenIn: Record<string, number[]> = {};
    base.prospects!.forEach((p, i) => { seenIn[p.id] = [1 + (i % 3), 2]; });
    const s2 = { ...base, seenIn };
    const marks = (s: LeagueState, p: Prospect): boolean[] => lastGames(s, p, 1000).reverse().map((g) => g.seen);
    const later = months({ ...s2, seenIn: Object.fromEntries(Object.entries(seenIn).map(([k, v]) => [k, [...v, 3, 2, 1, 1]])) }, 3);
    for (const p of s2.prospects!) {
      const a = marks(s2, p), b = marks(later, later.prospects!.find((q) => q.id === p.id)!);
      expect(b.slice(0, a.length)).toEqual(a);
      expect(marks({ ...s2, seenIn: { ...seenIn, [p.id]: [...seenIn[p.id]!, 5, 5] } }, p)).toEqual(a);
    }
  });
  it('is the same for the same state, and changes nothing', () => {
    const s = months(withProspects(sample(30), { viewings: { t3: [4] } }), 4);
    const before = JSON.stringify(s);
    const a = s.prospects!.map((p) => [lastGames(s, p), extraStats(s, p)]);
    const b = s.prospects!.map((p) => [lastGames(s, p), extraStats(s, p)]);
    expect(a).toEqual(b);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('extra stats', () => {
  it('shots and penalty minutes never fall from one month to the next, and are zero before a game', () => {
    let s = withProspects(sample(60));
    let prev = s.prospects!.map((p) => extraStats(s, p)!);
    expect(prev.every((e) => e !== null && e.s === 0 && e.pim === 0 && e.plusMinus === 0)).toBe(true);
    for (let m = 0; m < 6; m++) {
      s = months(s, 1);
      const cur = s.prospects!.map((p) => extraStats(s, p)!);
      cur.forEach((e, i) => { expect(e.s).toBeGreaterThanOrEqual(prev[i]!.s); expect(e.pim).toBeGreaterThanOrEqual(prev[i]!.pim); });
      prev = cur;
    }
    expect(prev.some((e) => e.s > 20)).toBe(true);
    expect(prev.some((e) => e.pim > 0)).toBe(true);
  });
});

describe('rates stay what they were', () => {
  it('mean points a game by league grade is within 5% of the month step before this task', () => {
    const L = TUNING.prospects.line, SD = 0.3;
    const grades: [string, 'A' | 'B' | 'C' | 'D'][] = [['AHL', 'A'], ['OHL', 'B'], ['MHL', 'C'], ['USHS-MN', 'D']];
    for (const [league, grade] of grades) {
      const list: Prospect[] = Array.from({ length: 2000 }, (_, i) => ({ ...st0.prospects!.find((p) => p.position === 'C')!, id: `r${i}`, level: 60, league, club: 'TOR', born: '2008-03-01', lines: [] }));
      const s = months(withProspects(list), 6);
      let pts = 0, gp = 0;
      for (const p of s.prospects!) { pts += p.lines[0]![3] + p.lines[0]![4]; gp += p.lines[0]![2]; }
      // The old month step: add games, points round(add x per x (1 + sd x z)) from stream `prospect:line:{Y}:{gp}`.
      let opts = 0, ogp = 0;
      for (const p of list) {
        const full = L.games[grade], add = Math.max(1, Math.round(full * L.monthShare));
        for (let m = 0; m < 6; m++) {
          const r = streamOf(st0.seed, p.id, `old:${m}`);
          const per = L.ppg[grade] * Math.exp(L.slope * (p.level - 60));
          opts += Math.max(0, Math.round(add * per * (1 + SD * gauss(r)))); ogp += add;
        }
      }
      const now = pts / gp, old = opts / ogp;
      expect(Math.abs(now / old - 1), `${league} ${now.toFixed(3)} v ${old.toFixed(3)}`).toBeLessThan(0.05);
      expect(gp / list.length).toBe(6 * Math.max(1, Math.round(L.games[grade] * L.monthShare)));
    }
  });
  it('gives a goalie the same save percentage level as before', () => {
    const L = TUNING.prospects.line;
    const list: Prospect[] = Array.from({ length: 600 }, (_, i) => ({ ...st0.prospects!.find((p) => p.position === 'G')!, id: `g${i}`, level: 60, league: 'OHL', club: 'TOR', born: '2008-03-01', lines: [] }));
    const s = months(withProspects(list), 6);
    const mean = s.prospects!.reduce((t, p) => t + p.lines[0]![3], 0) / list.length;
    expect(Math.abs(mean - (L.sv.at60 + L.sv.B))).toBeLessThan(3);
  });
});

describe('games already generated do not change', () => {
  it('gameOf over a few hundred seeded prospects, two seasons and every index hashes to the recorded value', () => {
    const list = [...st0.prospects!.slice(0, 150), ...sample(150)];
    const h = createHash('sha1');
    for (const p of list) for (const s of ['2026-27', '2027-28']) for (let i = 0; i < 75; i++) h.update(JSON.stringify(gameOf(p, st0.seed, s, i)));
    expect(h.digest('hex')).toBe('e6c6602fa34559de2377a26849c80de9f6b18eed');
  });
});

describe('after the summer step', () => {
  it('shows the stored line through the close and the draft, nothing after the summer, and games again a month into the next season', () => {
    let st = simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }), fakeSim(), 'end');
    const played = (s: LeagueState): Prospect[] => s.prospects!.filter((p) => p.lines.some((l) => l[0] === firstYear(s.season) && l[2] > 0));
    const agree = (s: LeagueState): number => {
      const list = played(s);
      for (const p of list) { expect(lastGames(s, p, 1000)).toHaveLength(p.lines[p.lines.length - 1]![2]); expect(extraStats(s, p)).not.toBeNull(); }
      return list.length;
    };
    const empty = (s: LeagueState, list: Prospect[]): void => { for (const p of list) { expect(lastGames(s, p, 1000)).toEqual([]); expect(extraStats(s, p)).toBeNull(); } };
    expect(agree(st)).toBeGreaterThan(100);
    const open = openSummer(st);
    expect(open.draft?.done).toBe(false);
    expect(agree(open)).toBeGreaterThan(100);
    const beforeSummer = played(open).slice(0, 60).map((p) => lastGames(open, p, 1000));
    const closed = closeSeason(st);
    expect(closed.draft?.done).toBe(true);
    empty(closed, played(open).slice(0, 60));
    expect(beforeSummer.every((g) => g.length > 0)).toBe(true);
    const next = startNextSeason(closed);
    for (const p of next.prospects!.slice(0, 80)) { expect(lastGames(next, p)).toEqual([]); expect(extraStats(next, p)).toEqual({ s: 0, plusMinus: 0, pim: 0 }); }
    const month = { ...next, prospects: prospectMonth(next, TUNING.prospects.line.monthShare) };
    expect(agree(month)).toBeGreaterThan(100);
  });
  it('is also empty after finishSummer on a state whose draft was made by hand', () => {
    const open = openSummer(simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }), fakeSim(), 'end'));
    const done = finishSummer(draftSim(open, 'end'));
    for (const p of done.prospects!.slice(0, 50)) { expect(lastGames(done, p)).toEqual([]); expect(extraStats(done, p)).toBeNull(); }
  });
});

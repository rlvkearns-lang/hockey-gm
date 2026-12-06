/**
 * The season with a fake simulator (fast): standings, saves, chunking, the playoffs, simming to the end from anywhere
 * (Review Focus 4), any club count.
 */
import { describe, expect, it } from 'vitest';
import { goalieTotals, loadFromJson, newLeague, nextGameDay, saveToJson, simDay, simUntil, skaterTotals, standings, type LeagueFile, type LeagueState } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();

/** A small league file without a schedule: `n` clubs from the real file's rosters, in the given structure. */
function smallFile(n: number, structure: (i: number) => { conference: string; division: string }): LeagueFile {
  const real = leagueFile();
  const clubs = Array.from({ length: n }, (_, i) => {
    const base = real.clubs[i % real.clubs.length]!;
    const id = `K${String(i).padStart(2, '0')}`;
    return { ...base, id, name: `Club ${i}`, ...structure(i), players: base.players.map((p) => ({ ...p, id: `${id}-${p.id}` })) };
  });
  return { ...real, clubs, schedule: null };
}

/** Each scheduled game has exactly one result and each result a scheduled game. */
function expectEveryGameOnce(st: LeagueState) {
  const ids = st.schedule.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(Object.keys(st.results).sort()).toEqual([...ids].sort());
}

describe('the season (fake simulator)', () => {
  it('standings: points equal 2W + OTL, games add up, places in NHL format', () => {
    const st = simUntil(newLeague(leagueFile(), 'TOR', 7), sim, 'seasonEnd');
    const rows = standings(st);
    expect(rows.length).toBe(32);
    let w = 0, losses = 0;
    for (const r of rows) {
      expect(r.pts).toBe(2 * r.w + r.otl);
      expect(r.gp).toBe(84);
      expect(r.w + r.l + r.otl).toBe(r.gp);
      expect(r.rw).toBeLessThanOrEqual(r.row);
      expect(r.row).toBeLessThanOrEqual(r.w);
      w += r.w; losses += r.l + r.otl;
    }
    expect(w).toBe(1344);
    expect(losses).toBe(1344);
    expect(rows.filter((r) => r.place === 'division').length).toBe(12);
    expect(rows.filter((r) => r.place === 'wildcard').length).toBe(4);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.pts).toBeGreaterThanOrEqual(rows[i]!.pts);
    expect(st.phase).toBe('playoffs');
    expect(st.playoffs!.series.length).toBe(8);
    const q = new Set(rows.filter((r) => r.place !== null).map((r) => r.club));
    expect(new Set(st.playoffs!.series.flatMap((s) => [s.high, s.low]))).toEqual(q);
  });

  it('applies the tie-breakers in order: fewer games, regulation wins, ROW, wins, head-to-head, goal difference, goals for', () => {
    const st = newLeague(leagueFile(), 'TOR', 1);
    const set = (id: string, r: Partial<LeagueState['records'][string]>) => Object.assign(st.records[id]!, r);
    const base = { gp: 10, w: 5, l: 5, otl: 0, rw: 5, row: 5, gf: 30, ga: 30 };
    for (const c of st.clubs) set(c.id, { ...base, w: 0, l: 10, rw: 0, row: 0 });
    set('BOS', { ...base, gp: 9, l: 4 });                          // fewer games
    set('BUF', { ...base });                                        // more regulation wins than DET
    set('DET', { ...base, rw: 4 });                                 // more ROW than FLA
    set('FLA', { ...base, rw: 4, row: 4 });                         // more wins than MTL (same points: an OTL)
    set('MTL', { ...base, w: 4, l: 4, otl: 2, rw: 4, row: 4 });     // both ten points; w 4 v 5
    const order = standings(st).map((r) => r.club);
    expect(order.slice(0, 5)).toEqual(['BOS', 'BUF', 'DET', 'FLA', 'MTL']);
    // Equal on all of those: goal difference, then goals for.
    set('OTT', { ...base, w: 3, l: 7, rw: 3, row: 3, gf: 20, ga: 25 });
    set('TBL', { ...base, w: 3, l: 7, rw: 3, row: 3, gf: 21, ga: 26 });
    set('TOR', { ...base, w: 3, l: 7, rw: 3, row: 3, gf: 22, ga: 28 });
    const o2 = standings(st).map((r) => r.club);
    expect(o2.slice(5, 8)).toEqual(['TBL', 'OTT', 'TOR']);
    // Head-to-head before goal difference: TOR beat OTT in a played meeting.
    const meet = st.schedule.find((s) => s.home === 'TOR' && s.away === 'OTT')!;
    st.results[meet.id] = { id: meet.id, result: { winner: 'home', decidedIn: 'regulation', score: { home: 3, away: 1 } } } as never;
    const o3 = standings(st).map((r) => r.club);
    expect(o3.indexOf('TOR')).toBeLessThan(o3.indexOf('OTT'));
  });

  it('save, load and continue gives exactly the straight-through state (Review Focus 3)', () => {
    const start = newLeague(leagueFile(), 'MTL', 11);
    const straight = simUntil(start, sim, 'end');
    for (const cut of [1, 40, 120]) {
      let st = start;
      for (let i = 0; i < cut; i++) st = simDay(st, sim);
      const loaded = loadFromJson(saveToJson(st));
      expect(loaded).toEqual(st);
      const finished = simUntil(loaded, sim, 'end');
      expect(saveToJson(finished)).toBe(saveToJson(straight));
    }
    // Mid-playoffs too.
    const mid = simUntil(simUntil(start, sim, 'seasonEnd'), sim, 'week');
    expect(mid.phase).toBe('playoffs');
    expect(saveToJson(simUntil(loadFromJson(saveToJson(mid)), sim, 'end'))).toBe(saveToJson(straight));
  });

  it('simUntil in chunks of days equals one seasonEnd call, and does not change its input', () => {
    const start = newLeague(leagueFile(), 'TOR', 3);
    const before = saveToJson(start);
    const once = simUntil(start, sim, 'seasonEnd');
    expect(saveToJson(start)).toBe(before);
    let st = start;
    let n = 0;
    while (st.phase === 'regular') { st = simUntil(st, sim, 'day'); n++; }
    expect(saveToJson(st)).toBe(saveToJson(once));
    expect(n).toBe(new Set(start.schedule.map((s) => s.day)).size);
    let wk = start;
    while (wk.phase === 'regular') wk = simUntil(wk, sim, 'week');
    expect(saveToJson(wk)).toBe(saveToJson(once));
  });

  it('reports progress after each day: done counts the games played, total never below done', () => {
    const start = newLeague(leagueFile(), 'TOR', 8);
    const seen: [number, number][] = [];
    const st = simUntil(start, sim, 'end', (d, t) => seen.push([d, t]));
    expect(seen.length).toBe(new Set(st.schedule.map((s) => s.day)).size);
    for (let i = 0; i < seen.length; i++) {
      expect(seen[i]![1]).toBeGreaterThanOrEqual(seen[i]![0]);
      if (i > 0) expect(seen[i]![0]).toBeGreaterThan(seen[i - 1]![0]);
    }
    expect(seen[seen.length - 1]).toEqual([st.schedule.length, st.schedule.length]);
  });

  it('a goalie who lost a 0-0 shootout game gets no "shuts out" news; the stat stays', () => {
    const base = fakeSim();
    const scoreless: typeof base = (setup) => {
      const r = structuredClone(base(setup));
      r.score = { home: 0, away: 0 }; r.winner = 'home'; r.decidedIn = 'shootout'; r.periods = 4; r.goals = [];
      for (const g of r.goalies) { g.shotsAgainst = 28; g.saves = 28; g.goalsAgainst = 0; g.shutout = true; g.decision = g.side === 'home' ? 'W' : 'OTL'; }
      return r;
    };
    const st = simUntil(newLeague(leagueFile(), 'TOR', 8), scoreless, 'day');
    const items = st.news.filter((n) => n.kind === 'shutout');
    expect(items.length).toBeGreaterThan(0);
    const lost = items.filter((n) => /shootout loss/.test(n.text));
    expect(lost.length).toBeGreaterThan(0);
    for (const n of lost) { expect(n.text).toMatch(/ stopped all 28 shots in a shootout loss/); expect(n.text).not.toMatch(/shuts out/); }
    for (const n of items.filter((x) => !/shootout loss/.test(x.text))) expect(n.text).toMatch(/shuts out/);
    expect(goalieTotals(st).reduce((a, g) => a + g.shutouts, 0)).toBe(2 * Object.keys(st.results).length);
  });

  it('short stops report a total of the games they will play, so the bar fills', () => {
    const start = newLeague(leagueFile(), 'TOR', 8);
    for (const stop of ['day', 'week', 'nextUserGame'] as const) {
      const seen: [number, number][] = [];
      const st = simUntil(start, sim, stop, (d, t) => seen.push([d, t]));
      const played = Object.keys(st.results).length;
      expect(seen.length, stop).toBeGreaterThan(0);
      for (const [, t] of seen) expect(t, stop).toBe(played);
      expect(seen[seen.length - 1], stop).toEqual([played, played]);
    }
  });

  it('nextUserGame stops right after the user club plays; roundEnd at the end of a round', () => {
    let st = newLeague(leagueFile(), 'TOR', 5);
    for (let k = 0; k < 5; k++) {
      const mine = st.schedule.filter((s) => s.home === 'TOR' || s.away === 'TOR');
      const before = mine.filter((s) => st.results[s.id] !== undefined).length;
      st = simUntil(st, sim, 'nextUserGame');
      const now = mine.filter((s) => st.results[s.id] !== undefined);
      expect(now.length).toBe(before + 1);
      expect(Math.max(...Object.keys(st.results).map((id) => st.schedule.find((s) => s.id === id)!.day))).toBe(now[now.length - 1]!.day);
    }
    st = simUntil(st, sim, 'roundEnd');
    expect(st.phase).toBe('playoffs');
    st = simUntil(st, sim, 'roundEnd');
    expect(st.playoffs!.round).toBe(2);
    expect(st.playoffs!.series.filter((s) => s.round === 1).every((s) => s.winner !== null)).toBe(true);
    expect(st.playoffs!.series.filter((s) => s.round === 2).every((s) => s.winsHigh + s.winsLow === 0)).toBe(true);
  });

  it('simming to the end from anywhere never double-plays or skips a game and stops cleanly (Review Focus 4)', () => {
    const start = newLeague(leagueFile(), 'EDM', 9);
    const calls: { seed: number; home: string; away: string; kind: string }[] = [];
    const counting = fakeSim(calls);
    const points: LeagueState[] = [start, simDay(start, sim), simUntil(start, sim, 'seasonEnd')];
    const p1 = points[2]!;
    points.push(simDay(p1, sim), simDay(simDay(simDay(p1, sim), sim), sim));
    for (const from of points) {
      calls.length = 0;
      const done = simUntil(from, counting, 'end');
      expect(done.phase).toBe('done');
      expect(done.playoffs!.champion).not.toBeNull();
      expectEveryGameOnce(done);
      expect(calls.length).toBe(done.schedule.length - Object.keys(from.results).length);
      expect(new Set(calls.map((c) => c.seed)).size).toBe(calls.length);
      // After the final: nothing to do, the same state back, no game played.
      calls.length = 0;
      expect(simUntil(done, counting, 'end')).toBe(done);
      expect(simDay(done, counting)).toBe(done);
      for (const stop of ['day', 'week', 'nextUserGame', 'seasonEnd', 'roundEnd'] as const) expect(simUntil(done, counting, stop)).toBe(done);
      expect(calls.length).toBe(0);
      expect(nextGameDay(done)).toBeNull();
    }
  });

  it('plays a proper bracket: best of seven, 2-2-1-1-1, one champion, playoff kind, OT losses as losses', () => {
    const calls: { seed: number; home: string; away: string; kind: string }[] = [];
    const st = simUntil(newLeague(leagueFile(), 'TOR', 21), fakeSim(calls), 'end');
    const p = st.playoffs!;
    expect(p.series.length).toBe(15);
    for (const s of p.series) {
      expect(Math.max(s.winsHigh, s.winsLow)).toBe(4);
      expect(Math.min(s.winsHigh, s.winsLow)).toBeLessThan(4);
      expect(s.games.length).toBe(s.winsHigh + s.winsLow);
      s.games.forEach((id, i) => {
        const slot = st.schedule.find((x) => x.id === id)!;
        expect(slot.home).toBe([0, 1, 4, 6].includes(i) ? s.high : s.low);
        expect(slot.round).toBe(s.round);
      });
    }
    const final = p.series.find((s) => s.round === 4)!;
    expect(p.champion).toBe(final.winner);
    expect(final.conference).toBeNull();
    expect(calls.filter((c) => c.kind === 'playoff').length).toBe(p.series.reduce((n, s) => n + s.games.length, 0));
    // Round 2 pits the winners of the same division bracket.
    for (const s of p.series.filter((x) => x.round === 2)) expect(new Set([s.high, s.low].map((id) => st.clubs.find((c) => c.id === id)!.conference)).size).toBe(1);
    for (const g of goalieTotals(st, { playoffs: true })) expect(g.otl).toBe(0);
    expect(st.news.some((n) => n.kind === 'champion')).toBe(true);
    expect(st.news.length).toBeLessThanOrEqual(200);
  });

  it('keeps full box scores for the user club and the last 7 days only', () => {
    const st = simUntil(newLeague(leagueFile(), 'TOR', 4), sim, 'seasonEnd');
    const last = st.day - 1;
    for (const s of st.schedule) {
      const g = st.results[s.id];
      if (g === undefined) continue;
      const full = s.home === 'TOR' || s.away === 'TOR' || s.day > last - 7;
      expect(g.trimmed === true, s.id).toBe(!full);
      if (g.trimmed) { expect(Object.keys(g.result).sort()).toEqual(['decidedIn', 'goals', 'periods', 'score', 'seed', 'stars', 'winner']); expect(g.result.goals.length).toBe(g.result.score.home + g.result.score.away); expect(g.result.stars.length).toBe(3); }
    }
  });

  it('keeps season totals as running sums that match the box scores', () => {
    const st = simUntil(newLeague(leagueFile(), 'TOR', 4), sim, 'week');
    const sk = skaterTotals(st);
    const goals = Object.values(st.results).reduce((n, g) => n + g.result.score.home + g.result.score.away, 0);
    expect(sk.reduce((n, s) => n + s.g, 0)).toBe(goals);
    expect(skaterTotals(st, { club: 'TOR' }).every((s) => s.club === 'TOR')).toBe(true);
    const gt = goalieTotals(st);
    expect(gt.reduce((n, g) => n + g.w, 0)).toBe(Object.keys(st.results).length);
  });

  it('runs any club count: 33 clubs get a legal schedule and the top-sixteen playoffs; 6 clubs too', () => {
    for (const [n, conf] of [[33, (i: number) => ({ conference: `C${i % 3}`, division: `D${i % 6}` })], [6, () => ({ conference: 'One', division: 'Only' })]] as const) {
      const file = smallFile(n, conf);
      const st = simUntil(newLeague(file, 'K00', 2), sim, 'end');
      expect(st.phase).toBe('done');
      expectEveryGameOnce(st);
      const regular = st.schedule.filter((s) => s.round === undefined);
      for (const c of st.clubs) expect(regular.filter((s) => s.home === c.id || s.away === c.id).length).toBe(84);
      expect(st.playoffs!.format).toBe('top16');
      expect(st.playoffs!.series.filter((s) => s.round === 1).length).toBe(n === 33 ? 8 : 2);
    }
    // The NHL format holds for 33 clubs when they fit it (a division of nine).
    const nhl = smallFile(33, (i) => ({ conference: i < 17 ? 'East' : 'West', division: i < 8 ? 'A' : i < 17 ? 'B' : i < 25 ? 'C' : 'D' }));
    const st = simUntil(newLeague(nhl, 'K00', 2), sim, 'end');
    expect(st.playoffs!.format).toBe('nhl');
    expect(st.playoffs!.series.length).toBe(15);
  });
});

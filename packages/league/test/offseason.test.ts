/** The off-season: closeSeason and startNextSeason (fake simulator, growth on, the real league file). */
import { beforeAll, describe, expect, it } from 'vitest';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { TUNING, closeSeason, loadFromJson, lockAge, newLeague, saveToJson, simUntil, type LeagueState, type LeaguePlayer } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();
let mid: LeagueState, done: LeagueState;
const players = (st: LeagueState) => st.clubs.flatMap((c) => c.players);

beforeAll(() => {
  const start = newLeague(leagueFile(), 'TOR', 7, { growth: true });
  mid = simUntil(start, sim, { date: '2027-01-15' });
  done = simUntil(mid, sim, 'end');
}, 120000);

describe('closeSeason: history and summer growth', () => {
  it('closeSeason needs the final to be over', () => {
    expect(mid.phase).not.toBe('done');
    expect(() => closeSeason(mid)).toThrow();
  });

  it('with growth off it throws', () => {
    const off = simUntil(newLeague(leagueFile(), 'TOR', 7), sim, 'end');
    expect(() => closeSeason(off)).toThrow(/growth is off/);
  });

  it('closeSeason twice is closeSeason once', () => {
    const once = closeSeason(done);
    expect(closeSeason(once)).toBe(once);
    expect(closeSeason(closeSeason(done))).toEqual(closeSeason(done));
  });

  it('does not change the state it is given', () => {
    const before = saveToJson(done);
    closeSeason(done);
    expect(saveToJson(done)).toBe(before);
  });

  it('writes the history entry: champion, finalist, a line per team, ten scorers', () => {
    const c = closeSeason(done);
    expect(c.history).toHaveLength(1);
    const h = c.history[0]!;
    expect(h.season).toBe('2026-27');
    expect(h.champion).toBe(done.playoffs!.champion);
    expect(h.finalist).not.toBe(h.champion);
    expect(done.clubs.map((x) => x.id)).toContain(h.finalist);
    expect(h.clubs).toHaveLength(32);
    for (const l of h.clubs) { const r = done.records[l.id]!; expect(l).toEqual({ id: l.id, w: r.w, l: r.l, otl: r.otl, pts: 2 * r.w + r.otl }); }
    expect(h.scorers).toHaveLength(10);
    for (let i = 1; i < 10; i++) expect(h.scorers[i - 1]!.p).toBeGreaterThanOrEqual(h.scorers[i]!.p);
  });

  it('summer growth: trend holds the overalls before it, and the same save gives the same summer', () => {
    const c = closeSeason(done);
    expect(c.trend).not.toBeNull();
    for (const p of players(done)) expect(c.trend!.overall[p.id]).toBe(p.overall);
    expect(saveToJson(closeSeason(loadFromJson(saveToJson(done), leagueFile())))).toBe(saveToJson(c));
  });
});

const valuesOf = (p: LeaguePlayer): number[] => (p.position === 'G' && p.goalie !== null ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]));
const rungOf = (p: LeaguePlayer, tier: string): number => {
  const l = p.position === 'G' ? TUNING.potential.ladders.G : p.position === 'LD' || p.position === 'RD' ? TUNING.potential.ladders.D : TUNING.potential.ladders.F;
  return l.findIndex(([t]) => t === tier);
};

describe('the potential shift and the shown potential for next season', () => {
  it('no pot is below its attribute or above max(99, attribute); a man who will be locked has pot = attributes and a locked shown', () => {
    const c = closeSeason(done);
    let locked = 0, open = 0;
    for (const p of players(c)) {
      const d = c.dev[p.id]!, v = valuesOf(p);
      expect(d.pot).toHaveLength(v.length);
      v.forEach((x, i) => { expect(d.pot[i]!).toBeGreaterThanOrEqual(x); expect(d.pot[i]!).toBeLessThanOrEqual(Math.max(99, x)); });
      if (p.age + 1 >= lockAge(d)) { locked++; expect(d.pot).toEqual(v); expect(c.shown[p.id]!.locked).toBe(true); } else { open++; expect(c.shown[p.id]!.locked).toBe(false); }
    }
    expect(locked).toBeGreaterThan(300);
    expect(open).toBeGreaterThan(50);
  });

  it('a young man whose production beats his overall gains potential, and one who falls short loses it (on average)', () => {
    const c = closeSeason(done);
    const book = done.stats.regular;
    const rows: { d: number; moved: number }[] = [];
    for (const p of players(done)) {
      const s = book.skaters[p.id];
      const dv = done.dev[p.id]!;
      if (s === undefined || s.gp < 40 || p.age + 1 >= lockAge(dv) || p.position === 'G') continue;
      const after = players(c).find((q) => q.id === p.id)!;
      const gain = c.dev[p.id]!.pot.reduce((a, x, i) => a + x - dv.pot[i]!, 0) / dv.pot.length - (valuesOf(after).reduce((a, x, i) => a + x - valuesOf(p)[i]!, 0) / dv.pot.length);
      rows.push({ d: (s.g + s.a) / s.gp, moved: gain });
    }
    expect(rows.length).toBeGreaterThan(30);
    // The fake simulator gives almost all goals to one man a side, so points a game ranks the same as ice time: the
    // best producers are the ones moved up, the rest down.
    rows.sort((a, b) => b.d - a.d);
    const top = rows.slice(0, 10).reduce((a, r) => a + r.moved, 0), bottom = rows.slice(-10).reduce((a, r) => a + r.moved, 0);
    expect(top).toBeGreaterThan(bottom);
  });

  it('a tier moved at most one rung (rungs taken on the same ladder)', () => {
    const c = closeSeason(done);
    for (const p of players(c)) {
      const a = done.shown[p.id]!, b = c.shown[p.id]!;
      if (a.locked || b.locked) continue;
      expect(Math.abs(rungOf(p, a.tier) - rungOf(p, b.tier)), p.id).toBeLessThanOrEqual(1);
    }
  });
});

describe('the new fields are filled everywhere (P2)', () => {
  it('newLeague, a version 2 conversion and a version 3 save without them', () => {
    const st = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    expect([st.offseason, st.history]).toEqual([null, []]);
    const { growth: _g, dev: _d, trend: _t, shown: _s, offseason: _o, history: _h, ...rest } = st;
    const v2 = loadFromJson(JSON.stringify({ ...rest, version: 2 }), leagueFile());
    expect([v2.offseason, v2.history]).toEqual([null, []]);
    const { offseason: _o2, history: _h2, ...v3 } = st;
    const old = loadFromJson(JSON.stringify(v3), leagueFile());
    expect([old.offseason, old.history]).toEqual([null, []]);
  });
});

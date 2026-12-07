/** The off-season: closeSeason and startNextSeason (fake simulator, growth on, the real league file). */
import { beforeAll, describe, expect, it } from 'vitest';
import { closeSeason, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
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

/** Task 18: sim to a date. */
import { describe, expect, it } from 'vitest';
import { newLeague, nextGameDay, simUntil, type LeagueState } from '../src/index';
import { addDays, dayNumber } from '../src/util';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();
const fresh = (seed = 5) => newLeague(leagueFile(), 'TOR', seed);
const dateOfDay = (st: LeagueState, day: number) => addDays(st.start, day);
const sorted = (n: LeagueState['news']) => n.map((x) => JSON.stringify(x)).sort();
const played = (st: LeagueState) => Object.keys(st.results).length;

function sameButDay(a: LeagueState, b: LeagueState) {
  expect(a.phase).toBe(b.phase);
  expect(a.playoffs).toEqual(b.playoffs);
  expect(a.schedule).toEqual(b.schedule);
  expect(a.results).toEqual(b.results);
  expect(a.records).toEqual(b.records);
  expect(a.stats).toEqual(b.stats);
  expect(sorted(a.news)).toEqual(sorted(b.news));
}

describe('simUntil to a date', () => {
  it('plays every day before the date and stops there, that day unplayed', () => {
    const st = fresh();
    const date = dateOfDay(st, 20);
    const out = simUntil(st, sim, { date });
    expect(out.day).toBe(20);
    expect(dateOfDay(out, out.day)).toBe(date);
    for (const s of out.schedule) {
      if (s.day < 20) expect(out.results[s.id], s.id).toBeDefined();
      else expect(out.results[s.id], s.id).toBeUndefined();
    }
    expect(played(out)).toBeGreaterThan(0);
  });

  it('is the same state as simming day by day to that date', () => {
    const date = dateOfDay(fresh(), 33);
    const direct = simUntil(fresh(), sim, { date });
    let by = fresh();
    while (nextGameDay(by)! < 33) by = simUntil(by, sim, 'day');
    sameButDay(direct, by);
    expect(direct.day).toBe(33);
  });

  it('a date that is today or earlier plays nothing and returns the same state', () => {
    const st = simUntil(fresh(), sim, 'week');
    expect(simUntil(st, sim, { date: dateOfDay(st, st.day) })).toBe(st);
    expect(simUntil(st, sim, { date: dateOfDay(st, 1) })).toBe(st);
    expect(simUntil(st, sim, { date: '2020-01-01' })).toBe(st);
  });

  it('finishes an open day first', () => {
    const open = simUntil(fresh(), sim, 'nextUserGame');
    const day = open.day;
    const dayGames = open.schedule.filter((s) => s.day === day);
    expect(dayGames.some((s) => open.results[s.id] === undefined)).toBe(true);
    const out = simUntil(open, sim, { date: dateOfDay(open, day + 3) });
    for (const s of dayGames) expect(out.results[s.id], s.id).toBeDefined();
    expect(out.day).toBe(day + 3);
  });

  it('a date past the regular season goes into the playoffs and stops at the date', () => {
    const reg = simUntil(fresh(), sim, 'seasonEnd');
    expect(reg.phase).toBe('playoffs');
    const lastReg = Math.max(...reg.schedule.filter((s) => !s.id.startsWith('R')).map((s) => s.day));
    const date = dateOfDay(reg, lastReg + 12);
    const out = simUntil(fresh(), sim, { date });
    expect(out.phase).toBe('playoffs');
    expect(out.day).toBe(lastReg + 12);
    expect(out.schedule.some((s) => s.id.startsWith('R') && out.results[s.id] !== undefined)).toBe(true);
    for (const s of out.schedule) if (s.day >= out.day) expect(out.results[s.id], s.id).toBeUndefined();
  });

  it('a date past the end stops at phase done', () => {
    const out = simUntil(fresh(), sim, { date: '2099-01-01' });
    expect(out.phase).toBe('done');
    expect(out.playoffs!.champion).not.toBeNull();
    expect(simUntil(out, sim, { date: '2099-06-01' })).toBe(out);
  });

  it('throws a clear message for a bad date', () => {
    for (const bad of ['', '2026-13-01', '2026-02-30', 'Oct 24', '2026-1-5', '2026-10-24T00:00']) {
      expect(() => simUntil(fresh(), sim, { date: bad }), bad).toThrow(/not a valid date/);
    }
  });

  it('progress counts the games to be played up to the date', () => {
    const date = dateOfDay(fresh(), 25);
    const calls: [number, number][] = [];
    const out = simUntil(fresh(), sim, { date }, (d, t) => calls.push([d, t]));
    expect(calls.length).toBeGreaterThan(0);
    const last = calls[calls.length - 1]!;
    expect(last[0]).toBe(played(out));
    expect(last[1]).toBe(played(out));
    for (const [d, t] of calls) expect(t).toBeGreaterThanOrEqual(d);
    expect(calls[0]![1]).toBe(played(out));
    expect(dayNumber(date)).toBe(dayNumber(fresh().start) + 25);
  });
});

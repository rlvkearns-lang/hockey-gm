/**
 * The page's needs of the season layer: setClub (a new state, one club replaced), nextUserGame when the user club has
 * no game left, simUntil returning its input when nothing was played, and loadFromJson's errors.
 */
import { describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, setClub, simUntil, type LeagueState } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();

describe('setClub', () => {
  it('returns a new state with that one club replaced; the old state and club are untouched', () => {
    const st = newLeague(leagueFile(), 'VAN', 1);
    const before = saveToJson(st);
    const van = st.clubs.find((c) => c.id === 'VAN')!;
    const sit = van.players.find((p) => p.position !== 'G')!.id;
    const next = setClub(st, 'VAN', { scratches: [sit] });
    expect(next).not.toBe(st);
    expect(saveToJson(st)).toBe(before);
    const nv = next.clubs.find((c) => c.id === 'VAN')!;
    expect(nv).not.toBe(van);
    expect(nv.scratches).toEqual([sit]);
    expect(van.scratches).toEqual([]);
    // Other clubs are shared, not copied.
    for (const c of next.clubs) if (c.id !== 'VAN') expect(c).toBe(st.clubs.find((x) => x.id === c.id));
  });

  it('refuses an unknown club, a changed id, fewer than five skaters or no goalie available', () => {
    const st = newLeague(leagueFile(), 'VAN', 1);
    const van = st.clubs.find((c) => c.id === 'VAN')!;
    const skaters = van.players.filter((p) => p.position !== 'G').map((p) => p.id);
    const goalies = van.players.filter((p) => p.position === 'G').map((p) => p.id);
    expect(() => setClub(st, 'XXX', {})).toThrow(/no team XXX/);
    expect(() => setClub(st, 'VAN', { id: 'TOR' } as never)).toThrow(/id/);
    expect(() => setClub(st, 'VAN', { scratches: skaters.slice(4) })).toThrow(/at least five skaters/);
    expect(() => setClub(st, 'VAN', { scratches: goalies })).toThrow(/goalie/);
    expect(() => setClub(st, 'VAN', { scratches: skaters.slice(5) })).not.toThrow();
  });
});

describe('simUntil edges', () => {
  it('returns the very same state when no game was played', () => {
    const po = simUntil(newLeague(leagueFile(), 'TOR', 2), sim, 'seasonEnd');
    expect(po.phase).toBe('playoffs');
    expect(simUntil(po, sim, 'seasonEnd')).toBe(po);
  });

  it('nextUserGame with no user game left stops at the end of the current round, not at the champion', () => {
    // Find a club that misses the playoffs under this seed.
    const base = simUntil(newLeague(leagueFile(), 'TOR', 6), sim, 'seasonEnd');
    const inPlayoffs = new Set(base.playoffs!.series.flatMap((s) => [s.high, s.low]));
    const out = base.clubs.find((c) => !inPlayoffs.has(c.id))!.id;
    let st: LeagueState = simUntil(newLeague(leagueFile(), out, 6), sim, 'seasonEnd');
    expect(st.phase).toBe('playoffs');
    st = simUntil(st, sim, 'nextUserGame');
    expect(st.phase).toBe('playoffs');
    expect(st.playoffs!.round).toBe(2);
    expect(st.playoffs!.series.filter((s) => s.round === 2).every((s) => s.winsHigh + s.winsLow === 0)).toBe(true);
    // And on, round by round, to the end.
    st = simUntil(st, sim, 'nextUserGame');
    expect(st.playoffs!.round).toBe(3);
  });

  it('nextUserGame in the regular season after the user club\'s last game stops at the end of the regular season', () => {
    // Every real club plays on the last day: drop the user club's last two games so it finishes early.
    const real = leagueFile();
    const torGames = real.schedule!.filter((s) => s.home === 'TOR' || s.away === 'TOR');
    const drop = new Set(torGames.slice(-2).map((s) => s.id));
    let st = newLeague({ ...real, schedule: real.schedule!.filter((s) => !drop.has(s.id)) }, 'TOR', 6);
    const mine = st.schedule.filter((s) => s.home === 'TOR' || s.away === 'TOR');
    const lastDay = Math.max(...mine.map((s) => s.day));
    const seasonLast = Math.max(...st.schedule.map((s) => s.day));
    expect(lastDay).toBeLessThan(seasonLast);
    while (st.day <= lastDay) st = simUntil(st, sim, 'day');
    expect(st.phase).toBe('regular');
    st = simUntil(st, sim, 'nextUserGame');
    expect(st.phase).toBe('playoffs');
    expect(Object.keys(st.results).some((id) => id.startsWith('R1-'))).toBe(false);
  });

  it('nextUserGame for a club still alive plays on to its next game, across the end of a round', () => {
    let st = simUntil(newLeague(leagueFile(), 'TOR', 6), sim, 'seasonEnd');
    const user = st.playoffs!.series[0]!.high;
    st = { ...st, userClub: user };
    for (let k = 0; k < 30 && st.phase === 'playoffs'; k++) {
      const p = st.playoffs!;
      const mineOpen = p.series.some((s) => (s.high === user || s.low === user) && s.winner === null);
      const lost = p.series.some((s) => (s.high === user || s.low === user) && s.winner !== null && s.winner !== user);
      if (lost) break;
      const played = Object.keys(st.results).length;
      const next = simUntil(st, sim, 'nextUserGame');
      expect(Object.keys(next.results).length).toBeGreaterThan(played);
      const newIds = Object.keys(next.results).filter((id) => st.results[id] === undefined);
      if (mineOpen || next.playoffs!.champion === null) {
        // The last day played includes a game of his.
        const slots = newIds.map((id) => next.schedule.find((s) => s.id === id)!);
        const last = Math.max(...slots.map((s) => s.day));
        expect(slots.some((s) => s.day === last && (s.home === user || s.away === user))).toBe(true);
      }
      st = next;
    }
  });
});

describe('loadFromJson', () => {
  it('round-trips a save', () => {
    const st = simUntil(newLeague(leagueFile(), 'VAN', 3), sim, 'week');
    expect(loadFromJson(saveToJson(st))).toEqual(st);
  });

  it('gives a clear error for bad JSON, a foreign file and a damaged save', () => {
    expect(() => loadFromJson('{not json')).toThrow(/not a hockey-gm save/);
    expect(() => loadFromJson('null')).toThrow(/not a hockey-gm save/);
    expect(() => loadFromJson('[1,2]')).toThrow(/not a hockey-gm save/);
    expect(() => loadFromJson('{"name":"something else"}')).toThrow(/not a hockey-gm save/);
    const good = JSON.parse(saveToJson(newLeague(leagueFile(), 'VAN', 3))) as Record<string, unknown>;
    expect(() => loadFromJson(JSON.stringify({ ...good, version: 4 }))).toThrow(/version 4/);
    // Task 12: a version 1 save holds ratings on the scale before it was raised (RATING_MAP); it is refused, not read as new.
    expect(() => loadFromJson(JSON.stringify({ ...good, version: 1 }))).toThrow(/version 1.*rating scale/);
    expect(good.version).toBe(3);
    expect(() => loadFromJson(JSON.stringify({ ...good, clubs: 'x' }))).toThrow(/clubs/);
    expect(() => loadFromJson(JSON.stringify({ ...good, userClub: 'XXX' }))).toThrow(/userClub/);
    expect(() => loadFromJson(JSON.stringify({ ...good, day: 'x' }))).toThrow(/day/);
    expect(() => loadFromJson(JSON.stringify({ ...good, phase: 'pre' }))).toThrow(/phase/);
    expect(() => loadFromJson(JSON.stringify({ ...good, stats: {} }))).toThrow(/stats/);
    expect(() => loadFromJson(JSON.stringify({ ...good, records: {} }))).toThrow(/records/);
    const { schedule: _s, ...noSchedule } = good;
    expect(() => loadFromJson(JSON.stringify(noSchedule))).toThrow(/schedule/);
  });
});

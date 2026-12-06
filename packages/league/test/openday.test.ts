/**
 * Task 15: "Play next game" plays the user's game alone. The day stays open (state.day is its day, some games played);
 * the other games and everything that happens at the end of a day wait until the day's last game is played.
 */
import { describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, nextGameDay, playoffCertainty, saveToJson, simDay, simUntil, userGameAhead, type LeagueState } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();
const USER = 'TOR';

const mineOn = (st: LeagueState, day: number) => st.schedule.filter((s) => s.day === day && (s.home === st.userClub || s.away === st.userClub));
const playedOn = (st: LeagueState, day: number) => st.schedule.filter((s) => s.day === day && st.results[s.id] !== undefined);
const onDay = (st: LeagueState, day: number) => st.schedule.filter((s) => s.day === day);
const sorted = (n: LeagueState['news']) => n.map((x) => JSON.stringify(x)).sort();

/** The same results, records, stat books, calendar and phase; the news as a set (a day's items may come in another order). */
function expectSame(a: LeagueState, b: LeagueState) {
  expect(a.day).toBe(b.day);
  expect(a.phase).toBe(b.phase);
  expect(a.playoffs).toEqual(b.playoffs);
  expect(a.schedule).toEqual(b.schedule);
  expect(a.results).toEqual(b.results);
  expect(a.records).toEqual(b.records);
  expect(a.stats).toEqual(b.stats);
  expect(sorted(a.news)).toEqual(sorted(b.news));
}

/** Plays whole days until the next game day has a game of the user's club and at least one other game. */
function toUserDay(st: LeagueState, pred: (day: number) => boolean = () => true): LeagueState {
  for (;;) {
    const d = nextGameDay(st);
    if (d === null) throw new Error('no such day');
    if (mineOn(st, d).length > 0 && onDay(st, d).length > 1 && pred(d)) return st;
    st = simUntil(st, sim, 'day');
  }
}

/** The playoffs, with a club that is in them as the user's (so he has games to play). */
function toPlayoffs(seed: number): LeagueState {
  const probe = simUntil(newLeague(leagueFile(), USER, seed), sim, 'seasonEnd');
  return simUntil(newLeague(leagueFile(), probe.playoffs!.series[0]!.high, seed), sim, 'seasonEnd');
}

describe('Play next game: the user\'s game alone', () => {
  it('plays the days before his in full, then only his game; the day stays open', () => {
    const start = newLeague(leagueFile(), USER, 11);
    const st = simUntil(start, sim, 'nextUserGame');
    const d = nextGameDay(st)!;
    const first = mineOn(start, start.schedule.find((s) => s.home === USER || s.away === USER)!.day)[0]!;
    expect(st.results[first.id]).toBeDefined();
    // Every game on earlier days is played, on his day only his own, and the day has not moved on.
    for (const s of start.schedule) if (s.day < first.day) expect(st.results[s.id], s.id).toBeDefined();
    expect(playedOn(st, first.day).map((s) => s.id)).toEqual([first.id]);
    expect(onDay(st, first.day).length).toBeGreaterThan(1);
    expect(st.day).toBe(first.day);
    expect(d).toBe(first.day);
    // Records, stats and news show exactly what was played.
    const gp = Object.values(st.records).reduce((n, r) => n + r.gp, 0);
    expect(gp).toBe(2 * Object.keys(st.results).length);
    expect(st.news.some((n) => n.kind === 'stars' && n.day === first.day)).toBe(false);
  });

  it('pressed again it finishes the open day, plays on and plays only his next game', () => {
    let st = simUntil(newLeague(leagueFile(), USER, 11), sim, 'nextUserGame');
    const open = st.day;
    const calls: { seed: number; home: string; away: string; kind: string }[] = [];
    const next = simUntil(st, fakeSim(calls), 'nextUserGame');
    for (const s of onDay(st, open)) expect(next.results[s.id], s.id).toBeDefined();
    const nd = next.day;
    expect(nd).toBeGreaterThan(open);
    expect(mineOn(next, nd).length).toBe(1);
    expect(playedOn(next, nd).map((s) => s.id)).toEqual(mineOn(next, nd).map((s) => s.id));
    // Nothing played twice.
    expect(new Set(calls.map((c) => c.seed)).size).toBe(calls.length);
    expect(calls.length).toBe(Object.keys(next.results).length - Object.keys(st.results).length);
    st = next;
  });

  it('a regular-season day played his game first and the rest later equals the whole day at once', () => {
    const at = toUserDay(newLeague(leagueFile(), USER, 12));
    const whole = simUntil(at, sim, 'day');
    const split = simUntil(simUntil(at, sim, 'nextUserGame'), sim, 'day');
    expectSame(split, whole);
    const viaDay = simDay(simUntil(at, sim, 'nextUserGame'), sim);
    expectSame(viaDay, whole);
  });

  it('a playoff day played his game first and the rest later equals the whole day at once', () => {
    const po = toPlayoffs(13);
    expect(po.phase).toBe('playoffs');
    // A playoff day on which his game and at least one other are played.
    const at = toUserDay(po);
    expect(at.schedule.find((s) => s.day === nextGameDay(at) && s.round !== undefined)).toBeDefined();
    const whole = simUntil(at, sim, 'day');
    const open = simUntil(at, sim, 'nextUserGame');
    expect(open.day).toBe(nextGameDay(at));
    expectSame(simUntil(open, sim, 'day'), whole);
    expectSame(simUntil(open, sim, 'week'), simUntil(at, sim, 'week'));
  });

  it('the user may play first in the playoffs round after round and the season ends the same', () => {
    const po = toPlayoffs(14);
    const straight = simUntil(po, sim, 'end');
    let st = po;
    for (let i = 0; i < 400 && st.phase !== 'done'; i++) {
      // press "next game" while he has games, else the round's end.
      st = simUntil(st, sim, 'nextUserGame');
    }
    expectSame(simUntil(st, sim, 'end'), straight);
  });

  it('a chain of next-game presses through the regular season equals playing it whole (results, records, stat books)', () => {
    const start = newLeague(leagueFile(), USER, 15);
    const whole = simUntil(start, sim, 'seasonEnd');
    let st = start;
    for (let i = 0; i < 100 && userGameAhead(st) && st.phase === 'regular'; i++) st = simUntil(st, sim, 'nextUserGame');
    const done = simUntil(st, sim, 'seasonEnd');
    expect(done.results).toEqual(whole.results);
    expect(done.records).toEqual(whole.records);
    expect(done.stats).toEqual(whole.stats);
    expect(done.playoffs).toEqual(whole.playoffs);
    expect(done.schedule).toEqual(whole.schedule);
    expect(done.day).toBe(whole.day);
  });
});

describe('the end-of-day steps wait for the day\'s last game', () => {
  it('the last regular-season day: seeding and the first playoff games come only with its last game', () => {
    const real = leagueFile();
    const lastDay = Math.max(...newLeague(real, USER, 16).schedule.map((s) => s.day));
    const probe = newLeague(real, USER, 16);
    const user = probe.schedule.find((s) => s.day === lastDay)!.home;
    let st = newLeague(real, user, 16);
    while (nextGameDay(st) !== lastDay) st = simUntil(st, sim, 'day');
    const n = st.schedule.length;
    const open = simUntil(st, sim, 'nextUserGame');
    expect(open.phase).toBe('regular');
    expect(open.playoffs).toBeNull();
    expect(open.schedule.length).toBe(n);
    expect(open.day).toBe(lastDay);
    expect(nextGameDay(open)).toBe(lastDay);
    expect(userGameAhead(open)).toBe(false);
    const closed = simUntil(open, sim, 'nextUserGame');
    expect(closed.phase).toBe('playoffs');
    expect(closed.playoffs).not.toBeNull();
    expect(closed.schedule.length).toBeGreaterThan(n);
    expectSame(closed, simUntil(st, sim, 'day'));
  });

  it('a playoff day: no series advances and no game is scheduled while the day is open', () => {
    const po = toPlayoffs(17);
    const at = toUserDay(po);
    const open = simUntil(at, sim, 'nextUserGame');
    expect(open.schedule.length).toBe(at.schedule.length);
    expect(open.playoffs!.round).toBe(at.playoffs!.round);
    expect(open.playoffs!.series.length).toBe(at.playoffs!.series.length);
    expect(open.news.some((n) => n.kind === 'stars' && n.day === open.day)).toBe(false);
    // Finish it: the next games of the open series appear.
    const closed = simUntil(open, sim, 'day');
    expect(closed.schedule.length).toBeGreaterThan(at.schedule.length);
    expect(closed.day).toBe(open.day + 1);
    expect(closed.news.some((n) => n.kind === 'stars' && n.day === open.day)).toBe(true);
  });

  it('box scores are trimmed when a day closes, not while it is open: the same games end up trimmed as with whole days', () => {
    let st = newLeague(leagueFile(), USER, 18);
    for (let i = 0; i < 30; i++) st = simUntil(st, sim, 'nextUserGame');
    // Trimming never touches the open day.
    for (const s of onDay(st, st.day)) if (st.results[s.id] !== undefined) expect(st.results[s.id]!.trimmed).toBeUndefined();
    const closed = simUntil(st, sim, 'day');
    let w = newLeague(leagueFile(), USER, 18);
    while (nextGameDay(w) !== null && w.day < closed.day) w = simUntil(w, sim, 'day');
    expect(w.day).toBe(closed.day);
    const trimmedIds = (x: LeagueState) => Object.values(x.results).filter((g) => g.trimmed === true).map((g) => g.id).sort();
    expect(trimmedIds(closed).length).toBeGreaterThan(0);
    expect(trimmedIds(closed)).toEqual(trimmedIds(w));
  });

  it('clinch and elimination news come out the same as playing whole days', () => {
    const start = newLeague(leagueFile(), USER, 19);
    let st = start;
    for (let i = 0; i < 80; i++) st = simUntil(st, sim, 'nextUserGame');
    expect(st.phase).toBe('regular');
    const a = simUntil(st, sim, 'seasonEnd');
    const b = simUntil(start, sim, 'seasonEnd');
    const kinds = (x: LeagueState) => x.news.filter((n) => n.kind === 'clinch' || n.kind === 'eliminated').map((n) => `${n.day} ${n.text}`).sort();
    // The news list is capped; compare what both kept of the same days.
    const cut = Math.min(a.news[a.news.length - 1]!.day, b.news[b.news.length - 1]!.day);
    const keep = (x: LeagueState) => kinds({ ...x, news: x.news.filter((n) => n.day >= cut) } as LeagueState);
    expect(keep(a)).toEqual(keep(b));
  });
});

describe('the day invariant for an open day', () => {
  it('nextGameDay is the open day; userGameAhead ignores games already played', () => {
    const at = toUserDay(newLeague(leagueFile(), USER, 20));
    const open = simUntil(at, sim, 'nextUserGame');
    expect(nextGameDay(open)).toBe(open.day);
    expect(userGameAhead(open)).toBe(true);
    // Play every game of his: nothing left ahead even though the open day's other games are on the schedule.
    let st = open;
    const mine = (x: LeagueState) => x.schedule.filter((s) => x.results[s.id] === undefined && (s.home === USER || s.away === USER));
    expect(mine(st).every((s) => s.day > st.day)).toBe(true);
  });

  it('playoffCertainty counts only unplayed games left, so an open day does not hide a club\'s remaining games', () => {
    const at = toUserDay(newLeague(leagueFile(), USER, 21), () => true);
    const open = simUntil(at, sim, 'nextUserGame');
    const unplayed = { ...open, schedule: open.schedule.filter((s) => open.results[s.id] === undefined) };
    expect(playoffCertainty(open)).toEqual(playoffCertainty(unplayed));
  });

  it('progress for next game counts the games it plays: days before his in full, then his game alone', () => {
    let st = newLeague(leagueFile(), USER, 22);
    for (let k = 0; k < 4; k++) {
      const seen: [number, number][] = [];
      const before = Object.keys(st.results).length;
      const next = simUntil(st, sim, 'nextUserGame', (d, t) => seen.push([d, t]));
      const played = Object.keys(next.results).length - before;
      expect(seen.length).toBeGreaterThan(0);
      for (const [, t] of seen) expect(t).toBe(played);
      expect(seen[seen.length - 1]).toEqual([played, played]);
      st = next;
    }
  });

  it('a save made on an open day loads and carries on the same', () => {
    const at = toUserDay(newLeague(leagueFile(), USER, 23));
    const open = simUntil(at, sim, 'nextUserGame');
    const loaded = loadFromJson(saveToJson(open));
    expect(loaded.version).toBe(2);
    expect(saveToJson(loaded)).toBe(saveToJson(open));
    expect(saveToJson(simUntil(loaded, sim, 'day'))).toBe(saveToJson(simUntil(open, sim, 'day')));
    expect(saveToJson(simUntil(loaded, sim, 'nextUserGame'))).toBe(saveToJson(simUntil(open, sim, 'nextUserGame')));
    expect(saveToJson(simUntil(loaded, sim, 'seasonEnd'))).toBe(saveToJson(simUntil(open, sim, 'seasonEnd')));
  });

  it('week, seasonEnd and end finish an open day and carry on as before', () => {
    const at = toUserDay(newLeague(leagueFile(), USER, 24));
    const open = simUntil(at, sim, 'nextUserGame');
    expectSame(simUntil(open, sim, 'seasonEnd'), simUntil(at, sim, 'seasonEnd'));
    expectSame(simUntil(open, sim, 'week'), simUntil(at, sim, 'week'));
    expectSame(simUntil(open, sim, 'roundEnd'), simUntil(at, sim, 'roundEnd'));
  });
});

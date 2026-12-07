/** Growth through the season (fake simulator): a step on the first of each month from November to April; saves are version 3. */
import { describe, expect, it } from 'vitest';
import { closeSeason, loadFromJson, monthSteps, newLeague, saveToJson, simDay, simUntil, type LeagueState } from '../src/index';
import { playedShare } from '../src/season';
import { gameSeed, hashString } from '../src/util';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();
const players = (st: LeagueState) => st.clubs.flatMap((c) => c.players);
const dayOf = (st: LeagueState, date: string) => Math.round((Date.parse(date) - Date.parse(st.start)) / 86400000);
const ratingsOf = (st: LeagueState) => JSON.stringify(players(st).map((p) => [p.id, p.overall, p.attrs, p.goalie, p.badges]));
const meanOverall = (st: LeagueState) => players(st).reduce((a, p) => a + p.overall, 0) / players(st).length;
/** A version 2 save as stage 1 wrote it: no growth, dev or trend. */
function asV2(st: LeagueState): string {
  const { growth: _g, dev: _d, trend: _t, shown: _s, gamesBefore: _gb, offseason: _o, history: _h, ...rest } = st;
  return JSON.stringify({ ...rest, version: 2 });
}

describe('growth through the season', () => {
  it('newLeague without options has growth off and no dev', () => {
    const s = newLeague(leagueFile(), 'TOR', 7);
    expect(s.version).toBe(3);
    expect(s.growth).toBe(false);
    expect(s.dev).toEqual({});
    expect(s.trend).toBeNull();
    const g = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    expect(g.growth).toBe(true);
    expect(Object.keys(g.dev).length).toBe(players(g).length);
  });

  it('with growth off a season is the season stage 1 plays', () => {
    const st = simUntil(newLeague(leagueFile(), 'TOR', 7), sim, 'end');
    const { growth, dev, trend, shown, gamesBefore, offseason, history, ...rest } = st;
    expect([growth, dev, trend, shown, gamesBefore, offseason, history]).toEqual([false, {}, null, {}, {}, null, []]);
    // The one wording change since ("Playoff clubs:" became "Playoff teams:") is put back so the stage 1 number stands.
    // The league file's per-season real lines (realSeasons, Task 14) are not part of stage 1's state either: left out of the hash.
    const strip = function (this: Record<string, unknown>, k: string, v: unknown): unknown {
      if (k === 'realSeasons') return undefined;
      return v;
    };
    const t = JSON.stringify({ ...rest, version: 2 }, strip).replace('Playoff teams:', 'Playoff clubs:');
    // Hash and length of the stage 1 state (fake simulator, TOR, seed 7, to the end), measured before growth existed.
    // Penalties-real Task 2 (rulings PP.5, PP.6): the fake simulator's results carry the new fields of Task 1 (skater `fights`,
    // goalie `pim`, team `benchPim`, penalty `kind`), which the hash no longer strips, and the league file was rebuilt after
    // the sim's penalty tuning changed (the state holds every player's ratings): was [426141766, 3756669]. Regenerated again by Task 3
    // (fights, the heat, penalty shots; league file rebuilt, PP.6): was [3283501843, 3804776].
    expect([hashString(t), t.length]).toEqual([1105207122, 3814445]);
  });

  it('monthSteps counts the firsts of November to April', () => {
    expect(monthSteps('2026-09-29', 0, 32)).toBe(0);
    expect(monthSteps('2026-09-29', 32, 34)).toBe(1);
    expect(monthSteps('2026-09-29', 0, 250)).toBe(6);
    expect(monthSteps('2026-09-29', 34, 250)).toBe(5);
  });

  it('ratings are unchanged until 1 November, then a step runs once', () => {
    const start = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    const nov1 = dayOf(start, '2026-11-01');
    const before = simUntil(start, sim, { date: '2026-10-31' });
    expect(before.day).toBe(nov1 - 1);
    expect(before.trend).toBeNull();
    expect(ratingsOf(before)).toBe(ratingsOf(start));
    // The step is taken as the counter reaches 1 November, so its games are played on the new ratings.
    const after = simUntil(before, sim, { date: '2026-11-01' });
    expect(after.day).toBe(nov1);
    expect(after.trend!.day).toBe(nov1);
    expect(ratingsOf(after)).not.toBe(ratingsOf(start));
    expect(after.dev).toBe(start.dev);
    for (const p of players(start)) expect(after.trend!.overall[p.id]).toBe(p.overall);
    // Played on through November: the step is not run twice.
    const later = simUntil(after, sim, { date: '2026-11-20' });
    expect(later.trend).toEqual(after.trend);
    expect(ratingsOf(later)).toBe(ratingsOf(after));
  });

  it('six steps have run by the end of the regular season; trend holds the overalls before the last one', () => {
    let st = newLeague(leagueFile(), 'TOR', 8, { growth: true });
    const start = meanOverall(st);
    const seen: number[] = [];
    let beforeStep = st;
    while (st.phase === 'regular') {
      const next = simDay(st, sim);
      if (next.trend !== null && next.trend !== st.trend) { seen.push(next.trend.day); beforeStep = st; }
      st = next;
    }
    expect(seen).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'].map((d) => dayOf(st, d)));
    for (const p of players(beforeStep)) expect(st.trend!.overall[p.id]).toBe(p.overall);
    expect(Object.keys(st.trend!.overall).length).toBe(players(st).length);
    console.log(`mean overall ${start.toFixed(2)} -> ${meanOverall(st).toFixed(2)} after six steps`);
    // No -0 anywhere, a JSON round trip is the same state.
    expect(JSON.parse(JSON.stringify(st))).toEqual(st);
    expect(JSON.stringify(st)).not.toContain('-0,');
  });

  it('a split season (save, load, play on) equals a straight one with growth on', () => {
    const start = newLeague(leagueFile(), 'TOR', 9, { growth: true });
    const straight = saveToJson(simUntil(start, sim, 'end'));
    // Stops on dates around 1 November and 1 December, then a week at a time, saving and loading at each.
    let st = start;
    for (const stop of [{ date: '2026-10-31' }, { date: '2026-11-01' }, { date: '2026-11-02' }, { date: '2026-12-01' }] as const) {
      st = loadFromJson(saveToJson(simUntil(st, sim, stop)));
    }
    for (let i = 0; i < 40; i++) st = loadFromJson(saveToJson(simUntil(st, sim, 'week')));
    expect(saveToJson(simUntil(st, sim, 'end'))).toBe(straight);
  });

  it('a stop that leaves the user\'s day open across 1 November takes the step when the day closes', () => {
    // TOR play on 31 October in the real schedule: stop before it, play his game alone, save and load.
    const start = newLeague(leagueFile(), 'TOR', 10, { growth: true });
    const straight = simUntil(start, sim, 'end');
    const eve = simUntil(start, sim, { date: '2026-10-31' });
    const open = simUntil(eve, sim, 'nextUserGame');
    expect(open.day).toBe(dayOf(start, '2026-10-31'));
    expect(open.trend).toBeNull();
    const loaded = loadFromJson(saveToJson(open));
    const closed = simUntil(loaded, sim, 'day');
    expect(closed.trend!.day).toBe(dayOf(start, '2026-11-01'));
    expect(saveToJson(simUntil(closed, sim, 'end'))).toBe(saveToJson(straight));
    expect(saveToJson(simUntil(loaded, sim, 'end'))).toBe(saveToJson(straight));
  });

  it('a version 2 save converts: growth on, dev for every player, same dev on a second load', () => {
    const grown = simUntil(newLeague(leagueFile(), 'MTL', 12), sim, { date: '2026-11-10' });
    const text = asV2(grown);
    const a = loadFromJson(text), b = loadFromJson(text);
    expect(a.version).toBe(3);
    expect(a.growth).toBe(true);
    expect(a.trend).toBeNull();
    expect(Object.keys(a.dev).sort()).toEqual(players(grown).map((p) => p.id).sort());
    expect(a.dev).toEqual(b.dev);
    // Ratings, stats, lines and locks are the save's own.
    expect(a.clubs).toEqual(grown.clubs);
    expect(a.stats).toEqual(grown.stats);
    expect(a.results).toEqual(grown.results);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    // Saved again it is a version 3 save that loads as it is.
    expect(loadFromJson(saveToJson(a))).toEqual(a);
  });

  it('a version 2 save from mid-season, mid-playoffs and after the final each convert and play on', () => {
    const base = newLeague(leagueFile(), 'TOR', 13);
    const mid = simUntil(base, sim, { date: '2027-01-15' });
    const po = simUntil(simUntil(base, sim, 'seasonEnd'), sim, 'day');
    const done = simUntil(base, sim, 'end');
    expect(mid.phase).toBe('regular');
    expect(po.phase).toBe('playoffs');
    expect(done.phase).toBe('done');
    for (const st of [mid, po, done]) {
      const l = loadFromJson(asV2(st));
      expect(l.version).toBe(3);
      expect(l.growth).toBe(true);
      expect(Object.keys(l.dev).length).toBe(players(l).length);
      const end = simUntil(l, sim, 'end');
      expect(end.phase).toBe('done');
      expect(end.playoffs!.champion).not.toBeNull();
      expect(JSON.parse(JSON.stringify(end))).toEqual(end);
    }
    // Played on from mid-season the remaining firsts bring steps; in the playoffs none.
    expect(simUntil(loadFromJson(asV2(mid)), sim, 'seasonEnd').trend!.day).toBe(dayOf(mid, '2027-04-01'));
    expect(simUntil(loadFromJson(asV2(po)), sim, 'end').trend).toBeNull();
  });

  it('a version 1 save is still refused', () => {
    const good = JSON.parse(saveToJson(newLeague(leagueFile(), 'VAN', 3))) as Record<string, unknown>;
    expect(() => loadFromJson(JSON.stringify({ ...good, version: 1 }))).toThrow(/version 1.*rating scale/);
    expect(() => loadFromJson(JSON.stringify({ ...good, version: 4 }))).toThrow(/version 4/);
    expect(() => loadFromJson(JSON.stringify({ ...good, dev: 'x' }))).toThrow(/dev/);
  });

  it('a month step on the real file takes under 100 ms', () => {
    const start = newLeague(leagueFile(), 'TOR', 14, { growth: true });
    const off = newLeague(leagueFile(), 'TOR', 14);
    const eveOn = simUntil(start, sim, { date: '2026-10-31' }), eveOff = simUntil(off, sim, { date: '2026-10-31' });
    const time = (s: LeagueState) => { const t = performance.now(); simUntil(s, sim, 'day'); return performance.now() - t; };
    // The day that closes on 31 October brings the step; the same day with growth off is the games alone.
    const withStep = Math.min(time(eveOn), time(eveOn), time(eveOn)), without = Math.min(time(eveOff), time(eveOff), time(eveOff));
    console.log(`day with step ${withStep.toFixed(1)} ms, same day without ${without.toFixed(1)} ms`);
    expect(withStep - without).toBeLessThan(100);
    expect(withStep).toBeLessThan(100);
  });

  it('the played rule: 1 at 60% of the club\'s games or more, a line below, 0.3 at least, 1 with no games', () => {
    expect(playedShare(0, 0)).toBe(1);
    expect(playedShare(5, 0)).toBe(1);
    expect(playedShare(60, 100)).toBe(1);
    expect(playedShare(100, 100)).toBe(1);
    expect(playedShare(30, 100)).toBeCloseTo(0.5, 10);
    expect(playedShare(45, 100)).toBeCloseTo(0.75, 10);
    expect(playedShare(18, 100)).toBeCloseTo(0.3, 10);
    expect(playedShare(5, 100)).toBe(0.3);
    expect(playedShare(0, 100)).toBe(0.3);
  });

  describe('a schedule with a gap before 1 November', () => {
    const without = (dates: string[]) => {
      const f = leagueFile();
      return { ...f, schedule: f.schedule!.filter((g) => !dates.includes(g.date)) };
    };
    for (const gap of [['2026-10-31'], ['2026-10-30', '2026-10-31']]) {
      it(`no games on ${gap.join(' and ')}: both paths step before the games of 1 November`, () => {
        const file = without(gap);
        const start = newLeague(file, 'TOR', 15, { growth: true });
        const nov1 = dayOf(start, '2026-11-01');
        expect(start.schedule.some((g) => g.day === nov1)).toBe(true);
        expect(start.schedule.some((g) => gap.includes(g.date))).toBe(false);
        const dateOfSeed = new Map(start.schedule.map((g) => [gameSeed(start.seed, g.id), g.date]));
        // What the simulator was handed for games dated 1 November: the home players' attributes.
        const record = () => {
          const seen: string[] = [];
          const wrapped: typeof sim = (setup) => {
            if (dateOfSeed.get(setup.seed) === '2026-11-01') seen.push(JSON.stringify(setup.home.players.map((p) => [p.id, p.attrs])));
            return sim(setup);
          };
          return { seen, wrapped };
        };
        const a = record(), b = record();
        const straight = simUntil(start, a.wrapped, 'end');
        const stop = simUntil(start, b.wrapped, { date: '2026-11-01' });
        expect(stop.trend!.day).toBe(nov1);
        expect(b.seen).toEqual([]);
        const split = simUntil(stop, b.wrapped, 'end');
        expect(saveToJson(split)).toBe(saveToJson(straight));
        // (b) six steps; (c) the games of 1 November used the post-step ratings in both paths.
        const days: number[] = [];
        let st = start;
        while (st.phase === 'regular') { const n = simDay(st, sim); if (n.trend !== st.trend) days.push(n.trend!.day); st = n; }
        expect(days).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'].map((d) => dayOf(start, d)));
        expect(a.seen.length).toBeGreaterThan(0);
        expect(a.seen).toEqual(b.seen);
        const post = new Map(players(stop).map((p) => [p.id, p.attrs]));
        for (const line of a.seen) {
          for (const [id, attrs] of JSON.parse(line) as [string, unknown][]) expect(attrs).toEqual(post.get(id));
        }
        expect(ratingsOf(stop)).not.toBe(ratingsOf(start));
      });
    }
  });
});

const PINNED_TEN = '[["8484153",93.1],["8481538",78.4],["8482118",77.9],["8483445",92.9],["8475798",88.3],["8478421",82.2],["8473986",75.3],["8482408",78],["8485400",75.9],["8481754",77.6]]';

describe('trend.attrs: every attribute as it was just before the step (Task 17)', () => {
  const attrList = (p: LeagueState['clubs'][number]['players'][number]): number[] =>
    p.position === 'G' && p.goalie !== null ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]);
  it('holds every player, in SKATER_ATTRS (goalies GOALIE_ATTRS) order, as they stood before the monthly step', () => {
    const start = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    const after = simUntil(start, sim, { date: '2026-11-01' });
    const attrs = after.trend!.attrs!;
    expect(Object.keys(attrs).length).toBe(players(start).length);
    for (const p of players(start)) expect(attrs[p.id]).toEqual(attrList(p));
    expect(players(start).some((p) => p.position === 'G' && attrs[p.id]!.length === GOALIE_ATTRS.length)).toBe(true);
    // The next step replaces them with the ratings just before that step.
    const dec = simUntil(after, sim, { date: '2026-12-01' });
    const mid = simUntil(after, sim, { date: '2026-11-30' });
    for (const p of players(mid)) expect(dec.trend!.attrs![p.id]).toEqual(attrList(p));
  });
  it('the summer step keeps them too', () => {
    let st = simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), sim, 'end');
    const pre = st;
    st = closeSeason(st);
    expect(Object.keys(st.trend!.attrs!).length).toBeGreaterThan(0);
    const p = players(pre)[0]!;
    expect(st.trend!.attrs![p.id]).toEqual(attrList(p));
  });
  it('does not change the ratings: ten players\' final overalls at seed 8 are the committed ones', () => {
    const st = simUntil(newLeague(leagueFile(), 'TOR', 8, { growth: true }), sim, 'end');
    const ten = players(st).slice(0, 10).map((p) => [p.id, p.overall]);
    expect(JSON.stringify(ten)).toBe(PINNED_TEN);
  });
});

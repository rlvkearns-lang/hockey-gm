/**
 * The worker's message handler as a plain function, with the real stats sim and the bundled league file. No test reads
 * a particular player's numbers or a particular game's score: ratings and the league file change under this package.
 */
import { describe, expect, it } from 'vitest';
import { goalieTotals, loadFromJson, newLeague, saveToJson, simUntil, skaterTotals, standings, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import type { BoxView, ClubTag, DayView, FromWorker, HomeView, LinesView, Request, StandingsView, Summary, ClubScheduleView } from './protocol';
import { createHandler } from './worker';
import { addDays } from './format';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';

const FILE = leagueJson as unknown as LeagueFile;

function setup() {
  const handler = createHandler(undefined, FILE);
  const posted: FromWorker[] = [];
  let id = 0;
  const call = <T,>(msg: Request): T => {
    const n = ++id;
    handler.handle({ ...msg, id: n }, (m) => posted.push(m));
    const reply = posted.find((m) => m.type === 'reply' && m.id === n);
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, posted, call };
}

describe('the worker: sim to a date', () => {
  it('a sim request with a date replies with a summary on that date, and plays the days before it', () => {
    const { call, handler } = setup();
    const s0 = call<Summary>({ type: 'new', club: 'VAN', seed: 7 });
    const date = addDays(s0.date, 20);
    const r = call<{ summary: Summary; played: number }>({ type: 'sim', stop: { date } });
    expect(r.summary.date).toBe(date);
    expect(r.played).toBeGreaterThan(0);
    const st = handler.state()!;
    for (const g of st.schedule) expect(st.results[g.id] !== undefined, g.id).toBe(g.day < st.day);
    expect(() => call({ type: 'sim', stop: { date: 'Oct 24' } })).toThrow(/not a valid date/);
  });
});

describe('the worker', () => {
  it('lists the clubs before any game exists; other views need a game', () => {
    const { call } = setup();
    const clubs = call<ClubTag[]>({ type: 'get', view: { kind: 'clubs' } });
    expect(clubs.length).toBe(32);
    expect(clubs.find((c) => c.id === 'VAN')).toMatchObject({ name: 'Vancouver Canucks', division: 'Pacific' });
    expect(() => call({ type: 'get', view: { kind: 'home' } })).toThrow(/no game/);
  });

  it('new game, sim a week: the home view lists the club\'s results and next games', () => {
    const { call, posted, handler } = setup();
    const s0 = call<Summary>({ type: 'new', club: 'VAN', seed: 12345 });
    expect(s0.userClub).toBe('VAN');
    expect(s0.record).toMatchObject({ gp: 0, w: 0, l: 0, otl: 0, pts: 0 });
    expect(s0.stops.map((b) => b.label)).toEqual(['Play next game', 'Day', 'Week', 'End of season']);
    const s1 = call<{ summary: Summary; played: number }>({ type: 'sim', stop: 'week' });
    expect(s1.played).toBeGreaterThan(0);
    expect(posted.some((m) => m.type === 'progress')).toBe(true);
    const st = handler.state()!;
    const mine = st.schedule.filter((s) => s.home === 'VAN' || s.away === 'VAN');
    const played = mine.filter((s) => st.results[s.id] !== undefined);
    expect(played.length).toBeGreaterThan(0);
    expect(s1.summary.record.gp).toBe(played.length);

    const home = call<HomeView>({ type: 'get', view: { kind: 'home' } });
    expect(home.last?.id).toBe(played[played.length - 1]!.id);
    expect(home.last?.score).toBeDefined();
    expect(home.division.map((r) => r.club)).toEqual(standings(st).filter((r) => r.division === 'Pacific').map((r) => r.club));
    expect(home.leaders.points[0]!.id).toBe(skaterTotals(st)[0]!.id);
    expect(home.leaders.points.length).toBe(5);
    // Games played ride along on the scoring rows (owner comment: GP on home scoring).
    const gpOf = new Map(skaterTotals(st).map((x) => [x.id, x.gp]));
    for (const l of [...home.leaders.points, ...home.leaders.goals, ...home.leaders.assists]) expect(l.gp).toBe(gpOf.get(l.id));
    for (const p of home.topScorers) expect(p.gp).toBe(gpOf.get(p.id));
    expect(home.topScorers.every((p) => p.club === 'VAN')).toBe(true);
    // Last five (owner comment: a way to see the last 5 games): the club's newest games and its scoring over them.
    const five = played.slice(-5);
    expect(home.last5.games.map((g) => g.id)).toEqual(five.map((s) => s.id));
    const pts = new Map<string, number>();
    for (const s of five) {
      const rec = st.results[s.id]!;
      if (rec.trimmed === true) throw new Error('the club\'s own games are kept in full');
      for (const l of rec.result.skaters) if (l.side === (s.home === 'VAN' ? 'home' : 'away')) pts.set(l.id, (pts.get(l.id) ?? 0) + l.goals + l.assists);
    }
    expect(home.last5.scorers.length).toBeGreaterThan(0);
    for (const p of home.last5.scorers) { expect(p.p).toBe(pts.get(p.id)); expect(p.gp).toBeLessThanOrEqual(five.length); }
    expect(home.last5.scorers[0]!.p).toBe(Math.max(...pts.values()));
    expect(home.news.length).toBeGreaterThan(0);
    // The news keeps the club's own results of the week (only the last game, shown as the headline, is left out).
    const inNews = new Set(home.news.filter((n) => n.kind === 'result').map((n) => n.game));
    const week = played.filter((s) => s.id !== home.last!.id);
    expect(week.length).toBeGreaterThan(0);
    for (const s of week) expect(inNews.has(s.id), s.id).toBe(true);
    expect(inNews.has(home.last!.id)).toBe(false);
  });

  it('Play next game when his game is the only game of its day: the page stays on that day although the league has moved on, until the next step', () => {
    const { call, handler } = setup();
    call<Summary>({ type: 'new', club: 'EDM', seed: 12345 });
    const s0 = handler.state()!;
    const slot = s0.schedule.find((s) => (s.home === 'EDM' || s.away === 'EDM') && s0.schedule.filter((x) => x.day === s.day).length === 1)!;
    expect(slot).toBeDefined();
    call({ type: 'sim', stop: { date: slot.date } });
    const r = call<{ summary: Summary; game?: string }>({ type: 'sim', stop: 'nextUserGame' });
    expect(r.game).toBe(slot.id);
    // The league closed the day (its last game was played), the page is still on it.
    expect(handler.state()!.day).toBeGreaterThan(slot.day);
    expect(r.summary.date).toBe(slot.date);
    const home = call<HomeView>({ type: 'get', view: { kind: 'home' } });
    expect(home.summary.date).toBe(slot.date);
    expect(home.week[0]!.id).toBe(slot.id);
    expect(home.week[0]!.score).toBeDefined();
    // A change that plays nothing keeps the page there.
    call({ type: 'setClub', club: 'EDM', patch: {} });
    expect(call<Summary>({ type: 'get', view: { kind: 'summary' } }).date).toBe(slot.date);
    // The next step moves on.
    const next = call<{ summary: Summary }>({ type: 'sim', stop: 'day' });
    expect(next.summary.date > slot.date).toBe(true);
    expect(next.summary.date).toBe(addDays(handler.state()!.start, handler.state()!.day));
  }, 120000);

  it('home: the week strip lists every game of the club in the seven days from the current date, and the matchup is its next game with both records', () => {
    const { call, handler } = setup();
    call<Summary>({ type: 'new', club: 'VAN', seed: 12345 });
    const check = () => {
      const st = handler.state()!;
      const home = call<HomeView>({ type: 'get', view: { kind: 'home' } });
      const mine = st.schedule.filter((s) => s.home === 'VAN' || s.away === 'VAN');
      expect(home.week.map((g) => g.id)).toEqual(mine.filter((s) => s.day >= st.day && s.day < st.day + 7).map((s) => s.id));
      for (const g of home.week) expect(g.date >= home.from && g.date <= addDays(home.from, 6)).toBe(true);
      for (const g of home.week) expect(g.score).toBeUndefined();
      const ahead = mine.find((s) => st.results[s.id] === undefined);
      if (ahead === undefined) { expect(home.matchup).toBeNull(); return; }
      expect(home.matchup!.game.id).toBe(ahead.id);
      const rec = (c: string) => { const r = st.records[c]!; return `${r.w}-${r.l}-${r.otl}`; };
      expect(home.matchup!.homeRecord).toBe(rec(ahead.home));
      expect(home.matchup!.awayRecord).toBe(rec(ahead.away));
    };
    check();
    call({ type: 'sim', stop: 'week' });
    check();
    call({ type: 'sim', stop: 'seasonEnd' });
    check();
  });

  it('Play next game: the reply names his game; the open day shows on home, the ticker, the day and the calendar', () => {
    const { call, handler } = setup();
    call<Summary>({ type: 'new', club: 'VAN', seed: 12345 });
    const r = call<{ played: number; game?: string }>({ type: 'sim', stop: 'nextUserGame' });
    const st = handler.state()!;
    const slot = st.schedule.find((s) => s.id === r.game)!;
    expect(slot.home === 'VAN' || slot.away === 'VAN').toBe(true);
    expect(st.results[slot.id]).toBeDefined();
    // The day is open: other games of that day are not played.
    const rest = st.schedule.filter((s) => s.day === slot.day && s.id !== slot.id);
    expect(rest.length).toBeGreaterThan(0);
    for (const s of rest) expect(st.results[s.id]).toBeUndefined();
    const home = call<HomeView>({ type: 'get', view: { kind: 'home' } });
    expect(home.summary.date).toBe(slot.date);
    expect(home.week[0]!.id).toBe(slot.id);
    expect(home.week[0]!.score).toBeDefined();
    expect(home.last!.id).toBe(slot.id);
    expect(home.matchup === null || home.matchup.game.id !== slot.id).toBe(true);
    const night = home.lastNight!;
    expect(night.date).toBe(slot.date);
    expect(night.games.filter((g) => g.score !== undefined).map((g) => g.id)).toEqual([slot.id]);
    expect(night.games.length).toBe(rest.length + 1);
    const day = call<DayView>({ type: 'get', view: { kind: 'day' } });
    expect(day.date).toBe(slot.date);
    expect(day.games.filter((g) => g.score === undefined).length).toBe(rest.length);
    // The other stops reply without a game to open.
    expect(call<{ game?: string }>({ type: 'sim', stop: 'day' }).game).toBeUndefined();
    expect(handler.state()!.day).toBe(slot.day + 1);
  });

  it('standings rows match standings()', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'TOR', seed: 3 });
    call({ type: 'sim', stop: 'week' });
    const v = call<StandingsView>({ type: 'get', view: { kind: 'standings' } });
    expect(v.rows).toEqual(standings(handler.state()!));
    expect(v.format).toBe('nhl');
    expect(v.conferences.map((c) => c.name).sort()).toEqual(['Eastern', 'Western']);
    expect(v.conferences.flatMap((c) => c.divisions).sort()).toEqual(['Atlantic', 'Central', 'Metropolitan', 'Pacific']);
  });

  it('a box score view\'s totals match the SimResult', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 77 });
    call({ type: 'sim', stop: 'week' });
    const st = handler.state()!;
    for (const [id, rec] of Object.entries(st.results)) {
      if (rec.trimmed) continue;
      const r = rec.result;
      const box = call<BoxView>({ type: 'get', view: { kind: 'box', id } });
      expect(box.trimmed).toBe(false);
      for (const side of ['home', 'away'] as const) {
        expect(box.byPeriod[side].reduce((a, b) => a + b, 0)).toBe(r.score[side]);
        const sk = box.skaters[side];
        expect(sk.reduce((a, p) => a + p.g, 0)).toBe(r.team[side].goals);
        expect(sk.reduce((a, p) => a + p.s, 0)).toBe(r.team[side].shots);
        // The team's minutes are the skaters', the goalies' and the bench's (penalties-real Task 2: goalies and the bench are called now).
        expect(sk.reduce((a, p) => a + p.pim, 0) + r.goalies.filter((g) => g.side === side).reduce((a, g) => a + g.pim, 0) + r.team[side].benchPim).toBe(r.team[side].pim);
        expect(box.goalies[side].reduce((a, g) => a + g.saves, 0)).toBe(r.goalies.filter((g) => g.side === side).reduce((a, g) => a + g.saves, 0));
        expect(box.team.find((t) => t.label === 'Shots')![side]).toBe(String(r.team[side].shots));
      }
      expect(box.scoring.flatMap((p) => p.goals).length).toBe(r.goals.length);
      expect(box.penalties.flatMap((p) => p.items).length).toBe(r.penalties.length);
      expect(box.stars.length).toBe(3);
      expect(box.periods.length).toBe(box.byPeriod.home.length);
      // The running score after the last goal in play equals the score less any shootout winner.
      const last = box.scoring.flatMap((p) => p.goals).at(-1);
      if (last !== undefined && r.decidedIn !== 'shootout') expect(last.score).toBe(`${r.score.away}-${r.score.home}`);
    }
  });

  it('a trimmed game still has its scoring summary; an unknown game is an error', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 3 });   // no offer stops these two Weeks
    call({ type: 'sim', stop: 'week' });
    call({ type: 'sim', stop: 'week' });
    const st = handler.state()!;
    const trimmed = Object.values(st.results).find((g) => g.trimmed === true)!;
    expect(trimmed).toBeDefined();
    const box = call<BoxView>({ type: 'get', view: { kind: 'box', id: trimmed.id } });
    expect(box.trimmed).toBe(true);
    expect(box.scoring.flatMap((p) => p.goals).length).toBe(trimmed.result.goals.length);
    expect(box.skaters.home).toEqual([]);
    expect(() => call({ type: 'get', view: { kind: 'box', id: 'nope' } })).toThrow(/no game nope/);
  });

  it('the day view and the club schedule', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 9 });
    const before = call<DayView>({ type: 'get', view: { kind: 'day' } });
    expect(before.games.length).toBeGreaterThan(0);
    expect(before.games.every((g) => g.score === undefined)).toBe(true);
    expect(before.prev).toBeNull();
    call({ type: 'sim', stop: 'day' });
    const st = handler.state()!;
    const d = call<DayView>({ type: 'get', view: { kind: 'day' } });
    // Default: the last day played.
    const lastPlayed = st.schedule.filter((s) => st.results[s.id] !== undefined).at(-1)!;
    expect(d.date).toBe(lastPlayed.date);
    expect(d.games.every((g) => g.score !== undefined)).toBe(true);
    expect(d.next).not.toBeNull();
    const n = call<DayView>({ type: 'get', view: { kind: 'day', date: d.next! } });
    expect(n.prev).toBe(d.date);
    const cs = call<ClubScheduleView>({ type: 'get', view: { kind: 'clubSchedule' } });
    expect(cs.games.length).toBe(84);
    expect(cs.games.filter((g) => g.score !== undefined).length).toBe(st.records.VAN!.gp);
  });

  it('setClub, save and load through messages; a bad file is refused and the game kept', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    call({ type: 'sim', stop: 'day' });
    const van = handler.state()!.clubs.find((c) => c.id === 'VAN')!;
    const sit = van.players.find((p) => p.position !== 'G')!.id;
    call({ type: 'setClub', club: 'VAN', patch: { scratches: [sit] } });
    expect(handler.state()!.clubs.find((c) => c.id === 'VAN')!.scratches).toEqual([sit]);
    expect(() => call({ type: 'setClub', club: 'VAN', patch: { scratches: van.players.map((p) => p.id) } })).toThrow(/five skaters/);
    const json = call<string>({ type: 'get', view: { kind: 'save' } });
    const before: LeagueState = handler.state()!;
    expect(loadFromJson(json)).toEqual(before);
    expect(() => call({ type: 'load', json: '{"x":1}' })).toThrow(/not a hockey-gm save/);
    expect(handler.state()).toBe(before);
    const fresh = setup();
    const s = fresh.call<Summary>({ type: 'load', json });
    expect(s.userClub).toBe('VAN');
    expect(fresh.handler.state()).toEqual(before);
  });

  it('the buttons follow the phase: playoffs offer the next round and the end; nothing after the final', () => {
    const { call, handler } = setup();
    // A save with growth off ends at 'done' (with growth on the final is followed by the off-season).
    call({ type: 'load', json: JSON.stringify(newLeague(FILE, 'VAN', 2)) });
    const s = call<{ summary: Summary }>({ type: 'sim', stop: 'seasonEnd' }).summary;
    expect(s.phase).toBe('playoffs');
    expect(s.stops.map((b) => b.stop)).toEqual([...(s.userAlive ? ['nextUserGame'] : []), 'day', 'week', 'roundEnd', 'end']);
    const done = call<{ summary: Summary }>({ type: 'sim', stop: 'end' }).summary;
    expect(done.phase).toBe('done');
    expect(done.stops).toEqual([]);
    expect(done.champion).not.toBeNull();
    const again = call<{ summary: Summary; played: number }>({ type: 'sim', stop: 'end' });
    expect(again.played).toBe(0);
    const home = call<HomeView>({ type: 'get', view: { kind: 'home' } });
    expect(home.leaders.savePct.length).toBeGreaterThan(0);
    const ids = new Set(goalieTotals(handler.state()!).map((x) => x.id));
    for (const g of home.leaders.savePct) expect(ids.has(g.id)).toBe(true);
  });
});

describe('box scores of games decided after regulation', () => {
  // Constructed games: a real league state, with one scheduled game given a result built here.
  function withResult(decidedIn: 'overtime' | 'shootout') {
    const handler = createHandler(undefined, FILE);
    handler.handle({ id: 1, type: 'new', club: 'VAN', seed: 4 }, () => {});
    const st = handler.state()!;
    const slot = st.schedule[0]!;
    const home = st.clubs.find((c) => c.id === slot.home)!.players.filter((p) => p.position !== 'G');
    const away = st.clubs.find((c) => c.id === slot.away)!.players.filter((p) => p.position !== 'G');
    const hg = st.clubs.find((c) => c.id === slot.home)!.players.find((p) => p.position === 'G')!;
    const ag = st.clubs.find((c) => c.id === slot.away)!.players.find((p) => p.position === 'G')!;
    const line = (id: string, side: 'home' | 'away', goals: number) => ({
      id, side, goals, assists: 0, shots: goals + 2, attempts: goals + 4, hits: 1, blocks: 0, giveaways: 0, takeaways: 0, faceoffsWon: 0, faceoffsLost: 0,
      plusMinus: 0, pim: 0, fights: 0, ppGoals: 0, ppAssists: 0, shGoals: 0, shAssists: 0, gwg: 0, toi: 1200, toiPp: 0, toiSh: 0, soAttempts: 0, soGoals: 0,
    });
    const team = (goals: number, shots: number) => ({ goals, shots, attempts: shots + 10, hits: 10, blocks: 5, giveaways: 3, takeaways: 3, faceoffsWon: 30, pim: 0, benchPim: 0, ppOpportunities: 0, ppGoals: 0, shGoals: 0, enGoals: 0 });
    // 2-2 after regulation; overtime: home scores in period 4; shootout: none in play, the home side wins it.
    const goals = [
      { period: 1, clock: 300, side: 'away' as const, scorer: away[0]!.id, assists: [], strength: 'even' as const, emptyNet: false, kind: 'wrist' as const },
      { period: 2, clock: 100, side: 'home' as const, scorer: home[0]!.id, assists: [home[1]!.id], strength: 'powerPlay' as const, emptyNet: false, kind: 'slap' as const },
      { period: 3, clock: 900, side: 'away' as const, scorer: away[0]!.id, assists: [], strength: 'even' as const, emptyNet: false, kind: 'tip' as const },
      { period: 3, clock: 1100, side: 'home' as const, scorer: home[1]!.id, assists: [], strength: 'even' as const, emptyNet: false, kind: 'wrist' as const },
      ...(decidedIn === 'overtime' ? [{ period: 4, clock: 140, side: 'home' as const, scorer: home[2]!.id, assists: [], strength: 'even' as const, emptyNet: false, kind: 'wrist' as const }] : []),
    ];
    const homeGoals = decidedIn === 'overtime' ? 3 : 2;
    st.results[slot.id] = {
      id: slot.id,
      result: {
        score: { home: 3, away: 2 }, winner: 'home', decidedIn, periods: 4,
        team: { home: team(homeGoals, 30), away: team(2, 25) },
        skaters: [line(home[0]!.id, 'home', 1), line(home[1]!.id, 'home', 1), line(home[2]!.id, 'home', homeGoals - 2), line(away[0]!.id, 'away', 2)],
        goalies: [
          { id: hg.id, side: 'home', shotsAgainst: 25, saves: 23, goalsAgainst: 2, toi: 3900, decision: 'W', shutout: false, pim: 0 },
          { id: ag.id, side: 'away', shotsAgainst: 30, saves: 30 - homeGoals, goalsAgainst: homeGoals, toi: 3900, decision: 'OTL', shutout: false, pim: 0 },
        ],
        goals, penalties: [],
        shootout: decidedIn === 'shootout' ? [{ side: 'away', shooter: away[0]!.id, goal: false }, { side: 'home', shooter: home[0]!.id, goal: true }] : [],
        stars: [home[0]!.id, hg.id, away[0]!.id], seed: 1,
      },
    };
    const posted: FromWorker[] = [];
    handler.handle({ id: 2, type: 'get', view: { kind: 'box', id: slot.id } }, (m) => posted.push(m));
    const r = posted[0]!;
    if (r.type !== 'reply' || !r.ok) throw new Error('no box');
    return r.data as BoxView;
  }

  it('overtime: an OT column, totals equal the score, the overtime goal is the winner', () => {
    const box = withResult('overtime');
    expect(box.periods).toEqual(['1st', '2nd', '3rd', 'OT']);
    expect(box.byPeriod).toEqual({ home: [0, 1, 1, 1], away: [1, 0, 1, 0] });
    expect(box.scoring.map((p) => p.period)).toEqual(['1st', '2nd', '3rd', 'OT']);
    const all = box.scoring.flatMap((p) => p.goals);
    expect(all.filter((g) => g.gwg).map((g) => g.clock)).toEqual(['2:20']);
    expect(all.at(-1)!.score).toBe('2-3');
    expect(all[1]!.strength).toBe('PP');
    expect(box.decisions.map((d) => d.decision).sort()).toEqual(['OTL', 'W']);
    // The decision is that game's: no season record rides along, whenever the box is opened.
    for (const d of box.decisions) expect(Object.keys(d).sort()).toEqual(['club', 'decision', 'id', 'name', 'side']);
    expect(box.shots).toEqual({ home: 30, away: 25 });
  });

  it('shootout: an OT and an SO column, the winner\'s score is goals in play plus one, no game-winner', () => {
    const box = withResult('shootout');
    expect(box.periods).toEqual(['1st', '2nd', '3rd', 'OT', 'SO']);
    expect(box.byPeriod).toEqual({ home: [0, 1, 1, 0, 1], away: [1, 0, 1, 0, 0] });
    expect(box.byPeriod.home.reduce((a, b) => a + b, 0)).toBe(box.score.home);
    expect(box.byPeriod.away.reduce((a, b) => a + b, 0)).toBe(box.score.away);
    expect(box.scoring.flatMap((p) => p.goals).some((g) => g.gwg)).toBe(false);
    expect(box.shootout.map((s) => s.goal)).toEqual([false, true]);
  });
});

describe('the worker: seasons roll over', () => {
  it('closes the season after the final, refuses sim in the off-season, and starts the next one', () => {
    const { call, handler } = setup();
    call<Summary>({ type: 'new', club: 'TOR', seed: 9 });
    const r = call<{ summary: Summary }>({ type: 'sim', stop: 'end' });
    expect(r.summary.phase).toBe('offseason');
    expect(r.summary.nextSeason).toBe('2027-28');
    expect(r.summary.stops).toEqual([]);
    expect(handler.state()!.offseason).not.toBeNull();
    expect(() => call({ type: 'sim', stop: 'week' })).toThrow(/off-season/);
    expect(() => call({ type: 'nextSeason' })).toThrow('the draft is not finished');
    call({ type: 'draftSim', until: 'end' });
    expect(() => call({ type: 'nextSeason' })).toThrow('the summer is not finished');
    call({ type: 'marketSim' });
    const s = call<Summary>({ type: 'nextSeason' });
    expect(s.season).toBe('2027-28');
    expect(s.phase).toBe('regular');
    expect(s.nextSeason).toBeNull();
    expect(s.record).toMatchObject({ gp: 0, pts: 0 });
    expect(handler.state()!.day).toBe(0);
    expect(() => call({ type: 'nextSeason' })).toThrow(/off-season/);
    // The new season plays.
    expect(call<{ played: number }>({ type: 'sim', stop: 'week' }).played).toBeGreaterThan(0);
  });

  it('a save made in the off-season loads as the off-season; a save with growth off ends at done', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'TOR', seed: 9 });
    call({ type: 'sim', stop: 'end' });
    const json = call<string>({ type: 'get', view: { kind: 'save' } });
    const b = setup();
    expect(b.call<Summary>({ type: 'load', json }).phase).toBe('offseason');
    expect(handler.state()!.growth).toBe(true);
    const off = setup();
    off.call({ type: 'load', json: JSON.stringify(newLeague(FILE, 'TOR', 5)) });
    expect(off.call<{ summary: Summary }>({ type: 'sim', stop: 'end' }).summary).toMatchObject({ phase: 'done', nextSeason: null });
    expect(off.handler.state()!.offseason).toBeNull();
  });

  it('a version 2 save loads, plays to the final and reaches the off-season', () => {
    const base = JSON.parse(JSON.stringify(newLeague(FILE, 'TOR', 6))) as Record<string, unknown>;
    for (const k of ['growth', 'dev', 'trend', 'shown', 'gamesBefore', 'offseason', 'history', 'habitLine']) delete base[k];
    base.version = 2;
    const { call } = setup();
    expect(call<Summary>({ type: 'load', json: JSON.stringify(base) }).phase).toBe('regular');
    expect(call<{ summary: Summary }>({ type: 'sim', stop: 'end' }).summary.phase).toBe('offseason');
  });

  it('a loaded save that already stands at the final is closed on load', () => {
    // A true 'done' state made by the league itself (growth on, the final played, not yet summered).
    const done = simUntil(newLeague(FILE, 'TOR', 11, { growth: true }), simulateQuick, 'end');
    expect(done.phase).toBe('done');
    expect(done.offseason).toBeNull();
    expect(done.history.length).toBe(0);
    const open = done;
    const b = setup();
    const s = b.call<Summary>({ type: 'load', json: saveToJson(open) });
    expect(s.phase).toBe('offseason');
    expect(b.handler.state()!.offseason).not.toBeNull();
    expect(b.handler.state()!.history.length).toBe(1);
  });

  it('New game, keep lines still works in season 2, even when the lines name a rookie the league file does not have', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'TOR', seed: 12 });
    call({ type: 'sim', stop: 'end' });
    call({ type: 'draftSim', until: 'end' });
    call({ type: 'marketSim' });
    call({ type: 'nextSeason' });
    const club = handler.state()!.clubs.find((c) => c.id === 'TOR')!;
    const inFile = new Set(FILE.clubs.find((c) => c.id === 'TOR')!.players.map((p) => p.id));
    // A new man who is not in the league file (a free agent or a drafted arrival): a defenceman when the team has one.
    const newSkaters = club.players.filter((p) => !inFile.has(p.id) && p.position !== 'G');
    const rookie = newSkaters.find((p) => p.position === 'RD') ?? newSkaters.find((p) => p.position === 'LD') ?? newSkaters[0]!;
    expect(rookie).toBeDefined();
    const v0 = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const own = (key: string) => v0.groups.find((g) => g.key === key)!.units.map((u) => u.slots.map((s) => s.playing));
    const forwards = own('forwards'), defence = own('defence');
    // No man listed twice: when the rookie already stands in the lines, he and the man in pair 1's second slot swap places.
    const at = defence.flatMap((pair, u) => pair.map((id, k) => [u, k, id] as const)).find(([, , id]) => id === rookie.id);
    if (at !== undefined) defence[at[0]]![at[1]] = defence[0]![1]!;
    defence[0]![1] = rookie.id;
    const stay = forwards[0]![0]!;
    call({ type: 'setClub', club: 'TOR', patch: { lines: { forwards, defence } as never, locks: { 'forwards:0:1': rookie.id } } });
    const other = club.players.find((p) => !inFile.has(p.id) && p.id !== rookie.id && p.position !== 'G' && !forwards.flat().includes(p.id) && !defence.flat().includes(p.id));
    const kept = club.players.find((p) => inFile.has(p.id) && p.position !== 'G' && !forwards.flat().includes(p.id) && !defence.flat().includes(p.id));
    const scratches = [kept!.id, ...(other === undefined ? [] : [other.id])];
    call({ type: 'setClub', club: 'TOR', patch: { scratches } });
    const rookieG = club.players.find((p) => !inFile.has(p.id) && p.position === 'G');
    if (rookieG !== undefined) call({ type: 'setClub', club: 'TOR', patch: { goalie: rookieG.id } });
    call({ type: 'sim', stop: 'week' });
    expect(handler.state()!.clubs.find((c) => c.id === 'TOR')!.locks).toEqual({ 'forwards:0:1': rookie.id });
    expect(() => call({ type: 'new', club: 'TOR', seed: 12, keep: true })).not.toThrow();
    expect(call<Summary>({ type: 'get', view: { kind: 'summary' } }).season).toBe('2026-27');
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    expect(v.groups.find((g) => g.key === 'defence')!.units[0]!.slots[1]!.own).toBe('');
    expect(v.groups.find((g) => g.key === 'forwards')!.units[0]!.slots[0]!.own).toBe(stay);
    expect(v.groups.find((g) => g.key === 'forwards')!.units[0]!.slots[1]!.lock).toBe('');
    // Scratches of men the new league has stay; a rookie's is dropped. A rookie goalie is no longer the owner's starter.
    const after = handler.state()!.clubs.find((c) => c.id === 'TOR')!;
    expect(after.scratches).toEqual([kept!.id]);
    if (rookieG !== undefined) expect(after.goalie).toBeNull();
  });
});

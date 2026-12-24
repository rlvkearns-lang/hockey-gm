/**
 * The owner's pages through the worker: lines that change who plays, a refused line, scratches, the stats table's
 * sorting, filtering and paging, the player page, the bracket, and a save that keeps the owner's choices. No test reads
 * a particular player's numbers: men are picked by the coach's order and by position.
 */
import { describe, expect, it } from 'vitest';
import { backupEvery, newLeague, saveToJson, skaterTotals, type GoalieTotal, type LeagueFile, type SkaterTotal } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, LinesView, PlayerView, PlayoffsView, Request, RosterView, ScratchReply, StatsQuery, StatsView, Summary, TacticsView } from './protocol';
import { createHandler } from './worker';
import { goalieLine, styleLabel } from './views-club';
import { TACTIC_CHOICES, tacticsView } from './views-club';

const FILE = leagueJson as unknown as LeagueFile;

function setup() {
  const handler = createHandler(undefined, FILE);
  let id = 0;
  const call = <T,>(msg: Request): T => {
    const n = ++id;
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}

/** The lines as a setClub patch, from the view's "playing" ids. */
function playing(v: LinesView) {
  const g = (k: string) => v.groups.find((x) => x.key === k)!;
  return {
    forwards: g('forwards').units.map((u) => u.slots.map((s) => s.playing)) as [string, string, string][],
    defence: g('defence').units.map((u) => u.slots.map((s) => s.playing)) as [string, string][],
    goalie: '',
  };
}

/** Mean even-strength ice time a game of `id` over the user club's full box scores in `ids` (special teams are the units'). */
function meanToi(st: ReturnType<ReturnType<typeof createHandler>['state']>, ids: string[], id: string): number {
  let t = 0, n = 0;
  for (const g of ids) {
    const r = st!.results[g]!;
    if (r.trimmed) throw new Error('user games are kept in full');
    const l = r.result.skaters.find((x) => x.id === id);
    if (l !== undefined) { t += l.toi - l.toiPp - l.toiSh; n++; }
  }
  return n === 0 ? 0 : t / n;
}
const userGames = (st: NonNullable<ReturnType<ReturnType<typeof createHandler>['state']>>) =>
  st.schedule.filter((s) => (s.home === st.userClub || s.away === st.userClub) && st.results[s.id] !== undefined).map((s) => s.id);

describe('the goalie line on the Lines page', () => {
  it('shows record and save percentage once he has played, nothing before', () => {
    expect(goalieLine(undefined)).toBe('');
    expect(goalieLine({ gp: 0, w: 0, l: 0, otl: 0, savePct: 0 })).toBe('');
    expect(goalieLine({ gp: 12, w: 7, l: 3, otl: 2, savePct: 0.9174 })).toBe('7-3-2 · .917');
  });
  it('every option on a fresh page carries overall and points, and a goalie\'s record is empty', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    expect(v.skaters.every((o) => o.overall > 0 && o.points === 0)).toBe(true);
    expect(v.goalies.every((o) => o.overall > 0 && o.record === '')).toBe(true);
  });
});

describe('the type on a Lines chip', () => {
  const ADJ: Record<string, string> = {
    Sniper: 'Sniping', Playmaker: 'Playmaking', 'Power Forward': 'Power', 'Two-Way Forward': 'Two-Way', Speedster: 'Speedy', Grinder: 'Grinding',
    Enforcer: 'Physical', 'Shutdown Forward': 'Shutdown', 'Offensive Defenceman': 'Offensive', 'Defensive Defenceman': 'Defensive', 'Two-Way Defenceman': 'Two-Way',
  };
  it('reads secondary adjective then primary, for every pair in the league file; the primary alone when pure, none, unknown or the two offensive/defensive defencemen', () => {
    const pairs = new Set<string>();
    for (const c of FILE.clubs) for (const p of c.players) if (p.style) pairs.add(`${p.style.primary}|${p.style.secondary ?? ''}`);
    expect(pairs.size).toBeGreaterThan(10);
    for (const pair of pairs) {
      const [primary, secondary] = pair.split('|') as [string, string];
      const both = new Set([primary, secondary]);
      const pure = secondary === '' || (both.size === 2 && both.has('Offensive Defenceman') && both.has('Defensive Defenceman'));
      expect(ADJ[primary], `${primary} has an adjective in the oracle`).toBeDefined();
      if (secondary !== '') expect(ADJ[secondary], `${secondary} has an adjective in the oracle`).toBeDefined();
      expect(styleLabel({ primary, secondary: secondary === '' ? null : secondary }), pair).toBe(pure ? primary : `${ADJ[secondary]} ${primary}`);
    }
    expect(styleLabel({ primary: 'Power Forward', secondary: 'Sniper' })).toBe('Sniping Power Forward');
    expect(styleLabel({ primary: 'Sniper', secondary: 'Two-Way Forward' })).toBe('Two-Way Sniper');
    expect(styleLabel({ primary: 'Two-Way Defenceman', secondary: 'Offensive Defenceman' })).toBe('Offensive Two-Way Defenceman');
    expect(styleLabel({ primary: 'Offensive Defenceman', secondary: 'Defensive Defenceman' })).toBe('Offensive Defenceman');
    expect(styleLabel({ primary: 'Defensive Defenceman', secondary: 'Offensive Defenceman' })).toBe('Defensive Defenceman');
    expect(styleLabel({ primary: 'Sniper', secondary: 'Wizard' })).toBe('Sniper');
    expect(styleLabel(null)).toBeNull();
    expect(styleLabel(undefined)).toBeNull();
  });
  it('the view carries it for skaters who have one and never for a goalie', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    expect(v.skaters.some((o) => o.style !== null && o.style !== '')).toBe(true);
    expect(v.goalies.every((o) => o.style === null)).toBe(true);
  });
});

describe('locks through the worker', () => {
  it('a lock puts the man in the slot, the view says so, a later scratch keeps the lock and the coach skips it', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 5 });
    const v0 = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const f = v0.groups.find((g) => g.key === 'forwards')!;
    expect(f.units.every((u) => u.slots.every((s) => s.lock === ''))).toBe(true);
    const x = f.units[3]!.slots[1]!.playing;
    call({ type: 'setClub', club: 'VAN', patch: { locks: { 'forwards:0:1': x } } });
    const v1 = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const slot = v1.groups.find((g) => g.key === 'forwards')!.units[0]!.slots[1]!;
    expect(slot.playing).toBe(x);
    expect(slot.lock).toBe(x);
    expect(v1.notes).toEqual([]);
    call({ type: 'scratch', player: x, scratched: true });
    const v2 = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const after = v2.groups.find((g) => g.key === 'forwards')!.units[0]!.slots[1]!;
    expect(after.lock).toBe(x);
    expect(after.playing).not.toBe(x);
    const name = v2.skaters.find((o) => o.id === x)!.name;
    expect(v2.notes.some((n) => n.includes(name) && /forward line 1 C/.test(n))).toBe(true);
    // The coach decides everything again: no locks.
    call({ type: 'setClub', club: 'VAN', patch: { lines: null, units: null, goalie: null, locks: {} } });
    expect(call<LinesView>({ type: 'get', view: { kind: 'lines' } }).groups.every((g) => g.units.every((u) => u.slots.every((s) => s.lock === '')))).toBe(true);
  });
});

describe('locks and a new game that keeps the lines', () => {
  it('a lock on a man who is then scratched is carried over without an error, and the coach still skips it', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 5 });
    const f = call<LinesView>({ type: 'get', view: { kind: 'lines' } }).groups.find((g) => g.key === 'forwards')!;
    const x = f.units[3]!.slots[1]!.playing;
    call({ type: 'setClub', club: 'VAN', patch: { locks: { 'forwards:0:1': x } } });
    call({ type: 'scratch', player: x, scratched: true });
    expect(() => call({ type: 'new', club: 'VAN', seed: 6, keep: true })).not.toThrow();
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const slot = v.groups.find((g) => g.key === 'forwards')!.units[0]!.slots[1]!;
    expect(slot.lock).toBe(x);
    expect(slot.playing).not.toBe(x);
  });
  it('a forward locked on defence plays there and the slot says out of position', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 5 });
    const v0 = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const x = v0.groups.find((g) => g.key === 'forwards')!.units[3]!.slots[1]!.playing;
    call({ type: 'setClub', club: 'VAN', patch: { locks: { 'defence:0:0': x } } });
    const slot = call<LinesView>({ type: 'get', view: { kind: 'lines' } }).groups.find((g) => g.key === 'defence')!.units[0]!.slots[0]!;
    expect(slot.playing).toBe(x);
    expect(slot.off).toBe(true);
  });
});

describe('lines', () => {
  it('a line change through the worker changes who plays: the new first-line centre plays more a game than before and more than the man he displaced, over the next 20 games', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 2024 });
    call({ type: 'sim', stop: 'week' });
    const before = userGames(handler.state()!);
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const lines = playing(v);
    const top = lines.forwards[0]![1], fourth = lines.forwards[3]![1];
    const fourthBefore = meanToi(handler.state(), before, fourth);
    lines.forwards[0]![1] = fourth;
    lines.forwards[3]![1] = top;
    call<Summary>({ type: 'setClub', club: 'VAN', patch: { lines } });
    const after = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    expect(after.groups.find((g) => g.key === 'forwards')!.units[0]!.slots[1]).toEqual({ label: 'C', own: fourth, playing: fourth, off: false, lock: '' });
    expect(after.notes).toEqual([]);
    for (let i = 0; i < 20; i++) call({ type: 'sim', stop: 'nextUserGame' });
    const all = userGames(handler.state()!);
    const next = all.slice(before.length);
    expect(next.length).toBe(20);
    const promoted = meanToi(handler.state(), next, fourth), demoted = meanToi(handler.state(), next, top);
    // Relative, not absolute seconds: a quarter more ice a game than before the swap, and more than the man he displaced.
    expect(promoted).toBeGreaterThan(fourthBefore * 1.25);
    expect(promoted).toBeGreaterThan(demoted);
    // The roster says where each plays.
    const roster = call<RosterView>({ type: 'get', view: { kind: 'roster' } });
    expect(roster.rows.find((r) => r.id === fourth)!.slot).toBe('Line 1 C');
    expect(roster.lineup).toBe('owner');
  });

  it('an invalid line is refused with a message naming the man, and the old lines are kept', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 5 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const good = playing(v);
    call({ type: 'setClub', club: 'VAN', patch: { lines: good } });
    const kept = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const bad = structuredClone(good);
    bad.forwards[1]![0] = bad.forwards[0]![1];
    const man = v.skaters.find((s) => s.id === bad.forwards[0]![1])!;
    expect(() => call({ type: 'setClub', club: 'VAN', patch: { lines: bad } })).toThrow(`${man.name} (${man.position}) is in two slots: forward line 1 C and forward line 2 LW`);
    expect(call<LinesView>({ type: 'get', view: { kind: 'lines' } })).toEqual(kept);
  });

  it('left to the coach, a group shows the coach\'s choice; a scratch frees the man\'s slots and the roster marks him', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 6 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    for (const g of v.groups) {
      expect(g.coach).toBe(true);
      for (const u of g.units) for (const s of u.slots) { expect(s.own).toBe(''); expect(s.playing).not.toBe(''); }
    }
    expect(v.goalie.own).toBeNull();
    expect(v.goalies.map((g) => g.id)).toContain(v.goalie.starter);
    // The rotation shown is this club's: one game in backupEvery(the two goalies' overall gap).
    const ovr = (id: string | null) => v.goalies.find((g) => g.id === id)!.overall;
    expect(v.goalie.backupEvery).toBe(backupEvery(ovr(v.goalie.starter) - ovr(v.goalie.backup)));
    expect(ovr(v.goalie.starter)).toBeGreaterThanOrEqual(ovr(v.goalie.backup));
    // The owner sets the forwards; the defence stays the coach's.
    const lines = { ...playing(v), defence: [] };
    call({ type: 'setClub', club: 'VAN', patch: { lines } });
    const man = lines.forwards[1]![2];
    const r = call<ScratchReply>({ type: 'scratch', player: man, scratched: true });
    expect(r.freed).toEqual(['line 2 RW']);
    const full = call<RosterView>({ type: 'get', view: { kind: 'roster' } }).dressed;
    expect(r.dressed.goalies).toBe(full.goalies);
    expect(r.dressed.skaters).toBe(full.skaters);
    const after = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const slot = after.groups.find((g) => g.key === 'forwards')!.units[1]!.slots[2]!;
    expect(slot.own).toBe('');
    expect(slot.playing).not.toBe(man);
    expect(after.groups.find((g) => g.key === 'defence')!.coach).toBe(true);
    expect(after.skaters.find((s) => s.id === man)!.scratched).toBe(true);
    const roster = call<RosterView>({ type: 'get', view: { kind: 'roster' } });
    expect(roster.rows.find((x) => x.id === man)!.status).toBe('scratched');
    call({ type: 'sim', stop: 'nextUserGame' });
    const p = call<PlayerView>({ type: 'get', view: { kind: 'player', id: man } });
    expect(p.log).toEqual([]);
    call<ScratchReply>({ type: 'scratch', player: man, scratched: false });
    expect(call<RosterView>({ type: 'get', view: { kind: 'roster' } }).rows.find((x) => x.id === man)!.status).not.toBe('scratched');
  });

  it('a restart goes back to the coach\'s lines and tactics, unless asked to keep them', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 6 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const t = call<TacticsView>({ type: 'get', view: { kind: 'tactics' } });
    call({ type: 'setClub', club: 'VAN', patch: { lines: playing(v), tactics: { ...t.defaults, forecheck: 'aggressive' } } });
    const man = playing(v).forwards[3]![2];
    call({ type: 'scratch', player: man, scratched: true });
    call({ type: 'new', club: 'VAN', seed: 7, keep: true });
    expect(call<TacticsView>({ type: 'get', view: { kind: 'tactics' } }).own).toMatchObject({ forecheck: 'aggressive' });
    expect(call<LinesView>({ type: 'get', view: { kind: 'lines' } }).groups.find((g) => g.key === 'forwards')!.coach).toBe(false);
    expect(call<RosterView>({ type: 'get', view: { kind: 'roster' } }).rows.find((x) => x.id === man)!.status).toBe('scratched');
    call({ type: 'new', club: 'VAN', seed: 8 });
    expect(call<TacticsView>({ type: 'get', view: { kind: 'tactics' } }).own).toBeNull();
    expect(call<LinesView>({ type: 'get', view: { kind: 'lines' } }).groups.every((g) => g.coach)).toBe(true);
    expect(call<RosterView>({ type: 'get', view: { kind: 'roster' } }).rows.find((x) => x.id === man)!.status).not.toBe('scratched');
  });

  it('tactics: the defaults, then the owner\'s, refused when outside the choices', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 6 });
    const t = call<TacticsView>({ type: 'get', view: { kind: 'tactics' } });
    expect(t.own).toBeNull();
    expect(t.defaults.forecheck).toBe('balanced');
    call({ type: 'setClub', club: 'VAN', patch: { tactics: { ...t.defaults, forecheck: 'aggressive', defence: 'pressure' } } });
    expect(call<TacticsView>({ type: 'get', view: { kind: 'tactics' } }).own).toMatchObject({ forecheck: 'aggressive', defence: 'pressure' });
    expect(() => call({ type: 'setClub', club: 'VAN', patch: { tactics: { ...t.defaults, offence: 'chaos' as never } } })).toThrow(/offence must be cycle, pointShots or rush/);
  });
});

describe('stats', () => {
  const q = (over: Partial<StatsQuery>): StatsQuery => ({ who: 'skaters', playoffs: false, sort: 'p', desc: true, page: 0, ...over });

  it('sorts, filters by club and position, pages fifty at a time, and ranks rate stats by minimum games', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 8 });
    call({ type: 'sim', stop: 'week' });
    call({ type: 'sim', stop: 'week' });
    const all = skaterTotals(handler.state()!);
    const p0 = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ sort: 'g' }) } });
    expect(p0.total).toBe(all.length);
    expect(p0.rows.length).toBe(50);
    const g = (rows: unknown[]) => (rows as SkaterTotal[]).map((r) => r.g);
    expect(g(p0.rows)).toEqual([...g(p0.rows)].sort((a, b) => b - a));
    const p1 = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ sort: 'g', page: 1 }) } });
    expect(Math.min(...g(p0.rows))).toBeGreaterThanOrEqual(Math.max(...g(p1.rows)));
    expect(new Set([...p0.rows, ...p1.rows].map((r) => r.id)).size).toBe(100);
    const asc = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ sort: 'name', desc: false }) } });
    const names = (asc.rows as SkaterTotal[]).map((r) => r.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

    const van = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ club: 'VAN', pos: 'D' }) } });
    expect(van.rows.length).toBeGreaterThan(0);
    for (const r of van.rows as SkaterTotal[]) { expect(r.club).toBe('VAN'); expect(['LD', 'RD']).toContain(r.position); }
    // Both filters find the same skater and the same season totals. The underlying primary stays unchanged.
    for (const pos of ['LW', 'RW']) {
      const wings = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ club: 'VAN', pos, includeSecondary: true }) } });
      const boeser = wings.rows.filter(r => r.id === '8478444');
      expect(boeser).toHaveLength(1);
      expect(boeser[0]).toEqual(all.find(r => r.id === '8478444'));
    }
    const centres = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ pos: 'C' }) } });
    for (const r of centres.rows as SkaterTotal[]) expect(r.position).toBe('C');

    const rate = call<StatsView>({ type: 'get', view: { kind: 'stats', query: q({ sort: 'shootingPct', minGp: 5 }) } });
    expect(rate.query.minGp).toBe(5);
    for (const r of rate.rows as SkaterTotal[]) expect(r.gp).toBeGreaterThanOrEqual(5);
    const pct = (rate.rows as SkaterTotal[]).map((r) => r.shootingPct);
    expect(pct).toEqual([...pct].sort((a, b) => b - a));

    const gk = call<StatsView>({ type: 'get', view: { kind: 'stats', query: { who: 'goalies', playoffs: false, sort: 'gaa', desc: false, page: 0 } } });
    const gaa = (gk.rows as GoalieTotal[]).map((r) => r.gaa);
    expect(gaa).toEqual([...gaa].sort((a, b) => a - b));
    for (const r of gk.rows as GoalieTotal[]) expect(r.gp).toBeGreaterThanOrEqual(gk.query.minGp);
    expect(gk.rates).toEqual(['savePct', 'gaa']);
  });
});

describe('player, club and bracket', () => {
  it('a player page: ratings in six groups, the season line, a game log of his club\'s kept games', () => {
    const { call, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 9 });
    call({ type: 'sim', stop: 'week' });
    const roster = call<RosterView>({ type: 'get', view: { kind: 'roster' } });
    const man = roster.rows.find((r) => r.position === 'C' && r.status === 'dressed')!;
    const p = call<PlayerView>({ type: 'get', view: { kind: 'player', id: man.id } });
    expect(p.ratings.map((g) => g.group)).toEqual(['Shooting', 'Playmaking', 'Skating', 'Physical', 'Defence', 'Mental']);
    expect(p.ratings.flatMap((g) => g.items).length).toBe(28);
    expect(p.logCovers).toBe('all');
    expect(p.log.length).toBe((p.regular as SkaterTotal).gp);
    expect(p.log.reduce((s, x) => s + x.g, 0)).toBe((p.regular as SkaterTotal).g);
    const goalie = roster.rows.find((r) => r.position === 'G')!;
    expect(call<PlayerView>({ type: 'get', view: { kind: 'player', id: goalie.id } }).ratings[0]!.group).toBe('Goaltending');
    // Another club's man: read-only club page, a log of the last seven days only.
    const tor = call<RosterView>({ type: 'get', view: { kind: 'roster', club: 'TOR' } });
    expect(tor.mine).toBe(false);
    expect(tor.notes).toEqual([]);
    expect(tor.record.club).toBe('TOR');
    expect(call<PlayerView>({ type: 'get', view: { kind: 'player', id: tor.rows[0]!.id } }).logCovers).toBe('recent');
    expect(() => call({ type: 'get', view: { kind: 'player', id: 'nobody' } })).toThrow(/no player nobody/);
    expect(handler.state()).not.toBeNull();
  });

  it('the bracket: the picture before the playoffs, then series with their games', () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 10 });
    call({ type: 'sim', stop: 'week' });
    const pre = call<PlayoffsView>({ type: 'get', view: { kind: 'playoffs' } });
    expect(pre.started).toBe(false);
    expect(pre.series.length).toBe(8);
    expect(pre.picture!.map((c) => c.in.length)).toEqual([8, 8]);
    call({ type: 'sim', stop: 'seasonEnd' });
    call({ type: 'sim', stop: 'roundEnd' });
    const v = call<PlayoffsView>({ type: 'get', view: { kind: 'playoffs' } });
    expect(v.started).toBe(true);
    const r1 = v.series.filter((s) => s.round === 1);
    expect(r1.length).toBe(8);
    for (const s of r1) {
      expect(s.winner).not.toBeNull();
      expect(s.games.length).toBe(s.winsHigh + s.winsLow);
      expect(s.games.every((g) => g.score !== undefined)).toBe(true);
      expect(s.status).toMatch(/win 4-[0-3]/);
    }
  });
});

describe('saves keep the owner\'s choices', () => {
  it('export, import, continue: the same season as straight through', () => {
    const a = setup(), b = setup();
    a.call({ type: 'new', club: 'VAN', seed: 31 });
    const lines = playing(a.call<LinesView>({ type: 'get', view: { kind: 'lines' } }));
    [lines.forwards[0], lines.forwards[2]] = [lines.forwards[2]!, lines.forwards[0]!];
    a.call({ type: 'setClub', club: 'VAN', patch: { lines, tactics: { forecheck: 'aggressive', shiftSeconds: { forwards: 45, defence: 55 }, offence: 'pointShots' } } });
    a.call({ type: 'sim', stop: 'week' });
    const json = a.call<string>({ type: 'get', view: { kind: 'save' } });
    b.call({ type: 'load', json });
    expect(b.call<LinesView>({ type: 'get', view: { kind: 'lines' } })).toEqual(a.call<LinesView>({ type: 'get', view: { kind: 'lines' } }));
    a.call({ type: 'sim', stop: 'seasonEnd' });
    b.call({ type: 'sim', stop: 'seasonEnd' });
    expect(saveToJson(b.handler.state()!)).toBe(saveToJson(a.handler.state()!));
  });
});

describe('the Tactics view draws only what is built and worth choosing', () => {
  const view = (own: Record<string, unknown> | null) => {
    const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 1);
    const club = st.clubs.find((c) => c.id === 'VAN')!;
    return tacticsView({ ...st, clubs: st.clubs.map((c) => (c === club ? { ...c, tactics: own as never } : c)) });
  };
  it('with no saved tactics: only Forecheck, three options, each with a short marker row and no sentence', () => {
    const v = view(null);
    expect(v.choices.map((c) => c.key)).toEqual(['forecheck']);
    expect(v.choices[0]!.options.map((o) => o.value)).toEqual(['passive', 'balanced', 'aggressive']);
    expect(v.choices[0]!.options.map((o) => o.marks)).toEqual(['Hits ↓ · Takeaways ↓ · PIM ↓ · SA ↑', '', 'Hits ↑ · Takeaways ↑ · Shots ↑ · SA ↓ · PIM ↑ · GA ↑']);
    expect('shiftNote' in v).toBe(false);
  });
  it('no offered option only costs goals: a goals-against rise or goals-for fall needs a gain on the goal side (goals or shots)', () => {
    for (const c of TACTIC_CHOICES) for (const o of c.options) {
      const worse = o.claims.some((x) => (x.stat === 'goalsAgainst' && x.dir === 'up') || (x.stat === 'goalsFor' && x.dir === 'down'));
      const better = o.claims.some((x) => (x.stat === 'goalsFor' && x.dir === 'up') || (x.stat === 'goalsAgainst' && x.dir === 'down') || (x.stat === 'shotsFor' && x.dir === 'up') || (x.stat === 'shotsAgainst' && x.dir === 'down'));
      const drawn = view(null).choices.find((v) => v.key === c.key)?.options.some((d) => d.value === o.value) ?? false;
      if (drawn && o.value !== c.default) expect(!worse || better, `${c.key} ${o.value}`).toBe(true);
    }
  });
  it('a saved value that is no longer drawn still shows, with the default beside it', () => {
    const v = view({ forecheck: 'balanced', defence: 'pressure', shiftSeconds: { forwards: 45, defence: 55 } });
    expect(v.own).toMatchObject({ defence: 'pressure', shiftSeconds: { forwards: 45, defence: 55 } });
    const d = v.choices.find((c) => c.key === 'defence')!;
    expect(d.options.map((o) => o.value).sort()).toEqual(['collapse', 'pressure']);
  });
});

describe('the numbers on a Lines chip', () => {
  it('a skater carries his GP, G and A from the Stats page, a goalie his wins and save %, zero before a game', () => {
    const { handler, call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const v0 = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    expect(v0.skaters.every((o) => o.gp === 0 && o.g === 0 && o.a === 0)).toBe(true);
    expect(v0.goalies.every((o) => o.gp === 0 && o.wins === 0 && o.svPct === '')).toBe(true);
    call({ type: 'sim', stop: 'week' });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const st = handler.state()!;
    const tot = new Map(skaterTotals(st, { club: 'VAN' }).map((x) => [x.id, x]));
    expect(tot.size).toBeGreaterThan(10);
    for (const o of v.skaters) {
      const t = tot.get(o.id);
      expect([o.gp, o.g, o.a]).toEqual(t === undefined ? [0, 0, 0] : [t.gp, t.g, t.a]);
    }
    expect(v.skaters.some((o) => o.gp > 0 && o.g + o.a > 0)).toBe(true);
    const played = v.goalies.filter((o) => o.gp > 0);
    expect(played.length).toBeGreaterThan(0);
    for (const o of played) {
      expect(o.svPct).toMatch(/^\.\d{3}$|^1\.000$/);
      expect(o.wins).toBeGreaterThanOrEqual(0);
    }
  });
  it('the contract: years left count this season as 1, expiry as filed, null with none', () => {
    const { handler, call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const st = handler.state()!;
    const club = st.clubs.find((c) => c.id === 'VAN')!;
    const start = Number(st.season.slice(0, 4));
    let ending = 0;
    for (const o of [...v.skaters, ...v.goalies]) {
      const p = club.players.find((x) => x.id === o.id)!;
      if (p.contract === null || p.contract === undefined) { expect(o.contract).toBeNull(); continue; }
      expect(o.contract).toEqual({ capHit: p.contract.capHit, yearsLeft: Number(p.contract.through.slice(0, 4)) - start + 1, expiry: p.contract.expiry });
      if (o.contract!.yearsLeft === 1) ending++;
    }
    expect(ending).toBeGreaterThan(0);
  });
  it('a man with no contract has none in the option', () => {
    const { handler, call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const st = handler.state()!;
    const club = st.clubs.find((c) => c.id === 'VAN')!;
    const id = club.players.find((p) => p.position !== 'G')!.id;
    const bare = { ...st, clubs: st.clubs.map((c) => (c.id !== 'VAN' ? c : { ...c, players: c.players.map((p) => (p.id === id ? { ...p, contract: null } : p)) })) };
    call({ type: 'load', json: JSON.stringify(bare) } as never);
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    expect(v.skaters.find((o) => o.id === id)!.contract).toBeNull();
  });
});

describe('the age on a Lines chip', () => {
  it('every option carries the age of the man in the league', () => {
    const { handler, call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
    const club = handler.state()!.clubs.find((c) => c.id === 'VAN')!;
    for (const o of [...v.skaters, ...v.goalies]) expect(o.age).toBe((club.players.find((p) => p.id === o.id) as unknown as { age: number }).age);
    expect(v.skaters.every((o) => o.age >= 17 && o.age <= 45)).toBe(true);
  });
});

describe('years left on a chip through the summer', () => {
  it('a man re-signed for N years shows N in the off-season; three years left in-season is two in the off-season and two after the next season starts', () => {
    const { handler, call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 });
    const left = (id: string) => {
      const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } });
      return [...v.skaters, ...v.goalies].find((o) => o.id === id)?.contract?.yearsLeft;
    };
    const club = () => handler.state()!.clubs.find((c) => c.id === 'VAN')!;
    // Three seasons left, named by their own season list, not by the chip's arithmetic.
    const three = club().players.filter((p) => p.contract !== null && p.contract.years.length === 3).map((p) => p.id);
    expect(three.length).toBeGreaterThan(0);
    for (const id of three) expect(left(id)).toBe(3);
    call({ type: 'sim', stop: 'seasonEnd' });
    call({ type: 'sim', stop: 'end' });
    call({ type: 'draftSim', until: 'end' });
    call({ type: 'autoContracts', on: true });
    call({ type: 'marketSim' });
    const st = handler.state()!;
    expect(st.offseason).not.toBeNull();
    const signed = st.offseason!.resigned.filter((r) => r.club === 'VAN');
    expect(signed.length).toBeGreaterThan(0);
    for (const r of signed) expect(left(r.id), r.name).toBe(r.years);
    const kept = three.filter((id) => club().players.some((p) => p.id === id));
    expect(kept.length).toBeGreaterThan(0);
    for (const id of kept) expect(left(id)).toBe(2);
    call({ type: 'nextSeason' });
    for (const id of kept.filter((k) => club().players.some((p) => p.id === k))) expect(left(id)).toBe(2);
  });
});

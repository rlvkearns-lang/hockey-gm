/**
 * The growth view-models: potential and trend on the roster, the lines and the player page, the rating rows' outline
 * values and the off-season view. Hidden values (`dev`, ceilings, habits) never reach a view-model.
 */
import { describe, expect, it } from 'vitest';
import { newLeague, type LeagueFile, type LeagueState } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, LinesView, OffseasonView, PlayerView, Request, RosterView, Summary } from './protocol';
import { createHandler } from './worker';
import { SKATER_ATTRS } from '@hockey/engine';
import { attributePotentials, potentialOf, trendOf } from './views-growth';

const FILE = leagueJson as unknown as LeagueFile;
const HIDDEN = /"(dev|ceil|ceiling|habits|habitLine)"\s*:/;

function setup() {
  const handler = createHandler(undefined, FILE);
  let id = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}
const get = <T,>(call: <U>(m: Request) => U, view: unknown): T => call<T>({ type: 'get', view } as never);

describe('potential and trend on the rows', () => {
  const { call } = setup();
  call({ type: 'new', club: 'TOR', seed: 3 });
  const rows = FILE.clubs.flatMap((c) => get<RosterView>(call, { kind: 'roster', club: c.id }).rows);

  it('a 20-year-old has a potential with a range, a 30-year-old a locked one without', () => {
    const young = rows.find((r) => r.age === 20)!;
    expect(young.potential).not.toBeNull();
    expect(young.potential!.locked).toBe(false);
    expect(young.potential!.range).not.toBeNull();
    const [lo, hi] = young.potential!.range!;
    expect(Number.isInteger(lo) && Number.isInteger(hi) && hi >= lo).toBe(true);
    expect(['high', 'medium', 'low']).toContain(young.potential!.sure);
    const old = rows.find((r) => r.age === 30)!;
    expect(old.potential).toMatchObject({ locked: true, range: null, sure: null });
    expect(old.potential!.stars).toBeGreaterThan(0);
    expect(old.trend).toBeNull();
  });

  it('every row of every view has one, and the lines and the player page carry the same', () => {
    expect(rows.every((r) => r.potential !== null)).toBe(true);
    const lines = get<LinesView>(call, { kind: 'lines' });
    const mine = get<RosterView>(call, { kind: 'roster' }).rows;
    for (const o of [...lines.skaters, ...lines.goalies]) {
      expect(o.potential).toEqual(mine.find((r) => r.id === o.id)!.potential);
      expect(o).toHaveProperty('trend');
    }
    const young = rows.find((r) => r.age === 20)!;
    const pv = get<PlayerView>(call, { kind: 'player', id: young.id });
    expect(pv.potential).toEqual(young.potential);
    expect(pv.trend).toBeNull();
  });

  it('a rating row has a whole-number outline above its value, or null; null for a locked man', () => {
    const young = rows.find((r) => r.age === 20 && r.position !== 'G')!;
    const pv = get<PlayerView>(call, { kind: 'player', id: young.id });
    const items = pv.ratings.flatMap((g) => g.items);
    expect(items.some((i) => i.potential !== null)).toBe(true);
    for (const i of items) {
      expect(i).toHaveProperty('potential');
      if (i.potential !== null) { expect(Number.isInteger(i.potential)).toBe(true); expect(i.potential).toBeGreaterThan(i.value); }
    }
    const old = rows.find((r) => r.age === 30 && r.position !== 'G')!;
    expect(get<PlayerView>(call, { kind: 'player', id: old.id }).ratings.flatMap((g) => g.items).every((i) => i.potential === null)).toBe(true);
  });

  it('a rating row is null when his estimate is not above the value (forced)', () => {
    const st = newLeague(FILE, 'TOR', 1, { growth: true });
    const p = st.clubs[0]!.players.find((q) => q.position !== 'G' && !st.shown[q.id]!.locked)!;
    const pot = SKATER_ATTRS.map((k) => p.attrs[k]);
    const forced: LeagueState = { ...st, shown: { ...st.shown, [p.id]: { ...st.shown[p.id]!, pot } } };
    expect(attributePotentials(forced, p).size).toBe(0);
    pot[0] = p.attrs[SKATER_ATTRS[0]!] + 5;
    expect([...attributePotentials(forced, p).keys()]).toEqual([SKATER_ATTRS[0]]);
    const low = { ...forced, shown: { ...forced.shown, [p.id]: { ...forced.shown[p.id]!, pot: SKATER_ATTRS.map((k) => p.attrs[k] - 3) } } };
    expect(attributePotentials(low, p).size).toBe(0);
  });

  it('a goalie has outline values too', () => {
    const g = rows.find((r) => r.position === 'G' && r.potential !== null && !r.potential.locked)!;
    expect(g).toBeDefined();
    const items = get<PlayerView>(call, { kind: 'player', id: g.id }).ratings.flatMap((x) => x.items);
    expect(items.some((i) => i.potential !== null)).toBe(true);
  });
});

describe('the trend mark', () => {
  const base = newLeague(FILE, 'TOR', 1, { growth: true });
  const p = base.clubs[0]!.players[0]!;
  const withTrend = (day: number, was: number, now: number): LeagueState =>
    ({ ...base, day, trend: { day: 40, overall: { [p.id]: was } }, clubs: base.clubs.map((c, i) => (i === 0 ? { ...c, players: c.players.map((q, j) => (j === 0 ? { ...q, overall: now } : q)) } : c)) });
  it('is up only when the whole-number overall rose and the step is within 30 days', () => {
    expect(trendOf(withTrend(50, 70.4, 71.6), p.id)).toBe('up');
    expect(trendOf(withTrend(70, 70.4, 71.6), p.id)).toBe('up');
    expect(trendOf(withTrend(71, 70.4, 71.6), p.id)).toBeNull();
    expect(trendOf(withTrend(50, 70.6, 71.4), p.id)).toBeNull();
    expect(trendOf(withTrend(50, 72.4, 70.6), p.id)).toBe('down');
    expect(trendOf(withTrend(50, 70, 70), p.id)).toBeNull();
  });
  it('is null with no step yet, for a man the step did not know, and with growth off', () => {
    expect(trendOf(base, p.id)).toBeNull();
    expect(trendOf({ ...withTrend(50, 70, 75), trend: { day: 40, overall: {} } }, p.id)).toBeNull();
    expect(trendOf({ ...withTrend(50, 70, 75), growth: false }, p.id)).toBeNull();
  });
  it('rides on the roster row', () => {
    const { handler, call } = setup();
    call({ type: 'new', club: 'TOR', seed: 3 });
    const st = handler.state()!;
    const id = st.clubs.find((c) => c.id === 'TOR')!.players[0]!.id;
    const q = st.clubs.find((c) => c.id === 'TOR')!.players[0]!;
    const forced: LeagueState = { ...st, day: 50, trend: { day: 40, overall: { [id]: q.overall - 3 } } };
    // Replace the worker's state through a save round trip.
    call({ type: 'load', json: JSON.stringify(forced) });
    const row = get<RosterView>(call, { kind: 'roster' }).rows.find((r) => r.id === id)!;
    expect(row.trend).toBe('up');
  });
});

describe('growth off', () => {
  it('has no potential and no trend anywhere', () => {
    const { call } = setup();
    call({ type: 'load', json: JSON.stringify(newLeague(FILE, 'TOR', 2)) });
    const r = get<RosterView>(call, { kind: 'roster' });
    expect(r.rows.every((x) => x.potential === null && x.trend === null)).toBe(true);
    const pv = get<PlayerView>(call, { kind: 'player', id: r.rows[0]!.id });
    expect(pv.potential).toBeNull();
    expect(pv.ratings.flatMap((g) => g.items).every((i) => i.potential === null)).toBe(true);
  });
});

describe('the off-season view and hidden values', () => {
  const { handler, call } = setup();
  call({ type: 'new', club: 'TOR', seed: 4 });
  const reply = call<{ summary: Summary }>({ type: 'sim', stop: 'end' });
  // The season closes with the draft open; the staff run it for the summer's new players to be there.
  call({ type: 'draftSim', until: 'end' });
  call({ type: 'marketSim' });
  const st = handler.state()!;
  const o = get<OffseasonView>(call, { kind: 'offseason' });

  it('names the season, the next one, the finalists and the team\'s year', () => {
    expect(reply.summary.phase).toBe('offseason');
    expect(o.season).toBe('2026-27');
    expect(o.next).toBe('2027-28');
    expect(o.champion.id).toBe(st.offseason!.champion);
    expect(o.finalist.id).toBe(st.offseason!.finalist);
    expect(o.club.record).toMatch(/^\d+-\d+-\d+$/);
    expect(o.club.rank).toMatch(/^\d+(st|nd|rd|th) [A-Z][a-z]+$/);
    expect(o.club.rank).toContain(st.clubs.find((c) => c.id === 'TOR')!.division);
    expect(o.club.playoffs.length).toBeGreaterThan(0);
  });
  it('lists only the user\'s rookies and re-signings, and marks his retired men', () => {
    const all = st.offseason!;
    expect(all.rookies.some((r) => r.club !== 'TOR')).toBe(true);
    expect(o.rookies.length).toBe(all.rookies.filter((r) => r.club === 'TOR').length);
    const mine = new Set(st.clubs.find((c) => c.id === 'TOR')!.players.map((p) => p.id));
    for (const r of o.rookies) { expect(mine.has(r.id)).toBe(true); expect(r.potential).toBeDefined(); expect(Number.isInteger(r.overall)).toBe(true); }
    for (const r of o.resigned) expect(mine.has(r.id) || all.resigned.some((x) => x.id === r.id && x.club === 'TOR')).toBe(true);
    expect(o.resigned.length).toBe(all.resigned.filter((r) => r.club === 'TOR').length);
    expect(o.retired.length).toBe(all.retired.length);
    expect(o.retired.some((r) => !r.mine)).toBe(true);
    for (const r of o.retired) expect(r.mine).toBe(all.retired.find((x) => x.id === r.id)!.club === 'TOR');
    for (const r of o.retired) { const l = all.retired.find((x) => x.id === r.id)!.last!; expect(r.last).toEqual({ gp: l.gp, g: l.g, a: l.a, p: l.p }); }
    expect(o.risers.length).toBeLessThanOrEqual(5);
    for (const m of o.risers) expect(m.to).toBeGreaterThan(m.from);
    for (const m of o.fallers) expect(m.to).toBeLessThan(m.from);
  });
  it('no view carries a hidden value, in the off-season or after the next season starts', () => {
    const views: unknown[] = [
      get(call, { kind: 'summary' }), get(call, { kind: 'home' }), get(call, { kind: 'offseason' }), get(call, { kind: 'lines' }), get(call, { kind: 'roster' }),
      get(call, { kind: 'roster', club: 'MTL' }), get(call, { kind: 'player', id: o.rookies[0]?.id ?? st.clubs[0]!.players[0]!.id }),
    ];
    for (const v of views) expect(JSON.stringify(v)).not.toMatch(HIDDEN);
    call({ type: 'draftSim', until: 'end' });
    call({ type: 'marketSim' });
    call({ type: 'nextSeason' });
    for (const v of [get(call, { kind: 'summary' }), get(call, { kind: 'home' }), get(call, { kind: 'lines' }), get(call, { kind: 'roster' }), get(call, { kind: 'player', id: st.clubs[0]!.players[0]!.id })]) expect(JSON.stringify(v)).not.toMatch(HIDDEN);
  });
  it('the offseason view is refused outside the off-season', () => {
    expect(() => get(call, { kind: 'offseason' })).toThrow(/off-season/);
  });
});

describe('potentialOf never reads below where he stands', () => {
  it('a man whose overall passed his shown potential shows the stars and tier of his overall and a range from it', () => {
    const st = newLeague(FILE, 'TOR', 3, { growth: true });
    const club = st.clubs.find((c) => c.id === 'TOR')!;
    const man = club.players.find((p) => p.position === 'C' && st.shown[p.id]?.locked === false) ?? club.players.find((p) => st.shown[p.id]?.locked === false)!;
    const up = { ...man, overall: 91.4, position: 'C' as const };
    const grown: LeagueState = {
      ...st,
      clubs: st.clubs.map((c) => (c.id === 'TOR' ? { ...c, players: c.players.map((p) => (p.id === man.id ? up : p)) } : c)),
      shown: { ...st.shown, [man.id]: { ...st.shown[man.id]!, stars: 3, tier: 'Top 9', range: [78.2, 84.6], locked: false } },
    };
    const x = potentialOf(grown, man.id)!;
    expect(x.stars).toBeGreaterThanOrEqual(4.5);
    expect(x.tier).toBe('Elite');
    expect(x.range).toEqual([91, 91]);
    // A shown potential above his overall is untouched.
    const low = { ...grown, shown: { ...grown.shown, [man.id]: { ...grown.shown[man.id]!, stars: 5, tier: 'Franchise' as const, range: [95.2, 98.4] as [number, number] } } };
    expect(potentialOf(low, man.id)).toMatchObject({ stars: 5, tier: 'Franchise' as const, range: [95, 98] });
  });
});

/** What an asset is worth: one value for any player, pick or prospect, by the team looking. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { draftSim, newLeague, openSummer, setDraftAuto, simUntil, TUNING, type DraftState, type LeaguePlayer, type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import * as api from '../src/index';
import { flatContract } from '../src/labels';
import { formFactor } from '../src/trade-form';
import { assetValue, directionIn, expectedSlot, fills, needsOf, pickValue, plainValue, playerValue, prospectValue, seasonShareLeft, springValue } from '../src/trade-value';
import { publicScore } from '../src/prospects';
import { marketHit, directionOf, directionsOf, marketShare, minimumHit } from '../src/value';
import { nextUpper, upperFor } from '../src/market';
import { addDays } from '../src/util';
import { fakeSim, leagueFile, picksFile } from './helpers';

const T = TUNING.trade;
const file = prospectsJson as unknown as ProspectsFile;
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true, trades: true, picks: picksFile() });

/** Points at an overall slot: straight lines between the knots. */
function points(slot: number): number {
  const k = T.slots;
  if (slot <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) if (slot <= k[i]![0]) { const [x0, y0] = k[i - 1]!, [x1, y1] = k[i]!; return y0 + ((y1 - y0) * (slot - x0)) / (x1 - x0); }
  return k[k.length - 1]![1];
}

let st: LeagueState;
let half: LeagueState;
beforeAll(() => {
  st = mk();
  half = simUntil(mk(), fakeSim(), { date: mk().schedule[960]!.date }, () => {});
}, 120000);

const club = (s: LeagueState, id: string) => s.clubs.find((c) => c.id === id)!;
const best = (s: LeagueState, id: string, group: 'F' | 'D' | 'G' = 'F'): LeaguePlayer =>
  club(s, id).players.filter((p) => (group === 'G' ? p.position === 'G' : group === 'D' ? p.position === 'LD' || p.position === 'RD' : p.position !== 'G' && p.position !== 'LD' && p.position !== 'RD')).sort((a, b) => b.overall - a.overall)[0]!;
const teamWith = (s: LeagueState, d: string, not?: string): string => {
  const ds = directionsOf(s);
  const id = s.clubs.map((c) => c.id).find((x) => ds[x] === d && x !== not);
  if (id === undefined) throw new Error('no team is ' + d);
  return id;
};
/** A draft object whose pick `n` (1-based, overall) belongs to team `ids[n-1 mod 32]`; for a pick whose real overall is known. */
function withDraft(s: LeagueState, order: string[]): LeagueState {
  const picks = Array.from({ length: 224 }, (_, i) => ({ round: Math.floor(i / 32) + 1, overall: i + 1, club: order[i % 32]!, prospect: null }));
  const draft: DraftState = { year: api.draftYear(s), lottery: [], picks, at: 0, auto: false, done: false };
  return { ...s, draft };
}
const pickOf = (s: LeagueState, round: number, original: string, year = api.draftYear(s)) => ({ year, round, original });

describe('a pick', () => {
  it('a pick in the middle of the first round is 42.5 to a bubble team', () => {
    const ids = st.clubs.map((c) => c.id);
    const s = withDraft(st, ids);
    const bubble = teamWith(s, 'bubble');
    // Overall 16 belongs to ids[15]: its own owner is whoever owns it; value reads the pick, not the owner.
    const v = pickValue(s, bubble, { ...pickOf(s, 1, ids[15]!), owner: ids[15]! });
    expect(Math.abs(v - 42.5)).toBeLessThan(0.5);
    expect(expectedSlot(s, { ...pickOf(s, 1, ids[15]!), owner: ids[15]! })).toBe(16);
  });

  it('the first pick is worth more than the eleventh and twelfth together', () => {
    const ids = st.clubs.map((c) => c.id);
    const s = withDraft(st, ids);
    const d = teamWith(s, 'bubble');
    const val = (n: number) => pickValue(s, d, { ...pickOf(s, 1, ids[n - 1]!), owner: ids[n - 1]! });
    expect(val(1)).toBeGreaterThan(val(11) + val(12));
  });

  it('picks fall with the slot and with years away', () => {
    const ids = st.clubs.map((c) => c.id);
    const s = withDraft(st, ids);
    const d = teamWith(s, 'bubble');
    const val = (n: number, round = 1) => pickValue(s, d, { ...pickOf(s, round, ids[n - 1]!), owner: ids[n - 1]! });
    for (let n = 1; n < 32; n++) expect(val(n)).toBeGreaterThan(val(n + 1));
    expect(val(32)).toBeGreaterThan(val(1, 2));
    expect(val(1, 2)).toBeGreaterThan(val(1, 4));
    // The same team's pick a year and two years further out is worth less (pulled to the middle, and discounted).
    const year = api.draftYear(st);
    const next = pickValue(st, d, { year: year + 1, round: 1, original: ids[0]!, owner: ids[0]! });
    const far = pickValue(st, d, { year: year + 2, round: 1, original: ids[0]!, owner: ids[0]! });
    const now = pickValue(st, d, { year, round: 1, original: ids[0]!, owner: ids[0]! });
    expect(now).toBeGreaterThan(next);
    expect(next).toBeGreaterThan(far);
    // A pick that is already used is no asset.
    const used = { ...s, draft: { ...s.draft!, picks: s.draft!.picks.map((p, i) => (i === 0 ? { ...p, prospect: 'x' } : p)) } };
    expect(() => assetValue(used, d, { kind: 'pick', ...pickOf(used, 1, ids[0]!) })).toThrow('Gone');
  });

  it("a team's pick is expected lower when the team is good", () => {
    const rows = half.clubs.map((c) => ({ id: c.id, pct: (2 * half.records[c.id]!.w + half.records[c.id]!.otl) / (2 * half.records[c.id]!.gp) }));
    expect(half.records[rows[0]!.id]!.gp).toBeGreaterThanOrEqual(T.paceGames);
    rows.sort((a, b) => b.pct - a.pct);
    const lead = rows[0]!.id, last = rows[rows.length - 1]!.id;
    const year = api.draftYear(half);
    const slot = (id: string) => expectedSlot(half, { year, round: 1, original: id, owner: id });
    expect(slot(lead)).toBeGreaterThan(slot(last));
    expect(slot(lead)).toBe(32);
    expect(slot(last)).toBe(1);
    // Early in the season the pace says little: every team is near the middle.
    expect(slot(lead)).toBeLessThan(32 + 1);
    const fresh = [...st.clubs.keys()].map((i) => expectedSlot(st, { year, round: 1, original: st.clubs[i]!.id, owner: st.clubs[i]!.id }));
    expect(Math.max(...fresh) - Math.min(...fresh)).toBeLessThan(1);
  });
});

describe('where a pick starts', () => {
  const entry = (s: LeagueState, worstFirst: string[]) => ({ season: '2025-26', champion: worstFirst[31]!, finalist: worstFirst[30]!, clubs: worstFirst.map((id, i) => ({ id, w: i, l: 0, otl: 0, pts: i })), scorers: [], retired: [] as string[] });
  const ids = (): string[] => st.clubs.map((c) => c.id);
  const slot = (s: LeagueState, id: string, year = api.draftYear(s)) => expectedSlot(s, { year, round: 1, original: id, owner: id });

  it("on opening night last year's worst team's pick is expected earlier than the best team's", () => {
    const order = ids();
    const s = { ...st, history: [entry(st, order)] };
    expect(slot(s, order[0]!)).toBeCloseTo(16.5 + (1 - 16.5) * (1 - T.pull), 9);
    expect(slot(s, order[31]!)).toBeCloseTo(16.5 + (32 - 16.5) * (1 - T.pull), 9);
    expect(slot(s, order[0]!)).toBeLessThan(slot(s, order[31]!));
    // A year further out is pulled half-way again.
    expect(slot(s, order[0]!, api.draftYear(s) + 1)).toBeCloseTo(16.5 + (slot(s, order[0]!) - 16.5) * (1 - T.pull), 9);
  });

  it('after thirty games only this season counts', () => {
    const order = ids();
    const records = Object.fromEntries(order.map((id, i) => [id, { ...st.records[id]!, gp: T.paceGames, w: 31 - i, l: i, otl: 0 }]));
    // Last year the order was the other way round: it must make no difference.
    const s = { ...st, records, history: [entry(st, order.slice().reverse())] };
    expect(slot(s, order[31]!)).toBeCloseTo(1, 9);
    expect(slot(s, order[0]!)).toBeCloseTo(32, 9);
    // Fifteen games: half of the way from the start to the pace.
    const half15 = { ...s, records: Object.fromEntries(order.map((id) => [id, { ...records[id]!, gp: 15 }])) };
    const start = 16.5 + (1 - 16.5) * (1 - T.pull);
    expect(slot(half15, order[31]!)).toBeCloseTo(start + (1 - start) * 0.5, 9);
  });
});

describe('a player', () => {
  const id = 'TOR';
  const base = (): LeaguePlayer => ({ ...best(st, id), overall: 85, age: 27, contract: null });
  const fair = (p: LeaguePlayer, years: number, factor = 1): LeaguePlayer => ({ ...p, contract: flatContract(st.season, years, Math.round((marketHit(p, st, upperFor(st)) * factor) / 25_000) * 25_000, 'UFA') });
  const looker = (): string => teamWith(st, 'bubble');

  it('better never costs less; a longer fair deal is worth more; a heavier deal is worth less', () => {
    const t = looker();
    const p = base();
    const worse = fair({ ...p, overall: 80 }, 4), better = fair({ ...p, overall: 88 }, 4);
    expect(playerValue(st, t, better)).toBeGreaterThanOrEqual(playerValue(st, t, worse));
    expect(playerValue(st, t, fair(p, 5))).toBeGreaterThan(playerValue(st, t, fair(p, 2)));
    expect(playerValue(st, t, fair(p, 4, 1.5))).toBeLessThan(playerValue(st, t, fair(p, 4, 1)));
  });

  it('an old man on a heavy deal is worth less than nothing', () => {
    const t = looker();
    const p = { ...base(), age: 35, overall: 80 };
    const v = playerValue(st, t, fair(p, 3, 3));
    expect(v).toBeLessThan(0);
  });

  it('a depth man is worth little', () => {
    // The market prices a 72 near the minimum at some positions only (RW and LD here); at C, LW and RD a 72 is a $3M man.
    const min = minimumHit(upperFor(st));
    const all = st.clubs.flatMap((c) => c.players);
    for (const pos of ['RW', 'LD']) {
      const p = { ...all.find((x) => x.position === pos)!, overall: 72, age: 27 };
      const q = { ...p, contract: flatContract(st.season, 1, min, 'UFA') };
      const ds = directionsOf(st);
      const teams = st.clubs.map((c) => c.id).filter((id) => ds[id] === 'bubble' && !fills(st, id, q));
      expect(teams.length).toBeGreaterThan(0);
      for (const id of teams) expect(Math.abs(playerValue(st, id, q))).toBeLessThan(8);
    }
  });

  it('a man whose market is the minimum is worth about nothing', () => {
    const min = minimumHit(upperFor(st));
    const p = { ...base(), overall: 60, contract: flatContract(st.season, 2, min, 'UFA') };
    expect(Math.abs(playerValue(st, looker(), p))).toBeLessThan(3);
  });

  it('a contender pays more for a rental than a rebuilder, and less for a pick', () => {
    // Late in the season (about 60 games played): the mean over each direction's teams, so one team's own error cannot decide it.
    expect(seasonShareLeft(half)).toBeLessThan(0.4);
    expect(seasonShareLeft(half)).toBeGreaterThan(0);
    const ds = directionsOf(half);
    const ids = (f: (d: string) => boolean) => half.clubs.map((c) => c.id).filter((id) => f(ds[id]!));
    const contenders = ids((d) => d === 'contending'), sellers = ids((d) => d === 'rebuilding' || d === 'retooling');
    expect(contenders.length).toBeGreaterThan(3);
    expect(sellers.length).toBeGreaterThan(3);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const p = { ...best(half, 'TOR'), overall: 88, age: 27 };
    const rental = { ...p, contract: flatContract(half.season, 1, Math.round((marketHit(p, half, upperFor(half))) / 25_000) * 25_000, 'UFA') };
    const value = (list: string[]) => mean(list.map((id) => playerValue(half, id, rental)));
    expect(value(contenders)).toBeGreaterThan(value(sellers));
    const pick = { year: api.draftYear(half), round: 1, original: half.clubs[0]!.id, owner: half.clubs[0]!.id };
    expect(mean(contenders.map((id) => pickValue(half, id, pick)))).toBeLessThan(mean(sellers.map((id) => pickValue(half, id, pick))));
  });

  it('kept salary raises his value to the taker', () => {
    const t = looker();
    const heavy = fair(base(), 4, 1.8);
    expect(playerValue(st, t, heavy, 0.5)).toBeGreaterThan(playerValue(st, t, heavy, 0));
    expect(playerValue(st, t, heavy, 0.25)).toBeGreaterThan(playerValue(st, t, heavy, 0));
    expect(playerValue(st, t, heavy, 0.5)).toBeGreaterThan(playerValue(st, t, heavy, 0.25));
  });

  it('a man with no contract left is worth nothing, in the season and in the summer', () => {
    const t = looker();
    expect(playerValue(st, t, { ...base(), contract: null })).toBe(0);
    const summer = { ...st, offseason: {} as LeagueState['offseason'] };
    expect(playerValue(summer, t, { ...fair(base(), 3), expiring: true })).toBe(0);
    expect(playerValue(summer, t, fair(base(), 3))).toBeGreaterThan(0);
    expect(seasonShareLeft(summer)).toBe(1);
  });

  it('the share of the season left falls with the games played and is nothing in the playoffs', () => {
    expect(seasonShareLeft(st)).toBe(1);
    const left = seasonShareLeft(half);
    expect(left).toBeGreaterThan(0.1);
    expect(left).toBeLessThan(0.4);
    expect(seasonShareLeft({ ...half, phase: 'playoffs' })).toBe(0);
  });

  it('a need adds the share to a man who fills it', () => {
    const t = teamWith(st, 'contending');
    const goalies = (s: LeagueState, overall: number): LeagueState => ({ ...s, clubs: s.clubs.map((c) => (c.id === t ? { ...c, players: c.players.map((p) => (p.position === 'G' ? { ...p, overall } : p)) } : c)) });
    const weak = goalies(st, 60), strong = goalies(st, 90);
    expect(directionOf(weak, t)).toBe(directionOf(strong, t));
    expect(needsOf(weak, t)).toContain('G1');
    expect(needsOf(strong, t)).not.toContain('G1');
    const other = st.clubs.map((c) => c.id).find((x) => x !== t)!;
    const g = fair({ ...best(st, other, 'G'), overall: 88, age: 27 }, 3);
    expect(fills(weak, t, g)).toBe(true);
    expect(fills(strong, t, g)).toBe(false);
    expect(playerValue(weak, t, g) / playerValue(strong, t, g)).toBeCloseTo(1 + T.need, 9);
  });
});

describe('a rebuilding team and speed', () => {
  it('a rebuilding team pays nothing extra for a need', () => {
    const ds = directionsOf(st);
    const goalies = (s: LeagueState, t: string, overall: number): LeagueState => ({ ...s, clubs: s.clubs.map((c) => (c.id === t ? { ...c, players: c.players.map((p) => (p.position === 'G' ? { ...p, overall } : p)) } : c)) });
    const t = st.clubs.map((c) => c.id).find((id) => ds[id] === 'rebuilding')!;
    const weak = goalies(st, t, 55), strong = goalies(st, t, 90);
    expect(directionOf(weak, t)).toBe('rebuilding');
    expect(directionOf(strong, t)).toBe('rebuilding');
    const other = st.clubs.map((c) => c.id).find((x) => x !== t)!;
    const g = { ...best(st, other, 'G'), overall: 88, age: 27, contract: flatContract(st.season, 3, 5_000_000, 'UFA') };
    expect(fills(weak, t, g)).toBe(true);
    expect(fills(strong, t, g)).toBe(false);
    expect(playerValue(weak, t, g)).toBe(playerValue(strong, t, g));
  });

  it('a thousand values on one state are quick', () => {
    const ids = st.clubs.flatMap((c) => c.players).map((p) => p.id);
    const team = st.clubs[3]!.id;
    assetValue(st, team, { kind: 'player', id: ids[0]! });
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) assetValue(st, team, { kind: 'player', id: ids[i % ids.length]! });
    expect(performance.now() - t0).toBeLessThan(300);
  });
});

describe('a prospect', () => {
  it('a prospect is worth what his rank says, and 10% more to his own team', () => {
    const held = st.prospects!.filter((p) => p.club !== null);
    const own = held.find((p) => p.club === 'TOR')!;
    const d = directionOf(st, 'TOR');
    // His own team: the points of his slot, times its later weight, times the lift.
    const v = prospectValue(st, 'TOR', own);
    const asOther = v / T.ownProspect;
    expect(v).toBeGreaterThan(0);
    // Rank by the public's score among men with a team.
    const pub = (x: Prospect): number => publicScore(st, x);
    const rankOf = (pr: Prospect): number => held.filter((q) => pub(q) > pub(pr) || (pub(q) === pub(pr) && q.id < pr.id)).length + 1;
    const slotOf = (pr: Prospect): number => 1 + (rankOf(pr) - 1) * T.prospectSlot;
    expect(Math.abs(v - points(slotOf(own)) * T.later[d] * T.ownProspect)).toBeLessThan(1e-6);
    expect(asOther).toBeCloseTo(points(slotOf(own)) * T.later[d], 6);
    // A better prospect never costs less to the same team.
    const ranked = held.slice().sort((a, b) => pub(b) - pub(a));
    const top = ranked[0]!, mid = ranked[Math.floor(ranked.length / 2)]!;
    const other = st.clubs.map((c) => c.id).find((x) => x !== top.club && x !== mid.club)!;
    expect(prospectValue(st, other, top)).toBeGreaterThan(prospectValue(st, other, mid));
    // Another team's read stays within 8% of the plain figure.
    const plain = plainValue(st, { kind: 'prospect', id: top.id });
    const o = prospectValue(st, other, top) / (plain * T.later[directionOf(st, other)]);
    expect(o).toBeGreaterThan(0.92 - 1e-9);
    expect(o).toBeLessThan(1.08 + 1e-9);
  });
});

describe('needs', () => {
  it('needs name the weak slots', () => {
    const t = 'TOR';
    const weak = { ...st, clubs: st.clubs.map((c) => (c.id === t ? { ...c, players: c.players.map((p) => (p.position === 'G' ? { ...p, overall: 60 } : p)) } : c)) };
    expect(needsOf(weak, t)).toContain('G1');
    expect(needsOf(weak, t)).toContain('G2');
    const all = st.clubs.map((c) => needsOf(st, c.id));
    for (const n of all) for (const x of n) expect(['F1', 'F2', 'D1', 'D2', 'G1', 'G2', 'picks']).toContain(x);
    // Ten teams are the lowest at each slot.
    for (const slot of ['F1', 'F2', 'D1', 'D2', 'G1', 'G2'] as const) expect(all.filter((n) => n.includes(slot)).length).toBe(10);
    // A rebuilding team needs picks, no other does.
    const ds = directionsOf(st);
    st.clubs.forEach((c, i) => expect(all[i]!.includes('picks')).toBe(ds[c.id] === 'rebuilding'));
  });
});

describe('steady values', () => {
  it('values are steady', () => {
    const own = st.prospects!.find((p) => p.club === 'TOR')!;
    const p = best(st, 'EDM');
    expect(prospectValue(st, 'BOS', own)).toBe(prospectValue(mk(), 'BOS', own));
    expect(assetValue(st, 'BOS', { kind: 'player', id: p.id })).toBe(assetValue(mk(), 'BOS', { kind: 'player', id: p.id }));
    const a = prospectValue(st, 'BOS', own), b = prospectValue(st, 'CHI', own);
    // Different teams, different read (direction and the team's own error).
    const ds = directionsOf(st);
    const unlike = st.clubs.map((c) => c.id).filter((x) => x !== 'TOR' && x !== 'BOS');
    const seen = new Set(unlike.map((x) => prospectValue(st, x, own)));
    expect(seen.size).toBeGreaterThan(1);
    expect(a === b && ds.BOS === ds.CHI).toBe(false);
    expect(() => assetValue(st, 'BOS', { kind: 'player', id: 'nobody' })).toThrow('Gone');
    expect(() => assetValue(st, 'BOS', { kind: 'prospect', id: 'nobody' })).toThrow('Gone');
    expect(() => assetValue(st, 'BOS', { kind: 'pick', year: 1999, round: 1, original: 'TOR' })).toThrow('Gone');
  });

  it('the plain value is the market price with weights of 1 and no team in it', () => {
    const p = { ...best(st, 'EDM'), age: 27, overall: 88 };
    const q = { ...p, contract: flatContract(st.season, 1, Math.round((marketShare(p, st) * upperFor(st)) / 25_000) * 25_000, 'UFA') };
    const s2: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === 'EDM' ? { ...c, players: c.players.map((x) => (x.id === p.id ? q : x)) } : c)) };
    // One season at a fair price, weights of 1: scale x (depth x (m - replacement x minimum) + scarcity x (m - star x minimum) + surplus x (m - cost)).
    const upper = upperFor(st), min = minimumHit(upper) / upper, m = marketShare(q, st), cost = q.contract.capHit / upper;
    expect(plainValue(s2, { kind: 'player', id: p.id })).toBeCloseTo(T.scale * (T.depth * (m - T.replacement * min) + T.scarcity * Math.max(0, m - T.star * min) + T.surplus * (m - cost)), 6);
    // A pick with no history and no games: the middle of its round, no weight.
    expect(plainValue(st, { kind: 'pick', year: api.draftYear(st), round: 2, original: 'TOR' })).toBeCloseTo(points(32 + 16.5), 6);
    const prospect = st.prospects!.find((x) => x.club !== null)!;
    expect(plainValue(st, { kind: 'prospect', id: prospect.id })).toBeGreaterThan(0);
  });
});

const longhand = (st0: LeagueState, summer: boolean, age: number): number => {
  // A 3-season deal at $6M on a man of `age`; direction weights 1 (plainValue), the team error out, longhand from the brief and TUNING.
  const hit = 6_000_000;
  const first = summer ? api.nextSeasonLabel(st0.season) : st0.season;
  const p = { ...best(st0, 'EDM'), age, overall: 84, expiring: undefined, contract: flatContract(first, 3, hit, 'UFA') } as LeaguePlayer;
  const clubs = st0.clubs.map((c) => (c.id === 'EDM' ? { ...c, players: c.players.map((x) => (x.id === p.id ? p : x)) } : c));
  const s2: LeagueState = { ...st0, clubs, ...(summer ? { offseason: {} as LeagueState['offseason'], market: { ...st0.market!, step: 'season' as const } } : {}) };
  const upper = upperFor(s2), min = minimumHit(upper) / upper, m = marketShare(p, s2);
  const base = summer ? nextUpper(s2) : s2.capLimits.upper;
  let left = 1;
  if (!summer) {
    const total = s2.schedule.filter((g) => g.round === undefined).length;
    left = 1 - s2.clubs.reduce((a, c) => a + s2.records[c.id]!.gp, 0) / (2 * total);
  }
  const A = T.age, step = (a: number) => (a <= A.riseTo ? A.rise : a <= A.levelTo ? 1 : a >= A.oldFrom ? A.oldFall : A.fall);
  // His worth by rating, times what his scoring does to it, which fades a season at a time.
  let want = 0, rated = m;
  for (let y = 0; y < 3; y++) {
    if (y > 0) rated *= step(age + y + (summer ? 1 : 0));
    const q = rated * (1 + (formFactor(s2, p) - 1) * Math.pow(T.form.fade, y));
    const cost = hit / (base * Math.pow(1 + TUNING.capLimits.raise, y));
    const year = T.depth * Math.max(0, q - T.replacement * min) + T.scarcity * Math.max(0, q - T.star * min) + T.surplus * (q - cost);
    want += (y === 0 ? left : Math.pow(T.yearDiscount, y)) * year;
  }
  expect(plainValue(s2, { kind: 'player', id: p.id })).toBeCloseTo(T.scale * want, 2);
  return T.scale * want;
};

describe('the sum over the seasons, longhand', () => {
  it('in the season: a 28-year-old on three seasons', () => {
    expect(longhand(half, false, 28)).toBeGreaterThan(0);
  });
  it('in the summer: a 28-year-old on three seasons is a year older in each', () => {
    expect(longhand(st, true, 28)).toBeGreaterThan(0);
  });
});

describe('in the summer', () => {
  let summer: LeagueState;
  beforeAll(() => { summer = openSummer(simUntil(mk(), fakeSim(), 'end')); }, 120000);

  it('a pick of the open draft is worth its real number, and none once used', () => {
    const d = summer.draft!;
    const first = d.picks[0]!;
    const original = first.from ?? first.club;
    const pick = { kind: 'pick' as const, year: d.year, round: 1, original };
    const owned = summer.trade!.picks.find((p) => p.year === d.year && p.round === 1 && p.original === original)!;
    expect(expectedSlot(summer, owned)).toBe(1);
    const looker = teamWith(summer, 'bubble');
    expect(assetValue(summer, looker, pick)).toBeCloseTo(points(1) * T.later.bubble, 9);
    expect(seasonShareLeft(summer)).toBe(1);
    const after = draftSim(setDraftAuto(summer, true), 'next');
    expect(after.draft!.picks[0]!.prospect).not.toBeNull();
    expect(() => assetValue(after, looker, pick)).toThrow('Gone');
    // The second pick is still there, and falls by the table.
    const second = after.draft!.picks[1]!;
    if (after.draft!.picks[1]!.prospect === null) expect(assetValue(after, looker, { kind: 'pick', year: d.year, round: 1, original: second.from ?? second.club })).toBeCloseTo(points(2) * T.later.bubble, 9);
  });

  it("after the draft next year's pick starts from the season just finished", () => {
    const after = draftSim(setDraftAuto(summer, true), 'end');
    expect(after.draft!.at).toBe(after.draft!.picks.length);
    const h = after.history[after.history.length - 1]!;
    const order = h.clubs.slice().sort((a, b) => a.pts - b.pts || (a.id < b.id ? -1 : 1)).map((c) => c.id);
    const year = after.draft!.year + 1;
    const pick = (id: string) => ({ year, round: 1, original: id, owner: id });
    expect(expectedSlot(after, pick(order[0]!))).toBeCloseTo(16.5 + (1 - 16.5) * (1 - T.pull), 9);
    expect(expectedSlot(after, pick(order[31]!))).toBeCloseTo(16.5 + (32 - 16.5) * (1 - T.pull), 9);
    // No year of discount: it is the coming draft.
    const d = teamWith(after, 'bubble');
    expect(pickValue(after, d, pick(order[0]!))).toBeCloseTo(points(8.75) * T.later.bubble, 9);
  });

  it('the men whose deals end have no seasons left (an RFA under the UFA age has his control seasons: task 4)', () => {
    const t = teamWith(summer, 'bubble');
    const expiring = summer.clubs.flatMap((c) => c.players).filter((p) => p.expiring === true && (p.contract?.expiry === 'UFA' || p.age + 1 >= TUNING.resign.ufaAge));
    expect(expiring.length).toBeGreaterThan(50);
    for (const p of expiring.slice(0, 30)) expect(assetValue(summer, t, { kind: 'player', id: p.id })).toBe(0);
    const signed = summer.clubs.flatMap((c) => c.players).filter((p) => p.expiring !== true && p.contract !== null && p.contract.years.length >= 3 && p.overall >= 85);
    expect(signed.length).toBeGreaterThan(0);
    expect(assetValue(summer, t, { kind: 'player', id: signed[0]!.id })).toBeGreaterThan(0);
  });
});

describe('directions settle in the first weeks', () => {
  it('seed 1, trades off: a team changes direction a handful of times in 20 days, where the standings alone flip every day; after paceGames games it is the standings\' own', () => {
    const sim = fakeSim();
    let s = newLeague(leagueFile(), 'VAN', 1, { growth: true, prospects: file, market: true });
    const ids = s.clubs.map((c) => c.id);
    const read = (x: LeagueState): Record<string, string> => Object.fromEntries(ids.map((id) => [id, directionIn(x, id)]));
    // Before any game: the market's own day-0 reading.
    expect(read(s)).toEqual(directionsOf(s));
    let prevT = read(s), prevS: Record<string, string> = directionsOf(s);
    const flipsT = new Map<string, number>(), flipsS = new Map<string, number>();
    for (let d = 1; d <= 20; d++) {
      s = simUntil(s, sim, { date: addDays(s.start, d) });
      const t = read(s), o: Record<string, string> = directionsOf(s);
      for (const id of ids) {
        if (t[id] !== prevT[id]) flipsT.set(id, (flipsT.get(id) ?? 0) + 1);
        if (o[id] !== prevS[id]) flipsS.set(id, (flipsS.get(id) ?? 0) + 1);
      }
      prevT = t; prevS = o;
    }
    const most = (m: Map<string, number>): number => Math.max(0, ...m.values());
    const total = (m: Map<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);
    console.log(`direction changes in 20 days (seed 1): standings alone ${total(flipsS)} (most for one team ${most(flipsS)}); trade engine ${total(flipsT)} (most ${most(flipsT)})`);
    expect(most(flipsT)).toBeLessThanOrEqual(5);
    expect(total(flipsT)).toBeLessThan(total(flipsS) / 4);
    // Every team past paceGames games: the direction is the standings'.
    while (Math.min(...s.clubs.map((c) => s.records[c.id]!.gp)) < T.paceGames) s = simUntil(s, sim, { date: addDays(s.start, s.day + 1) });
    const own = directionsOf(s);
    for (const id of ids) expect(directionIn(s, id)).toBe(own[id]);
  }, 120000);
});

describe('prices a fan believes (task 4)', () => {
  const R = TUNING.resign.ufaAge;
  const A = T.age, step = (a: number) => (a <= A.riseTo ? A.rise : a <= A.levelTo ? 1 : a >= A.oldFrom ? A.oldFall : A.fall);
  /** The man `p` put on EDM in a copy of `s0` (so plainValue finds him). */
  const put = (s0: LeagueState, p: LeaguePlayer): LeagueState => ({ ...s0, clubs: s0.clubs.map((c) => (c.id === 'EDM' ? { ...c, players: c.players.map((x) => (x.id === p.id ? p : x)) } : c)) });
  /** A man of `age` rated 84 on EDM, his contract ending with this season (in the summer: the one just finished), RFA or UFA after it. */
  const ending = (s0: LeagueState, age: number, expiry: 'RFA' | 'UFA', summer: boolean): LeaguePlayer =>
    ({ ...best(s0, 'EDM'), age, overall: 84, expiring: summer ? true : undefined, contract: flatContract(s0.season, 1, 1_000_000, expiry) } as LeaguePlayer);
  /** The control seasons longhand: weights of 1, each season after the contract to the one before he is ufaAge, at a fair price (no surplus). */
  const control = (s0: LeagueState, p: LeaguePlayer, from: number, summer: boolean): number => {
    const upper = upperFor(s0), min = minimumHit(upper) / upper;
    const age0 = p.age + (summer ? 1 : 0);
    let q = marketShare(p, s0), sum = 0;
    for (let y = 0; age0 + y < R; y++) {
      if (y > 0) q *= step(age0 + y);
      if (y < from) continue;
      const year = T.control * (T.depth * Math.max(0, q - T.replacement * min) + T.scarcity * Math.max(0, q - T.star * min));
      sum += (y === 0 ? 1 : Math.pow(T.yearDiscount, y)) * year;
    }
    return T.scale * sum;
  };

  it("an RFA's seasons of control after his contract count", () => {
    const rfa = ending(st, 22, 'RFA', false), ufa = { ...rfa, contract: { ...rfa.contract!, expiry: 'UFA' as const } };
    const vr = plainValue(put(st, rfa), { kind: 'player', id: rfa.id }), vu = plainValue(put(st, ufa), { kind: 'player', id: ufa.id });
    expect(vr).toBeGreaterThan(vu);
    // Four seasons after this one (ages 23 to 26), each at a fair price times `control`.
    expect(vr - vu).toBeCloseTo(control(st, rfa, 1, false), 6);
    expect(vr - vu).toBeGreaterThan(20);
  });

  it('a UFA-to-be gets none', () => {
    const p = ending(st, 22, 'UFA', false);
    const one = plainValue(put(st, p), { kind: 'player', id: p.id });
    // A UFA-to-be is worth the season he has; so is an RFA who is 26 now (the next season he is 27).
    const old = ending(st, R - 1, 'RFA', false), oldU = { ...old, contract: { ...old.contract!, expiry: 'UFA' as const } };
    expect(plainValue(put(st, old), { kind: 'player', id: old.id })).toBeCloseTo(plainValue(put(st, oldU), { kind: 'player', id: old.id }), 9);
    const upper = upperFor(st), min = minimumHit(upper) / upper, q = marketShare(p, st), cost = 1_000_000 / st.capLimits.upper;
    expect(one).toBeCloseTo(T.scale * (T.depth * Math.max(0, q - T.replacement * min) + T.scarcity * Math.max(0, q - T.star * min) + T.surplus * (q - cost)), 6);
  });

  it('an RFA with an ending contract in the summer is worth his control seasons', () => {
    const summer: LeagueState = { ...st, offseason: {} as LeagueState['offseason'], market: { ...st.market!, step: 'season' as const } };
    const rfa = ending(summer, 21, 'RFA', true);
    const v = plainValue(put(summer, rfa), { kind: 'player', id: rfa.id });
    expect(v).toBeGreaterThan(0);
    // Next season he is 22: five seasons (22 to 26), the first of them weighted 1 in the summer.
    expect(v).toBeCloseTo(control(summer, rfa, 0, true), 6);
    const ufa = { ...rfa, contract: { ...rfa.contract!, expiry: 'UFA' as const } };
    expect(plainValue(put(summer, ufa), { kind: 'player', id: ufa.id })).toBe(0);
    // A team's view counts them too.
    expect(playerValue(put(summer, rfa), teamWith(summer, 'bubble'), rfa)).toBeGreaterThan(0);
  });

  it("a contender's deadline rental keeps the playoffs' share", () => {
    const left = seasonShareLeft(half);
    expect(left).toBeLessThan(0.4);
    const ds = directionsOf(half);
    const contender = half.clubs.map((c) => c.id).find((id) => ds[id] === 'contending')!;
    const seller = half.clubs.map((c) => c.id).find((id) => ds[id] === 'rebuilding')!;
    expect(directionIn(half, contender)).toBe('contending');
    expect(directionIn(half, seller)).toBe('rebuilding');
    const p0 = { ...best(half, 'TOR'), overall: 86, age: 30 };
    const p = { ...p0, contract: flatContract(half.season, 1, Math.round(marketHit(p0, half, upperFor(half)) / 25_000) * 25_000, 'UFA') } as LeaguePlayer;
    // One season: scale x now x (playoffs + (1 - playoffs) x left) x the season's worth (x the need lift).
    const longhandOf = (id: string): number => {
      const d = directionIn(half, id), upper = upperFor(half), min = minimumHit(upper) / upper;
      const q = formFactor(half, p) * api.teamPays(half, id, d, p, upper) / upper, cost = p.contract!.capHit / half.capLimits.upper;
      const year = T.depth * Math.max(0, q - T.replacement * min) + T.scarcity * Math.max(0, q - T.star * min) + T.surplus * (q - cost);
      const lift = (d === 'contending' || d === 'bubble') && fills(half, id, p) ? 1 + T.need : 1;
      return T.scale * T.now[d] * (T.playoffs[d] + (1 - T.playoffs[d]) * left) * year * lift;
    };
    expect(playerValue(half, contender, p)).toBeCloseTo(longhandOf(contender), 6);
    expect(playerValue(half, seller, p)).toBeCloseTo(longhandOf(seller), 6);
    expect(T.playoffs.contending).toBeGreaterThan(0);
    expect(T.playoffs.rebuilding).toBe(0);
    // The contender's weight on what is left of this season is more than the share left; the rebuilder's is the share left.
    expect(T.playoffs.contending + (1 - T.playoffs.contending) * left).toBeGreaterThan(1.5 * left);
  });

  it("the sanity check's own spring (round 2): a man a team gets keeps that team's playoffs share, the plain value has none", () => {
    const ds = directionsOf(half);
    const contender = half.clubs.map((c) => c.id).find((id) => ds[id] === 'contending')!;
    const seller = half.clubs.map((c) => c.id).find((id) => ds[id] === 'rebuilding')!;
    const man = half.clubs.flatMap((c) => c.players).find((p) => p.contract !== null && p.contract.through === half.season && p.contract.expiry === 'UFA' && p.overall >= 84)!;
    expect(man).toBeDefined();
    const a = { kind: 'player' as const, id: man.id };
    const left = seasonShareLeft(half), plain = plainValue(half, a);
    expect(plain).toBeGreaterThan(0);
    // One season left: the plain value weighs it by the share left; the contender's own spring by playoffs + (1 - playoffs) x left.
    expect(springValue(half, contender, a)).toBeCloseTo((plain * (T.playoffs.contending + (1 - T.playoffs.contending) * left)) / left, 6);
    expect(springValue(half, seller, a)).toBeCloseTo(plain, 9);
    expect(T.playoffs).not.toHaveProperty('plain');
  });

  it('a fair-priced man under the star line is worth little, one above it much more', () => {
    const upper = upperFor(st), min = minimumHit(upper) / upper;
    const all = club(st, 'EDM').players.filter((x) => x.position === 'C');
    const fairOf = (overall: number): LeaguePlayer => {
      const p0 = { ...all[0]!, overall, age: 28 };
      return { ...p0, contract: flatContract(st.season, 1, marketHit(p0, st, upper), 'UFA') } as LeaguePlayer;
    };
    // The best overall whose fair price is under the star line, and a man well above it.
    let low = 70;
    while (marketShare({ ...all[0]!, overall: low + 1, age: 28 }, st) < T.star * min) low++;
    const under = fairOf(low), over = fairOf(95);
    expect(marketShare(under, st)).toBeLessThan(T.star * min);
    expect(marketShare(over, st)).toBeGreaterThan(2 * T.star * min);
    const vu = plainValue(put(st, under), { kind: 'player', id: under.id }), vo = plainValue(put(st, over), { kind: 'player', id: over.id });
    // Under the line only the small `depth` step (and the few dollars a rounded price leaves) counts.
    expect(vu).toBeCloseTo(T.scale * (T.depth * (marketShare(under, st) - T.replacement * min) + T.surplus * (marketShare(under, st) - under.contract!.capHit / st.capLimits.upper)), 6);
    expect(vu).toBeLessThan(10);
    expect(vo).toBeGreaterThan(5 * vu);
  });
});

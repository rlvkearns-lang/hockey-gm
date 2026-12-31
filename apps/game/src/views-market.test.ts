/**
 * The market's views: the Contracts page's rows, totals and cap, the expiring men, the free agents, the off-season steps and the signed / left lists,
 * the free agent's player and hover-card views, and the news lines of signings.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import { bid, cannotSign, capNext, gmHeld, gmStanding, groupOf, nextSeasonLabel, nextUpper, offerResign, signFreeAgent, TUNING, type LeagueState, type LeagueFile, type ProspectsFile } from '@hockey/league';
import type { ContractsView, FreeAgentsView, FromWorker, HomeView, OffseasonView, PlayerCard, PlayerView, Request, Summary } from './protocol';
import { createHandler } from './worker';
import { contractsView, freeAgentsView } from './views-market';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}
type R = ReturnType<typeof rig>;
const contracts = (r: R) => r.call<ContractsView>({ type: 'get', view: { kind: 'contracts' } });
const pool = (r: R) => r.call<FreeAgentsView>({ type: 'get', view: { kind: 'freeAgents' } });
const off = (r: R) => r.call<OffseasonView>({ type: 'get', view: { kind: 'offseason' } });
const sum = (r: R) => r.call<Summary>({ type: 'get', view: { kind: 'summary' } });

const saves: Record<string, string> = {};
const load = (key: string): R => { const r = rig(); r.call({ type: 'load', json: saves[key]! }); return r; };

beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  r.call({ type: 'sim', stop: 'end' });
  saves.lottery = r.call<string>({ type: 'get', view: { kind: 'save' } });
  r.call({ type: 'lotteryReveal', all: true });
  saves.draft = r.call<string>({ type: 'get', view: { kind: 'save' } });
  r.call({ type: 'draftSim', until: 'end' });
  saves.resign = r.call<string>({ type: 'get', view: { kind: 'save' } });
  for (let i = 0; i < 5; i++) r.call({ type: 'marketNext' });
  saves.fa1 = r.call<string>({ type: 'get', view: { kind: 'save' } });
  for (let i = 0; i < 10; i++) r.call({ type: 'marketNext' });
  saves.done = r.call<string>({ type: 'get', view: { kind: 'save' } });
}, 240000);

describe('the Contracts view', () => {
  it('its totals are the sums of its rows by season and its cap is capNext and the next limits', () => {
    const r = load('resign');
    const st = r.handler.state()!;
    const v = contracts(r);
    expect(v.step).toBe('resign');
    expect(v.seasons).toHaveLength(5);
    expect(v.seasons[0]).toBe('2027-28');
    v.seasons.forEach((_, i) => expect(v.totals[i]).toBe(v.rows.reduce((a, x) => a + (x.hits[i] ?? 0), 0)));
    const dead = (st.clubs.find((c) => c.id === 'VAN')!.deadMoney ?? []).filter((d) => d.through >= '2027-28').reduce((a, d) => a + d.hit, 0);
    expect(v.cap.dead).toBe(dead);
    expect(v.cap.hit + v.cap.dead).toBe(capNext(st, 'VAN'));
    expect(v.cap.upper).toBe(nextUpper(st));
    expect(v.cap.lower).toBe(Math.floor((nextUpper(st) * TUNING.capLimits.lower) / 100_000) * 100_000);
    expect(v.cap.offers).toBe(0);
    expect(v.cap.held).toBe(gmHeld(st));
    expect(v.cap.held).toBeGreaterThan(0);
    expect(v.cap.space).toBe(v.cap.upper - v.cap.hit - v.cap.dead - v.cap.offers - v.cap.held);
    expect(v.counts.F + v.counts.D + v.counts.G).toBe(v.rows.length);
    expect(v.canBuyOut).toBe(true);
    expect(v.auto).toBe(false);
  });

  it('an expiring man is in the expiring list with his ask and not in the rows or totals', () => {
    const r = load('resign');
    const st = r.handler.state()!;
    const v = contracts(r);
    const marked = st.clubs.find((c) => c.id === 'VAN')!.players.filter((p) => p.expiring === true);
    expect(marked.length).toBeGreaterThan(0);
    expect(v.expiring.map((e) => e.id).sort()).toEqual(marked.map((p) => p.id).sort());
    for (const e of v.expiring) {
      expect(v.rows.some((x) => x.id === e.id)).toBe(false);
      expect(e.ask.capHit).toBeGreaterThan(0);
      expect(e.ask.years).toBeGreaterThanOrEqual(1);
      expect(e.signed).toBeNull();
      expect(e.refused).toBe(0);
      expect(e.talks).toBe(false);
      expect(e.qualified === null).toBe(e.status === 'UFA');
    }
  });

  it('a re-signed man leaves the expiring list as a signed row and joins the rows', () => {
    const r = load('resign');
    const e = contracts(r).expiring.find((x) => x.status === 'UFA')!;
    const reply = r.call<{ contracts: ContractsView; refused?: string }>({ type: 'offerResign', player: e.id, terms: e.ask });
    expect(reply.refused).toBeUndefined();
    const row = reply.contracts.expiring.find((x) => x.id === e.id)!;
    expect(row.signed).toEqual(e.ask);
    expect(reply.contracts.rows.some((x) => x.id === e.id)).toBe(true);
  });

  it('outside the summer there is nothing expiring and the cap is the stored one', () => {
    const r = load('done');
    const st = r.handler.state()!;
    const v = contracts(r);
    expect(v.step).toBe('done');
    expect(v.expiring).toEqual([]);
    expect(v.cap.upper).toBe(st.capLimits.upper);
    expect(v.cap.lower).toBe(st.capLimits.lower);
    expect(v.cap.offers).toBe(0);
    expect(v.seasons[0]).toBe('2027-28');
  });

  it('the buy-out cost is a view request', () => {
    const r = load('resign');
    const row = contracts(r).rows[0]!;
    const c = r.call<{ hit: number; through: string; seasons: number }>({ type: 'get', view: { kind: 'buyOutCost', player: row.id } });
    expect(c.hit).toBeGreaterThan(0);
    expect(c.seasons).toBeGreaterThanOrEqual(2);
    expect(c.through).toMatch(/^\d{4}-\d{2}$/);
  });
});

const rawId = /^\d{7}$|^r\d{4}-/;
const strings = (x: unknown, path = '', out: [string, string][] = []): [string, string][] => {
  if (typeof x === 'string') out.push([path, x]);
  else if (Array.isArray(x)) x.forEach((e) => strings(e, path, out));
  else if (x !== null && typeof x === 'object') for (const [k, v] of Object.entries(x)) strings(v, k, out);
  return out;
};

describe('the free agents view', () => {
  it('lists every pool man once, with a name and no raw id in any text field', () => {
    const r = load('fa1');
    const st = r.handler.state()!;
    const v = pool(r);
    expect(v.step).toBe('fa');
    expect(v.day).toBe(1);
    expect(v.days).toBe(10);
    expect(v.canBid).toBe(true);
    expect(v.canSign).toBe(false);
    const ids = v.rows.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(v.rows.length).toBe((st.freeAgents ?? []).length);
    expect(v.rows.length).toBeGreaterThan(50);
    expect([...ids].sort()).toEqual((st.freeAgents ?? []).map((f) => f.player.id).sort());
    for (const x of v.rows) expect(x.name).toMatch(/\S/);
    const bad = strings(v).filter(([k, s]) => k !== 'id' && rawId.test(s));
    expect(bad).toEqual([]);
  });

  it("fits is false exactly when the cap says 'Over the cap' for his ask", () => {
    // The team's room cut to $2M, so that some asks do not fit.
    const st = tight(load('fa1').handler.state()!, 2_000_000);
    const v = freeAgentsView(st);
    let over = 0, fit = 0;
    for (const x of v.rows) {
      const f = st.freeAgents!.find((y) => y.player.id === x.id)!;
      const standing = gmStanding(st, groupOf(f.player.position), x.id, true);
      const why = cannotSign(st, 'VAN', f.player, { years: 1, capHit: x.ask.capHit }, f.from === 'VAN', standing);
      if (why === 'Over the cap') { expect(x.fits).toBe(false); over++; }
      else if (why === null) { expect(x.fits).toBe(true); fit++; }
    }
    expect(fit).toBeGreaterThan(0);
    expect(over).toBeGreaterThan(0);
  });

  it('the asks are his ask today, in whole steps, and his potential and type come as the rows carry them', () => {
    const r = load('fa1');
    const v = pool(r);
    const top = v.rows.reduce((a, b) => (b.overall > a.overall ? b : a));
    expect(top.ask.capHit % 25_000).toBe(0);
    expect(top.potential === null || typeof top.potential.stars === 'number').toBe(true);
    expect(v.rows.filter((x) => x.position !== 'G').every((x) => x.type !== null)).toBe(true);
    expect(v.rows.filter((x) => x.position === 'G').every((x) => x.type === null)).toBe(true);
  });

  it('a bid shows as mine with where it stands, and a withdrawn one is gone; the cap counts it', () => {
    const r = load('fa1');
    const v = pool(r);
    const x = v.rows.find((y) => y.fits && !y.barred)!;
    const placed = r.call<{ freeAgents: FreeAgentsView; contracts: ContractsView; refused?: string }>({ type: 'bid', player: x.id, terms: x.ask });
    expect(placed.refused).toBeUndefined();
    const mine = placed.freeAgents.rows.find((y) => y.id === x.id)!.mine!;
    expect(mine.terms).toEqual(x.ask);
    expect(placed.contracts.cap.offers).toBe(x.ask.capHit);
    expect(placed.contracts.cap.space).toBe(placed.contracts.cap.upper - placed.contracts.cap.hit - placed.contracts.cap.dead - x.ask.capHit - placed.contracts.cap.held);
    const gone = r.call<{ freeAgents: FreeAgentsView }>({ type: 'withdrawBid', player: x.id });
    expect(gone.freeAgents.rows.find((y) => y.id === x.id)!.mine).toBeNull();
  });

  it('after the summer the pool can sign a man for a season; before it, not', () => {
    expect(pool(load('done')).canSign).toBe(true);
    expect(pool(load('done')).canBid).toBe(false);
    expect(pool(load('resign')).canSign).toBe(false);
  });
});

describe('a free agent on the player page, the hover card and the lists', () => {
  it('the player page says free agent with his ask; the hover card likewise', () => {
    const r = load('fa1');
    const x = pool(r).rows[0]!;
    const p = r.call<PlayerView>({ type: 'get', view: { kind: 'player', id: x.id } });
    expect(p.name).toBe(x.name);
    expect(p.freeAgent).toEqual({ ask: x.ask, from: x.from });
    expect(p.club).toBe('');
    const c = r.call<PlayerCard>({ type: 'get', view: { kind: 'playerCard', id: x.id } });
    expect(c.name).toBe(x.name);
    expect(c.freeAgent).toEqual({ ask: x.ask, from: x.from });
    expect(c.club).toBe('');
    expect(c.overall).toBe(x.overall);
  });

  it("the roster's and the lines' option lists never include him", () => {
    const r = load('fa1');
    const x = pool(r).rows[0]!;
    const roster = r.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'roster' } });
    expect(roster.rows.some((y) => y.id === x.id)).toBe(false);
    const lines = JSON.stringify(r.call({ type: 'get', view: { kind: 'lines' } }));
    expect(lines.includes(x.id)).toBe(false);
  });
});

describe('the off-season view', () => {
  const step = (r: R) => off(r).steps.filter((s) => s.on).map((s) => s.key);
  it('lights the right step at each of the five steps', () => {
    const want: [string, string][] = [['lottery', 'lottery'], ['draft', 'draft'], ['resign', 'resign'], ['fa1', 'fa'], ['done', 'ready']];
    for (const [save, key] of want) {
      const r = load(save);
      expect(sum(r).summer).toBe(key);
      const steps = off(r).steps;
      expect(steps.map((s) => s.key)).toEqual(['lottery', 'draft', 'resign', 'fa', 'ready']);
      expect(step(r)).toEqual([key]);
      // Everything before the lit step is done, nothing after is.
      const at = steps.findIndex((s) => s.on);
      steps.forEach((s, i) => expect(s.done).toBe(i < at));
      steps.forEach((s) => expect(s.label).toMatch(/^[A-Z][a-z -]+$/));
    }
  });

  it('signed and left are the user team: re-signed men are not in them, the others are by team', () => {
    const r = load('done');
    const st = r.handler.state()!;
    const v = off(r);
    const mine = st.market!.signed.filter((s) => s.to === 'VAN' && s.from !== 'VAN');
    expect(v.signed.map((s) => s.id).sort()).toEqual(mine.map((s) => s.id).sort());
    const leftIds = st.market!.signed.filter((s) => s.from === 'VAN' && s.to !== 'VAN').map((s) => s.id);
    for (const id of leftIds) expect(v.left.some((l) => l.id === id)).toBe(true);
    for (const l of v.left) expect(l.name).toMatch(/\S/);
  });

  it('while his team is not legal the problems are named', () => {
    const r = load('resign');
    expect(off(r).problems.length).toBeGreaterThan(0);
    expect(off(load('done')).problems.every((p) => /\S/.test(p))).toBe(true);
  });
});

describe('the news of signings', () => {
  it('a signing by the user team makes a news line; a minor computer signing makes none; no raw id', () => {
    const r = load('done');
    const st = r.handler.state()!;
    const home = r.call<HomeView>({ type: 'get', view: { kind: 'home' } });
    const lines = home.news.filter((n) => (n.kind as string) === 'signing');
    const mine = st.market!.signed.filter((s) => s.to === 'VAN');
    expect(mine.length).toBeGreaterThan(0);
    expect(lines.some((n) => n.club === 'VAN')).toBe(true);
    expect(lines.length).toBeGreaterThan(0);
    for (const n of lines) {
      expect(n.text).toMatch(/^.+ signs with [A-Z]+ · (1 year|\d years) · \$\d+(\.\d+)?M$/);
      expect(n.player).toBeDefined();
      expect(n.club).toBeDefined();
      expect(n.text).not.toMatch(/\d{7}/);
    }
    const others = st.market!.signed.filter((s) => s.to !== 'VAN');
    expect(lines.length).toBeLessThan(others.length + mine.length);
  });
});

const flat = (first: string, capHit: number) => ({
  capHit, expiry: 'UFA' as const, through: nextSeasonLabel(first), clause: null,
  years: [first, nextSeasonLabel(first)].map((season) => ({ season, capHit, salary: capHit, clause: null })),
});

/** VAN's signed men on flat deals that leave `room` dollars of cap room over what the team holds back, so that the room is under the league's maximum hit. */
function tight(st: LeagueState, room: number): LeagueState {
  const up = nextUpper(st);
  const club = st.clubs.find((c) => c.id === 'VAN')!;
  const mine = club.players.filter((p) => p.expiring !== true);
  const dead = (club.deadMoney ?? []).reduce((a, d) => a + d.hit, 0);
  const each = Math.floor((up - room - gmHeld(st) - dead) / mine.length / 25_000) * 25_000;
  const ids = new Set(mine.map((p) => p.id));
  const first = nextSeasonLabel(st.season);
  return { ...st, clubs: st.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((p) => (ids.has(p.id) ? { ...p, contract: flat(first, each) } : p)) } : c)) };
}

describe('the cap room a row shows is the room the league checks', () => {
  const step = 25_000;
  /** Whether the league's own command refuses these terms, and its words. */
  const refusal = (run: () => unknown): string | null => { try { run(); return null; } catch (e) { return (e as Error).message; } };

  it('held is zero outside the two windows and the band adds up in them', () => {
    expect(contracts(load('done')).cap.held).toBe(0);
    expect(pool(load('done')).cap.held).toBe(0);
    const v = pool(load('fa1'));
    expect(v.cap.space).toBe(v.cap.upper - v.cap.hit - v.cap.dead - v.cap.offers - v.cap.held);
    expect(v.cap.held).toBe(gmHeld(load('fa1').handler.state()!));
  });

  it('at the re-signing window an offer at his room is not refused for the cap and one step more is', () => {
    const st = tight(load('resign').handler.state()!, 9_000_000);
    const v = contractsView(st);
    let tried = 0;
    for (const e of v.expiring) {
      const p = st.clubs.find((c) => c.id === 'VAN')!.players.find((x) => x.id === e.id)!;
      expect(e.room % step).toBe(0);
      if (e.closed !== null || e.room < TUNING.market.round * 40 || e.room + step > 17_000_000) continue;
      expect(refusal(() => offerResign(st, p.id, { years: 1, capHit: e.room }))).not.toBe('Over the cap');
      expect(refusal(() => offerResign(st, p.id, { years: 1, capHit: e.room + step }))).toBe('Over the cap');
      tried++;
    }
    expect(tried).toBeGreaterThanOrEqual(5);
  });

  it('on a free-agency day an offer at his room is not refused for the cap and one step more is', () => {
    const st = tight(load('fa1').handler.state()!, 9_000_000);
    const v = freeAgentsView(st);
    let tried = 0;
    for (const x of v.rows) {
      if (x.barred || x.lost !== null || x.room < 1_000_000 || x.room + step > 17_000_000) continue;
      const f = st.freeAgents!.find((y) => y.player.id === x.id)!;
      if (cannotSign(st, 'VAN', f.player, { years: 1, capHit: 1_000_000 }, f.from === 'VAN', 0) === 'No roster spot') continue;
      expect(x.room % step).toBe(0);
      expect(refusal(() => bid(st, x.id, { years: 1, capHit: x.room }))).toBeNull();
      expect(refusal(() => bid(st, x.id, { years: 1, capHit: x.room + step }))).toBe('Over the cap');
      // `fits` says the same for his ask as far as the cap goes.
      if (x.ask.capHit <= x.room) expect(refusal(() => bid(st, x.id, { years: 1, capHit: x.ask.capHit }))).not.toBe('Over the cap');
      else expect(x.fits).toBe(false);
      tried++;
    }
    expect(tried).toBeGreaterThanOrEqual(5);
  });
});

describe('a pool man after the summer', () => {
  it('his row reads one year, which is the deal Sign makes, and it is the same ask in the season', () => {
    const st = load('done').handler.state()!;
    const v = freeAgentsView(st);
    expect(v.canSign).toBe(true);
    let tried = 0;
    for (const x of v.rows) {
      if (x.barred || !x.fits) continue;
      expect(x.ask.years).toBe(1);
      const out = signFreeAgent(st, x.id);
      const man = out.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.id === x.id)!;
      expect(man.contract!.years.length).toBe(x.ask.years);
      expect(man.contract!.capHit).toBe(x.ask.capHit);
      if (++tried >= 5) break;
    }
    expect(tried).toBeGreaterThan(0);
  });
});

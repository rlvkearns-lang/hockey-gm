/** The market through the worker's requests: a new game has it, an old save gets it, the whole summer by requests, refusals, and the start of the next season. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import { newLeague, saveToJson, type LeagueFile, type ProspectsFile } from '@hockey/league';
import type { ContractsView, FreeAgentsView, FromWorker, MarketReply, Request, Summary } from './protocol';
import { createHandler } from './worker';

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
const save = (r: R) => r.call<string>({ type: 'get', view: { kind: 'save' } });
const contracts = (r: R) => r.call<ContractsView>({ type: 'get', view: { kind: 'contracts' } });
const pool = (r: R) => r.call<FreeAgentsView>({ type: 'get', view: { kind: 'freeAgents' } });

let closed: string;
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  r.call({ type: 'sim', stop: 'end' });
  closed = save(r);
}, 120000);

describe('the switch', () => {
  it('a new game has the market', () => {
    const r = rig();
    expect(r.call<Summary>({ type: 'new', club: 'VAN', seed: 3 }).market).toBe(true);
    expect(r.handler.state()!.market).toBeDefined();
  });

  it('an old save gets the market on load in the season', () => {
    const r = rig();
    const st = newLeague(FILE, 'VAN', 5, { growth: true });
    expect(st.market).toBeUndefined();
    const s = r.call<Summary>({ type: 'load', json: saveToJson(st) });
    expect(s.market).toBe(true);
    expect(r.handler.state()!.market!.step).toBe('season');
  });

  it('an old save inside a summer stays without it until the next season starts', () => {
    const st = JSON.parse(closed);
    delete st.market;
    delete st.freeAgents;
    for (const c of st.clubs) for (const p of c.players) delete p.expiring;
    const r = rig();
    expect(r.call<Summary>({ type: 'load', json: JSON.stringify(st) }).market).toBe(false);
    expect(r.handler.state()!.market).toBeUndefined();
    r.call({ type: 'lotteryReveal', all: true });
    r.call({ type: 'draftSim', until: 'end' });
    expect(r.handler.state()!.market).toBeUndefined();
    const next = r.call<Summary>({ type: 'nextSeason' });
    expect(next.phase).toBe('regular');
    expect(next.market).toBe(true);
    expect(r.handler.state()!.market!.step).toBe('season');
  });
});

describe('the whole summer by requests', () => {
  it('lottery, draft by the staff, one re-signing, one bid, eleven steps, the next season', () => {
    const r = rig();
    r.call({ type: 'load', json: closed });
    expect(r.call<Summary>({ type: 'get', view: { kind: 'summary' } }).summer).toBe('lottery');
    r.call({ type: 'lotteryReveal', all: true });
    r.call({ type: 'draftSim', until: 'end' });
    expect(r.call<Summary>({ type: 'get', view: { kind: 'summary' } }).summer).toBe('resign');
    // One man re-signed at his ask (the first of them the cap lets him).
    const before = contracts(r);
    let kept: string | null = null;
    for (const e of before.expiring) {
      const reply = r.call<MarketReply>({ type: 'offerResign', player: e.id, terms: e.ask });
      if (reply.refused === undefined && reply.contracts.expiring.find((x) => x.id === e.id)?.signed !== null) { kept = e.id; break; }
    }
    expect(kept).not.toBeNull();
    let reply = r.call<MarketReply>({ type: 'marketNext' });
    for (let i = 0; i < 4; i++) reply = r.call<MarketReply>({ type: 'marketNext' });
    expect(reply.summary.summer).toBe('fa');
    expect(reply.freeAgents.day).toBe(1);
    // One bid on day 1.
    const x = reply.freeAgents.rows.find((y) => y.fits && !y.barred)!;
    reply = r.call<MarketReply>({ type: 'bid', player: x.id, terms: x.ask });
    expect(reply.refused).toBeUndefined();
    for (let i = 0; i < 10; i++) reply = r.call<MarketReply>({ type: 'marketNext' });
    expect(reply.summary.summer).toBe('ready');
    expect(reply.freeAgents.step).toBe('done');
    // Auto is off and the staff did not act: the team must be legal to start (its rookies fill, its qualified men sign).
    const started = r.call<Summary>({ type: 'nextSeason' });
    expect(started.phase).toBe('regular');
    const st = r.handler.state()!;
    const man = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.id === kept)!;
    expect(man.expiring).toBeUndefined();
    expect(man.contract!.years[0]!.season).toBe(started.season);
    expect(st.offseason).toBeNull();
  });

  it('marketSim runs the rest of the summer', () => {
    const r = rig();
    r.call({ type: 'load', json: closed });
    r.call({ type: 'lotteryReveal', all: true });
    r.call({ type: 'draftSim', until: 'end' });
    const reply = r.call<MarketReply>({ type: 'marketSim' });
    expect(reply.summary.summer).toBe('ready');
    expect(reply.contracts.step).toBe('done');
  });
});

describe('refusals', () => {
  const summer = (): R => {
    const r = rig();
    r.call({ type: 'load', json: closed });
    r.call({ type: 'lotteryReveal', all: true });
    r.call({ type: 'draftSim', until: 'end' });
    return r;
  };

  it('each comes back in refused with the state unchanged and the views of it', () => {
    const r = summer();
    const was = save(r);
    const e = contracts(r).expiring[0]!;
    const cases: Request[] = [
      { type: 'offerResign', player: 'nobody', terms: e.ask },
      { type: 'offerResign', player: e.id, terms: { years: 9, capHit: e.ask.capHit } },
      { type: 'qualify', player: contracts(r).rows[0]!.id, on: false },
      { type: 'buyOut', player: 'nobody' },
      { type: 'bid', player: 'nobody', terms: e.ask },
      { type: 'withdrawBid', player: 'nobody' },
      { type: 'signFreeAgent', player: 'nobody' },
    ];
    for (const c of cases) {
      const reply = r.call<MarketReply>(c);
      expect(typeof reply.refused, JSON.stringify(c)).toBe('string');
      expect(reply.refused).toMatch(/\S/);
      expect(reply.summary.summer).toBe('resign');
      expect(reply.contracts.step).toBe('resign');
      expect(reply.freeAgents.step).toBe('resign');
      expect(save(r)).toBe(was);
    }
  });

  it("marketNext and marketSim with nothing to advance say 'Nothing to advance'", () => {
    const r = rig();
    r.call({ type: 'load', json: closed });
    const was = save(r);
    for (const type of ['marketNext', 'marketSim'] as const) {
      const reply = r.call<MarketReply>({ type });
      expect(reply.refused).toBe('Nothing to advance');
      expect(save(r)).toBe(was);
    }
    const s = rig();
    s.call({ type: 'new', club: 'VAN', seed: 2 });
    expect(s.call<MarketReply>({ type: 'marketNext' }).refused).toBe('Nothing to advance');
  });

  it('the next season is refused while the team is over the cap, with the label', () => {
    const r = summer();
    r.call({ type: 'marketSim' });
    const st = JSON.parse(save(r));
    const van = st.clubs.find((c: { id: string }) => c.id === 'VAN');
    van.players[0].contract.capHit += 40_000_000;
    van.players[0].contract.years = van.players[0].contract.years.map((y: { capHit: number }) => ({ ...y, capHit: y.capHit + 40_000_000 }));
    const q = rig();
    q.call({ type: 'load', json: JSON.stringify(st) });
    expect(() => q.call({ type: 'nextSeason' })).toThrow(/Over the cap by/);
    expect(q.handler.state()!.offseason).not.toBeNull();
  });

  it('the next season is refused before the market is done', () => {
    const r = summer();
    expect(() => r.call({ type: 'nextSeason' })).toThrow();
  });

  it('a bug in a command (a TypeError) is not shown as a refusal: the request fails', () => {
    const r = summer();
    const man = contracts(r).expiring[0]!;
    // Terms that are not terms at all make the league's code throw a TypeError, which is not the league saying no.
    expect(() => r.call({ type: 'offerResign', player: man.id, terms: undefined as never })).toThrow(/undefined|Cannot read/);
    // A plain refusal still comes back as one.
    const bad = r.call<MarketReply>({ type: 'offerResign', player: 'nobody', terms: { years: 1, capHit: 1_000_000 } });
    expect(bad.refused).toBe('Not your player');
  });

  it('the Auto switch is told', () => {
    const r = summer();
    const reply = r.call<MarketReply>({ type: 'autoContracts', on: true });
    expect(reply.contracts.auto).toBe(true);
    expect(reply.freeAgents.auto).toBe(true);
  });
});

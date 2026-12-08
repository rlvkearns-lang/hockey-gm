/** The market switch: contracts that end are marked, computer teams re-sign, the rest go to the pool, the cap is a rule. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { advanceMarket, closeSeason, draftSim, loadFromJson, marketSim, newLeague, openSummer, saveToJson, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { nextUpper } from '../src/market';
import { groupOf, minimumHit } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const mk = (seed: number, market = true): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, ...(market ? { market: true } : {}) });
const played = (st: LeagueState): LeagueState => simUntil(st, fakeSim(), 'end');
const men = (st: LeagueState) => st.clubs.flatMap((c) => c.players);
const ended = (st: LeagueState, next: string) => men(st).filter((p) => p.contract === null || !p.contract.years.some((y) => y.season >= next)).map((p) => p.id);

let done: LeagueState, plain: LeagueState, open: LeagueState, drafted: LeagueState;

beforeAll(() => {
  done = played(mk(3));
  plain = played(mk(3, false));
  open = openSummer(done);
  drafted = draftSim(setDraftAuto(open, true), 'end');
}, 240000);

describe('the switch', () => {
  it('a league without the switch is untouched', () => {
    const st = closeSeason(plain);
    expect(st.market).toBeUndefined();
    expect(st.freeAgents).toBeUndefined();
    expect(men(st).some((p) => p.expiring !== undefined)).toBe(false);
    expect(men(st).every((p) => p.contract !== null && p.contract.years.some((y) => y.season >= '2027-28'))).toBe(true);
    expect(Object.values(st.alumni ?? {}).some((a) => a.left === 'unsigned')).toBe(false);
    expect(st.clubs.some((c) => c.deadMoney !== undefined)).toBe(false);
  });

  it('the market needs growth', () => {
    expect(() => newLeague(leagueFile(), 'VAN', 3, { market: true })).toThrow(/needs growth/);
  });
});

describe('the summer opens', () => {
  it('expiring men are marked, not re-signed', () => {
    const ids = new Set(ended(done, '2027-28'));
    expect(ids.size).toBeGreaterThan(100);
    const marked = men(open).filter((p) => p.expiring === true);
    expect(new Set(marked.map((p) => p.id))).toEqual(new Set([...ids].filter((id) => men(open).some((p) => p.id === id))));
    const was = new Map(men(done).map((p) => [p.id, p.contract] as const));
    for (const p of marked) expect(p.contract).toEqual(was.get(p.id));
    expect(men(open).filter((p) => p.expiring === undefined && p.contract !== null && !p.contract.years.some((y) => y.season >= '2027-28'))).toHaveLength(0);
    expect(open.offseason!.resigned).toEqual([]);
    expect(Object.keys(open.market!.directions)).toHaveLength(32);
    expect(open.market!.step).toBe('season');
  });

  it('the window opens when the draft ends', () => {
    expect(open.market!.step).toBe('season');
    expect(drafted.market!.step).toBe('resign');
    expect(drafted.draft!.at).toBe(drafted.draft!.picks.length);
    expect(drafted.draft!.done).not.toBe(true);
    expect(men(drafted).filter((p) => p.expiring === true).length).toBeGreaterThan(100);
  });
});

describe('the window closes', () => {
  let after: LeagueState;
  beforeAll(() => { after = advanceMarket(drafted, { staff: true }); });

  it('computer teams keep who they should', () => {
    expect(after.market!.step).toBe('done');
    const pool = after.freeAgents!;
    expect(men(after).some((p) => p.expiring !== undefined)).toBe(false);
    expect(pool.some((f) => f.player.expiring !== undefined)).toBe(false);
    const ids = [...men(after).map((p) => p.id), ...pool.map((f) => f.player.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of pool) { expect(f.from).not.toBeNull(); expect(f.ask.years).toBeGreaterThanOrEqual(1); }
    const signed = after.market!.signed.filter((s) => s.kind === 'resign');
    expect(signed.length).toBeGreaterThan(0);
    expect(after.offseason!.resigned.length).toBeGreaterThan(0);
    const byId = new Map(men(after).map((p) => [p.id, p] as const));
    for (const s of signed) {
      const p = byId.get(s.id);
      if (p === undefined) continue; // pushed out by an arrival afterwards
      expect(s.to).toBe(after.clubs.find((c) => c.players.some((q) => q.id === s.id))!.id);
      expect(p.contract!.years[0]!.season).toBe('2027-28');
      expect(p.contract!.years.length).toBe(s.years);
      expect(s.years).toBeGreaterThanOrEqual(1);
      expect(s.years).toBeLessThanOrEqual(7);
      expect(p.contract!.capHit).toBe(s.capHit);
      expect(p.contract!.expiry).toBe(p.age + s.years < 27 ? 'RFA' : 'UFA');
      expect(s.capHit % TUNING.market.round).toBe(0);
    }
    expect(after.market!.signed.length).toBe(signed.length);
    // The user's holes name the men who left.
    expect(Array.isArray(after.offseason!.holes)).toBe(true);
  });

  it('no team is over the limit and every roster is legal after the summer', () => {
    const st = closeSeason(done);
    const upper = st.capLimits.upper;
    expect(upper).toBe(nextUpper(done));
    for (const c of st.clubs) {
      expect(c.cap.hit + c.cap.dead, c.id).toBeLessThanOrEqual(upper);
      expect(c.cap.space).toBe(upper - c.cap.hit - c.cap.dead);
      const n = { F: 0, D: 0, G: 0 };
      for (const p of c.players) n[groupOf(p.position)]++;
      expect(n.F, c.id).toBeGreaterThanOrEqual(14);
      expect(n.D, c.id).toBeGreaterThanOrEqual(8);
      expect(n.G, c.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('the summer is the same in one run and through a save', () => {
    const one = closeSeason(done);
    const half = loadFromJson(saveToJson(drafted), leagueFile(), undefined, file);
    expect(half.market!.step).toBe('resign');
    const two = marketSim(half, { staff: true });
    expect(saveToJson(two)).toBe(saveToJson(one));
  });
});

describe('summers after summers', () => {
  it('three summers hold', () => {
    let st: LeagueState = done;
    let before = 0;
    for (let k = 0; k < 3; k++) {
      const signedBefore = st.freeAgents?.map((f) => f.player.id) ?? [];
      const closed = closeSeason(st);
      if (k > 0) {
        // The pool of the summer before left unsigned at this summer's opening.
        for (const id of signedBefore) {
          expect(closed.alumni![id]?.left, id).toBe('unsigned');
          expect(closed.dev[id]).toBeUndefined();
        }
        expect(signedBefore.length).toBeGreaterThan(0);
      }
      before = closed.freeAgents!.length;
      expect(before).toBeGreaterThan(0);
      const poolAges = new Map(closed.freeAgents!.map((f) => [f.player.id, f.player.age] as const));
      st = startNextSeason(closed);
      expect(st.market!.signed).toEqual([]);
      expect(st.market!.step).toBe('season');
      for (const f of st.freeAgents!) expect(f.player.age).toBe(poolAges.get(f.player.id)! + 1);
      st = played(st);
    }
  });

  it('a pool man keeps his records', () => {
    const closed = closeSeason(done);
    const next = startNextSeason(closed);
    const poolIds = closed.freeAgents!.map((f) => f.player.id);
    expect(poolIds.length).toBeGreaterThan(0);
    for (const s of [closed, next]) {
      for (const id of poolIds) {
        expect(s.dev[id], id).toBeDefined();
        expect(s.shown[id], id).toBeDefined();
        expect(s.careerBase![id], id).toBeDefined();
        expect(s.gamesBefore[id], id).toBeDefined();
      }
    }
    expect(poolIds.some((id) => closed.careers![id] !== undefined)).toBe(true);
    // A save carries the pool and loads back byte for byte.
    const text = saveToJson(next);
    expect(saveToJson(loadFromJson(text, leagueFile(), undefined, file))).toBe(text);
  });
});

describe('rookies', () => {
  it('rookies cost at least the minimum', () => {
    const rich = { ...drafted, capLimits: { upper: 130_000_000, lower: 96_000_000 } };
    const st = marketSim(rich, { staff: true });
    const hit = minimumHit(nextUpper(rich));
    expect(hit).toBeGreaterThan(TUNING.rookies.contract.capHit);
    const fresh = st.offseason!.rookies.map((r) => men(st).find((p) => p.id === r.id)).filter((p) => p !== undefined);
    expect(fresh.length).toBeGreaterThan(0);
    for (const p of fresh) expect(p!.contract!.capHit).toBe(hit);
  });
});

/** The market switch: contracts that end are marked, computer teams re-sign, the rest go to the pool, the cap is a rule. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { advanceMarket, closeSeason, coachSetup, draftSim, loadFromJson, marketSim, newLeague, openSummer, saveToJson, setClub, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { capNext, nextUpper } from '../src/market';
import { flatContract } from '../src/labels';
import { askOf, groupOf, minimumHit, teamPays } from '../src/value';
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
    expect(after.market!.step).toBe('fa');
    const pool = after.freeAgents!;
    // A restricted man whose team keeps his rights stays on it, still expiring, through free agency.
    expect(men(after).filter((p) => p.expiring !== undefined).every((p) => p.contract?.expiry === 'RFA')).toBe(true);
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
  });

  it('re-signed men passed the rule; the cap and the reserve hold', () => {
    const upper = nextUpper(drafted);
    const before = new Map(drafted.clubs.map((c) => [c.id, c] as const));
    const dir = drafted.market!.directions;
    const keepOf = (cid: string, g: 'F' | 'D' | 'G') => new Set(before.get(cid)!.players.filter((q) => groupOf(q.position) === g)
      .map((q) => ({ id: q.id, pays: teamPays(drafted, cid, dir[cid]!, q, upper, q.contract?.expiry === 'RFA') }))
      .sort((a, b) => b.pays - a.pays || (a.id < b.id ? -1 : 1)).slice(0, TUNING.market.keep[g]).map((x) => x.id));
    let checked = 0;
    for (const sg of after.market!.signed.filter((x) => x.kind === 'resign')) {
      const club = before.get(sg.to)!;
      const old = club.players.find((p) => p.id === sg.id)!;
      const rfa = old.contract?.expiry === 'RFA';
      const ask = askOf(old, drafted, upper, rfa);
      expect(sg.capHit).toBe(ask.capHit);
      expect(ask.capHit).toBeLessThanOrEqual(teamPays(drafted, sg.to, dir[sg.to]!, old, upper, rfa));
      const s = drafted.shown[old.id];
      const upside = rfa && s !== undefined && !s.locked && s.range !== null && (s.range[0] + s.range[1]) / 2 > old.overall;
      expect(keepOf(sg.to, groupOf(old.position)).has(old.id) || upside, old.id).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
    // Nobody who asked more than his team would pay was kept.
    for (const f of after.freeAgents!.filter((x) => x.day === 0)) {
      if (f.from === drafted.userClub) continue;
      expect(after.market!.signed.some((x) => x.id === f.player.id)).toBe(false);
    }
  });

  it('a man is kept when he passes all three tests and sent to the pool when he fails one', () => {
    const upper = nextUpper(drafted);
    const T = drafted.clubs.find((c) => c.id === 'TOR')!;
    const dir = drafted.market!.directions['TOR']!;
    const all = men(drafted);
    const signed = all.filter((p) => p.expiring !== true && groupOf(p.position) === 'F').sort((a, b) => b.overall - a.overall).slice(40, 53);
    const pays = (p: (typeof all)[number]) => teamPays(drafted, 'TOR', dir, p, upper, false);
    const ufa = (p: (typeof all)[number]) => ({ ...p, expiring: true as const, contract: flatContract('2026-27', 1, 1_000_000, 'UFA') });
    const exp = all.filter((p) => p.expiring === true && groupOf(p.position) === 'F');
    const X = exp.filter((p) => askOf(ufa(p), drafted, upper).capHit <= pays(ufa(p))).sort((a, b) => b.overall - a.overall)[0]!;
    const Y = exp.find((p) => askOf(ufa(p), drafted, upper).capHit > pays(ufa(p)) && p.id !== X.id)!;
    const lowest = Math.min(...signed.map(pays));
    const Z = exp.filter((p) => p.id !== X.id && p.id !== Y.id && askOf(ufa(p), drafted, upper).capHit <= pays(ufa(p)) && pays(ufa(p)) < lowest).sort((a, b) => a.overall - b.overall)[0]!;
    expect(X && Y && Z).toBeTruthy();
    const keepers = [...signed, ...all.filter((p) => p.expiring !== true && groupOf(p.position) === 'D').sort((a, b) => b.overall - a.overall).slice(0, 8), ...all.filter((p) => p.expiring !== true && p.position === 'G').slice(0, 3)];
    const hit = minimumHit(upper);
    const roster = [...keepers.map((p) => ({ ...p, contract: flatContract('2027-28', 2, hit, 'UFA') })), ufa(X), ufa(Y), ufa(Z)];
    const ids = new Set(roster.map((p) => p.id));
    const clubs = drafted.clubs.map((c) => (c.id === 'TOR' ? { ...c, players: roster, lines: null, units: null, goalie: null, scratches: [], locks: undefined, deadMoney: undefined } : { ...c, players: c.players.filter((p) => !ids.has(p.id)) }));
    void T;
    const out = advanceMarket({ ...drafted, clubs }, { staff: true });
    const tor = out.clubs.find((c) => c.id === 'TOR')!;
    expect(tor.players.some((p) => p.id === X.id && p.expiring === undefined && p.contract!.years[0]!.season === '2027-28')).toBe(true);
    const pool = new Map(out.freeAgents!.map((f) => [f.player.id, f] as const));
    expect(pool.get(Y.id)?.from).toBe('TOR');
    expect(pool.get(Z.id)?.from).toBe('TOR');
  });

  it("the user's lines get holes when his expiring men leave", () => {
    const van = drafted.clubs.find((c) => c.id === 'VAN')!;
    const coach = coachSetup({ ...van, lines: null, units: null, goalie: null, scratches: [], locks: undefined }, { backToBack: false, gameSeed: 0 });
    const lines = JSON.parse(JSON.stringify(coach.lines)) as NonNullable<typeof van.lines>;
    const inLines = new Set([...lines.forwards.flat(), ...lines.defence.flat(), lines.goalie]);
    const leaving = van.players.filter((p) => p.expiring === true && p.contract?.expiry !== 'RFA' && inLines.has(p.id));
    expect(leaving.length).toBeGreaterThan(0);
    const st = setClub({ ...drafted, market: { ...drafted.market!, auto: false } }, 'VAN', { lines });
    const out = advanceMarket(st);
    const v = out.clubs.find((c) => c.id === 'VAN')!;
    const pool = new Set(out.freeAgents!.map((f) => f.player.id));
    const holes = out.offseason!.holes.join('\n');
    for (const p of leaving) {
      expect(pool.has(p.id), p.name).toBe(true);
      expect(v.lines === null || ![...v.lines.forwards.flat(), ...v.lines.defence.flat(), v.lines.goalie].includes(p.id)).toBe(true);
      expect(holes, p.name).toContain(p.name);
    }
    const roster = new Set(v.players.map((p) => p.id));
    const named = [...(v.lines ? [...v.lines.forwards.flat(), ...v.lines.defence.flat(), v.lines.goalie] : []), ...(v.goalie ? [v.goalie] : []), ...v.scratches, ...Object.values(v.units ?? {}).flat(2)].filter((id) => id !== '');
    for (const id of named) expect(roster.has(id), id).toBe(true);
  });

  it('a team near the limit takes no arrival it cannot afford', () => {
    const upper = nextUpper(drafted);
    const best = (g: 'F' | 'D' | 'G', n: number) => men(drafted).filter((p) => p.expiring !== true && groupOf(p.position) === g).sort((a, b) => b.overall - a.overall).slice(20, 20 + n);
    const keep = [...best('F', 14), ...best('D', 8), ...best('G', 3)];
    expect(keep).toHaveLength(25);
    const total = upper - 100_000, each = Math.floor(total / 25 / 25_000) * 25_000;
    const players = keep.map((p, i) => ({ ...p, expiring: undefined, contract: flatContract('2027-28', 2, i === 0 ? total - each * 24 : each, 'UFA') }));
    for (const p of players) delete (p as { expiring?: true }).expiring;
    const ids = new Set(players.map((p) => p.id));
    const clubs = drafted.clubs.map((c) => (c.id === 'TOR' ? { ...c, players, lines: null, units: null, goalie: null, scratches: [], locks: undefined } : { ...c, players: c.players.filter((p) => !ids.has(p.id)) }));
    const prospects = drafted.prospects!.map((q) => (q.club === 'TOR' ? { ...q, level: 99 } : q));
    const held = prospects.filter((q) => q.club === 'TOR');
    expect(held.length).toBeGreaterThan(0);
    const start = { ...drafted, clubs, prospects };
    expect(capNext(start, 'TOR')).toBe(upper - 100_000);
    const out = marketSim(start, { staff: true });
    const c = out.clubs.find((x) => x.id === 'TOR')!;
    expect(c.cap.hit + c.cap.dead).toBeLessThanOrEqual(out.capLimits.upper);
    const still = new Set(out.prospects!.filter((q) => q.club === 'TOR').map((q) => q.id));
    // The same team with room signs merit arrivals: those men are the ones kept waiting here.
    const cheap = { ...start, clubs: start.clubs.map((x) => (x.id === 'TOR' ? { ...x, players: x.players.map((p) => ({ ...p, contract: flatContract('2027-28', 2, 1_000_000, 'UFA') })) } : x)) };
    const free = marketSim(cheap, { staff: true });
    const arrivals = free.offseason!.rookies.filter((r) => r.club === 'TOR').map((r) => r.id).filter((id) => held.some((q) => q.id === id));
    expect(arrivals.length).toBeGreaterThan(0);
    expect(out.offseason!.rookies.filter((r) => r.club === 'TOR')).toEqual([]);
    for (const id of arrivals) expect(still.has(id), id).toBe(true);
  });

  it('no team is over the limit and every roster is legal after the summer (seeds 1, 2, 3)', () => {
    for (const seed of [1, 2, 3]) {
      const base = seed === 3 ? done : played(mk(seed));
      const st = closeSeason(base);
      const upper = st.capLimits.upper;
      expect(upper).toBe(nextUpper(base));
      for (const c of st.clubs) {
        expect(c.cap.hit + c.cap.dead, `${seed} ${c.id}`).toBeLessThanOrEqual(upper);
        expect(c.cap.space).toBe(upper - c.cap.hit - c.cap.dead);
        const n = { F: 0, D: 0, G: 0 };
        for (const p of c.players) n[groupOf(p.position)]++;
        expect(n.F, c.id).toBeGreaterThanOrEqual(14);
        expect(n.D, c.id).toBeGreaterThanOrEqual(8);
        expect(n.G, c.id).toBeGreaterThanOrEqual(3);
      }
    }
  }, 120000);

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
    // The whole pool as the window leaves it (free agency then signs most of them): their records go on with them.
    const window = advanceMarket(drafted, { staff: true });
    const poolIds = window.freeAgents!.map((f) => f.player.id);
    expect(poolIds.length).toBeGreaterThan(50);
    for (const s of [closed, next]) {
      for (const id of poolIds) {
        expect(s.dev[id], id).toBeDefined();
        expect(s.shown[id], id).toBeDefined();
        expect(s.careerBase![id], id).toBeDefined();
        expect(s.gamesBefore[id], id).toBeDefined();
      }
    }
    // Free agency empties most of the pool: the men with career lines are the ones the window sent there.
    expect(window.freeAgents!.some((f) => window.careers![f.player.id] !== undefined)).toBe(true);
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

describe('the end of the summer', () => {
  it('nextUpper before the summer completes is the limit after it, and a signing then is for next season', () => {
    const st = closeSeason(done);
    expect(st.capLimits.upper).toBe(nextUpper(drafted));
    expect(st.market!.step).toBe('done');
  });

  it('a man pushed out by an arrival is not among the summer\'s signings', () => {
    const st = closeSeason(done);
    const pool = new Set(st.freeAgents!.map((f) => f.player.id));
    // On this seed an arrival pushes one man out: he is in the pool (day 11, not barred) and on the summary's released list, so the loop below has something to check.
    const pushed = st.freeAgents!.filter((f) => f.day === 11 && f.barred === undefined);
    expect(pushed.length).toBeGreaterThan(0);
    for (const f of pushed) expect((st.offseason!.released ?? []).some((r: { id: string }) => r.id === f.player.id)).toBe(true);
    for (const sg of st.market!.signed) expect(pool.has(sg.id), sg.id).toBe(false);
  });

  it('a market league with no prospects closes and starts the next season', () => {
    const full = played(newLeague(leagueFile(), 'VAN', 3, { growth: true, market: true }));
    const { prospects: _p, ...base } = full;
    const st = closeSeason(base as LeagueState);
    expect(st.draft).toBeUndefined();
    expect(st.market!.step).toBe('done');
    const next = startNextSeason(st);
    expect(next.market!.step).toBe('season');
    expect(next.freeAgents!.length).toBe(st.freeAgents!.length);
  });
});

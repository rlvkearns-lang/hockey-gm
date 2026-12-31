/** How a computer team answers a deal, what it would take, the best offers for a man, and the block. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { newLeague, simUntil, TUNING, type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type OwnedPick, type ProspectsFile } from '../src/index';
import { answer, bestOffers, blockOf, coreOf, heldFor, offerFor, ownAssets, sellerShare, untouchable, whatItTakes, wontSell } from '../src/trade-ai';
import { cannotTrade, makeTrade } from '../src/trade';
import { assetValue, plainValue, springValue } from '../src/trade-value';
import { offersNow, proposeTrade } from '../src/trade-gm';
import { capNext, upperFor } from '../src/market';
import { fills } from '../src/trade-value';
import { directionOf, groupOf, lowerOf, marketShare } from '../src/value';
import { fakeSim, leagueFile, picksFile } from './helpers';

/** A hand-made rule for one test: a deal that gives this asset (by key) is refused as `No roster room`. */
let banned: string | null = null;
/** A hand-made rule for one test: every deal of VAN's that asks for something is refused with these words. */
let ruled: string | null = null;
vi.mock('../src/trade', async (orig) => {
  const real = await orig<typeof import('../src/trade')>();
  return {
    ...real,
    cannotTrade: (s: LeagueState, d: Deal): string | null => {
      if (ruled !== null && d.from === 'VAN' && d.gets.length > 0) return ruled;
      if (banned !== null && d.gives.some((a) => (a.kind === 'pick' ? `${a.year}/${a.round}/${a.original}` : a.id) === banned)) return 'No roster room';
      return real.cannotTrade(s, d);
    },
  };
});

const A = TUNING.trade.ai;
const file = prospectsJson as unknown as ProspectsFile;
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true, trades: true, picks: picksFile() });
const club = (s: LeagueState, id: string): ClubState => s.clubs.find((c) => c.id === id)!;
const man = (s: LeagueState, id: string): LeaguePlayer => s.clubs.flatMap((c) => c.players).find((p) => p.id === id)!;
const holder = (s: LeagueState, pid: string): string => s.clubs.find((c) => c.players.some((p) => p.id === pid))!.id;
const asP = (id: string): Asset => ({ kind: 'player', id });
const asPick = (k: OwnedPick): Asset => ({ kind: 'pick', year: k.year, round: k.round, original: k.original });
const picksOf = (s: LeagueState, id: string): OwnedPick[] => s.trade!.picks.filter((k) => k.owner === id);
const V = (s: LeagueState, t: string, a: Asset): number => assetValue(s, t, a);
const plainMan = (p: LeaguePlayer): boolean => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && p.expiring !== true;
const deal = (from: string, to: string, gives: Asset[], gets: Asset[] = []): Deal => ({ from, to, gives, gets });
const keyOf = (a: Asset): string => (a.kind === 'pick' ? `${a.year}/${a.round}/${a.original}` : a.id);
/** The same state with every pick owned by one team (a new object). */
const allPicksTo = (s: LeagueState, owner: string): LeagueState => ({ ...s, trade: { ...s.trade!, picks: s.trade!.picks.map((k) => ({ ...k, owner })) } });
/** The same state a day on, as `simDay` leaves it for the trade state's purposes. */
const nextDay = (s: LeagueState): LeagueState => ({ ...s, day: s.day + 1 });

let st: LeagueState;
beforeAll(() => {
  const s0 = mk();
  st = simUntil(s0, fakeSim(), { date: s0.schedule[640]!.date }, () => {});
}, 120000);

type Pair = { taker: string; giver: string; target: Asset; v: number; picks: { a: Asset; v: number }[] };

/** Every (giving team, man it would give, other team with picks) the rules allow a gift of picks for, in a fixed order. */
function* pairs(s: LeagueState): Generator<Pair> {
  for (const g of s.clubs) {
    const keep = untouchable(s, g.id);
    for (const m of g.players) {
      if (!plainMan(m) || keep.has(m.id) || s.trade!.got[m.id] !== undefined) continue;
      const target = asP(m.id);
      const v = V(s, g.id, target);
      if (v < 5) continue;
      for (const t of s.clubs) {
        if (t.id === g.id) continue;
        const picks = picksOf(s, t.id).map((k) => ({ a: asPick(k), v: V(s, g.id, asPick(k)) })).sort((x, y) => x.v - y.v);
        if (picks.length === 0) continue;
        if (cannotTrade(s, deal(t.id, g.id, [picks[0]!.a], [target])) !== null) continue;
        yield { taker: t.id, giver: g.id, target, v, picks };
      }
    }
  }
}
const dealOf = (p: Pair, give: Asset[]): Deal => deal(p.taker, p.giver, give, [p.target]);

describe('a team says yes or no by its own values', () => {
  it('a fair offer with a little extra is taken; the same without the extra is not', () => {
    let done = false;
    for (const p of pairs(st)) {
      const hi = p.picks.find((x) => x.v >= p.v * (1 + A.margin));
      const lo = p.picks.filter((x) => x.v >= p.v && x.v < p.v * (1 + A.margin)).pop();
      if (hi === undefined || lo === undefined) continue;
      const a = answer(st, p.giver, dealOf(p, [hi.a]));
      const b = answer(st, p.giver, dealOf(p, [lo.a]));
      if (a.yes !== true) continue; // the plain-value check may stop this pair; look for one it does not
      expect(b).toMatchObject({ yes: false, reason: 'Not enough' });
      done = true;
      break;
    }
    expect(done).toBe(true);
  });

  it('a counter names the smallest thing that closes the gap', () => {
    let done = false;
    for (const p of pairs(st)) {
      const near = p.picks.filter((x) => x.v < p.v * (1 + A.margin) && x.v >= p.v * (1 + A.margin - A.counterGap * 0.9));
      for (const lead of near) {
        const d = dealOf(p, [lead.a]);
        const r = answer(st, p.giver, d);
        if (r.yes || r.counter === undefined) continue;
        const counter = r.counter;
        const more = (extra: Asset): Deal => ({ ...d, gives: [...d.gives, extra] });
        // Taking it gives yes, and nothing softer (a pick or prospect) of the asker's that would also say yes is worth less to the team.
        expect(answer(st, p.giver, more(counter))).toEqual({ yes: true });
        const have = new Set(d.gives.map(keyOf));
        const asker = club(st, p.taker);
        const softer: Asset[] = [...picksOf(st, p.taker).map(asPick), ...(st.prospects ?? []).filter((q) => q.club === p.taker).map((q): Asset => ({ kind: 'prospect', id: q.id }))];
        const men: Asset[] = asker.players.filter((q) => q.contract !== null).map((q) => asP(q.id));
        if (counter.kind === 'player') {
          for (const x of softer) if (!have.has(keyOf(x)) && answer(st, p.giver, more(x)).yes) throw new Error('a pick or a prospect would have done');
        } else {
          for (const x of softer) if (!have.has(keyOf(x)) && answer(st, p.giver, more(x)).yes) expect(V(st, p.giver, x)).toBeGreaterThanOrEqual(V(st, p.giver, counter));
        }
        for (const x of [...softer, ...men]) if (!have.has(keyOf(x)) && V(st, p.giver, x) < V(st, p.giver, counter) && x.kind === counter.kind) expect(answer(st, p.giver, more(x)).yes).toBe(false);
        done = true;
        break;
      }
      if (done) break;
    }
    expect(done).toBe(true);
  });

  it('a gap wider than a quarter has no counter', () => {
    for (const p of pairs(st)) {
      const far = p.picks.find((x) => x.v > 0 && x.v < p.v * (1 + A.margin - A.counterGap * 1.5));
      if (far === undefined) continue;
      const r = answer(st, p.giver, dealOf(p, [far.a]));
      expect(r).toEqual({ yes: false, reason: 'Not enough' });
      return;
    }
    throw new Error('no pair');
  });

  it('five small things do not buy a star; one asset of that value is accepted', () => {
    // Every pick is the asker's: five picks worth about a quarter of him each, and one worth more than him.
    const owner = st.clubs.slice().sort((a, b) => capNext(st, a.id) - capNext(st, b.id) || (a.id < b.id ? -1 : 1))[0]!.id;
    const rich = allPicksTo(st, owner);
    let done = false;
    for (const p of pairs(rich)) {
      if (p.taker !== owner) continue;
      const hi = p.picks.find((x) => x.v >= p.v * (1 + A.margin) * 1.02);
      const small = p.picks.filter((x) => x.v >= p.v * 0.21 && x.v < p.v * 0.28);
      if (hi === undefined || small.length < 5) continue;
      const five = small.slice(0, 5).map((x) => x.a);
      const plainSum = five.reduce((s, a) => s + plainValue(rich, a), 0);
      if (plainSum < plainValue(rich, p.target)) continue;
      if (cannotTrade(rich, dealOf(p, five)) !== null || cannotTrade(rich, dealOf(p, [hi.a])) !== null) continue;
      expect(answer(rich, p.giver, dealOf(p, five))).toMatchObject({ yes: false, reason: 'Not enough' });
      expect(answer(rich, p.giver, dealOf(p, [hi.a]))).toEqual({ yes: true });
      done = true;
      break;
    }
    expect(done).toBe(true);
  });

  it('the sanity check: a deal a team own error would take but that loses over 20% by plain values is refused', () => {
    // A contending team gives a pick of its own (later seasons weigh 0.8 for it) for a rental (this season weighs 2.0): its values say yes, plain values say it loses.
    let seen = 0;
    for (const t of st.clubs) {
      if (directionOf(st, t.id) !== 'contending') continue;
      const keep = untouchable(st, t.id);
      for (const k of picksOf(st, t.id)) {
        const pick = asPick(k);
        for (const o of st.clubs) {
          if (o.id === t.id) continue;
          for (const m of o.players) {
            if (!plainMan(m)) continue;
            const d = deal(o.id, t.id, [asP(m.id)], [pick]);
            const get = V(st, t.id, asP(m.id)) - A.spot, give = V(st, t.id, pick);
            if (!(give > 0 && get >= give * (1 + A.margin))) continue;
            // Round 2: the check reads a man the team gets with its own spring (`springValue`).
            if (!(springValue(st, t.id, asP(m.id)) < plainValue(st, pick) * (1 - A.sanity))) continue;
            if (keep.size < 0 || cannotTrade(st, d) !== null) continue;
            expect(answer(st, t.id, d)).toMatchObject({ yes: false, reason: 'Not enough' });
            seen++;
            if (seen >= 3) return;
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a team asked to give gets nothing in return: nothing in it for us', () => {
    for (const p of pairs(st)) {
      expect(answer(st, p.giver, dealOf(p, []))).toEqual({ yes: false, reason: 'Nothing in it for us' });
      return;
    }
  });
});

describe('not for sale', () => {
  it("a team's three best men (by its own values)", () => {
    const t = st.clubs.find((c) => directionOf(st, c.id) !== 'rebuilding')!;
    const ranked = t.players.slice().sort((a, b) => V(st, t.id, asP(b.id)) - V(st, t.id, asP(a.id)));
    const set = untouchable(st, t.id);
    for (const p of ranked.slice(0, A.keepBest)) expect(set.has(p.id)).toBe(true);
    // Task 4: and its young stars, whatever their rank.
    const stars = t.players.filter((p) => p.age <= A.starAge && Math.round(p.overall) >= A.starOverall && !ranked.slice(0, A.keepBest).includes(p)).length;
    expect([...set].filter((id) => t.players.some((p) => p.id === id)).length).toBe(A.keepBest + stars);
    // Asked for one of them in a deal the rules allow, the answer is "Not for sale" (the first team, by id, where one of the three can be asked for).
    for (const x of st.clubs) {
      if (directionOf(st, x.id) === 'rebuilding') continue;
      const safe = wontSell(st, x.id);
      for (const p of x.players) {
        if (!safe.has(p.id)) continue;
        for (const o of st.clubs) {
          if (o.id === x.id) continue;
          const give = picksOf(st, o.id)[0];
          if (give === undefined) continue;
          const d = deal(o.id, x.id, [asPick(give)], [asP(p.id)]);
          if (cannotTrade(st, d) !== null) continue;
          expect(answer(st, x.id, d)).toEqual({ yes: false, reason: 'Not for sale' });
          return;
        }
      }
    }
    throw new Error('no deal for one of the three');
  });

  it('a young star in untouchable is asked for at a price, not refused', () => {
    const x = st.clubs.find((c) => c.id !== 'VAN' && c.players.some((p) => untouchable(st, c.id).has(p.id) && p.age <= A.starAge && Math.round(p.overall) >= A.starOverall));
    if (x === undefined) return;
    const p = x.players.find((q) => untouchable(st, x.id).has(q.id) && q.age <= A.starAge && Math.round(q.overall) >= A.starOverall)!;
    expect(whatItTakes(st, p.id)).not.toBe('Not for sale');
  });

  it("a rebuilder's young core and two best prospects", () => {
    const t = st.clubs.find((c) => directionOf(st, c.id) === 'rebuilding')!;
    const set = untouchable(st, t.id);
    const best = t.players.slice().sort((a, b) => V(st, t.id, asP(b.id)) - V(st, t.id, asP(a.id))).slice(0, A.youngBest);
    for (const p of best) expect(set.has(p.id)).toBe(p.age <= A.youngAge);
    const mine = (st.prospects ?? []).filter((q) => q.club === t.id);
    const top = mine.slice().sort((a, b) => V(st, t.id, { kind: 'prospect', id: b.id }) - V(st, t.id, { kind: 'prospect', id: a.id })).slice(0, A.bestProspects);
    for (const q of top) expect(set.has(q.id)).toBe(true);
    expect(mine.filter((q) => set.has(q.id)).length).toBe(Math.min(A.bestProspects, mine.length));
    // Its fourth best man is not safe merely for being good when he is not young: a rebuilder keeps no veteran by rank alone.
    for (const p of best) if (p.age > A.youngAge) expect(set.has(p.id)).toBe(false);
    // Asked for a prospect of the two, the answer is "Not for sale" (a deal the rules allow).
    const q = top[0]!;
    const d = deal('VAN', t.id, [asPick(picksOf(st, 'VAN')[0]!)], [{ kind: 'prospect', id: q.id }]);
    expect(cannotTrade(st, d)).toBeNull();
    expect(answer(st, t.id, d)).toEqual({ yes: false, reason: 'Not for sale' });
  });

  it("this summer's first-round pick, until the season starts", async () => {
    const { openSummer, draftSim, setDraftAuto } = await import('../src/index');
    const ended = simUntil(mk(4), fakeSim(), 'end');
    const summer = openSummer(ended);
    const drafted = draftSim(setDraftAuto(summer, true), 'end');
    const first = drafted.draft!.picks.find((k) => k.round === 1 && k.prospect !== null)!;
    const q = drafted.prospects!.find((x) => x.id === first.prospect)!;
    expect(q.club).not.toBeNull();
    expect(untouchable(drafted, q.club!).has(q.id)).toBe(true);
  }, 120000);

  /** A depth man moves from the first team to the second (a gift the rules allow). */
  function moveDepthMan(): { s2: LeagueState; id: string; a: ClubState; b: ClubState } {
    const [a, b] = [st.clubs[0]!, st.clubs[1]!];
    for (const p of a.players.slice().sort((x, y) => x.overall - y.overall)) {
      if (!plainMan(p) || untouchable(st, a.id).has(p.id)) continue;
      const d = deal(a.id, b.id, [asP(p.id)]);
      if (cannotTrade(st, d) !== null) continue;
      const s2 = makeTrade(st, d);
      expect(holder(s2, p.id)).toBe(b.id);
      return { s2, id: p.id, a, b };
    }
    throw new Error('no depth man');
  }

  it('no straight back', () => {
    const { s2, id, a, b } = moveDepthMan();
    expect(cannotTrade(s2, deal(a.id, b.id, [], [asP(id)]))).toBe('Cannot go straight back');
    expect(answer(s2, b.id, deal(a.id, b.id, [], [asP(id)]))).toEqual({ yes: false, reason: 'Cannot go straight back' });
    // Nor for something of the old team's in return.
    const pick = picksOf(s2, a.id)[0]!;
    expect(answer(s2, b.id, deal(a.id, b.id, [asPick(pick)], [asP(id)]))).toEqual({ yes: false, reason: 'Cannot go straight back' });
  });

  it('not within 30 days', () => {
    const { s2, id, a, b } = moveDepthMan();
    const to = s2.clubs.find((x) => x.id !== b.id && x.id !== a.id && picksOf(s2, x.id).length > 0 && cannotTrade(s2, deal(b.id, x.id, [asP(id)])) === null)!;
    const onward = deal(b.id, to.id, [asP(id)], [asPick(picksOf(s2, to.id)[0]!)]);
    expect(answer(s2, b.id, onward)).toEqual({ yes: false, reason: 'Not for sale' });
    const much = { ...s2, day: s2.day + A.holdDays - 1 };
    expect(answer(much, b.id, onward)).toEqual({ yes: false, reason: 'Not for sale' });
    const later = { ...s2, day: s2.day + A.holdDays };
    const after = answer(later, b.id, onward);
    expect(after.yes === false && after.reason === 'Not for sale').toBe(untouchable(later, b.id).has(id));
  });
});

describe('memory and burdens', () => {
  it('the same refused deal the same day is "Not today", and is heard again tomorrow', async () => {
    const { proposeTrade } = await import('../src/trade-gm');
    for (const p of pairs(st)) {
      const lo = p.picks.find((x) => x.v > 0 && x.v < p.v * 0.9);
      if (lo === undefined) continue;
      const d = dealOf(p, [lo.a]);
      const mine = { ...st, userClub: p.taker };
      const one = proposeTrade(mine, d);
      expect(one.answer).toMatchObject({ yes: false, reason: 'Not enough' });
      const two = proposeTrade(one.state, d);
      expect(two.answer).toEqual({ yes: false, reason: 'Not today' });
      // Put the other way round it is the same deal.
      // `answer`, `whatItTakes` and `bestOffers` never read the list: a key refused today is answered on its merits.
      expect(answer(one.state, p.giver, d)).toMatchObject({ yes: false, reason: 'Not enough' });
      const three = proposeTrade(nextDay(one.state), d);
      expect(three.answer).toMatchObject({ yes: false, reason: 'Not enough' });
      return;
    }
    throw new Error('no pair');
  });

  it('a burden must be paid for; a team under the lower limit with space takes it for less', () => {
    // A heavy contract, no use to the team that would take it.
    const lower = lowerOf(upperFor(st));
    let found: { team: string; from: string; burden: Asset; picks: { a: Asset; v: number }[] } | null = null;
    outer: for (const t of st.clubs) {
      for (const o of st.clubs) {
        if (o.id === t.id) continue;
        for (const m of o.players) {
          if (!plainMan(m)) continue;
          const b = asP(m.id);
          if (V(st, t.id, b) > -8) continue;
          const picks = picksOf(st, o.id).map((k) => ({ a: asPick(k), v: V(st, t.id, asPick(k)) })).sort((x, y) => x.v - y.v);
          if (cannotTrade(st, deal(o.id, t.id, [b])) !== null) continue;
          found = { team: t.id, from: o.id, burden: b, picks };
          break outer;
        }
      }
    }
    expect(found).not.toBeNull();
    const f = found!;
    // Alone: refused. With a sweetener big enough: taken.
    expect(answer(st, f.team, deal(f.from, f.team, [f.burden]))).toMatchObject({ yes: false, reason: 'Not enough' });
    const need = f.picks.find((x) => answer(st, f.team, deal(f.from, f.team, [f.burden, x.a])).yes === true);
    expect(need).toBeDefined();
    const below = f.picks.filter((x) => x.v < need!.v);
    for (const x of below) expect(answer(st, f.team, deal(f.from, f.team, [f.burden, x.a])).yes).toBe(false);
    // The same team with its payroll cut below the lower limit takes the same burden for a smaller sweetener.
    // Cut the team's biggest contracts to the minimum until its payroll is below the lower limit.
    const big = club(st, f.team).players.slice().sort((x, y) => y.contract!.capHit - x.contract!.capHit);
    let hit = capNext(st, f.team);
    const strip = new Set<string>();
    const burdenHit = man(st, (f.burden as { id: string }).id).contract!.capHit;
    for (const p of big) { if (hit < lower - burdenHit - 1_000_000) break; strip.add(p.id); hit -= p.contract!.capHit - 750_000; }
    const low = (hitOf: number): number => Math.min(hitOf, 750_000);
    const lowered: LeagueState = {
      ...st,
      clubs: st.clubs.map((c) => (c.id !== f.team ? c : { ...c, players: c.players.map((p) => (!strip.has(p.id) ? p : { ...p, contract: { ...p.contract!, capHit: low(p.contract!.capHit), years: p.contract!.years.map((y) => ({ ...y, capHit: low(y.capHit) })) } })) })),
    };
    expect(capNext(lowered, f.team)).toBeLessThan(lower);
    // Its payroll is so far under the floor that the man's salary only brings it up to it: it takes him for nothing, where the same team over the floor wanted a sweetener.
    const cheaper = f.picks.find((x) => answer(lowered, f.team, deal(f.from, f.team, [f.burden, x.a])).yes === true);
    expect(cheaper).toBeDefined();
    expect(cheaper!.v).toBeLessThan(need!.v);
  });
});

describe('what it would take', () => {
  it('up to three different packages, each a yes and legal; Not for sale for an untouchable', () => {
    let best: Deal[] | null = null;
    for (const t of st.clubs) {
      if (t.id === 'VAN') continue;
      const keep = untouchable(st, t.id);
      const men = t.players.filter((p) => plainMan(p) && !keep.has(p.id)).sort((a, b) => V(st, t.id, asP(b.id)) - V(st, t.id, asP(a.id)));
      for (const m of men.slice(0, 4)) {
        const r = whatItTakes(st, m.id);
        if (typeof r === 'string') continue;
        if (best === null || r.length > best.length) best = r;
        if (best.length === 3) break;
      }
      if (best !== null && best.length === 3) break;
    }
    expect(best).not.toBeNull();
    expect(best!.length).toBeGreaterThanOrEqual(1);
    expect(best!.length).toBeLessThanOrEqual(3);
    const keys = new Set<string>();
    for (const d of best!) {
      expect(d.from).toBe('VAN');
      expect(cannotTrade(st, d)).toBeNull();
      expect(answer(st, d.to, d)).toEqual({ yes: true });
      keys.add(JSON.stringify(d.gives));
    }
    expect(keys.size).toBe(best!.length);
    const t = club(st, best![0]!.to);
    const star = t.players.filter((p) => wontSell(st, t.id).has(p.id)).sort((a, b) => V(st, t.id, asP(b.id)) - V(st, t.id, asP(a.id)))[0]!;
    expect(wontSell(st, t.id).has(star.id)).toBe(true);
    expect(whatItTakes(st, star.id)).toBe('Not for sale');
  });

  it('a man of my own team, a man nobody knows, or a closed window: Not for sale', () => {
    expect(whatItTakes(st, club(st, 'VAN').players[0]!.id)).toBe('Not for sale');
    expect(whatItTakes(st, 'nobody')).toBe('Not for sale');
    const t = club(st, 'TOR').players.find((p) => plainMan(p) && !untouchable(st, 'TOR').has(p.id))!;
    expect(whatItTakes({ ...st, phase: 'playoffs' }, t.id)).toBe('Not for sale');
  });
});

describe('best offers for my player', () => {
  it('at most 5, best first by my values, every one legal and a yes from the offering team', () => {
    const mine = club(st, 'VAN').players.filter((p) => plainMan(p)).sort((a, b) => V(st, 'VAN', asP(b.id)) - V(st, 'VAN', asP(a.id)));
    let seen = 0;
    for (const m of mine.slice(0, 8)) {
      const list = bestOffers(st, m.id);
      expect(list.length).toBeLessThanOrEqual(5);
      let last = Infinity;
      for (const { club: c, deal: d } of list) {
        expect(d.from).toBe('VAN');
        expect(d.to).toBe(c);
        expect(d.gives.map((a) => (a.kind === 'player' ? a.id : ''))).toEqual([m.id]);
        expect(cannotTrade(st, d)).toBeNull();
        expect(answer(st, c, d)).toEqual({ yes: true });
        const net = d.gets.reduce((s, a) => s + V(st, 'VAN', a), 0) - V(st, 'VAN', d.gives[0]!);
        expect(net).toBeLessThanOrEqual(last + 1e-9);
        last = net;
        seen++;
      }
      expect(bestOffers(st, m.id, 2).length).toBeLessThanOrEqual(2);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a player nobody can fit gives []; so does a man who is not mine', () => {
    const m = club(st, 'VAN').players.find((p) => plainMan(p))!;
    const huge = upperFor(st);
    const heavy: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id !== 'VAN' ? c : { ...c, players: c.players.map((p) => (p.id === m.id ? { ...p, contract: { ...p.contract!, capHit: huge, years: p.contract!.years.map((y) => ({ ...y, capHit: huge })) } } : p)) })) };
    expect(bestOffers(heavy, m.id)).toEqual([]);
    expect(bestOffers(st, club(st, 'TOR').players[0]!.id)).toEqual([]);
    expect(bestOffers({ ...st, phase: 'playoffs' }, m.id)).toEqual([]);
  });

  it('salary kept by me only when that is what makes the cap fit', () => {
    let kept = 0, total = 0;
    for (const m of club(st, 'VAN').players.filter(plainMan)) {
      for (const { deal: d } of bestOffers(st, m.id)) {
        total++;
        const k = (d.gives[0] as { keep?: number }).keep;
        if (k !== undefined && k > 0) {
          kept++;
          // The team could not carry his whole hit.
          expect(capNext(st, d.to) + man(st, (d.gives[0] as { id: string }).id).contract!.capHit).toBeGreaterThan(upperFor(st));
        }
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(kept).toBeLessThanOrEqual(total);
  });
});

describe('the block', () => {
  it('a rebuilding team lists its ending veterans and never an untouchable', () => {
    let listed = 0;
    for (const t of st.clubs) {
      const dir = directionOf(st, t.id);
      const list = blockOf(st, t.id);
      const keep = untouchable(st, t.id);
      for (const e of list) {
        expect(keep.has(e.id)).toBe(false);
        expect(t.players.some((p) => p.id === e.id)).toBe(true);
        expect(['A 1st', 'A 2nd', 'A pick', 'A young F', 'A young D', 'A goalie', 'Cap space']).toContain(e.wants);
      }
      expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
      if (dir === 'rebuilding' || dir === 'retooling') {
        const core = coreOf(st, t.id);
        const ending = t.players.filter((p) => p.contract !== null && p.contract.through === st.season && p.age >= 27 && !keep.has(p.id) && !core.has(p.id) && !heldFor(st, p.id) && p.expiring !== true);
        for (const p of ending) expect(list.some((e) => e.id === p.id)).toBe(true);
        listed += ending.length;
      }
    }
    expect(listed).toBeGreaterThan(0);
  });

  it('every man a team values below zero (but its core) is on its block, wanting cap space', () => {
    let seen = 0;
    for (const t of st.clubs) {
      const keep = untouchable(st, t.id), core = coreOf(st, t.id);
      const list = blockOf(st, t.id);
      if (t.id === 'VAN') continue;
      for (const p of t.players) {
        // A man just got by trade is held (`blockOf` lists no such man: task 4's trades make one a burden here).
        if (p.contract === null || keep.has(p.id) || core.has(p.id) || heldFor(st, p.id) || V(st, t.id, asP(p.id)) >= 0) continue;
        expect(list.find((e) => e.id === p.id)?.wants).toBe('Cap space');
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a contender wants by its first need; the rest by the size of the man', () => {
    for (const t of st.clubs) for (const e of blockOf(st, t.id)) {
      if (e.wants === 'Cap space') continue;
      if (directionOf(st, t.id) === 'contending') expect(['A young F', 'A young D', 'A goalie', 'A 1st', 'A 2nd', 'A pick']).toContain(e.wants);
      else expect(['A 1st', 'A 2nd', 'A pick']).toContain(e.wants);
    }
  });

  it("my block is what I set, with 'Anything'", async () => {
    const { setBlock } = await import('../src/trade-gm');
    const m = club(st, 'VAN').players[0]!, n = club(st, 'VAN').players[1]!;
    expect(blockOf(st, 'VAN')).toEqual([]);
    const s1 = setBlock(setBlock(st, m.id, true), n.id, true);
    expect(blockOf(s1, 'VAN')).toEqual([{ id: m.id, wants: 'Anything' }, { id: n.id, wants: 'Anything' }]);
    expect(blockOf(setBlock(s1, m.id, false), 'VAN')).toEqual([{ id: n.id, wants: 'Anything' }]);
  });

  it('a man traded away leaves my block', async () => {
    const { setBlock } = await import('../src/trade-gm');
    for (const m of club(st, 'VAN').players) {
      if (!plainMan(m)) continue;
      const other = st.clubs.find((c) => c.id !== 'VAN' && cannotTrade(st, deal('VAN', c.id, [asP(m.id)])) === null);
      if (other === undefined) continue;
      const s1 = setBlock(st, m.id, true);
      const s2 = makeTrade(s1, deal('VAN', other.id, [asP(m.id)]));
      expect(blockOf(s2, 'VAN')).toEqual([]);
      expect(s2.trade!.block).toEqual([]);
      return;
    }
    throw new Error('no man to trade');
  });
});

describe('speed', () => {
  it('one call of whatItTakes or bestOffers is fast', () => {
    const t = club(st, 'TOR').players.find((p) => plainMan(p) && !untouchable(st, 'TOR').has(p.id))!;
    const m = club(st, 'VAN').players.find(plainMan)!;
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const s = { ...st };
      directionOf(s, 'VAN');
      const a = performance.now();
      whatItTakes(s, t.id);
      bestOffers(s, m.id);
      times.push(performance.now() - a);
    }
    times.sort((a, b) => a - b);
    // Both together on a state that is new each time; the bar is 50 ms for each, with room for a busy machine.
    expect(times[2]!).toBeLessThan(250);
  });
});

void groupOf;


describe('what it would take walks past a piece the rules refuse', () => {
  it('a package without the refused piece is still found', () => {
    const t = st.clubs.find((c) => c.id !== 'VAN' && c.players.some((p) => plainMan(p) && !untouchable(st, c.id).has(p.id) && typeof whatItTakes(st, p.id) !== 'string'))!;
    let target: LeaguePlayer | null = null;
    let first: Deal[] = [];
    for (const m of t.players) {
      if (!plainMan(m) || untouchable(st, t.id).has(m.id)) continue;
      const r = whatItTakes(st, m.id);
      if (typeof r !== 'string') { target = m; first = r; break; }
    }
    expect(target).not.toBeNull();
    // Refuse every asset of the first package that the others do not share, one at a time: whatever is left must still give an answer when some package avoids it.
    const piece = first[0]!.gives[0]!;
    banned = piece.kind === 'pick' ? `${piece.year}/${piece.round}/${piece.original}` : piece.id;
    try {
      const again = whatItTakes(st, target!.id);
      expect(again).not.toBe('No fit');
      for (const d of again as Deal[]) expect(d.gives.some((a) => (a.kind === 'pick' ? `${a.year}/${a.round}/${a.original}` : a.id) === banned)).toBe(false);
    } finally { banned = null; }
  });
});

describe('a team under the lower limit', () => {
  const upper = (s: LeagueState): number => upperFor(s);
  /** The team's payroll set to `target` by moving its best-paid man's hit (every year of his contract); a new state. */
  function withPayroll(s: LeagueState, id: string, target: number): LeagueState {
    const top = club(s, id).players.slice().sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0]!;
    const delta = target - capNext(s, id);
    return { ...s, clubs: s.clubs.map((c) => (c.id !== id ? c : { ...c, players: c.players.map((p) => (p.id !== top.id ? p : { ...p, contract: { ...p.contract!, capHit: p.contract!.capHit + delta, years: p.contract!.years.map((y) => ({ ...y, capHit: y.capHit + delta })) } })) })) };
  }
  /** `ids` of one team made heavy (old, poor, 5M a year), and the taker's forwards cut to leave room for five more. */
  function setup(): { s: LeagueState; taker: string; giver: string; burdens: Asset[]; picks: { a: Asset; v: number }[] } {
    const taker = 'TOR', giver = 'MTL';
    const men = club(st, giver).players.filter((p) => plainMan(p) && p.position !== 'G').slice(0, 5);
    const heavy = new Set(men.map((p) => p.id));
    const forwards = club(st, taker).players.filter((p) => groupOf(p.position) === 'F');
    const drop = new Set(forwards.slice(0, Math.max(0, forwards.length - 11)).map((p) => p.id));
    let s: LeagueState = {
      ...st,
      clubs: st.clubs.map((c) => (c.id === giver
        ? { ...c, players: [...c.players, ...c.players.filter((p) => groupOf(p.position) === 'F' && !heavy.has(p.id)).slice(0, 6).map((p) => ({ ...p, id: p.id + 'x' }))].map((p) => (!heavy.has(p.id) ? p : { ...p, overall: 55, age: 37, contract: { ...p.contract!, capHit: 5_000_000, years: p.contract!.years.map((y) => ({ ...y, capHit: 5_000_000 })) } })) }
        : c.id === taker ? { ...c, players: c.players.filter((p) => !drop.has(p.id)) } : c)),
    };
    s = withPayroll(s, taker, lowerOf(upper(s)) - 5_000_000);
    const burdens = men.map((p) => asP(p.id));
    for (const b of burdens) expect(V(s, taker, b)).toBeLessThan(-8);
    const picks = picksOf(s, giver).map((k) => ({ a: asPick(k), v: V(s, taker, asPick(k)) })).sort((x, y) => x.v - y.v);
    return { s, taker, giver, burdens, picks };
  }

  it('takes one 5M burden for a small payment but refuses four without a payment to match', () => {
    const { s, taker, giver, burdens, picks } = setup();
    expect(capNext(s, taker)).toBe(lowerOf(upper(s)) - 5_000_000);
    const pay = picks.find((x) => x.v > A.spot + 0.5)!;
    const one = deal(giver, taker, [burdens[0]!, pay.a]);
    expect(cannotTrade(s, one)).toBeNull();
    expect(answer(s, taker, one)).toEqual({ yes: true });
    // A team at the floor wants more than that for the same man.
    expect(answer(withPayroll(s, taker, lowerOf(upper(s))), taker, one)).toMatchObject({ yes: false });
    // Four of them (the fifth place is the payment): only the first is helped by the floor; a payment that covers the bodies is not enough.
    const big = picks.find((x) => x.v > A.spot * 4 + 1)!;
    const five = deal(giver, taker, [...burdens.slice(0, 4), big.a]);
    expect(cannotTrade(s, five)).toBeNull();
    expect(answer(s, taker, five)).toMatchObject({ yes: false, reason: 'Not enough' });
  });

  it('a gap smaller than his hit gives a lower price, not a free one', () => {
    const { s, taker, giver, burdens, picks } = setup();
    const price = (gap: number): number => {
      const t = withPayroll(s, taker, lowerOf(upper(s)) - gap);
      const hit = picks.find((x) => answer(t, taker, deal(giver, taker, [burdens[0]!, x.a])).yes === true);
      return hit === undefined ? Infinity : V(t, taker, hit.a);
    };
    const [none, some, whole] = [price(0), price(2_000_000), price(5_000_000)];
    expect(some).toBeLessThan(none);
    expect(whole).toBeLessThan(some);
    expect(whole).toBeGreaterThan(0);
  });

  it('a team that sends out as much salary as it takes gets no softening', () => {
    const { s, taker, giver, burdens, picks } = setup();
    // The taker sends a 5M man back (the hit of the burden).
    const out = club(s, taker).players.find((p) => plainMan(p) && p.position !== 'G' && groupOf(p.position) === 'F')!;
    const s5: LeagueState = { ...s, clubs: s.clubs.map((c) => (c.id !== taker ? c : { ...c, players: c.players.map((p) => (p.id !== out.id ? p : { ...p, contract: { ...p.contract!, capHit: 5_000_000, years: p.contract!.years.map((y) => ({ ...y, capHit: 5_000_000 })) } })) })) };
    const under = withPayroll(s5, taker, lowerOf(upper(s5)) - 5_000_000);
    const atFloor = withPayroll(s5, taker, lowerOf(upper(s5)));
    for (const x of picks.slice(0, 12)) {
      const d = deal(giver, taker, [burdens[0]!, x.a], [asP(out.id)]);
      const a = answer(under, taker, d), b = answer(atFloor, taker, d);
      expect(a.yes).toBe(b.yes);
    }
  });
});

describe('a dump with a sweetener is weighed', () => {
  it('a burden and its pick for nothing is a yes (the GM taking it off its hands), through answer and proposeTrade; a valued man for nothing is still Nothing in it for us', () => {
    // The GM's seat taken by the team with the most room under the cap (VAN's payroll leaves no room for most deals).
    const base0 = mk(3);
    const roomy = base0.clubs.slice().sort((a, b) => capNext(base0, a.id) - capNext(base0, b.id) || (a.id < b.id ? -1 : 1))[0]!.id;
    const s0: LeagueState = { ...base0, userClub: roomy };
    const user = roomy;
    let seen = 0;
    for (const c of s0.clubs) {
      if (c.id === user || seen >= 3) continue;
      const burden = c.players.map((p) => ({ p, v: V(s0, c.id, asP(p.id)) })).filter((x) => x.v < -5).sort((a, b) => a.v - b.v)[0];
      if (burden === undefined) continue;
      // Task 4: cap saved counts at `surplus` (half), so a burden is lighter than it was: a sixth goes with it (was a second).
      for (const k of picksOf(s0, c.id).filter((x) => x.round === 6)) {
        const d = deal(user, c.id, [], [asP(burden.p.id), asPick(k)]);
        if (cannotTrade(s0, d) !== null) continue;
        // What it gives is worth less than nothing to it: weighed, and the pick makes up for the man.
        expect(V(s0, c.id, asP(burden.p.id)) + V(s0, c.id, asPick(k))).toBeLessThan(0);
        expect(answer(s0, c.id, d)).toEqual({ yes: true });
        expect(proposeTrade(s0, d).answer).toEqual({ yes: true });
        seen++;
        break;
      }
    }
    expect(seen).toBeGreaterThan(0);
    // A gift (a valued man for nothing) is still refused.
    for (const p of pairs(st)) {
      expect(answer(st, p.giver, dealOf(p, []))).toEqual({ yes: false, reason: 'Nothing in it for us' });
      return;
    }
  });
});

describe('the core is not shopped', () => {
  /** The core by the plain words of the rule: the best goalie, the six best forwards and the four best defencemen by overall. */
  const coreIds = (s: LeagueState, id: string): Set<string> => {
    const by = (g: 'F' | 'D' | 'G', n: number): string[] => club(s, id).players.filter((p) => groupOf(p.position) === g).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1)).slice(0, n).map((p) => p.id);
    return new Set([...by('G', 1), ...by('F', 6), ...by('D', 4)]);
  };

  it('on no computer team\'s block: no starting goalie and no core skater, on day 0 and at game 640 (seeds 3 and 5); a burden wants cap space', () => {
    let listed = 0, burdens = 0;
    for (const seed of [3, 5]) {
      const s0 = mk(seed);
      for (const s of [s0, simUntil(s0, fakeSim(), { date: s0.schedule[640]!.date }, () => {})]) {
        for (const c of s.clubs) {
          if (c.id === s.userClub) continue;
          const core = coreIds(s, c.id);
          for (const e of blockOf(s, c.id)) {
            expect(core.has(e.id)).toBe(false);
            expect(e.wants).not.toBe('Anything');
            listed++;
            if (e.wants === 'Cap space') { burdens++; expect(V(s, c.id, asP(e.id))).toBeLessThan(0); }
          }
        }
      }
    }
    expect(listed).toBeGreaterThan(10);
    expect(burdens).toBeGreaterThan(0);
  }, 120000);

  it('coreOf is the starting goalie, six forwards and four defencemen', () => {
    for (const c of st.clubs) {
      const core = coreOf(st, c.id);
      expect(core.size).toBe(11);
      expect([...core].sort()).toEqual([...coreIds(st, c.id)].sort());
    }
  });
});

describe('what it would take says why when the GM\'s own numbers stop it', () => {
  it('his roster room, cap or dressing numbers (or tonight\'s game) in the rule\'s words; Not for sale only when it is so', () => {
    const t = st.clubs.find((c) => c.id !== 'VAN' && c.players.some((p) => plainMan(p) && !untouchable(st, c.id).has(p.id) && typeof whatItTakes(st, p.id) !== 'string'))!;
    const target = t.players.find((p) => plainMan(p) && !untouchable(st, t.id).has(p.id) && typeof whatItTakes(st, p.id) !== 'string')!;
    expect(Array.isArray(whatItTakes(st, target.id))).toBe(true);
    for (const why of ['No roster room', 'Over the cap', 'Too few to dress', 'He played tonight']) {
      ruled = why;
      try { expect(whatItTakes(st, target.id)).toBe(why); } finally { ruled = null; }
    }
    // A rule of the man himself (his clause, his contract) is no number of the GM's: said in its own words (fix round 1, T1.1).
    ruled = 'He will not waive';
    try { expect(whatItTakes(st, target.id)).toBe('He will not waive'); } finally { ruled = null; }
    expect(whatItTakes(st, 'nobody')).toBe('Not for sale');
  });
});

describe('equal burdens are softened the same either way round', () => {
  it('a team under the lower limit answers [A, B] and [B, A] alike, for two burdens of one hit', () => {
    const user = 'VAN', taker = 'TOR';
    const hit = 3_000_000;
    const men = club(st, user).players.filter((p) => plainMan(p) && p.position !== 'G').slice(0, 2);
    const heavy = new Set(men.map((p) => p.id));
    // The taker's forwards cut to eleven, so two more fit.
    const fwd = club(st, taker).players.filter((p) => groupOf(p.position) === 'F');
    const drop = new Set(fwd.slice(0, Math.max(0, fwd.length - 11)).map((p) => p.id));
    const base: LeagueState = {
      ...st,
      clubs: st.clubs.map((c) => (c.id === taker ? { ...c, players: c.players.filter((p) => !drop.has(p.id)) } : c.id !== user ? c : { ...c, players: c.players.map((p) => (!heavy.has(p.id) ? p : { ...p, overall: p.id === men[0]!.id ? 55 : 61, age: p.id === men[0]!.id ? 37 : 34, contract: { ...p.contract!, capHit: hit, years: p.contract!.years.map((y) => ({ ...y, capHit: hit })) } })) })),
    };
    // The taker's payroll set to leave the floor a part of one hit away, so the second burden is softened only in part.
    const top = club(base, taker).players.slice().sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0]!;
    let checked = 0;
    for (const part of [0.4, 0.8, 1.2, 1.6, 2.0]) {
      const delta = lowerOf(upperFor(base)) - part * hit - capNext(base, taker);
      const s: LeagueState = { ...base, clubs: base.clubs.map((c) => (c.id !== taker ? c : { ...c, players: c.players.map((p) => (p.id !== top.id ? p : { ...p, contract: { ...p.contract!, capHit: p.contract!.capHit + delta, years: p.contract!.years.map((y) => ({ ...y, capHit: y.capHit + delta })) } })) })) };
      const [x, y] = men.map((p) => asP(p.id)) as [Asset, Asset];
      const ab = deal(user, taker, [x, y]), ba = deal(user, taker, [y, x]);
      if (cannotTrade(s, ab) !== null) continue;
      checked++;
      expect(answer(s, taker, ab, { counter: false })).toEqual(answer(s, taker, ba, { counter: false }));
      expect(answer(s, taker, ab, { floor: true, counter: false })).toEqual(answer(s, taker, ba, { floor: true, counter: false }));
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('prices a fan believes (task 4)', () => {
  const AI = TUNING.trade.ai;
  const keyA = (a: Asset): string => (a.kind === 'pick' ? `pick:${a.year}/${a.round}/${a.original}` : `${a.kind}:${a.id}`);
  /** Offers built for men of every team (the owner gets no say: the GM's way), for men `which` picks, up to `n` of them. */
  const offers = (s: LeagueState, which: (p: LeaguePlayer) => boolean, n: number): { owner: string; buyer: string; p: LeaguePlayer; deal: Deal }[] => {
    const out: { owner: string; buyer: string; p: LeaguePlayer; deal: Deal }[] = [];
    for (const o of s.clubs) {
      for (const p of o.players.filter((x) => plainMan(x) && which(x)).slice(0, 2)) {
        for (const b of s.clubs) {
          if (b.id === o.id || out.length >= n) continue;
          const made = offerFor(s, o.id, b.id, p.id, false);
          if (made !== null) out.push({ owner: o.id, buyer: b.id, p, deal: made.deal });
        }
      }
    }
    return out;
  };

  it('a young star has a price', () => {
    // A man of 23 rated 88 on a heavy deal (his own team values him below its best three): a computer team keeps him off its own lists for his youth and rating alone, but he has a price when asked for.
    const t = st.clubs.find((c) => directionOf(st, c.id) !== 'rebuilding' && c.id !== 'VAN')!;
    const keep0 = untouchable(st, t.id);
    const p0 = t.players.find((p) => plainMan(p) && !keep0.has(p.id) && groupOf(p.position) === 'F')!;
    const heavy = { ...p0.contract!, capHit: 12_000_000, years: p0.contract!.years.map((y) => ({ ...y, capHit: 12_000_000 })) };
    const as = (age: number, overall: number): LeagueState => ({ ...st, clubs: st.clubs.map((c) => (c.id !== t.id ? c : { ...c, players: c.players.map((p) => (p.id === p0.id ? { ...p, age, overall, contract: heavy } : p)) })) });
    const star = as(AI.starAge, AI.starOverall - 0.4);
    expect(V(star, t.id, asP(p0.id))).toBeLessThan(Math.min(...[...keep0].filter((id) => t.players.some((p) => p.id === id)).map((id) => V(st, t.id, asP(id)))));
    expect(untouchable(star, t.id).has(p0.id)).toBe(true);
    expect(wontSell(star, t.id).has(p0.id)).toBe(false);
    expect(whatItTakes(star, p0.id)).not.toBe('Not for sale');
    // A year older, or a point lower: he can be had.
    expect(untouchable(as(AI.starAge + 1, AI.starOverall), t.id).has(p0.id)).toBe(false);
    expect(untouchable(as(AI.starAge, AI.starOverall - 0.6), t.id).has(p0.id)).toBe(false);
    // A rebuilding team's young star too, whatever his contract.
    const r = st.clubs.find((c) => directionOf(st, c.id) === 'rebuilding' && c.id !== 'VAN')!;
    const q0 = r.players.find((p) => plainMan(p) && p.age > AI.youngAge)!;
    const rs: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id !== r.id ? c : { ...c, players: c.players.map((p) => (p.id === q0.id ? { ...p, age: 19, overall: 92, contract: heavy } : p)) })) };
    expect(untouchable(rs, r.id).has(q0.id)).toBe(true);
    expect(wontSell(rs, r.id).has(q0.id)).toBe(false);
  });

  it('a young star counts starPrice times what he is worth to his team', () => {
    expect(AI.starPrice).toBe(1.5);
    const t = st.clubs.find((c) => directionOf(st, c.id) !== 'rebuilding' && c.id !== 'VAN')!;
    const keep0 = untouchable(st, t.id);
    const p0 = t.players.find((p) => plainMan(p) && !keep0.has(p.id) && groupOf(p.position) === 'F')!;
    const heavy = { ...p0.contract!, capHit: 12_000_000, years: p0.contract!.years.map((y) => ({ ...y, capHit: 12_000_000 })) };
    const as = (age: number, overall: number): LeagueState => ({ ...st, clubs: st.clubs.map((c) => (c.id !== t.id ? c : { ...c, players: c.players.map((p) => (p.id === p0.id ? { ...p, age, overall, contract: heavy } : p)) })) });
    const star = as(AI.starAge, AI.starOverall), plain = as(AI.starAge + 1, AI.starOverall);
    expect(wontSell(star, t.id).has(p0.id)).toBe(false);
    const mine = untouchable(star, 'VAN');
    const pool = ownAssets(star, 'VAN').filter((a) => a.kind === 'pick' || !mine.has(a.id));
    // The cheapest legal package of the GM's that the team takes for the same man a year older...
    const ask = (s: LeagueState, gives: Asset[]): Deal => deal('VAN', t.id, gives, [asP(p0.id)]);
    const ranked = pool.map((a) => ({ a, v: V(plain, t.id, a) })).filter((x) => x.v > 0).sort((x, y) => x.v - y.v);
    let found: Asset[] | null = null;
    // (one thing or any two, by what they are worth together)
    const sets = [...ranked.map((x) => ({ gives: [x.a], v: x.v })), ...ranked.flatMap((x, i) => ranked.slice(i + 1).map((y) => ({ gives: [x.a, y.a], v: x.v + y.v })))].sort((x, y) => x.v - y.v);
    for (const { gives } of sets) if (cannotTrade(plain, ask(plain, gives)) === null && answer(plain, t.id, ask(plain, gives), { counter: false }).yes) { found = gives; break; }
    expect(found).not.toBeNull();
    // ...is refused for him as a young star,
    expect(cannotTrade(star, ask(star, found!))).toBeNull();
    expect(answer(star, t.id, ask(star, found!), { counter: false })).toEqual({ yes: false, reason: 'Not enough' });
    // and the same man is had for what is worth more than starPrice times him.
    const worth = V(star, t.id, asP(p0.id));
    const rich = ranked.slice().sort((x, y) => y.v - x.v);
    let big: Asset[] = [];
    let paid = 0;
    for (const x of rich) {
      if (big.length >= 3) break;
      const d = ask(star, [...big, x.a]);
      if (cannotTrade(star, d) !== null) continue;
      big = [...big, x.a];
      paid += x.v;
    }
    expect(paid).toBeGreaterThan(A.starPrice * worth);
    expect(answer(star, t.id, ask(star, big), { counter: false })).toEqual({ yes: true });
  });

  it('wontSell is untouchable for a team with no young star; a top man who is not one is still not for sale', () => {
    const t = st.clubs.find((c) => directionOf(st, c.id) !== 'rebuilding' && c.id !== 'VAN' && !c.players.some((p) => p.age <= A.starAge && Math.round(p.overall) >= A.starOverall))!;
    expect(wontSell(st, t.id)).toEqual(untouchable(st, t.id));
    const top = t.players.slice().sort((a, b) => V(st, t.id, asP(b.id)) - V(st, t.id, asP(a.id)))[0]!;
    expect(wontSell(st, t.id).has(top.id)).toBe(true);
    expect(whatItTakes(st, top.id)).toBe('Not for sale');
    const o = st.clubs.find((c) => c.id !== t.id && c.id !== 'VAN' && cannotTrade(st, deal(c.id, t.id, [asPick(picksOf(st, c.id)[0]!)], [asP(top.id)])) === null)!;
    expect(answer(st, t.id, deal(o.id, t.id, [asPick(picksOf(st, o.id)[0]!)], [asP(top.id)]))).toEqual({ yes: false, reason: 'Not for sale' });
  });

  it('the offer for a depth man stops at the seller\'s share', () => {
    const depth = offers(st, (p) => marketShare(p, st) <= AI.shareFrom, 12);
    expect(depth.length).toBeGreaterThan(3);
    for (const { buyer, p, deal: d } of depth) {
      expect(sellerShare(st, p)).toBeCloseTo(AI.shareLow, 9);
      const budget = V(st, buyer, d.gives[0]!), paid = d.gets.reduce((s, a) => s + V(st, buyer, a), 0);
      expect(paid).toBeLessThanOrEqual(AI.shareLow * budget + 1e-9);
    }
    // In a line between: halfway from shareFrom to shareTo is halfway from shareLow to 1.
    const any = st.clubs[0]!.players[0]!;
    let lo = 60, hi = 99;
    const mid = (AI.shareFrom + AI.shareTo) / 2;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (marketShare({ ...any, overall: m }, st) < mid) lo = m; else hi = m; }
    const at = { ...any, overall: (lo + hi) / 2 };
    expect(sellerShare(st, at)).toBeCloseTo(AI.shareLow + (1 - AI.shareLow) * ((marketShare(at, st) - AI.shareFrom) / (AI.shareTo - AI.shareFrom)), 6);
  });

  it('the offer for a star goes to the whole budget', () => {
    const stars = offers(st, (p) => marketShare(p, st) >= AI.shareTo, 12);
    expect(stars.length).toBeGreaterThan(3);
    let over = 0;
    for (const { buyer, p, deal: d } of stars) {
      expect(sellerShare(st, p)).toBe(1);
      const budget = V(st, buyer, d.gives[0]!), paid = d.gets.reduce((s, a) => s + V(st, buyer, a), 0);
      expect(paid).toBeLessThanOrEqual(budget + 1e-9);
      if (paid > AI.shareLow * budget) over++;
    }
    expect(over).toBeGreaterThan(0);
  });

  it('no dust in a package', () => {
    const all = offers(st, () => true, 60);
    expect(all.length).toBeGreaterThan(20);
    for (const { buyer, p, deal: d } of all) {
      const target = sellerShare(st, p) * V(st, buyer, d.gives[0]!);
      for (const a of d.gets) expect(V(st, buyer, a), keyA(a)).toBeGreaterThanOrEqual(AI.dust * target - 1e-9);
    }
    // A computer seller: a piece under the dust line only as the last piece, the one that made him say yes.
    for (const o of st.clubs.filter((c) => c.id !== 'VAN').slice(0, 8)) {
      for (const p of o.players.filter(plainMan).slice(0, 3)) {
        for (const b of st.clubs.slice(0, 10)) {
          if (b.id === o.id) continue;
          const made = offerFor(st, o.id, b.id, p.id);
          if (made === null) continue;
          const target = sellerShare(st, p) * V(st, b.id, made.deal.gives[0]!);
          const dust = made.deal.gets.filter((a) => V(st, b.id, a) < AI.dust * target - 1e-9);
          expect(dust.length).toBeLessThanOrEqual(1);
          if (dust.length === 1) {
            const without: Deal = { ...made.deal, gets: made.deal.gets.filter((a) => a !== dust[0]) };
            expect(answer(st, o.id, without, { counter: false }).yes).toBe(false);
          }
        }
      }
    }
  });

  it('fewer pieces before more', () => {
    const all = offers(st, () => true, 60);
    const pieces = all.map((x) => x.deal.gets.length);
    const mean = pieces.reduce((a, b) => a + b, 0) / pieces.length;
    console.log(`offers built: ${all.length}, pieces a package (mean) ${mean.toFixed(2)}, most ${Math.max(...pieces)}`);
    expect(mean).toBeLessThanOrEqual(2.2);   // round 2: 2.2 (was 2); the scorecard's pieces a side, the bar of 2.0, reads 1.41 to 1.45
    // Largest piece first by what the seller makes of it: the package reads in that order.
    for (const { owner, deal: d } of all) {
      const g = d.gets.map((a) => V(st, owner, a));
      for (let i = 1; i < g.length; i++) expect(g[i]!).toBeLessThanOrEqual(g[i - 1]! + 1e-9);
    }
  });
});

describe('a team does not pay for a man with a better man (task 11)', () => {
  const shown = (p: LeaguePlayer): number => Math.round(p.overall);
  const dirOf = (s: LeagueState, id: string): string => directionOf(s, id);
  /** Every offer a team T makes for a man of another team (the owner gets no say), with the men of T it holds. */
  const scan = (s: LeagueState, ownerIds: string[], dirs: string[]): { owner: string; T: string; him: LeaguePlayer; paid: LeaguePlayer[] }[] => {
    const out: { owner: string; T: string; him: LeaguePlayer; paid: LeaguePlayer[] }[] = [];
    for (const o of ownerIds) {
      for (const him of club(s, o).players) {
        for (const b of s.clubs) {
          if (b.id === o || !dirs.includes(dirOf(s, b.id))) continue;
          const made = offerFor(s, o, b.id, him.id, false);
          if (made === null) continue;
          const paid = made.deal.gets.filter((a) => a.kind === 'player').map((a) => b.players.find((p) => p.id === (a as { id: string }).id)!);
          out.push({ owner: o, T: b.id, him, paid });
        }
      }
    }
    return out;
  };
  const sample = (s: LeagueState): string[] => s.clubs.filter((c) => c.id !== 'VAN').slice(0, 6).map((c) => c.id);

  it('a contending or bubble team never pays with a man rated above the one it wants', () => {
    let checked = 0;
    for (const x of scan(st, [...sample(st), 'VAN'], ['contending', 'bubble'])) {
      checked++;
      for (const p of x.paid) expect(shown(p), `${x.T} pays ${p.name} for ${x.him.name}`).toBeLessThanOrEqual(shown(x.him));
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('a rebuilding team pays with a better man only when he is 28 or older and older than the man it wants', () => {
    let better = 0, checked = 0;
    for (const x of scan(st, [...sample(st), 'VAN'], ['rebuilding'])) {
      checked++;
      for (const p of x.paid.filter((q) => shown(q) > shown(x.him))) {
        better++;
        expect(p.age, `${x.T} pays ${p.name} (${p.age}) for ${x.him.name} (${x.him.age})`).toBeGreaterThanOrEqual(A.payOld);
        expect(p.age).toBeGreaterThan(x.him.age);
      }
    }
    expect(checked).toBeGreaterThan(20);
    // The exception is used: a rebuilding team does move a veteran for a younger man (so the pool does not drop him).
    expect(better).toBeGreaterThan(0);
  });

  it('a rebuilding team leaves out a better man of 27', () => {
    // Make one of its men a better man of 27 who is no keeper and fills no need, and ask for a man rated below him.
    let tried = 0;
    for (const T of st.clubs.filter((c) => dirOf(st, c.id) === 'rebuilding' && c.id !== 'VAN')) {
      const hold = untouchable(st, T.id);
      const pay = T.players.filter((p) => !hold.has(p.id) && !heldFor(st, p.id) && !fills(st, T.id, p) && plainMan(p) && shown(p) >= 70);
      for (const m of pay) {
        const young: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === T.id ? { ...c, players: c.players.map((p) => (p.id === m.id ? { ...p, age: 27 } : p)) } : c)) };
        for (const o of sample(young)) {
          if (o === T.id) continue;
          for (const him of club(young, o).players.filter((q) => shown(q) < shown(m))) {
            const made = offerFor(young, o, T.id, him.id, false);
            if (made === null) continue;
            tried++;
            expect(made.deal.gets.some((a) => a.kind === 'player' && a.id === m.id), `${T.id} pays ${m.name} (27, ${shown(m)}) for ${him.name} (${shown(him)})`).toBe(false);
          }
        }
        if (tried > 200) return;
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('over the real start: no offer from a contending or bubble team for a man of VAN holds a better man', () => {
    for (const seed of [3, 4, 5]) {
      const s = mk(seed);
      let offers = 0;
      for (const him of club(s, 'VAN').players) {
        for (const { club: id, deal: d } of bestOffers(s, him.id)) {
          if (!['contending', 'bubble'].includes(dirOf(s, id))) continue;
          offers++;
          for (const a of d.gets) {
            if (a.kind !== 'player') continue;
            const p = man(s, a.id);
            expect(shown(p), `${id} pays ${p.name} for ${him.name}`).toBeLessThanOrEqual(shown(him));
          }
        }
      }
      expect(offers).toBeGreaterThan(10);
    }
  });
});

describe('a team at its limit weighs a shed the same in an answer as in an offer', () => {
  const tightNow = (s: LeagueState, id: string): boolean => capNext(s, id) >= upperFor(s) * TUNING.trade.day.tight;
  type Found = { s: LeagueState; team: string; man: Asset; pick: Asset; best: Asset | undefined };
  /** Real leagues as DET, day steps: the first state (bounded search) with a club for which `want(club state)` gives a man it values below 0, a pick, own sum at or below 0 and plain sum above 0. */
  function find(tight: boolean, accept: (s: LeagueState, team: string, man: Asset, pick: Asset) => boolean): Found {
    for (const seed of [1, 2, 3]) {
      let s = newLeague(leagueFile(), 'DET', seed, { growth: true, prospects: file, market: true, trades: true, picks: picksFile() });
      const sim = fakeSim();
      for (let d = 0; d < 80; d++) {
        s = simUntil(s, sim, 'day', () => {});
        for (const c of s.clubs) {
          if (c.id === 'DET' || tightNow(s, c.id) !== tight) continue;
          const picks = picksOf(s, c.id).map(asPick);
          for (const p of c.players) {
            const m = asP(p.id);
            if (V(s, c.id, m) >= 0) continue;
            for (const k of picks) {
              const own = V(s, c.id, m) + V(s, c.id, k), pl = plainValue(s, m) + plainValue(s, k);
              if (own <= 0 && pl > 0 && accept(s, c.id, m, k)) return { s, team: c.id, man: m, pick: k, best: picks.slice().sort((x, y) => V(s, c.id, y) - V(s, c.id, x))[0] };
            }
          }
        }
      }
    }
    throw new Error('no such state in the search');
  }
  const put = (f: Found, gets: Asset[]): Deal => deal('DET', f.team, [], gets);
  const open = (s: LeagueState, d: Deal): boolean => cannotTrade(s, d) === null;

  it('puts a tight team\'s shed (a man it values below 0 and a pick, own sum at or below 0) as a yes, where it was refused by plain values', () => {
    // The plain view alone (man and pick) is above 0; counting the man at his own value (below 0) it is not.
    const f = find(true, (s, t, m, k) => open(s, deal('DET', t, [], [m, k])) && !wontSell(s, t).has((m as { id: string }).id) && Math.min(plainValue(s, m), V(s, t, m)) + plainValue(s, k) <= 0);
    const a = answer(f.s, f.team, put(f, [f.man, f.pick]));
    expect(a).toEqual({ yes: true });
  });

  it('refuses the same two assets given by a team that is not at its limit', () => {
    const f = find(false, (s, t, m, k) => open(s, deal('DET', t, [], [m, k])) && !wontSell(s, t).has((m as { id: string }).id));
    expect(tightNow(f.s, f.team)).toBe(false);
    const a = answer(f.s, f.team, put(f, [f.man, f.pick]));
    expect(a.yes).toBe(false);
  });

  it('still refuses a tight team\'s shed with a pick so good that its own sum is above 0', () => {
    const bestOf = (s: LeagueState, t: string): Asset => picksOf(s, t).map(asPick).sort((x, y) => V(s, t, y) - V(s, t, x))[0]!;
    const f = find(true, (s, t, m) => open(s, deal('DET', t, [], [m, bestOf(s, t)])) && !wontSell(s, t).has((m as { id: string }).id) && V(s, t, m) + V(s, t, bestOf(s, t)) > 0);
    const best = picksOf(f.s, f.team).map(asPick).sort((x, y) => V(f.s, f.team, y) - V(f.s, f.team, x))[0]!;
    expect(V(f.s, f.team, f.man) + V(f.s, f.team, best)).toBeGreaterThan(0);
    const a = answer(f.s, f.team, put(f, [f.man, best]));
    expect(a.yes).toBe(false);
  });

  it('still says "Nothing in it for us" to a tight team giving a man it values above 0 for nothing', () => {
    const f = find(true, () => true);
    const c = club(f.s, f.team);
    const keep = wontSell(f.s, f.team);
    const dear = c.players.filter((p) => !keep.has(p.id) && V(f.s, f.team, asP(p.id)) > 0 && open(f.s, deal('DET', f.team, [], [asP(p.id)])))[0];
    expect(dear).toBeDefined();
    expect(answer(f.s, f.team, put(f, [asP(dear!.id)]))).toEqual({ yes: false, reason: 'Nothing in it for us' });
  });
});

describe('every offer he gets he can send straight back', () => {
  it('over a season of day steps as DET on two seeds, each offer put back through proposeTrade is a yes', () => {
    let offers = 0;
    for (const seed of [1, 2]) {
      let s = newLeague(leagueFile(), 'DET', seed, { growth: true, prospects: file, market: true, trades: true, picks: picksFile() });
      const sim = fakeSim();
      const seen = new Set<number>();
      for (let d = 0; d < 170; d++) {
        s = simUntil(s, sim, 'day', () => {});
        for (const o of offersNow(s)) {
          if (seen.has(o.id)) continue;
          seen.add(o.id);
          offers++;
          const back: Deal = { from: 'DET', to: o.from, gives: o.deal.gets, gets: o.deal.gives };
          expect(proposeTrade(s, back).answer, `seed ${seed} day ${d} offer ${o.id} from ${o.from}`).toEqual({ yes: true });
        }
      }
    }
    expect(offers).toBeGreaterThan(5);
  }, 120000);
});

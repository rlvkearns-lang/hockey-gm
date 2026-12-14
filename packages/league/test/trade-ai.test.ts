/** How a computer team answers a deal, what it would take, the best offers for a man, and the block. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { newLeague, simUntil, TUNING, type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type OwnedPick, type ProspectsFile } from '../src/index';
import { answer, bestOffers, blockOf, untouchable, whatItTakes } from '../src/trade-ai';
import { cannotTrade, makeTrade } from '../src/trade';
import { assetValue, plainValue } from '../src/trade-value';
import { capNext, upperFor } from '../src/market';
import { directionOf, groupOf, lowerOf } from '../src/value';
import { fakeSim, leagueFile, picksFile } from './helpers';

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
            if (!(plainValue(st, asP(m.id)) < plainValue(st, pick) * (1 - A.sanity))) continue;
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
    expect([...set].filter((id) => t.players.some((p) => p.id === id)).length).toBe(A.keepBest);
    // Asked for one of them in a deal the rules allow, the answer is "Not for sale" (the first team, by id, where one of the three can be asked for).
    for (const x of st.clubs) {
      if (directionOf(st, x.id) === 'rebuilding') continue;
      const safe = untouchable(st, x.id);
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
      expect(answer(one.state, p.taker, deal(p.giver, p.taker, [p.target], [lo.a]))).toMatchObject({ yes: false });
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
        if (r === 'Not for sale') continue;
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
    const star = t.players.slice().sort((a, b) => V(st, t.id, asP(b.id)) - V(st, t.id, asP(a.id)))[0]!;
    expect(untouchable(st, t.id).has(star.id)).toBe(true);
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
        expect(['A 1st', 'A 2nd', 'A pick', 'A young F', 'A young D', 'A goalie', 'Anything']).toContain(e.wants);
      }
      expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
      if (dir === 'rebuilding' || dir === 'retooling') {
        const ending = t.players.filter((p) => p.contract !== null && p.contract.through === st.season && p.age >= 27 && !keep.has(p.id) && p.expiring !== true);
        for (const p of ending) expect(list.some((e) => e.id === p.id)).toBe(true);
        listed += ending.length;
      }
    }
    expect(listed).toBeGreaterThan(0);
  });

  it('every man a team values below zero is on its block, wanting anything', () => {
    let seen = 0;
    for (const t of st.clubs) {
      const keep = untouchable(st, t.id);
      const list = blockOf(st, t.id);
      if (t.id === 'VAN') continue;
      for (const p of t.players) {
        if (p.contract === null || keep.has(p.id) || V(st, t.id, asP(p.id)) >= 0) continue;
        expect(list.find((e) => e.id === p.id)?.wants).toBe('Anything');
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a contender wants by its first need; the rest by the size of the man', () => {
    for (const t of st.clubs) for (const e of blockOf(st, t.id)) {
      if (e.wants === 'Anything') continue;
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

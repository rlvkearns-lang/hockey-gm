/** The GM's own commands in the market: re-signing, qualifying, buy-outs, bids, Auto contracts, signing in the season, the start-of-season gate, the switch. */
import prospectsJson from '@hockey/data/prospects.json';
import { clauseHeWants } from '../src/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { advanceMarket, moodOf, skipResign, talkResign, closeSeason, draftSim, loadFromJson, marketSim, newLeague, openSummer, saveToJson, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type LeaguePlayer, type ProspectsFile } from '../src/index';
import { askToday, capNext, gmStanding, nextUpper } from '../src/market';
import { bid, buyOut, buyOutCost, enableMarket, marketProblems, offerResign, setAutoContracts, setQualify, signFreeAgent, withdrawBid } from '../src/market-gm';
import { flatContract, nextSeasonLabel } from '../src/labels';
import { askOf, groupOf, marketHit, minimumHit, preferredYears } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const mk = (seed: number, market = true): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, ...(market ? { market: true } : {}) });
const played = (st: LeagueState): LeagueState => simUntil(st, fakeSim(), 'end');
const van = (st: LeagueState) => st.clubs.find((c) => c.id === 'VAN')!;
const expiringOf = (st: LeagueState) => van(st).players.filter((p) => p.expiring === true);
const snap = (x: number) => Math.round(x / TUNING.market.round) * TUNING.market.round;
const maxHit = (upper: number) => Math.floor((TUNING.market.maxShare * upper) / TUNING.market.round) * TUNING.market.round;
const R = TUNING.market.reservation;

const mk3 = (): LeagueState => draftSim(setDraftAuto(openSummer(played(mk(5))), true), 'end');
let done: LeagueState, drafted: LeagueState, base: LeagueState, fa1: LeagueState, upper: number;

/** Gives VAN room: its signed men's hits are cut so that `left` dollars are free under next season's limit. */
function roomy(st: LeagueState, left: number): LeagueState {
  const up = st.market!.step === 'resign' || st.market!.step === 'fa' ? nextUpper(st) : st.capLimits.upper;
  const mine = van(st).players.filter((p) => p.expiring !== true);
  const each = Math.floor((up - left - (van(st).deadMoney ?? []).reduce((a, d) => a + d.hit, 0)) / mine.length / 25_000) * 25_000;
  const ids = new Set(mine.map((p) => p.id));
  const first = nextSeasonLabel(st.season);
  return { ...st, clubs: st.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((p) => (ids.has(p.id) ? { ...p, contract: flatContract(first, 2, each, 'UFA') } : p)) } : c)) };
}

/** The expiring man of VAN with the best overall among `want`; his group must have room. */
const bestExpiring = (st: LeagueState, want: (p: LeaguePlayer) => boolean): LeaguePlayer => {
  const list = expiringOf(st).filter(want).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  const have = { F: 0, D: 0, G: 0 };
  for (const p of van(st).players) if (p.expiring !== true) have[groupOf(p.position)]++;
  const room = { F: 16, D: 9, G: 3 };
  const man = list.find((p) => have[groupOf(p.position)] < room[groupOf(p.position)] && askOf(p, st, upper, p.contract?.expiry === 'RFA').capHit > 2 * minimumHit(upper));
  if (man === undefined) throw new Error('no expiring man to test with');
  return man;
};

beforeAll(() => {
  done = played(mk(3));
  drafted = draftSim(setDraftAuto(openSummer(done), true), 'end');
  upper = nextUpper(drafted);
  base = roomy(drafted, 40_000_000);
  fa1 = skipResign(drafted);
}, 240000);

describe('re-signing', () => {
  const lowest = (askHit: number, reserve: number): number => { let h = minimumHit(upper); while (h < reserve * askHit - 1e-6) h += 25_000; return h; };

  it('an offer at the ask signs him', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'UFA');
    const ask = askOf(p, base, upper, false);
    const out = offerResign(base, p.id, ask);
    const man = van(out).players.find((x) => x.id === p.id)!;
    expect(man.expiring).toBeUndefined();
    expect(man.contract!.capHit).toBe(ask.capHit);
    expect(man.contract!.years).toHaveLength(ask.years);
    expect(out.market!.signed.some((s) => s.id === p.id && s.kind === 'resign' && s.to === 'VAN')).toBe(true);
    expect(out.offseason!.resigned.some((r) => r.id === p.id)).toBe(true);
  });

  it('one dollar step under the reservation makes him think; a clear shortfall is countered', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'UFA');
    const ask = askOf(p, base, upper, false);
    const prefer = preferredYears(p, base);
    expect(ask.years).toBe(prefer);
    const low = lowest(ask.capHit, R.ufa);
    const signs = offerResign(base, p.id, { years: prefer, capHit: low });
    expect(van(signs).players.find((x) => x.id === p.id)!.expiring).toBeUndefined();
    const near = offerResign(base, p.id, { years: prefer, capHit: low - 25_000 });
    expect(van(near).players.find((x) => x.id === p.id)!.expiring).toBe(true);
    expect(near.market!.talks.find((t) => t.player === p.id)!.thinking).toBeDefined();
    const far = { years: prefer, capHit: Math.floor((0.9 * R.ufa * ask.capHit) / 25_000) * 25_000 };
    const out = offerResign(base, p.id, far);
    expect(van(out).players.find((x) => x.id === p.id)!.expiring).toBe(true);
    const talk = out.market!.talks.find((t) => t.player === p.id)!;
    expect(talk.refused).toBe(1);
    expect(talk.counter).toEqual(ask);
    expect(talk.short).toBe('money');
    // A second try the next day is counted again.
    expect(offerResign(advanceMarket(out), p.id, far).market!.talks.find((t) => t.player === p.id)!.refused).toBe(2);
  });

  it('low offers day after day turn him cold: one refusal a day until he is at -2, then he will not talk until free agency', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'UFA');
    const ask = askOf(p, base, upper, false);
    const bad = { years: ask.years, capHit: snap(ask.capHit / 2) };
    // Each offer under his low line cools him one step: from his starting mood it takes mood + 2 of them.
    const takes = moodOf(base, p.id) + 2;
    let st = base;
    for (let i = 1; i <= takes; i++) {
      st = offerResign(st, p.id, bad);
      expect(st.market!.talks.find((t) => t.player === p.id)!.refused).toBe(i);
      expect(() => offerResign(st, p.id, bad)).toThrow(i === takes ? 'He will not talk until free agency' : 'Already offered today');
      st = advanceMarket(st);
    }
    expect(moodOf(st, p.id)).toBe(-2);
    expect(() => offerResign(st, p.id, ask)).toThrow('He will not talk until free agency');
  });

  it('a long offer to an old man is countered shorter', () => {
    const p0 = bestExpiring(base, (x) => x.contract?.expiry === 'UFA' && x.position !== 'G');
    const old = { ...p0, age: 37 };
    const st = { ...base, clubs: base.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((x) => (x.id === p0.id ? old : x)) } : c)) };
    expect(preferredYears(old, st)).toBe(1);
    const ask = askOf(old, st, upper, false);
    const out = offerResign(st, p0.id, { years: 5, capHit: ask.capHit });
    const talk = out.market!.talks.find((t) => t.player === p0.id)!;
    expect(talk.short).toBe('shorter');
    expect(talk.counter).toEqual(ask);
    // A man who wants longer.
    const young = { ...p0, age: 23, overall: Math.max(p0.overall, 72) };
    const st2 = { ...base, clubs: base.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((x) => (x.id === p0.id ? young : x)) } : c)) };
    const pref2 = preferredYears(young, st2);
    if (pref2 >= 3) {
      const out2 = offerResign(st2, p0.id, { years: 1, capHit: askOf(young, st2, upper, false).capHit });
      expect(out2.market!.talks.find((t) => t.player === p0.id)!.short).toBe('longer');
    }
  });

  it('a year away is countered at the offered years with a higher hit', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'UFA' && clauseHeWants(base, x) === null);
    const prefer = preferredYears(p, base);
    const years = prefer > 1 ? prefer - 1 : prefer + 1;
    const ask = askOf(p, base, upper, false);
    const out = offerResign(base, p.id, { years, capHit: Math.floor((0.9 * ask.capHit) / 25_000) * 25_000 });
    const c = out.market!.talks.find((t) => t.player === p.id)!;
    expect(c.short).toBe('money');
    expect(c.counter!.years).toBe(years);
    expect(c.counter!.capHit).toBeGreaterThan(ask.capHit);
    // His counter is one he takes.
    const again = offerResign(advanceMarket(out), p.id, c.counter!);
    expect(van(again).players.find((x) => x.id === p.id)!.expiring).toBeUndefined();
  });

  it('a restricted man is priced as restricted', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'RFA');
    const ask = askOf(p, base, upper, true);
    const out = offerResign(base, p.id, { years: ask.years, capHit: lowest(ask.capHit, R.rfa) });
    expect(van(out).players.find((x) => x.id === p.id)!.expiring).toBeUndefined();
  });

  it('bad offers are refused and change nothing', () => {
    const p = bestExpiring(base, () => true);
    const ask = askOf(p, base, upper, p.contract?.expiry === 'RFA');
    const other = base.clubs.find((c) => c.id !== 'VAN')!.players[0]!;
    const signedMan = van(base).players.find((x) => x.expiring !== true)!;
    const tight = roomy(drafted, 1_000_000);
    const cases: [string, () => unknown, RegExp][] = [
      ['8 years', () => offerResign(base, p.id, { years: 8, capHit: ask.capHit }), /Years must be 1 to 7/],
      ['0 dollars', () => offerResign(base, p.id, { years: 2, capHit: 0 }), /Under the minimum/],
      ['over 20%', () => offerResign(base, p.id, { years: 2, capHit: maxHit(upper) + 25_000 }), /Over the maximum/],
      ['another team', () => offerResign(base, other.id, ask), /Not your player/],
      ['not expiring', () => offerResign(base, signedMan.id, ask), /Not expiring/],
      ['over the limit', () => offerResign(tight, p.id, { years: 2, capHit: Math.max(ask.capHit, 4_000_000) }), /Over the cap/],
      ['a deal with years left, before the summer', () => offerResign(done, van(done).players.find((x) => x.contract !== null && x.contract.through > done.season)!.id, ask), /Not expiring/],
    ];
    const before = saveToJson(base), beforeTight = saveToJson(tight);
    for (const [name, run, re] of cases) expect(run, name).toThrow(re);
    expect(saveToJson(base)).toBe(before);
    expect(saveToJson(tight)).toBe(beforeTight);
  });
});

describe('doing nothing', () => {
  it('the summer completes; the unsigned walk, the restricted sign at market, the roster is legal', () => {
    const rfas = expiringOf(drafted).filter((p) => p.contract?.expiry === 'RFA').map((p) => p.id);
    const ufas = expiringOf(drafted).filter((p) => p.contract?.expiry !== 'RFA').map((p) => p.id);
    expect(rfas.length).toBeGreaterThan(0);
    let st = drafted;
    for (let i = 0; i < 15; i++) st = advanceMarket(st);
    expect(st.market!.step).toBe('done');
    const pool = new Set((st.freeAgents ?? []).map((f) => f.player.id));
    const mine = new Set(van(st).players.map((p) => p.id));
    for (const id of ufas) {
      const signedAt = st.market!.signed.find((s) => s.id === id);
      expect(mine.has(id) && (signedAt === undefined || signedAt.kind === 'fill')).toBe(false);
      expect(pool.has(id) || (signedAt !== undefined && signedAt.to !== 'VAN') || !mine.has(id)).toBe(true);
    }
    for (const id of rfas) {
      const s = st.market!.signed.find((x) => x.id === id)!;
      expect(s.kind).toBe('qualify');
      expect(s.years).toBe(1);
      expect(mine.has(id)).toBe(true);
    }
    const n = { F: 0, D: 0, G: 0 };
    for (const p of van(st).players) n[groupOf(p.position)]++;
    expect(n.F).toBeGreaterThanOrEqual(14); expect(n.D).toBeGreaterThanOrEqual(8); expect(n.G).toBeGreaterThanOrEqual(3);
    const problems = marketProblems(st);
    expect(problems.every((x) => /^Over the cap/.test(x))).toBe(true);
    if (problems.length === 0) expect(startNextSeason(st).season).toBe('2027-28');
    else expect(() => startNextSeason(st)).toThrow(/cannot start the season: Over the cap/);
  });
});

describe('kept restricted men count against the room', () => {
  const giveUp = (st: LeagueState): LeagueState => expiringOf(st).filter((p) => p.contract?.expiry === 'RFA').reduce((a, p) => setQualify(a, p.id, false), st);
  const bigF = (st: LeagueState) => st.freeAgents!.filter((x) => x.from !== 'VAN' && groupOf(x.player.position) === 'F' && x.ask.capHit > minimumHit(upper) * 3).sort((a, b) => b.ask.capHit - a.ask.capHit)[0]!;

  it("kept restricted men count against the GM's room", () => {
    expect(expiringOf(drafted).some((p) => p.contract?.expiry === 'RFA')).toBe(true);
    const faGiven = skipResign(giveUp(drafted));
    const f = bigF(fa1);
    const A = f.ask.capHit;
    const years = Math.min(f.ask.years, 6);
    const sKept = gmStanding(fa1, 'F', f.player.id, true), sGiven = gmStanding(faGiven, 'F', f.player.id, true);
    expect(sKept).toBeGreaterThan(sGiven + 1_000_000);
    // Room X: A fits when the restricted men are given up, not while they are kept.
    const X = A + sGiven;
    const kept = roomy(drafted, X);
    const given = roomy(giveUp(drafted), X);
    const room = (st: LeagueState) => nextUpper(st) - capNext(st, 'VAN');
    expect(room(kept)).toBeLessThan(A + sKept);
    const faKept = skipResign(kept);
    expect(() => bid(faKept, f.player.id, { years, capHit: A })).toThrow('Over the cap');
    expect(room(given)).toBeGreaterThanOrEqual(A + sGiven);
    const faGiv = skipResign(given);
    expect(bid(faGiv, f.player.id, { years, capHit: A }).market!.offers).toHaveLength(1);
  });

  it('doing nothing never ends over the cap through qualify alone', () => {
    const st0 = roomy(fa1, gmStanding(fa1, 'F', null, false) + 3_000_000);
    const f = st0.freeAgents!.filter((x) => x.from !== 'VAN' && groupOf(x.player.position) === 'F').sort((a, b) => b.ask.capHit - a.ask.capHit).find((x) => {
      try { bid(st0, x.player.id, { years: 1, capHit: x.ask.capHit }); return true; } catch { return false; }
    })!;
    expect(f).toBeDefined();
    let st = bid(st0, f.player.id, { years: 1, capHit: f.ask.capHit });
    for (let i = 0; i < 10 && st.market!.step !== 'done'; i++) st = advanceMarket(st);
    expect(st.market!.step).toBe('done');
    expect(marketProblems(st).filter((x) => /cap/.test(x))).toEqual([]);
  });
});

describe('qualifying', () => {
  it('unqualifying frees him', () => {
    const p = bestExpiring(drafted, (x) => x.contract?.expiry === 'RFA');
    const st = setQualify(drafted, p.id, false);
    expect(st.market!.unqualified).toEqual([p.id]);
    expect(setQualify(st, p.id, true).market!.unqualified).toEqual([]);
    const after = skipResign(st);
    expect(van(after).players.some((x) => x.id === p.id)).toBe(false);
    const f = after.freeAgents!.find((x) => x.player.id === p.id)!;
    expect(f.from).toBe('VAN');
    expect(f.barred).toBeUndefined();
    expect(f.player.expiring).toBeUndefined();
    expect(() => setQualify(after, p.id, true)).toThrow();
    // His team does not get him back as a restricted man at the end.
    const end = marketSim(after);
    expect(end.market!.signed.some((s) => s.id === p.id && s.kind === 'qualify')).toBe(false);
  });

  it('only his own restricted men', () => {
    const u = expiringOf(drafted).find((x) => x.contract?.expiry !== 'RFA')!;
    expect(() => setQualify(drafted, u.id, false)).toThrow();
    const other = drafted.clubs.find((c) => c.id !== 'VAN')!.players.find((x) => x.expiring === true)!;
    expect(() => setQualify(drafted, other.id, false)).toThrow(/Not your player/);
  });
});

describe('Auto contracts', () => {
  it('Auto on is the staff', () => {
    const a = marketSim(setAutoContracts(drafted, true));
    const b = marketSim(drafted, { staff: true });
    expect(a.market!.auto).toBe(true);
    expect(saveToJson({ ...a, market: { ...a.market!, auto: false } })).toBe(saveToJson(b));
    expect(setAutoContracts(a, false).market!.auto).toBe(false);
  });
});

describe('bids', () => {
  const poolMen = (st: LeagueState, n: number, want: (f: LeagueState['freeAgents'] extends (infer T)[] | undefined ? T : never) => boolean = () => true) =>
    st.freeAgents!.filter((f) => f.from !== 'VAN' && want(f)).sort((a, b) => marketHit(b.player, st, upper) - marketHit(a.player, st, upper) || (a.player.id < b.player.id ? -1 : 1)).slice(0, n);

  it('a bid stands, shows where it stands, and can be withdrawn', () => {
    const st0 = roomy(fa1, 30_000_000);
    const f = poolMen(st0, 3, (x) => groupOf(x.player.position) === 'F')[0]!;
    const terms = { years: 1, capHit: minimumHit(upper) };
    const st = bid(st0, f.player.id, terms);
    expect(st.market!.offers).toEqual([{ player: f.player.id, name: f.player.name, terms }]);
    const better = bid(st, f.player.id, { years: 2, capHit: 2 * minimumHit(upper) });
    expect(better.market!.offers).toHaveLength(1);
    expect(better.market!.offers[0]!.terms.years).toBe(2);
    const out = advanceMarket(st);
    const o = out.market!.offers.find((x) => x.player === f.player.id)!;
    expect(o.stand !== undefined || o.lost !== undefined).toBe(true);
    const gone = withdrawBid(st, f.player.id);
    expect(gone.market!.offers).toEqual([]);
    expect(gone.freeAgents).toEqual(st0.freeAgents);
  });

  it('refuses what cannot be offered', () => {
    const st0 = roomy(fa1, 30_000_000);
    const f = poolMen(st0, 3, (x) => groupOf(x.player.position) === 'F')[0]!;
    const before = saveToJson(st0);
    expect(() => bid(drafted, f.player.id, { years: 1, capHit: minimumHit(upper) })).toThrow('Free agency is not open');
    expect(() => bid(st0, van(st0).players[0]!.id, { years: 1, capHit: minimumHit(upper) })).toThrow('Not a free agent');
    expect(() => bid(st0, f.player.id, { years: 7, capHit: minimumHit(upper) })).toThrow(/Years must be 1 to 6/);
    expect(saveToJson(st0)).toBe(before);
  });

  it('two bids that together pass the cap: the second is refused Over the cap', () => {
    const base0 = roomy(fa1, 30_000_000);
    const [a, b] = poolMen(base0, 60, (x) => groupOf(x.player.position) === 'F' && 2 * marketHit(x.player, base0, upper) <= maxHit(upper));
    const hit = (f: typeof a) => Math.min(maxHit(upper), snap(2 * f!.ask.capHit));
    const held = gmStanding(fa1, 'F', a!.player.id, true);
    const left = Math.floor((hit(a) + hit(b) / 2 + held) / 25_000) * 25_000;
    const st0 = roomy(fa1, left);
    expect(capNext(st0, 'VAN') + hit(a) + held).toBeLessThanOrEqual(upper);
    const one = bid(st0, a!.player.id, { years: 2, capHit: hit(a) });
    expect(() => bid(one, b!.player.id, { years: 2, capHit: hit(b) })).toThrow('Over the cap');
    // The same man again replaces his own offer, which is not counted twice.
    expect(bid(one, a!.player.id, { years: 3, capHit: hit(a) }).market!.offers).toHaveLength(1);
  });

  it('a bid on a man bought out by the user is refused', () => {
    const st0 = roomy(fa1, 30_000_000);
    const man = van(st0).players.filter((p) => p.expiring !== true).sort((a, b) => b.overall - a.overall)[0]!;
    const out = buyOut(st0, man.id);
    expect(() => bid(out, man.id, { years: 1, capHit: minimumHit(upper) })).toThrow('He cannot sign with the team that bought him out');
  });
});

describe('a buy-out', () => {
  it('sends him to the pool barred, with dead money one third (one sixth under 26) for twice the years left', () => {
    const st0 = fa1;
    const first = '2027-28';
    const cands = van(st0).players.filter((p) => p.expiring !== true && p.contract !== null && p.contract.years.filter((y) => y.season >= first).length >= 2);
    const man = cands.sort((a, b) => b.contract!.capHit - a.contract!.capHit)[0]!;
    const left = man.contract!.years.filter((y) => y.season >= first).length;
    const cost = buyOutCost(st0, man.id);
    const want = Math.max(25_000, snap(man.contract!.capHit * (man.age < 26 ? 1 / 6 : 1 / 3)));
    expect(cost.hit).toBe(want);
    expect(cost.seasons).toBe(2 * left);
    let through = first;
    for (let i = 1; i < 2 * left; i++) through = nextSeasonLabel(through);
    expect(cost.through).toBe(through);
    const out = buyOut(st0, man.id);
    expect(van(out).players.some((p) => p.id === man.id)).toBe(false);
    const f = out.freeAgents!.find((x) => x.player.id === man.id)!;
    expect(f.barred).toBe('VAN');
    expect(f.from).toBe('VAN');
    expect(f.day).toBe(st0.market!.day);
    expect(f.ask).toEqual(askOf(f.player, out, upper, false));
    expect(van(out).deadMoney).toEqual([{ id: man.id, name: man.name, hit: cost.hit, through: cost.through }]);
    expect(capNext(out, 'VAN')).toBe(capNext(st0, 'VAN') - man.contract!.capHit + cost.hit);
    const end = marketSim(out);
    expect(van(end).cap.dead).toBeGreaterThanOrEqual(cost.hit);
    expect(van(end).cap.hit + van(end).cap.dead).toBe(capNext(end, 'VAN'));
    // The lines are left to the coach where he stood.
    expect(() => buyOut(out, man.id)).toThrow(/Not your player/);
  });

  it('refuses an expiring man, another team\'s man, and the season', () => {
    const p = expiringOf(drafted)[0]!;
    expect(() => buyOut(drafted, p.id)).toThrow('He has no contract to buy out');
    expect(() => buyOutCost(drafted, p.id)).toThrow('He has no contract to buy out');
    const other = drafted.clubs.find((c) => c.id !== 'VAN')!.players.find((x) => x.expiring !== true)!;
    expect(() => buyOut(drafted, other.id)).toThrow('Not your player');
    const mine = van(done).players[0]!;
    expect(() => buyOut(done, mine.id)).toThrow('Not in the summer');
  });
});

/** The league as it is with one young forward of another team sent to the pool, and VAN's weakest forward let go so that he has room. */
function withPoolMan(st: LeagueState): { st: LeagueState; id: string } {
  const cands = st.clubs.filter((c) => c.id !== 'VAN').flatMap((c) => c.players.map((p) => ({ c, p })).filter((x) => x.p.position === 'LW' && x.p.age <= 28 && x.p.expiring !== true));
  const man = cands.map((x) => x.p).sort((a, b) => askOf(a, st, st.capLimits.upper, false).capHit - askOf(b, st, st.capLimits.upper, false).capHit || (a.id < b.id ? -1 : 1))[0]!;
  const donorOf = st.clubs.find((c) => c.players.some((p) => p.id === man.id))!;
  const weakest = van(st).players.filter((p) => groupOf(p.position) === 'F').sort((a, b) => a.overall - b.overall)[0]!;
  const out: LeagueState = {
    ...st,
    clubs: st.clubs.map((c) => (c.id === donorOf.id ? { ...c, players: c.players.filter((p) => p.id !== man.id) } : c.id === 'VAN' ? { ...c, players: c.players.filter((p) => p.id !== weakest.id) } : c)),
    freeAgents: [...(st.freeAgents ?? []), { player: man, from: donorOf.id, ask: askOf(man, st, st.capLimits.upper, false), day: 11 }],
  };
  const v = van(out);
  const hit = v.players.reduce((a, p) => a + (p.contract?.capHit ?? 0), 0);
  return { st: { ...out, clubs: out.clubs.map((c) => (c.id === 'VAN' ? { ...c, cap: { hit, dead: v.cap.dead, space: v.cap.hit + v.cap.space - hit - 0 } } : c)) }, id: man.id };
}

describe('signing in the season', () => {
  let started: LeagueState, ended: LeagueState;
  beforeAll(() => { ended = marketSim(drafted, { staff: true }); started = startNextSeason(ended); }, 240000);

  it('a pool man signed in October plays, grows and goes to the next summer', () => {
    const { st: base0, id } = withPoolMan(started);
    const f = base0.freeAgents!.find((x) => x.player.id === id)!;
    const hit = askToday(base0, f);
    const out = signFreeAgent(base0, id);
    const man = van(out).players.find((p) => p.id === id)!;
    expect(man.contract!.capHit).toBe(hit);
    expect(man.contract!.years.map((y) => y.season)).toEqual([started.season]);
    expect(man.expiring).toBeUndefined();
    expect(out.freeAgents!.some((x) => x.player.id === id)).toBe(false);
    expect(van(out).cap.hit).toBe(van(base0).cap.hit + hit);
    expect(van(out).cap.space).toBe(van(base0).cap.space - hit);
    expect(van(out).lines).toEqual(van(base0).lines);
    // A month, then the rest of the season, then the summer.
    const year = Number(started.start.slice(0, 4));
    const month = simUntil(out, fakeSim(), { date: `${year}-11-20` });
    expect(month.day).toBeGreaterThan(out.day);
    const end = played(month);
    const summer = openSummer(end);
    expect(summer.dev[id]).toBeDefined();
    expect(summer.careerBase![id]).toBeDefined();
    const after = van(summer).players.find((p) => p.id === id);
    expect(after).toBeDefined();
    expect(after!.expiring).toBe(true);
    expect(closeSeason(end).market!.step).toBe('done');
  });

  it('refuses what cannot be signed', () => {
    const before = saveToJson(started);
    expect(() => signFreeAgent(started, van(started).players[0]!.id)).toThrow('Not a free agent');
    expect(() => signFreeAgent(drafted, started.freeAgents![0]?.player.id ?? 'x')).toThrow();
    expect(saveToJson(started)).toBe(before);
  });

  it('after the summer, before the season, the deal is for next season', () => {
    const { st: base0, id } = withPoolMan(ended);
    const f = base0.freeAgents!.find((x) => x.player.id === id)!;
    const out = signFreeAgent(base0, id);
    const man = van(out).players.find((p) => p.id === id)!;
    expect(man.contract!.years.map((y) => y.season)).toEqual([nextSeasonLabel(ended.season)]);
    expect(van(out).cap.hit).toBe(van(base0).cap.hit + askToday(base0, f));
  });
});

describe('the gate', () => {
  it('a team over the limit does not start the season until the cap is cleared', () => {
    const end = marketSim(drafted, { staff: true });
    const limit = end.capLimits.upper;
    const mine = van(end).players;
    const a = mine.filter((p) => p.position !== 'G' && p.contract !== null).sort((x, y) => y.contract!.capHit - x.contract!.capHit)[0]!;
    const others = capNext(end, 'VAN') - a.contract!.capHit;
    const hitA = limit + 3_400_000 - others;
    const over: LeagueState = { ...end, clubs: end.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((p) => (p.id === a.id ? { ...p, contract: { ...p.contract!, capHit: hitA } } : p)) } : c)) };
    expect(marketProblems(over)).toEqual(['Over the cap by $3.4M']);
    expect(() => startNextSeason(over)).toThrow('The team cannot start the season: Over the cap by $3.4M');
    const fixed = buyOut(over, a.id);
    expect(marketProblems(fixed)).toEqual([]);
    expect(startNextSeason(fixed).season).toBe(nextSeasonLabel(end.season));
  });

  it('names a short roster', () => {
    const end = marketSim(drafted, { staff: true });
    const goalies = van(end).players.filter((p) => p.position === 'G').map((p) => p.id);
    const cut = new Set(goalies.slice(0, goalies.length - 1));
    const short: LeagueState = { ...end, clubs: end.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.filter((p) => !cut.has(p.id)) } : c)) };
    expect(marketProblems(short)).toContain('Short 1 goalie');
  });
});

describe('turning the switch on', () => {
  it('adds the market to an old league outside a summer and leaves the rest as it is', () => {
    const old = mk(3, false);
    const on = enableMarket(old);
    expect(on.market).toEqual({ step: 'season', day: 0, auto: false, directions: {}, bids: [], offers: [], signed: [], talks: [], unqualified: [] });
    expect(enableMarket(on)).toBe(on);
    const summer = openSummer(played(old));
    expect(enableMarket(summer)).toBe(summer);
    const flat = newLeague(leagueFile(), 'VAN', 3);
    expect(enableMarket(flat)).toBe(flat);
    expect(loadFromJson(saveToJson(on)).market).toEqual(on.market);
  });

  it('the next summer of the enabled league runs the new way', () => {
    const st = openSummer(played(enableMarket(mk(3, false))));
    expect(st.market!.step).toBe('season');
    expect(st.clubs.flatMap((c) => c.players).some((p) => p.expiring === true)).toBe(true);
    const out = marketSim(draftSim(setDraftAuto(st, true), 'end'), { staff: true });
    expect(out.market!.step).toBe('done');
    expect(out.freeAgents).toBeDefined();
  });
});

describe('terms off the grid', () => {
  const bads: [string, { years: number; capHit: number }, RegExp][] = [
    ['NaN dollars', { years: 2, capHit: NaN }, /steps of \$25,000/],
    ['an odd cap hit', { years: 2, capHit: 1_234_567 }, /steps of \$25,000/],
    ['2.5 years', { years: 2.5, capHit: 2_000_000 }, /Years must be 1 to/],
  ];
  it('offerResign and bid refuse them and change nothing', () => {
    const p = bestExpiring(base, () => true);
    const f = fa1.freeAgents!.find((x) => x.from !== 'VAN' && groupOf(x.player.position) === 'F')!;
    const sb = saveToJson(base), sf = saveToJson(fa1);
    for (const [name, t, re] of bads) {
      expect(() => offerResign(base, p.id, t), name).toThrow(re);
      expect(() => bid(fa1, f.player.id, t), name).toThrow(re);
    }
    expect(saveToJson(base)).toBe(sb);
    expect(saveToJson(fa1)).toBe(sf);
  });
});

describe('the stored cap in the windows', () => {
  it('a buy-out or signing in free agency leaves every stored cap as it was', () => {
    const st0 = roomy(fa1, 30_000_000);
    const man = van(st0).players.filter((p) => p.expiring !== true).sort((a, b) => b.overall - a.overall)[0]!;
    expect(van(buyOut(st0, man.id)).cap).toEqual(van(st0).cap);
    const faMan = st0.freeAgents!.filter((x) => x.from !== 'VAN' && groupOf(x.player.position) === 'F').sort((a, b) => a.ask.capHit - b.ask.capHit)[0]!;
    const b = bid(st0, faMan.player.id, { years: 1, capHit: faMan.ask.capHit });
    expect(b.clubs.map((c) => c.cap)).toEqual(st0.clubs.map((c) => c.cap));
  });
});

describe('his own counter', () => {
  it('offering the counter back always signs him', () => {
    let n = 0;
    for (const st0 of [base, roomy(mk3(), 40_000_000)]) {
      for (const p of expiringOf(st0).slice(0, 20)) {
        const rfa = p.contract?.expiry === 'RFA';
        const prefer = preferredYears(p, st0);
        const ask = askOf(p, st0, nextUpper(st0), rfa);
        for (const years of [prefer - 1, prefer + 1, prefer + 3, prefer]) {
          if (years < 1 || years > 7) continue;
          let out: LeagueState;
          try { out = offerResign(st0, p.id, { years, capHit: Math.max(minimumHit(nextUpper(st0)), ask.capHit - 200_000) }); } catch { continue; }
          const talk = out.market!.talks.find((t) => t.player === p.id);
          if (talk === undefined || talk.counter === undefined) continue;
          const next = advanceMarket(out);
          // A man this offer turned cold will not talk again until free agency (the new rule).
          if (moodOf(out, p.id) === -2) { expect(() => offerResign(next, p.id, talk.counter!)).toThrow('He will not talk until free agency'); continue; }
          const again = offerResign(next, p.id, talk.counter, talk.counterClause);
          expect(van(again).players.find((x) => x.id === p.id)!.expiring).toBeUndefined();
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(20);
  });
});

describe('commands leave what they were given untouched', () => {
  it('a successful command does not change its input', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'UFA');
    const ask = askOf(p, base, upper, false);
    const rfa = bestExpiring(base, (x) => x.contract?.expiry === 'RFA');
    const st0 = roomy(fa1, 30_000_000);
    const f = st0.freeAgents!.filter((x) => x.from !== 'VAN' && groupOf(x.player.position) === 'F').sort((a, b) => a.ask.capHit - b.ask.capHit)[0]!;
    const man = van(st0).players.filter((x) => x.expiring !== true)[0]!;
    const withBid = bid(st0, f.player.id, { years: 1, capHit: f.ask.capHit });
    const { st: poolSt, id } = withPoolMan(startNextSeason(marketSim(drafted, { staff: true })));
    const cmds: [string, LeagueState, (s: LeagueState) => unknown][] = [
      ['offerResign', base, (s) => offerResign(s, p.id, ask)],
      ['setQualify', base, (s) => setQualify(s, rfa.id, false)],
      ['setAutoContracts', base, (s) => setAutoContracts(s, true)],
      ['bid', st0, (s) => bid(s, f.player.id, { years: 1, capHit: f.ask.capHit })],
      ['withdrawBid', withBid, (s) => withdrawBid(s, f.player.id)],
      ['buyOut', st0, (s) => buyOut(s, man.id)],
      ['signFreeAgent', poolSt, (s) => signFreeAgent(s, id)],
    ];
    for (const [name, s0, run] of cmds) {
      const before = saveToJson(s0);
      run(s0);
      expect(saveToJson(s0), name).toBe(before);
    }
  });

  it('a man who broke off in the window is refused there and talked to again in free agency (a kept restricted man)', () => {
    const p = bestExpiring(base, (x) => x.contract?.expiry === 'RFA');
    const ask = askOf(p, base, upper, true);
    const bad = { years: ask.years, capHit: minimumHit(upper) };
    // A last offer that is too far breaks him off.
    const refused = offerResign(base, p.id, { years: ask.years, capHit: Math.floor((0.9 * R.rfa * ask.capHit) / 25_000) * 25_000 });
    const broke = talkResign(refused, p.id, 'last');
    expect(broke.market!.talks.find((t) => t.player === p.id)!.broke).toBe(true);
    expect(() => offerResign(advanceMarket(broke), p.id, ask)).toThrow('He will not talk until free agency');
    // Free agency opens with him kept: the same talk now goes on, with no day limit.
    const fa = skipResign(broke);
    expect(fa.market!.step).toBe('fa');
    expect(van(fa).players.find((x) => x.id === p.id)!.expiring).toBe(true);
    const more = offerResign(fa, p.id, bad);
    expect(more.market!.talks.find((t) => t.player === p.id)!.refused).toBe(2);
    expect(van(offerResign(more, p.id, ask)).players.find((x) => x.id === p.id)!.expiring).toBeUndefined();
  });
});

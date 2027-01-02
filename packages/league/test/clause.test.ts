/** Clauses: what goes in an offer, haggling over a list, who a man puts on his, the ones other teams hand out, and what being asked to give one up does. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  advanceMarket, askWaive, bid, clauseHeWants, clauseSaid, clauseShare, clauseStand, draftSim, handInLists, listSize, listWhy, loadFromJson, mayClause, needOf, newLeague, noGo, offerResign, openSummer, saveToJson,
  setDraftAuto, simUntil, skipResign, TUNING, waives, withPeople, wantsOf,
  type ClauseTerms, type LeaguePlayer, type LeagueState, type ProspectsFile, type Terms,
} from '../src/index';
import { askedToGiveUp, buysYear, caresFor, usualClause } from '../src/clause';
import { flatContract, nextSeasonLabel } from '../src/labels';
import { nextUpper, signTo } from '../src/market';
import { offerTo } from '../src/people-deal';
import { resignWorth, talkOf } from '../src/resign-talk';
import { threadOf } from '../src/talk';
import { directionIn } from '../src/trade-value';
import { writeList } from '../src/trade-list';
import { groupOf, minimumHit, preferredYears } from '../src/value';
import { fakeSim, leagueFile, picksFile } from './helpers';

const C = TUNING.market.clause, STEP = 25_000;
let autumn: LeagueState, winter: LeagueState, world: LeagueState;
beforeAll(() => {
  const s0 = autumn = newLeague(leagueFile(), 'VAN', 3, { growth: true, talk: true, people: true, prospects: prospectsJson as unknown as ProspectsFile, market: true, trades: true, picks: picksFile() });
  winter = simUntil(s0, fakeSim(), { date: s0.schedule[640]!.date }, () => {});
  world = draftSim(setDraftAuto(openSummer(simUntil(winter, fakeSim(), 'end')), true), 'end');
}, 300000);

/** Every other team's expiring man this passes for, with his team made the GM's and its books light. */
function men(want: (st: LeagueState, p: LeaguePlayer) => boolean): { st: LeagueState; p: LeaguePlayer }[] {
  const up = nextUpper(world), first = nextSeasonLabel(world.season), out: { st: LeagueState; p: LeaguePlayer }[] = [];
  for (const c of world.clubs) {
    const have = { F: 0, D: 0, G: 0 };
    for (const p of c.players) if (p.expiring !== true) have[groupOf(p.position)]++;
    const light = { ...world, userClub: c.id, clubs: world.clubs.map((x) => (x !== c ? x : { ...x, deadMoney: [], players: x.players.map((p) => (p.expiring ? p : { ...p, contract: flatContract(first, 2, minimumHit(up), 'UFA') })) })) };
    for (const p of c.players) if (p.expiring && p.contract?.expiry === 'UFA' && have[groupOf(p.position)] < { F: 16, D: 9, G: 3 }[groupOf(p.position)] && want(light, p)) out.push({ st: light, p });
  }
  return out;
}
const now = (st: LeagueState, id: string): LeaguePlayer => st.clubs.flatMap((c) => c.players).find((p) => p.id === id)!;
const up = (n: number): number => Math.ceil(n / STEP) * STEP;

describe('a clause in an offer', () => {
  it('is on the seasons it covers and no others, and a shorter list or a shorter cover is worth less', () => {
    const { st, p } = men((s, x) => mayClause(s, x) && preferredYears(x, s) >= 3)[0]!, years = preferredYears(p, st);
    const share = (c: ClauseTerms): number => clauseShare(st, p, c, years);
    expect(share({ kind: 'M-NTC', list: 5 })).toBeLessThan(share({ kind: 'M-NTC', list: 15 }));
    expect(share({ kind: 'M-NTC', list: 20 })).toBeLessThan(share({ kind: 'NTC' }));
    expect(share({ kind: 'NTC' })).toBeLessThan(share({ kind: 'NMC' }));
    expect(share({ kind: 'NMC', years: 1 })).toBeCloseTo(share({ kind: 'NMC' }) / years, 9);
    const clause: ClauseTerms = { kind: 'M-NTC', list: 12, years: 2 };
    const out = offerResign(st, p.id, { years, capHit: up(needOf(st, p, clause, years)) }, clause), deal = now(out, p.id).contract!;
    expect(deal.years.map((y) => [y.clause, y.list])).toEqual(Array.from({ length: years }, (_, i) => (i < 2 ? ['M-NTC', 12] : [null, undefined])));
    expect(deal.by).toBe(st.userClub);
    expect(noGo(out, now(out, p.id))).toHaveLength(12);
  });

  it('a clause nobody can write is refused', () => {
    const { st, p } = men((s, x) => mayClause(s, x))[0]!, t: Terms = { years: 2, capHit: 5_000_000 };
    for (const c of [{ kind: 'M-NTC' }, { kind: 'M-NTC', list: 2 }, { kind: 'M-NTC', list: 21 }, { kind: 'M-NTC', list: 7.5 }, { kind: 'NTC', list: 5 }, { kind: 'NMC', years: 3 }, { kind: 'NMC', years: 0 }, { kind: 'XX' }] as ClauseTerms[]) {
      expect(() => offerResign(st, p.id, t, c), JSON.stringify(c)).toThrow();
    }
  });

  it('short on money, he names the list that would settle it, and a shorter one can still do it', () => {
    let haggled = 0;
    for (const { st, p } of men((s, x) => clauseHeWants(s, x) !== null).slice(0, 12)) {
      const years = preferredYears(p, st), capHit = up(needOf(st, p, { kind: 'M-NTC', list: 10 }, years)), terms = { years, capHit };
      if (capHit >= needOf(st, p) || capHit >= needOf(st, p, { kind: 'M-NTC', list: 8 }, years)) continue;
      // It is close: he sleeps on it, and some take it as it is.
      const no = advanceMarket(offerResign(st, p.id, terms)), t = talkOf(no, p.id);
      if (t === undefined) continue;
      expect(t).toMatchObject({ short: 'clause', counter: terms, counterClause: { kind: 'M-NTC', list: 12 }, refused: 1 });
      // His own counter signs him, and so does the ten he would settle for.
      for (const list of [10, 12]) expect(now(offerResign(no, p.id, terms, { kind: 'M-NTC', list }), p.id).expiring).toBeUndefined();
      haggled++;
    }
    expect(haggled).toBeGreaterThan(0);
  });

  it('a full one for the whole deal buys a year from a man it means something to', () => {
    const { st, p } = men((s, x) => mayClause(s, x) && preferredYears(x, s) >= 3 && caresFor(s, x) >= 1)[0]!, years = preferredYears(p, st) - 1, t = { years, capHit: 6_000_000 };
    expect(buysYear(st, p, 'NTC', years)).toBe(true);
    expect(resignWorth(st, p, t, 'NTC')).toBe(6_000_000);
    expect(resignWorth(st, p, t)).toBeLessThan(6_000_000);
    expect(resignWorth(st, p, t, { kind: 'NTC', years: 1 })).toBe(resignWorth(st, p, t));
    expect(resignWorth(st, p, t, { kind: 'M-NTC', list: 20 })).toBe(resignWorth(st, p, t));
  });

  it('across the desk he says it in words', () => {
    const said = new Set<string>();
    for (const { st: s, p } of men((x, y) => clauseHeWants(x, y) !== null).slice(0, 12)) {
      const st = withPeople(s), years = preferredYears(p, st), out = offerTo(st, p.id, { years, capHit: up(needOf(st, p, { kind: 'NMC' }, years) * 0.995) }, { kind: 'M-NTC', list: 5 });
      const [mine, his] = threadOf(out, `player:${p.id}`).slice(-2);
      expect(his!.text).not.toMatch(/[{}]|club|undefined/);
      if (talkOf(out, p.id)?.short === 'clause') { said.add(his!.text); expect(his!.text).toMatch(/no-trade|no-move/i); expect(mine!.text).toContain('A five-team no-trade list.'); }
    }
    expect(said.size).toBeGreaterThan(0);
    expect(clauseSaid({ kind: 'M-NTC', list: 8, years: 1 }, 4)).toBe('an eight-team no-trade list for the first year');
    expect(clauseSaid({ kind: 'NMC', years: 3 }, 5)).toBe('a full no-move for the first three years');
    expect(clauseSaid('NTC', 5)).toBe('a full no-trade');
  });

  it('a free agent counts it as money, and has it when he signs', () => {
    const open = skipResign(world), f = open.freeAgents!.find((x) => mayClause(open, x.player) && x.ask.capHit < 6_000_000)!, clause: ClauseTerms = { kind: 'NTC' };
    const roomy: LeagueState = { ...open, clubs: open.clubs.map((c) => (c.id !== open.userClub ? c : { ...c, deadMoney: [], players: c.players.map((p) => (p.expiring ? p : { ...p, contract: flatContract(nextSeasonLabel(open.season), 2, minimumHit(nextUpper(open)), 'UFA') })) })) };
    const placed = bid(roomy, f.player.id, { years: preferredYears(f.player, roomy), capHit: up(f.ask.capHit * 1.6) }, clause);
    expect(placed.market!.offers[0]!.clause).toEqual(clause);
    const signed = advanceMarket(placed), man = signed.clubs.find((c) => c.id === open.userClub)!.players.find((p) => p.id === f.player.id);
    expect(man!.contract!.years.every((y) => y.clause === 'NTC')).toBe(true);
  });
});

describe('the list', () => {
  const holders = (st: LeagueState): LeaguePlayer[] => st.clubs.flatMap((c) => c.players).filter((p) => listSize(st, p) > 0);
  it('is his own: men who want to win block losing teams, settled men the ones that would come for them', () => {
    const share = { losing: 0, stay: 0, rival: 0, own: 0 };
    let bad = 0, n = 0, good = 0, m = 0;
    for (const p of holders(autumn)) {
      const list = noGo(autumn, p), home = autumn.clubs.find((c) => c.players.includes(p))!.id;
      expect(list).toHaveLength(listSize(autumn, p));
      expect(list).not.toContain(home);
      const whys = list.map((t) => listWhy(autumn, p, t));
      for (const w of whys) share[w]++;
      const ds = list.map((t) => directionIn(autumn, t));
      if (whys.includes('losing')) { n += ds.length; bad += ds.filter((d) => d === 'rebuilding' || d === 'retooling').length; }
      if (whys.includes('stay')) { m += ds.length; good += ds.filter((d) => d === 'contending' || d === 'bubble').length; }
    }
    for (const k of Object.values(share)) expect(k).toBeGreaterThan(0);
    const all = autumn.clubs.map((c) => directionIn(autumn, c.id)), losers = all.filter((d) => d === 'rebuilding' || d === 'retooling').length / all.length;
    expect(bad / n).toBeGreaterThan(losers);
    expect(good / m).toBeGreaterThan(1 - losers);
  });

  it('is handed in once: results do not rewrite it, a save keeps it, and next season he writes a new one', () => {
    const p = holders(winter).find((x) => x.contract!.years.length > 1 && x.contract!.years.every((y) => y.clause === 'M-NTC'))!, list = noGo(winter, p);
    expect(noGo(loadFromJson(saveToJson(winter)), p)).toEqual(list);
    expect(handInLists(winter)).toBe(winter);
    const upside: LeagueState = { ...winter, records: Object.fromEntries(Object.entries(winter.records).map(([k, r]) => [k, { ...r, w: r.l, l: r.w, pts: 2 * r.l + r.otl }])) };
    expect(noGo(upside, p)).toEqual(list);
    // A save from before lists were kept reads as he would write it today.
    const { lists: _l, ...trade } = winter.trade!, old: LeagueState = { ...winter, trade };
    expect(noGo(old, p)).toEqual(writeList(old, p));
    expect(handInLists(old).trade!.lists!.by[p.id]!.teams).toEqual(writeList(old, p));
    expect(world.trade!.lists!.season).toBe(nextSeasonLabel(winter.season));
  });
});

describe('the other teams’ clauses', () => {
  it('go as the real ones do: few at the bottom, most at the top, none before 27', () => {
    const cap = winter.capLimits.upper, base = winter.clubs.flatMap((c) => c.players).filter((p) => p.age >= 28);
    const rate = (share: number, years = 4, pick = base): number => pick.filter((p) => usualClause(winter, p, flatContract('2026-27', years, Math.round(cap * share), 'UFA').years)[0]!.clause !== null).length / pick.length;
    const row = [0.01, 0.03, 0.05, 0.07, 0.1].map((s) => rate(s));
    [0.1, 0.6, 0.85, 0.97, 0.98].forEach((want, i) => expect(Math.abs(row[i]! - want)).toBeLessThan(0.08));
    expect(rate(0.03, 1)).toBeLessThan(0.35);
    const kid = winter.clubs.flatMap((c) => c.players).filter((p) => p.age === 22);
    for (const p of kid) usualClause(winter, p, flatContract('2026-27', 7, Math.round(cap * 0.1), 'UFA').years).forEach((y, i) => { if (22 + 1 + i < 27) expect(y.clause).toBeNull(); });
  });

  it('are in the deals of a summer, and not in the GM’s own unless he puts one in', () => {
    const st = skipResign(world), deals = st.market!.signed.filter((s) => s.capHit >= 3_500_000 && s.to !== st.userClub).map((s) => now(st, s.id).contract!);
    expect(deals.length).toBeGreaterThan(5);
    expect(deals.filter((d) => d.years.some((y) => y.clause !== null)).length / deals.length).toBeGreaterThan(0.4);
    const { st: mine, p } = men((s, x) => mayClause(s, x))[0]!;
    expect(now(signTo(mine, mine.userClub, p.id, { years: 2, capHit: 9_000_000 }, 'resign'), p.id).contract!.years.every((y) => y.clause === null)).toBe(true);
  });
});

describe('asked to give it up', () => {
  const withClause = (id: string, by?: string): LeagueState => ({ ...winter, clubs: winter.clubs.map((c) => (c.id !== winter.userClub ? c : { ...c, players: c.players.map((p) => (p.id !== id ? p : { ...p, contract: { ...p.contract!, clause: 'NMC' as const, ...(by === undefined ? {} : { by }), years: p.contract!.years.map((y) => ({ ...y, clause: 'NMC' as const })) } })) })) });
  const squad = (): LeaguePlayer[] => winter.clubs.find((c) => c.id === winter.userClub)!.players.filter((p) => p.contract !== null);

  it('with his no he may name a team he would go to, and he means it', () => {
    let named = 0;
    for (const p of squad()) for (const to of winter.clubs.map((c) => c.id).filter((id) => id !== winter.userClub)) {
      const r = askWaive(withClause(p.id), p.id, to), would = r.state.trade!.asked!.at(-1)!.would ?? [];
      if (r.yes) expect(would).toEqual([]);
      if (would.length === 0) continue;
      named++;
      expect(threadOf(r.state, `player:${p.id}`).at(-1)!.text).not.toMatch(/[{}]|club/);
      for (const t of would) { expect(clauseStand(r.state, now(r.state, p.id), t)).toBe('ask'); const then = askWaive(r.state, p.id, t); expect(then.yes).toBe(true); expect(waives(then.state, now(then.state, p.id), t)).toBe(true); }
    }
    expect(named).toBeGreaterThan(0);
  });

  it('a man given the clause by this GM is harder to move, and the next talk remembers he was asked', () => {
    const said = (by?: string): { no: number; gave: number } => squad().reduce((n, p) => {
      for (const c of winter.clubs) if (c.id !== winter.userClub) { const r = askWaive(withClause(p.id, by), p.id, c.id), last = threadOf(r.state, `player:${p.id}`).at(-1)!; n.no += r.yes ? 0 : 1; n.gave += last.voice?.facts.clauseFromThisGM === true ? 1 : 0; }
      return n;
    }, { no: 0, gave: 0 });
    const his = said(winter.userClub), old = said();
    expect(his.no).toBeGreaterThan(old.no);
    expect(old.gave).toBe(0);
    expect(his.gave).toBe(his.no);
    const p = squad().find((x) => mayClause(winter, x) && !wantsOf(winter, x).includes('term') && caresFor(winter, x) < 1.3 && caresFor(winter, x) > 0.6)!;
    const after = askWaive(withClause(p.id), p.id, winter.clubs.find((c) => c.id !== winter.userClub && directionIn(winter, c.id) === 'rebuilding')!.id).state;
    expect([askedToGiveUp(winter, p.id), askedToGiveUp(after, p.id)]).toEqual([false, true]);
    expect(caresFor(after, p)).toBeCloseTo(caresFor(winter, p) + C.asked, 9);
  });
});

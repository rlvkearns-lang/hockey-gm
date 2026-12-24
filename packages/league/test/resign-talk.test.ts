/** Talking to an expiring man: wants, mood, what can be said, thinking offers, a clause, a last offer. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  emptyTalk, loadFromJson, markRead, marketSim, playerTalkId, saveToJson, say, standingWith, startNextSeason, threadOf, unreadCount,
  advanceMarket, askAfterTalks, draftSim, mayClause, moodOf, needOf, newLeague, offerResign, openSummer, setDraftAuto, simUntil, skipResign, talkResign, TUNING, wantsOf,
  type GivenClause, type LeaguePlayer, type LeagueState, type ProspectsFile, type Terms,
} from '../src/index';
import { streamOf } from '../src/growth';
import { personalityOf } from '../src/makeup';
import { capNext, gmStanding, nextUpper } from '../src/market';
import { flatContract, nextSeasonLabel } from '../src/labels';
import { resignWorth } from '../src/resign-talk';
import { askOf, directionOf, groupOf, minimumHit, preferredYears } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const R = TUNING.market.resign;
const mk = (seed: number): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true });
const played = (st: LeagueState): LeagueState => simUntil(st, fakeSim(), 'end');
const step = 25_000;

let world: LeagueState;
beforeAll(() => { world = draftSim(setDraftAuto(openSummer(played(mk(3))), true), 'end'); }, 300000);

const userOf = (st: LeagueState) => st.clubs.find((c) => c.id === st.userClub)!;
/** The same summer with another team as the GM's, with a lot of room under next season's limit (signed men's hits cut). */
function asUser(st: LeagueState, clubId: string, left = 40_000_000): LeagueState {
  const up = nextUpper(st);
  const c = st.clubs.find((x) => x.id === clubId)!;
  const signed = c.players.filter((p) => p.expiring !== true);
  const dead = (c.deadMoney ?? []).reduce((a, d) => a + d.hit, 0);
  const each = Math.max(minimumHit(up), Math.floor((up - left - dead) / Math.max(1, signed.length) / step) * step);
  const ids = new Set(signed.map((p) => p.id));
  const first = nextSeasonLabel(st.season);
  return { ...st, userClub: clubId, clubs: st.clubs.map((x) => (x.id === clubId ? { ...x, players: x.players.map((p) => (ids.has(p.id) ? { ...p, contract: flatContract(first, 2, each, 'UFA') } : p)) } : x)) };
}

type Hit = { st: LeagueState; p: LeaguePlayer };
/** The first expiring man (over every team, best first) that passes `want`, with his team made the GM's and roomy. */
function find(want: (st: LeagueState, p: LeaguePlayer) => boolean, base: LeagueState = world, expiry: 'UFA' | 'RFA' = 'UFA'): Hit {
  const up = nextUpper(base);
  for (const c of base.clubs) {
    const have = { F: 0, D: 0, G: 0 };
    for (const p of c.players) if (p.expiring !== true) have[groupOf(p.position)]++;
    const room = { F: 16, D: 9, G: 3 };
    const mine = c.players.filter((p) => p.expiring === true && p.contract?.expiry === expiry && have[groupOf(p.position)] < room[groupOf(p.position)] && askOf(p, base, up, expiry === 'RFA').capHit > 3 * minimumHit(up))
      .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
    for (const p of mine) {
      const st = asUser(base, c.id);
      if (want(st, p)) return { st, p };
    }
  }
  throw new Error('no man to test with');
}
const prefer = (st: LeagueState, p: LeaguePlayer): number => preferredYears(p, st);
/** An offer of a given share of what he takes, at his preferred years, to the step below. */
const share = (st: LeagueState, p: LeaguePlayer, s: number, clause?: GivenClause): Terms => ({ years: prefer(st, p), capHit: Math.floor((s * needOf(st, p, clause)) / step) * step });
const near = (st: LeagueState, p: LeaguePlayer): Terms => ({ years: prefer(st, p), capHit: Math.floor((needOf(st, p) - 1) / step) * step });
const talkOf = (st: LeagueState, id: string) => st.market!.talks.find((t) => t.player === id);
const wants = (st: LeagueState, p: LeaguePlayer) => wantsOf(st, p);
/** What the stream says for his answer on `day`: yes when it is under the share for his mood. */
const saysYes = (st: LeagueState, p: LeaguePlayer, day: number): boolean => streamOf(st.seed, p.id, 'market:think:' + st.season + ':' + day)() < R.thinkYes[moodOf(st, p.id) + 2]!;
const nextDay = (st: LeagueState): LeagueState => advanceMarket(st);
const onTeam = (st: LeagueState, id: string) => userOf(st).players.find((p) => p.id === id);

describe('what he wants and how he feels', () => {
  it('wants are two different things, steady, and differ between men', () => {
    const seen = new Set<string>();
    const every = world.clubs.flatMap((c) => c.players.filter((p) => p.expiring === true));
    expect(every.length).toBeGreaterThan(100);
    for (const p of every) {
      const [a, b] = wantsOf(world, p);
      expect(a).not.toBe(b);
      expect(wantsOf(world, p)).toEqual([a, b]);
      seen.add(a + '/' + b);
    }
    expect(seen.size).toBeGreaterThanOrEqual(5);
    const kinds = new Set(every.flatMap((p) => wantsOf(world, p)));
    expect([...kinds].sort()).toEqual(['money', 'staying', 'term', 'winning']);
  });

  it('a loyal man starts warm, a big ego cool', () => {
    const every = world.clubs.flatMap((c) => c.players.filter((p) => p.expiring === true));
    const loyal = every.filter((p) => personalityOf(world.seed, p.id).loyal > 0.8 && personalityOf(world.seed, p.id).ego <= 0.8);
    const proud = every.filter((p) => personalityOf(world.seed, p.id).ego > 0.8 && personalityOf(world.seed, p.id).loyal <= 0.8);
    const both = every.filter((p) => personalityOf(world.seed, p.id).ego > 0.8 && personalityOf(world.seed, p.id).loyal > 0.8);
    const plain = every.filter((p) => personalityOf(world.seed, p.id).ego <= 0.8 && personalityOf(world.seed, p.id).loyal <= 0.8);
    expect(loyal.length).toBeGreaterThan(0);
    expect(proud.length).toBeGreaterThan(0);
    for (const p of loyal) expect(moodOf(world, p.id)).toBe(1);
    for (const p of proud) expect(moodOf(world, p.id)).toBe(-1);
    for (const p of [...both, ...plain]) expect(moodOf(world, p.id)).toBe(0);
  });
});

describe('talking', () => {
  it('one talk and one offer a day', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) >= 0);
    const a = talkResign(st, p.id, 'wants');
    expect(() => talkResign(a, p.id, 'direction')).toThrow('Already talked today');
    // An offer under what he takes, over his low line: no change of mood.
    const mid = share(st, p, 0.9);
    const b = offerResign(a, p.id, mid);
    expect(talkOf(b, p.id)!.refused).toBe(1);
    expect(() => offerResign(b, p.id, mid)).toThrow('Already offered today');
    const c = nextDay(b);
    expect(c.market!.day).toBe(2);
    const d = talkResign(c, p.id, 'direction');
    const e = offerResign(d, p.id, mid);
    expect(talkOf(e, p.id)!.refused).toBe(2);
  });

  it('nothing is said twice', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) >= 0);
    const a = talkResign(st, p.id, 'wants');
    const b = nextDay(a);
    expect(() => talkResign(b, p.id, 'wants')).toThrow('Already said');
    const c = talkResign(b, p.id, 'stay');
    expect(talkOf(c, p.id)!.said).toEqual(['wants', 'stay']);
    expect(() => talkResign(nextDay(c), p.id, 'stay')).toThrow('Already said');
    expect(() => talkResign(world, 'nobody', 'wants')).toThrow('Not your player');
    const other = world.clubs.find((c) => c.id !== world.userClub)!.players[0]!;
    expect(() => talkResign(world, other.id, 'wants')).toThrow('Not your player');
    const signed = userOf(world).players.find((x) => x.expiring !== true)!;
    expect(() => talkResign(world, signed.id, 'wants')).toThrow('Not expiring');
    expect(() => talkResign(skipResign(world), p.id, 'wants')).toThrow();
    expect(() => talkResign(draftOnly(), p.id, 'wants')).toThrow('Not in the re-signing window');
  });

  it('asking what matters changes nothing but the record', () => {
    const { st, p } = find(() => true);
    const out = talkResign(st, p.id, 'wants');
    expect(needOf(out, p)).toBe(needOf(st, p));
    expect(moodOf(out, p.id)).toBe(moodOf(st, p.id));
    expect(talkOf(out, p.id)).toEqual({ player: p.id, refused: 0, said: ['wants'], talked: 1 });
    expect({ ...out, market: { ...out.market!, talks: [] } }).toEqual({ ...st, market: { ...st.market!, talks: [] } });
  });

  it('selling a contender to a man who wants to win lowers what he takes', () => {
    const { st, p } = find((s, x) => wants(s, x).includes('winning') && directionOf(s, s.userClub) === 'contending' && moodOf(s, x.id) < 2);
    const out = talkResign(st, p.id, 'direction');
    expect(needOf(out, p)).toBeCloseTo(needOf(st, p) * (1 - R.direction), 6);
    expect(moodOf(out, p.id)).toBe(moodOf(st, p.id) + 1);
    // The same sale to a man who does not care for winning changes nothing.
    const { st: s2, p: q } = find((s, x) => !wants(s, x).includes('winning') && directionOf(s, s.userClub) === 'contending');
    const o2 = talkResign(s2, q.id, 'direction');
    expect(needOf(o2, q)).toBe(needOf(s2, q));
    expect(moodOf(o2, q.id)).toBe(moodOf(s2, q.id));
  });

  it('a rebuilding team cools him', () => {
    const { st, p } = find((s, x) => wants(s, x).includes('winning') && directionOf(s, s.userClub) === 'rebuilding' && moodOf(s, x.id) >= -1);
    const out = talkResign(st, p.id, 'direction');
    expect(needOf(out, p)).toBe(needOf(st, p));
    expect(moodOf(out, p.id)).toBe(Math.max(-2, moodOf(st, p.id) - 1));
  });

  it('asking a man who wants to stay', () => {
    const { st, p } = find((s, x) => wants(s, x).includes('staying') && moodOf(s, x.id) < 2);
    const out = talkResign(st, p.id, 'stay');
    expect(needOf(out, p)).toBeCloseTo(needOf(st, p) * (1 - R.stay), 6);
    expect(moodOf(out, p.id)).toBe(moodOf(st, p.id) + 1);
  });

  it('asking a man who wants money', () => {
    const { st, p } = find((s, x) => wants(s, x).includes('money') && !wants(s, x).includes('staying') && moodOf(s, x.id) >= 0);
    const out = talkResign(st, p.id, 'stay');
    expect(needOf(out, p)).toBe(needOf(st, p));
    expect(moodOf(out, p.id)).toBe(moodOf(st, p.id) - 1);
    expect(talkOf(out, p.id)!.off).toBe(2);
    const d2 = nextDay(out);
    expect(() => talkResign(d2, p.id, 'wants')).toThrow('He will not talk today');
    expect(() => offerResign(d2, p.id, share(d2, p, 0.9))).toThrow('He will not talk today');
    const d3 = nextDay(d2);
    expect(talkOf(talkResign(d3, p.id, 'wants'), p.id)!.said).toEqual(['stay', 'wants']);
    // A man who wants neither: a smaller cut.
    const { st: s2, p: q } = find((s, x) => !wants(s, x).includes('money') && !wants(s, x).includes('staying'));
    const o2 = talkResign(s2, q.id, 'stay');
    expect(needOf(o2, q)).toBeCloseTo(needOf(s2, q) * (1 - R.stayPlain), 6);
    expect(moodOf(o2, q.id)).toBe(moodOf(s2, q.id));
  });
});

describe('offers and thinking', () => {
  it('a near offer makes him think and he answers next morning', () => {
    const yes = find((s, x) => moodOf(s, x.id) >= 0 && saysYes(s, x, 1));
    const no = find((s, x) => !saysYes(s, x, 1) && moodOf(s, x.id) >= 0 && s.userClub !== yes.st.userClub);
    for (const [h, said] of [[yes, true], [no, false]] as const) {
      const { st, p } = h;
      const terms = near(st, p);
      expect(resignWorth(st, p, terms)).toBeGreaterThanOrEqual((1 - R.think) * needOf(st, p));
      const out = offerResign(st, p.id, terms);
      expect(onTeam(out, p.id)!.expiring).toBe(true);
      const t = talkOf(out, p.id)!;
      expect(t.thinking).toEqual({ terms });
      expect(t.last).toEqual({ terms });
      expect(t.refused).toBe(0);
      expect(() => offerResign(out, p.id, terms)).toThrow('Already offered today');
      const morning = nextDay(out);
      const man = onTeam(morning, p.id)!;
      if (said) {
        expect(man.expiring).toBeUndefined();
        expect(man.contract!.capHit).toBe(terms.capHit);
        expect(man.contract!.years).toHaveLength(terms.years);
        expect(morning.market!.signed.find((s) => s.id === p.id)).toMatchObject({ to: st.userClub, years: terms.years, capHit: terms.capHit, kind: 'resign', day: 2 });
        expect(talkOf(morning, p.id)).toBeUndefined();
      } else {
        expect(man.expiring).toBe(true);
        const t2 = talkOf(morning, p.id)!;
        expect(t2.thinking).toBeUndefined();
        expect(t2.counter).toEqual(askOf(p, st, nextUpper(st), false));
        expect(t2.refused).toBe(1);
        expect(moodOf(morning, p.id)).toBe(moodOf(st, p.id));
      }
    }
  });

  it('a thinking offer holds its cap room', () => {
    const A = find((s, x) => askOf(x, s, nextUpper(s), false).capHit > 3_000_000 && x.position !== 'G' && groupOf(x.position) === 'F');
    // A second forward of the same team.
    const club = userOf(A.st);
    const B = club.players.filter((x) => x.expiring === true && x.id !== A.p.id && x.contract?.expiry === 'UFA' && groupOf(x.position) === 'F')[0];
    expect(B).toBeDefined();
    const thinking = offerResign(A.st, A.p.id, near(A.st, A.p));
    expect(talkOf(thinking, A.p.id)!.thinking).toBeDefined();
    const s0 = gmStanding(A.st, 'F', B!.id, true), s1 = gmStanding(thinking, 'F', B!.id, true);
    expect(s1).toBeGreaterThan(s0);
    // Room so that a hit fits alone and not beside the thinking offer.
    const free = nextUpper(A.st) - capNext(A.st, club.id);
    const hit = Math.floor((free - s0) / step) * step;
    expect(hit).toBeGreaterThan(minimumHit(nextUpper(A.st)));
    expect(hit).toBeLessThanOrEqual(free - s0);
    expect(hit).toBeGreaterThan(free - s1);
    const terms = { years: 2, capHit: hit };
    expect(() => offerResign(A.st, B!.id, terms)).not.toThrow();
    expect(() => offerResign(thinking, B!.id, terms)).toThrow('Over the cap');
  });

  it('a thinking yes that no longer fits is a no', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) >= 0 && saysYes(s, x, 1));
    const out = offerResign(st, p.id, near(st, p));
    expect(talkOf(out, p.id)!.thinking).toBeDefined();
    // The team takes on dead money overnight: no room is left.
    const broke: LeagueState = { ...out, clubs: out.clubs.map((c) => (c.id === out.userClub ? { ...c, deadMoney: [...(c.deadMoney ?? []), { id: 'old', name: 'Old Deal', hit: nextUpper(out), through: '2030-31' }] } : c)) };
    const morning = nextDay(broke);
    const man = onTeam(morning, p.id)!;
    expect(man.expiring).toBe(true);
    const t = talkOf(morning, p.id)!;
    expect(t.thinking).toBeUndefined();
    expect(t.refused).toBe(1);
    expect(morning.market!.signed.some((s) => s.id === p.id)).toBe(false);
  });

  it('a low offer cools him and a cold man will not talk until free agency', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) === 0);
    const low = share(st, p, 0.5);
    let s = offerResign(st, p.id, low);
    expect(moodOf(s, p.id)).toBe(-1);
    s = nextDay(s);
    s = offerResign(s, p.id, low);
    expect(moodOf(s, p.id)).toBe(-2);
    s = nextDay(s);
    expect(() => offerResign(s, p.id, near(s, p))).toThrow('He will not talk until free agency');
    expect(() => talkResign(s, p.id, 'wants')).toThrow('He will not talk until free agency');
    // An offer between the lines does not cool him.
    const mid = share(st, p, 0.9);
    expect(moodOf(offerResign(st, p.id, mid), p.id)).toBe(0);
    // The three-refusals rule is gone: three no's that do not cool him leave him talking.
    let t = st;
    for (let d = 1; d <= 3; d++) { t = offerResign(t, p.id, mid); t = nextDay(t); }
    expect(talkOf(t, p.id)!.refused).toBe(3);
    expect(() => offerResign(t, p.id, near(t, p))).not.toThrow();
  });

  it('last offer: taken when close and open, broken off otherwise', () => {
    // Close (within 4%), open: he signs.
    // (Said to a man who is thinking it is refused, so he answers first: this man's answer is no.)
    const thinksNo = (s: LeagueState, x: LeaguePlayer): boolean => streamOf(s.seed, x.id, 'market:think:' + s.season + ':1')() >= R.thinkYes[moodOf(s, x.id) + 2]!;
    const a = find((s, x) => moodOf(s, x.id) >= 0 && thinksNo(s, x));
    const close: Terms = { years: prefer(a.st, a.p), capHit: Math.ceil((a.p && (1 - R.last) * needOf(a.st, a.p)) / step) * step };
    expect(resignWorth(a.st, a.p, close)).toBeLessThan(needOf(a.st, a.p));
    const thinking = offerResign(a.st, a.p.id, close);
    expect(() => talkResign(a.st, a.p.id, 'last')).toThrow('No offer made');
    expect(() => talkResign(thinking, a.p.id, 'last')).toThrow('He is thinking');
    const offered = nextDay(thinking);
    const taken = talkResign(offered, a.p.id, 'last');
    expect(onTeam(taken, a.p.id)!.expiring).toBeUndefined();
    expect(onTeam(taken, a.p.id)!.contract!.capHit).toBe(close.capHit);
    expect(talkOf(taken, a.p.id)).toBeUndefined();
    // Too far (he is cool by the offer): breaks off.
    const b = find((s, x) => moodOf(s, x.id) >= 0 && s.userClub !== a.st.userClub);
    const far = share(b.st, b.p, 0.9);
    const refused = offerResign(b.st, b.p.id, far);
    const broke = talkResign(refused, b.p.id, 'last');
    expect(onTeam(broke, b.p.id)!.expiring).toBe(true);
    expect(talkOf(broke, b.p.id)!.broke).toBe(true);
    expect(talkOf(broke, b.p.id)!.counter).toBeUndefined();
    expect(() => offerResign(nextDay(broke), b.p.id, { years: prefer(broke, b.p), capHit: askOf(b.p, broke, nextUpper(broke), false).capHit })).toThrow('He will not talk until free agency');
    // A cool man does not take a close one.
    const c = find((s, x) => moodOf(s, x.id) === -1 && thinksNo(s, x));
    const nearC = nextDay(offerResign(c.st, c.p.id, near(c.st, c.p)));
    expect(talkOf(talkResign(nearC, c.p.id, 'last'), c.p.id)!.broke).toBe(true);
    // In free agency a kept restricted man is talked to again.
    const r = findRfa();
    const refusedR = offerResign(r.st, r.p.id, { years: 1, capHit: minimumHit(nextUpper(r.st)) });
    const brokeR = talkResign(refusedR, r.p.id, 'last');
    expect(talkOf(brokeR, r.p.id)!.broke).toBe(true);
    const fa = skipResign(brokeR);
    expect(fa.market!.step).toBe('fa');
    expect(onTeam(fa, r.p.id)!.expiring).toBe(true);
    const rask = askOf(r.p, fa, nextUpper(fa), true);
    expect(onTeam(offerResign(fa, r.p.id, rask), r.p.id)!.expiring).toBeUndefined();
  });

  it('thinking men answer before the window closes on the last day', () => {
    const yes = find((s, x) => moodOf(s, x.id) >= 0 && streamOf(s.seed, x.id, 'market:think:' + s.season + ':5')() < R.thinkYes[moodOf(s, x.id) + 2]!);
    let st = yes.st;
    for (let d = 1; d < R.days; d++) st = nextDay(st);
    expect(st.market!.day).toBe(R.days);
    const out = offerResign(st, yes.p.id, near(st, yes.p));
    expect(talkOf(out, yes.p.id)!.thinking).toBeDefined();
    const closed = advanceMarket(out);
    expect(closed.market!.step).toBe('fa');
    const man = onTeam(closed, yes.p.id)!;
    expect(man.expiring).toBeUndefined();
    expect(closed.market!.signed.find((s) => s.id === yes.p.id)).toMatchObject({ kind: 'resign', day: R.days });
    // One who says no goes to the pool as an unsigned man does.
    const no = find((s, x) => moodOf(s, x.id) >= 0 && !(streamOf(s.seed, x.id, 'market:think:' + s.season + ':5')() < R.thinkYes[moodOf(s, x.id) + 2]!));
    let s2 = no.st;
    for (let d = 1; d < R.days; d++) s2 = nextDay(s2);
    const o2 = offerResign(s2, no.p.id, near(s2, no.p));
    const c2 = advanceMarket(o2);
    expect(c2.market!.step).toBe('fa');
    expect(onTeam(c2, no.p.id)).toBeUndefined();
    expect(c2.freeAgents!.some((f) => f.player.id === no.p.id && f.from === no.st.userClub)).toBe(true);
  });
});

describe('a restricted man thinking', () => {
  it('a thinking offer to a restricted man is held once', () => {
    const A = find((s, x) => moodOf(s, x.id) >= 0, world, 'RFA');
    const club = userOf(A.st);
    const B = club.players.find((x) => x.expiring === true && x.id !== A.p.id && x.contract?.expiry === 'UFA' && groupOf(x.position) === 'F');
    expect(B).toBeDefined();
    const thinking = offerResign(A.st, A.p.id, near(A.st, A.p));
    expect(talkOf(thinking, A.p.id)!.thinking).toBeDefined();
    const hA = talkOf(thinking, A.p.id)!.thinking!.terms.capHit;
    const s0 = gmStanding(A.st, 'F', B!.id, true), s1 = gmStanding(thinking, 'F', B!.id, true);
    // His held price is counted once; the offer adds only what it is over it.
    expect(s1 - s0).toBeLessThan(hA);
    expect(s1).toBeGreaterThanOrEqual(s0);
    const free = nextUpper(A.st) - capNext(A.st, club.id);
    const hit = Math.floor((free - s1) / step) * step;
    expect(hit).toBeGreaterThan(minimumHit(nextUpper(A.st)));
    // The hit fits with one holding and would not fit if his dollars were counted twice.
    expect(hit).toBeGreaterThan(free - s0 - hA);
    expect(() => offerResign(thinking, B!.id, { years: 2, capHit: hit })).not.toThrow();
    expect(() => offerResign(thinking, B!.id, { years: 2, capHit: hit + step })).toThrow('Over the cap');
  });

  it('a thinking yes to a restricted man that fits is a yes', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) >= 0 && saysYes(s, x, 1), world, 'RFA');
    const terms = near(st, p);
    const out = offerResign(st, p.id, terms);
    expect(talkOf(out, p.id)!.thinking).toBeDefined();
    const morning = nextDay(out);
    const man = onTeam(morning, p.id)!;
    expect(man.expiring).toBeUndefined();
    expect(man.contract!.capHit).toBe(terms.capHit);
    expect(morning.market!.signed.find((s) => s.id === p.id)).toMatchObject({ kind: 'resign', capHit: terms.capHit, day: 2 });
  });
});

describe('a cold man', () => {
  it('a cold man names no terms', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) === -1);
    const out = offerResign(st, p.id, share(st, p, 0.5));
    expect(moodOf(out, p.id)).toBe(-2);
    const t = talkOf(out, p.id)!;
    expect(t.refused).toBe(1);
    expect(t.counter).toBeUndefined();
    expect(t.short).toBeUndefined();
    // A man who is only cooler keeps his counter.
    const w = find((s, x) => moodOf(s, x.id) === 0);
    const o2 = offerResign(w.st, w.p.id, share(w.st, w.p, 0.5));
    expect(moodOf(o2, w.p.id)).toBe(-1);
    expect(talkOf(o2, w.p.id)!.counter).toBeDefined();
  });
});

describe('a clause', () => {
  it('a clause is worth 3% or 5%, more to a man who wants term, and is on the signed deal for every season', () => {
    const plain = find((s, x) => mayClause(s, x) && !wants(s, x).includes('term'));
    const term = find((s, x) => mayClause(s, x) && wants(s, x).includes('term'));
    for (const [h, mult] of [[plain, 1], [term, R.termClause]] as const) {
      const { st, p } = h;
      const n0 = needOf(st, p);
      expect(needOf(st, p, 'NTC')).toBeCloseTo(n0 * (1 - R.clause.NTC * mult), 6);
      expect(needOf(st, p, 'NMC')).toBeCloseTo(n0 * (1 - R.clause.NMC * mult), 6);
      for (const clause of ['NTC', 'NMC'] as const) {
        const terms: Terms = { years: prefer(st, p), capHit: Math.ceil(needOf(st, p, clause) / step) * step };
        expect(terms.capHit).toBeLessThan(n0);
        const out = offerResign(st, p.id, terms, clause);
        const man = onTeam(out, p.id)!;
        expect(man.expiring).toBeUndefined();
        expect(man.contract!.clause).toBe(clause);
        expect(man.contract!.years.length).toBeGreaterThan(0);
        for (const y of man.contract!.years) expect(y.clause).toBe(clause);
        // The same hit without the clause is not enough.
        expect(onTeam(offerResign(st, p.id, terms), p.id)!.expiring).toBe(true);
      }
    }
  });

  it('no clause for a man under 27', () => {
    const { st, p } = find((s, x) => !mayClause(s, x));
    expect(p.age + 1).toBeLessThan(R.clauseAge);
    expect(() => offerResign(st, p.id, askOf(p, st, nextUpper(st), false), 'NTC')).toThrow('No clause for him');
    expect(onTeam(offerResign(st, p.id, askOf(p, st, nextUpper(st), false)), p.id)!.contract!.clause).toBeNull();
  });

  it('a man who wants term counts a short deal twice', () => {
    const t = find((s, x) => wants(s, x).includes('term') && prefer(s, x) >= 3);
    const o = find((s, x) => !wants(s, x).includes('term') && prefer(s, x) >= 3);
    const hit = 4_000_000;
    for (const [h, factor] of [[t, 0.92], [o, 0.96]] as const) {
      const pf = prefer(h.st, h.p);
      expect(resignWorth(h.st, h.p, { years: pf - 1, capHit: hit })).toBe(Math.round(hit * factor));
      // A deal longer than he wants costs one step a year for either.
      expect(resignWorth(h.st, h.p, { years: Math.min(7, pf + 1), capHit: hit })).toBe(Math.round(hit * (pf + 1 <= 7 ? 0.96 : 1)));
      expect(resignWorth(h.st, h.p, { years: pf, capHit: hit })).toBe(hit);
    }
    // The offer he would take at his years is not enough a year short for the one who wants term.
    const ask = askOf(t.p, t.st, nextUpper(t.st), false);
    const capHit = Math.ceil(needOf(t.st, t.p) / 0.96 / step) * step;
    expect(capHit).toBeLessThanOrEqual(ask.capHit * 1.2);
    const out = offerResign(t.st, t.p.id, { years: ask.years - 1, capHit });
    expect(onTeam(out, t.p.id)!.expiring).toBe(true);
  });
});

function draftOnly(): LeagueState {
  const open = openSummer(played(mk(3)));
  return open;
}

function findRfa(): Hit {
  const up = nextUpper(world);
  for (const c of world.clubs) {
    const have = { F: 0, D: 0, G: 0 };
    for (const p of c.players) if (p.expiring !== true) have[groupOf(p.position)]++;
    const r = c.players.filter((p) => p.expiring === true && p.contract?.expiry === 'RFA' && have[groupOf(p.position)] < 9 && askOf(p, world, up, true).capHit > 3 * minimumHit(up) && moodOf(world, p.id) >= 0)[0];
    if (r !== undefined) return { st: asUser(world, c.id), p: r };
  }
  throw new Error('no restricted man');
}

describe('his counter after the talks', () => {
  it('a refusal counters at the ask after the talks, never above the ask the page shows', () => {
    const A = find((s, x) => {
      const t = talkOf(talkResign(s, x.id, 'stay'), x.id);
      return t?.ease !== undefined && t.ease < 1 && moodOf(s, x.id) >= 0;
    });
    const talked = talkResign(A.st, A.p.id, 'stay');
    const ease = talkOf(talked, A.p.id)!.ease!;
    const base = askOf(A.p, talked, nextUpper(talked), false);
    const eased = askAfterTalks(talked, A.p);
    expect(eased.years).toBe(base.years);
    expect(eased.capHit).toBe(Math.round((base.capHit * ease) / step) * step);
    expect(eased.capHit).toBeLessThan(base.capHit);
    const low = { years: base.years, capHit: Math.max(minimumHit(nextUpper(talked)), Math.floor((base.capHit * 0.5) / step) * step) };
    const refused = offerResign(talked, A.p.id, low);
    const t = talkOf(refused, A.p.id)!;
    expect(t.thinking).toBeUndefined();
    expect(t.counter).toEqual(eased);
    expect(t.counter!.capHit).toBeLessThan(base.capHit);
  });
});

describe('a last offer to a man who is thinking', () => {
  it('is refused: he is thinking over that offer', () => {
    const A = find((s, x) => talkOf(offerResign(s, x.id, near(s, x)), x.id)?.thinking !== undefined);
    const thinking = offerResign(A.st, A.p.id, near(A.st, A.p));
    expect(() => talkResign(thinking, A.p.id, 'last')).toThrow('He is thinking');
    // The next morning he has answered, and an offer then refused lets the last offer be said.
    const morning = nextDay(thinking);
    expect(talkOf(morning, A.p.id)?.thinking).toBeUndefined();
  });
});

describe('player conversations during re-signing', () => {
  const reload = (s: LeagueState) => loadFromJson(saveToJson(s), leagueFile(), undefined, file);
  const inTalk = (s: LeagueState): LeagueState => ({ ...s, talk: emptyTalk() });

  it('remembers the player’s own answer after reload, with one reply per valid action and no change to the deal', () => {
    const { st, p } = find((s, x) => !wantsOf(s, x).includes('winning'));
    const id = playerTalkId(p.id);
    const before = inTalk(st);
    expect(() => talkResign(before, p.id, 'last')).toThrow('No offer made');
    expect(threadOf(before, id)).toHaveLength(0);
    const asked = talkResign(before, p.id, 'wants');
    expect(asked.market).toEqual(talkResign(st, p.id, 'wants').market);
    const messages = threadOf(asked, id);
    expect(messages.map(m => m.from)).toEqual(['me', 'them']);
    expect(messages[1]!.about).toEqual({ id: p.id, name: p.name });
    expect(messages[1]!.resign).toEqual({ season: st.season, day: 1, topic: 'wants' });
    expect(unreadCount(asked)).toBe(1);
    expect(() => talkResign(asked, p.id, 'stay')).toThrow('Already talked today');
    const read = markRead(reload(asked), id);
    expect(unreadCount(read)).toBe(0);
    const follow = talkResign(nextDay(read), p.id, 'direction');
    const thread = threadOf(follow, id);
    expect(thread).toHaveLength(4);
    const term = prefer(st, p) === 1 ? 'one year' : prefer(st, p) + ' years';
    expect(thread[1]!.text).toContain(term);
    expect(thread[3]!.text).toContain(term);
    expect(thread[3]!.resign!.day).toBe(2);
    expect(thread[3]!.date).toBe(thread[1]!.date);
    expect(follow.talk!.memory[id]).toHaveLength(2);
    expect(standingWith(follow, id)).toBe(0);
    expect(threadOf(follow, 'player:another')).toHaveLength(0);
    expect(threadOf(before, id)).toHaveLength(0);
    expect(talkResign(st, p.id, 'wants').talk).toBeUndefined();
  });

  it('remembers the actual decision on a last offer, including a deal whose market conversation has been cleared', () => {
    const { st, p } = find((s, x) => moodOf(s, x.id) >= 0 && !saysYes(s, x, 1));
    const id = playerTalkId(p.id);
    const close = { years: prefer(st, p), capHit: Math.ceil((1 - R.last) * needOf(st, p) / step) * step };
    const thinking = offerResign(inTalk(st), p.id, close);
    expect(() => talkResign(thinking, p.id, 'last')).toThrow('He is thinking');
    expect(threadOf(thinking, id)).toHaveLength(0);
    const yes = talkResign(nextDay(thinking), p.id, 'last');
    expect(talkOf(yes, p.id)).toBeUndefined();
    expect(yes.talk!.memory[id]![0]!.negotiation!.signed).toBe(true);
    expect(threadOf(yes, id)[0]!.text).toContain('$' + close.capHit / 1_000_000 + 'M');
    const no = talkResign(offerResign(inTalk(st), p.id, share(st, p, 0.9)), p.id, 'last');
    expect(talkOf(no, p.id)!.broke).toBe(true);
    expect(no.talk!.memory[id]![0]!.negotiation!.signed).toBe(false);
    expect(threadOf(no, id)[1]!.text).not.toEqual(threadOf(yes, id)[1]!.text);
  });

  it('preserves history across quick sim and rollover, even as other messages expire', () => {
    const p = userOf(world).players.find(x => x.expiring)!;
    const id = playerTalkId(p.id);
    const plain = talkResign(world, p.id, 'wants');
    const saved = talkResign(inTalk(world), p.id, 'wants');
    const after = startNextSeason(marketSim(reload(saved), { staff: true }));
    const without = startNextSeason(marketSim(plain, { staff: true }));
    expect(after.market!.talks).toEqual([]);
    expect(after.clubs).toEqual(without.clubs);
    expect(after.schedule).toEqual(without.schedule);
    expect(threadOf(after, id)).toEqual(threadOf(saved, id));
    let full = say(after, { who: 'scout', from: 'them', kind: 'trip', text: 'A report.' });
    for (let i = 0; i < TUNING.talk.cap; i++) {
      full = say(full, { who: 'player:another', from: 'them', kind: 'resign', text: 'A reply.' });
    }
    expect(threadOf(full, 'scout')).toHaveLength(1);
    expect(threadOf(full, id)).toHaveLength(0);
    const recalled = reload(full).talk!.memory[id]!;
    expect(recalled).toEqual(saved.talk!.memory[id]);
    // A later negotiation with this player uses his own earlier request, even
    // when the original conversation has fallen out of the visible inbox.
    const later = inTalk({ ...world, season: after.season });
    later.talk!.memory[id] = recalled;
    const again = talkResign(later, p.id, 'wants');
    const years = prefer(world, p);
    expect(threadOf(again, id)[0]!.text).toContain(years === 1 ? 'one year' : years + ' years');
  });
});

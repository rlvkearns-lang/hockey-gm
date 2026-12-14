/** The other GMs as people: their names, their calls with offers, their answers and what they say when asked, in Talk. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type ProspectsFile, type TradeOffer } from '../src/index';
import { GM_BITS, ME_BITS, gmLines, type GmKey, type GmTone } from '../src/gm-bits';
import { threadOf, unreadCount, type Message } from '../src/talk';
import { answer, bestOffers, blockOf, untouchable, whatItTakes } from '../src/trade-ai';
import { assetText, cannotTrade, deadlineDay, tradeStamp } from '../src/trade';
import { tradeDay } from '../src/trade-day';
import { answerOfferTalk, askTalk, cardState, gmFrom, gmId, gmOf, movingTalk, offerSaid, proposeTalk } from '../src/trade-talk';
import { capNext } from '../src/market';
import { leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const opts = { growth: true, prospects: file, market: true, trades: true, picks: picksFile(), talk: true } as const;
const club = (s: LeagueState, id: string): ClubState => s.clubs.find((c) => c.id === id)!;
const asP = (id: string): Asset => ({ kind: 'player', id });
const plainMan = (p: LeaguePlayer): boolean => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && p.expiring !== true;
const gmMsgs = (s: LeagueState): Message[] => (s.talk?.messages ?? []).filter((m) => m.who.startsWith('gm:'));

let st: LeagueState;
/** The same league with the GM's seat taken by the team with the most room under the cap (most deals fit it). */
let gm: LeagueState;
beforeAll(() => {
  st = newLeague(leagueFile(), 'VAN', 3, opts);
  const roomy = st.clubs.slice().sort((a, b) => capNext(st, a.id) - capNext(st, b.id) || (a.id < b.id ? -1 : 1))[0]!.id;
  gm = { ...st, userClub: roomy };
}, 120000);

/** An offer to the GM made by hand from the best offer for one of his men: the other team gives what it would give and gets him. */
function handOffer(s: LeagueState): { state: LeagueState; offer: TradeOffer; man: LeaguePlayer } {
  for (const m of club(s, s.userClub).players.filter(plainMan)) {
    const best = bestOffers(s, m.id)[0];
    if (best === undefined) continue;
    const deal: Deal = { from: best.club, to: s.userClub, gives: best.deal.gets, gets: best.deal.gives };
    const stamp = tradeStamp(s);
    const offer: TradeOffer = { id: s.trade!.next, from: best.club, deal, day: stamp, until: stamp + 3 };
    const state = offerSaid({ ...s, trade: { ...s.trade!, offers: [offer], next: offer.id + 1 } }, offer);
    return { state, offer, man: m };
  }
  throw new Error('no offer');
}

/** A deal the other team refuses for value: a seventh-round pick of the GM's for one of its men. */
function refusedDeal(s: LeagueState): Deal {
  const seventh = s.trade!.picks.find((k) => k.owner === s.userClub && k.round === 7)!;
  for (const t of s.clubs) {
    if (t.id === s.userClub) continue;
    for (const m of t.players.filter(plainMan)) {
      const d: Deal = { from: s.userClub, to: t.id, gives: [{ kind: 'pick', year: seventh.year, round: seventh.round, original: seventh.original }], gets: [asP(m.id)] };
      if (cannotTrade(s, d) !== null) continue;
      const a = answer(s, t.id, d);
      if (!a.yes && a.reason === 'Not enough' && a.counter === undefined) return d;
    }
  }
  throw new Error('no refused deal');
}

/** Days and seeds of the GM's team's block until a day's step makes him an offer; `staff` runs the same days with a staff. */
function blockDays(s0: LeagueState, staff: boolean, each: (before: LeagueState, after: LeagueState) => boolean): void {
  const men = club(s0, s0.userClub).players.filter((p) => p.contract !== null && p.expiring !== true).map((p) => p.id);
  const s = { ...s0, trade: { ...s0.trade!, block: men } };
  for (let day = 0; day < 40; day++) {
    for (let k = 0; k < 12; k++) {
      const t = { ...s, day, seed: s.seed + 1000 * k };
      if (each(t, tradeDay(t, staff ? { staff: true } : undefined))) return;
    }
  }
}

describe('who they are', () => {
  it('31 GMs: a name each, none shared, the same on a second call and in a loaded save', () => {
    const others = st.clubs.filter((c) => c.id !== st.userClub).map((c) => c.id);
    expect(others.length).toBe(31);
    const gms = others.map((t) => gmOf(st, t));
    expect(new Set(gms.map((g) => g.name)).size).toBe(31);
    for (const g of gms) {
      expect(g.name).toMatch(/^\S+ \S+/);
      expect([1, 2, 3]).toContain(g.talk.words);
      expect(['dry', 'even', 'warm']).toContain(g.talk.tone);
      expect(gmFrom(st, g.id)).toEqual(g);
      expect((st.scouts ?? []).some((sc) => sc.name === g.name)).toBe(false);
    }
    expect(others.map((t) => gmOf(st, t))).toEqual(gms);
    const back = loadFromJson(saveToJson(st));
    expect(others.map((t) => gmOf(back, t))).toEqual(gms);
    // Not stored: the save holds none of them.
    expect(saveToJson(st).includes(gms[0]!.name)).toBe(false);
    // Some of each way of talking among 31.
    expect(new Set(gms.map((g) => g.talk.tone)).size).toBe(3);
    expect(gmFrom(st, 'scout1')).toBeNull();
  });

  it("the GM's own team has no GM", () => {
    expect(() => gmOf(st, st.userClub)).toThrow();
    expect(gmFrom(st, gmId(st.userClub))).toBeNull();
    expect(() => gmOf(st, 'XXX')).toThrow('No such team');
  });
});

describe('he calls', () => {
  it('an offer to the GM is said: his thread, the card, three choices, unread', () => {
    let found = false;
    blockDays(st, false, (before, after) => {
      const fresh = after.trade!.offers.filter((o) => !before.trade!.offers.some((x) => x.id === o.id));
      if (fresh.length === 0) return false;
      for (const o of fresh) {
        const said = threadOf(after, gmId(o.from)).filter((m) => m.kind === 'offer' && m.cards?.[0]?.offer === o.id);
        expect(said.length).toBe(1);
        const m = said[0]!;
        expect(m.from).toBe('them');
        expect(m.text.length).toBeGreaterThan(0);
        expect(m.cards![0]!.deal).toEqual(o.deal);
        expect(m.cards![0]!.gives).toEqual(o.deal.gives.map((a) => assetText(after, a)));
        expect(m.cards![0]!.gets).toEqual(o.deal.gets.map((a) => assetText(after, a)));
        expect(m.choices).toEqual([{ key: 'accept', label: 'Accept' }, { key: 'decline', label: 'Decline' }, { key: 'work', label: 'Work on it' }]);
        expect(m.read).toBeUndefined();
        expect(cardState(after, m)).toBe('open');
      }
      expect(unreadCount(after)).toBe(unreadCount(before) + fresh.length);
      found = true;
      return true;
    });
    expect(found).toBe(true);
  });

  it('a staffed season says nothing', () => {
    let trades = 0;
    blockDays(st, true, (before, after) => {
      trades += after.trade!.done.length - before.trade!.done.length;
      expect(after.talk).toEqual(before.talk);
      return trades >= 3;
    });
    expect(trades).toBeGreaterThan(0);
  });
});

describe('the GM proposes', () => {
  it('a proposal and its answer are two messages; a yes makes the trade; a no carries the reason; a counter is a card with one more piece', () => {
    // A yes.
    const { offer } = handOffer(gm);
    const mine: Deal = { from: gm.userClub, to: offer.from, gives: offer.deal.gets, gets: offer.deal.gives };
    const yes = proposeTalk(gm, mine);
    expect(yes.answer).toEqual({ yes: true });
    expect(yes.state.trade!.done.length).toBe(gm.trade!.done.length + 1);
    const [p, a] = threadOf(yes.state, gmId(offer.from));
    expect(p).toMatchObject({ from: 'me', kind: 'proposal', text: '', read: true });
    expect(p!.cards).toEqual([{ deal: mine, gives: mine.gives.map((x) => assetText(gm, x)), gets: mine.gets.map((x) => assetText(gm, x)) }]);
    expect(a).toMatchObject({ from: 'them', kind: 'answer', yes: true });
    expect(a!.reason).toBeUndefined();
    expect(a!.cards).toBeUndefined();
    expect(a!.text.length).toBeGreaterThan(0);

    // A no for value.
    const d = refusedDeal(gm);
    const no = proposeTalk(gm, d);
    expect(no.answer).toMatchObject({ yes: false, reason: 'Not enough' });
    const said = threadOf(no.state, gmId(d.to));
    expect(said.map((m) => m.kind)).toEqual(['proposal', 'answer']);
    expect(said[1]).toMatchObject({ yes: false, reason: 'Not enough' });

    // A counter: one more piece of the GM's on his side of the card.
    let c: { deal: Deal; counter: Asset } | undefined;
    const picks = gm.trade!.picks.filter((k) => k.owner === gm.userClub && k.round <= 4);
    outer: for (const t of gm.clubs) {
      if (t.id === gm.userClub) continue;
      for (const m of t.players.filter(plainMan)) for (const k of picks) {
        const deal: Deal = { from: gm.userClub, to: t.id, gives: [{ kind: 'pick', year: k.year, round: k.round, original: k.original }], gets: [asP(m.id)] };
        if (cannotTrade(gm, deal) !== null) continue;
        const r = answer(gm, t.id, deal);
        if (!r.yes && r.counter !== undefined) { c = { deal, counter: r.counter }; break outer; }
      }
    }
    expect(c).toBeDefined();
    const co = proposeTalk(gm, c!.deal);
    const last = threadOf(co.state, gmId(c!.deal.to)).pop()!;
    expect(last).toMatchObject({ kind: 'answer', yes: false, reason: 'Not enough' });
    expect(last.cards!.length).toBe(1);
    expect(last.cards![0]!.deal.gives).toEqual([...c!.deal.gives, c!.counter]);
    expect(last.cards![0]!.deal.gets).toEqual(c!.deal.gets);
    expect(last.cards![0]!.gives.length).toBe(c!.deal.gives.length + 1);
  });

  it('a deal the rules forbid is not said', () => {
    const picks = gm.trade!.picks.filter((k) => k.owner === gm.userClub).slice(0, 6).map((k): Asset => ({ kind: 'pick', year: k.year, round: k.round, original: k.original }));
    const other = gm.clubs.find((c) => c.id !== gm.userClub)!.id;
    const many = proposeTalk(gm, { from: gm.userClub, to: other, gives: picks, gets: [] });
    expect(many.answer).toMatchObject({ yes: false, reason: 'Too many pieces' });
    expect(gmMsgs(many.state)).toEqual([]);
    const closed = { ...gm, day: deadlineDay(gm) + 1 };
    const shut = proposeTalk(closed, refusedDeal(gm));
    expect(shut.answer).toMatchObject({ yes: false, reason: 'Window closed' });
    expect(gmMsgs(shut.state)).toEqual([]);
  });

  it('"Not today" is said once a day', () => {
    const d = refusedDeal(gm);
    const one = proposeTalk(gm, d).state;
    const two = proposeTalk(one, d);
    expect(two.answer).toEqual({ yes: false, reason: 'Not today' });
    expect(threadOf(two.state, gmId(d.to)).map((m) => [m.kind, m.reason])).toEqual([['proposal', undefined], ['answer', 'Not enough'], ['proposal', undefined], ['answer', 'Not today']]);
    const three = proposeTalk(two.state, d);
    expect(three.answer).toEqual({ yes: false, reason: 'Not today' });
    expect(three.state.talk).toEqual(two.state.talk);
    // The next day it is weighed again and said.
    const next = proposeTalk({ ...three.state, day: three.state.day + 1 }, d);
    expect(next.answer).toMatchObject({ yes: false, reason: 'Not enough' });
    expect(threadOf(next.state, gmId(d.to)).length).toBe(6);
  });
});

describe('the GM answers an offer', () => {
  it('accept: the trade is made, the card reads done, he answers; decline: declined; three days on: lapsed', () => {
    const { state, offer } = handOffer(gm);
    const msg = (s: LeagueState): Message => threadOf(s, gmId(offer.from)).find((m) => m.kind === 'offer')!;
    expect(cardState(state, msg(state))).toBe('open');
    const yes = answerOfferTalk(state, offer.id, true);
    expect(yes.trade!.done.length).toBe(state.trade!.done.length + 1);
    expect(msg(yes).picked).toBe('accept');
    expect(cardState(yes, msg(yes))).toBe('done');
    const last = threadOf(yes, gmId(offer.from)).pop()!;
    expect(last).toMatchObject({ from: 'them', kind: 'answer', yes: true });
    expect(last.text.length).toBeGreaterThan(0);

    const no = answerOfferTalk(state, offer.id, false);
    expect(no.trade!.done.length).toBe(state.trade!.done.length);
    expect(msg(no).picked).toBe('decline');
    expect(cardState(no, msg(no))).toBe('declined');
    expect(threadOf(no, gmId(offer.from)).length).toBe(1);

    expect(cardState({ ...state, day: state.day + 3 }, msg(state))).toBe('open');
    expect(cardState({ ...state, day: state.day + 4 }, msg(state))).toBe('lapsed');
    // A scout's message has no card state.
    expect(cardState(state, { id: 0, date: '', who: 'scout1', from: 'them', kind: 'trip', text: 'x' })).toBeNull();
  });

  it('a stale offer: accept throws in the rule\'s words, nothing picked, nothing said', () => {
    const { state, offer, man } = handOffer(gm);
    // The man the team wanted has left the league.
    const gone: LeagueState = { ...state, clubs: state.clubs.map((c) => (c.id === state.userClub ? { ...c, players: c.players.filter((p) => p.id !== man.id) } : c)) };
    expect(() => answerOfferTalk(gone, offer.id, true)).toThrow('Not his');
    // The state given is not changed: its offer message is still unpicked and alone.
    const said = threadOf(gone, gmId(offer.from));
    expect(said.length).toBe(1);
    expect(said[0]!.picked).toBeUndefined();
    expect(() => answerOfferTalk({ ...state, day: state.day + 4 }, offer.id, true)).toThrow('No such offer');
  });

  it('a card keeps its lines after the man is traded on and retires', () => {
    const { state, offer, man } = handOffer(gm);
    const yes = answerOfferTalk(state, offer.id, true);
    // He leaves the team he went to and the league.
    const gone: LeagueState = { ...yes, clubs: yes.clubs.map((c) => ({ ...c, players: c.players.filter((p) => p.id !== man.id) })) };
    expect(() => assetText(gone, asP(man.id))).toThrow('Gone');
    const m = threadOf(gone, gmId(offer.from)).find((x) => x.kind === 'offer')!;
    expect(m.cards![0]!.gets).toContain(man.name);
    expect(cardState(gone, m)).toBe('done');
    const back = loadFromJson(saveToJson(gone));
    expect(threadOf(back, gmId(offer.from)).find((x) => x.kind === 'offer')!.cards![0]!.gets).toContain(man.name);
  });
});

describe('the GM asks', () => {
  it('asking: packages as cards, or not for sale', () => {
    let done = false;
    for (const t of gm.clubs) {
      if (t.id === gm.userClub || done) continue;
      const keep = untouchable(gm, t.id);
      for (const m of t.players.filter(plainMan).slice(0, 6)) {
        if (keep.has(m.id)) continue;
        const p = whatItTakes(gm, m.id);
        if (!Array.isArray(p) || p.length === 0) continue;
        const r = askTalk(gm, m.id);
        expect(r.packages).toEqual(p);
        const [q, a] = threadOf(r.state, gmId(t.id));
        expect(q).toMatchObject({ from: 'me', kind: 'ask', about: { id: m.id, name: m.name } });
        expect(q!.text).toContain(m.name.slice(m.name.indexOf(' ') + 1));
        expect(a).toMatchObject({ from: 'them', kind: 'packages', yes: true });
        expect(a!.cards!.length).toBe(p.length);
        expect(a!.cards!.length).toBeLessThanOrEqual(3);
        expect(a!.cards![0]!.gives).toEqual(p[0]!.gives.map((x) => assetText(gm, x)));
        done = true;
        break;
      }
    }
    expect(done).toBe(true);
    // A man his team will not move.
    const t = gm.clubs.find((c) => c.id !== gm.userClub)!;
    const star = [...untouchable(gm, t.id)].find((id) => t.players.some((p) => p.id === id))!;
    const r = askTalk(gm, star);
    expect(r.packages).toBe('Not for sale');
    const a = threadOf(r.state, gmId(t.id)).pop()!;
    expect(a).toMatchObject({ kind: 'packages', yes: false, reason: 'Not for sale' });
    expect(a.cards).toBeUndefined();
    // His own man and a man in no team are not asked about.
    expect(() => askTalk(gm, club(gm, gm.userClub).players[0]!.id)).toThrow('Not his');
    expect(() => askTalk(gm, 'nobody')).toThrow('Gone');
  });

  it("who are you moving: his block's men and what he wants; an empty block has its own line", () => {
    const withMen = gm.clubs.find((c) => c.id !== gm.userClub && blockOf(gm, c.id).length > 0)!;
    let s = movingTalk(gm, withMen.id);
    const [q, a] = threadOf(s, gmId(withMen.id));
    expect(q).toMatchObject({ from: 'me', kind: 'ask', text: 'Who are you moving?' });
    expect(q!.about).toBeUndefined();
    expect(a!.kind).toBe('moving');
    expect(a!.men).toEqual(blockOf(gm, withMen.id).map((e) => ({ id: e.id, name: withMen.players.find((p) => p.id === e.id)!.name, wants: e.wants })));
    // Asked again, he does not say the same thing while he has other words.
    for (let i = 0; i < 2; i++) s = movingTalk(s, withMen.id);
    const his = threadOf(s, gmId(withMen.id)).filter((m) => m.kind === 'moving').map((m) => m.text);
    expect(new Set(his).size).toBe(his.length);

    // A team with nobody on its block: the same team with its men out of reach of the block (their contracts held by a fresh trade).
    const empty = { ...gm, trade: { ...gm.trade!, got: Object.fromEntries(withMen.players.map((p) => [p.id, { from: 'XXX', day: gm.day, season: gm.season }])) } };
    expect(blockOf(empty, withMen.id)).toEqual([]);
    const e = threadOf(movingTalk(empty, withMen.id), gmId(withMen.id)).pop()!;
    expect(e).toMatchObject({ kind: 'moving', men: [] });
    const nothing = new Set(['dry', 'even', 'warm'].flatMap((t) => gmLines('nothing', t as GmTone)));
    expect(nothing.has(e.text) || [...nothing].some((l) => e.text.startsWith(l))).toBe(true);
  });
});

describe('the words', () => {
  it('no bank line says club, always or never; every key and tone has four lines; no line leaves a slot unfilled', () => {
    const slots = { last: 'Kane', pick: 'a second', team: 'Toronto' };
    const fill = (t: string): string => t.replace(/\{(\w+)\}/g, (_, k: string) => (slots as Record<string, string>)[k] ?? `{${k}}`);
    const all: string[] = [...ME_BITS.ask, ...ME_BITS.moving];
    for (const key of Object.keys(GM_BITS) as GmKey[]) {
      for (const tone of ['dry', 'even', 'warm'] as const) {
        const lines = gmLines(key, tone);
        expect(lines.length, `${key} ${tone}`).toBeGreaterThanOrEqual(4);
        all.push(...lines);
      }
    }
    for (const line of all) {
      const said = fill(line);
      expect(said, line).not.toMatch(/\{/);
      expect(said, line).not.toMatch(/\b(club|clubs|always|never)\b/i);
      expect(said, line).toMatch(/^[A-Z{]/);
      expect(said, line).toMatch(/[.?!]$/);
      expect(said.split(' ').length, line).toBeLessThanOrEqual(14);
    }
    // Every refusal of the engine has its words.
    for (const r of ['Not enough', 'Not for sale', 'No cap room', 'No roster room', 'He will not waive', 'Window closed', 'Not today', 'Nothing in it for us']) expect(GM_BITS).toHaveProperty([r]);
  });

  it('the same seed gives the same words', () => {
    const run = (): string => {
      const { state, offer } = handOffer(gm);
      let s = answerOfferTalk(state, offer.id, false);
      s = proposeTalk(s, refusedDeal(s)).state;
      s = movingTalk(s, offer.from);
      return JSON.stringify(s.talk);
    };
    expect(run()).toBe(run());
    // Another league seed: other GMs.
    const other = newLeague(leagueFile(), 'VAN', 4, opts);
    expect(gmOf(other, 'TOR').name === gmOf(st, 'TOR').name && gmOf(other, 'MTL').name === gmOf(st, 'MTL').name).toBe(false);
  });

  it('a saved and loaded league keeps cards, about, yes, reason, men', () => {
    const { state, offer } = handOffer(gm);
    let s = proposeTalk(state, refusedDeal(state)).state;
    s = movingTalk(s, offer.from);
    const t = s.clubs.find((c) => c.id !== s.userClub && c.id !== offer.from)!;
    s = askTalk(s, [...untouchable(s, t.id)].find((id) => t.players.some((p) => p.id === id))!).state;
    const back = loadFromJson(saveToJson(s));
    expect(back.talk!.messages).toEqual(s.talk!.messages);
    const kinds = back.talk!.messages.filter((m) => m.who.startsWith('gm:'));
    expect(kinds.some((m) => m.cards !== undefined && m.cards[0]!.offer === offer.id)).toBe(true);
    expect(kinds.some((m) => m.about !== undefined)).toBe(true);
    expect(kinds.some((m) => m.yes === false && m.reason === 'Not for sale')).toBe(true);
    expect(kinds.some((m) => m.men !== undefined)).toBe(true);
  });
});

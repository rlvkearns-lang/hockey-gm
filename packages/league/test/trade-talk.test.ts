/** The other GMs as people: their names, their calls with offers, their answers and what they say when asked, in Talk. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type ProspectsFile, type TradeOffer } from '../src/index';
import { GM_BITS, ME_BITS, gmLines, type GmKey, type GmTone } from '../src/gm-bits';
import { say, talkFromSaved, threadOf, unreadCount, type Message } from '../src/talk';
import { answer, bestOffers, blockOf, untouchable, whatItTakes, wontSell } from '../src/trade-ai';
import { assetText, cannotTrade, deadlineDay, tradeStamp } from '../src/trade';
import { tradeDay } from '../src/trade-day';
import { answerOfferTalk, askTalk, cardState, gmFrom, gmId, gmOf, gmPart, movingTalk, needPart, offerSaid, piecesApart, proposeTalk } from '../src/trade-talk';
import { slotsOk } from '../src/scout-note';
import { directionIn } from '../src/index';
import { TUNING } from '../src/tuning';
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
    const star = [...wontSell(gm, t.id)].find((id) => t.players.some((p) => p.id === id))!;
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
    expect(a!.men).toEqual(blockOf(gm, withMen.id).slice(0, TUNING.talk.gm.moving).map((e) => ({ id: e.id, name: withMen.players.find((p) => p.id === e.id)!.name, wants: e.wants })));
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

describe('asked about a man a rule bars', () => {
  const ask = (s: LeagueState, id: string): Message => {
    const r = askTalk(s, id);
    const t = s.clubs.find((c) => c.players.some((p) => p.id === id))!.id;
    return threadOf(r.state, gmId(t)).pop()!;
  };
  it('his clause, his ending contract, a man just got from the GM: the rule in his words; the window: its own; not for sale stays for a man kept', () => {
    // He will not waive.
    let waiver: string | undefined;
    for (const c of gm.clubs) if (c.id !== gm.userClub && waiver === undefined) for (const p of c.players) if (whatItTakes(gm, p.id) === 'He will not waive') { waiver = p.id; break; }
    expect(waiver).toBeDefined();
    const w = ask(gm, waiver!);
    expect(w).toMatchObject({ kind: 'packages', yes: false, reason: 'He will not waive' });
    expect(w.cards).toBeUndefined();
    const lines = (key: GmKey): string[] => (['dry', 'even', 'warm'] as const).flatMap((t) => gmLines(key, t));
    // Said plainly, with no "try something else" after it.
    expect(lines('retry').some((r) => w.text.includes(r))).toBe(false);

    // Cannot go straight back: a man his team got from the GM's this season.
    const t = gm.clubs.find((c) => c.id !== gm.userClub)!;
    const man = t.players.filter(plainMan).find((p) => !untouchable(gm, t.id).has(p.id))!;
    const back: LeagueState = { ...gm, trade: { ...gm.trade!, got: { ...gm.trade!.got, [man.id]: { from: gm.userClub, day: gm.day, season: gm.season } } } };
    expect(whatItTakes(back, man.id)).toBe('Cannot go straight back');
    expect(ask(back, man.id)).toMatchObject({ yes: false, reason: 'Cannot go straight back' });

    // His contract is ending (the summer).
    const summer = { ...gm, offseason: {} as LeagueState['offseason'], clubs: gm.clubs.map((c) => (c.id === t.id ? { ...c, players: c.players.map((p) => (p.id === man.id ? { ...p, expiring: true } : p)) } : c)) } as LeagueState;
    expect(whatItTakes(summer, man.id)).toBe('His contract is ending');
    const e = ask(summer, man.id);
    expect(e).toMatchObject({ yes: false, reason: 'His contract is ending' });
    expect(e.text).toMatch(/deal|contract/i);

    // The window shut: its own words and reason.
    const shut = { ...gm, day: deadlineDay(gm) + 1 };
    expect(ask(shut, man.id)).toMatchObject({ yes: false, reason: 'Window closed' });
    // A man his team keeps: not for sale, as before.
    const star = [...wontSell(gm, t.id)].find((id) => t.players.some((p) => p.id === id))!;
    expect(ask(gm, star)).toMatchObject({ yes: false, reason: 'Not for sale' });
  });

  it('a man his team would move but no package of the GM\'s works: No fit, in its own words; an untouchable is still not for sale', () => {
    // A GM with nothing to offer but his men: his picks belong to another team, his prospects to nobody.
    const other = gm.clubs.find((c) => c.id !== gm.userClub)!.id;
    const poor: LeagueState = {
      ...gm,
      trade: { ...gm.trade!, picks: gm.trade!.picks.map((k) => (k.owner === gm.userClub ? { ...k, owner: other } : k)) },
      prospects: gm.prospects!.map((p) => (p.club === gm.userClub ? { ...p, club: null } : p)),
    };
    let found: { id: string; team: string } | undefined;
    for (const c of poor.clubs) {
      if (c.id === poor.userClub || found !== undefined) continue;
      for (const e of blockOf(poor, c.id)) if (whatItTakes(poor, e.id) === 'No fit') { found = { id: e.id, team: c.id }; break; }
    }
    expect(found).toBeDefined();
    const r = askTalk(poor, found!.id);
    expect(r.packages).toBe('No fit');
    const m = threadOf(r.state, gmId(found!.team)).pop()!;
    expect(m).toMatchObject({ kind: 'packages', yes: false, reason: 'No fit' });
    const name = club(poor, found!.team).players.find((p) => p.id === found!.id)!.name;
    const bank = (['dry', 'even', 'warm'] as const).flatMap((t) => gmLines('No fit', t)).map((l) => l.replace('{last}', name.slice(name.indexOf(' ') + 1)));
    expect(bank.some((l) => m.text.startsWith(l))).toBe(true);
    // A man his team keeps is still not for sale.
    const t = club(poor, found!.team);
    const star = [...wontSell(poor, t.id)].find((id) => t.players.some((p) => p.id === id))!;
    expect(whatItTakes(poor, star)).toBe('Not for sale');
    expect(threadOf(askTalk(poor, star).state, gmId(t.id)).pop()).toMatchObject({ reason: 'Not for sale' });
  });

  it('a proposal a rule refuses is still not said', () => {
    let waiver: string | undefined, team = '';
    for (const c of gm.clubs) if (c.id !== gm.userClub && waiver === undefined) for (const p of c.players) if (whatItTakes(gm, p.id) === 'He will not waive') { waiver = p.id; team = c.id; break; }
    const pk = gm.trade!.picks.find((k) => k.owner === gm.userClub)!;
    const r = proposeTalk(gm, { from: gm.userClub, to: team, gives: [{ kind: 'pick', year: pk.year, round: pk.round, original: pk.original }], gets: [asP(waiver!)] });
    expect(r.answer).toMatchObject({ yes: false, reason: 'He will not waive' });
    expect(gmMsgs(r.state)).toEqual([]);
  });
});

describe('room for talk', () => {
  it("GM talk has its own room: 400 scout messages and 350 GM messages keep 400 and 300, the oldest of each going", () => {
    let s = gm;
    for (let i = 0; i < 400; i++) s = say(s, { who: 'scout1', from: 'them', kind: 'trip', text: `s${i}` });
    for (let i = 0; i < 350; i++) s = say(s, { who: gmId('TOR'), from: 'them', kind: 'answer', text: `g${i}` });
    const count = (x: LeagueState) => ({ gm: x.talk!.messages.filter((m) => m.who.startsWith('gm:')).length, rest: x.talk!.messages.filter((m) => !m.who.startsWith('gm:')).length });
    expect(count(s)).toEqual({ gm: TUNING.talk.gm.cap, rest: TUNING.talk.cap });
    expect(TUNING.talk.gm.cap).toBe(300);
    expect(s.talk!.messages.find((m) => m.who === 'scout1')!.text).toBe('s0');
    expect(s.talk!.messages.find((m) => m.who.startsWith('gm:'))!.text).toBe('g50');
    // One more scout letter drops the oldest scout letter, not a GM's line.
    const one = say(s, { who: 'scout1', from: 'them', kind: 'trip', text: 's400' });
    expect(count(one)).toEqual(count(s));
    expect(one.talk!.messages.find((m) => m.who === 'scout1')!.text).toBe('s1');
    // A save over both caps is cut the same way.
    const big = { ...s.talk!, messages: [...s.talk!.messages, ...s.talk!.messages.map((m) => ({ ...m, id: m.id + 10000 }))] };
    const cut = talkFromSaved(JSON.parse(JSON.stringify(big)));
    expect(cut.messages.filter((m) => m.who.startsWith('gm:')).length).toBe(300);
    expect(cut.messages.filter((m) => !m.who.startsWith('gm:')).length).toBe(400);
    expect(cut.messages[cut.messages.length - 1]!.id).toBe(big.messages[big.messages.length - 1]!.id);
  });

  it('who are you moving names at most four men', () => {
    const many = gm.clubs.find((c) => c.id !== gm.userClub && blockOf(gm, c.id).length > TUNING.talk.gm.moving)!;
    expect(many).toBeDefined();
    const m = threadOf(movingTalk(gm, many.id), gmId(many.id)).pop()!;
    expect(TUNING.talk.gm.moving).toBe(4);
    expect(m.men!.map((x) => x.id)).toEqual(blockOf(gm, many.id).slice(0, 4).map((e) => e.id));
  });
});

describe('what follows a no, and a few of many', () => {
  const pool = (key: GmKey): string[] => (['dry', 'even', 'warm'] as const).flatMap((t) => gmLines(key, t));
  const from = (text: string, key: GmKey, last = ''): boolean => pool(key).map((l) => l.replace('{last}', last)).some((l) => text.startsWith(l));

  it('ten on the block, four named: a line for a few; three on the block: the line for all of them', () => {
    const big = gm.clubs.find((c) => c.id !== gm.userClub && blockOf(gm, c.id).length >= 10)!;
    expect(big).toBeDefined();
    const all = blockOf(gm, big.id);
    // Ten exactly: the rest held out of the block by a fresh trade.
    const hold = (keep: number): LeagueState => ({ ...gm, trade: { ...gm.trade!, got: Object.fromEntries(all.slice(keep).map((e) => [e.id, { from: 'XXX', day: gm.day, season: gm.season }])) } });
    const ten = hold(10), three = hold(3);
    expect(blockOf(ten, big.id).length).toBe(10);
    expect(blockOf(three, big.id).length).toBe(3);
    for (let i = 0; i < 3; i++) {
      let a = ten, b = three;
      for (let k = 0; k < i; k++) { a = movingTalk(a, big.id); b = movingTalk(b, big.id); }
      const m10 = threadOf(movingTalk(a, big.id), gmId(big.id)).pop()!;
      expect(m10.men!.length).toBe(4);
      expect(from(m10.text, 'movingSome'), m10.text).toBe(true);
      expect(from(m10.text, 'moving'), m10.text).toBe(false);
      const m3 = threadOf(movingTalk(b, big.id), gmId(big.id)).pop()!;
      expect(m3.men!.length).toBe(3);
      expect(from(m3.text, 'moving'), m3.text).toBe(true);
    }
  });

  it('after not for sale he points elsewhere; another way to the same man only after not enough or no fit', () => {
    const another = /another way|keep at it/i;
    for (const key of ['elsewhere', 'retry'] as const) for (const l of pool(key)) expect(l, l).not.toMatch(another);
    expect(pool('retryMore').some((l) => another.test(l))).toBe(true);
    // Asked about each team's kept man, and offered a pick for him: whatever follows is from the elsewhere lines.
    let seenNo = 0, seenMore = 0;
    for (const t of gm.clubs) {
      if (t.id === gm.userClub) continue;
      const star = [...wontSell(gm, t.id)].find((id) => t.players.some((p) => p.id === id));
      if (star === undefined) continue;
      const last = t.players.find((p) => p.id === star)!.name;
      const lastName = last.slice(last.indexOf(' ') + 1);
      const asked = threadOf(askTalk(gm, star).state, gmId(t.id)).pop()!;
      const pk = gm.trade!.picks.find((k) => k.owner === gm.userClub)!;
      const prop = proposeTalk(gm, { from: gm.userClub, to: t.id, gives: [{ kind: 'pick', year: pk.year, round: pk.round, original: pk.original }], gets: [asP(star)] });
      const said = [asked, ...(prop.answer.yes === false && prop.answer.reason === 'Not for sale' ? [threadOf(prop.state, gmId(t.id)).pop()!] : [])];
      for (const m of said) {
        seenNo++;
        expect(m.text, m.text).not.toMatch(another);
        const head = pool('Not for sale').map((l) => l.replace('{last}', lastName)).find((l) => m.text.startsWith(l))!;
        expect(head, m.text).toBeDefined();
        const rest = m.text.slice(head.length).trim();
        if (rest !== '') expect(pool('elsewhere').includes(rest), m.text).toBe(true);
      }
    }
    expect(seenNo).toBeGreaterThan(30);
    // Refused for value: whatever follows is from the lines that may hint at another way.
    for (const t of gm.clubs.filter((c) => c.id !== gm.userClub)) {
      for (const m of t.players.filter(plainMan).slice(0, 4)) {
        const pk = gm.trade!.picks.filter((k) => k.owner === gm.userClub && k.round === 7)[0]!;
        const d: Deal = { from: gm.userClub, to: t.id, gives: [{ kind: 'pick', year: pk.year, round: pk.round, original: pk.original }], gets: [asP(m.id)] };
        const r = proposeTalk(gm, d);
        if (r.answer.yes || r.answer.reason !== 'Not enough' || r.answer.counter !== undefined) continue;
        const msg = threadOf(r.state, gmId(t.id)).pop()!;
        const head = pool('Not enough').find((l) => msg.text.startsWith(l))!;
        expect(head, msg.text).toBeDefined();
        const rest = msg.text.slice(head.length).trim();
        if (rest !== '') { expect(pool('retryMore').includes(rest), msg.text).toBe(true); seenMore++; }
      }
    }
    expect(seenMore).toBeGreaterThan(0);
  });

  it('"one of ours" is reachable for a dry GM with one of his men going, and never with two', () => {
    const dry = gm.clubs.find((c) => c.id !== gm.userClub && gmOf(gm, c.id).talk.tone === 'dry' && c.players.filter(plainMan).length >= 2)!;
    expect(dry).toBeDefined();
    const [a, b] = dry.players.filter(plainMan);
    const mine = club(gm, gm.userClub).players.filter(plainMan)[0]!;
    const said = (gives: Asset[]): string[] => Array.from({ length: 200 }, (_, i) => {
      const deal: Deal = { from: dry.id, to: gm.userClub, gives, gets: [asP(mine.id)] };
      return threadOf(offerSaid(gm, { id: i + 1, from: dry.id, deal, day: 0, until: 3 }), gmId(dry.id))[0]!.text;
    });
    expect(said([asP(a!.id)]).some((t) => /one of ours/.test(t))).toBe(true);
    expect(said([asP(a!.id), asP(b!.id)]).some((t) => /one of ours/.test(t))).toBe(false);
  });

  it('"getting younger" is never said by a contending or bubble team, and can be by a rebuilding one', () => {
    let young = 0, old = 0;
    for (const seed of [3, 4, 5]) {
      const s = seed === 3 ? gm : newLeague(leagueFile(), 'VAN', seed, opts);
      for (const c of s.clubs) {
        const d = directionIn(s, c.id);
        const part = needPart(s, c.id, 'needPicks');
        const can = (['dry', 'even', 'warm'] as const).flatMap((t) => gmLines('needPicks', t)).filter((l) => slotsOk(l, part.slots ?? {})).some((l) => /younger/.test(l));
        if (d === 'contending' || d === 'bubble') { old++; expect(can, `${c.id} ${d}`).toBe(false); }
        else { young++; expect(can, `${c.id} ${d}`).toBe(true); }
      }
    }
    expect(young).toBeGreaterThan(0);
    expect(old).toBeGreaterThan(0);
  });
});

describe('the words', () => {
  it('no bank line says club, always or never; every key and tone has four lines; no line leaves a slot unfilled', () => {
    const slots = { last: 'Kane', pick: 'a second', one: '', young: '', num: 'twelve' };
    const fill = (t: string): string => t.replace(/\{(\w+)\}/g, (_, k: string) => (slots as Record<string, string>)[k] ?? `{${k}}`);
    const all: string[] = [...ME_BITS.ask, ...ME_BITS.moving];
    for (const key of Object.keys(GM_BITS) as GmKey[]) {
      for (const tone of ['dry', 'even', 'warm'] as const) {
        const lines = gmLines(key, tone);
        // Four a key and tone that need nothing but the man's name (and a counter's pick): the gated lines ({one}, {young}) and a call's {pick} come on top.
        const plain = lines.filter((t) => [...t.matchAll(/\{(\w+)\}/g)].every((m) => m[1] === 'last' || (key === 'counterPick' && m[1] === 'pick')));
        expect(plain.length, `${key} ${tone}`).toBeGreaterThanOrEqual(4);
        all.push(...lines);
      }
    }
    for (const line of all) {
      const said = fill(line);
      expect(said, line).not.toMatch(/\{/);
      expect(said, line).not.toMatch(/\b(club|clubs|always|never)\b/i);
      expect(said, line).toMatch(/^[A-Z]/);
      expect(said, line).toMatch(/[.?!]$/);
      expect(said.split(' ').length, line).toBeLessThanOrEqual(14);
      // No line names how long he waits.
      expect(said, line).not.toMatch(/\b(a day|days|tomorrow|week|hours?|no rush|take your time)\b/i);
      // "One of ours" only when one man of his goes; "getting younger" only from a team rebuilding or retooling.
      if (/one of ours/i.test(line)) expect(line).toContain('{one}');
      if (/younger/i.test(line)) expect(line).toContain('{young}');
    }
    // Every no the engine gives a person has its words; the rules never said have none.
    for (const r of ['Not enough', 'Not for sale', 'No fit', 'He will not waive', 'Window closed', 'Not today', 'Nothing in it for us', 'His contract is ending', 'Cannot go straight back']) expect(GM_BITS).toHaveProperty([r]);
    expect(GM_BITS).not.toHaveProperty(['No cap room']);
    expect(GM_BITS).not.toHaveProperty(['No roster room']);
  });

  it('a no without a counter says nothing of being close; a yes or a done does not both thank and answer the thanks', () => {
    for (const tone of ['dry', 'even', 'warm'] as const) {
      for (const line of gmLines('Not enough', tone)) expect(line).not.toMatch(/close|bit more|little more|quite|almost|nearly|short of/i);
      for (const core of [...gmLines('yes', tone), ...gmLines('done', tone)]) {
        expect(/thank/i.test(core) && /pleasure/i.test(core), core).toBe(false);
        for (const after of gmLines('after', tone).map((t) => t.replace('{last}', 'Kane'))) {
          if (!piecesApart(core, after, ['Kane'])) continue;
          const both = `${core} ${after}`;
          expect(/thank/i.test(both) && /pleasure/i.test(both), both).toBe(false);
        }
      }
    }
    // "For one of ours" is not said of a deal where two of his men go.
    const two = gm.clubs.find((c) => c.id !== gm.userClub && c.players.filter(plainMan).length >= 2)!;
    const [a, b] = two.players.filter(plainMan);
    const mine = club(gm, gm.userClub).players.filter(plainMan)[0]!;
    for (let id = 1; id <= 60; id++) {
      const deal: Deal = { from: two.id, to: gm.userClub, gives: [asP(a!.id), asP(b!.id)], gets: [asP(mine.id)] };
      const said = offerSaid(gm, { id, from: two.id, deal, day: 0, until: 3 });
      expect(threadOf(said, gmId(two.id))[0]!.text).not.toMatch(/one of ours/i);
    }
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
    s = askTalk(s, [...wontSell(s, t.id)].find((id) => t.players.some((p) => p.id === id))!).state;
    const back = loadFromJson(saveToJson(s));
    expect(back.talk!.messages).toEqual(s.talk!.messages);
    const kinds = back.talk!.messages.filter((m) => m.who.startsWith('gm:'));
    expect(kinds.some((m) => m.cards !== undefined && m.cards[0]!.offer === offer.id)).toBe(true);
    expect(kinds.some((m) => m.about !== undefined)).toBe(true);
    expect(kinds.some((m) => m.yes === false && m.reason === 'Not for sale')).toBe(true);
    expect(kinds.some((m) => m.men !== undefined)).toBe(true);
  });
});

describe('each GM his own lines (task 4)', () => {
  const keys = Object.keys(GM_BITS) as GmKey[];
  const lists = (key: GmKey, tone: GmTone): (readonly string[])[] => {
    const b = GM_BITS[key] as { any: readonly string[] } & Partial<Record<GmTone, readonly string[]>>;
    return [b.any, ...(b[tone] !== undefined ? [b[tone]!] : [])];
  };
  const teams = (): string[] => st.clubs.map((c) => c.id).filter((id) => id !== st.userClub);

  it('two GMs share few lines of a bank', () => {
    const part = TUNING.talk.gm.part;
    for (const team of teams()) {
      const tone = gmOf(st, team).talk.tone;
      for (const key of keys) {
        const mine = gmPart(st, team, key);
        // His part of each list: `part` of it, never fewer than 2 (all of a list of two), drawn from the list.
        let n = 0;
        for (const list of lists(key, tone)) {
          const want = Math.min(list.length, Math.max(2, Math.round(part * list.length)));
          expect(mine.filter((l) => list.includes(l)).length, `${team} ${key}`).toBe(want);
          n += want;
        }
        expect(mine.length).toBe(n);
        for (const l of mine) expect(gmLines(key, tone)).toContain(l);
      }
    }
    // Two GMs of one tone: across the banks, the lines they share over the lines either says.
    let shared = 0, either = 0, same = 0, pairs = 0, sharedBig = 0, eitherBig = 0;
    const ids = teams();
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]!, b = ids[j]!;
      if (gmOf(st, a).talk.tone !== gmOf(st, b).talk.tone) continue;
      pairs++;
      let alike = 0;
      for (const key of keys) {
        const x = new Set(gmPart(st, a, key)), y = gmPart(st, b, key);
        const both = y.filter((l) => x.has(l)).length;
        shared += both; either += x.size + y.length - both;
        if (both === x.size && both === y.length) alike++;
        for (const list of lists(key, gmOf(st, a).talk.tone)) {
          if (list.length < 4) continue;
          const xa = [...x].filter((l) => list.includes(l)), ya = y.filter((l) => list.includes(l));
          const b2 = ya.filter((l) => xa.includes(l)).length;
          sharedBig += b2; eitherBig += xa.length + ya.length - b2;
        }
      }
      if (alike === keys.length) same++;
    }
    console.log(`GMs of one tone: ${pairs} pairs, ${(100 * shared / either).toFixed(1)}% of the lines either says are said by both; of the lists of four or more, ${(100 * sharedBig / eitherBig).toFixed(1)}%`);
    expect(pairs).toBeGreaterThan(20);
    // A list of two is all his (never fewer than 2), so the share over every list is high; over the lists of four or more lines it is under half.
    expect(shared / either).toBeLessThan(0.7);
    expect(sharedBig / eitherBig).toBeLessThan(0.45);
    expect(same).toBe(0);
  });

  it("a GM's part of a bank is the same after a save and load", () => {
    const back = loadFromJson(saveToJson(gm));
    for (const team of gm.clubs.map((c) => c.id).filter((id) => id !== gm.userClub)) for (const key of keys) expect(gmPart(back, team, key)).toEqual(gmPart(gm, team, key));
    // What he says on a call comes from his part: no line of a bank outside it (and in no part of his for another key) is ever said.
    const team = gm.clubs.find((c) => c.id !== gm.userClub && c.players.some(plainMan))!.id;
    const tone = gmOf(gm, team).talk.tone;
    const his = new Set(keys.flatMap((k) => gmPart(gm, team, k)));
    const outside = keys.flatMap((k) => gmLines(k, tone)).filter((l) => !his.has(l) && !/\{/.test(l) && ![...his].some((h) => h.includes(l)));
    const mine = club(gm, gm.userClub).players.filter(plainMan);
    const picks = gm.trade!.picks.filter((k) => k.owner === team);
    const texts: string[] = [];
    for (let i = 0; i < 80; i++) {
      const k = picks[i % picks.length]!;
      const deal: Deal = { from: team, to: gm.userClub, gives: [{ kind: 'pick', year: k.year, round: k.round, original: k.original }], gets: [asP(mine[i % mine.length]!.id)] };
      for (const s of [gm, back]) texts.push(threadOf(offerSaid(s, { id: 500 + i, from: team, deal, day: 0, until: 3 }), gmId(team))[0]!.text);
    }
    for (let i = 0; i < texts.length; i += 2) expect(texts[i + 1]).toBe(texts[i]);
    for (const t of texts) for (const l of outside) expect(t, l).not.toContain(l);
  });

  it('"Not today" no longer says "We did this one already today."', () => {
    for (const tone of ['dry', 'even', 'warm'] as const) {
      expect(gmLines('Not today', tone)).not.toContain('We did this one already today.');
      expect(gmLines('Not today', tone)).toContain("You've got my answer on that one.");
    }
  });
});

describe('a GM stands by his own offer in the thread', () => {
  it('his offer sent back reads as Accept: the offer message accepted, one yes answer, no proposal card', () => {
    const { state, offer } = handOffer(gm);
    const mine: Deal = { from: gm.userClub, to: offer.from, gives: offer.deal.gets, gets: offer.deal.gives };
    const r = proposeTalk(state, mine);
    expect(r.answer).toEqual({ yes: true });
    const accepted = answerOfferTalk(state, offer.id, true);
    expect(r.state.talk).toEqual(accepted.talk);
    expect(r.state.trade).toEqual(accepted.trade);
    const thread = threadOf(r.state, gmId(offer.from));
    expect(thread.find((m) => m.kind === 'offer')!.picked).toBe('accept');
    expect(thread.filter((m) => m.kind === 'answer' && m.yes === true)).toHaveLength(1);
    expect(thread.some((m) => m.kind === 'proposal')).toBe(false);
  });
});

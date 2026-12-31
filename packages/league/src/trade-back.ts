/**
 * Something said back to another GM's offer besides yes or no: ask for more, ask for a piece of his, keep one of yours out of it, ask why, say who is not available, or ask for time. He answers in his own
 * words from what his team would really do (`answer`, `offerFor`): a changed offer takes the old one's place, on its own card. Each thing is said once about an offer; after a few he has said his piece.
 */
import { gmFrom, cardOf, compose, gmId, keyOf, lastOf, myLine, nameOf, needOf, needPart, pickSaid, type Gm, type Part } from './trade-talk';
import { ME_BITS } from './gm-bits';
import { say, type Message } from './talk';
import { assetText, cannotTrade, tradeStamp } from './trade';
import { answer, assetKey, dealKey, heldFor, offerFor, ownAssets, val, wontSell } from './trade-ai';
import { offersNow } from './trade-gm';
import { directionIn, fills } from './trade-value';
import { TUNING } from './tuning';
import type { Asset, Deal, LeagueState, TradeOffer } from './types';

/** Things said back about one offer before he has said all he will say. */
const MOST = 4;
export type BackRow = { key: string; text: string; /** He goes on to choose one of `pieces`. */ pick?: true };

/** His open offer the talk is about: the newest. */
export const openOffer = (st: LeagueState, team: string): TradeOffer | undefined => offersNow(st).filter((o) => o.from === team).at(-1);
const same = (a: Asset, b: Asset): boolean => assetKey(a) === assetKey(b);
/** A piece as it is named in talk: a man by his last name, a pick in words. */
const called = (st: LeagueState, a: Asset, speaker: string): string => (a.kind === 'pick' ? pickSaid(st, a, speaker) : lastOf(nameOf(st, a) ?? ''));
/** His pick, said by the GM: "your second", "a third". */
const asked = (st: LeagueState, a: Asset, team: string): string => (a.kind === 'pick' ? pickSaid(st, a, st.userClub).replace(/^a /, a.original === team ? 'your ' : 'a ') : lastOf(nameOf(st, a) ?? ''));
const mainMan = (deal: Deal): Extract<Asset, { kind: 'player' }> | undefined => deal.gets.find((a): a is Extract<Asset, { kind: 'player' }> => a.kind === 'player');
const yes = (st: LeagueState, team: string, deal: Deal): boolean => answer(st, team, deal, { counter: false }).yes;

/** What of his the GM can ask to have put in: his next picks, his prospects and his men, those worth most first, a handful of each. */
export function piecesOf(st: LeagueState, team: string): { key: string; text: string; kind: Asset['kind']; id?: string }[] {
  const o = openOffer(st, team);
  if (o === undefined) return [];
  const in_ = new Set([...o.deal.gives, ...o.deal.gets].map(assetKey));
  const all = ownAssets(st, team).filter((a) => !in_.has(assetKey(a)) && (a.kind === 'pick' || !heldFor(st, a.id))).map((a) => ({ a, v: val(st, st.userClub, a) })).filter((x) => x.v > 0).sort((x, y) => y.v - x.v || (assetKey(x.a) < assetKey(y.a) ? -1 : 1));
  const some = (kind: Asset['kind'], n: number) => all.filter((x) => x.a.kind === kind).slice(0, n).map(({ a }) => ({ key: `ask:${assetKey(a)}`, text: assetText(st, a), kind, ...(a.kind === 'pick' ? {} : { id: a.id }) }));
  return [...some('player', 10), ...some('prospect', 5), ...some('pick', 6)];
}

/** What can be said back to his open offer now. */
export function backRows(st: LeagueState, team: string): BackRow[] {
  const o = openOffer(st, team);
  if (o === undefined || st.talk === undefined || o.pick !== undefined || (o.said?.length ?? 0) >= MOST) return [];
  const did = (k: string): boolean => o.said?.includes(k) === true, man = mainMan(o.deal), last = man === undefined ? undefined : lastOf(nameOf(st, man) ?? ''), who = gmId(team), slots: Record<string, string> = last === undefined ? {} : { last };
  const rows: (BackRow | false)[] = [
    !did('more') && { key: 'more', text: myLine(st, who, ME_BITS.more, {}) },
    !did('ask') && { key: 'ask', text: 'I’d want something else in it.', pick: true },
    ...(did('out') || o.deal.gets.length < 2 ? [] : o.deal.gets.slice(0, 3).map((a) => ({ key: `out:${assetKey(a)}`, text: `I’d do it without ${a.kind === 'pick' ? called(st, a, st.userClub).replace(/^our/, 'my') : called(st, a, st.userClub)}.` }))),
    last !== undefined && !did('why') && { key: 'why', text: myLine(st, who, ME_BITS.why, slots) },
    last !== undefined && !did('other') && { key: 'other', text: myLine(st, who, ME_BITS.other, slots) },
    !did('wait') && { key: 'wait', text: myLine(st, who, ME_BITS.wait, {}) },
  ];
  return rows.filter((x): x is BackRow => x !== false);
}

/** The old offer's message reads as changed, and the choices under it are gone. */
function closeCard(st: LeagueState, id: number): LeagueState {
  const t = st.talk!, at = t.messages.findIndex((m) => m.kind === 'offer' && m.cards?.[0]?.offer === id);
  if (at < 0) return st;
  const messages: Message[] = t.messages.slice();
  messages[at] = { ...messages[at]!, picked: 'changed', read: true };
  return { ...st, talk: { ...t, messages } };
}

/** His changed offer in the old one's place, said with its card. */
function changed(st: LeagueState, gm: Gm, o: TradeOffer, deal: Deal, parts: Part[]): LeagueState {
  const trade = st.trade!, next: TradeOffer = { ...o, id: trade.next, deal };
  const out = closeCard({ ...st, trade: { ...trade, next: trade.next + 1, offers: [...trade.offers.filter((x) => x.id !== o.id), next] } }, o.id);
  return say(out, { who: gm.id, from: 'them', kind: 'offer', text: compose(out, gm, keyOf(out, `back|${next.id}`), parts, dealKey(deal)), cards: [cardOf(out, deal, next.id)],
    choices: [{ key: 'accept', label: 'Accept' }, { key: 'decline', label: 'Decline' }, { key: 'work', label: 'Work on it' }] });
}
const tells = (st: LeagueState, gm: Gm, parts: Part[]): LeagueState => say(st, { who: gm.id, from: 'them', kind: 'answer', text: compose(st, gm, keyOf(st, 'back'), parts) });

/** What he would add if pushed: the pieces he would still say yes with, and of those not his best nor his least. */
function sweetened(st: LeagueState, team: string, deal: Deal): Deal | null {
  if (deal.gives.length >= TUNING.trade.deal.pieces) return null;
  const have = new Set([...deal.gives, ...deal.gets].map(assetKey)), keep = wontSell(st, team);
  const able = ownAssets(st, team).filter((a) => !have.has(assetKey(a)) && a.kind !== 'player' && (a.kind === 'pick' || (!keep.has(a.id) && !heldFor(st, a.id))))
    .map((a) => ({ a, v: val(st, st.userClub, a), next: { ...deal, gives: [...deal.gives, a] } })).filter((x) => x.v > 0).sort((x, y) => y.v - x.v || (assetKey(x.a) < assetKey(y.a) ? -1 : 1)).filter((x) => yes(st, team, x.next));
  return able.length === 0 ? null : able[Math.floor(able.length / 3)]!.next;
}

/** The GM says one of `backRows` (or `ask:<piece>`), and he answers. Throws a few plain words when it cannot be said. */
export function sayBack(st: LeagueState, who: string, key: string): LeagueState {
  const gm = gmFrom(st, who);
  if (gm === null) throw new Error('Nothing to say');
  const o = openOffer(st, gm.team), kind = key.split(':')[0]!, row = backRows(st, gm.team).find((r) => r.key === key || (kind === 'ask' && r.key === 'ask'));
  if (o === undefined || row === undefined || key === 'ask') throw new Error('Nothing to say');
  const deal = o.deal, man = mainMan(deal), last = man === undefined ? undefined : lastOf(nameOf(st, man) ?? '');
  const piece = kind === 'ask' ? ownAssets(st, gm.team).find((a) => `ask:${assetKey(a)}` === key) : undefined;
  if (kind === 'ask' && piece === undefined) throw new Error('Not his');
  const now: TradeOffer = { ...o, said: [...(o.said ?? []), kind] };
  const text = piece !== undefined ? `Put ${asked(st, piece, gm.team)} in it and we can talk.` : row.text;
  const out = say({ ...st, trade: { ...st.trade!, offers: st.trade!.offers.map((x) => (x.id === o.id ? now : x)) } }, { who, from: 'me', kind: 'ask', text });
  const must = (k: Part['key'], slots?: Record<string, string>): Part => ({ key: k, must: true, ...(slots === undefined ? {} : { slots }) });
  switch (kind) {
    case 'more': {
      const next = sweetened(out, gm.team, deal);
      return next === null ? tells(out, gm, [must('firm')]) : changed(out, gm, now, next, [must('better')]);
    }
    case 'ask': {
      const a = piece!;
      if (a.kind !== 'pick' && wontSell(out, gm.team).has(a.id)) return tells(out, gm, [must('Not for sale', { last: lastOf(nameOf(out, a) ?? '') })]);
      const more: Deal = { ...deal, gives: [...deal.gives, a] };
      const said = answer(out, gm.team, more);
      if (said.yes) return changed(out, gm, now, more, [must('addYes')]);
      // In place of something he already offered.
      for (const g of deal.gives.slice().reverse()) {
        const swap: Deal = { ...deal, gives: [...deal.gives.filter((x) => !same(x, g)), a] };
        if (yes(out, gm.team, swap)) return changed(out, gm, now, swap, [must('dropYes')]);
      }
      if (said.counter !== undefined) {
        const c = said.counter, both: Deal = { ...more, gets: [...more.gets, c] };
        if (cannotTrade(out, both) === null) return changed(out, gm, now, both, [must(c.kind === 'pick' ? 'counterPick' : 'counterMan', c.kind === 'pick' ? { pick: pickSaid(out, c, gm.team) } : { last: lastOf(nameOf(out, c) ?? '') })]);
      }
      return tells(out, gm, [must('addNo')]);
    }
    case 'out': {
      const off = deal.gets.find((a) => `out:${assetKey(a)}` === key)!, less: Deal = { ...deal, gets: deal.gets.filter((a) => !same(a, off)) };
      if (yes(out, gm.team, less)) return changed(out, gm, now, less, [must('dropYes')]);
      for (const g of deal.gives.slice().reverse()) {
        const both: Deal = { ...less, gives: less.gives.filter((x) => !same(x, g)) };
        if (both.gives.length > 0 && yes(out, gm.team, both)) return changed(out, gm, now, both, [must('dropYes')]);
      }
      return tells(out, gm, [must('dropNo')]);
    }
    case 'why': {
      const d = directionIn(out, gm.team), p = out.clubs.find((c) => c.id === out.userClub)!.players.find((x) => x.id === man!.id)!, need = needOf(out, gm.team);
      const reason = must(d === 'contending' || d === 'bubble' ? 'whyWin' : 'whyBuild', { last: last! });
      return tells(out, gm, fills(out, gm.team, p) && need !== null && need !== 'needPicks' ? [reason, needPart(out, gm.team, need)] : [reason]);
    }
    case 'other': {
      const mine = out.clubs.find((c) => c.id === out.userClub)!, had = new Set(deal.gets.map(assetKey));
      const men = mine.players.filter((p) => !had.has(`p:${p.id}`) && p.id !== man!.id && fills(out, gm.team, p) && !heldFor(out, p.id)).sort((a, b) => Math.abs(a.overall - (mine.players.find((x) => x.id === man!.id)?.overall ?? 0)) - Math.abs(b.overall - (mine.players.find((x) => x.id === man!.id)?.overall ?? 0)) || (a.id < b.id ? -1 : 1));
      for (const p of men.slice(0, 6)) {
        const made = offerFor(out, out.userClub, gm.team, p.id, false);
        if (made === null) continue;
        // `offerFor` reads from the GM's side; his offers read from his own.
        const turned: Deal = { from: gm.team, to: out.userClub, gives: made.deal.gets, gets: made.deal.gives };
        return changed(out, gm, now, turned, [must('otherMan', { last: lastOf(p.name) })]);
      }
      return tells({ ...out, trade: { ...out.trade!, offers: out.trade!.offers.filter((x) => x.id !== o.id) } }, gm, [must('otherNone')]);
    }
    case 'wait': {
      const longer = Math.max(now.until, Math.min(now.until + 2, tradeStamp(out) + TUNING.trade.ai.offerDays));
      return tells({ ...out, trade: { ...out.trade!, offers: out.trade!.offers.map((x) => (x.id === o.id ? { ...now, until: longer } : x)) } }, gm, [must('waitYes')]);
    }
  }
  throw new Error('Nothing to say');
}

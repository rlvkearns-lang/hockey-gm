/**
 * The GM's trade commands: propose a deal (a computer team answers at once; yes carries it out), answer an offer from a team, keep a trade block, and turn trades on for a save made
 * without them. Every command returns a new state; none edits the one it is given.
 */
import { answer, dealKey } from './trade-ai';
import { makeTrade, tradeStamp } from './trade';
import { pickGone } from './draft-floor';
import { recap } from './market-gm';
import { startPicks } from './picks';
import { draftYear } from './draft';
import { handInLists } from './trade-list';
import type { Answer, Deal, LeagueState, PicksFile, TradeOffer, TradeState } from './types';

/** A refusal for value is remembered for the rest of the day: the same deal is `Not today` until the day changes. */
const REMEMBERED = new Set(['Not enough', 'Nothing in it for us']);

/** The open offer from `deal.to` that is this very deal (the same `dealKey`, whichever way round it is put), if there is one: a team stands by what it offered. */
export function ownOffer(st: LeagueState, deal: Deal): TradeOffer | undefined {
  const k = dealKey(deal);
  return offersNow(st).find((o) => o.from === deal.to && dealKey(o.deal) === k);
}

/**
 * The GM's deal (`deal.from` must be his team): the other team answers; on yes the trade is made at once, on a refusal for value the deal's key is kept in `trade.refused` for today.
 * A deal that is one of that team's open offers is a yes, the same as pressing Accept on it (`answerOffer`, which throws what it throws): no value check and no `refused` memory come first.
 */
export function proposeTrade(st: LeagueState, deal: Deal): { state: LeagueState; answer: Answer } {
  if (deal.from !== st.userClub) throw new Error('Not your team');
  if (st.trade === undefined) throw new Error('Trades are off');
  const own = ownOffer(st, deal);
  if (own !== undefined) return { state: answerOffer(st, own.id, true), answer: { yes: true } };
  const stamp = tradeStamp(st);
  const r = st.trade.refused;
  if (r.day === stamp && r.keys.includes(dealKey(deal))) return { state: st, answer: { yes: false, reason: 'Not today' } };
  const a = answer(st, deal.to, deal);
  if (a.yes) return { state: makeTrade(st, deal), answer: a };
  if (!REMEMBERED.has(a.reason)) return { state: st, answer: a };
  const keys = r.day === stamp ? [...r.keys, dealKey(deal)] : [dealKey(deal)];
  return { state: { ...st, trade: { ...st.trade, refused: { day: stamp, keys } } }, answer: a };
}

/** The offers still open: those not past their `until` by the trade stamp (offers are only dropped by `tradeDay`, which does not run on every summer day). Offers that are no longer legal are still listed; accepting one says why not. */
export function offersNow(st: LeagueState): TradeOffer[] {
  if (st.trade === undefined) return [];
  const stamp = tradeStamp(st);
  return st.trade.offers.filter((o) => o.until >= stamp && !pickGone(st, o));
}

/** Accepts (the trade is made; throws the `cannotTrade` text when it is no longer legal) or declines an offer to the GM; the offer leaves the list (nothing is dropped when the trade is refused: what is illegal today can be fine tomorrow). Throws `No such offer` for one that is not there or is past its `until`. */
export function answerOffer(st: LeagueState, offerId: number, accept: boolean): LeagueState {
  const trade = st.trade;
  const offer = trade?.offers.find((o) => o.id === offerId);
  if (trade === undefined || offer === undefined || offer.until < tradeStamp(st) || pickGone(st, offer)) throw new Error('No such offer');
  const done = accept ? makeTrade(st, offer.deal) : st;
  const t = done.trade!;
  return { ...done, trade: { ...t, offers: t.offers.filter((o) => o.id !== offerId) } };
}

/** Puts one of the GM's men on his trade block or takes him off. */
export function setBlock(st: LeagueState, playerId: string, on: boolean): LeagueState {
  const trade = st.trade;
  if (trade === undefined) throw new Error('Trades are off');
  const mine = st.clubs.find((c) => c.id === st.userClub)!;
  if (on && !mine.players.some((p) => p.id === playerId)) throw new Error('Not your player');
  const has = trade.block.includes(playerId);
  if (on === has) return st;
  return { ...st, trade: { ...trade, block: on ? [...trade.block, playerId] : trade.block.filter((id) => id !== playerId) } };
}

/**
 * Turns trades on for a league made without them (it needs the market): owned picks for the drafts ahead of the save's date (in a summer whose draft is open or done, the drafted year
 * is left out), empty lists, and every team's stored cap made the way the rules count it. A league that has trades is returned as it is.
 */
export function enableTrades(st: LeagueState, file?: PicksFile): LeagueState {
  if (st.trade !== undefined) return st;
  if (st.market === undefined) throw new Error('trades need the market');
  const year = draftYear(st);
  const drafted = st.offseason !== null && st.draft !== undefined && st.draft !== null;
  const picks = startPicks(st, file).filter((p) => !drafted || p.year > year);
  const trade: TradeState = { picks, offers: [], block: [], done: [], refused: { day: -1, keys: [] }, got: {}, next: 1 };
  let out: LeagueState = { ...st, trade };
  for (const c of st.clubs) out = recap(out, c.id);
  return handInLists(out);
}

/**
 * The draft floor (leagues made with `trades`): what the teams do about the pick on the clock before it is made. `floorStep` is asked once a pick (`DraftState.floor` keeps the last one
 * asked). A team further back that sees its man still there trades up for the pick; the team on the clock buys a player with it; a team calls the GM about his pick, or the team on the clock
 * calls him to move back. Prices: whoever gives up the pick answers with `answer`, as it would to the GM; a team that moves up pays a little over for its man (`TUNING.draftFloor.over`). Draws come
 * from `trade:draft:<year>:<overall>`, so a draft made a pick at a time ends as one run at once. States are replaced, never edited.
 */
import { streamOf } from './growth';
import { TUNING } from './tuning';
import { cannotTrade, makeTrade, tradeStamp } from './trade';
import { answer, assetKey, dealKey, heldFor, ownAssets, plain, untouchable, val, worthIt } from './trade-ai';
import { fills } from './trade-value';
import { offerSaid } from './trade-talk';
import type { Asset, Deal, DraftPick, LeagueState, TradeOffer } from './types';

const F = TUNING.draftFloor;

/** The draft table as the floor reads it. */
export type Table = {
  readonly picks: DraftPick[];
  readonly at: number;
  /** The best man left for a team and what it makes of him, `without` some men. */
  best(club: string, without?: ReadonlySet<string>): { id: string; score: number } | null;
  /** The first `n` men left by the public's list. */
  firstNames(n: number): Set<string>;
};

const by = (list: readonly number[], round: number): number => list[Math.min(round, list.length) - 1]!;
const assetOf = (year: number, pk: DraftPick): Extract<Asset, { kind: 'pick' }> => ({ kind: 'pick', year, round: pk.round, original: pk.from ?? pk.club });

/** What a team gains by picking now over waiting for its own pick `n` later: its man now against the best it would have left once the public's first `n` names are gone. */
function gain(t: Table, club: string, n: number): { id: string; by: number } | null {
  const now = t.best(club);
  if (now === null) return null;
  return { id: now.id, by: now.score - (t.best(club, t.firstNames(n))?.score ?? 0) };
}

type Suitor = { club: string; pick: DraftPick; by: number };

/** The teams further back that would move up to the pick on the clock, the keenest first; none that wants the man the holder is about to take (it would not get out of his way). */
function suitors(st: LeagueState, t: Table, want: number): Suitor[] {
  const pk = t.picks[t.at]!;
  const his = pk.club === st.userClub ? null : t.best(pk.club)?.id ?? null;
  const seen = new Set<string>([pk.club, st.userClub]);
  const out: Suitor[] = [];
  for (let i = t.at + 1; i < t.picks.length && i <= t.at + by(F.reach, pk.round); i++) {
    const k = t.picks[i]!;
    if (seen.has(k.club)) continue;
    seen.add(k.club);
    const g = gain(t, k.club, i - t.at);
    if (g !== null && g.by >= want && g.id !== his) out.push({ club: k.club, pick: k, by: g.by });
  }
  return out.sort((a, b) => b.by - a.by || a.pick.overall - b.pick.overall);
}

/** The cheapest way for `from` to get the pick `target` from `to` with its own pick `lead` and up to two more of its picks, never more than `over` above what the pick is worth; null when `to` takes none of them. */
function price(st: LeagueState, from: string, to: string, lead: Asset, target: Asset): Deal | null {
  const most = plain(st, target) * (1 + F.over);
  const left = most - plain(st, lead);
  const more = ownAssets(st, from).filter((a) => a.kind === 'pick' && assetKey(a) !== assetKey(lead) && plain(st, a) <= left)
    .sort((a, b) => plain(st, a) - plain(st, b) || (assetKey(a) < assetKey(b) ? -1 : 1));
  const sets: { add: Asset[]; cost: number }[] = [{ add: [], cost: 0 }];
  for (const [i, a] of more.entries()) {
    sets.push({ add: [a], cost: plain(st, a) });
    for (const b of more.slice(i + 1)) if (plain(st, a) + plain(st, b) <= left) sets.push({ add: [a, b], cost: plain(st, a) + plain(st, b) });
  }
  // One pick on top is what is put forward before two that cost much the same, and this draft's or the next one's before a later one.
  const near = (x: { add: Asset[]; cost: number }): number => x.cost * (1 + 0.1 * x.add.length + (x.add.some((a) => a.kind === 'pick' && a.year > (target as { year: number }).year + 1) ? F.far : 0));
  sets.sort((x, y) => near(x) - near(y) || x.add.length - y.add.length);
  const need = val(st, to, target);
  for (const s of sets) {
    if (val(st, to, lead) + s.add.reduce((n, a) => n + val(st, to, a), 0) < need) continue;
    const deal: Deal = { from, to, gives: [lead, ...s.add], gets: [target] };
    if (cannotTrade(st, deal) === null && answer(st, to, deal, { counter: false }).yes) return deal;
  }
  return null;
}

/** The team on the clock buys a man with the pick: of the men it has room for in its lines, the one it gains most by whose team takes the pick for him. */
function buy(st: LeagueState, club: string, pick: Asset, round: number): Deal | null {
  const cost = val(st, club, pick);
  const men: { deal: Deal; net: number }[] = [];
  for (const c of st.clubs) {
    if (c.id === club || c.id === st.userClub) continue;
    const hold = untouchable(st, c.id), worth = val(st, c.id, pick);
    for (const p of c.players) {
      if (p.contract === null || p.expiring === true || hold.has(p.id) || (round === 1 && Math.round(p.overall) < F.firstFor)) continue;
      const a: Asset = { kind: 'player', id: p.id };
      const net = val(st, club, a) - cost;
      if (net <= 0 || val(st, c.id, a) > worth || heldFor(st, p.id) || !fills(st, club, p)) continue;
      men.push({ deal: { from: club, to: c.id, gives: [pick], gets: [a] }, net });
    }
  }
  men.sort((a, b) => b.net - a.net || (dealKey(a.deal) < dealKey(b.deal) ? -1 : 1));
  for (const { deal } of men.slice(0, F.men)) {
    if (cannotTrade(st, deal) === null && answer(st, club, deal, { counter: false }).yes && answer(st, deal.to, deal, { counter: false }).yes) return deal;
  }
  return null;
}

/** The most `from` would give the GM to come up from its pick `lead` to `target`: that pick and up to two more of its picks, a deal it says yes to; null when that comes well short of what the pick is worth to him. */
function comeUp(st: LeagueState, from: string, lead: Asset, target: Asset): Deal | null {
  const gm = st.userClub, need = val(st, gm, target) * (1 - F.short), base = val(st, gm, lead);
  const more = ownAssets(st, from).filter((a) => a.kind === 'pick' && assetKey(a) !== assetKey(lead)).map((a) => ({ a, v: val(st, gm, a) }));
  const sets: { add: Asset[]; v: number }[] = base >= need ? [{ add: [], v: base }] : [];
  for (const [i, x] of more.entries()) {
    if (base + x.v >= need) sets.push({ add: [x.a], v: base + x.v });
    for (const y of more.slice(i + 1)) if (base + x.v + y.v >= need) sets.push({ add: [x.a, y.a], v: base + x.v + y.v });
  }
  sets.sort((x, y) => y.v - x.v || x.add.length - y.add.length);
  for (const { add } of sets) {
    const gives = [lead, ...add];
    if (!worthIt(st, from, gives, [target])) continue;
    const deal: Deal = { from: gm, to: from, gives: [target], gets: gives };
    if (answer(st, from, deal, { counter: false }).yes) return deal;
  }
  return null;
}

/**
 * What the GM can get now for a pick of his not yet made, best first: the teams further back that would come up for it (each with its next pick and what it takes on top), and the best man a team
 * would give for it. Every deal has the GM as `from`; the other team says yes to each. None when the pick is not his or was made.
 */
export function offersForPick(st: LeagueState, pick: Extract<Asset, { kind: 'pick' }>, n = 5): Deal[] {
  const d = st.draft, gm = st.userClub;
  if (st.trade === undefined || d === undefined || d === null || d.done || d.year !== pick.year) return [];
  const i = d.picks.findIndex((k) => k.round === pick.round && (k.from ?? k.club) === pick.original);
  if (i < d.at || d.picks[i]!.club !== gm) return [];
  const seen = new Set<string>([gm]), out: Deal[] = [];
  for (const k of d.picks.slice(i + 1, i + 1 + by(F.reach, pick.round))) {
    if (seen.has(k.club)) continue;
    seen.add(k.club);
    const up = comeUp(st, k.club, assetOf(d.year, k), pick);
    if (up !== null) out.push(up);
  }
  const worth = (deal: Deal): number => deal.gets.reduce((s, a) => s + val(st, gm, a), 0);
  const best = out.sort((a, b) => worth(b) - worth(a) || (dealKey(a) < dealKey(b) ? -1 : 1));
  const man = buy(st, gm, pick, pick.round);
  return man === null ? best.slice(0, n) : [...best.slice(0, n - 1), man];
}

/** A trade made on the floor, marked as one. */
function make(st: LeagueState, deal: Deal): LeagueState {
  const made = makeTrade(st, deal);
  const done = made.trade!.done;
  return { ...made, trade: { ...made.trade!, done: [...done.slice(0, -1), { ...done[done.length - 1]!, kind: 'draft' as const }] } };
}

/** A team's call to the GM about the pick on the clock: an offer that is gone when the pick is made. */
function call(st: LeagueState, deal: Deal, overall: number): LeagueState {
  const trade = st.trade!, stamp = tradeStamp(st);
  if (trade.offers.some((o) => dealKey(o.deal) === dealKey(deal))) return st;
  const offer: TradeOffer = { id: trade.next, from: deal.from, deal, day: stamp, until: stamp, pick: overall };
  const out = { ...st, trade: { ...trade, offers: [...trade.offers, offer], next: trade.next + 1 } };
  return out.talk === undefined ? out : offerSaid(out, offer);
}

/** Whether an offer made about a pick is too late: the pick has been made. */
export function pickGone(st: LeagueState, offer: TradeOffer): boolean {
  const d = st.draft;
  return offer.pick !== undefined && (d === undefined || d === null || d.done || (d.picks[d.at]?.overall ?? Infinity) > offer.pick);
}

/** What happens about the pick on the clock (see the file comment). `staff`: the staff make the GM's picks, so nobody calls him. */
export function floorStep(st: LeagueState, t: Table, staff: boolean): LeagueState {
  const d = st.draft!, pk = t.picks[t.at]!, gm = st.userClub, trade = st.trade!;
  const r = streamOf(st.seed, 'trade', `trade:draft:${d.year}:${pk.overall}`);
  const [up, man, back, second] = [r(), r(), r(), r()];
  const here = assetOf(d.year, pk);
  let out = trade.offers.some((o) => pickGone(st, o)) ? { ...st, trade: { ...trade, offers: trade.offers.filter((o) => !pickGone(st, o)) } } : st;

  if (pk.club === gm) {
    if (staff || up >= by(F.call, pk.round)) return out;
    let calls = second < F.second ? 2 : 1;
    // A phone call costs nothing: they ring for half of what it takes to make a trade among themselves.
    for (const s of suitors(out, t, by(F.want, pk.round) / 2)) {
      const deal = price(out, s.club, gm, assetOf(d.year, s.pick), here);
      if (deal === null) continue;
      out = call(out, deal, pk.overall);
      if (--calls === 0) break;
    }
    return out;
  }

  if (!staff && back < by(F.back, pk.round)) {
    const i = t.picks.findIndex((k, n) => n > t.at && n <= t.at + by(F.reach, pk.round) && k.club === gm);
    const g = i < 0 ? null : gain(t, pk.club, i - t.at);
    if (g !== null && g.by < by(F.want, pk.round)) {
      const mine = price(out, gm, pk.club, assetOf(d.year, t.picks[i]!), here);
      if (mine !== null) return call(out, { from: pk.club, to: gm, gives: mine.gets, gets: mine.gives }, pk.overall);
    }
  }
  if (man < by(F.man, pk.round)) {
    const deal = buy(out, pk.club, here, pk.round);
    if (deal !== null) return make(out, deal);
  }
  if (up < by(F.up, pk.round) * (pk.overall <= F.top[0]! ? F.top[1]! : 1)) {
    for (const s of suitors(out, t, by(F.want, pk.round)).slice(0, 4)) {
      const deal = price(out, s.club, pk.club, assetOf(d.year, s.pick), here);
      if (deal !== null) return make(out, deal);
    }
  }
  return out;
}

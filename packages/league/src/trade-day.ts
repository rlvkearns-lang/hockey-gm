/**
 * Computer teams' own trades and their offers to the GM (leagues made with `trades`). `tradeDay` is the one step a day: it lets offers that ran out or stopped being legal lapse, then makes the
 * day's attempts. An attempt is a rental (a team out of the race sells a man on an ending contract to a team in it), a hockey trade (two teams' needs fit; the lower side adds a pick) or a cap
 * trade (a team at its limit sends the man it values least, with a pick, to the team with the most room). Every attempt goes through `answer` and the rules of `cannotTrade`; when one of the
 * two teams is the GM's and nobody asked for a staff, the deal becomes an offer to him instead. Draws come from the stream `trade:day:<season>:<day>` (a summer step adds its name), and
 * `tradeDay` runs once for each (season, day, step): the key is kept in `trade.ran`. States are replaced, never edited.
 */
import { groupOf } from './value';
import { streamOf } from './growth';
import { capNext, upperFor } from './market';
import { places } from './standings';
import { pushNews } from './season';
import { TUNING } from './tuning';
import { cannotTrade, deadlineDay, listOf, makeTrade, moved, tradeOpen, tradeStamp, tradeStep } from './trade';
import { answer, assetKey, atLimit, coreOf, dealKey, heldFor, offerFor, offerForAll, ownAssets, plain, untouchable, val } from './trade-ai';
import { directionIn, fills, needsOf, playerValue } from './trade-value';
import { offerSaid } from './trade-talk';
import type { Asset, ClubState, Deal, LeaguePlayer, LeagueState, TradeOffer, TradeRecord } from './types';

const T = TUNING.trade.day;
type Kind = NonNullable<TradeRecord['kind']>;
type Step = 'season' | 'draft' | 'resign' | 'fa' | 'done';
type Plan = { deal: Deal; kind: Kind };

/** The step of the calendar the state is in: the season, or a part of the summer (`draft`: from the summer's opening until the re-signing window). */
function stepOf(st: LeagueState): Step {
  const s = tradeStep(st);
  return s === 'close' ? 'done' : s;
}

/** The mean attempts of the day: `early` from day 0, a straight line over the `lastDays` before the deadline up to `late`, `deadline` on deadline day, then the summer's steps. */
function meanOf(st: LeagueState, step: Step): number {
  if (!tradeOpen(st)) return 0;
  if (step === 'draft') return T.draft;
  if (step === 'fa' || step === 'done') return T.summer;
  if (step === 'resign') return 0;
  const dl = deadlineDay(st), first = dl - T.lastDays;
  if (st.day >= dl) return T.deadline;
  return st.day <= first ? T.early : T.early + ((T.late - T.early) * (st.day - first)) / T.lastDays;
}

/** The day's stream: `trade:day:<season>:<day>` in the season; a summer step adds its name (the free-agency days and the completion share no day number otherwise). */
const dayStream = (st: LeagueState, step: Step): (() => number) =>
  streamOf(st.seed, 'trade', `trade:day:${st.season}:${tradeStamp(st)}${step === 'season' ? '' : ':' + step}`);

/** `floor(mean)` attempts plus one more with the probability of the fraction (one draw). */
const countOf = (mean: number, r: () => number): number => {
  const whole = Math.floor(mean);
  return whole + (r() < mean - whole ? 1 : 0);
};

/** The attempts the day brings: seeded, 0 when the window is closed. */
export function attemptsToday(st: LeagueState): number {
  const step = stepOf(st);
  const mean = meanOf(st, step);
  return mean === 0 ? 0 : countOf(mean, dayStream(st, step));
}

// ---------------------------------------------------------------------------------------------------------------------
// Small things
// ---------------------------------------------------------------------------------------------------------------------

const clubOf = (st: LeagueState, id: string): ClubState => st.clubs.find((c) => c.id === id)!;
const manOf = (c: ClubState, id: string): LeaguePlayer => c.players.find((p) => p.id === id)!;
const asMan = (id: string): Asset => ({ kind: 'player', id });

/** A man who can be in a deal: a contract, and not one whose contract ends this summer. */
const movable = (st: LeagueState, p: LeaguePlayer): boolean => p.contract !== null && !(st.offseason !== null && p.expiring === true);

/** One draw among `list` by weight (the list's order is the tie order). */
function drawBy<X>(r: () => number, list: X[], weight: (x: X) => number): X {
  const total = list.reduce((s, x) => s + weight(x), 0);
  let u = r() * total;
  for (const x of list) { u -= weight(x); if (u < 0) return x; }
  return list[list.length - 1]!;
}

/** Legal by `cannotTrade` (which also keeps a team from being left under the dressing numbers once the summer is complete: nothing fills a team after it). */
const allowed = (st: LeagueState, deal: Deal, _step: Step): boolean => cannotTrade(st, deal) === null;

/** What the GM's team's staff makes of getting what the other team gives and giving what it gets, by his own values: summed, no fade. */
function gmNet(st: LeagueState, deal: Deal): number {
  const gm = st.userClub;
  const mine = deal.from === gm ? deal.gives : deal.gets, theirs = deal.from === gm ? deal.gets : deal.gives;
  return theirs.reduce((s, a) => s + val(st, gm, a), 0) - mine.reduce((s, a) => s + val(st, gm, a), 0);
}

/** The deal put the way an offer to the GM reads: the computer team gives and gets. */
const toOffer = (deal: Deal, gm: string): Deal => (deal.to === gm ? deal : { from: deal.to, to: deal.from, gives: deal.gets, gets: deal.gives });

/** Whether the deal is one of the two the GM's team is in, and nobody asked for staff: the deal then becomes an offer. */
const isOffer = (st: LeagueState, deal: Deal, staff: boolean): boolean => !staff && (deal.from === st.userClub || deal.to === st.userClub);

/**
 * How much each team is asked for this league year (this season's regular season and the summer after it): `busy` to the power of the men it has traded for in `trade.done` (players, not prospects
 * or picks). The GM's team without staff is never damped. With `busy` 1 every weight is 1.
 */
function loadOf(st: LeagueState, staff: boolean): (id: string) => number {
  const busy = T.busy;
  if (busy >= 1) return () => 1;
  const n = new Map<string, number>();
  for (const rec of st.trade!.done) {
    if (rec.season !== st.season) continue;
    n.set(rec.to, (n.get(rec.to) ?? 0) + rec.gives.filter((a) => a.kind === 'player').length);
    n.set(rec.from, (n.get(rec.from) ?? 0) + rec.gets.filter((a) => a.kind === 'player').length);
  }
  return (id) => (id === st.userClub && !staff ? 1 : busy ** (n.get(id) ?? 0));
}

/** One of `list` by weight; with every weight 1 the plain draw (`floor(u x length)`: the draw the code always made). */
function pickBy<X>(r: () => number, list: X[], weight: (x: X) => number): X {
  return list.every((x) => weight(x) === 1) ? list[Math.floor(r() * list.length)]! : drawBy(r, list, weight);
}

/** Whether a team asked without a draw is passed over: with chance `1 - weight`, by one draw from the attempt's stream (none drawn when the weight is 1). */
const passed = (r: () => number, weight: number): boolean => weight < 1 && r() >= weight;

/** The GM's blocked men who are still his. */
const blocked = (st: LeagueState): Set<string> => new Set(st.trade!.block.filter((id) => clubOf(st, st.userClub).players.some((p) => p.id === id)));

/** The teams that start an attempt: the computer teams (every team with `staff`). */
const starters = (st: LeagueState, staff: boolean): ClubState[] => st.clubs.filter((c) => staff || c.id !== st.userClub);

// ---------------------------------------------------------------------------------------------------------------------
// A rental
// ---------------------------------------------------------------------------------------------------------------------

/** A team out of it: retooling or rebuilding, or (after game 50) outside a playoff place and not contending. */
function seller(st: LeagueState, c: ClubState, pl: ReturnType<typeof places>): boolean {
  const d = directionIn(st, c.id);
  if (d === 'retooling' || d === 'rebuilding') return true;
  return d !== 'contending' && (st.records[c.id]?.gp ?? 0) >= T.afterGames && pl.get(c.id)?.place === null;
}

/** The GM's blocked men who are still his and can be in a deal, by id. */
function blockMen(st: LeagueState): LeaguePlayer[] {
  const on = new Set(st.trade!.block);
  return clubOf(st, st.userClub).players.filter((p) => on.has(p.id) && movable(st, p) && !heldFor(st, p.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** A buyer with two holes can ask about both on one call. Try a few of
 * the best fits, since a clause or the cap can rule out the first choice. */
function pairFor(st: LeagueState, buyer: string, lead: LeaguePlayer, available: LeaguePlayer[]) {
  const direction = directionIn(st, buyer);
  if ((direction !== 'contending' && direction !== 'bubble') || !fills(st, buyer, lead)) return null;
  const options = available.filter(p => groupOf(p.position) !== groupOf(lead.position) && fills(st, buyer, p))
    .sort((a, b) => playerValue(st, buyer, b) - playerValue(st, buyer, a) || a.id.localeCompare(b.id));
  for (const partner of options.slice(0, 3)) {
    if (playerValue(st, buyer, partner) <= 0 || playerValue(st, buyer, lead) <= 0) continue;
    const made = offerForAll(st, st.userClub, buyer, [asMan(lead.id), asMan(partner.id)], false);
    if (made) return made;
  }
  return null;
}

/**
 * A sale of one of the GM's blocked men, whatever his team's place in the race (without `staff`): the man is drawn among his blocked men; the buyers are the teams with a need he fills, and
 * (a man of `rentalAge` or more on a contract ending this season) the contending and bubble teams; each builds its offer as `offerFor` does; the one worth most by his own team's values is the plan
 * (an offer to him: never made for him). Null when nobody has a legal offer.
 */
export function blockSale(st: LeagueState, r: () => number, step: Step, w: (id: string) => number): Plan | null {
  const gm = st.userClub;
  const men = blockMen(st);
  if (men.length === 0) return null;
  const man = men[Math.floor(r() * men.length)]!;
  // Occasionally shop two different lineup needs on the same call. A single
  // listing consumes no extra draws. Leave the ordinary offers as a fallback.
  const explorePair = step === 'season' && men.length > 1 && r() < T.pairChance;
  let pair: { deal: Deal; net: number } | null = null;
  const rentalMan = st.offseason === null && man.age >= T.rentalAge && man.contract!.through === st.season;
  let best: { deal: Deal; net: number } | null = null;
  for (const buyer of st.clubs) {
    if (buyer.id === gm) continue;
    const d = directionIn(st, buyer.id);
    if (!fills(st, buyer.id, man) && !(rentalMan && (d === 'contending' || d === 'bubble'))) continue;
    if (passed(r, w(buyer.id))) continue;
    if (explorePair) {
      const made = pairFor(st, buyer.id, man, men);
      if (made && (!pair || made.net > pair.net)) pair = made;
    }
    // An offer to the GM: no answer of his to wait for, the package stops at the buyer's aim.
    const made = offerFor(st, gm, buyer.id, man.id, false);
    if (made === null || !allowed(st, made.deal, step)) continue;
    if (best === null || made.net > best.net) best = made;
  }
  if (pair) return { deal: pair.deal, kind: 'hockey' };
  return best === null ? null : { deal: best.deal, kind: st.offseason === null ? 'rental' : 'hockey' };
}

function rental(st: LeagueState, r: () => number, step: Step, staff: boolean, w: (id: string) => number): Plan | null {
  if (st.offseason !== null) return null;
  const pl = places(st);
  const gm = st.userClub;
  const man = (c: ClubState): LeaguePlayer | null => {
    const hold = untouchable(st, c.id);
    const list = c.players.filter((p) => movable(st, p) && p.age >= T.rentalAge && p.contract!.through === st.season && !heldFor(st, p.id) && !hold.has(p.id));
    list.sort((a, b) => plain(st, asMan(b.id)) - plain(st, asMan(a.id)) || (a.id < b.id ? -1 : 1));
    return list[0] ?? null;
  };
  const sellers = st.clubs.filter((c) => (c.id !== gm || staff) && seller(st, c, pl) && man(c) !== null);
  // The GM's team (without staff) stands among the sellers with `blockLift` times a seller's weight when he has a man on his block, and is the only one when there is no other.
  const mine = !staff && blockMen(st).length > 0;
  const chosen = mine ? drawBy(r, [...sellers.map((c) => ({ c })), { c: null as ClubState | null }], (x) => (x.c === null ? T.blockLift : w(x.c.id))).c : sellers.length === 0 ? undefined : pickBy(r, sellers, (c) => w(c.id));
  if (chosen === undefined) return null;
  if (chosen === null) return blockSale(st, r, step, w);
  const from = chosen;
  const p = man(from)!;
  let best: { deal: Deal; net: number } | null = null;
  for (const buyer of st.clubs) {
    if (buyer.id === from.id) continue;
    const d = directionIn(st, buyer.id);
    if (d !== 'contending' && d !== 'bubble') continue;
    if (passed(r, w(buyer.id))) continue;
    const made = offerFor(st, from.id, buyer.id, p.id);
    if (made === null || !allowed(st, made.deal, step)) continue;
    // The seller takes the best answer by its own values among those it says yes to.
    if (!answer(st, from.id, made.deal, { counter: false }).yes) continue;
    // A deal the GM is the buyer in: he must not lose by his own values.
    if (buyer.id === gm && !staff && gmNet(st, made.deal) < 0) continue;
    if (best === null || made.net > best.net) best = made;
  }
  return best === null ? null : { deal: best.deal, kind: 'rental' };
}

// ---------------------------------------------------------------------------------------------------------------------
// A hockey trade
// ---------------------------------------------------------------------------------------------------------------------

/** The men of `c` who are not for sale to nobody: a contract, not held, not untouchable (the GM's blocked men are always on offer). */
function offered(st: LeagueState, c: ClubState, staff: boolean): LeaguePlayer[] {
  const hold = untouchable(st, c.id), block = c.id === st.userClub && !staff ? blocked(st) : null;
  return c.players.filter((p) => movable(st, p) && !heldFor(st, p.id) && (block !== null ? block.has(p.id) || !hold.has(p.id) : !hold.has(p.id)));
}

/** The picks a team owns, the least valuable to it first. */
function picksByValue(st: LeagueState, id: string): Asset[] {
  return ownAssets(st, id).filter((a) => a.kind === 'pick')
    .map((a) => ({ a, v: val(st, id, a) })).sort((x, y) => x.v - y.v || (assetKey(x.a) < assetKey(y.a) ? -1 : 1)).slice(0, T.picks).map((x) => x.a);
}

function hockey(st: LeagueState, r: () => number, step: Step, staff: boolean, w: (id: string) => number): Plan | null {
  const gm = st.userClub, onBlock = blocked(st);
  const needy = starters(st, staff).filter((c) => needsOf(st, c.id).some((n) => n !== 'picks'));
  // In the summer there are no rentals: the GM's team (without staff) stands among the teams that start a hockey attempt, with `blockLift` times the weight, when he has a man on his block.
  const sells = !staff && st.offseason !== null && blockMen(st).length > 0;
  if (needy.length === 0 && !sells) return null;
  const start = sells ? drawBy(r, [...needy.map((c) => ({ c })), { c: null as ClubState | null }], (x) => (x.c === null ? T.blockLift : w(x.c.id))).c : pickBy(r, needy, (c) => w(c.id));
  if (start === null) return blockSale(st, r, step, w);
  const A = start;
  const ours = offered(st, A, staff);
  const partners: { b: ClubState; xs: LeaguePlayer[]; ys: LeaguePlayer[] }[] = [];
  for (const b of st.clubs) {
    if (b.id === A.id) continue;
    let ys = offered(st, b, staff).filter((y) => fills(st, A.id, y));
    if (ys.length === 0) continue;
    const xs = ours.filter((x) => fills(st, b.id, x));
    if (xs.length === 0) continue;
    // The GM's blocked men are the ones asked for when he has any that fit.
    if (b.id === gm && !staff) { const own = ys.filter((y) => onBlock.has(y.id)); if (own.length > 0) ys = own; }
    partners.push({ b, xs, ys });
  }
  if (partners.length === 0) return null;
  const lift = (x: (typeof partners)[number]): number => (x.b.id === gm && !staff && x.ys.some((y) => onBlock.has(y.id)) ? T.blockLift : w(x.b.id));
  const chosen = drawBy(r, partners, lift);
  // The pair closest in plain value among those within `like` overall points of each other and the rules let swap (a forward for a defenceman usually leaves one team short or full in a group).
  const pairs: { x: LeaguePlayer; y: LeaguePlayer; gap: number }[] = [];
  for (const x of chosen.xs) for (const y of chosen.ys) if (Math.abs(x.overall - y.overall) <= T.like) pairs.push({ x, y, gap: Math.abs(plain(st, asMan(x.id)) - plain(st, asMan(y.id))) });
  pairs.sort((p, q) => p.gap - q.gap || (p.x.id + p.y.id < q.x.id + q.y.id ? -1 : 1));
  const B = chosen.b;
  // On an unsolicited call keep the same protections as for a straight swap.
  // The lead can be listed even when the second player is not.
  if (!staff && B.id === gm && step === 'season' && pairs.length > 0 && r() < T.pairChance) {
    const made = pairFor(st, A.id, pairs[0]!.y, offered(st, B, staff));
    if (made && made.net >= 0) return { deal: made.deal, kind: 'hockey' };
  }
  // Up to `hockeyTries` of the pairs the rules allow (among the `pairs` closest), closest first; the first both teams say yes to is made.
  const swaps = pairs.slice(0, T.pairs).filter((p) => allowed(st, { from: A.id, to: B.id, gives: [asMan(p.x.id)], gets: [asMan(p.y.id)] }, step)).slice(0, T.hockeyTries);
  for (const pair of swaps) {
    const lowIsA = plain(st, asMan(pair.x.id)) < plain(st, asMan(pair.y.id));
    for (const add of [null, ...picksByValue(st, lowIsA ? A.id : B.id)]) {
      const deal: Deal = {
        from: A.id, to: B.id,
        gives: lowIsA && add !== null ? [asMan(pair.x.id), add] : [asMan(pair.x.id)],
        gets: !lowIsA && add !== null ? [asMan(pair.y.id), add] : [asMan(pair.y.id)],
      };
      if (!allowed(st, deal, step) || !answer(st, A.id, deal, { counter: false }).yes) continue;
      if (isOffer(st, deal, staff)) { if (gmNet(st, deal) >= 0) return { deal, kind: 'hockey' }; continue; }
      if (answer(st, B.id, deal, { counter: false }).yes) return { deal, kind: 'hockey' };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// A cap trade
// ---------------------------------------------------------------------------------------------------------------------

function cap(st: LeagueState, r: () => number, step: Step, staff: boolean, w: (id: string) => number): Plan | null {
  const upper = upperFor(st);
  const tight = starters(st, staff).filter((c) => atLimit(st, c.id));
  if (tight.length === 0) return null;
  const A = pickBy(r, tight, (c) => w(c.id));
  const hold = untouchable(st, A.id), core = coreOf(st, A.id);
  const men = A.players.filter((p) => movable(st, p) && !heldFor(st, p.id) && !hold.has(p.id) && !core.has(p.id))
    .map((p) => ({ p, v: playerValue(st, A.id, p) })).sort((x, y) => x.v - y.v || (x.p.id < y.p.id ? -1 : 1));
  if (men.length === 0) return null;
  const takers = st.clubs.filter((c) => c.id !== A.id).map((c) => ({ c, room: upper - capNext(st, c.id) })).sort((x, y) => y.room - x.room || (x.c.id < y.c.id ? -1 : 1))
    .filter(({ c }) => !passed(r, w(c.id))).slice(0, T.takers);
  const picks = picksByValue(st, A.id);
  // Up to `capMen` men, the lowest-valued first, each to the teams with the most room.
  for (const sent of men.slice(0, T.capMen)) {
    for (const { c } of takers) {
      for (const add of [null, ...picks]) {
        const deal: Deal = { from: A.id, to: c.id, gives: add === null ? [asMan(sent.p.id)] : [asMan(sent.p.id), add], gets: [] };
        // The team at its limit only sheds: what it gives (the man and the pick) must be worth nothing to it. Its own `answer` refuses to give for nothing.
        if (val(st, A.id, asMan(sent.p.id)) + (add === null ? 0 : val(st, A.id, add)) > 0) continue;
        if (!allowed(st, deal, step)) continue;
        if (isOffer(st, deal, staff)) { if (gmNet(st, deal) >= 0 && answer(st, c.id, deal, { floor: true }).yes) return { deal, kind: 'cap' }; continue; }
        if (answer(st, c.id, deal, { floor: true }).yes) return { deal, kind: 'cap' };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// The day
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Puts the deal to the GM as an offer (said by that team's GM in Talk: `offerSaid`), or leaves things as they are when he has `maxOffers` waiting or the same deal is waiting. `st` is the call's own object (`tradeDay` makes it): the offer
 * and its news line are put on it in place, which no value read depends on, so the values already worked out for it stay.
 */
function offerTo(st: LeagueState, deal: Deal): LeagueState {
  const trade = st.trade!;
  const gm = st.userClub;
  const oriented = toOffer(deal, gm);
  if (trade.offers.length >= T.maxOffers || trade.offers.some((o) => dealKey(o.deal) === dealKey(oriented))) return st;
  const stamp = tradeStamp(st);
  const last = st.offseason === null ? deadlineDay(st) : Infinity;
  const offer: TradeOffer = { id: trade.next, from: oriented.from, deal: oriented, day: stamp, until: Math.min(stamp + TUNING.trade.ai.offerDays, last) };
  const news = st.news.slice();
  const text = `${clubOf(st, oriented.from).name} offer ${listOf(moved(st, oriented.gives))} for ${listOf(moved(st, oriented.gets))}`;
  pushNews({ ...st, news }, st.day, { kind: 'trade', text, club: gm, stamp, step: tradeStep(st) });
  st.news = news;
  st.trade = { ...trade, offers: [...trade.offers, offer], next: trade.next + 1 };
  // His call, in his Talk thread (a league without talk says nothing).
  if (st.talk !== undefined) st.talk = offerSaid(st, offer).talk;
  return st;
}

/** One attempt of the day: a kind by its weight, the teams by the day's stream; a trade made, an offer made, or nothing. */
function attempt(st: LeagueState, r: () => number, step: Step, staff: boolean): LeagueState {
  const summer = st.offseason !== null;
  const weights: [Kind, number][] = summer ? [['hockey', T.hockey], ['cap', T.cap]] : [['rental', T.rental], ['hockey', T.hockey], ['cap', T.cap]];
  const kind = drawBy(r, weights, (x) => x[1])[0];
  const w = loadOf(st, staff);
  const plan = kind === 'rental' ? rental(st, r, step, staff, w) : kind === 'hockey' ? hockey(st, r, step, staff, w) : cap(st, r, step, staff, w);
  if (plan === null) return st;
  if (isOffer(st, plan.deal, staff)) return offerTo(st, plan.deal);
  const made = makeTrade(st, plan.deal);
  const done = made.trade!.done;
  const record = { ...done[done.length - 1]!, kind: plan.kind };
  return { ...made, trade: { ...made.trade!, done: [...done.slice(0, -1), record] } };
}

/**
 * The day's step: offers that ran out (their `until` is past) or are no longer legal lapse; then, when the window is open and this (season, day, step) has not been run, the day's attempts are
 * made (and an offer the day's trades made illegal lapses). Returns the same state when there is nothing to do. `opts.staff`: the GM's team trades as a computer team (no offers to him).
 */
export function tradeDay(state: LeagueState, opts?: { staff?: boolean }): LeagueState {
  if (state.trade === undefined) return state;
  const staff = opts?.staff === true;
  const stamp = tradeStamp(state);
  const offers = state.trade.offers.filter((o) => o.until >= stamp && cannotTrade(state, o.deal) === null);
  const lapsed = offers.length !== state.trade.offers.length;
  if (!tradeOpen(state)) return lapsed ? { ...state, trade: { ...state.trade, offers } } : state;
  const step = stepOf(state);
  const key = `${state.season}:${stamp}:${step}`;
  if (state.trade.ran === key) return lapsed ? { ...state, trade: { ...state.trade, offers } } : state;
  // The call's own object: values are worked out once for it and kept until a trade makes a new one (offers and news put on it in place change none of them).
  let st: LeagueState = { ...state, trade: { ...state.trade, offers } };
  const r = dayStream(st, step);
  const n = countOf(meanOf(st, step), r);
  for (let i = 0; i < n; i++) st = attempt(st, r, step, staff);
  // An offer made earlier in the day that a later trade of the day made illegal (a man in it traded away) lapses at once.
  const still = st.trade!.offers.filter((o) => cannotTrade(st, o.deal) === null);
  st.trade = { ...st.trade!, offers: still, ran: key };
  return st;
}

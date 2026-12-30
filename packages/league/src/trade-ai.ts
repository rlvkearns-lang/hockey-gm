/**
 * How a computer team answers a deal (trades): `answer` is the one function the GM's proposals and (later) the teams' own talks go through. A team says yes when, by its own
 * values, what it gets (best asset whole, the rest faded, a body beyond those it sends costing a roster spot) is `margin` above what it gives, and by plain values (a man it gets with its own spring) it loses
 * no more than `sanity` (a team at its limit counts a man it values below 0 at that value when it gives him); its best men are not for sale. `whatItTakes` and `bestOffers` search the GM's and the other teams' assets for a deal that answer takes; `blockOf` is
 * the men a team would move. Another team's values never leave this package. Nothing here draws from a stream. Every value is kept per state object (states are replaced, never edited).
 */
import { capNext, upperFor } from './market';
import { canCover, directionIn, assetValue, fills, needsOf, plainValue, prospectValue, playerValue, springValue } from './trade-value';
import { cannotTrade, shareOk, tradeStamp } from './trade';
import { nextSeasonLabel } from './labels';
import { TUNING } from './tuning';
import { groupOf, lowerOf, marketShare } from './value';
import type { Answer, Asset, BlockEntry, ClubState, Deal, LeaguePlayer, LeagueState, OwnedPick, Refusal } from './types';

const A = TUNING.trade.ai;
const D = TUNING.trade.deal;
const DAY = TUNING.trade.day;
const DRESS = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };

// ---------------------------------------------------------------------------------------------------------------------
// Small things
// ---------------------------------------------------------------------------------------------------------------------

const keys = new WeakMap<Asset, string>();
export const assetKey = (a: Asset): string => {
  let k = keys.get(a);
  if (k === undefined) { k = makeKey(a); keys.set(a, k); }
  return k;
};
const makeKey = (a: Asset): string => (a.kind === 'pick' ? `pick:${a.year}/${a.round}/${a.original}` : a.kind === 'player' && a.keep !== undefined && a.keep > 0 ? `player:${a.id}@${a.keep}` : `${a.kind}:${a.id}`);
const clubIn = (st: LeagueState, id: string): ClubState => {
  const c = st.clubs.find((x) => x.id === id);
  if (c === undefined) throw new Error('No such team');
  return c;
};
const holderOf = (st: LeagueState, id: string): ClubState | undefined => st.clubs.find((c) => c.players.some((p) => p.id === id));

/** One value cache per state object: `club|asset` and `plain|asset`. */
const caches = new WeakMap<LeagueState, Map<string, Map<string, number>>>();
const cacheOf = (st: LeagueState, who: string): Map<string, number> => {
  let all = caches.get(st);
  if (all === undefined) { all = new Map(); caches.set(st, all); }
  let m = all.get(who);
  if (m === undefined) { m = new Map(); all.set(who, m); }
  return m;
};
export const val = (st: LeagueState, club: string, a: Asset): number => {
  const m = cacheOf(st, club), k = assetKey(a);
  let v = m.get(k);
  if (v === undefined) { v = assetValue(st, club, a); m.set(k, v); }
  return v;
};
export const plain = (st: LeagueState, a: Asset): number => {
  const m = cacheOf(st, ''), k = assetKey(a);
  let v = m.get(k);
  if (v === undefined) { v = plainValue(st, a); m.set(k, v); }
  return v;
};
/** The plain value of an asset the team `club` gets, with its own spring (`springValue`): the sanity check's `get` side. */
const spring = (st: LeagueState, club: string, a: Asset): number => {
  const m = cacheOf(st, `spring|${club}`), k = assetKey(a);
  let v = m.get(k);
  if (v === undefined) { v = springValue(st, club, a); m.set(k, v); }
  return v;
};

/** A deal as one string: the two teams (sorted) and what each gives, each list sorted. The same whichever way round it is put. */
export function dealKey(deal: Deal): string {
  const side = (assets: Asset[]): string => assets.map(assetKey).sort().join(',');
  return deal.from < deal.to ? `${deal.from}>${deal.to}|${side(deal.gives)}|${side(deal.gets)}` : `${deal.to}>${deal.from}|${side(deal.gets)}|${side(deal.gives)}`;
}

/** Whether the man (or prospect) came to his team by trade fewer than `holdDays` ago. */
export const heldFor = (st: LeagueState, id: string): boolean => {
  const g = st.trade?.got[id];
  return g !== undefined && g.season === st.season && tradeStamp(st) - g.day < A.holdDays;
};

/** A pick of the open draft that was used or is behind the clock. */
function used(st: LeagueState, pick: OwnedPick): boolean {
  const d = st.draft;
  if (d === undefined || d === null || d.year !== pick.year) return false;
  const i = d.picks.findIndex((x) => x.round === pick.round && (x.from ?? x.club) === pick.original);
  return i >= 0 && (d.picks[i]!.prospect !== null || i < d.at);
}

/** Everything a team could put in a deal: its players under contract (not one whose contract is ending in the summer), the prospects it holds, the picks it owns. */
const owned = new WeakMap<LeagueState, Map<string, Asset[]>>();
export function ownAssets(st: LeagueState, clubId: string): Asset[] {
  let m = owned.get(st);
  if (m === undefined) { m = new Map(); owned.set(st, m); }
  const known = m.get(clubId);
  if (known !== undefined) return known;
  const summer = st.offseason !== null;
  const out: Asset[] = [];
  for (const p of clubIn(st, clubId).players) if (p.contract !== null && !(summer && p.expiring === true)) out.push({ kind: 'player', id: p.id });
  for (const q of st.prospects ?? []) if (q.club === clubId) out.push({ kind: 'prospect', id: q.id });
  for (const k of st.trade?.picks ?? []) if (k.owner === clubId && !used(st, k)) out.push({ kind: 'pick', year: k.year, round: k.round, original: k.original });
  m.set(clubId, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Not for sale
// ---------------------------------------------------------------------------------------------------------------------

const keepers = new WeakMap<LeagueState, Map<string, Set<string>>>();

/** A young star: `starAge` or under and rated `starOverall` or more (the rating as shown, a whole number). */
export const youngStar = (p: LeaguePlayer): boolean => p.age <= A.starAge && Math.round(p.overall) >= A.starOverall;

/**
 * The men and prospects a team will not trade: its `keepBest` players by its own value; a rebuilding team instead its players of `youngAge` or under among its `youngBest` best, and
 * its `bestProspects` best prospects; any team: its young stars (`youngStar`), whatever his contract, and a first-round prospect of this summer's draft until the season starts.
 */
export function untouchable(st: LeagueState, clubId: string): Set<string> {
  let m = keepers.get(st);
  if (m === undefined) { m = new Map(); keepers.set(st, m); }
  const known = m.get(clubId);
  if (known !== undefined) return new Set(known);
  const c = clubIn(st, clubId);
  const set = new Set<string>();
  const ranked = c.players.map((p) => ({ p, v: playerValue(st, clubId, p) })).sort((a, b) => b.v - a.v || (a.p.id < b.p.id ? -1 : 1));
  if (directionIn(st, clubId) === 'rebuilding') {
    for (const { p } of ranked.slice(0, A.youngBest)) if (p.age <= A.youngAge) set.add(p.id);
    const held = (st.prospects ?? []).filter((q) => q.club === clubId).map((q) => ({ q, v: prospectValue(st, clubId, q) })).sort((a, b) => b.v - a.v || (a.q.id < b.q.id ? -1 : 1));
    for (const { q } of held.slice(0, A.bestProspects)) set.add(q.id);
  } else {
    for (const { p } of ranked.slice(0, A.keepBest)) set.add(p.id);
  }
  for (const p of c.players) if (youngStar(p)) set.add(p.id);
  const d = st.draft;
  if (st.offseason !== null && d !== undefined && d !== null) {
    for (const k of d.picks) {
      if (k.round !== 1 || k.prospect === null) continue;
      if ((st.prospects ?? []).some((q) => q.id === k.prospect && q.club === clubId)) set.add(k.prospect);
    }
  }
  m.set(clubId, set);
  return new Set(set);
}

/** The men a team will not sell when asked for: `untouchable` without its young stars, whom it sells at `starPrice` times their worth to it. Where a team chooses what to offer by itself, `untouchable` still holds them. */
export function wontSell(st: LeagueState, clubId: string): Set<string> {
  const set = untouchable(st, clubId);
  for (const p of clubIn(st, clubId).players) if (youngStar(p)) set.delete(p.id);
  return set;
}

/**
 * A team's core: its starting goalie (its best goalie by overall), its six best forwards and its four best defencemen by overall (ties by id), men under contract (in the summer, not one whose
 * contract is ending). A computer team never puts one on its block or sends one in a cap trade; the core still moves as a rental, in a hockey swap of men alike, and when the GM asks.
 */
export function coreOf(st: LeagueState, clubId: string): Set<string> {
  const summer = st.offseason !== null;
  const men = clubIn(st, clubId).players.filter((p) => p.contract !== null && !(summer && p.expiring === true) && canCover(st, p.id));
  const best = (g: 'F' | 'D' | 'G', n: number): string[] =>
    men.filter((p) => groupOf(p.position) === g).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1)).slice(0, n).map((p) => p.id);
  return new Set([...best('G', 1), ...best('F', 6), ...best('D', 4)]);
}

// ---------------------------------------------------------------------------------------------------------------------
// The answer
// ---------------------------------------------------------------------------------------------------------------------

type Weighed = { get: number; give: number; plainGet: number; plainGive: number };

/** A man's cap hit now, less the share the sender keeps. */
function hitOf(st: LeagueState, a: Asset): number {
  if (a.kind !== 'player') return 0;
  const hit = holderOf(st, a.id)?.players.find((p) => p.id === a.id)?.contract?.capHit ?? 0;
  return hit * (1 - (a.keep ?? 0));
}

/**
 * A burden (a man valued below zero) costs a team under the lower cap limit less. The gap is worked out once for the deal: the lower limit less the team's payroll, less the salary it sends
 * out in the same deal (a burden only helps the floor by what it adds net), at least 0. It is spent across the burdens the team gets, the biggest hit first (equal hits by asset key, so the order a deal lists them in does not matter): each is cut by `gap / hit` (at most all of it) and the gap drops by his hit. Never above 0.
 * Used for the team's own values and for the plain ones alike (the floor is a fact about the team, not a view of the man).
 */
function soften(st: LeagueState, t: string, gives: Asset[], gets: Asset[], vals: number[]): number[] {
  if (!vals.some((v) => v < 0)) return vals;
  let gap = lowerOf(upperFor(st)) - capNext(st, t) - gives.reduce((s, a) => s + hitOf(st, a), 0);
  if (gap <= 0) return vals;
  const out = vals.slice();
  const order = vals.map((v, i) => i).filter((i) => vals[i]! < 0 && gets[i]!.kind === 'player').sort((x, y) => hitOf(st, gets[y]!) - hitOf(st, gets[x]!) || (assetKey(gets[x]!) < assetKey(gets[y]!) ? -1 : assetKey(gets[x]!) > assetKey(gets[y]!) ? 1 : x - y));
  for (const i of order) {
    const hit = hitOf(st, gets[i]!);
    if (hit <= 0) continue;
    out[i] = vals[i]! * (1 - Math.min(1, gap / hit));
    gap -= hit;
    if (gap <= 0) break;
  }
  return out;
}

/**
 * What taking salary is worth to a team under the lower limit (a cap trade's taker only, `answer`'s `floor` option): of the same gap `soften` works from, what the burdens it gets have not used
 * is spent on the other men it gets, the biggest hit first, each gaining `0.5 x scale x (the part of his hit the gap covers) / upper` points. Zeros when the team is not under the limit.
 */
function floorBonus(st: LeagueState, t: string, gives: Asset[], gets: Asset[], raw: number[]): number[] {
  const out = raw.map(() => 0);
  const upper = upperFor(st);
  let gap = lowerOf(upper) - capNext(st, t) - gives.reduce((s, a) => s + hitOf(st, a), 0);
  raw.forEach((v, i) => { if (v < 0 && gets[i]!.kind === 'player') gap -= hitOf(st, gets[i]!); });
  if (gap <= 0) return out;
  const order = raw.map((v, i) => i).filter((i) => raw[i]! >= 0 && gets[i]!.kind === 'player').sort((x, y) => hitOf(st, gets[y]!) - hitOf(st, gets[x]!) || x - y);
  for (const i of order) {
    const take = Math.min(hitOf(st, gets[i]!), gap);
    if (take <= 0) continue;
    out[i] = 0.5 * TUNING.trade.scale * (take / upper);
    gap -= take;
    if (gap <= 0) break;
  }
  return out;
}

/** The man of team `t` an asset names when he is a young star, else undefined. */
const starOf = (st: LeagueState, t: string, a: Asset): LeaguePlayer | undefined => {
  if (a.kind !== 'player') return undefined;
  const p = clubIn(st, t).players.find((x) => x.id === a.id);
  return p !== undefined && youngStar(p) ? p : undefined;
};

/** A team is at its limit when its next-season payroll is `tight` of the upper limit or more; `cap()` in trade-day.ts picks its shedders by this and `weigh` reads a shed the same way. */
export const atLimit = (st: LeagueState, clubId: string): boolean => capNext(st, clubId) >= upperFor(st) * DAY.tight;

/** What the team `t` makes of giving `gives` and getting `gets`. `floor`: the cap trade's taker counts salary under the lower limit as a gain. */
function weigh(st: LeagueState, t: string, gives: Asset[], gets: Asset[], floor = false): Weighed {
  const raw = gets.map((a) => val(st, t, a));
  let vals = soften(st, t, gives, gets, raw);
  if (floor) { const b = floorBonus(st, t, gives, gets, raw); vals = vals.map((v, i) => v + b[i]!); }
  const good = vals.filter((v) => v > 0).sort((a, b) => b - a);
  let get = 0;
  good.forEach((v, i) => { get += v * A.fade[Math.min(i, A.fade.length - 1)]!; });
  for (const v of vals) if (v <= 0) get += v;
  const bodies = gets.filter((a) => a.kind === 'player').length - gives.filter((a) => a.kind === 'player').length;
  get -= A.spot * Math.max(0, bodies);
  let give = 0, plainGive = 0, plainGet = 0;
  // A young star it gives counts `starPrice` times what he is worth to it.
  // A team at its limit that sheds an asset it values below 0 counts it at the lower of its plain value and its own (the plain view does not see the squeeze).
  const tight = atLimit(st, t);
  for (const a of gives) {
    const k = starOf(st, t, a) === undefined ? 1 : A.starPrice, v = val(st, t, a), pl = plain(st, a);
    give += k * v; plainGive += k * (tight && v < 0 ? Math.min(pl, v) : pl);
  }
  for (const v of soften(st, t, gives, gets, gets.map((a) => spring(st, t, a)))) plainGet += v;
  return { get, give, plainGet, plainGive };
}

/** What it must get: what it gives and the margin of its size (either sign). */
const wanted = (give: number): number => give + A.margin * Math.abs(give);
const enough = (w: Weighed): boolean => w.get >= wanted(w.give) && w.plainGet >= w.plainGive - A.sanity * Math.abs(w.plainGive);
/** Whether `t` finds what it gets worth what it gives (values only: `answer` also asks the rules). */
export const worthIt = (st: LeagueState, t: string, gives: Asset[], gets: Asset[]): boolean => enough(weigh(st, t, gives, gets));

const WORDS: Record<string, Refusal> = { 'Over the cap': 'No cap room' };
const mapRefusal = (why: string): string => WORDS[why] ?? why;

/** The sides as the team `t` sees them: what it gives, what it gets, and who the other team is. */
function sides(deal: Deal, t: string): { gives: Asset[]; gets: Asset[]; other: string } {
  return t === deal.from ? { gives: deal.gives, gets: deal.gets, other: deal.to } : { gives: deal.gets, gets: deal.gives, other: deal.from };
}

/** The asker's asset that, added to its side of the deal, makes `t` say yes: the lowest-valued by `t` (a pick or a prospect before a player), within the five a side. Undefined when none. */
export function counterFor(st: LeagueState, t: string, deal: Deal): Asset | undefined {
  const { gives, gets, other } = sides(deal, t);
  if (gets.length >= D.pieces) return undefined;
  const have = new Set([...gives, ...gets].map(assetKey));
  const pool: { a: Asset; v: number }[] = [];
  for (const a of ownAssets(st, other)) {
    if (have.has(assetKey(a))) continue;
    const v = val(st, t, a);
    if (v > 0) pool.push({ a, v });
  }
  const order = (x: { a: Asset; v: number }, y: { a: Asset; v: number }): number => x.v - y.v || (assetKey(x.a) < assetKey(y.a) ? -1 : 1);
  const soft = pool.filter((x) => x.a.kind !== 'player').sort(order), men = pool.filter((x) => x.a.kind === 'player').sort(order);
  for (const { a } of [...soft, ...men]) {
    if (!enough(weigh(st, t, gives, [...gets, a]))) continue;
    const next: Deal = t === deal.from ? { ...deal, gets: [...deal.gets, a] } : { ...deal, gives: [...deal.gives, a] };
    if (cannotTrade(st, next) === null) return a;
  }
  return undefined;
}

/** One or two picks for a bundle in Acquire, below any existing quote.
 * Keep the targets and the seller's exact salary shares fixed. Compare costs
 * through our scouts' eyes, and check the seller and league rules as usual. */
export function cheaperPickOffer(st: LeagueState, deal: Deal): Deal | undefined {
  const { from, to, gets, gives } = deal;
  if (from !== st.userClub || gets.length < 2) return;
  // An empty payment is an unpriced request. Never add picks if the seller
  // already accepts it, nor repair an invalid or stale quote behind the GM's back.
  const accepted = answer(st, to, deal, { counter: false }).yes;
  if (gives.length ? !accepted : accepted || cannotTrade(st, deal) !== null) return;
  const picks = ownAssets(st, from).filter(a => a.kind === 'pick');
  let cost = gives.length ? gives.reduce((sum, a) => sum + val(st, from, a), 0) : Infinity;
  let best: Deal | undefined;
  function consider(payment: Asset[], price: number) {
    if (price >= cost || !enough(weigh(st, to, gets, payment))) return;
    const candidate = { ...deal, gives: payment };
    if (!answer(st, to, candidate, { counter: false }).yes) return;
    best = candidate;
    cost = price;
  }
  // Prefer a single pick if two would cost exactly the same.
  for (const pick of picks) consider([pick], val(st, from, pick));
  for (const [i, first] of picks.entries()) {
    const price = val(st, from, first);
    for (const second of picks.slice(i + 1)) consider([first, second], price + val(st, from, second));
  }
  return best;
}

/** The answer of the team `clubId` (one of the deal's two teams) to the deal as proposed to it. */
export function answer(st: LeagueState, clubId: string, deal: Deal, opts?: { floor?: boolean; counter?: false }): Answer {
  if (clubId !== deal.from && clubId !== deal.to) throw new Error('No such team');
  const why = cannotTrade(st, deal);
  if (why !== null) return { yes: false, reason: mapRefusal(why) };
  const { gives, gets } = sides(deal, clubId);
  const keep = wontSell(st, clubId);
  for (const a of gives) {
    if (a.kind === 'pick') continue;
    if (keep.has(a.id) || heldFor(st, a.id)) return { yes: false, reason: 'Not for sale' };
  }
  // Giving for nothing is refused only when what it gives is worth something to it (a gift); a burden with a sweetener is weighed like any deal.
  if (gives.length > 0 && gets.length === 0 && gives.reduce((s, a) => s + val(st, clubId, a), 0) > 0) return { yes: false, reason: 'Nothing in it for us' };
  const floor = opts?.floor === true;
  const w = weigh(st, clubId, gives, gets, floor);
  if (enough(w)) return { yes: true };
  const out: { yes: false; reason: string; counter?: Asset } = { yes: false, reason: 'Not enough' };
  // With no outgoing assets the usual percentage gap is always zero.
  // If we're taking a bad contract, price the cap relief in the counter.
  const dump = gives.length === 0 && gets.some(a => a.kind === 'player' && val(st, clubId, a) < 0);
  if (!floor && opts?.counter !== false && (dump || wanted(w.give) - w.get <= A.counterGap * Math.abs(w.give))) {
    const c = counterFor(st, clubId, deal);
    if (c !== undefined) out.counter = c;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// What it would take
// ---------------------------------------------------------------------------------------------------------------------

/** Every subset of `pool` of at most `size` assets, as index lists. */
function* subsets(n: number, size: number): Generator<number[]> {
  const at: number[] = [];
  function* go(from: number): Generator<number[]> {
    if (at.length > 0) yield at.slice();
    if (at.length === size) return;
    for (let i = from; i < n; i++) { at.push(i); yield* go(i + 1); at.pop(); }
  }
  yield* go(0);
}

const RULES = new Set(['Window closed', 'He will not waive', 'Cannot go straight back', 'His contract is ending', 'Not his']);
/** The rules that bar the man himself from any deal with the GM's team: `whatItTakes` gives their own words. */
const HIS = new Set(['He will not waive', 'His contract is ending', 'Cannot go straight back']);
/** The rules that stop a package because of the GM's own team (or the day), not the other team: said in the rule's own words when they are all that stands in the way. */
const OWN = new Set(['No roster room', 'Too few to dress', 'Over the cap', 'He played tonight']);

/** The cheapest package of the GM's `cands` (by his values, at most `size` pieces) his rules allow and the team `T` takes for `target`. `why` is told of each rule that stopped one, or null when one got to the team's own answer. */
function cheapest(st: LeagueState, T: string, target: Asset, cands: Asset[], size: number, why: (rule: string | null) => void): Deal | null {
  const user = st.userClub;
  const ranked = cands.map((a) => ({ a, t: val(st, T, a), g: val(st, user, a) })).filter((x) => x.t > 0)
    .sort((x, y) => y.t - x.t || (assetKey(x.a) < assetKey(y.a) ? -1 : 1)).slice(0, 18);
  const found: { set: Asset[]; cost: number }[] = [];
  for (const idx of subsets(ranked.length, size)) {
    const set = idx.map((i) => ranked[i]!.a);
    if (enough(weigh(st, T, [target], set))) found.push({ set, cost: idx.reduce((s, i) => s + ranked[i]!.g, 0) });
  }
  found.sort((x, y) => x.cost - y.cost || x.set.length - y.set.length);
  let tried = 0;
  for (const f of found.slice(0, 300)) {
    const d: Deal = { from: user, to: T, gives: f.set, gets: [target] };
    const rule = cannotTrade(st, d);
    why(rule);
    if (rule !== null) continue;
    if (answer(st, T, d).yes) return d;
    if (++tried >= 8) break;
  }
  return null;
}

/**
 * What the GM could give for one of another team's men at the requested salary split. If taking his contract is enough, no assets are needed.
 * Otherwise, up to three packages from his own assets, each the cheapest by his values that the team says yes to and the rules allow: one led by
 * picks, one by prospects, one by a man the team needs. `Not for sale` when he is one the team will not sell (`wontSell`) or just got by trade, or the window or no team bars every deal; `No fit` when he can be moved
 * but no package of the GM's works; the rule's own
 * words when a rule bars the man himself (`He will not waive`, `His contract is ending`, `Cannot go straight back`); when every package the team would take
 * is stopped by the GM's own roster room, cap or dressing numbers (or by tonight's game), that rule's words.
 */
export function whatItTakes(st: LeagueState, playerId: string, keep = 0): Deal[] | string {
  const user = st.userClub;
  const team = holderOf(st, playerId);
  if (st.trade === undefined || team === undefined || team.id === user) return 'Not for sale';
  if (!shareOk(keep)) return 'Not his';
  const target: Asset = keep === 0 ? { kind: 'player', id: playerId } : { kind: 'player', id: playerId, keep };
  if (wontSell(st, team.id).has(playerId)) return 'Not for sale';
  const salaryOnly: Deal = { from: user, to: team.id, gives: [], gets: [target] };
  const probe = cannotTrade(st, salaryOnly);
  // A rule that bars the man himself is said in its own words (his clause, his ending contract, a man just got from the GM); the window and the rest are `Not for sale`.
  if (probe !== null && HIS.has(probe)) return probe;
  if (heldFor(st, playerId)) return 'Not for sale';
  if (probe !== null && RULES.has(probe)) return 'Not for sale';
  if (probe === 'Kept too often') return probe;
  // The seller can value cap relief differently from the GM. Ask the same
  // question as a proposal before searching for picks or players to send.
  if (probe === null && answer(st, team.id, salaryOnly, { counter: false }).yes) return [salaryOnly];

  const mine = untouchable(st, user);
  const pool = ownAssets(st, user).filter((a) => a.kind === 'pick' || !mine.has(a.id));
  const T = team.id;
  // Why the packages the team would take were stopped by a rule, and whether any got as far as the team's own answer.
  let stopped: string | null = null, reached = false;
  const search = (cands: Asset[], size: number): Deal | null => cheapest(st, T, target, cands, size, (rule) => {
    if (rule === null) reached = true;
    else if (stopped === null && OWN.has(rule)) stopped = rule;
    else if (!OWN.has(rule)) reached = true;
  });
  const byKey = (list: Asset[]): Asset[] => list.slice().sort((a, b) => (assetKey(a) < assetKey(b) ? -1 : 1));
  const manOf = (a: Asset): LeaguePlayer | undefined => (a.kind === 'player' ? clubIn(st, user).players.find((p) => p.id === a.id) : undefined);
  const leads: Asset[][] = [
    byKey(pool.filter((a) => a.kind === 'pick')),
    byKey(pool.filter((a) => a.kind === 'prospect')),
    byKey(pool.filter((a) => { const p = manOf(a); return p !== undefined && fills(st, T, p); })),
  ];
  const out: Deal[] = [], seen = new Set<string>();
  for (const lead of leads) {
    const d = search(lead, 3);
    if (d === null) continue;
    const k = dealKey(d);
    if (!seen.has(k)) { seen.add(k); out.push(d); }
  }
  if (out.length === 0) {
    // Nothing led by one kind: any mix of the GM's assets (men too, to carry salary), up to two pieces.
    const d = search(byKey(pool), 2);
    if (d !== null) out.push(d);
  }
  return out.length > 0 ? out : !reached && stopped !== null ? stopped : 'No fit';
}

/** What the GM could give for another team's pick: up to three packages from his own picks and prospects, each the cheapest by his values that the team takes (picks alone, prospects alone, the two together); the words of what stands in the way, else `No fit`. */
export function whatPickTakes(st: LeagueState, pick: Extract<Asset, { kind: 'pick' }>): Deal[] | string {
  const user = st.userClub;
  const held = st.trade?.picks.find((k) => k.year === pick.year && k.round === pick.round && k.original === pick.original);
  if (held === undefined || held.owner === user) return 'Not for sale';
  const why = cannotTrade(st, { from: user, to: held.owner, gives: [], gets: [pick] });
  if (why !== null) return why === 'Not his' ? 'The pick is gone' : why;
  const mine = untouchable(st, user);
  const pool = ownAssets(st, user).filter((a) => a.kind === 'pick' || (a.kind === 'prospect' && !mine.has(a.id)));
  const out: Deal[] = [], seen = new Set<string>();
  for (const [cands, size] of [[pool.filter((a) => a.kind === 'pick'), 3], [pool.filter((a) => a.kind === 'prospect'), 2], [pool, 2]] as const) {
    const d = cheapest(st, held.owner, pick, cands, size, () => {});
    if (d === null || seen.has(dealKey(d))) continue;
    seen.add(dealKey(d));
    out.push(d);
  }
  return out.length > 0 ? out : 'No fit';
}

// ---------------------------------------------------------------------------------------------------------------------
// Best offers
// ---------------------------------------------------------------------------------------------------------------------

/** How far over the limit the deal puts the team `t` itself; 0 when it fits, or does not raise its cap. */
function tooMuchFor(st: LeagueState, t: string, deal: Deal): number {
  const now = capNext(st, t);
  const club = clubIn(st, t);
  const hit = (a: Asset): number => (a.kind === 'player' ? (holderOf(st, a.id)?.players.find((p) => p.id === a.id)?.contract?.capHit ?? 0) * (1 - (a.keep ?? 0)) : 0);
  const sends = deal.gets.reduce((s, a) => s + (a.kind === 'player' && club.players.some((p) => p.id === a.id) ? hit(a) : 0), 0);
  const gets = deal.gives.reduce((s, a) => s + hit(a), 0);
  const after = now - sends + gets;
  return after > now ? Math.max(0, after - upperFor(st)) : 0;
}

/**
 * For one of the GM's men: each other team's offer for him, built as `offerFor` builds it with no answer of his to wait for (the package stops at the team's aim); legal by `cannotTrade` (the GM
 * keeps part of his salary only when that is what makes the cap fit, or as he set it); best first by the GM's own values; teams with nothing legal left out. At most `n` (5).
 */
export function bestOffers(st: LeagueState, playerId: string, n = 5): { club: string; deal: Deal }[] {
  return bestOffersFor(st, [{ kind: 'player', id: playerId }], n);
}

/** Each team's best offer for a group of the GM's assets (players, prospects, picks), best first by what he makes of it; none when any of them is not his to trade. */
export function bestOffersFor(st: LeagueState, assets: Asset[], n = 5): { club: string; deal: Deal }[] {
  const user = st.userClub;
  if (st.trade === undefined || assets.length === 0) return [];
  const his = new Set(ownAssets(st, user).map(assetKey));
  // Whose he is does not hang on the share kept.
  const keys = assets.map((a) => assetKey(a.kind === 'player' ? { kind: 'player', id: a.id } : a));
  if (keys.some((k) => !his.has(k)) || new Set(keys).size !== keys.length) return [];
  const out: { club: string; deal: Deal; net: number }[] = [];
  for (const club of st.clubs) {
    if (club.id === user) continue;
    const found = offerForAll(st, user, club.id, assets, false);
    if (found !== null) out.push({ club: club.id, deal: found.deal, net: found.net });
  }
  out.sort((x, y) => y.net - x.net || (x.club < y.club ? -1 : 1));
  return out.slice(0, n).map(({ club, deal }) => ({ club, deal }));
}

/**
 * The share of what a man is worth to a buyer that its offer aims at (the seller's share): `shareLow` for a man whose fair price (`marketShare`) is `shareFrom` of the limit or less, in a line up
 * to 1 at `shareTo` and over: there are few stars to buy and many depth men.
 */
export function sellerShare(st: LeagueState, p: LeaguePlayer): number {
  const f = Math.min(1, Math.max(0, (marketShare(p, st) - A.shareFrom) / (A.shareTo - A.shareFrom)));
  return A.shareLow + (1 - A.shareLow) * f;
}

/**
 * The team `T`'s offer for one of `owner`'s men, from `T`'s own picks, prospects and men of no need to it, none rated above him as shown (no team pays for a man with a better one) unless `T` is
 * rebuilding and the man is `payOld` or older and older than he is. Its budget is what he is worth to `T`; it aims at `sellerShare` of that. The package is
 * built largest piece first by what `owner` makes of it, while `T`'s values of what it gives stay within the aim and `T` still says yes to giving them; a piece worth under `dust` of the aim is
 * left out. With `ask` (a computer seller), when `owner` says no at the aim the package grows within the whole budget until he says yes: first the one piece that does it (the cheapest to `T`, a small
 * one too), else the largest piece that fits, and again. Without `ask` (the GM's team: `bestOffers`, an offer made to him) the package stops at the aim. Legal by `cannotTrade` (`owner` keeps
 * part of his salary only when that is what makes the cap fit, or when `targets` says so), `T` says yes, and with `ask` `owner` says yes. The deal reads from `owner`: it gives him and gets the assets, the piece it values
 * most first; `net` is what `owner` values what it gets above him. Null when `T` has nothing legal.
 */
export function offerFor(st: LeagueState, owner: string, T: string, playerId: string, ask = true): { deal: Deal; net: number } | null {
  return offerForAll(st, owner, T, [{ kind: 'player', id: playerId }], ask);
}

/**
 * `offerFor` for a group of `owner`'s assets. The lead is the best man among them as shown (the one whose salary may be kept, whose group the `group` try fills and above whom no man of `T`'s is
 * offered); the aim is each piece's worth to `T` times its share (`sellerShare` for a man, `shareLow` for a prospect or a pick). With no man among them `T` offers only picks and prospects.
 * One man alone is exactly `offerFor`.
 */
export function offerForAll(st: LeagueState, owner: string, T: string, targets: Asset[], ask = true): { deal: Deal; net: number } | null {
  const mine = clubIn(st, owner);
  const club = clubIn(st, T);
  const men = targets.filter((a): a is Extract<Asset, { kind: 'player' }> => a.kind === 'player').map((a) => mine.players.find((p) => p.id === a.id)!);
  const him = men.reduce<LeaguePlayer | null>((b, p) => (b === null || Math.round(p.overall) > Math.round(b.overall) ? p : b), null);
  const group = him === null ? null : groupOf(him.position);
  // A share already named on a man is part of the question: nothing else is asked for.
  const fixed = targets.some((a) => a.kind === 'player' && a.keep !== undefined);
  const shareOf = (a: Asset): number => (a.kind === 'player' ? sellerShare(st, mine.players.find((p) => p.id === a.id)!) : A.shareLow);
  // The pool is built when a man's price is first positive for the team (a team that does not want him never needs it).
  let made: Asset[] | null = null;
  const poolOf = (): Asset[] => {
    if (made !== null) return made;
    const hold = untouchable(st, T);
    made = ownAssets(st, T).filter((a) => {
      if (a.kind === 'pick') return true;
      if (hold.has(a.id) || heldFor(st, a.id)) return false;
      if (a.kind === 'prospect') return true;
      if (him === null || !canCover(st, a.id)) return false;
      const p = club.players.find((q) => q.id === a.id)!;
      if (fills(st, T, p)) return false;
      // No team pays for a man with a better one: rated above him as shown, only a rebuilding team's veteran older than he is.
      return Math.round(p.overall) <= Math.round(him.overall) || (directionIn(st, T) === 'rebuilding' && p.age >= A.payOld && p.age > him.age);
    });
    return made;
  };
  const tried = new Set<string>();
  const attempt = (keep: number, mode: 'any' | 'soft' | 'group'): { deal: Deal; why: string | null } | null => {
    if (keep !== 0 && him === null) return null;
    const given: Asset[] = fixed ? targets : targets.map((a) => (a.kind === 'player' && him !== null && a.id === him.id ? (keep === 0 ? { kind: 'player', id: a.id } : { kind: 'player', id: a.id, keep }) : a));
    const worth = given.map((a) => val(st, T, a));
    const budget = worth.reduce((x, y) => x + y, 0);
    if (budget <= 0) return null;
    const aim = given.reduce((x, a, k) => x + shareOf(a) * worth[k]!, 0), dust = A.dust * aim;
    type Cand = { a: Asset; t: number; g: number };
    const cands: Cand[] = [];
    for (const a of poolOf()) {
      if (mode === 'soft' && a.kind === 'player') continue;
      const t = val(st, T, a);
      if (a.kind === 'player' && t <= 0) continue;
      if (t > budget) continue;
      const g = val(st, owner, a);
      if (g <= 0) continue;
      cands.push({ a, t, g });
    }
    // Largest first by what the seller makes of it.
    cands.sort((x, y) => y.g - x.g || x.t - y.t || (assetKey(x.a) < assetKey(y.a) ? -1 : 1));
    const set: Cand[] = [];
    let spent = 0;
    const has = (c: Cand): boolean => set.includes(c);
    const add = (c: Cand): void => { set.push(c); spent += c.t; };
    const buyerOk = (next: Cand[]): boolean => enough(weigh(st, T, next.map((c) => c.a), given));
    const sellerOk = (next: Cand[]): boolean => enough(weigh(st, owner, given, next.map((c) => c.a)));
    if (mode === 'group') {
      if (group === null) return null;
      // The cheapest man of his group that is no dust and within the aim (within the budget for a computer seller).
      const same = cands.filter((c) => c.a.kind === 'player' && c.t >= dust && c.t <= (ask ? budget : aim) && groupOf(club.players.find((q) => q.id === (c.a as { id: string }).id)!.position) === group)
        .sort((x, y) => x.t - y.t)[0];
      if (same === undefined) return null;
      add(same);
    }
    // Up to the aim: no dust.
    for (const c of cands) {
      if (set.length >= D.pieces) break;
      if (has(c) || c.t < dust || spent + c.t > aim) continue;
      if (buyerOk([...set, c])) add(c);
    }
    // A computer seller who says no: grow within the budget until he says yes, one piece before more.
    if (ask && !sellerOk(set)) {
      while (set.length < D.pieces) {
        const fits = cands.filter((c) => !has(c) && spent + c.t <= budget && buyerOk([...set, c]));
        const closer = fits.filter((c) => sellerOk([...set, c])).sort((x, y) => x.t - y.t || y.g - x.g)[0];
        if (closer !== undefined) { add(closer); break; }
        const big = fits.find((c) => c.t >= dust);
        if (big === undefined) break;
        add(big);
      }
    }
    if (set.length === 0) return null;
    set.sort((x, y) => y.g - x.g || (assetKey(x.a) < assetKey(y.a) ? -1 : 1));
    const deal: Deal = { from: owner, to: T, gives: given, gets: set.map((c) => c.a) };
    const k = dealKey(deal);
    if (tried.has(k)) return null;
    tried.add(k);
    return { deal, why: cannotTrade(st, deal) };
  };
  let found: Deal | null = null;
  // What the cap makes `T` ask for: enough to fit, rounded up to `keepStep`; the most a team may keep when the package changes and that is not enough.
  const shares = [0];
  outer: for (const keep of shares) {
    let short = 0;
    for (const mode of ['any', 'soft', 'group'] as const) {
      const r = attempt(keep, mode);
      if (r === null) continue;
      if (r.why === null) {
        if (answer(st, T, r.deal, { counter: false }).yes && (!ask || answer(st, owner, r.deal, { counter: false }).yes)) { found = r.deal; break outer; }
        continue;
      }
      // A rule that more kept salary cannot mend (the window, the clause, his contract): no offer from this team.
      if (RULES.has(r.why)) break outer;
      if (r.why === 'Over the cap') short = Math.max(short, tooMuchFor(st, T, r.deal));
    }
    // Salary is kept only when the cap is what stands in the way.
    if (short === 0 || fixed || him === null) break;
    if (keep === 0) {
      const need = Math.ceil(short / (him.contract!.capHit * A.keepStep)) * A.keepStep;
      if (need < D.keepMost) shares.push(Math.round(need * 100) / 100);
      shares.push(D.keepMost);
    }
  }
  if (found === null) return null;
  return { deal: found, net: found.gets.reduce((s, a) => s + val(st, owner, a), 0) - found.gives.reduce((s, a) => s + val(st, owner, a), 0) };
}

// ---------------------------------------------------------------------------------------------------------------------
// The block
// ---------------------------------------------------------------------------------------------------------------------

const GROUP_LIMIT = { F: DRESS.F + 2, D: DRESS.D + 2, G: DRESS.G + 2 };

/**
 * The men a team would move. The GM's team: the block he set, `wants` "Anything". A computer team: its men on ending contracts of 27 or more when it is retooling or rebuilding, any man it
 * values below zero, its lowest-valued man in a group where it holds more than the dressing number plus two; never one it will not trade or one of its core (`coreOf`). `wants` from the man's value (50 or more "A 1st",
 * 20 or more "A 2nd", else "A pick"), a contender's first need ("A young F", "A young D", "A goalie"), a burden "Cap space".
 */
export function blockOf(st: LeagueState, clubId: string): BlockEntry[] {
  const c = clubIn(st, clubId);
  if (st.trade === undefined) return [];
  if (clubId === st.userClub) return st.trade.block.filter((id) => c.players.some((p) => p.id === id)).map((id) => ({ id, wants: 'Anything' }));
  const summer = st.offseason !== null;
  const dir = directionIn(st, clubId);
  const hold = untouchable(st, clubId), core = coreOf(st, clubId);
  const ending = summer ? nextSeasonLabel(st.season) : st.season;
  const men = c.players.filter((p) => p.contract !== null && !(summer && p.expiring === true) && canCover(st, p.id) && !hold.has(p.id) && !core.has(p.id) && !heldFor(st, p.id));
  const value = new Map(men.map((p) => [p.id, playerValue(st, clubId, p)] as const));
  const chosen = new Set<string>();
  if (dir === 'retooling' || dir === 'rebuilding') for (const p of men) if (p.contract!.through === ending && p.age >= 27) chosen.add(p.id);
  for (const p of men) if (value.get(p.id)! < 0) chosen.add(p.id);
  const count = { F: 0, D: 0, G: 0 };
  for (const p of c.players) if (p.expiring !== true && canCover(st, p.id)) count[groupOf(p.position)]++;
  for (const g of ['F', 'D', 'G'] as const) {
    if (count[g] <= GROUP_LIMIT[g]) continue;
    const low = men.filter((p) => groupOf(p.position) === g).sort((a, b) => value.get(a.id)! - value.get(b.id)! || (a.id < b.id ? -1 : 1))[0];
    if (low !== undefined) chosen.add(low.id);
  }
  const first = needsOf(st, clubId)[0];
  const want = (p: LeaguePlayer): string => {
    const v = value.get(p.id)!;
    if (v < 0) return 'Cap space';
    if (dir === 'contending' && first !== undefined && first !== 'picks') return first[0] === 'F' ? 'A young F' : first[0] === 'D' ? 'A young D' : 'A goalie';
    return v >= 50 ? 'A 1st' : v >= 20 ? 'A 2nd' : 'A pick';
  };
  return men.filter((p) => chosen.has(p.id)).sort((a, b) => value.get(b.id)! - value.get(a.id)! || (a.id < b.id ? -1 : 1)).map((p) => ({ id: p.id, wants: want(p) }));
}

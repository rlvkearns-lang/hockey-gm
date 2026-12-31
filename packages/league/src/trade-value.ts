/**
 * What an asset is worth, in points, to the team looking (trades). One function, `assetValue`, for a player, a prospect or a pick; the page may ask it only for the GM's own team
 * (`plainValue` is the same with every team's view taken out). A player is valued season by season on his contract (his worth less his cost, and what a good player is worth even
 * at a fair price), a pick by where it is expected to fall, a prospect by his public rank turned into a pick; each team's direction weighs this season against later ones.
 * Nothing here draws from a stream except a team's seeded error on another team's prospect (`trade:view:<season>:<team>`).
 */
import { draftYear } from './draft';
import { streamOf } from './growth';
import { careerOver, injuryFor } from './injuries';
import { firstYear, nextSeasonLabel } from './labels';
import { nextUpper, raiseOf, upperFor } from './market';
import { publicScore } from './prospects';
import { formFactor } from './trade-form';
import { TUNING } from './tuning';
import { standings } from './standings';
import { groupOf, marketShare, minimumHit, teamPays } from './value';
import type { Asset, Direction, LeaguePlayer, LeagueState, Need, OwnedPick, Prospect } from './types';

const T = TUNING.trade;
const NO_SUCH = 'Gone';
/** The team's average place in a draft round: the middle of 32. */
const MIDDLE = 16.5;
const SLOTS = ['F1', 'F2', 'D1', 'D2', 'G1', 'G2'] as const;
type Slot = (typeof SLOTS)[number];

/** Points at an overall slot of the draft: straight lines between the knots of `TUNING.trade.slots`, flat past the ends. */
function pointsAt(slot: number): number {
  const k = T.slots;
  if (slot <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    if (slot <= k[i]![0]) { const [x0, y0] = k[i - 1]!, [x1, y1] = k[i]!; return y0 + ((y1 - y0) * (slot - x0)) / (x1 - x0); }
  }
  return k[k.length - 1]![1];
}

/** For the parts of a value: `fair`: nothing for a price under or over his worth; `well`: his injury left out; `one`: his first season alone. */
type Only = { fair?: true; well?: true; one?: true; /** What his scoring does to his worth (`formFactor`), fading in later seasons. */ form?: number };

const surplusOf = (only: Only): number => (only.fair ? 0 : T.surplus);

const summerOf = (st: LeagueState): boolean => st.offseason !== null;

/** A player can change teams while out. He cannot fill a hole tonight. */
export const canCover = (st: LeagueState, id: string): boolean =>
  !st.health || summerOf(st) || !injuryFor(st, id);

/** A team waits through a few games before looking for outside help. */
const needsCover = (st: LeagueState, id: string): boolean =>
  !!st.health && !summerOf(st) && (injuryFor(st, id)?.missed.length ?? 0) >= 4;

// ---------------------------------------------------------------------------------------------------------------------
// The season
// ---------------------------------------------------------------------------------------------------------------------

const regularGames = new WeakMap<LeagueState['schedule'], number>();

/** The share of the regular season still to play: 1 in the summer, games left over games in the regular season, 0 once the playoffs begin. */
export function seasonShareLeft(st: LeagueState): number {
  if (summerOf(st)) return 1;
  if (st.phase !== 'regular') return 0;
  let total = regularGames.get(st.schedule);
  if (total === undefined) {
    total = 0;
    for (const g of st.schedule) if (g.round === undefined) total++;
    regularGames.set(st.schedule, total);
  }
  if (total === 0) return 1;
  let played = 0;
  for (const c of st.clubs) played += st.records[c.id]?.gp ?? 0;
  return Math.min(1, Math.max(0, 1 - played / (2 * total)));
}

/** This summer's draft has been made (every pick used, or the summer done): the picks of its year are gone. */
const draftOver = (st: LeagueState): boolean => st.draft !== undefined && st.draft !== null && (st.draft.done || st.draft.at >= st.draft.picks.length);

/** The year of the draft a pick placed now is first used in: this summer's until it is done, then the next one. */
const comingYear = (st: LeagueState): number => draftYear(st) + (draftOver(st) ? 1 : 0);

// ---------------------------------------------------------------------------------------------------------------------
// A player
// ---------------------------------------------------------------------------------------------------------------------

/** The upper limit of the first season counted: next season's in the summer until `settleCaps` has raised it, else this season's. */
function firstUpper(st: LeagueState): number {
  return summerOf(st) && st.market !== undefined && st.market.step !== 'done' ? nextUpper(st) : st.capLimits.upper;
}

/** The factor on his worth going from the age before to `age`. */
function ageStep(age: number): number {
  const A = T.age;
  if (age <= A.riseTo) return A.rise;
  if (age <= A.levelTo) return 1;
  if (age >= A.oldFrom) return A.oldFall;
  return A.fall;
}

/**
 * The weighted sum over the seasons his contract covers and, when it ends as an RFA, the seasons of control after it (until the one in which he is `TUNING.resign.ufaAge`); `q0` is what he
 * is worth a year now as a share of the upper limit. A season is `depth x max(0, q - replacement x min) + scarcity x max(0, q - star x min) + surplus x (q - cost)`; a control season is
 * at a fair price (cost = q, no surplus) times `control`. This season weighs `now x (playoffs + (1 - playoffs) x left)`, a later one `later x yearDiscount^y`. 0 with no season left.
 */
function seasons(st: LeagueState, p: LeaguePlayer, keep: number, q0: number, now: number, later: number, playoffs: number, only: Only = {}): number {
  const c = p.contract;
  // A man whose career is over is only his cap hit, until the summer takes him off the books.
  if (c === null) return 0;
  if (careerOver(st, p.id)) return -T.scale * surplusOf(only) * now * seasonShareLeft(st) * (c.capHit * (1 - keep)) / firstUpper(st);
  const summer = summerOf(st);
  const rfa = c.expiry === 'RFA';
  if (summer && p.expiring === true && !rfa) return 0;
  let label = summer ? nextSeasonLabel(st.season) : st.season;
  // In the summer an ending contract's seasons are all behind him (`expiring`): only the control seasons are left.
  const n = summer && p.expiring === true ? 0 : Math.max(0, firstYear(c.through) - firstYear(label) + 1);
  // Ages move only in `startNextSeason`: in the summer season y (0 = next season) is his age + 1 + y.
  const age0 = p.age + (summer ? 1 : 0);
  const total = rfa ? Math.max(n, TUNING.resign.ufaAge - age0) : n;
  if (total <= 0) return 0;
  const surplus = surplusOf(only);
  const upper = upperFor(st), minShare = minimumHit(upper) / upper;
  const base = firstUpper(st), left = seasonShareLeft(st);
  const form = only.form ?? 1;
  let rated = q0, sum = 0;
  for (let y = 0; y < (only.one ? 1 : total); y++) {
    if (y > 0) rated *= ageStep(age0 + y);
    const q = rated * (1 + (form - 1) * Math.pow(T.form.fade, y));
    const worth = T.depth * Math.max(0, q - T.replacement * minShare) + T.scarcity * Math.max(0, q - T.star * minShare);
    let year: number;
    if (y < n) {
      if (y > 0) label = nextSeasonLabel(label);
      const hit = c.years.find((x) => x.season === label)?.capHit ?? c.capHit;
      const cost = (hit * (1 - keep)) / (base * Math.pow(1 + raiseOf(st), y));
      year = worth + surplus * (q - cost);
      if (y === 0 && !summer && st.health && left > 0 && !only.well) {
        const out = injuryFor(st, p.id);
        if (out) {
          // Budget for a missed game initially, up to ten on a prolonged
          // absence. A buyer sees games missed, never the clearance date.
          // Deduct only this year's expected production, leaving salary,
          // later seasons and restricted rights at their full weight.
          const games = 2 * (regularGames.get(st.schedule) ?? 0) / st.clubs.length;
          const loss = Math.min(left, Math.min(10, out.missed.length + 1) / Math.max(1, games));
          sum -= now * (1 - playoffs) * loss * (worth + T.surplus * q);
        }
      }
    } else year = T.control * worth;
    sum += y === 0 ? now * (playoffs + (1 - playoffs) * left) * year : later * Math.pow(T.yearDiscount, y) * year;
  }
  return T.scale * sum;
}

/** The men of a team in a group (not `except`), best overall first. */
const groupMen = (st: LeagueState, clubId: string, group: 'F' | 'D' | 'G', except?: string): number[] =>
  (st.clubs.find((c) => c.id === clubId)?.players ?? []).filter((p) => groupOf(p.position) === group && p.id !== except && !needsCover(st, p.id)).map((p) => p.overall).sort((a, b) => b - a);

/** Every team's direction and needs for one state object (states are replaced, never edited: a value asked of an edited object reads the old numbers). */
type Read = { dirs: Record<string, Direction>; needs: Map<string, Need[]> };
const reads = new WeakMap<LeagueState, Read>();

/** The mean overall of a team's best twenty: the day-0 order of `sortDirections` (value.ts). */
const strengthOf = (c: { players: LeaguePlayer[] }): number => {
  const best = c.players.map((p) => p.overall).sort((a, b) => b - a).slice(0, 20);
  return best.reduce((s, x) => s + x, 0) / Math.max(1, best.length);
};

/**
 * Every team's direction as the trade engine reads it: the rank of `sortDirections` (value.ts) is a blend of the day-0 order (the mean overall of the best twenty, what the market uses with no
 * game played) and today's place in the standings, each team moving in a line from the first to the second over `paceGames` of its games (the idea of a pick's expected place); the same cut-offs
 * and the same young-or-old split below them. With every team past `paceGames` games it is the standings' own direction, and with none played the market's day-0 one.
 */
function directionsRead(st: LeagueState): Record<string, Direction> {
  const D = TUNING.market.direction;
  const ids = st.clubs.map((c) => c.id);
  const rows = standings(st);
  const now = new Map(rows.map((r, i) => [r.club, i + 1] as const));
  const gp = new Map(rows.map((r) => [r.club, r.gp] as const));
  const power = new Map(st.clubs.map((c) => [c.id, strengthOf(c)] as const));
  const day0 = new Map([...ids].sort((a, b) => power.get(b)! - power.get(a)! || (a < b ? -1 : 1)).map((id, i) => [id, i + 1] as const));
  const score = (id: string): number => {
    const f = Math.min(1, gp.get(id)! / T.paceGames);
    return (1 - f) * day0.get(id)! + f * now.get(id)!;
  };
  const order = [...ids].sort((a, b) => score(a) - score(b) || now.get(a)! - now.get(b)! || (a < b ? -1 : 1));
  const rank = new Map(order.map((id, i) => [id, i + 1] as const));

  let poolRank: Map<string, number> | null = null;
  if (st.prospects !== undefined) {
    const held = new Map<string, number[]>(ids.map((id) => [id, []]));
    for (const q of st.prospects) if (q.club !== null && held.has(q.club)) held.get(q.club)!.push(publicScore(st, q));
    const pool = new Map(ids.map((id) => [id, held.get(id)!.sort((a, b) => b - a).slice(0, 5).reduce((s, x) => s + x, 0) / 5] as const));
    const byPool = [...ids].sort((a, b) => pool.get(b)! - pool.get(a)! || (a < b ? -1 : 1));
    poolRank = new Map(byPool.map((id, i) => [id, i + 1] as const));
  }
  const out: Record<string, Direction> = {};
  for (const c of st.clubs) {
    const r = rank.get(c.id)!;
    if (r <= D.contendRank) { out[c.id] = 'contending'; continue; }
    if (r <= D.bubbleRank) { out[c.id] = 'bubble'; continue; }
    const weight = c.players.reduce((s, p) => s + p.overall, 0);
    const meanAge = weight === 0 ? 0 : c.players.reduce((s, p) => s + p.overall * p.age, 0) / weight;
    const young = meanAge < D.youngAge || (poolRank !== null && poolRank.get(c.id)! <= ids.length / 2);
    out[c.id] = young ? 'rebuilding' : 'retooling';
  }
  return out;
}

function readOf(st: LeagueState): Read {
  const known = reads.get(st);
  if (known !== undefined) return known;
  const dirs = directionsRead(st);
  const means = new Map(st.clubs.map((c) => [c.id, slotMeans(st, c.id)] as const));
  const needs = new Map<string, Need[]>(st.clubs.map((c) => [c.id, []]));
  for (const slot of SLOTS) {
    const order = st.clubs.map((c) => c.id).sort((a, b) => means.get(a)![slot] - means.get(b)![slot] || (a < b ? -1 : 1));
    for (let i = 0; i < 10 && i < order.length; i++) needs.get(order[i]!)!.push(slot);
  }
  for (const c of st.clubs) if (dirs[c.id] === 'rebuilding') needs.get(c.id)!.push('picks');
  const made = { dirs, needs };
  reads.set(st, made);
  return made;
}

/** A team's direction for this state object (cached with the needs). */
export function directionIn(st: LeagueState, clubId: string): Direction {
  const d = readOf(st).dirs[clubId];
  if (d === undefined) throw new Error('No such team');
  return d;
}

/** What makes up a man's value to a team, in points that add up to it: his rating over one season at a fair price, the seasons after it, his scoring, his price, an injury, the hole he fills. */
export type ValueParts = { total: number; rating: number; years: number; scoring: number; price: number; injury: number; need: number };
export function valueParts(st: LeagueState, clubId: string, p: LeaguePlayer): ValueParts {
  const d = directionIn(st, clubId), upper = upperFor(st);
  const rated = teamPays(st, clubId, d, p, upper) / upper, form = formFactor(st, p);
  const v = (q: number, only: Only): number => seasons(st, p, 0, q, T.now[d], T.later[d], T.playoffs[d], only);
  const rating = v(rated, { fair: true, well: true, one: true }), fair = v(rated, { fair: true, well: true }), scored = v(rated, { fair: true, well: true, form });
  const priced = v(rated, { well: true, form }), whole = v(rated, { form }), total = playerValue(st, clubId, p);
  return { total, rating, years: fair - rating, scoring: scored - fair, price: priced - scored, injury: whole - priced, need: total - whole };
}

/** What `keep` of his cap hit kept by the sender does is in the cost; a need he fills raises the whole for a contending or bubble team. */
export function playerValue(st: LeagueState, clubId: string, p: LeaguePlayer, keep = 0): number {
  const d = directionIn(st, clubId);
  const upper = upperFor(st);
  const q0 = teamPays(st, clubId, d, p, upper) / upper;
  const v = seasons(st, p, keep, q0, T.now[d], T.later[d], T.playoffs[d], { form: formFactor(st, p) });
  return (d === 'contending' || d === 'bubble') && fills(st, clubId, p) ? v * (1 + T.need) : v;
}

// ---------------------------------------------------------------------------------------------------------------------
// Needs
// ---------------------------------------------------------------------------------------------------------------------

/** The mean overall of the men who would fill a slot (a missing man counts 0): the top 6 F, the next 6, the top 4 D, the next 2, the best G, the second. */
function slotMeans(st: LeagueState, clubId: string): Record<Slot, number> {
  const f = groupMen(st, clubId, 'F'), d = groupMen(st, clubId, 'D'), g = groupMen(st, clubId, 'G');
  const mean = (list: number[], from: number, n: number): number => {
    let s = 0;
    for (let i = from; i < from + n; i++) s += list[i] ?? 0;
    return s / n;
  };
  return { F1: mean(f, 0, 6), F2: mean(f, 6, 6), D1: mean(d, 0, 4), D2: mean(d, 4, 2), G1: mean(g, 0, 1), G2: mean(g, 1, 1) };
}

/** The slots a team needs: among the 10 lowest of the league at the slot's mean overall, and `picks` when the team is rebuilding. */
export function needsOf(st: LeagueState, clubId: string): Need[] {
  const n = readOf(st).needs.get(clubId);
  if (n === undefined) throw new Error('No such team');
  return n.slice();
}

/** Whether he would dress in a slot the team needs: his place among the team's men of his group (without him) is in that slot. */
export function fills(st: LeagueState, clubId: string, p: LeaguePlayer): boolean {
  if (!canCover(st, p.id)) return false;
  const g = groupOf(p.position);
  const rank = groupMen(st, clubId, g, p.id).filter((o) => o > p.overall).length + 1;
  const slot: Slot | null = g === 'F' ? (rank <= 6 ? 'F1' : rank <= 12 ? 'F2' : null) : g === 'D' ? (rank <= 4 ? 'D1' : rank <= 6 ? 'D2' : null) : rank === 1 ? 'G1' : rank === 2 ? 'G2' : null;
  return slot !== null && (readOf(st).needs.get(clubId) ?? []).includes(slot);
}

// ---------------------------------------------------------------------------------------------------------------------
// A pick
// ---------------------------------------------------------------------------------------------------------------------

/** The overall number of a pick of the draft that is open (null when there is none for its year); throws `Gone` when it was used. */
function openOverall(st: LeagueState, pick: Pick<OwnedPick, 'year' | 'round' | 'original'>): number | null {
  const d = st.draft;
  if (d === undefined || d === null || d.year !== pick.year) return null;
  const at = d.picks.find((x) => x.round === pick.round && (x.from ?? x.club) === pick.original);
  if (at === undefined) return null;
  if (at.prospect !== null) throw new Error(NO_SUCH);
  return at.overall;
}

/** Last season's place of a team (1 = worst) from the last season in the history, or null with none: in the summer that entry is the season just finished. */
function lastPlace(st: LeagueState, id: string): number | null {
  const h = st.history[st.history.length - 1];
  if (h === undefined) return null;
  const order = h.clubs.slice().sort((a, b) => a.pts - b.pts || (a.id < b.id ? -1 : 1)).map((c) => c.id);
  const i = order.indexOf(id);
  return i < 0 ? null : i + 1;
}

/**
 * Where a pick is expected to fall, 1 to 224: the real overall once the draft is open; before that the round's 32 places for the original team. The start is last season's place pulled
 * half-way (`pull`) to the middle (the middle with no history); the coming draft's place moves from the start to this season's points pace (worst first) by `min(1, games / paceGames)`;
 * after the draft in the summer the start stands; each year further out is pulled half-way to the middle again.
 */
export function expectedSlot(st: LeagueState, pick: OwnedPick): number {
  const open = openOverall(st, pick);
  if (open !== null) return open;
  if (!st.clubs.some((c) => c.id === pick.original)) throw new Error(NO_SUCH);
  const last = lastPlace(st, pick.original);
  const start = last === null ? MIDDLE : MIDDLE + (last - MIDDLE) * (1 - T.pull);
  let place = start;
  if (!draftOver(st)) {
    const rows = st.clubs.map((c) => {
      const r = st.records[c.id];
      return { id: c.id, gp: r?.gp ?? 0, pct: r !== undefined && r.gp > 0 ? (2 * r.w + r.otl) / (2 * r.gp) : 0 };
    }).sort((a, b) => a.pct - b.pct || (a.id < b.id ? -1 : 1));
    const at = rows.findIndex((r) => r.id === pick.original);
    place = start + (at + 1 - start) * Math.min(1, rows[at]!.gp / T.paceGames);
  }
  const further = Math.max(0, pick.year - comingYear(st));
  return (pick.round - 1) * 32 + MIDDLE + (place - MIDDLE) * Math.pow(1 - T.pull, further);
}

/** Points at the pick's expected slot, discounted a year away, times the team's weight on later seasons. */
export function pickValue(st: LeagueState, clubId: string, pick: OwnedPick): number {
  return pickPoints(st, pick) * T.later[directionIn(st, clubId)];
}

function pickPoints(st: LeagueState, pick: OwnedPick): number {
  return pointsAt(expectedSlot(st, pick)) * Math.pow(T.pickYear, Math.max(0, pick.year - comingYear(st)));
}

// ---------------------------------------------------------------------------------------------------------------------
// A prospect
// ---------------------------------------------------------------------------------------------------------------------

const scores = new WeakMap<Prospect[], { sig: string; byId: Map<string, number>; rank: Map<string, number> }>();

/** His rank (1 = best) by the public's score among every prospect with a team; ties by id. */
function rankOf(st: LeagueState, pr: Prospect): number {
  const all = st.prospects ?? [];
  const sig = `${st.seed}:${st.season}:${all.length}`;
  let c = scores.get(all);
  if (c === undefined || c.sig !== sig) {
    const held = all.filter((q) => q.club !== null);
    const byId = new Map(held.map((q) => [q.id, publicScore(st, q)] as const));
    const order = [...byId.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    c = { sig, byId, rank: new Map(order.map(([id], i) => [id, i + 1] as const)) };
    scores.set(all, c);
  }
  const at = c.rank.get(pr.id);
  if (at !== undefined) return at;
  const mine = publicScore(st, pr);
  let better = 0;
  for (const [id, s] of c.byId) if (id !== pr.id && (s > mine || (s === mine && id < pr.id))) better++;
  return better + 1;
}

const prospectSlot = (st: LeagueState, pr: Prospect): number => 1 + (rankOf(st, pr) - 1) * T.prospectSlot;

/** The pick his rank is worth, times the team's weight on later seasons; 10% more to the team that holds him, and for any other a seeded error of up to 8% (`trade:view:<season>:<team>`). */
export function prospectValue(st: LeagueState, clubId: string, pr: Prospect): number {
  const base = pointsAt(prospectSlot(st, pr)) * T.later[directionIn(st, clubId)];
  if (pr.club === clubId) return base * T.ownProspect;
  const e = (streamOf(st.seed, pr.id, `trade:view:${st.season}:${clubId}`)() * 2 - 1) * 0.08;
  return base * (1 + e);
}

// ---------------------------------------------------------------------------------------------------------------------
// Any asset
// ---------------------------------------------------------------------------------------------------------------------

function playerOf(st: LeagueState, id: string): LeaguePlayer {
  for (const c of st.clubs) { const p = c.players.find((x) => x.id === id); if (p !== undefined) return p; }
  throw new Error(NO_SUCH);
}
function prospectOf(st: LeagueState, id: string): Prospect {
  const p = st.prospects?.find((x) => x.id === id);
  if (p === undefined) throw new Error(NO_SUCH);
  return p;
}
function pickOf(st: LeagueState, a: Extract<Asset, { kind: 'pick' }>): OwnedPick {
  const p = st.trade?.picks.find((x) => x.year === a.year && x.round === a.round && x.original === a.original);
  if (p === undefined) throw new Error(NO_SUCH);
  openOverall(st, p);
  return p;
}

/** What the team `clubId` thinks the asset is worth, in points. Throws `Gone` when it cannot be found (a man on no team, a pick not owned or already used). */
export function assetValue(st: LeagueState, clubId: string, a: Asset): number {
  if (a.kind === 'player') return playerValue(st, clubId, playerOf(st, a.id), a.keep ?? 0);
  if (a.kind === 'prospect') return prospectValue(st, clubId, prospectOf(st, a.id));
  return pickValue(st, clubId, pickOf(st, a));
}

/** The same for no team: weights of 1 on this season and later ones (this season without the playoffs' share), what the market pays (no team error), no need, no lift for a team's own prospect. */
export function plainValue(st: LeagueState, a: Asset): number {
  if (a.kind === 'player') {
    const p = playerOf(st, a.id);
    return seasons(st, p, a.keep ?? 0, marketShare(p, st), 1, 1, 0, { form: formFactor(st, p) });
  }
  if (a.kind === 'prospect') return pointsAt(prospectSlot(st, prospectOf(st, a.id)));
  return pickPoints(st, pickOf(st, a));
}

/**
 * The plain value of an asset the team `clubId` gets, with its own spring: a man's season now keeps that team's `playoffs` share of it (a team out of the race: 0, the plain value). Read by
 * the sanity check of an answer only, so a contender is not stopped from paying for a spring; prospects and picks are their plain values.
 */
export function springValue(st: LeagueState, clubId: string, a: Asset): number {
  if (a.kind !== 'player') return plainValue(st, a);
  const p = playerOf(st, a.id);
  return seasons(st, p, a.keep ?? 0, marketShare(p, st), 1, 1, T.playoffs[directionIn(st, clubId)], { form: formFactor(st, p) });
}

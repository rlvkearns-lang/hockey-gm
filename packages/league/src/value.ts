/**
 * The value model: what a player's cap hit should be as a share of the upper limit (fitted to the real contracts in the league
 * file, `TUNING.market`, `scripts/fit-market.ts`), what he asks, and what a team would pay. Reads a man's overall and his
 * shown potential (`state.shown`); never the hidden `dev`.
 */
import { streamOf } from './growth';
import { publicScore } from './prospects';
import { standings } from './standings';
import { TUNING } from './tuning';
import type { Direction, LeaguePlayer, LeagueState, Terms } from './types';

const M = TUNING.market;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const snap = (x: number): number => Math.round(x / M.round) * M.round;

/** The highest cap hit a deal may carry for an upper limit: `maxShare` of it, rounded down to `round`. */
export const maxHitOf = (upper: number): number => Math.floor((M.maxShare * upper) / M.round) * M.round;

/** The lower limit for an upper limit: `capLimits.lower` of it, rounded down to $100K. */
export const lowerOf = (upper: number): number => Math.floor((upper * TUNING.capLimits.lower) / 100_000) * 100_000;

/** G for a goalie, D for LD and RD, else F. */
export const groupOf = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');

/** Straight lines between knots, flat past the ends. */
function read(knots: readonly (readonly [number, number])[], x: number): number {
  if (x <= knots[0]![0]) return knots[0]![1];
  for (let i = 1; i < knots.length; i++) {
    if (x <= knots[i]![0]) { const [x0, y0] = knots[i - 1]!, [x1, y1] = knots[i]!; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  }
  return knots[knots.length - 1]![1];
}

/** The league minimum cap hit for an upper limit: `minShare` of it, rounded to `round`. */
export function minimumHit(upper: number): number {
  return snap(M.minShare * upper);
}

/** His shown potential as a number: the middle of the range when he is not locked and has one, else his overall. */
function shownPotential(p: LeaguePlayer, st: LeagueState): number {
  const s = st.shown[p.id];
  return s !== undefined && !s.locked && s.range !== null ? (s.range[0] + s.range[1]) / 2 : p.overall;
}

/** His fair yearly cap hit as a share of the upper limit (minShare..maxShare). `rfa`: priced as a restricted free agent. */
export function marketShare(p: LeaguePlayer, st: LeagueState, rfa = false): number {
  const x = p.overall + M.potential * Math.max(0, shownPotential(p, st) - p.overall);
  const base = read(M.curve[groupOf(p.position)], x);
  // A restricted man is paid a factor of the curve by overall (the factor already holds his youth); anyone else by his age.
  const share = rfa ? base * read(M.rfa, p.overall) : base * read(M.age, p.age);
  return clamp(share, M.minShare, M.maxShare);
}

/** `marketShare` in dollars for an upper limit: rounded to `round`, never under the minimum. */
export function marketHit(p: LeaguePlayer, st: LeagueState, upper: number, rfa = false): number {
  return clamp(snap(marketShare(p, st, rfa) * upper), minimumHit(upper), maxHitOf(upper));
}

/** The years he prefers this summer (seeded: `market:years:<season>`). */
export function preferredYears(p: LeaguePlayer, st: LeagueState): number {
  const r = streamOf(st.seed, p.id, 'market:years:' + st.season);
  const share = marketShare(p, st);
  let years: number;
  if (p.age >= 35) years = 1;
  else if (p.age >= 32) years = r() < 0.5 ? 1 : 2;
  else if (share >= 0.06 && p.age >= 24 && p.age <= 30) years = r() < 0.5 ? 6 : 7;
  else {
    // Longer for a higher share and a younger man.
    const lean = 0.5 * clamp((share - 0.01) / 0.05, 0, 1) + 0.5 * clamp((30 - p.age) / 8, 0, 1);
    years = 2 + Math.round(2 * clamp(0.6 * lean + 0.4 * r(), 0, 1));
  }
  return clamp(years, 1, M.maxYears.own);
}

/** What he asks this summer: his preferred years and market hit times his personal factor (seeded: `market:ask:<season>`). */
export function askOf(p: LeaguePlayer, st: LeagueState, upper: number, rfa = false): Terms {
  const years = preferredYears(p, st);
  const [lo, hi] = M.askSpread;
  const factor = lo + (hi - lo) * streamOf(st.seed, p.id, 'market:ask:' + st.season)();
  const market = marketHit(p, st, upper, rfa);
  // A step of `round` that stays inside the spread, then the league's limits.
  let ask = snap(market * factor);
  if (ask < market * lo) ask = Math.ceil((market * lo) / M.round) * M.round;
  if (ask > market * hi) ask = Math.floor((market * hi) / M.round) * M.round;
  return { years, capHit: clamp(ask, minimumHit(upper), maxHitOf(upper)) };
}

/** What an offer is worth to him a year: its cap hit less `yearCost` for each year away from `prefer`. */
export function worth(terms: Terms, prefer: number): number {
  return Math.round(terms.capHit * Math.max(0, 1 - M.yearCost * Math.abs(terms.years - prefer)));
}

/** The mean overall of a team's best twenty: the stand-in for points before a game is played. */
const strength = (players: LeaguePlayer[]): number => {
  const best = players.map((p) => p.overall).sort((a, b) => b - a).slice(0, 20);
  return best.reduce((s, x) => s + x, 0) / Math.max(1, best.length);
};

function sortDirections(st: LeagueState): Map<string, Direction> {
  const D = M.direction;
  const ids = st.clubs.map((c) => c.id);
  // Rank by points (standings: points, then fewer games, then the league's tie-breakers). With no game played, by the mean
  // overall of the best 20 players (ties by team id).
  const rows = standings(st);
  const played = rows.some((r) => r.gp > 0);
  const order = played
    ? rows.map((r) => r.club)
    : [...st.clubs].sort((a, b) => strength(b.players) - strength(a.players) || (a.id < b.id ? -1 : 1)).map((c) => c.id);
  const rank = new Map(order.map((id, i) => [id, i + 1]));

  // Prospect pool: the mean public score of a team's best five held prospects (fewer count as zeros), ranked among the teams.
  let poolRank: Map<string, number> | null = null;
  if (st.prospects !== undefined) {
    const held = new Map<string, number[]>(ids.map((id) => [id, []]));
    for (const q of st.prospects) if (q.club !== null && held.has(q.club)) held.get(q.club)!.push(publicScore(st, q));
    const score = new Map(ids.map((id) => [id, held.get(id)!.sort((a, b) => b - a).slice(0, 5).reduce((s, x) => s + x, 0) / 5]));
    const byPool = [...ids].sort((a, b) => score.get(b)! - score.get(a)! || (a < b ? -1 : 1));
    poolRank = new Map(byPool.map((id, i) => [id, i + 1]));
  }

  const out = new Map<string, Direction>();
  for (const c of st.clubs) {
    const r = rank.get(c.id)!;
    if (r <= D.contendRank) { out.set(c.id, 'contending'); continue; }
    if (r <= D.bubbleRank) { out.set(c.id, 'bubble'); continue; }
    const weight = c.players.reduce((s, p) => s + p.overall, 0);
    const meanAge = weight === 0 ? 0 : c.players.reduce((s, p) => s + p.overall * p.age, 0) / weight;
    const young = meanAge < D.youngAge || (poolRank !== null && poolRank.get(c.id)! <= ids.length / 2);
    out.set(c.id, young ? 'rebuilding' : 'retooling');
  }
  return out;
}

/** Every team's direction in one pass (computed from the state each call, nothing kept). */
export function directionsOf(st: LeagueState): Record<string, Direction> {
  return Object.fromEntries(sortDirections(st));
}

/** The team's direction from last season's points rank, the roster's overall-weighted mean age and its prospect pool. */
export function directionOf(st: LeagueState, clubId: string): Direction {
  const d = directionsOf(st)[clubId];
  if (d === undefined) throw new Error(`no team ${clubId}`);
  return d;
}

/** The most a team would pay him a year: market, bent by `direction`, with the team's own error (seeded: `market:view:<season>:<clubId>`). */
export function teamPays(st: LeagueState, clubId: string, direction: Direction, p: LeaguePlayer, upper: number, rfa = false): number {
  const D = M.direction;
  const wanted = (direction === 'contending' && p.age >= D.old) || (direction === 'rebuilding' && p.age <= D.young);
  const e = (streamOf(st.seed, p.id, 'market:view:' + st.season + ':' + clubId)() * 2 - 1) * M.teamError;
  return Math.round(marketHit(p, st, upper, rfa) * (wanted ? 1 + D.bend : 1) * (1 + e) * M.heat);
}

/**
 * Potential as the page shows it: stars, a tier, how sure, a range and per-attribute estimates. A pure function of the
 * player, his hidden values, his NHL games, the save's seed and the season label: the error is drawn from a named stream
 * on those, so it is the same all season and across reloads, and can differ next season. Nothing here hands the truth on.
 */
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { GOALIE_KIND, KIND_OF, gauss, rerate, streamOf } from './growth';
import { TUNING } from './tuning';
import type { Dev, LeaguePlayer, ShownPotential, StatBook, Tier } from './types';

const P = TUNING.potential;
const round1 = (x: number): number => Math.round(x * 10) / 10;
const nz = (x: number): number => x + 0;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const isG = (p: LeaguePlayer): boolean => p.position === 'G' && p.goalie !== null;

/** The age he stops being shown as growing: 26 for an early developer, 27 otherwise. */
export const lockAge = (dev: Dev): number => (dev.timing <= P.lock.timing ? P.lock.early : P.lock.late);

const attrKeys = (p: LeaguePlayer): readonly string[] => (isG(p) ? GOALIE_ATTRS : SKATER_ATTRS);
const attrValues = (p: LeaguePlayer): number[] => (isG(p) ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]));

/** His overall with every attribute at its hidden potential. */
export function potentialOverall(p: LeaguePlayer, dev: Dev): number {
  const keys = attrKeys(p);
  const at = (k: string, i: number): number => dev.pot[i] ?? 0;
  const q: LeaguePlayer = isG(p)
    ? { ...p, goalie: Object.fromEntries(keys.map((k, i) => [k, at(k, i)])) as LeaguePlayer['goalie'] }
    : { ...p, attrs: Object.fromEntries(keys.map((k, i) => [k, at(k, i)])) as LeaguePlayer['attrs'] };
  return rerate(q, dev).overall;
}

const ladderOf = (position: string): readonly (readonly [Tier, number])[] => (position === 'G' ? P.ladders.G : position === 'LD' || position === 'RD' ? P.ladders.D : P.ladders.F) as readonly (readonly [Tier, number])[];

/** The tier a shown overall earns for a position (C, LW and RW are forwards, LD and RD defence). */
export function tierOf(position: string, overall: number): Tier {
  const l = ladderOf(position);
  return (l.find(([, floor]) => overall >= floor) ?? l[l.length - 1]!)[0];
}

/** The game's one star scale (the same values as `starsOf` in apps/game/src/format.ts). */
export function starsOf(overall: number): number {
  const s = 0.5 + ((overall - P.starsFrom) * 4.5) / (P.starsTo - P.starsFrom);
  return nz(Math.min(5, Math.max(0.5, Math.round(s * 2) / 2)));
}

/** The error (one standard deviation, overall points) of this season's estimate. */
const errorOf = (age: number, games: number): number => Math.max(P.err.min, P.err.base - P.err.perYear * Math.max(0, age - 18) - (P.err.per82 * games) / 82);

/** The estimate for this season: truth plus an error that shrinks with age and NHL games; `prev` holds the tier within one step. */
export function showPotential(p: LeaguePlayer, dev: Dev, games: number, seed: number, season: string, prev?: ShownPotential): ShownPotential {
  if (p.age >= lockAge(dev)) return { stars: starsOf(p.overall), tier: tierOf(p.position, p.overall), sure: null, range: null, locked: true, pot: null };
  const err = errorOf(p.age, games);
  const r = streamOf(seed, p.id, `shown:${season}`);
  const z = gauss(r);
  const estimate = round1(clamp(Math.max(p.overall, potentialOverall(p, dev) + z * err), p.overall, 99));
  const keys = attrKeys(p), cur = attrValues(p);
  const pot = keys.map((k, i) => {
    const g = gauss(r);
    const kind = isG(p) ? GOALIE_KIND[k]! : KIND_OF[k]!;
    const truth = Math.max(cur[i]!, dev.pot[i] ?? cur[i]!);
    if (kind === 'fixed' || kind === 'durability') return nz(round1(cur[i]!));
    const e = err * P.attr.scale * (P.attr.shared * z + Math.sqrt(1 - P.attr.shared * P.attr.shared) * g);
    return nz(round1(clamp(truth + e, cur[i]!, 99)));
  });
  let tier = tierOf(p.position, estimate);
  if (prev !== undefined) {
    const names = ladderOf(p.position).map(([t]) => t);
    const at = names.indexOf(prev.tier), now = names.indexOf(tier);
    if (at >= 0 && now >= 0) tier = names[clamp(now, at - 1, at + 1)]!;
  }
  const sure = err < P.sure.high ? 'high' : err < P.sure.medium ? 'medium' : 'low';
  const lo = nz(round1(clamp(estimate - P.rangeErrors * err, p.overall, 99)));
  const hi = nz(round1(clamp(estimate + P.rangeErrors * err, Math.max(lo, p.overall), 99)));
  return { stars: starsOf(estimate), tier, sure, range: [lo, hi], locked: false, pot };
}

/** NHL games for the player: his real games in the league file plus the games played in this save (regular season and playoffs). */
export function gamesOf(p: LeaguePlayer, stats: { regular: StatBook; playoffs: StatBook }): number {
  const book = (b: StatBook): number => (isG(p) ? b.goalies[p.id]?.gp : b.skaters[p.id]?.gp) ?? 0;
  return (p.real?.gp ?? 0) + book(stats.regular) + book(stats.playoffs);
}

/** `shown` for every player of the state (growth on only). */
export function shownFor(st: { clubs: { players: LeaguePlayer[] }[]; dev: Record<string, Dev>; stats: { regular: StatBook; playoffs: StatBook }; seed: number; season: string }): Record<string, ShownPotential> {
  const out: Record<string, ShownPotential> = {};
  for (const c of st.clubs) for (const p of c.players) { const d = st.dev[p.id]; if (d !== undefined) out[p.id] = showPotential(p, d, gamesOf(p, st.stats), st.seed, st.season); }
  return out;
}

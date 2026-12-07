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
  // A save from before deking has one entry too few: the missing one reads as no room to grow (his rating as it stands).
  const cur = attrValues(p);
  const at = (k: string, i: number): number => dev.pot[i] ?? cur[i]!;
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

/** The rung of a tier name on this ladder, else on the ladder that holds it (clamped to this ladder's length); -1 for none. */
function rungOf(tier: Tier, ladder: readonly (readonly [Tier, number])[]): number {
  const here = ladder.findIndex(([t]) => t === tier);
  if (here >= 0) return here;
  for (const l of [P.ladders.F, P.ladders.D, P.ladders.G] as readonly (readonly (readonly [Tier, number])[])[]) {
    const i = l.findIndex(([t]) => t === tier);
    if (i >= 0) return Math.min(i, ladder.length - 1);
  }
  return -1;
}

/** The estimate for this season: truth plus an error that shrinks with age and NHL games; `prev` holds the tier within one step. */
export function showPotential(p: LeaguePlayer, dev: Dev, games: number, seed: number, season: string, prev?: ShownPotential): ShownPotential {
  if (p.age >= lockAge(dev)) return { stars: starsOf(p.overall), tier: tierOf(p.position, p.overall), sure: null, range: null, locked: true, pot: null };
  const err = errorOf(p.age, games);
  const r = streamOf(seed, p.id, `shown:${season}`);
  const z0 = gauss(r);
  const truth = potentialOverall(p, dev);
  let estimate = round1(clamp(Math.max(p.overall, truth + z0 * err), p.overall, 99));
  let z = z0;
  if (prev !== undefined) {
    const ladder = ladderOf(p.position);
    const natural = ladder.findIndex(([t]) => t === tierOf(p.position, estimate));
    const from = rungOf(prev.tier, ladder);
    if (from >= 0) {
      const rung = clamp(natural, from - 1, from + 1);
      if (rung !== natural) {
        const lo = ladder[rung]![1], hi = rung === 0 ? 99 : ladder[rung - 1]![1] - 0.1;
        // His current overall wins over the band: if he has already passed it, the tier follows him.
        estimate = round1(clamp(Math.max(clamp(estimate, lo, hi), p.overall), p.overall, 99));
        z = (estimate - truth) / err;
      }
    }
  }
  const tier = tierOf(p.position, estimate);
  const keys = attrKeys(p), cur = attrValues(p);
  const pot = keys.map((k, i) => {
    const g = gauss(r);
    const kind = isG(p) ? GOALIE_KIND[k]! : KIND_OF[k]!;
    const base = Math.max(cur[i]!, dev.pot[i] ?? cur[i]!);
    if (kind === 'fixed' || kind === 'durability') return nz(round1(cur[i]!));
    const e = err * P.attr.scale * (P.attr.shared * z + Math.sqrt(1 - P.attr.shared * P.attr.shared) * g);
    return nz(round1(clamp(base + e, cur[i]!, Math.max(99, cur[i]!))));
  });
  const sure = err < P.sure.high ? 'high' : err < P.sure.medium ? 'medium' : 'low';
  const lo = nz(round1(clamp(estimate - P.rangeErrors * err, p.overall, 99)));
  const hi = nz(round1(clamp(estimate + P.rangeErrors * err, Math.max(lo, p.overall), 99)));
  return { stars: starsOf(estimate), tier, sure, range: [lo, hi], locked: false, pot };
}

/** NHL games for the player: his real games in the league file plus the games played in this save (regular season and playoffs). */
export function gamesOf(p: LeaguePlayer, stats: { regular: StatBook; playoffs: StatBook }, before?: number): number {
  const book = (b: StatBook): number => (isG(p) ? b.goalies[p.id]?.gp : b.skaters[p.id]?.gp) ?? 0;
  return (before ?? p.real?.gp ?? 0) + book(stats.regular) + book(stats.playoffs);
}

/** `gamesBefore` of a new league (or a converted save): every player's games in the league file. */
export function initialGames(clubs: { players: LeaguePlayer[] }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of clubs) for (const p of c.players) out[p.id] = p.real?.gp ?? 0;
  return out;
}

/** `shown` for every player of the state (growth on only). */
export function shownFor(st: { clubs: { players: LeaguePlayer[] }[]; dev: Record<string, Dev>; stats: { regular: StatBook; playoffs: StatBook }; seed: number; season: string; gamesBefore?: Record<string, number> }): Record<string, ShownPotential> {
  const out: Record<string, ShownPotential> = {};
  for (const c of st.clubs) for (const p of c.players) { const d = st.dev[p.id]; if (d !== undefined) out[p.id] = showPotential(p, d, gamesOf(p, st.stats, st.gamesBefore?.[p.id]), st.seed, st.season); }
  return out;
}

/** The position group a player is ranked in: forwards, defence or goalies. */
const groupOf = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');

/**
 * The summer shift of the hidden potential (the owner's rule: potential can go up or down on a few factors). For every
 * player who will still be growing next season (younger than his lock age then), `d` is his rank among his position
 * group by production (points a game; goalies save percentage) minus his rank by overall, as a share of the group
 * (-1 to 1; 0 under `minGames`), and every `pot` moves by `skill * d` plus noise, never below the attribute and never
 * above max(99, the attribute). A player who will be locked gets `pot` equal to his attributes. A new Dev record (the
 * old one is not changed). `age` of the player is this season's: ages are made a year on at the next season's start.
 */
/**
 * d for every man with games: his rank among his position group by production minus his rank by overall, as a share of
 * the group. Men tied on production share the average of the ranks they cover (not an order by id).
 */
export function shiftScores(all: LeaguePlayer[], stats: { regular: StatBook }): Map<string, number> {
  const S = TUNING.offseason.shift;
  const production = (p: LeaguePlayer): number | null => {
    if (isG(p)) { const g = stats.regular.goalies[p.id]; return g === undefined || g.gp < S.minGames || g.sa === 0 ? null : g.sv / g.sa; }
    const s = stats.regular.skaters[p.id];
    return s === undefined || s.gp < S.minGames ? null : (s.g + s.a) / s.gp;
  };
  const d = new Map<string, number>();
  for (const group of ['F', 'D', 'G'] as const) {
    const men = all.filter((p) => groupOf(p.position) === group && production(p) !== null);
    const rank = (key: (p: LeaguePlayer) => number, ties: boolean): Map<string, number> => {
      const sorted = [...men].sort((a, b) => key(a) - key(b) || (a.id < b.id ? -1 : 1));
      const m = new Map<string, number>();
      for (let i = 0; i < sorted.length; ) {
        let j = i + 1;
        while (ties && j < sorted.length && key(sorted[j]!) === key(sorted[i]!)) j++;
        if (!ties) j = i + 1;
        for (let k = i; k < j; k++) m.set(sorted[k]!.id, (i + j - 1) / 2);
        i = j;
      }
      return m;
    };
    const byProd = rank((p) => production(p)!, true), byOverall = rank((p) => p.overall, false);
    for (const p of men) d.set(p.id, (byProd.get(p.id)! - byOverall.get(p.id)!) / men.length);
  }
  return d;
}

export function shiftPotential(clubs: { players: LeaguePlayer[] }[], dev: Record<string, Dev>, stats: { regular: StatBook }, seed: number, season: string): Record<string, Dev> {
  const S = TUNING.offseason.shift;
  const all = clubs.flatMap((c) => c.players).filter((p) => dev[p.id] !== undefined);
  const d = shiftScores(all, stats);
  const out: Record<string, Dev> = { ...dev };
  for (const p of all) {
    const dv = dev[p.id]!;
    const cur = attrValues(p);
    if (p.age + 1 >= lockAge(dv)) { out[p.id] = { ...dv, pot: cur.map((v) => nz(v)) }; continue; }
    const r = streamOf(seed, p.id, `potshift:${season}`);
    const move = S.skill * (d.get(p.id) ?? 0);
    const keys = attrKeys(p);
    out[p.id] = { ...dv, pot: dv.pot.map((x, i) => {
      const noise = (r() * 2 - 1) * S.noise;
      const v = cur[i] ?? x;
      // Only attributes that grow (legs, hands, body, head, goalie) move; aggression, fighting, compete, fortitude and durability keep their pot.
      const kind = isG(p) ? GOALIE_KIND[keys[i]!]! : KIND_OF[keys[i]!]!;
      if (!(kind in TUNING.growth.peak)) return x;
      return nz(round1(clamp(x + move + noise, v, Math.max(99, v))));
    }) };
  }
  return out;
}

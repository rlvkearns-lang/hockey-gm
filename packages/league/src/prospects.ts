import { summerSize } from './size';
/**
 * Prospects: the real drafted players at the start (one each, rights with the team that picked him), a generated draft
 * class each season in the real shares, a season line that moves month by month, and the staff's noisy estimate of each
 * prospect. A prospect's `level` and `ceil` are hidden: only this package reads them, and the page gets
 * `prospectFacts` (everything else) and `estimate` (stars, a range, how sure, a role). Every draw has a stream of its
 * own (labels start with "prospect", "class" or "pool"): nothing here reads a stream the league already reads.
 */
import { gauss, streamOf } from './growth';
import { firstYear, nextSeasonLabel } from './labels';
import { BIRTHPLACES, JOINT, NA_JUNIOR, OTHER_COUNTRIES, TEAMS, displayLeague, displayTeam, gradeOfLeague, shareKeyOf, type Grade } from './places';
import { addGames, seasonGames } from './games';
import { makeupOf } from './makeup';
import { drawNameFrom, poolFor } from './names';
import { starsOf } from './potential';
import { staffCeil } from './scouting';
import { RULES, factorOf, ruleOf } from './rules';
import { TUNING } from './tuning';
import type { Alumnus, ClubState, Estimate, LeagueState, Prospect, ProspectFacts, ProspectLine, ProspectsFile } from './types';
import { dayNumber, dateOf, hashString, mix32, rng } from './util';

export type { Estimate, Prospect, ProspectFacts, ProspectLine };
const P = TUNING.prospects;
const round1 = (x: number): number => Math.round(x * 10) / 10;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
type Shares = ProspectsFile['shares'];

/** Whole years on September 15 of the season's first year. */
function ageOn(born: string, year: number): number {
  const [y, m, d] = born.split('-').map(Number) as [number, number, number];
  return year - y - (m > 9 || (m === 9 && d > 15) ? 1 : 0);
}
export const prospectAge = (p: Prospect, season: string): number => ageOn(p.born, firstYear(season));
/** The age a person reads: never younger than his age on September 15 of his draft year (a draft board lists draft-year age). Display only. */
export const shownAge = (p: Prospect, season: string): number => Math.max(prospectAge(p, season), ageOn(p.born, p.year));
/** A real prospect's id is his NHL id: all digits. */
export const isRealProspect = (p: Prospect): boolean => /^\d+$/.test(p.id);
export const leagueGrade = (league: string): Grade => gradeOfLeague(league);
/** Everything the page may read of a prospect: his facts without the hidden `level` and `ceil`. */
export function prospectFacts(p: Prospect): ProspectFacts {
  const { level: _level, ceil: _ceil, ...facts } = p;
  return facts;
}

const groupOf = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');

// ---------------------------------------------------------------------------------------------------------------------
// Draws

function shuffle<T>(a: T[], r: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** `n` keys in the shares' proportions (largest remainder, so the shares are met to within one player), in random order. */
function quota<K>(list: readonly (readonly [K, number])[], n: number, r: () => number): K[] {
  const total = list.reduce((s, [, w]) => s + w, 0);
  if (total <= 0 || list.length === 0) throw new Error('prospects: shares are empty');
  const exact = list.map(([, w]) => (w / total) * n);
  const counts = exact.map(Math.floor);
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k++, left--) counts[order[k % order.length]![1]]!++;
  const out: K[] = [];
  list.forEach(([key], i) => { for (let c = 0; c < counts[i]!; c++) out.push(key); });
  return shuffle(out, r);
}

function pickWeighted<T>(list: readonly (readonly [T, number])[], r: () => number): T {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [t, w] of list) { x -= w; if (x < 0) return t; }
  return list[list.length - 1]![0];
}

/** The ceiling a true rank earns: the curve, straight lines between its points. */
export function ceilAtRank(rank: number): number {
  const c = P.ceilAt;
  if (rank <= c[0]![0]) return c[0]![1];
  for (let i = 1; i < c.length; i++) {
    const [x1, y1] = c[i]!, [x0, y0] = c[i - 1]!;
    if (rank <= x1) return y0 + ((y1 - y0) * (rank - x0)) / (x1 - x0);
  }
  return c[c.length - 1]![1];
}

/** The ready draw: a skater with a ceiling of `gap.ready.ceil` or more has `gap.ready.chance` of arriving nearly ready (his own `prospect:ready` stream): the stream after the draw when it fired, else null. Goalies are left out (R.13: a ready goalie went too high in the draft). */
function readyStream(seed: number, id: string, ceil: number, position: string): (() => number) | null {
  const R = P.gap.ready;
  if (position === 'G' || ceil < R.ceil) return null;
  const q = streamOf(seed, id, 'prospect:ready');
  return q() < R.chance ? q : null;
}
/** True when the ready draw fired for him (so a scout does not call him slow to develop: report.ts). */
export const isReady = (seed: number, id: string, ceil: number, position: string): boolean => readyStream(seed, id, ceil, position) !== null;

/** His level at `age`: the ceiling less a gap that closes with age at his own speed (a hash of the seed and his id; never stored). */
export function levelAt(seed: number, id: string, ceil: number, age: number, position: string): number {
  const r = streamOf(seed, id, 'prospect:level');
  let gap = Math.max(P.gap.min, P.gap.mean + P.gap.sd * gauss(r));
  // A few of the best arrive nearly ready: a draw of its own, so every other prospect's usual gap and speed are untouched.
  const R = P.gap.ready, q = readyStream(seed, id, ceil, position);
  if (q !== null) gap = R.gap[0] + (R.gap[1] - R.gap[0]) * q();
  const speed = 0.7 + 0.6 * r();
  const closed = clamp(P.close * speed * (age - 18), -0.2, 1);
  return round1(clamp(ceil - gap * (1 - closed), 30, 99));
}

type Body = {
  name: string; position: string; shoots: 'L' | 'R'; born: string; country: string; birthplace: string; height: number; weight: number;
  team: string; league: string;
};

/**
 * `n` bodies as if from the draft of `year` (their ages are on September 15 of that year, in the shares' ages): country,
 * position and age are quotas of the shares; a country's league follows from the shares by iterative proportional
 * fitting of the country-by-league table of the real picks (so countries and leagues both meet their shares); then a name
 * from his country's pool, a birthplace, a team of his league, height and weight together, the side he shoots.
 */
function draw(seed: number, label: string, year: number, n: number, shares: Shares, taken: Set<string>): Body[] {
  const r = rng(mix32(seed) ^ hashString(label));
  const countryKeys = shares.countries.map(([k]) => k);
  const leagueKeys = shares.leagues.map(([k]) => k);
  const colOf = (raw: string): string => (leagueKeys.includes(raw) ? raw : 'Other');
  // Entries of each share key: [code, raw league, weight].
  const entries = new Map<string, [string, string, number][]>(countryKeys.map((k) => [k, []]));
  for (const [code, list] of Object.entries(JOINT)) {
    const key = shareKeyOf(code);
    if (!entries.has(key)) continue;
    for (const [raw, w] of list) entries.get(key)!.push([code, raw, w]);
  }
  const a = new Map<string, Map<string, number>>();
  for (const k of countryKeys) {
    const row = new Map<string, number>(leagueKeys.map((c) => [c, 0]));
    for (const [, raw, w] of entries.get(k)!) row.set(colOf(raw), (row.get(colOf(raw)) ?? 0) + w);
    a.set(k, row);
  }
  const rowT = new Map(shares.countries), colT = new Map(shares.leagues);
  for (let it = 0; it < 200; it++) {
    for (const k of countryKeys) {
      const row = a.get(k)!;
      const s = [...row.values()].reduce((x, y) => x + y, 0);
      if (s > 0) for (const c of leagueKeys) row.set(c, row.get(c)! * (rowT.get(k)! / s));
    }
    for (const c of leagueKeys) {
      const s = countryKeys.reduce((x, k) => x + a.get(k)!.get(c)!, 0);
      if (s > 0) for (const k of countryKeys) a.get(k)!.set(c, a.get(k)!.get(c)! * (colT.get(c)! / s));
    }
  }
  const countries = quota(shares.countries, n, r);
  const cols: string[] = new Array<string>(n);
  for (const k of countryKeys) {
    const idx = countries.flatMap((c, i) => (c === k ? [i] : []));
    if (idx.length === 0) continue;
    const row = a.get(k)!;
    const dist: [string, number][] = [...row.entries()];
    const got = quota(dist.some(([, w]) => w > 0) ? dist : (shares.leagues as [string, number][]), idx.length, r);
    idx.forEach((i, j) => { cols[i] = got[j]!; });
  }
  const positions = quota(shares.positions, n, r);
  const ages = quota(shares.ages, n, r);
  const out: Body[] = [];
  for (let i = 0; i < n; i++) {
    const key = countries[i]!, col = cols[i]!;
    const row = entries.get(key)!;
    let match = row.filter(([, raw]) => colOf(raw) === col);
    if (match.length === 0) match = row;
    const pick = match.length === 0 ? (['OTHER', col, 1] as [string, string, number]) : pickWeighted(match.map((e) => [e, e[2]] as const), r);
    let code = pick[0];
    if (code === 'OTHER') code = key === 'Other' ? OTHER_COUNTRIES[0]![0] : key;
    const raw = pick[1];
    const teams = TEAMS[raw] ?? [raw];
    const team = displayTeam(teams[Math.floor(r() * teams.length)]!, raw);
    const places = BIRTHPLACES[code] ?? [''];
    const birthplace = places[Math.floor(r() * places.length)]!;
    const name = drawNameFrom(r, poolFor(code), taken);
    taken.add(name);
    const position = positions[i]!;
    const b = P.build[position as keyof typeof P.build] as readonly number[] | undefined ?? P.build.C;
    const z1 = gauss(r), z2 = gauss(r);
    const height = clamp(Math.round(b[0]! + b[1]! * z1), 64, 80);
    const weight = clamp(Math.round(b[2]! + b[3]! * (P.build.r * z1 + Math.sqrt(1 - P.build.r ** 2) * z2)), 140, 250);
    const shoots = r() < (P.shootsLeft[position as keyof typeof P.shootsLeft] ?? 0.5) ? 'L' : 'R';
    const age = ages[i]!;
    const first = dayNumber(`${year - age - 1}-09-16`), last = dayNumber(`${year - age}-09-15`);
    const born = dateOf(first + Math.floor(r() * (last - first + 1)));
    out.push({ name, position, shoots, born, country: code, birthplace, height, weight, team, league: displayLeague(raw) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Where he plays now

/** A man aged 20 or more in a North American junior league whose rights are held plays in the AHL, under his NHL team's name. */
function placed(p: Prospect, year: number, clubs: readonly { id: string; name: string }[]): Prospect {
  if (p.club === null || !NA_JUNIOR.has(p.league) || ageOn(p.born, year) < 20) return p;
  return { ...p, league: 'AHL', team: clubs.find((c) => c.id === p.club)?.name ?? 'AHL' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Seeding

const namesOf = (clubs: readonly ClubState[], alumni?: Record<string, Alumnus>, file?: ProspectsFile): Set<string> => {
  const s = new Set<string>();
  for (const c of clubs) for (const p of c.players) s.add(p.name);
  for (const a of Object.values(alumni ?? {})) s.add(a.name);
  for (const p of file?.players ?? []) s.add(p.name);
  return s;
};

/** One real prospect per real player in the file (rights with his drafting team), or, with no file, a generated pool for each team. `year`: the draft year of the first class (the season starts the year before). */
export function seedProspects(file: ProspectsFile | undefined, clubs: ClubState[], seed: number, year: number): Prospect[] {
  const now = year - 1;
  if (file !== undefined) {
    return file.players.map((rp) => {
      const id = String(rp.nhlId);
      const rank = ceilAtRank(rp.pick) + P.ceilSd * gauss(streamOf(seed, id, 'prospect:ceil')) - P.stale * Math.max(0, now - rp.year);
      const ceil = round1(clamp(rank, 40, 99));
      const p: Prospect = {
        id, name: rp.name, position: rp.position, shoots: rp.shoots, born: rp.born, country: rp.country, birthplace: rp.birthplace,
        height: rp.height, weight: rp.weight, team: displayTeam(rp.team, rp.league), league: displayLeague(rp.league),
        club: rp.club, year: rp.year, picked: [rp.round, rp.pick], level: levelAt(seed, id, ceil, ageOn(rp.born, now), rp.position), ceil, lines: [],
      };
      return placed(p, now, clubs);
    });
  }
  return pool(clubs, seed, year, namesOf(clubs));
}

/** A generated pool: `pool.perTeam` for each team, from its last four drafts (the picks spread over rounds 1 to 7, the early ones kept). */
function pool(clubs: readonly ClubState[], seed: number, year: number, taken: Set<string>): Prospect[] {
  const total = P.pool.perTeam * clubs.length, now = year - 1;
  const out: Prospect[] = [];
  let count = 0;
  for (let k = 0; k < 4; k++) {
    const d = year - 1 - k;
    const t = Math.floor(total / 4) + (k < total % 4 ? 1 : 0);
    // Aged 18 to 22 now: a man drafted `k` drafts ago was at most 22 - k at his draft.
    const shares = TUNING.prospects.fallbackShares as unknown as Shares;
    const bodies = draw(seed, `pool:${d}`, d, t, { ...shares, ages: shares.ages.filter(([age]) => age + k <= 22) }, taken);
    const r = rng(mix32(seed) ^ hashString(`poolpick:${d}`));
    const overall = shuffle(bodies.map((_, j) => 1 + Math.floor((224 * (j + 0.5)) / t)), r);
    bodies.forEach((b, j) => {
      const id = `p${d}-${j + 1}`, o = overall[j]!;
      const ceil = round1(clamp(ceilAtRank(o) + P.ceilSd * gauss(r), 40, 99));
      const club = clubs[(count++) % clubs.length]!;
      out.push(placed({ id, ...b, club: club.id, year: d, picked: [Math.ceil(o / 32), o], level: levelAt(seed, id, ceil, ageOn(b.born, now), b.position), ceil, lines: [] }, now, clubs));
    });
  }
  return out;
}

/** A skater's drawn size shifted by his primary style (`TUNING.prospects.build.byStyle`), held to the style's floor and the limits; a goalie's is untouched. No draw of its own. */
function sizeByStyle(seed: number, p: { id: string; position: string; ceil: number }, b: { height: number; weight: number }): { height: number; weight: number } {
  const style = makeupOf(p, seed).primary;
  if (style === null) return { height: b.height, weight: b.weight };
  const [dh, dw] = P.build.byStyle[style] ?? [0, 0], [fh, fw] = P.build.floor[style] ?? [0, 0];
  return { height: clamp(Math.max(Math.round(b.height + dh), fh), 64, 80), weight: clamp(Math.max(Math.round(b.weight + dw), fw), 140, 250) };
}

/** What a strong or a weak class adds at a rank: all of it in the first round, a quarter of it at the end. */
const liftAt = (lift: number, rank: number): number => lift * (rank <= 32 ? 1 : Math.max(0.25, 1 - (0.75 * (rank - 32)) / 192));

/** The points this league's rule puts on the class of `year` (rules.ts): its own number, or with a different class each year a draw for that year. */
export function classLift(st: Pick<LeagueState, 'rules' | 'health' | 'seed'>, year: number): number {
  const lift = RULES.draft[ruleOf(st, 'draft')];
  return lift ?? clamp(1.7 * gauss(streamOf(st.seed, 'class', `prospect:strength:${year}`)), -3, 3);
}

/** The class of the draft of `year`: `classSize` generated players in the shares, none with a name in `taken`. */
export function makeClass(seed: number, year: number, shares: Shares | undefined, taken: Set<string>, lift = 0): Prospect[] {
  const n = P.classSize;
  const bodies = draw(seed, `class:${year}`, year, n, shares ?? (P.fallbackShares as unknown as Shares), new Set(taken));
  const r = rng(mix32(seed) ^ hashString(`classrank:${year}`));
  const ranks = shuffle(bodies.map((_, i) => i + 1), r);
  const ceils = bodies.map((_, i) => round1(clamp(ceilAtRank(ranks[i]!) + liftAt(lift, ranks[i]!) + P.ceilSd * gauss(r), 40, 99)));
  // The ceilings are handed out best first by a weighted draw among the members left, by league grade and rank band (a stream of its own): the draws above are unchanged.
  const hand = rng(mix32(seed) ^ hashString(`classhand:${year}`));
  const left = bodies.map((_, i) => i);
  const given = new Array<number>(bodies.length).fill(0);
  ceils.slice().sort((a, b) => b - a).forEach((c, k) => {
    const band = P.rankByGrade.find((x) => k + 1 <= x.to) ?? P.rankByGrade[P.rankByGrade.length - 1]!;
    const w: number[] = left.map((i) => band[gradeOfLeague(bodies[i]!.league)]);
    const total = w.reduce((s, x) => s + x, 0);
    let j = left.length - 1;
    if (total > 0) { let x = hand() * total; for (let m = 0; m < left.length; m++) { x -= w[m]!; if (x < 0) { j = m; break; } } } else j = Math.floor(hand() * left.length);
    given[left[j]!] = c;
    left.splice(j, 1);
  });
  return bodies.map((b, i) => {
    const id = `p${year}-${i + 1}`;
    const ceil = given[i]!;
    return { id, ...b, ...sizeByStyle(seed, { id, position: b.position, ceil }, b), club: null, year, picked: null, level: levelAt(seed, id, ceil, ageOn(b.born, year - 1), b.position), ceil, lines: [] };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The season's line

/** Where each prospect plays in `season` (the AHL rule); the same list when nothing moved. */
export function refreshPlaces(list: Prospect[], season: string, clubs: readonly { id: string; name: string }[]): Prospect[] {
  const Y = firstYear(season);
  return list.map((p) => placed(p, Y, clubs));
}

/** Each prospect's line for this season moves on by `share` of a season (a monthly growth step calls it); where he plays is refreshed too. Never goes back. */
export function prospectMonth(st: LeagueState, share: number): Prospect[] {
  const Y = firstYear(st.season);
  return (st.prospects ?? []).map((q) => {
    const p = placed(q, Y, st.clubs);
    const last = p.lines[p.lines.length - 1];
    const has = last !== undefined && last[0] === Y;
    const gp = has ? last[2] : 0;
    const add = Math.max(1, Math.round(seasonGames(p) * share));
    const line = addGames(p, st.seed, st.season, gp, add, has ? last : undefined);
    return { ...p, lines: has ? [...p.lines.slice(0, -1), line] : [...p.lines, line] };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// What the staff thinks

/**
 * His ceiling as `viewer` reads it, before rounding: the truth plus an error of `sd = err x spread`, where `err` (age, league grade) is the half-width of the shown range.
 * The error is made of a draw every viewer shares (one for the prospect: the consensus) and the viewer's own; the public view has only the shared part and a range
 * that much tighter. Both draws are fixed for a prospect: only `sd` shrinks with age.
 */
export function estimatedCeil(p: Prospect, viewer: string, seed: number, season: string): { value: number; err: number } {
  const E = P.estimate;
  const age = prospectAge(p, season);
  const base = Math.max(E.floor, E.errAt18 - E.perYear * (age - 18)) * E.seen[gradeOfLeague(p.league)];
  const shared = gauss(streamOf(seed, p.id, 'prospect:est:all'));
  if (viewer === 'public') return { value: clamp(p.ceil + base * E.spread * E.shared * shared, 30, 99), err: base * E.shared };
  const own = gauss(streamOf(seed, p.id, `prospect:est:${viewer}`));
  return { value: clamp(p.ceil + base * E.spread * (E.shared * shared + E.own * own), 30, 99), err: base };
}

export function roleOf(position: string, ceil: number): string {
  if (ceil >= P.roles.franchise) return 'Franchise player';
  const ladder = P.roles[groupOf(position)] as readonly (readonly [number, string])[];
  return ladder.find(([from]) => ceil >= from)?.[1] ?? 'Long shot';
}

/** The viewer's estimate of his ceiling: stars, a range of one error each way, how sure (5 best), and a role. Nothing here hands the truth on. */
export function estimate(p: Prospect, viewer: string, seed: number, season: string): Estimate {
  const { value, err } = estimatedCeil(p, viewer, seed, season);
  const S = P.estimate.sure;
  const sure = err <= S[0] ? 5 : err <= S[1] ? 4 : err <= S[2] ? 3 : err <= S[3] ? 2 : 1;
  return { stars: starsOf(value), range: [Math.round(clamp(value - err, 0, 99)), Math.round(clamp(value + err, 0, 99))], sure, role: roleOf(p.position, value) };
}

/** A goalie's blended score with only `keep` of what is above `from` counted (`TUNING.draft.goalieTop`); a skater's score never goes through it. */
export const goalieSqueeze = (score: number): number => {
  const { from, keep } = TUNING.draft.goalieTop;
  return score > from ? from + keep * (score - from) : score;
};

/** The public's score for ordering a prospect: 0.8 x his estimated ceiling + 0.2 x his level; a goalie's blend is squeezed at the top, then eased down. */
export const publicScore = (st: Pick<LeagueState, 'seed' | 'season'>, p: Prospect): number => {
  const blend = 0.8 * estimatedCeil(p, 'public', st.seed, st.season).value + 0.2 * p.level;
  return p.position === 'G' ? goalieSqueeze(blend) - TUNING.draft.goalieEase : blend;
};

/** The class of `year`, best first by the public's view (`publicScore`; ties by id). */
export function publicRank(st: LeagueState, year: number): string[] {
  return (st.prospects ?? []).filter((p) => p.year === year).map((p) => [p.id, publicScore(st, p)] as const).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id);
}

// ---------------------------------------------------------------------------------------------------------------------
// Saves

export const PROSPECT_KEYS = ['id', 'name', 'position', 'shoots', 'born', 'country', 'birthplace', 'height', 'weight', 'team', 'league', 'club', 'year', 'picked', 'level', 'ceil', 'lines'] as const;

/** The saved form: one list of keys, then one array of values a prospect. */
export function prospectRows(list: Prospect[]): { keys: readonly string[]; rows: unknown[][] } {
  return { keys: PROSPECT_KEYS, rows: list.map((p) => PROSPECT_KEYS.map((k) => p[k])) };
}

/** Prospects from a save: rows (`{ keys, rows }`) or plain objects; returns undefined when the save has none and throws for anything else. */
export function prospectsFromSaved(x: unknown): Prospect[] | undefined {
  if (x === undefined) return undefined;
  if (Array.isArray(x)) return x as Prospect[];
  if (typeof x === 'object' && x !== null && Array.isArray((x as { keys?: unknown }).keys) && Array.isArray((x as { rows?: unknown }).rows)) {
    const { keys, rows } = x as { keys: string[]; rows: unknown[][] };
    return rows.map((row) => Object.fromEntries(keys.map((k, i) => [k, row[i]])) as unknown as Prospect);
  }
  throw new Error('damaged save: prospects is not a list');
}

/**
 * A state with its league players' (and alumni's) draft slots filled from the file where they have none, and, for a state
 * with growth on and no `prospects`, a pool for each team (the real picks when a file is given) and the next draft's class.
 */
export function withProspects(state: LeagueState, file?: ProspectsFile): LeagueState {
  let out = state;
  if (file !== undefined) {
    const slot = (nhlId: number) => file.drafted[String(nhlId)];
    const miss = out.clubs.some((c) => c.players.some((p) => p.drafted === undefined && slot(p.nhlId) !== undefined))
      || Object.values(out.alumni ?? {}).some((a) => a.drafted === undefined && a.nhlId !== 0 && slot(a.nhlId) !== undefined);
    if (miss) {
      out = {
        ...out,
        clubs: out.clubs.map((c) => ({ ...c, players: c.players.map((p) => (p.drafted === undefined && slot(p.nhlId) !== undefined ? { ...p, drafted: slot(p.nhlId)! } : p)) })),
        ...(out.alumni === undefined ? {} : { alumni: Object.fromEntries(Object.entries(out.alumni).map(([id, a]) => [id, a.drafted === undefined && a.nhlId !== 0 && slot(a.nhlId) !== undefined ? { ...a, drafted: slot(a.nhlId)! } : a])) }),
      };
    }
  }
  if (out.prospects === undefined && out.growth) {
    const year = firstYear(out.season) + 1;
    // Real names only where the years line up: the file's own season; any other season gets a generated pool.
    const real = seedProspects(file !== undefined && firstYear(out.season) === file.through ? file : undefined, out.clubs, out.seed, year);
    const taken = namesOf(out.clubs, out.alumni, file);
    for (const p of real) taken.add(p.name);
    out = { ...out, prospects: [...real, ...makeClass(out.seed, year, file?.shares, taken)] };
  }
  return out;
}

/** The names already used: the league's players, alumni and every prospect. */
export function takenNames(st: Pick<LeagueState, 'clubs' | 'alumni' | 'prospects'>): Set<string> {
  const s = namesOf(st.clubs, st.alumni);
  for (const p of st.prospects ?? []) s.add(p.name);
  return s;
}

/** The league's draft slots for new leagues: `drafted` set on every player the file names. */
export function withDraftSlots(clubs: ClubState[], file: ProspectsFile): ClubState[] {
  return clubs.map((c) => ({ ...c, players: c.players.map((p) => (file.drafted[String(p.nhlId)] !== undefined ? { ...p, drafted: file.drafted[String(p.nhlId)]! } : p)) }));
}

// ---------------------------------------------------------------------------------------------------------------------
// The summer step

/**
 * One summer for every prospect with rights: his level closes a share of the gap to his ceiling (`TUNING.prospects.grow`), with luck from his own stream
 * (id, season); a bad year may lower his ceiling a little, and a late bloom may raise it (`grow.bloom`: the only way it rises). Then the ones who would be `release` years old next season leave, and
 * so do those of `keep.age` or older whose own team's estimate of his ceiling is under `keep.below` (the user's team reads it as its staff does: the scouts' blend when one has seen him, else the public estimate). The class's unpicked members are left as they are.
 */
export function growProspects(st: LeagueState): Prospect[] {
  const G = P.grow, T = TUNING.growth.timing;
  const next = nextSeasonLabel(st.season), speed = factorOf(st, 'growth');
  const out: Prospect[] = [];
  for (const p of st.prospects ?? []) {
    if (p.club === null) { out.push(p); continue; }
    const age = prospectAge(p, st.season);
    const timing = clamp(Math.round(gauss(streamOf(st.seed, p.id, 'prospect-grow:timing')) * T.sd * 2) / 2, -T.limit, T.limit);
    const z = gauss(streamOf(st.seed, p.id, `prospect-grow:${st.season}`));
    const share = speed * Math.max(G.min, G.at18 - G.fall * (age - 18 - timing)) * Math.max(0, 1 + G.luckSd * z);
    let ceil = z < -1 ? round1(Math.max(p.level, p.ceil - Math.min(G.slip.most, G.slip.per * (-z - 1)))) : p.ceil;
    // A late bloom (the one way a ceiling rises): a man who will be 19 to 22 next season, on a stream of its own.
    const nextAge0 = ageOn(p.born, firstYear(next));
    if (nextAge0 >= 19 && nextAge0 <= 22) {
      const r = streamOf(st.seed, p.id, `prospect-grow:bloom:${st.season}`);
      if (r() < G.bloom.chance) ceil = Math.max(ceil, round1(Math.min(G.bloom.top, ceil + G.bloom.min + (G.bloom.max - G.bloom.min) * r())));
    }
    const level = round1(Math.min(ceil, p.level + Math.max(0, ceil - p.level) * Math.min(1, share)));
    const q: Prospect = { ...p, ...summerSize(st.seed, p.id, age, p.height, p.weight), level, ceil };
    const nextAge = prospectAge(q, next);
    if (nextAge >= (q.position === 'G' ? P.release.goalie : P.release.skater)) continue;
    if (nextAge >= P.keep.age) {
      const placedQ = refreshPlaces([q], next, st.clubs)[0]!;
      // The user's team keeps by its staff's read when a scout has seen him, else by the public's estimate; a rival by its own estimate.
      const value = q.club === st.userClub ? staffCeil(st, placedQ, next) ?? estimatedCeil(placedQ, 'public', st.seed, next).value : estimatedCeil(placedQ, q.club!, st.seed, next).value;
      if (value < P.keep.below) continue;
    }
    out.push(q);
  }
  return out;
}

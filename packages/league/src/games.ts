/**
 * A prospect's games. His season line is the sum of these games: `prospectMonth` plays a month's games and adds them up, `gameOf` makes one game from
 * his id, the season and the index alone (so a game once played never changes, and nothing is stored but the sum). `lastGames` is his newest games with
 * the ones a scout of the user's attended marked; `extraStats` his shots, plus/minus and penalty minutes so far. Streams of their own: `prospect:games`,
 * `prospect:games:seen`, `prospect:extra`.
 */
import { gauss, streamOf } from './growth';
import { firstYear } from './labels';
import { LEAGUES, OPPONENTS, TEAMS, displayLeague, displayTeam, gradeOfLeague } from './places';
import { TUNING } from './tuning';
import type { LeagueState, Prospect } from './types';
import { dateOf, dayNumber } from './util';

/** One game of a prospect (a skater's `sa`/`ga` are 0; a goalie's `g`/`a`/`s` are 0 and `toi` is "60:00"). `seen` is true for a game a scout of the user's attended. */
export type GameLine = { date: string; opponent: string; away: boolean; g: number; a: number; s: number; toi: string; sa: number; ga: number; seen: boolean };

const L = TUNING.prospects.line;
const G = TUNING.prospects.games;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const groupOf = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');
const COUNT_LIMIT = 200;

/** The games of his whole season (his league's grade; a goalie plays part of them). */
export const seasonGames = (p: Prospect): number => Math.round(L.games[gradeOfLeague(p.league)] * (p.position === 'G' ? L.goalieGames : 1));
/** The games a monthly step adds (at least one). */
export const monthGames = (p: Prospect): number => Math.max(1, Math.round(seasonGames(p) * L.monthShare));

/** The teams of a league as a person reads it (every raw league that shows under that name), with the extra names `OPPONENTS` adds; four generic names when a league lists none. */
const opponentCache = new Map<string, string[]>();
export function opponentsOf(league: string): string[] {
  const hit = opponentCache.get(league);
  if (hit !== undefined) return hit;
  const out: string[] = [];
  const add = (raw: string, list: readonly string[]): void => { for (const t of list) { const name = displayTeam(t, raw); if (!out.includes(name)) out.push(name); } };
  const raws = new Set([...Object.keys(LEAGUES), ...Object.keys(TEAMS), ...Object.keys(OPPONENTS)]);
  for (const raw of raws) if (displayLeague(raw) === league) { add(raw, TEAMS[raw] ?? []); add(raw, OPPONENTS[raw] ?? []); }
  if (out.length < 3) for (const t of ['North', 'South', 'East', 'West']) if (!out.includes(t)) out.push(t);
  opponentCache.set(league, out);
  return out;
}

function poisson(r: () => number, mean: number): number {
  const limit = Math.exp(-mean);
  let k = 0, p = 1;
  do { k++; p *= r(); } while (p > limit && k < COUNT_LIMIT);
  return k - 1;
}
const mmss = (minutes: number): string => { const s = Math.round(minutes * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// Prospects with the same monthly game count share a calendar. Keep only one season's six months of dates.
let calendarYear: number | undefined;
const datesBySize = new Map<number, string[]>();

/** The date of his game `index`: the month's games (the step's `monthGames` each) spread over October (from the 8th) to March, one calendar month a step. */
function dateOfGame(year: number, index: number, size: number): string {
  if (calendarYear !== year) {
    datesBySize.clear();
    calendarYear = year;
  }
  let dates = datesBySize.get(size);
  if (!dates) {
    dates = [];
    datesBySize.set(size, dates);
  }
  const cached = dates[index];
  if (cached !== undefined) return cached;
  const m = Math.min(5, Math.floor(index / size));
  const startOf = (k: number): number => dayNumber(`${year + (k >= 3 ? 1 : 0)}-${String(((9 + k) % 12) + 1).padStart(2, '0')}-01`);
  const from = startOf(m) + (m === 0 ? G.first - 1 : 0), to = startOf(m + 1) - 1;
  const j = Math.min(index - m * size, size - 1);
  const date = dateOf(from + Math.floor(((j + 0.5) / size) * (to - from + 1)));
  if (Number.isInteger(index) && index >= 0 && index < 6 * size) dates[index] = date;
  return date;
}

/** His season's form on his scoring rate (one draw for all his games of the season) and a goalie's shift in save percentage. */
const formOf = (p: Prospect, seed: number, season: string): number => gauss(streamOf(seed, p.id, `prospect:games:form:${season}`));

/** His game number `index` (from 0) of `season`: from his id, the season and the index alone. `seen` is false here. */
export function gameOf(p: Prospect, seed: number, season: string, index: number): GameLine {
  const r = streamOf(seed, p.id, `prospect:games:${season}:${index}`);
  const grade = gradeOfLeague(p.league), group = groupOf(p.position);
  const year = firstYear(season);
  const date = dateOfGame(year, index, monthGames(p));
  const rivals = opponentsOf(p.league).filter((t) => t !== p.team);
  const opponent = rivals[Math.floor(r() * rivals.length)]!;
  const away = r() < G.away;
  const form = formOf(p, seed, season);
  if (group === 'G') {
    const sv = clamp(L.sv.at60 + L.sv.slope * (p.level - G.centre) + L.sv[grade] + G.gsd * form, L.sv.min, L.sv.max) / 1000;
    const sa = Math.max(G.saFloor, Math.round(G.sa[0]! + G.sa[1]! * gauss(r)));
    let ga = 0;
    for (let i = 0; i < sa; i++) if (r() >= sv) ga++;
    return { date, opponent, away, g: 0, a: 0, s: 0, toi: '60:00', sa, ga, seen: false };
  }
  const per = L.ppg[grade] * Math.exp(L.slope * (p.level - G.centre)) * (group === 'D' ? L.defence : 1) * Math.max(G.formFloor, 1 + G.form * form);
  const pts = poisson(r, per);
  const f = L.goals[p.position as keyof typeof L.goals] ?? 0.4;
  let g = 0;
  for (let i = 0; i < pts; i++) if (r() < f) g++;
  const s = g + poisson(r, G.shots[group] * (1 + G.shotsSlope * (p.level - G.centre)));
  const toi = clamp(G.toi[group][0]! + G.toi[group][1]! * gauss(r) + G.toiSlope * (p.level - G.centre), G.toiClamp[0]!, G.toiClamp[1]!);
  return { date, opponent, away, g, a: pts - g, s, toi: mmss(toi), sa: 0, ga: 0, seen: false };
}

/** A month's games added to his season line: [year, league, games, goals (a goalie: save percentage in thousandths), assists]. */
export function addGames(p: Prospect, seed: number, season: string, gp: number, add: number, last: Prospect['lines'][number] | undefined): Prospect['lines'][number] {
  const Y = firstYear(season);
  if (p.position === 'G') {
    let sa = 0, ga = 0;
    for (let i = 0; i < gp + add; i++) { const g = gameOf(p, seed, season, i); sa += g.sa; ga += g.ga; }
    return [Y, p.league, gp + add, Math.round((1000 * (sa - ga)) / sa), 0];
  }
  let g = 0, a = 0;
  for (let i = gp; i < gp + add; i++) { const x = gameOf(p, seed, season, i); g += x.g; a += x.a; }
  return [Y, p.league, gp + add, (last?.[3] ?? 0) + g, (last?.[4] ?? 0) + a];
}

const playedOf = (p: Prospect, season: string): number => {
  const last = p.lines[p.lines.length - 1];
  return last !== undefined && last[0] === firstYear(season) ? last[2] : 0;
};

/** True from the summer step (the draft done) until the next season starts: `growProspects` has changed his level while `season` is still the old one. */
const summerRun = (st: LeagueState): boolean => st.offseason !== null && st.draft?.done === true;

/**
 * His last `n` games of the season so far, newest first; none from the summer step until the next season starts. `seen` marks the games a scout of the user's
 * attended: in each month played, the `min(seenIn[id][m], games that month)` games with the smallest seeded keys (stream `prospect:games:seen`), so a month's
 * marks never change once it is played.
 */
export function lastGames(st: LeagueState, p: Prospect, n = 7): GameLine[] {
  const gp = playedOf(p, st.season);
  if (gp === 0 || n <= 0 || summerRun(st)) return [];
  const seen = new Set<number>();
  const views = st.seenIn?.[p.id];
  if (views !== undefined) {
    const size = monthGames(p);
    for (let m = 0; m < 6; m++) {
      const from = m * size, to = m === 5 ? gp : Math.min(gp, from + size), want = Math.min(views[m] ?? 0, Math.max(0, to - from));
      if (want <= 0) continue;
      const keys = Array.from({ length: to - from }, (_, j) => [streamOf(st.seed, p.id, `prospect:games:seen:${st.season}:${from + j}`)(), from + j] as const);
      keys.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [, i] of keys.slice(0, want)) seen.add(i);
    }
  }
  const out: GameLine[] = [];
  for (let i = gp - 1; i >= Math.max(0, gp - n); i--) out.push({ ...gameOf(p, st.seed, st.season, i), seen: seen.has(i) });
  return out;
}

/** His shots (the sum of his games' shots), plus/minus and penalty minutes so far: only ever more shots and minutes month by month. A goalie has none; null from the summer step until the next season starts. */
export function extraStats(st: LeagueState, p: Prospect): { s: number; plusMinus: number; pim: number } | null {
  if (summerRun(st)) return null;
  const gp = playedOf(p, st.season);
  if (p.position === 'G' || gp === 0) return { s: 0, plusMinus: 0, pim: 0 };
  const group = groupOf(p.position) === 'D' ? 'D' : 'F', grade = gradeOfLeague(p.league);
  let s = 0, plusMinus = 0, pim = 0;
  for (let i = 0; i < gp; i++) {
    const g = gameOf(p, st.seed, st.season, i);
    const r = streamOf(st.seed, p.id, `prospect:extra:${st.season}:${i}`);
    s += g.s;
    pim += 2 * poisson(r, G.pim[group] / 2);
    plusMinus += Math.round(G.pm * gauss(r) + G.pmPoint * (g.g + g.a) - G.pmA * (grade === 'A' ? 1 : 0));
  }
  return { s, plusMinus, pim };
}

/**
 * Careers in the save: each man's sim seasons as one line apiece (the same line layouts as the real careers file), the
 * regular-season sums before the current season (`careerBase`, real plus sim) that career milestones count from, and the
 * mark words of the news.
 */
import { firstYear } from './labels';
import { teamParts } from './stats';
import type { CareerBook, CareersFile, GoalieLine, LeaguePlayer, LeagueState, SkaterLine } from './types';

/** Archive each competition independently. A playoff debut needs no regular-season row. */
export function seasonLines(st: LeagueState): Record<string, CareerBook> {
  const year = firstYear(st.season);
  const out: Record<string, CareerBook> = {};
  const reg = st.stats.regular, po = st.stats.playoffs;
  // A man traded this season shows every team he played for, as a real traded season does ("TOR,VAN").
  const team = (b: { club: string; teams?: string[] }): string => (b.teams === undefined ? b.club : [...new Set([...b.teams, b.club])].join(','));
  const skater = (b: LeagueState['stats']['regular']['skaters'][string]): SkaterLine => [year, team(b), b.gp, b.g, b.a, b.pm, b.pim, b.s, b.toi];
  const goalie = (b: LeagueState['stats']['regular']['goalies'][string]): GoalieLine => [year, team(b), b.gp, b.w, b.l, b.otl, b.sa, b.ga, b.so, b.toi];
  for (const [id, s] of Object.entries(reg.skaters)) {
    if (s.gp === 0) continue;
    out[id] = { r: [skater(s)], p: [] };
  }
  for (const [id, g] of Object.entries(reg.goalies)) {
    if (g.gp === 0) continue;
    out[id] = { r: [goalie(g)], p: [] };
  }
  for (const [id, s] of Object.entries(po.skaters)) {
    if (s.gp > 0) out[id] = { r: out[id]?.r ?? [], p: [skater(s)] };
  }
  for (const [id, g] of Object.entries(po.goalies)) {
    if (g.gp > 0) out[id] = { r: out[id]?.r ?? [], p: [goalie(g)] };
  }
  return out;
}

/** This regular season's lines of every man a trade split between teams: one line a team, earlier teams first (none for a man not traded). */
export function seasonSplits(st: LeagueState): Record<string, (SkaterLine | GoalieLine)[]> {
  const year = firstYear(st.season);
  const out: Record<string, (SkaterLine | GoalieLine)[]> = {};
  for (const [id, s] of Object.entries(st.stats.regular.skaters)) {
    const parts = teamParts(s).filter((b) => b.gp > 0);
    if (parts.length > 1) out[id] = parts.map((b): SkaterLine => [year, b.club, b.gp, b.g, b.a, b.pm, b.pim, b.s, b.toi]);
  }
  for (const [id, g] of Object.entries(st.stats.regular.goalies)) {
    const parts = teamParts(g).filter((b) => b.gp > 0);
    if (parts.length > 1) out[id] = parts.map((b): GoalieLine => [year, b.club, b.gp, b.w, b.l, b.otl, b.sa, b.ga, b.so, b.toi]);
  }
  return out;
}

/** The regular-season sums of a book: skater [gp, g, a], goalie [gp, w, so]. */
function sums(book: CareerBook | undefined, goalie: boolean): number[] {
  const t = [0, 0, 0];
  for (const l of book?.r ?? []) {
    t[0]! += l[2]!;
    if (goalie) { t[1]! += l[3]!; t[2]! += l[8]!; } else { t[1]! += l[3]!; t[2]! += l[4]!; }
  }
  return t;
}

/** Everyone on a roster: the real lines plus the sim lines, summed (a man with none has zeros). */
export function careerBaseFrom(clubs: { players: LeaguePlayer[] }[], real: CareersFile | undefined, sim: Record<string, CareerBook> | undefined): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const c of clubs) for (const p of c.players) {
    const g = p.position === 'G';
    const a = sums(real?.players[p.id], g), b = sums(sim?.[p.id], g);
    out[p.id] = [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
  }
  return out;
}

/** A state with `careerBase` filled when it has none and growth is on (real lines plus any sim lines); every field it has is left alone. */
export function withCareers(state: LeagueState, real?: CareersFile): LeagueState {
  if (state.careerBase !== undefined || !state.growth) return state;
  const base = careerBaseFrom(state.clubs, real, state.careers);
  // A save from before careers has no sim lines, but `gamesBefore` still holds the sim games each man played since the save
  // began (it started at his league-file games): add them, so a man of an earlier season is not taken for a rookie.
  if (state.careers === undefined && state.gamesBefore !== undefined) {
    for (const c of state.clubs) for (const p of c.players) {
      const played = (state.gamesBefore[p.id] ?? 0) - (p.real?.gp ?? 0);
      if (played > 0 && base[p.id] !== undefined) base[p.id]![0]! += played;
    }
  }
  return { ...state, careerBase: base };
}

/** 500 -> "500th", 1000 -> "1,000th". */
export function ordinal(n: number): string {
  const r = n % 100, k = n % 10;
  const suffix = r >= 11 && r <= 13 ? 'th' : k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th';
  return `${n.toLocaleString('en-US')}${suffix}`;
}

/** The marks passed going from `before` to `after` (one game moves a total by a few at most). */
export function marksPassed(before: number, after: number, marks: { list?: readonly number[]; every?: number; from?: number }): number[] {
  const out: number[] = [];
  for (const m of marks.list ?? []) if (before < m && after >= m) out.push(m);
  if (marks.every !== undefined) {
    const from = marks.from ?? marks.every;
    for (let m = Math.max(from, Math.floor(before / marks.every) * marks.every + marks.every); m <= after; m += marks.every) if (m > before) out.push(m);
  }
  return out;
}


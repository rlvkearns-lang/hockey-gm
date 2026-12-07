/**
 * The prospect views, built in the worker: the Draft board (this summer's undrafted class by public rank), one team's prospects, and a
 * prospect's card. Everything here is made from `prospectFacts`, `estimate` (the user's team reading him) and `publicRank`: a prospect's hidden
 * `level` and `ceil` never reach a row.
 */
import { draftYear, estimate, leagueGrade, prospectAge, prospectFacts, publicRank, type LeagueState, type Prospect, type ProspectFacts } from '@hockey/league';
import { draftDayView } from './views-draft';
import type { DraftBoardView, ProspectRow, ProspectsView, ProspectView } from './protocol';

/** The draft year of "the class": the draft in hand (set when the season closes, kept until the next season starts), else the one that ends this season. */
export const classYear = (st: LeagueState): number => st.draft?.year ?? draftYear(st);
const seasonYear = (st: LeagueState): number => Number(st.season.slice(0, 4));
const seasonLabel = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

type Line = Pick<ProspectView['lines'][number], 'gp' | 'g' | 'a' | 'p' | 'savePct'>;
const lineOf = (p: ProspectFacts['lines'][number], goalie: boolean): Line =>
  goalie ? { gp: p[2], g: 0, a: 0, p: 0, savePct: p[3] / 1000 } : { gp: p[2], g: p[3], a: p[4], p: p[3] + p[4], savePct: null };

function rowOf(st: LeagueState, p: Prospect, rank: number | null): ProspectRow {
  const f = prospectFacts(p);
  const e = estimate(p, st.userClub, st.seed, st.season);
  const now = f.lines.find((l) => l[0] === seasonYear(st));
  const line: Line = now === undefined ? { gp: 0, g: 0, a: 0, p: 0, savePct: null } : lineOf(now, f.position === 'G');
  return {
    id: f.id, name: f.name, position: f.position, age: prospectAge(p, st.season), country: f.country,
    team: f.team, league: f.league, grade: leagueGrade(f.league),
    ...line, rank, stars: e.stars, range: e.range, sure: e.sure, role: e.role,
    club: f.club, picked: f.picked === null ? null : { year: f.year, round: f.picked[0], overall: f.picked[1] },
    starred: st.starred?.includes(f.id) === true, mine: f.club === st.userClub,
  };
}

/** The class of this summer's draft, undrafted men only, in public rank order. */
export function draftBoardView(st: LeagueState): DraftBoardView {
  const year = classYear(st);
  const byId = new Map((st.prospects ?? []).map((p) => [p.id, p] as const));
  const rows = publicRank(st, year).flatMap((id, i) => {
    const p = byId.get(id)!;
    return p.club === null ? [rowOf(st, p, i + 1)] : [];
  });
  // Ranks count the undrafted only (after the draft the men left keep a clean 1..n).
  rows.forEach((r, i) => { r.rank = i + 1; });
  const day = draftDayView(st);
  return { year, rows, leagues: [...new Set(rows.map((r) => r.league))].sort((a, b) => a.localeCompare(b)), ...(day === null ? {} : { day }) };
}

/** One team's prospects (the rights it holds), best estimate first. */
export function prospectsView(st: LeagueState, club: string): ProspectsView {
  // A team that does not exist (an old address) shows the user's own.
  const team = st.clubs.find((c) => c.id === club) ?? st.clubs.find((c) => c.id === st.userClub)!;
  club = team.id;
  const mid = (r: ProspectRow): number => r.range[0] + r.range[1];
  const rows = (st.prospects ?? []).filter((p) => p.club === club).map((p) => rowOf(st, p, null))
    .sort((a, b) => b.stars - a.stars || mid(b) - mid(a) || a.name.localeCompare(b.name));
  return { club, name: team.name, rows };
}

/** A prospect's card. */
export function prospectView(st: LeagueState, id: string): ProspectView {
  const p = (st.prospects ?? []).find((q) => q.id === id);
  if (p === undefined) throw new Error(`no prospect ${id}`);
  const f = prospectFacts(p);
  const rank = p.club === null ? publicRank(st, p.year).filter((x) => st.prospects!.find((q) => q.id === x)!.club === null).indexOf(id) + 1 : 0;
  return {
    ...rowOf(st, p, rank > 0 ? rank : null),
    born: f.born, birthplace: f.birthplace, height: f.height, weight: f.weight, shoots: f.shoots,
    lines: f.lines.map((l) => ({ season: seasonLabel(l[0]), league: l[1], ...lineOf(l, f.position === 'G') })),
  };
}

/** The user's star on or off for one prospect (a new state). */
export function toggleStar(st: LeagueState, id: string): LeagueState {
  if (!(st.prospects ?? []).some((p) => p.id === id)) throw new Error(`no prospect ${id}`);
  const have = st.starred ?? [];
  return { ...st, starred: have.includes(id) ? have.filter((x) => x !== id) : [...have, id] };
}

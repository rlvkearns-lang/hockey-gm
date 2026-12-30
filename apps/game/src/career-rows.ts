/**
 * The seasons table of a player's page: his real seasons (the careers file), the real part-season the league file holds
 * for the save's first season, the save's seasons, this season so far, and a Career row of the lot. One table for the
 * regular season, one for the playoffs; each holds only what there is. A season a trade split shows a row for each team, then the season's
 * own row with team TOT (only that one counts in the Career row).
 */
import { seasonLines, seasonSplits, type CareerBook, type CareersFile, type GoalieLine, type LeaguePlayer, type LeagueState, type SkaterLine } from '@hockey/league';
import { decimal, monthDay, pct3, signed, toi } from './format';
import type { CareerRow, PlayerView } from './protocol';

const SKATER_COLUMNS = ['Season', 'Team', 'GP', 'G', 'A', 'P', '+/-', 'PIM', 'S', 'TOI/GP'];
const GOALIE_COLUMNS = ['Season', 'Team', 'GP', 'W', 'L', 'OTL', 'SV%', 'GAA', 'SO'];

/** 2005 -> "2005-06". */
export const seasonLabel = (year: number): string => `${year}-${String((year + 1) % 100).padStart(2, '0')}`;

type Line = SkaterLine | GoalieLine;

const skaterCells = (gp: number, g: number, a: number, pm: string, pim: string, s: number, secs: number): string[] =>
  [String(gp), String(g), String(a), String(g + a), pm, pim, String(s), gp > 0 && secs > 0 ? toi(secs / gp) : ''];
const goalieCells = (gp: number, w: string, l: string, otl: string, sa: number, ga: number, secs: number, so: string): string[] =>
  [String(gp), w, l, otl, sa > 0 ? pct3((sa - ga) / sa) : '', secs > 0 ? decimal((ga * 3600) / secs, 2) : '', so];

function rowOf(goalie: boolean, l: Line, label: string, kind: CareerRow['kind']): CareerRow {
  if (goalie) {
    const x = l as GoalieLine;
    return { label, team: x[1], kind, cells: goalieCells(x[2], String(x[3]), String(x[4]), String(x[5]), x[6], x[7], x[9], String(x[8])) };
  }
  const x = l as SkaterLine;
  return { label, team: x[1], kind, cells: skaterCells(x[2], x[3], x[4], signed(x[5]), String(x[6]), x[7], x[8]) };
}

/** The Career row: every line summed (a man's ice time a game is his total ice time over his total games). */
function totalRow(goalie: boolean, lines: Line[]): CareerRow {
  const t = (i: number) => lines.reduce((a, l) => a + (l[i] as number), 0);
  if (goalie) return { label: 'Career', team: '', kind: 'total', cells: goalieCells(t(2), String(t(3)), String(t(4)), String(t(5)), t(6), t(7), t(9), String(t(8))) };
  return { label: 'Career', team: '', kind: 'total', cells: skaterCells(t(2), t(3), t(4), signed(t(5)), String(t(6)), t(7), t(8)) };
}

/** The real part-season the league file holds for the save's first season (the entry with a `through` date), as a row. */
function partRow(p: LeaguePlayer | undefined, goalie: boolean): CareerRow | null {
  const s = p?.realSeasons?.find((x) => x.through !== undefined);
  if (s === undefined || s.through === undefined || s.gp === 0) return null;
  const label = `${s.season} (real, to ${monthDay(s.through)})`;
  if (goalie) {
    const sa = s.shotsAgainst ?? 0, sv = s.saves ?? 0;
    return { label, team: '', kind: 'part', cells: goalieCells(s.gp, '', '', '', sa, sa - sv, s.toi, '') };
  }
  return { label, team: '', kind: 'part', cells: skaterCells(s.gp, s.goals, s.assists, '', '', s.shots, s.toi) };
}

/** seasonLines starts with regular-season appearances, so a playoff debut can be missing even in summer. */
function playoffLine(st: LeagueState, id: string, goalie: boolean, year: number): Line | null {
  const team = (s: { club: string; teams?: string[] }) => [...new Set([...(s.teams ?? []), s.club])].join(',');
  if (goalie) {
    const g = st.stats.playoffs.goalies[id];
    return g && g.gp > 0 ? [year, team(g), g.gp, g.w, g.l, g.otl, g.sa, g.ga, g.so, g.toi] : null;
  }
  const s = st.stats.playoffs.skaters[id];
  return s && s.gp > 0 ? [year, team(s), s.gp, s.g, s.a, s.pm, s.pim, s.s, s.toi] : null;
}

/** The table of `id` (a man on a team or one who has retired); `real` is the careers file, absent when the page has none. */
export function careerRows(st: LeagueState, real: CareersFile | undefined, id: string): PlayerView['career'] {
  const player = st.clubs.flatMap((c) => c.players).find((x) => x.id === id)
    ?? st.freeAgents?.find((f) => f.player.id === id)?.player
    // Game links still open a reserve's profile after his assignment ends.
    ?? Object.values(st.health?.reserves ?? {}).flat().find(p => p.id === id);
  const position = player?.position ?? st.offseason?.retired.find((r) => r.id === id)?.position
    ?? st.offseason?.released?.find((r) => r.id === id)?.position ?? st.alumni?.[id]?.position;
  const goalie = position === 'G';
  const sim = st.careers?.[id];
  // A closed season normally comes from the career archive.
  const now: CareerBook | undefined = st.offseason === null ? seasonLines(st)[id] : undefined;
  const nowSplit = st.offseason === null ? seasonSplits(st)[id] ?? [] : [];
  const simSplit = st.careerSplits?.[id] ?? [];
  const realSplit = real?.splits?.[id] ?? [];

  const build = (which: 'r' | 'p'): CareerRow[] => {
    const rows: CareerRow[] = [];
    const lines: Line[] = [];
    let part: CareerRow | null = null;
    if (which === 'r') part = partRow(player, goalie);
    // A season with its teams' rows first, then its own row (team TOT); the teams' rows are not counted again.
    const season = (l: Line, label: string, kind: 'real' | 'sim' | 'now', parts: Line[]): void => {
      const mine = which === 'r' ? parts.filter((x) => x[0] === l[0]) : [];
      for (const x of mine) rows.push(rowOf(goalie, x, label, 'split'));
      const row = rowOf(goalie, l, label, kind);
      rows.push(mine.length > 1 ? { ...row, team: 'TOT' } : row);
      lines.push(l);
    };
    for (const l of real?.players[id]?.[which] ?? []) season(l, seasonLabel(l[0]), 'real', realSplit);
    if (part !== null) rows.push(part);
    for (const l of sim?.[which] ?? []) season(l, seasonLabel(l[0]), 'sim', simSplit);
    for (const l of now?.[which] ?? []) season(l, 'This season', 'now', nowSplit);
    const year = Number(st.season.slice(0, 4));
    if (!lines.some(l => l[0] === year)) {
      const open = st.offseason === null;
      if (which === 'p') {
        const line = playoffLine(st, id, goalie, year);
        if (line !== null) season(line, open ? 'This season' : seasonLabel(year), open ? 'now' : 'sim', []);
      } else if (!open && (goalie ? st.stats.regular.goalies : st.stats.regular.skaters)[id]?.gp) {
        // An older summer save can still have the finished season's stats without its career row.
        const line = seasonLines(st)[id]?.r[0];
        if (line) {
          const parts = simSplit.some(x => x[0] === year) ? simSplit : seasonSplits(st)[id] ?? [];
          season(line, seasonLabel(year), 'sim', parts);
        }
      }
    }
    if (lines.length === 0) return rows;
    rows.push(totalRow(goalie, lines));
    return rows;
  };
  return { regular: build('r'), playoffs: build('p'), columns: goalie ? GOALIE_COLUMNS : SKATER_COLUMNS };
}

/**
 * What a man's scoring does to his trade value: a team pays for the season he is having, not only for his rating. His goals and assists a game, this season with last season's at half
 * weight, are placed among the league's forwards (or defencemen) and read as the rating of the man in the same place by rating: the fifth best scorer is paid as if he were the fifth
 * best forward, the more so the more games stand behind it. A cold year takes less off than a hot one puts on. Goalies are paid by their rating.
 */
import { TUNING } from './tuning';
import type { LeaguePlayer, LeagueState, SkaterLine } from './types';
import { groupOf, marketShare } from './value';

const F = TUNING.trade.form;
type Pace = { rate: number; games: number };
/** Each skater's rating as his scoring has it, and the games behind it. */
const kept = new WeakMap<LeagueState, Map<string, { like: number; games: number }>>();

function paceOf(st: LeagueState, id: string): Pace | null {
  const now = st.stats.regular.skaters[id];
  const line = st.careers?.[id]?.r.at(-1) as SkaterLine | undefined;
  // In the summer the season just played may already be a career line: it is not counted twice.
  const before = line !== undefined && line[0] === Number(st.season.slice(0, 4)) - 1 ? line : undefined;
  const games = (now?.gp ?? 0) + F.last * (before?.[2] ?? 0);
  if (games <= 0) return null;
  const points = (g: number, a: number): number => F.goal * g + a;
  return { rate: (points(now?.g ?? 0, now?.a ?? 0) + F.last * points(before?.[3] ?? 0, before?.[4] ?? 0)) / games, games };
}

function likes(st: LeagueState): Map<string, { like: number; games: number }> {
  const known = kept.get(st);
  if (known !== undefined) return known;
  const out = new Map<string, { like: number; games: number }>();
  for (const group of ['F', 'D'] as const) {
    const men = st.clubs.flatMap((c) => c.players).filter((p) => groupOf(p.position) === group)
      .flatMap((p) => { const pace = paceOf(st, p.id); return pace === null || pace.games < F.least ? [] : [{ p, pace }]; });
    const ratings = men.map((m) => m.p.overall).sort((a, b) => b - a);
    men.sort((a, b) => b.pace.rate - a.pace.rate || b.p.overall - a.p.overall || (a.p.id < b.p.id ? -1 : 1));
    men.forEach((m, i) => out.set(m.p.id, { like: ratings[i]!, games: m.pace.games }));
  }
  kept.set(st, out);
  return out;
}

/** How many times his fair price a year his scoring makes him worth: 1 with too few games, or for a goalie. */
export function formFactor(st: LeagueState, p: LeaguePlayer): number {
  if (p.position === 'G') return 1;
  const l = likes(st).get(p.id);
  if (l === undefined) return 1;
  const fair = marketShare(p, st), as = marketShare({ ...p, overall: l.like }, st);
  const w = (as > fair ? F.up : F.down) * (l.games / (l.games + F.half));
  return 1 + (w * (as - fair)) / fair;
}

/** Who counts as a rookie for the season a page shows. */
import { isRookie, type LeagueState } from '@hockey/league';

/**
 * The ids of the season's rookie class. Once the season has closed (the off-season, before the next one starts) the books still
 * show the season just played, but `careerBase` and `gamesBefore` already count it: take its games off again, so the class is
 * the one that stood before that season. An unsigned player still has his age in the free agent pool.
 */
export function rookieIds(st: LeagueState): Set<string> {
  let view = st;
  if (st.offseason !== null) {
    const back = (book: Record<string, number> | undefined, id: string, gp: number): number | undefined => (book?.[id] === undefined ? undefined : book[id]! - gp);
    const careerBase = st.careerBase === undefined ? undefined : { ...st.careerBase };
    const gamesBefore = { ...st.gamesBefore };
    for (const b of [st.stats.regular.skaters, st.stats.regular.goalies]) for (const [id, l] of Object.entries(b)) {
      const cb = careerBase?.[id];
      if (careerBase !== undefined && cb !== undefined) careerBase[id] = [cb[0]! - l.gp, ...cb.slice(1)];
      const g = back(gamesBefore, id, l.gp);
      if (g !== undefined) gamesBefore[id] = g;
    }
    view = { ...st, careerBase, gamesBefore };
  }
  const out = new Set<string>();
  for (const c of st.clubs) for (const p of c.players) if (isRookie(view, p)) out.add(p.id);
  for (const { player } of st.freeAgents ?? []) if (isRookie(view, player)) out.add(player.id);
  return out;
}

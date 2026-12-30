import { firstYear } from './labels';
import type { RolePromise } from './role-promise';
import type { LeagueState } from './types';

// One commitment per player, team and season. Never let the order of a
// restored list choose between two different accounts of the same run.
export function singleRole(st: LeagueState, id: string) {
  const matches = st.talk?.roles?.filter(r => r.team === st.userClub && r.id === id && r.season === st.season);
  return matches?.length === 1 ? matches[0] : undefined;
}

export function currentRole(st: LeagueState, id: string) {
  const role = singleRole(st, id);
  if (!role) return;
  const player = st.clubs.find(c => c.id === st.userClub)?.players.find(p => p.id === id);
  if (player?.name === role.name) return role;
}

// A verdict can outlive its box scores. A medically shortened run may
// earn credit, but only ten available games can establish a broken promise.
export function lastDecision(st: LeagueState, player: { id: string; name: string }, team: string, yearNow: number, includeCurrent: boolean) {
  const history = st.talk?.roles?.filter(r => r.team === team && r.id === player.id
    && firstYear(r.season) <= yearNow - (includeCurrent ? 0 : 1) && firstYear(r.season) >= yearNow - 3);
  if (!history?.length) return;
  let latest: RolePromise | undefined;
  for (const role of history) {
    if (role.outcome !== 'kept' && role.outcome !== 'broken') continue;
    if (!latest || firstYear(role.season) > firstYear(latest.season)) latest = role;
  }
  if (!latest || latest.name !== player.name) return;
  const year = firstYear(latest.season);
  if (latest.season !== `${year}-${String(year + 1).slice(-2)}`
    || history.filter(r => firstYear(r.season) === year).length !== 1
    || !Number.isInteger(latest.played) || latest.played > 10 || !Number.isInteger(latest.dressed)
    || latest.dressed < 0 || latest.dressed > latest.played
    || (latest.outcome === 'kept' ? latest.dressed < 6 : latest.played !== 10 || latest.dressed >= 6)) return;
  return latest;
}

import { injuryFor } from './injuries';
import type { RolePromise } from './role-promise';
import { arrivalDay } from './role-transfers';
import type { LeagueState } from './types';

type Partner = { id: string; name: string; games: number; seconds: number };

/** A run together at five-on-five, not evidence that either player taught or learned anything. */
export function rolePartner(st: LeagueState, role: RolePromise): Partner | undefined {
  if (role.outcome !== 'kept' || role.season !== st.season || role.team !== st.userClub || st.phase !== 'regular' || st.offseason) return;
  const team = st.clubs.find(c => c.id === role.team);
  const kid = team?.players.find(p => p.id === role.id);
  if (!team || !kid || kid.position === 'G') return;
  const defence = kid.position.endsWith('D');
  // The career book includes completed NHL regular seasons. The growth
  // counter starts from a mixed sample and also counts playoff games.
  const veterans = team.players.filter(p => p.id !== kid.id && p.position !== 'G' && p.position.endsWith('D') === defence
    && (st.careerBase?.[p.id]?.[0] ?? 0) >= 200 && !injuryFor(st, p.id));
  // Check each stint once. An old shared shift doesn't authorize a
  // meeting after either player leaves and rejoins this roster.
  const rookieArrival = arrivalDay(st, kid);
  const candidates = veterans.map(p => ({ id: p.id, name: p.name, arrival: arrivalDay(st, p) }));
  const promised = new Set(role.games.slice(0, role.played));
  const totals = new Map<string, Partner & { first: number; last: number }>();
  for (const slot of st.schedule) {
    if (!promised.has(slot.id) || slot.round !== undefined || slot.day < rookieArrival) continue;
    const box = st.results[slot.id];
    if (!box || box.trimmed || !box.result.units) continue;
    const ours = new Set(box.result.skaters.filter(s => slot[s.side] === team.id).map(s => s.id));
    if (!ours.has(kid.id)) continue;
    const groups = box.result.units.filter(u => u.ids.length === (defence ? 2 : 3) && u.ids.includes(kid.id)
      && u.ids.every(id => ours.has(id)) && u.seconds > 0);
    for (const { id, name, arrival } of candidates) {
      if (slot.day < arrival) continue;
      // A replacement on the other wing changes the trio, not the game count.
      const seconds = groups.reduce((n, u) => n + (u.ids.includes(id) ? u.seconds : 0), 0);
      if (!seconds) continue;
      const sum = totals.get(id) ?? { id, name, games: 0, seconds: 0, first: slot.day, last: slot.day };
      sum.games++;
      sum.seconds += seconds;
      sum.first = Math.min(sum.first, slot.day);
      sum.last = Math.max(sum.last, slot.day);
      totals.set(id, sum);
    }
  }
  let best: Partner | undefined;
  for (const { id, name, games, seconds, first, last } of totals.values()) {
    if (games < 3 || last - first < 7 || seconds < 600) continue;
    if (!best || seconds > best.seconds || (seconds === best.seconds && id < best.id)) best = { id, name, games, seconds };
  }
  return best;
}

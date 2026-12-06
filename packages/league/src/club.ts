/** Changing one club (the owner's lines, units, tactics, goalie, scratches): a new state, the old one untouched. */
import type { ClubState, LeagueState } from './types';

export type ClubPatch = Partial<Omit<ClubState, 'id'>>;

/**
 * A new state with club `clubId` replaced by a copy carrying `patch` (the club object is never edited in place: states
 * share club objects). Throws when the club is unknown, the patch changes its id, or the club would be left with fewer
 * than five skaters or no goalie available (not scratched).
 */
export function setClub(state: LeagueState, clubId: string, patch: ClubPatch): LeagueState {
  const i = state.clubs.findIndex((c) => c.id === clubId);
  if (i < 0) throw new Error(`setClub: no club ${clubId} in the league`);
  if ('id' in patch && (patch as { id?: unknown }).id !== clubId) throw new Error(`setClub: a club's id cannot change (${clubId})`);
  const club: ClubState = { ...state.clubs[i]!, ...patch, id: clubId };
  const out = new Set(club.scratches);
  const avail = club.players.filter((p) => !out.has(p.id));
  const skaters = avail.filter((p) => p.position !== 'G').length;
  const goalies = avail.length - skaters;
  if (skaters < 5) throw new Error(`setClub: ${club.name} must keep at least five skaters available (${skaters} left after scratches)`);
  if (goalies < 1) throw new Error(`setClub: ${club.name} must keep a goalie available`);
  const clubs = state.clubs.slice();
  clubs[i] = club;
  return { ...state, clubs };
}

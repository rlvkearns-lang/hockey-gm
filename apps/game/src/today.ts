/**
 * The day the page is on. The league's counter moves to the next day as soon as a day's last game is played; after
 * "Play next game" the page stays on the day of that game all the same (when his game was the day's last one too),
 * until the next step of the sim. The hold is tied to the results it was made for, so it lapses by itself when a game
 * is played, a save is loaded or a new game starts; it is not saved.
 */
import type { LeagueState } from '@hockey/league';

let hold: { results: LeagueState['results']; at: number; day: number } | null = null;

/** Stay on `day` (the day of the user's game just played) while `st`'s results and day counter are unchanged. */
export function holdDay(st: LeagueState, day: number): void {
  hold = { results: st.results, at: st.day, day };
}

/** The day the page shows as today: the held day when a hold stands for this state, the league's counter otherwise. */
export const todayOf = (st: LeagueState): number => (hold !== null && hold.results === st.results && hold.at === st.day ? hold.day : st.day);

/**
 * The engine's derived per-player caches, and the one call that forgets them all.
 *
 * Every cache derived from a PlayerDef or a team's Tactics is keyed by that object (a WeakMap): two games with different
 * rosters never share an entry, even when their players' ids are the same, and a state restored from a snapshot (a new
 * skaters list) builds its own. The one thing the keys cannot see is an object changed in place: the engine never does
 * that, and a caller who does (a season step that edits a player's attributes or weight on the same PlayerDef) must call
 * clearPlayerCaches before the next game, or pass a new object.
 * createGame and restoreGame clear them, so a new game also clears the caches of a game still being played in the same
 * thread: play-neutral (each entry is rebuilt as it was), unless a PlayerDef or Tactics was changed in place, which is not allowed.
 */
import { clearBenchInfo } from './bench';
import { clearContactMoves } from './contact';
import { clearRaceMoves } from './contests/loose-race';
import { clearOptionCaches } from './options';
import { clearUnits } from './units';

/** Forgets every cached Movement, resolved Tactics and bench reading (each is rebuilt on its next use). */
export function clearPlayerCaches(): void {
  clearContactMoves();
  clearOptionCaches();
  clearRaceMoves();
  clearBenchInfo();
  clearUnits();
}

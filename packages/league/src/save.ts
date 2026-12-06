/** Saving and loading: a save is `JSON.stringify` of the state. */
import type { LeagueState } from './types';

export function saveToJson(state: LeagueState): string {
  return JSON.stringify(state);
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * A state from a save. Throws "not a hockey-gm save" for text that is not JSON or not a saved league, and names the
 * field for a save that is damaged (checks the fields the season layer and the page rely on, not every game record).
 */
export function loadFromJson(text: string): LeagueState {
  let s: unknown;
  try { s = JSON.parse(text); } catch { throw new Error('not a hockey-gm save: the file is not JSON'); }
  if (!isObj(s) || !('version' in s) || !('clubs' in s) || !('userClub' in s)) throw new Error('not a hockey-gm save');
  // Version 1 holds every rating on the scale before it was raised (Task 12, the sim's RATING_MAP): played on the new
  // scale it would be a league of much weaker men, so it is refused.
  if (s.version === 1) throw new Error('this save is version 1, from before the rating scale was raised (this page reads version 2): start a new season');
  if (s.version !== 2) throw new Error(`unknown save version ${String(s.version)} (this page reads version 2)`);
  const bad = (field: string, why: string): never => { throw new Error(`damaged save: ${field} ${why}`); };
  if (typeof s.season !== 'string') bad('season', 'is not a string');
  if (typeof s.seed !== 'number') bad('seed', 'is not a number');
  if (typeof s.day !== 'number' || !Number.isInteger(s.day) || s.day < 0) bad('day', 'is not a day number');
  if (typeof s.start !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s.start)) bad('start', 'is not a YYYY-MM-DD date');
  if (!Array.isArray(s.clubs) || s.clubs.length === 0) bad('clubs', 'is not a list of clubs');
  const ids = new Set<string>();
  for (const c of s.clubs as unknown[]) {
    if (!isObj(c) || typeof c.id !== 'string' || typeof c.name !== 'string' || !Array.isArray(c.players) || !Array.isArray(c.scratches)) bad('clubs', 'holds a club without id, name, players or scratches');
    ids.add((c as { id: string }).id);
  }
  if (typeof s.userClub !== 'string' || !ids.has(s.userClub)) bad('userClub', 'names no club in the save');
  if (!Array.isArray(s.schedule)) bad('schedule', 'is missing');
  for (const g of s.schedule as unknown[]) {
    if (!isObj(g) || typeof g.id !== 'string' || typeof g.day !== 'number' || !ids.has(g.home as string) || !ids.has(g.away as string)) bad('schedule', 'holds a game without id and day or naming an unknown club');
  }
  if (!isObj(s.results)) bad('results', 'is missing');
  if (!['regular', 'playoffs', 'done'].includes(s.phase as string)) bad('phase', `is ${JSON.stringify(s.phase)}`);
  if (s.phase !== 'regular' && !isObj(s.playoffs)) bad('playoffs', 'is missing after the regular season');
  if (s.playoffs !== null && s.playoffs !== undefined && (!isObj(s.playoffs) || !Array.isArray(s.playoffs.series))) bad('playoffs', 'has no series');
  if (!Array.isArray(s.news)) bad('news', 'is missing');
  if (!isObj(s.records)) bad('records', 'is missing');
  for (const id of ids) if (!isObj((s.records as Record<string, unknown>)[id])) bad('records', `has no record for ${id}`);
  const st = s.stats;
  if (!isObj(st) || !isObj(st.regular) || !isObj(st.playoffs) || !isObj(st.regular.skaters) || !isObj(st.regular.goalies) || !isObj(st.playoffs.skaters) || !isObj(st.playoffs.goalies)) bad('stats', 'is missing its regular and playoff books');
  if (s.playoffs === undefined) bad('playoffs', 'is missing');
  return s as unknown as LeagueState;
}

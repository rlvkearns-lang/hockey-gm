/** Saving and loading: a save is `JSON.stringify` of the state. */
import type { LeagueState } from './types';

export function saveToJson(state: LeagueState): string {
  return JSON.stringify(state);
}

export function loadFromJson(text: string): LeagueState {
  const s = JSON.parse(text) as Partial<LeagueState> | null;
  if (s === null || typeof s !== 'object') throw new Error('not a saved league');
  if (s.version !== 1) throw new Error(`unknown save version ${String(s.version)}`);
  for (const k of ['season', 'seed', 'userClub', 'day', 'start', 'clubs', 'schedule', 'results', 'phase', 'news', 'records', 'stats'] as const) {
    if (s[k] === undefined) throw new Error(`saved league is missing ${k}`);
  }
  return s as LeagueState;
}

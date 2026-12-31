/** The save writes the lists inside each game result as rows (one list of keys a field, then arrays of values): text only, the state is unchanged. */
import type { GameRecord } from './types';

/** The lists inside a game result that the save writes as rows. */
export const RESULT_LISTS = ['skaters', 'goalies', 'goals', 'penalties', 'shootout', 'units', 'deep', 'deepGoalies'] as const;
export type ResultList = (typeof RESULT_LISTS)[number];
/** The save's shape for `results`: one list of keys a field, then every game with its lists as arrays of values. */
export type PackedResults = { keys: Partial<Record<ResultList, string[]>>; games: Record<string, unknown> };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const sameKeys = (a: string[], b: string[]): boolean => a.length === b.length && a.every((k, i) => k === b[i]);
const damaged = (why: string): never => { throw new Error('damaged save: results ' + why); };

/** The results as the save writes them. An empty map is returned as it is. Does not change `results`. */
export function packResults(results: Record<string, GameRecord>): PackedResults | Record<string, GameRecord> {
  const ids = Object.keys(results);
  if (ids.length === 0) return results;
  // The keys of a field: those of the first item of the first non-empty list that starts with a plain object.
  const keys: Partial<Record<ResultList, string[]>> = {};
  for (const f of RESULT_LISTS) {
    for (const id of ids) {
      const list = (results[id]!.result as unknown as Record<string, unknown>)[f];
      if (Array.isArray(list) && list.length > 0 && isObj(list[0])) { keys[f] = Object.keys(list[0]); break; }
    }
  }
  const rowsOf = (f: ResultList, list: unknown): unknown => {
    const k = keys[f];
    if (k === undefined || !Array.isArray(list) || list.length === 0) return list;
    if (!list.every((x) => isObj(x) && sameKeys(Object.keys(x), k) && k.every((key) => x[key] !== undefined))) return list;
    return list.map((x) => k.map((key) => (x as Record<string, unknown>)[key]));
  };
  const games: Record<string, unknown> = {};
  for (const id of ids) {
    const rec = results[id] as unknown as Record<string, unknown>;
    const result = rec.result as Record<string, unknown>;
    const packedResult: Record<string, unknown> = {};
    for (const k of Object.keys(result)) packedResult[k] = (RESULT_LISTS as readonly string[]).includes(k) ? rowsOf(k as ResultList, result[k]) : result[k];
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(rec)) out[k] = k === 'result' ? packedResult : rec[k];
    games[id] = out;
  }
  return { keys, games };
}

/** The results from a save: a packed shape becomes the plain map; anything else is returned as it is (a save from before rows). Throws `damaged save: results …` for a packed shape that is broken. */
export function unpackResults(saved: unknown): unknown {
  if (!isObj(saved)) return saved;
  const names = Object.keys(saved);
  if (names.length !== 2 || !names.includes('keys') || !names.includes('games') || !isObj(saved.keys) || !isObj(saved.games)) return saved;
  const keys = saved.keys;
  for (const f of Object.keys(keys)) {
    const k = keys[f];
    if (!Array.isArray(k) || !k.every((x) => typeof x === 'string')) damaged(`has a key list for ${f} that is not a list of text`);
  }
  const unrow = (f: string, list: unknown): unknown => {
    if (!Array.isArray(list) || list.length === 0 || !Array.isArray(list[0])) return list;
    const k = keys[f] as string[] | undefined;
    if (k === undefined) return damaged(`has rows for ${f} but no keys for it`);
    return list.map((row) => {
      if (!Array.isArray(row) || row.length !== k.length) return damaged(`has a ${f} row of the wrong length`);
      const o: Record<string, unknown> = {};
      k.forEach((key, i) => { o[key] = row[i]; });
      return o;
    });
  };
  const games: Record<string, unknown> = {};
  for (const id of Object.keys(saved.games)) {
    const rec = saved.games[id];
    if (!isObj(rec) || !isObj(rec.result)) damaged(`has a game (${id}) that is not a game record`);
    const r = rec as Record<string, unknown>;
    const result = r.result as Record<string, unknown>;
    const plain: Record<string, unknown> = {};
    for (const k of Object.keys(result)) plain[k] = (RESULT_LISTS as readonly string[]).includes(k) ? unrow(k, result[k]) : result[k];
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(r)) out[k] = k === 'result' ? plain : r[k];
    games[id] = out;
  }
  return games;
}

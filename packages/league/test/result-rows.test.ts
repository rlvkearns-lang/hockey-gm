/** The lists inside each game result are written as rows in the save text (result-rows.ts); the state is untouched. */
import { describe, expect, it } from 'vitest';
import { simulateQuick } from '@hockey/sim';
import { closeSeason, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { packResults, unpackResults } from '../src/result-rows';
import { fakeSim, leagueFile } from './helpers';

const file = leagueFile();
const J = (x: unknown): string => JSON.stringify(x);
const fourWeeks = (): LeagueState => {
  let st = newLeague(file, 'VAN', 3);
  for (let i = 0; i < 4; i++) st = simUntil(st, simulateQuick, 'week');
  return st;
};
const seasonDone = (): LeagueState => closeSeason(simUntil(newLeague(file, 'VAN', 3, { growth: true }), fakeSim(), 'end'));
const roundTrip = (r: unknown): unknown => unpackResults(JSON.parse(J(packResults(r as never))));

describe('result rows in the save', () => {
  it('packs and unpacks a real-sim stretch byte for byte', () => {
    const st = fourWeeks();
    expect(Object.keys(st.results).length).toBeGreaterThan(10);
    expect(J(roundTrip(st.results))).toBe(J(st.results));
  });

  it('the packed text is under 65% of the plain text', () => {
    const st = fourWeeks();
    expect(J(packResults(st.results)).length).toBeLessThan(0.65 * J(st.results).length);
  });

  it('a whole season through the save comes back the same', () => {
    const done = seasonDone();
    const recs = Object.values(done.results);
    expect(recs.some((r) => r.trimmed === true)).toBe(true);
    expect(recs.some((r) => r.trimmed !== true)).toBe(true);
    const loaded = loadFromJson(saveToJson(done), file);
    expect(J(loaded.results)).toBe(J(done.results));
    expect(saveToJson(loaded)).toBe(saveToJson(done));
  });

  it('a list with an odd item stays as objects and comes back the same', () => {
    const st = fourWeeks();
    const results = JSON.parse(J(st.results)) as Record<string, { id: string; result: Record<string, Record<string, unknown>[]> }>;
    const id = Object.keys(results).find((k) => (results[k]!.result.penalties ?? []).length > 0) ?? Object.keys(results).find((k) => (results[k]!.result.goals ?? []).length > 0)!;
    const field = (results[id]!.result.penalties ?? []).length > 0 ? 'penalties' : 'goals';
    results[id]!.result[field]![0]!.note = 'x';
    const packed = packResults(results as never) as { games: Record<string, { result: Record<string, unknown> }> };
    const list = packed.games[id]!.result[field] as unknown[];
    expect(list.every((x) => typeof x === 'object' && !Array.isArray(x))).toBe(true);
    expect(J(unpackResults(JSON.parse(J(packed))))).toBe(J(results));
  });

  it('empty lists and missing lists come back the same', () => {
    const st = fourWeeks();
    const full = JSON.parse(J(Object.values(st.results).find((r) => r.trimmed !== true))) as { id: string; result: Record<string, unknown> };
    full.id = 'full'; full.result.shootout = []; full.result.penalties = [];
    const trimmed = JSON.parse(J(Object.values(st.results).find((r) => r.trimmed === true) ?? { id: 't', result: { goals: [] }, trimmed: true })) as { id: string };
    trimmed.id = 'trim';
    const r = { full, trim: trimmed, trim2: { id: 'trim2', result: { goals: [] }, trimmed: true } };
    expect(J(roundTrip(r))).toBe(J(r));
  });

  it('an empty results map is written as {}', () => {
    expect(packResults({})).toEqual({});
    expect(JSON.parse(saveToJson(newLeague(file, 'VAN', 3))).results).toEqual({});
  });

  it('a save from before rows loads the same', () => {
    const done = seasonDone();
    const o = JSON.parse(saveToJson(done));
    o.results = done.results;
    const old = J(o);
    expect(saveToJson(loadFromJson(old, file))).toBe(saveToJson(done));
  });

  it('saving does not change the state', () => {
    const done = seasonDone();
    const before = J(done.results);
    saveToJson(done);
    expect(J(done.results)).toBe(before);
  });

  it('a broken packed save says so', () => {
    const base = JSON.parse(saveToJson(fourWeeks())) as { results: { keys: Record<string, string[]>; games: Record<string, { result: Record<string, unknown[]> }> } };
    const withBroken = (edit: (r: typeof base.results) => void): string => {
      const o = JSON.parse(J(base)) as typeof base;
      edit(o.results);
      return J(o);
    };
    const firstFull = (r: typeof base.results): { result: Record<string, unknown[]> } => Object.values(r.games).find((g) => Array.isArray(g.result.goals) && Array.isArray(g.result.goals[0]))!;
    const texts = [
      withBroken((r) => { const l = firstFull(r).result.goals!; (l[0] as unknown[]).pop(); }),
      withBroken((r) => { r.games = { x: 5 } as never; }),
      withBroken((r) => { r.keys.goals = [1, 2] as never; }),
      withBroken((r) => { delete r.keys.goals; }),
    ];
    for (const t of texts) expect(() => loadFromJson(t, file)).toThrow(/damaged save: results/);
  });

  it('an item with an undefined value keeps its list as objects and comes back the same', () => {
    const goals = [{ a: 1, b: 2 }, { a: 3, b: undefined }, { a: 5, b: 6 }];
    const r = { g: { id: 'g', result: { goals }, trimmed: true } };
    const packed = packResults(r as never) as { games: Record<string, { result: { goals: unknown[] } }> };
    expect(packed.games.g!.result.goals.every((x) => !Array.isArray(x))).toBe(true);
    expect(J(unpackResults(JSON.parse(J(packed))))).toBe(J(r));
  });

  it('a list with one item in another key order, not the first, stays as objects and comes back the same', () => {
    const goals = [{ a: 1, b: 2 }, { a: 3, b: 4 }, { b: 6, a: 5 }];
    const r = { g: { id: 'g', result: { goals }, trimmed: true } };
    const packed = packResults(r as never) as { games: Record<string, { result: { goals: unknown[] } }> };
    expect(packed.games.g!.result.goals.every((x) => !Array.isArray(x))).toBe(true);
    expect(J(unpackResults(JSON.parse(J(packed))))).toBe(J(r));
  });
});

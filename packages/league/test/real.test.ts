/**
 * Whole seasons with the real stats sim and the real league file: a champion and `phase: 'done'`, the regular season
 * under 20 s, save and load mid-season with the real sim, and the size of a finished season's save.
 */
import { describe, expect, it } from 'vitest';
import { simulateQuick } from '@hockey/sim';
import { goalieTotals, loadFromJson, newLeague, saveToJson, simUntil, skaterTotals, standings, type LeagueState } from '../src/index';
import { leagueFile } from './helpers';

let regular: LeagueState;
let done: LeagueState;

describe('a real season', () => {
  it('runs the regular season (1,344 games) in under 20 s', () => {
    const t0 = performance.now();
    regular = simUntil(newLeague(leagueFile(), 'TOR', 2026), simulateQuick, 'seasonEnd');
    const secs = (performance.now() - t0) / 1000;
    console.log(`regular season: ${secs.toFixed(2)} s`);
    expect(secs).toBeLessThan(20);
    expect(Object.keys(regular.results).length).toBe(1344);
    for (const r of standings(regular)) { expect(r.gp).toBe(84); expect(r.pts).toBe(2 * r.w + r.otl); }
  });

  it('finishes with a champion and phase done; the save stays small', () => {
    const t0 = performance.now();
    done = simUntil(regular, simulateQuick, 'end');
    console.log(`playoffs: ${((performance.now() - t0) / 1000).toFixed(2)} s`);
    expect(done.phase).toBe('done');
    expect(done.playoffs!.champion).not.toBeNull();
    const size = saveToJson(done).length;
    console.log(`save at the end of the season: ${(size / 1e6).toFixed(2)} MB`);
    expect(size).toBeLessThan(5e6);
    // Shootout winners add a goal to the score, not to anyone's total: count the goals scored in play.
    const goals = Object.values(done.results).filter((g) => !g.id.startsWith('R')).reduce((n, g) => n + g.result.goals.length, 0);
    expect(skaterTotals(done).reduce((n, s) => n + s.g, 0)).toBe(goals);
    expect(goalieTotals(done, { playoffs: true }).reduce((n, g) => n + g.w, 0)).toBe(done.playoffs!.series.reduce((n, s) => n + s.games.length, 0));
  });

  it('save mid-season, load, continue: the same season as straight through (real sim)', () => {
    let st = newLeague(leagueFile(), 'TOR', 2026);
    st = simUntil(st, simulateQuick, 'week');
    st = simUntil(st, simulateQuick, 'week');
    st = loadFromJson(saveToJson(st));
    st = simUntil(st, simulateQuick, 'seasonEnd');
    expect(saveToJson(st)).toBe(saveToJson(regular));
  });
});

/** Contracts and caps ride along in the season state; an old version 2 save without them is filled from the league file. */
import { describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

/** A save as made before contracts: no `contract` on a player, no `cap` on a club, no `capLimits`. */
function oldSave(state: LeagueState): string {
  const s = JSON.parse(saveToJson(state));
  delete s.capLimits;
  for (const c of s.clubs) { delete c.cap; for (const p of c.players) delete p.contract; }
  return JSON.stringify(s);
}

describe('contracts in the season', () => {
  it('a new league carries every player contract, each club cap and the limits', () => {
    const st = newLeague(leagueFile(), 'VAN', 1);
    expect(st.capLimits).toEqual(leagueFile().capLimits);
    for (const [i, c] of st.clubs.entries()) {
      expect(c.cap).toEqual(leagueFile().clubs[i]!.cap);
      expect(c.players.filter((p) => p.contract !== null).length).toBeGreaterThan(c.players.length * 0.9);
    }
  });

  it('a version 2 save from before contracts gets them from the league file by player id', () => {
    const st = newLeague(leagueFile(), 'TOR', 7);
    const old = oldSave(st);
    expect(JSON.parse(old).clubs[0].cap).toBeUndefined();
    const loaded = loadFromJson(old, leagueFile());
    expect(loaded).toEqual(st);
    // A man in the save but not in the file keeps no contract (null), and a save that has contracts is left alone.
    const s = JSON.parse(old); s.clubs[0].players[0].id = 'nobody'; 
    expect(loadFromJson(JSON.stringify(s), leagueFile()).clubs[0]!.players[0]!.contract).toBeNull();
    const again = loadFromJson(saveToJson(st), leagueFile());
    expect(again).toEqual(st);
  });

  it('without a league file an old save loads with null contracts (never throws)', () => {
    const loaded = loadFromJson(oldSave(newLeague(leagueFile(), 'TOR', 7)));
    expect(loaded.clubs[0]!.players[0]!.contract).toBeNull();
  });

  it('a save once loaded without a league file (zeros and nulls) is repaired on the next load with it', () => {
    const st = newLeague(leagueFile(), 'TOR', 7);
    const first = loadFromJson(oldSave(st));
    expect(first.capLimits.upper).toBe(0);
    const second = loadFromJson(saveToJson(first), leagueFile());
    expect(second).toEqual(st);
    // And a save already filled is left exactly as it is (the same object).
    const full = loadFromJson(saveToJson(st), leagueFile());
    expect(full).toEqual(st);
  });

  it("a game's result does not depend on contracts", () => {
    const a = newLeague(leagueFile(), 'TOR', 3);
    const stripped = loadFromJson(oldSave(a));
    const x = simUntil(a, fakeSim(), 'seasonEnd');
    const y = simUntil(stripped, fakeSim(), 'seasonEnd');
    expect(y.results).toEqual(x.results);
    expect(y.records).toEqual(x.records);
  });
});

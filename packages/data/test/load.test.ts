/** Reading the snapshot: one stat row a player a season, names joined to the contracts pages. */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { capDate, joinCap, loadSnapshot, nameKey, type CapEntry, type RosterEntry } from '../src/load';

const DATA = resolve(__dirname, '../../../data/nhl/2026-12-05');

describe('names', () => {
  it('drop accents, punctuation and suffixes', () => {
    expect(nameKey('Tim Stützle')).toBe('tim stutzle');
    expect(nameKey("Jake O'Brien")).toBe('jake o brien');
    expect(nameKey('J.T. Miller')).toBe('j t miller');
    expect(nameKey('Paul Cotter Jr.')).toBe('paul cotter');
    expect(capDate('Sep. 17, 1997')).toBe('1997-09-17');
    expect(capDate('May. 1, 1996')).toBe('1996-05-01');
  });

  it('join two men of one name on one club by birth date', () => {
    const roster = (id: number, birthDate: string): RosterEntry => ({ id, first: 'Elias', last: 'Pettersson', number: 1, positionCode: 'C', shootsCatches: 'L', heightCm: 185, weightKg: 80, birthDate, club: 'VAN' });
    const cap = (born: string): CapEntry => ({ name: 'Pettersson, Elias', born, pos: 'C', draftOverall: null, draftYear: null, club: 'VAN', nhlGamesPlayed: null });
    const a = cap('Nov. 12, 1998'), b = cap('Feb. 16, 2004');
    const j = joinCap([roster(1, '2004-02-16'), roster(2, '1998-11-12')], [a, b]);
    expect(j.get(1)).toBe(b);
    expect(j.get(2)).toBe(a);
  });
});

describe('the snapshot', () => {
  const snap = loadSnapshot(DATA);
  it('has every roster player joined to a contracts entry of his birth date', () => {
    const j = joinCap(snap.roster, snap.cap);
    const bad = snap.roster.filter((p) => { const e = j.get(p.id); return !e || capDate(e.born) !== p.birthDate; });
    expect(bad.map((p) => `${p.club} ${p.first} ${p.last}`)).toEqual([]);
  });

  it('reads both seasons (stat rows are unique by player, or loading throws)', () => {
    expect(snap.skaters.cur.size).toBeGreaterThan(700);
    expect(snap.skaters.prev.size).toBeGreaterThan(900);
    expect(snap.goalies.prev.size).toBeGreaterThan(90);
    expect(snap.clubs.length).toBe(32);
  });
});

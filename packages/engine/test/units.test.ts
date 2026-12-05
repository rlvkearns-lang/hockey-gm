import { describe, it, expect } from 'vitest';
import { generateTeam } from '../src/roster-gen';
import { unitRating, unitsFor } from '../src/units';
import { SetupError, validateSetup } from '../src/validate';
import type { GameSetup, TeamDef } from '../src/types';
import { validSetup } from './helpers';

const forwardsOf = (t: TeamDef): Set<string> => new Set(t.lines.forwards.flat());
const defenceOf = (t: TeamDef): Set<string> => new Set(t.lines.defence.flat());

describe('special-teams units', () => {
  for (const seed of [1, 2, 9]) {
    it(`picked units have the right sizes and make-up, no goalie, no one twice in a unit (team ${seed})`, () => {
      const t = generateTeam(seed, 'Test', 'TST');
      const u = unitsFor(t);
      const f = forwardsOf(t), d = defenceOf(t);
      const goalies = new Set(t.players.filter((p) => p.position === 'G').map((p) => p.id));
      const check = (units: string[][], size: number, nf: number, count: number): void => {
        expect(units.length).toBe(count);
        for (const unit of units) {
          expect(unit.length).toBe(size);
          expect(new Set(unit).size).toBe(size);
          expect(unit.some((id) => goalies.has(id))).toBe(false);
          expect(unit.filter((id) => f.has(id)).length).toBe(nf);
          expect(unit.filter((id) => d.has(id)).length).toBe(size - nf);
        }
      };
      check(u.powerPlay, 5, 4, 2);
      check(u.penaltyKill, 4, 2, 2);
      check(u.overtime, 3, 2, 3);
      // The two power-play units share nobody, nor do the kill units.
      expect(new Set(u.powerPlay.flat()).size).toBe(10);
      expect(new Set(u.penaltyKill.flat()).size).toBe(8);
    });
  }

  it('the first units are the best by their ratings', () => {
    const t = generateTeam(4, 'Test', 'TST');
    const byId = new Map(t.players.map((p) => [p.id, p]));
    const u = unitsFor(t);
    const mean = (ids: string[], k: 'powerPlay' | 'penaltyKill' | 'overtime'): number => ids.reduce((a, id) => a + unitRating(byId.get(id)!, k), 0) / ids.length;
    expect(mean(u.powerPlay[0]!, 'powerPlay')).toBeGreaterThan(mean(u.powerPlay[1]!, 'powerPlay'));
    expect(mean(u.penaltyKill[0]!, 'penaltyKill')).toBeGreaterThan(mean(u.penaltyKill[1]!, 'penaltyKill'));
    expect(mean(u.overtime[0]!, 'overtime')).toBeGreaterThan(mean(u.overtime[2]!, 'overtime'));
    // Every man on the first power-play unit's forwards rates at least as high as every forward on the second.
    const ppF = (k: number): number[] => u.powerPlay[k]!.slice(0, 4).map((id) => unitRating(byId.get(id)!, 'powerPlay'));
    expect(Math.min(...ppF(0))).toBeGreaterThanOrEqual(Math.max(...ppF(1)));
  });

  it('a setup\'s own lists are used verbatim', () => {
    const t = generateTeam(5, 'Test', 'TST');
    const [l1, l2, l3, l4] = t.lines.forwards;
    const [p1, p2, p3] = t.lines.defence;
    const powerPlay = [[l4![0], l4![1], l4![2], l3![0], p3![1]], [l1![0], l1![1], l1![2], l2![2], p1![0]]];
    const penaltyKill = [[l2![0], l2![1], p2![0], p2![1]], [l3![1], l3![2], p3![0], p1![1]]];
    const overtime = [[l1![1], l2![1], p1![0]], [l3![0], l4![2], p2![1]]];
    const own: TeamDef = { ...t, lines: { ...t.lines, powerPlay, penaltyKill, overtime } };
    expect(unitsFor(own)).toEqual({ powerPlay, penaltyKill, overtime });
  });

  it('a setup naming a bad unit is rejected, and unitsFor picks its own for it', () => {
    const s: GameSetup = validSetup();
    const f = s.home.lines.forwards, d = s.home.lines.defence;
    s.home.lines = { ...s.home.lines, penaltyKill: [[f[0]![0], f[0]![0], d[0]![0], d[0]![1]]] };
    expect(() => validateSetup(s)).toThrow(SetupError);
    expect(unitsFor(s.home).penaltyKill.length).toBe(2);
    const t: GameSetup = validSetup();
    t.home.lines = { ...t.home.lines, powerPlay: [[t.home.lines.forwards[0]![0], t.home.lines.goalie, 'a', 'b', 'c']] };
    expect(() => validateSetup(t)).toThrow(/power-play unit/);
  });

  it('a unit\'s make-up is the GM\'s call: five forwards on a power play is valid; a goalie or a man twice is not', () => {
    const s: GameSetup = validSetup();
    const f = s.home.lines.forwards;
    const five = [f[0]![0], f[0]![1], f[0]![2], f[1]![0], f[1]![1]];
    s.home.lines = { ...s.home.lines, powerPlay: [five] };
    expect(() => validateSetup(s)).not.toThrow();
    expect(unitsFor(s.home).powerPlay).toEqual([five]);
    const g: GameSetup = validSetup();
    const gf = g.home.lines.forwards;
    g.home.lines = { ...g.home.lines, powerPlay: [[gf[0]![0], gf[0]![1], gf[0]![2], gf[1]![0], g.home.lines.goalie]] };
    expect(() => validateSetup(g)).toThrow(/names goalie/);
    const d: GameSetup = validSetup();
    const df = d.home.lines.forwards;
    d.home.lines = { ...d.home.lines, powerPlay: [[df[0]![0], df[0]![1], df[0]![2], df[1]![0], df[0]![0]]] };
    expect(() => validateSetup(d)).toThrow(/twice/);
  });

  it('a player may not have the extra-attacker slot X as his position', () => {
    const s: GameSetup = validSetup();
    (s.home.players[0] as { position: string }).position = 'X';
    expect(() => validateSetup(s)).toThrow(SetupError);
    try { validateSetup(s); } catch (e) { expect((e as SetupError).code).toBe('bad-position'); }
  });
});

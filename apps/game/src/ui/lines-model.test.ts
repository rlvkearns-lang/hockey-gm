import { describe, expect, it } from 'vitest';
import type { LinesView } from '../protocol';
import { lineupOf, patchOf, placePlayer, shown, swapSlots, trayIds, unitsOf } from './lines-model';

const opt = (id: string, position: string, scratched = false) => ({ id, name: id, position, overall: 70, points: 0, record: '', style: null, scratched });
const slots = (ids: string[], own = true) => ids.map((id, i) => ({ label: String(i), own: own ? id : '', playing: id, off: false }));
function view(coach: Partial<Record<string, boolean>> = {}): LinesView {
  const g = (key: LinesView['groups'][number]['key'], units: string[][]) => ({ key, label: key, coach: coach[key] ?? false, units: units.map((u, i) => ({ label: `U${i}`, slots: slots(u, !(coach[key] ?? false)) })) });
  return {
    club: 'VAN',
    skaters: [...'abcdefghijkl'].map((c) => opt(c, 'C')), goalies: [opt('g1', 'G'), opt('g2', 'G')],
    groups: [
      g('forwards', [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i'], ['j', 'k', 'l']]),
      g('defence', [['D1', 'D2'], ['D3', 'D4'], ['D5', 'D6']]),
      g('powerPlay', [['a', 'b', 'c', 'D1', 'D2'], ['d', 'e', 'f', 'D3', 'D4']]),
      g('penaltyKill', [['a', 'b', 'D1', 'D2'], ['d', 'e', 'D3', 'D4']]),
      g('overtime', [['a', 'b', 'D1'], ['d', 'e', 'D3'], ['g', 'h', 'D5']]),
    ],
    goalie: { own: null, starter: 'g1', backup: 'g2', backupEvery: 5 }, notes: [],
  };
}
const l = (coach = {}) => lineupOf(view(coach));
const at = (group: 'forwards' | 'defence' | 'powerPlay', unit: number, slot: number) => ({ group, unit, slot });

describe('swapSlots', () => {
  it('swaps two men in one line', () => {
    const o = swapSlots(l(), at('forwards', 0, 0), at('forwards', 0, 2))!;
    expect(o.forwards.units[0]).toEqual(['c', 'b', 'a']);
  });
  it('swaps across lines', () => {
    const o = swapSlots(l(), at('forwards', 0, 1), at('forwards', 3, 1))!;
    expect(o.forwards.units[0]).toEqual(['a', 'k', 'c']);
    expect(o.forwards.units[3]).toEqual(['j', 'b', 'l']);
  });
  it('swaps a forward with a defenceman: the line-up keeps each man once', () => {
    const o = swapSlots(l(), at('forwards', 0, 0), at('defence', 0, 1))!;
    expect(o.forwards.units[0]![0]).toBe('D2');
    expect(o.defence.units[0]![1]).toBe('a');
  });
  it('swaps what the slots show when one is the coach\'s pick', () => {
    const lu = l();
    lu.own.forwards.units[0]![0] = '';
    expect(shown(lu, at('forwards', 0, 0))).toBe('a');
    const o = swapSlots(lu, at('forwards', 0, 0), at('forwards', 1, 0))!;
    expect(o.forwards.units[0]![0]).toBe('d');
    expect(o.forwards.units[1]![0]).toBe('a');
  });
  it('is refused in a group left to the coach, and for one slot', () => {
    expect(swapSlots(l({ forwards: true }), at('forwards', 0, 0), at('forwards', 1, 0))).toBeNull();
    expect(swapSlots(l(), at('forwards', 0, 0), at('forwards', 0, 0))).toBeNull();
  });
  for (const g of ['powerPlay', 'penaltyKill', 'overtime'] as const) {
    it(`${g}: swapping across units never leaves a man twice in a unit (the man already there changes places within it)`, () => {
      const lu = l();
      const u = lu.own[g].units;
      u[0]![1] = u[1]![0]!; // PP1 = [X, Y, ...], PP2 = [Y, Z, ...]
      lu.playing[g] = u.map((x) => [...x]);
      const x = u[0]![0]!, y = u[1]![0]!;
      const o = swapSlots(lu, { group: g, unit: 0, slot: 0 }, { group: g, unit: 1, slot: 0 })!;
      for (const unit of o[g].units) expect(new Set(unit).size).toBe(unit.length);
      expect(o[g].units[0]!.slice(0, 2)).toEqual([y, x]);
      expect(o[g].units[1]![0]).toBe(x);
    });
  }
  it('uses the man the chip shows, never a hidden own pick the coach replaced', () => {
    const lu = l();
    lu.own.forwards.units[0]![0] = 'zz'; // the coach plays 'a' there instead
    const o = swapSlots(lu, at('forwards', 0, 0), at('forwards', 1, 0))!;
    expect(o.forwards.units[1]![0]).toBe('a');
    expect(o.forwards.units[0]![0]).toBe('d');
  });
  it('does not edit the line-up it was given', () => {
    const lu = l();
    swapSlots(lu, at('forwards', 0, 0), at('forwards', 0, 2));
    expect(lu.own.forwards.units[0]).toEqual(['a', 'b', 'c']);
  });
});

describe('placePlayer', () => {
  it('a spare takes a slot and the man he replaces leaves the line-up', () => {
    const v = view();
    v.skaters.push(opt('x', 'C'));
    const lu = lineupOf(v);
    const o = placePlayer(lu, at('forwards', 1, 1), 'x')!;
    expect(o.forwards.units[1]).toEqual(['d', 'x', 'f']);
    expect(trayIds(lineupOf({ ...v, groups: v.groups.map((g) => ({ ...g, units: g.units.map((u, i) => ({ ...u, slots: u.slots.map((sl, k) => ({ ...sl, own: o[g.key].units[i]![k]!, playing: o[g.key].units[i]![k]! })) })) })) }), v, 'forwards')).toEqual(['e']);
  });
  it('a man already in another line swaps with the man he replaces', () => {
    const o = placePlayer(l(), at('forwards', 0, 0), 'k')!;
    expect(o.forwards.units[0]![0]).toBe('k');
    expect(o.forwards.units[3]![1]).toBe('a');
  });
  it('a defenceman from a pair takes a forward slot and the forward goes to his pair', () => {
    const o = placePlayer(l(), at('forwards', 0, 0), 'D3')!;
    expect(o.forwards.units[0]![0]).toBe('D3');
    expect(o.defence.units[1]![0]).toBe('a');
  });
  it('a man in another unit of a special-teams group is left there: only the unit is a pool', () => {
    const o = placePlayer(l(), at('powerPlay', 0, 0), 'd')!;
    expect(o.powerPlay.units[0]![0]).toBe('d');
    expect(o.powerPlay.units[1]![0]).toBe('d');
  });
  it('a man already in the same unit swaps places within it', () => {
    const o = placePlayer(l(), at('powerPlay', 0, 0), 'c')!;
    expect(o.powerPlay.units[0]).toEqual(['c', 'b', 'a', 'D1', 'D2']);
  });
  it('a coach-picked slot takes the man and gives him the coach\'s pick shown', () => {
    const lu = l();
    lu.own.forwards.units[0]![0] = '';
    const o = placePlayer(lu, at('forwards', 0, 0), 'k')!;
    expect(o.forwards.units[0]![0]).toBe('k');
    expect(o.forwards.units[3]![1]).toBe('a');
  });
  it('is refused in a group left to the coach', () => {
    expect(placePlayer(l({ defence: true }), at('defence', 0, 0), 'a')).toBeNull();
  });
});

describe('patchOf and the goalie', () => {
  it('sends the same patch shape as the selects did', () => {
    const o = swapSlots(l(), at('forwards', 0, 0), at('forwards', 0, 2))!;
    const p = patchOf(o, null);
    expect(p.lines!.forwards[0]).toEqual(['c', 'b', 'a']);
    expect(p.lines!.goalie).toBe('');
    expect(p.goalie).toBeNull();
    expect(patchOf(o, 'g2').goalie).toBe('g2');
  });
  it('is all null when every group is the coach\'s', () => {
    const all = { forwards: true, defence: true, powerPlay: true, penaltyKill: true, overtime: true };
    const p = patchOf(l(all).own, null);
    expect(p.lines).toBeNull();
    expect(p.units).toBeNull();
  });
  it('a group left to the coach is sent empty', () => {
    const p = patchOf(l({ defence: true }).own, 'g1');
    expect(p.lines!.defence).toEqual([]);
    expect(p.goalie).toBe('g1');
  });
});

describe('trayIds', () => {
  it('lists the spares, the dressed before the scratched, natural position first', () => {
    const v = view();
    v.skaters = [...v.skaters, opt('s1', 'C', true), opt('x', 'C'), opt('dx', 'LD'), opt('sd', 'LD', true)];
    const lu = lineupOf(v);
    expect(trayIds(lu, v, 'forwards')).toEqual(['x', 'dx', 's1', 'sd']);
    expect(trayIds(lu, v, 'defence')).toEqual(['dx', 'x', 'sd', 's1']);
  });
  it('a unit group lists every dressed skater, those in no unit first, and never a scratched man', () => {
    const v = view();
    v.skaters = [...v.skaters, opt('x', 'C'), opt('s1', 'C', true)];
    const lu = lineupOf(v);
    for (const g of ['powerPlay', 'penaltyKill', 'overtime'] as const) {
      const t = trayIds(lu, v, g);
      expect(t).toContain('a');
      expect(t).toContain('d');
      expect(t).not.toContain('s1');
      expect(t.length).toBe(v.skaters.length - 1);
    }
    const pp = trayIds(lu, v, 'powerPlay');
    expect(pp.indexOf('x')).toBeLessThan(pp.indexOf('a'));
    expect(unitsOf(lu, 'powerPlay', 'a')).toEqual([0]);
    expect(unitsOf(lu, 'powerPlay', 'x')).toEqual([]);
  });
  it('a man in PP1 can be placed into PP2 from the tray (the tray holds him)', () => {
    const v = view();
    const lu = lineupOf(v);
    expect(trayIds(lu, v, 'powerPlay')).toContain('a');
    const o = placePlayer(lu, at('powerPlay', 1, 0), 'a')!;
    expect(o.powerPlay.units[1]![0]).toBe('a');
  });
});

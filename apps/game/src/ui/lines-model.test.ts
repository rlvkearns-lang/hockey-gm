import { describe, expect, it } from 'vitest';
import type { LinesView } from '../protocol';
import { lineupOf, lockSlot, patchOf, placePlayer as placeMoved, shown, swapSlots as swapMoved, trayIds, unitsOf, unlockSlot, type Lineup, type SlotRef } from './lines-model';

/** The owner's slots after a move (the locks are tested apart). */
const swapSlots = (l: Lineup, a: SlotRef, b: SlotRef) => swapMoved(l, a, b)?.own ?? null;
const placePlayer = (l: Lineup, s: SlotRef, id: string) => placeMoved(l, s, id)?.own ?? null;

const opt = (id: string, position: string, scratched = false) => ({ id, name: id, position, shoots: 'L' as const, overall: 70, points: 0, record: '', style: null, scratched, potential: null, trend: null, age: 25, gp: 0, g: 0, a: 0, wins: 0, svPct: '', playoffs: null, contract: null });
const slots = (ids: string[], own = true) => ids.map((id, i) => ({ label: String(i), own: own ? id : '', playing: id, off: false, lock: '' }));
function view(coach: Partial<Record<string, boolean>> = {}): LinesView {
  const g = (key: LinesView['groups'][number]['key'], units: string[][]) => ({ key, label: key, coach: coach[key] ?? false, units: units.map((u, i) => ({ label: `U${i}`, slots: slots(u, !(coach[key] ?? false)) })) });
  return {
    club: 'VAN', hasPlayoffs: false, inPlayoffs: false,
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
  it('is refused for one slot', () => {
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
  it('a unit group lists the dressed skaters who are in no unit of it, never a scratched or an undressed man', () => {
    const v = view();
    v.skaters = [...v.skaters, opt('x', 'C'), opt('s1', 'C', true), ...['D1', 'D2', 'D3', 'D4', 'D5', 'D6'].map((d) => opt(d, 'LD'))];
    const lu = lineupOf(v);
    for (const g of ['powerPlay', 'penaltyKill', 'overtime'] as const) {
      const t = trayIds(lu, v, g);
      expect(t).not.toContain('s1');
      expect(t).not.toContain('x');
      for (const id of t) expect(unitsOf(lu, g, id)).toEqual([]);
      expect(t.length).toBe(18 - new Set(lu.own[g].units.flat()).size);
    }
    expect(trayIds(lu, v, 'powerPlay')).toContain('k');
    expect(trayIds(lu, v, 'powerPlay')).not.toContain('a');
  });
  it('tray-first placing works for any man the tray lists, in every unit; a man in PP1 reaches PP2 by a slot swap', () => {
    const v = view();
    const lu = lineupOf(v);
    const spare = 'k';
    for (const u of [0, 1]) expect(placePlayer(lu, at('powerPlay', u, 2), spare)!.powerPlay.units[u]![2]).toBe(spare);
    const o = swapSlots(lu, at('powerPlay', 0, 0), at('powerPlay', 1, 0))!;
    expect(o.powerPlay.units[1]![0]).toBe('a');
    for (const unit of o.powerPlay.units) expect(new Set(unit).size).toBe(unit.length);
  });
  it('the duplicate scan on a unit swap goes by what the chips show, not by the owner\'s hidden picks', () => {
    const lu = l();
    lu.own.powerPlay.units[0]![1] = 'hidden'; // the coach plays 'b' in PP1 slot 1
    lu.playing.powerPlay[1]![0] = 'b'; // and PP2 slot 0 shows 'b' too
    lu.own.powerPlay.units[1]![0] = 'b';
    const o = swapSlots(lu, at('powerPlay', 0, 0), at('powerPlay', 1, 0))!;
    // 'b' lands in PP1 slot 0 while PP1 slot 1 shows 'b': that slot takes 'a'.
    expect(o.powerPlay.units[0]![0]).toBe('b');
    expect(o.powerPlay.units[0]![1]).toBe('a');
  });
});

describe('locks in a group the coach decides', () => {
  const lc = () => l({ forwards: true });
  it('placing a man locks him in the slot and leaves the owner\'s slots alone', () => {
    const m = placeMoved(lc(), at('forwards', 0, 1), 'k')!;
    expect(m.locks).toEqual({ 'forwards:0:1': 'k' });
    expect(m.own.forwards.units.flat().every((x) => x === '')).toBe(true);
  });
  it('a man locked in another line moves his lock (once in the line-up)', () => {
    const lu = lc();
    lu.locks = { 'forwards:3:1': 'k' };
    const m = placeMoved(lu, at('forwards', 0, 1), 'k')!;
    expect(m.locks).toEqual({ 'forwards:0:1': 'k' });
  });
  it('a swap locks only the man moved (the first slot\'s), where he lands; the other is the coach\'s', () => {
    const m = swapMoved(lc(), at('forwards', 0, 1), at('forwards', 3, 1))!;
    expect(m.locks).toEqual({ 'forwards:3:1': 'b' });
    const back = swapMoved(lc(), at('forwards', 3, 1), at('forwards', 0, 1))!;
    expect(back.locks).toEqual({ 'forwards:0:1': 'k' });
  });
  it('a swap takes the moved man\'s old lock with him and drops the lock of the man who leaves the other slot', () => {
    const lu = lc();
    lu.locks = { 'forwards:0:1': 'b', 'forwards:3:1': 'k' };
    const m = swapMoved(lu, at('forwards', 0, 1), at('forwards', 3, 1))!;
    expect(m.locks).toEqual({ 'forwards:3:1': 'b' });
  });
  it('a swap between a coach group and a group the owner sets locks in one and writes in the other', () => {
    const lu = l({ forwards: true });
    const m = swapMoved(lu, at('forwards', 0, 0), at('defence', 0, 1))!;
    expect(m.locks).toEqual({});
    expect(m.own.defence.units[0]![1]).toBe('a');
    const back = swapMoved(lu, at('defence', 0, 1), at('forwards', 0, 0))!;
    expect(back.locks).toEqual({ 'forwards:0:0': 'D2' });
    expect(back.own.defence.units[0]![1]).toBe('a');
  });
  it('lock and unlock a slot, a lock on an empty slot refused', () => {
    const lu = lc();
    const m = lockSlot(lu, at('forwards', 2, 0))!;
    expect(m.locks).toEqual({ 'forwards:2:0': 'g' });
    lu.locks = m.locks;
    expect(unlockSlot(lu, at('forwards', 2, 0)).locks).toEqual({});
    lu.playing.forwards[2]![0] = '';
    expect(lockSlot(lu, at('forwards', 2, 0))).toBeNull();
  });
  it('a locked man in a unit group is locked once in the unit, and may be locked in another unit', () => {
    const lu = l({ powerPlay: true });
    lu.locks = { 'powerPlay:0:0': 'x' };
    const m = placeMoved(lu, at('powerPlay', 0, 3), 'x')!;
    expect(m.locks).toEqual({ 'powerPlay:0:3': 'x' });
    lu.locks = { 'powerPlay:1:0': 'x' };
    expect(placeMoved(lu, at('powerPlay', 0, 3), 'x')!.locks).toEqual({ 'powerPlay:1:0': 'x', 'powerPlay:0:3': 'x' });
  });
  it('the patch carries the locks', () => {
    const lu = lc();
    const m = placeMoved(lu, at('forwards', 0, 1), 'k')!;
    expect(patchOf(m.own, null, m.locks).locks).toEqual({ 'forwards:0:1': 'k' });
    expect(patchOf(m.own, null).locks).toEqual({});
  });
});

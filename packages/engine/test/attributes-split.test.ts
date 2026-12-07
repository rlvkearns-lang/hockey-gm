/**
 * Attribute changes, Task 1: the two shooting ratings are split into wrist and slap accuracy and power, read by the kind
 * of shot taken (attributes.ts accuracyFor / powerFor); hand-eye and durability join the list.
 */
import { describe, it, expect } from 'vitest';
import { SKATER_ATTRS, accuracyFor, powerFor } from '../src/attributes';
import { hardClearPlan, isOneTimerPass, pressureOn, shotKindAt, shotSpeedOf, shotTypeFor, spreadOf, type HardClearPlan } from '../src/actions';
import { earnedBadges } from '../src/badges';
import { listOptions } from '../src/options';
import { RINK } from '../src/rink';
import { SetupError, validateSetup } from '../src/validate';
import type { GameState, PlayerDef, ShotType } from '../src/types';
import { def, defs, place, skater, stateWith, validSetup } from './helpers';

/** The distance the badge tests' spread uses (badges.test.ts shotSpreadFor). */
const D = 10;
const KINDS: ShotType[] = ['wrist', 'slap', 'oneTimer', 'backhand', 'wraparound'];
/** A shooter rated high on one kind and low on the other. */
const slapRated = def({ slapAccuracy: 95, slapPower: 95, wristAccuracy: 40, wristPower: 40 });
const wristRated = def({ slapAccuracy: 40, slapPower: 40, wristAccuracy: 95, wristPower: 95 });

/**
 * Home `slot` carries at (x, y): two defenders stand at the net (no breakaway), the rest of his opponents far up ice and
 * his teammates behind him.
 */
function unpressured(x: number, y: number, slot: 'LD' | 'C'): GameState {
  const st = stateWith({ carrier: 'home', puckX: x, puckY: y, carrierSlot: slot });
  for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
  for (const s of st.skaters) if (s.side === 'home' && s.slot !== slot) s.pos = { x: x - 10, y: s.pos.y };
  place(st, 'away:LD', 25, 3); place(st, 'away:RD', 25, -3);
  return st;
}
/** The value of the shoot option `d` (as the carrier of `st`, playing `slot`) lists. */
function shootValue(st: GameState, d: PlayerDef, slot: 'LD' | 'C'): number {
  const id = st.carrierId!;
  const me = { ...d, id, position: slot };
  const ds = new Map(defs); ds.set(id, me);
  const o = listOptions(st, me, ds, []).find((x) => x.kind === 'shoot');
  expect(o).toBeDefined();
  return o!.value;
}
/** The kind shotTypeFor gives the carrier of `st` now. */
function kindOf(st: GameState): ShotType {
  const s = st.skaters.find((k) => k.id === st.carrierId)!;
  const p = st.puck.pos, d = Math.hypot(RINK.goalLineX - p.x, p.y);
  return shotTypeFor(st, s, 'L', d, pressureOn(st, s));
}
/** The value of the pass from home RW (at the puck) to home LW, with `recv` as the LW. */
function passValue(st: GameState, recv: PlayerDef): number {
  const ds = new Map(defs); ds.set('home-LW', { ...recv, id: 'home-LW', position: 'LW' });
  const me = ds.get('home-RW')!;
  const o = listOptions(st, me, ds, []).find((x) => x.kind === 'pass' && x.toId === 'home-LW');
  expect(o).toBeDefined();
  return o!.value;
}
/** Home RW with the puck at (20, 8) in the zone, home LW at (lwX, lwY), nobody else near. */
function passFrom(lwX: number, lwY: number): GameState {
  const st = stateWith({ carrier: 'home', puckX: 20, puckY: 8, carrierSlot: 'RW' });
  for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
  place(st, 'home:C', 8, 0); place(st, 'home:LD', 5, 8); place(st, 'home:RD', 5, -8);
  place(st, 'home:LW', lwX, lwY);
  return st;
}

describe('the shooting ratings split by kind', () => {
  it('the list has 28 ratings, the four shooting ratings first, hand-eye after puck handling, durability then deking last', () => {
    expect(SKATER_ATTRS.length).toBe(28);
    expect(SKATER_ATTRS.slice(0, 4)).toEqual(['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower']);
    expect(SKATER_ATTRS[SKATER_ATTRS.indexOf('puckHandling') + 1]).toBe('handEye');
    expect(SKATER_ATTRS[26]).toBe('durability');
    expect(SKATER_ATTRS[27]).toBe('deking');
    for (const gone of ['shootingAccuracy', 'shootingPower', 'injuryProneness']) expect(SKATER_ATTRS as readonly string[]).not.toContain(gone);
  });
  it('each shot kind reads its own rating', () => {
    const a = def({ wristAccuracy: 90, wristPower: 80, slapAccuracy: 50, slapPower: 95 }).attrs;
    expect([accuracyFor(a, 'wrist'), accuracyFor(a, 'backhand'), accuracyFor(a, 'slap'), accuracyFor(a, 'oneTimer')]).toEqual([90, 90, 50, 50]);
    expect([powerFor(a, 'wrist'), powerFor(a, 'backhand'), powerFor(a, 'slap'), powerFor(a, 'oneTimer')]).toEqual([80, 80, 95, 95]);
  });
  it('a slap shot is as fast as slap power makes it and a wrist shot as wrist power makes it', () => {
    const hi = def({ slapPower: 95, wristPower: 40 }), lo = def({ slapPower: 40, wristPower: 95 });
    expect(shotSpeedOf(hi, 'slap')).toBeGreaterThan(shotSpeedOf(lo, 'slap'));
    expect(shotSpeedOf(hi, 'oneTimer')).toBeGreaterThan(shotSpeedOf(lo, 'oneTimer'));
    expect(shotSpeedOf(hi, 'wrist')).toBeLessThan(shotSpeedOf(lo, 'wrist'));
    expect(shotSpeedOf(hi, 'backhand')).toBeLessThan(shotSpeedOf(lo, 'backhand'));
  });
  it('spread follows the accuracy of the kind taken', () => {
    const w = def({ wristAccuracy: 95, slapAccuracy: 40 });
    // same distance, pressure 0, not rushed: his wrist spread is tighter than an all-70 player's, his slap spread wider
    expect(spreadOf(w, D, 0, 'wrist', 0, 0)).toBeLessThan(spreadOf(def(), D, 0, 'wrist', 0, 0));
    expect(spreadOf(w, D, 0, 'slap', 0, 0)).toBeGreaterThan(spreadOf(def(), D, 0, 'slap', 0, 0));
  });
  it('with all four shooting ratings equal, every kind reads that number (the old single-rating behaviour)', () => {
    for (const r of [1, 55, 100]) {
      const a = def({ wristAccuracy: r, wristPower: r, slapAccuracy: r, slapPower: r }).attrs;
      for (const k of KINDS) { expect(accuracyFor(a, k)).toBe(r); expect(powerFor(a, k)).toBe(r); }
    }
  });
  it('valuation uses the kind that would be taken: from the point unpressured (a slap shot) the slap-rated shooter values the shot higher than the wrist-rated one; from the slot the order reverses', () => {
    const point = unpressured(12, 8, 'LD');
    expect(kindOf(point)).toBe('slap');
    expect(shootValue(point, slapRated, 'LD')).toBeGreaterThan(shootValue(point, wristRated, 'LD'));
    const slot = unpressured(21, 0, 'C');
    expect(kindOf(slot)).toBe('wrist');
    expect(shootValue(slot, wristRated, 'C')).toBeGreaterThan(shootValue(slot, slapRated, 'C'));
  });
  it('a pass that would be a one-timer is valued by the receiver\'s slap ratings, any other pass by his wrist ratings', () => {
    // Across the slot from (20, 8) to (21, -5): a one-timer pass.
    const across = passFrom(21, -5);
    expect(passValue(across, slapRated)).toBeGreaterThan(passValue(across, wristRated));
    // To a man on the same side, nearer the net: no one-timer.
    const same = passFrom(23, 3);
    expect(passValue(same, wristRated)).toBeGreaterThan(passValue(same, slapRated));
  });
  it('an old setup that still carries shootingAccuracy and lacks wristAccuracy fails validation with bad-attribute naming wristAccuracy', () => {
    const s = validSetup();
    const a = s.home.players[0]!.attrs as unknown as Record<string, number>;
    a.shootingAccuracy = 80; delete a.wristAccuracy;
    let err: unknown = null;
    try { validateSetup(s); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(SetupError);
    expect((err as SetupError).code).toBe('bad-attribute');
    expect((err as SetupError).message).toMatch(/wristAccuracy/);
  });
  it('Heavy Slapshot is earned at slap power 88, One-Timer at slap accuracy 85 with the shoot habit, Quick Release at wrist accuracy 88 with poise 75; none from the wrist or slap rating of the other kind', () => {
    const shoots = { ...def().tendencies, shoot: 0.6 };
    expect(earnedBadges(def({ slapPower: 88 }))).toEqual(['Heavy Slapshot']);
    expect(earnedBadges(def({ wristPower: 99 }))).toEqual([]);
    expect(earnedBadges(def({ slapAccuracy: 85, tendencies: shoots }))).toEqual(['One-Timer']);
    expect(earnedBadges(def({ wristAccuracy: 85, tendencies: shoots }))).toEqual([]);
    expect(earnedBadges(def({ wristAccuracy: 88, poise: 75 }))).toEqual(['Quick Release']);
    expect(earnedBadges(def({ slapAccuracy: 88, poise: 75 }))).toEqual([]);
  });
  it('a hard clear\'s speed rises with slap power and not with wrist power', () => {
    const out: HardClearPlan = { glass: false, aim: { x: 0, y: 0 }, speed: 0, vz: 0 };
    // (Final review M2: the glass case's puck at y 11.5, inside the rink and within glassWall of the boards; it was 13.5,
    // outside it. Each case asserts the branch it takes.)
    for (const [x, y, glass] of [[-20, 11.5, true], [-20, 0, false]] as const) {
      const st = stateWith({ carrier: 'home', puckX: x, puckY: y, carrierSlot: 'LD' });
      const s = skater(st, 'home', 'LD');
      const v = (d: PlayerDef): number => hardClearPlan(st, s, d, out).speed;
      hardClearPlan(st, s, def(), out);
      expect(out.glass).toBe(glass);
      expect(v(def({ slapPower: 95 }))).toBeGreaterThan(v(def({ slapPower: 40 })));
      expect(v(def({ wristPower: 95 }))).toBe(v(def({ wristPower: 40 })));
    }
  });
});

/**
 * Home LD with the puck at (9, 9) just inside the blue line, home RD at (9, -9), every opponent far up ice (final review I1:
 * the reviewer's blue-line case). The pass along the line is no one-timer, and RD 20 m out, unpressured, would take a slapshot.
 */
function dToD(): GameState {
  const st = stateWith({ carrier: 'home', puckX: 9, puckY: 9, carrierSlot: 'LD' });
  for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
  place(st, 'home:RD', 9, -9); place(st, 'home:C', 3, 0); place(st, 'home:LW', 2, 8); place(st, 'home:RW', 2, -8);
  place(st, 'away:LD', 25, 3); place(st, 'away:RD', 25, -3);
  return st;
}
/** The value of the pass from home LD to home RD in `st`, with `recv` as the RD. */
function dPassValue(st: GameState, recv: PlayerDef): number {
  const ds = new Map(defs); ds.set('home-RD', { ...recv, id: 'home-RD', position: 'RD' });
  const me = { ...ds.get('home-LD')!, id: st.carrierId! };
  const o = listOptions(st, me, ds, []).find((x) => x.kind === 'pass' && x.toId === 'home-RD');
  expect(o).toBeDefined();
  return o!.value;
}

describe('the kind that would be taken is the kind valued (final review I1)', () => {
  it('shotKindAt: a one-timer when it is one; a slapshot from slapFrom m or more under slapPressure; else a wrist shot', () => {
    expect(shotKindAt(5, 0, true)).toBe('oneTimer');
    expect(shotKindAt(20, 0, true)).toBe('oneTimer');
    expect(shotKindAt(11, 0.29, false)).toBe('slap');
    expect(shotKindAt(10.99, 0, false)).toBe('wrist');
    expect(shotKindAt(20, 0.3, false)).toBe('wrist');
  });
  it('a D-to-D pass along the blue line is valued by the slapshot the receiver would take: a slap-rated point man above a wrist-rated one', () => {
    const st = dToD();
    const ld = st.skaters.find((k) => k.id === st.carrierId)!;
    expect(isOneTimerPass(st, ld, { x: 9, y: -9 })).toBe(false);
    expect(shotKindAt(Math.hypot(RINK.goalLineX - 9, -9), 0, false)).toBe('slap');
    expect(dPassValue(st, slapRated)).toBeGreaterThan(dPassValue(st, wristRated));
  });
  it('a breakaway carry lane is valued by the kind he would take at its end: a slapshot 11 m or more out, unpressured; a wrist shot in close', () => {
    /** The breakaway carry's value and its end's distance from the net, with home LD (`d`) alone with the puck at (x, y). */
    const breakCarry = (x: number, y: number, d: PlayerDef): { value: number; endD: number } => {
      const st = stateWith({ carrier: 'home', puckX: x, puckY: y, carrierSlot: 'LD' });
      for (const k of st.skaters) if (k.side === 'away') k.pos = { x: -20, y: k.pos.y };
      for (const k of st.skaters) if (k.side === 'home' && k.slot !== 'LD') k.pos = { x: x - 10, y: k.pos.y };
      const id = st.carrierId!;
      const me = { ...d, id, position: 'LD' as const };
      const ds = new Map(defs); ds.set(id, me);
      const opts = listOptions(st, me, ds, []);
      const c = opts.find((o) => o.kind === 'carry' && o.lane === 'net');
      expect(c).toBeDefined();
      const to = (c as { to: { x: number; y: number } }).to;
      return { value: c!.value, endD: Math.hypot(RINK.goalLineX - to.x, to.y) };
    };
    const far = breakCarry(9, 9, slapRated);
    expect(far.endD).toBeGreaterThanOrEqual(11);
    expect(far.value).toBeGreaterThan(breakCarry(9, 9, wristRated).value);
    const near = breakCarry(20, 2, wristRated);
    expect(near.endD).toBeLessThan(11);
    expect(near.value).toBeGreaterThan(breakCarry(20, 2, slapRated).value);
  });
});

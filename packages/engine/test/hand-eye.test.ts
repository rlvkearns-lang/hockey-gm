import { describe, it, expect } from 'vitest';
import { tipChance } from '../src/tips';
import { planPass, receiveChance, type PassPlan } from '../src/passing';
import { hardClearPlan, isOneTimerPass, knockChance, oneTimerAccuracy, spreadOf, type HardClearPlan } from '../src/actions';
import { listOptions } from '../src/options';
import { TUNING } from '../src/tuning';
import { hardClearOutlook, type HardClearOutlook } from '../src/options';
import { bladePos } from '../src/blade';
import type { PlayerDef, ShotType } from '../src/types';
import { def, defs, place, skater, stateWith } from './helpers';

const NO_TIE = 0;
/** A player with every rating 70 but these, and these badges. */
const he = (h: number, more: Record<string, number> = {}, badges: PlayerDef['badges'] = []): PlayerDef => ({ ...def({ handEye: h, ...more }), badges });

// Today's readings for a player rated 70 throughout, taken at the commit before hand-eye was read (97e7a44).
const TODAY = {
  tip: 0.3, tipFinisher: 0.38,
  receive12: 0.97, receive20: 0.8099999999999999, receive30: 0.61,
  oneTimer: 0.43124999999999997, oneTimerBadge: 0.27599999999999997,
  knockStick: 0.3366, knockBody: 0.2244,
};

describe('hand-eye (attribute changes, Task 2)', () => {
  it('at hand-eye 70 every reading equals today\'s: tip chance, receive chance at 12, 20 and 30 m/s, one-timer spread, knock-down chance', () => {
    const p = def({});
    expect(tipChance(p)).toBeCloseTo(TODAY.tip, 12);
    expect(tipChance(he(70, {}, ['Net-Front Finisher']))).toBeCloseTo(TODAY.tipFinisher, 12);
    expect(receiveChance(p, 12, false, 0, NO_TIE)).toBeCloseTo(TODAY.receive12, 12);
    expect(receiveChance(p, 20, false, 0, NO_TIE)).toBeCloseTo(TODAY.receive20, 12);
    expect(receiveChance(p, 30, false, 0, NO_TIE)).toBeCloseTo(TODAY.receive30, 12);
    expect(spreadOf(p, 10, 0.3, 'oneTimer', 0, 0)).toBeCloseTo(TODAY.oneTimer, 12);
    expect(spreadOf(he(70, {}, ['One-Timer']), 10, 0.3, 'oneTimer', 0, 0)).toBeCloseTo(TODAY.oneTimerBadge, 12);
    expect(knockChance(p, 20, true)).toBeCloseTo(TODAY.knockStick, 12);
    expect(knockChance(p, 20, false)).toBeCloseTo(TODAY.knockBody, 12);
  });

  it('tips: hand-eye 95 tips more often than hand-eye 45 with everything else equal; puck handling no longer moves the tip chance', () => {
    expect(tipChance(he(95))).toBeGreaterThan(tipChance(he(45)));
    expect(tipChance(he(70, { puckHandling: 95 }))).toBe(tipChance(he(70, { puckHandling: 45 })));
    expect(tipChance(he(70, { wristAccuracy: 95 }))).toBe(tipChance(he(70, { wristAccuracy: 45 })));
  });

  it('taking a pass: at 30 m/s hand-eye 100 loses 30% less to the pace than hand-eye 70, and hand-eye 40 loses 30% more', () => {
    // Puck handling 140 - h keeps the mean of the two at 70, so the per-point term adds nothing to either reading (at
    // puck handling 70 a hand-eye 100 receiver's 12 m/s reading would sit on the 0.97 clamp and hide the pace).
    const lossAt = (h: number): number => receiveChance(def({ handEye: h, puckHandling: 140 - h }), 12, false, 0, NO_TIE)
      - receiveChance(def({ handEye: h, puckHandling: 140 - h }), 30, false, 0, NO_TIE);
    expect(lossAt(100) / lossAt(70)).toBeCloseTo(0.7, 9);
    expect(lossAt(40) / lossAt(70)).toBeCloseTo(1.3, 9);
  });

  it('taking a pass: the per-point term reads the mean of puck handling and hand-eye (70/100 equals 100/70 equals 85/85 at 12 m/s)', () => {
    // From behind him (less 0.15), so that no reading sits on the 0.97 clamp.
    const at12 = (ph: number, h: number): number => receiveChance(def({ puckHandling: ph, handEye: h }), 12, true, 0, NO_TIE);
    expect(at12(70, 100)).toBeCloseTo(at12(100, 70), 12);
    expect(at12(70, 100)).toBeCloseTo(at12(85, 85), 12);
    expect(at12(85, 85)).toBeCloseTo(0.97 - 0.15 + 0.002 * 15, 12);
    expect(at12(85, 85)).toBeGreaterThan(at12(70, 70));
  });

  it('a one-timer from hand-eye 95 has a tighter spread than from hand-eye 45; a wrist shot\'s spread does not move with hand-eye', () => {
    expect(spreadOf(he(95), 10, 0.3, 'oneTimer', 0, 0)).toBeLessThan(spreadOf(he(45), 10, 0.3, 'oneTimer', 0, 0));
    expect(spreadOf(he(95), 10, 0.3, 'oneTimer', 0, 0) / spreadOf(he(70), 10, 0.3, 'oneTimer', 0, 0)).toBeCloseTo(1 - 0.004 * 25, 12);
    for (const t of ['wrist', 'slap', 'backhand', 'wraparound'] as ShotType[]) {
      expect(spreadOf(he(95), 10, 0.3, t, 0, 0)).toBe(spreadOf(he(45), 10, 0.3, t, 0, 0));
    }
  });

  it('knocking a clear out of the air is likelier at hand-eye 95 than at 45', () => {
    expect(knockChance(he(95), 20, true)).toBeGreaterThan(knockChance(he(45), 20, true));
    expect(knockChance(he(95), 20, false)).toBeGreaterThan(knockChance(he(45), 20, false));
    expect(knockChance(he(95), 20, false) / knockChance(he(70), 20, false)).toBeCloseTo(1 + 0.005 * 25, 12);
  });

  it('hand-eye 1 and 100 keep every chance within 0.03 to 0.97 and every spread above 0, with and without the Net-Front Finisher badge', () => {
    for (const h of [1, 100]) {
      for (const badges of [[], ['Net-Front Finisher'], ['Net-Front Finisher', 'One-Timer', 'Stick Checker']] as PlayerDef['badges'][]) {
        for (const r of [1, 100]) {
          const p = he(h, { iq: r, puckHandling: r, stickChecking: r, defensivePositioning: r, slapAccuracy: r }, badges);
          const chances = [tipChance(p), tipChance(p, 1)];
          for (const v of [0, 12, 16, 20, 30, 40]) for (const behind of [false, true]) for (const c of [0, 1]) chances.push(receiveChance(p, v, behind, c, NO_TIE));
          for (const v of [3, 12, 20, 40]) chances.push(knockChance(p, v, true), knockChance(p, v, false));
          for (const c of chances) { expect(c).toBeGreaterThanOrEqual(0.03); expect(c).toBeLessThanOrEqual(0.97); }
          for (const d of [0, 10, 30]) for (const pr of [0, 1]) expect(spreadOf(p, d, pr, 'oneTimer', 0, 0)).toBeGreaterThan(0);
        }
      }
    }
  });

  it('valuation follows: a pass at 30 m/s to a hand-eye 95 receiver is valued above the same pass to a hand-eye 45 receiver', () => {
    // The planner never plays a pass that arrives faster than TUNING.pass.maxReceiveSpeed (16 m/s), so 30 m/s cannot be
    // planned: this is a hard one it does play, 14 m from a passer rated 100, arriving at about 15 m/s. The valuation reads
    // the plan's chance (options.ts, pp.chance).
    const planTo = (h: number): PassPlan => {
      const st = stateWith({ carrier: 'home', puckX: -15 });
      for (const s of st.skaters) if (s.side !== 'home' || (s.slot !== 'RW' && s.slot !== 'C')) s.onIce = false;
      const rw = skater(st, 'home', 'RW');
      bladePos(rw.pos, rw.facing, defs.get(rw.id)!.shoots, st.puck.pos);
      place(st, 'home:C', st.puck.pos.x + 14, st.puck.pos.y);
      skater(st, 'home', 'C').facing = Math.PI;
      const ds = new Map(defs);
      ds.set('home-RW', { ...defs.get('home-RW')!, attrs: { ...defs.get('home-RW')!.attrs, passing: 100 } });
      ds.set('home-C', { ...defs.get('home-C')!, attrs: { ...defs.get('home-C')!.attrs, handEye: h, puckHandling: 70 } });
      return planPass(st, rw, skater(st, 'home', 'C'), ds, {} as PassPlan)!;
    };
    const hi = planTo(95), lo = planTo(45);
    expect(hi).not.toBeNull();
    expect(hi.arriveSpeed).toBeGreaterThan(14);
    expect(hi.arriveSpeed).toBe(lo.arriveSpeed);
    expect(hi.chance).toBeGreaterThan(lo.chance);
    // The same function execution draws against (game.ts): valuation and execution read one rating the same way.
    expect(hi.chance).toBe(receiveChance({ ...def({ handEye: 95 }) }, hi.arriveSpeed, false, hi.contest, NO_TIE));
  });
  it('valuation follows: a hard clear\'s knock-down is valued with the chance execution draws against, hand-eye in it (fix round 1)', () => {
    // hard-clear.test.ts's knock-down scene: home LD deep in his zone flips it up the middle; the away LD stands in its
    // path 4.5 m out, the away C on the passer (no try: within clearOfPasser), the away RW wide.
    const knockedWith = (h: number): { knocked: number; speed: number } => {
      const st = stateWith({ carrier: 'home', puckX: -24, puckY: 0.6, carrierSlot: 'LD' });
      place(st, 'home:LD', -24, 0.6); st.puck.pos = { x: -23.4, y: 0.6 }; place(st, 'away:C', -23, 2);
      place(st, 'away:LD', -19.5, 1); place(st, 'away:RW', -17, 6);
      const c = st.skaters.find((k) => k.id === st.carrierId)!;
      c.facing = 0;
      const ds = new Map(defs);
      ds.set('away-LD', { ...defs.get('away-LD')!, attrs: { ...defs.get('away-LD')!.attrs, handEye: h } });
      const out = hardClearOutlook(st, c, ds.get(c.id)!, ds, {} as HardClearOutlook);
      return { knocked: out.knocked, speed: hardClearPlan(st, c, ds.get(c.id)!, {} as HardClearPlan).speed };
    };
    const hi = knockedWith(95), mid = knockedWith(70), lo = knockedWith(45);
    expect(mid.knocked).toBeGreaterThan(0);
    expect(hi.knocked).toBeGreaterThan(mid.knocked);
    expect(mid.knocked).toBeGreaterThan(lo.knocked);
    // He is the only man with a try: the valued chance is exactly knockChance for him, stick or body.
    const d95 = { ...defs.get('away-LD')!, attrs: { ...defs.get('away-LD')!.attrs, handEye: 95 } };
    expect([knockChance(d95, hi.speed, true), knockChance(d95, hi.speed, false)]).toContain(hi.knocked);
  });
});

describe('hand-eye on a one-timer is valued as it is executed (final review I2)', () => {
  const REF = TUNING.handEye.oneTimerRef;
  it('oneTimerAccuracy is the slap accuracy whose one-timer spread at the reference distance, unpressured, equals his hand-eye-scaled spread; his own at hand-eye 70', () => {
    expect(REF).toBe(10);
    expect(oneTimerAccuracy(he(70, { slapAccuracy: 63 }).attrs)).toBeCloseTo(63, 12);
    for (const h of [45, 60, 85, 95]) for (const a of [50, 70, 85]) {
      const p = he(h, { slapAccuracy: a });
      const eff = oneTimerAccuracy(p.attrs);
      expect(spreadOf(he(70, { slapAccuracy: eff }), REF, 0, 'oneTimer', 0, 0)).toBeCloseTo(spreadOf(p, REF, 0, 'oneTimer', 0, 0), 12);
    }
    // The review's reading: hand-eye 45 is worth about 11 slap-accuracy points less on a one-timer at 70.
    expect(70 - oneTimerAccuracy(he(45).attrs)).toBeCloseTo(11.4, 9);
    // Clamped to the rating scale.
    expect(oneTimerAccuracy(he(1, { slapAccuracy: 1 }).attrs)).toBe(1);
    expect(oneTimerAccuracy(he(100, { slapAccuracy: 100 }).attrs)).toBeLessThanOrEqual(100);
  });
  it('his own one-timer: two shooters who differ only in hand-eye are valued in the order their spreads give', () => {
    const value = (h: number): number => {
      const st = stateWith({ carrier: 'home', puckX: 20, puckY: -4, carrierSlot: 'LW' });
      for (const k of st.skaters) if (k.side === 'away') k.pos = { x: -20, y: k.pos.y };
      place(st, 'away:LD', 25, 3); place(st, 'away:RD', 25, -3);
      st.oneTimerTaken = { id: st.carrierId!, tick: st.tick };
      const me = { ...he(h), id: st.carrierId!, position: 'LW' as const };
      const ds = new Map(defs); ds.set(me.id, me);
      const o = listOptions(st, me, ds, []).find((x) => x.kind === 'shoot');
      expect(o).toBeDefined();
      return o!.value;
    };
    expect(spreadOf(he(95), 8, 0, 'oneTimer', 0, 0)).toBeLessThan(spreadOf(he(45), 8, 0, 'oneTimer', 0, 0));
    expect(value(95)).toBeGreaterThan(value(70));
    expect(value(70)).toBeGreaterThan(value(45));
  });
  it('the pass to a one-timer receiver: two receivers whose catch is the same and whose hand-eye differs are valued in the order their one-timer spreads give', () => {
    // Home RW at (21, 5) passes across the slot to home LW at (22, -3): a one-timer pass, slow enough that no pace penalty
    // applies. The catch's per-point term reads the mean of puck handling and hand-eye (passing.ts receiveChance), so the
    // two receivers carry the same mean (95 with 50, 45 with 100) and catch it alike: only the one-timer tells them apart.
    const st = stateWith({ carrier: 'home', puckX: 21, puckY: 5, carrierSlot: 'RW' });
    for (const k of st.skaters) if (k.side === 'away') k.pos = { x: -20, y: k.pos.y };
    place(st, 'home:C', 8, 0); place(st, 'home:LD', 5, 8); place(st, 'home:RD', 5, -8); place(st, 'home:LW', 22, -3);
    const rw = st.skaters.find((k) => k.id === st.carrierId)!;
    expect(isOneTimerPass(st, rw, { x: 22, y: -3 })).toBe(true);
    const value = (h: number, ph: number): { value: number; chance: number } => {
      const ds = new Map(defs); ds.set('home-LW', { ...he(h, { puckHandling: ph }), id: 'home-LW', position: 'LW' });
      const o = listOptions(st, ds.get('home-RW')!, ds, []).find((x) => x.kind === 'pass' && x.toId === 'home-LW');
      expect(o).toBeDefined();
      return { value: o!.value, chance: (o as { chance: number }).chance };
    };
    const hi = value(95, 50), lo = value(45, 100);
    expect(hi.chance).toBe(lo.chance);
    expect(spreadOf(he(95), 5, 0, 'oneTimer', 0, 0)).toBeLessThan(spreadOf(he(45), 5, 0, 'oneTimer', 0, 0));
    expect(hi.value).toBeGreaterThan(lo.value);
  });
});

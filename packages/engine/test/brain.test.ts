import { describe, it, expect } from 'vitest';
import { brainTick, decideCarrier, shield } from '../src/brain';
import { bladePos } from '../src/blade';
import { createRng } from '../src/rng';
import { RINK } from '../src/rink';
import { TUNING } from '../src/tuning';
import type { GameState } from '../src/types';
import { def, defs, harness, harnessStep, heldFor, meanMiss, place, place2, playmaker, rate, skater, slotState, sniper, stateWith, withScore } from './helpers';

/**
 * Home C with the puck high in the zone at (14, 4), the two away defencemen low by the net and the rest of them away
 * from the play: both wingers in the slot and open (nearly as good a pass as each other), the points manned. Passing is a live choice here
 * for a sniper and for a playmaker alike (Task 5 review, Important 3). (Task 6 moved the defenders off the lanes for its
 * absolute lane rule; with Task 7's softer rule the Task 5 state, defenders near both wingers, makes passing a rare choice
 * for a sniper (0.06), so this state stays.)
 */
const passState = (): GameState => {
  const st = stateWith({ carrier: 'home', puckX: 14, puckY: 4, carrierSlot: 'C' });
  place(st, 'home:LW', 20.5, 2.5); place(st, 'home:RW', 21, -4.5); place(st, 'home:LD', 9, 8); place(st, 'home:RD', 9, -7);
  place(st, 'away:LD', 26, -3); place(st, 'away:RD', 25.5, 3); place(st, 'away:C', 17, 9.5); place(st, 'away:LW', 4, 11); place(st, 'away:RW', 4, -11);
  return st;
};


describe('player brain', () => {
  it('a sniper in the slot shoots more than a playmaker does', () => {
    expect(rate('shoot', sniper, slotState)).toBeGreaterThan(rate('shoot', playmaker, slotState) + 0.1);
  });
  it('where passing is a live choice, a playmaker passes at least 1.3 times as often as a sniper, and the sniper shoots more', () => {
    const st = passState();
    const pm = rate('pass', playmaker, st), sn = rate('pass', sniper, st);
    expect(sn).toBeGreaterThan(0.1); expect(pm).toBeLessThan(0.9); expect(pm).toBeGreaterThan(sn * 1.3);
    const snShoot = rate('shoot', sniper, st); expect(snShoot).toBeGreaterThan(0.03); expect(snShoot).toBeGreaterThan(rate('shoot', playmaker, st) * 3);
  });
  it('no option is ever certain', () => { for (const k of ['shoot', 'pass', 'carry'] as const) { expect(rate(k, sniper, slotState)).toBeLessThan(0.97); } });
  it('a pressured carrier in his own half dumps much less than one just past centre (icing)', () => {
    const dumper = def({ tendencies: { ...def().tendencies, dump: 1 } });
    const own = rate('dump', dumper, stateWith({ carrier: 'home', puckX: -2 })), past = rate('dump', dumper, stateWith({ carrier: 'home', puckX: 4 }));
    expect(own).toBeLessThan(past * 0.5);
    expect(rate('pass', dumper, stateWith({ carrier: 'home', puckX: -2 })) + rate('carry', dumper, stateWith({ carrier: 'home', puckX: -2 }))).toBeGreaterThan(own * 3);
  });
  it('better passers put the puck closer to the target', () => { expect(meanMiss(def({ passing: 95 }))).toBeLessThan(meanMiss(def({ passing: 45 })) * 0.7); });
  it('score effects are modest: comfortably behind he shoots a little more, ahead a little less', () => {
    const level = rate('shoot', sniper, slotState), behind = rate('shoot', sniper, withScore(slotState, 0, 5)), ahead = rate('shoot', sniper, withScore(slotState, 5, 0));
    expect(behind).toBeGreaterThan(level); expect(behind).toBeLessThan(level * 1.35);
    expect(ahead).toBeLessThan(level); expect(ahead).toBeGreaterThan(level * 0.75);
  });
  it('the longer he has had the puck, the more he moves it on', () => {
    expect(rate('pass', playmaker, heldFor(slotState, 10))).toBeGreaterThan(rate('pass', playmaker, heldFor(slotState, 0)) + 0.1);
    expect(rate('carry', playmaker, heldFor(slotState, 10))).toBeLessThan(rate('carry', playmaker, heldFor(slotState, 0)));
  });
  it('vision widens what he sees: on one read of the play a high-vision carrier passes to clearly more teammates', () => {
    const st = passState();
    const receivers = (vision: number): number => {
      const me = { ...def({ vision }), id: 'home-C', position: 'C' as const }; const ds = new Map(defs); ds.set('home-C', me);
      let total = 0;
      for (let read = 1; read <= 20; read++) {
        st.carrierPlan = { id: 'home-C', kind: 'carry', lane: null, toId: null, to: null, tick: 0, seed: read * 7919 };
        const to = new Set<string>();
        for (let seed = 1; seed <= 300; seed++) { const d = decideCarrier(st, me, ds, createRng(seed)); if (d.kind === 'pass') to.add(d.toId); }
        total += to.size;
      }
      return total / 20;
    };
    const low = receivers(20), high = receivers(95);
    expect(low).toBeLessThanOrEqual(1); expect(high).toBeGreaterThan(low + 0.5);
  });
});

describe('decision points do not flicker (Task 8b)', () => {
  /**
   * The home LW carries low on the wall for `seconds`, the puck put back on his stick whenever he lets it go (his plan
   * is kept), with the away LD `far` (6 m off) or on him (1.4 m off) as `where(t)` says: each decision's trigger.
   */
  function triggers(seconds: number, where: (t: number) => 'far' | 'on', lookTicks = 6, at: number[] = []): string[] {
    const st = stateWith({ carrier: 'home', puckX: 22, puckY: 9, carrierSlot: 'LW' });
    place(st, 'home:C', 24.5, 0.5); place(st, 'home:RW', 18, -9); place(st, 'home:LD', 10, 7); place(st, 'home:RD', 10, -7);
    place(st, 'away:RD', 24.5, -2); place(st, 'away:C', 18, 0); place(st, 'away:LW', 12, 4); place(st, 'away:RW', 12, -5);
    const lw = skater(st, 'home', 'LW'), ld = skater(st, 'away', 'LD');
    const home = { x: lw.pos.x, y: lw.pos.y }, puck = { x: st.puck.pos.x, y: st.puck.pos.y };
    const rng = createRng(5); const why: string[] = [];
    for (let t = 0; t < Math.round(seconds * 30); t++) {
      st.tick++;
      // Everyone stays where he is: only the checker comes and goes.
      lw.pos = { ...home }; lw.vel = { x: 0, y: 0 }; st.puck.pos = { ...puck }; st.puck.vel = { x: 0, y: 0 };
      ld.pos = where(t / 30) === 'on' ? { x: home.x + 1.0, y: home.y - 1.0 } : { x: home.x - 1, y: home.y - 6 };
      st.carrierId = 'home-LW'; st.pendingPass = null; st.shotInFlight = null; st.pickupBlock = null; st.phase = 'live';
      brainTick(st, defs, rng, [], lookTicks);
      const plan = st.carrierPlan;
      if (plan !== null && plan.tick === st.tick) { why.push(plan.why ?? '?'); at.push(t); }
      // What he let go comes back to him; his plan stays his.
      if (st.carrierId === null && plan !== null) { st.carrierId = 'home-LW'; st.carrierPlan = plan; }
    }
    return why;
  }
  it('a checker who arrives and stays within reach for 3 s is one pressure decision, and steady pressure is under 1.5 decisions a second', () => {
    const why = triggers(4, (t) => (t >= 1 ? 'on' : 'far'));
    expect(why.filter((w) => w === 'pressure').length).toBe(1);
    const steady = triggers(6, () => 'on');
    expect(steady.filter((w) => w === 'pressure').length).toBe(0);
    expect(steady.length / 6).toBeLessThan(1.5); expect(steady.length).toBeGreaterThanOrEqual(1);
  });
  it('pressure that leaves is no decision point, and a checker hovering at the edge of reach does not re-trigger', () => {
    // On him for a second, then gone: one arrival, nothing when he leaves.
    expect(triggers(4, (t) => (t >= 1 && t < 2 ? 'on' : 'far')).filter((w) => w === 'pressure').length).toBe(1);
    // In and out every 0.2 s for 3 s: the cooldown lets through at most one arrival a second and a half.
    expect(triggers(4, (t) => (t >= 1 && Math.floor(t * 5) % 2 === 0 ? 'on' : 'far')).filter((w) => w === 'pressure').length).toBeLessThanOrEqual(2);
  });
  describe('events are noticed when they happen, not at his next look (Task 14b)', () => {
    // The look-interval check (look-interval.test.ts) read 0.148: at 12 ticks a look a checker or a carry's target was
    // noticed up to 0.4 s late, so how often he looked decided how often he was caught or arrived (17% fewer shots off an
    // arrival). A checker arriving and a carry reaching its target are decided on the tick they happen.
    it('a checker who arrives between two looks is a pressure decision that same tick, at any look interval', () => {
      for (const lookTicks of [6, 12]) {
        const at: number[] = [];
        // The checker arrives at tick 37 of the loop (1.23 s): no multiple of 6 or 12 ticks.
        const why = triggers(2, (t) => (t >= 37 / 30 ? 'on' : 'far'), lookTicks, at);
        const i = why.indexOf('pressure');
        expect(i).toBeGreaterThanOrEqual(0);
        expect(at[i]).toBe(37);
      }
    });
    it('a carry that reaches its target between two looks is an arrival decision that same tick', () => {
      for (const lookTicks of [6, 12]) {
        const st = stateWith({ carrier: 'home', puckX: -10, puckY: 5, carrierSlot: 'C' });
        const rng = createRng(3);
        st.tick = 120;
        brainTick(st, defs, rng, [], lookTicks); // his first plan (a gain); whatever he did, he has it again
      st.carrierId = 'home-C'; st.pendingPass = null; st.shotInFlight = null; st.pickupBlock = null; st.phase = 'live';
        const plan = st.carrierPlan!;
        const c = skater(st, 'home', 'C');
        plan.kind = 'carry'; plan.lane = 'middle'; plan.until = st.tick + 300; plan.looked = 999;
        plan.to = { x: c.pos.x + 3, y: c.pos.y };
        st.tick = 121; brainTick(st, defs, rng, [], lookTicks);
        expect(st.carrierPlan!.tick).toBe(120); // not there yet, not a look: nothing
        plan.to = { x: c.pos.x + 1, y: c.pos.y };
        st.tick = 125; brainTick(st, defs, rng, [], lookTicks);
        expect(st.carrierPlan!.tick).toBe(125);
        expect(st.carrierPlan!.why).toBe('arrive');
      }
    });
  });
});

describe('shielding is moving (contact and flow, Task 9)', () => {
  /**
   * Home C (shooting `shoots`) carries at (x, y) facing +x, standing; away C `gap` m behind him chases him flat out. Every
   * tick he shields as the brain's protect does (brain.ts shield: target shieldTarget, speed TUNING.brain.shield.speed),
   * for `ticks` ticks. Contests and bodies run as in a game (the harness); the puck rides 0.6 m ahead of him.
   */
  function shieldRun(o: { shoots?: 'L' | 'R'; x?: number; y?: number; ox?: number; oy?: number; mate?: { x: number; y: number }; ticks?: number }) {
    const on = ['home-C', 'away-C'];
    if (o.mate) on.push('home-LW');
    const x = o.x ?? 0, y = o.y ?? 0;
    const h = harness(on, { 'home-C': def({ shoots: o.shoots ?? 'L' }) }, { carrier: 'home', carrierSlot: 'C', puckX: x + 0.6, puckY: y, seed: 17 });
    const st = h.st;
    place2(st, 'home-C', x, y, 0);
    place2(st, 'away-C', o.ox ?? x - 1, o.oy ?? y, 0);
    if (o.mate) place2(st, 'home-LW', o.mate.x, o.mate.y, 0);
    st.carrierId = 'home-C';
    st.carrierPlan = { id: 'home-C', kind: 'protect', lane: null, toId: null, to: null, tick: 0, seed: 0, checker: null };
    const c = skater(st, 'home', 'C'), m = skater(st, 'away', 'C');
    const path: { x: number; y: number }[] = [], targets: { x: number; y: number }[] = [];
    for (let i = 0; i < (o.ticks ?? 30); i++) {
      harnessStep(h, () => {
        shield(st, h.ds, c);
        targets.push({ x: c.target.x, y: c.target.y });
        m.target = { x: c.pos.x, y: c.pos.y }; m.speedCap = 1;
      });
      path.push({ x: c.pos.x, y: c.pos.y });
    }
    return { st, h, c, m, path, targets };
  }
  /**
   * Task 9 fix round 1 (review Minor 2): the same through the brain itself. Home C gains the puck (his first plan is drawn
   * by brainTick) with away C 1 m behind him; every tick the brain runs (brainTick: the protect case, then carryOnShielding
   * between his decisions) and away C chases him. The first harness seed (from 1) on which he chooses protect and is still
   * shielding 1 s later is the one returned: the brain's own wiring, not a call to shield().
   */
  function brainShieldRun(shoots: 'L' | 'R') {
    for (let seed = 1; seed <= 400; seed++) {
      const h = harness(['home-C', 'away-C'], { 'home-C': def({ shoots }) }, { carrier: 'home', carrierSlot: 'C', puckX: 0.6, puckY: 0, seed });
      const st = h.st;
      place2(st, 'home-C', 0, 0, 0); place2(st, 'away-C', -1, 0, 0);
      st.carrierId = 'home-C'; st.carrierPlan = null; st.tick = 120;
      const c = skater(st, 'home', 'C'), m = skater(st, 'away', 'C');
      let chose = false, kept = true;
      for (let i = 0; i < 30 && kept; i++) {
        harnessStep(h, () => {
          brainTick(st, h.ds, h.rng, h.events);
          if (i === 0) chose = st.carrierPlan?.kind === 'protect';
          kept = chose && st.carrierId === 'home-C' && st.carrierPlan?.kind === 'protect';
          m.target = { x: c.pos.x, y: c.pos.y }; m.speedCap = 1;
        });
      }
      if (kept) return { st, h, c, m, seed };
    }
    throw new Error('he never chose protect');
  }
  it('shielding, he keeps his feet going: 1 s after choosing protect with a man 1 m behind him he is moving over 3 m/s', () => {
    for (const shoots of ['L', 'R'] as const) {
      const { c } = brainShieldRun(shoots);
      expect(Math.hypot(c.vel.x, c.vel.y)).toBeGreaterThan(3);
      expect(c.speedCap).toBe(TUNING.brain.shield.speed);
    }
  });
  it('he turns his back to the man: the man is more than 90 degrees off his facing, and the puck is on the far side of his body from him', () => {
    for (const shoots of ['L', 'R'] as const) {
      const { c, m, h } = brainShieldRun(shoots);
      const fx = Math.cos(c.facing), fy = Math.sin(c.facing);
      const mx = m.pos.x - c.pos.x, my = m.pos.y - c.pos.y;
      expect((fx * mx + fy * my) / Math.hypot(mx, my)).toBeLessThan(0);
      const b = bladePos(c.pos, c.facing, h.ds.get('home-C')!.shoots, { x: 0, y: 0 });
      expect((b.x - c.pos.x) * mx + (b.y - c.pos.y) * my).toBeLessThan(0);
    }
  });
  it('shielding he never backs over the blue line with a teammate in the zone, nor across a goal line', () => {
    // Just outside the zone he attacks, the man on his right: his shield turn is up ice, into the zone, with the LW in it.
    const blue = shieldRun({ x: 6, y: 0, ox: 6, oy: -1, mate: { x: 15, y: 3 }, ticks: 60 });
    for (const t of blue.targets) expect(t.x).toBeLessThan(RINK.blueLineX);
    for (const p of blue.path) expect(p.x).toBeLessThan(RINK.blueLineX - 0.5);
    // In front of the goal line, low in the zone, the same turn would take him behind it.
    const goal = shieldRun({ x: 25, y: 8, ox: 25, oy: 7, ticks: 60 });
    for (const t of goal.targets) expect(t.x).toBeLessThan(RINK.goalLineX);
    for (const p of goal.path) expect(p.x).toBeLessThan(RINK.goalLineX);
  });
});

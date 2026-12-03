import { describe, it, expect } from 'vitest';
import { chooseOption, listOptions, patienceOf, readSituation, threat, topKindShare, type Option } from '../src/options';
import { TUNING } from '../src/tuning';
import { decideCarrier, type Decision } from '../src/brain';
import { contestTick } from '../src/contests/core';
import { executeRim, executeShot } from '../src/actions';
import { crossesEndBox } from '../src/lanes';
import { DT } from '../src/constants';
import { createRng } from '../src/rng';
import type { GameState, Job, PlayerDef, SkaterState } from '../src/types';
import { eventsOf, flyShot, withGoalies } from './shot-lab';
import { def, defs, firstLook, place, playmaker, skater, slotState, sniper, stateWith } from './helpers';

/** His first look (helpers.ts firstLook: the seeded path a game takes) for seeds 1..n with `d` (given the carrier's id and slot) as the carrier in `st`. */
function decisions(st: GameState, d: PlayerDef, n: number): Decision[] {
  const id = st.carrierId!;
  const carrier = st.skaters.find((s) => s.id === id)!;
  const me = { ...d, id, position: carrier.slot ?? d.position };
  const ds = new Map(defs);
  ds.set(id, me);
  const out: Decision[] = [];
  for (let seed = 1; seed <= n; seed++) out.push(firstLook(st, me, ds, createRng(seed)));
  return out;
}
const skaterById = (st: GameState, id: string): SkaterState => st.skaters.find((s) => s.id === id)!;

const breakaway = (x: number): GameState => {
  const st = stateWith({ carrier: 'home', puckX: x, carrierSlot: 'C' });
  for (const s of st.skaters) { if (s.side === 'away') s.pos = { x: x - 6 - Math.abs(s.pos.y), y: s.pos.y }; else if (s.id !== 'home-C') s.pos.x = x - 8; }
  place(st, 'home:LD', x - 14, 6); place(st, 'home:RD', x - 14, -6); return st;
};

/**
 * Home RW carries at (17.4, 10) in the zone: home C open at (21.5, 3.5) is the best option; home LW at (24, 8) is
 * covered; three defenders are goal-side (no breakaway, no odd-man rush), none near enough the C to contest his catch
 * (passing.ts receiverContest; Task 6 moved them for its lane rule, Task 7 keeps them for this), and the other two far up ice.
 */
const oneBestPass = (): GameState => {
  const st = stateWith({ carrier: 'home', puckX: 18, puckY: 10 });
  place(st, 'home:C', 21.5, 3.5); place(st, 'home:LW', 24, 8);
  for (const s of st.skaters) if (s.side === 'away') s.pos = { x: 5, y: s.pos.y };
  place(st, 'away:RD', 24.6, 8.4); place(st, 'away:LD', 25.5, 0); place(st, 'away:C', 25.8, 3.2);
  return st;
};

describe('the carrier values his options', () => {
  it('a breakaway never passes backward, never dumps and never just protects: 2,000 seeds at three spots', () => {
    for (const x of [3, 12, 21]) {
      const st = breakaway(x); expect(readSituation(st, skater(st, 'home', 'C')).breakaway).toBe(true);
      for (const d of decisions(st, def({}), 2000)) {
        expect(['dump', 'protect', 'rim', 'clear']).not.toContain(d.kind);
        if (d.kind === 'pass') expect(skaterById(st, d.toId).pos.x).toBeGreaterThanOrEqual(x - 0.6 - 1);
        if (d.kind === 'carry') expect(d.lane).toBe('net');
      }
    }
  }, 30_000);
  it('a clear path to the net is taken: outside shooting range he carries at the net at least 95% of the time', () => {
    const ds = decisions(breakaway(3), def({}), 2000); expect(ds.filter((d) => d.kind === 'carry' && d.lane === 'net').length / 2000).toBeGreaterThanOrEqual(0.95);
  });
  it('a 2-on-1 passes only across or ahead', () => {
    const st = breakaway(10); place(st, 'home:LW', 10.5, 7); place(st, 'away:LD', 17, 2);
    expect(readSituation(st, skater(st, 'home', 'C')).oddMan).toBe(true);
    const ds = decisions(st, def({}), 2000); expect(ds.some((d) => d.kind === 'pass' && d.toId === 'home-LW')).toBe(true);
    for (const d of ds) if (d.kind === 'pass') expect(d.toId).toBe('home-LW');
  });
  // Final review, Important 4: the low-to-high pass is hockey's standard answer to pressure low. It stays on his list at its
  // honest value (the lane, the pressure on his release, the receiver's situation): a poorer choice under pressure, not none.
  it('under pressure down low he may pass to the point: a clear but minor share (5% to 30%), more often to an open point man than a covered one', () => {
    // (He faces up the wall, toward his point man, as a carrier turning out of the corner does: facing the goal line the
    // point is behind his back, out of a blind pass's range.)
    const low = (): GameState => {
      const st = stateWith({ carrier: 'home', puckX: 24, puckY: 10, carrierSlot: 'LW' }); place(st, 'away:LD', 24.4, 9.2); place(st, 'home:LD', 9.1, 8.5); place(st, 'home:RD', 9.1, -4);
      skater(st, 'home', 'LW').facing = Math.PI;
      return st;
    };
    const toPoint = (st: GameState): number => decisions(st, def({}), 2000).filter((d) => d.kind === 'pass' && ['home-LD', 'home-RD'].includes(d.toId)).length / 2000;
    const open = low();
    expect(readSituation(open, skater(open, 'home', 'LW')).pressuredLow).toBe(true);
    for (const d of decisions(open, def({}), 2000)) expect(['protect', 'rim', 'shoot', 'pass', 'carry']).toContain(d.kind);
    const covered = low(); place(covered, 'away:LW', 10.6, 7.6); place(covered, 'away:RW', 10.6, -3.4);
    const o = toPoint(open), c = toPoint(covered);
    expect(o).toBeGreaterThanOrEqual(0.05); expect(o).toBeLessThanOrEqual(0.30);
    expect(c).toBeLessThan(o);
  });
  it('behind the net he holds it, passes out front or wraps: all three happen, and he is not sent straight back out', () => {
    const st = stateWith({ carrier: 'home', puckX: 28.9, puckY: 1, carrierSlot: 'C' }); place(st, 'home:LW', 22, 1); place(st, 'away:LD', 26, 0.5);
    expect(readSituation(st, skater(st, 'home', 'C')).behindNet).toBe(true);
    const ds = decisions(st, def({}), 2000); const share = (f: (d: Decision) => boolean): number => ds.filter(f).length / 2000;
    expect(share((d) => d.kind === 'carry' && d.lane === 'hold')).toBeGreaterThan(0.15);
    expect(share((d) => d.kind === 'pass')).toBeGreaterThan(0.10);
    expect(share((d) => d.kind === 'carry' && d.lane === 'wrap')).toBeGreaterThan(0.03);
  });
  // Task 7 step 0: a stick in the lane makes the pass riskier, not impossible (passing.ts PassPlan.cover).
  it('a shadowed lane is tried less: a defender\'s stick in the lane at least halves the passes into it', () => {
    const st = stateWith({ carrier: 'home', puckX: 18, puckY: 10 }); place(st, 'home:C', 22, 0); for (const s of st.skaters) if (s.side === 'away') s.pos = { x: 5, y: s.pos.y };
    const open = decisions(st, playmaker, 2000).filter((d) => d.kind === 'pass' && d.toId === 'home-C').length;
    place(st, 'away:C', 20.75, 5.7); // 0.5 m off the lane to the C's blade (Task 6 aims there)
    const shadowed = decisions(st, playmaker, 2000).filter((d) => d.kind === 'pass' && d.toId === 'home-C').length;
    expect(open).toBeGreaterThan(200); expect(shadowed).toBeLessThan(open * 0.5); expect(shadowed).toBeGreaterThan(0);
  });
  it('a smart player takes the best option more often than a limited one, who sometimes forces it', () => {
    const st = oneBestPass();
    const best = (d: PlayerDef): number => decisions(st, d, 2000).filter((x) => x.kind === 'pass' && x.toId === 'home-C').length / 2000;
    expect(best(def({ iq: 95, vision: 95, poise: 95 }))).toBeGreaterThan(best(def({ iq: 35, vision: 35, poise: 35 })) + 0.1);
  });
  // Task 7 review, Important 2: a shot that does not score is worth what follows it (Task 8's outcomes), so a teammate
  // nearer the rebound than any defender makes the same shot worth more.
  it('a shot is worth more with a teammate first to the rebound than with a defender there', () => {
    const shotValue = (who: 'home' | 'away'): number => {
      const st = stateWith({ carrier: 'home', puckX: 14, puckY: 3, carrierSlot: 'C' });
      for (const k of st.skaters) if (k.id !== 'home-C') k.pos = { x: -20, y: k.pos.y };
      place(st, 'away:RD', 19, -8); place(st, 'away:C', 19, 8); // no breakaway, no odd-man rush
      place(st, who === 'home' ? 'home:LW' : 'away:LD', 24.6, 0.5);
      const o = listOptions(st, defs.get('home-C')!, defs, []).find((x) => x.kind === 'shoot');
      return o ? o.value : -Infinity;
    };
    expect(shotValue('home')).toBeGreaterThan(shotValue('away'));
  });
  it('threat grows toward the net: own zone under neutral zone under the point under the slot', () => {
    expect(threat(-20, 0)).toBeLessThan(threat(0, 0)); expect(threat(0, 0)).toBeLessThan(threat(10, 8)); expect(threat(10, 8)).toBeLessThan(threat(22, 0)); expect(threat(22, 0)).toBeLessThan(0.25);
  });
  it('valuing the options costs under 0.15 ms a decision', () => {
    const st = stateWith({ carrier: 'home', puckX: 18, puckY: 10 }); const out: Option[] = [];
    const me = { ...sniper, id: 'home-RW', position: 'RW' as const };
    const t = performance.now();
    for (let i = 0; i < 20_000; i++) listOptions(st, me, defs, out);
    expect((performance.now() - t) / 20_000).toBeLessThan(0.15);
  });
  it('the pick is a draw weighted by value: a clearly better option wins most of the time, never always; the committed one is favoured', () => {
    const st = oneBestPass();
    const me = { ...def({}), id: 'home-RW', position: 'RW' as const };
    const sit = readSituation(st, skater(st, 'home', 'RW'));
    const opts: Option[] = [{ kind: 'protect', value: 0 }, { kind: 'shoot', value: 0.05 }];
    let shots = 0;
    for (let seed = 1; seed <= 2000; seed++) if (chooseOption(opts, me, sit, null, createRng(seed)).kind === 'shoot') shots++;
    expect(shots / 2000).toBeGreaterThan(0.8); expect(shots / 2000).toBeLessThanOrEqual(0.97 + 0.01);
    const close: Option[] = [{ kind: 'protect', value: 0 }, { kind: 'shoot', value: 0 }];
    let kept = 0;
    for (let seed = 1; seed <= 2000; seed++) if (chooseOption(close, me, sit, { id: 'home-RW', kind: 'protect', lane: null, toId: null, to: null, tick: 0 }, createRng(seed)).kind === 'protect') kept++;
    expect(kept / 2000).toBeGreaterThan(0.55);
  });
  it('no kind of option is certain: a far better one gets at most 97% of the draw, even for an elite player', () => {
    const st = oneBestPass();
    const me = { ...def({ iq: 99, poise: 99 }), id: 'home-RW', position: 'RW' as const };
    const sit = readSituation(st, skater(st, 'home', 'RW'));
    const opts: Option[] = [{ kind: 'protect', value: 0 }, { kind: 'carry', lane: 'net', to: { x: 0, y: 0 }, value: 0.5 }, { kind: 'carry', lane: 'wide', to: { x: 0, y: 0 }, value: 0.4 }];
    expect(topKindShare(opts, me, sit, null)).toBeGreaterThan(0.97); expect(topKindShare(opts, me, sit, null, true)).toBeCloseTo(0.97, 9);
    let protect = 0;
    for (let seed = 1; seed <= 4000; seed++) if (chooseOption(opts, me, sit, null, createRng(seed)).kind === 'protect') protect++;
    expect(protect / 4000).toBeGreaterThan(0.02); expect(protect / 4000).toBeLessThan(0.04);
  });
  it('in the slot an elite carrier still mixes his options: no kind above 90% (Task 5 review)', () => {
    const elite = def({ iq: 97, poise: 97, vision: 97 });
    const ds = decisions(slotState, elite, 2000);
    for (const k of ['shoot', 'pass', 'carry', 'protect']) expect(ds.filter((d) => d.kind === k).length / 2000).toBeLessThan(0.90);
  });
  it('a breakaway shoots 25% to 85% of the time once in range, more often closer in, and never passes backward (Task 5 review)', () => {
    const shoots = (x: number): number => {
      const st = breakaway(x); const ds = decisions(st, def({}), 2000);
      for (const d of ds) if (d.kind === 'pass') expect(skaterById(st, d.toId).pos.x).toBeGreaterThanOrEqual(x - 0.6 - 1);
      return ds.filter((d) => d.kind === 'shoot').length / 2000;
    };
    // 9 m and 6 m out (the review named x = 12 and 21: at x = 12 the puck is 15 m out, beyond the 12 m a breakaway shoots from).
    const far = shoots(18), near = shoots(21);
    for (const v of [far, near]) { expect(v).toBeGreaterThan(0.25); expect(v).toBeLessThan(0.85); }
    expect(near).toBeGreaterThan(far);
  });
  it('pressured down low he does not just protect: protect under 75%, cycle over 5%, shoot 1.5% to 15% (Task 5 review; Task 8b ruling)', () => {
    const st = stateWith({ carrier: 'home', puckX: 24, puckY: 10, carrierSlot: 'LW' }); place(st, 'away:LD', 24.4, 9.2); place(st, 'home:LD', 9.1, 8.5); place(st, 'home:RD', 9.1, -4);
    const ds = decisions(st, def({}), 2000); const share = (k: string): number => ds.filter((d) => d.kind === k).length / 2000;
    // Task 8b close-out, ruling 3: the shot was to be over 5%; with a checker 0.9 m off it is a rushed shot from a bad angle
    // (ruling 4), which stays possible but rare: over 1.5% and under 15%.
    expect(share('protect')).toBeLessThan(0.75); expect(share('rim')).toBeGreaterThan(0.05); expect(share('shoot')).toBeGreaterThan(0.015); expect(share('shoot')).toBeLessThan(0.15);
  });
});

describe('what the carrier sees (Task 5 review)', () => {
  /** Two open teammates ahead of the home RW in the neutral zone, nearly as good as each other; nobody near. */
  const twoOpen = (): GameState => {
    const st = stateWith({ carrier: 'home', puckX: -2, puckY: 0 }); for (const s of st.skaters) if (s.side === 'away') s.pos = { x: 20, y: s.pos.y };
    place(st, 'home:C', 5, 4); place(st, 'home:LW', 5.2, -4); place(st, 'home:LD', -12, 5); place(st, 'home:RD', -12, -5);
    return st;
  };
  /** The pass options listOptions gives the home RW (as `d`) in twoOpen, with his read of the play keyed by `seed`. */
  const passesSeen = (d: PlayerDef, seed: number): string[] => {
    const st = twoOpen();
    st.carrierPlan = { id: 'home-RW', kind: 'carry', lane: null, toId: null, to: null, tick: 0, seed };
    const opts: Option[] = []; listOptions(st, { ...d, id: 'home-RW', position: 'RW' }, defs, opts);
    return opts.flatMap((o) => (o.kind === 'pass' ? [o.toId] : []));
  };
  it('vision cuts the passes by what he reads, not by what is true: a low-vision carrier sometimes misses the best one', () => {
    const st = twoOpen(); const all: Option[] = []; listOptions(st, { ...def({ vision: 99 }), id: 'home-RW', position: 'RW' }, defs, all);
    let best = '', bestV = -Infinity; for (const o of all) if (o.kind === 'pass' && o.value > bestV) { bestV = o.value; best = o.toId; }
    const misses = (vision: number): number => { let k = 0; for (let seed = 1; seed <= 1000; seed++) if (!passesSeen(def({ vision, iq: 50, poise: 50 }), seed).includes(best)) k++; return k / 1000; };
    const low = misses(20), high = misses(95);
    expect(low).toBeGreaterThan(0.05); expect(high).toBeLessThan(low * 0.5);
  });
  it('a better passer values the same pass more with nobody on him, and a better puck handler the same carry', () => {
    const st = stateWith({ carrier: 'home', puckX: -5, puckY: 0 }); for (const s of st.skaters) if (s.side === 'away') s.pos = { x: 20, y: s.pos.y };
    place(st, 'home:C', 5, 3);
    expect(readSituation(st, skater(st, 'home', 'RW')).pressure).toBe(0);
    const value = (d: PlayerDef, pick: (o: Option) => boolean): number => {
      const opts: Option[] = []; listOptions(st, { ...d, id: 'home-RW', position: 'RW' }, defs, opts);
      return opts.find(pick)!.value;
    };
    const toC = (o: Option): boolean => o.kind === 'pass' && o.toId === 'home-C', wide = (o: Option): boolean => o.kind === 'carry' && o.lane === 'wide';
    expect(value(def({ passing: 95, vision: 99 }), toC)).toBeGreaterThan(value(def({ passing: 30, vision: 99 }), toC));
    expect(value(def({ puckHandling: 95 }), wide)).toBeGreaterThan(value(def({ puckHandling: 30 }), wide));
  });
});

describe('rims (Task 5 review)', () => {
  it('a rim is offered along the boards or from behind the goal line, never from the slot', () => {
    const rims = (x: number, y: number): number => {
      const st = stateWith({ carrier: 'home', puckX: x, puckY: y, carrierSlot: 'LW' }); place(st, 'away:LD', x + 0.4, y - 0.8);
      expect(readSituation(st, skater(st, 'home', 'LW')).pressuredLow).toBe(true);
      const opts: Option[] = []; listOptions(st, { ...def({}), id: 'home-LW', position: 'LW' }, defs, opts);
      return opts.filter((o) => o.kind === 'rim').length;
    };
    expect(rims(24, 2)).toBe(0); expect(rims(23, -4)).toBe(0); expect(rims(24, 10.5)).toBe(1);
  });
  it('a rim is never aimed through the crease: from beside the net it goes round the other way', () => {
    const st = stateWith({ carrier: 'home', puckX: 25, puckY: 2.6, carrierSlot: 'LW' });
    place(st, 'home:C', 20, -9);
    executeRim(st, 'home-LW', 'home-C', defs, createRng(1));
    const p = st.puck.pos, v = st.puck.vel, l = Math.hypot(v.x, v.y);
    expect(crossesEndBox(p, { x: p.x + (v.x / l) * 6, y: p.y + (v.y / l) * 6 }, 27.13 - 1.83, 28.13, 1.83)).toBe(false);
  });
});

describe('behind the net', () => {
  it('a carrier behind the net starts no board battle unless an opponent is within 1.2 m of him', () => {
    const st = stateWith({ carrier: 'home', puckX: 29.4, puckY: 1, carrierSlot: 'C' });
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: 0, y: s.pos.y };
    for (const s of st.skaters) if (s.side === 'home' && s.id !== 'home-C') s.pos = { x: 5, y: s.pos.y };
    place(st, 'away:C', 29.9, 2.6); // 1.6 m from the puck, 1.9 m from the carrier
    const a = structuredClone(st);
    contestTick(a, defs, createRng(1), DT);
    expect(a.contests.filter((c) => c.kind === 'boardBattle')).toEqual([]);
    place(st, 'away:C', 29.5, 1.8); // 0.8 m from the puck, 1.06 m from the carrier
    contestTick(st, defs, createRng(1), DT);
    expect(st.contests.filter((c) => c.kind === 'boardBattle').length).toBe(1);
  });
});

describe('patience and pressured shots (Task 8b)', () => {
  const setJob = (st: GameState, id: string, job: Job): void => { st.plans[st.skaters.findIndex((k) => k.id === id)]!.job = job; };
  /**
   * A set-up possession in the zone: all five home skaters in it, in their jobs, the away five in a box and one. `who` has
   * the puck: the left defenceman at the point, 14 m out, nobody within 5 m of him and a clear lane (the net-front man at
   * the top of the crease with `screen`, in the far corner without), or the centre in the slot, 5.6 m out.
   */
  const setUp = (who: 'point' | 'slot', screen = false): GameState => {
    const st = who === 'point' ? stateWith({ carrier: 'home', puckX: 13.5, puckY: 3, carrierSlot: 'LD' }) : stateWith({ carrier: 'home', puckX: 21.6, puckY: 1, carrierSlot: 'C' });
    if (who === 'point') { place(st, 'home:C', screen ? 25.3 : 26, screen ? 0.3 : -10); setJob(st, 'home-C', screen ? 'netFront' : 'lowSupport'); } else place(st, 'home:LD', 10, 7);
    place(st, 'home:RD', 9.5, -8); place(st, 'home:LW', 24, 10); place(st, 'home:RW', 17, -10.5);
    place(st, 'away:LD', 24.5, -3.5); place(st, 'away:RD', 25, 5.5); place(st, 'away:C', 19.5, -5.5); place(st, 'away:LW', 12, 9.5); place(st, 'away:RW', 12, -6);
    return st;
  };
  const shoots = (st: GameState, d: PlayerDef = def({})): number => decisions(st, d, 2000).filter((x) => x.kind === 'shoot').length / 2000;
  it('a set-up possession waits for a good look: from 14 m with nobody in front under 10% shots, at least three times as many with a screen, and at least 60% from the slot with a clear lane', () => {
    for (const st of [setUp('point'), setUp('point', true), setUp('slot')]) {
      const sit = readSituation(st, st.skaters.find((k) => k.id === st.carrierId)!);
      expect(sit.pressure).toBe(0); expect(sit.breakaway || sit.oddMan || sit.pressuredLow || sit.behindNet).toBe(false);
    }
    const bare = shoots(setUp('point')), screened = shoots(setUp('point', true)), slot = shoots(setUp('slot'));
    expect(bare).toBeLessThan(0.10); expect(screened).toBeGreaterThanOrEqual(bare * 3); expect(screened).toBeGreaterThan(0.05); expect(slot).toBeGreaterThanOrEqual(0.60);
  });
  // Task 14 (headline 4): the valuation's traffic is the measured lift (V.traffic), so what makes a point man shoot
  // through a screen is declared with the rest of his patience: with his net-front man set in front, that is the look
  // his possession was building, and he is TUNING.patience.situation.pointTraffic times as patient as without.
  it('a point man with his net-front man set in front is less patient: that is the look he was waiting for', () => {
    const me = def({});
    const of = (st: GameState): number => patienceOf(st, st.skaters.find((k) => k.id === st.carrierId)!, me, false);
    expect(of(setUp('point', true))).toBeCloseTo(of(setUp('point')) * TUNING.patience.situation.pointTraffic, 9);
    expect(TUNING.patience.situation.pointTraffic).toBeLessThan(0.8); expect(TUNING.patience.situation.pointTraffic).toBeGreaterThan(0.2);
    // In the slot the net-front man changes nothing: the dial is about the shot from the point.
    const slot = setUp('slot'); const withMan = setUp('slot'); place(withMan, 'home:LW', 25.3, 0.3); setJob(withMan, 'home-LW', 'netFront');
    expect(of(withMan)).toBeCloseTo(of(slot), 9);
  });
  it('patience follows the shoot habit: a shooter lets the bare point shot go more often than a pass-first player', () => {
    const shooter = def({ tendencies: { ...def().tendencies, shoot: 0.9 } }), passer = def({ tendencies: { ...def().tendencies, shoot: 0.2 } });
    expect(shoots(setUp('point'), shooter)).toBeGreaterThan(shoots(setUp('point'), passer) * 2);
  });
  it('a checker in stick reach: he shoots at most half as often, and the shot he does take is slower and on net less', () => {
    const free = setUp('slot'), pressed = setUp('slot');
    place(pressed, 'away:C', 21, 2.1); // 1.1 m from him, beside him: not in his lane to the net
    expect(shoots(free)).toBeGreaterThan(0.3); expect(shoots(pressed)).toBeLessThanOrEqual(shoots(free) * 0.5);
    const taken = (st0: GameState): { speed: number; onNet: number; goals: number } => {
      let speed = 0, onNet = 0, goals = 0; const n = 4000;
      for (let seed = 1; seed <= n; seed++) {
        const st = structuredClone(st0); const ds = withGoalies(); const rng = createRng(seed);
        executeShot(st, 'home-C', ds, rng, []);
        speed += Math.hypot(st.puck.vel.x, st.puck.vel.y) / n;
        const ev = st.shotInFlight === null ? [] : eventsOf(flyShot(st, ds, rng));
        if (ev.some((e) => e.type === 'shot')) onNet += 1 / n;
        if (ev.some((e) => e.type === 'goal')) goals += 1 / n;
      }
      return { speed, onNet, goals };
    };
    const f = taken(free), pr = taken(pressed);
    expect(pr.speed).toBeLessThan(f.speed * 0.9); expect(pr.onNet).toBeLessThan(f.onNet * 0.75); expect(pr.onNet).toBeGreaterThan(0.03);
    // Close-out (ruling 7): the rushed shots that do get on net score at most 0.6 as often as free ones from the same spot.
    expect(f.goals).toBeGreaterThan(0.03); expect(pr.goals).toBeGreaterThan(0);
    expect(pr.goals / pr.onNet).toBeLessThanOrEqual(0.6 * (f.goals / f.onNet));
  }, 60_000);
});

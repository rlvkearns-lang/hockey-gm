import { describe, it, expect } from 'vitest';
import { openIceKeep } from '../../src/contests/board-battle';
import { TUNING } from '../../src/tuning';
import { DT } from '../../src/constants';
import { distToBoards } from '../../src/rink';
import type { CarrierPlan, ContestStateOf, GameEvent, GameEventOf, PlayerDef } from '../../src/types';
import { def, even, harness, harnessStep, place2, type Harness } from '../helpers';

/**
 * Final-review fix 1: a carrier shielding the puck away from the boards can be battled for it. The staged board battle
 * (kind 'boardBattle', data.openIce true) starts anywhere on the ice when a carrier whose plan is protect is in body
 * contact with an opponent, or engaged with him (engagements.ts).
 */

const plan = (id: string, kind: CarrierPlan['kind']): CarrierPlan => ({ id, kind, lane: null, toId: null, to: null, tick: 0, seed: 0, checker: null });

type Setup = { carrier?: PlayerDef; opp?: PlayerDef; kind?: CarrierPlan['kind']; gap?: number; engaged?: boolean; seed?: number; x?: number; y?: number; mate?: boolean };

/** Home C carries at (x, y) (centre ice by default) facing +x; away C stands `gap` m behind him (0.85: bodies touching). */
function shield(o: Setup = {}): Harness {
  const on = ['home-C', 'away-C'];
  if (o.mate) on.push('home-LW');
  const x = o.x ?? 0, y = o.y ?? 0;
  const h = harness(on, { 'home-C': o.carrier ?? even, 'away-C': o.opp ?? even }, { carrier: 'home', carrierSlot: 'C', puckX: x + 0.6, puckY: y, seed: o.seed });
  const st = h.st;
  place2(st, 'home-C', x, y, 0);
  place2(st, 'away-C', x - (o.gap ?? 0.85), y, 0);
  if (o.mate) place2(st, 'home-LW', x - 0.5, y - 2, 0);
  st.carrierId = 'home-C';
  st.carrierPlan = plan('home-C', o.kind ?? 'protect');
  if (o.engaged) st.engagements.push({ a: 'home-C', b: 'away-C', sinceTick: 0, kind: 'ride', inside: null, tieA: 0.3, tieB: 0.3, lastWon: null, nextDrawTick: 1000 });
  return h;
}

const battleOf = (h: Harness): ContestStateOf<'boardBattle'> | undefined =>
  h.st.contests.find((c): c is ContestStateOf<'boardBattle'> => c.kind === 'boardBattle');

/** Steps `n` ticks (contests only, as the harness does); true once a board battle has started. */
function startsWithin(h: Harness, n: number): boolean {
  for (let i = 0; i < n; i++) { harnessStep(h); if (battleOf(h) !== undefined) return true; }
  return false;
}

type Played = { result: string; winner: string | null; trapped: boolean; maxFromSpot: number; minOffBoards: number; events: GameEvent[] };

/** Starts the battle (as shield sets it up) and plays it out. */
function playOut(o: Setup): Played {
  const h = shield(o);
  harnessStep(h);
  const c = battleOf(h);
  if (c === undefined) throw new Error('no battle');
  let maxFromSpot = 0, minOffBoards = Infinity;
  for (let i = 0; i < 400 && h.st.contests.includes(c); i++) {
    harnessStep(h);
    for (const id of c.participants) {
      const s = h.st.skaters.find((k) => k.id === id)!;
      maxFromSpot = Math.max(maxFromSpot, Math.hypot(s.pos.x - c.spot.x, s.pos.y - c.spot.y));
      minOffBoards = Math.min(minOffBoards, distToBoards(s.pos));
    }
  }
  const end = h.events.find((e): e is GameEventOf<'contestEnd'> => e.type === 'contestEnd' && e.detail.contestId === c.id)!;
  return { result: end.detail.result, winner: end.detail.winnerId, trapped: h.events.some((e) => e.type === 'freeze'), maxFromSpot, minOffBoards, events: h.events };
}

const N = 400;
const runs = (o: Setup, n = N): Played[] => Array.from({ length: n }, (_, i) => playOut({ ...o, seed: 1000 + i }));
/** The carrier's side kept it: he protected it, or he (or his supporter) won the battle. */
const kept = (p: Played): boolean => p.winner !== null && p.winner.startsWith('home');

describe('a carrier shielding the puck can be battled for it anywhere (final review, Important 1)', () => {
  it('a protecting carrier in centre ice with an opponent on his back: an open-ice board battle starts', () => {
    const h = shield();
    expect(startsWithin(h, 3)).toBe(true);
    const c = battleOf(h)!;
    expect(c.data.openIce).toBe(true);
    expect(c.participants.slice(0, 2).sort()).toEqual(['away-C', 'home-C']);
    expect(c.stage).toBe('protect');
  });

  it('an opponent engaged with him (a ride) starts it from beyond body contact', () => {
    expect(startsWithin(shield({ gap: 1.3, engaged: true }), 3)).toBe(true);
  });

  it('in the slot and in his own end too', () => {
    expect(startsWithin(shield({ x: 20, y: 1 }), 3)).toBe(true);
    expect(startsWithin(shield({ x: -18, y: -4 }), 3)).toBe(true);
  });

  it('not for a carrier who is only carrying it (his plan is not protect)', () => {
    expect(startsWithin(shield({ kind: 'carry' }), 10)).toBe(false);
  });

  it('not for a carrier skating off with it (faster than TUNING.boardBattle.openIce.standSpeed): he is ridden or checked, not dug at', () => {
    const h = shield();
    const c = h.st.skaters.find((k) => k.id === 'home-C')!, o = h.st.skaters.find((k) => k.id === 'away-C')!;
    c.vel = { x: TUNING.boardBattle.openIce.standSpeed + 0.5, y: 0 }; c.target = { x: 30, y: 0 };
    o.vel = { ...c.vel }; o.target = { x: 30, y: 0 };
    harnessStep(h);
    expect(battleOf(h)).toBeUndefined();
  });

  it('not with the opponent out of contact and not engaged', () => {
    expect(startsWithin(shield({ gap: 2.5 }), 10)).toBe(false);
    expect(startsWithin(shield({ gap: 1.3 }), 10)).toBe(false);
  });

  it('along the boards it is the ordinary board battle (openIce false)', () => {
    const h = shield({ x: 5, y: 12.2 });
    expect(startsWithin(h, 3)).toBe(true);
    expect(battleOf(h)!.data.openIce).toBe(false);
  });

  it('parity: the even battle goes either way; a weak carrier against a strong checker still keeps it sometimes, a strong one loses it sometimes', () => {
    // Even: about half the time his shield holds (the protect roll), and the rest is an even battle: about 3 in 4.
    const evenKept = runs({}).filter(kept).length / N;
    expect(evenKept).toBeGreaterThan(0.6);
    expect(evenKept).toBeLessThan(0.85);
    const weak = def({ strength: 40, puckHandling: 40, balance: 40, stickChecking: 40, compete: 40, agility: 40, weightKg: 80 });
    const strong = def({ strength: 95, puckHandling: 95, balance: 95, stickChecking: 95, compete: 95, agility: 95, weightKg: 105 });
    const weakKept = runs({ carrier: weak, opp: strong }).filter(kept).length / N;
    expect(weakKept).toBeGreaterThan(0.05);
    expect(weakKept).toBeLessThan(evenKept);
    // A good carrier against an ordinary checker (80 against 65) keeps it more often, not always.
    const good = def({ strength: 80, puckHandling: 80, balance: 80, stickChecking: 80, compete: 80, agility: 80, weightKg: 92 });
    const fair = def({ strength: 65, puckHandling: 65, balance: 65, stickChecking: 65, compete: 65, agility: 65, weightKg: 88 });
    const goodKept = runs({ carrier: good, opp: fair }).filter(kept).length / N;
    expect(goodKept).toBeGreaterThan(evenKept);
    expect(goodKept).toBeLessThan(0.97);
  });

  it('in open ice it is never whistled dead (no boards to trap it against) and nobody is sent to the boards', () => {
    const ps = runs({});
    expect(ps.some((p) => p.trapped || p.result === 'trapped')).toBe(false);
    for (const p of ps) { expect(p.maxFromSpot).toBeLessThan(3.5); expect(p.minOffBoards).toBeGreaterThan(5); }
  });

  it('it goes through the stages: he shields it, and when it is knocked into their feet they battle for it (arrive, then dig: no pin without a wall)', () => {
    const ps = runs({});
    expect(ps.some((p) => p.result === 'protected')).toBe(true);
    expect(ps.some((p) => ['scramble', 'support'].includes(p.result))).toBe(true);
    expect(ps.some((p) => ['pinned', 'stick', 'trapped'].includes(p.result))).toBe(false);
    // A battle won off the man who carried it is a turnover.
    expect(ps.some((p) => p.winner === 'away-C' && p.events.some((e) => e.type === 'turnover'))).toBe(true);
  });

  it('his teammate close by comes in as support and swings it', () => {
    // Among the battles that went into their feet (the protect roll is his alone): his side wins them more often.
    const feetWon = (ps: Played[]): number => { const f = ps.filter((p) => p.result !== 'protected'); return f.filter(kept).length / f.length; };
    const alone = feetWon(runs({}, 1500)), helped = feetWon(runs({ mate: true }, 1500));
    expect(helped).toBeGreaterThan(alone + 0.04);
  });

  it('the carrier values shielding it as the battle will go: his chance to come out of it with the puck (openIceKeep)', () => {
    const at = (carrier: PlayerDef, opp: PlayerDef, gap = 0.85): number | null => { const h = shield({ carrier, opp, gap }); return openIceKeep(h.st, h.ds, h.st.skaters.find((k) => k.id === 'home-C')!); };
    const e = at(even, even)!;
    expect(e).toBeGreaterThan(0.6); expect(e).toBeLessThan(0.8);
    const weak = def({ strength: 50, puckHandling: 50, balance: 50, stickChecking: 50, compete: 50, agility: 50 });
    expect(at(weak, even)!).toBeLessThan(e);
    expect(at(even, weak)!).toBeGreaterThan(e);
    expect(at(even, even, 2.5)).toBeNull();
  });

  it('openIceKeep sees the battle through its cooldown: shielding now starts it as soon as the cooldown ends', () => {
    // Right after a battle both men are on its 1 s cooldown, and the carrier who won the protect roll chooses again at
    // once. His protect plan outlasts the cooldown, so the battle comes all the same: the valuation must read it.
    const h = shield();
    const c = h.st.skaters.find((k) => k.id === 'home-C')!;
    const free = openIceKeep(h.st, h.ds, c)!;
    h.st.contestCooldowns.push({ id: 'home-C', kind: 'boardBattle', untilTick: h.st.tick + 60 }, { id: 'away-C', kind: 'boardBattle', untilTick: h.st.tick + 60 });
    expect(openIceKeep(h.st, h.ds, c)).toBe(free);
  });

  it('lasts as a battle does: from a protect roll (0.5 s) to a few seconds, never stuck', () => {
    const h = shield({ seed: 77 });
    harnessStep(h);
    const c = battleOf(h)!;
    let t = 0;
    while (h.st.contests.includes(c) && t < 10) { harnessStep(h); t += DT; }
    expect(t).toBeLessThan(8);
  });
});

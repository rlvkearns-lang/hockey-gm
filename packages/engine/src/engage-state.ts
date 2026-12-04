import { TUNING } from './tuning';
import type { Engagement, GameState } from './types';

/**
 * Reading engagements (engagements.ts, Task 10) without its imports: a leaf module, so passing, shots, tips and options can
 * read a man's tie without an import cycle. engagements.ts re-exports these.
 */

const E = TUNING.engage;

/** 0..1: how tied up `id` is now (0 when he is in no engagement). */
export function tieOf(state: GameState, id: string): number {
  const es = state.engagements;
  for (let i = 0; i < es.length; i++) {
    const e = es[i]!;
    if (e.a === id) return e.tieA;
    if (e.b === id) return e.tieB;
  }
  return 0;
}

/**
 * Task 7: 0..1, how hard `id` is being pushed on now: the largest push against him (the other man's, Contact pushA/pushB)
 * among his contacts touching this tick or last, over TUNING.contact.push.ref, clamped.
 */
export function contactLoad(state: GameState, id: string): number {
  const cs = state.contacts, since = state.tick - 1;
  let best = 0;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i]!;
    if (c.lastTick < since) continue;
    const f = c.a === id ? c.pushB : c.b === id ? c.pushA : 0;
    if (f > best) best = f;
  }
  const l = best / TUNING.contact.push.ref;
  return l > 1 ? 1 : l;
}

/** Task 7: how limited `id` is by another man: the larger of his tie (engagements) and his contactLoad. */
export function loadOf(state: GameState, id: string): number {
  const tie = state.engagements.length > 0 ? tieOf(state, id) : 0;
  if (state.contacts.length === 0) return tie;
  const load = contactLoad(state, id);
  return load > tie ? load : tie;
}

/** The engagement `id` is in, or null. */
export function engagementOf(state: GameState, id: string): Engagement | null {
  const es = state.engagements;
  for (let i = 0; i < es.length; i++) { const e = es[i]!; if (e.a === id || e.b === id) return e; }
  return null;
}

/** The share of his top speed `id` keeps in his engagement: 1 - TUNING.engage.slow * his tie (1 when in none). */
export function engageSpeedFactor(state: GameState, id: string): number {
  return 1 - E.slow * tieOf(state, id);
}

/** `p` cut for a man with tie `tie` by `share` of itself per unit of tie, clamped to [0.03, 0.97]: reduced, never zero. */
export function tiedChance(p: number, tie: number, share: number): number {
  const v = p * (1 - share * tie);
  return v < 0.03 ? 0.03 : v > 0.97 ? 0.97 : v;
}


/**
 * How far (m) `id`'s blade reaches for the puck at a pickup (game.ts): TUNING.blade.pickupReach, cut by
 * TUNING.engage.limits.reach * his load (loadOf: his tie, or a push on him, Task 7) for a loose puck (Task 10). For a pass he is the receiver of (`pass`), the full
 * reach: a tied-up receiver is limited by his catch (passing.ts receiveChance with his tie), the chance the carrier's
 * valuation sees (Task 10 review, Important 2).
 */
export function pickupReachOf(state: GameState, id: string, pass: boolean): number {
  const r = TUNING.blade.pickupReach;
  if (pass) return r;
  const load = loadOf(state, id);
  return load > 0 ? r * (1 - E.limits.reach * load) : r;
}

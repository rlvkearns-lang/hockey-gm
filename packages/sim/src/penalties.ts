/**
 * Penalties and the box. play.ts draws when a side is called (penaltyRate); here the call is made: the offender is one
 * of the men on the ice, picked by his penalty factor (discipline, aggression; a man who plays more is on more and so
 * is picked more), the call is drawn from TUNING.penalties.calls (high-sticking a double minor one time in four), and
 * he goes to the box. The other side gets a power-play opportunity as the NHL counts them: one a minor, two for a double
 * minor. With both sides at full strength (nobody in either box), the call is with chance TUNING.penalties.coincidental
 * one of coincidental minors: a man of the other side (picked the same way) gets a minor at the same moment, both serve
 * two minutes (four on four at even strength), and neither side gets a power-play opportunity.
 *
 * The box: at most TUNING.penalties.maxServing men a side serve at once; a third waits and starts serving when one of
 * them comes out. A power-play goal ends the serving minor with the least time left (the running half of a double
 * minor), never a coincidental minor. The box holds skater indices; `count[i]` is how many penalties skater i has in it, serving or waiting.
 */
import type { GameState, TeamState } from './play';
import { pickOn } from './play';
import { TUNING } from './tuning';
import type { PenaltySummary } from './types';

const P = TUNING.penalties;
/** Penalty clocks are floats: a minor with less than this left is over. */
export const EPS = 1e-6;

/** `coincidental`: one of a pair of coincidental minors (a power-play goal never ends it). */
export type Penalty = { who: number; left: number; coincidental?: true };
export type Box = { serving: Penalty[]; waiting: Penalty[]; count: number[] };

export const newBox = (skaters: number): Box => ({ serving: [], waiting: [], count: new Array<number>(skaters).fill(0) });

const penW = (p: { penF: number }) => p.penF;
const CALLS = P.calls.map((c) => c[0]);
const CALL_W = P.calls.map((c) => c[1]);

const empty = (box: Box): boolean => box.serving.length === 0 && box.waiting.length === 0;

/** Sends on-ice slot `slot` of `t` to `box` for `minutes`; returns the summary. */
function serve(t: TeamState, box: Box, slot: number, call: string, minutes: 2 | 4, period: number, clock: number, coincidental = false): PenaltySummary {
  const who = t.on[slot]!;
  const line = t.lines[who]!;
  line.pim += minutes;
  t.totals.pim += minutes;
  const pen: Penalty = coincidental ? { who, left: minutes * 60, coincidental: true } : { who, left: minutes * 60 };
  box.count[who]!++;
  if (box.serving.length < P.maxServing) box.serving.push(pen); else box.waiting.push(pen);
  return { period, clock: Math.round(clock), side: t.side, player: line.id, call, minutes };
}

/** Calls a penalty on side `t` (the other side `opp`, its box `oppBox`) at `clock` of `period`. */
export function callPenalty(g: GameState, t: TeamState, opp: TeamState, box: Box, oppBox: Box, period: number, clock: number, out: PenaltySummary[]): void {
  const slot = pickOn(g, t, penW);
  if (slot < 0) return;
  if (empty(box) && empty(oppBox) && g.rng.next() < P.coincidental) {
    const other = pickOn(g, opp, penW);
    if (other >= 0) {
      const a = serve(t, box, slot, g.rng.pick(CALLS, CALL_W), 2, period, clock, true);
      const b = serve(opp, oppBox, other, g.rng.pick(CALLS, CALL_W), 2, period, clock, true);
      out.push({ ...a, coincidental: true }, { ...b, coincidental: true });
      return;
    }
  }
  const call = g.rng.pick(CALLS, CALL_W);
  const minutes: 2 | 4 = call === P.doubleMinor.call && g.rng.next() < P.doubleMinor.share ? 4 : 2;
  opp.totals.ppOpportunities += minutes / 2;
  out.push(serve(t, box, slot, call, minutes, period, clock));
}

/** Seconds until the next serving penalty ends (Infinity when nobody is serving). */
export function nextExpiry(box: Box): number {
  let m = Infinity;
  for (const p of box.serving) if (p.left < m) m = p.left;
  return m;
}

function remove(box: Box, k: number): void {
  const p = box.serving[k]!;
  box.count[p.who]!--;
  box.serving.splice(k, 1);
  const next = box.waiting.shift();
  if (next !== undefined) box.serving.push(next);
}

/** Runs the serving clocks `secs` seconds; minors that run out end and a waiting penalty starts. */
export function tick(box: Box, secs: number): void {
  for (const p of box.serving) p.left -= secs;
  for (let k = box.serving.length - 1; k >= 0; k--) if (box.serving[k]!.left <= EPS) remove(box, k);
}

/**
 * A power-play goal against this box: the serving minor with the least time left ends (a double minor's running half).
 * Coincidental minors are not what gave the power play and never end on a goal.
 */
export function release(box: Box): void {
  let k = -1;
  for (let j = 0; j < box.serving.length; j++) {
    const p = box.serving[j]!;
    if (p.coincidental) continue;
    if (k < 0 || p.left < box.serving[k]!.left) k = j;
  }
  if (k < 0) return;
  const p = box.serving[k]!;
  if (p.left > P.minorSeconds + EPS) p.left = P.minorSeconds;
  else remove(box, k);
}

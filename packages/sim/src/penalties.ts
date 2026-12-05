/**
 * Penalties and the box. play.ts draws when a side is called (penaltyRate); here the call is made: the offender is one
 * of the men on the ice, picked by his penalty factor (discipline, aggression; a man who plays more is on more and so
 * is picked more), the call is drawn from TUNING.penalties.calls (high-sticking a double minor one time in four), and
 * he goes to the box.
 *
 * The box: at most TUNING.penalties.maxServing men a side serve at once; a third waits and starts serving when one of
 * them comes out. A power-play goal ends the serving minor with the least time left (the running half of a double
 * minor). The box holds skater indices; `count[i]` is how many penalties skater i has in it, serving or waiting.
 */
import type { GameState, TeamState } from './play';
import { pickOn } from './play';
import { TUNING } from './tuning';
import type { PenaltySummary } from './types';

const P = TUNING.penalties;
/** Penalty clocks are floats: a minor with less than this left is over. */
export const EPS = 1e-6;

export type Penalty = { who: number; left: number };
export type Box = { serving: Penalty[]; waiting: Penalty[]; count: number[] };

export const newBox = (skaters: number): Box => ({ serving: [], waiting: [], count: new Array<number>(skaters).fill(0) });

const penW = (p: { penF: number }) => p.penF;
const CALLS = P.calls.map((c) => c[0]);
const CALL_W = P.calls.map((c) => c[1]);

/** Calls a penalty on side `t` (the other side `opp`) at `clock` of `period`. */
export function callPenalty(g: GameState, t: TeamState, opp: TeamState, box: Box, period: number, clock: number, out: PenaltySummary[]): void {
  const slot = pickOn(g, t, penW);
  if (slot < 0) return;
  const who = t.on[slot]!;
  const call = g.rng.pick(CALLS, CALL_W);
  const minutes: 2 | 4 = call === P.doubleMinor.call && g.rng.next() < P.doubleMinor.share ? 4 : 2;
  const line = t.lines[who]!;
  line.pim += minutes;
  t.totals.pim += minutes;
  opp.totals.ppOpportunities++;
  out.push({ period, clock: Math.round(clock), side: t.side, player: line.id, call, minutes });
  const pen = { who, left: minutes * 60 };
  box.count[who]!++;
  if (box.serving.length < P.maxServing) box.serving.push(pen); else box.waiting.push(pen);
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

/** A power-play goal against this box: the serving minor with the least time left ends (a double minor's running half). */
export function release(box: Box): void {
  let k = -1;
  for (let j = 0; j < box.serving.length; j++) if (k < 0 || box.serving[j]!.left < box.serving[k]!.left) k = j;
  if (k < 0) return;
  const p = box.serving[k]!;
  if (p.left > P.minorSeconds + EPS) p.left = P.minorSeconds;
  else remove(box, k);
}

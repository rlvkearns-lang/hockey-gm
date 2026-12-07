/**
 * Penalties and the box. play.ts draws when a side is called (penaltyRate); `callPenalty` makes one call as today: the
 * offender is one of the men on the ice, picked by his penalty factor (discipline, aggression; a man who plays more is on
 * more and so is picked more), the call is drawn from TUNING.penalties.calls (high-sticking a double minor one time in
 * four). With both sides at full strength (nobody in either box), the call is with chance TUNING.penalties.coincidental
 * one of coincidental minors: a man of the other side (picked the same way) gets a minor at the same moment.
 *
 * `applyCalls` is the machinery under it, for any list of calls at one whistle (the NHL's table of moments, from Task 3
 * on). The rules (the design's "What each call does"):
 * - Minutes go to the man (`pim`), to the goalie's line, or for a bench item to `totals.benchPim`; `totals.pim` has all.
 * - Minors on both sides at one whistle cancel one for one (a double minor is two): a cancelled minor puts its man in
 *   `out` for its minutes, nobody short. Exactly one minor a side with both boxes empty is a coincidental pair instead,
 *   served in `serving` (four on four). An uncancelled minor serves and gives the other side a power-play opportunity
 *   (two for a double minor).
 * - A fighting major: `out` 300 s, `fights` + 1. Any other major and a match penalty: 300 s in `serving` as a `major` (a
 *   goal never ends it) and one opportunity; but when both sides give a power play at the whistle, those majors and the
 *   minors left go to `out` (offsetting). With a game misconduct or a match penalty the man is ejected (`out`, forever)
 *   and `servedBy` sits the major. A misconduct: `out` for 600 s more than any minor he serves. A game misconduct alone:
 *   ejected. A penalty shot: a summary only; the shot is the caller's.
 *
 * The box: at most TUNING.penalties.maxServing men a side serve at once; a third waits and starts serving when one of
 * them comes out. A power-play goal ends the serving minor with the least time left (the running half of a double
 * minor), never a coincidental minor or a major. The box holds skater indices; `count[i]` is how many penalties skater i
 * has in it, serving, waiting or out. Only `serving` changes a side's manpower.
 */
import type { GameState, TeamState } from './play';
import { pickOn } from './play';
import type { CallItem } from './penalty-data';
import { TUNING } from './tuning';
import type { PenaltyKind, PenaltySummary } from './types';

const P = TUNING.penalties;
/** Penalty clocks are floats: a minor with less than this left is over. */
export const EPS = 1e-6;

/** `coincidental`: one of a pair of coincidental minors, `major`: a major (a power-play goal never ends either). */
export type Penalty = { who: number; left: number; coincidental?: true; major?: true };
/** `out`: men off the ice with no effect on manpower (cancelled minors, fighters, misconducts; `left` may be Infinity for an ejection). */
export type Box = { serving: Penalty[]; waiting: Penalty[]; out: { who: number; left: number }[]; count: number[] };

export const newBox = (skaters: number): Box => ({ serving: [], waiting: [], out: [], count: new Array<number>(skaters).fill(0) });

const penW = (p: { penF: number }) => p.penF;
const CALLS = P.calls.map((c) => c[0]);
const CALL_W = P.calls.map((c) => c[1]);

const empty = (box: Box): boolean => box.serving.length === 0 && box.waiting.length === 0;

/**
 * One call at a whistle. `who`: skater index; -1 the bench; -2 the goalie. `servedBy`: skater index of the man who sits
 * for it, or -1 when `who` sits himself.
 */
export type Assigned = { t: TeamState; box: Box; item: CallItem; who: number; servedBy: number };
type Pair = { t: TeamState; box: Box };

function place(box: Box, pen: Penalty): void {
  box.count[pen.who]!++;
  if (box.serving.length < P.maxServing) box.serving.push(pen); else box.waiting.push(pen);
}
function sitOut(box: Box, who: number, left: number): void {
  box.count[who]!++;
  box.out.push({ who, left });
}

const KIND: Record<string, PenaltyKind> = { MIN: 'minor', BEN: 'bench', MAJ: 'major', MIS: 'misconduct', GAM: 'game', MAT: 'match', PS: 'shot' };
const kindOf = (it: CallItem): PenaltyKind => (it.type === 'MAJ' && it.key === 'fighting' ? 'fight' : it.type === 'MIN' && it.minutes === 4 ? 'double' : KIND[it.type]!);
/** The minor units (120 s each) of a call: a minor one, a double minor two, a bench minor one. */
const unitsOf = (it: CallItem): number => (it.type === 'MIN' || it.type === 'BEN' ? Math.max(1, Math.round(it.minutes / 2)) : 0);

/**
 * Applies the calls of one whistle (`period`, `clock` seconds in) to the boxes and books; the summaries go to `out`.
 * `h` and `a` are the two sides; every call names its own side by `t`. `opts.answer`: the fights are answers to a hit.
 */
export function applyCalls(calls: Assigned[], h: Pair, a: Pair, period: number, clock: number, out: PenaltySummary[], opts?: { answer?: boolean }): void {
  const sides = [h, a];
  const of = (c: Assigned): number => (c.t === h.t ? 0 : 1);
  const sitter = (c: Assigned): number => (c.servedBy >= 0 ? c.servedBy : c.who);
  // Who is ejected: a man with a game misconduct or a match penalty at this whistle.
  const ejected = [new Set<number>(), new Set<number>()];
  for (const c of calls) if ((c.item.type === 'GAM' || c.item.type === 'MAT') && c.who >= 0) ejected[of(c)]!.add(c.who);
  // Seconds of minors each man sits at this whistle (a misconduct comes after them).
  const minorSecs = [new Map<number, number>(), new Map<number, number>()];
  const units = [0, 0];
  for (const c of calls) {
    const u = unitsOf(c.item), s = sitter(c);
    if (u === 0 || s < 0) continue;
    units[of(c)]! += u;
    minorSecs[of(c)]!.set(s, (minorSecs[of(c)]!.get(s) ?? 0) + u * P.minorSeconds);
  }

  // Books and summaries.
  const first = out.length;
  for (const c of calls) {
    const { t, item } = c;
    const mins = item.minutes;
    if (c.who >= 0) { t.lines[c.who]!.pim += mins; if (item.type === 'MAJ' && item.key === 'fighting') t.lines[c.who]!.fights++; }
    else if (c.who === -2) t.goalieLine.pim += mins;
    else t.totals.benchPim += mins;
    t.totals.pim += mins;
    const player = c.who >= 0 ? t.lines[c.who]!.id : c.who === -2 ? t.goalieLine.id : '';
    const s: PenaltySummary = { period, clock: Math.round(clock), side: t.side, player, call: item.label, minutes: mins, kind: kindOf(item) };
    const sit = sitter(c);
    if (sit >= 0 && sit !== c.who) s.servedBy = t.lines[sit]!.id;
    if (c.who >= 0 && ejected[of(c)]!.has(c.who) && (item.type === 'GAM' || item.type === 'MAT')) s.ejected = true;
    if (opts?.answer && s.kind === 'fight') s.answer = true;
    out.push(s);
  }

  // Which sides give a power play at this whistle: by a minor left after the cancelling, or by a major.
  const isMajor = (c: Assigned): boolean => (c.item.type === 'MAJ' && c.item.key !== 'fighting') || c.item.type === 'MAT';
  const coincidental = units[0] === 1 && units[1] === 1 && empty(h.box) && empty(a.box);
  const cancel = coincidental ? 0 : Math.min(units[0]!, units[1]!);
  const gives = [units[0]! - cancel > 0, units[1]! - cancel > 0];
  for (const c of calls) if (isMajor(c) && sitter(c) >= 0) gives[of(c)] = true;
  // Both give one: they offset, and every such major and minor is served out of the box's count (nobody short).
  const offset = !coincidental && gives[0]! && gives[1]!;
  if (coincidental) for (const [k, c] of calls.entries()) if (unitsOf(c.item) > 0) out[first + k]!.coincidental = true;
  const spare = [cancel, cancel];
  for (const c of calls) {
    const side = of(c), { box } = sides[side]!;
    const it = c.item, s = sitter(c);
    const u = unitsOf(it);
    if (s < 0) continue;
    if (u > 0) {
      const gone = Math.min(u, spare[side]!);
      spare[side]! -= gone;
      const kept = u - gone;
      if (gone > 0 || (offset && kept > 0)) sitOut(box, s, (offset ? u : gone) * P.minorSeconds);
      if (kept > 0 && !offset) {
        place(box, coincidental ? { who: s, left: kept * P.minorSeconds, coincidental: true } : { who: s, left: kept * P.minorSeconds });
        if (!coincidental) sides[1 - side]!.t.totals.ppOpportunities += kept;
      }
    } else if (isMajor(c)) {
      if (offset) sitOut(box, s, P.majorSeconds);
      else { place(box, { who: s, left: P.majorSeconds, major: true }); sides[1 - side]!.t.totals.ppOpportunities++; }
    } else if (it.type === 'MAJ') {
      sitOut(box, s, P.majorSeconds);
    } else if (it.type === 'MIS') {
      sitOut(box, s, P.misconductSeconds + (minorSecs[side]!.get(s) ?? 0));
    }
  }
  // Ejections: out for good.
  for (let i = 0; i < 2; i++) for (const who of ejected[i]!) sitOut(sides[i]!.box, who, Infinity);
}

/** Calls a penalty on side `t` (the other side `opp`, its box `oppBox`) at `clock` of `period`. */
export function callPenalty(g: GameState, t: TeamState, opp: TeamState, box: Box, oppBox: Box, period: number, clock: number, out: PenaltySummary[]): void {
  const slot = pickOn(g, t, penW);
  if (slot < 0) return;
  const mine = { t, box }, theirs = { t: opp, box: oppBox };
  const [h, a] = t.side === 'home' ? [mine, theirs] : [theirs, mine];
  const minor = (call: string, minutes: number): CallItem => ({ key: call, type: 'MIN', minutes, label: call, bench: false });
  if (empty(box) && empty(oppBox) && g.rng.next() < P.coincidental) {
    const other = pickOn(g, opp, penW);
    if (other >= 0) {
      const ca = g.rng.pick(CALLS, CALL_W);
      const cb = g.rng.pick(CALLS, CALL_W);
      applyCalls([{ ...mine, item: minor(ca, 2), who: t.on[slot]!, servedBy: -1 }, { ...theirs, item: minor(cb, 2), who: opp.on[other]!, servedBy: -1 }], h, a, period, clock, out);
      return;
    }
  }
  const call = g.rng.pick(CALLS, CALL_W);
  const minutes = call === P.doubleMinor.call && g.rng.next() < P.doubleMinor.share ? 4 : 2;
  applyCalls([{ ...mine, item: minor(call, minutes), who: t.on[slot]!, servedBy: -1 }], h, a, period, clock, out);
}

/** Seconds until the next serving or out penalty ends (Infinity when none will). */
export function nextExpiry(box: Box): number {
  let m = Infinity;
  for (const p of box.serving) if (p.left < m) m = p.left;
  for (const p of box.out) if (p.left < m) m = p.left;
  return m;
}

function remove(box: Box, k: number): void {
  const p = box.serving[k]!;
  box.count[p.who]!--;
  box.serving.splice(k, 1);
  const next = box.waiting.shift();
  if (next !== undefined) box.serving.push(next);
}

/** Runs the serving and out clocks `secs` seconds; penalties that run out end and a waiting penalty starts. */
export function tick(box: Box, secs: number): void {
  for (const p of box.serving) p.left -= secs;
  for (let k = box.serving.length - 1; k >= 0; k--) if (box.serving[k]!.left <= EPS) remove(box, k);
  for (const p of box.out) p.left -= secs;
  for (let k = box.out.length - 1; k >= 0; k--) {
    if (box.out[k]!.left > EPS) continue;
    box.count[box.out[k]!.who]!--;
    box.out.splice(k, 1);
  }
}

/**
 * A power-play goal against this box: the serving minor with the least time left ends (a double minor's running half).
 * Coincidental minors are not what gave the power play, and a major lasts its five minutes: neither ends on a goal.
 */
export function release(box: Box): void {
  let k = -1;
  for (let j = 0; j < box.serving.length; j++) {
    const p = box.serving[j]!;
    if (p.coincidental || p.major) continue;
    if (k < 0 || p.left < box.serving[k]!.left) k = j;
  }
  if (k < 0) return;
  const p = box.serving[k]!;
  if (p.left > P.minorSeconds + EPS) p.left = P.minorSeconds;
  else remove(box, k);
}

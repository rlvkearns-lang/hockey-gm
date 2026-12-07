/**
 * Penalties and the box. play.ts says when a whistle comes (a side called, or a scrum: `g.whistle`); `whistle` draws the
 * NHL's moment for it from the table (penalty-data.ts MOMENTS, by its count in the period), gives every call of it to a man
 * (`assignSide`) and hands the list to `applyCalls`, which puts the men in the box and books the minutes.
 *
 * Who gets a call (`assignSide`): for a call moment, the call's group (forward, defenceman, goalie) by its real split
 * (CALL_SPLIT, a defenceman's share times TUNING.penalties.group.D), then a man of that group on the ice by his penalty
 * factor penF (no man of the group on: any man on); in a scrum, a man by roughF. A second player item goes to a different
 * man while there are men, except a misconduct, a game misconduct and a match penalty, which go to the man of that side's
 * first player item. A bench item (a bench minor, a coach's misconduct) has no player; a goalie's item is the goalie's. A
 * bench or goalie minor (and a match penalty) is served by a forward on the ice picked evenly (no forward: any man); a
 * misconduct or game misconduct of the bench or a goalie has no one to sit (the goalie stays in: the sim has one goalie
 * a game). The minors and major of a man ejected at the whistle (game misconduct, match penalty) are served by a forward.
 *
 * `applyCalls` is the machinery for any list of calls at one whistle. The rules (the design's "What each call does"):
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
import { penaltyShot, warm, type GameState, type TeamState } from './play';
import { CALL_SPLIT, MOMENTS, type CallItem, type Moment } from './penalty-data';
import type { Rng } from './rng';
import type { SkaterRates } from './ratings';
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

const empty = (box: Box): boolean => box.serving.length === 0 && box.waiting.length === 0;

/**
 * One call at a whistle. `who`: skater index; -1 the bench; -2 the goalie. `servedBy`: skater index of the man who sits
 * for it, or -1 when `who` sits himself.
 */
export type Assigned = { t: TeamState; item: CallItem; who: number; servedBy: number };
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
 * `h` and `a` are the two sides; every call names its own side by `t`. `opts.answer`: every call of the moment is marked as an answer to a hit.
 */
export function applyCalls(calls: Assigned[], h: Pair, a: Pair, period: number, clock: number, out: PenaltySummary[], opts?: { answer?: boolean }): void {
  const sides = [h, a];
  const of = (c: Assigned): number => (c.t === h.t ? 0 : 1);
  // Who is ejected: a man with a game misconduct or a match penalty at this whistle.
  const ejected = [new Set<number>(), new Set<number>()];
  for (const c of calls) if ((c.item.type === 'GAM' || c.item.type === 'MAT') && c.who >= 0) ejected[of(c)]!.add(c.who);
  // Who sits a call (-1: nobody). A misconduct or game misconduct of the bench or a goalie (who < 0), or a misconduct of a
  // man ejected at this whistle, has no one to sit it; everything else is served by `servedBy`, else by the man himself.
  const sitter = (c: Assigned): number => {
    const ty = c.item.type;
    if ((ty === 'MIS' || ty === 'GAM') && (c.who < 0 || ejected[of(c)]!.has(c.who))) return -1;
    return c.servedBy >= 0 ? c.servedBy : c.who;
  };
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
    if (opts?.answer) s.answer = true;
    out.push(s);
  }

  // Which sides give a power play at this whistle: by a minor left after the cancelling, or by a major.
  const isMajor = (c: Assigned): boolean => (c.item.type === 'MAJ' && c.item.key !== 'fighting') || c.item.type === 'MAT';
  // One minor a side at full strength is a coincidental pair (four on four), unless both sides also have a major: those
  // offset, and the minors cancel with them.
  const majorGives = [false, false];
  for (const c of calls) if (isMajor(c) && sitter(c) >= 0) majorGives[of(c)] = true;
  const coincidental = units[0] === 1 && units[1] === 1 && empty(h.box) && empty(a.box) && !(majorGives[0] && majorGives[1]);
  const cancel = coincidental ? 0 : Math.min(units[0]!, units[1]!);
  const gives = [units[0]! - cancel > 0, units[1]! - cancel > 0];
  for (const c of calls) if (isMajor(c) && sitter(c) >= 0) gives[of(c)] = true;
  // Both give one: they offset, and every such major and minor is served out of the box's count (nobody short).
  const offset = !coincidental && gives[0]! && gives[1]!;
  if (coincidental) for (const [k, c] of calls.entries()) if (unitsOf(c.item) > 0 && sitter(c) >= 0) out[first + k]!.coincidental = true;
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

// --- The table of moments, drawn by period -----------------------------------------------------------------------------

/** A family of moments with the weight of each by period column (0..2 the periods, 3 overtime). */
type Table = { moments: Moment[]; weights: number[][]; totals: number[] };
function table(list: Moment[]): Table {
  const weights = [0, 1, 2, 3].map((i) => list.map((m) => m.byPeriod[i]!));
  return { moments: list, weights, totals: weights.map((w) => w.reduce((x, y) => x + y, 0)) };
}
const CALLS = table(MOMENTS.call), SCRUMS = table(MOMENTS.scrum), FIGHTS = table(MOMENTS.fight);
const factorsOf = (t: Table): number[] => { const mean = (t.totals[0]! + t.totals[1]! + t.totals[2]!) / 3; return [0, 1, 2].map((i) => t.totals[i]! / mean); };
const CALL_FACTOR = factorsOf(CALLS);
/** The rough clock fires for a scrum or a fight: its period factor is the table's scrums plus fights in the period over the mean of the three. */
const ROUGH_FACTOR: number[] = (() => {
  const fires = [0, 1, 2].map((i) => SCRUMS.totals[i]! + FIGHTS.totals[i]!);
  const mean = (fires[0]! + fires[1]! + fires[2]!) / 3;
  return fires.map((x) => x / mean);
})();
/** The share of a period's rough-clock fires that are fights in the table (column 3, overtime, has none). */
const FIGHT_FACTOR: number[] = [0, 1, 2, 3].map((i) => {
  const f = FIGHTS.totals[i]!, all = f + SCRUMS.totals[i]!;
  return all > 0 ? f / all : 0;
});

/**
 * The factors on the call clock and the rough clock in `period`, the chance of a rough-clock fire being a fight (before `fights.chance`), and the
 * table column of the period: the table's moments in that period over the mean of the three regulation periods (rough: the scrums plus fights; fight: its share fights make of them); regular-season overtime (`regularOt`)
 * TUNING.penalties.overtime on both clocks and table column 3; any later period (playoff overtime) the third period's.
 */
export function periodFactors(period: number, regularOt: boolean): { call: number; rough: number; fight: number; idx: number } {
  if (period <= 3) return { call: CALL_FACTOR[period - 1]!, rough: ROUGH_FACTOR[period - 1]!, fight: FIGHT_FACTOR[period - 1]!, idx: period - 1 };
  if (regularOt) return { call: P.overtime, rough: P.rough.overtime, fight: FIGHT_FACTOR[3]!, idx: 3 };
  return { call: CALL_FACTOR[2]!, rough: ROUGH_FACTOR[2]!, fight: FIGHT_FACTOR[2]!, idx: 2 };
}

const drawMoment = (rng: Rng, t: Table, idx: number): Moment => rng.pick(t.moments, t.weights[idx]!);

// --- Giving the calls to men ----------------------------------------------------------------------------------------

/** Slot (index into t.on) of a man picked by `weight`, skipping the slots in `used`; -1 if none can be. */
function pickSlot(g: GameState, t: TeamState, weight: (p: SkaterRates) => number, used: number[]): number {
  let total = 0;
  for (let i = 0; i < t.n; i++) {
    const x = used.includes(i) ? 0 : weight(t.rates[t.on[i]!]!);
    g.w[i] = x;
    total += x;
  }
  if (!(total > 0)) return -1;
  let u = g.rng.next() * total, last = -1;
  for (let i = 0; i < t.n; i++) {
    if (g.w[i]! > 0) last = i;
    u -= g.w[i]!;
    if (u < 0) return i;
  }
  return last;
}

/** The slot (index into t.on) of a forward on the ice picked evenly, not in `used` (else any man not in it, else any man); -1 with no man on. */
function serverSlot(g: GameState, t: TeamState, used: number[]): number {
  let slot = pickSlot(g, t, (p) => (p.isD ? 0 : 1), used);
  if (slot < 0) slot = pickSlot(g, t, () => 1, used);
  if (slot < 0) slot = pickSlot(g, t, () => 1, []);
  return slot;
}

const penF = (p: SkaterRates): number => p.penF;
const roughF = (p: SkaterRates): number => p.roughF;
const fightF = (p: SkaterRates): number => p.fightF;
const isFighting = (it: CallItem): boolean => it.key === 'fighting' && it.type === 'MAJ';

/** A call's group by its real split (a defenceman's share times group.D); a call with no split (a coach's) is a forward's. */
function groupOf(rng: Rng, item: CallItem): 'F' | 'D' | 'G' {
  const sp = CALL_SPLIT[`${item.key}|${item.type}|${item.minutes}`];
  if (sp === undefined) return 'F';
  const d = sp.D * P.group.D;
  const u = rng.next() * (sp.F + d + sp.G);
  return u < sp.F ? 'F' : u < sp.F + d ? 'D' : 'G';
}

/** A time to sit: a minor, a bench minor, a major or a match penalty (a misconduct and a game misconduct are handled by applyCalls). */
const timed = (it: CallItem): boolean => it.type === 'MIN' || it.type === 'BEN' || it.type === 'MAJ' || it.type === 'MAT';

/**
 * Gives the calls of one side at one whistle to men of `t` (see the file's header). `mode` 'scrum': a man by roughF, no
 * group; 'call': the group by the call's split, then penF; 'fight': each fighting major to a different man by fightF,
 * the instigator's items to the first fighter, the rest to other men by roughF. A man who serves for another (a bench or
 * goalie minor, an ejected man's minor) is picked after the men are called, a forward not called at this whistle.
 */
export function assignSide(g: GameState, t: TeamState, items: CallItem[], mode: 'call' | 'scrum' | 'fight' = 'call'): Assigned[] {
  const out: Assigned[] = [];
  const used: number[] = [];
  const needsServer: number[] = [];
  let first = -1, firstWho = -1;
  const ejected = new Set<number>();
  // In a fight the fighting majors go first, so that the side's first man is its first fighter.
  const fighters = new Map<number, number>();
  if (mode === 'fight') {
    for (const [k, item] of items.entries()) {
      if (!isFighting(item)) continue;
      let slot = pickSlot(g, t, fightF, used);
      if (slot < 0) slot = pickSlot(g, t, fightF, []);
      if (slot < 0) continue;
      fighters.set(k, slot);
      if (!used.includes(slot)) used.push(slot);
      if (first < 0) { first = slot; firstWho = t.on[slot]!; }
    }
  }
  for (const [k, item] of items.entries()) {
    const follows = (item.type === 'MIS' || item.type === 'GAM' || item.type === 'MAT' || item.key === 'instigator') && firstWho !== -1;
    const group = follows ? (firstWho === -2 ? 'G' : 'S') : item.bench ? 'B' : mode === 'call' ? groupOf(g.rng, item) : 'S';
    if (group === 'B' || group === 'G') {
      out.push({ t, item, who: group === 'B' ? -1 : -2, servedBy: -1 });
      if (timed(item)) needsServer.push(out.length - 1);
      if (group === 'G' && firstWho === -1) firstWho = -2;
      continue;
    }
    let slot = -1;
    if (fighters.has(k)) slot = fighters.get(k)!;
    else if (follows) {
      // The side's first man, unless he already has an item of this type at this whistle (a man is ejected once, and sits one
      // misconduct a type): then another man by roughF.
      const has = (s: number): boolean => out.some((c) => c.who === t.on[s] && c.item.type === item.type);
      slot = first;
      if (item.key !== 'instigator' && has(first)) {
        const held = used.filter(has);
        slot = pickSlot(g, t, roughF, held);
        if (slot < 0) slot = first;
      }
    }
    else {
      const w = mode === 'call' ? penF : roughF;
      if (group !== 'S') slot = pickSlot(g, t, (p) => ((p.isD === (group === 'D')) ? w(p) : 0), used);
      if (slot < 0) slot = pickSlot(g, t, w, used);
      if (slot < 0) slot = pickSlot(g, t, w, []);
    }
    if (slot < 0) continue;
    if (!used.includes(slot)) used.push(slot);
    if (first < 0) { first = slot; firstWho = t.on[slot]!; }
    const who = t.on[slot]!;
    if (item.type === 'GAM' || item.type === 'MAT') ejected.add(who);
    out.push({ t, item, who, servedBy: -1 });
  }
  // The servers: for a bench or goalie minor, each a different forward not called at this whistle; one for the men ejected
  // at this whistle (they cannot sit their own minor or major).
  for (const k of needsServer) {
    const slot = serverSlot(g, t, used);
    if (slot < 0) continue;
    used.push(slot);
    out[k]!.servedBy = t.on[slot]!;
  }
  let ejServer = -2;
  for (const c of out) {
    if (c.who < 0 || !ejected.has(c.who) || !timed(c.item)) continue;
    if (ejServer === -2) {
      const slot = serverSlot(g, t, used);
      ejServer = slot < 0 ? -1 : t.on[slot]!;
      if (slot >= 0) used.push(slot);
    }
    c.servedBy = ejServer;
  }
  return out;
}

/** One side of the game as the whistle sees it: its state and its box. */
export type Bench = { state: TeamState; box: Box };

const H = TUNING.heat, FT = TUNING.fights;
/** A major other than fighting, or a match penalty, in a moment (it heats the game). */
const hasMajor = (m: Moment): boolean => [...m.a, ...m.b].some((c) => (c.type === 'MAJ' && !isFighting(c)) || c.type === 'MAT');
/** The largest fightF on the ice of `t` over the reference (what `fights.reference` is the mean of), to the power `fights.reach`. */
export function fightWeight(t: TeamState): number {
  let m = 0;
  for (let i = 0; i < t.n; i++) m = Math.max(m, t.rates[t.on[i]!]!.fightF);
  return Math.pow(m / FT.reference, FT.reach);
}
/** The chance that a fire of the rough clock is a fight, in the period `g.periodF` is set for. */
export function fightChance(g: GameState, h: TeamState, a: TeamState): number {
  return Math.min(1, FT.chance * g.periodF.fight * fightWeight(h) * fightWeight(a) * (g.playoff ? FT.playoff.fights : 1));
}

/**
 * Makes the whistle `g.whistle` set at `clock` of `period`: a side called (a `call` moment of the table, all to that side;
 * a penalty shot in it is taken at once by the other side), or the rough clock's: a fight with chance `fightChance`, else a
 * scrum (the moments of those families, which of the two sides is home by a coin flip). Every call goes to a man, then the
 * engine puts them in the boxes; the summaries are added to `out`. The game heats up after a scrum, a fight, and a major
 * other than fighting or a match penalty.
 */
export function whistle(g: GameState, c: { H: Bench; A: Bench }, period: number, clock: number, out: PenaltySummary[]): void {
  const w = g.whistle;
  if (w === null) return;
  const h = { t: c.H.state, box: c.H.box }, a = { t: c.A.state, box: c.A.box };
  if (w.kind === 'call') {
    const m = drawMoment(g.rng, CALLS, g.periodF.idx);
    const mine = w.on === c.H.state ? h : a, other = mine === h ? a : h;
    applyCalls(assignSide(g, mine.t, m.a), h, a, period, clock, out);
    for (const it of m.a) if (it.type === 'PS') penaltyShot(g, other.t, mine.t, period, clock);
    if (hasMajor(m)) warm(g, H.major);
    return;
  }
  const fight = g.rng.next() < fightChance(g, h.t, a.t);
  const m = drawMoment(g.rng, fight ? FIGHTS : SCRUMS, g.periodF.idx);
  const homeIsA = g.rng.next() < 0.5;
  const mode = fight ? 'fight' : 'scrum';
  const calls = [...assignSide(g, (homeIsA ? h : a).t, m.a, mode), ...assignSide(g, (homeIsA ? a : h).t, m.b, mode)];
  applyCalls(calls, h, a, period, clock, out, m.answer ? { answer: true } : undefined);
  warm(g, fight ? H.fight : H.scrum);
  if (hasMajor(m)) warm(g, H.major);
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

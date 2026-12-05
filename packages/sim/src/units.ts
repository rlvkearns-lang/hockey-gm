/**
 * Special-teams units and who is on the ice in each situation.
 *
 * The coach's units (`coachUnits`): two power-play units of five (the first four forwards and a defenceman, the second
 * three and two) by an offensive composite (TUNING.units.ppForward for forwards, ppDefence for defencemen); two kill
 * units of four (two forwards, two defencemen) by a defensive composite with stamina (penaltyKill); three overtime
 * trios (two forwards, a defenceman) by overall skill and speed (overtime). Each unit takes the best men not already in
 * an earlier unit of its kind, then the best of its group again, then the other group (a short or odd roster still
 * gets full units). The club's own units are used when given and of the right size; a man named there who is not in the
 * line-up (scratched, missing) or named twice in a unit is replaced by the next best of his group, and a list that is
 * missing or misshapen is the coach's; each fix is noted.
 *
 * In the game (`composeInto`) a unit goes on as given when the situation wants as many men; with fewer it keeps the
 * best of each group (a kill of three: a forward and two defencemen; a power play of four: three forwards and a
 * defenceman; 4-on-4: two and two); a man in the box is replaced by the best of his group who is free, then of the
 * other group; a pulled goalie's extra attacker is the best free power-play forward (`addBest`).
 */
import type { PlayerDef } from '@hockey/engine';
import { buildLineup, defenceValue, forwardValue, isDefence, type Lineup } from './deploy';
import { TUNING } from './tuning';
import type { SimTeam } from './types';

const U = TUNING.units;

export type UnitKind = 'even' | 'pp' | 'pk' | 'ot';
/** Skater indices of each group, best first by a situation's composite; pos[i] is skater i's place in his group. */
export type Rank = { f: number[]; d: number[]; pos: number[] };
export type TeamUnits = { pp: number[][]; pk: number[][]; ot: number[][]; rank: Record<UnitKind, Rank>; notes: string[] };

function weighted(p: PlayerDef, w: Record<string, number>): number {
  const a = p.attrs as Record<string, number>;
  let s = 0, t = 0;
  for (const k in w) { s += (a[k] ?? TUNING.neutral) * w[k]!; t += w[k]!; }
  return s / t;
}
export const ppValue = (p: PlayerDef): number => weighted(p, isDefence(p) ? U.ppDefence : U.ppForward);
export const pkValue = (p: PlayerDef): number => weighted(p, U.penaltyKill);
export const otValue = (p: PlayerDef): number => weighted(p, U.overtime);
const evenValue = (p: PlayerDef): number => (isDefence(p) ? defenceValue(p) : forwardValue(p));

function rankBy(skaters: PlayerDef[], value: (p: PlayerDef) => number): Rank {
  const v = skaters.map(value);
  const order = skaters.map((_, i) => i).sort((x, y) => v[y]! - v[x]! || x - y);
  const f = order.filter((i) => !isDefence(skaters[i]!)), d = order.filter((i) => isDefence(skaters[i]!));
  const pos = new Array<number>(skaters.length).fill(0);
  f.forEach((i, k) => { pos[i] = k; });
  d.forEach((i, k) => { pos[i] = k; });
  return { f, d, pos };
}

/** Best of `lists` (in order) not in `unit`, preferring men not in `taken`; -1 if none. */
function bestFor(lists: number[][], unit: number[], taken: Set<number>): number {
  for (const fresh of [true, false]) for (const list of lists) for (const i of list) if (!unit.includes(i) && (!fresh || !taken.has(i))) return i;
  return -1;
}

/** One coach's unit: `nf` forwards then `nd` defencemen by `rank`. */
function take(rank: Rank, nf: number, nd: number, taken: Set<number>): number[] {
  const unit: number[] = [];
  const grab = (same: number[], otherGroup: number[], k: number) => {
    for (let j = 0; j < k; j++) {
      // Same group fresh, same group again, then the other group fresh, then again.
      let i = -1;
      for (const i2 of same) if (!unit.includes(i2) && !taken.has(i2)) { i = i2; break; }
      if (i < 0) for (const i2 of same) if (!unit.includes(i2)) { i = i2; break; }
      if (i < 0) i = bestFor([otherGroup], unit, taken);
      if (i >= 0) unit.push(i);
    }
  };
  grab(rank.f, rank.d, nf);
  grab(rank.d, rank.f, nd);
  for (const i of unit) taken.add(i);
  return unit;
}

function coachIdx(rank: Record<UnitKind, Rank>): { pp: number[][]; pk: number[][]; ot: number[][] } {
  const pp = new Set<number>(), pk = new Set<number>(), ot = new Set<number>();
  return {
    pp: [take(rank.pp, 4, 1, pp), take(rank.pp, 3, 2, pp)],
    pk: [take(rank.pk, 2, 2, pk), take(rank.pk, 2, 2, pk)],
    ot: [take(rank.ot, 2, 1, ot), take(rank.ot, 2, 1, ot), take(rank.ot, 2, 1, ot)],
  };
}

const KINDS = [
  { key: 'powerPlay', kind: 'pp', size: 5, label: 'power play' },
  { key: 'penaltyKill', kind: 'pk', size: 4, label: 'penalty kill' },
  { key: 'overtime', kind: 'ot', size: 3, label: 'overtime' },
] as const;

/** The units a club plays with, as indices into `lineup.skaters`, and the ranks the game replaces men from. */
export function teamUnits(team: SimTeam, lineup: Lineup): TeamUnits {
  const sk = lineup.skaters;
  const rank: Record<UnitKind, Rank> = { even: rankBy(sk, evenValue), pp: rankBy(sk, ppValue), pk: rankBy(sk, pkValue), ot: rankBy(sk, otValue) };
  const coach = coachIdx(rank);
  const notes: string[] = [];
  const out = { ...coach, rank, notes };
  if (team.units === undefined) return out;
  const byId = new Map(sk.map((p, i) => [p.id, i]));
  const defenceById = new Map(team.players.map((p) => [p.id, isDefence(p)]));
  for (const { key, kind, size, label } of KINDS) {
    const given = (team.units as Partial<Record<string, unknown>>)[key];
    if (!Array.isArray(given) || given.length === 0 || given.some((u) => !Array.isArray(u) || u.length !== size)) {
      notes.push(`${label}: the club's units are not lists of ${size}; the coach picked them`);
      continue;
    }
    const r = rank[kind];
    out[kind] = (given as string[][]).map((ids, ui) => {
      const unit: number[] = [];
      const gaps: boolean[] = [];
      for (const id of ids) {
        const i = byId.get(id);
        if (i === undefined || unit.includes(i)) {
          notes.push(`${label} unit ${ui + 1}: ${id} ${i === undefined ? 'is not dressed' : 'is named twice'}; the next best took his place`);
          gaps.push(defenceById.get(id) ?? false);
          unit.push(-1);
        } else unit.push(i);
      }
      let g = 0;
      for (let k = 0; k < unit.length; k++) {
        if (unit[k]! >= 0) continue;
        const d = gaps[g++]!;
        const pick = bestFor(d ? [r.d, r.f] : [r.f, r.d], unit, new Set());
        unit[k] = pick;
      }
      return unit.filter((i) => i >= 0);
    });
  }
  return out;
}

/** The coach's units for a club (ids), or the club's own when given and usable (fixed as noted in teamUnits). */
export function coachUnits(team: SimTeam): { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] } {
  const lineup = buildLineup(team);
  const u = teamUnits(team, lineup);
  const ids = (units: number[][]) => units.map((x) => x.map((i) => lineup.skaters[i]!.id));
  return { powerPlay: ids(u.pp), penaltyKill: ids(u.pk), overtime: ids(u.ot) };
}

/**
 * Fills `out` with the `n` men to send out from `wanted` (a unit, or a line and a pair) and returns how many there are
 * (fewer only when fewer are free). `box[i]` > 0 means skater i is in the box.
 */
export function composeInto(out: number[], wanted: readonly number[], n: number, box: ArrayLike<number>, rank: Rank, isD: readonly boolean[], kind: UnitKind): number {
  let count = 0;
  const has = (i: number) => { for (let k = 0; k < count; k++) if (out[k] === i) return true; return false; };
  const ok = (i: number) => box[i] === 0 && !has(i);
  const best = (list: number[]) => { for (const i of list) if (ok(i)) return i; return -1; };
  const add = (i: number) => {
    let pick = ok(i) ? i : best(isD[i] ? rank.d : rank.f);
    if (pick < 0) pick = best(isD[i] ? rank.f : rank.d);
    if (pick >= 0) out[count++] = pick;
  };
  if (n >= wanted.length) {
    for (const i of wanted) add(i);
  } else {
    // Keep the best `nd` defencemen and the best forwards of the unit.
    const want = Math.max(0, Math.min(n - 1, kind === 'pk' ? 2 : kind === 'pp' ? 1 : n >= 4 ? 2 : 1));
    const sorted = wanted.slice().sort((x, y) => rank.pos[x]! - rank.pos[y]!);
    const chosen: number[] = [];
    let nd = 0, nf = 0;
    for (const i of sorted) if (isD[i] && nd < want) { chosen.push(i); nd++; }
    for (const i of sorted) if (!isD[i] && nf < n - want) { chosen.push(i); nf++; }
    for (const i of sorted) if (chosen.length < n && !chosen.includes(i)) chosen.push(i);
    for (const i of chosen) add(i);
  }
  return addBest(out, count, n, box, rank);
}

/** Adds the best free men of `rank` (forwards first) until `n` are on; returns the count. */
export function addBest(out: number[], count: number, n: number, box: ArrayLike<number>, rank: Rank): number {
  while (count < n) {
    let pick = -1;
    for (const list of [rank.f, rank.d]) {
      for (const i of list) {
        if (box[i] !== 0) continue;
        let on = false;
        for (let k = 0; k < count; k++) if (out[k] === i) { on = true; break; }
        if (!on) { pick = i; break; }
      }
      if (pick >= 0) break;
    }
    if (pick < 0) break;
    out[count++] = pick;
  }
  return count;
}

/** composeInto as a new array (for tests and the page). */
export function composeUnit(wanted: readonly number[], n: number, box: ArrayLike<number>, rank: Rank, isD: readonly boolean[], kind: UnitKind): number[] {
  const out: number[] = [];
  const count = composeInto(out, wanted, n, box, rank, isD, kind);
  return out.slice(0, count);
}

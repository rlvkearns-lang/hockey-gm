/**
 * The in-depth lines (SimSetup.depth): what each man did and what happened with him on the ice, counted from the play as
 * it is simulated. Nothing here draws a random number or feeds back into the play: a game with it is the same game.
 *
 * "Five on five" is five skaters each and both goalies in. Expected goals (`xg`, `xf`, `xa`: thousandths of a goal) are
 * the chance a shot on goal had from its kind, where the shooter plays, the pass and the play around it, before the
 * shooter's own finish and the goalie. Shots at an empty net and penalty shots carry none.
 */
import type { Side } from '@hockey/engine';
import type { TeamState } from './play';
import type { PenaltySummary, SimDepthGoalie, SimDepthSkater, SimFive } from './types';

export type Depth = { skaters: SimDepthSkater[]; goalie: SimDepthGoalie; goalies: SimDepthGoalie[]; five: SimFive };

const KIND_COUNT = 6;
const zeros = (): number[] => new Array<number>(KIND_COUNT).fill(0);

export const emptyFive = (): SimFive => ({ toi: 0, cf: 0, ca: 0, ff: 0, fa: 0, sf: 0, sa: 0, gf: 0, ga: 0, xf: 0, xa: 0 });
export const emptyDepthGoalie = (id: string, side: Side): SimDepthGoalie => ({
  id, side, xga: 0, evSa: 0, evGa: 0, pkSa: 0, pkGa: 0, shSa: 0, shGa: 0, kindSa: zeros(), kindGa: zeros(),
});
const emptyDepthSkater = (id: string, side: Side): SimDepthSkater => ({
  id, side, a1: 0, xg: 0, missed: 0, stopped: 0, taken: 0, g5: 0, a15: 0, a25: 0,
  toi5: 0, cf: 0, ca: 0, ff: 0, fa: 0, sf: 0, sa: 0, gf: 0, ga: 0, xf: 0, xa: 0,
  ppGf: 0, pkGa: 0, kindS: zeros(), kindG: zeros(),
});

export function newDepth(ids: string[], goalie: string, side: Side): Depth {
  const g = emptyDepthGoalie(goalie, side);
  return { skaters: ids.map((id) => emptyDepthSkater(id, side)), goalie: g, goalies: [g], five: emptyFive() };
}

export const isFive = (a: TeamState, b: TeamState): boolean => a.n === 5 && b.n === 5 && !a.pulled && !b.pulled && a.strength === 'even';

type Field = 'c' | 'f' | 's' | 'g' | 'x';
/** `by` of one thing for `att` and against `def`, on both teams and on every man on the ice at five on five. */
function onIce(att: TeamState, def: TeamState, field: Field, by: number): void {
  if (!isFive(att, def)) return;
  const A = att.depth!, D = def.depth!;
  const mine = `${field}f` as const, theirs = `${field}a` as const;
  A.five[mine] += by; D.five[theirs] += by;
  for (let i = 0; i < att.n; i++) A.skaters[att.on[i]!]![mine] += by;
  for (let i = 0; i < def.n; i++) D.skaters[def.on[i]!]![theirs] += by;
}

export function depthAttempt(att: TeamState, def: TeamState): void { onIce(att, def, 'c', 1); }
export function depthStopped(att: TeamState, slot: number): void { att.depth!.skaters[att.on[slot]!]!.stopped++; }
/** An attempt nobody blocked: it missed the net or it is on it. */
export function depthThrough(att: TeamState, def: TeamState, slot: number, missed: boolean): void {
  onIce(att, def, 'f', 1);
  if (missed) att.depth!.skaters[att.on[slot]!]!.missed++;
}

/** A shot on goal; `chance` (0 to 1) is null at an empty net. */
export function depthShot(att: TeamState, def: TeamState, slot: number, kind: number, chance: number | null): void {
  const s = att.depth!.skaters[att.on[slot]!]!;
  s.kindS[kind]!++;
  onIce(att, def, 's', 1);
  if (chance === null) return;
  const x = Math.round(1000 * Math.min(1, chance));
  s.xg += x;
  onIce(att, def, 'x', x);
  const g = def.depth!.goalie;
  g.xga += x;
  g.kindSa[kind]!++;
  if (def.strength === 'even') g.evSa++; else if (def.strength === 'shortHanded') g.pkSa++; else g.shSa++;
}

/** A goal in play by slot `scorer`, `first` and `second` the slots of its assists (-1 for none). */
export function depthGoal(att: TeamState, def: TeamState, scorer: number, first: number, second: number, kind: number, emptyNet: boolean): void {
  const at = (slot: number) => att.depth!.skaters[att.on[slot]!]!;
  const five = isFive(att, def);
  at(scorer).kindG[kind]!++;
  if (first >= 0) at(first).a1++;
  if (five) {
    at(scorer).g5++;
    if (first >= 0) at(first).a15++;
    if (second >= 0) at(second).a25++;
  }
  onIce(att, def, 'g', 1);
  if (att.strength === 'powerPlay') {
    for (let i = 0; i < att.n; i++) at(i).ppGf++;
    for (let i = 0; i < def.n; i++) def.depth!.skaters[def.on[i]!]!.pkGa++;
  }
  if (emptyNet) return;
  const g = def.depth!.goalie;
  g.kindGa[kind]!++;
  if (def.strength === 'even') g.evGa++; else if (def.strength === 'shortHanded') g.pkGa++; else g.shGa++;
}

export function depthTime(a: TeamState, b: TeamState, secs: number): void {
  if (!isFive(a, b)) return;
  for (const t of [a, b]) {
    t.depth!.five.toi += secs;
    for (let i = 0; i < t.n; i++) t.depth!.skaters[t.on[i]!]!.toi5 += secs;
  }
}

/** Penalties a man took that put his team a man down or could have: minors, doubles and majors, not fights or misconducts. */
export function depthPenalties(sides: Record<Side, Depth>, penalties: PenaltySummary[]): void {
  for (const p of penalties) {
    if (p.player === '' || !(p.kind === undefined || p.kind === 'minor' || p.kind === 'double' || p.kind === 'major')) continue;
    const s = sides[p.side].skaters.find((x) => x.id === p.player);
    if (s) s.taken++;
  }
}

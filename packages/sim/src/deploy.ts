/**
 * Who is on the ice. `buildLineup` turns a club into forward lines, defence pairs and a goalie, and never lists a man
 * twice. The club's own slots are kept where they name a dressed skater not already in the line-up; the coach fills the
 * rest (each fix noted): first with a man of the slot's position, then of its group (forward or defence), then anyone,
 * top lines first in each round. A club short of skaters dresses fewer lines or pairs: the most men that fit, then the
 * fewest out of position. With no goalie able to play, the weakest skater stands in net and does not skate.
 * Fewer than five skaters, or nobody dressed, is an error naming the club.
 *
 * `nextLine` rotates lines by ice-time share (TUNING.shares, scaled by the line's stamina): the line furthest behind its
 * share of the time this rotation has been used goes next, never the same line twice running. The same rotation serves
 * the special-teams units (units.ts), which may go out again (a power-play or kill unit stays out for more than one
 * stretch), so with two units each gets its share and not half. `charge` corrects a unit's time when its stretch ended early.
 */
import type { PlayerDef, Position } from '@hockey/engine';
import { tuned } from './tuning';
import type { SimTeam } from './types';

export type Lineup = {
  /** The skaters in the line-up, each once; lines and pairs index into this. */
  skaters: PlayerDef[];
  /** Forward lines (LW, C, RW), at least one. */
  forwards: number[][];
  /** Defence pairs (LD, RD), at least one. */
  defence: number[][];
  goalie: PlayerDef;
  /** What the coach changed, for the page to say. */
  notes: string[];
};

const FORWARD_SLOTS: Position[] = ['LW', 'C', 'RW'];
const PAIR_SLOTS: Position[] = ['LD', 'RD'];
/** The fewest skaters a line-up can be built from: one line and one pair. */
export const MIN_SKATERS = FORWARD_SLOTS.length + PAIR_SLOTS.length;
export const isForward = (p: PlayerDef) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
export const isDefence = (p: PlayerDef) => p.position === 'LD' || p.position === 'RD';
const mean = (xs: number[]) => xs.reduce((a, b) => a + tuned(b), 0) / xs.length;
export const forwardValue = (p: PlayerDef) => mean([p.attrs.wristAccuracy, p.attrs.wristPower, p.attrs.passing, p.attrs.vision, p.attrs.iq, p.attrs.puckHandling, p.attrs.speed]);
export const defenceValue = (p: PlayerDef) => mean([p.attrs.defensivePositioning, p.attrs.stickChecking, p.attrs.shotBlocking, p.attrs.passing, p.attrs.iq, p.attrs.strength]);
const goalieValue = (p: PlayerDef) => (p.goalie === null ? -1 : mean(Object.values(p.goalie)));

/** How many lines and pairs `skaters` men (`f` forwards, `d` defencemen) can fill: the most men, then the fewest out of position. */
function shape(skaters: number, f: number, d: number, lines: number, pairs: number): { lines: number; pairs: number } {
  let best = { lines: 1, pairs: 1 }, bestUsed = -1, bestMisfit = Infinity;
  for (let l = lines; l >= 1; l--) {
    for (let p = pairs; p >= 1; p--) {
      const used = l * FORWARD_SLOTS.length + p * PAIR_SLOTS.length;
      if (used > skaters) continue;
      const misfit = Math.max(0, l * FORWARD_SLOTS.length - f) + Math.max(0, p * PAIR_SLOTS.length - d);
      if (used > bestUsed || (used === bestUsed && misfit < bestMisfit)) { best = { lines: l, pairs: p }; bestUsed = used; bestMisfit = misfit; }
    }
  }
  return best;
}

export function buildLineup(team: SimTeam, lines = 4, pairs = 3): Lineup {
  const club = `${team.abbr} (${team.name})`;
  const scratched = new Set(team.scratches ?? []);
  const dressed = team.players.filter((p) => !scratched.has(p.id));
  if (dressed.length === 0) throw new Error(`${club}: nobody dressed; a line-up needs a goalie and at least ${MIN_SKATERS} skaters`);
  const byId = new Map(dressed.map((p) => [p.id, p]));
  const notes: string[] = [];
  let skaters = dressed.filter((p) => p.position !== 'G');

  let goalie = byId.get(team.lines.goalie);
  if (goalie === undefined || goalie.goalie === null) {
    const goalies = dressed.filter((p) => p.goalie !== null).sort((a, b) => goalieValue(b) - goalieValue(a));
    goalie = goalies[0];
    if (goalie === undefined) {
      // No goalie dressed: the weakest skater stands in net (stand-in goalie ratings) and leaves the skaters.
      const weakest = [...skaters].sort((a, b) => Math.max(forwardValue(a), defenceValue(a)) - Math.max(forwardValue(b), defenceValue(b)))[0];
      if (weakest === undefined) throw new Error(`${club}: only 0 skaters dressed; a line-up needs at least ${MIN_SKATERS}`);
      goalie = weakest;
      skaters = skaters.filter((p) => p !== weakest);
      notes.push(`goalie: no goalie can play; ${goalie.id} stands in net`);
    } else {
      notes.push(`goalie: ${team.lines.goalie || 'none'} cannot play; the coach chose ${goalie.id}`);
    }
  }
  if (skaters.length < MIN_SKATERS) throw new Error(`${club}: only ${skaters.length} skaters dressed; a line-up needs at least ${MIN_SKATERS}`);

  const size = shape(skaters.length, skaters.filter(isForward).length, skaters.filter(isDefence).length, lines, pairs);
  if (size.lines < lines || size.pairs < pairs) notes.push(`${skaters.length} skaters dressed: the coach plays ${size.lines} lines and ${size.pairs} pairs`);

  const pool = new Set(skaters.map((p) => p.id));
  const used = new Set<string>();
  const keep = (id: string | undefined, what: string): PlayerDef | null => {
    if (id === undefined) return null;
    const why = !pool.has(id) ? (scratched.has(id) ? 'is scratched' : id === goalie!.id ? 'is in net' : byId.has(id) ? 'is a goalie' : 'is not on the roster') : used.has(id) ? 'is already in the line-up' : null;
    if (why !== null) { notes.push(`${what}: ${id} ${why}; the coach filled the slot`); return null; }
    used.add(id);
    return byId.get(id)!;
  };
  const fwd: (PlayerDef | null)[][] = [];
  for (let i = 0; i < size.lines; i++) {
    const given = team.lines.forwards[i];
    if (given === undefined) notes.push(`forward line ${i + 1}: none given; the coach built it`);
    fwd.push(FORWARD_SLOTS.map((pos, k) => keep(given?.[k], `forward line ${i + 1} ${pos}`)));
  }
  const def: (PlayerDef | null)[][] = [];
  for (let i = 0; i < size.pairs; i++) {
    const given = team.lines.defence[i];
    if (given === undefined) notes.push(`defence pair ${i + 1}: none given; the coach built it`);
    def.push(PAIR_SLOTS.map((pos, k) => keep(given?.[k], `defence pair ${i + 1} ${pos}`)));
  }

  /** Fills the empty slots of `units` with the best unused skater passing `ok(slot position)`, by `value`. */
  const fill = (units: (PlayerDef | null)[][], slots: Position[], value: (p: PlayerDef) => number, ok: (p: PlayerDef, pos: Position) => boolean) => {
    for (const unit of units) {
      for (let k = 0; k < unit.length; k++) {
        if (unit[k] !== null) continue;
        let pick: PlayerDef | null = null;
        for (const p of skaters) if (!used.has(p.id) && ok(p, slots[k]!) && (pick === null || value(p) > value(pick))) pick = p;
        if (pick !== null) { used.add(pick.id); unit[k] = pick; }
      }
    }
  };
  const samePosition = (p: PlayerDef, pos: Position) => p.position === pos;
  fill(fwd, FORWARD_SLOTS, forwardValue, samePosition);
  fill(def, PAIR_SLOTS, defenceValue, samePosition);
  fill(fwd, FORWARD_SLOTS, forwardValue, isForward);
  fill(def, PAIR_SLOTS, defenceValue, isDefence);
  fill(fwd, FORWARD_SLOTS, forwardValue, () => true);
  fill(def, PAIR_SLOTS, defenceValue, () => true);

  // Every slot is filled (lines and pairs were sized to the skaters), each man once.
  const list: PlayerDef[] = [];
  const toIdx = (unit: (PlayerDef | null)[]): number[] => unit.map((p) => { list.push(p!); return list.length - 1; });
  const forwards = fwd.map(toIdx), defence = def.map(toIdx);
  return { skaters: list, forwards, defence, goalie, notes };
}

/** `repeat`: the unit just used may go again (special teams); else never the same unit twice running (lines, pairs). */
export type Rotation = { targets: number[]; toi: number[]; last: number; used: number; repeat: boolean };

/** A rotation over `count` units with base shares `shares` (the first `count`), each scaled by `factors[i]`, renormalised. */
export function rotation(shares: readonly number[], factors: number[], repeat = false): Rotation {
  const n = factors.length;
  const raw: number[] = [];
  for (let i = 0; i < n; i++) raw.push((shares[i] ?? shares[shares.length - 1] ?? 1) * factors[i]!);
  const total = raw.reduce((a, b) => a + b, 0);
  return { targets: raw.map((x) => x / total), toi: raw.map(() => 0), last: -1, used: 0, repeat };
}

/** The unit to send out for the next `secs` seconds: the one furthest behind its share (not the last one unless `repeat`); charged `secs`. */
export function nextLine(rot: Rotation, secs: number): number {
  let pick = -1, most = -Infinity;
  const n = rot.targets.length;
  const elapsed = rot.used;
  for (let i = 0; i < n; i++) {
    if (i === rot.last && n > 1 && !rot.repeat) continue;
    const behind = rot.targets[i]! * (elapsed + secs) - rot.toi[i]!;
    if (behind > most) { most = behind; pick = i; }
  }
  rot.toi[pick] = rot.toi[pick]! + secs;
  rot.used += secs;
  rot.last = pick;
  return pick;
}

/** Adds `delta` seconds (negative when a stretch ended early) to unit `i` of `rot`. */
export function charge(rot: Rotation, i: number, delta: number): void {
  rot.toi[i] = rot.toi[i]! + delta;
  rot.used += delta;
}

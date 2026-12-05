/**
 * Who is on the ice. `buildLineup` turns a club into four forward lines, three pairs and a goalie: the club's own where
 * they are usable, the coach's where a slot names a missing, scratched, repeated or goalie player (each fix noted). The
 * coach fills a slot with the best man left of that position, then of the group, then anyone dressed, and when the bench
 * is short he doubles a man up from another line. `nextLine` rotates lines by ice-time share (TUNING.shares, scaled by the
 * line's stamina): the line furthest behind its share goes next, never the same line twice running.
 */
import type { PlayerDef, Position } from '@hockey/engine';
import type { SimTeam } from './types';

export type Lineup = {
  /** The skaters in the line-up; lines and pairs index into this. */
  skaters: PlayerDef[];
  /** Forward lines (LW, C, RW; fewer men only on a club with fewer than three skaters). */
  forwards: number[][];
  defence: number[][];
  goalie: PlayerDef;
  /** What the coach changed, for the page to say. */
  notes: string[];
};

const FORWARD_SLOTS: Position[] = ['LW', 'C', 'RW'];
const PAIR_SLOTS: Position[] = ['LD', 'RD'];
const isForward = (p: PlayerDef) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const isDefence = (p: PlayerDef) => p.position === 'LD' || p.position === 'RD';
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const forwardValue = (p: PlayerDef) => mean([p.attrs.wristAccuracy, p.attrs.wristPower, p.attrs.passing, p.attrs.vision, p.attrs.iq, p.attrs.puckHandling, p.attrs.speed]);
const defenceValue = (p: PlayerDef) => mean([p.attrs.defensivePositioning, p.attrs.stickChecking, p.attrs.shotBlocking, p.attrs.passing, p.attrs.iq, p.attrs.strength]);
const goalieValue = (p: PlayerDef) => (p.goalie === null ? -1 : mean(Object.values(p.goalie)));

export function buildLineup(team: SimTeam, lines = 4, pairs = 3): Lineup {
  const scratched = new Set(team.scratches ?? []);
  const dressed = team.players.filter((p) => !scratched.has(p.id));
  if (dressed.length === 0) throw new Error(`${team.abbr} has no one dressed`);
  const byId = new Map(dressed.map((p) => [p.id, p]));
  const skaters = dressed.filter((p) => p.position !== 'G');
  const notes: string[] = [];
  const used = new Set<string>();

  const keep = (id: string | undefined, what: string): PlayerDef | null => {
    if (id === undefined) return null;
    const p = byId.get(id);
    const why = p === undefined ? (scratched.has(id) ? 'is scratched' : 'is not on the roster') : p.position === 'G' ? 'is a goalie' : used.has(id) ? 'is already in the line-up' : null;
    if (why !== null) { notes.push(`${what}: ${id} ${why}; the coach filled the slot`); return null; }
    used.add(id);
    return p!;
  };

  const fwd: (PlayerDef | null)[][] = [];
  for (let i = 0; i < lines; i++) {
    const club = team.lines.forwards[i];
    if (club === undefined) notes.push(`forward line ${i + 1}: none given; the coach built it`);
    fwd.push(FORWARD_SLOTS.map((pos, k) => keep(club?.[k], `forward line ${i + 1} ${pos}`)));
  }
  const def: (PlayerDef | null)[][] = [];
  for (let i = 0; i < pairs; i++) {
    const club = team.lines.defence[i];
    if (club === undefined) notes.push(`defence pair ${i + 1}: none given; the coach built it`);
    def.push(PAIR_SLOTS.map((pos, k) => keep(club?.[k], `defence pair ${i + 1} ${pos}`)));
  }

  /** The best unused skater passing `ok`, by `value`. */
  const best = (ok: (p: PlayerDef) => boolean, value: (p: PlayerDef) => number): PlayerDef | null => {
    let out: PlayerDef | null = null;
    for (const p of skaters) if (!used.has(p.id) && ok(p) && (out === null || value(p) > value(out))) out = p;
    return out;
  };
  /** The best skater passing `ok` not already in `unit` (a double shift on a short bench). */
  const double = (unit: (PlayerDef | null)[], ok: (p: PlayerDef) => boolean, value: (p: PlayerDef) => number): PlayerDef | null => {
    let out: PlayerDef | null = null;
    for (const p of skaters) if (!unit.includes(p) && ok(p) && (out === null || value(p) > value(out))) out = p;
    return out;
  };
  const fill = (units: (PlayerDef | null)[][], slots: Position[], group: (p: PlayerDef) => boolean, value: (p: PlayerDef) => number) => {
    for (const unit of units) {
      for (let k = 0; k < unit.length; k++) {
        if (unit[k] !== null) continue;
        const pos = slots[k]!;
        const p = best((q) => q.position === pos, value) ?? best(group, value) ?? best(() => true, value) ??
          double(unit, group, value) ?? double(unit, () => true, value);
        if (p !== null) used.add(p.id);
        unit[k] = p;
      }
    }
  };
  fill(fwd, FORWARD_SLOTS, isForward, forwardValue);
  fill(def, PAIR_SLOTS, isDefence, defenceValue);

  const index = new Map<string, number>();
  const list: PlayerDef[] = [];
  const toIdx = (unit: (PlayerDef | null)[]): number[] => {
    const out: number[] = [];
    for (const p of unit) {
      if (p === null) continue;
      if (!index.has(p.id)) { index.set(p.id, list.length); list.push(p); }
      out.push(index.get(p.id)!);
    }
    return out;
  };
  const forwards = fwd.map(toIdx), defence = def.map(toIdx);

  let goalie = byId.get(team.lines.goalie);
  if (goalie === undefined || goalie.goalie === null) {
    notes.push(`goalie: ${team.lines.goalie || 'none'} cannot play; the coach chose the starter`);
    const goalies = dressed.filter((p) => p.goalie !== null).sort((a, b) => goalieValue(b) - goalieValue(a));
    // No goalie dressed: a skater outside the line-up (else the last one) stands in net with stand-in ratings.
    goalie = goalies[0] ?? dressed.find((p) => !index.has(p.id)) ?? dressed[dressed.length - 1]!;
  }
  return { skaters: list, forwards, defence, goalie, notes };
}

export type Rotation = { targets: number[]; toi: number[]; last: number };

/** A rotation over `count` units with base shares `shares` (the first `count`), each scaled by `factors[i]`, renormalised. */
export function rotation(shares: readonly number[], factors: number[]): Rotation {
  const n = factors.length;
  const raw: number[] = [];
  for (let i = 0; i < n; i++) raw.push((shares[i] ?? shares[shares.length - 1] ?? 1) * factors[i]!);
  const total = raw.reduce((a, b) => a + b, 0);
  return { targets: raw.map((x) => x / total), toi: raw.map(() => 0), last: -1 };
}

/** The unit to send out for the next `secs` seconds after `elapsed`: the one furthest behind its share, not the last one. */
export function nextLine(rot: Rotation, elapsed: number, secs: number): number {
  let pick = -1, most = -Infinity;
  const n = rot.targets.length;
  for (let i = 0; i < n; i++) {
    if (i === rot.last && n > 1) continue;
    const behind = rot.targets[i]! * (elapsed + secs) - rot.toi[i]!;
    if (behind > most) { most = behind; pick = i; }
  }
  rot.toi[pick] = rot.toi[pick]! + secs;
  rot.last = pick;
  return pick;
}

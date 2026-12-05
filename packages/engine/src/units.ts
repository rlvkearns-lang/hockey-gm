/**
 * Special-teams units (penalties round, Task 2): who the coach sends on a power play, on a kill and at 3-on-3.
 *
 * A setup may name its own (`Lines.powerPlay`, `penaltyKill`, `overtime`: the hook for the GM, design section 7); when it
 * does not, or a list is not valid, the coach picks them from the dressed skaters (the men on the forward lines and
 * defence pairs) by the ratings in TUNING.units: power play two units of four forwards and a defenceman, kill two units
 * of two forwards and two defencemen, three trios of two forwards and a defenceman. Forwards are the men on the forward
 * lines, defencemen the men on the pairs. Each unit lists its forwards first, best first, then its defencemen.
 */
import { TUNING } from './tuning';
import type { PlayerDef, TeamDef } from './types';

export type Units = { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] };
export type UnitKind = keyof Units;

/** Size and make-up of a unit of each kind: forwards and defencemen. */
export const UNIT_SHAPE: Record<UnitKind, { forwards: number; defence: number }> = {
  powerPlay: { forwards: 4, defence: 1 },
  penaltyKill: { forwards: 2, defence: 2 },
  overtime: { forwards: 2, defence: 1 },
};
/** How many units of each kind the coach picks. */
const PICKED: Record<UnitKind, number> = { powerPlay: 2, penaltyKill: 2, overtime: 3 };
const KINDS: readonly UnitKind[] = ['powerPlay', 'penaltyKill', 'overtime'];

type Weights = Readonly<Partial<Record<keyof PlayerDef['attrs'], number>>>;

/** A player's rating for a unit kind: the TUNING.units weights over his attributes, divided by their sum. */
export function unitRating(p: PlayerDef, kind: UnitKind): number {
  const w: Weights = kind === 'powerPlay' ? TUNING.units.powerPlay : kind === 'penaltyKill' ? TUNING.units.penaltyKill : TUNING.units.overall;
  let sum = 0, total = 0;
  for (const k of Object.keys(w) as (keyof PlayerDef['attrs'])[]) { sum += w[k]! * p.attrs[k]; total += w[k]!; }
  return total === 0 ? 0 : sum / total;
}

/**
 * Why `units` is not a valid list of `kind` for `team`, or null: at least one unit, each of the kind's size, every man
 * a dressed skater (on a forward line or a defence pair; never a goalie), nobody twice in a unit. The make-up is the
 * GM's call and is not checked: a power play of five forwards, or a kill of four defencemen, is valid (the coach's own
 * picks follow UNIT_SHAPE).
 */
export function unitProblem(team: TeamDef, kind: UnitKind, units: unknown): string | null {
  const name = kind === 'powerPlay' ? 'power-play unit' : kind === 'penaltyKill' ? 'penalty-kill unit' : 'overtime trio';
  const size = UNIT_SHAPE[kind].forwards + UNIT_SHAPE[kind].defence;
  if (!Array.isArray(units) || units.length === 0) return `${kind} must be a list of at least one ${name}`;
  const dressed = new Set<string>([...team.lines.forwards.flat(), ...team.lines.defence.flat()]);
  for (let i = 0; i < units.length; i++) {
    const u: unknown = units[i];
    if (!Array.isArray(u) || u.length !== size) return `${name} ${i + 1} needs ${size} players`;
    const seen = new Set<string>();
    for (const id of u as unknown[]) {
      if (typeof id === 'string' && team.players.some((p) => p.id === id && p.position === 'G')) return `${name} ${i + 1} names goalie ${id}`;
      if (typeof id !== 'string' || !dressed.has(id)) return `${name} ${i + 1} names ${String(id)}, who is not a dressed skater`;
      if (seen.has(id)) return `${name} ${i + 1} names ${id} twice`;
      seen.add(id);
    }
  }
  return null;
}

/** The ids of `group` (forwards or defencemen, in line order) sorted by rating for `kind`, best first (ties keep line order). */
function ranked(ids: string[], byId: Map<string, PlayerDef>, kind: UnitKind): string[] {
  const r = ids.map((id, k) => ({ id, k, v: unitRating(byId.get(id)!, kind) }));
  r.sort((a, b) => b.v - a.v || a.k - b.k);
  return r.map((x) => x.id);
}

function picked(team: TeamDef, kind: UnitKind): string[][] {
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const f = ranked(team.lines.forwards.flat(), byId, kind);
  const d = ranked(team.lines.defence.flat(), byId, kind);
  const shape = UNIT_SHAPE[kind];
  const out: string[][] = [];
  for (let u = 0; u < PICKED[kind]; u++) {
    const fs = f.slice(u * shape.forwards, (u + 1) * shape.forwards), ds = d.slice(u * shape.defence, (u + 1) * shape.defence);
    if (fs.length < shape.forwards || ds.length < shape.defence) break;
    out.push([...fs, ...ds]);
  }
  return out;
}

let cache = new WeakMap<TeamDef, Units>();
/** Forgets every team's units (clearPlayerCaches, caches.ts). */
export function clearUnits(): void { cache = new WeakMap(); }

/** The team's power-play units, kill units and overtime trios: its own lists where given and valid, else the coach's. */
export function unitsFor(team: TeamDef): Units {
  let u = cache.get(team);
  if (u === undefined) {
    const own = team.lines as { powerPlay?: unknown; penaltyKill?: unknown; overtime?: unknown };
    const of = (kind: UnitKind): string[][] =>
      (own[kind] !== undefined && unitProblem(team, kind, own[kind]) === null ? (own[kind] as string[][]) : picked(team, kind));
    u = { powerPlay: of('powerPlay'), penaltyKill: of('penaltyKill'), overtime: of('overtime') };
    cache.set(team, u);
  }
  return u;
}

export { KINDS as UNIT_KINDS };

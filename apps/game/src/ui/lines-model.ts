/**
 * The Lines page's moves, pure: a line-up in, a line-up out. `own` is what the owner has set (an empty slot is left to
 * the coach), `playing` is what the coach has in each slot now. A slot shows its own man, or else the coach's pick; a
 * move writes what the slots show, so what the owner sees swapped is what is saved.
 */
import type { ClubPatch } from '@hockey/league';
import type { LineGroupKey, LinesView } from '../protocol';

export type Own = Record<LineGroupKey, { coach: boolean; units: string[][] }>;
export type Playing = Record<LineGroupKey, string[][]>;
export type Lineup = { own: Own; playing: Playing };
export type SlotRef = { group: LineGroupKey; unit: number; slot: number };

export const LINE_GROUPS: LineGroupKey[] = ['forwards', 'defence'];
export const isLineGroup = (k: LineGroupKey): boolean => k === 'forwards' || k === 'defence';

export function lineupOf(v: LinesView): Lineup {
  const own = {} as Own, playing = {} as Playing;
  for (const g of v.groups) {
    own[g.key] = { coach: g.coach, units: g.units.map((u) => u.slots.map((s) => s.own)) };
    playing[g.key] = g.units.map((u) => u.slots.map((s) => s.playing));
  }
  return { own, playing };
}

const copy = (o: Own): Own => Object.fromEntries(Object.entries(o).map(([k, g]) => [k, { coach: g.coach, units: g.units.map((u) => [...u]) }])) as Own;

/** The man a slot shows: the owner's, or the coach's pick when the owner left it empty. */
export const shown = (l: Lineup, s: SlotRef): string => l.own[s.group].units[s.unit]?.[s.slot] || l.playing[s.group][s.unit]?.[s.slot] || '';

/** Every slot a man may appear in once beside this one: the whole line-up (lines and pairs) or this one unit. */
function pool(l: Lineup, s: SlotRef): SlotRef[] {
  const groups = isLineGroup(s.group) ? LINE_GROUPS : [s.group];
  const out: SlotRef[] = [];
  for (const group of groups) {
    if (l.own[group].coach) continue;
    l.own[group].units.forEach((u, unit) => { if (isLineGroup(s.group) || unit === s.unit) u.forEach((_, slot) => out.push({ group, unit, slot })); });
  }
  return out;
}

const same = (a: SlotRef, b: SlotRef) => a.group === b.group && a.unit === b.unit && a.slot === b.slot;
const set = (o: Own, s: SlotRef, id: string) => { o[s.group].units[s.unit]![s.slot] = id; };

/** Two slots swap what they show. Null when either is in a group left to the coach. */
export function swapSlots(l: Lineup, a: SlotRef, b: SlotRef): Own | null {
  if (l.own[a.group].coach || l.own[b.group].coach || same(a, b)) return null;
  const o = copy(l.own), va = shown(l, a), vb = shown(l, b);
  set(o, a, vb);
  set(o, b, va);
  return o;
}

/** A man takes a slot; if he is already in the same line-up (or unit) his old slot gets the man he replaces. */
export function placePlayer(l: Lineup, s: SlotRef, id: string): Own | null {
  if (l.own[s.group].coach) return null;
  const o = copy(l.own), old = shown(l, s);
  for (const t of pool(l, s)) if (!same(t, s) && shown(l, t) === id) set(o, t, old);
  set(o, s, id);
  return o;
}

export function patchOf(o: Own, goalie: string | null): ClubPatch {
  const lines = o.forwards.coach && o.defence.coach ? null : {
    forwards: o.forwards.coach ? [] : o.forwards.units as [string, string, string][],
    defence: o.defence.coach ? [] : o.defence.units as [string, string][],
    goalie: '',
  };
  const kinds = ['powerPlay', 'penaltyKill', 'overtime'] as const;
  const units = kinds.every((k) => o[k].coach) ? null : {
    powerPlay: o.powerPlay.coach ? [] : o.powerPlay.units, penaltyKill: o.penaltyKill.coach ? [] : o.penaltyKill.units, overtime: o.overtime.coach ? [] : o.overtime.units,
  };
  return { lines, units, goalie };
}

/** The men a group's tray lists: skaters not shown in the group's slots (in `unit` only, for a unit group, when given). */
export function trayIds(l: Lineup, v: LinesView, group: LineGroupKey, unit: number | null = null): string[] {
  const used = new Set<string>();
  const groups = isLineGroup(group) ? LINE_GROUPS : [group];
  for (const g of groups) l.own[g].units.forEach((u, ui) => { if (isLineGroup(group) || unit === null || ui === unit) u.forEach((_, slot) => { const id = shown(l, { group: g, unit: ui, slot }); if (id !== '') used.add(id); }); });
  const isD = (p: string) => p === 'LD' || p === 'RD';
  const natural = (p: string) => group === 'defence' ? isD(p) : group === 'forwards' ? !isD(p) : true;
  const rest = v.skaters.filter((o) => !used.has(o.id));
  // Natural position first, the dressed before the scratched; a scratched man of the other position is left out.
  const rank = (o: LinesView['skaters'][number]) => (o.scratched ? 2 : 0) + (natural(o.position) ? 0 : 1);
  return rest.filter((o) => !(o.scratched && !natural(o.position))).sort((a, b) => rank(a) - rank(b)).map((o) => o.id);
}

/**
 * The Lines page's moves, pure: a line-up in, a line-up out. `own` is what the owner has set (an empty slot is left to
 * the coach), `playing` is what the coach has in each slot now. A slot shows its own man, or else the coach's pick; a
 * move writes what the slots show, so what the owner sees swapped is what is saved.
 */
import type { ClubPatch } from '@hockey/league';
import type { LineGroupKey, LinesView } from '../protocol';

export type Own = Record<LineGroupKey, { coach: boolean; units: string[][] }>;
export type Playing = Record<LineGroupKey, string[][]>;
/** Locked slots: `group:unit:slot` (the league's lockKey) to the man locked there. */
export type Locks = Record<string, string>;
export type Lineup = { own: Own; playing: Playing; locks: Locks };
export type SlotRef = { group: LineGroupKey; unit: number; slot: number };
/** What a move changes: the owner's slots (groups the owner sets) and the locks (groups the coach decides). */
export type Moved = { own: Own; locks: Locks };

const LINE_GROUPS: LineGroupKey[] = ['forwards', 'defence'];
export const isLineGroup = (k: LineGroupKey): boolean => k === 'forwards' || k === 'defence';
export const keyOf = (s: SlotRef): string => `${s.group}:${s.unit}:${s.slot}`;

export function lineupOf(v: LinesView): Lineup {
  const own = {} as Own, playing = {} as Playing, locks: Locks = {};
  for (const g of v.groups) {
    own[g.key] = { coach: g.coach, units: g.units.map((u) => u.slots.map((s) => s.own)) };
    playing[g.key] = g.units.map((u) => u.slots.map((s) => s.playing));
    g.units.forEach((u, ui) => u.slots.forEach((s, si) => { if (s.lock !== '') locks[`${g.key}:${ui}:${si}`] = s.lock; }));
  }
  return { own, playing, locks };
}

const copy = (o: Own): Own => Object.fromEntries(Object.entries(o).map(([k, g]) => [k, { coach: g.coach, units: g.units.map((u) => [...u]) }])) as Own;

/** The man a slot shows (the coach's line-up as it plays, else the owner's pick): a move always reads this, never a hidden pick. */
export const shown = (l: Lineup, s: SlotRef): string => l.playing[s.group][s.unit]?.[s.slot] || l.own[s.group].units[s.unit]?.[s.slot] || '';

/** Every slot a man may appear in once beside this one: the whole line-up (lines and pairs) or this one unit. */
function pool(l: Lineup, s: SlotRef): SlotRef[] {
  const groups = isLineGroup(s.group) ? LINE_GROUPS : [s.group];
  const out: SlotRef[] = [];
  for (const group of groups) {
    l.own[group].units.forEach((u, unit) => { if (isLineGroup(s.group) || unit === s.unit) u.forEach((_, slot) => out.push({ group, unit, slot })); });
  }
  return out;
}

const same = (a: SlotRef, b: SlotRef) => a.group === b.group && a.unit === b.unit && a.slot === b.slot;

/** A slot takes a man: in a group the owner sets he is written there; in a group the coach decides he is locked there. */
function put(l: Lineup, m: Moved, s: SlotRef, id: string, lock = true): void {
  if (l.own[s.group].coach) {
    // A man is locked once in his line-up (or unit).
    for (const t of pool(l, s)) if (!same(t, s) && m.locks[keyOf(t)] === id) delete m.locks[keyOf(t)];
    if (id === '' || !lock) delete m.locks[keyOf(s)]; else m.locks[keyOf(s)] = id;
  } else m.own[s.group].units[s.unit]![s.slot] = id;
}
const start = (l: Lineup): Moved => ({ own: copy(l.own), locks: { ...l.locks } });

/**
 * Two slots swap what they show. `a` is the slot of the man the owner moved (picked first, or dragged): in a group the
 * coach decides he is locked where he lands (`b`); the other man goes to `a` unlocked, to the coach. Null for one slot.
 */
export function swapSlots(l: Lineup, a: SlotRef, b: SlotRef): Moved | null {
  if (same(a, b)) return null;
  const m = start(l), va = shown(l, a), vb = shown(l, b);
  put(l, m, a, vb, false);
  put(l, m, b, va);
  // A unit holds a man once: the man already in the unit he is swapped into takes the place the other man leaves.
  if (!isLineGroup(a.group) && a.unit !== b.unit && !l.own[a.group].coach) {
    const u = m.own[a.group].units[a.unit]!, w = m.own[b.group].units[b.unit]!;
    // By what the chips show (`shown`), not by the owner's picks the coach may have replaced.
    const ia = u.findIndex((_, k) => k !== a.slot && shown(l, { group: a.group, unit: a.unit, slot: k }) === vb), ib = w.findIndex((_, k) => k !== b.slot && shown(l, { group: b.group, unit: b.unit, slot: k }) === va);
    if (ia >= 0) u[ia] = va;
    if (ib >= 0) w[ib] = vb;
  }
  return m;
}

/** A man takes a slot; if he is already in the same line-up (or unit) his old slot gets the man he replaces (a coach's group refills it). */
export function placePlayer(l: Lineup, s: SlotRef, id: string): Moved | null {
  const m = start(l), old = shown(l, s);
  for (const t of pool(l, s)) if (!same(t, s) && shown(l, t) === id && !l.own[t.group].coach) m.own[t.group].units[t.unit]![t.slot] = old;
  put(l, m, s, id);
  return m;
}

/** A slot goes back to the coach. */
export function unlockSlot(l: Lineup, s: SlotRef): Moved {
  const m = start(l);
  delete m.locks[keyOf(s)];
  return m;
}

/** A slot locked to the man it shows. Null when it shows nobody. */
export function lockSlot(l: Lineup, s: SlotRef): Moved | null {
  const id = shown(l, s);
  if (id === '') return null;
  const m = start(l);
  put(l, m, s, id);
  return m;
}

export function patchOf(o: Own, goalie: string | null, locks: Locks = {}): ClubPatch {
  const lines = o.forwards.coach && o.defence.coach ? null : {
    forwards: o.forwards.coach ? [] : o.forwards.units as [string, string, string][],
    defence: o.defence.coach ? [] : o.defence.units as [string, string][],
    goalie: '',
  };
  const kinds = ['powerPlay', 'penaltyKill', 'overtime'] as const;
  const units = kinds.every((k) => o[k].coach) ? null : {
    powerPlay: o.powerPlay.coach ? [] : o.powerPlay.units, penaltyKill: o.penaltyKill.coach ? [] : o.penaltyKill.units, overtime: o.overtime.coach ? [] : o.overtime.units,
  };
  return { lines, units, goalie, locks };
}

/** The units (0-based) of a special-teams group a man is in. */
export function unitsOf(l: Lineup, group: LineGroupKey, id: string): number[] {
  const out: number[] = [];
  l.own[group].units.forEach((u, unit) => { if (u.some((_, slot) => shown(l, { group, unit, slot }) === id)) out.push(unit); });
  return out;
}

/**
 * The men a group's tray lists. Lines and pairs: skaters not in the line-up, the dressed before the scratched, natural
 * position first. A special-teams group: the dressed skaters (the men in the
 * lines and pairs) in no unit of the group; a man already in a unit is moved by a slot swap.
 */
export function trayIds(l: Lineup, v: LinesView, group: LineGroupKey): string[] {
  const isD = (p: string) => p === 'LD' || p === 'RD';
  if (!isLineGroup(group)) {
    // Dressed: the men in the lines and pairs as they play. In no unit of this group: a man already in one is moved by a slot swap.
    const dressed = new Set<string>();
    for (const g of LINE_GROUPS) l.own[g].units.forEach((u, unit) => u.forEach((_, slot) => dressed.add(shown(l, { group: g, unit, slot }))));
    return v.skaters.filter((o) => !o.recall && !o.scratched && dressed.has(o.id) && unitsOf(l, group, o.id).length === 0).map((o) => o.id);
  }
  const used = new Set<string>();
  for (const g of LINE_GROUPS) l.own[g].units.forEach((u, ui) => u.forEach((_, slot) => { const id = shown(l, { group: g, unit: ui, slot }); if (id !== '') used.add(id); }));
  const natural = (p: string) => group === 'defence' ? isD(p) : !isD(p);
  const rank = (o: LinesView['skaters'][number]) => (o.scratched ? 2 : 0) + (natural(o.position) ? 0 : 1);
  return v.skaters.filter((o) => !o.recall && !used.has(o.id)).sort((a, b) => rank(a) - rank(b)).map((o) => o.id);
}

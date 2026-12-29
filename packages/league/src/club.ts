/** Changing one club (the owner's lines, units, tactics, goalie, scratches): a new state, the old one untouched. */
import { injuryFor } from './injuries';
import { prepareReserves } from './medical-roster';
import { slotWords } from './coach';
import { TUNING } from './tuning';
import type { ClubState, LeaguePlayer, LeagueState } from './types';

export type ClubPatch = Partial<Omit<ClubState, 'id'>>;

const FS = ['LW', 'C', 'RW'] as const, DS = ['LD', 'RD'] as const;
const UNITS = [
  { key: 'powerPlay', label: 'power-play unit', size: 5, most: 2 },
  { key: 'penaltyKill', label: 'penalty-kill unit', size: 4, most: 2 },
  { key: 'overtime', label: 'overtime unit', size: 3, most: 3 },
] as const;
/** The engine's tactic choices (TeamDef['tactics']); shift lengths in seconds. */
const TACTICS = {
  forecheck: ['passive', 'balanced', 'aggressive'],
  zoneEntry: ['carry', 'dump', 'mixed'],
  offence: ['cycle', 'pointShots', 'rush'],
  defence: ['collapse', 'pressure'],
  pinch: ['often', 'sometimes', 'rarely'],
} as const;
const SHIFT = { min: 20, max: 120 };

const words = (xs: readonly string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

/**
 * The owner's choices in `patch`, checked against the club they would make. Lines, units and the goalie are checked
 * when the patch sets them, or when it sets scratches (a scratched man must not stay in a slot). A slot left '' is
 * the coach's to fill; an empty group is the coach's to build. Throws the first problem, in plain words, naming the man
 * with his position (two men on a club can share a name).
 */
function validate(club: ClubState, patch: ClubPatch, before: ClubState): void {
  const roster = new Map(club.players.map((p) => [p.id, p]));
  const out = new Set(club.scratches);
  const who = (p: LeaguePlayer) => `${p.name} (${p.position})`;
  const touches = (k: keyof ClubPatch) => k in patch || 'scratches' in patch;

  if ('scratches' in patch) for (const id of club.scratches) if (!roster.has(id)) throw new Error(`Scratches: no player ${id} on the ${club.name}`);

  /** Checks one slot; returns the man, or null for a slot left to the coach. */
  const slot = (id: unknown, where: string): LeaguePlayer | null => {
    if (id === '') return null;
    if (typeof id !== 'string') throw new Error(`${where}: a slot must name a player or be left to the coach`);
    const p = roster.get(id);
    if (p === undefined) throw new Error(`${where}: no player ${id} on the ${club.name}`);
    if (p.position === 'G') throw new Error(`${who(p)} is a goalie and cannot play ${where}`);
    if (out.has(id)) throw new Error(`${who(p)} is scratched but is in ${where}: dress him or put someone else there`);
    return p;
  };

  if (touches('lines') && club.lines !== null) {
    const { forwards, defence } = club.lines;
    if (!Array.isArray(forwards) || !Array.isArray(defence)) throw new Error('Lines: forwards and defence must be lists');
    if (forwards.length > TUNING.lines) throw new Error(`Lines: at most ${TUNING.lines} forward lines`);
    if (defence.length > TUNING.pairs) throw new Error(`Lines: at most ${TUNING.pairs} defence pairs`);
    const seen = new Map<string, string>();
    const groups = [
      { list: forwards as unknown[], name: 'forward line', slots: FS as readonly string[] },
      { list: defence as unknown[], name: 'defence pair', slots: DS as readonly string[] },
    ];
    for (const g of groups) {
      g.list.forEach((unit, i) => {
        if (!Array.isArray(unit) || unit.length !== g.slots.length) throw new Error(`${g.name} ${i + 1} must have ${g.slots.length} slots`);
        unit.forEach((id: unknown, k: number) => {
          const where = `${g.name} ${i + 1} ${g.slots[k]}`;
          const p = slot(id, where);
          if (p === null) return;
          const before = seen.get(p.id);
          if (before !== undefined) throw new Error(`${who(p)} is in two slots: ${before} and ${where}`);
          seen.set(p.id, where);
        });
      });
    }
  }

  if (touches('units') && club.units !== null && club.units !== undefined) {
    for (const u of UNITS) {
      const list = (club.units as Record<string, unknown>)[u.key];
      if (!Array.isArray(list)) throw new Error(`The ${u.label}s must be a list`);
      if (list.length > u.most) throw new Error(`At most ${u.most} ${u.label}s`);
      list.forEach((unit: unknown, i) => {
        const where = `${u.label} ${i + 1}`;
        if (!Array.isArray(unit) || unit.length !== u.size) throw new Error(`${where} must have ${u.size} slots`);
        const seen = new Set<string>();
        for (const id of unit) {
          const p = slot(id, where);
          if (p === null) continue;
          if (seen.has(p.id)) throw new Error(`${who(p)} is in two slots of ${where}`);
          seen.add(p.id);
        }
      });
    }
  }

  // Locks: every key a real slot; a lock the owner adds or changes must name a skater who can be dressed. One already
  // there stays when its man is scratched later (the coach skips it for the game and says so).
  if ('locks' in patch && club.locks != null) {
    const sizes: Record<string, { units: number; slots: number }> = {
      forwards: { units: TUNING.lines, slots: 3 }, defence: { units: TUNING.pairs, slots: 2 },
      ...Object.fromEntries(UNITS.map((u) => [u.key, { units: u.most, slots: u.size }])),
    };
    for (const [key, id] of Object.entries(club.locks)) {
      if (before.locks?.[key] === id) continue; // already there (a stale key too): never blocks a patch
      const m = /^(\w+):(\d+):(\d+)$/.exec(key), sz = m === null ? undefined : sizes[m[1]!];
      if (m === null || sz === undefined || Number(m[2]) >= sz.units || Number(m[3]) >= sz.slots) throw new Error(`Locks: ${key} is not a slot`);
      const p = roster.get(id);
      if (p === undefined) throw new Error(`Locks: no player ${id} on the ${club.name}`);
      if (p.position === 'G') throw new Error(`${who(p)} is a goalie and cannot be locked into ${slotWords(key)}`);
      if (out.has(id)) throw new Error(`${who(p)} is scratched and cannot be locked into ${slotWords(key)}: dress him first`);
    }
  }

  if (touches('goalie') && club.goalie !== null) {
    const g = roster.get(club.goalie);
    if (g === undefined) throw new Error(`Starting goalie: no player ${club.goalie} on the ${club.name}`);
    if (g.position !== 'G') throw new Error(`${who(g)} is not a goalie`);
    if (out.has(g.id)) throw new Error(`${who(g)} is scratched: dress him or let the coach pick the starter`);
  }

  if ('tactics' in patch && club.tactics !== null) {
    const t = club.tactics as unknown as Record<string, unknown>;
    for (const [k, options] of Object.entries(TACTICS)) {
      const v = t[k];
      if (v === undefined && k !== 'forecheck') continue;
      if (!(options as readonly string[]).includes(v as string)) throw new Error(`Tactics: ${k} must be ${words(options)}`);
    }
    const s = t.shiftSeconds as { forwards?: unknown; defence?: unknown } | undefined;
    for (const k of ['forwards', 'defence'] as const) {
      const v = s?.[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < SHIFT.min || v > SHIFT.max) throw new Error(`Tactics: the shift length for ${k} must be ${SHIFT.min} to ${SHIFT.max} seconds`);
    }
  }
}

/**
 * A new state with club `clubId` replaced by a copy carrying `patch` (the club object is never edited in place: states
 * share club objects). Throws when the club is unknown, the patch changes its id, the club would be left with fewer
 * than five skaters or no goalie available (not scratched), or the owner's lines, units, goalie or tactics cannot
 * stand (see `validate`): the message is in plain words, for the page to show.
 */
export function setClub(state: LeagueState, clubId: string, patch: ClubPatch): LeagueState {
  const i = state.clubs.findIndex((c) => c.id === clubId);
  if (i < 0) throw new Error(`setClub: no team ${clubId} in the league`);
  if ('id' in patch && (patch as { id?: unknown }).id !== clubId) throw new Error(`setClub: a team's id cannot change (${clubId})`);
  const club: ClubState = { ...state.clubs[i]!, ...patch, id: clubId };
  const out = new Set(club.scratches);
  if (club.lineControl !== undefined && !['coach', 'shared', 'manual'].includes(club.lineControl))
    throw new Error('Unknown lineup control');
  const avail = club.players.filter((p) => !out.has(p.id));
  const skaters = avail.filter((p) => p.position !== 'G').length;
  const goalies = avail.length - skaters;
  if (skaters < 5) throw new Error(`The ${club.name} must keep at least five skaters available (${skaters} left after scratches)`);
  if (goalies < 1) throw new Error(`The ${club.name} must keep a goalie available`);
  const before = state.clubs[i]!;
  validate(club, patch, before);
  // A standing order can wait for clearance. The GM may edit another
  // line without losing it, but cannot put a hurt man in a new spot.
  if (state.health) {
    const eligible = (id: string, held?: string) => {
      if (!id || id === held) return;
      const absence = injuryFor(state, id);
      if (absence) throw new Error(absence.name + ' is injured');
    };
    for (const id of club.scratches) if (!before.scratches.includes(id)) eligible(id);
    if ('scratches' in patch && club.players.some(p => p.position === 'G' && !injuryFor(state, p.id)) &&
        !avail.some(p => p.position === 'G' && !injuryFor(state, p.id)))
      throw new Error(`The ${club.name} must keep a healthy goalie available`);
    for (const [key, id] of Object.entries(club.locks ?? {})) eligible(id, before.locks?.[key]);
    eligible(club.goalie ?? '', before.goalie ?? '');
    eligible(club.lines?.goalie ?? '', before.lines?.goalie);
    const check = (rows?: string[][], old?: string[][]) => rows?.forEach((row, i) =>
      row.forEach((id, j) => eligible(id, old?.[i]?.[j])));
    for (const k of ['forwards', 'defence'] as const) check(club.lines?.[k], before.lines?.[k]);
    for (const k of ['powerPlay', 'penaltyKill', 'overtime'] as const) check(club.units?.[k], before.units?.[k]);
  }
  const clubs = state.clubs.slice();
  clubs[i] = club;
  const updated = { ...state, clubs };
  if (state.health && 'players' in patch) {
    updated.health = { ...state.health, reserves: { ...state.health.reserves } };
    prepareReserves(updated, club);
  }
  return updated;
}

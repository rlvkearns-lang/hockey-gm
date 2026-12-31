/** A player keeps his appearance and all ice time up to his departure.
 * Only subsequent games can be missed. */
import type { ContactPlay, SimTeam } from '@hockey/sim';
import type { PlayerDef } from '@hockey/engine';
import type { ClubState, GameSlot, Health, Injury, LeagueState } from './types';
import { factorOf } from './rules';
import { addDays, dayNumber, rng } from './util';
import { seasonDay } from './season-day';

export function newHealth(): Health {
  return { cases: [], latest: {}, reserves: {} };
}

// Cases and reserve rosters are shared until changed. A season sim copies
// this index once, never once per event.
export function copyHealth(h: Health): Health {
  return { cases: h.cases.slice(), latest: { ...h.latest }, reserves: { ...h.reserves } };
}

function file(h: Health, injury: Injury): void {
  h.latest[injury.id] = h.cases.length;
  h.cases.push(injury);
}

export function nextHealth(st: LeagueState, start: string): Health {
  const h = newHealth();
  const days = dayNumber(start) - dayNumber(st.start);
  for (const c of st.health!.cases) {
    if (c.cleared > days && !c.ending) {
      const carry = { ...c, day: c.day - days, cleared: c.cleared - days, missed: [] };
      delete carry.missedElsewhere;
      file(h, carry);
    }
  }
  return h;
}

export function injuryFor(st: LeagueState, id: string): Injury | undefined {
  const h = st.health;
  const c = h?.cases[h.latest[id]!];
  return c && c.cleared > seasonDay(st) ? c : undefined;
}

/** Whether his career is over: hurt for good, and only waiting for the summer to retire. */
export const careerOver = (st: LeagueState, id: string): boolean => injuryFor(st, id)?.ending === true;

export function medicalReport(st: LeagueState, id: string): string | undefined {
  const c = injuryFor(st, id);
  if (!c) return;
  if (c.ending) return `${c.diagnosis} · Career over`;
  const own = st.clubs.find(team => team.id === st.userClub);
  const ours = own?.players.some(p => p.id === id) || st.health?.reserves[st.userClub]?.some(p => p.id === id);
  if (!ours || seasonDay(st) <= c.day) return c.region;
  return c.diagnosis + ' · ' + addDays(st.start, c.cleared);
}

/** Only the current holder misses a player. An emergency replacement
 * who goes back to the minors isn't an extra NHL absence. */
export function recordAbsences(st: LeagueState, club: ClubState, game: string): void {
  const h = st.health!;
  for (const p of club.players) {
    const c = injuryFor(st, p.id);
    if (!c) continue;
    const updated = { ...c, missed: [...c.missed, game] };
    if (club.id !== c.team) updated.missedElsewhere = [...(c.missedElsewhere ?? []), game];
    h.cases[h.latest[p.id]!] = updated;
  }
}

// Per credited event. The same load produces fewer and shorter absences
// for a durable player. A heavy check or hard point shot adds risk.
const risk = { hit: 0.012, block: 0.0108, save: 0.0018 };
function impact(play: ContactPlay, p: PlayerDef, other: PlayerDef): number {
  const load = play.kind === 'hit' ? other.weightKg / p.weightKg * (other.attrs.speed / 80)
    : play.kind === 'block' ? (play.shot === 'slap' || play.shot === 'oneTimer' ? 1.3 : 0.95)
    : play.shot === 'rebound' ? 1.6 : 1;
  return Math.min(1.8, Math.max(0.45, load * (1 + (77 - p.attrs.durability) / 55)));
}

function findings(kind: ContactPlay['kind'], days: number, draw: number): Pick<Injury, 'region' | 'diagnosis'> {
  const long = days >= 32;
  if (kind === 'block') {
    if (draw < 0.35) return { region: 'Upper body', diagnosis: long ? 'Hand fracture' : 'Bruised hand' };
    return { region: 'Lower body', diagnosis: long ? 'Foot fracture' : draw < 0.7 ? 'Bruised foot' : 'Bruised ankle' };
  }
  if (kind === 'save') return { region: 'Lower body', diagnosis: long ? 'Knee sprain' : draw < 0.5 ? 'Groin strain' : 'Hip strain' };
  if (draw < 0.32) return { region: 'Lower body', diagnosis: long ? 'Knee sprain' : 'Hip bruise' };
  if (draw < 0.47 && days >= 8) return { region: 'Upper body', diagnosis: 'Concussion' };
  return { region: 'Upper body', diagnosis: long ? 'Separated shoulder' : draw < 0.75 ? 'Shoulder bruise' : 'Bruised ribs' };
}

/** Out for months already (the longest band), he may not come back at all: about two men a season at the normal rule, likelier for an older man. */
const endingChance = (age: number): number => (age >= 33 ? 0.075 : age >= 28 ? 0.035 : 0.012);
const ENDED: Record<Injury['kind'], Pick<Injury, 'region' | 'diagnosis'>[]> = {
  hit: [{ region: 'Upper body', diagnosis: 'Neck injury' }, { region: 'Lower body', diagnosis: 'Destroyed knee' }, { region: 'Upper body', diagnosis: 'Post-concussion syndrome' }],
  block: [{ region: 'Upper body', diagnosis: 'Eye injury' }, { region: 'Lower body', diagnosis: 'Shattered ankle' }],
  save: [{ region: 'Lower body', diagnosis: 'Damaged hip' }, { region: 'Lower body', diagnosis: 'Destroyed knee' }],
};

export function assessGame(st: LeagueState, slot: GameSlot, seed: number, home: SimTeam, away: SimTeam) {
  const roll = rng(seed ^ 0x5024f5cd), often = factorOf(st, 'injuries'), ending = factorOf(st, 'ending');
  const signed = new Map(st.clubs.flatMap((c) => (c.id === slot.home || c.id === slot.away ? c.players : [])).map((p) => [p.id, p] as const));
  const players = new Map([...home.players, ...away.players].map(p => [p.id, p]));
  const cases = new Map<string, Injury>();
  const pending = new Set<string>();
  const goalies = new Set<string>();
  function observe(play: ContactPlay) {
    const chance = roll();
    if (chance >= risk[play.kind] * 1.8 * often || cases.has(play.id)) return;
    const p = players.get(play.id), other = players.get(play.other);
    if (!p || !other) return;
    const factor = impact(play, p, other);
    if (chance >= risk[play.kind] * factor * often) return;
    const band = roll();
    const base = band < 0.44 ? 3 + 5 * roll() : band < 0.77 ? 8 + 14 * roll()
      : band < 0.94 ? 22 + 35 * roll() : 57 + 85 * roll();
    const days = Math.max(2, Math.round(base * Math.sqrt(factor)));
    // A draw of its own, so every other injury falls as it would have. A recall from the minors is not on a team's list, so he is left out of it.
    const own = band >= 0.94 ? signed.get(p.id) : undefined, last = own && ending > 0 ? rng(seed ^ 0x3c1a77e9 ^ (cases.size * 7919)) : null;
    const over = last !== null && last() < endingChance(own!.age) * ending;
    cases.set(p.id, {
      season: st.season, game: slot.id, team: slot[play.side], day: slot.day, period: play.period,
      elapsed: play.elapsed, kind: play.kind, id: p.id, name: p.name, other: play.other,
      ...findings(play.kind, days, roll()), cleared: slot.day + days, missed: [],
      ...(over ? { ending: true as const, ...ENDED[play.kind][Math.floor(last!() * ENDED[play.kind].length)]!, cleared: slot.day + 5000 } : {}),
    });
    if (play.kind === 'save') {
      if (p.position === 'G') goalies.add(p.id);
    } else if (p.position !== 'G') pending.add(p.id);
  }
  // Contacts within a stretch can arrive out of clock order. Only the
  // simulator knows whether there's another change before the game ends.
  function onExit(id: string, period: number, elapsed: number) {
    const c = cases.get(id);
    if (pending.has(id) && c && !c.exit) c.exit = { period, elapsed };
  }
  function onChange(id: string, replacement: string, period: number, elapsed: number) {
    const c = cases.get(id);
    if (!goalies.has(id) || c?.kind !== 'save' || c.exit || cases.has(replacement)) return;
    const team = c.team === slot.home ? home : away;
    if (!team.scratches?.includes(replacement) && team.players.some(p => p.id === replacement && p.position === 'G')) {
      c.exit = { period, elapsed, replacement };
    }
  }
  function finish() {
    pending.clear();
    goalies.clear();
    for (const c of cases.values()) file(st.health!, c);
    return cases.values();
  }
  return { observe, withdrawals: { pending, onExit }, relief: { pending: goalies, onChange }, finish };
}

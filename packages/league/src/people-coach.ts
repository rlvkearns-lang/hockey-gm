/**
 * What the coach does when the GM asks him about a man: a line up or down, into the lineup, or a night out. He agrees or he does not (`people.ts`); what he agreed to lasts for so many games and is read
 * here each time the lines are made, so nothing is locked and a trade, a scratch or the GM's own lines come first.
 */
import { coachUnits, pkValue, ppValue } from '@hockey/sim';
import { coachSetup } from './coach';
import type { ClubState, LeaguePlayer, LeagueState } from './types';
import type { Plan } from './people-state';

export type Swap = { group: 'forwards' | 'defence'; unit: number; slot: number; from: number | null; other: LeaguePlayer };
const DEFENCE = ['LD', 'RD'];
const groupOf = (p: { position: string }): 'forwards' | 'defence' => (DEFENCE.includes(p.position) ? 'defence' : 'forwards');

/** The GM has set this man's lines himself: they are not the coach's to change. */
export const linesAreHis = (team: ClubState, p: { position: string }): boolean => team.lineControl === 'manual' || (team.lines?.[groupOf(p)].flat().some(Boolean) ?? false);

/** The one change it takes, on the lines as they are: who would move the other way. Null when there is nothing to move. */
export function swapOf(team: ClubState, id: string, kind: Plan['kind'], own = linesAreHis(team, team.players.find((x) => x.id === id) ?? { position: 'G' })): Swap | null {
  const p = team.players.find((x) => x.id === id);
  if (p === undefined || p.position === 'G' || own || kind === 'out' || kind === 'pp' || kind === 'pk' || (kind === 'in' && team.scratches.includes(id))) return null;
  const group = groupOf(p), units: string[][] = coachSetup(team, { backToBack: false, gameSeed: 0 }).lines[group], from = units.findIndex((u) => u.includes(id));
  let unit: number, slot: number;
  if (kind === 'in') {
    if (from >= 0) return null;
    unit = units.length - 1;
    slot = Math.max(0, (group === 'defence' ? DEFENCE : ['LW', 'C', 'RW']).indexOf(p.position));
  } else {
    if (from < 0) return null;
    unit = kind === 'up' ? from - 1 : from + 1;
    slot = units[from]!.indexOf(id);
  }
  const other = team.players.find((x) => x.id === units[unit]?.[slot]);
  return other === undefined ? null : { group, unit, slot, from: from < 0 ? null : from, other };
}

export type UnitSwap = { key: 'powerPlay' | 'penaltyKill'; unit: number; slot: number; other: LeaguePlayer; units: ReturnType<typeof coachUnits> };
/** Whose place he would take on the power play or the penalty kill: the man of his kind on the second unit who does it least well. Null when he is on one, is not dressed, or the GM has set the units. */
export function unitSwapOf(team: ClubState, id: string, kind: 'pp' | 'pk'): UnitSwap | null {
  const man = team.players.find((x) => x.id === id), key = kind === 'pp' ? 'powerPlay' as const : 'penaltyKill' as const, value = kind === 'pp' ? ppValue : pkValue;
  if (man === undefined || man.position === 'G' || team.lineControl === 'manual' || (team.units?.[key]?.length ?? 0) > 0) return null;
  const setup = coachSetup(team, { backToBack: false, gameSeed: 0 }), units = coachUnits(setup), unit = units[key].length - 1;
  if (![...setup.lines.forwards, ...setup.lines.defence].flat().includes(id) || units[key].some((u) => u.includes(id))) return null;
  const men = units[key][unit]!.map((x, slot) => ({ slot, p: team.players.find((q) => q.id === x) })).filter((x): x is { slot: number; p: LeaguePlayer } => x.p !== undefined && groupOf(x.p) === groupOf(man));
  const worst = men.sort((a, b) => value(a.p) - value(b.p))[0];
  return worst === undefined ? null : { key, unit, slot: worst.slot, other: worst.p, units };
}

/** The team with what the coach agreed to done to it. */
export function plannedTeam(st: LeagueState, team: ClubState): ClubState {
  const plans = st.talk?.people?.plans;
  if (plans === undefined || plans.length === 0 || team.id !== st.userClub || st.offseason !== null) return team;
  const played = st.schedule.reduce((n, s) => n + ((s.home === team.id || s.away === team.id) && st.results[s.id] !== undefined ? 1 : 0), 0);
  let out = team;
  // Lines first, then the units, which go by who is dressed.
  const unit = (x: Plan): boolean => x.kind === 'pp' || x.kind === 'pk';
  for (const plan of [...plans.filter((x) => !unit(x)), ...plans.filter(unit)]) {
    if (plan.season !== st.season || played >= plan.at + plan.games) continue;
    const man = out.players.find((p) => p.id === plan.id);
    if (man !== undefined && (plan.kind === 'pp' || plan.kind === 'pk')) {
      const swap = unitSwapOf(out, plan.id, plan.kind);
      if (swap === null) continue;
      const set = swap.units[swap.key].map((u) => [...u]);
      set[swap.unit]![swap.slot] = plan.id;
      out = { ...out, units: { ...swap.units, [swap.key]: set } };
      continue;
    }
    if (man === undefined || linesAreHis(team, man)) continue;
    if (plan.kind === 'out') {
      const left = out.players.filter((p) => p.position !== 'G' && p.id !== plan.id && !out.scratches.includes(p.id)).length;
      if (left >= 18) out = { ...out, scratches: [...out.scratches, plan.id] };
      continue;
    }
    const swap = swapOf(out, plan.id, plan.kind, false);
    if (swap === null) continue;
    const lines = coachSetup(out, { backToBack: false, gameSeed: 0 }).lines, units: string[][] = lines[swap.group].map((u) => [...u]);
    if (swap.from !== null) units[swap.from]![units[swap.from]!.indexOf(plan.id)] = swap.other.id;
    units[swap.unit]![swap.slot] = plan.id;
    out = { ...out, lines: { ...lines, [swap.group]: units } };
  }
  return out;
}

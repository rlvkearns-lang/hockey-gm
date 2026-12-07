/**
 * The box score's penalty lines: how a call is worded (the kind in brackets for a major, a double minor and a bench
 * call), its minutes as m:ss, who sat it, and whether a penalty shot scored. A penalty with no `kind` is one from a
 * save made before majors and the like: it reads as a minor, with its minutes as `<n> min`.
 */
import type { GoalSummary, PenaltySummary } from '@hockey/sim';
import { clock } from './format';
import type { PenaltyItem } from './protocol';

const KIND_WORD: Partial<Record<NonNullable<PenaltySummary['kind']>, string>> = { major: 'major', fight: 'major', double: 'double minor', bench: 'bench' };
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const mmss = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;

/** The call as a person reads it: `Fighting (major)`, `Too many men (bench)`, `High-sticking (double minor)`, a plain minor by its name. */
function wording(p: PenaltySummary): string {
  if (p.kind === undefined) return p.call;
  if (p.kind === 'shot') return `Penalty shot (${sentence(p.call.replace(/^Penalty shot,\s*/, ''))})`;
  const word = KIND_WORD[p.kind];
  if (word === undefined) return p.call;
  const base = p.call.replace(/ \((?:major|double minor|bench)\)$/, '').replace(/^Too many men on the ice$/, 'Too many men');
  return `${base} (${word})`;
}

/** One line of the box score's penalties; `goals` are the game's, to tell a penalty shot's goal from its save. */
export function penaltyItem(p: PenaltySummary, goals: GoalSummary[], club: string, name: (id: string) => string): PenaltyItem {
  const shot = p.kind !== 'shot' ? null
    : goals.some((g) => g.penaltyShot === true && g.period === p.period && g.clock === p.clock && g.side !== p.side) ? 'scored' : 'saved';
  return {
    clock: clock(p.clock), club, player: p.player === '' ? '' : name(p.player), playerId: p.player,
    call: wording(p), minutes: p.kind === undefined ? `${p.minutes} min` : p.kind === 'shot' ? '' : mmss(p.minutes),
    servedBy: p.servedBy === undefined ? null : { id: p.servedBy, name: name(p.servedBy) },
    ejected: p.ejected === true, answered: p.answer === true, shot,
  };
}

/** A line as plain text (for tests and titles). */
export function penaltyLine(x: PenaltyItem): string {
  return [x.player, x.call, x.servedBy === null ? '' : `served by ${x.servedBy.name}`, x.ejected ? 'ejected' : '', x.answered ? 'answered the hit' : '', x.shot ?? '', x.minutes].filter(Boolean).join(' ');
}

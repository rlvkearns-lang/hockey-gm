/** The small boxes of the contract screens: how a deal ends (UFA red, RFA amber) and its clause (no-move red, no-trade amber, modified green, with the number of teams on the list). */
import type { ClauseView } from '../protocol';
import { h } from './dom';

export type EndKind = 'UFA' | 'RFA';
export type ClauseKind = 'NMC' | 'NTC' | 'M-NTC' | 'M-NMC';

const LABEL: Record<EndKind, string> = { UFA: 'Unrestricted free agent', RFA: 'Restricted free agent' };
const CLAUSE_LABEL: Record<ClauseKind, string> = { NMC: 'No-move clause', NTC: 'No-trade clause', 'M-NTC': 'Modified no-trade clause', 'M-NMC': 'Modified no-move clause' };

/** The box a deal ends in: red for an unrestricted man, amber for a restricted one; the text is the three letters. */
export function endBadge(kind: EndKind): HTMLElement {
  return h('span', { class: `bx bx-${kind === 'UFA' ? 'ufa' : 'rfa'}`, title: LABEL[kind] }, kind);
}

/** The box of a clause (none for no clause): a full no-move is red, a full no-trade amber, a modified one green. */
export function clauseBadge(clause: ClauseKind | null, list?: number, years?: number): HTMLElement | null {
  if (clause === null) return null;
  const tone = clause === 'NMC' ? 'nmc' : clause === 'NTC' ? 'ntc' : 'mod';
  const title = [list === undefined ? CLAUSE_LABEL[clause] : `No-trade list of ${list} teams`, years === undefined ? '' : years === 1 ? 'first year' : `first ${years} years`].filter((t) => t !== '').join(' · ');
  return h('span', { class: `bx bx-${tone}`, title }, [clause, list === undefined ? '' : ` ${list}`, years === undefined ? '' : ` · ${years} yr${years === 1 ? '' : 's'}`].join(''));
}
/** The same for a clause in an offer. */
export const offeredBadge = (c: ClauseView | null): HTMLElement | null => (c === null ? null : clauseBadge(c.kind, c.list, c.years));

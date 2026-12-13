/** The small boxes of the contract screens: how a deal ends (UFA red, RFA amber) and its clause (no-move red, no-trade amber, modified green). */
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
export function clauseBadge(clause: ClauseKind | null): HTMLElement | null {
  if (clause === null) return null;
  const tone = clause === 'NMC' ? 'nmc' : clause === 'NTC' ? 'ntc' : 'mod';
  return h('span', { class: `bx bx-${tone}`, title: CLAUSE_LABEL[clause] }, clause);
}

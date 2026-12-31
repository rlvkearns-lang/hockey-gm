import { monthDay } from '../format';
import { h, playerLink } from './dom';

/** The second half of a report: the day he is expected, or that he is not coming back. */
const dated = (until: string): boolean => /^\d{4}-/.test(until);
const backWords = (until: string): string => (dated(until) ? `Back ${monthDay(until)}` : until);

/** Use only the report the GM was given. A rival's region isn't a prognosis. */
export function medicalRow(id: string, name: string, medical: string, mine: boolean) {
  const [finding, date] = medical.split(' · ');
  return h('div', { class: 'medical-row' }, playerLink(id, name), h('span', null, finding),
    mine ? h('span', null, date ? (dated(date) ? 'Est. return ' + monthDay(date) : date) : 'Under evaluation') : null);
}

export function injuryHistory() {
  return h('a', { class: 'injury-history', href: '#/schedule/club/injuries' }, 'Injury log  ›');
}

/** The report with its date as people write it: "Separated shoulder · Back Jan 16". */
export const medicalText = (medical: string): string => { const [what, until] = medical.split(' · '); return until === undefined ? what! : `${what} · ${backWords(until)}`; };
/** What the game knows of an injury as one line: the finding, and when he is expected back when his own team's doctor has said. */
export function hurtTag(medical: string): HTMLElement {
  const [what, until] = medical.split(' · ');
  return h('span', { class: 'hurt', role: 'note', 'aria-label': `Injured: ${what}${until ? (dated(until) ? `, back about ${monthDay(until)}` : `, ${until}`) : ''}` }, h('i', { 'aria-hidden': 'true' }, '✚'), h('b', null, what), until ? h('span', null, backWords(until)) : null);
}

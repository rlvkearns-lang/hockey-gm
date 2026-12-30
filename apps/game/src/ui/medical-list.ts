import { monthDay } from '../format';
import { h, playerLink } from './dom';

/** Use only the report the GM was given. A rival's region isn't a prognosis. */
export function medicalRow(id: string, name: string, medical: string, mine: boolean) {
  const [finding, date] = medical.split(' · ');
  return h('div', { class: 'medical-row' }, playerLink(id, name), h('span', null, finding),
    mine ? h('span', null, date ? 'Est. return ' + monthDay(date) : 'Under evaluation') : null);
}

export function injuryHistory() {
  return h('a', { class: 'injury-history', href: '#/schedule/club/injuries' }, 'Injury log  ›');
}

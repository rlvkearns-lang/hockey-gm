import { capM } from '../format';
import { h } from './dom';

/** Use the game's available space so summer holds and offers are counted once. */
export function capMeter(upper: number, space: number): HTMLElement {
  const used = upper - space;
  const width = Math.max(0, Math.min(100, 100 * used / upper));
  const status = space < 0 ? `${capM(-space)} over` : space === 0 ? 'At limit' : `${capM(space)} free`;
  return h('div', { class: 'cap-meter' + (space < 0 ? ' over' : '') },
    h('div', { class: 'cap-caption' },
      h('span', null, `${capM(used)} / ${capM(upper)}`), h('strong', null, status)),
    h('div', { class: 'cap-track', role: 'meter', 'aria-label': 'Salary cap used',
      'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(width),
      'aria-valuetext': `${capM(used)} of ${capM(upper)}, ${status}` },
      h('span', { style: `width:${width}%` })));
}

/** The small mark a line wears while the AI writes it: three dots, no words. It stands where the words will be. */
import { h } from './dom';

export const waitMark = (): HTMLElement => h('span', { class: 'voice-wait', role: 'status', 'aria-label': 'Writing' }, h('i'), h('i'), h('i'));
export const hasMark = (el: Element): boolean => el.querySelector('.voice-wait') !== null;

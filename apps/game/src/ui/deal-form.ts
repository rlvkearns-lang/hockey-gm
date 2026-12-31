/** An offer to one of the GM's own men, made in his talk: the years, the money, a clause, each set with a big button either side. */
import type { DealView } from '../protocol';
import { capM, termsText } from '../format';
import { h } from './dom';

export type Offered = { years: number; capHit: number };
const STEP = 250_000, FINE = 25_000;

export function dealForm(d: DealView, note: string, offer: (t: Offered, clause?: 'NTC' | 'NMC') => void): HTMLElement {
  const from = d.counter ?? d.ask;
  let years = Math.min(d.maxYears, Math.max(1, from.years)), hit = from.capHit, clause: 'NTC' | 'NMC' | '' = '';
  const yearsOut = h('output', { 'aria-live': 'polite' }), money = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Cap hit in millions' });
  const warn = h('span', { class: 'df-note', role: 'status' }, note);
  const step = (label: string, sign: string, run: () => void): HTMLButtonElement => h('button', { type: 'button', class: 'df-step', 'aria-label': label, onclick: () => { run(); show(); } }, sign);
  const less = step('Fewer years', '\u2212', () => { years--; }), more = step('More years', '+', () => { years++; });
  const down = step('Less money', '\u2212', () => { hit = Math.max(0, Math.ceil(hit / STEP - 1) * STEP); }), up = step('More money', '+', () => { hit = Math.floor(hit / STEP + 1) * STEP; });
  const clauses = d.clauses.length === 0 ? null : h('div', { class: 'df-seg', role: 'group', 'aria-label': 'Clause' }, ...(['', ...d.clauses] as const).map((c) => h('button', { type: 'button', 'data-clause': c, onclick: () => { clause = c; show(); } }, c === '' ? 'No clause' : c)));
  const show = (): void => {
    years = Math.min(d.maxYears, Math.max(1, years));
    yearsOut.textContent = years === 1 ? '1 year' : `${years} years`;
    less.disabled = years <= 1; more.disabled = years >= d.maxYears;
    money.value = String(+(hit / 1e6).toFixed(3));
    room.classList.toggle('neg', hit > d.room);
    for (const b of clauses?.querySelectorAll('button') ?? []) b.setAttribute('aria-pressed', String(b.dataset.clause === clause));
  };
  const room = h('span', { class: 'df-room num' }, `Room ${capM(d.room)}`);
  // Typed money counts when he leaves the box or offers: to the nearest 25,000, as a contract is written.
  const read = (): boolean => {
    const n = Number(money.value.replace(/[$,m\s]/gi, ''));
    if (money.value.trim() === '' || !Number.isFinite(n) || n < 0) { warn.textContent = 'Enter a cap hit'; return false; }
    hit = Math.round((n * 1e6) / FINE) * FINE; warn.textContent = ''; show();
    return true;
  };
  money.addEventListener('change', read);
  const el = h('div', { class: 'df' },
    h('button', { type: 'button', class: 'df-ask', 'data-act': 'take-ask', onclick: () => { years = from.years; hit = from.capHit; show(); } }, h('span', null, 'He asks'), h('b', { class: 'num' }, termsText(from))),
    h('div', { class: 'df-row' }, less, yearsOut, more),
    h('div', { class: 'df-row' }, down, h('label', { class: 'df-money' }, h('span', { 'aria-hidden': 'true' }, '$'), money, h('span', { 'aria-hidden': 'true' }, 'M')), up),
    clauses, h('div', { class: 'df-foot' }, room, warn),
    h('button', { type: 'button', class: 'primary df-go', 'data-act': 'offer', onclick: () => { if (read()) offer({ years, capHit: hit }, clause === '' ? undefined : clause); } }, 'Make the offer'));
  show();
  return el;
}

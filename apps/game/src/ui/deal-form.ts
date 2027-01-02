/** An offer to one of the GM's own men, made in his talk: the years, the money, a clause, each set with a big button either side. */
import type { ClauseView, DealView } from '../protocol';
import { capM, termsText } from '../format';
import { offeredBadge } from './badges';
import { clauseButtons } from './clause-pick';
import { h } from './dom';

export type Offered = { years: number; capHit: number };
const STEP = 250_000, FINE = 25_000;

export function dealForm(d: DealView, note: string, offer: (t: Offered, clause?: ClauseView) => void): HTMLElement {
  const from = d.counter ?? d.ask;
  let years = Math.min(d.maxYears, Math.max(1, from.years)), hit = from.capHit;
  const clause = d.clauses.length === 0 ? null : clauseButtons(d.clauses, years);
  const yearsOut = h('output', { 'aria-live': 'polite' }), money = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Cap hit in millions' });
  const warn = h('span', { class: 'df-note', role: 'status' }, note);
  const step = (label: string, sign: string, run: () => void): HTMLButtonElement => h('button', { type: 'button', class: 'df-step', 'aria-label': label, onclick: () => { run(); show(); } }, sign);
  const less = step('Fewer years', '\u2212', () => { years--; }), more = step('More years', '+', () => { years++; });
  const down = step('Less money', '\u2212', () => { hit = Math.max(0, Math.ceil(hit / STEP - 1) * STEP); }), up = step('More money', '+', () => { hit = Math.floor(hit / STEP + 1) * STEP; });
  const show = (): void => {
    years = Math.min(d.maxYears, Math.max(1, years));
    yearsOut.textContent = years === 1 ? '1 year' : `${years} years`;
    less.disabled = years <= 1; more.disabled = years >= d.maxYears;
    money.value = String(+(hit / 1e6).toFixed(3));
    room.classList.toggle('neg', hit > d.room);
    clause?.years(years);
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
    h('button', { type: 'button', class: 'df-ask', 'data-act': 'take-ask', onclick: () => { years = from.years; hit = from.capHit; clause?.set(d.counterClause); show(); } }, h('span', null, 'He asks'), h('b', { class: 'num' }, termsText(from), d.counterClause === null ? null : ' ', offeredBadge(d.counterClause))),
    h('div', { class: 'df-row' }, less, yearsOut, more),
    h('div', { class: 'df-row' }, down, h('label', { class: 'df-money' }, h('span', { 'aria-hidden': 'true' }, '$'), money, h('span', { 'aria-hidden': 'true' }, 'M')), up),
    ...(clause?.el ?? []), h('div', { class: 'df-foot' }, room, warn),
    h('button', { type: 'button', class: 'primary df-go', 'data-act': 'offer', onclick: () => { if (read()) offer({ years, capHit: hit }, clause?.get(years)); } }, 'Make the offer'));
  show();
  return el;
}

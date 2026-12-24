/**
 * What the Contracts and Free agents pages share: running a market command (the save and the top bar follow its reply; a refusal is a short label in the
 * page), the offer form (years, cap hit in millions, a button), and the band's cells. Labels and numbers only.
 */
import type { Said, Terms } from '@hockey/league';
import { capM } from '../format';
import type { ExpiringRow, MarketReply } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';

/** Sends one market command; `then` gets the reply (its views are the page's new state); a refusal comes back as `refused` in the reply, a failure on the status line. */
export async function runMarket(app: App, ask: () => Promise<MarketReply>, then: (r: MarketReply) => void): Promise<MarketReply | null> {
  try {
    const r = await ask();
    app.setSummary(r.summary);
    void autosave(r.summary);
    then(r);
    return r;
  } catch (e) {
    app.status(`Not done: ${(e as Error).message}`);
    return null;
  }
}

/** Both ways into the same conversation use today's permissions from Contracts. */
export function resignChoices(row: Pick<ExpiringRow, 'canTalk' | 'say'>, off: boolean, send: (key: Said) => void): HTMLButtonElement[] {
  return row.say.map(s => h('button', {
    type: 'button', class: 'mini', 'data-act': 'say-' + s.key, disabled: off || !row.canTalk || !s.on,
    onclick: () => send(s.key),
  }, s.label));
}

/** The cap hit a number of millions stands for: a multiple of 25,000. */
export const hitOf = (millions: number): number => Math.round(millions * 40) * 25_000;
/** A cap hit as the form's number ("6.5", "0.775"). */
export const millionsText = (capHit: number): string => String(+(capHit / 1e6).toFixed(3));

export type OfferForm = { el: HTMLElement; terms(): Terms; /** The terms, or null (and the label "Enter a cap hit" shown) when the cap hit is empty, negative or not a number. */ check(): Terms | null; fill(t: Terms): void; years: HTMLSelectElement; hit: HTMLInputElement };

/** Years, cap hit in $M (steps of 0.025), any extra control and the buttons the page gives it; prefilled with `start`. */
export function offerForm(opts: { maxYears: number; start: Terms; buttons: (form: OfferForm) => HTMLElement[]; cls?: string; /** Controls between the cap hit and the buttons (the clause choice). */ extra?: HTMLElement[]; /** Draw the "M" after the cap hit (default true). */ unit?: boolean }): OfferForm {
  const years = h('select', { 'aria-label': 'Years' }, ...Array.from({ length: opts.maxYears }, (_, i) => h('option', { value: String(i + 1) }, i === 0 ? '1 yr' : `${i + 1} yrs`)));
  const hit = h('input', { type: 'number', 'aria-label': 'Cap hit in millions', min: '0', step: '0.025', inputmode: 'decimal' });
  const set = (t: Terms): void => { years.value = String(Math.min(opts.maxYears, Math.max(1, t.years))); hit.value = millionsText(t.capHit); };
  set(opts.start);
  const form: OfferForm = {
    el: h('div', { class: `offer ${opts.cls ?? ''}`.trim() }), years, hit, fill: set,
    terms: () => ({ years: Number(years.value), capHit: hitOf(Number(hit.value)) }),
    check: () => {
      const raw = hit.value.trim();
      const n = Number(raw);
      const ok = raw !== '' && Number.isFinite(n) && n >= 0;
      warn.hidden = ok;
      return ok ? form.terms() : null;
    },
  };
  const warn = h('span', { class: 'offer-warn', role: 'status', hidden: true }, 'Enter a cap hit');
  form.el.append(years, h('span', { class: 'offer-hit' }, h('span', { class: 'offer-unit', 'aria-hidden': 'true' }, '$'), hit, opts.unit === false ? null : h('span', { class: 'offer-unit', 'aria-hidden': 'true' }, 'M')), ...(opts.extra ?? []), ...opts.buttons(form), warn);
  return form;
}

/** One cell of the band: a small heading over a figure. */
export const cell = (k: string, v: string | (HTMLElement | string)[], cls = ''): HTMLElement =>
  h('div', { class: `clock-cell${cls ? ` ${cls}` : ''}` }, h('span', { class: 'clock-k' }, k), h('span', { class: 'clock-main num' }, ...(Array.isArray(v) ? v : [v])));

/** Held in the band (kept restricted men and rookie hits for spots short): only in the two windows. */
export const heldCell = (step: string, held: number): HTMLElement | null => (step === 'resign' || step === 'fa' ? cell('Held', capM(held, 1)) : null);

/** Space in the band: the figure, in the warning colour when it is negative. */
export const spaceCell = (space: number): HTMLElement => cell('Space', capM(space, 1), space < 0 ? 'neg' : '');

/** The labels of what keeps the team from starting the season. */
export const problemLabels = (problems: string[]): HTMLElement | null =>
  problems.length === 0 ? null : h('div', { class: 'problems', role: 'status' }, ...problems.map((p) => h('span', { class: 'problem' }, p)));

/** The page's short refusal label (the last refused command's words); `null` draws nothing. */
export const refusalLabel = (note: string | null): HTMLElement | null => (note === null ? null : h('span', { class: 'refusal', role: 'status' }, note));

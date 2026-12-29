/**
 * What the Contracts and Free agents pages share: running a market command (the save and the top bar follow its reply; a refusal is a short label in the
 * page), the offer form (years, cap hit in millions, a button), and the band's cells. Labels and numbers only.
 */
import type { Terms } from '@hockey/league';
import { capM } from '../format';
import type { MarketReply } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, isPlainClick, playerLink } from './dom';

export function marketPlayer(r: { id: string; name: string; medical?: string }): HTMLElement {
  const link = playerLink(r.id, r.name);
  if (r.medical) {
    link.title = r.medical;
    link.prepend(h('span', { class: 'tag bad', 'aria-label': 'Out · ' + r.medical }, 'Out'), ' ');
  }
  return link;
}

/** An unsent offer belongs to one market visit. Never persist it or replay a command. */
export function marketVisits<T>() {
  const pending = new WeakMap<App, { summary: App['summary']; from: App['from']; state: T }>();
  return {
    remember(app: App, root: HTMLElement, snapshot: () => T | undefined) {
      root.addEventListener('click', e => {
        if (app.busy || !isPlainClick(e) || !(e.target instanceof Element) || !e.target.closest('a.plink')) return;
        const state = snapshot();
        if (state !== undefined) pending.set(app, { summary: app.summary, from: app.from, state });
      });
    },
    // Claim before fetching fresh rows. Only the latest draw may consume a return.
    claim(app: App) {
      const saved = pending.get(app);
      const visit = saved && { ...saved };
      if (visit) pending.set(app, visit);
      return (): T | undefined => {
        if (!visit || visit !== pending.get(app)) return;
        pending.delete(app);
        if (visit.summary === app.summary && visit.from === app.from) return visit.state;
      };
    },
  };
}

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

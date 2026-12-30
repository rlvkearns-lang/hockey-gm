/**
 * Trading a pick from the Draft page: a sheet over the page with the deals that would be made for it. His own pick: what the teams would give for it. Another team's: what that team would take
 * for it. Every deal shown is one the other side says yes to, so one press makes it; "Work on it" opens it on the Trades page. The clock runs on underneath.
 */
import type { Deal } from '@hockey/league';
import type { CardView, DraftDayView, TradeReply } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';
import { carryDeal, tradeCard, userDeal } from './trade-card';
import { waitMark } from './voice-wait';

export type PickRow = DraftDayView['picks'][number];

let open: HTMLElement | null = null;
/** Closes the sheet, when one is open (the page draws again, he leaves). */
export function closePickSheet(): void { open?.remove(); open = null; }

/** The pick as the league names it: the year, the round and the team whose finish placed it. */
const named = (year: number, p: PickRow) => ({ year, round: p.round, original: p.from ?? p.club });

/** Opens the sheet for a pick not yet made; `done` runs after a deal is made. */
export async function pickSheet(app: App, year: number, p: PickRow, done: () => Promise<void> | void): Promise<void> {
  closePickSheet();
  const from = document.activeElement as HTMLElement | null;
  const close = (): void => { closePickSheet(); from?.focus?.({ preventScroll: true }); };
  const body = h('div', { class: 'pick-deals' }, waitMark());
  const title = `${p.mine ? 'Offers for pick' : 'Trade for pick'} ${p.overall}`;
  const shut = h('button', { type: 'button', class: 'mini', 'data-act': 'found-close', 'aria-label': 'Close', onclick: close }, '\u00d7');
  const box = h('div', { class: 'tr-sheet pick-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title,
    onkeydown: (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') { e.stopPropagation(); close(); } },
    onclick: (e: Event) => { if (e.target === box) close(); } },
    h('div', { class: 'tr-sheet-box panel' }, h('div', { class: 'tr-sheet-head' }, h('h2', null, title), shut), body));
  open = box;
  document.body.append(box);
  shut.focus({ preventScroll: true });

  const user = app.summary?.userClub ?? '';
  const note = h('p', { class: 'empty', role: 'status', hidden: true });
  const say = (text: string): void => { note.textContent = text; note.hidden = false; };
  let busy = false;
  const make = async (deal: Deal): Promise<void> => {
    if (busy) return;
    busy = true;
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    try {
      const r = await app.client.proposeTrade(userDeal(deal, user));
      app.setSummary(r.summary);
      void autosave(r.summary);
      if (r.yes === true) { close(); await done(); return; }
      say(r.said?.text ?? r.refused ?? 'No deal');
    } catch (e) { say((e as Error).message); }
    busy = false;
    for (const b of body.querySelectorAll('button')) b.disabled = false;
  };
  const row = (card: CardView): HTMLElement => h('li', null, tradeCard(card), h('div', { class: 'tc-foot' },
    h('button', { type: 'button', class: 'primary', 'data-act': 'make', onclick: () => { void make(card.deal); } }, 'Make the trade'),
    h('button', { type: 'button', 'data-act': 'work', onclick: () => { const team = carryDeal(card, user); closePickSheet(); app.go(`#/trades/${encodeURIComponent(team)}`); } }, 'Work on it')));
  let r: TradeReply;
  try { r = await app.client.pickDeals(named(year, p)); } catch (e) { body.replaceChildren(h('p', { class: 'empty' }, (e as Error).message)); return; }
  if (open !== box) return;
  const cards = r.packages ?? [];
  body.replaceChildren(...(cards.length === 0 ? [h('p', { class: 'empty' }, r.refused ?? 'No offers')] : [note, h('ul', null, ...cards.map(row))]));
}

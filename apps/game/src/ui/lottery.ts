/**
 * The lottery list and the buttons that run draft day, shared by the off-season page and the Draft page. The list shows the 16 places from the 16th up to
 * the 1st; a place not yet turned over is a bare number. A team that moved shows where it stood and where it is now, with the page's up and down marks.
 * Every command replies with the board as it now stands (and the top bar's summary), which the page redraws from.
 */
import type { DraftBoardView, DraftDayView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { chip, h } from './dom';

/** Runs one draft command, keeps the save and the top bar in step, and hands the reply's board to `then`; a command that fails says so on the status line. */
export async function runDraft(app: App, ask: () => Promise<{ summary: import('../protocol').Summary; board: DraftBoardView; refused?: string }>, then: (b: DraftBoardView) => void): Promise<void> {
  try {
    const r = await ask();
    app.setSummary(r.summary);
    void autosave(r.summary);
    if (r.refused !== undefined) app.status(/on the clock/.test(r.refused) ? 'Not your pick' : /not available/.test(r.refused) ? 'Already picked' : `Not done: ${r.refused}`);
    then(r.board);
  } catch (e) {
    app.status(`Not done: ${(e as Error).message}`);
  }
}

/** Where the summer stands for this draft: the lottery not all turned over, the draft not done, or ready (done, or no draft). The same reading as the summary's `summer`. */
export function summerOf(d: DraftDayView | undefined): 'lottery' | 'draft' | 'ready' {
  if (d === undefined) return 'ready';
  if (d.lottery.length < d.lotteryOf) return 'lottery';
  return d.done ? 'ready' : 'draft';
}

/** The 16 places, 16th first; a place not turned over yet shows only its number. */
export function lotteryList(v: DraftDayView): HTMLElement {
  const places = Array.from({ length: v.lotteryOf }, (_, i) => v.lotteryOf - i);
  return h('ol', { class: 'lottery' }, ...places.map((place) => {
    const l = v.lottery.find((x) => x.after === place);
    if (l === undefined) return h('li', { class: 'lot-hidden' }, h('span', { class: 'lot-place num' }, String(place)), h('span', { class: 'lot-name muted' }, '—'));
    const dir = l.after < l.before ? 'up' : l.after > l.before ? 'down' : null;
    return h('li', { class: l.mine ? 'mine' : '' },
      h('span', { class: 'lot-place num' }, String(place)),
      h('span', { class: 'lot-name' }, chip(l.club), ' ', l.name),
      dir === null ? null : h('span', { class: `lot-move num ${dir}` },
        h('span', { class: `mark ${dir}`, 'aria-hidden': 'true' }, dir === 'up' ? '▲' : '▼'), ` ${l.before} → ${l.after}`));
  }));
}

/** "Reveal" and "Reveal all" while places are hidden; nothing once all are turned over. */
export function revealButtons(app: App, v: DraftDayView, then: (b: DraftBoardView) => void): HTMLElement[] {
  if (v.lottery.length >= v.lotteryOf || v.at > 0 || v.done) return [];
  let busy = false;
  const go = (all: boolean) => async () => {
    if (busy) return;
    busy = true;
    await runDraft(app, () => app.client.lotteryReveal(all), then);
    busy = false;
  };
  return [
    h('button', { type: 'button', class: 'primary', 'data-act': 'reveal', onclick: go(false) }, 'Reveal'),
    h('button', { type: 'button', 'data-act': 'reveal-all', onclick: go(true) }, 'Reveal all'),
  ];
}

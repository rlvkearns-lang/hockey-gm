/**
 * The Draft lottery page (#/lottery) and the pieces that run draft day, shared with the Draft page. The list shows the 16 places from the 16th up to
 * the 1st; a place not yet turned over is a bare number. A team that moved shows where it stood and where it is now, with the page's up and down marks.
 * Every command replies with the board as it now stands (and the top bar's summary), which the page redraws from.
 */
import type { DraftBoardView, DraftDayView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { chip, h } from './dom';
import { canMeetClass, interviewLink } from './draft-interview';

/** The draft's last pick is made and the re-signing window is open: the page goes on to the Contracts page. */
export function goOnToContracts(app: App, summary: import('../protocol').Summary, board: DraftBoardView): void {
  if (board.day?.done === true && summary.summer === 'resign') app.go('#/contracts');
}

/** Runs one draft command, keeps the save and the top bar in step, and hands the reply's board to `then`; a command that fails says so on the status line. */
export async function runDraft(app: App, ask: () => Promise<{ summary: import('../protocol').Summary; board: DraftBoardView; refused?: string }>, then: (b: DraftBoardView) => void): Promise<void> {
  try {
    const r = await ask();
    app.setSummary(r.summary);
    void autosave(r.summary);
    if (r.refused !== undefined) app.status(/on the clock/.test(r.refused) ? 'Not your pick' : /not available/.test(r.refused) ? 'Already picked' : `Not done: ${r.refused}`);
    then(r.board);
    goOnToContracts(app, r.summary, r.board);
  } catch (e) {
    app.status(`Not done: ${(e as Error).message}`);
  }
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
      h('span', { class: 'lot-name' }, chip(l.club), ' ', l.name, l.heldBy === undefined ? null : h('span', { class: 'lot-held muted' }, ' \u00B7 held by ', chip(l.heldBy))),
      dir === null ? null : h('span', { class: `lot-move num ${dir}` },
        h('span', { class: `mark ${dir}`, 'aria-hidden': 'true' }, dir === 'up' ? '▲' : '▼'), ` ${l.before} → ${l.after}`));
  }));
}

/** "Reveal" and "Reveal all" while places are hidden; nothing once all are turned over. */
export function revealButtons(app: App, v: DraftDayView, then: (b: DraftBoardView) => void): HTMLElement[] {
  if (v.lottery.length >= v.lotteryOf || v.at > 0 || v.done) return [];
  const go = (all: boolean) => async () => {
    if (buttons.some(button => button.disabled)) return;
    for (const button of buttons) button.disabled = true;
    try {
      await runDraft(app, () => app.client.lotteryReveal(all), then);
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  };
  const buttons: HTMLButtonElement[] = [
    h('button', { type: 'button', class: 'primary', 'data-act': 'reveal', onclick: go(false) }, 'Reveal'),
    h('button', { type: 'button', 'data-act': 'reveal-all', onclick: go(true) }, 'Reveal all'),
  ];
  return buttons;
}

/**
 * The Draft lottery page: the year, the count turned over, "Reveal" and "Reveal all", the places, and once every place is turned over a primary "Draft"
 * that goes to the Draft page. After the draft has begun the page still shows the lottery's result.
 */
export async function lotteryPage(app: App, root: HTMLElement): Promise<void> {
  const paint = (b: DraftBoardView): void => {
    const d = b.day;
    const head = h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', null, 'Draft lottery'), h('span', { class: 'draft-year num' }, String(b.year))));
    if (d === undefined) { root.replaceChildren(head); return; }
    const all = d.lottery.length >= d.lotteryOf;
    const reveal = revealButtons(app, d, paint);
    root.replaceChildren(head,
      h('div', { class: 'draft-bar' },
        h('div', { class: 'clock' }, h('div', { class: 'clock-cell' }, h('span', { class: 'clock-k' }, 'Turned over'), h('span', { class: 'clock-main num', 'data-count': '' }, `${d.lottery.length} of ${d.lotteryOf}`))),
        h('div', { class: 'draft-actions' }, canMeetClass(b) ? interviewLink() : null, ...reveal,
          all ? h('button', { type: 'button', class: 'primary', 'data-act': 'to-draft', onclick: () => app.go('#/draft') }, 'Draft') : null)),
      lotteryList(d));
  };
  paint(await app.client.get({ kind: 'draftBoard' }));
}

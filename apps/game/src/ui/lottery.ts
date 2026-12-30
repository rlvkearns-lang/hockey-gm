/**
 * The Draft lottery page (#/lottery) and the pieces that run draft day, shared with the Draft page. The teams stand with their odds; one press starts the draw, which turns the places over by itself
 * from the 16th up to the 1st, slower for the last five; a place not yet turned over is a bare number. A team that moved shows where it stood and where it is now, with the page's up and down marks.
 * Every command replies with the board as it now stands (and the top bar's summary), which the page redraws from.
 */
import type { DraftBoardView, DraftDayView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { chip, h } from './dom';
import { canMeetClass } from './draft-interview';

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
    const last = v.lottery.length > 0 && v.lottery.length < v.lotteryOf && place === v.lotteryOf - v.lottery.length + 1;
    return h('li', { class: `${l.mine ? 'mine' : ''}${last || place === 1 ? ' lot-new' : ''}`.trim() },
      h('span', { class: 'lot-place num' }, String(place)),
      h('span', { class: 'lot-name' }, chip(l.club), ' ', l.name, l.heldBy === undefined ? null : h('span', { class: 'lot-held muted' }, ' \u00B7 held by ', chip(l.heldBy))),
      dir === null ? null : h('span', { class: `lot-move num ${dir}` },
        h('span', { class: `mark ${dir}`, 'aria-hidden': 'true' }, dir === 'up' ? '▲' : '▼'), ` ${l.before} → ${l.after}`));
  }));
}

/** The teams in the draw with their chance of the first pick; a team already placed shows where it picks. */
export function lotteryOdds(v: DraftDayView): HTMLElement {
  const placed = new Map(v.lottery.map((l) => [l.club, l.after]));
  return h('section', { class: 'panel lot-odds' }, h('h2', null, 'Odds'), h('ol', null, ...v.odds.map((o) => {
    const at = placed.get(o.club);
    return h('li', { class: `${o.mine ? 'mine' : ''}${at === undefined ? '' : ' placed'}`.trim(), 'data-club': o.club },
      h('span', { class: 'lot-name' }, chip(o.club), ' ', o.name, o.heldBy === undefined ? null : h('span', { class: 'lot-held muted', title: `Pick held by ${o.heldBy}` }, ' \u2192 ', chip(o.heldBy))),
      h('span', { class: 'lot-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(2, (100 * o.odds) / v.odds[0]!.odds).toFixed(0)}%` })),
      h('span', { class: 'num lot-pct' }, `${o.odds.toFixed(1)}%`));
  })));
}

/** How long a place waits before it is turned over: the last five are drawn out. */
export const drawWait = (place: number): number => (place > 5 ? 600 : place > 1 ? 1600 : 2600);

/** The button that starts the draw and "Show all" while places are hidden; nothing once all are turned over. `running`: the draw goes on by itself, so only "Show all" stands. */
export function revealButtons(app: App, v: DraftDayView, then: (b: DraftBoardView) => void, running = false): HTMLElement[] {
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
    h('button', { type: 'button', class: 'primary', 'data-act': 'reveal', hidden: running, onclick: go(false) }, v.lottery.length === 0 ? 'Start lottery' : 'Go on'),
    h('button', { type: 'button', 'data-act': 'reveal-all', onclick: go(true) }, 'Show all'),
  ];
  return buttons;
}

/**
 * The Draft lottery page: the year, the count turned over, the teams and their odds, the places, and once every place is turned over the way on: the combine, or the
 * draft when there is nobody to meet or it has begun. After that the page still shows the lottery's result.
 */
export async function lotteryPage(app: App, root: HTMLElement): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  const paint = (b: DraftBoardView): void => {
    clearTimeout(timer);
    const d = b.day;
    const head = h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', { class: 'sr-only' }, 'Draft lottery'), h('span', { class: 'draft-year num' }, String(b.year))));
    if (d === undefined) { root.replaceChildren(head); return; }
    const all = d.lottery.length >= d.lotteryOf;
    const next = (drawn: DraftBoardView): void => {
      running = drawn.day !== undefined && drawn.day.lottery.length < drawn.day.lotteryOf;
      paint(drawn);
    };
    const reveal = revealButtons(app, d, next, running);
    root.replaceChildren(head,
      h('div', { class: 'draft-bar' },
        h('div', { class: 'clock' }, h('div', { class: 'clock-cell' }, h('span', { class: 'clock-k' }, 'Drawn'), h('span', { class: 'clock-main num', 'data-count': '' }, `${d.lottery.length} of ${d.lotteryOf}`))),
        h('div', { class: 'draft-actions' }, ...reveal,
          !all ? null : canMeetClass(b) ? h('button', { type: 'button', class: 'primary', 'data-act': 'to-combine', onclick: () => app.go('#/draft/interviews') }, 'Combine')
            : h('button', { type: 'button', class: 'primary', 'data-act': 'to-draft', onclick: () => app.go('#/draft') }, 'Draft'))),
      h('div', { class: `lot-board${d.lottery.length === 0 ? ' before' : all ? ' after' : ''}` }, lotteryList(d), lotteryOdds(d)));
    // The draw goes on by itself while the page is up.
    if (running) timer = setTimeout(() => { if (root.isConnected) void runDraft(app, () => app.client.lotteryReveal(false), next); }, drawWait(d.lotteryOf - d.lottery.length));
  };
  paint(await app.client.get({ kind: 'draftBoard' }));
}

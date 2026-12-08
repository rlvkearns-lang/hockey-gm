/**
 * Draft (#/draft): this summer's class by public rank, with the staff's estimate, and draft day on top of it. The header band names the pick on the
 * clock and the GM's next one; "Sim to my pick", "Next pick" and "Auto draft" run the staff; with his team on the clock each row has a "Draft" button.
 * The Picks list is a short panel above the board that scrolls on its own (the board needs the whole width at 1280 to show every column).
 * Until the lottery is turned over the band shows only its buttons: the order is not given away. Every command redraws the page from its reply.
 */
import type { DraftBoardView, DraftDayView } from '../protocol';
import type { App } from './app';
import { chip, h, playerLink } from './dom';
import { runDraft, revealButtons, lotteryList } from './lottery';
import { newBoardState, prospectBoard, prospectHref } from './prospects';
import type { Column } from './table';
import type { ProspectRow } from '../protocol';

const state = newBoardState({ key: 'rank', desc: false });
const rd = (r: { round: number; overall: number }): string => `Round ${r.round} · Pick ${r.overall}`;

function clockBand(app: App, d: DraftDayView, act: (ask: () => ReturnType<App['client']['draftSim']>) => Promise<void>, redraw: (b: DraftBoardView) => void): HTMLElement {
  if (d.done) {
    const next = app.summary?.nextSeason ?? null;
    return h('div', { class: 'draft-bar' }, h('div', { class: 'clock' }, h('span', { class: 'clock-main' }, 'Draft complete')),
      next === null ? null : h('div', { class: 'draft-actions' }, h('button', { type: 'button', class: 'primary', 'data-start': '', onclick: () => { void app.startSeason(); } }, `Start ${next}`)));
  }
  const reveal = revealButtons(app, d, redraw);
  if (reveal.length > 0) return h('div', { class: 'draft-bar' }, h('div', { class: 'clock' }, h('span', { class: 'clock-k' }, 'Lottery'), h('span', { class: 'clock-main' }, `${d.lottery.length} of ${d.lotteryOf}`)), h('div', { class: 'draft-actions' }, ...reveal));
  const c = d.onClock;
  const mineNow = c !== null && c.mine && !d.auto;
  // With Auto on, the staff makes his picks too: the run goes to the end.
  const toEnd = d.mineNext === null || d.auto;
  const auto = h('button', { type: 'button', class: 'switch', 'aria-pressed': String(d.auto), 'data-act': 'auto', onclick: () => { void act(() => app.client.draftAuto(!d.auto)); } }, 'Auto draft');
  return h('div', { class: 'draft-bar' },
    h('div', { class: 'clock' },
      c === null ? null : h('div', { class: `clock-cell${c.mine ? ' mine' : ''}` }, h('span', { class: 'clock-k' }, 'On the clock'), h('span', { class: 'clock-main' }, chip(c.club), ' ', rd(c))),
      d.mineNext === null ? null : h('div', { class: 'clock-cell mine' }, h('span', { class: 'clock-k' }, 'Your next pick'), h('span', { class: 'clock-main' }, rd(d.mineNext)))),
    h('div', { class: 'draft-actions' },
      h('button', { type: 'button', class: 'primary', 'data-act': toEnd ? 'sim-end' : 'sim-mine', disabled: mineNow, onclick: () => { void act(() => app.client.draftSim(toEnd ? 'end' : 'mine')); } }, toEnd ? 'Sim to end' : 'Sim to my pick'),
      h('button', { type: 'button', 'data-act': 'next', disabled: mineNow, onclick: () => { void act(() => app.client.draftSim('next')); } }, 'Next pick'),
      auto));
}

/** "Your picks 12 · 44 · 76": the pick numbers the team still holds, the next one lit; nothing before the lottery is turned over. */
function picksStrip(picks: number[]): HTMLElement | null {
  if (picks.length === 0) return null;
  return h('div', { class: 'picks-strip mono-line', 'data-picks': '' }, 'Your picks ', ...picks.flatMap((n, i) => [i === 0 ? '' : ' \u00B7 ', h('span', { class: i === 0 ? 'next' : null }, String(n))]));
}

/** The picks made, newest first: round, pick, team, man; the GM's marked. */
function picksPanel(d: DraftDayView): HTMLElement | null {
  const made = d.picks.filter((p) => p.prospect !== null).reverse();
  if (made.length === 0) return null;
  return h('section', { class: 'panel picks-panel' }, h('h2', null, `Picks · ${made.length}`),
    h('ol', { class: 'picks' }, ...made.map((p) => h('li', { class: p.mine ? 'mine' : '' },
      h('span', { class: 'pk-n num' }, `R${p.round} · ${p.overall}`),
      chip(p.club),
      h('span', { class: 'pk-man' }, p.prospect!.player ? playerLink(p.prospect!.id, p.prospect!.name) : h('a', { href: prospectHref(p.prospect!.id), class: 'plink' }, p.prospect!.name)),
      h('span', { class: 'pk-pos muted' }, p.prospect!.position)))));
}

export async function draftPage(app: App, root: HTMLElement): Promise<void> {
  let busy = false;
  let painted = false;
  const paint = (v: DraftBoardView): void => {
    // A redraw after a command keeps the scroll (the page is replaced under it); the first draw is the router's to place.
    let y = 0;
    try { y = window.scrollY; } catch { /* no window */ }
    const day = v.day;
    const mineOnClock = day !== undefined && !day.done && day.onClock !== null && day.onClock.mine;
    const redraw = (b: DraftBoardView): void => paint(b);
    const act = async (ask: () => ReturnType<App['client']['draftSim']>): Promise<void> => {
      if (busy) return;
      busy = true;
      await runDraft(app, ask, redraw);
      busy = false;
    };
    const draftIt = (r: ProspectRow): void => { void act(() => app.client.draftPick(r.id)); };
    const extra: Column<ProspectRow>[] = mineOnClock ? [{
      key: 'draft', label: '', value: () => 0, sortable: false, class: 'draft-col',
      render: (r) => h('button', { type: 'button', class: 'mini primary', 'data-act': 'draft', 'aria-label': `Draft ${r.name}`, onclick: () => draftIt(r) }, 'Draft'),
    }] : [];
    const panel = day === undefined ? null : picksPanel(day);
    root.replaceChildren(...[
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', null, 'Draft'), h('span', { class: 'draft-year num' }, String(v.year))), picksStrip(v.picks)),
      day === undefined ? null : clockBand(app, day, act, redraw),
      // The places stay up from the summer's opening until the first pick is made.
      day !== undefined && day.at === 0 && !day.done ? lotteryList(day) : null,
      panel,
      prospectBoard(app, v.rows, state, { mode: 'rank', leagues: v.leagues, extra, ...(mineOnClock ? { onDraft: draftIt } : {}) })].filter((x): x is HTMLElement => x !== null));
    if (painted && y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
    painted = true;
  };
  paint(await app.client.get({ kind: 'draftBoard' }));
}

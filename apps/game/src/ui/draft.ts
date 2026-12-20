/**
 * Draft (#/draft): this summer's class by public rank, with the staff's estimate, and draft day on top of it. The header band names the pick on the
 * clock and the GM's next one; "Sim to my pick", "Next pick" and "Auto draft" run the staff; with his team on the clock each row has a "Draft" button.
 * The Picks list is a short panel above the board that scrolls on its own (the board needs the whole width at 1280 to show every column).
 * Until the lottery is turned over the band shows only its buttons: the order is not given away. Every command redraws the page from its reply.
 */
import type { DraftBoardView, DraftDayView } from '../protocol';
import type { App } from './app';
import { chip, h, playerLink } from './dom';
import { PACES, pace, setPace } from '../draft-clock';
import { bandClock, bandRival, exclusiveDraft, paceChanged, setClockRepaint, syncDraftClock } from './draft-clock';
import { autosave } from '../store';
import { runDraft } from './lottery';
import { askLines, writing } from './talk';
import { waitMark } from './voice-wait';
import { newBoardState, prospectBoard, prospectHref } from './prospects';
import type { Column } from './table';
import type { ProspectRow } from '../protocol';

const state = newBoardState({ key: 'rank', desc: false });
const rd = (r: { round: number; overall: number }): string => `Round ${r.round} · Pick ${r.overall}`;

function clockBand(app: App, d: DraftDayView, act: (ask: () => ReturnType<App['client']['draftSim']>) => Promise<void>, onPace: () => void): HTMLElement {
  if (d.done) {
    const next = app.summary?.nextSeason ?? null;
    return h('div', { class: 'draft-bar' }, h('div', { class: 'clock' }, h('span', { class: 'clock-main' }, 'Draft complete')),
      next === null ? null : h('div', { class: 'draft-actions' }, h('button', { type: 'button', class: 'primary', 'data-start': '', onclick: () => { void app.startSeason(); } }, `Start ${next}`)));
  }
  // The lottery has its own page: until it is turned over the band is a link to it (the order is not given away here).
  if (d.lottery.length < d.lotteryOf) return h('div', { class: 'draft-bar' }, h('div', { class: 'draft-actions' }, h('a', { class: 'btn primary', href: '#/lottery', 'data-act': 'to-lottery' }, 'Draft lottery')));
  const c = d.onClock;
  const mineNow = c !== null && c.mine && !d.auto;
  // His clock: the countdown beside "On the clock" and the time out button (none with auto draft on or another team on the clock).
  const timer = mineNow ? bandClock() : null;
  // Another team on the clock: its running clock (and its "Time out" mark when it calls one).
  const rival = !mineNow && c !== null && !c.mine && !d.auto ? bandRival() : null;
  // The pace: three small buttons, the chosen one marked as the Scouting / Stats pair is.
  const paces = d.auto ? null : h('div', { class: 'clock-cell pace-cell' }, h('span', { class: 'clock-k' }, 'Pace'), h('div', { class: 'pb-views pace', role: 'group', 'aria-label': 'Pace' }, ...PACES.map((x) => h('button', { type: 'button', class: 'tb', 'data-pace': x.pace, 'aria-pressed': String(pace() === x.pace), onclick: () => { setPace(x.pace); paceChanged(); onPace(); } }, x.label))));
  // With Auto on, the staff makes his picks too: the run goes to the end.
  const toEnd = d.mineNext === null || d.auto;
  const auto = h('button', { type: 'button', class: 'switch', 'aria-pressed': String(d.auto), 'data-act': 'auto', onclick: () => { void act(() => app.client.draftAuto(!d.auto)); } }, 'Auto draft');
  return h('div', { class: 'draft-bar' },
    h('div', { class: 'clock' },
      c === null ? null : h('div', { class: `clock-cell${c.mine ? ' mine' : ''}` }, h('span', { class: 'clock-k' }, 'On the clock'), h('span', { class: 'clock-main' }, chip(c.club), ' ', rd(c))),
      timer === null ? null : h('div', { class: 'clock-cell clock-timer mine' }, timer.count),
      rival === null ? null : h('div', { class: 'clock-cell clock-timer rival' }, rival.count, rival.mark, rival.isIn),
      d.mineNext === null ? null : h('div', { class: 'clock-cell mine' }, h('span', { class: 'clock-k' }, 'Your next pick'), h('span', { class: 'clock-main' }, rd(d.mineNext)))),
    h('div', { class: 'draft-actions' },
      h('button', { type: 'button', class: 'primary', 'data-act': toEnd ? 'sim-end' : 'sim-mine', disabled: mineNow, onclick: () => { void act(() => app.client.draftSim(toEnd ? 'end' : 'mine')); } }, toEnd ? 'Sim to end' : 'Sim to my pick'),
      h('button', { type: 'button', 'data-act': 'next', disabled: mineNow, onclick: () => { void act(() => app.client.draftSim('next')); } }, 'Next pick'),
      timer === null ? null : timer.timeout,
      auto, paces));
}

/**
 * What the scouts say while the GM's team is on the clock, or what they said since his last pick while another is: one line a voice, his name small, his words, the kid's name as a link that opens his panel (the Draft button there takes him).
 * Nothing is drawn when nobody speaks. The words are only ever set as text; the AI is asked for them as on the Talk page.
 */
function voicesBand(lines: Voice[], open: (id: string) => void): HTMLElement | null {
  if (lines.length === 0) return null;
  return h('div', { class: 'voices', 'data-voices': '' }, ...lines.map((x) => {
    const box = h('div', { class: 'voice', 'data-msg': x.id }, h('span', { class: 'voice-who' }, x.name), h('span', { class: 'voice-text' }));
    if (writing(x)) box.querySelector('.voice-text')!.append(waitMark()); else putWords(box.querySelector('.voice-text')!, x.text, x, open);
    return box;
  }));
}

type Voice = DraftDayView['voices'][number];
/**
 * A voice's words, with the kid's name in them as the link (his last name, or the whole name, found in the text as a whole word: "Lind" is not found inside "Lindgren"; text, link,
 * text; never markup). When his words do not hold the name, it stands under them as the link. Used for his own words and again when the AI's words land.
 */
export function putWords(el: Element, text: string, v: Pick<Voice, 'prospect'>, open: (id: string) => void): void {
  const box = el.closest('.voice')!;
  box.querySelector('.voice-man-line')?.remove();
  const link = (label: string): HTMLAnchorElement => h('a', { class: 'plink voice-man', href: prospectHref(v.prospect.id), onclick: (ev: Event) => { const e = ev as MouseEvent; if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); open(v.prospect.id); } } }, label);
  const last = v.prospect.name.split(' ').slice(1).join(' ');
  const found = [v.prospect.name, last].filter((n) => n.length > 1).map((n) => ({ n, at: wordAt(text, n) })).find((m) => m.at >= 0);
  if (found === undefined) { el.replaceChildren(text); box.append(h('span', { class: 'voice-man-line' }, link(v.prospect.name))); return; }
  el.replaceChildren(text.slice(0, found.at), link(found.n), text.slice(found.at + found.n.length));
}

/** Where a name stands in a text as a whole word (no letter right before or after it), or -1. */
function wordAt(text: string, name: string): number {
  const m = new RegExp(`(?<![\\p{L}\\p{M}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'u').exec(text);
  return m === null ? -1 : m.index;
}

/** "Your picks 12 · 44 · 76": the pick numbers the team still holds, the next one lit; nothing before the lottery is turned over. */
function picksStrip(picks: number[]): HTMLElement | null {
  if (picks.length === 0) return null;
  return h('div', { class: 'picks-strip mono-line', 'data-picks': '' }, 'Your picks ', ...picks.flatMap((n, i) => [i === 0 ? '' : ' \u00B7 ', h('span', { class: i === 0 ? 'next' : null }, String(n))]));
}

/**
 * The picks made, newest first, as a list that runs down the page in a box of its own with its own scroll (six lines tall at 1280, four at 390):
 * a small heading where a round begins, then one line a pick: its number in the draft, the team, the man (a prospect link, so the hover card works), his
 * position. The GM's own are marked. One column of lines (the box is full width above the board).
 */
export function picksPanel(d: DraftDayView): HTMLElement | null {
  const made = d.picks.filter((p) => p.prospect !== null).reverse();
  if (made.length === 0) return null;
  const rounds: { round: number; picks: typeof made }[] = [];
  for (const p of made) {
    const last = rounds.at(-1);
    if (last !== undefined && last.round === p.round) last.picks.push(p); else rounds.push({ round: p.round, picks: [p] });
  }
  return h('section', { class: 'panel picks-panel' }, h('h2', null, `Picks · ${made.length}`),
    h('div', { class: 'picks', tabindex: '0', 'aria-label': 'Picks' }, ...rounds.map((r) => h('section', { class: 'pk-round' },
      h('h3', { class: 'pk-round-h' }, `Round ${r.round}`),
      h('ol', null, ...r.picks.map((p) => h('li', { class: p.mine ? 'mine' : '' },
        h('span', { class: 'pk-n num' }, String(p.overall)),
        chip(p.club),
        p.from === undefined ? null : h('span', { class: 'pk-from muted' }, `from ${p.from}`),
        h('span', { class: 'pk-man' }, p.prospect!.player ? playerLink(p.prospect!.id, p.prospect!.name) : h('a', { href: prospectHref(p.prospect!.id), class: 'plink' }, p.prospect!.name)),
        h('span', { class: 'pk-pos muted' }, p.prospect!.position))))))));
}

/** A redraw puts the newest pick at the top; a box he had scrolled down in keeps what he was reading (the new lines push it down by their height). */
export function keepPicksScroll(old: HTMLElement | null, fresh: HTMLElement | null): void {
  if (old === null || fresh === null || old.scrollTop === 0) return;
  fresh.scrollTop = old.scrollTop + Math.max(0, fresh.scrollHeight - old.scrollHeight);
}

/** The full order, including picks still to come. The lottery is never spoiled here. */
export function draftOrderPanel(d: DraftDayView, expanded = true): HTMLDetailsElement | null {
  if (d.lottery.length < d.lotteryOf || d.picks.length === 0) return null;
  const rounds: { round: number; picks: DraftDayView['picks'] }[] = [];
  for (const p of d.picks) {
    const last = rounds.at(-1);
    if (last?.round === p.round) last.picks.push(p); else rounds.push({ round: p.round, picks: [p] });
  }
  return h('details', { class: 'panel draft-order-panel', open: expanded },
    h('summary', null, 'Draft order'),
    h('div', { class: 'draft-order', tabindex: '0', 'aria-label': 'Draft order' },
      ...rounds.map((r) => h('section', null, h('h3', { class: 'pk-round-h' }, `Round ${r.round}`),
        h('ol', null, ...r.picks.map((p) => {
          const current = d.onClock?.overall === p.overall;
          return h('li', { class: `${p.mine ? 'mine ' : ''}${current ? 'on-clock' : ''}`, 'data-overall': p.overall, 'aria-current': current ? 'step' : null },
            h('span', { class: 'num order-number' }, String(p.overall)),
            chip(p.club),
            h('span', { class: 'order-origin muted' }, p.from === undefined ? '' : `from ${p.from}`),
            h('span', { class: 'order-status' }, current ? 'On the clock' : p.prospect !== null ? 'Picked' : '—'));
        }))))));
}

export async function draftPage(app: App, root: HTMLElement): Promise<void> {
  let busy = false;
  let painted = false;
  let openPanel: (id: string) => void = () => {};
  const heard = new Set<number>();
  const paint = (v: DraftBoardView): void => {
    // A redraw asked for from another page (the clock's staff pick) paints nothing: this page is no longer in the document.
    if (painted && !root.isConnected) return;
    // A redraw after a command keeps the scroll (the page is replaced under it); the first draw is the router's to place.
    let y = 0;
    try { y = window.scrollY; } catch { /* no window */ }
    const day = v.day;
    syncDraftClock(day, Date.now(), true);
    const mineOnClock = day !== undefined && !day.done && day.onClock !== null && day.onClock.mine;
    const redraw = (b: DraftBoardView): void => paint(b);
    const act = async (ask: () => ReturnType<App['client']['draftSim']>): Promise<void> => {
      if (busy) return;
      busy = true;
      // One request at a time with the clock's own picks: his command drops the running wait of the team on the clock.
      try { await exclusiveDraft(() => runDraft(app, ask, redraw)); } finally { busy = false; }
    };
    const draftIt = (r: ProspectRow): void => { void act(() => app.client.draftPick(r.id)); };
    const extra: Column<ProspectRow>[] = mineOnClock ? [{
      key: 'draft', label: '', value: () => 0, sortable: false, class: 'draft-col',
      render: (r) => h('button', { type: 'button', class: 'mini primary', 'data-act': 'draft', 'aria-label': `Draft ${r.name}`, onclick: () => draftIt(r) }, 'Draft'),
    }] : [];
    const panel = day === undefined ? null : picksPanel(day);
    // His scouts' voices on his own pick; while another team is on the clock, what they said since his last pick.
    const said = day === undefined || day.done ? [] : mineOnClock ? day.voices : day.waiting;
    const voices = voicesBand(said, (id) => openPanel(id));
    const oldBox = root.querySelector<HTMLElement>('.picks');
    const oldOrder = root.querySelector<HTMLDetailsElement>('.draft-order-panel');
    const oldOrderScroll = oldOrder?.querySelector<HTMLElement>('.draft-order')?.scrollTop;
    const order = day === undefined ? null : draftOrderPanel(day, oldOrder?.open ?? true);
    root.replaceChildren(...[
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', null, 'Draft'), h('span', { class: 'draft-year num' }, String(v.year))), picksStrip(v.picks)),
      day === undefined ? null : clockBand(app, day, act, () => { void app.client.get({ kind: 'draftBoard' }).then((b) => paint(b)); }),
      voices,
      order,
      panel,
      prospectBoard(app, v.rows, state, { mode: 'rank', leagues: v.leagues, extra, expose: (open) => { openPanel = open; }, ...(mineOnClock ? { onDraft: draftIt } : {}) })].filter((x): x is HTMLElement => x !== null));
    keepPicksScroll(oldBox, root.querySelector<HTMLElement>('.picks'));
    const orderBox = order?.querySelector<HTMLElement>('.draft-order');
    if (orderBox && oldOrderScroll !== undefined) orderBox.scrollTop = oldOrderScroll;
    else if (orderBox && order?.open) {
      const current = orderBox.querySelector<HTMLElement>('.on-clock');
      if (current) orderBox.scrollTop = Math.max(0, current.getBoundingClientRect().top - orderBox.getBoundingClientRect().top - 30);
    }
    if (day !== undefined) {
      void askLines(app, root, said, (el, text, l) => putWords(el, text, l, (id) => openPanel(id)));
      // The band has painted these lines: they are read in Talk (once each).
      const fresh = said.map((x) => x.id).filter((id) => !heard.has(id));
      if (fresh.length > 0) {
        for (const id of fresh) heard.add(id);
        void app.client.talkHeard(fresh).then((r) => { app.setSummary(r.summary); if (app.summary !== null) void autosave(app.summary); }).catch(() => { for (const id of fresh) heard.delete(id); });
      }
    }
    if (painted && y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
    painted = true;
  };
  setClockRepaint(paint, root);
  paint(await app.client.get({ kind: 'draftBoard' }));
}

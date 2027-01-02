/**
 * Draft (#/draft): this summer's class by public rank, with the staff's estimate, and draft day on top of it. The header band names the pick on the
 * clock, who is up next and the GM's next pick; its one main button goes on to his pick; with his team on the clock each row has a "Draft" button. Beside the board
 * stand the picks made (and the trades between them), the order still to come, where any pick can be pressed to trade for it, and the man he chose. A team that calls
 * about a pick shows between the band and the board. #/draft/interviews is the combine (or, during the season, the class's interviews).
 * Until the lottery is turned over the band shows only its buttons: the order is not given away. Every command redraws the page from its reply.
 */
import type { DraftBoardView, DraftDayView } from '../protocol';
import type { App } from './app';
import { chip, clubName, h, playerLink } from './dom';
import { PACES, pace, setPace } from '../draft-clock';
import { bandClock, bandRival, exclusiveDraft, paceChanged, setClockRepaint, syncDraftClock } from './draft-clock';
import { autosave } from '../store';
import { runDraft } from './lottery';
import { canMeetClass, closeInterviews, interviewLink } from './draft-interview';
import { askLines, writing } from './talk';
import { waitMark } from './voice-wait';
import { logoMark } from './logos';
import { sendLook } from './look';
import { carryDeal, tradeCard } from './trade-card';
import { closePickSheet, pickSheet, type PickRow } from './pick-trade';
import { newBoardState, prospectBoard, prospectHref } from './prospects';
import type { Column } from './table';
import type { ProspectRow } from '../protocol';

const interviewState = newBoardState({ key: 'rank', desc: false });
const state = newBoardState({ key: 'rank', desc: false });
const rd = (r: { round: number; overall: number }): string => `Round ${r.round} · Pick ${r.overall}`;

function clockBand(app: App, d: DraftDayView, act: (ask: () => ReturnType<App['client']['draftSim']>) => Promise<void>, onPace: () => void, trade: (p: PickRow) => void): HTMLElement {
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
  const options = h('details', { class: 'draft-options', open: optionsOpen }, h('summary', null, 'Options'), h('div', { class: 'draft-options-body' }, auto, paces));
  options.addEventListener('toggle', () => { optionsOpen = options.open; });
  // The pick came to this team by a trade just now: from whom.
  const swap = c === null ? undefined : d.trades.filter((t) => t.pick === c.overall && t.sides.some((x) => x.team === c.club)).at(-1);
  const now = c === null ? undefined : d.picks[d.at];
  const next = d.picks.slice(d.at + 1, d.at + 7);
  return h('div', { class: `draft-bar stage${mineNow ? ' mine' : ''}` },
    c === null ? null : h('div', { class: 'stage-logo', 'aria-hidden': 'true' }, logoMark(c.club, 'l')),
    h('div', { class: 'clock' },
      c === null ? null : h('div', { class: `clock-cell${c.mine ? ' mine' : ''}` }, h('span', { class: 'clock-k' }, 'On the clock'), h('span', { class: 'clock-main' }, chip(c.club), ' ', rd(c)),
        h('span', { class: 'stage-team' }, clubName(c.club), swap === undefined ? null : h('span', { class: 'stage-swap' }, `Trade \u00B7 from ${swap.sides.find((x) => x.team !== c.club)!.team}`))),
      timer === null ? null : h('div', { class: 'clock-cell clock-timer mine' }, timer.count),
      rival === null ? null : h('div', { class: 'clock-cell clock-timer rival' }, rival.count, rival.mark, rival.isIn),
      d.mineNext === null || mineNow ? null : h('div', { class: 'clock-cell mine' }, h('span', { class: 'clock-k' }, 'Your next pick'), h('span', { class: 'clock-main' }, rd(d.mineNext)))),
    h('div', { class: 'draft-actions' },
      h('button', { type: 'button', class: 'primary', 'data-act': toEnd ? 'sim-end' : 'sim-mine', disabled: mineNow, hidden: mineNow, onclick: () => { void act(() => app.client.draftSim(toEnd ? 'end' : 'mine')); } }, toEnd ? 'Sim to end' : 'Sim to my pick'),
      h('button', { type: 'button', 'data-act': 'next', disabled: mineNow, hidden: mineNow, onclick: () => { void act(() => app.client.draftSim('next')); } }, 'Next pick'),
      timer === null ? null : timer.timeout,
      mineNow && d.canTrade && now !== undefined ? h('button', { type: 'button', 'data-act': 'trade-now', onclick: () => trade(now) }, 'Trade pick') : null,
      options),
    next.length === 0 ? null : h('ol', { class: 'stage-next', 'aria-label': 'Next picks' }, ...next.map((p) => h('li', { class: p.mine ? 'mine' : null, title: `${p.overall} \u00B7 ${clubName(p.club)}` }, h('span', { class: 'num' }, String(p.overall)), logoMark(p.club), h('span', { class: 'stage-code' }, p.club)))));
}
/** The options stay open over a redraw. */
let optionsOpen = false;

/** The teams that have called about a pick: who, what he says, the deal, and his answer. */
function callsBand(app: App, d: DraftDayView, again: () => Promise<void>): HTMLElement | null {
  if (d.calls.length === 0) return null;
  const user = app.summary?.userClub ?? '';
  return h('div', { class: 'pick-calls', 'aria-live': 'polite' }, ...d.calls.map((o) => {
    let sent = false;
    const reply = async (yes: boolean): Promise<void> => {
      if (sent) return;
      sent = true;
      try {
        const r = await app.client.answerOffer(o.id, yes);
        app.setSummary(r.summary);
        void autosave(r.summary);
        if (r.refused !== undefined) app.status(r.refused);
      } catch (e) { app.status(`Not done: ${(e as Error).message}`); }
      await again();
    };
    const line = o.said === null ? null : { id: o.said.id, ai: o.said.ask };
    const card = tradeCard(o.card, { accept: () => { void reply(true); }, decline: () => { void reply(false); }, work: () => app.go(`#/trades/${encodeURIComponent(carryDeal(o.card, user))}`), look: (id) => { void sendLook(app, id).then(again); } });
    return h('section', { class: 'pick-call panel', 'data-offer-id': o.id }, h('div', { class: 'pick-call-who' }, logoMark(o.from, 'm'), h('b', null, o.gm), h('span', { class: 'muted' }, o.fromName)),
      o.said === null ? null : h('p', { class: 'pick-call-said', 'data-msg': o.said.id }, h('span', null, writing(line!) ? waitMark() : o.said.text)), card);
  }));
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
  // A trade stands under the pick it was made for (the list runs newest first).
  const tradesAt = (n: number): HTMLElement[] => (d.trades ?? []).filter((t) => t.pick === n).reverse().map((t) => h('li', { class: 'pk-trade', 'data-trade': t.id },
    h('span', { class: 'pk-swap' }, 'Trade'), h('div', null, ...t.sides.map((x) => h('p', null, chip(x.team), ' ', x.receives)))));
  return h('section', { class: 'panel picks-panel' }, h('h2', null, `Picks · ${made.length}`),
    h('div', { class: 'picks', tabindex: '0', 'aria-label': 'Picks' }, ...rounds.map((r) => h('section', { class: 'pk-round' },
      h('h3', { class: 'pk-round-h' }, `Round ${r.round}`),
      h('ol', null, ...r.picks.flatMap((p) => [h('li', { class: p.mine ? 'mine' : '' },
        h('span', { class: 'pk-n num' }, String(p.overall)),
        chip(p.club),
        p.from === undefined ? null : h('span', { class: 'pk-from muted' }, `from ${p.from}`),
        h('span', { class: 'pk-man' }, p.prospect!.player ? playerLink(p.prospect!.id, p.prospect!.name) : h('a', { href: prospectHref(p.prospect!.id), class: 'plink' }, p.prospect!.name)),
        h('span', { class: 'pk-pos muted' }, p.prospect!.position)), ...tradesAt(p.overall)]))))));
}

/** The picks still to be made, in order, a heading where a round begins. Each can be pressed to trade: his own for what the teams offer, another team's for what it would take. */
export function orderPanel(d: DraftDayView, trade: (p: PickRow) => void): HTMLElement | null {
  const left = d.picks.slice(d.at);
  if (left.length === 0 || d.done) return null;
  const rounds = [...new Set(left.map((p) => p.round))];
  const inside = (p: PickRow) => [h('span', { class: 'pk-n num' }, String(p.overall)), chip(p.club), h('span', { class: 'pk-man muted' }, p.from === undefined ? '' : `from ${p.from}`), d.canTrade ? h('span', { class: 'pk-go', 'aria-hidden': 'true' }, '\u21C4') : null];
  return h('section', { class: 'panel order-panel' },
    h('div', { class: 'order', tabindex: '0', 'aria-label': 'Order' }, ...rounds.map((r) => h('section', { class: 'pk-round' }, h('h3', { class: 'pk-round-h' }, `Round ${r}`),
      h('ol', null, ...left.filter((p) => p.round === r).map((p) => h('li', { class: p.mine ? 'mine' : null }, d.canTrade
        ? h('button', { type: 'button', 'data-act': 'trade-pick', 'data-overall': p.overall, 'aria-label': `${p.mine ? 'Offers for' : 'Trade for'} pick ${p.overall}, ${clubName(p.club)}`, onclick: () => trade(p) }, ...inside(p))
        : h('div', { class: 'pk-row' }, ...inside(p)))))))));
}


/** A redraw puts the newest pick at the top; a box he had scrolled down in keeps what he was reading (the new lines push it down by their height). */
export function keepPicksScroll(old: HTMLElement | null, fresh: HTMLElement | null): void {
  if (old === null || fresh === null || old.scrollTop === 0) return;
  fresh.scrollTop = old.scrollTop + Math.max(0, fresh.scrollHeight - old.scrollHeight);
}

export async function draftPage(app: App, root: HTMLElement, args: string[] = []): Promise<void> {
  const board = await app.client.get({ kind: 'draftBoard' });
  if (args[0] === 'interviews' && canMeetClass(board)) {
    // This visit must neither start the first clock nor mark draft-table comments heard.
    const candidates = board.rows.filter(r => !r.real && r.club === null);
    const day = board.day;
    const next: [string, string] = !day ? ['#/draft', 'Draft board'] : day.lottery.length < day.lotteryOf
      ? ['#/lottery', 'Draft lottery'] : ['#/draft', 'Start draft'];
    const combine = next[1] === 'Start draft';
    // Leaving the combine opens the draft: the interviews are over.
    const go = (ev: Event): void => {
      if (!combine) return;
      ev.preventDefault();
      void app.client.startDraft().then((sum) => { if (sum) app.setSummary(sum); if (app.summary !== null) void autosave(app.summary); app.go('#/draft'); }).catch((e: Error) => app.status(`Not done: ${e.message}`));
    };
    // The order is out once the lottery has been drawn: the picks as they stand, his own marked, each open to a trade.
    const again = async (): Promise<void> => { if (root.isConnected) await draftPage(app, root, args); };
    const order = day === undefined ? null : orderPanel(day, (p) => { void pickSheet(app, board.year, p, again); });
    root.replaceChildren(
      h('div', { class: 'page-head pre-draft-head' },
        h('div', { class: 'head-title' }, h('h1', { 'data-title': '' }, combine ? 'Combine' : 'Draft interviews'), h('span', { class: 'draft-year num' }, String(board.year)), picksStrip(board.picks)),
        h('a', { class: 'btn primary pre-draft-link', href: next[0], onclick: go }, next[1])),
      prospectBoard(app, candidates, interviewState, { mode: 'rank', startInterview: true,
        leagues: [...new Set(candidates.map(r => r.league))].sort(), ...(order === null ? {} : { beside: [{ key: 'order', label: 'Draft order', el: order }] }) }));
    return;
  }
  if (args[0] === 'interviews') app.replaceAddress?.('#/draft', root);
  if (board.day?.at === 0 && board.day.onClock && !board.day.interviewsClosed && app.client.startDraft) {
    const opened = await app.client.startDraft();
    if (opened) app.setSummary(opened);
    if (app.summary !== null) void autosave(app.summary);
  }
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
    if (day && (day.onClock || day.at > 0 || day.done)) closeInterviews(v.year);
    syncDraftClock(day, Date.now(), true);
    const mineOnClock = day !== undefined && !day.done && day.onClock !== null && day.onClock.mine;
    // He left while his command was on its way: nothing to paint, but the next team's clock still starts.
    const redraw = (b: DraftBoardView): void => { if (painted && !root.isConnected) syncDraftClock(b.day); else paint(b); };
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
    const again = async (): Promise<void> => { paint(await app.client.get({ kind: 'draftBoard' })); };
    const trade = (p: PickRow): void => { void pickSheet(app, v.year, p, again); };
    const panel = day === undefined ? null : picksPanel(day);
    const order = day === undefined ? null : orderPanel(day, trade);
    const calls = day === undefined ? null : callsBand(app, day, again);
    // His scouts' voices on his own pick; while another team is on the clock, what they said since his last pick.
    const said = day === undefined || day.done ? [] : mineOnClock ? day.voices : day.waiting;
    const voices = voicesBand(said, (id) => openPanel(id));
    const oldBox = root.querySelector<HTMLElement>('.picks'), oldOrder = root.querySelector<HTMLElement>('.order')?.scrollTop ?? 0;
    root.replaceChildren(...[
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', { class: 'sr-only' }, 'Draft'), h('span', { class: 'draft-year num' }, String(v.year))), day === undefined && canMeetClass(v) ? interviewLink() : null, picksStrip(v.picks)),
      day === undefined ? null : clockBand(app, day, act, () => { void app.client.get({ kind: 'draftBoard' }).then((b) => paint(b)); }, trade),
      calls,
      voices,
      prospectBoard(app, v.rows, state, { mode: 'rank', leagues: v.leagues, extra,
        beside: [...(panel === null ? [] : [{ key: 'picks', label: 'Picks', el: panel }]), ...(order === null ? [] : [{ key: 'order', label: 'Order', el: order }])], expose: (open) => { openPanel = open; }, ...(mineOnClock ? { onDraft: draftIt } : {}) })].filter((x): x is HTMLElement => x !== null));
    keepPicksScroll(oldBox, root.querySelector<HTMLElement>('.picks'));
    const newOrder = root.querySelector<HTMLElement>('.order');
    if (newOrder !== null && oldOrder > 0) newOrder.scrollTop = oldOrder;
    if (day !== undefined) {
      void askLines(app, root, day.calls.flatMap((o) => (o.said === null ? [] : [{ id: o.said.id, text: o.said.text, ai: o.said.ask }])));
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
  closePickSheet();
  paint(board);
}

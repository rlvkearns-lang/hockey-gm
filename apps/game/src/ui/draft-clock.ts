/**
 * Every team is on the clock (the pace, "Live" / "Quick" / "At the click", is a page setting): a computer team's clock runs like his own, counting down from 3:00 in the
 * band and in the bar (" · COL 2:41"), and the pick is made by itself when the team's wait (`DraftDayView.wait`, at this pace) is up, by the one-pick request
 * (`draftSim 'next'`). A team's time out shows a mark beside its clock and adds 5:00 to what the clock shows. The wait is the page's memory only: a reload starts it again.
 *
 * The draft clock on the page: the countdown in the Draft page's band with its "Time out" button, and the running clock in the top bar's "Draft" step link, so
 * it is seen on every page. One ticker (started once by the page) counts the seconds; at 0:00 it asks the worker for the staff's pick for his team and the draft carries
 * on as after any pick of his. Digits and labels only. The clock itself (settings, memory, `localStorage`) is in `../draft-clock`.
 */
import { clockText, currentClock, DRAFT_CLOCK, pace, secondsLeft, startClock, takeTimeout, waitSeconds } from '../draft-clock';
import type { DraftBoardView, DraftDayView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { chip, clubName, h } from './dom';
import { logoMark } from './logos';
import { goOnToContracts } from './lottery';

/** Whose pick has the clock now: null when the user's team is not on the clock, auto draft is on or the draft is over. */
let active: { year: number; overall: number } | null = null;
let firing = false;
let repaint: ((b: DraftBoardView) => void) | null = null;
/** The Draft page's root as last drawn: the page is showing while it is in the document. */
let draftRoot: HTMLElement | null = null;
/**
 * The computer team on the clock: its wait started at `start` (real ms) and ends at `start + seconds`; null when none runs (his pick, auto draft, "At the click", the draft not begun).
 * `shown`: when it was put on screen; the clock is shown from the later of the two (a catch-up after a slept tab shows each team's clock from when it came up, not 0:00).
 */
type Rival = { year: number; overall: number; club: string; start: number; seconds: number; timeout: boolean; shown: number };
let rival: Rival | null = null;
/** Where the next team's wait starts after a pick made on the timer: when the last one was due, so a tab that slept makes the picks that fell due one a tick. */
let carry: number | null = null;
let lastDay: DraftDayView | null = null;
/** New games and loads sent and not yet settled: nothing runs by the clock meanwhile. `epoch` changes with each, so a reply to an older game is never applied. */
let loading = 0;
let epoch = 0;
/** A pick by the clock that failed or was refused: its wait is not started again by itself (his "Next pick" works, the next pick's wait starts as usual). */
let failed: { year: number; overall: number } | null = null;
/** Picks by the clock since the last one that was saved: every `SAVE_EVERY`th is saved, and the one that brings his team on the clock or ends the draft. */
let unsaved = 0;
const SAVE_EVERY = 8;
/** A team that has called him about the pick waits at least this long for his answer. */
const CALL_SECONDS = 60;

/** A new game or a load is sent: the wait is dropped and the clock's requests are held until it settles. */
export function holdForGame(): void { loading++; epoch++; dropRivalWait(); failed = null; unsaved = 0; showClock(); }
export function releaseGame(): void { loading = Math.max(0, loading - 1); }

/** The Draft page gives the ticker its redraw (a staff pick redraws the page from the reply). */
export function setClockRepaint(fn: ((b: DraftBoardView) => void) | null, root: HTMLElement | null = null): void { repaint = fn; draftRoot = root; }
/** The Draft page is the page showing. */
const onDraftPageNow = (): boolean => draftRoot !== null && draftRoot.isConnected;

/**
 * Draft day as the page last saw it: starts the clock when his team has just come on the clock, stops it when it has not.
 * Before any pick is made (he holds the first pick) the clock waits for the Draft page (`onDraftPage`): the lottery page does not cost him time.
 */
export function syncDraftClock(day: DraftDayView | null | undefined, now = Date.now(), onDraftPage = false): void {
  lastDay = day ?? null;
  const c = day?.onClock ?? null;
  const running = (): boolean => { const k = currentClock(); return k !== null && day !== null && day !== undefined && c !== null && k.year === day.year && k.overall === c.overall; };
  if (day === null || day === undefined || day.done || day.auto || c === null || !c.mine) active = null;
  else if (day.at === 0 && !onDraftPage && !running()) active = null;
  else { startClock(day.year, c.overall, now); active = { year: day.year, overall: c.overall }; }
  // A computer team's wait: the same rule for the first pick of the draft (it waits for the Draft page), then it runs on every page.
  const w = day === null || day === undefined || c === null || c.mine || day.done || day.auto || day.wait === null || day.wait === undefined ? null : day.wait;
  const have = day !== null && day !== undefined && c !== null && rival !== null && rival.year === day.year && rival.overall === c.overall;
  const stopped = failed !== null && day !== null && day !== undefined && c !== null && failed.year === day.year && failed.overall === c.overall;
  if (w === null || stopped || waitSeconds(w, pace()) === null || (day!.at === 0 && !onDraftPage && !have)) { rival = null; carry = null; }
  else if (!have) {
    rival = { year: day!.year, overall: c!.overall, club: c!.club, start: Math.min(now, carry ?? now), seconds: Math.max(waitSeconds(w, pace())!, day!.calls?.length ? CALL_SECONDS : 0), timeout: w.timeout, shown: now };
    carry = null;
  }
  showClock(now);
}

/** A new game, a loaded save, a command of his own: no computer team's wait runs any more. */
export function dropRivalWait(): void { rival = null; carry = null; }

/** The pace was changed: the running wait follows it, measured from when it began, and the shown clock goes on where it was ("At the click" stops it; from there a wait starts now). */
export function paceChanged(now = Date.now()): void {
  const w = lastDay?.wait ?? null;
  const seconds = w === null ? null : waitSeconds(w, pace());
  if (rival !== null && seconds !== null) { rival = { ...rival, seconds }; showClock(now); return; }
  rival = null; carry = null; syncDraftClock(lastDay, now, true);
}

/**
 * Runs one command of his on the draft (a pick, "Next pick", "Sim to my pick", Auto) so that no pick by the clock is in flight with it and none comes late: the team's wait is dropped
 * at once, and a command pressed while a pick by the clock is being made does nothing.
 */
export async function exclusiveDraft(run: () => Promise<void>): Promise<void> {
  if (firing || loading > 0) return;
  firing = true;
  dropRivalWait();
  try { await run(); } finally { firing = false; }
}

/** The computer team on the clock: its wait as the band and the bar show it; null when none runs. */
export function rivalNow(now = Date.now()): { club: string; seconds: number; timedOut: boolean; planned: boolean; due: boolean } | null {
  const r = rival;
  if (r === null) return null;
  const from = Math.max(r.start, r.shown);
  const timedOut = r.timeout && now - from >= (r.seconds * 1000) / 3;
  return { club: r.club, seconds: Math.max(0, Math.ceil((from + (DRAFT_CLOCK.pickSeconds + (timedOut ? DRAFT_CLOCK.timeoutSeconds : 0)) * 1000 - now) / 1000)), timedOut, planned: r.timeout, due: r.start + r.seconds * 1000 - now <= (pace() === 'quick' ? 500 : 2000) };
}

/** The seconds left on the running clock, or null when none runs. */
export function runningSeconds(now = Date.now()): number | null {
  const c = currentClock();
  return active === null || c === null || c.year !== active.year || c.overall !== active.overall ? null : secondsLeft(c, now);
}

/** The live draft as the bar and the side menu show it: the team on the clock and its seconds; null when nothing runs (one rule for both). */
function liveClock(now = Date.now()): { club: string; seconds: number; mine: boolean; timedOut: boolean } | null {
  const s = runningSeconds(now);
  if (s !== null) return { club: lastDay?.onClock?.club ?? '', seconds: s, mine: true, timedOut: false };
  const r = rivalNow(now);
  return r === null ? null : { club: r.club, seconds: r.seconds, mine: false, timedOut: r.timedOut };
}

/** The step link's tail: " \u00B7 2:41" while his clock runs, " \u00B7 COL 2:41" while another team's does, else nothing. */
export const barClockText = (now = Date.now()): string => {
  const l = liveClock(now);
  return l === null ? '' : l.mine ? ` \u00B7 ${clockText(l.seconds)}` : ` \u00B7 ${l.club} ${clockText(l.seconds)}`;
};
/** The top bar's span for the clock (empty when none runs). */
export const barClock = (): HTMLElement => h('span', { class: 'bar-clock', 'data-clock': 'bar' }, barClockText());

/** "Time out · 3" */
export const timeoutText = (): string => `Time out · ${currentClock()?.left ?? DRAFT_CLOCK.timeouts}`;

/** The band's countdown and time out button; null when his team is not on the clock (or auto is on). */
export function bandClock(): { count: HTMLElement; timeout: HTMLButtonElement } | null {
  const s = runningSeconds();
  if (s === null) return null;
  const count = h('span', { class: `clock-count num${s < 30 ? ' low' : ''}`, 'data-clock': 'band', role: 'timer' }, clockText(s));
  const timeout = h('button', { type: 'button', class: 'timeout', 'data-act': 'timeout', 'data-clock': 'timeouts', disabled: (currentClock()?.left ?? 0) <= 0, onclick: () => { takeTimeout(); showClock(); } }, timeoutText());
  return { count, timeout };
}

/** The running clock of the computer team on the clock, and its "Time out" mark (hidden until the team calls it); null when no team's wait runs. */
export function bandRival(): { count: HTMLElement; mark: HTMLElement | null; isIn: HTMLElement } | null {
  const r = rivalNow();
  if (r === null) return null;
  return {
    count: h('span', { class: 'rival-count num', 'data-clock': 'rival', role: 'timer' }, clockText(r.seconds)),
    mark: r.planned ? h('span', { class: 'rival-mark rival-timeout', 'data-clock': 'rival-mark', hidden: !r.timedOut }, 'Time out') : null,
    isIn: h('span', { class: 'rival-mark rival-in', 'data-clock': 'rival-in', hidden: !r.due }, 'Pick is in'),
  };
}

/** The Draft link of the side menu (the rail and the Menu page): marked so the clock can be put in it and taken out. */
export const draftLinkAttrs = { 'data-draft-link': '' };

/** Puts the team on the clock and its time at the right of a Draft link, or takes them away; the team's mark is replaced only when the team changes. */
export function railSync(link: HTMLElement, now = Date.now()): void {
  const l = liveClock(now);
  let el = link.querySelector<HTMLElement>(':scope > .rail-clock');
  if (l === null) { el?.remove(); return; }
  if (el === null) {
    el = h('span', { class: 'rail-clock', 'data-clock': 'rail' }, h('span', { class: 'rc-team', role: 'img' }), h('span', { class: 'rc-time num' }));
    link.append(el);
  }
  el.classList.toggle('mine', l.mine);
  const team = el.querySelector<HTMLElement>('.rc-team')!;
  if (team.dataset.club !== l.club) {
    team.dataset.club = l.club;
    team.setAttribute('aria-label', clubName(l.club));
    team.replaceChildren(logoMark(l.club, 's') ?? chip(l.club));
  }
  el.querySelector<HTMLElement>('.rc-time')!.textContent = clockText(l.seconds);
  const out = el.querySelector<HTMLElement>('.rc-out');
  if (l.timedOut && out === null) el.append(h('span', { class: 'rc-out', 'aria-label': 'Time out', title: 'Time out' }, 'TO'));
  else if (!l.timedOut) out?.remove();
}

/** The band under the top bar: his team is on the clock (auto draft off) and the Draft page is not the page showing. Drawn once, kept across pages. */
let callEl: HTMLElement | null = null;
function callSync(s: number | null): void {
  const c = lastDay?.onClock ?? null;
  const want = s !== null && loading === 0 && c !== null && !onDraftPageNow();
  if (!want) { callEl?.remove(); callEl = null; return; }
  if (callEl === null || !callEl.isConnected) {
    callEl?.remove();
    callEl = h('div', { class: 'clock-call', role: 'alert' },
      h('span', { class: 'cc-k' }, 'ON THE CLOCK'), h('span', { class: 'cc-pick' }), h('span', { class: 'num cc-time', 'data-clock': 'call', 'aria-live': 'off' }),
      h('a', { class: 'btn', href: '#/draft' }, 'Draft'));
    (document.querySelector('header.topbar') ?? document.body).append(callEl);
  }
  callEl.querySelector('.cc-pick')!.textContent = `R${c.round} \u00B7 ${c.overall}`;
  callEl.querySelector('.cc-time')!.textContent = clockText(s);
}

/** Writes the clock into every place that shows it. */
export function showClock(now = Date.now()): void {
  const s = runningSeconds(now);
  for (const link of document.querySelectorAll<HTMLElement>('[data-draft-link]')) railSync(link, now);
  callSync(s);
  for (const el of document.querySelectorAll<HTMLElement>('[data-clock]')) {
    const kind = el.dataset.clock;
    if (kind === 'bar') el.textContent = barClockText(now);
    else if (kind === 'call') el.textContent = s === null ? '' : clockText(s);
    else if (kind === 'band') { el.textContent = s === null ? '' : clockText(s); el.classList.toggle('low', s !== null && s < 30); }
    else if (kind === 'rival') { const r = rivalNow(now); el.textContent = r === null ? '' : clockText(r.seconds); }
    else if (kind === 'rival-in') el.hidden = !(rivalNow(now)?.due ?? false);
    else if (kind === 'rival-mark') el.hidden = !(rivalNow(now)?.timedOut ?? false);
    else if (kind === 'timeouts') { el.textContent = timeoutText(); (el as HTMLButtonElement).disabled = (currentClock()?.left ?? 0) <= 0; }
  }
}

/** The ticker: once a second it shows the clock; at 0:00 the staff make his pick, and when a computer team's wait is up it makes its own (one request a tick). Returns its stop. */
export function startDraftClock(app: App): () => void {
  const tick = (): void => {
    if (loading > 0) return;
    const s = runningSeconds();
    if (s !== null) {
      showClock();
      if (s <= 0) void staffPick(app);
      return;
    }
    if (rival === null) return;
    showClock();
    if (Date.now() >= rival.start + rival.seconds * 1000) void rivalPick(app);
  };
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}

/** The team on the clock has used its wait: the one-pick request (the same one "Next pick" sends), and the next team's wait starts where this one was due. */
async function rivalPick(app: App): Promise<void> {
  const r = rival;
  if (firing || loading > 0 || r === null) return;
  // Still the pick this wait was started for.
  if (lastDay === null || lastDay.year !== r.year || lastDay.onClock?.overall !== r.overall || lastDay.auto) { rival = null; return; }
  firing = true;
  const due = r.start + r.seconds * 1000;
  const mine = epoch;
  try {
    const reply = await app.client.draftSim('next');
    if (mine !== epoch) return;                    // a new game or a load came while it was asked: that reply is of the old game
    app.setSummary(reply.summary);
    if (reply.refused !== undefined) { failed = { year: r.year, overall: r.overall }; rival = null; carry = null; app.status(`Not done: ${reply.refused}`); }
    else {
      carry = due;
      // A team called him before the pick was made: the wait starts again, with time to answer.
      if (reply.board.day?.onClock?.overall === r.overall) { rival = null; carry = null; }
      // Saved when it brings his team on the clock or ends the draft, else every few picks: a reload replays the same draft from the seed either way.
      const day = reply.board.day;
      if (day === undefined || day.done || day.onClock?.mine === true || ++unsaved >= SAVE_EVERY) { unsaved = 0; void autosave(reply.summary); }
    }
    syncDraftClock(reply.board.day, Date.now());
    repaint?.(reply.board);
    // On to Contracts only from the Draft page: on any other page he stays where he is (the bar shows the next step).
    if (onDraftPageNow()) goOnToContracts(app, reply.summary, reply.board);
  } catch (e) {
    if (mine === epoch) { failed = { year: r.year, overall: r.overall }; rival = null; carry = null; app.status(`Not done: ${(e as Error).message}`); }
  } finally { firing = false; }
}

async function staffPick(app: App): Promise<void> {
  if (firing || loading > 0) return;
  firing = true;
  const mine = epoch;
  try {
    const r = await app.client.draftStaffPick();
    if (mine !== epoch) return;
    app.setSummary(r.summary);
    void autosave(r.summary);
    if (r.refused !== undefined) active = null;
    else if (r.staffPick !== undefined) app.status(`Staff pick · ${r.staffPick}`);
    syncDraftClock(r.board.day);
    repaint?.(r.board);
    // As for a pick by the clock: on to Contracts only from the Draft page.
    if (onDraftPageNow()) goOnToContracts(app, r.summary, r.board);
  } catch (e) {
    active = null;
    app.status(`Not done: ${(e as Error).message}`);
  } finally { firing = false; }
}

/** Reads draft day from the worker and starts or stops the clock (the page calls it after every summary: a load, a pick, a sim). */
export async function syncFromWorker(app: App): Promise<void> {
  if (app.summary === null || app.summary.summer !== 'draft') { syncDraftClock(null); return; }
  try { syncDraftClock(await app.client.get({ kind: 'draftDay' })); } catch { syncDraftClock(null); }
}

/** Forget what the page holds of the running clock (a test starts afresh). */
export function resetDraftClockUi(): void { callEl?.remove(); callEl = null; active = null; firing = false; repaint = null; draftRoot = null; rival = null; carry = null; lastDay = null; loading = 0; failed = null; unsaved = 0; }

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
import { h } from './dom';
import { goOnToContracts } from './lottery';

/** Whose pick has the clock now: null when the user's team is not on the clock, auto draft is on or the draft is over. */
let active: { year: number; overall: number } | null = null;
let firing = false;
let repaint: ((b: DraftBoardView) => void) | null = null;
/** The computer team on the clock: its wait started at `start` (real ms) and ends at `start + seconds`; null when none runs (his pick, auto draft, "At the click", the draft not begun). */
type Rival = { year: number; overall: number; club: string; start: number; seconds: number; timeout: boolean };
let rival: Rival | null = null;
/** Where the next team's wait starts after a pick made on the timer: when the last one was due, so a tab that slept makes the picks that fell due one a tick. */
let carry: number | null = null;
let lastDay: DraftDayView | null = null;

/** The Draft page gives the ticker its redraw (a staff pick redraws the page from the reply). */
export function setClockRepaint(fn: ((b: DraftBoardView) => void) | null): void { repaint = fn; }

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
  if (w === null || waitSeconds(w, pace()) === null || (day!.at === 0 && !onDraftPage && !have)) { rival = null; carry = null; }
  else if (!have) {
    rival = { year: day!.year, overall: c!.overall, club: c!.club, start: Math.min(now, carry ?? now), seconds: waitSeconds(w, pace())!, timeout: w.timeout };
    carry = null;
  }
  showClock(now);
}

/** A new game, a loaded save, a command of his own: no computer team's wait runs any more. */
export function dropRivalWait(): void { rival = null; carry = null; }

/** The pace was changed: the running wait follows it (a new pace measures from now). */
export function paceChanged(now = Date.now()): void { rival = null; carry = null; syncDraftClock(lastDay, now, true); }

/**
 * Runs one command of his on the draft (a pick, "Next pick", "Sim to my pick", Auto) so that no pick by the clock is in flight with it and none comes late: the team's wait is dropped
 * at once, and a command pressed while a pick by the clock is being made does nothing.
 */
export async function exclusiveDraft(run: () => Promise<void>): Promise<void> {
  if (firing) return;
  firing = true;
  dropRivalWait();
  try { await run(); } finally { firing = false; }
}

/** The computer team on the clock: its wait as the band and the bar show it; null when none runs. */
export function rivalNow(now = Date.now()): { club: string; seconds: number; timedOut: boolean; planned: boolean } | null {
  const r = rival;
  if (r === null) return null;
  const done = now - r.start;
  const timedOut = r.timeout && done >= (r.seconds * 1000) / 3;
  return { club: r.club, seconds: Math.max(0, Math.ceil((r.start + (DRAFT_CLOCK.pickSeconds + (timedOut ? DRAFT_CLOCK.timeoutSeconds : 0)) * 1000 - now) / 1000)), timedOut, planned: r.timeout };
}

/** The seconds left on the running clock, or null when none runs. */
export function runningSeconds(now = Date.now()): number | null {
  const c = currentClock();
  return active === null || c === null || c.year !== active.year || c.overall !== active.overall ? null : secondsLeft(c, now);
}

/** The step link's tail: " · 2:41" while his clock runs, " · COL 2:41" while another team's does, else nothing. */
export const barClockText = (now = Date.now()): string => {
  const s = runningSeconds(now);
  if (s !== null) return ` · ${clockText(s)}`;
  const r = rivalNow(now);
  return r === null ? '' : ` · ${r.club} ${clockText(r.seconds)}`;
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
export function bandRival(): { count: HTMLElement; mark: HTMLElement | null } | null {
  const r = rivalNow();
  if (r === null) return null;
  return {
    count: h('span', { class: 'rival-count num', 'data-clock': 'rival', role: 'timer' }, clockText(r.seconds)),
    mark: r.planned ? h('span', { class: 'rival-timeout', 'data-clock': 'rival-mark', hidden: !r.timedOut }, 'Time out') : null,
  };
}

/** Writes the clock into every place that shows it. */
export function showClock(now = Date.now()): void {
  const s = runningSeconds(now);
  for (const el of document.querySelectorAll<HTMLElement>('[data-clock]')) {
    const kind = el.dataset.clock;
    if (kind === 'bar') el.textContent = barClockText(now);
    else if (kind === 'band') { el.textContent = s === null ? '' : clockText(s); el.classList.toggle('low', s !== null && s < 30); }
    else if (kind === 'rival') { const r = rivalNow(now); el.textContent = r === null ? '' : clockText(r.seconds); }
    else if (kind === 'rival-mark') el.hidden = !(rivalNow(now)?.timedOut ?? false);
    else if (kind === 'timeouts') { el.textContent = timeoutText(); (el as HTMLButtonElement).disabled = (currentClock()?.left ?? 0) <= 0; }
  }
}

/** The ticker: once a second it shows the clock; at 0:00 the staff make his pick, and when a computer team's wait is up it makes its own (one request a tick). Returns its stop. */
export function startDraftClock(app: App): () => void {
  const tick = (): void => {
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
  if (firing || rival === null) return;
  firing = true;
  const due = rival.start + rival.seconds * 1000;
  try {
    const r = await app.client.draftSim('next');
    app.setSummary(r.summary);
    void autosave(r.summary);
    carry = due;
    if (r.refused !== undefined) { rival = null; carry = null; }
    syncDraftClock(r.board.day, Date.now());
    repaint?.(r.board);
    goOnToContracts(app, r.summary, r.board);
  } catch (e) {
    rival = null; carry = null;
    app.status(`Not done: ${(e as Error).message}`);
  } finally { firing = false; }
}

async function staffPick(app: App): Promise<void> {
  if (firing) return;
  firing = true;
  try {
    const r = await app.client.draftStaffPick();
    app.setSummary(r.summary);
    void autosave(r.summary);
    if (r.refused !== undefined) active = null;
    else if (r.staffPick !== undefined) app.status(`Staff pick · ${r.staffPick}`);
    syncDraftClock(r.board.day);
    repaint?.(r.board);
    goOnToContracts(app, r.summary, r.board);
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
export function resetDraftClockUi(): void { active = null; firing = false; repaint = null; rival = null; carry = null; lastDay = null; }

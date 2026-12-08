/**
 * The draft clock on the page: the countdown in the Draft page's band with its "Time out" button, and the running clock in the top bar's "Draft" step link, so
 * it is seen on every page. One ticker (started once by the page) counts the seconds; at 0:00 it asks the worker for the staff's pick for his team and the draft carries
 * on as after any pick of his. Digits and labels only. The clock itself (settings, memory, `localStorage`) is in `../draft-clock`.
 */
import { clockText, currentClock, DRAFT_CLOCK, secondsLeft, startClock, takeTimeout } from '../draft-clock';
import type { DraftBoardView, DraftDayView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';
import { goOnToContracts } from './lottery';

/** Whose pick has the clock now: null when the user's team is not on the clock, auto draft is on or the draft is over. */
let active: { year: number; overall: number } | null = null;
let firing = false;
let repaint: ((b: DraftBoardView) => void) | null = null;

/** The Draft page gives the ticker its redraw (a staff pick redraws the page from the reply). */
export function setClockRepaint(fn: ((b: DraftBoardView) => void) | null): void { repaint = fn; }

/**
 * Draft day as the page last saw it: starts the clock when his team has just come on the clock, stops it when it has not.
 * Before any pick is made (he holds the first pick) the clock waits for the Draft page (`onDraftPage`): the lottery page does not cost him time.
 */
export function syncDraftClock(day: DraftDayView | null | undefined, now = Date.now(), onDraftPage = false): void {
  const c = day?.onClock ?? null;
  const running = (): boolean => { const k = currentClock(); return k !== null && day !== null && day !== undefined && c !== null && k.year === day.year && k.overall === c.overall; };
  if (day === null || day === undefined || day.done || day.auto || c === null || !c.mine) active = null;
  else if (day.at === 0 && !onDraftPage && !running()) active = null;
  else { startClock(day.year, c.overall, now); active = { year: day.year, overall: c.overall }; }
  showClock(now);
}

/** The seconds left on the running clock, or null when none runs. */
export function runningSeconds(now = Date.now()): number | null {
  const c = currentClock();
  return active === null || c === null || c.year !== active.year || c.overall !== active.overall ? null : secondsLeft(c, now);
}

/** The step link's tail: " · 2:41" while the clock runs, else nothing. */
export const barClockText = (now = Date.now()): string => { const s = runningSeconds(now); return s === null ? '' : ` · ${clockText(s)}`; };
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

/** Writes the clock into every place that shows it. */
export function showClock(now = Date.now()): void {
  const s = runningSeconds(now);
  for (const el of document.querySelectorAll<HTMLElement>('[data-clock]')) {
    const kind = el.dataset.clock;
    if (kind === 'bar') el.textContent = barClockText(now);
    else if (kind === 'band') { el.textContent = s === null ? '' : clockText(s); el.classList.toggle('low', s !== null && s < 30); }
    else if (kind === 'timeouts') { el.textContent = timeoutText(); (el as HTMLButtonElement).disabled = (currentClock()?.left ?? 0) <= 0; }
  }
}

/** The ticker: once a second it shows the clock, and at 0:00 the staff make the pick. Returns its stop. */
export function startDraftClock(app: App): () => void {
  const tick = (): void => {
    const s = runningSeconds();
    if (s === null) return;
    showClock();
    if (s <= 0) void staffPick(app);
  };
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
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
export function resetDraftClockUi(): void { active = null; firing = false; repaint = null; }

/**
 * The draft clock's settings and its memory. The clock is the page's, in real time (`Date.now()` is fine in page code, never in the league's): when the user's team
 * is on the clock with auto draft off it runs from `pickSeconds`; a time out adds `timeoutSeconds` to the running clock and counts one of `timeouts` for the whole
 * draft. It is kept in module state and in `localStorage` (inside try/catch: the page works without it) under the draft's year and the pick's number, so a reload or
 * a move between pages does not reset it or hand back time outs. A new game or a loaded save clears it; a new draft (another year) starts afresh.
 */
import { TUNING } from '@hockey/league';

export const DRAFT_CLOCK = { pickSeconds: 180, timeoutSeconds: 300, timeouts: 3 };

export type ClockState = { year: number; overall: number; deadline: number; left: number };
export const CLOCK_KEY = 'hgm-draft-clock';

let state: ClockState | null = null;
let loaded = false;

function read(): ClockState | null {
  try {
    const raw = localStorage.getItem(CLOCK_KEY);
    if (raw === null) return null;
    const x = JSON.parse(raw) as Partial<ClockState>;
    return [x.year, x.overall, x.deadline, x.left].every((n) => typeof n === 'number' && Number.isFinite(n)) ? (x as ClockState) : null;
  } catch { return null; }
}
function write(): void {
  try {
    if (state === null) localStorage.removeItem(CLOCK_KEY); else localStorage.setItem(CLOCK_KEY, JSON.stringify(state));
  } catch { /* no storage: the clock lives in this page only */ }
}

/** The clock as it stands (read from storage the first time it is asked for). */
export function currentClock(): ClockState | null {
  if (!loaded) { state = read(); loaded = true; }
  return state;
}

/** The clock for the user's pick `overall` of the draft of `year`: a pick that has its clock keeps it; a new pick starts a fresh `pickSeconds` with the time outs left carried over. */
export function startClock(year: number, overall: number, now: number): ClockState {
  const have = currentClock();
  if (have !== null && have.year === year && have.overall === overall) return have;
  state = { year, overall, deadline: now + DRAFT_CLOCK.pickSeconds * 1000, left: have !== null && have.year === year ? have.left : DRAFT_CLOCK.timeouts };
  write();
  return state;
}

/** Takes a time out: five minutes more on the running clock. Null when none is left (or no clock runs). */
export function takeTimeout(): ClockState | null {
  const c = currentClock();
  if (c === null || c.left <= 0) return null;
  state = { ...c, deadline: c.deadline + DRAFT_CLOCK.timeoutSeconds * 1000, left: c.left - 1 };
  write();
  return state;
}

/** Whole seconds left, never under 0. */
export const secondsLeft = (c: ClockState, now: number): number => Math.max(0, Math.ceil((c.deadline - now) / 1000));
/** "2:41" */
export const clockText = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A new game or a loaded save: the clock and the time outs are forgotten. */
export function clearClock(): void { state = null; loaded = true; write(); }
/** Forget what this page holds in memory (a test starts from storage again). */
export function forgetClockMemory(): void { state = null; loaded = false; chosen = null; }

/** How fast the computer teams pick: "live" their own wait, "quick" a quarter of it, "click" none (they pick when the GM clicks). A page setting, not the save's. */
export type Pace = 'live' | 'quick' | 'click';
export const PACE_KEY = 'hgm-draft-pace';
export const PACES: { pace: Pace; label: string }[] = [{ pace: 'live', label: 'Live' }, { pace: 'quick', label: 'Quick' }, { pace: 'click', label: 'At the click' }];
let chosen: Pace | null = null;
export function pace(): Pace {
  if (chosen !== null) return chosen;
  try { const v = localStorage.getItem(PACE_KEY); if (v === 'live' || v === 'quick' || v === 'click') return v; } catch { /* no storage */ }
  return 'live';
}
export function setPace(p: Pace): void {
  chosen = p;
  try { localStorage.setItem(PACE_KEY, p); } catch { /* the choice lives in this page only */ }
}
/** Real seconds a computer team takes before its pick at this pace; null when it takes none of its own (it picks when the GM clicks). */
export function waitSeconds(wait: { seconds: number; timeout: boolean }, p: Pace): number | null {
  if (p === 'click') return null;
  return p === 'live' ? wait.seconds : Math.max(TUNING.draftClock.quickMin, Math.round(wait.seconds * TUNING.draftClock.quick));
}

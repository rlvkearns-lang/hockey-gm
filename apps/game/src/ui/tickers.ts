/**
 * The top bar's two tickers. The calendar ticker: the team's next seven days in one row (or OFF-SEASON / the round being
 * played when there are no days). The social ticker: a thin band, one post at a time, stepping every eight seconds unless
 * the pointer or focus is on it. Each can be hidden to a small chip; which are hidden is remembered (`hockey-gm.tickers`).
 */
import type { Summary, TickersView } from '../protocol';
import { h } from './dom';

const KEY = 'hockey-gm.tickers';
const STEP_MS = 8000;
type Which = 'calendar' | 'social';

function loadHidden(): Set<Which> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is Which => x === 'calendar' || x === 'social') : []);
  } catch { return new Set(); }
}
function saveHidden(s: Set<Which>): void {
  try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* storage blocked: the choice lasts for this visit */ }
}
const reduced = (): boolean => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

export type Tickers = {
  /** The calendar row, for the bar's main row. */
  cal: HTMLElement;
  /** The chips of hidden tickers, for the bar's main row. */
  chips: HTMLElement;
  /** The social band, under the main row. */
  band: HTMLElement;
  setSummary(s: Summary | null): void;
  setView(v: TickersView | null): void;
  /** Clears the timer. */
  stop(): void;
};

export function tickers(): Tickers {
  const hidden = loadHidden();
  let summary: Summary | null = null;
  let view: TickersView | null = null;
  let idx = 0;
  let firstId = '';
  let hover = false;
  let focused = false;
  /** The last way the band was used: a pointer press does not hold the band still, keyboard focus does. */
  let pointer = false;
  /** When the last touch began: a tap makes the browser send a mouseenter that is not a pointer resting on the band. */
  let touchAt = -Infinity;

  const label = h('span', { class: 'tkr-label' });
  const days = h('div', { class: 'tkr-days', role: 'group', 'aria-label': 'Next seven days' });
  const calMin = h('button', { type: 'button', class: 'tkr-min', 'aria-label': 'Hide calendar ticker', 'aria-expanded': 'true', onclick: (e: Event) => toggle('calendar', true, e) }, '–');
  const cal = h('div', { class: 'tkr-cal', hidden: true }, days, label, calMin);
  const chips = h('div', { class: 'tkr-chips' });

  const handle = h('span', { class: 'tkr-handle' });
  const text = h('span', { class: 'tkr-text' });
  const post = h('div', { class: 'tkr-post' }, handle, ' ', text);
  const step = (by: number) => { move(by); };
  const band = h('div', { class: 'tkr-social', role: 'region', 'aria-label': 'Social posts', hidden: true },
    post,
    h('button', { type: 'button', class: 'tkr-step', 'aria-label': 'Previous post', onclick: () => step(-1) }, '‹'),
    h('button', { type: 'button', class: 'tkr-step', 'aria-label': 'Next post', onclick: () => step(1) }, '›'),
    h('button', { type: 'button', class: 'tkr-min', 'aria-label': 'Hide social ticker', 'aria-expanded': 'true', onclick: (e: Event) => toggle('social', true, e) }, '–'));
  band.addEventListener('mouseenter', () => { hover = Date.now() - touchAt > 1000; });
  band.addEventListener('mouseleave', () => { hover = false; });
  band.addEventListener('mousedown', () => { pointer = true; });
  band.addEventListener('touchstart', () => { pointer = true; hover = false; touchAt = Date.now(); }, { passive: true });
  band.addEventListener('keydown', () => { pointer = false; });
  // A key pressed anywhere (tabbing in from outside) makes the next focus a keyboard one.
  const onKey = () => { pointer = false; };
  document.addEventListener('keydown', onKey, true);
  band.addEventListener('focusin', () => { focused = !pointer; });
  band.addEventListener('focusout', () => { focused = false; });

  const posts = () => view?.posts ?? [];
  function showPost(): void {
    const p = posts()[idx];
    handle.textContent = p?.handle ?? '';
    text.textContent = p?.text ?? '';
  }
  function move(by: number): void {
    const n = posts().length;
    if (n === 0) return;
    idx = (idx + by + n) % n;
    showPost();
  }
  const timer = setInterval(() => {
    if (hover || focused || hidden.has('social') || band.hidden || posts().length < 2 || reduced()) return;
    move(1);
  }, STEP_MS);

  function toggle(which: Which, hide: boolean, e: Event): void {
    // detail 0: the key pressed the button; otherwise a pointer did.
    pointer = (e as MouseEvent).detail > 0;
    // The band may vanish under the pointer without a mouseleave.
    hover = false;
    if (hide) hidden.add(which); else hidden.delete(which);
    saveHidden(hidden);
    render();
    const target = hide
      ? chips.querySelector<HTMLElement>(`button[data-show="${which}"]`)
      : (which === 'calendar' ? cal : band).querySelector<HTMLElement>('.tkr-min');
    try { target?.focus(); } catch { /* ignore */ }
  }

  /** No days to show: the summer, the end of the season, or a team that is out of the playoffs. */
  const noDays = (s: Summary): boolean => s.phase === 'offseason' || s.phase === 'done' || (s.phase === 'playoffs' && (!s.userAlive || (view !== null && view.days.every((d) => d.game === null))));

  function drawDays(s: Summary): void {
    if (noDays(s)) {
      days.replaceChildren();
      days.hidden = true;
      label.hidden = false;
      label.textContent = s.phase === 'playoffs' ? `ROUND ${s.round ?? ''}`.trim() : 'OFF-SEASON';
      return;
    }
    label.hidden = true;
    days.hidden = false;
    days.replaceChildren(...(view?.days ?? []).map((d) => {
      const g = d.game;
      const head = h('span', { class: 'tkr-dl' }, d.today ? 'TODAY' : d.label);
      const inside = g === null
        ? [head, ' ', h('span', { class: 'tkr-none' }, '—')]
        : [head, ' ', h('span', { class: 'tkr-opp' }, g.home ? h('b', null, `vs ${g.opp}`) : `at ${g.opp}`),
          g.result !== undefined ? ' ' : null, g.result !== undefined ? h('span', { class: 'tkr-res' }, g.result) : null];
      const cls = `tkr-day${d.today ? ' tkr-today' : ''}${g === null ? ' tkr-idle' : ''}`;
      return g === null ? h('span', { class: cls }, ...inside) : h('a', { class: cls, href: `#/schedule/${d.date}` }, ...inside);
    }));
  }

  function render(): void {
    const s = summary;
    const shown = s !== null;
    const calShown = s !== null && !hidden.has('calendar') && (view !== null || noDays(s));
    const socialHas = shown && posts().length > 0;
    const socialShown = socialHas && !hidden.has('social');
    cal.hidden = !calShown;
    if (calShown && s !== null) drawDays(s); else days.replaceChildren();
    band.hidden = !socialShown;
    if (socialShown) showPost(); else { handle.textContent = ''; text.textContent = ''; }
    const want: HTMLElement[] = [];
    if (shown && hidden.has('calendar')) want.push(chip('calendar', 'CALENDAR +', 'Show calendar ticker'));
    if (socialHas && hidden.has('social')) want.push(chip('social', 'SOCIAL +', 'Show social ticker'));
    chips.replaceChildren(...want);
    chips.hidden = want.length === 0;
  }
  function chip(which: Which, textContent: string, aria: string): HTMLElement {
    return h('button', { type: 'button', class: 'tkr-chip', 'data-show': which, 'aria-label': aria, onclick: (e: Event) => toggle(which, false, e) }, textContent);
  }

  render();
  return {
    cal, chips, band,
    setSummary(s) {
      // Another game (new game, a load) or an earlier day: nothing of the old one stays on show.
      if (s === null || summary === null || s.seed !== summary.seed || s.userClub !== summary.userClub || s.season !== summary.season || s.date < summary.date) { view = null; idx = 0; firstId = ''; }
      summary = s;
      if (s === null) { view = null; idx = 0; firstId = ''; }
      render();
    },
    setView(v) {
      view = v;
      const first = v?.posts[0]?.id ?? '';
      if (first !== firstId) { idx = 0; firstId = first; }
      idx = Math.min(idx, Math.max(0, (v?.posts.length ?? 1) - 1));
      render();
    },
    stop() { clearInterval(timer); document.removeEventListener('keydown', onKey, true); },
  };
}

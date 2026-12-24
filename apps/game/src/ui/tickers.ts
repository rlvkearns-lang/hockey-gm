/**
 * The top bar's two tickers. The calendar ticker: the team's next seven days in one row (or OFF-SEASON / the round being
 * played when there are no days). The social ticker: a thin band, one post at a time (one dot each, at most eight), stepping
 * every eight seconds, sliding from one to the next, unless the pointer or focus is on it. Each can be hidden to a small chip; which are hidden is remembered (`hockey-gm.tickers`).
 */
import type { Summary, TickersView } from '../protocol';
import { h } from './dom';
import { logoMark } from './logos';

const KEY = 'hockey-gm.tickers';
const STEP_MS = 8000;
const SLIDE_MS = 350;
/** The most posts (and dots) the band has. */
const MAX_POSTS = 8;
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
  /** Restore controls follow the social band so they never displace navigation. */
  chips: HTMLElement;
  /** The social band, under the main row. */
  band: HTMLElement;
  moveBand(host: HTMLElement): void;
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

  /** One post's element: the handle, then the text. */
  const makePost = (i: number): HTMLElement => {
    const p = posts()[i];
    return h('div', { class: 'tkr-post' }, h('span', { class: 'tkr-handle' }, p?.handle ?? ''), ' ', h('span', { class: 'tkr-text' }, p?.text ?? ''));
  };
  let post = makePost(0);
  const stage = h('div', { class: 'tkr-stage' }, post);
  const dots = h('div', { class: 'tkr-dots', role: 'group', 'aria-label': 'Social posts' });
  const band = h('div', { class: 'tkr-social', role: 'region', 'aria-label': 'Social ticker', hidden: true },
    stage, dots,
    h('button', { type: 'button', class: 'tkr-min', 'aria-label': 'Hide social ticker', 'aria-expanded': 'true', onclick: (e: Event) => toggle('social', true, e) }, '–'));
  band.addEventListener('mouseenter', (e) => { hover = e.timeStamp - touchAt > 1000; });
  band.addEventListener('mouseleave', () => { hover = false; });
  band.addEventListener('mousedown', () => { pointer = true; });
  band.addEventListener('touchstart', (e) => { pointer = true; hover = false; touchAt = e.timeStamp; }, { passive: true });
  band.addEventListener('keydown', () => { pointer = false; });
  // A key pressed anywhere (tabbing in from outside) makes the next focus a keyboard one.
  const onKey = () => { pointer = false; };
  document.addEventListener('keydown', onKey, true);
  band.addEventListener('focusin', () => { focused = !pointer; });
  band.addEventListener('focusout', () => { focused = false; });

  function posts() { return (view?.posts ?? []).slice(0, MAX_POSTS); }
  let slideTimer = 0;
  let outgoing: HTMLElement | null = null;
  /** Ends a slide at once: the old post goes, the new one stays. */
  function endSlide(): void {
    window.clearTimeout(slideTimer);
    slideTimer = 0;
    outgoing?.remove();
    outgoing = null;
    stage.classList.remove('tkr-sliding');
    stage.style.height = '';
    post.classList.remove('tkr-in-r', 'tkr-in-l');
  }
  function showPost(): void {
    endSlide();
    const p = posts()[idx];
    post.querySelector('.tkr-handle')!.textContent = p?.handle ?? '';
    post.querySelector('.tkr-text')!.textContent = p?.text ?? '';
  }
  /** The dots: one a post, the current one gold. Rebuilt only when the count changes, so a focused dot stays. */
  function drawDots(): void {
    const n = posts().length;
    if (dots.children.length !== n) {
      const held = dots.contains(document.activeElement) ? [...dots.children].indexOf(document.activeElement as Element) : -1;
      dots.replaceChildren(...Array.from({ length: n }, (_, i) => h('button', {
        type: 'button', class: 'tkr-dot', 'aria-label': `Post ${i + 1} of ${n}`,
        onclick: () => go(i),
        onkeydown: (ev: Event) => {
          const e = ev as KeyboardEvent;
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          go((idx + (e.key === 'ArrowRight' ? 1 : -1) + n) % n);
          (dots.children[idx] as HTMLElement | undefined)?.focus();
        },
      })));
      if (held >= 0) (dots.children[Math.min(held, n - 1)] as HTMLElement | undefined)?.focus();
    }
    [...dots.children].forEach((d, i) => { if (i === idx) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
  }
  /** To post `to`: a slide (the old one out to the left, the new one in from the right; the other way going back), or at once with reduced motion. */
  function go(to: number): void {
    const n = posts().length;
    if (n === 0 || to === idx || to < 0 || to >= n) return;
    const forward = to > idx;
    idx = to;
    drawDots();
    schedule();
    endSlide();
    if (reduced() || band.hidden) { showPost(); return; }
    const old = post;
    const next = makePost(idx);
    // Both posts are laid over each other while they move, so the band is as tall as the taller of the two.
    // The incoming post goes into the stage first (laid over the old one, not yet moving) so it can be measured.
    stage.classList.add('tkr-sliding');
    stage.prepend(next);
    stage.style.height = `${Math.max(old.offsetHeight, next.offsetHeight)}px`;
    old.classList.add(forward ? 'tkr-out-l' : 'tkr-out-r');
    next.classList.add(forward ? 'tkr-in-r' : 'tkr-in-l');
    outgoing = old;
    post = next;
    slideTimer = window.setTimeout(endSlide, SLIDE_MS);
  }
  function move(by: number): void {
    const n = posts().length;
    if (n === 0) return;
    go((idx + by + n) % n);
  }
  /** The next step is eight seconds after the last change, whoever made it (a click on a dot restarts the wait). */
  let stepTimer = 0;
  function schedule(): void {
    window.clearTimeout(stepTimer);
    stepTimer = window.setTimeout(() => {
      if (hover || focused || hidden.has('social') || band.hidden || posts().length < 2 || reduced()) { schedule(); return; }
      move(1);
    }, STEP_MS);
  }
  schedule();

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
        : [head, ' ', h('span', { class: 'tkr-opp' }, logoMark(g.opp), g.home ? h('b', null, `vs ${g.opp}`) : `at ${g.opp}`),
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
    if (socialShown) { showPost(); drawDots(); } else { endSlide(); post.querySelector('.tkr-handle')!.textContent = ''; post.querySelector('.tkr-text')!.textContent = ''; dots.replaceChildren(); hover = false; }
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
    moveBand(host) {
      if (band.parentElement === host) return;
      endSlide();
      // Detaching a page can skip mouseleave and focusout.
      hover = focused = false;
      host.append(band, chips);
    },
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
    stop() { window.clearTimeout(stepTimer); window.clearTimeout(slideTimer); document.removeEventListener('keydown', onKey, true); },
  };
}

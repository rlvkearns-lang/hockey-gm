/**
 * The posts on Home: a thin band, one post at a time (one dot each, at most eight), stepping every eight seconds, sliding from one to the next, unless the
 * pointer or focus is on it.
 */
import type { Summary, TickersView } from '../protocol';
import { h } from './dom';

const STEP_MS = 8000;
const SLIDE_MS = 350;
/** The most posts (and dots) the band has. */
const MAX_POSTS = 8;

const reduced = (): boolean => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

export type Tickers = {
  band: HTMLElement;
  moveBand(host: HTMLElement): void;
  setSummary(s: Summary | null): void;
  setView(v: TickersView | null): void;
  /** Clears the timer. */
  stop(): void;
};

export function tickers(): Tickers {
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

  /** One post's element: the handle, then the text. */
  const makePost = (i: number): HTMLElement => {
    const p = posts()[i];
    return h('div', { class: 'tkr-post' }, h('span', { class: 'tkr-handle' }, p?.handle ?? ''), ' ', h('span', { class: 'tkr-text' }, p?.text ?? ''));
  };
  let post = makePost(0);
  const stage = h('div', { class: 'tkr-stage' }, post);
  const dots = h('div', { class: 'tkr-dots', role: 'group', 'aria-label': 'Social posts' });
  const band = h('div', { class: 'tkr-social', role: 'region', 'aria-label': 'Social ticker', hidden: true },
    stage, dots);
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
      if (hover || focused || band.hidden || posts().length < 2 || reduced()) { schedule(); return; }
      move(1);
    }, STEP_MS);
  }
  schedule();

  function render(): void {
    const socialShown = summary !== null && posts().length > 0;
    band.hidden = !socialShown;
    if (socialShown) { showPost(); drawDots(); } else { endSlide(); post.querySelector('.tkr-handle')!.textContent = ''; post.querySelector('.tkr-text')!.textContent = ''; dots.replaceChildren(); hover = false; }
  }

  render();
  return {
    band,
    moveBand(host) {
      if (band.parentElement === host) return;
      endSlide();
      // Detaching a page can skip mouseleave and focusout.
      hover = focused = false;
      host.append(band);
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

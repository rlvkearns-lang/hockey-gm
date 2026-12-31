/**
 * The player card: a small card beside a player's name (any `a.plink`, a Lineup chip that holds a man, and a Starting goalie chip) with his
 * potential, contract, season and category ratings. One element, reused; one set of listeners on the document, installed
 * once from boot. Mouse: it shows after the pointer rests on the name for 350 ms and hides 150 ms after the pointer leaves
 * the name and the card. Keyboard: focus shows it, blur and Escape hide it. Touch: a press held 500 ms shows it (and that
 * press does not follow the link); a tap follows the link. On a Lineup chip that holds a man the press picks the chip up at 260 ms, so
 * the card waits for lines.ts, which calls the pick-up off after 650 ms of a still finger and announces the hold. It never shows while a mouse button is down, a Lineup chip is
 * picked up or dragged, or the top bar is busy simulating. Times come from the event's `timeStamp` and from timers.
 */
import { positionLabel } from '../positions';
import { money, termsText, yrs } from '../format';
import type { PlayerCard, ProspectPanelView } from '../protocol';
import { chip, h, handMark, isPlainClick, playerHref, potStars, trendMark } from './dom';
import { hurtTag } from './medical-list';
import { barWidth } from './player';
import { sizeText } from './prospect-panel';

export const SHOW_MS = 350, HIDE_MS = 150, HOLD_MS = 500;
/** How far a finger may move during a hold before it is a scroll. */
const SLOP_PX = 9;
/** Mouse events a touch makes after it (and a click after a hold) come within this many ms of the touch. */
const AFTER_TOUCH_MS = 800;
const CARD_W = 280, GAP = 6;
/** Lineup chip hold (lines.ts `CHIP_HOLD`): kept as a string here so the card does not import the page. */
const CHIP_HOLD = 'chip-hold';
const LINK = 'a.plink, .chip[data-player], .chip[data-goalie]';

export type CardDeps = {
  /** The card for a man (through the client). */
  ask(id: string): Promise<PlayerCard>;
  /** The same for a prospect (a link to `#/prospect/ID`): his panel's view. Absent: prospect links show no card. */
  askProspect?(id: string): Promise<ProspectPanelView>;
  /** True while a sim runs (default: the top bar's `busy` class). */
  busy?(): boolean;
};
export type PlayerCards = {
  /** Hides the card and drops anything about to show. */
  hide(): void;
  /** The summary changed: the answers held are stale. */
  invalidate(): void;
  /** Takes the listeners and the card away. */
  stop(): void;
};

type Rect = { left: number; right: number; top: number; bottom: number };

/** Where the card goes: below the name (above when there is no room below), its left edge at the name, shifted left to stay in the window. */
export function cardPlace(r: Rect, size: { w: number; h: number }, win: { w: number; h: number }, keyboard = false): { left: number; top: number; width: number; maxHeight?: number } {
  const m = win.w < 600 ? 16 : 8;
  const width = Math.max(0, Math.min(size.w, win.w - 2 * m));
  const left = Math.max(m, Math.min(r.left, win.w - m - width));
  const below = r.bottom + GAP, above = r.top - GAP - size.h;
  const roomBelow = win.h - 8 - below, roomAbove = r.top - GAP - 8;
  let top = roomBelow >= size.h || (roomAbove < size.h && roomBelow >= roomAbove) ? below : above;
  top = Math.max(8, Math.min(top, win.h - 8 - size.h));
  // A preview opens automatically on Tab. Leave the focused player visible
  // beside it, or scroll the card itself if neither side fits.
  if (keyboard && Math.max(roomAbove, roomBelow) < size.h) {
    if (r.right + GAP + width <= win.w - m) return { left: r.right + GAP, top, width };
    if (r.left - GAP - width >= m) return { left: r.left - GAP - width, top, width };
    const maxHeight = Math.floor(Math.max(roomAbove, roomBelow));
    if (maxHeight >= 56) return { left, top: roomAbove > roomBelow ? 8 : below, width, maxHeight };
  }
  return { left, top, width };
}

const linkOf = (t: EventTarget | null): HTMLElement | null => {
  if (!(t instanceof Element)) return null;
  const el = t.closest<HTMLElement>(LINK);
  return el === null || (el.classList.contains('chip') && chipId(el) === '') ? null : el;
};
/** A Lineup chip's man: a skater chip's `data-player`, a Starting goalie chip's `data-goalie` ('' for "Coach rotates" and an empty slot). */
const chipId = (el: HTMLElement): string => el.dataset.player || el.dataset.goalie || '';
const idOf = (el: HTMLElement): string => (el.classList.contains('chip') ? chipId(el) : decodeURIComponent((el.getAttribute('href') ?? '').replace(/^.*#\/(player|prospect)\//, '')));
/** A link to a prospect's page (he is not a league player: his card is the prospect card). */
const isProspect = (el: HTMLElement): boolean => !el.classList.contains('chip') && /#\/prospect\//.test(el.getAttribute('href') ?? '');
const focusVisible = (el: Element): boolean => { try { return el.matches(':focus-visible'); } catch { return true; } };

export function content(c: PlayerCard): Node[] {
  const name = h('div', { class: 'pc-name' }, h('a', { class: 'pc-name-link', href: playerHref(c.id) }, c.name));
  if (c.assignment === 'Minors' && c.contract === null) return [name, h('div', { class: 'pc-meta' }, `${positionLabel(c)} · ${c.assignment}`)];
  if (c.retired) return [name, h('div', { class: 'pc-retired' }, c.released === true ? 'Released' : c.unsigned ? 'Unsigned' : 'Retired')];
  const p = c.potential;
  const sec = (label: string, ...body: Parameters<typeof h>[2][]) => h('div', { class: 'pc-sec' }, h('div', { class: 'pc-h' }, label), ...body);
  const season = c.season === null ? '—' : 'w' in c.season
    ? [`${c.season.gp} GP`, `${c.season.w} W`, ...(c.season.svPct === '' ? [] : [c.season.svPct]), c.season.gaa].join(' · ')
    : `${c.season.gp} GP · ${c.season.g} G · ${c.season.a} A · ${c.season.p} P`;
  return [
    name,
    c.medical ? hurtTag(c.medical) : null,
    h('div', { class: 'pc-id' },
      h('span', { class: 'pc-meta' }, c.freeAgent !== undefined ? 'Free agent' : chip(c.club), ` ${positionLabel(c)} · `, handMark(c.position, c.shoots), ` · ${c.age}y · #${c.number}`),
      h('span', { class: 'pc-ovr num' }, c.overall, trendMark(c.trend))),
    c.assignment ? sec('Assignment', h('div', { class: 'pc-val' }, c.assignment)) : null,
    p === null ? null : sec('Potential', h('div', { class: 'pc-pot' },
      potStars(p.stars, p, 'pc-stars'),
      h('span', { class: 'pc-tier' }, p.tier),
      !p.locked && p.sure !== null ? h('span', { class: `pc-sure pc-sure-${p.sure}` }, p.sure.toUpperCase()) : null,
      !p.locked && p.range !== null ? h('span', { class: 'pc-range num' }, `${p.range[0]}–${p.range[1]}`) : null)),
    c.freeAgent !== undefined ? sec('Asks', h('div', { class: 'pc-val num' }, termsText(c.freeAgent.ask)))
      : sec('Contract', h('div', { class: 'pc-val num' }, c.contract === null ? '—' : `${money(c.contract.capHit)} · ${yrs(c.contract.yearsLeft)} · ${c.contract.expiry}`)),
    sec('This season', h('div', { class: 'pc-val num' }, season)),
    c.categories.length === 0 ? null : h('div', { class: 'pc-cats' }, ...c.categories.map(([label, v]) => {
      const fill = h('span', { class: 'pc-fill' });
      fill.style.width = barWidth(v);
      return h('div', { class: 'pc-cat' }, h('span', { class: 'pc-label' }, label), h('span', { class: 'pc-bar', 'aria-hidden': 'true' }, fill), h('b', { class: 'pc-num num' }, v));
    })),
  ].filter((x): x is NonNullable<typeof x> => x !== null);
}

/** A prospect's card: the facts, this season's line, and what the staff knows (never more than his panel shows). */
function prospectContent(v: ProspectPanelView): Node[] {
  const r = v.row;
  const sec = (label: string, ...body: Parameters<typeof h>[2][]) => h('div', { class: 'pc-sec' }, h('div', { class: 'pc-h' }, label), ...body);
  const comp = v.report?.comp ?? null;
  return [
    h('div', { class: 'pc-name' }, h('a', { class: 'pc-name-link', href: `#/prospect/${encodeURIComponent(r.id)}` }, r.name)),
    h('div', { class: 'pc-id' },
      h('span', { class: 'pc-meta' }, `${r.position} · ${v.bio.shoots} · ${r.age}y · ${sizeText(v.bio.height, v.bio.weight)}`),
      r.rank === null ? null : h('span', { class: 'pc-rank num', title: 'Consensus rank' }, `#${r.rank}`)),
    h('div', { class: 'pc-sec pc-team' }, h('div', { class: 'pc-val' }, r.team), h('div', { class: 'pc-sub' }, r.league)),
    // The rights can move. The pick records the slot and year only.
    r.picked === null && r.club === null ? null : h('div', { class: 'pc-pick' },
      r.club === null ? null : sec('Rights', chip(r.club)),
      r.picked === null ? null : sec('Drafted', h('div', { class: 'pc-val num' }, `R${r.picked.round} · ${r.picked.overall} · ${r.picked.year}`))),
    sec('This season', h('div', { class: 'pc-val num' }, r.gp === 0 && v.season.length === 0 ? '—' : v.season.slice(0, 4).map((c) => `${c.v} ${c.k}`).join(' · '))),
    !r.scouted || r.stars === null ? h('div', { class: 'pc-sec pc-none' }, 'Not scouted')
      : sec('Scouting',
        h('div', { class: 'pc-pot' },
          potStars(r.stars, { locked: false, sure: r.sure }, 'pc-stars'),
          r.sure === null ? null : h('span', { class: `pc-sure pc-sure-${r.sure}` }, r.sure.toUpperCase()),
          r.range === null ? null : h('span', { class: 'pc-range num' }, `${r.range[0]}–${r.range[1]}`)),
        h('div', { class: 'pc-val pc-scout' }, r.position === 'G' ? null : h('span', { class: 'pc-type' }, r.type ?? '?'), h('span', { class: 'num' }, `SEEN ${r.seen}×`)),
        comp === null ? null : h('div', { class: 'pc-sub pc-comp' }, `Comp · ${comp.name}`)),
  ].filter((x): x is NonNullable<typeof x> => x !== null);
}

export function playerCards(deps: CardDeps): PlayerCards {
  const busy = deps.busy ?? (() => document.querySelector('.topbar.busy') !== null);
  const card = h('div', { class: 'pc-card', id: 'pc-card', role: 'tooltip' });
  const cache = new Map<string, PlayerCard | ProspectPanelView>();
  /** The name the card is for (while it is up or about to be). */
  let anchor: HTMLElement | null = null;
  let visible = false;
  let showT: ReturnType<typeof setTimeout> | undefined, hideT: ReturnType<typeof setTimeout> | undefined, holdT: ReturnType<typeof setTimeout> | undefined;
  /** Bumped by every hide and by a new request: an answer for an older one is dropped. */
  let seq = 0;
  let mouseDown = false;
  let lastTouch = -Infinity;
  /** A hold on this name is under way (finger down, not yet moved away). */
  let hold: { el: HTMLElement; x: number; y: number } | null = null;
  /** A hold has shown the card: the click that may follow it is not a click. */
  let held = false;
  let swallowUntil = -Infinity;

  const clearTimers = () => { clearTimeout(showT); clearTimeout(hideT); clearTimeout(holdT); showT = hideT = holdT = undefined; };
  function hideNow(): void {
    clearTimers();
    seq++;
    hold = null;
    if (anchor !== null) anchor.removeAttribute('aria-describedby');
    anchor = null;
    if (visible) { card.remove(); visible = false; }
  }
  const blocked = (): boolean => busy() || document.querySelector('.chip.picked, .chip.dragging, body.chip-dragging') !== null;

  function draw(el: HTMLElement, c: PlayerCard | ProspectPanelView): void {
    card.replaceChildren(...('row' in c ? prospectContent(c) : content(c)));
    card.style.maxHeight = '';
    card.style.left = '0px'; card.style.top = '0px'; card.style.width = `${Math.min(CARD_W, window.innerWidth - 32)}px`;
    document.body.append(card);
    const r = el.getBoundingClientRect();
    const p = cardPlace(r, { w: CARD_W, h: card.offsetHeight }, { w: document.documentElement.clientWidth || window.innerWidth, h: window.innerHeight }, document.activeElement === el && focusVisible(el));
    if (p.maxHeight !== undefined) card.style.maxHeight = p.maxHeight + 'px';
    card.scrollTop = 0;
    card.style.left = `${p.left}px`; card.style.top = `${p.top}px`; card.style.width = `${p.width}px`;
    el.setAttribute('aria-describedby', card.id);
    visible = true;
  }
  /** Asks for the card of `el` and draws it when the answer comes, if that is still the name wanted. */
  function request(el: HTMLElement, drawn?: () => void): void {
    anchor = el;
    const prospect = isProspect(el);
    if (prospect && deps.askProspect === undefined) return;
    const mine = ++seq, id = idOf(el), key = prospect ? `prospect/${id}` : id;
    const done = (c: PlayerCard | ProspectPanelView) => {
      if (mine !== seq || anchor !== el || !el.isConnected || blocked()) return;
      cache.set(key, c);
      draw(el, c);
      drawn?.();
    };
    const have = cache.get(key);
    if (have !== undefined) { done(have); return; }
    (prospect ? deps.askProspect!(id) : deps.ask(id)).then(done, () => { /* no card */ });
  }
  /** The pointer is on `el` (or the card): begin the wait, or keep what is up. */
  function enter(el: HTMLElement): void {
    if (anchor === el) { clearTimeout(hideT); hideT = undefined; return; }
    hideNow();
    if (mouseDown || blocked()) return;
    anchor = el;
    showT = setTimeout(() => {
      showT = undefined;
      if (anchor !== el || mouseDown || blocked() || !el.isConnected) { hideNow(); return; }
      request(el);
    }, SHOW_MS);
  }
  /** The pointer has left: a card that is up goes after the grace, one still waiting goes at once. */
  function leave(): void {
    if (!visible) { hideNow(); return; }
    clearTimeout(hideT);
    hideT = setTimeout(hideNow, HIDE_MS);
  }
  const stale = () => { if (anchor !== null && !anchor.isConnected) hideNow(); };

  const onOver = (e: MouseEvent) => {
    stale();
    // A button let go outside the window leaves no mouseup here: the browser's word on the buttons wins.
    if (e.buttons === 0 && e.timeStamp - lastTouch >= AFTER_TOUCH_MS) mouseDown = false;
    if (e.timeStamp - lastTouch < AFTER_TOUCH_MS) return;
    if (e.target instanceof Node && card.contains(e.target)) { clearTimeout(hideT); hideT = undefined; return; }
    const el = linkOf(e.target);
    if (el !== null) enter(el);
  };
  const onOut = (e: MouseEvent) => {
    if (anchor === null || e.timeStamp - lastTouch < AFTER_TOUCH_MS) return;
    const t = e.target instanceof Node ? e.target : null;
    if (t === null || !(card.contains(t) || anchor.contains(t))) return;
    const to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (to !== null && (card.contains(to) || anchor.contains(to))) return;
    leave();
  };
  const onDown = (e: MouseEvent) => {
    mouseDown = true;
    if (e.target instanceof Node && card.contains(e.target)) return;
    hideNow();
  };
  const onUp = () => { mouseDown = false; };
  const onClick = (e: MouseEvent) => {
    if (e.target instanceof Node && card.contains(e.target)) {
      const link = e.target instanceof Element && e.target.closest('a.pc-name-link');
      if (!link) return;
      const source = anchor;
      hideNow();
      // The preview lives outside the page. Follow the original name so
      // the page can remember trade selections and unsent offers.
      if (isPlainClick(e) && source?.isConnected && source.matches('.page-trades a.plink, .page-free-agents a.plink, .page-contracts a.plink') &&
          source.getAttribute('href') === link.getAttribute('href')) {
        e.preventDefault();
        swallowUntil = -Infinity;
        source.click();
      }
      return;
    }
    // The click that ends a hold is not a click on the link.
    if (e.timeStamp <= swallowUntil && linkOf(e.target) !== null) { swallowUntil = -Infinity; e.preventDefault(); e.stopImmediatePropagation(); }
    hideNow();
  };

  const onTouchStart = (e: TouchEvent) => {
    lastTouch = e.timeStamp;
    held = false;
    swallowUntil = -Infinity;
    const inCard = e.target instanceof Node && card.contains(e.target);
    if (inCard) return;
    hideNow();
    // A skater chip is dragged on a press and hold: no card there. A name and a Starting goalie chip (not dragged) get one.
    const found = linkOf(e.target);
    const el = found !== null && found.matches('a.plink, .chip[data-goalie]') ? found : null;
    const t = e.touches[0];
    if (el === null || t === undefined || e.touches.length !== 1) return;
    hold = { el, x: t.clientX, y: t.clientY };
    holdT = setTimeout(() => {
      holdT = undefined;
      if (hold === null || hold.el !== el || !el.isConnected || blocked()) return;
      // The press is a hold (and its lift is not a tap) only once the card is up and the finger is still down.
      request(el, () => { if (hold !== null && hold.el === el) held = true; });
    }, HOLD_MS);
  };
  /** A finger held still on a Lineup chip: lines.ts has put the chip down, the card shows and the lift is not a tap. */
  const onChipHold = (e: Event) => {
    const el = linkOf(e.target), d = e instanceof CustomEvent ? e.detail as { x: number; y: number } : null;
    if (el === null || d === null) return;
    hideNow();
    hold = { el, x: d.x, y: d.y };
    request(el, () => { if (hold !== null && hold.el === el) held = true; });
  };
  /** Mouse events that follow a touch come after the lift, and the chip may be gone from the page by then (no touchend reaches here): the pointer events keep the clock. */
  const onPointerTouch = (e: PointerEvent) => { if (e.pointerType !== 'mouse') lastTouch = e.timeStamp; };
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (hold === null || t === undefined || held) return;
    if (Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > SLOP_PX) { clearTimeout(holdT); holdT = undefined; hold = null; }
  };
  const onTouchEnd = (e: TouchEvent) => {
    lastTouch = e.timeStamp;
    clearTimeout(holdT); holdT = undefined;
    hold = null;
    if (held) {
      held = false;
      swallowUntil = e.timeStamp + AFTER_TOUCH_MS;
      if (e.cancelable) e.preventDefault();
    }
  };
  /** A long press on a link would open the browser's own menu. */
  const onContext = (e: Event) => { if ((hold !== null || held) && linkOf(e.target) !== null) e.preventDefault(); };

  /** Set while the card puts focus back on the name: that focus does not open a card again. */
  let quiet = false;
  const backToName = (el: HTMLElement | null) => { quiet = true; try { el?.focus(); } finally { quiet = false; } };
  const cardLink = () => card.querySelector<HTMLElement>('.pc-name-link');
  const onFocusIn = (e: FocusEvent) => {
    if (quiet) return;
    stale();
    const el = linkOf(e.target);
    if (el === null || el === anchor || !focusVisible(el)) return;
    hideNow();
    if (mouseDown || blocked()) return;
    request(el);
  };
  const onFocusOut = (e: FocusEvent) => {
    if (anchor === null || quiet) return;
    const to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    // Focus moving between the name and the card's link keeps the card.
    if (to !== null && (card.contains(to) || anchor.contains(to))) return;
    if (e.target === anchor || (e.target instanceof Node && card.contains(e.target))) hideNow();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!visible) return;
    if (e.key === 'Tab') {
      const link = cardLink(), now = document.activeElement;
      // Tab from the name goes into the card (it sits at the end of the page, so the browser would not); Tab from the card's link goes back to the name and closes it.
      if (anchor !== null && link !== null && now === anchor && !e.shiftKey) { e.preventDefault(); quiet = true; try { link.focus(); } finally { quiet = false; } }
      else if (anchor !== null && now === link) { e.preventDefault(); const a = anchor; hideNow(); backToName(a); }
      return;
    }
    if (e.key !== 'Escape' || document.querySelector('.chip.picked') !== null) return;
    const back = card.contains(document.activeElement) ? anchor : null;
    hideNow();
    backToName(back);
    e.stopImmediatePropagation();
  };
  const onGone = () => hideNow();
  /** The page, or a scroller that holds the name, hides the card; the card's own scroll and any other strip (a ticker, a table without the name) do not. */
  const onScroll = (e: Event) => {
    const t = e.target;
    if (visible && t instanceof Element && (card.contains(t) || anchor === null || !t.contains(anchor))) return;
    hideNow();
  };
  let width = window.innerWidth;
  /** A phone's toolbar shows or hides: the height changes, the page is the same. */
  const onResize = () => { if (window.innerWidth !== width) { width = window.innerWidth; hideNow(); } };
  const onMouseReset = () => { mouseDown = false; };

  const doc: [string, EventListener, AddEventListenerOptions | boolean][] = [
    ['mouseover', onOver as EventListener, false], ['mouseout', onOut as EventListener, false],
    ['mousedown', onDown as EventListener, true], ['mouseup', onUp, true], ['mouseleave', onMouseReset, true], ['click', onClick as EventListener, true],
    ['touchstart', onTouchStart as EventListener, { capture: true, passive: true }], ['touchmove', onTouchMove as EventListener, { capture: true, passive: true }],
    ['touchend', onTouchEnd as EventListener, { capture: true }], ['touchcancel', onTouchEnd as EventListener, { capture: true }],
    ['contextmenu', onContext, true], [CHIP_HOLD, onChipHold, false],
    ['pointerdown', onPointerTouch as EventListener, true], ['pointerup', onPointerTouch as EventListener, true], ['pointercancel', onPointerTouch as EventListener, true],
    ['focusin', onFocusIn as EventListener, false], ['focusout', onFocusOut as EventListener, false],
    ['keydown', onKey as EventListener, true],
  ];
  const win: [string, EventListener, AddEventListenerOptions | boolean][] = [['hashchange', onGone, false], ['scroll', onScroll as EventListener, true], ['resize', onResize, false], ['blur', onMouseReset, false]];
  for (const [t, f, o] of doc) document.addEventListener(t, f, o);
  for (const [t, f, o] of win) window.addEventListener(t, f, o);

  return {
    hide: hideNow,
    invalidate() { cache.clear(); hideNow(); },
    stop() {
      hideNow();
      for (const [t, f, o] of doc) document.removeEventListener(t, f, o);
      for (const [t, f, o] of win) window.removeEventListener(t, f, o);
    },
  };
}

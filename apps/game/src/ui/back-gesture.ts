/** The swipe back: a two-finger sideways swipe on a trackpad, a swipe in from the left edge of a touch screen, Alt + an arrow. */
export type Gesture = { onBack(): void; onForward(): void };
type Acc = { x: number; t: number };

const FIRE = 120, WINDOW_MS = 200, LOCK_MS = 600;

/**
 * Pure. Sums the sideways travel of a run of wheel events. An acc whose `t` is in the future of the event is a lock
 * (one swipe, one step: the tail of the same swipe is ignored until it passes). Fingers moving right give a negative
 * deltaX: back.
 */
export function wheelStep(acc: Acc, e: { deltaX: number; deltaY: number; timeStamp: number }): { acc: Acc; fire: -1 | 1 | null } {
  if (acc.t > e.timeStamp) return { acc, fire: null };
  if (Math.abs(e.deltaX) < 2 * Math.abs(e.deltaY)) return { acc, fire: null };
  const x = (e.timeStamp - acc.t > WINDOW_MS ? 0 : acc.x) + e.deltaX;
  if (x <= -FIRE) return { acc: { x: 0, t: e.timeStamp + LOCK_MS }, fire: -1 };
  if (x >= FIRE) return { acc: { x: 0, t: e.timeStamp + LOCK_MS }, fire: 1 };
  return { acc: { x, t: e.timeStamp }, fire: null };
}

/** True when `el` or an ancestor below `root` can still scroll sideways that way (-1: its content moves right, +1: left). */
export function canScrollX(el: Element | null, dir: -1 | 1, root: Element): boolean {
  for (let n: Element | null = el; n !== null && n !== root; n = n.parentElement) {
    let ox = '';
    try { ox = getComputedStyle(n).overflowX; } catch { /* not a styled node */ }
    if (ox !== 'auto' && ox !== 'scroll' && ox !== 'overlay') continue;
    if (n.scrollWidth <= n.clientWidth) continue;
    if (dir < 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1) return true;
  }
  return false;
}

export type Touch = { x: number; y: number; t: number };
/** A touch that began within 24 px of the left edge and ends more than 80 px to the right within 500 ms, not mostly vertical. */
export function edgeBack(start: Touch, end: Touch): boolean {
  const dx = end.x - start.x, dy = Math.abs(end.y - start.y);
  return start.x <= 24 && dx > 80 && end.t - start.t <= 500 && dx >= 2 * dy;
}

const typing = (el: EventTarget | null): boolean => {
  const e = el as HTMLElement | null;
  return e !== null && e !== undefined && typeof e.tagName === 'string' && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable === true);
};

/** Listens for the three gestures; returns the stopper. */
export function startBackGesture(root: HTMLElement, g: Gesture): () => void {
  let acc: Acc = { x: 0, t: -Infinity };
  // A swipe that began on something that can scroll sideways stays that thing's, even when it reaches its end and the
  // fingers keep going (the tail of the same swipe must not step back); a pause of 200 ms ends the claim.
  let last = -Infinity, claimed = false;
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || e.shiftKey) return; // a pinch or a shift + wheel is not a swipe
    if (e.timeStamp - last > WINDOW_MS) claimed = false;
    last = e.timeStamp;
    if (claimed) return;
    if (e.deltaX !== 0 && Math.abs(e.deltaX) >= 2 * Math.abs(e.deltaY) && canScrollX(e.target as Element | null, e.deltaX < 0 ? -1 : 1, root)) {
      claimed = true;
      acc = { x: 0, t: -Infinity };
      return;
    }
    const r = wheelStep(acc, e);
    acc = r.acc;
    if (r.fire === null) return;
    e.preventDefault();
    if (r.fire < 0) g.onBack(); else g.onForward();
  };
  let start: Touch | null = null;
  const onStart = (e: TouchEvent) => {
    const t = e.touches[0];
    start = e.touches.length === 1 && t !== undefined && t.clientX <= 24 && !canScrollX(e.target as Element | null, -1, root) ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
  };
  const onEnd = (e: TouchEvent) => {
    const s = start, t = e.changedTouches[0];
    start = null;
    if (s !== null && t !== undefined && edgeBack(s, { x: t.clientX, y: t.clientY, t: e.timeStamp })) g.onBack();
  };
  const onCancel = () => { start = null; };
  const onKey = (e: KeyboardEvent) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || typing(e.target)) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft') g.onBack(); else g.onForward();
  };
  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('touchstart', onStart, { passive: true });
  root.addEventListener('touchend', onEnd, { passive: true });
  root.addEventListener('touchcancel', onCancel, { passive: true });
  document.addEventListener('keydown', onKey);
  return () => {
    root.removeEventListener('wheel', onWheel);
    root.removeEventListener('touchstart', onStart);
    root.removeEventListener('touchend', onEnd);
    root.removeEventListener('touchcancel', onCancel);
    document.removeEventListener('keydown', onKey);
  };
}

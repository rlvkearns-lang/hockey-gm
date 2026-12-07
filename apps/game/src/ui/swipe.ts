/** The pure gesture test for the Lines page: is a touch from start to end a quick sideways flick? */
export type Touch = { x: number; y: number; t: number };

/** 'left' | 'right' for a quick sideways flick, null for anything else (a tap, a scroll, a hold, a drag). */
export function swipeOf(start: Touch, end: Touch): 'left' | 'right' | null {
  const dx = end.x - start.x, dy = Math.abs(end.y - start.y);
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * dy || end.t - start.t >= 400) return null;
  return dx > 0 ? 'right' : 'left';
}

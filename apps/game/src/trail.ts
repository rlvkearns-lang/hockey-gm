/** The page's own trail of screens: pure. The host may not let the address change, so back and forward cannot lean on `history`. */
export type Trail = { list: { where: string; scroll: number; /** A player or prospect page: the page his back link named when it was drawn. */ from?: { hash: string; label: string } | null }[]; at: number };
const CAP = 50;

export const emptyTrail = (): Trail => ({ list: [], at: -1 });

/** A new screen: drops anything ahead of `at`, appends, caps the list. The same screen as the current step changes nothing. No two neighbouring steps are ever the same screen: a visit or a replace that would make them so merges them. */
export function visit(t: Trail, where: string): Trail {
  if (t.list[t.at]?.where === where) return t;
  const list = [...t.list.slice(0, t.at + 1), { where, scroll: 0 }].slice(-CAP);
  return { list, at: list.length - 1 };
}

/** A redirect: the current step becomes `where` (appended when the trail is empty). */
export function replaceTop(t: Trail, where: string): Trail {
  if (t.at < 0) return visit(t, where);
  if (t.list[t.at - 1]?.where === where) return { list: t.list.slice(0, t.at), at: t.at - 1 };
  const list = t.list.slice(0, t.at + 1);
  list[t.at] = { where, scroll: 0 };
  return { list, at: t.at };
}

/** One step along the trail; null at either end. */
export function step(t: Trail, dir: -1 | 1): { trail: Trail; where: string } | null {
  const at = t.at + dir;
  const s = t.list[at];
  if (s === undefined) return null;
  return { trail: { list: t.list, at }, where: s.where };
}

/** The current step's scroll. */
export function remember(t: Trail, scroll: number): Trail {
  const s = t.list[t.at];
  if (s === undefined) return t;
  const list = t.list.slice();
  list[t.at] = { ...s, scroll };
  return { list, at: t.at };
}

/** The screen shown has changed its own address in place (no new screen): its step is renamed, what is ahead is kept, and a neighbour that is now the same screen is merged into it. */
export function rename(t: Trail, where: string): Trail {
  const cur = t.list[t.at];
  if (cur === undefined) return t;
  const list = t.list.slice();
  let at = t.at;
  list[at] = { ...cur, where };
  if (list[at + 1]?.where === where) list.splice(at + 1, 1);
  if (list[at - 1]?.where === where) { list.splice(at - 1, 1); at -= 1; }
  return { list, at };
}

/**
 * A step in direction `dir` has just landed on `t.at`, a screen that no longer exists (it redirects): take that step out.
 * The result is positioned on the step the person is looking at, so the next `step(t, dir)` goes past the hole; steps
 * ahead are kept. Two steps that meet at the hole and are the same screen are merged.
 */
export function dropStep(t: Trail, dir: -1 | 1): Trail {
  const i = t.at;
  if (t.list[i] === undefined) return t;
  const list = t.list.slice(0, i).concat(t.list.slice(i + 1));
  let shown = dir < 0 ? i : i - 1; // where the person stands, in the shortened list
  if (list[i - 1] !== undefined && list[i] !== undefined && list[i - 1]!.where === list[i]!.where) {
    list.splice(shown === i ? i - 1 : i, 1);
    shown = i - 1;
  }
  return { list, at: shown };
}

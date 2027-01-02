/** A prospect in a trade, for the trade screens and his own page: what our staff sees in him and where a quick look at him stands. Another team's prospect only has a look. */
import { lookAt, staffView, type Asset, type LeagueState } from '@hockey/league';
import { monthDay } from './format';
import type { KidMark, LookView } from './protocol';

export function lookOf(st: LeagueState, id: string): LookView | null {
  const at = lookAt(st, id);
  if (at === null) return null;
  // In the summer a scout does one man a day, so the one who is busy is busy for today.
  return at.state === 'can' ? { state: 'can' } : { state: at.state, ...(st.offseason === null && at.back !== undefined ? { back: monthDay(at.back) } : {}) };
}

export function kidMark(st: LeagueState, a: Asset): KidMark | undefined {
  const p = a.kind === 'prospect' ? (st.prospects ?? []).find((x) => x.id === a.id) : undefined;
  if (p === undefined) return undefined;
  const v = staffView(st, p);
  return { id: p.id, name: p.name, stars: v.scouted ? v.stars : null, sure: v.scouted ? v.sure : null, look: lookOf(st, p.id) };
}
/** The marks of every prospect in a deal, both sides. */
export const kidsOf = (st: LeagueState, pieces: readonly Asset[]): KidMark[] => pieces.flatMap((a) => kidMark(st, a) ?? []);

export const scoutName = (st: LeagueState, who: string): string => st.scouts?.find((s) => s.id === who)?.name ?? 'Our scout';

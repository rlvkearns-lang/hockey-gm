import type { LeagueState } from './types';
import { TUNING } from './tuning';

/** Calendar days since opening night, including re-signing and free agency.
 * Medical staff and trade rules share one clock across the summer. */
export function seasonDay(st: LeagueState): number {
  if (st.offseason === null) return st.day;
  const m = st.market;
  if (m === undefined) return st.day;
  const days = m.step === 'resign' ? m.day : m.step === 'fa' ? TUNING.market.resign.days + m.day : m.step === 'done' ? TUNING.market.resign.days + TUNING.market.fa.days : 0;
  return st.day + days;
}

import type { LeagueState } from './types';
import { TUNING } from './tuning';
import { firstYear } from './labels';
import { addDays, dayNumber } from './util';

/** Calendar days since opening night, including re-signing and free agency.
 * Medical staff and trade rules share one clock across the summer. */
export function seasonDay(st: LeagueState): number {
  if (st.offseason === null) return st.day;
  const m = st.market;
  if (m === undefined) return st.day;
  const days = m.step === 'resign' ? m.day : m.step === 'fa' ? TUNING.market.resign.days + m.day : m.step === 'done' ? TUNING.market.resign.days + TUNING.market.fa.days : 0;
  return st.day + days;
}

export type SummerDays = { lottery: string; combine: string; draft: string; draftLast: string; resign: string; freeAgency: string; end: string };

/**
 * The summer's dates, the first day of each step. The draft opens on the last Friday on or before June 24 (rounds 2 to 7 the day after), re-signing follows it and
 * free agency starts July 1. `from`: the last day of the season (the final). A late one pushes the steps after it; none is ever before the one it follows.
 */
export function summerDays(st: Pick<LeagueState, 'season' | 'start'>, from?: number): SummerDays {
  const year = firstYear(st.season) + 1, S = TUNING.summerDates;
  const over = from === undefined ? -Infinity : dayNumber(st.start) + from;
  const last = dayNumber(`${year}-06-${S.draftBy}`);
  // 0 is Sunday; day 0 of the day numbers (1970-01-01) was a Thursday.
  const weekday = (((last + 4) % 7) + 7) % 7;
  const friday = last - ((weekday - 5 + 7) % 7);
  const lottery = Math.max(friday - S.lotteryBefore, over + S.rest);
  const combine = Math.max(friday - S.combineBefore, lottery + 1);
  const draft = Math.max(friday, combine + 1);
  const resign = Math.max(dayNumber(`${year}-07-01`) - TUNING.market.resign.days, draft + 2);
  const freeAgency = resign + TUNING.market.resign.days;
  const on = (n: number): string => addDays('1970-01-01', n);
  return { lottery: on(lottery), combine: on(combine), draft: on(draft), draftLast: on(draft + 1), resign: on(resign), freeAgency: on(freeAgency), end: on(freeAgency + TUNING.market.fa.days) };
}

/** The date it is in the league: the season's day, or the day the summer's step falls on. */
export function calendarDate(st: LeagueState): string {
  if (st.offseason === null) return addDays(st.start, st.day);
  const d = summerDays(st, st.day), m = st.market;
  if (m?.step === 'resign') return addDays(d.resign, Math.max(0, m.day - 1));
  if (m?.step === 'fa') return addDays(d.freeAgency, Math.max(0, m.day - 1));
  if (m?.step === 'done') return d.end;
  const draft = st.draft;
  if (draft === undefined || draft === null) return addDays(st.start, st.day);
  if (draft.done) return d.draftLast;
  if (draft.at > 0) return (draft.picks[draft.at] ?? draft.picks[draft.at - 1])?.round === 1 ? d.draft : d.draftLast;
  if (draft.interviewsClosed) return d.draft;
  return (draft.shown ?? 0) < draft.lottery.length ? d.lottery : d.combine;
}

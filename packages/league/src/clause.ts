/**
 * Clauses in a deal: what a GM can put in an offer (a full no-move, a full no-trade, or a list of teams he can turn down; for the whole deal or its first seasons), what that is worth to
 * the man across the desk, the one he would ask for himself, and the ones the other teams hand out. What he takes is decided in resign-talk.ts and market-gm.ts.
 */
import { streamOf } from './growth';
import { nextSeasonLabel } from './labels';
import { personalityOf } from './makeup';
import { early, upperFor } from './market';
import { askAfterTalks, mayClause, needOf, resignWorth, wantsOf } from './resign-talk';
import { TUNING } from './tuning';
import type { ClauseTerms, ContractYear, GivenClause, LeaguePlayer, LeagueState, Terms } from './types';
import { dayNumber } from './util';
import { todayOf } from './talk';

const C = TUNING.market.clause;
/** The list sizes that come up in a talk, short to long. */
export const LIST_SIZES: readonly number[] = C.sizes;

/** An offer's clause in full (an older save holds only its kind). */
export const clauseTerms = (c: GivenClause): ClauseTerms => (typeof c === 'string' ? { kind: c } : c);
/** The seasons of a deal it covers. */
export const coveredOf = (c: GivenClause, years: number): number => Math.min(years, clauseTerms(c).years ?? years);

/** Throws when a clause cannot be written: an unknown kind, a list without a size or out of bounds, no season covered. */
export function checkClause(c: GivenClause, years: number): void {
  const t = clauseTerms(c), whole = (n: number, lo: number, hi: number): boolean => Number.isInteger(n) && n >= lo && n <= hi;
  if (t.kind !== 'NTC' && t.kind !== 'NMC' && t.kind !== 'M-NTC') throw new Error('No such clause');
  if (t.kind === 'M-NTC' ? !whole(t.list ?? 0, C.least, C.most) : t.list !== undefined) throw new Error(`A list is ${C.least} to ${C.most} teams`);
  if (t.years !== undefined && !whole(t.years, 1, years)) throw new Error('The clause is longer than the deal');
}

/** The seasons of a deal with the clause on the ones it covers. */
export function withClause(years: ContractYear[], given: GivenClause): ContractYear[] {
  const t = clauseTerms(given), n = coveredOf(t, years.length);
  return years.map((y, i) => (i < n ? { ...y, clause: t.kind, ...(t.kind === 'M-NTC' ? { list: t.list! } : {}) } : y));
}

/** Whether this GM has asked him to give his clause up in the last year. */
export const askedToGiveUp = (st: LeagueState, id: string): boolean => {
  const now = dayNumber(todayOf(st));
  return st.trade?.asked?.some((a) => a.id === id && now - dayNumber(a.date) <= TUNING.trade.waive.moodDays) ?? false;
};

/** How much a say in where he plays means to this man (1 is the usual): more to a loyal one, an older one, one who wants years or to stay, and one who has been asked to give it up. */
export function caresFor(st: LeagueState, p: LeaguePlayer): number {
  const wants = wantsOf(st, p);
  const x = 1 + C.loyal * personalityOf(st.seed, p.id).loyal + (p.age >= C.oldAge ? C.old : 0) + (wants.includes('term') ? C.term : 0) + (wants.includes('staying') ? C.staying : 0) + (askedToGiveUp(st, p.id) ? C.asked : 0);
  return Math.max(C.cares[0], Math.min(C.cares[1], x));
}

/** The share of his price a clause takes off in a deal of `years`. */
export function clauseShare(st: LeagueState, p: LeaguePlayer, given: GivenClause, years: number): number {
  const t = clauseTerms(given), full = C.worth[t.kind === 'NMC' ? 'NMC' : 'NTC'];
  return full * (t.kind === 'M-NTC' ? t.list! / C.listOf : 1) * caresFor(st, p) * (coveredOf(t, years) / years);
}

/** Whether a clause is enough of a promise that he will sign for a year less than he wanted: a full one, for the whole deal, to a man it means something to. */
export const buysYear = (st: LeagueState, p: LeaguePlayer, given: GivenClause, years: number): boolean =>
  clauseTerms(given).kind !== 'M-NTC' && coveredOf(given, years) === years && caresFor(st, p) >= 1;

/** The clause he would ask for in his next deal, null for a man who would not bring it up. */
export function clauseHeWants(st: LeagueState, p: LeaguePlayer): ClauseTerms | null {
  if (!mayClause(st, p)) return null;
  const ask = askAfterTalks(st, p), wants = wantsOf(st, p);
  if (ask.capHit < C.asks.from || !(wants.includes('term') || wants.includes('staying') || p.age >= C.asks.age)) return null;
  const share = ask.capHit / upperFor(st) + (askedToGiveUp(st, p.id) ? C.asks.bump : 0);
  if (share >= C.asks.NMC) return { kind: 'NMC' };
  if (share >= C.asks.NTC) return { kind: 'NTC' };
  return { kind: 'M-NTC', list: C.sizes[1 + Math.floor(streamOf(st.seed, p.id, 'market:clause:asks')() * 3)]! };
}

/** From less to more: the clauses that could be put in place of the one offered. */
const ladder = (now: ClauseTerms | null, years: number): ClauseTerms[] => {
  const all: ClauseTerms[] = [...C.sizes.map((list) => ({ kind: 'M-NTC' as const, list })), { kind: 'NTC' }, { kind: 'NMC' }];
  const rank = (c: ClauseTerms): number => (c.kind === 'M-NTC' ? c.list! : c.kind === 'NTC' ? 100 : 101);
  if (now === null) return all;
  // The same clause for the whole deal first, then a bigger one.
  return all.filter((c) => rank(c) > rank(now) || (rank(c) === rank(now) && coveredOf(now, years) < years));
};

/**
 * What he says to an offer that is short on money but close: the clause that would settle it, null when none would or it is not something he would ask for. He asks for a step more than he
 * would settle for when there is one, so a shorter list can still do it.
 */
export function clauseCounter(st: LeagueState, p: LeaguePlayer, terms: Terms, offered: GivenClause | undefined): ClauseTerms | null {
  const settles = (c: ClauseTerms): boolean => resignWorth(st, p, terms, c) >= needOf(st, p, c, terms.years) - 1e-6;
  const want = clauseHeWants(st, p);
  if (want === null) return null;
  const steps = ladder(offered === undefined ? null : clauseTerms(offered), terms.years), at = steps.findIndex(settles);
  if (at < 0) return null;
  const more = steps[at + 1];
  return steps[at]!.kind === 'M-NTC' && more?.kind === 'M-NTC' ? more : steps[at]!;
}

/** The clause another team puts in a deal it signs, null for most: by his share of the cap, as the real contracts go. A full one often turns into a list for the second half of a long deal. */
export function usualClause(st: LeagueState, p: LeaguePlayer, years: ContractYear[]): ContractYear[] {
  const share = years[0]!.capHit / upperFor(st), row = C.usual.find((r) => share < r.under)!, r = streamOf(st.seed, p.id, `market:clause:${years[0]!.season}`);
  const has = r(), kind = r(), size = r(), fades = r();
  if (has >= row.any * (years.length === 1 ? C.oneYear : 1)) return years;
  const clause: ClauseTerms['kind'] = kind < row.NMC ? 'NMC' : kind < row.NMC + row.NTC ? 'NTC' : 'M-NTC', list = C.sizes[Math.min(C.sizes.length - 1, Math.floor(size * C.sizes.length))]!;
  const half = clause !== 'M-NTC' && years.length >= C.fade.years && fades < C.fade.chance ? Math.ceil(years.length / 2) : years.length;
  // None before the season he could be a free agent at his age.
  const from = Math.max(0, TUNING.market.resign.clauseAge - (p.age + 1));
  return years.map((y, i) => (i < from ? y : clause === 'M-NTC' || i >= half ? { ...y, clause: 'M-NTC' as const, list } : { ...y, clause }));
}

const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** A clause as it is said in a sentence: "a ten-team list for the first three years". */
export function clauseSaid(given: GivenClause, years: number): string {
  const t = clauseTerms(given), n = coveredOf(t, years), list = NUMBERS[t.list ?? 0]!;
  const what = t.kind === 'NMC' ? 'a full no-move' : t.kind === 'NTC' ? 'a full no-trade' : `${/^(eight|eleven|eighteen)/.test(list) ? 'an' : 'a'} ${list}-team no-trade list`;
  return n === years ? what : n === 1 ? `${what} for the first year` : `${what} for the first ${NUMBERS[n]} years`;
}

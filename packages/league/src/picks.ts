/**
 * Owned draft picks (leagues with trades): a record for every pick of the next three drafts, seven rounds, every team. `original` is the team whose finish
 * places the pick, `owner` the team that uses it. They start from the real owners (packages/data/picks.json), `draftOrder` reads them, and the roll after
 * each draft drops that year and adds a new third year, every pick owned by its original team. Nothing here draws from a stream.
 */
import { draftYear } from './draft';
import { TUNING } from './tuning';
import type { LeagueState, OwnedPick, PicksFile } from './types';

const ROUNDS = TUNING.draft.rounds;
const YEARS = 3;

const order = (a: OwnedPick, b: OwnedPick): number => a.year - b.year || a.round - b.round || (a.original < b.original ? -1 : a.original > b.original ? 1 : 0);
const keyOf = (year: number, round: number, original: string): string => `${year}/${round}/${original}`;

/** The picks of the drafts of `draftYear(st)` and the two after, sorted by year, round, original: the file's owner where it has one, else the original team. */
export function startPicks(st: Pick<LeagueState, 'season' | 'clubs'>, file: PicksFile | undefined): OwnedPick[] {
  const first = draftYear(st);
  const owners = new Map((file?.picks ?? []).map((p) => [keyOf(p.year, p.round, p.original), p.owner] as const));
  const ids = new Set(st.clubs.map((c) => c.id));
  const picks: OwnedPick[] = [];
  for (let year = first; year < first + YEARS; year++) for (let round = 1; round <= ROUNDS; round++) for (const c of st.clubs) {
    const owner = owners.get(keyOf(year, round, c.id)) ?? c.id;
    if (!ids.has(owner)) throw new Error(`the picks file gives ${year} round ${round} of ${c.id} to ${owner}, who is not in the league`);
    picks.push({ year, round, original: c.id, owner });
  }
  return picks.sort(order);
}

/** Who uses the pick. Throws when there is no such pick among the owned ones (a year not held, or a team not in the league). */
export function ownerOf(st: LeagueState, year: number, round: number, original: string): string {
  const p = st.trade?.picks.find((x) => x.year === year && x.round === round && x.original === original);
  if (p === undefined) throw new Error(`no pick: ${year} round ${round} of ${original}`);
  return p.owner;
}

/** The picks a team owns, in the order of the list. */
export function picksOf(st: LeagueState, clubId: string): OwnedPick[] {
  return (st.trade?.picks ?? []).filter((p) => p.owner === clubId);
}

/** After a draft: the picks of that year (and any earlier one) are dropped and the new third year is added, every pick owned by its original team. */
export function rollPicks(st: LeagueState): LeagueState {
  if (st.trade === undefined) return st;
  const drafted = st.draft?.year ?? Math.min(...st.trade.picks.map((p) => p.year));
  const kept = st.trade.picks.filter((p) => p.year > drafted);
  const last = Math.max(drafted, ...kept.map((p) => p.year));
  const added: OwnedPick[] = [];
  for (let year = last + 1; year <= drafted + YEARS; year++) for (let round = 1; round <= ROUNDS; round++) for (const c of st.clubs) added.push({ year, round, original: c.id, owner: c.id });
  return { ...st, trade: { ...st.trade, picks: [...kept, ...added.sort(order)] } };
}

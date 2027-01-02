/**
 * The teams on a man's no-trade list (a modified clause). He writes it once a season, and it is his: a man who is settled here blocks the teams most likely to call about him, a man who
 * wants to win blocks the ones that lose, most put a team or two of their own division on it, and the rest is his own business. It is kept in the state (`trade.lists`) from the day the
 * season's clauses count until the next season's do, so a winning streak does not rewrite it; a man without one there reads as he would write it today.
 */
import { streamOf } from './growth';
import { personalityOf } from './makeup';
import { firstSeasonOf } from './market';
import { directionIn } from './trade-value';
import { TUNING } from './tuning';
import type { ClubState, LeaguePlayer, LeagueState } from './types';

const L = TUNING.trade.list;
/** Why a team is on his list: it loses, it is a team he has played against all his career in his division, it is one that would come for him and he wants to stay, or his own reasons. */
export type ListWhy = 'losing' | 'rival' | 'stay' | 'own';

const homeOf = (st: LeagueState, id: string): ClubState | undefined => st.clubs.find((c) => c.players.some((p) => p.id === id));

/** The clause year that counts now (trade.ts `clauseOf` reads the same one). */
export const clauseYear = (st: LeagueState, p: LeaguePlayer) => p.contract?.years.find((y) => y.season === firstSeasonOf(st));
const partial = (clause: string | null | undefined): boolean => clause === 'M-NTC' || clause === 'M-NMC';
/** How many teams he may name this season; 0 for a man without a list. */
export function listSize(st: LeagueState, p: LeaguePlayer): number {
  const y = clauseYear(st, p);
  return partial(y === undefined ? p.contract?.clause : y.clause) ? y?.list ?? TUNING.trade.deal.noGo : 0;
}

/** The last season of the deal he is playing on (a deal signed ahead does not change the list he handed in). */
const dealEnd = (p: LeaguePlayer, season: string): string => { const c = p.contract; return c === null ? '' : c.ext !== undefined && season < c.ext ? c.years.filter((y) => y.season < c.ext!).at(-1)?.season ?? c.through : c.through; };

/** Settled men use the list to stay; the others use it to keep off a bad team. */
function stays(st: LeagueState, p: LeaguePlayer, home: ClubState | undefined): boolean {
  const me = personalityOf(st.seed, p.id), lost = home !== undefined && directionIn(st, home.id) === 'rebuilding';
  return L.loyal * me.loyal - (lost ? L.lost : 0) > L.team * me.team + (p.age >= L.ringAge ? L.ring : 0);
}

/** Every other team, the one he wants least first, with what put it there. */
function ranked(st: LeagueState, p: LeaguePlayer): { id: string; why: ListWhy; x: number }[] {
  const home = homeOf(st, p.id), stay = stays(st, p, home), r = streamOf(st.seed, p.id, 'trade:list:' + dealEnd(p, firstSeasonOf(st)));
  return st.clubs.map((c) => c.id).sort().map((id) => {
    const club = st.clubs.find((c) => c.id === id)!, d = directionIn(st, id), own = L.own * r();
    const record = (stay ? L.stay : L.win)[d], rival = home !== undefined && club.division === home.division ? L.rival : 0;
    const why: ListWhy = own >= record && own >= rival ? 'own' : rival > record ? 'rival' : stay ? 'stay' : 'losing';
    return { id, why, x: own + record + rival };
  }).filter((t) => t.id !== home?.id).sort((a, b) => b.x - a.x || (a.id < b.id ? -1 : 1));
}

/** The list as he would write it today. */
export const writeList = (st: LeagueState, p: LeaguePlayer): string[] => ranked(st, p).slice(0, listSize(st, p)).map((t) => t.id).sort();

/** His list this season: the one he handed in, else as he would write it today. */
export function listOf(st: LeagueState, p: LeaguePlayer): string[] {
  const n = listSize(st, p);
  if (n === 0) return [];
  const l = st.trade?.lists, kept = l?.season === firstSeasonOf(st) ? l.by[p.id] : undefined;
  return kept !== undefined && kept.through === dealEnd(p, l!.season) && kept.teams.length === n ? kept.teams : writeList(st, p);
}

/** Why that team is on it. */
export const listWhy = (st: LeagueState, p: LeaguePlayer, team: string): ListWhy => ranked(st, p).find((t) => t.id === team)?.why ?? 'own';

/** Every man with a list hands it in for the season whose clauses count now; one already in stays as it is. */
export function handInLists(st: LeagueState): LeagueState {
  if (st.trade === undefined) return st;
  const season = firstSeasonOf(st), old = st.trade.lists?.season === season ? st.trade.lists.by : {}, by: typeof old = {};
  let fresh = st.trade.lists?.season !== season;
  for (const c of st.clubs) for (const p of c.players) {
    const n = p.expiring === true ? 0 : listSize(st, p);
    if (n === 0) continue;
    const had = old[p.id], through = dealEnd(p, season);
    if (had !== undefined && had.through === through && had.teams.length === n) { by[p.id] = had; continue; }
    by[p.id] = { through, teams: writeList(st, p) };
    fresh = true;
  }
  return fresh ? { ...st, trade: { ...st.trade, lists: { season, by } } } : st;
}

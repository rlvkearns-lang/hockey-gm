import { firstYear } from './labels';
import { todayOf } from './talk';
import type { LeagueState, TradeRecord, YearMoves } from './types';
import { addDays, dayNumber } from './util';

export type Transfer = { season: string; date: string; from: string; to: string };

// The yearbook keeps only selected trades. The same transaction may
// appear there and in the rolling log with the skater on either side.
export function transfers(st: LeagueState, player: { id: string; name: string }, since: string, through = todayOf(st)) {
  const moves = new Map<string, Transfer>();
  const archived = new Set<string>();
  function read(deal: YearMoves['trades'][number], season: string, live?: TradeRecord) {
    if (!Array.isArray(deal?.gives) || !Array.isArray(deal.gets)) return false;
    const sent = deal.gives.filter(a => a?.kind === 'player' && a.id === player.id);
    const received = deal.gets.filter(a => a?.kind === 'player' && a.id === player.id);
    if (!sent.length && !received.length) return true;
    const { date } = deal, year = firstYear(season);
    // Last summer's trades belong to the prior season and share its
    // closing day. Their stamp needn't match this year's schedule.
    if (year < firstYear(st.season) && typeof date === 'string' && date < since && addDays(date, 0) === date) return true;
    if (typeof date !== 'string' || addDays(date, 0) !== date || season !== `${year}-${String(year + 1).slice(-2)}`
      || date < `${year}-07-01` || date >= `${year + 1}-07-01` || date > todayOf(st)) return false;
    if (date < since || date > through) return true;
    if (sent.length + received.length !== 1 || (sent[0] ?? received[0])?.text !== player.name) return false;
    const [from, to] = sent.length ? [deal.from, deal.to] : [deal.to, deal.from];
    if (from === to || !st.clubs.some(c => c.id === from) || !st.clubs.some(c => c.id === to)) return false;
    if (live && (!Number.isSafeInteger(live.day) || live.day < 0 || live.day >= 366
      || (season === st.season && (addDays(st.start, live.day) !== date || (live.step && live.step !== 'season')))
      || (live.step === 'season' && live.stamp !== undefined && live.stamp !== live.day))) return false;
    const earlier = moves.get(date);
    if (earlier && (live || archived.has(date) || earlier.from !== from || earlier.to !== to)) return false;
    if (!live) archived.add(date);
    moves.set(date, { season, date, from, to });
    return true;
  }
  for (const d of st.trade?.done ?? []) if (!d || !read(d, d.season, d)) return;
  for (const h of st.history) {
    if (firstYear(h.season) + 1 < Number(since.slice(0, 4))) continue;
    for (const d of h.moves?.trades ?? []) if (!read(d, h.season)) return;
  }
  return [...moves.values()].sort((a, b) => a.date < b.date ? -1 : 1);
}

/** First possible day of this stint, -1 if already here on opening night,
 * Infinity if disputed. A legacy save can lack its acquisition marker.
 * Neither a scratch nor shared shifts may be inferred before his arrival. */
export function arrivalDay(st: LeagueState, player: { id: string; name: string }): number {
  const marker = st.trade?.got?.[player.id];
  const moves = transfers(st, player, st.start);
  if (!moves) return Infinity;
  const latest = moves.at(-1);
  if (latest && latest.to !== st.userClub) return Infinity;
  if (marker?.season !== st.season) return latest ? dayNumber(latest.date) - dayNumber(st.start) : -1;
  if (!Number.isSafeInteger(marker.day) || marker.day < 0 || marker.day > st.day
    || (latest && (marker.from !== latest.from || latest.date !== addDays(st.start, marker.day)))) return Infinity;
  return marker.day;
}

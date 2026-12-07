/**
 * The playoffs. NHL format when the clubs fit it (two conferences of two divisions, three clubs or more a division):
 * the top three of each division and two wild cards a conference; in each conference the division winner with the
 * better record meets the second wild card, the other winner the first; second plays third in each division; the
 * division brackets meet in the second round, the conference winners in the final. Otherwise the top sixteen by the
 * league order (or the largest power of two that fits), seeded 1 v 16, 8 v 9, ... in a fixed bracket.
 *
 * Best of seven, 2-2-1-1-1: the higher club is at home in games 1, 2, 5 and 7. In the first round the higher club is the
 * division winner (or the second-placed club; in the top-sixteen format the better seed); later, the one higher in the
 * regular-season order. Games are scheduled one at a time: each series' next game TUNING.playoffGap days after its last,
 * each round TUNING.playoffGap days after the last game of the one before (all series of a round together).
 */
import { leagueOrder, nhlStructure, bracketSize } from './standings';
import { TUNING } from './tuning';
import type { GameSlot, LeagueState, NewsItem, PlayoffState, Series } from './types';
import { addDays } from './util';

const HIGH_HOME = [true, true, false, false, true, false, true];

const newSeries = (id: string, round: number, conference: string | null, high: string, low: string, highSeed: string, lowSeed: string): Series =>
  ({ id, round, conference, high, low, highSeed, lowSeed, winsHigh: 0, winsLow: 0, games: [], winner: null });

/** The bracket and the first round's series, from the final regular-season standings. */
export function seedPlayoffs(state: LeagueState): PlayoffState {
  const order = leagueOrder(state);
  const club = new Map(state.clubs.map((c) => [c.id, c]));
  const nhl = nhlStructure(state.clubs);
  const series: Series[] = [];
  if (nhl !== null) {
    const confs = [...nhl.keys()].sort();
    const qualifiers: string[] = [];
    for (const conf of confs) {
      const [da, db] = nhl.get(conf)!;
      const inConf = order.filter((id) => club.get(id)!.conference === conf);
      const top = (div: string) => inConf.filter((id) => club.get(id)!.division === div).slice(0, 3);
      const A = top(da), B = top(db);
      const wc = inConf.filter((id) => !A.includes(id) && !B.includes(id)).slice(0, 2);
      // The better division winner meets the second wild card.
      const aBetter = order.indexOf(A[0]!) < order.indexOf(B[0]!);
      const [wcA, wcB] = aBetter ? [wc[1]!, wc[0]!] : [wc[0]!, wc[1]!];
      const lA = da.slice(0, 1).toUpperCase(), lB = db.slice(0, 1).toUpperCase();
      const k = series.length;
      series.push(newSeries(`R1-${k + 1}`, 1, conf, A[0]!, wcA, `${lA}1`, aBetter ? 'WC2' : 'WC1'));
      series.push(newSeries(`R1-${k + 2}`, 1, conf, A[1]!, A[2]!, `${lA}2`, `${lA}3`));
      series.push(newSeries(`R1-${k + 3}`, 1, conf, B[0]!, wcB, `${lB}1`, aBetter ? 'WC1' : 'WC2'));
      series.push(newSeries(`R1-${k + 4}`, 1, conf, B[1]!, B[2]!, `${lB}2`, `${lB}3`));
      qualifiers.push(...A, ...B, ...wc);
    }
    return { format: 'nhl', round: 1, rounds: 4, series, order: order.filter((id) => qualifiers.includes(id)), champion: null };
  }
  const k = bracketSize(order.length);
  let seeds = [1];
  while (seeds.length < k) { const size = seeds.length * 2; seeds = seeds.flatMap((s) => [s, size + 1 - s]); }
  for (let i = 0; i < seeds.length; i += 2) {
    const a = seeds[i]!, b = seeds[i + 1]!;
    series.push(newSeries(`R1-${i / 2 + 1}`, 1, null, order[a - 1]!, order[b - 1]!, String(a), String(b)));
  }
  return { format: 'top16', round: 1, rounds: Math.round(Math.log2(k)), series, order: order.slice(0, k), champion: null };
}

/** The next game of `s` on `day`. */
export function nextGame(s: Series, day: number, start: string, idPrefix = ''): GameSlot {
  const n = s.games.length + 1;
  const highHome = HIGH_HOME[n - 1]!;
  const id = `${idPrefix}${s.id}-G${n}`;
  s.games.push(id);
  return { id, day, date: addDays(start, day), home: highHome ? s.high : s.low, away: highHome ? s.low : s.high, round: s.round, series: s.id };
}

export const roundOf = (p: PlayoffState, r: number) => p.series.filter((s) => s.round === r);

/** Records a played playoff game in its series. */
export function scoreSeries(p: PlayoffState, slot: GameSlot, winner: string): Series {
  const s = p.series.find((x) => x.id === slot.series)!;
  if (winner === s.high) s.winsHigh++; else s.winsLow++;
  if (s.winsHigh === 4) s.winner = s.high;
  if (s.winsLow === 4) s.winner = s.low;
  return s;
}

/**
 * After a playoff day: the next game of each open series, or the next round, or the champion. Returns the new slots
 * and news. Mutates `p`.
 */
export function advance(p: PlayoffState, day: number, start: string, name: (id: string) => string, idPrefix = ''): { slots: GameSlot[]; news: Omit<NewsItem, 'day' | 'date'>[] } {
  const slots: GameSlot[] = [];
  const news: Omit<NewsItem, 'day' | 'date'>[] = [];
  const current = roundOf(p, p.round);
  if (current.some((s) => s.winner === null)) {
    // Every open series has its last game played (they move together); schedule the next.
    for (const s of current) if (s.winner === null) slots.push(nextGame(s, day + TUNING.playoffGap, start, idPrefix));
    return { slots, news };
  }
  if (p.round === p.rounds) {
    p.champion = current[0]!.winner;
    news.push({ kind: 'champion', text: `${name(p.champion!)} win the championship`, club: p.champion! });
    return { slots, news };
  }
  const rank = (id: string) => p.order.indexOf(id);
  p.round++;
  for (let j = 0; j < current.length; j += 2) {
    const a = current[j]!, b = current[j + 1]!;
    const x = a.winner!, y = b.winner!;
    const [high, low] = rank(x) <= rank(y) ? [x, y] : [y, x];
    const seedOf = (id: string, s: Series) => (id === s.high ? s.highSeed : s.lowSeed);
    const sx = seedOf(x, a), sy = seedOf(y, b);
    const conf = p.format === 'nhl' && p.round < p.rounds ? a.conference : null;
    const s = newSeries(`R${p.round}-${j / 2 + 1}`, p.round, conf, high, low, high === x ? sx : sy, high === x ? sy : sx);
    p.series.push(s);
    slots.push(nextGame(s, day + TUNING.playoffGap, start, idPrefix));
  }
  return { slots, news };
}

/** The first games of the first round. */
export function firstGames(p: PlayoffState, day: number, start: string, idPrefix = ''): GameSlot[] {
  return roundOf(p, 1).map((s) => nextGame(s, day, start, idPrefix));
}

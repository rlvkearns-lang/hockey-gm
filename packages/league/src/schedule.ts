/**
 * A generated schedule for any number of clubs (two or more), used when the league file has none.
 *
 * Who meets whom: the circle method (round robin) in a seeded club order, repeated, so every pair meets as evenly as the
 * count allows. With an even club count `games` rounds give every club exactly `games` games. With an odd count a ghost
 * club gives one bye a round: whole cycles of n rounds give n-1 games each; a partial cycle of `rem` rounds leaves the
 * `rem` clubs that had a bye in it one short, and they are paired off on one extra day (rem is even, since an odd club
 * count needs an even `games`).
 *
 * When: each round's games are split over two days (a club plays every other day, about NHL length), so no club plays
 * twice on a day. Home and away: each pair's meetings alternate (chronologically, the first host drawn); the odd meeting
 * of a pair that meets an odd number of times is oriented along an Euler circuit of those meetings, so every club is at
 * home in half its games, plus or minus one. Divisions and conferences are not weighted (a later refinement).
 */
import { TUNING } from './tuning';
import type { GameSlot } from './types';
import { addDays, rng } from './util';

type Club = { id: string; conference: string; division: string };

/** Round r of the circle method over m slots (m even): index pairs. */
function circleRound(m: number, r: number): [number, number][] {
  const k = r % (m - 1);
  const at = (j: number) => (j === 0 ? 0 : 1 + ((j - 1 + k) % (m - 1)));
  const out: [number, number][] = [];
  for (let j = 0; j < m / 2; j++) out.push([at(j), at(m - 1 - j)]);
  return out;
}

/** Orients each edge so every vertex's out-degree and in-degree differ by at most one (Euler circuits). Returns flip flags. */
function balance(n: number, edges: [number, number][]): boolean[] {
  const flip = new Array<boolean>(edges.length).fill(false);
  const all: [number, number][] = [...edges];
  const deg = new Array<number>(n + 1).fill(0);
  for (const [a, b] of edges) { deg[a]!++; deg[b]!++; }
  for (let v = 0; v < n; v++) if (deg[v]! % 2 === 1) all.push([v, n]);
  const adj: number[][] = Array.from({ length: n + 1 }, () => []);
  all.forEach(([a, b], i) => { adj[a]!.push(i); adj[b]!.push(i); });
  const used = new Array<boolean>(all.length).fill(false);
  const ptr = new Array<number>(n + 1).fill(0);
  for (let s = 0; s <= n; s++) {
    // Walk from s using unused edges; each step leaves the current vertex, so in = out at every vertex of the circuit.
    const stack = [s];
    while (stack.length > 0) {
      const v = stack[stack.length - 1]!;
      while (ptr[v]! < adj[v]!.length && used[adj[v]![ptr[v]!]!]) ptr[v]!++;
      if (ptr[v]! === adj[v]!.length) { stack.pop(); continue; }
      const e = adj[v]![ptr[v]!]!;
      used[e] = true;
      const [a, b] = all[e]!;
      const to = a === v ? b : a;
      if (e < edges.length) flip[e] = a !== v; // edge stored as [home, away]: oriented v -> to means v at home
      stack.push(to);
    }
  }
  return flip;
}

export function generateSchedule(clubs: Club[], seed: number, games = 84, opts: { start?: string } = {}): GameSlot[] {
  const n = clubs.length;
  if (n < 2) throw new Error(`a schedule needs at least two teams (got ${n})`);
  if (!Number.isInteger(games) || games < 1) throw new Error(`games must be a positive integer (got ${games})`);
  if (n % 2 === 1 && games % 2 === 1) throw new Error(`${n} teams cannot each play ${games} games (an odd count times an odd count)`);
  const rand = rng(seed);
  const order = clubs.map((c) => c.id);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }

  const odd = n % 2 === 1;
  const m = odd ? n + 1 : n;
  let rounds: number;
  let extra: [number, number][] = [];
  if (!odd) rounds = games;
  else {
    const k = Math.floor(games / (n - 1)), rem = games - k * (n - 1);
    rounds = k * n + rem;
    // The clubs with a bye in the partial cycle play each other once more.
    const byes: number[] = [];
    for (let r = k * n; r < rounds; r++) for (const [a, b] of circleRound(m, r)) { if (a === n) byes.push(b); if (b === n) byes.push(a); }
    for (let i = 0; i + 1 < byes.length; i += 2) extra.push([byes[i]!, byes[i + 1]!]);
  }

  const edges: [number, number][] = [];
  const days: number[] = [];
  let day = 0;
  for (let r = 0; r < rounds; r++) {
    const g = circleRound(m, r).filter(([a, b]) => a < n && b < n);
    for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [g[i], g[j]] = [g[j]!, g[i]!]; }
    const split = g.length >= 2 ? Math.ceil(g.length / 2) : g.length;
    g.forEach((e, i) => { edges.push(e); days.push(day + (i < split ? 0 : 1)); });
    day += g.length >= 2 ? 2 : 1;
  }
  for (const e of extra) { edges.push(e); days.push(day); }

  // Home and away: each pair alternates; the odd meetings are balanced along Euler circuits.
  const home = new Array<number>(edges.length).fill(-1);
  const byPair = new Map<string, number[]>();
  edges.forEach(([a, b], i) => { const k = a < b ? `${a}-${b}` : `${b}-${a}`; const l = byPair.get(k); if (l) l.push(i); else byPair.set(k, [i]); });
  const free: number[] = [];
  for (const list of byPair.values()) {
    const [a, b] = edges[list[0]!]!;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const first = rand() < 0.5;
    const paired = list.length - (list.length % 2);
    for (let i = 0; i < paired; i++) home[list[i]!] = (i % 2 === 0) === first ? lo : hi;
    if (list.length % 2 === 1) free.push(list[list.length - 1]!);
  }
  const freeEdges = free.map((i) => edges[i]!);
  const flips = balance(n, freeEdges);
  free.forEach((i, k) => { const [a, b] = edges[i]!; home[i] = flips[k] ? b : a; });

  const start = opts.start ?? TUNING.defaultStart;
  const idx = edges.map((_, i) => i).sort((x, y) => days[x]! - days[y]! || x - y);
  const width = String(idx.length).length;
  return idx.map((i, k) => {
    const [a, b] = edges[i]!;
    const h = home[i]!, aw = h === a ? b : a;
    return { id: `G${String(k + 1).padStart(width, '0')}`, day: days[i]!, date: addDays(start, days[i]!), home: order[h]!, away: order[aw]! };
  });
}

/** The real schedule from the league file: day numbers from its first date. */
export function scheduleFromFile(games: { id: string; date: string; home: string; away: string }[], dayOf: (date: string) => number): GameSlot[] {
  return games
    .map((g) => ({ id: g.id, day: dayOf(g.date), date: g.date, home: g.home, away: g.away }))
    .sort((a, b) => a.day - b.day || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

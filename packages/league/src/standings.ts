/**
 * Regular-season standings, NHL rules: 2 points a win, 1 for an overtime or shootout loss. Order: points, then fewer
 * games played (the better points percentage), regulation wins, regulation plus overtime wins, total wins, head-to-head
 * points among the tied clubs (all their meetings), goal difference, goals for, then the club id (so the order is total).
 * The league order is computed once; conference and division orders are its subsets (the head-to-head step is taken
 * among all clubs tied at league level, a simplification for ties that span divisions).
 *
 * Places: with two conferences of two divisions each (three clubs or more a division), the top three of each division
 * and two wild cards a conference (the NHL format); otherwise the top sixteen by the league order (fewer when there are
 * fewer clubs: the largest power of two that fits).
 */
import type { ClubRecord, ClubState, LeagueState, StandingRow } from './types';

export const emptyRecord = (): ClubRecord => ({ gp: 0, w: 0, l: 0, otl: 0, rw: 0, row: 0, gf: 0, ga: 0, homeW: 0, homeL: 0, homeOtl: 0, awayW: 0, awayL: 0, awayOtl: 0, last: '' });
export const points = (r: ClubRecord) => 2 * r.w + r.otl;

/** The NHL structure: conference -> its two divisions, or null when the clubs do not fit it. */
export function nhlStructure(clubs: Pick<ClubState, 'id' | 'conference' | 'division'>[]): Map<string, [string, string]> | null {
  const conf = new Map<string, Map<string, number>>();
  for (const c of clubs) {
    const d = conf.get(c.conference) ?? new Map<string, number>();
    d.set(c.division, (d.get(c.division) ?? 0) + 1);
    conf.set(c.conference, d);
  }
  if (conf.size !== 2) return null;
  const out = new Map<string, [string, string]>();
  for (const [name, divs] of conf) {
    if (divs.size !== 2) return null;
    let total = 0;
    for (const n of divs.values()) { if (n < 3) return null; total += n; }
    if (total < 8) return null;
    out.set(name, [...divs.keys()].sort() as [string, string]);
  }
  return out;
}

/** How many clubs the top-sixteen format takes from `n`: 16, or the largest power of two not above n. */
export function bracketSize(n: number): number {
  let s = 1;
  while (s * 2 <= Math.min(16, n)) s *= 2;
  return s;
}

/** The league order (best first) of club ids under the tie-breakers above. */
export function leagueOrder(state: LeagueState): string[] {
  const rec = (id: string) => state.records[id]!;
  const keys = (id: string) => { const r = rec(id); return [points(r), -r.gp, r.rw, r.row, r.w]; };
  const cmpKeys = (a: string, b: string) => { const x = keys(a), y = keys(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i]! - x[i]!; return 0; };
  const ids = state.clubs.map((c) => c.id).sort((a, b) => cmpKeys(a, b) || (a < b ? -1 : a > b ? 1 : 0));
  // Runs still tied: head-to-head points among them, goal difference, goals for, id.
  const out: string[] = [];
  for (let i = 0; i < ids.length; ) {
    let j = i + 1;
    while (j < ids.length && cmpKeys(ids[i]!, ids[j]!) === 0) j++;
    const run = ids.slice(i, j);
    if (run.length > 1) {
      const h2h = headToHead(state, run);
      run.sort((a, b) => h2h.get(b)! - h2h.get(a)! || (rec(b).gf - rec(b).ga) - (rec(a).gf - rec(a).ga) || rec(b).gf - rec(a).gf || (a < b ? -1 : 1));
    }
    out.push(...run);
    i = j;
  }
  return out;
}

/** Points each of `ids` took in regular-season games among them. */
function headToHead(state: LeagueState, ids: string[]): Map<string, number> {
  const set = new Set(ids);
  const pts = new Map(ids.map((id) => [id, 0]));
  for (const s of state.schedule) {
    if (s.round !== undefined || !set.has(s.home) || !set.has(s.away)) continue;
    const g = state.results[s.id];
    if (g === undefined) continue;
    const r = g.result;
    const win = r.winner === 'home' ? s.home : s.away, lose = r.winner === 'home' ? s.away : s.home;
    pts.set(win, pts.get(win)! + 2);
    if (r.decidedIn !== 'regulation') pts.set(lose, pts.get(lose)! + 1);
  }
  return pts;
}

/** Each club's place if the season ended now. */
export function places(state: LeagueState, order = leagueOrder(state)): Map<string, { place: StandingRow['place']; wildcardRank: number | null }> {
  const out = new Map<string, { place: StandingRow['place']; wildcardRank: number | null }>();
  const club = new Map(state.clubs.map((c) => [c.id, c]));
  const nhl = nhlStructure(state.clubs);
  if (nhl === null) {
    const k = bracketSize(order.length);
    order.forEach((id, i) => out.set(id, { place: i < k ? 'top16' : null, wildcardRank: null }));
    return out;
  }
  for (const [conf] of nhl) {
    const inConf = order.filter((id) => club.get(id)!.conference === conf);
    const divCount = new Map<string, number>();
    const rest: string[] = [];
    for (const id of inConf) {
      const d = club.get(id)!.division;
      const n = divCount.get(d) ?? 0;
      divCount.set(d, n + 1);
      if (n < 3) out.set(id, { place: 'division', wildcardRank: null });
      else rest.push(id);
    }
    rest.forEach((id, i) => out.set(id, { place: i < 2 ? 'wildcard' : null, wildcardRank: i + 1 }));
  }
  return out;
}

const wlo = (w: number, l: number, o: number) => `${w}-${l}-${o}`;

export function standings(state: LeagueState): StandingRow[] {
  const order = leagueOrder(state);
  const pl = places(state, order);
  const club = new Map(state.clubs.map((c) => [c.id, c]));
  const confRank = new Map<string, number>(), divRank = new Map<string, number>();
  const confN = new Map<string, number>(), divN = new Map<string, number>();
  for (const id of order) {
    const c = club.get(id)!;
    confN.set(c.conference, (confN.get(c.conference) ?? 0) + 1); confRank.set(id, confN.get(c.conference)!);
    const dk = `${c.conference}/${c.division}`;
    divN.set(dk, (divN.get(dk) ?? 0) + 1); divRank.set(id, divN.get(dk)!);
  }
  return order.map((id, i) => {
    const c = club.get(id)!, r = state.records[id]!;
    const ten = r.last.slice(-10);
    const lastChar = r.last[r.last.length - 1];
    let streak = '';
    if (lastChar !== undefined) { let k = r.last.length - 1; while (k > 0 && r.last[k - 1] === lastChar) k--; streak = `${lastChar === 'O' ? 'OT' : lastChar}${r.last.length - k}`; }
    const pts = points(r);
    return {
      club: id, name: c.name, conference: c.conference, division: c.division,
      gp: r.gp, w: r.w, l: r.l, otl: r.otl, pts, pointsPct: r.gp === 0 ? 0 : pts / (2 * r.gp),
      rw: r.rw, row: r.row, gf: r.gf, ga: r.ga, diff: r.gf - r.ga,
      home: wlo(r.homeW, r.homeL, r.homeOtl), away: wlo(r.awayW, r.awayL, r.awayOtl),
      last10: wlo([...ten].filter((x) => x === 'W').length, [...ten].filter((x) => x === 'L').length, [...ten].filter((x) => x === 'O').length),
      streak,
      leagueRank: i + 1, conferenceRank: confRank.get(id)!, divisionRank: divRank.get(id)!,
      place: pl.get(id)!.place, wildcardRank: pl.get(id)!.wildcardRank,
    };
  });
}

/**
 * Clubs certain of a playoff place ('in') or certain to miss ('out') whatever happens in their remaining regular-season
 * games (null: still open). Sufficient conditions only, so it never claims what is not settled:
 * - NHL format: a club misses only with at least three division rivals and two more wild-card rivals above it, so it is
 *   in when fewer than five conference rivals can still reach its points; it is out when at least three division rivals
 *   already have more points than it can reach and, beyond the three of each division that could take its places, two
 *   more conference rivals do too.
 * - Top-sixteen format: in when fewer than k clubs can reach its points; out when k clubs already have more than it can.
 */
export function playoffCertainty(state: LeagueState): Map<string, 'in' | 'out' | null> {
  const left = new Map(state.clubs.map((c) => [c.id, 0]));
  for (const s of state.schedule) {
    if (s.round !== undefined || s.day < state.day || state.results[s.id] !== undefined) continue;
    left.set(s.home, left.get(s.home)! + 1);
    left.set(s.away, left.get(s.away)! + 1);
  }
  const now = new Map(state.clubs.map((c) => [c.id, points(state.records[c.id]!)]));
  const max = new Map(state.clubs.map((c) => [c.id, now.get(c.id)! + 2 * left.get(c.id)!]));
  const out = new Map<string, 'in' | 'out' | null>();
  const nhl = nhlStructure(state.clubs);
  for (const c of state.clubs) {
    const P = now.get(c.id)!, M = max.get(c.id)!;
    const rivals = state.clubs.filter((x) => x.id !== c.id && (nhl === null || x.conference === c.conference));
    const canReach = rivals.filter((x) => max.get(x.id)! >= P).length;
    const surelyAbove = rivals.filter((x) => now.get(x.id)! > M);
    let status: 'in' | 'out' | null = null;
    if (nhl === null) {
      const k = bracketSize(state.clubs.length);
      if (canReach < k) status = 'in';
      else if (surelyAbove.length >= k) status = 'out';
    } else {
      if (canReach < 5) status = 'in';
      else {
        const a = surelyAbove.filter((x) => x.division === c.division).length;
        const b = surelyAbove.length - a;
        if (a >= 3 && (a - 3) + Math.max(0, b - 3) >= 2) status = 'out';
      }
    }
    out.set(c.id, status);
  }
  return out;
}

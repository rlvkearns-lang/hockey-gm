/**
 * Player totals: running sums added game by game (never recomputed from old box scores), and the lines a stats page
 * shows, derived from them. Playoff overtime losses are plain losses (the sim already gives 'L' in the playoffs).
 */
import type { SimResult } from '@hockey/sim';
import type { GoaliePart, GoalieSums, GoalieTotal, LeaguePlayer, LeagueState, SkaterPart, SkaterSums, SkaterTotal, StatBook } from './types';

export const emptyBook = (): StatBook => ({ skaters: {}, goalies: {} });

const newSkater = (club: string): SkaterSums => ({ club, gp: 0, g: 0, a: 0, pm: 0, pim: 0, fights: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 0, toiPp: 0, toiSh: 0 });
const newGoalie = (club: string): GoalieSums => ({ club, gp: 0, gs: 0, w: 0, l: 0, otl: 0, ga: 0, sa: 0, sv: 0, so: 0, toi: 0 });

/** Adds one game to `book` (mutates it). `club` maps a side to its club id. */
export function addGame(book: StatBook, r: SimResult, club: { home: string; away: string }, playoff: boolean): void {
  for (const l of r.skaters) {
    const s = (book.skaters[l.id] ??= newSkater(club[l.side]));
    s.gp++; s.g += l.goals; s.a += l.assists; s.pm += l.plusMinus; s.pim += l.pim; s.fights = (s.fights ?? 0) + l.fights;
    s.ppg += l.ppGoals; s.ppa += l.ppAssists; s.shg += l.shGoals; s.sha += l.shAssists; s.gwg += l.gwg;
    s.s += l.shots; s.hits += l.hits; s.blk += l.blocks; s.fow += l.faceoffsWon; s.fol += l.faceoffsLost;
    s.gv += l.giveaways; s.tk += l.takeaways; s.toi += l.toi; s.toiPp += l.toiPp; s.toiSh += l.toiSh;
  }
  for (const l of r.goalies) {
    const g = (book.goalies[l.id] ??= newGoalie(club[l.side]));
    // One goalie a side per game in the stats sim: he started it.
    g.gp++; g.gs++;
    if (l.decision === 'W') g.w++;
    else if (l.decision === 'L' || (l.decision === 'OTL' && playoff)) g.l++;
    else if (l.decision === 'OTL') g.otl++;
    g.ga += l.goalsAgainst; g.sa += l.shotsAgainst; g.sv += l.saves; g.so += l.shutout ? 1 : 0; g.toi += l.toi;
  }
}

/** Player id -> his name, number and position. Men who retired or were released this summer are off every roster but still in the finished season's books: the off-season summary names them. */
function roster(state: LeagueState): Map<string, { name: string; number: number; position: string }> {
  const m = new Map<string, { name: string; number: number; position: string }>();
  for (const r of [...(state.offseason?.retired ?? []), ...(state.offseason?.released ?? [])]) m.set(r.id, { name: r.name, number: 0, position: r.position });
  for (const pool of Object.values(state.health?.reserves ?? {})) for (const p of pool) m.set(p.id, p);
  for (const c of state.clubs) for (const p of c.players) m.set(p.id, p);
  return m;
}

const pct = (num: number, den: number) => (den === 0 ? 0 : num / den);

/** Skater lines, points first (then goals, fewer games, id). */
export function skaterTotals(state: LeagueState, opts: { club?: string; playoffs?: boolean } = {}): SkaterTotal[] {
  const book = opts.playoffs ? state.stats.playoffs : state.stats.regular;
  const who = roster(state);
  const out: SkaterTotal[] = [];
  for (const [id, s] of Object.entries(book.skaters)) {
    if (opts.club !== undefined && s.club !== opts.club) continue;
    const p = who.get(id);
    out.push({
      id, name: p?.name ?? id, number: p?.number ?? 0, position: p?.position ?? '', club: s.club,
      gp: s.gp, g: s.g, a: s.a, p: s.g + s.a, plusMinus: s.pm, pim: s.pim, fights: s.fights ?? 0,
      ppg: s.ppg, ppp: s.ppg + s.ppa, shg: s.shg, shp: s.shg + s.sha, gwg: s.gwg,
      shots: s.s, shootingPct: pct(s.g, s.s), hits: s.hits, blocks: s.blk,
      faceoffsWon: s.fow, faceoffsLost: s.fol, faceoffPct: pct(s.fow, s.fow + s.fol),
      giveaways: s.gv, takeaways: s.tk, toi: s.toi, toiPerGame: pct(s.toi, s.gp),
    });
  }
  return out.sort((a, b) => b.p - a.p || b.g - a.g || a.gp - b.gp || (a.id < b.id ? -1 : 1));
}

/** Goalie lines, wins first (then save percentage, id). */
export function goalieTotals(state: LeagueState, opts: { club?: string; playoffs?: boolean } = {}): GoalieTotal[] {
  const book = opts.playoffs ? state.stats.playoffs : state.stats.regular;
  const who = roster(state);
  const out: GoalieTotal[] = [];
  for (const [id, g] of Object.entries(book.goalies)) {
    if (opts.club !== undefined && g.club !== opts.club) continue;
    const p = who.get(id);
    out.push({
      id, name: p?.name ?? id, number: p?.number ?? 0, club: g.club,
      gp: g.gp, gs: g.gs, w: g.w, l: g.l, otl: g.otl, ga: g.ga, sa: g.sa, saves: g.sv,
      savePct: pct(g.sv, g.sa), gaa: pct(g.ga * 3600, g.toi), shutouts: g.so, toi: g.toi,
    });
  }
  return out.sort((a, b) => b.w - a.w || b.savePct - a.savePct || (a.id < b.id ? -1 : 1));
}

/** The book with the man's row (if he has one) under `to`; the team it was under goes on the end of `teams`. A new book: the old one is untouched. */
export function followBook(book: StatBook, id: string, to: string): StatBook {
  const s = book.skaters[id], g = book.goalies[id];
  if (s !== undefined && s.club !== to) return { ...book, skaters: { ...book.skaters, [id]: { ...s, club: to, teams: [...(s.teams ?? []), s.club], ...partsAfter(s) } } };
  if (g !== undefined && g.club !== to) return { ...book, goalies: { ...book.goalies, [id]: { ...g, club: to, teams: [...(g.teams ?? []), g.club], ...partsAfter(g) } } };
  return book;
}

/** The sums with the team he is leaving (all of it less his earlier teams' parts) on the end of `parts`; none for a save whose earlier trades kept no parts. */
function partsAfter<S extends SkaterSums | GoalieSums>(s: S): { parts?: NonNullable<S['parts']> } {
  if ((s.teams?.length ?? 0) !== (s.parts?.length ?? 0)) return {};
  const before = (s.parts ?? []) as (SkaterPart | GoaliePart)[];
  const part: Record<string, number | string> = { club: s.club };
  for (const [k, v] of Object.entries(s)) if (typeof v === 'number') part[k] = v - before.reduce((t, p) => t + (((p as unknown as Record<string, number>)[k]) ?? 0), 0);
  return { parts: [...before, part] as unknown as NonNullable<S['parts']> };
}

/** What he did with each team this season, earlier teams first, as sums each: none unless a trade split it (and the save kept the parts). */
export function teamParts<S extends SkaterSums | GoalieSums>(s: S): Omit<S, 'teams' | 'parts'>[] {
  const parts = (s.parts ?? []) as unknown as Record<string, number | string>[];
  if (parts.length === 0 || parts.length !== (s.teams?.length ?? 0)) return [];
  const now: Record<string, number | string> = { club: s.club };
  for (const [k, v] of Object.entries(s)) if (typeof v === 'number') now[k] = v - parts.reduce((t, p) => t + ((p[k] as number | undefined) ?? 0), 0);
  return [...parts, now] as unknown as Omit<S, 'teams' | 'parts'>[];
}

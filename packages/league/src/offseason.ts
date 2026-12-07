/**
 * The off-season: what happens between the final and the next season's first game. `closeSeason` (growth on, phase
 * 'done') writes the history entry, grows every player a summer, moves the hidden potential, retires the old and the
 * spent, rolls contracts, signs rookies and makes the shown potential again; `startNextSeason` makes everyone a year
 * older and sets up the next schedule. Every draw comes from a named stream on the save's seed, the season label and the
 * player id, so the same save always has the same summer.
 */
import { playedShare } from './season';
import { growthStep, rerate } from './growth';
import { gamesOf, shiftPotential, showPotential } from './potential';
import { leagueOrder } from './standings';
import { goalieTotals, skaterTotals } from './stats';
import { TUNING } from './tuning';
import type { HistoryEntry, LeagueState, Mover, OffseasonSummary } from './types';

/** The label of the season after `season` ("2026-27" gives "2027-28"). */
export function nextSeasonLabel(season: string): string {
  const y = Number(/^\d{4}/.exec(season)?.[0]);
  if (!Number.isFinite(y)) throw new Error(`${JSON.stringify(season)} is not a season label like 2026-27`);
  return `${y + 1}-${String((y + 2) % 100).padStart(2, '0')}`;
}

/** The first year of a season label. */
export const firstYear = (season: string): number => Number(/^\d{4}/.exec(season)?.[0]);

function historyEntry(st: LeagueState): HistoryEntry {
  const p = st.playoffs!;
  const final = p.series.find((s) => s.round === p.rounds)!;
  const champion = p.champion!;
  const finalist = final.high === champion ? final.low : final.high;
  const clubs = leagueOrder(st).map((id) => {
    const r = st.records[id]!;
    return { id, w: r.w, l: r.l, otl: r.otl, pts: 2 * r.w + r.otl };
  });
  const scorers = skaterTotals(st).slice(0, 10).map((s) => ({ id: s.id, name: s.name, club: s.club, gp: s.gp, g: s.g, a: s.a, p: s.p }));
  return { season: st.season, champion, finalist, clubs, scorers, retired: [] };
}

/** One summer of growth for everyone (the whole season's games set `played`); `trend` holds the overalls before it. */
function summerGrowth(st: LeagueState): void {
  const before: Record<string, number> = {};
  const book = st.stats.regular;
  st.clubs = st.clubs.map((c) => {
    const gp = st.records[c.id]?.gp ?? 0;
    return {
      ...c,
      players: c.players.map((p) => {
        before[p.id] = p.overall;
        const d = st.dev[p.id];
        if (d === undefined) return p;
        const dressed = (p.position === 'G' ? book.goalies[p.id]?.gp : book.skaters[p.id]?.gp) ?? 0;
        return rerate(growthStep(p, d, TUNING.offseason.share, playedShare(dressed, gp), st.seed, `${st.season}:summer`), d);
      }),
    };
  });
  st.trend = { day: st.day, overall: before };
}

/** The user's club's five biggest risers and fallers in overall over the summer (only men whose overall moved). */
function movers(st: LeagueState): { risers: Mover[]; fallers: Mover[] } {
  const club = st.clubs.find((c) => c.id === st.userClub)!;
  const all = club.players
    .map((p) => ({ id: p.id, name: p.name, from: st.trend!.overall[p.id] ?? p.overall, to: p.overall }))
    .sort((a, b) => (b.to - b.from) - (a.to - a.from) || (a.id < b.id ? -1 : 1));
  return { risers: all.filter((m) => m.to > m.from).slice(0, 5), fallers: all.filter((m) => m.to < m.from).reverse().slice(0, 5) };
}

/**
 * `shown` for next season: made again for everyone with last season's as `prev` (a tier moves at most one rung), on the man
 * as he will be then (a year older, so a man who turns his lock age is locked), from the next label's stream.
 */
function shownNext(st: LeagueState): LeagueState['shown'] {
  const next = nextSeasonLabel(st.season);
  const out: LeagueState['shown'] = {};
  for (const c of st.clubs) for (const p of c.players) {
    const d = st.dev[p.id];
    if (d !== undefined) out[p.id] = showPotential({ ...p, age: p.age + 1 }, d, gamesOf(p, st.stats), st.seed, next, st.shown[p.id]);
  }
  return out;
}

/** After the final: the summer. Idempotent once `offseason` is set. */
export function closeSeason(state: LeagueState): LeagueState {
  if (!state.growth) throw new Error('growth is off: there is no off-season');
  if (state.offseason !== null) return state;
  if (state.phase !== 'done' || state.playoffs === null || state.playoffs.champion === null) throw new Error('the season is not over: play the final first');
  const st: LeagueState = { ...state, clubs: state.clubs.slice(), history: state.history.slice() };
  const entry = historyEntry(st);
  summerGrowth(st);
  st.dev = shiftPotential(st.clubs, st.dev, st.stats, st.seed, st.season);
  const summary: OffseasonSummary = {
    season: st.season, next: nextSeasonLabel(st.season), champion: entry.champion, finalist: entry.finalist,
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [],
  };
  const { risers, fallers } = movers(st);
  summary.risers = risers; summary.fallers = fallers;
  st.history.push(entry);
  st.offseason = summary;
  st.shown = shownNext(st);
  return st;
}

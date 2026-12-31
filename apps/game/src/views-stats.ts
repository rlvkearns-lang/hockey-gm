/**
 * View-models for the league's stats tables (the worker filters, sorts and pages: the page gets fifty rows at a time)
 * and the playoff bracket (or, before the playoffs, who would be in if the season ended today).
 */
import { positionsOf } from './positions';
import { goalieDepth, goalieTotals, seedPlayoffs, skaterDepth, skaterTotals, standings, teamDepth, type DepthRow, type GoalieTotal, type LeagueState, type Series, type SkaterTotal } from '@hockey/league';
import { gameLine, statsIdentity } from './views';
import { rookieIds } from './rookie-class';
import { GOALIE_SETS, SKATER_SETS, setOf } from './stat-keys';
import { PAGE_SIZE, type DeepView, type PlayoffsView, type SeriesView, type StatsQuery, type StatsView, type TeamStatsView } from './protocol';

type Row = SkaterTotal | GoalieTotal;
const SKATER_KEYS = ['name', 'club', 'position', 'gp', 'g', 'a', 'p', 'plusMinus', 'pim', 'fights', 'pPerGp', 'ppg', 'ppp', 'shg', 'shp', 'gwg', 'shots', 'shootingPct', 'toiPerGame', 'faceoffPct', 'hits', 'blocks', 'giveaways', 'takeaways'];
const GOALIE_KEYS = ['name', 'club', 'gp', 'gs', 'w', 'l', 'otl', 'sa', 'saves', 'ga', 'savePct', 'gaa', 'shutouts', 'toi'];
const RATES = { skaters: ['pPerGp', 'shootingPct', 'toiPerGame', 'faceoffPct'], goalies: ['savePct', 'gaa'] };
const FORWARD = new Set(['C', 'LW', 'RW']), DEFENCE = new Set(['LD', 'RD']);

function value(r: Row, key: string, deep?: DepthRow): number | string | null {
  if (deep !== undefined && key in deep) return deep[key]!;
  if ('shots' in r) {
    if (key === 'pPerGp') return r.gp === 0 ? null : r.p / r.gp;
    if (key === 'shootingPct' && r.shots === 0) return null;
    if (key === 'faceoffPct' && r.faceoffsWon + r.faceoffsLost === 0) return null;
  }
  return (r as unknown as Record<string, number | string>)[key] ?? 0;
}

/** Set when an older save's first games were played before the in-depth numbers were kept: the most games any man has them for. */
const counted = (rows: readonly (readonly [number, number])[]): { counted?: number } => (rows.some(([gp, d]) => d < gp) ? { counted: Math.max(0, ...rows.map(([, d]) => d)) } : {});

/** A man's in-depth numbers in one phase's book. */
function depthOf(st: LeagueState, playoffs: boolean, goalies: boolean, id: string): DepthRow {
  const book = playoffs ? st.stats.playoffs : st.stats.regular;
  if (goalies) { const g = book.goalies[id]; return g === undefined ? {} : goalieDepth(g); }
  const s = book.skaters[id];
  return s === undefined ? {} : skaterDepth(s);
}

/** Every team's in-depth numbers. */
export function teamStatsView(st: LeagueState, playoffs: boolean): TeamStatsView {
  return { playoffs, rows: Object.entries(teamDepth(st, playoffs)).map(([club, deep]) => ({ club, deep })) };
}

/** The most games of any man, and the share of it a man needs to be ranked by a rate. */
const enoughOf = (rows: readonly { gp: number }[]): number => Math.max(1, Math.ceil(Math.max(0, ...rows.map((r) => r.gp)) * 0.3));

/** One man's in-depth numbers of a phase, and where each puts him among the men of his kind with enough games. */
export function deepView(st: LeagueState, line: SkaterTotal | GoalieTotal, position: string, playoffs: boolean): DeepView | null {
  const goalies = !('shots' in line);
  const book = playoffs ? st.stats.playoffs : st.stats.regular;
  if ((goalies ? book.goalies : book.skaters)[line.id]?.d === undefined) return null;
  const all: Row[] = goalies ? goalieTotals(st, { playoffs }) : skaterTotals(st, { playoffs });
  const back = DEFENCE.has(position);
  const min = enoughOf(all);
  const peers = all.filter((r) => r.gp >= min && (goalies || DEFENCE.has((r as SkaterTotal).position) === back))
    .map((r) => ({ r, deep: depthOf(st, playoffs, goalies, r.id) }));
  const row = depthOf(st, playoffs, goalies, line.id);
  const places: Record<string, number> = {};
  const ranked = peers.some((x) => x.r.id === line.id);
  if (ranked) for (const x of (goalies ? GOALIE_SETS : SKATER_SETS).flatMap((g) => g.stats)) {
    const own = value(line, x.key, row);
    // Nothing to rank: none of it, or a count that grows with ice time where fewer is better (its rate is ranked instead).
    if (typeof own !== 'number' || (x.low === true && x.rate !== true) || (own === 0 && x.low !== true)) continue;
    places[x.key] = 1 + peers.filter((o) => { const v = value(o.r, x.key, o.deep); return typeof v === 'number' && (x.low ? v < own : v > own); }).length;
  }
  return { row, plain: line, places, of: ranked ? peers.length : 0, kind: goalies ? 'goalies' : back ? 'defencemen' : 'forwards', ...((row.dgp ?? 0) < line.gp ? { counted: row.dgp ?? 0 } : {}) };
}

export function statsView(st: LeagueState, q: StatsQuery): StatsView {
  const goalies = q.who === 'goalies';
  const set = setOf(q.who, q.set);
  const all: Row[] = goalies ? goalieTotals(st, { playoffs: q.playoffs }) : skaterTotals(st, { playoffs: q.playoffs });
  const keys = set !== undefined ? ['name', 'club', 'position', ...set.stats.map((x) => x.key)] : goalies ? GOALIE_KEYS : SKATER_KEYS;
  const sort = keys.includes(q.sort) ? q.sort : set !== undefined ? 'gp' : goalies ? 'w' : 'p';
  const maxGp = Math.max(0, ...all.map((r) => r.gp));
  const minGp = q.minGp !== undefined && Number.isFinite(q.minGp) ? Math.max(0, Math.floor(q.minGp)) : Math.max(1, Math.ceil(maxGp * 0.3));
  const rates = set !== undefined ? set.stats.filter((x) => x.rate).map((x) => x.key) : goalies ? RATES.goalies : RATES.skaters;
  // Only the sorted column is worked out for everyone; the page's own rows get the rest.
  const deepOf = new Map<string, DepthRow>();
  const deep = (r: Row): DepthRow | undefined => { if (set === undefined) return undefined; const had = deepOf.get(r.id); if (had) return had; const d = depthOf(st, q.playoffs, goalies, r.id); deepOf.set(r.id, d); return d; };
  // The ranking pool: every filter but the club's. A club's list takes its numbers from the league's order.
  let pool = st.freeAgents?.length ? all.map(statsIdentity(st).resolve) : all;
  if (q.rookies === true) { const ids = rookieIds(st); pool = pool.filter((r) => ids.has(r.id)); }
  if (!goalies && q.pos !== undefined && q.pos !== '') {
    const pos = q.pos;
    pool = pool.filter((r) => {
      const p = (r as SkaterTotal).position;
      if (pos === 'F') return FORWARD.has(p);
      if (pos === 'D') return DEFENCE.has(p);
      return q.includeSecondary ? positionsOf(r.id, p).includes(pos) : p === pos;
    });
  }
  // A rate stat ranks only men with enough games.
  if (rates.includes(sort)) pool = pool.filter((r) => r.gp >= minGp);
  const dir = q.desc ? -1 : 1;
  const order = pool.map((r, i) => [r, i] as const).sort(([a, ia], [b, ib]) => {
    const x = value(a, sort, deep(a)), y = value(b, sort, deep(b));
    // Blank percentages follow measured results, including 0%, in either direction.
    if (x === null || y === null) return x === y ? ia - ib : x === null ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    // Match both Home boards when tied goalies straddle the fifth spot.
    return c * dir || (sort === 'savePct' ? b.gp - a.gp : 0) || ia - ib;
  }).map(([r], place) => ({ r, place: place + 1 }));
  const shown = q.club === undefined || q.club === '' ? order : order.filter((o) => o.r.club === q.club);
  const total = shown.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(0, Math.floor(q.page) || 0), pages - 1);
  const slice = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  return {
    query: { ...q, sort, page, minGp },
    rows: slice.map((o) => o.r), ranks: slice.map((o) => o.place),
    total, pages, rates,
    ...(set === undefined ? {} : { deep: slice.map((o) => deep(o.r)!), ...counted(all.map((r) => [r.gp, deep(r)!.dgp ?? 0] as const)) }),
  };
}

function seriesStatus(s: Series): string {
  const [a, b] = [s.winsHigh, s.winsLow];
  if (s.winner !== null) return `${s.winner} win ${Math.max(a, b)}-${Math.min(a, b)}`;
  if (a + b === 0) return 'Not started';
  if (a === b) return `Tied ${a}-${b}`;
  return a > b ? `${s.high} lead ${a}-${b}` : `${s.low} lead ${b}-${a}`;
}

export function playoffsView(st: LeagueState): PlayoffsView {
  const bySlot = new Map(st.schedule.map((s) => [s.id, s]));
  const view = (s: Series, games: boolean): SeriesView => ({
    id: s.id, round: s.round, conference: s.conference, high: s.high, low: s.low, highSeed: s.highSeed, lowSeed: s.lowSeed,
    winsHigh: s.winsHigh, winsLow: s.winsLow, winner: s.winner, status: games ? seriesStatus(s) : '',
    games: games ? s.games.flatMap((id) => { const slot = bySlot.get(id); return slot === undefined ? [] : [gameLine(st, slot)]; }) : [],
  });
  if (st.playoffs !== null) {
    const p = st.playoffs;
    return { started: true, format: p.format, rounds: p.rounds, round: p.round, champion: p.champion, series: p.series.map((s) => view(s, true)), picture: null };
  }
  const seeded = seedPlayoffs(st);
  const rows = standings(st);
  const inIds = new Set(seeded.series.flatMap((s) => [s.high, s.low]));
  const confs = seeded.format === 'nhl' ? [...new Set(rows.map((r) => r.conference))].sort() : [null];
  const picture = confs.map((conf) => {
    const mine = rows.filter((r) => conf === null || r.conference === conf).sort((a, b) => (conf === null ? a.leagueRank - b.leagueRank : a.conferenceRank - b.conferenceRank));
    return { conference: conf ?? 'League', in: mine.filter((r) => inIds.has(r.club)), out: mine.filter((r) => !inIds.has(r.club)).slice(0, 3) };
  });
  return { started: false, format: seeded.format, rounds: seeded.rounds, round: 0, champion: null, series: seeded.series.map((s) => view(s, false)), picture };
}

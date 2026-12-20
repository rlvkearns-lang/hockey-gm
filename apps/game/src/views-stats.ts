/**
 * View-models for the league's stats tables (the worker filters, sorts and pages: the page gets fifty rows at a time)
 * and the playoff bracket (or, before the playoffs, who would be in if the season ended today).
 */
import { goalieTotals, seedPlayoffs, skaterTotals, standings, type GoalieTotal, type LeagueState, type Series, type SkaterTotal } from '@hockey/league';
import { gameLine } from './views';
import { rookieIds } from './rookie-class';
import { PAGE_SIZE, type PlayoffsView, type SeriesView, type StatsQuery, type StatsView } from './protocol';

type Row = SkaterTotal | GoalieTotal;
const SKATER_KEYS = ['name', 'club', 'position', 'gp', 'g', 'a', 'p', 'plusMinus', 'pim', 'fights', 'pPerGp', 'ppg', 'ppp', 'shg', 'shp', 'gwg', 'shots', 'shootingPct', 'toiPerGame', 'faceoffPct', 'hits', 'blocks', 'giveaways', 'takeaways'];
const GOALIE_KEYS = ['name', 'club', 'gp', 'gs', 'w', 'l', 'otl', 'sa', 'saves', 'ga', 'savePct', 'gaa', 'shutouts', 'toi'];
const RATES = { skaters: ['pPerGp', 'shootingPct', 'toiPerGame', 'faceoffPct'], goalies: ['savePct', 'gaa'] };
const FORWARD = new Set(['C', 'LW', 'RW']), DEFENCE = new Set(['LD', 'RD']);

function value(r: Row, key: string): number | string {
  if (key === 'pPerGp') { const s = r as SkaterTotal; return s.gp === 0 ? 0 : s.p / s.gp; }
  return (r as unknown as Record<string, number | string>)[key] ?? 0;
}

export function statsView(st: LeagueState, q: StatsQuery): StatsView {
  const goalies = q.who === 'goalies';
  const all: Row[] = goalies ? goalieTotals(st, { playoffs: q.playoffs }) : skaterTotals(st, { playoffs: q.playoffs });
  const keys = goalies ? GOALIE_KEYS : SKATER_KEYS;
  const sort = keys.includes(q.sort) ? q.sort : goalies ? 'w' : 'p';
  const maxGp = Math.max(0, ...all.map((r) => r.gp));
  const minGp = q.minGp !== undefined && Number.isFinite(q.minGp) ? Math.max(0, Math.floor(q.minGp)) : Math.max(1, Math.ceil(maxGp * 0.3));
  const rates = goalies ? RATES.goalies : RATES.skaters;
  // The ranking pool: every filter but the club's. A club's list takes its numbers from the league's order.
  let pool = all;
  if (q.rookies === true) { const ids = rookieIds(st); pool = pool.filter((r) => ids.has(r.id)); }
  if (!goalies && q.pos !== undefined && q.pos !== '') {
    const pos = q.pos;
    pool = pool.filter((r) => { const p = (r as SkaterTotal).position; return pos === 'F' ? FORWARD.has(p) : pos === 'D' ? DEFENCE.has(p) : p === pos; });
  }
  // A rate stat ranks only men with enough games.
  if (rates.includes(sort)) pool = pool.filter((r) => r.gp >= minGp);
  const dir = q.desc ? -1 : 1;
  const order = pool.map((r, i) => [r, i] as const).sort(([a, ia], [b, ib]) => {
    const x = value(a, sort), y = value(b, sort);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return c * dir || ia - ib;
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

const nameKey = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function playerSearch(st: LeagueState, name: string) {
  const key = nameKey(name);
  const rows: { id: string; name: string; position: string; team: string }[] = [];
  if (key) {
    const check = ({ id, name, position }: { id: string; name: string; position: string }, team: string) => {
      if (nameKey(name).includes(key)) rows.push({ id, name, position, team });
    };
    for (const c of st.clubs) for (const p of c.players) check(p, c.id);
    for (const f of st.freeAgents ?? []) check(f.player, 'Free agent');
    rows.sort((a, b) => a.name.localeCompare(b.name));
  }
  return { total: rows.length, rows: rows.slice(0, 12) };
}

/**
 * The real careers file: every NHL season of every player in the league file, from the stats reports kept under
 * `<dataDir>/history` (scripts/fetch-nhl-history.mjs). Restated in packages/league/src/types.ts.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** One season of a skater: [first year of the season (2005 for 2005-06), team or teams ("EDM" or "EDM,LAK"), gp, g, a, plus-minus, pim, shots, ice time in seconds]. */
export type SkaterLine = [number, string, number, number, number, number, number, number, number];
/** One season of a goalie: [first year, team or teams, gp, w, l, otl (ties in old seasons), shots against, goals against, shutouts, ice time in seconds]. */
export type GoalieLine = [number, string, number, number, number, number, number, number, number, number];
/** A man's seasons, oldest first: `r` regular season, `p` playoffs. */
export type CareerBook = { r: (SkaterLine | GoalieLine)[]; p: (SkaterLine | GoalieLine)[] };
/**
 * The real careers of the league file's players through `through` ("2025-26"), by NHL id. `splits`: the regular seasons a trade split, one line a team in the order
 * he played for them (the season's combined line stays in `players`), by NHL id.
 */
export type CareersFile = { through: string; players: Record<string, CareerBook>; splits?: Record<string, (SkaterLine | GoalieLine)[]> };

type Row = Record<string, number | string | boolean | null> & { type: number; playerId: number; seasonId: number; teamAbbrevs: string };

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function skaterLine(r: Row): SkaterLine {
  return [Math.floor(r.seasonId / 10000), r.teamAbbrevs, n(r.gamesPlayed), n(r.goals), n(r.assists), n(r.plusMinus), n(r.penaltyMinutes), n(r.shots), Math.round(n(r.timeOnIcePerGame) * n(r.gamesPlayed))];
}

// A goalie's fourth record is overtime losses; the seasons before them have ties instead.
function goalieLine(r: Row): GoalieLine {
  return [Math.floor(r.seasonId / 10000), r.teamAbbrevs, n(r.gamesPlayed), n(r.wins), n(r.losses), n(r.otLosses) + n(r.ties), n(r.shotsAgainst), n(r.goalsAgainst), n(r.shutouts), n(r.timeOnIce)];
}

export function buildCareers(dataDir: string): CareersFile {
  const read = (f: string): Row[] => JSON.parse(readFileSync(join(dataDir, 'history', f), 'utf8'));
  const players: Record<string, CareerBook> = {};
  const add = (rows: Row[], make: (r: Row) => SkaterLine | GoalieLine) => {
    for (const r of rows) {
      const book = (players[String(r.playerId)] ??= { r: [], p: [] });
      (r.type === 3 ? book.p : book.r).push(make(r));
    }
  };
  add(read('skaters.json'), skaterLine);
  add(read('goalies.json'), goalieLine);
  const out: Record<string, CareerBook> = {};
  for (const id of Object.keys(players).sort((a, b) => Number(a) - Number(b))) {
    const book = players[id]!;
    book.r.sort((a, b) => a[0] - b[0]);
    book.p.sort((a, b) => a[0] - b[0]);
    out[id] = book;
  }
  const splits = splitsFrom(join(dataDir, 'history', 'splits.json'));
  return splits === null ? { through: '2025-26', players: out } : { through: '2025-26', players: out, splits };
}

/** "21:32" -> 1292 seconds. */
const clock = (t: unknown): number => {
  if (typeof t !== 'string') return 0;
  const [m, s] = t.split(':').map(Number);
  return Number.isFinite(m) && Number.isFinite(s) ? m! * 60 + s! : 0;
};

/** The per-team lines of split seasons (scripts/fetch-nhl-splits.mjs), or null when that file is not there. */
function splitsFrom(file: string): Record<string, (SkaterLine | GoalieLine)[]> | null {
  if (!existsSync(file)) return null;
  const rows = (JSON.parse(readFileSync(file, 'utf8')) as Row[]).slice().sort((a, b) => a.playerId - b.playerId || a.seasonId - b.seasonId || n(a.sequence) - n(b.sequence));
  const out: Record<string, (SkaterLine | GoalieLine)[]> = {};
  for (const r of rows) {
    const year = Math.floor(r.seasonId / 10000), gp = n(r.gamesPlayed), team = String(r.team);
    const line: SkaterLine | GoalieLine = r.goalie === true
      ? [year, team, gp, n(r.wins), n(r.losses), n(r.otLosses), n(r.shotsAgainst), n(r.goalsAgainst), n(r.shutouts), clock(r.timeOnIce)]
      : [year, team, gp, n(r.goals), n(r.assists), n(r.plusMinus), n(r.pim), n(r.shots), clock(r.avgToi) * gp];
    (out[String(r.playerId)] ??= []).push(line);
  }
  return out;
}

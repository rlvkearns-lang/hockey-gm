/**
 * The real records file: Stanley Cup and trophy winners and the best single seasons and careers, from the reports kept under
 * `<dataDir>/records` (scripts/fetch-nhl-records.mjs). Restated in packages/league/src/types.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type RecordStat = 'goals' | 'assists' | 'points' | 'pim' | 'wins' | 'shutouts';
/** A real mark: the man, his NHL id, the value; `season` (first year) and `team` for a single season. */
export type RealMark = { name: string; nhlId: number; value: number; season?: number; team?: string };
export type RecordsFile = {
  through: string;
  cups: { season: number; team: string }[];
  awards: Record<string, { season: number; name: string; nhlId: number | null; team: string }[]>;
  presidents: { season: number; team: string }[];
  season: Record<RecordStat, RealMark[]>;
  career: Record<RecordStat, RealMark[]>;
};

/** The records service's trophy ids for the awards this game gives (Stanley Cup 1 and Presidents' 14 are kept apart). */
const TROPHY_KEY: Record<number, string> = { 3: 'byng', 4: 'calder', 7: 'smythe', 8: 'hart', 9: 'jennings', 11: 'norris', 13: 'lindsay', 15: 'richard', 16: 'artRoss', 17: 'selke', 18: 'vezina' };
const KEY_ORDER = ['artRoss', 'richard', 'hart', 'lindsay', 'norris', 'vezina', 'calder', 'selke', 'byng', 'smythe', 'jennings'];
const CUP = 1;
const PRESIDENTS = 14;
const LAST_SEASON = 2025;
const KEEP = 25;
const STAT_FIELD: Record<RecordStat, { kind: 'skater' | 'goalie'; field: string }> = {
  goals: { kind: 'skater', field: 'goals' }, assists: { kind: 'skater', field: 'assists' }, points: { kind: 'skater', field: 'points' },
  pim: { kind: 'skater', field: 'penaltyMinutes' }, wins: { kind: 'goalie', field: 'wins' }, shutouts: { kind: 'goalie', field: 'shutouts' },
};

type AwardRow = { id?: number; trophyId: number; seasonId: number; fullName?: string; playerId?: number | null; teamId: number };
type MarkRow = { playerId: number; name: string; seasonId?: number; teamAbbrevs?: string; gamesPlayed: number } & Record<string, number | string | undefined>;

const firstYear = (seasonId: number) => Math.floor(seasonId / 10000);

export function buildRecords(dataDir: string): RecordsFile {
  const read = <T>(f: string): T => JSON.parse(readFileSync(join(dataDir, 'records', f), 'utf8'));
  const rows = read<AwardRow[]>('awards.json');
  const teams = new Map(read<{ teamId: number; fullName: string }[]>('teams.json').map((t) => [t.teamId, t.fullName]));
  const teamName = (id: number): string => {
    const n = teams.get(id);
    if (!n) throw new Error(`no team ${id}`);
    return n;
  };
  const byOrder = (a: AwardRow, b: AwardRow) => a.seasonId - b.seasonId || (a.id ?? 0) - (b.id ?? 0);

  const cups = rows.filter((r) => r.trophyId === CUP && firstYear(r.seasonId) <= LAST_SEASON).sort(byOrder).map((r) => ({ season: firstYear(r.seasonId), team: teamName(r.teamId) }));
  const presidents = rows.filter((r) => r.trophyId === PRESIDENTS && firstYear(r.seasonId) <= LAST_SEASON).sort(byOrder).map((r) => ({ season: firstYear(r.seasonId), team: teamName(r.teamId) }));
  const awards: RecordsFile['awards'] = {};
  for (const key of KEY_ORDER) awards[key] = [];
  for (const r of rows.filter((x) => TROPHY_KEY[x.trophyId] && firstYear(x.seasonId) <= LAST_SEASON).sort(byOrder)) {
    awards[TROPHY_KEY[r.trophyId]!]!.push({ season: firstYear(r.seasonId), name: r.fullName!, nhlId: r.playerId ?? null, team: teamName(r.teamId) });
  }

  const marks = (prefix: 'season' | 'career', stat: RecordStat): RealMark[] => {
    const { field } = STAT_FIELD[stat];
    const list = read<MarkRow[]>(`${prefix}-${field}.json`);
    // The service's own order is value best first, then fewest games, name, season, id: keep it, and only drop what is past 2025-26.
    return list
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.seasonId === undefined || firstYear(r.seasonId) <= LAST_SEASON)
      .sort((a, b) => (b.r[field] as number) - (a.r[field] as number) || a.i - b.i)
      .slice(0, KEEP)
      .map(({ r }) => (prefix === 'season'
        ? { name: r.name, nhlId: r.playerId, value: r[field] as number, season: firstYear(r.seasonId!), team: r.teamAbbrevs! }
        : { name: r.name, nhlId: r.playerId, value: r[field] as number }));
  };
  const all = (prefix: 'season' | 'career') => Object.fromEntries((Object.keys(STAT_FIELD) as RecordStat[]).map((s) => [s, marks(prefix, s)])) as Record<RecordStat, RealMark[]>;
  return { through: '2025-26', cups, awards, presidents, season: all('season'), career: all('career') };
}

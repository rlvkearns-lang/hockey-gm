/**
 * Reading the real-league snapshot (data/nhl/<date>/): clubs, rosters, each season's stat reports merged into one line a
 * player (this season, last season and the two before it), the contracts site's club pages (joined to players by name), the schedule.
 *
 * A stat row is one a player a season (his clubs joined by commas in `teamAbbrevs` when he was traded); the reports are
 * merged on the NHL player id.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { contractsDir, loadContracts, type ContractData } from './contracts';

type Row = Record<string, unknown>;

/** One player's season: every count the ratings read (time on ice in seconds). */
export type SkaterSeason = {
  gp: number; toi: number; evToi: number; ppToi: number; shToi: number;
  goals: number; assists: number; primaryAssists: number; points: number; ppGoals: number; ppPoints: number;
  shots: number; attempts: number; missed: number; blockedAttempts: number;
  /** Shots on net of the dekes' kinds: backhand, wraparound, between the legs, cradle. */
  shotsDeke: number;
  goalsSlap: number; shotsSlap: number; goalsWrist: number; shotsWrist: number; goalsTip: number; shotsTip: number;
  hits: number; blocks: number; giveaways: number; takeaways: number;
  faceoffs: number; faceoffsWon: number;
  minors: number; majors: number; pim: number; drawn: number;
  teams: string[];
  /**
   * His career shootout (shots, goals, games) as the NHL's shootout report gives it. The report's career counts are the same
   * in every season's file for one man, so only the newest season he has has them (the loader keeps them there alone).
   */
  shootout?: Shootout;
  /** The NHL's tracking numbers for the season (edge-skaters.json), when it tracked him. */
  edge?: EdgeSeason;
};

/** A season's tracking numbers (mph; null where the service gave none): top speed, speed bursts, shot speeds. */
export type EdgeSeason = {
  speedMax: number | null; bursts22: number | null; bursts20To22: number | null; bursts18To20: number | null;
  topShotSpeed: number | null; avgShotSpeed: number | null; shots80Plus: number | null;
};

/** A man's career shootout shots, goals and games played. */
export type Shootout = { shots: number; goals: number; games: number };

export type GoalieSeason = { gp: number; shotsAgainst: number; saves: number; toi: number; teams: string[] };

export type RosterEntry = {
  id: number; first: string; last: string; number: number | null; positionCode: 'C' | 'L' | 'R' | 'D' | 'G';
  shootsCatches: 'L' | 'R'; heightCm: number; weightKg: number; birthDate: string; club: string;
};

/** A contracts-site entry (any list on the club page: roster, injured, non-roster, dead cap). */
export type CapEntry = { name: string; born: string; pos: string; draftOverall: number | null; draftYear: number | null; club: string; nhlGamesPlayed: number | null };

export type ClubInfo = { abbrev: string; name: string; conference: string; division: string; colour: string; gamesPlayed: number };

export type Snapshot = {
  date: string;
  season: number;
  clubs: ClubInfo[];
  roster: RosterEntry[];
  skaters: { cur: Map<number, SkaterSeason>; prev: Map<number, SkaterSeason> };
  goalies: { cur: Map<number, GoalieSeason>; prev: Map<number, GoalieSeason> };
  /** The two seasons before last (season-<id>/ beside last season's), the season before last first; empty maps when not in the snapshot. */
  older: { skaters: Map<number, SkaterSeason>[]; goalies: Map<number, GoalieSeason>[] };
  /** Draft position from the stats service's bios (players with a game this season). */
  bioDraft: Map<number, number | null>;
  cap: CapEntry[];
  /** The contracts pages (data/contracts/<date>/), empty when the snapshot has none. */
  contracts: ContractData;
  schedule: { id: string; date: string; home: string; away: string }[] | null;
  /** The league's career shootout rate: every goal over every shot of the newest season's shootout report (0 when no season has a shootout shot). */
  shootoutRate: number;
};

const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const rows = (dir: string, name: string): Row[] => (existsSync(join(dir, name)) ? (readJson(join(dir, name)) as Row[]) : []);

/** The rows of a report by player id (a player has one row a season; a second row would be a fault in the file). */
function byId(list: Row[], what: string): Map<number, Row> {
  const m = new Map<number, Row>();
  for (const r of list) {
    const id = num(r.playerId);
    if (m.has(id)) throw new Error(`${what}: player ${id} has two rows`);
    m.set(id, r);
  }
  return m;
}

/** The tracking rows of one season (edge-skaters.json in the snapshot directory) by player id. */
function edgeSeasons(dataDir: string, season: number): Map<number, EdgeSeason> {
  const out = new Map<number, EdgeSeason>();
  const path = join(dataDir, 'edge-skaters.json');
  if (!existsSync(path)) return out;
  for (const r of (readJson(path) as { rows: (EdgeSeason & { playerId: number; season: number })[] }).rows) {
    if (r.season !== season) continue;
    if (out.has(r.playerId)) throw new Error(`edge: player ${r.playerId} has two rows for ${season}`);
    const { playerId: _id, season: _s, ...e } = r;
    out.set(r.playerId, e);
  }
  return out;
}

function skaterSeasons(dir: string, edge: Map<number, EdgeSeason>): Map<number, SkaterSeason> {
  const shootout = byId(rows(dir, 'skater-shootout.json'), 'shootout');
  const summary = byId(rows(dir, 'skater-summary.json'), `${dir} summary`);
  const realtime = byId(rows(dir, 'skater-realtime.json'), 'realtime');
  const toi = byId(rows(dir, 'skater-timeonice.json'), 'timeonice');
  const fo = byId(rows(dir, 'skater-faceoffpercentages.json'), 'faceoffpercentages');
  const pen = byId(rows(dir, 'skater-penalties.json'), 'penalties');
  const kinds = byId(rows(dir, 'skater-shottype.json'), 'shottype');
  const spg = byId(rows(dir, 'skater-scoringpergame.json'), 'scoringpergame');
  const out = new Map<number, SkaterSeason>();
  for (const [id, s] of summary) {
    const rt = realtime.get(id) ?? {}, t = toi.get(id) ?? {}, f = fo.get(id) ?? {}, p = pen.get(id) ?? {}, k = kinds.get(id) ?? {}, a = spg.get(id) ?? {};
    const gp = num(s.gamesPlayed);
    const so = shootout.get(id);
    const total = num(t.timeOnIce) || Math.round(num(s.timeOnIcePerGame) * gp);
    const faceoffs = num(f.totalFaceoffs);
    out.set(id, {
      gp, toi: total, evToi: num(t.evTimeOnIce), ppToi: num(t.ppTimeOnIce), shToi: num(t.shTimeOnIce),
      goals: num(s.goals), assists: num(s.assists), primaryAssists: num(a.totalPrimaryAssists), points: num(s.points),
      ppGoals: num(s.ppGoals), ppPoints: num(s.ppPoints),
      shots: num(s.shots), attempts: num(rt.totalShotAttempts), missed: num(rt.missedShots), blockedAttempts: num(rt.shotAttemptsBlocked),
      shotsDeke: num(k.shotsOnNetBackhand) + num(k.shotsOnNetWrapAround) + num(k.shotsOnNetBetweenLegs) + num(k.shotsOnNetCradle),
      goalsSlap: num(k.goalsSlap), shotsSlap: num(k.shotsOnNetSlap),
      goalsWrist: num(k.goalsWrist) + num(k.goalsSnap) + num(k.goalsBackhand) + num(k.goalsWrapAround),
      shotsWrist: num(k.shotsOnNetWrist) + num(k.shotsOnNetSnap) + num(k.shotsOnNetBackhand) + num(k.shotsOnNetWrapAround),
      goalsTip: num(k.goalsTipIn) + num(k.goalsDeflected), shotsTip: num(k.shotsOnNetTipIn) + num(k.shotsOnNetDeflected),
      hits: num(rt.hits), blocks: num(rt.blockedShots), giveaways: num(rt.giveaways), takeaways: num(rt.takeaways),
      faceoffs, faceoffsWon: Math.round(num(f.faceoffWinPct) * faceoffs),
      minors: num(p.minorPenalties), majors: num(p.majorPenalties), pim: num(s.penaltyMinutes), drawn: num(p.penaltiesDrawn),
      teams: String(s.teamAbbrevs ?? '').split(',').filter((x) => x !== ''),
      ...(so ? { shootout: { shots: num(so.careerShootoutShots), goals: num(so.careerShootoutGoals), games: num(so.careerShootoutGamesPlayed) } } : {}),
      ...(edge.has(id) ? { edge: edge.get(id)! } : {}),
    });
  }
  return out;
}

function goalieSeasons(dir: string): Map<number, GoalieSeason> {
  const out = new Map<number, GoalieSeason>();
  for (const [id, g] of byId(rows(dir, 'goalie-summary.json'), `${dir} goalie summary`)) {
    out.set(id, { gp: num(g.gamesPlayed), shotsAgainst: num(g.shotsAgainst), saves: num(g.saves), toi: num(g.timeOnIce), teams: String(g.teamAbbrevs ?? '').split(',').filter((x) => x !== '') });
  }
  return out;
}

/** "2016 • 1st round • #1 Overall", "2025 Round 2, #64 overall": the overall pick, else null. */
export function draftFromText(text: unknown): number | null {
  const m = typeof text === 'string' ? /#(\d+)\s+overall/i.exec(text) : null;
  return m ? Number(m[1]) : null;
}

function capEntries(dir: string, club: string): { colour: string; entries: CapEntry[] } {
  const page = readJson(join(dir, 'cap', `${club}.json`)) as { team: { primary_color?: string }; data: unknown };
  const entries: CapEntry[] = [];
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o === null || typeof o !== 'object') return;
    const r = o as Row;
    if (typeof r.name === 'string' && typeof r.slug === 'string') {
      const wd = r.waiversDetail as Row | undefined;
      const dy = Number(r.draft_year);
      entries.push({
        name: r.name, born: String(r.born ?? ''), pos: String(r.pos ?? ''), club,
        draftOverall: draftFromText(r.acquisitionDetails), draftYear: Number.isFinite(dy) && dy > 0 ? dy : null,
        nhlGamesPlayed: wd && typeof wd.nhlGamesPlayed === 'number' ? wd.nhlGamesPlayed : null,
      });
      return;
    }
    Object.values(r).forEach(walk);
  };
  walk(page.data);
  return { colour: page.team.primary_color ?? '#808080', entries };
}

/**
 * The shootout report's career counts are the same in every season's file for one man: keep them on his newest season
 * alone (seasons newest first), so a rate over his blended seasons counts them once. Returns the league's career shootout
 * rate (every goal over every shot) of the newest season's file that has rows.
 */
function newestShootout(seasons: Map<number, SkaterSeason>[]): number {
  const seen = new Set<number>();
  for (const m of seasons) {
    for (const [id, s] of m) {
      if (s.shootout === undefined) continue;
      if (seen.has(id)) delete s.shootout;
      else seen.add(id);
    }
  }
  for (const m of seasons) {
    let shots = 0, goals = 0;
    for (const s of m.values()) { shots += s.shootout?.shots ?? 0; goals += s.shootout?.goals ?? 0; }
    if (shots > 0) return goals / shots;
  }
  return 0;
}

export function loadSnapshot(dataDir: string): Snapshot {
  const teams = readJson(join(dataDir, 'teams.json')) as { season: number; teams: { abbrev: string; name: string; conference: string; division: string }[] };
  const standings = readJson(join(dataDir, 'standings.json')) as { standings: Row[] };
  const played = new Map<string, number>();
  for (const s of standings.standings) played.set(String((s.teamAbbrev as Row).default), num(s.gamesPlayed));
  const clubs: ClubInfo[] = [];
  const roster: RosterEntry[] = [];
  const cap: CapEntry[] = [];
  const sorted = [...teams.teams].sort((a, b) => (a.abbrev < b.abbrev ? -1 : 1));
  for (const t of sorted) {
    const c = capEntries(dataDir, t.abbrev);
    cap.push(...c.entries);
    clubs.push({ abbrev: t.abbrev, name: t.name, conference: t.conference, division: t.division, colour: c.colour, gamesPlayed: played.get(t.abbrev) ?? 0 });
    const r = readJson(join(dataDir, `roster-${t.abbrev}.json`)) as Record<string, Row[]>;
    for (const group of ['forwards', 'defensemen', 'goalies']) {
      for (const p of r[group] ?? []) {
        roster.push({
          id: num(p.id), first: String((p.firstName as Row).default), last: String((p.lastName as Row).default),
          number: typeof p.sweaterNumber === 'number' ? p.sweaterNumber : null,
          positionCode: p.positionCode as RosterEntry['positionCode'], shootsCatches: p.shootsCatches === 'R' ? 'R' : 'L',
          heightCm: num(p.heightInCentimeters), weightKg: num(p.weightInKilograms), birthDate: String(p.birthDate), club: t.abbrev,
        });
      }
    }
  }
  const prevDir = join(dataDir, `season-${teams.season - 10001}`);
  const olderDirs = [2, 3].map((n) => ({ dir: join(dataDir, `season-${teams.season - 10001 * n}`), season: teams.season - 10001 * n }));
  const bioDraft = new Map<number, number | null>();
  for (const b of [...rows(dataDir, 'skater-bios.json'), ...rows(dataDir, 'goalie-bios.json')]) bioDraft.set(num(b.playerId), typeof b.draftOverall === 'number' ? b.draftOverall : null);
  const schedPath = join(dataDir, 'schedule.json');
  const schedule = existsSync(schedPath)
    ? (readJson(schedPath) as { games: { id: number; date: string; home: string; away: string }[] }).games.map((g) => ({ id: String(g.id), date: g.date, home: g.home, away: g.away }))
    : null;
  const date = dataDir.replace(/\/+$/, '').split('/').pop() ?? '';
  const skaters = {
    cur: skaterSeasons(dataDir, edgeSeasons(dataDir, teams.season)), prev: skaterSeasons(prevDir, edgeSeasons(dataDir, teams.season - 10001)),
  };
  const older = {
    skaters: olderDirs.map(({ dir, season }) => skaterSeasons(dir, edgeSeasons(dataDir, season))),
    goalies: olderDirs.map(({ dir }) => goalieSeasons(dir)),
  };
  const shootoutRate = newestShootout([skaters.cur, skaters.prev, ...older.skaters]);
  return {
    date, season: teams.season, clubs, roster,
    skaters,
    goalies: { cur: goalieSeasons(dataDir), prev: goalieSeasons(prevDir) },
    older,
    bioDraft, cap, schedule, shootoutRate, contracts: loadContracts(contractsDir(dataDir), clubs.map((c) => c.abbrev)),
  };
}

/** A name for joining: no accents, no punctuation, no suffix (jr, sr, ii, iii, iv), lower case, single spaces. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.'’`\-]/g, ' ')
    .replace(/[^a-z ]/g, '')
    .split(/\s+/)
    .filter((w) => w !== '' && !['jr', 'sr', 'ii', 'iii', 'iv'].includes(w))
    .join(' ');
}

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
/** "Sep. 17, 1997" -> "1997-09-17" (null when it does not read). */
export function capDate(born: string): string | null {
  const m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})$/.exec(born.trim());
  if (!m) return null;
  const mm = MONTHS[m[1]!.toLowerCase()];
  return mm ? `${m[3]}-${mm}-${m[2]!.padStart(2, '0')}` : null;
}

/**
 * Each roster player's contracts-site entry, by name and birth date: on his club by full name, then anywhere by full name
 * (a man traded since the pages were read), then anywhere by last name (a first name written another way: Alex and
 * Alexander), then on his club by first name (a last name transliterated another way: Silaev and Silayev); last, on his
 * club by full name alone when the birth date does not read. Two men of one name on a club (Vancouver's two Elias
 * Petterssons) are told apart by the date. An unjoined player maps to null.
 */
export function joinCap<E extends { name: string; born: string; club: string }>(roster: RosterEntry[], cap: E[]): Map<number, E | null> {
  const full = (e: E) => { const [last, first] = e.name.split(',').map((s) => s.trim()); return nameKey(`${first ?? ''} ${last ?? ''}`); };
  const lastOf = (e: E) => nameKey(e.name.split(',')[0] ?? '');
  const firstOf = (e: E) => nameKey(e.name.split(',')[1] ?? '');
  const out = new Map<number, E | null>();
  for (const p of roster) {
    const key = nameKey(`${p.first} ${p.last}`), last = nameKey(p.last), first = nameKey(p.first);
    const sameBirth = (e: E) => capDate(e.born) === p.birthDate;
    const hit =
      cap.find((e) => e.club === p.club && full(e) === key && sameBirth(e)) ??
      cap.find((e) => full(e) === key && sameBirth(e)) ??
      cap.find((e) => lastOf(e) === last && sameBirth(e)) ??
      cap.find((e) => e.club === p.club && firstOf(e) === first && sameBirth(e)) ??
      cap.find((e) => e.club === p.club && full(e) === key && capDate(e.born) === null) ??
      null;
    out.set(p.id, hit);
  }
  return out;
}

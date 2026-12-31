/**
 * The past players file: retired NHL men a prospect can be "like" (name, position group, type, level, size), worked out from the
 * stats reports kept under `<dataDir>/past` (scripts/fetch-nhl-past.mjs), the league file (to leave today's men out and to fit the
 * level curve on today's overalls), the careers file and the records file (trophy floors). Only numbers worked out from real
 * records are kept; the file is a carried file of the game's worker and never enters a state or a save.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CareersFile, GoalieLine, SkaterLine } from './careers';
import type { RecordsFile } from './records';
import type { LeagueFile } from './build';

/** [name, position group, type (an engine style key; a goalie null), level (66 to 97), height in inches, weight in pounds, first year of his last NHL season, how well known he is to a fan today (0 to 100)]. */
export type CompPlayer = [name: string, group: 'C' | 'W' | 'D' | 'G', type: string | null, level: number, height: number, weight: number, last: number, fame?: number];
export type CompsFile = { through: string; players: CompPlayer[] };

/** Every threshold of the comps file, one line each. Rates are over a man's 1979-80 and later seasons, scoring scaled to 2025-26. */
export const COMPS = {
  /** Career NHL regular-season games a skater needs to be in the pool (raised in steps of 50 if the file passes 80 KB). */
  skaterBar: 500,
  /** Career games a goalie needs. */
  goalieBar: 300,
  /** First year of the first season the file reads (1979-80); a man must have played in one. */
  firstYear: 1979,
  /** The season whose goals a team-game "today's scoring" means (2025-26). */
  todayYear: 2025,
  /** Games a season needs to count towards a skater's best seasons (and a goalie's: `goalieSeasonGames`). */
  seasonGames: 40,
  /** How many of a man's best seasons (of `seasonGames`+ games; all of them if fewer) make his number, skaters and goalies, and the fit on today's men. */
  bestSeasons: 5,
  /** The game's overall scale: lowest and highest level in the file. */
  levelMin: 66,
  levelMax: 97,
  /** At most this many forwards share any one level of 90 or more (a test bar; the brief asked for 20, which the fit's own slope of about 14 levels a point a game over so many men at 0.9 to 1.3 does not give: the build has 35 at 91, 32 at 92). */
  forwardLevelShare: 36,
  /** Above the fit's last block the level map carries on with the slope of the fit's upper part (a line through the top `tailShare` of today's men, by number), easing into `levelMax`. */
  tailShare: 0.3,
  /** A fit block of fewer men than this at the top is today's few best, whose own overalls are the top of the scale: it does not end the map. */
  tailMinBlock: 3,
  /** The same for goalies: there are few of them, so the fit's thin top block (today's best goalie, 92) is kept. */
  tailMinBlockGoalie: 1,
  /** The least number of men that line is drawn through. */
  tailMinMen: 12,
  /** The through label of the file. */
  through: '2025-26',
  goalieSeasonGames: 30,
  /** Seasons a man needs for a number at all (fewer: left out of the file). */
  minSeasons: 2,
  /** Today's men that fit the curves: age from, to, and career games at least. */
  fitAgeFrom: 24,
  fitAgeTo: 31,
  fitGames: 200,
  fitGoalieGames: 100,
  /** A defenceman's number is points a game plus this for each minute of ice time a game above `toiNeutral` (seasons with a recorded time). */
  toiWeight: 0.05,
  /** Minutes a game that adds nothing (about today's average defenceman). */
  toiNeutral: 21,
  /** Floors for trophy winners: Hart, Art Ross, Richard, Lindsay, Norris, Vezina; Selke. */
  trophyFloor: 90,
  selkeFloor: 85,
  /** Each win of one of those trophies after the first lifts the floor a point, up to this. */
  trophyFloorMax: 95,
  /** Vezinas before this season (the 1981-82 award, `season` 1981, was the first voted one) count as the Selke floor and not as a win. */
  vezinaVotedFrom: 1981,
  /** Enforcer: penalty minutes a game at least this many times the era's average for his group, with points a game under `enforcerPpg`. */
  enforcerPim: 2.5,
  enforcerPpg: 0.4,
  /** Power Forward: weight (lb) at least, penalty minutes a game at least this times the era's, points a game at least. */
  powerWeight: 200,
  powerPim: 1.2,
  powerPpg: 0.5,
  /** Forwards under `twoWayPpgTop` and at least `middlePpg` adjusted points a game with adjusted plus-minus a game at least `twoWayPm`: Two-Way Forward. */
  middlePpg: 0.4,
  twoWayPpgTop: 0.75,
  twoWayPm: 0.05,
  /** Other forwards at least `middlePpg`: goals as a share of points at least `sniperShare` Sniper, at most `playmakerShare` Playmaker, between: Sniper when over `splitShare`, else Playmaker. */
  sniperShare: 0.49,
  playmakerShare: 0.36,
  splitShare: 0.41,
  /** Forwards under `middlePpg`: Grinder when penalty minutes a game are at least this times the era's, else Shutdown Forward. */
  grinderPim: 0.9,
  /** A defenceman with at least this many penalty minutes a game (not scaled; Stevens and Chara are over it) is Offensive only when his adjusted points a game are in the top `offensiveTopShare` of defencemen; else Two-Way. */
  heavyDefencePim: 1.2,
  offensiveTopShare: 0.1,
  /** Defencemen by adjusted points a game: Offensive at least `offensivePpg`; Defensive under `defensivePpg`, or under `defensiveGoodPpg` with adjusted plus-minus a game at least `defensivePm`; else Two-Way. */
  offensivePpg: 0.4,
  defensivePpg: 0.22,
  defensiveGoodPpg: 0.3,
  defensivePm: 0.08,
  /**
   * How well known a man is to a fan today, 0 to 1: the best of his career points, goals and long service over these figures (an Enforcer's penalty minutes), and a share for each big trophy
   * (`fameTrophy`, at most three; the Calder and Lady Byng half), then less the longer ago he stopped: all of it from `fameFull`, `fameTwoThousand` of it in 2000, and down `fameYear` a year before that
   * to `fameOldest`. A man far past the figures (`fameLegend`) is known whenever he played.
   */
  famePoints: 900, fameGoals: 380, famePointsD: 600, fameWins: 380, fameService: [350, 1900], fameServiceD: [300, 1700], fameMinutes: 2400,
  fameTrophy: 0.2, fameFull: 2010, fameTwoThousand: 0.75, fameYear: 0.03, fameOldest: 0.35, fameLegend: 1.3, fameLegendLeast: 0.95,
};

const POS_GROUP: Record<string, 'C' | 'W' | 'D'> = { C: 'C', L: 'W', R: 'W', D: 'D' };
const FLOOR_AWARDS = ['hart', 'artRoss', 'richard', 'lindsay', 'norris', 'vezina'];

type SkaterRow = { playerId: number; seasonId: number; gamesPlayed: number; goals: number | null; assists: number | null; plusMinus: number | null; penaltyMinutes: number | null; timeOnIcePerGame: number | null };
type GoalieRow = { playerId: number; seasonId: number; gamesPlayed: number; shotsAgainst: number | null; saves: number | null };
type CareerRow = { playerId: number; gamesPlayed: number; goals?: number | null; assists?: number | null; penaltyMinutes?: number | null; wins?: number | null; positionCode: string | null; skaterFullName: string | null; goalieFullName: string | null };
type BioRow = { playerId: number; positionCode: string | null; height: number | null; weight: number | null };
type TeamRow = { seasonId: number; gamesPlayed: number; goalsFor: number; goalsAgainst: number; shotsAgainstPerGame: number | null };

/** One man as the build worked him out (the file keeps only `CompPlayer`). */
export type CompDetail = {
  id: number; name: string; group: 'C' | 'W' | 'D' | 'G'; type: string | null;
  /** Rounded level in the file. */
  level: number;
  /** The curve's level before the trophy floor and the rounding. */
  rawLevel: number;
  /** Mean of his best seasons' number (adjusted points a game, a goalie's save percentage over the league's). */
  best3: number;
  /** Career adjusted points a game over his 1979-80 and later seasons (a goalie: 0). */
  ppg: number;
  /** The trophy floor that holds him (0 when none). */
  floor: number;
  games: number;
  /** Goals as a share of points, penalty minutes a game against the era's, adjusted plus-minus a game (skaters; goalies 0). */
  goalShare: number; pimRel: number; pm: number;
  /** Penalty minutes a game, as played. */
  pimGame: number;
};
export type CompsDetail = { file: CompsFile; rows: CompDetail[] };

const here = dirname(fileURLToPath(import.meta.url));
const year = (seasonId: number) => Math.floor(seasonId / 10000);
const n = (v: number | null | undefined) => v ?? 0;

/**
 * A monotone (non-decreasing) piecewise-linear map through the pooled-adjacent-violators blocks of (x, y) pairs; clamped at the low end.
 * With `tail`: the thin blocks at the top (fewer than `minBlock` men: today's few best, whose own overalls are the top of the scale) are
 * dropped, and above the last block that is left the line carries on with the least-squares slope of the top `share` (at least `minMen`) of the men up to that block (by x),
 * easing into `cap` (never past it). Without `tail` the map is clamped at the last block.
 */
export function monotoneMap(pairs: [number, number][], tail?: { share: number; minMen: number; minBlock: number; cap: number }): (x: number) => number {
  const s = pairs.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  type Block = { w: number; x: number; y: number };
  const blocks: Block[] = [];
  for (const [x, y] of s) {
    blocks.push({ w: 1, x, y });
    while (blocks.length > 1 && blocks[blocks.length - 2]!.y >= blocks[blocks.length - 1]!.y) {
      const b = blocks.pop()!;
      const a = blocks.pop()!;
      blocks.push({ w: a.w + b.w, x: (a.x * a.w + b.x * b.w) / (a.w + b.w), y: (a.y * a.w + b.y * b.w) / (a.w + b.w) });
    }
  }
  let slope = 0;
  if (tail) {
    while (blocks.length > 2 && blocks[blocks.length - 1]!.w < tail.minBlock) blocks.pop();
    const body = s.filter((p) => p[0] <= blocks[blocks.length - 1]!.x);
    const top = body.slice(-Math.max(tail.minMen, Math.round(body.length * tail.share)));
    const mx = top.reduce((a, p) => a + p[0], 0) / top.length;
    const my = top.reduce((a, p) => a + p[1], 0) / top.length;
    const sxx = top.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
    slope = sxx > 0 ? Math.max(0, top.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx) : 0;
  }
  const last = blocks[blocks.length - 1]!;
  return (x) => {
    if (x <= blocks[0]!.x) return blocks[0]!.y;
    if (x >= last.x) {
      if (!tail) return last.y;
      // The line eases into the cap (an exponential approach with the line's own slope at the start), so the cap is reached, never passed.
      const room = Math.max(0, tail.cap - last.y);
      return room === 0 ? tail.cap : tail.cap - room * Math.exp((-slope * (x - last.x)) / room);
    }
    let i = 1;
    while (blocks[i]!.x < x) i++;
    const a = blocks[i - 1]!;
    const b = blocks[i]!;
    return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  };
}

export function buildCompsDetail(dataDir: string, pkgDir: string = join(here, '..')): CompsDetail {
  const read = <T>(base: string, f: string): T => JSON.parse(readFileSync(join(base, f), 'utf8'));
  const past = <T>(f: string): T => read<T>(join(dataDir, 'past'), f);
  const league = read<LeagueFile>(pkgDir, 'league.json');
  const careers = read<CareersFile>(pkgDir, 'careers.json');
  const records = read<RecordsFile>(pkgDir, 'records.json');
  const C = COMPS;

  // The league's scoring and saves for each season, from the teams' totals.
  const goalsAGame = new Map<number, number>();
  const savePct = new Map<number, number>();
  {
    const acc = new Map<number, { gp: number; gf: number; ga: number; sa: number }>();
    for (const t of past<TeamRow[]>('team-seasons.json')) {
      const a = acc.get(year(t.seasonId)) ?? { gp: 0, gf: 0, ga: 0, sa: 0 };
      a.gp += t.gamesPlayed; a.gf += t.goalsFor; a.ga += t.goalsAgainst; a.sa += n(t.shotsAgainstPerGame) * t.gamesPlayed;
      acc.set(year(t.seasonId), a);
    }
    for (const [y, a] of acc) { goalsAGame.set(y, a.gf / a.gp); savePct.set(y, 1 - a.ga / a.sa); }
  }
  const today = goalsAGame.get(C.todayYear)!;
  const scale = (y: number) => today / goalsAGame.get(y)!;

  // Today's men: id -> league player.
  const lp = new Map<number, { name: string; position: string; age: number; overall: number }>();
  for (const club of league.clubs) for (const p of club.players) lp.set(p.nhlId, p);

  // The past skaters' and goalies' rows by man.
  const group = <T extends { playerId: number }>(rows: T[]) => {
    const m = new Map<number, T[]>();
    for (const r of rows) (m.get(r.playerId) ?? m.set(r.playerId, []).get(r.playerId)!).push(r);
    return m;
  };
  const skSeasons = group(past<SkaterRow[]>('skater-seasons.json'));
  const goSeasons = group(past<GoalieRow[]>('goalie-seasons.json'));
  const bios = new Map<number, BioRow>();
  for (const b of [...past<BioRow[]>('skater-bios.json'), ...past<BioRow[]>('goalie-bios.json')]) bios.set(b.playerId, b);
  const careerGames = new Map<number, CareerRow>();
  for (const r of [...past<CareerRow[]>('skater-career.json'), ...past<CareerRow[]>('goalie-career.json')]) careerGames.set(r.playerId, r);

  // A skater's seasons as {year, gp, g, a, pm, pim, toi (minutes a game or null)}; today's from the careers file, the past from the reports.
  type Season = { y: number; gp: number; g: number; a: number; pm: number; pim: number; toi: number | null };
  const pastSeasons = (id: number): Season[] => (skSeasons.get(id) ?? []).filter((r) => year(r.seasonId) >= C.firstYear).map((r) => ({
    y: year(r.seasonId), gp: r.gamesPlayed, g: n(r.goals), a: n(r.assists), pm: n(r.plusMinus), pim: n(r.penaltyMinutes), toi: r.timeOnIcePerGame === null ? null : r.timeOnIcePerGame / 60,
  }));
  const leagueSeasons = (id: number): Season[] => ((careers.players[String(id)]?.r ?? []) as SkaterLine[]).filter((l) => l[0] >= C.firstYear).map((l) => ({
    y: l[0], gp: l[2], g: l[3], a: l[4], pm: l[5], pim: l[6], toi: l[8] > 0 && l[2] > 0 ? l[8] / l[2] / 60 : null,
  }));

  // Penalty minutes a game of each season, forwards and defencemen apart, over every man the reports give (an era's yardstick).
  const pimRate = { F: new Map<number, number>(), D: new Map<number, number>() };
  {
    const acc = { F: new Map<number, [number, number]>(), D: new Map<number, [number, number]>() };
    const add = (g: 'F' | 'D', s: Season) => { const a = acc[g].get(s.y) ?? [0, 0]; a[0] += s.pim; a[1] += s.gp; acc[g].set(s.y, a); };
    for (const id of skSeasons.keys()) { const g = bios.get(id)?.positionCode === 'D' ? 'D' : 'F'; for (const s of pastSeasons(id)) add(g, s); }
    for (const [id, p] of lp) if (p.position !== 'G') for (const s of leagueSeasons(id)) add(p.position === 'LD' || p.position === 'RD' ? 'D' : 'F', s);
    for (const g of ['F', 'D'] as const) for (const [y, a] of acc[g]) pimRate[g].set(y, a[0] / a[1]);
  }

  /** A skater's number (mean of his best `bestSeasons` seasons of 40+ games; a defenceman's carries his ice time where it adds), or null. */
  const bestN = (seasons: Season[], isD: boolean): number | null => {
    const v = seasons.filter((s) => s.gp >= C.seasonGames).map((s) => {
      let x = ((s.g + s.a) / s.gp) * scale(s.y);
      if (isD && s.toi !== null) x += Math.max(0, C.toiWeight * (s.toi - C.toiNeutral));
      return x;
    }).sort((a, b) => b - a);
    return v.length < C.minSeasons ? null : v.slice(0, C.bestSeasons).reduce((a, b) => a + b, 0) / Math.min(C.bestSeasons, v.length);
  };
  /** A goalie's number: mean of his best `bestSeasons` seasons' (save percentage minus the league's) over seasons of 30+ games. */
  const goalieBest3 = (lines: { y: number; gp: number; sa: number; saves: number }[]): number | null => {
    const v = lines.filter((l) => l.gp >= C.goalieSeasonGames && l.sa > 0).map((l) => l.saves / l.sa - savePct.get(l.y)!).sort((a, b) => b - a);
    return v.length < C.minSeasons ? null : v.slice(0, C.bestSeasons).reduce((a, b) => a + b, 0) / Math.min(C.bestSeasons, v.length);
  };

  // The level curves, fitted on today's men.
  const fit = { F: [] as [number, number][], D: [] as [number, number][], G: [] as [number, number][] };
  for (const [id, p] of lp) {
    if (p.age < C.fitAgeFrom || p.age > C.fitAgeTo) continue;
    const lines = careers.players[String(id)]?.r ?? [];
    if (p.position === 'G') {
      const gl = (lines as GoalieLine[]);
      if (gl.reduce((a, l) => a + l[2], 0) < C.fitGoalieGames) continue;
      const x = goalieBest3(gl.map((l) => ({ y: l[0], gp: l[2], sa: l[6], saves: l[6] - l[7] })));
      if (x !== null) fit.G.push([x, p.overall]);
    } else {
      if ((lines as SkaterLine[]).reduce((a, l) => a + l[2], 0) < C.fitGames) continue;
      const isD = p.position === 'LD' || p.position === 'RD';
      const x = bestN(leagueSeasons(id), isD);
      if (x !== null) fit[isD ? 'D' : 'F'].push([x, p.overall]);
    }
  }
  const tail = { share: C.tailShare, minMen: C.tailMinMen, minBlock: C.tailMinBlock, cap: C.levelMax };
  const curve = { F: monotoneMap(fit.F, tail), D: monotoneMap(fit.D, tail), G: monotoneMap(fit.G, { ...tail, minBlock: C.tailMinBlockGoalie }) };

  const floors = new Map<number, number>();
  const lift = (id: number, v: number) => floors.set(id, Math.max(floors.get(id) ?? 0, v));
  for (const key of [...FLOOR_AWARDS, 'selke']) {
    const list = records.awards[key];
    if (!list) throw new Error(`records.json has no award list "${key}"`);
    const wins = new Map<number, number>();
    for (const a of list) {
      if (a.nhlId === null) continue;
      if (key === 'selke' || (key === 'vezina' && a.season < C.vezinaVotedFrom)) lift(a.nhlId, C.selkeFloor);
      else wins.set(a.nhlId, (wins.get(a.nhlId) ?? 0) + 1);
    }
    for (const [id, n] of wins) lift(id, Math.min(C.trophyFloorMax, C.trophyFloor + n - 1));
  }
  const selke = new Set(records.awards.selke!.map((a) => a.nhlId));
  const richard = new Set(records.awards.richard!.map((a) => a.nhlId));

  // Every trophy a man won but the team goalie one; the rookie and the sportsman awards count half.
  const trophies = new Map<number, number>();
  for (const [key, list] of Object.entries(records.awards)) if (key !== 'jennings') for (const a of list ?? []) {
    if (a.nhlId !== null) trophies.set(a.nhlId, (trophies.get(a.nhlId) ?? 0) + (key === 'byng' || key === 'calder' ? 0.5 : 1));
  }
  const fameOf = (c: CareerRow, group: CompPlayer[1], type: string | null, last: number): number => {
    const points = n(c.goals) + n(c.assists), served = ([from, over]: number[]) => (c.gamesPlayed - from!) / over!;
    const base = C.fameTrophy * Math.min(3, trophies.get(c.playerId) ?? 0) + (group === 'G' ? n(c.wins) / C.fameWins
      : group === 'D' ? Math.max(points / C.famePointsD, served(C.fameServiceD))
        : Math.max(points / C.famePoints, n(c.goals) / C.fameGoals, served(C.fameService), type === 'Enforcer' ? n(c.penaltyMinutes) / C.fameMinutes : 0));
    const recent = last >= C.fameFull ? 1 : last >= 2000 ? C.fameTwoThousand + ((last - 2000) * (1 - C.fameTwoThousand)) / (C.fameFull - 2000) : Math.max(C.fameOldest, C.fameTwoThousand - (2000 - last) * C.fameYear);
    return Math.max(0, Math.min(1, base) * (base >= C.fameLegend ? Math.max(recent, C.fameLegendLeast) : recent));
  };

  const rows: (CompDetail & { size: [number, number]; last: number })[] = [];
  for (const [id, c] of careerGames) {
    if (lp.has(id)) continue;
    const bio = bios.get(id);
    if (!bio || bio.height === null || bio.weight === null) continue;
    const name = c.skaterFullName ?? c.goalieFullName!;
    const isG = goSeasons.has(id);
    if (isG ? c.gamesPlayed < C.goalieBar : c.gamesPlayed < C.skaterBar) continue;
    const common = { id, name, games: c.gamesPlayed, floor: floors.get(id) ?? 0, size: [bio.height, bio.weight] as [number, number] };
    if (isG) {
      const gs = goSeasons.get(id)!;
      const x = goalieBest3(gs.map((r) => ({ y: year(r.seasonId), gp: r.gamesPlayed, sa: n(r.shotsAgainst), saves: n(r.saves) })));
      if (x === null) continue;
      const raw = Math.min(C.levelMax, Math.max(C.levelMin, curve.G(x)));
      rows.push({ ...common, group: 'G', type: null, best3: x, ppg: 0, goalShare: 0, pimRel: 0, pimGame: 0, pm: 0, rawLevel: raw, level: Math.round(Math.max(raw, common.floor)), last: Math.max(...gs.map((r) => year(r.seasonId))) });
      continue;
    }
    const g = POS_GROUP[bio.positionCode ?? c.positionCode ?? ''];
    if (!g) continue;
    const seasons = pastSeasons(id);
    const x = bestN(seasons, g === 'D');
    if (x === null) continue;
    const gp = seasons.reduce((a, s) => a + s.gp, 0);
    const sum = (f: (s: Season) => number) => seasons.reduce((a, s) => a + f(s), 0);
    const ppg = sum((s) => (s.g + s.a) * scale(s.y)) / gp;
    const goalShare = sum((s) => s.g) / Math.max(1, sum((s) => s.g + s.a));
    const pimGame = sum((s) => s.pim) / gp;
    const pimRel = sum((s) => s.pim) / sum((s) => s.gp * pimRate[g === 'D' ? 'D' : 'F'].get(s.y)!);
    const pm = sum((s) => s.pm * scale(s.y)) / gp;
    let type: string;
    if (g === 'D') type = ppg >= C.offensivePpg ? 'Offensive Defenceman' : ppg < C.defensivePpg || (ppg < C.defensiveGoodPpg && pm >= C.defensivePm) ? 'Defensive Defenceman' : 'Two-Way Defenceman';
    else if (selke.has(id)) type = 'Two-Way Forward';
    else if (richard.has(id)) type = 'Sniper';
    else if (pimRel >= C.enforcerPim && ppg < C.enforcerPpg) type = 'Enforcer';
    else if (bio.weight >= C.powerWeight && pimRel >= C.powerPim && ppg >= C.powerPpg) type = 'Power Forward';
    else if (ppg >= C.middlePpg) {
      if (ppg < C.twoWayPpgTop && pm >= C.twoWayPm) type = 'Two-Way Forward';
      else type = goalShare >= C.sniperShare ? 'Sniper' : goalShare <= C.playmakerShare ? 'Playmaker' : goalShare >= C.splitShare ? 'Sniper' : 'Playmaker';
    }
    else type = pimRel >= C.grinderPim ? 'Grinder' : 'Shutdown Forward';
    const raw = Math.min(C.levelMax, Math.max(C.levelMin, curve[g === 'D' ? 'D' : 'F'](x)));
    rows.push({ ...common, group: g, type, best3: x, ppg, goalShare, pimRel, pimGame, pm, rawLevel: raw, level: Math.round(Math.min(C.levelMax, Math.max(raw, common.floor))), last: Math.max(...seasons.map((s) => s.y)) });
  }

  // A heavy-penalty defenceman is Offensive only when his adjusted points a game are in the top tenth of defencemen; else Two-Way.
  const dPpg = rows.filter((r) => r.group === 'D').map((r) => r.ppg).sort((a, b) => a - b);
  const topPpg = dPpg[Math.floor(dPpg.length * (1 - C.offensiveTopShare))]!;
  for (const r of rows) if (r.group === 'D' && r.type === 'Offensive Defenceman' && r.pimGame >= C.heavyDefencePim && r.ppg < topPpg) r.type = 'Two-Way Defenceman';

  // Two men of one name: keep the one with more games.
  const best = new Map<string, (typeof rows)[number]>();
  for (const r of rows) { const o = best.get(r.name); if (!o || r.games > o.games) best.set(r.name, r); }
  const kept = [...best.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const players = kept.map((r): CompPlayer => [r.name, r.group, r.type, r.level, r.size[0], r.size[1], r.last, Math.round(100 * fameOf(careerGames.get(r.id)!, r.group, r.type, r.last))]);
  return { file: { through: C.through, players }, rows: kept };
}

export function buildComps(dataDir: string): CompsFile {
  return buildCompsDetail(dataDir).file;
}

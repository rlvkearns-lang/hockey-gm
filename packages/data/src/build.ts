/**
 * The league file: every club of the snapshot with every player on its roster file, rated (skater-ratings.ts,
 * goalie-ratings.ts), styled and badged by the engine (styleOf, earnedBadges), with an overall (overall.ts), his age at
 * the snapshot's date and his real line over the two seasons; and the real schedule. No lines or units: the sim's coach
 * makes them.
 *
 * A player belongs to the club whose roster file lists him (a traded man's stat rows name every club he played for).
 */
import { STYLES, SKATER_ATTRS, PLAYER_TYPES, type PlayerDef, type Position, type SkaterAttrs, type Style } from '@hockey/engine';
import { earnedBadges } from '@hockey/engine/src/badges';
import { blendHabits, stylesOf } from '@hockey/engine/src/styles';
import { createRng } from '@hockey/sim';
import { currentContract, type ClubCap, type Contract } from './contracts';
import { joinCap, loadSnapshot, type RosterEntry, type Snapshot } from './load';
import { overall, reading } from './overall';
import { percentiles, rating, withOlder, type Two } from './rates';
import { durability, finishingScale, isRegular, rateSkaters, readStyle, roundAll, roundHabits, styleBias, type SkaterIn, type SkaterOut } from './skater-ratings';
import { leagueSavePct, rateGoalie, withOlderGoalie, type GoalieIn } from './goalie-ratings';
import { TUNING } from './tuning';
import { shownRating } from './season';
import { calibrate, type CalibrationReport, type Target } from './calibrate';

export type RealLine = { gp: number; goals: number; assists: number; shots: number; toi: number; shotsAgainst?: number; saves?: number };
/** One real season's line: the season ("2025-26"); the season in progress when the data was taken also says the date it runs to. */
export type RealSeason = RealLine & { season: string; through?: string };
/** The owner's rule (Task 12): no man shows an overall under 65. A sim change that moves the calibrated accuracy by a point must not break it. */
const OVERALL_FLOOR = 65;

export type LeaguePlayer = PlayerDef & { nhlId: number; age: number; overall: number; real: RealLine | null; realSeasons?: RealSeason[]; contract: Contract | null };
export type ClubFile = { id: string; name: string; conference: string; division: string; colour: string; players: LeaguePlayer[]; cap: ClubCap };
export type LeagueFile = { season: string; snapshot: string; clubs: ClubFile[]; schedule: { id: string; date: string; home: string; away: string }[] | null; capLimits: { upper: number; lower: number } };

/** Whole years between `birth` and `on` (both YYYY-MM-DD). */
export function ageOn(birth: string, on: string): number {
  const [by, bm, bd] = birth.split('-').map(Number) as [number, number, number];
  const [y, m, d] = on.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

function positionOf(p: RosterEntry): Position {
  if (p.positionCode === 'G') return 'G';
  if (p.positionCode === 'D') return p.shootsCatches === 'R' ? 'RD' : 'LD';
  return p.positionCode === 'C' ? 'C' : p.positionCode === 'L' ? 'LW' : 'RW';
}

/** Base rating of a player with no NHL game in either season (TUNING.rookie). */
export function rookieBase(pick: number | null, age: number): number {
  const R = TUNING.rookie;
  return R.top - R.perLog * Math.log10(pick ?? R.unknownPick) + R.perYear * (Math.min(age, R.ageCap) - 19);
}

function rookieSkater(nhlId: number, position: Position, base: number): Omit<SkaterOut, 'target'> {
  const R = TUNING.rookie;
  const rng = createRng(nhlId + 0.75);
  const noise = SKATER_ATTRS.map(() => rng.gauss());
  const make = (bias: Partial<SkaterAttrs>): SkaterAttrs => roundAll(Object.fromEntries(SKATER_ATTRS.map((k, i) => [k, base + R.styleShare * (bias[k] ?? 0) + R.noise * noise[i]!])) as SkaterAttrs);
  const group = position === 'LD' || position === 'RD' ? 'D' : 'F';
  const mean = Object.fromEntries(['shoot', 'pass', 'carry', 'dump', 'hit', 'forecheck', 'netFront', 'joinRush', 'block'].map((h) => [h, stylesOf(group).reduce((a, k) => a + (STYLES[k].habits as Record<string, number>)[h]!, 0) / stylesOf(group).length]));
  let style = readStyle(position, make({}), mean as never);
  const attrs = make(styleBias(style.primary, style.secondary));
  attrs.durability = rating(TUNING.build.base + TUNING.durability.noise * noise[0]!);
  style = readStyle(position, attrs, blendHabits(style.primary, style.secondary));
  return { attrs, tendencies: roundHabits(blendHabits(style.primary, style.secondary)), style };
}

/** The season before `season` ("2026-27" gives "2025-26"). */
export function seasonBefore(season: string): string {
  const y = Number(season.slice(0, 4)) - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

type SeasonLabels = { season: string; snapshot: string };

/** Each real season he has numbers in, oldest first; the one in progress carries the snapshot date. */
function realSeasonsOf<S>(cur: S | undefined, prev: S | undefined, labels: SeasonLabels, line: (s: S) => RealLine): RealSeason[] {
  const out: RealSeason[] = [];
  if (prev !== undefined) out.push({ season: seasonBefore(labels.season), ...line(prev) });
  if (cur !== undefined) out.push({ season: labels.season, through: labels.snapshot, ...line(cur) });
  return out;
}

const skaterLine = (s: NonNullable<Two['cur']>): RealLine => ({ gp: s.gp, goals: s.goals, assists: s.assists, shots: s.shots, toi: s.toi });
const goalieLine = (s: NonNullable<GoalieIn['cur']>): RealLine => ({ gp: s.gp, goals: 0, assists: 0, shots: 0, toi: s.toi, shotsAgainst: s.shotsAgainst, saves: s.saves });

/** The sum of the seasons, field by field (what the ratings, the coach and career games read); null for none. */
function sumOf(rows: RealSeason[], goalie: boolean): RealLine | null {
  if (rows.length === 0) return null;
  const sum = (f: (s: RealSeason) => number) => rows.reduce((a, s) => a + f(s), 0);
  const line: RealLine = { gp: sum((s) => s.gp), goals: sum((s) => s.goals), assists: sum((s) => s.assists), shots: sum((s) => s.shots), toi: sum((s) => s.toi) };
  return goalie ? { ...line, shotsAgainst: sum((s) => s.shotsAgainst ?? 0), saves: sum((s) => s.saves ?? 0) } : line;
}

/** Sweater numbers: his own, else the lowest free number from 2 (goalies from 30). */
function numbers(roster: RosterEntry[]): Map<number, number> {
  const out = new Map<number, number>();
  const byClub = new Map<string, RosterEntry[]>();
  for (const p of roster) byClub.set(p.club, [...(byClub.get(p.club) ?? []), p]);
  for (const list of byClub.values()) {
    const used = new Set(list.map((p) => p.number).filter((n): n is number => n !== null));
    for (const p of list) {
      if (p.number !== null) { out.set(p.id, p.number); continue; }
      let n = p.positionCode === 'G' ? 30 : 2;
      while (used.has(n)) n++;
      used.add(n);
      out.set(p.id, n);
    }
  }
  return out;
}

/**
 * Production percentiles of one group (TUNING.production): goals and assists a 60 minutes as the calibration's targets
 * read them (pulled to the prior, eased for proven men), weighted, ranked among the group's regulars.
 */
export function productionPercentiles(targets: Target[], regular: boolean[]): number[] {
  const P = TUNING.production;
  const v = targets.map((t) => 60 * (P.goals * t.goals + P.assists * t.assists));
  return percentiles(v, v.filter((_, i) => regular[i]));
}

/**
 * Production on the scale of the overall's readings: the group's regulars' readings (overall.ts reading) at his
 * production percentile (linear between ranks), so blending it in reorders the group without moving its scale.
 */
export function productionReadings(pct: Map<string, number>, readings: Map<string, number>, regulars: string[]): Map<string, number> {
  const sorted = regulars.map((id) => readings.get(id)!).sort((a, b) => a - b);
  const at = (p: number) => {
    const x = Math.max(0, Math.min(sorted.length - 1, p * sorted.length - 0.5));
    const i = Math.floor(x), f = x - i;
    return sorted[i]! + f * ((sorted[Math.min(i + 1, sorted.length - 1)] ?? sorted[i]!) - sorted[i]!);
  };
  return new Map([...pct].map(([id, p]) => [id, at(p)]));
}

/** The league file of `snap`; `report` receives what the calibration could not reach. */
export function buildFrom(snap: Snapshot, report?: (r: CalibrationReport) => void): LeagueFile {
  const cap = joinCap(snap.roster, snap.cap);
  const clubGames = new Map(snap.clubs.map((c) => [c.abbrev, c.gamesPlayed]));
  const num = numbers(snap.roster);
  const ages = new Map(snap.roster.map((p) => [p.id, ageOn(p.birthDate, snap.date)]));
  const pickOf = (p: RosterEntry): number | null => snap.bioDraft.get(p.id) ?? cap.get(p.id)?.draftOverall ?? null;

  // Skaters by group, rated together.
  const rated = new Map<number, Omit<SkaterOut, 'target'>>();
  const targets = new Map<string, Target>();
  const groups = (['F', 'D'] as const).map((group) => {
    const ins: SkaterIn[] = [];
    for (const p of snap.roster) {
      if (p.positionCode === 'G' || (group === 'D') !== (p.positionCode === 'D')) continue;
      // Older seasons fill a thin recent sample (TUNING.older); a man with only older seasons is rated from them.
      const two: Two = withOlder({ cur: snap.skaters.cur.get(p.id), prev: snap.skaters.prev.get(p.id) }, snap.older.skaters.map((m) => m.get(p.id)));
      const position = positionOf(p);
      if (!two.cur && !two.prev && !two.older) { rated.set(p.id, rookieSkater(p.id, position, rookieBase(pickOf(p), ages.get(p.id)!))); continue; }
      ins.push({ nhlId: p.id, two, heightCm: p.heightCm, weightKg: p.weightKg, age: ages.get(p.id)!, clubGames: clubGames.get(p.club) ?? 0, position });
    }
    return { group, ins };
  });
  // Finishing on one scale for forwards and defencemen.
  const finish = finishingScale(groups.map((g) => g.ins), snap.shootoutRate);
  const productionPct = groups.map(() => new Map<string, number>());
  const regularIds = groups.map(() => [] as string[]);
  for (const [gi, { group, ins }] of groups.entries()) {
    const out = rateSkaters(ins, group, finish[gi]);
    const dur = durability(ins, group);
    ins.forEach((p, i) => { out[i]!.attrs.durability = dur[i]!; rated.set(p.nhlId, out[i]!); targets.set(String(p.nhlId), out[i]!.target); });
    const regular = ins.map((p) => isRegular(p.two));
    const prod = productionPercentiles(out.map((o) => o.target), regular);
    ins.forEach((p, i) => { productionPct[gi]!.set(String(p.nhlId), prod[i]!); if (regular[i]) regularIds[gi]!.push(String(p.nhlId)); });
  }

  // Goalies: the league's save percentage over every goalie who played (not only those on a roster).
  const goalieIds = new Set([...snap.goalies.cur.keys(), ...snap.goalies.prev.keys()]);
  const goalieIn = (id: number): GoalieIn => withOlderGoalie({ nhlId: id, cur: snap.goalies.cur.get(id), prev: snap.goalies.prev.get(id) }, snap.older.goalies.map((m) => m.get(id)));
  const league = leagueSavePct([...goalieIds].map(goalieIn));

  const clubs: ClubFile[] = snap.clubs.map((c) => ({ id: c.abbrev, name: c.name, conference: c.conference, division: c.division, colour: c.colour, players: [], cap: { hit: 0, dead: 0, space: 0 } }));
  const clubOf = new Map(clubs.map((c) => [c.id, c]));
  const y = Math.floor(snap.season / 10000);
  const season = `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  const labels: SeasonLabels = { season, snapshot: snap.date };
  for (const p of snap.roster) {
    const position = positionOf(p);
    const base = {
      id: String(p.id), name: `${p.first} ${p.last}`, number: num.get(p.id)!, position,
      heightCm: p.heightCm, weightKg: p.weightKg, subType: null, form: 0, morale: 0, fatigue: 0,
    };
    let def: PlayerDef, realSeasons: RealSeason[];
    if (position === 'G') {
      const g = goalieIn(p.id);
      const played = g.cur !== undefined || g.prev !== undefined || g.older !== undefined;
      const r = rateGoalie(g, league, played ? undefined : rookieBase(pickOf(p), ages.get(p.id)!));
      def = { ...base, shoots: 'L', catches: p.shootsCatches, type: 'Goalie', attrs: r.attrs, goalie: r.goalie, tendencies: { ...PLAYER_TYPES.Goalie!.tendencies } };
      realSeasons = realSeasonsOf(g.cur, g.prev, labels, goalieLine);
    } else {
      const s = rated.get(p.id)!;
      def = { ...base, shoots: p.shootsCatches, type: STYLES[s.style.primary as Style].typeKey, style: s.style, attrs: s.attrs, goalie: null, tendencies: s.tendencies };
      realSeasons = realSeasonsOf(snap.skaters.cur.get(p.id), snap.skaters.prev.get(p.id), labels, skaterLine);
    }
    def.badges = earnedBadges(def);
    clubOf.get(p.club)!.players.push({ ...def, nhlId: p.id, age: ages.get(p.id)!, overall: overall(def), real: sumOf(realSeasons, position === 'G'), realSeasons, contract: null });
  }
  // Finishing, shooting and passing through the sim, then badges and overalls from the final ratings.
  // Production on each group's scale of readings (from the ratings before the calibration's finishing nudge).
  const readings = new Map(clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G').map((p) => [p.id, reading(p)]));
  const production = new Map(groups.flatMap((_, gi) => [...productionReadings(productionPct[gi]!, readings, regularIds[gi]!)]));
  const cal = calibrate(clubs, targets, production);
  report?.(cal);
  for (const c of clubs) c.players = c.players.map((p) => { const q = { ...p, badges: earnedBadges(p) }; return { ...q, overall: overall(q, production.get(q.id)) }; });
  // Ratings leave the build on the shown scale (the sim's RATING_MAP), to one decimal: the map of a whole tuned rating is exact
  // to one decimal, so the games are exactly the tuned ones. The build itself, badges and styles included, works on the
  // tuned scale.
  const shown = <T extends Record<string, number>>(r: T): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, shownRating(v)])) as T;
  for (const c of clubs) c.players = c.players.map((p) => ({ ...p, attrs: shown(p.attrs), goalie: p.goalie === null ? null : shown(p.goalie), overall: Math.max(OVERALL_FLOOR, shownRating(p.overall)) }));
  // Contracts (display only; the sim never reads them): each man's current contract, each club's cap summary.
  const contracts = joinCap(snap.roster, snap.contracts.entries);
  for (const c of clubs) {
    const cap = snap.contracts.caps.get(c.id);
    if (cap !== undefined) c.cap = cap;
    c.players = c.players.map((p) => ({ ...p, contract: currentContract(contracts.get(p.nhlId)?.contracts ?? [], season) }));
  }
  return { season, snapshot: snap.date, clubs, schedule: snap.schedule, capLimits: snap.contracts.limits ?? { upper: 0, lower: 0 } };
}

export function buildLeague(dataDir: string): LeagueFile {
  return buildFrom(loadSnapshot(dataDir));
}

/** Clubs short of 12 forwards, 6 defencemen or 2 goalies, one line each. */
export function shortfalls(league: LeagueFile): string[] {
  const out: string[] = [];
  for (const c of league.clubs) {
    const f = c.players.filter((p) => p.position === 'C' || p.position === 'LW' || p.position === 'RW').length;
    const d = c.players.filter((p) => p.position === 'LD' || p.position === 'RD').length;
    const g = c.players.filter((p) => p.position === 'G').length;
    if (f < 12 || d < 6 || g < 2) out.push(`${c.id}: ${f} forwards, ${d} defencemen, ${g} goalies (needs 12, 6, 2)`);
  }
  return out;
}

/** Roster players the contracts site's pages could not be joined to, as "CLUB First Last". */
export function unjoined(snap: Snapshot): string[] {
  const cap = joinCap(snap.roster, snap.cap);
  return snap.roster.filter((p) => cap.get(p.id) === null).map((p) => `${p.club} ${p.first} ${p.last}`);
}

/** Roster players with no contract in the league file, as "CLUB First Last (reason)": no page entry, or none covering the season. */
export function withoutContract(league: LeagueFile, snap: Snapshot): string[] {
  const entry = joinCap(snap.roster, snap.contracts.entries);
  const out: string[] = [];
  for (const c of league.clubs) for (const p of c.players) if (p.contract === null) out.push(`${c.id} ${p.name} (${entry.get(p.nhlId) === null ? 'no page entry' : 'no contract for the season'})`);
  return out;
}

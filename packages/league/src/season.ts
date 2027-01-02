/**
 * Running the season. `simDay` copies the state once and plays the next day with games; `simUntil` copies once and
 * plays day after day on its copy, so neither copies per game. Phase changes happen at the end of the day that causes
 * them (the last regular-season day seeds the playoffs and schedules their first games; a round's last game schedules
 * the next round; the final ends the season), so a state is always either finished or has its next games on the
 * schedule. Invariant: every game on a day before `state.day` has been played, and none on a later day. The day
 * `state.day` itself may be open: "Play next game" plays the user's game on his day and nothing else, so some of that
 * day's games are played and some are not, and `state.day` is that day. Everything that belongs to the end of a day (the
 * day's three stars, trimming old box scores, the end of the regular season and the playoff seeding, a playoff series'
 * next games, the next round, the champion) happens when the day's last game is played, never while it is open.
 *
 * Each game's seed comes from the league seed and the game id only (util.ts gameSeed), so results do not depend on the
 * order of play or on how the season was chunked.
 */
import { assessGame, copyHealth, newHealth, recordAbsences } from './injuries';
import { prepareReserves } from './medical-roster';
import { coachRoster, type TrialWatch } from './coach-request';
import { settleRoles } from './role-promise';
import { TUNING as SIM_TUNING, type GameSimulator, type SimResult } from '@hockey/sim';
import { coachPlan } from './coach';
import { advance, firstGames, roundOf, scoreSeries, seedPlayoffs } from './playoffs';
import { generateSchedule, scheduleFromFile } from './schedule';
import { emptyRecord, places, playoffCertainty } from './standings';
import { attrsBefore, growthStep, habitLineOf, habitsAt, makeDev, rerate } from './growth';
import { firstYear } from './labels';
import { careerBaseFrom, marksPassed, ordinal } from './careers';
import { initialGames, shownFor } from './potential';
import { addDepth } from './depth-stats';
import { addGame, emptyBook } from './stats';
import { speedOf } from './rules';
import { TUNING } from './tuning';
import { scoutMonth, withScouts } from './scouting';
import { withTalk } from './talk';
import { peopleDay, withPeople } from './people';
import { dealsDay } from './people-deal';
import { tradeDay } from './trade-day';
import { scoutLetters } from './scout-letters';
import { startPicks } from './picks';
import { handInLists } from './trade-list';
import { classLift, makeClass, prospectMonth, seedProspects, takenNames, withDraftSlots } from './prospects';
import type { CareersFile, ClubState, GameRecord, GameSlot, LeagueFile, LeagueRules, LeagueState, NewsItem, PicksFile, ProspectsFile, StatBook } from './types';
import { calendarDate } from './season-day';
import { addDays, dateOf, dayNumber, gameSeed } from './util';

export function newLeague(file: LeagueFile, userClub: string, seed: number, opts?: { injuries?: boolean; rules?: LeagueRules; growth?: boolean; careers?: CareersFile; prospects?: ProspectsFile; market?: boolean; trades?: boolean; picks?: PicksFile; talk?: boolean; people?: boolean }): LeagueState {
  if (opts?.market === true && opts.growth !== true) throw new Error('the market needs growth on');
  if (opts?.trades === true && opts.market !== true) throw new Error('trades need the market');
  let clubs: ClubState[] = file.clubs.map((c) => ({
    id: c.id, name: c.name, conference: c.conference, division: c.division, colour: c.colour,
    players: c.players, cap: c.cap, lines: null, units: null, tactics: null, goalie: null, scratches: [],
  }));
  if (opts?.prospects !== undefined) clubs = withDraftSlots(clubs, opts.prospects);
  if (!clubs.some((c) => c.id === userClub)) throw new Error(`no team ${userClub} in the league file`);
  const ids = new Set(clubs.map((c) => c.id));
  let start: string;
  let schedule: GameSlot[];
  if (file.schedule !== null && file.schedule.length > 0) {
    start = file.schedule.reduce((m, g) => (g.date < m ? g.date : m), file.schedule[0]!.date);
    const z = dayNumber(start);
    schedule = scheduleFromFile(file.schedule, (d) => dayNumber(d) - z);
  } else {
    const year = /^\d{4}/.exec(file.season)?.[0];
    start = year !== undefined ? `${year}-10-07` : TUNING.defaultStart;
    schedule = generateSchedule(clubs, seed, 84, { start });
  }
  for (const s of schedule) if (!ids.has(s.home) || !ids.has(s.away)) throw new Error(`game ${s.id}: ${s.home} v ${s.away} names a team not in the league`);
  const records: LeagueState['records'] = {};
  for (const c of clubs) records[c.id] = emptyRecord();
  const growth = opts?.growth === true;
  const dev: LeagueState['dev'] = {};
  if (growth) for (const c of clubs) for (const p of c.players) dev[p.id] = makeDev(p, seed);
  const stats = { regular: emptyBook(), playoffs: emptyBook() };
  const gamesBefore = growth ? initialGames(clubs) : {};
  const shown = growth ? shownFor({ clubs, dev, stats, seed, season: file.season, gamesBefore }) : {};
  // The draft's pools and the first class (the real picks when a file is given, else generated pools); only with growth on.
  const prospects = growth ? firstProspects(clubs, seed, file.season, opts?.prospects, opts?.rules) : undefined;
  const trade = opts?.trades === true ? { picks: startPicks({ season: file.season, clubs }, opts.picks), offers: [], block: [], done: [], refused: { day: -1, keys: [] }, got: {}, next: 1 } : undefined;
  // A league with trades stores the cap the rules use from its first day: the players' hits and the itemised dead money (none yet).
  const stored = opts?.trades === true ? clubs.map((c) => { const hit = c.players.reduce((a, p) => a + (p.contract?.capHit ?? 0), 0); return { ...c, cap: { hit, dead: 0, space: file.capLimits.upper - hit } }; }) : clubs;
  if (opts?.talk === true && prospects === undefined) throw new Error('talk needs growth and prospects');
  const made = withScouts({
    ...(opts?.injuries ? { health: newHealth() } : {}), ...(opts?.rules === undefined ? {} : { rules: opts.rules }),
    version: 3, season: file.season, seed, userClub, day: 0, start, clubs: stored, capLimits: file.capLimits, schedule, results: {},
    playoffs: null, phase: 'regular', news: [], records, stats,
    growth, dev, trend: null, shown, gamesBefore, offseason: null, history: [],
    ...(growth ? { habitLine: habitLineOf(clubs.flatMap((c) => c.players)), careerBase: careerBaseFrom(clubs, opts?.careers, undefined) } : {}),
    ...(prospects !== undefined ? { prospects } : {}),
    ...(opts?.market === true ? { market: { step: 'season' as const, day: 0, auto: false, directions: {}, bids: [], offers: [], signed: [], talks: [], unqualified: [] } } : {}),
    ...(trade !== undefined ? { trade } : {}),
  });
  if (made.health) for (const team of made.clubs) prepareReserves(made, team);
  const ready = handInLists(made);
  return opts?.talk === true ? (opts.people === true ? withPeople(withTalk(ready)) : withTalk(ready)) : ready;
}

/** A new league's prospects: the real pools (or generated ones) and the class of the draft that ends the season. */
function firstProspects(clubs: ClubState[], seed: number, season: string, file: ProspectsFile | undefined, rules: LeagueRules | undefined) {
  const year = firstYear(season) + 1;
  const real = seedProspects(file, clubs, seed, year);
  return [...real, ...makeClass(seed, year, file?.shares, takenNames({ clubs, prospects: real }), classLift({ seed, ...(rules === undefined ? {} : { rules }) }, year))];
}

/** Playoff game ids of a later season start with its first year (the regular season's ids do too), so no game id or seed repeats across seasons. */
const gameIdPrefix = (st: LeagueState): string => (st.history.length > 0 ? `${firstYear(st.season)}-` : '');

/** The days (counted from `start`) of the firsts of November to April that fall after `fromDay` and on or before `toDay`. */
export function stepDays(start: string, fromDay: number, toDay: number): number[] {
  const z = dayNumber(start);
  const [y0, m0] = start.split('-').map(Number) as [number, number];
  const out: number[] = [];
  for (let i = 0; i < 1200; i++) {
    const y = y0 + Math.floor((m0 - 1 + i) / 12), m = ((m0 - 1 + i) % 12) + 1;
    const day = dayNumber(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`) - z;
    if (day > toDay) break;
    if (day > fromDay && (m >= 11 || m <= 4)) out.push(day);
  }
  return out;
}

/** The steps due between two days: one for each first of the month from November to April passed (after `fromDay`, up to `toDay`). */
export const monthSteps = (start: string, fromDay: number, toDay: number): number => stepDays(start, fromDay, toDay).length;

/** `played` for a growth step: games dressed over his club's games: 1 at `playedFull` or more, a line below, at least `playedAtLeast`; 1 when the club has no game yet. */
export function playedShare(dressed: number, clubGames: number): number {
  const G = TUNING.growth;
  return clubGames === 0 ? 1 : Math.min(1, Math.max(G.playedAtLeast, dressed / clubGames / G.playedFull));
}

/**
 * Growth steps due as the day counter moves to `toDay` (on a working copy: it replaces clubs, dev stays, trend is set).
 * `fromDay`: the steps already taken reach this day. `played`: games dressed so far over his club's games so far (1 at 60%
 * or more, a straight line below, at least 0.3; 1 for a club with no game yet).
 */
function growStep(st: LeagueState, fromDay: number, toDay: number): void {
  if (!st.growth) return;
  const G = TUNING.growth, speed = speedOf(st);
  const last = st.trend?.day ?? -1;
  for (const day of stepDays(st.start, Math.max(fromDay, last), toDay)) {
    const stamp = `${st.season}:${addDays(st.start, day).slice(0, 7)}`;
    const before: Record<string, number> = {};
    const attrs: Record<string, number[]> = {};
    const book = st.stats.regular;
    st.clubs = st.clubs.map((c) => {
      const gp = st.records[c.id]?.gp ?? 0;
      return {
        ...c,
        players: c.players.map((p) => {
          before[p.id] = p.overall;
          attrs[p.id] = attrsBefore(p);
          const d = st.dev[p.id];
          if (d === undefined) return p;
          const dressed = (p.position === 'G' ? book.goalies[p.id]?.gp : book.skaters[p.id]?.gp) ?? 0;
          const played = playedShare(dressed, gp);
          const q = rerate(growthStep(p, d, G.monthShare, played, st.seed, stamp, speed), d);
          return st.habitLine === undefined ? q : habitsAt(q, d, st.habitLine);
        }),
      };
    });
    st.trend = { day, overall: before, attrs };
    if (st.prospects !== undefined) st.prospects = prospectMonth(st, TUNING.prospects.line.monthShare);
    if (st.scouts !== undefined && st.prospects !== undefined) {
      const viewed = st.viewings, waited = st.sent;
      const seen = scoutMonth(st);
      st.viewings = seen.viewings; st.seenIn = seen.seenIn;
      if (seen.sent === undefined) delete st.sent; else st.sent = seen.sent;
      if (seen.sentFor === undefined) delete st.sentFor; else st.sentFor = seen.sentFor;
      if (seen.learned === undefined) delete st.learned; else st.learned = seen.learned;
      // The scouts' letters, dated the first of the month (a league without talk is left exactly as it was).
      if (st.talk !== undefined) st.talk = scoutLetters({ ...st, day }, viewed, waited).talk;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The day index: games by day and the sorted game days, cached per schedule array (rebuilt when it grows).

type DayIndex = { len: number; byDay: Map<number, GameSlot[]>; days: number[] };
const indexCache = new WeakMap<GameSlot[], DayIndex>();

function dayIndex(schedule: GameSlot[]): DayIndex {
  const hit = indexCache.get(schedule);
  if (hit !== undefined && hit.len === schedule.length) return hit;
  const byDay = new Map<number, GameSlot[]>();
  for (const s of schedule) { const l = byDay.get(s.day); if (l) l.push(s); else byDay.set(s.day, [s]); }
  const idx = { len: schedule.length, byDay, days: [...byDay.keys()].sort((a, b) => a - b) };
  indexCache.set(schedule, idx);
  return idx;
}

/** The last game day before `d` (-1 when none): every game on it has been played. */
function lastClosedBefore(idx: DayIndex, d: number): number {
  for (let i = idx.days.length - 1; i >= 0; i--) if (idx.days[i]! < d) return idx.days[i]!;
  return -1;
}

/** The first game day at or after `day`, or null. */
function firstDayFrom(idx: DayIndex, day: number): number | null {
  let lo = 0, hi = idx.days.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (idx.days[mid]! < day) lo = mid + 1; else hi = mid; }
  return lo < idx.days.length ? idx.days[lo]! : null;
}

/** The next day with games to play, or null when the season is over. */
export function nextGameDay(state: LeagueState): number | null {
  return state.phase === 'done' ? null : firstDayFrom(dayIndex(state.schedule), state.day);
}

// ---------------------------------------------------------------------------------------------------------------------
// Copying: once per simDay or simUntil call. Clubs and played game records are never mutated, so they are shared.

const copyBook = (b: StatBook): StatBook => {
  const skaters: StatBook['skaters'] = {}, goalies: StatBook['goalies'] = {};
  for (const k in b.skaters) skaters[k] = { ...b.skaters[k]! };
  for (const k in b.goalies) goalies[k] = { ...b.goalies[k]! };
  // The in-depth lists are replaced, never written into, so they may be shared.
  return { skaters, goalies, ...(b.teams === undefined ? {} : { teams: { ...b.teams } }) };
};

function copy(state: LeagueState): LeagueState {
  const records: LeagueState['records'] = {};
  for (const k in state.records) records[k] = { ...state.records[k]! };
  return {
    ...state,
    ...(state.health ? { health: copyHealth(state.health) } : {}),
    clubs: state.clubs.slice(),
    schedule: state.schedule.slice(),
    results: { ...state.results },
    playoffs: state.playoffs === null ? null : { ...state.playoffs, order: state.playoffs.order.slice(), series: state.playoffs.series.map((s) => ({ ...s, games: s.games.slice() })) },
    news: state.news.slice(),
    records,
    stats: { regular: copyBook(state.stats.regular), playoffs: copyBook(state.stats.playoffs) },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// One day, on a working copy (mutates it).

export function pushNews(st: LeagueState, day: number, item: Omit<NewsItem, 'day' | 'date'>): void {
  st.news.unshift({ day, date: st.offseason !== null && day === st.day ? calendarDate(st) : addDays(st.start, day), ...item });
  if (st.news.length > TUNING.newsCap) st.news.length = TUNING.newsCap;
}

// Preserve the evidence of a substitution after the goalie lines are gone.
function reliefPairs(goalies: SimResult['goalies']): { relief?: [string, string][] } {
  const relief: [string, string][] = [];
  for (const g of goalies) {
    if (!g.relief || g.toi <= 0) continue;
    const starter = goalies.find(p => p.side === g.side && !p.relief);
    if (starter) relief.push([starter.id, g.id]);
  }
  return relief.length ? { relief } : {};
}

const trim = (g: Extract<GameRecord, { trimmed?: undefined }>, archiveSpecialTeams: boolean): GameRecord => ({
  id: g.id, trimmed: true,
  ...reliefPairs(g.result.goalies),
  // Home can opt in to four counts before a rival's box goes away. The
  // default archive and the simulation's result object stay unchanged.
  ...(archiveSpecialTeams && g.result.team?.home && g.result.team?.away ? {
    pp: [g.result.team.home.ppGoals, g.result.team.home.ppOpportunities,
      g.result.team.away.ppGoals, g.result.team.away.ppOpportunities] as const,
  } : {}),
  result: {
    score: g.result.score, winner: g.result.winner, decidedIn: g.result.decidedIn, periods: g.result.periods,
    goals: g.result.goals, stars: g.result.stars, seed: g.result.seed,
  },
});

/**
 * The heat a game starts with (the sim's TUNING.heat): `rival` for two clubs of one division, plus `series` for each game
 * already played of a playoff series between the two (the n-th game of a series, ids end in -G<n>, has n - 1 behind it).
 */
function gameHeat(slot: GameSlot, home: ClubState, away: ClubState): number {
  let heat = home.division === away.division ? SIM_TUNING.heat.rival : 0;
  if (slot.round !== undefined) heat += SIM_TUNING.heat.series * Math.max(0, Number(slot.id.split('-G')[1]) - 1);
  return heat;
}

function playGame(st: LeagueState, slot: GameSlot, sim: GameSimulator, clubs: Map<string, ClubState>, playedYesterday: Set<string>, archive = false, watch?: TrialWatch): void {
  const playoff = slot.round !== undefined;
  const seed = gameSeed(st.seed, slot.id);
  const home = clubs.get(slot.home)!, away = clubs.get(slot.away)!;
  if (st.health) for (const team of [home, away]) {
    recordAbsences(st, team, slot.id);
    prepareReserves(st, team);
  }
  const hp = coachPlan(coachRoster(st, home, slot.id, watch), { backToBack: playedYesterday.has(home.id), gameSeed: seed });
  const ap = coachPlan(coachRoster(st, away, slot.id, watch), { backToBack: playedYesterday.has(away.id), gameSeed: seed ^ 0x68e31da4 });
  for (const [club, plan] of [[home, hp], [away, ap]] as const) {
    if (club.id !== st.userClub || plan.notes.length === 0) continue;
    const text = `Lines: ${plan.notes.join('; ')}`;
    if (!st.news.some((n) => n.kind === 'lineup' && n.text === text && n.day >= slot.day - 7)) pushNews(st, slot.day, { kind: 'lineup', text, club: club.id, game: slot.id });
  }
  // The game client opts into the richer game archive. Only its own team
  // needs shift data. Headless sims retain their original setup and result.
  const trackUnits = !archive ? null : slot.home === st.userClub ? 'home' : slot.away === st.userClub ? 'away' : null;
  const assessment = st.health && assessGame(st, slot, seed, hp.team, ap.team);
  const blocks = watch?.get(slot.id)?.blocks;
  const result = sim({
    ...(assessment ? { onContact: assessment.observe, withdrawals: assessment.withdrawals, relief: assessment.relief } : {}),
    ...(blocks ? { onBlock: play => blocks.push(play) } : {}),
    ...(trackUnits ? { trackUnits } : {}), ...(archive ? { depth: true as const } : {}), home: hp.team, away: ap.team, seed, kind: playoff ? 'playoff' : 'regular', heat: gameHeat(slot, home, away) });
  st.results[slot.id] = { id: slot.id, result };
  const winner = result.winner === 'home' ? slot.home : slot.away;

  if (!playoff) {
    for (const side of ['home', 'away'] as const) {
      const id = slot[side], r = st.records[id]!;
      const won = result.winner === side, ot = result.decidedIn !== 'regulation';
      r.gp++; r.gf += result.score[side]; r.ga += result.score[side === 'home' ? 'away' : 'home'];
      if (won) { r.w++; if (!ot) r.rw++; if (result.decidedIn !== 'shootout') r.row++; r.last += 'W'; if (side === 'home') r.homeW++; else r.awayW++; }
      else if (ot) { r.otl++; r.last += 'O'; if (side === 'home') r.homeOtl++; else r.awayOtl++; }
      else { r.l++; r.last += 'L'; if (side === 'home') r.homeL++; else r.awayL++; }
    }
  }
  const book = playoff ? st.stats.playoffs : st.stats.regular;
  addGame(book, result, { home: slot.home, away: slot.away }, playoff);
  addDepth(book, result, { home: slot.home, away: slot.away });
  newsForGame(st, slot, result, book, playoff, clubs);
  if (assessment) {
    for (const injury of assessment.finish()) {
      if (injury.ending) pushNews(st, slot.day, { kind: 'milestone', text: `${injury.name}'s career is over · ${injury.diagnosis}`, club: injury.team, game: slot.id, player: injury.id });
      if (injury.team !== st.userClub) continue;
      const play = { hit: 'Hit', block: 'Blocked shot', save: 'Save' }[injury.kind];
      pushNews(st, slot.day, { kind: 'lineup', text: [injury.name, play, injury.region].join(' · '),
        club: injury.team, game: slot.id, player: injury.id });
    }
    for (const team of [home, away]) prepareReserves(st, team);
  }

  if (playoff) {
    const s = scoreSeries(st.playoffs!, slot, winner);
    if (s.winner !== null) {
      const n = s.winsHigh + s.winsLow, lose = s.winner === s.high ? s.low : s.high;
      const text = `${clubs.get(s.winner)!.name} beat ${clubs.get(lose)!.name} in ${n} (${Math.max(s.winsHigh, s.winsLow)}-${Math.min(s.winsHigh, s.winsLow)}), round ${s.round}`;
      pushNews(st, slot.day, { kind: 'series', text, club: s.winner, game: slot.id });
      if (lose === st.userClub) pushNews(st, slot.day, { kind: 'playoffs', text: `${clubs.get(lose)!.name} are out of the playoffs`, club: lose });
    }
  }
}

function newsForGame(st: LeagueState, slot: GameSlot, r: SimResult, book: StatBook, playoff: boolean, clubs: Map<string, ClubState>): void {
  const name = (id: string) => clubs.get(id)?.name ?? id;
  const player = new Map<string, string>();
  const who = (id: string) => {
    if (player.size === 0) for (const c of [clubs.get(slot.home)!, clubs.get(slot.away)!]) for (const p of c.players.concat(st.health?.reserves[c.id] ?? [])) player.set(p.id, p.name);
    return player.get(id) ?? id;
  };
  if (slot.home === st.userClub || slot.away === st.userClub) {
    const extra = r.decidedIn === 'overtime' ? ' (OT)' : r.decidedIn === 'shootout' ? ' (SO)' : '';
    const [w, l] = r.winner === 'home' ? [slot.home, slot.away] : [slot.away, slot.home];
    const [ws, ls] = r.winner === 'home' ? [r.score.home, r.score.away] : [r.score.away, r.score.home];
    pushNews(st, slot.day, { kind: 'result', text: `${name(w)} ${ws}, ${name(l)} ${ls}${extra}${playoff ? `, ${slot.series} game ${slot.id.split('-G')[1]}` : ''}`, club: st.userClub, game: slot.id });
  }
  for (const l of r.skaters) {
    if (l.goals >= 3) pushNews(st, slot.day, { kind: 'hatTrick', text: `${who(l.id)} scores ${l.goals === 3 ? 'a hat trick' : `${l.goals} goals`} for the ${name(slot[l.side])}`, club: slot[l.side], player: l.id, game: slot.id });
    if (playoff) continue;
    const s = book.skaters[l.id]!;
    careerNews(st, slot, l.id, who(l.id), slot[l.side], false, [s.gp - 1, s.g - l.goals, s.g + s.a - l.goals - l.assists], [s.gp, s.g, s.g + s.a]);
    if (l.goals === 0 && l.assists === 0) continue;
    for (const t of TUNING.milestones.goals) if (s.g >= t && s.g - l.goals < t) pushNews(st, slot.day, { kind: 'milestone', text: `${who(l.id)} reaches ${t} goals`, club: slot[l.side], player: l.id, game: slot.id });
    const p = s.g + s.a, before = p - l.goals - l.assists;
    for (const t of TUNING.milestones.points) if (p >= t && before < t) pushNews(st, slot.day, { kind: 'milestone', text: `${who(l.id)} reaches ${t} points`, club: slot[l.side], player: l.id, game: slot.id });
  }
  if (!playoff) {
    for (const g of r.goalies) {
      const b = book.goalies[g.id]!;
      careerNews(st, slot, g.id, who(g.id), slot[g.side], true, [b.gp - 1, b.w - (g.decision === 'W' ? 1 : 0), b.so - (g.shutout ? 1 : 0)], [b.gp, b.w, b.so]);
      if (g.decision !== 'W') continue;
      const w = b.w;
      if ((TUNING.milestones.goalieWins as readonly number[]).includes(w)) pushNews(st, slot.day, { kind: 'milestone', text: `${who(g.id)} wins his ${w}th game`, club: slot[g.side], player: g.id, game: slot.id });
    }
    for (const side of ['home', 'away'] as const) {
      const id = slot[side];
      if (id !== st.userClub) continue;
      const tail = /(W+|[LO]+)$/.exec(st.records[id]!.last)?.[1] ?? '';
      if (tail.length >= TUNING.streakNews) {
        const text = tail[0] === 'W' ? `${name(id)} have won ${tail.length} straight` : `${name(id)} are winless in ${tail.length}`;
        pushNews(st, slot.day, { kind: 'streak', text, club: id, game: slot.id });
      }
    }
  }
  for (const g of r.goalies) {
    if (!g.shutout) continue;
    const other = name(slot[g.side === 'home' ? 'away' : 'home']);
    // A 0-0 game decided in a shootout: the loser stopped everything too, but his club lost.
    const text = g.decision === 'W' || g.decision === null ? `${who(g.id)} shuts out the ${other}` : `${who(g.id)} stopped all ${g.saves} shots in a shootout loss to the ${other}`;
    pushNews(st, slot.day, { kind: 'shutout', text, club: slot[g.side], player: g.id, game: slot.id });
  }
}

/**
 * Career marks passed in this game (regular season): his base from before the season plus the season's book, before and
 * after the game. Skater `[gp, g, p]`, goalie `[gp, w, so]`; a man with no base counts from zero.
 */
function careerNews(st: LeagueState, slot: GameSlot, id: string, name: string, club: string, goalie: boolean, before: number[], after: number[]): void {
  if (!st.growth) return; // a growth-off season plays as stage 1 did
  const base = st.careerBase?.[id] ?? [0, 0, 0], M = TUNING.careerMarks;
  const sum = (x: number[]) => [base[0]! + x[0]!, base[1]! + x[1]!, (goalie ? base[2]! : base[1]! + base[2]!) + x[2]!];
  const b = sum(before), a = sum(after);
  const put = (stat: NonNullable<NewsItem['careerMark']>['stat'], target: number, text: string) => {
    const item: Omit<NewsItem, 'day' | 'date'> = { kind: 'milestone', text, club, player: id, game: slot.id };
    // Preserve the original news on old saves. A missing opening book is not evidence of zero previous seasons.
    if (st.careerBase?.[id] && [0, 1, 2].every(i => Number.isSafeInteger(base[i]) && base[i]! >= 0)) {
      const i = stat === 'games' ? 0 : stat === 'goals' || stat === 'wins' ? 1 : 2;
      item.careerMark = { stat, target, prior: a[i]! - after[i]!, thisSeason: after[i]! };
    }
    pushNews(st, slot.day, item);
  };
  for (const m of marksPassed(b[0]!, a[0]!, { list: M.games })) put('games', m, `${name} plays his ${ordinal(m)} game`);
  if (goalie) {
    for (const m of marksPassed(b[1]!, a[1]!, { every: M.winsEvery, from: M.winsFrom })) put('wins', m, `${name} wins his ${ordinal(m)} game`);
    for (const m of marksPassed(b[2]!, a[2]!, { list: M.shutouts })) put('shutouts', m, `${name} earns his ${ordinal(m)} shutout`);
  } else {
    for (const m of marksPassed(b[1]!, a[1]!, { every: M.goalsEvery })) put('goals', m, `${name} scores his ${ordinal(m)} goal`);
    for (const m of marksPassed(b[2]!, a[2]!, { list: M.points })) put('points', m, `${name} reaches ${m.toLocaleString('en-US')} points`);
  }
}

/** The day's three stars across the league (once its last game is played). */
function starsNews(st: LeagueState, d: number, today: GameSlot[], clubs: Map<string, ClubState>): void {
  const W = TUNING.dayStars;
  const cand: { id: string; club: string; score: number; line: string; game: string }[] = [];
  for (const slot of today) {
    const g = st.results[slot.id];
    if (g === undefined || g.trimmed === true) continue;
    const r = g.result;
    for (const l of r.skaters) {
      const score = W.goal * l.goals + W.assist * l.assists + W.gwg * l.gwg;
      if (score > 0) cand.push({ id: l.id, club: slot[l.side], score, line: [l.goals > 0 ? `${l.goals} G` : '', l.assists > 0 ? `${l.assists} A` : ''].filter(Boolean).join(', '), game: slot.id });
    }
    for (const l of r.goalies) {
      const score = W.save * l.saves + (l.shutout ? W.shutout : 0) + (l.decision === 'W' ? W.win : 0);
      cand.push({ id: l.id, club: slot[l.side], score, line: `${l.saves} saves${l.shutout ? ', shutout' : ''}`, game: slot.id });
    }
  }
  cand.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const top = cand.slice(0, 3);
  if (top.length === 3) {
    const name = (c: (typeof top)[number]) => clubs.get(c.club)?.players.find((p) => p.id === c.id)?.name ?? st.health?.reserves[c.club]?.find(p => p.id === c.id)?.name ?? c.id;
    pushNews(st, d, { kind: 'stars', text: `Three stars: ${top.map((c) => `${name(c)} (${c.club}, ${c.line})`).join('; ')}`, player: top[0]!.id, club: top[0]!.club, game: top[0]!.game });
  }
}

/** Clubs that clinched a playoff place or were eliminated by the games played since `certainBefore`. */
function clinchNews(st: LeagueState, d: number, clubs: Map<string, ClubState>, certainBefore: Map<string, 'in' | 'out' | null> | null): void {
  if (certainBefore === null) return;
  const after = playoffCertainty(st);
  for (const c of st.clubs) {
    const now = after.get(c.id)!;
    if (now === certainBefore.get(c.id) || now === null) continue;
    pushNews(st, d, now === 'in'
      ? { kind: 'clinch', text: `${c.name} clinch a playoff place`, club: c.id }
      : { kind: 'eliminated', text: `${c.name} are eliminated from playoff contention`, club: c.id });
  }
}

/**
 * The trade step (leagues made with `trades`) for each calendar day from `from` to `to` on the working copy, `st.day` as it is then and put back after: a day's attempts are made once, when
 * the day begins, and a day without games is a day. `tradeDay` works on a fresh object (values are kept per state object) and its result is copied back; a closed window only lets offers lapse.
 */
function mornings(st: LeagueState, from: number, to: number, staff: boolean): void {
  if (st.trade === undefined && st.market === undefined) return;
  const keep = st.day;
  for (let x = from; x <= to; x++) {
    st.day = x;
    if (st.trade !== undefined) Object.assign(st, tradeDay({ ...st }, { staff }));
    if (st.market !== undefined) Object.assign(st, dealsDay({ ...st }));
  }
  st.day = keep;
}

const isMine = (st: LeagueState, s: GameSlot) => s.home === st.userClub || s.away === st.userClub;

/**
 * Plays the unplayed games of the next day with games on `st` (a working copy): all of them, or with `mineOnly` the user
 * club's game alone when he has one that day (the day then stays open unless his was the last left). Returns the number
 * of games played; 0 when there is nothing left to play.
 */
function playDay(st: LeagueState, sim: GameSimulator, mineOnly = false, staff = false, archiveSpecialTeams = false): number {
  const idx = dayIndex(st.schedule);
  const d = st.phase === 'done' ? null : firstDayFrom(idx, st.day);
  if (d === null) return 0;
  // Trades (leagues made with them): a day's attempts are made when it begins (the end of the day before, below); here is the catch for a first day, a save made before this and the days of a gap.
  mornings(st, st.day, d, staff);
  // Growth: the first of a month is a step when the counter reaches it, before any game of that day: so a first passed
  // over without games (a gap in the schedule) is stepped here, before the day's games.
  const lastClosed = st.growth ? lastClosedBefore(idx, d) : -1;
  if (st.growth) growStep(st, lastClosed + 1, d);
  if (st.health) st.day = d;
  const clubs = new Map(st.clubs.map((c) => [c.id, c]));
  const yesterday = new Set<string>();
  for (const s of idx.byDay.get(d - 1) ?? []) { yesterday.add(s.home); yesterday.add(s.away); }
  const today = idx.byDay.get(d)!.slice();
  const unplayed = today.filter((s) => st.results[s.id] === undefined);
  const mine = unplayed.filter((s) => isMine(st, s));
  const todo = mineOnly && mine.length > 0 ? mine : unplayed;
  const certainBefore = st.phase === 'regular' ? playoffCertainty(st) : null;
  // Watch only a promised trial. The observer lives for this day and
  // never goes in a game sheet or save. Quick sim sees the same play.
  const watching = mine.length && st.talk?.roles?.some(r => !r.outcome && r.coach &&
    r.team === st.userClub && r.season === st.season && mine.some(slot => slot.id === r.coach!.game));
  const watch: TrialWatch | undefined = watching ? new Map() : undefined;
  for (const slot of todo) playGame(st, slot, sim, clubs, yesterday, archiveSpecialTeams, watch && isMine(st, slot) ? watch : undefined);
  if (mine.length && st.talk?.roles?.some(r => !r.outcome)) {
    // Use the date of the actual game even if Quick Sim skipped off days.
    st.talk = settleRoles({ ...st, day: d }, watch).talk!;
  }
  if (mine.length && st.talk?.people !== undefined) {
    const after = peopleDay({ ...st, day: d });
    st.talk = after.talk!;
    st.clubs = after.clubs;
  }
  if (todo.length < unplayed.length) {
    // The day stays open: no stars, no trimming, nothing scheduled. Only the clinch news, which follows from what has been played.
    st.day = d;
    clinchNews(st, d, clubs, certainBefore);
    return todo.length;
  }
  // Growth: the firsts passed since the last closed game day (an open day was left with the same last closed day).
  st.day = d + 1;
  growStep(st, lastClosed + 1, d + 1);
  starsNews(st, d, today, clubs);
  clinchNews(st, d, clubs, certainBefore);

  // Trim box scores older than the last TUNING.keepFullDays days (never the user's club's): newest first, down to the
  // first day already trimmed (trimming only ever goes forward through the days).
  const keep = TUNING.keepFullDays;
  trimming: for (let i = idx.days.length - 1; i >= 0; i--) {
    const day = idx.days[i]!;
    if (day > d - keep) continue;
    for (const s of idx.byDay.get(day)!) {
      if (isMine(st, s)) continue;
      const g = st.results[s.id];
      if (g === undefined) continue;
      if (g.trimmed === true) break trimming;
      st.results[s.id] = trim(g, archiveSpecialTeams && s.round === undefined);
    }
  }

  const name = (id: string) => clubs.get(id)?.name ?? id;
  if (st.phase === 'regular' && firstDayFrom(idx, st.day) === null) {
    // The regular season is over: seed the playoffs and schedule their first games.
    const pl = places(st);
    const user = pl.get(st.userClub)!;
    st.playoffs = seedPlayoffs(st);
    st.phase = 'playoffs';
    pushNews(st, d, { kind: 'playoffs', text: `The regular season is over. Playoff teams: ${st.playoffs.order.map(name).join(', ')}` });
    pushNews(st, d, { kind: 'playoffs', text: user.place === null ? `${name(st.userClub)} miss the playoffs` : `${name(st.userClub)} make the playoffs`, club: st.userClub });
    const first = firstGames(st.playoffs, d + TUNING.playoffGap, st.start, gameIdPrefix(st));
    st.schedule.push(...first);
  } else if (st.phase === 'playoffs' && firstDayFrom(idx, st.day) === null) {
    const step = advance(st.playoffs!, d, st.start, name, gameIdPrefix(st));
    st.schedule.push(...step.slots);
    for (const n of step.news) pushNews(st, d, n);
    if (st.playoffs!.champion !== null) st.phase = 'done';
  }
  // The new day has begun: its trade attempts (offers that ran out lapse when the window shuts).
  mornings(st, st.day, st.day, staff);
  return todo.length;
}

// ---------------------------------------------------------------------------------------------------------------------

/** Plays the next day with games (a new state; the given one is not changed). Nothing left: the same state back. */
export function simDay(state: LeagueState, sim: GameSimulator, opts?: { staff?: boolean }): LeagueState {
  if (nextGameDay(state) === null) return state;
  const st = copy(state);
  playDay(st, sim, false, opts?.staff === true);
  return st;
}

/** The stops with a name (the top-bar buttons). */
export type NamedStop = 'nextUserGame' | 'day' | 'week' | 'seasonEnd' | 'roundEnd' | 'end';
/** Where a sim stops: a named stop, or the start of a date (YYYY-MM-DD): every day before it is played. */
export type SimStop = NamedStop | { date: string };

/** Unplayed games left in the schedule, plus an estimate of playoff games not yet scheduled. */
function remaining(st: LeagueState, stop: SimStop, until?: number): number {
  let left = 0;
  // A short stop (a day, a week, the user's next game) counts only the games on the days it will cover; the user's next
  // game stops after his game alone on his day. Games already played (on an open day) are not left.
  for (let i = st.schedule.length - 1; i >= 0 && st.schedule[i]!.day >= st.day; i--) {
    const s = st.schedule[i]!;
    if (st.results[s.id] !== undefined || (until !== undefined && s.day > until)) continue;
    if (stop === 'nextUserGame' && s.day === until && !isMine(st, s)) continue;
    left++;
  }
  if (until !== undefined) return left;
  if (stop === 'seasonEnd' || (stop === 'roundEnd' && st.phase === 'regular')) return st.phase === 'regular' ? left : 0;
  if (stop !== 'end' && stop !== 'roundEnd') return left;
  // About six games a series still to come.
  const p = st.playoffs;
  if (st.phase === 'regular') return left + (stop === 'end' ? 6 * 15 : 0);
  if (p === null || st.phase === 'done') return left;
  const open = roundOf(p, p.round).filter((s) => s.winner === null).length;
  const later = stop === 'end' ? Math.pow(2, p.rounds - p.round) - 1 : 0;
  return left + open * 3 + later * 6;
}

/**
 * Whether the user club has a game still to come: one on the schedule not yet played, or (in the playoffs) a series
 * still open, or one won with a later round to come.
 */
export function userGameAhead(st: LeagueState): boolean {
  const u = st.userClub;
  for (let i = st.schedule.length - 1; i >= 0 && st.schedule[i]!.day >= st.day; i--) {
    const s = st.schedule[i]!;
    if ((s.home === u || s.away === u) && st.results[s.id] === undefined) return true;
  }
  const p = st.playoffs;
  if (st.phase !== 'playoffs' || p === null) return false;
  const mine = p.series.filter((s) => s.high === u || s.low === u);
  const last = mine[mine.length - 1];
  return last !== undefined && (last.winner === null || (last.winner === u && last.round < p.rounds));
}

/**
 * Plays on until `stop`: 'day' one game day (the rest of it when one is open); 'week' every game day within seven days of the next one (stopping at the end of the regular season); 'nextUserGame'
 * every day before the user's next game day in full and then his game alone, which leaves that day open (when he has no game to come, to the end of the current round, or of the regular season); 'seasonEnd' to the end of the regular season (the
 * playoffs are then seeded); 'roundEnd' to the end of the current playoff round (in the regular season, its end);
 * 'end' to the end of the playoffs. Stops cleanly when nothing is left; when no game was played, the same state comes back. `onProgress(done, total)` after each day, in
 * games (total is an estimate when it includes playoff games not yet scheduled).
 */
export function simUntil(state: LeagueState, sim: GameSimulator, stop: SimStop, onProgress?: (done: number, total: number) => void, opts?: { staff?: boolean; archiveSpecialTeams?: boolean }): LeagueState {
  // A date: every day before it is played and it becomes the current day, its games unplayed. Playoff games count once scheduled.
  let target: number | undefined;
  if (typeof stop === 'object') {
    if (!/^\d{4}-\d\d-\d\d$/.test(stop.date) || dateOf(dayNumber(stop.date)) !== stop.date) throw new Error(`${JSON.stringify(stop.date)} is not a valid date (YYYY-MM-DD)`);
    target = dayNumber(stop.date) - dayNumber(state.start);
    if (target <= state.day) return state;
  }
  if (nextGameDay(state) === null) return state;
  const st = copy(state);
  let done = 0;
  let until: number | undefined = target === undefined ? undefined : target - 1;
  const first = nextGameDay(st)!;
  if (stop === 'day') until = first;
  else if (stop === 'week') until = first + 6;
  else if (stop === 'nextUserGame') {
    const mine = st.schedule.find((s) => s.day >= st.day && st.results[s.id] === undefined && (s.home === st.userClub || s.away === st.userClub));
    until = mine?.day;
  }
  const step = (mineOnly = false): boolean => {
    const n = playDay(st, sim, mineOnly, opts?.staff === true, opts?.archiveSpecialTeams === true);
    if (n > 0) {
      done += n;
      onProgress?.(done, done + remaining(st, stop, until));
    }
    return n > 0;
  };
  if (typeof stop === 'object') {
    for (;;) { const d = nextGameDay(st); if (d === null || d >= target!) break; step(); }
    if (st.phase !== 'done' && st.day < target!) {
      // The days before the date are played; the counter jumps over days without games: steps for firsts passed.
      growStep(st, st.day, target!);
      const from = st.day;
      st.day = target!;
      mornings(st, from, target!, opts?.staff === true);
    }
    return done === 0 && st.day === state.day ? state : st;
  }
  switch (stop) {
    case 'day': step(); break;
    case 'week': {
      const phase = st.phase;
      while (st.phase === phase) { const d = nextGameDay(st); if (d === null || d >= first + 7) break; step(); }
      break;
    }
    case 'nextUserGame': {
      if (!userGameAhead(st)) {
        // No game of his to come: on to the end of the current round (in the regular season, its end).
        if (st.phase === 'regular') { while (st.phase === 'regular' && step()); break; }
        const r = st.playoffs!.round;
        while (st.phase === 'playoffs' && st.playoffs!.round === r && step());
        break;
      }
      for (;;) {
        const d = nextGameDay(st);
        if (d === null) break;
        // Days before his are played in full (an open day is finished first); on his day, his game alone.
        const mine = dayIndex(st.schedule).byDay.get(d)!.some((s) => st.results[s.id] === undefined && isMine(st, s));
        step(mine);
        if (mine) break;
      }
      break;
    }
    case 'seasonEnd': while (st.phase === 'regular' && step()); break;
    case 'roundEnd': {
      if (st.phase === 'regular') { while (st.phase === 'regular' && step()); break; }
      const r = st.playoffs!.round;
      while (st.phase === 'playoffs' && st.playoffs!.round === r && step());
      break;
    }
    case 'end': while (step()); break;
  }
  return done === 0 ? state : st;
}

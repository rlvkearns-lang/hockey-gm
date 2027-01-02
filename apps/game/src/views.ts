/**
 * View-model builders: plain functions from a LeagueState to what one page shows (see protocol.ts). Run in the worker,
 * so the main thread only ever receives these trimmed, named, structured-clone-safe objects.
 */
import { DIALS, RULES, dialOf, ruleOf, type DialKey, type LeagueRules, type RuleKey, calendarDate, isRealProspect, summerDays, injuryFor, deadlineDay, unreadCount, goalieTotals, lotteryShown, marketProblems, offersNow, skaterTotals, standings, tradeOpen, userGameAhead, type CareersFile, type GameSlot, type GoalieTotal, type Injury, type LeaguePlayer, type LeagueState, type NewsItem, type NamedStop, type OffseasonPlayer, type SkaterTotal } from '@hockey/league';
import { todayOf } from './today';
import type { SimResult } from '@hockey/sim';
import { penaltyItem } from './penalty-words';
import { addDays, clock, dayHead, periodLabel, pct3 } from './format';
import { socialPosts } from './social';
import { draftLines, isDraftNews } from './views-draft';
import { signingNews, summerSteps } from './views-market';
import { windowOf } from './views-trade';
import { rookieIds } from './rookie-class';
import { storiesOf } from './front-page';
import { inboxUnread, inboxView } from './views-inbox';
import type { BoxGoal, BoxGoalie, BoxSkater, BoxView, ClubScheduleView, ClubTag, DayView, GameLine, HomeView, KeyDate, Leader, NewsLine, ScorerRow, StandingsView, StopButton, Summary, TickerDay, TickersView } from './protocol';

/** A rating as the page shows it: a whole number (the league file stores ratings to one decimal on the raised scale, ruling T12.2). */
const shareOf = (a: number, b: number): number | null => (a + b > 0 ? a / (a + b) : null);
export const wholeRating = (x: number): number => Math.round(x);

export const clubTags = (clubs: { id: string; name: string; colour: string; conference: string; division: string }[]): ClubTag[] =>
  clubs.map((c) => ({ id: c.id, name: c.name, colour: c.colour, conference: c.conference, division: c.division }));

const LABEL: Record<NamedStop, string> = {
  nextUserGame: 'Play next game', day: 'Day', week: 'Week', seasonEnd: 'End of season', roundEnd: 'End of round', end: 'End of playoffs',
};

const isUser = (st: LeagueState, s: GameSlot) => s.home === st.userClub || s.away === st.userClub;

/** The draft is over for the page: the league says so, or (a market league keeps `draft.done` false until the whole summer completes) the market has left its 'season' step this summer. */
export const draftOver = (st: LeagueState): boolean => st.draft?.done === true || (st.market !== undefined && st.offseason !== null && st.market.step !== 'season');

/** Where the summer stands: the lottery not all turned over, the draft not done, or ready (a draft done, or none this summer). Null outside the off-season. */
export function summerStep(st: LeagueState): Summary['summer'] {
  if (st.offseason === null) return null;
  const d = st.draft;
  const m = st.market;
  // A league with the market: the re-signing window and free agency follow the draft; the summer is ready when the market is done.
  if (d === undefined || d === null) return m === undefined ? 'ready' : m.step === 'resign' ? 'resign' : m.step === 'fa' ? 'fa' : 'ready';
  if (lotteryShown(d) < d.lottery.length) return 'lottery';
  if (m !== undefined) return m.step === 'season' ? 'draft' : m.step === 'resign' ? 'resign' : m.step === 'fa' ? 'fa' : 'ready';
  return draftOver(st) ? 'ready' : 'draft';
}

/** At 'ready' in a market league: the first reason the team cannot start the season, when there is one. */
const firstProblem = (st: LeagueState): { problem?: string } => { const p = marketProblems(st)[0]; return p === undefined ? {} : { problem: p }; };

/** The date the top bar shows: the season's day (the deadline's evening is still that day), in the summer the date of the step he is on. */
const dateNow = (st: LeagueState): string => (st.offseason === null ? addDays(st.start, todayOf(st)) : calendarDate(st));

/** The lottery is over and the draft has not opened: the combine, where the class can be interviewed. */
export const atCombine = (st: LeagueState): boolean => {
  const d = st.draft;
  return summerStep(st) === 'draft' && d !== undefined && d !== null && !d.interviewsClosed && d.at === 0
    && (st.prospects ?? []).some((p) => p.year === d.year && p.club === null && !isRealProspect(p));
};

export function summary(st: LeagueState): Summary {
  const step = summerStep(st);
  const r = st.records[st.userClub]!;
  const row = standings(st).find((x) => x.club === st.userClub)!;
  const alive = userGameAhead(st);
  const stops: NamedStop[] =
    st.phase === 'regular' ? ['nextUserGame', 'day', 'week', 'seasonEnd']
      : st.phase === 'playoffs' ? ['nextUserGame', 'day', 'week', 'roundEnd', 'end']
        : [];
  const buttons: StopButton[] = stops.filter((s) => s !== 'nextUserGame' || alive).map((stop) => ({ stop, label: LABEL[stop] }));
  return {
    season: st.season, seed: st.seed, userClub: st.userClub, ...(st.health ? { injuries: true } : {}), rules: Object.fromEntries((Object.keys(RULES) as RuleKey[]).map((k) => [k, k in DIALS ? dialOf(st, k as DialKey) : ruleOf(st, k)])) as Required<LeagueRules>,
    record: { gp: r.gp, w: r.w, l: r.l, otl: r.otl, pts: 2 * r.w + r.otl },
    date: dateNow(st),
    phase: st.offseason !== null ? 'offseason' : st.phase,
    nextSeason: st.offseason?.next ?? null,
    summer: step,
    ...(step === 'draft' && atCombine(st) ? { combine: true as const } : {}),
    market: st.market !== undefined,
    ...(step === 'fa' && st.market !== undefined ? { faDay: st.market.day } : {}),
    ...(step === 'ready' && st.market !== undefined ? firstProblem(st) : {}),
    round: st.playoffs?.round ?? null, rounds: st.playoffs?.rounds ?? null,
    userAlive: alive,
    champion: st.playoffs?.champion ?? null,
    stops: buttons,
    divisionRank: row.divisionRank, conferenceRank: row.conferenceRank,
    unread: unreadCount(st), inbox: inboxUnread(st),
    trade: st.trade === undefined ? null : { open: tradeOpen(st), ...windowOf(st), offers: offersNow(st).length },
  };
}

export function gameLine(st: LeagueState, s: GameSlot): GameLine {
  const g = st.results[s.id];
  const line: GameLine = { id: s.id, date: s.date, home: s.home, away: s.away };
  if (s.round !== undefined) line.label = `Round ${s.round}, game ${s.id.split('-G')[1] ?? ''}`;
  if (g !== undefined) {
    line.score = { home: g.result.score.home, away: g.result.score.away };
    line.decidedIn = g.result.decidedIn;
    line.full = g.trimmed !== true;
  }
  return line;
}

/** A man who retired or was released: this summer's lists holds him with his age and overall; one from an earlier summer is on file as an alumnus (name, position, last team; age and overall 0, not known). He is on no roster. */
export const retiredOf = (st: LeagueState, id: string): OffseasonPlayer | undefined => {
  const now = st.offseason?.retired.find((r) => r.id === id) ?? st.offseason?.released?.find((r) => r.id === id);
  if (now !== undefined) return now;
  const a = st.alumni?.[id];
  return a === undefined ? undefined : { id, name: a.name, club: a.club, age: 0, position: a.position, overall: 0 };
};

export function players(st: LeagueState): Map<string, { p: LeaguePlayer; club: string }> {
  const m = new Map<string, { p: LeaguePlayer; club: string }>();
  for (const c of st.clubs) for (const p of c.players) m.set(p.id, { p, club: c.id });
  for (const [club, reserves] of Object.entries(st.health?.reserves ?? {})) {
    for (const p of reserves) m.set(p.id, { p, club });
  }
  return m;
}

/** Combine opportunities across regular-season boxes, without averaging game percentages. */
export function specialTeams(st: LeagueState): HomeView['specialTeams'] {
  const totals = new Map(st.clubs.map(c => [c.id, { gp: 0, goals: 0, chances: 0, allowed: 0, penalties: 0 }]));
  function count(id: string, goals: number, chances: number, allowed: number, penalties: number) {
    const team = totals.get(id);
    if (!team) return;
    team.gp++;
    team.goals += goals;
    team.chances += chances;
    team.allowed += allowed;
    team.penalties += penalties;
  }
  for (const slot of st.schedule) {
    if (slot.round !== undefined) continue;
    const rec = st.results[slot.id];
    if (!rec) continue;
    const t = rec.trimmed ? null : rec.result.team;
    const box = rec.trimmed ? rec.pp : t?.home && t.away
      ? [t.home.ppGoals, t.home.ppOpportunities, t.away.ppGoals, t.away.ppOpportunities] as const : null;
    if (!Array.isArray(box) || box.length !== 4 || !box.every(n => Number.isSafeInteger(n) && n >= 0)) continue;
    const [hg, hc, ag, ac] = box;
    count(slot.home, hg, hc, ag, ac);
    count(slot.away, ag, ac, hg, hc);
  }
  const us = totals.get(st.userClub);
  if (!us || us.gp !== st.records[st.userClub]?.gp) return null;
  const { goals, chances, allowed, penalties } = us;
  const stats: NonNullable<HomeView['specialTeams']> = { goals, chances, allowed, penalties };
  // Rank the exact rates. Ties share a place. Older saves can still show
  // our own totals even when a rival's old box lacks opportunities.
  for (const [team, row] of totals) if (row.gp !== st.records[team]?.gp) return stats;
  const league = [...totals.values()];
  if (chances) stats.ppRank = 1 + league.filter(t => t.chances && t.goals * chances > goals * t.chances).length;
  if (penalties) stats.pkRank = 1 + league.filter(t => t.penalties && t.allowed * penalties < allowed * t.penalties).length;
  return stats;
}

/** Between contracts only the pool may identify a player. Keep his team and totals from the season's book. */
export function statsIdentity(st: LeagueState) {
  const free = new Map((st.freeAgents ?? []).map(({ player }) => [player.id, player]));
  const resolve = <T extends SkaterTotal | GoalieTotal>(row: T): T => {
    const player = row.name === row.id ? free.get(row.id) : undefined;
    if (!player) return row;
    return 'position' in row
      ? { ...row, name: player.name, position: row.position || player.position }
      : { ...row, name: player.name };
  };
  return { free, resolve };
}

export function home(st: LeagueState): HomeView {
  const out = st.health && st.clubs.find(c => c.id === st.userClub)?.players.filter(p => injuryFor(st, p.id)).length;
  const sum = summary(st);
  const mine = st.schedule.filter((s) => isUser(st, s));
  const played = mine.filter((s) => st.results[s.id] !== undefined);
  const today = todayOf(st);
  const week = mine.filter((s) => s.day >= today && s.day < today + 7);
  const ahead = mine.find((s) => st.results[s.id] === undefined);
  const rec = (c: string) => { const r = st.records[c]!; return `${r.w}-${r.l}-${r.otl}`; };
  const rows = standings(st);
  const division = st.clubs.find((c) => c.id === st.userClub)!.division;
  // During the playoffs (once a game is played) the boards count playoff scoring; a team that missed keeps its season.
  const inPlayoffs = (st.phase === 'playoffs' || st.phase === 'done') && st.offseason === null && Object.keys(st.stats.playoffs.skaters).length > 0;
  const scoring: HomeView['scoring'] = inPlayoffs ? 'playoffs' : 'regular';
  const teamScoring: HomeView['teamScoring'] = inPlayoffs && Object.values(st.stats.playoffs.skaters).some((s) => s.club === st.userClub) ? 'playoffs' : 'regular';
  // The headline panel already is the last game; every other result of the club stays in the news.
  const shown = new Set(played.length > 0 ? [played[played.length - 1]!.id] : []);
  const who = players(st);
  const { free, resolve } = statsIdentity(st);
  const line = (row: SkaterTotal | GoalieTotal) => {
    const x = resolve(row);
    return { id: x.id, name: x.name, club: x.club, position: 'position' in x ? x.position : 'G', gp: x.gp };
  };
  const lead = (list: SkaterTotal[], value: (x: SkaterTotal) => number): Leader[] =>
    list.slice(0, 5).map((x) => ({ ...line(x), value: String(value(x)) }));
  const rookie = rookieIds(st);
  const book = (playoffs: boolean) => {
    const skaters = skaterTotals(st, { playoffs });
    const goalies = goalieTotals(st, { playoffs });
    const maxGp = playoffs ? Math.max(0, ...goalies.map((g) => g.gp)) : Math.max(0, ...Object.values(st.records).map((r) => r.gp));
    return { skaters, goalies, minGp: Math.max(1, Math.ceil(maxGp * 0.3)) };
  };
  const bySave = (a: GoalieTotal, b: GoalieTotal) => b.savePct - a.savePct || b.gp - a.gp;
  const league = book(inPlayoffs);
  const t = teamScoring === scoring ? league : book(teamScoring === 'playoffs');
  const sk = league.skaters;
  const byGoals = [...sk].sort((a, b) => b.g - a.g || b.p - a.p);
  const byAssists = [...sk].sort((a, b) => b.a - a.a || b.p - a.p);
  const gk = league.goalies.filter((g) => g.gp >= league.minGp).sort(bySave).slice(0, 5);
  const mineSk = t.skaters.filter((x) => x.club === st.userClub);
  const teamByGoals = [...mineSk].sort((a, b) => b.g - a.g || b.p - a.p);
  const teamByAssists = [...mineSk].sort((a, b) => b.a - a.a || b.p - a.p);
  // The team's goalies keep the league's minimum-games rule when one of them passes it, else every goalie who has played.
  const mineGk = t.goalies.filter((g) => g.club === st.userClub);
  const teamMinGp = mineGk.some(g => g.gp >= t.minGp) ? t.minGp : 1;
  const teamGk = mineGk.filter(g => g.gp >= teamMinGp).sort(bySave).slice(0, 5);
  const goalieRow = (g: GoalieTotal): Leader => ({ ...line(g), value: pct3(g.savePct) });
  return {
    summary: sum, ...(out ? { out } : {}),
    last: played.length > 0 ? gameLine(st, played[played.length - 1]!) : null,
    week: week.map((s) => gameLine(st, s)),
    strip: mine.filter((s) => s.day >= today - 2 && s.day < today + 6).map((s) => gameLine(st, s)),
    stories: storiesOf(st), inbox: inboxView(st).items.slice(0, 6),
    matchup: ahead === undefined ? null : { game: gameLine(st, ahead), homeRecord: rec(ahead.home), awayRecord: rec(ahead.away) },
    from: sum.date,
    lastDate: st.schedule.reduce((m, s) => (s.date > m ? s.date : m), ''),
    // News written by an older version of the game said "club": shown as "team" (owner: hockey teams are teams).
    news: rankNews(st, 12, shown)
      .map((n) => ({ ...n, text: n.text.replace(/\bclub(s?)\b/g, 'team$1') }))
      .map((n) => (n.player !== undefined && who.has(n.player) ? { ...n, playerName: who.get(n.player)!.p.name } : n)),
    lastNight: lastNight(st),
    specialTeams: specialTeams(st),
    division: rows.filter((r) => r.division === division),
    divisionName: division,
    leaders: {
      rookies: lead(sk.filter((x) => rookie.has(x.id)), (x) => x.p),
      points: lead(sk, (x) => x.p), goals: lead(byGoals, (x) => x.g), assists: lead(byAssists, (x) => x.a),
      savePct: gk.map(goalieRow),
    },
    teamLeaders: {
      rookies: lead(mineSk.filter((x) => rookie.has(x.id)), (x) => x.p),
      points: lead(mineSk, (x) => x.p), goals: lead(teamByGoals, (x) => x.g), assists: lead(teamByAssists, (x) => x.a),
      savePct: teamGk.map(goalieRow),
    },
    scoring, teamScoring, goalieMinGp: { league: league.minGp, team: teamMinGp },
    topScorers: skaterTotals(st, { club: st.userClub, playoffs: teamScoring === 'playoffs' }).slice(0, 8)
      .map((x) => ({ ...line(x), g: x.g, a: x.a, p: x.p, plusMinus: x.plusMinus })),
    last5: lastFive(st, played, id => who.get(id)?.p ?? free.get(id)),
  };
}

/** The club's last five games played (oldest first) and its skaters' lines summed over them, most points first. */
function lastFive(st: LeagueState, played: GameSlot[], playerOf: (id: string) => LeaguePlayer | undefined): HomeView['last5'] {
  const games = played.slice(-5);
  const sum = new Map<string, { gp: number; g: number; a: number; pm: number }>();
  for (const s of games) {
    const rec = st.results[s.id]!;
    if (rec.trimmed === true) continue;
    const side = s.home === st.userClub ? 'home' : 'away';
    for (const l of rec.result.skaters) {
      if (l.side !== side) continue;
      const t = sum.get(l.id) ?? { gp: 0, g: 0, a: 0, pm: 0 };
      sum.set(l.id, { gp: t.gp + 1, g: t.g + l.goals, a: t.a + l.assists, pm: t.pm + l.plusMinus });
    }
  }
  const scorers: ScorerRow[] = [...sum].map(([id, t]) => {
    const p = playerOf(id);
    const gone = p === undefined ? retiredOf(st, id) : undefined;
    return { id, name: p?.name ?? gone?.name ?? id, club: st.userClub, position: p?.position ?? gone?.position ?? '', gp: t.gp, g: t.g, a: t.a, p: t.g + t.a, plusMinus: t.pm };
  }).sort((a, b) => b.p - a.p || b.g - a.g || a.gp - b.gp || (a.id < b.id ? -1 : 1)).slice(0, 8);
  return { games: games.map((s) => gameLine(st, s)), scorers };
}

/** How much a league item matters on the home page (higher first); the user club's items come before all of them. */
const WEIGHT: Record<NewsItem['kind'], number> = {
  champion: 9, series: 8, playoffs: 8, clinch: 7, eliminated: 6, stars: 5, hatTrick: 4, streak: 4, shutout: 3, milestone: 2, trade: 1.5, result: 1, lineup: 1,
};
const BIG = /reaches (40|50|60) goals|reaches (100|125) points|wins his 40th/;

/**
 * The news box: the user club's items of the last ten days first (newest first), then the league's of the last three
 * days by weight (only the bigger milestones), then by date; twelve in all.
 */
export function rankNews(st: LeagueState, n = 12, omit: ReadonlySet<string> = new Set()): (NewsLine & { href?: string })[] {
  const signs = signingNews(st).slice(0, 4);
  if (st.news.length === 0) return signs;
  const latest = st.news[0]!.day;
  // `omit`: games whose result is shown elsewhere (the last game): dropped before anything is cut, so they cannot cost a place.
  const lastPlayed = new Map<string, number>();
  for (const g of st.schedule) {
    if (st.results[g.id] === undefined) continue;
    for (const c of [g.home, g.away]) if ((lastPlayed.get(c) ?? -1) < g.day) lastPlayed.set(c, g.day);
  }
  // A streak is news while it is true: the club's newest streak item, and only if it has not played since.
  const newestStreak = new Map<string, NewsItem>();
  for (const x of st.news) if (x.kind === 'streak' && x.club !== undefined && (newestStreak.get(x.club)?.day ?? -1) < x.day) newestStreak.set(x.club, x);
  // More than three hole lines (after retirements) would bury the rest: one item, linking to the Lines page, stands for all.
  // Only the roll-over holes count (day 0 of a season, the user's team, recent): the in-season "Lines: ..." coach notes do not.
  const isHole = (x: NewsItem): boolean => x.kind === 'lineup' && x.day === 0 && x.club === st.userClub && !x.text.startsWith('Lines:') && x.day > latest - 10;
  const holes = st.news.filter(isHole);
  const told = draftLines(st);
  const fold: (NewsItem & { href?: string }) | null = holes.length > 3 ? { ...holes[0]!, text: `Lineup: ${holes.length} slots to the coach`, href: '#/lines' } : null;
  const news = (fold === null ? st.news : [fold, ...st.news.filter((x) => !isHole(x))]).filter((x) => !isDraftNews(x)).filter((x) => !(x.kind === 'result' && x.game !== undefined && omit.has(x.game))
    && !(x.kind === 'streak' && x.club !== undefined && (newestStreak.get(x.club) !== x || (lastPlayed.get(x.club) ?? -1) > x.day)));
  const mine = news.filter((x) => x.club === st.userClub && x.day > latest - 10);
  const rest = news.filter((x) => x.club !== st.userClub && x.day > latest - 3 && (x.kind !== 'milestone' || BIG.test(x.text)));
  rest.sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || b.day - a.day);
  // The club's results of the last week always show; the other club items fill what is left of the places.
  const week = new Set(mine.filter((x) => x.kind === 'result' && x.day > latest - 7));
  let free = Math.max(0, Math.max(6, n - rest.length) - week.size);
  const own = mine.filter((x) => week.has(x) || free-- > 0);
  const draft: NewsItem[] = told.slice(0, 4).map((l) => ({ day: l.day, date: l.date, kind: 'milestone', text: l.text, club: l.club }));
  // An offer to the GM (a computer team's offer of the trade engine) links to the Trades page.
  const toTrades = (x: NewsLine & { href?: string }): NewsLine & { href?: string } => (x.kind === 'trade' && x.club === st.userClub && x.href === undefined && / offer /.test(x.text) && !/ trade /.test(x.text) ? { ...x, href: '#/trades' } : x);
  return [...draft, ...signs, ...own, ...rest].slice(0, n).map(toTrades);
}

/** The scores of the last day played, around the league. */
export function lastNight(st: LeagueState): { date: string; games: GameLine[] } | null {
  let last: GameSlot | undefined;
  for (const s of st.schedule) if (st.results[s.id] !== undefined && (last === undefined || s.day > last.day)) last = s;
  if (last === undefined) return null;
  return { date: last.date, games: st.schedule.filter((s) => s.day === last!.day).map((s) => gameLine(st, s)) };
}

export function standingsView(st: LeagueState): StandingsView {
  const confs = new Map<string, Set<string>>();
  for (const c of st.clubs) { const s = confs.get(c.conference) ?? new Set<string>(); s.add(c.division); confs.set(c.conference, s); }
  const rows = standings(st);
  const nhl = rows.some((r) => r.place === 'division' || r.place === 'wildcard');
  return {
    rows,
    format: nhl ? 'nhl' : 'top16',
    conferences: [...confs].sort(([a], [b]) => a.localeCompare(b)).map(([name, d]) => ({ name, divisions: [...d].sort() })),
  };
}

function gameDates(st: LeagueState): string[] {
  return [...new Set(st.schedule.map((s) => s.date))].sort();
}

export function dayView(st: LeagueState, date?: string): DayView {
  const dates = gameDates(st);
  let d = date;
  if (d === undefined) {
    let last: GameSlot | undefined;
    for (const s of st.schedule) if (st.results[s.id] !== undefined && (last === undefined || s.day > last.day)) last = s;
    d = last?.date ?? dates[0] ?? addDays(st.start, st.day);
  }
  const prev = [...dates].reverse().find((x) => x < d!) ?? null;
  const next = dates.find((x) => x > d!) ?? null;
  return { date: d, prev, next, games: st.schedule.filter((s) => s.date === d).map((s) => gameLine(st, s)) };
}

/** The season's key dates in the order the Calendar lists them, the summer's steps after the playoffs. */
export function keyDatesOf(st: LeagueState): KeyDate[] {
  const today = dateNow(st);
  const dates = (playoff: boolean) => st.schedule.filter((s) => (s.round !== undefined) === playoff).map((s) => s.date).sort();
  const regular = dates(false), playoffs = dates(true);
  const summer = st.offseason !== null;
  const past = (date: string | null) => date !== null && (date < today || summer);
  const out: KeyDate[] = [];
  const opener = regular[0] ?? null, end = regular[regular.length - 1] ?? null, bracket = playoffs[0] ?? null;
  out.push({ kind: 'opener', label: 'Season opener', date: opener, done: past(opener) });
  if (st.trade !== undefined) { const d = addDays(st.start, deadlineDay(st)); out.push({ kind: 'deadline', label: 'Trade deadline', date: d, done: past(d) }); }
  out.push({ kind: 'seasonEnd', label: 'Regular season ends', date: end, done: past(end) || st.phase !== 'regular' });
  out.push({ kind: 'playoffs', label: 'Playoffs begin', date: bracket, done: past(bracket) || st.phase === 'done' });
  // The summer's steps, named and ordered as the Off-season page names them (a league with no market has no re-signing or free agency).
  const kinds = { lottery: 'lottery', draft: 'draft', resign: 'resign', fa: 'freeAgency' } as const;
  // A league with no draft plays no summer day by day: its steps stay without dates.
  const on = st.prospects === undefined ? null : summerDays(st, summer ? st.day : undefined);
  for (const s of summerSteps(st, summerStep(st))) {
    const kind = kinds[s.key as keyof typeof kinds];
    if (kind === 'draft' && on !== null) out.push({ kind: 'combine', label: 'Combine', date: on.combine, done: s.done || (s.on && !atCombine(st)) });
    if (kind !== undefined) out.push({ kind, label: s.label, date: on?.[kind] ?? null, done: s.done });
  }
  return out;
}

// Both the advance notification and the calendar use the official game
// record. A player traded while hurt loses our private clearance report.
export function clubInjuries(st: LeagueState, start = 0): NonNullable<ClubScheduleView['injuries']> {
  if (!st.health || start >= st.health.cases.length) return [];
  const team = st.userClub;
  const games = new Map(st.schedule.filter(g => isUser(st, g)).map(g => [g.id, g]));
  const ours = new Set([...(st.clubs.find(t => t.id === team)?.players ?? []),
    ...(st.health.reserves[team] ?? [])].map(p => p.id));
  const rows: NonNullable<ClubScheduleView['injuries']> = [];
  for (const c of st.health.cases.slice(start)) {
    if (c.team !== team || c.season !== st.season) continue;
    const { id, name, game } = c;
    const box = st.results[game];
    const slot = games.get(game);
    if (!slot || slot.day !== c.day || !box || box.trimmed || box.id !== game) continue;
    const lines = c.kind === 'save' ? box.result.goalies : box.result.skaters;
    if (!lines.some(p => p.id === id && slot[p.side] === team)) continue;
    const missed = c.missed.filter(key => games.has(key) && st.results[key] && !c.missedElsewhere?.includes(key)).length;
    const row = { id, name, game, missed };
    rows.push(ours.has(id) ? { ...row, out: injuryFor(st, id) === c } : { ...row, out: false, departed: true });
  }
  return rows;
}

export function clubScheduleView(st: LeagueState): ClubScheduleView {
  const injuries = clubInjuries(st);
  return { club: st.userClub, games: st.schedule.filter((s) => isUser(st, s)).map((s) => gameLine(st, s)),
    keyDates: keyDatesOf(st), ...(injuries.length ? { injuries } : {}) };
}

function strengthOf(g: SimResult['goals'][number]): string {
  const parts: string[] = [];
  if (g.penaltyShot === true) parts.push('PS');
  if (g.strength === 'powerPlay') parts.push('PP');
  if (g.strength === 'shortHanded') parts.push('SH');
  if (g.emptyNet) parts.push('EN');
  return parts.length === 0 ? 'EV' : parts.join(' ');
}

export function boxView(st: LeagueState, id: string): BoxView {
  const slot = st.schedule.find((s) => s.id === id);
  const rec = st.results[id];
  if (slot === undefined || rec === undefined) throw new Error(`no game ${id} has been played`);
  const r = rec.result;
  const who = players(st);
  const name = (pid: string) => who.get(pid)?.p.name ?? retiredOf(st, pid)?.name ?? pid;
  const playoff = slot.round !== undefined;
  const clubOf = (side: 'home' | 'away') => slot[side];

  const periods: string[] = [];
  for (let p = 1; p <= r.periods; p++) periods.push(periodLabel(p, playoff));
  const so = r.decidedIn === 'shootout';
  if (so) periods.push('SO');
  const byPeriod = { home: periods.map(() => 0), away: periods.map(() => 0) };
  for (const g of r.goals) byPeriod[g.side][g.period - 1]!++;
  if (so) byPeriod[r.winner][periods.length - 1] = 1;

  // The game-winner: the winner's goal that put it ahead for good (none for a shootout).
  const loserGoals = r.goals.filter((g) => g.side !== r.winner).length;
  const ordered = [...r.goals].sort((a, b) => a.period - b.period || a.clock - b.clock);
  const gwg = so ? undefined : ordered.filter((g) => g.side === r.winner)[loserGoals];
  const running = { home: 0, away: 0 };
  const scoring: BoxView['scoring'] = [];
  for (let p = 1; p <= r.periods; p++) {
    const goals: BoxGoal[] = [];
    for (const g of r.goals.filter((x) => x.period === p).sort((a, b) => a.clock - b.clock)) {
      running[g.side]++;
      goals.push({
        clock: clock(g.clock), side: g.side, club: clubOf(g.side), scorer: name(g.scorer), scorerId: g.scorer,
        assists: g.assists.map(name), assistIds: g.assists, strength: strengthOf(g), score: `${running.away}-${running.home}`, gwg: g === gwg,
      });
    }
    scoring.push({ period: periodLabel(p, playoff), goals });
  }
  // Keep the box as it was reported that night, even after a diagnosis or trade.
  const exitOf = (c: Injury) => {
    if (!c.exit) return;
    const time = { period: periodLabel(c.exit.period, playoff), clock: clock(c.exit.elapsed) };
    if (c.kind !== 'save') return time;
    const backup = c.exit.replacement;
    if (!backup || backup === c.id || backup === c.other) return;
    const confirmed = rec.trimmed
      ? Array.isArray(rec.relief) && rec.relief.some(pair =>
        Array.isArray(pair) && pair.length === 2 && pair[0] === c.id && pair[1] === backup)
      : rec.result.goalies.some(g => g.id === c.id && !g.relief && g.saves > 0 && clubOf(g.side) === c.team)
        && rec.result.goalies.some(g => g.id === backup && g.relief === true && g.toi > 0 && clubOf(g.side) === c.team);
    if (confirmed) return { ...time, replacement: { id: backup, name: name(backup) } };
  };
  const injuries = st.health?.cases.filter(c => c.game === id)
    .sort((a, b) => a.period - b.period || a.elapsed - b.elapsed)
    .map(c => {
      const exit = exitOf(c);
      return {
        team: c.team, id: c.id, name: c.name, period: periodLabel(c.period, playoff), clock: clock(c.elapsed),
        ...(exit ? { exit } : {}),
        play: c.kind === 'block' ? 'Blocked a shot by' : c.kind === 'hit' ? 'Hit by' : 'Save on',
        other: c.other, otherName: name(c.other), region: c.region,
      };
    });
  const base = {
    ...(injuries?.length ? { injuries } : {}),
    id, date: slot.date, label: playoff ? `Round ${slot.round}, game ${id.split('-G')[1] ?? ''}` : null,
    home: slot.home, away: slot.away, score: { home: r.score.home, away: r.score.away }, decidedIn: r.decidedIn,
    periods, byPeriod, scoring,
  };
  const starOf = (sid: string) => ({ id: sid, name: name(sid), club: who.get(sid)?.club ?? retiredOf(st, sid)?.club ?? '', line: '' });
  if (rec.trimmed === true) {
    return {
      ...base, trimmed: true, penalties: [], shootout: [], team: [], decisions: [], shots: null,
      skaters: { home: [], away: [] }, goalies: { home: [], away: [] }, stars: r.stars.map(starOf),
    };
  }
  const full = rec.result;
  const penalties: BoxView['penalties'] = [];
  for (let p = 1; p <= full.periods; p++) {
    const items = full.penalties.filter((x) => x.period === p).sort((a, b) => a.clock - b.clock)
      .map((x) => penaltyItem(x, full.goals, clubOf(x.side), name));
    if (items.length > 0) penalties.push({ period: periodLabel(p, playoff), items });
  }
  const fwd = (pos: string) => (pos === 'LD' || pos === 'RD' ? 1 : pos === 'G' ? 2 : 0);
  const skaters = { home: [] as BoxSkater[], away: [] as BoxSkater[] };
  for (const l of full.skaters) {
    const p = who.get(l.id)?.p, d = full.deep?.find((x) => x.id === l.id);
    skaters[l.side].push({
      ...(d === undefined ? {} : { deep: { a1: d.a1, att: l.attempts, xg: d.xg / 1000, toi5: d.toi5, cf: d.cf, ca: d.ca, cfp: shareOf(d.cf, d.ca), ff: d.ff, fa: d.fa, xf: d.xf / 1000, xa: d.xa / 1000, xfp: shareOf(d.xf, d.xa), gf: d.gf, ga: d.ga, taken: d.taken } }),
      id: l.id, name: name(l.id), number: p?.number ?? 0, position: p?.position ?? retiredOf(st, l.id)?.position ?? '',
      g: l.goals, a: l.assists, p: l.goals + l.assists, plusMinus: l.plusMinus, pim: l.pim, s: l.shots, hits: l.hits,
      blocks: l.blocks, fow: l.faceoffsWon, fol: l.faceoffsLost, toi: l.toi, ppToi: l.toiPp, shToi: l.toiSh,
    });
  }
  for (const side of ['home', 'away'] as const) skaters[side].sort((a, b) => fwd(a.position) - fwd(b.position) || b.toi - a.toi);
  const goalies = { home: [] as BoxGoalie[], away: [] as BoxGoalie[] };
  for (const g of full.goalies) {
    const d = full.deepGoalies?.find((x) => x.id === g.id), sv = (sa: number, ga: number) => (sa > 0 ? 1 - ga / sa : null);
    goalies[g.side].push({
      ...(d === undefined ? {} : { deep: { xga: d.xga / 1000, gsax: d.xga / 1000 - d.evGa - d.pkGa - d.shGa, evSa: d.evSa, evsv: sv(d.evSa, d.evGa), pkSa: d.pkSa, pksv: sv(d.pkSa, d.pkGa) } }),
      ...(g.relief === true ? { relief: true } : {}),
      id: g.id, name: name(g.id), number: who.get(g.id)?.p.number ?? 0, shotsAgainst: g.shotsAgainst, saves: g.saves,
      goalsAgainst: g.goalsAgainst, savePct: g.shotsAgainst === 0 ? 0 : g.saves / g.shotsAgainst, toi: g.toi, decision: g.decision, pim: g.pim ?? 0,
    });
  }
  const t = full.team;
  const xgOf = (side: 'home' | 'away') => ((full.deep ?? []).filter((x) => x.side === side).reduce((n, x) => n + x.xg, 0) / 1000).toFixed(1);
  const row = (label: string, f: (x: typeof t.home) => string) => ({ label, away: f(t.away), home: f(t.home) });
  const team = [
    row('Shots', (x) => String(x.shots)),
    ...(full.deep === undefined ? [] : [{ label: 'Expected goals', away: xgOf('away'), home: xgOf('home') }, { label: '5v5 attempts', away: String(full.five!.away.cf), home: String(full.five!.home.cf) }]),
    row('Power play', (x) => `${x.ppGoals}/${x.ppOpportunities}`),
    row('PIM', (x) => String(x.pim)),
    row('Bench PIM', (x) => String(x.benchPim ?? 0)),
    row('Hits', (x) => String(x.hits)),
    row('Blocked shots', (x) => String(x.blocks)),
    row('Faceoffs won', (x) => String(x.faceoffsWon)),
    row('Giveaways', (x) => String(x.giveaways)),
    row('Takeaways', (x) => String(x.takeaways)),
  ];
  const stars = full.stars.map((sid) => {
    const s = starOf(sid);
    const sk = full.skaters.find((x) => x.id === sid);
    const gk = full.goalies.find((x) => x.id === sid);
    if (gk !== undefined) s.line = `${gk.saves} saves on ${gk.shotsAgainst}`;
    else if (sk !== undefined) {
      const bits = [sk.goals > 0 ? `${sk.goals} G` : '', sk.assists > 0 ? `${sk.assists} A` : ''].filter(Boolean);
      s.line = bits.length > 0 ? bits.join(', ') : `${sk.shots} shots, ${sk.hits} hits`;
    }
    return s;
  });
  const decisions = full.goalies.filter((g) => g.decision !== null)
    .map((g) => ({ side: g.side, club: clubOf(g.side), id: g.id, name: name(g.id), decision: g.decision! }));
  return {
    ...base, trimmed: false, penalties, decisions, shots: { home: t.home.shots, away: t.away.shots },
    shootout: full.shootout.map((x) => ({ club: clubOf(x.side), shooter: name(x.shooter), shooterId: x.shooter, goal: x.goal })),
    team, skaters, goalies, stars,
  };
}

/** The top bar's tickers: the user's team's next seven days (today first), and the social posts. */
export function tickersView(st: LeagueState, careers?: CareersFile): TickersView {
  const sum = summary(st);
  const posts = socialPosts(st, 20, careers);
  // The summer, the end of the season and a team that is out of the playoffs have no days to show.
  const none = sum.phase === 'offseason' || sum.phase === 'done' || (sum.phase === 'playoffs' && !sum.userAlive);
  if (none) return { days: [], posts };
  const today = todayOf(st);
  const mine = st.schedule.filter((s) => isUser(st, s) && s.day >= today && s.day < today + 7);
  const days: TickerDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(st.start, today + i);
    const s = mine.find((x) => x.date === date);
    let game: TickerDay['game'] = null;
    if (s !== undefined) {
      const home = s.home === st.userClub;
      const rec = st.results[s.id];
      game = { id: s.id, opp: home ? s.away : s.home, home, played: rec !== undefined };
      if (rec !== undefined) {
        const side = home ? 'home' : 'away';
        const r = rec.result;
        const extra = r.decidedIn === 'overtime' ? ' OT' : r.decidedIn === 'shootout' ? ' SO' : '';
        game.result = `${r.winner === side ? 'W' : 'L'} ${Math.max(r.score.home, r.score.away)}-${Math.min(r.score.home, r.score.away)}${extra}`;
      }
    }
    return { date, label: dayHead(date).toUpperCase(), today: i === 0, game };
  });
  // The playoffs with no game of the team's in the next seven days (between rounds): the round label, not seven dashes.
  if (sum.phase === 'playoffs' && days.every((d) => d.game === null)) return { days: [], posts };
  return { days, posts };
}

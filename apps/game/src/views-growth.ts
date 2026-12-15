/**
 * What the growth layer shows: potential, the trend mark, the attributes' outline values and the off-season view. Only
 * what `state.shown` and `state.trend` hold is read here; `dev` (ceilings, growth rates, habits) never leaves the worker.
 */
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { marketProblems, TUNING, starsOf as leagueStars, standings, tierOf, type AwardPick, type AwardYear, type LeaguePlayer, type LeagueState, type MovedAsset } from '@hockey/league';
import type { AwardPickView, ClubTag, OffseasonView, Potential, Trend } from './protocol';
import { monthDay, ord } from './format';
import { AWARD_KEYS, awardLabel } from './award-words';
import { clubTags, retiredOf, summerStep, wholeRating } from './views';
import { draftDayView } from './views-draft';
import { summerSteps, signedLeft, poolMan } from './views-market';

/** The days a trend mark stays after the growth step that made it. */
export const TREND_DAYS = 30;

const LADDERS = TUNING.potential.ladders as unknown as Record<'F' | 'D' | 'G', readonly (readonly [string, number])[]>;
/** How high a tier name stands (0 is the best) on any ladder; a name on none sorts last. */
const rungOf = (tier: string): number => {
  for (const l of [LADDERS.F, LADDERS.D, LADDERS.G]) { const i = l.findIndex(([t]) => t === tier); if (i >= 0) return i; }
  return 99;
};

/**
 * His shown potential (whole numbers), or null when the save has growth off (or no entry for him). It is fixed for the
 * season while his overall moves month by month, so it never reads below where he stands: never fewer stars than his
 * current overall earns, the tier of the higher of the two, the range's low end never under his whole-number overall
 * (and its high end never under the low).
 */
export function potentialOf(st: LeagueState, id: string): Potential | null {
  const s = st.growth ? st.shown[id] : undefined;
  if (s === undefined) return null;
  let cur: LeaguePlayer | undefined;
  for (const c of st.clubs) { cur = c.players.find((q) => q.id === id); if (cur !== undefined) break; }
  let { stars, tier } = s;
  let range: [number, number] | null = s.range === null ? null : [wholeRating(s.range[0]), wholeRating(s.range[1])];
  if (cur !== undefined && !s.locked) {
    const now = wholeRating(cur.overall);
    stars = Math.max(stars, leagueStars(now));
    const nowTier = tierOf(cur.position, now);
    if (rungOf(nowTier) < rungOf(tier)) tier = nowTier;
    if (range !== null) { const lo = Math.max(range[0], now); range = [lo, Math.max(range[1], lo)]; }
  }
  return { stars, tier, sure: s.sure, range, locked: s.locked };
}

/** Up or down when his whole-number overall changed in the latest growth step and that step is within 30 days. */
export function trendOf(st: LeagueState, id: string): Trend {
  if (!st.growth || st.trend === null || st.day - st.trend.day > TREND_DAYS) return null;
  const was = st.trend.overall[id];
  if (was === undefined) return null;
  let now: number | undefined;
  for (const c of st.clubs) { const p = c.players.find((q) => q.id === id); if (p !== undefined) { now = p.overall; break; } }
  if (now === undefined) return null;
  const a = wholeRating(was), b = wholeRating(now);
  return b > a ? 'up' : b < a ? 'down' : null;
}

/**
 * The whole-number rating each attribute had before the latest growth step, by key, for those whose whole number differs
 * now and whose step is within 30 days; empty when there is none (an old save keeps no `attrs`, growth off, too long ago).
 */
export function attributeWas(st: LeagueState, p: LeaguePlayer): Map<string, number> {
  const out = new Map<string, number>();
  const before = st.growth && st.trend !== null && st.day - st.trend.day <= TREND_DAYS ? st.trend.attrs?.[p.id] : undefined;
  if (before === undefined) return out;
  const goalie = p.position === 'G' && p.goalie !== null;
  const keys: readonly string[] = goalie ? GOALIE_ATTRS : SKATER_ATTRS;
  const now = (goalie ? p.goalie : p.attrs) as unknown as Record<string, number>;
  keys.forEach((k, i) => {
    const was = before[i], cur = now[k];
    if (was !== undefined && cur !== undefined && wholeRating(was) !== wholeRating(cur)) out.set(k, wholeRating(was));
  });
  return out;
}

/**
 * His ratings (one decimal, by key) as they stood before the latest growth step, within the same 30 days; null when there
 * is none. An attribute with no old entry (a save from before deking) reads as its current value.
 */
export function ratingsBefore(st: LeagueState, p: LeaguePlayer): Record<string, number> | null {
  const before = st.growth && st.trend !== null && st.day - st.trend.day <= TREND_DAYS ? st.trend.attrs?.[p.id] : undefined;
  if (before === undefined) return null;
  const goalie = p.position === 'G' && p.goalie !== null;
  const keys: readonly string[] = goalie ? GOALIE_ATTRS : SKATER_ATTRS;
  const now = (goalie ? p.goalie : p.attrs) as unknown as Record<string, number>;
  const out: Record<string, number> = { ...now };
  keys.forEach((k, i) => { const w = before[i]; if (typeof w === 'number') out[k] = w; });
  return out;
}

/** The outline value of each attribute by key: whole numbers above the current one; empty when locked or growth is off. */
export function attributePotentials(st: LeagueState, p: LeaguePlayer): Map<string, number> {
  const out = new Map<string, number>();
  const s = st.growth ? st.shown[p.id] : undefined;
  if (s === undefined || s.locked || s.pot === null) return out;
  const goalie = p.position === 'G' && p.goalie !== null;
  const keys: readonly string[] = goalie ? GOALIE_ATTRS : SKATER_ATTRS;
  const src = (goalie ? p.goalie : p.attrs) as unknown as Record<string, number>;
  keys.forEach((k, i) => {
    const v = s.pot![i];
    if (v === undefined || typeof src[k] !== 'number') return;
    const whole = wholeRating(v);
    if (whole > wholeRating(src[k]!)) out.set(k, whole);
  });
  return out;
}

const shownOrThrow = (st: LeagueState, id: string): Potential => {
  const x = potentialOf(st, id);
  if (x === null) throw new Error(`no shown potential for rookie ${id}`);
  return x;
};

const pickView = (mine: string) => (p: AwardPick): AwardPickView => ({ id: p.id, name: p.name, team: p.club, position: p.position, line: p.line, mine: p.club === mine });
function awardsView(a: AwardYear, mine: string): Pick<OffseasonView, 'awards' | 'presidents' | 'allStar' | 'allRookie'> {
  const v = pickView(mine);
  return {
    awards: AWARD_KEYS.map((k) => ({ label: awardLabel(k), winners: k === 'jennings' ? a.awards[k].length : Math.min(1, a.awards[k].length), picks: a.awards[k].map(v) })),
    presidents: { id: a.presidents, mine: a.presidents === mine },
    allStar: { first: a.allStar.first.map(v), second: a.allStar.second.map(v) },
    allRookie: a.allRookie.map(v),
  };
}

/** One piece of a trade as the page writes it: a pick without its team, a kept salary with its share; a man's id while he can still be opened. */
const pieceText = (m: MovedAsset): string => (m.kind === 'pick' ? m.text.replace(/ \([^)]*\)$/, '') : m.keep !== undefined ? `${m.text} (${Math.round(m.keep * 100)}% kept)` : m.text);

/** The year's five biggest trades and signings of the season the page is about, from its history entry. */
function movesView(st: LeagueState, season: string, mine: string, tag: (id: string) => ClubTag): OffseasonView['moves'] {
  const m = st.history.find((e) => e.season === season)?.moves;
  if (m === undefined) return undefined;
  const open = (id: string): boolean => st.clubs.some((c) => c.players.some((p) => p.id === id)) || poolMan(st, id) !== undefined || retiredOf(st, id) !== undefined;
  const piece = (a: MovedAsset): { text: string; id?: string } => (a.kind === 'player' && a.id !== undefined && open(a.id) ? { text: pieceText(a), id: a.id } : { text: pieceText(a) });
  return {
    // `from` gives `gives` to `to`: `to` gets the gives, `from` gets the gets.
    trades: m.trades.map((t) => ({ date: monthDay(t.date), a: tag(t.from), b: tag(t.to), aGets: t.gets.map(piece), bGets: t.gives.map(piece), mine: t.from === mine || t.to === mine })),
    signings: m.signings.map((s) => ({ id: open(s.id) ? s.id : null, name: s.name, position: s.position, team: tag(s.to), from: s.from === null || s.from === s.to ? null : tag(s.from), years: s.years, capHit: s.capHit, kind: s.kind, mine: s.to === mine })),
  };
}

/** The summer: needs `state.offseason`. The retired list is the league's; rookies and re-signings are the user's team's. */
export function offseasonView(st: LeagueState): OffseasonView {
  const o = st.offseason;
  if (o === null) throw new Error('not the off-season: the season is still being played');
  const tags = new Map<string, ClubTag>(clubTags(st.clubs).map((t) => [t.id, t]));
  const tag = (id: string): ClubTag => tags.get(id) ?? { id, name: id, colour: '#888888', conference: '', division: '' };
  const mine = st.userClub;
  const row = standings(st).find((r) => r.club === mine)!;
  const r = st.records[mine]!;
  const po = st.playoffs;
  const series = (po?.series ?? []).filter((s) => s.high === mine || s.low === mine);
  const last = series.length === 0 ? undefined : series.reduce((a, b) => (b.round > a.round ? b : a));
  const playoffs = po?.champion === mine ? 'Champions' : last === undefined ? 'Missed' : last.round === po!.rounds ? 'Lost final' : `Out in round ${last.round}`;
  const whole = (m: { id: string; name: string; from: number; to: number }) => ({ id: m.id, name: m.name, from: wholeRating(m.from), to: wholeRating(m.to) });
  const dress = (p: { id: string; name: string; age: number; position: string; overall: number }) => ({ id: p.id, name: p.name, age: p.age, position: p.position, overall: wholeRating(p.overall) });
  // The summer page reads only whether the draft is over: no band, so no voices and no prompts.
  const day = draftDayView(st, undefined, false);
  const moves = movesView(st, o.season, mine, tag);
  const onRoster = new Set(st.clubs.flatMap((c) => c.players.map((p) => p.id)));
  return {
    season: o.season, next: o.next, champion: tag(o.champion), finalist: tag(o.finalist),
    club: { record: `${r.w}-${r.l}-${r.otl}`, rank: `${ord(row.divisionRank)} ${row.division}`, playoffs },
    retired: o.retired.map((p) => ({ ...dress(p), club: p.club, mine: p.club === mine, ...(p.last === undefined ? {} : { last: { gp: p.last.gp, g: p.last.g, a: p.last.a, p: p.last.p } }), ...(p.career === undefined ? {} : { career: { ...p.career } }) })),
    ...((o.released ?? []).length === 0 ? {} : { released: (o.released ?? []).map((p) => ({ ...dress(p), club: p.club, mine: p.club === mine, ...(p.last === undefined ? {} : { last: { gp: p.last.gp, g: p.last.g, a: p.last.a, p: p.last.p } }), ...(p.career === undefined ? {} : { career: { ...p.career } }) })) }),
    // The page shows whole numbers: a mover whose whole number did not change is left out.
    risers: o.risers.map(whole).filter((m) => m.to > m.from),
    fallers: o.fallers.map(whole).filter((m) => m.to < m.from),
    rookies: o.rookies.filter((p) => p.club === mine).map((p) => ({ ...dress(p), potential: shownOrThrow(st, p.id) })),
    resigned: o.resigned.filter((x) => x.club === mine).map((x) => ({ id: x.id, name: x.name, years: x.years, capHit: x.capHit })),
    holes: o.holes.slice(),
    ...signedLeft(st),
    steps: summerSteps(st, summerStep(st)),
    problems: st.market !== undefined && st.market.step !== 'season' ? marketProblems(st) : [],
    ...(o.awards === undefined ? {} : awardsView(o.awards, mine)),
    ...(moves === undefined ? {} : { moves }),
    ...(day === null ? {} : { draft: day }),
    ...(o.drafted === undefined ? {} : { drafted: o.drafted.map((x) => ({ ...x, player: onRoster.has(x.id) })) }),
  };
}

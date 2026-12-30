/** Saving and loading: a save is `JSON.stringify` of the state. */
import { addDays } from './util';
import { habitLineOf, makeDev, ownHabits } from './growth';
import { initialGames, shownFor } from './potential';
import { SKATER_ATTRS } from '@hockey/engine';
import { TUNING as SIM_TUNING } from '@hockey/sim';
import { withCareers } from './careers';
import { withScouts } from './scouting';
import { talkFromSaved } from './talk';
import { packResults, unpackResults } from './result-rows';
import { prospectRows, prospectsFromSaved, withProspects } from './prospects';
import type { CareersFile, Dev, GameSlot, Injury, LeagueFile, LeaguePlayer, LeagueState, ProspectsFile, TradeState } from './types';

/** The save's text: prospects and the lists inside each game result are written as rows (one list of keys, then arrays of values). */
export function saveToJson(state: LeagueState): string {
  const packed = { ...state, results: packResults(state.results) };
  return JSON.stringify(state.prospects === undefined ? packed : { ...packed, prospects: prospectRows(state.prospects) });
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Legacy cases predate the team marker. A head-to-head appears on both
 * schedules, so only a dated chain of completed player moves can settle it.
 * Work on parsed JSON only. Never infer the side from today's roster, a name,
 * the trade block or the relative order of events on the same game day. */
function recoverSharedAbsences(st: LeagueState, slots: Map<string, GameSlot>) {
  const deals = st.trade?.done;
  if (!st.health || !Array.isArray(deals) || !deals.length) return;
  const moves = new Map<string, { day: number; from: string; to: string }[]>();
  for (const d of deals) {
    if (!d || d.season !== st.season) continue;
    if (d.step === undefined) return;
    if (d.step !== 'season') continue;
    if (!Number.isSafeInteger(d.day) || d.day < 0 || d.day > st.day || (d.stamp !== undefined && d.stamp !== d.day)
        || d.date !== addDays(st.start, d.day)
        || !Array.isArray(d.gives) || !Array.isArray(d.gets)) return;
    for (const side of ['gives', 'gets'] as const) {
      const [from, to] = side === 'gives' ? [d.from, d.to] : [d.to, d.from];
      for (const asset of d[side]) {
        if (asset?.kind !== 'player') continue;
        if (!asset.id) return;
        const list = moves.get(asset.id) ?? [];
        list.push({ day: d.day, from, to });
        moves.set(asset.id, list);
      }
    }
  }
  for (const c of st.health.cases) {
    const list = moves.get(c.id);
    if (!list || c.missedElsewhere || c.season !== st.season) continue;
    const elsewhere = c.missed.filter(id => {
      const game = slots.get(id);
      if (!game || !st.results[id] || game.day <= c.day || game.day >= c.cleared
        || (game.home !== c.team && game.away !== c.team)) return false;
      let owner = c.team, since = c.day;
      for (const move of list) {
        if (move.day < c.day || move.day > game.day) continue;
        if (move.day === game.day || move.day <= since || move.from !== owner) return false;
        owner = move.to;
        since = move.day;
      }
      return owner === (game.home === c.team ? game.away : game.home);
    });
    if (elsewhere.length) c.missedElsewhere = elsewhere;
  }
}

/** A goalie change can wait for the extra attacker to come off.
 * A carried absence can outlive its season's schedule and box scores. */
function validExit(c: Injury, season: string, slots: Map<string, GameSlot>, results: Record<string, unknown>): boolean {
  const x = c.exit;
  if (x === undefined) return true;
  const { period, overtime } = SIM_TUNING;
  const goalie = c.kind === 'save';
  if (!isObj(x) || Object.keys(x).length !== (goalie ? 3 : 2) || c.missed.includes(c.game)
    || c.period < 1 || c.elapsed < 0 || c.elapsed > period.seconds
    || !Number.isSafeInteger(x.period) || !Number.isFinite(x.elapsed) || x.elapsed < 0 || x.elapsed >= period.seconds
    || !(x.period === c.period && x.elapsed >= c.elapsed || x.period === c.period + 1 && x.elapsed === 0)) return false;
  if (goalie && (typeof x.replacement !== 'string' || !x.replacement.trim()
    || x.replacement === c.id || x.replacement === c.other)) return false;
  if (c.season !== season) return c.day < 0;
  const slot = slots.get(c.game), box = results[c.game];
  if (!slot || slot.day !== c.day || !isObj(box) || !isObj(box.result)
    || typeof box.result.periods !== 'number' || x.period > box.result.periods) return false;
  const side = slot.home === c.team ? 'home' : slot.away === c.team ? 'away' : undefined;
  if (!side) return false;
  if (slot.round === undefined && x.period > period.count &&
    (x.period !== period.count + 1 || x.elapsed > overtime.regularSeconds ||
      x.elapsed === overtime.regularSeconds && (goalie || box.result.decidedIn !== 'shootout'))) return false;
  if (box.trimmed === true) {
    return !goalie || Array.isArray(box.relief) && box.relief.some(pair =>
      Array.isArray(pair) && pair.length === 2 && pair[0] === c.id && pair[1] === x.replacement);
  }
  const { skaters, goalies } = box.result;
  const opponent = side === 'home' ? 'away' : 'home';
  if (!Array.isArray(skaters) || !skaters.some(p => p?.side === opponent && p.id === c.other &&
    (c.kind === 'hit' ? p.hits > 0 : !goalie || p.shots > 0))) return false;
  if (!goalie) return skaters.some(p => p?.side === side && p.id === c.id && (c.kind !== 'block' || p.blocks > 0));
  return Array.isArray(goalies) && goalies.some(p => p?.side === side && p.id === c.id && !p.relief && p.saves > 0)
    && goalies.some(p => p?.side === side && p.id === x.replacement && p.relief === true && p.toi > 0);
}

/**
 * A state from a save. Throws "not a hockey-gm save" for text that is not JSON or not a saved league, and names the
 * field for a save that is damaged (checks the fields the season layer and the page rely on, not every game record).
 */
export function loadFromJson(text: string, file?: LeagueFile, careers?: CareersFile, prospects?: ProspectsFile): LeagueState {
  let s: unknown;
  try { s = JSON.parse(text); } catch { throw new Error('not a hockey-gm save: the file is not JSON'); }
  if (!isObj(s) || !('version' in s) || !('clubs' in s) || !('userClub' in s)) throw new Error('not a hockey-gm save');
  // Version 1 holds every rating on the scale before it was raised (Task 12, the sim's RATING_MAP): played on the new
  // scale it would be a league of much weaker men, so it is refused.
  if (s.version === 1) throw new Error('this save is version 1, from before the rating scale was raised (this page reads version 3): start a new season');
  if (s.version !== 2 && s.version !== 3) throw new Error(`unknown save version ${String(s.version)} (this page reads version 3)`);
  const bad = (field: string, why: string): never => { throw new Error(`damaged save: ${field} ${why}`); };
  if (typeof s.season !== 'string') bad('season', 'is not a string');
  if (typeof s.seed !== 'number') bad('seed', 'is not a number');
  if (typeof s.day !== 'number' || !Number.isInteger(s.day) || s.day < 0) bad('day', 'is not a day number');
  if (typeof s.start !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s.start)) bad('start', 'is not a YYYY-MM-DD date');
  if (!Array.isArray(s.clubs) || s.clubs.length === 0) bad('clubs', 'is not a list of teams');
  const ids = new Set<string>();
  for (const c of s.clubs as unknown[]) {
    if (!isObj(c) || typeof c.id !== 'string' || typeof c.name !== 'string' || !Array.isArray(c.players) || !Array.isArray(c.scratches)) bad('clubs', 'holds a team without id, name, players or scratches');
    if (isObj(c) && c.lineControl !== undefined && c.lineControl !== 'manual' && c.lineControl !== 'shared' && c.lineControl !== 'coach')
      bad('clubs', 'unknown lineup control');
    ids.add((c as { id: string }).id);
  }
  if (typeof s.userClub !== 'string' || !ids.has(s.userClub)) bad('userClub', 'names no team in the save');
  if (!Array.isArray(s.schedule)) bad('schedule', 'is missing');
  for (const g of s.schedule as unknown[]) {
    if (!isObj(g) || typeof g.id !== 'string' || typeof g.day !== 'number' || !ids.has(g.home as string) || !ids.has(g.away as string)) bad('schedule', 'holds a game without id and day or naming an unknown team');
  }
  s.results = unpackResults(s.results);
  if (!isObj(s.results)) bad('results', 'is missing');
  if (s.health !== undefined) {
    const h = s.health;
    if (!isObj(h) || !Array.isArray(h.cases) || !isObj(h.latest) || !isObj(h.reserves)
      || Object.entries(h.reserves).some(([team, pool]) => !ids.has(team) || !Array.isArray(pool)
        || pool.some(p => !isObj(p) || typeof p.id !== 'string' || !p.id.startsWith('emergency-')
          || typeof p.name !== 'string' || !isObj(p.attrs) || !isObj(p.contract)))
      || h.cases.some(c => !isObj(c) || !ids.has(c.team as string) || typeof c.id !== 'string'
        || typeof c.game !== 'string' || typeof c.season !== 'string' || typeof c.other !== 'string'
        || typeof c.name !== 'string' || typeof c.diagnosis !== 'string' || !Number.isSafeInteger(c.period)
        || !Number.isFinite(c.elapsed) || !['hit', 'save', 'block'].includes(c.kind as string)
        || !['Upper body', 'Lower body'].includes(c.region as string) || !Number.isSafeInteger(c.day)
        || !Number.isSafeInteger(c.cleared) || Number(c.day) >= Number(c.cleared)
        || !Array.isArray(c.missed) || c.missed.some(g => typeof g !== 'string'))) {
      bad('health', 'has an incomplete medical record');
    } else {
      const slots = new Map((s.schedule as GameSlot[]).map(g => [g.id, g]));
      for (const c of h.cases) {
        const elsewhere = c.missedElsewhere;
        if (elsewhere !== undefined && (!Array.isArray(elsewhere) || new Set(elsewhere).size !== elsewhere.length
          || elsewhere.some(g => !c.missed.includes(g)))) bad('health', 'has invalid absences after a move');
        if (!validExit(c, s.season as string, slots, s.results as Record<string, unknown>)) bad('health', 'has an invalid departure');
      }
      recoverSharedAbsences(s as unknown as LeagueState, slots);
      // An edited or stale lookup must never clear a player early.
      h.latest = Object.fromEntries(h.cases.map((c, i) => [c.id, i]));
    }
  }
  if (!['regular', 'playoffs', 'done'].includes(s.phase as string)) bad('phase', `is ${JSON.stringify(s.phase)}`);
  if (s.phase !== 'regular' && !isObj(s.playoffs)) bad('playoffs', 'is missing after the regular season');
  if (s.playoffs !== null && s.playoffs !== undefined && (!isObj(s.playoffs) || !Array.isArray(s.playoffs.series))) bad('playoffs', 'has no series');
  if (!Array.isArray(s.news)) bad('news', 'is missing');
  if (!isObj(s.records)) bad('records', 'is missing');
  for (const id of ids) if (!isObj((s.records as Record<string, unknown>)[id])) bad('records', `has no record for ${id}`);
  const st = s.stats;
  if (!isObj(st) || !isObj(st.regular) || !isObj(st.playoffs) || !isObj(st.regular.skaters) || !isObj(st.regular.goalies) || !isObj(st.playoffs.skaters) || !isObj(st.playoffs.goalies)) bad('stats', 'is missing its regular and playoff books');
  if (s.playoffs === undefined) bad('playoffs', 'is missing');
  if (s.prospects !== undefined) s.prospects = prospectsFromSaved(s.prospects);
  if (s.talk !== undefined) s.talk = talkFromSaved(s.talk);
  // Neither changes a game: a damaged list is dropped, the save still loads.
  if (s.inboxRead !== undefined && (!Array.isArray(s.inboxRead) || s.inboxRead.some(x => typeof x !== 'string'))) delete s.inboxRead;
  if (s.fronts !== undefined && (!Array.isArray(s.fronts) || s.fronts.some(f => !isObj(f) || typeof f.key !== 'string'
      || typeof f.head !== 'string' || f.head.length > 200 || (f.deck !== undefined && typeof f.deck !== 'string')))) delete s.fronts;
  // Draft-night voices can return seasons later. Keep the original speaker
  // and words together and refuse a partial record at load, before the ticker.
  if (s.publicPicks !== undefined && (!Array.isArray(s.publicPicks) || s.publicPicks.length > 16 ||
      s.publicPicks.some(t => !isObj(t) || !Number.isSafeInteger(t.year) || !Number.isSafeInteger(t.overall)
        || !Number.isSafeInteger(t.rank) || typeof t.id !== 'string' || !t.id.startsWith('p' + t.year + '-')
        || typeof t.name !== 'string' || typeof t.position !== 'string' || !ids.has(t.team as string)
        || typeof t.date !== 'string' || typeof t.handle !== 'string' || typeof t.text !== 'string' || t.text.length > 120))) {
    bad('publicPicks', 'has an incomplete draft post');
  }
  if (s.version === 3) {
    if (typeof s.growth !== 'boolean') bad('growth', 'is not true or false');
    if (!isObj(s.dev)) bad('dev', 'is missing');
    if (s.trend !== null && !(isObj(s.trend) && typeof s.trend.day === 'number' && isObj(s.trend.overall))) bad('trend', 'is not null or a day with overalls');
  }
  return withTrade(withResignDay(withScouts(withProspects(withCareers(withContracts(toVersion3(withDeking(s as unknown as LeagueState)), file), careers), prospects))));
}

/** A save made before the re-signing window had days stores day 0 inside it: it reads as day 1 (the key keeps its place, so a save round-trips as written). */
export function withResignDay(state: LeagueState): LeagueState {
  const m = state.market;
  if (m === undefined || m.step !== 'resign' || m.day >= 1) return state;
  return { ...state, market: { ...m, day: 1 } };
}

/** The trade state fills what an older trade save lacks; a league without `trade` stays without it (an old save gets it when trades are enabled). */
export function withTrade(state: LeagueState): LeagueState {
  const t = state.trade;
  if (t === undefined) return state;
  const lacking = { offers: [], block: [], done: [], refused: { day: -1, keys: [] }, got: {}, next: 1 };
  if (Object.keys(lacking).every((k) => k in t)) return state;
  return { ...state, trade: { ...lacking, ...t } as TradeState };
}

/**
 * A save from before deking (the 28th skater attribute): a skater without `attrs.deking` gets his `puckHandling`, and a
 * skater whose `dev.pot` is one entry short gets a 28th, his puck handling's potential (so deking grows with the hands as
 * it does for a new man; the old 27 entries are not shifted). The other per-attribute arrays of such a save
 * (`trend.attrs`, a shown `pot`) stay one entry short, the missing last entry reading as "none" (growth.ts, potential.ts).
 * A state that has deking and 28 entries everywhere is returned as it is.
 */
export function withDeking(state: LeagueState): LeagueState {
  const n = SKATER_ATTRS.length, pi = SKATER_ATTRS.indexOf('puckHandling');
  const dev = state.dev as LeagueState['dev'] | undefined;
  const shortPot = (p: LeaguePlayer): boolean => p.position !== 'G' && dev?.[p.id] !== undefined && dev[p.id]!.pot.length === n - 1;
  const players = state.clubs.flatMap((c) => c.players);
  if (!players.some((p) => p.attrs.deking === undefined || shortPot(p))) return state;
  let out: LeagueState = { ...state, clubs: state.clubs.map((c) => ({ ...c, players: c.players.map((p) => (p.attrs.deking === undefined ? { ...p, attrs: { ...p.attrs, deking: p.attrs.puckHandling } } : p)) })) };
  if (dev !== undefined) {
    const next = { ...dev };
    for (const p of players) if (shortPot(p)) next[p.id] = { ...dev[p.id]!, pot: [...dev[p.id]!.pot, dev[p.id]!.pot[pi]!] };
    out = { ...out, dev: next };
  }
  return out;
}

/**
 * A version 2 save becomes version 3: growth on, a `dev` for every player (drawn from the save's own seed, so the same
 * save always gives the same values), `trend` null. His ratings, stats, lines and locks are not touched. A version 3
 * save is returned as it is.
 */
function toVersion3(state: LeagueState): LeagueState {
  if ((state.version as number) === 3) {
    // A version 3 save written before `shown` existed: fill it when growth is on.
    let out = state;
    if (out.gamesBefore === undefined) out = { ...out, gamesBefore: out.growth ? initialGames(out.clubs) : {} };
    if (out.shown === undefined) out = { ...out, shown: out.growth ? shownFor(out) : {} };
    // A version 3 save written before the off-season existed.
    if (out.offseason === undefined || out.history === undefined) out = { ...out, offseason: out.offseason ?? null, history: out.history ?? [] };
    // A version 3 save written before habits followed growth: the usual habit from the men in it, and each skater's
    // habits remembered as they are, at his overall now.
    if (out.growth) out = withHabits(out);
    return out;
  }
  const dev: Record<string, Dev> = {};
  for (const c of state.clubs) for (const p of c.players) dev[p.id] = makeDev(p, state.seed);
  const v3 = { ...state, version: 3 as const, growth: true, dev, trend: null, shown: {}, gamesBefore: initialGames(state.clubs), offseason: null, history: [], habitLine: habitLineOf(state.clubs.flatMap((c) => c.players)) };
  return { ...v3, shown: shownFor(v3) };
}

/** Fills `habitLine` and each skater's remembered habits when the save lacks them (returned as it is when it has them). */
function withHabits(state: LeagueState): LeagueState {
  const players = state.clubs.flatMap((c) => c.players);
  const missing = players.some((p) => p.position !== 'G' && state.dev[p.id] !== undefined && state.dev[p.id]!.habits === undefined);
  if (state.habitLine !== undefined && !missing) return state;
  const dev = { ...state.dev };
  for (const p of players) {
    const d = dev[p.id];
    if (p.position !== 'G' && d !== undefined && d.habits === undefined) dev[p.id] = { ...d, habits: ownHabits(p, p.overall) };
  }
  return { ...state, dev, habitLine: state.habitLine ?? habitLineOf(players) };
}

/**
 * A version 2 save made before contracts has no `contract` on a player, no `cap` on a club and no `capLimits`: they are
 * filled from the league file by player and club id (a man the file does not know gets null; with no file, null and zeros).
 * A save that was once filled that way (cap limit 0) is filled again when a file is at hand. Not a version change: nothing
 * the sim reads is touched, and a save that already has them is returned as it is.
 */
export function withContracts(state: LeagueState, file?: LeagueFile): LeagueState {
  const absent = state.capLimits === undefined || state.clubs.some((c) => c.cap === undefined || c.players.some((p) => p.contract === undefined));
  const stuck = !absent && state.capLimits.upper === 0 && file !== undefined;
  if (!absent && !stuck) return state;
  const byId = new Map((file?.clubs ?? []).flatMap((c) => c.players.map((p) => [p.id, p.contract] as const)));
  const caps = new Map((file?.clubs ?? []).map((c) => [c.id, c.cap] as const));
  return {
    ...state,
    capLimits: stuck || state.capLimits === undefined ? file?.capLimits ?? { upper: 0, lower: 0 } : state.capLimits,
    clubs: state.clubs.map((c) => ({
      ...c,
      cap: (stuck ? caps.get(c.id) : undefined) ?? c.cap ?? caps.get(c.id) ?? { hit: 0, dead: 0, space: 0 },
      players: c.players.map((p) => (p.contract !== undefined && !(stuck && p.contract === null) ? p : { ...p, contract: byId.get(p.id) ?? null })),
    })),
  };
}

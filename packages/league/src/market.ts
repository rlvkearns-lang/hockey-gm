/**
 * The summer's market (only in a league made with `market`): contracts that end are marked, computer teams decide who to
 * re-sign, the rest go to the free-agent pool, and the cap is a rule. Nothing here draws from a stream of its own: the
 * asks and the teams' views come from value.ts (streams `market:...`).
 */
import { settlePromises } from './people';
import { sleptOn } from './people-deal';
import { streamOf } from './growth';
import { directionsOf, groupOf, lowerOf, maxHitOf, minimumHit, marketHit, preferredYears, askOf, worth, teamPays } from './value';
import { flatContract, nextSeasonLabel } from './labels';
import { completeSummer, without } from './offseason';
import { standings } from './standings';
import { answerThinking, moodOf, talkOf, teamResignDay } from './resign-talk';
import { tradeDay } from './trade-day';
import { careerOver } from './injuries';
import { factorOf } from './rules';
import { clauseShare, usualClause, withClause } from './clause';
import { handInLists } from './trade-list';
import { TUNING } from './tuning';
import { addDays } from './util';
import type { ClauseTerms, ClubState, Contract, FreeAgent, GivenClause, GmOffer, LeaguePlayer, LeagueState, LostReason, MarketBid, MarketState, OffseasonSummary, OfferStand, Signing, Terms } from './types';

const M = TUNING.market;
const GROUPS = ['F', 'D', 'G'] as const;

/** What the cap goes up a year in this league (rules.ts). */
export const raiseOf = (st: Pick<LeagueState, 'rules' | 'health'>): number => TUNING.capLimits.raise * factorOf(st, 'cap');

/** The upper limit `settleCaps` will set for next season. */
export function nextUpper(st: LeagueState): number {
  const L = TUNING.capLimits;
  return Math.round((st.capLimits.upper * (1 + raiseOf(st))) / L.round) * L.round;
}

const marketOf = (st: LeagueState): MarketState => {
  if (st.market === undefined) throw new Error('the market is off');
  return st.market;
};

/** Whether a deal signed now starts next season: in the summer's windows, and after them until the next season starts (the label is still the old one then). */
const forNext = (st: LeagueState): boolean => st.market !== undefined && (st.market.step === 'resign' || st.market.step === 'fa' || st.market.step === 'done');

/** The upper limit of the season a deal signed now starts in (once the summer is done `settleCaps` has already raised it). */
export const upperFor = (st: LeagueState): number => (st.market !== undefined && (st.market.step === 'resign' || st.market.step === 'fa') ? nextUpper(st) : st.capLimits.upper);

/** The label of the season a deal signed now starts in. */
export const firstSeasonOf = (st: LeagueState): string => (forNext(st) ? nextSeasonLabel(st.season) : st.season);

/** Before the summer's windows (in the season, and in the summer until the draft is over) a man in the last year of his deal may already sign his next one with his own team. */
export const early = (st: LeagueState): boolean => st.market !== undefined && st.market.step === 'season';
export const mayExtend = (st: LeagueState, p: LeaguePlayer): boolean => early(st) && !careerOver(st, p.id) && (p.expiring === true || (st.offseason === null && p.contract !== null && p.contract.through === st.season));
/** The upper limit his next deal is priced on: next season's until the summer is over. */
export const resignUpper = (st: LeagueState): number => (early(st) ? nextUpper(st) : upperFor(st));
/** His cap hit next season, when he is signed for it. */
const hitNext = (p: LeaguePlayer, next: string): number | undefined => (p.expiring === true ? undefined : p.contract?.years.find((y) => y.season === next)?.capHit);
/** What a team has on its books for next season before the summer: the hits, the dead money, and the men by group. */
export function nextBooks(st: LeagueState, clubId: string): { hit: number; dead: number; have: Record<'F' | 'D' | 'G', number> } {
  const c = st.clubs.find((x) => x.id === clubId);
  if (c === undefined) throw new Error(`no team ${clubId}`);
  const next = nextSeasonLabel(st.season), have = { F: 0, D: 0, G: 0 };
  let hit = 0;
  for (const p of c.players) { const h = hitNext(p, next); if (h !== undefined) { hit += h; have[groupOf(p.position)]++; } }
  return { hit, dead: (c.deadMoney ?? []).reduce((a, d) => a + (d.through >= next ? d.hit : 0), 0), have };
}
/** What the GM's next season must still leave room for besides `p`: the offers other men are thinking over, and a rookie hit for each spot short of the minimums. */
export function extendStanding(st: LeagueState, p: LeaguePlayer): number {
  const { have } = nextBooks(st, st.userClub), men = st.clubs.find((c) => c.id === st.userClub)!.players;
  let sum = 0;
  for (const t of marketOf(st).talks) {
    const man = t.thinking === undefined || t.player === p.id ? undefined : men.find((q) => q.id === t.player);
    if (man === undefined || !mayExtend(st, man)) continue;
    sum += t.thinking!.terms.capHit;
    have[groupOf(man.position)]++;
  }
  have[groupOf(p.position)]++;
  const hit = Math.max(TUNING.rookies.contract.capHit, minimumHit(nextUpper(st)));
  return sum + GROUPS.reduce((a, g) => a + Math.max(0, TUNING.rookies.minimum[g] - have[g]) * hit, 0);
}
/** What counts against an offer to one of the GM's own men, in the season as in the summer. */
export const resignStanding = (st: LeagueState, p: LeaguePlayer): number => (early(st) ? extendStanding(st, p) : gmStanding(st, groupOf(p.position), p.id, true));
/** The highest cap hit the GM can offer one of his own men now. */
export function resignRoom(st: LeagueState, p: LeaguePlayer): number {
  const standing = resignStanding(st, p);
  if (!early(st)) return capRoomOf(st, st.userClub, standing);
  const b = nextBooks(st, st.userClub);
  return Math.max(0, Math.floor((nextUpper(st) - b.hit - b.dead - standing) / M.round + 1e-9) * M.round);
}

/** A team's cap for the season a summer deal starts in: hits of men signed for it (expiring men not counted) plus dead money for it. */
export function capNext(st: LeagueState, clubId: string): number {
  const c = st.clubs.find((x) => x.id === clubId);
  if (c === undefined) throw new Error(`no team ${clubId}`);
  const first = firstSeasonOf(st);
  let sum = 0;
  for (const p of c.players) if (p.expiring !== true) sum += p.contract?.capHit ?? 0;
  for (const d of c.deadMoney ?? []) if (d.through >= first) sum += d.hit;
  return sum;
}

/** The men of `c` signed for the coming deal season (not expiring) by group. */
function signedCount(c: ClubState): Record<'F' | 'D' | 'G', number> {
  const have = { F: 0, D: 0, G: 0 };
  for (const p of c.players) if (p.expiring !== true) have[groupOf(p.position)]++;
  return have;
}

/**
 * Why this team cannot sign this man on these terms, in plain words, or null: 'Over the cap', 'No roster spot', 'Years must be 1 to 7' / '1 to 6',
 * 'Under the minimum', 'Over the maximum', 'Cap hit must be in steps of $25,000'. `standing`: dollars of standing offers to count too.
 */
export function cannotSign(st: LeagueState, clubId: string, p: LeaguePlayer, terms: Terms, own: boolean, standing = 0): string | null {
  const c = st.clubs.find((x) => x.id === clubId);
  if (c === undefined) throw new Error(`no team ${clubId}`);
  const most = own ? M.maxYears.own : M.maxYears.other;
  if (!Number.isInteger(terms.years) || terms.years < 1 || terms.years > most) return `Years must be 1 to ${most}`;
  if (!Number.isFinite(terms.capHit) || !Number.isInteger(terms.capHit / M.round)) return `Cap hit must be in steps of $${M.round.toLocaleString('en-US')}`;
  // His own man, before the summer: the deal starts next season, on next season's books.
  const ahead = own && early(st) && c.players.some((q) => q.id === p.id);
  const upper = ahead ? nextUpper(st) : upperFor(st);
  if (terms.capHit < minimumHit(upper)) return 'Under the minimum';
  if (terms.capHit > maxHitOf(upper)) return 'Over the maximum';
  const g = groupOf(p.position);
  if (ahead) {
    if (!mayExtend(st, p)) return 'Not in the last year of his deal';
    const b = nextBooks(st, clubId);
    if (b.have[g] >= TUNING.rookies.minimum[g] + TUNING.prospects.arrive.over[g]) return 'No roster spot';
    return terms.capHit > Math.floor((upper - b.hit - b.dead - standing) / M.round + 1e-9) * M.round ? 'Over the cap' : null;
  }
  const have = signedCount(c)[g] - (p.expiring !== true && c.players.some((q) => q.id === p.id) ? 1 : 0);
  if (have >= TUNING.rookies.minimum[g] + TUNING.prospects.arrive.over[g]) return 'No roster spot';
  if (terms.capHit > capRoomOf(st, clubId, standing)) return 'Over the cap';
  return null;
}

/** The highest cap hit the cap rule accepts for a team now, in steps of $25,000 (not below 0): the upper limit less its cap and `standing`. The same figure `cannotSign` checks. */
export function capRoomOf(st: LeagueState, clubId: string, standing = 0): number {
  return Math.max(0, Math.floor((upperFor(st) - capNext(st, clubId) - standing) / M.round + 1e-9) * M.round);
}

/**
 * Puts a man on a team on a new flat deal for next season (or this season when `st.market.step` is 'season'), records the signing, takes him
 * out of the pool or clears his `expiring` mark. A `clause` is on the seasons it covers; 'usual' is the one a computer team would put in (clause.ts).
 */
export function signTo(st: LeagueState, clubId: string, playerId: string, terms: Terms, kind: Signing['kind'], clause?: GivenClause | 'usual'): LeagueState {
  const m = marketOf(st);
  const pool = st.freeAgents ?? [];
  const fa = pool.find((f) => f.player.id === playerId);
  const target = st.clubs.find((c) => c.id === clubId);
  if (target === undefined) throw new Error(`no team ${clubId}`);
  const own = fa === undefined ? target.players.find((p) => p.id === playerId) : undefined;
  const man = fa?.player ?? own;
  if (man === undefined) throw new Error(`${playerId} is not available to ${clubId}`);
  const { expiring: _x, ...plain } = man;
  const ahead = own !== undefined && early(st), first = ahead ? nextSeasonLabel(st.season) : firstSeasonOf(st);
  const flat = flatContract(first, terms.years, terms.capHit, man.age + terms.years < 27 ? 'RFA' : 'UFA');
  const years = clause === undefined ? flat.years : clause === 'usual' ? usualClause(st, man, flat.years) : withClause(flat.years, clause);
  const deal: Contract = years === flat.years ? flat : { ...flat, clause: years[0]!.clause, years, by: clubId };
  // Signed ahead: the year he is playing stays as it is, and the new deal follows it.
  const contract = ahead && man.expiring !== true && man.contract !== null
    ? { ...man.contract, expiry: deal.expiry, through: deal.through, years: [...man.contract.years.filter((y) => y.season < first), ...deal.years], ...(deal.by === undefined ? {} : { by: deal.by }), ext: first } : deal;
  const signed: LeaguePlayer = { ...plain, contract };
  const clubs = st.clubs.map((c) => {
    if (c.id !== clubId) return c;
    return { ...c, players: fa !== undefined ? [...c.players, signed] : c.players.map((p) => (p.id === playerId ? signed : p)) };
  });
  const record: Signing = { id: man.id, name: man.name, position: man.position, from: fa !== undefined ? fa.from : clubId, to: clubId, years: terms.years, capHit: terms.capHit, day: m.day, kind };
  const entry = { id: man.id, season: first, team: clubId, years: terms.years, capHit: terms.capHit };
  const out: LeagueState = {
    ...st, clubs, market: ahead ? { ...m, ahead: [...(m.ahead ?? []), { id: man.id, name: man.name, position: man.position, team: clubId, years: terms.years, capHit: terms.capHit, date: addDays(st.start, st.day) }] } : { ...m, signed: [...m.signed, record] },
    contractHistory: [...(st.contractHistory ?? []), entry],
  };
  if (fa !== undefined) out.freeAgents = pool.filter((f) => f.player.id !== playerId);
  if (kind === 'resign' && st.offseason !== null) {
    const o: OffseasonSummary = { ...st.offseason, resigned: [...st.offseason.resigned, { id: man.id, name: man.name, club: clubId, years: terms.years, capHit: terms.capHit }] };
    out.offseason = o;
  }
  return clause === undefined || ahead ? out : handInLists(out);
}

/** The draft is over (or there is none): the re-signing window opens. */
export function openResign(st: LeagueState): LeagueState {
  const m = marketOf(st);
  return handInLists({ ...st, market: { ...m, step: 'resign', day: 1 } });
}

/** His shown potential above his overall (the middle of the shown range, when he has one that is not locked). */
function hasUpside(p: LeaguePlayer, st: LeagueState): boolean {
  const s = st.shown[p.id];
  return s !== undefined && !s.locked && s.range !== null && (s.range[0] + s.range[1]) / 2 > p.overall;
}

const isRfa = (p: LeaguePlayer): boolean => p.contract?.expiry === 'RFA';

/** Room a team keeps for the legal roster: each spot short of the minimums among its signed men (counting `extra` more at `group`) at the rookie cap hit. */
function reserveFor(st: LeagueState, c: ClubState, upper: number, group: 'F' | 'D' | 'G'): number {
  const have = early(st) ? nextBooks(st, c.id).have : signedCount(c);
  have[group]++;
  const hit = Math.max(TUNING.rookies.contract.capHit, minimumHit(upper));
  return GROUPS.reduce((s, g) => s + Math.max(0, TUNING.rookies.minimum[g] - have[g]) * hit, 0);
}

// After roughly a quarter of the season out, teams prefer one fewer
// guaranteed year. Use games already missed, never a future medical date.
// The same player can be on many teams' shortlists in free agency.
const absences = new WeakMap<object, Map<string, number>>();
function shorterTerm(st: LeagueState, id: string, years: number): number {
  const cases = st.health?.cases;
  if (years <= 1 || !cases?.length) return years;
  let counts = absences.get(cases);
  if (!counts) {
    // Rollover resets missed games even for an injury carried into October.
    counts = new Map<string, number>();
    for (const c of cases) counts.set(c.id, (counts.get(c.id) ?? 0) + c.missed.length);
    absences.set(cases, counts);
  }
  return (counts.get(id) ?? 0) >= 20 ? years - 1 : years;
}

/** A computer team's decision on one expiring man. `rights`: dollars of restricted men it will keep and sign at the end. */
function wantsToKeep(st: LeagueState, c: ClubState, p: LeaguePlayer, upper: number, rights = 0): Terms | null {
  const dir = marketOf(st).directions[c.id];
  if (dir === undefined) throw new Error(`no direction for ${c.id}`);
  const rfa = isRfa(p);
  const ask = askOf(p, st, upper, rfa);
  const budget = teamPays(st, c.id, dir, p, upper, rfa);
  if (ask.capHit > budget) return null;
  const g = groupOf(p.position);
  const reserve = reserveFor(st, c, upper, g) + rights;
  if (cannotSign(st, c.id, p, ask, true, reserve) !== null) return null;
  const mine = c.players.filter((q) => groupOf(q.position) === g);
  const rank = mine
    .map((q) => ({ id: q.id, pays: teamPays(st, c.id, dir, q, upper, isRfa(q)) }))
    .sort((a, b) => b.pays - a.pays || (a.id < b.id ? -1 : 1))
    .slice(0, M.keep[g]);
  if (!rank.some((r) => r.id === p.id) && !(rfa && hasUpside(p, st))) return null;
  // A direct re-signing must still meet his ask in equivalent dollars.
  // Leave restricted rights and their reserved money alone.
  const years = rfa ? ask.years : shorterTerm(st, p.id, ask.years);
  if (years < ask.years) {
    const shorter = { years, capHit: snapUp(ask.capHit / (1 - M.yearCost)) };
    // The higher annual price must not squeeze out a restricted teammate
    // whose negotiation is still to come.
    const pending = c.players.reduce((s, q) => (q.expiring || mayExtend(st, q)) && q.id !== p.id ? s + askOf(q, st, upper, isRfa(q)).capHit : s, 0);
    const protectedReserve = reserve + Math.max(0, pending - rights);
    if (shorter.capHit <= budget && cannotSign(st, c.id, p, shorter, true, protectedReserve) === null) return shorter;
  }
  return ask;
}

/** A computer team keeps the rights of a restricted man it tried and could not afford: it would pay at least `rights` of his ask. */
function keepsRights(st: LeagueState, c: ClubState, p: LeaguePlayer, upper: number): boolean {
  if (!isRfa(p)) return false;
  const dir = marketOf(st).directions[c.id];
  if (dir === undefined) throw new Error(`no direction for ${c.id}`);
  const ask = askOf(p, st, upper, true);
  const pays = teamPays(st, c.id, dir, p, upper, true);
  return ask.capHit > pays && pays >= M.rights * ask.capHit;
}

/**
 * One computer team's (or the user's, when `auto` or `staff`) decisions on its expiring men: the men it keeps sign now (a new deal, the clock of the window). Returns the state and
 * the men it lets go (a restricted man whose rights it keeps stays `expiring` through free agency and is not among them). `acted`: the team already signed its men on its own day,
 * so only the men still expiring are looked at: those it keeps the rights of stay and the rest go, as in a one-step close.
 */
function resignTeam(state: LeagueState, id: string, upper: number, staff: boolean, acted: boolean): { st: LeagueState; gone: Set<string> } {
  let st = state;
  const m = marketOf(st);
  const mine = st.clubs.find((c) => c.id === id)!.players.filter((p) => p.expiring === true).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  if (acted) {
    const club = st.clubs.find((c) => c.id === id)!;
    return { st, gone: new Set(mine.filter((p) => !keepsRights(st, club, p, upper)).map((p) => p.id)) };
  }
  const acts = id !== st.userClub || m.auto || staff;
  const dropped = id === st.userClub ? new Set(m.unqualified) : new Set<string>();
  const gone = new Set<string>();
  // Delegation changes who sends the offer, not the team's right to make one.
  // A rookie can already be cold from a broken promise before the first offer.
  const closed = new Set<string>();
  if (acts && id === st.userClub) {
    const day = Math.max(1, m.day);
    for (const p of mine) {
      const t = talkOf(st, p.id);
      if (t?.broke || t?.off === day || t?.offered === day || t?.thinking || moodOf(st, p.id) === -2) closed.add(p.id);
    }
  }
  // The restricted men this team will keep rights to and sign at the end: their price is held back while the others are decided.
  const held = new Map<string, number>();
  if (acts) for (const p of mine) {
    if (!isRfa(p) || dropped.has(p.id)) continue;
    if (closed.has(p.id) || keepsRights(st, st.clubs.find((c) => c.id === id)!, p, upper)) held.set(p.id, marketHit(p, st, upper, true));
  }
  for (const p of mine) {
    // A restricted man the GM gave up goes to the pool whatever the staff would do.
    if (dropped.has(p.id) && isRfa(p)) { held.delete(p.id); gone.add(p.id); continue; }
    const club = st.clubs.find((c) => c.id === id)!;
    const others = [...held].reduce((a, [k, v]) => a + (k === p.id ? 0 : v), 0);
    const terms = acts && !closed.has(p.id) ? wantsToKeep(st, club, p, upper, others) : null;
    if (terms !== null) { st = signTo(st, id, p.id, terms, 'resign', 'usual'); held.delete(p.id); }
    else if (acts ? !held.has(p.id) : !isRfa(p)) gone.add(p.id);
  }
  return { st, gone };
}

/** Teams worst first, as the close has always gone through them. */
const closeOrder = (st: LeagueState): string[] => standings(st).map((r) => r.club).reverse();

/**
 * The re-signing window closes: computer teams (and the user's staff when `auto` or `staff`) decide on their expiring men; those that signed on their own day are not decided
 * again. A man kept stays on his team with a new deal; a restricted man whose team keeps his rights stays `expiring` through free agency (he signs one year at the end); the rest
 * go to the pool. The user's own team without staff keeps every restricted man and lets the others go. Exported for the tests (a day-1 state closes in one step).
 */
export function closeResign(state: LeagueState, staff: boolean): LeagueState {
  let st = state;
  const m = marketOf(st);
  const upper = nextUpper(st);
  const order = closeOrder(st);
  const names = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, p.name] as const)));
  const pool: FreeAgent[] = [...(st.freeAgents ?? [])];
  const holes: string[] = [];
  for (const id of order) {
    const acted = id !== st.userClub && teamResignDay(st, id) < m.day;
    const r = resignTeam(st, id, upper, staff, acted);
    st = r.st;
    const gone = r.gone;
    if (gone.size === 0) continue;
    const c = st.clubs.find((x) => x.id === id)!;
    const leaving = c.players.filter((p) => gone.has(p.id));
    const out = without(c, gone, (pid) => names.get(pid) ?? pid, 'left');
    if (id === st.userClub) holes.push(...out.holes);
    st = { ...st, clubs: st.clubs.map((x) => (x.id === id ? out.club : x)) };
    for (const p of leaving) {
      const { expiring: _x, ...plain } = p;
      pool.push({ player: plain, from: id, ask: askOf(plain, st, upper, false), day: 0 });
    }
  }
  const out: LeagueState = { ...st, freeAgents: pool };
  if (holes.length > 0 && out.offseason !== null) out.offseason = { ...out.offseason, holes: [...out.offseason.holes, ...holes] };
  return out;
}

/** A day of the re-signing window: each computer team whose own day it is signs the men it keeps; the men it lets go stay on its list until the window closes. */
function playResignDay(state: LeagueState): LeagueState {
  let st = state;
  const day = marketOf(st).day;
  const upper = nextUpper(st);
  for (const id of closeOrder(st)) {
    if (id === st.userClub || teamResignDay(st, id) !== day) continue;
    st = resignTeam(st, id, upper, false, false).st;
  }
  return st;
}


// ---- Free agency ------------------------------------------------------------------------------------------------------------

type Group = 'F' | 'D' | 'G';
const FA = M.fa;
const snap = (x: number): number => Math.round(x / M.round) * M.round;
const snapUp = (x: number): number => Math.ceil(x / M.round - 1e-9) * M.round;
const snapDown = (x: number): number => Math.floor(x / M.round + 1e-9) * M.round;
/** Men a team may have signed at a group: the minimum plus what arrivals may add. */
const roomOf = (g: Group): number => TUNING.rookies.minimum[g] + TUNING.prospects.arrive.over[g];
const DRESSED: Record<Group, number> = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };
/** Spots at the start of the summer's roles: top 6 F, top 4 D, the starter. */
const ROLE: Record<Group, number> = { F: 6, D: 4, G: 1 };


/** The cap hit he asks today (a man in the pool after the summer and in the season asks what he asked on the last day): his ask, falling from day `askDropFrom` on (of the original) down to `max(minimumHit, marketHit × askFloor)`; rounded to 25,000. */
export function askToday(st: LeagueState, fa: FreeAgent): number {
  const m = st.market;
  const day = m === undefined ? 0 : m.step === 'fa' ? Math.min(m.day, FA.days) : m.step === 'done' || m.step === 'season' ? FA.days : 0;
  const upper = upperFor(st);
  const down = Math.max(0, day - (FA.askDropFrom - 1)) * FA.askDrop;
  const floor = Math.max(minimumHit(upper), snapUp(marketHit(fa.player, st, upper) * FA.askFloor));
  return Math.min(fa.ask.capHit, Math.max(snap(fa.ask.capHit * (1 - down)), floor));
}

type FitParts = { role: number; winning: number; home: number; personal: number };
export function fitParts(st: LeagueState, clubId: string, fa: FreeAgent): FitParts {
  const c = st.clubs.find((x) => x.id === clubId);
  if (c === undefined) throw new Error(`no team ${clubId}`);
  const F = FA.fit;
  const p = fa.player, g = groupOf(p.position);
  let better = 0;
  for (const q of c.players) if (groupOf(q.position) === g && q.overall > p.overall) better++;
  const dir = st.market?.directions[clubId];
  let winning = dir === 'contending' ? F.contend : dir === 'rebuilding' ? -F.contend : 0;
  if (p.age <= FA.youngAge) winning = -winning;
  return {
    role: better < ROLE[g] ? F.role : 0,
    winning,
    home: fa.from === clubId ? F.home : 0,
    personal: (streamOf(st.seed, p.id, `market:fit:${st.season}:${clubId}`)() * 2 - 1) * F.personal,
  };
}

/** How much better a team is for a free agent than a plain offer: 1 plus role, winning, old team and his personal draw for that team (seeded: `market:fit:<season>:<clubId>`). */
export function fitOf(st: LeagueState, clubId: string, fa: FreeAgent): number {
  const f = fitParts(st, clubId, fa);
  return 1 + f.role + f.winning + f.home + f.personal;
}

/** Where an offer worth `mine` stands among the others' worths: 'mix' when it is the only one or within `stand` of the best, 'leading' when it is the best, else 'behind'. */
export function standOf(mine: number, others: number[]): OfferStand {
  if (others.length === 0) return 'mix';
  const best = Math.max(...others);
  if (mine >= best) return 'leading';
  return mine >= best * (1 - FA.stand) ? 'mix' : 'behind';
}

/** The single reason the winner's offer beat the GM's: the largest gap in the winner's favour, in the order money, years, role, winning, old team; 'close' when no gap is over `close`. */
export function reasonOf(st: LeagueState, fa: FreeAgent, winner: { club: string; terms: Terms }, mine: { club: string; terms: Terms }): LostReason {
  const prefer = preferredYears(fa.player, st);
  const yf = (t: Terms): number => Math.max(0, 1 - M.yearCost * Math.abs(t.years - prefer));
  const a = fitParts(st, winner.club, fa), b = fitParts(st, mine.club, fa);
  const gaps: [LostReason, number][] = [
    ['money', winner.terms.capHit / mine.terms.capHit - 1],
    [winner.terms.years > mine.terms.years ? 'longer' : 'shorter', yf(mine.terms) === 0 ? (yf(winner.terms) > 0 ? Infinity : 0) : yf(winner.terms) / yf(mine.terms) - 1],
    ['role', a.role - b.role],
    ['contender', a.winning - b.winning],
    ['home', a.home - b.home],
  ];
  let best: [LostReason, number] = ['close', FA.close];
  for (const g of gaps) if (g[1] > best[1]) best = g;
  return best[0];
}

/** What a team already holds in a summer: signed men by group, the restricted men it will qualify, what they will cost, and its cap now. */
type Hold = { signed: Record<Group, number>; pend: Record<Group, number>; pendHit: number; payroll: number };
function holdOf(st: LeagueState, c: ClubState, upper: number): Hold {
  const signed = { F: 0, D: 0, G: 0 }, pend = { F: 0, D: 0, G: 0 };
  let pendHit = 0;
  for (const p of c.players) {
    if (p.expiring === true) { pend[groupOf(p.position)]++; pendHit += marketHit(p, st, upper, true); } else signed[groupOf(p.position)]++;
  }
  return { signed, pend, pendHit, payroll: capNext(st, c.id) };
}

/** Dollars a computer team keeps back: its qualified men and each roster spot short of the minimums (counting `extra` standing bids and `plus` one more at `g`) at the rookie hit. */
function reserveOf(h: Hold, upper: number, extra: Record<Group, number>, g: Group | null): number {
  const hit = Math.max(TUNING.rookies.contract.capHit, minimumHit(upper));
  return h.pendHit + GROUPS.reduce((s, k) => s + Math.max(0, TUNING.rookies.minimum[k] - h.signed[k] - h.pend[k] - extra[k] - (k === g ? 1 : 0)) * hit, 0);
}

/** The overall of a team's weakest dressed man of a group (12 F, 6 D, 2 G); minus infinity when it has fewer than that. */
function weakestOf(c: ClubState, g: Group): number {
  const o = c.players.filter((p) => groupOf(p.position) === g).map((p) => p.overall).sort((a, b) => b - a);
  return o.length < DRESSED[g] ? -Infinity : o[DRESSED[g] - 1]!;
}

const holdIn = (st: LeagueState, id: string, upper: number): Hold => holdOf(st, st.clubs.find((c) => c.id === id)!, upper);

const EMPTY = (): Record<Group, number> => ({ F: 0, D: 0, G: 0 });

/**
 * What the GM's team must keep room for in the re-signing window and free agency (counted as standing against `cannotSign`): the restricted market hit of each of his kept
 * restricted men (expiring, not given up, not `except`), a rookie hit for each roster spot short of the minimums (signed men, kept men and his standing offers count, and
 * `except` fills a spot of `group`), and, with `dollars`, the cap hits of his standing offers to other men. `offers` defaults to the stored ones. Zero outside the two windows.
 */
export function gmStanding(st: LeagueState, group: Group, except: string | null, dollars: boolean, offers?: GmOffer[]): number {
  return standingOf(st, group, except, dollars, offers);
}

/**
 * What the GM's team holds back in the two windows before any new man: `gmStanding` with no extra man, without the dollars of his standing offers to free agents (the page's
 * "Offers" cell) but with the dollars of an offer a man is thinking over (the page's "Held"), as the cap check counts them. Zero outside the windows.
 */
export function gmHeld(st: LeagueState): number {
  return standingOf(st, null, null, false, undefined, true);
}

function standingOf(st: LeagueState, group: Group | null, except: string | null, dollars: boolean, offers?: GmOffer[], thinkDollars = dollars): number {
  const m = marketOf(st);
  if (m.step !== 'resign' && m.step !== 'fa') return 0;
  const c = st.clubs.find((x) => x.id === st.userClub);
  if (c === undefined) throw new Error(`no team ${st.userClub}`);
  const upper = nextUpper(st);
  const unq = new Set(m.unqualified);
  const n = { F: 0, D: 0, G: 0 };
  let sum = 0;
  for (const p of c.players) {
    if (p.id === except) continue;
    if (p.expiring !== true) n[groupOf(p.position)]++;
    else if (isRfa(p) && !unq.has(p.id)) { sum += marketHit(p, st, upper, true); n[groupOf(p.position)]++; }
  }
  const poolMen = new Map((st.freeAgents ?? []).map((f) => [f.player.id, f.player] as const));
  for (const o of offers ?? m.offers) {
    if (o.lost !== undefined || o.player === except) continue;
    const man = poolMen.get(o.player);
    if (man !== undefined) n[groupOf(man.position)]++;
    if (dollars) sum += o.terms.capHit;
  }
  // An offer a man is thinking over is held like a standing offer to a free agent (not against himself).
  for (const t of m.talks) {
    if (t.thinking === undefined || t.player === except) continue;
    const man = c.players.find((q) => q.id === t.player);
    if (man === undefined || man.expiring !== true) continue;
    // A restricted man whose rights are held already has his market hit counted above: his thinking offer adds only what it is over that.
    if (thinkDollars) sum += isRfa(man) && !unq.has(man.id) ? Math.max(0, t.thinking.terms.capHit - marketHit(man, st, upper, true)) : t.thinking.terms.capHit;
    if (!(isRfa(man) && !unq.has(man.id))) n[groupOf(man.position)]++;
  }
  if (group !== null) n[group]++;
  const hit = Math.max(TUNING.rookies.contract.capHit, minimumHit(upper));
  return sum + GROUPS.reduce((a, g) => a + Math.max(0, TUNING.rookies.minimum[g] - n[g]) * hit, 0);
}

/** What buying out `p` costs: the dead money a season, the last season it runs through, and how many seasons (twice his remaining years from the season a deal signed now starts in). */
export function buyOutOf(state: LeagueState, p: LeaguePlayer): { hit: number; through: string; seasons: number } {
  const B = M.buyout;
  if (p.contract === null) throw new Error('He has no contract to buy out');
  const first = firstSeasonOf(state);
  const remaining = Math.max(1, p.contract.years.filter((y) => y.season >= first).length);
  let through = first;
  for (let i = 1; i < 2 * remaining; i++) through = nextSeasonLabel(through);
  return { hit: Math.max(M.round, snap(p.contract.capHit * (p.age < B.youngAge ? B.youngShare : B.share))), through, seasons: 2 * remaining };
}

/**
 * A man leaves a team for the pool with dead money: he is `barred` from that team, priced as a free agent, day 11 (after free agency); the team carries
 * `buyout.share` of his cap hit (`youngShare` under `youngAge`, rounded to 25,000) for twice his remaining years from next season on.
 */
export function releaseWithDeadMoney(state: LeagueState, clubId: string, playerId: string): LeagueState {
  const c = state.clubs.find((x) => x.id === clubId);
  const p = c?.players.find((x) => x.id === playerId);
  if (c === undefined || p === undefined || p.contract === null) throw new Error(`${playerId} has no contract with ${clubId}`);
  const { hit, through } = buyOutOf(state, p);
  const r = without(c, new Set([playerId]), () => p.name, 'bought out');
  const { expiring: _x, ...plain } = p;
  const clubs = state.clubs.map((x) => (x.id === clubId ? { ...r.club, deadMoney: [...(c.deadMoney ?? []), { id: p.id, name: p.name, hit, through }] } : x));
  const pool: FreeAgent[] = [...(state.freeAgents ?? []), { player: plain, from: clubId, ask: askOf(plain, state, upperFor(state), false), day: 11, barred: clubId }];
  const out: LeagueState = { ...state, clubs, freeAgents: pool };
  if (clubId === state.userClub && r.holes.length > 0 && state.offseason !== null) out.offseason = { ...state.offseason, holes: [...state.offseason.holes, ...r.holes] };
  return out;
}

/** One free-agency day: dead bids go, computer teams bid, each man with offers decides (best first), the GM's offers are told where they stand. */
export function playFaDay(state: LeagueState, acting: boolean): LeagueState {
  let st = state;
  const m0 = marketOf(st);
  const day = m0.day;
  const upper = nextUpper(st);
  const user = st.userClub;
  let bids: MarketBid[] = [...m0.bids];
  let offers: GmOffer[] = m0.offers.slice();
  const pool = (): Map<string, FreeAgent> => new Map((st.freeAgents ?? []).map((f) => [f.player.id, f] as const));
  const holds = new Map<string, Hold>();
  const hold = (id: string): Hold => {
    let h = holds.get(id);
    if (h === undefined) { h = holdIn(st, id, upper); holds.set(id, h); }
    return h;
  };
  const acts = (id: string): boolean => id !== user || acting;
  /** Why this team cannot take him on these terms now (null: it can). A computer team (or the staff) keeps its reserve; the GM's own offers stand alone. */
  const cannot = (id: string, f: FreeAgent, terms: Terms): string | null => {
    if (f.barred === id) return 'Barred';
    const own = f.from === id;
    if (!acts(id)) return cannotSign(st, id, f.player, terms, own, id === user ? gmStanding(st, groupOf(f.player.position), f.player.id, false, offers) : 0);
    const h = hold(id), g = groupOf(f.player.position);
    if (h.signed[g] + h.pend[g] >= roomOf(g)) return 'No roster spot';
    return cannotSign(st, id, f.player, terms, own, reserveOf(h, upper, EMPTY(), g));
  };
  const paysMemo = new Map<string, number>();
  const pays = (id: string, f: FreeAgent): number => {
    const k = id + '|' + f.player.id;
    let v = paysMemo.get(k);
    if (v === undefined) { v = teamPays(st, id, m0.directions[id]!, f.player, upper, false); paysMemo.set(k, v); }
    return v;
  };
  const hits = new Map<string, number>();
  const hitOf = (f: FreeAgent): number => { let v = hits.get(f.player.id); if (v === undefined) { v = marketHit(f.player, st, upper); hits.set(f.player.id, v); } return v; };
  const asks = new Map<string, number>();
  for (const f of st.freeAgents ?? []) asks.set(f.player.id, askToday(st, f));

  // 1. Offers that can no longer be honoured go.
  const prune = (): void => {
    const p = pool();
    bids = bids.filter((b) => { const f = p.get(b.player); return f !== undefined && cannot(b.club, f, b.terms) === null; });
    offers = offers.filter((o) => { if (o.lost !== undefined) return true; const f = p.get(o.player); return f !== undefined && cannot(user, f, o.terms) === null; });
  };
  prune();

  // 2. Computer teams bid, in an order drawn for the day.
  const order = st.clubs.map((c) => ({ id: c.id, r: streamOf(st.seed, c.id, `market:order:${st.season}:${day}`)() })).sort((a, b) => a.r - b.r || (a.id < b.id ? -1 : 1)).map((x) => x.id);
  const poolNow = [...(st.freeAgents ?? [])].sort((a, b) => b.player.overall - a.player.overall || (a.player.id < b.player.id ? -1 : 1));
  const groupOfMan = new Map(poolNow.map((f) => [f.player.id, groupOf(f.player.position)] as const));
  for (const id of order) {
    if (!acts(id)) continue;
    const c = st.clubs.find((x) => x.id === id)!;
    const h = hold(id);
    // A team under the lower limit bids up to `floorOver` above what it would pay.
    const heatFor = h.payroll + h.pendHit < lowerOf(upper) ? 1 + M.floorOver : 1;
    const standing = { dollars: 0, n: EMPTY(), have: new Set<string>() };
    for (const b of bids) if (b.club === id) { standing.dollars += b.terms.capHit; standing.n[groupOfMan.get(b.player) ?? 'F']++; standing.have.add(b.player); }
    if (id === user) for (const o of offers) if (o.lost === undefined) { standing.dollars += o.terms.capHit; standing.n[groupOfMan.get(o.player) ?? 'F']++; standing.have.add(o.player); }
    const weakest: Record<Group, number> = { F: weakestOf(c, 'F'), D: weakestOf(c, 'D'), G: weakestOf(c, 'G') };
    const cands: { f: FreeAgent; g: Group; pay: number; ask: number }[] = [];
    for (const f of poolNow) {
      if (f.barred === id || standing.have.has(f.player.id)) continue;
      const g = groupOf(f.player.position);
      const ask = asks.get(f.player.id)!;
      const pay = Math.round(pays(id, f) * heatFor);
      if (pay < ask) continue;
      const count = h.signed[g] + h.pend[g] + standing.n[g];
      if (count >= roomOf(g)) continue;
      if (!(h.signed[g] + h.pend[g] + standing.n[g] < TUNING.rookies.minimum[g] || f.player.overall > weakest[g])) continue;
      cands.push({ f, g, pay, ask });
    }
    // The best men first (by market hit), ties by the larger room between what he would pay and his ask.
    cands.sort((a, b) => hitOf(b.f) - hitOf(a.f) || b.pay - b.ask - (a.pay - a.ask) || (a.f.player.id < b.f.player.id ? -1 : 1));
    const used = new Set<Group>();
    let made = 0;
    for (const x of cands) {
      if (made >= FA.offersPerDay) break;
      if (used.has(x.g)) continue;
      const own = x.f.from === id;
      const years = shorterTerm(st, x.f.player.id, Math.min(preferredYears(x.f.player, st), own ? M.maxYears.own : M.maxYears.other));
      const capHit = Math.max(minimumHit(upper), Math.min(maxHitOf(upper), snap(Math.min(x.pay, x.ask * (1 + Math.min(FA.eagerMax, FA.eager * (x.pay / x.ask - 1)))))));
      const terms = { years, capHit };
      if (cannotSign(st, id, x.f.player, terms, own, standing.dollars + reserveOf(h, upper, standing.n, x.g)) !== null) continue;
      if (id === user) offers.push({ player: x.f.player.id, name: x.f.player.name, terms });
      else bids.push({ player: x.f.player.id, club: id, terms });
      standing.dollars += capHit; standing.n[x.g]++;
      used.add(x.g); made++;
    }
  }

  // 3. Men with offers decide, best men first.
  const bar = (f: FreeAgent): number => asks.get(f.player.id)! * (FA.bar - FA.barDrop * (day - 1));
  const deciders = (st.freeAgents ?? []).filter((f) => bids.some((b) => b.player === f.player.id) || offers.some((o) => o.player === f.player.id && o.lost === undefined))
    .map((f) => ({ f, hit: marketHit(f.player, st, upper) }))
    .sort((a, b) => b.hit - a.hit || (a.f.player.id < b.f.player.id ? -1 : 1));
  const rank = (f: FreeAgent): { club: string; terms: Terms; worth: number; clause?: ClauseTerms }[] => {
    const prefer = preferredYears(f.player, st);
    const list: { club: string; terms: Terms; worth: number; clause?: ClauseTerms }[] = [];
    for (const b of bids) if (b.player === f.player.id) list.push({ club: b.club, terms: b.terms, worth: worth(b.terms, prefer) * fitOf(st, b.club, f) });
    for (const o of offers) if (o.player === f.player.id && o.lost === undefined) {
      // A clause the GM put in counts for him as money.
      const clause = o.clause === undefined ? 1 : 1 + clauseShare(st, f.player, o.clause, o.terms.years);
      list.push({ club: user, terms: o.terms, worth: worth(o.terms, prefer) * clause * fitOf(st, user, f), ...(o.clause === undefined ? {} : { clause: o.clause }) });
    }
    return list.sort((a, b) => b.worth - a.worth || b.terms.capHit - a.terms.capHit || (a.club < b.club ? -1 : a.club > b.club ? 1 : 0));
  };
  for (const { f } of deciders) {
    if (!pool().has(f.player.id)) continue;
    const list = rank(f).filter((x) => cannot(x.club, f, x.terms) === null);
    const best = list[0];
    if (best === undefined || best.worth < bar(f)) continue;
    st = signTo(st, best.club, f.player.id, best.terms, 'fa', best.club === user && !acting ? best.clause : best.clause ?? 'usual');
    holds.delete(best.club);
    bids = bids.filter((b) => b.player !== f.player.id);
    offers = offers.flatMap((o) => {
      if (o.player !== f.player.id || o.lost !== undefined) return [o];
      if (best.club === user) return [];
      return [{ ...o, lost: { to: best.club, terms: best.terms, reason: reasonOf(st, f, best, { club: user, terms: o.terms }) } }];
    });
    prune();
  }

  // 4. Where the offers still standing are.
  const left = pool();
  offers = offers.map((o) => {
    if (o.lost !== undefined) return o;
    const f = left.get(o.player);
    if (f === undefined) return o;
    const list = rank(f);
    const mine = list.find((x) => x.club === user && x.terms.years === o.terms.years && x.terms.capHit === o.terms.capHit);
    if (mine === undefined) return o;
    return { ...o, stand: standOf(mine.worth, list.filter((x) => x !== mine).map((x) => x.worth)) };
  });
  return { ...st, market: { ...st.market!, bids, offers, day: day + 1 } };
}

/** A man signed while settling: signed, and the GM's standing offers to him are over (removed when he chose the user's team, else lost with the reason). */
function signTaken(st: LeagueState, clubId: string, f: FreeAgent, terms: Terms, kind: Signing['kind']): LeagueState {
  const m = marketOf(st);
  const user = st.userClub;
  const offers = m.offers.flatMap((o) => {
    if (o.player !== f.player.id || o.lost !== undefined) return [o];
    if (clubId === user) return [];
    return [{ ...o, lost: { to: clubId, terms, reason: reasonOf(st, f, { club: clubId, terms }, { club: user, terms: o.terms }) } }];
  });
  return signTo({ ...st, market: { ...m, offers } }, clubId, f.player.id, terms, kind, 'usual');
}

/**
 * After day 10, in standings order (worst first): a team under the lower limit overpays the best men left; a team short of the dressed minimums fills from the pool at the
 * minimum for a year; every restricted man still on his team signs for one year at his restricted market price; a team over the limit buys out its worst value.
 */
export function settleFa(state: LeagueState, acting: boolean): LeagueState {
  let st = state;
  const m = marketOf(st);
  const upper = nextUpper(st);
  const lower = lowerOf(upper);
  const order = standings(st).map((r) => r.club).reverse();
  const acts = (id: string): boolean => id !== st.userClub || acting;
  const fresh = (): FreeAgent[] => [...(st.freeAgents ?? [])].sort((a, b) => b.player.overall - a.player.overall || (a.player.id < b.player.id ? -1 : 1));
  const hold = (id: string): Hold => holdIn(st, id, upper);
  const fits = (id: string, f: FreeAgent, terms: Terms): boolean => {
    if (f.barred === id) return false;
    const h = hold(id), g = groupOf(f.player.position), own = f.from === id;
    if (h.signed[g] + h.pend[g] >= roomOf(g)) return false;
    return cannotSign(st, id, f.player, terms, own, acts(id) ? reserveOf(h, upper, EMPTY(), g) : id === st.userClub ? h.pendHit : 0) === null;
  };

  // The floor.
  for (const id of order) {
    if (!acts(id)) continue;
    for (let guard = 0; guard < 40; guard++) {
      const h = hold(id);
      if (h.payroll + h.pendHit >= lower) break;
      const club = st.clubs.find((x) => x.id === id)!;
      const short = lower - h.payroll - h.pendHit;
      let signed = false;
      for (const f of fresh()) {
        const g = groupOf(f.player.position);
        if (f.player.overall < weakestOf(club, g)) continue;
        const ask = askToday(st, f);
        const terms = { years: 1, capHit: Math.min(snapDown(ask * (1 + M.floorOver)), Math.max(ask, snapUp(short))) };
        if (!fits(id, f, terms)) continue;
        st = signTaken(st, id, f, terms, 'fa');
        signed = true;
        break;
      }
      if (!signed) break;
    }
  }

  // The dressed minimum, at the league minimum for a year.
  for (const id of order) {
    for (const g of ['G', 'D', 'F'] as const) {
      for (let guard = 0; guard < 8; guard++) {
        const h = hold(id);
        if (h.signed[g] + h.pend[g] >= DRESSED[g]) break;
        const terms = { years: 1, capHit: minimumHit(upper) };
        const f = fresh().find((x) => groupOf(x.player.position) === g && fits(id, x, terms));
        if (f === undefined) break;
        st = signTaken(st, id, f, terms, 'fill');
      }
    }
  }

  // The restricted men still held sign for a year at market.
  for (const id of order) {
    for (const p of st.clubs.find((c) => c.id === id)!.players.filter((x) => x.expiring === true)) {
      st = signTo(st, id, p.id, { years: 1, capHit: marketHit(p, st, upper, true) }, 'qualify');
    }
  }

  // A computer team over the limit buys out its worst value for money.
  for (const id of order) {
    if (!acts(id)) continue;
    // The arrivals that fill the roster to the minimums are signed after this, at the rookie hit: their room is held back.
    const over = (): boolean => {
      const h = hold(id);
      return h.payroll + reserveOf(h, upper, EMPTY(), null) > upper;
    };
    for (let guard = 0; guard < 30 && over(); guard++) {
      const c = st.clubs.find((x) => x.id === id)!;
      const thisSummer = new Set(marketOf(st).signed.map((s) => s.id));
      const all = c.players.filter((p) => p.contract !== null);
      const old = all.filter((p) => !thisSummer.has(p.id));
      const dir = m.directions[id]!;
      const worst = (old.length > 0 ? old : all)
        .map((p) => ({ p, ratio: p.contract!.capHit / Math.max(1, teamPays(st, id, dir, p, upper, false)) }))
        .sort((a, b) => b.ratio - a.ratio || (a.p.id < b.p.id ? -1 : 1))[0];
      if (worst === undefined) break;
      st = releaseWithDeadMoney(st, id, worst.p.id);
    }
  }
  return st;
}

/**
 * One step of the summer's market. 'resign' → the GM's thinking men answer, then on days 1 to 4 each computer team whose day it is signs its men and the next day opens; on the
 * last day computer teams (and the user's staff when `auto` or `staff`) decide on the men still expiring, the window closes and free agency opens on day 1. 'fa' → the open day is played and the next one opens; after day 10 the leftovers are settled and the summer completes ('done').
 */
export function advanceMarket(st: LeagueState, opts?: { staff?: boolean }): LeagueState {
  return settlePromises(marketDay(st, opts));
}

function marketDay(st: LeagueState, opts?: { staff?: boolean }): LeagueState {
  const m = marketOf(st);
  if (m.step === 'done') return st;
  if (m.step === 'season') throw new Error('the re-signing window is not open: the draft is not over');
  const staff = opts?.staff === true;
  if (m.step === 'resign') {
    const thought = sleptOn(st, answerThinking(st));
    const day = Math.max(1, thought.market!.day);
    if (day < M.resign.days) {
      const played = playResignDay({ ...thought, market: { ...thought.market!, day } });
      return { ...played, market: { ...played.market!, day: day + 1 } };
    }
    const closed = closeResign({ ...thought, market: { ...thought.market!, day } }, staff);
    return { ...closed, market: { ...closed.market!, step: 'fa', day: 1, bids: [] } };
  }
  const signed = playFaDay(st, staff || m.auto);
  // Trades (leagues made with them): the day's attempts after its signings, counted as the day just played (the market's day counter has already moved on; the trade rules' day must not).
  const played = signed.trade === undefined ? signed : keepDay(tradeDay({ ...signed, market: { ...signed.market!, day: m.day } }, { staff }), signed.market!.day);
  if (m.day < FA.days) return played;
  const settled = settleFa(played, staff || m.auto);
  const finished = completeSummer({ ...settled, market: { ...settled.market!, bids: [] } });
  const done: LeagueState = { ...finished, market: { ...finished.market!, step: 'done', day: 0 } };
  // The summer's completion is one more day of trades, before the GM's start-of-season check.
  return done.trade === undefined ? done : tradeDay(done, { staff });
}

/**
 * The morning of a day of the season: the GM's man who slept on an offer answers, talks that went nowhere weeks ago start over, and now and then another team signs one of its own ahead of the
 * summer (a man it would keep then; `early.share` of them, on a day of the season that is his). Run twice on a day it does nothing more.
 */
export function extendDay(state: LeagueState): LeagueState {
  if (!early(state) || state.offseason !== null || state.phase === 'done') return state;
  const E = M.early;
  let st = answerThinking(state);
  const m = marketOf(st), stale = m.talks.filter((t) => t.thinking === undefined && st.day - Math.max(t.talked ?? 0, t.offered ?? 0) > E.forget && (t.mood !== undefined || t.last !== undefined || t.broke === true));
  // What he said he wants is not forgotten.
  if (stale.length > 0) st = { ...st, market: { ...m, talks: m.talks.flatMap((t) => (!stale.includes(t) ? [t] : t.said?.includes('wants') ? [{ player: t.player, refused: t.refused, said: ['wants' as const] }] : [])) } };
  let directed: LeagueState | null = null;
  for (const c of st.clubs) {
    if (c.id === st.userClub) continue;
    for (const p of c.players) {
      if (!mayExtend(st, p)) continue;
      const r = streamOf(st.seed, p.id, 'market:ahead:' + st.season);
      if (r() >= E.share || E.from + Math.floor(r() * E.over) !== st.day) continue;
      directed ??= { ...st, market: { ...marketOf(st), directions: directionsOf(st) } };
      const look: LeagueState = { ...st, market: { ...marketOf(st), directions: directed.market!.directions } };
      const terms = wantsToKeep(look, look.clubs.find((x) => x.id === c.id)!, p, nextUpper(st));
      if (terms !== null) st = signTo(st, c.id, p.id, terms, 'resign', 'usual');
    }
  }
  return st;
}

/** The state with the market's day counter put back to `day`. */
const keepDay = (st: LeagueState, day: number): LeagueState => ({ ...st, market: { ...st.market!, day } });

/** `advanceMarket` until the re-signing window has closed (a state outside it is returned as it is). */
export function skipResign(st: LeagueState, opts?: { staff?: boolean }): LeagueState {
  let s = st;
  for (let guard = 0; guard < 20 && s.market?.step === 'resign'; guard++) s = advanceMarket(s, opts);
  return s;
}

/** `advanceMarket` until the summer is done. */
export function marketSim(st: LeagueState, opts?: { staff?: boolean }): LeagueState {
  let s = st;
  for (let guard = 0; guard < 40 && marketOf(s).step !== 'done'; guard++) s = advanceMarket(s, opts);
  return s;
}

/**
 * The summer's market (only in a league made with `market`): contracts that end are marked, computer teams decide who to
 * re-sign, the rest go to the free-agent pool, and the cap is a rule. Nothing here draws from a stream of its own: the
 * asks and the teams' views come from value.ts (streams `market:...`).
 */
import { groupOf, minimumHit, askOf, teamPays } from './value';
import { flatContract, nextSeasonLabel } from './labels';
import { completeSummer, without } from './offseason';
import { standings } from './standings';
import { TUNING } from './tuning';
import type { ClubState, FreeAgent, LeaguePlayer, LeagueState, MarketState, OffseasonSummary, Signing, Terms } from './types';

const M = TUNING.market;
const GROUPS = ['F', 'D', 'G'] as const;

/** The upper limit `settleCaps` will set for next season. */
export function nextUpper(st: LeagueState): number {
  const L = TUNING.capLimits;
  return Math.round((st.capLimits.upper * (1 + L.raise)) / L.round) * L.round;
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
 * 'Under the minimum', 'Over the maximum'. `standing`: dollars of standing offers to count too.
 */
export function cannotSign(st: LeagueState, clubId: string, p: LeaguePlayer, terms: Terms, own: boolean, standing = 0): string | null {
  const c = st.clubs.find((x) => x.id === clubId);
  if (c === undefined) throw new Error(`no team ${clubId}`);
  const most = own ? M.maxYears.own : M.maxYears.other;
  if (!Number.isInteger(terms.years) || terms.years < 1 || terms.years > most) return `Years must be 1 to ${most}`;
  const upper = upperFor(st);
  if (terms.capHit < minimumHit(upper)) return 'Under the minimum';
  if (terms.capHit > Math.floor((M.maxShare * upper) / M.round) * M.round) return 'Over the maximum';
  const g = groupOf(p.position);
  const have = signedCount(c)[g] - (p.expiring !== true && c.players.some((q) => q.id === p.id) ? 1 : 0);
  if (have >= TUNING.rookies.minimum[g] + TUNING.prospects.arrive.over[g]) return 'No roster spot';
  if (capNext(st, clubId) + terms.capHit + standing > upper) return 'Over the cap';
  return null;
}

/**
 * Puts a man on a team on a new flat deal for next season (or this season when `st.market.step` is 'season'), records the signing, takes him
 * out of the pool or clears his `expiring` mark.
 */
export function signTo(st: LeagueState, clubId: string, playerId: string, terms: Terms, kind: Signing['kind']): LeagueState {
  const m = marketOf(st);
  const pool = st.freeAgents ?? [];
  const fa = pool.find((f) => f.player.id === playerId);
  const target = st.clubs.find((c) => c.id === clubId);
  if (target === undefined) throw new Error(`no team ${clubId}`);
  const own = fa === undefined ? target.players.find((p) => p.id === playerId) : undefined;
  const man = fa?.player ?? own;
  if (man === undefined) throw new Error(`${playerId} is not available to ${clubId}`);
  const { expiring: _x, ...plain } = man;
  const contract = flatContract(firstSeasonOf(st), terms.years, terms.capHit, man.age + terms.years < 27 ? 'RFA' : 'UFA');
  const signed: LeaguePlayer = { ...plain, contract };
  const clubs = st.clubs.map((c) => {
    if (c.id !== clubId) return c;
    return { ...c, players: fa !== undefined ? [...c.players, signed] : c.players.map((p) => (p.id === playerId ? signed : p)) };
  });
  const record: Signing = { id: man.id, name: man.name, position: man.position, from: fa !== undefined ? fa.from : clubId, to: clubId, years: terms.years, capHit: terms.capHit, day: m.day, kind };
  const out: LeagueState = { ...st, clubs, market: { ...m, signed: [...m.signed, record] } };
  if (fa !== undefined) out.freeAgents = pool.filter((f) => f.player.id !== playerId);
  if (kind === 'resign' && st.offseason !== null) {
    const o: OffseasonSummary = { ...st.offseason, resigned: [...st.offseason.resigned, { id: man.id, name: man.name, club: clubId, years: terms.years, capHit: terms.capHit }] };
    out.offseason = o;
  }
  return out;
}

/** The draft is over (or there is none): the re-signing window opens. */
export function openResign(st: LeagueState): LeagueState {
  const m = marketOf(st);
  return { ...st, market: { ...m, step: 'resign', day: 0 } };
}

/** His shown potential above his overall (the middle of the shown range, when he has one that is not locked). */
function hasUpside(p: LeaguePlayer, st: LeagueState): boolean {
  const s = st.shown[p.id];
  return s !== undefined && !s.locked && s.range !== null && (s.range[0] + s.range[1]) / 2 > p.overall;
}

const isRfa = (p: LeaguePlayer): boolean => p.contract?.expiry === 'RFA';

/** Room a team keeps for the legal roster: each spot short of the minimums among its signed men (counting `extra` more at `group`) at the rookie cap hit. */
function reserveFor(st: LeagueState, c: ClubState, upper: number, group: 'F' | 'D' | 'G'): number {
  const have = signedCount(c);
  have[group]++;
  const hit = Math.max(TUNING.rookies.contract.capHit, minimumHit(upper));
  return GROUPS.reduce((s, g) => s + Math.max(0, TUNING.rookies.minimum[g] - have[g]) * hit, 0);
}

/** A computer team's decision on one expiring man: his ask when the team re-signs him, else null. */
function wantsToKeep(st: LeagueState, c: ClubState, p: LeaguePlayer, upper: number): Terms | null {
  const dir = marketOf(st).directions[c.id];
  if (dir === undefined) throw new Error(`no direction for ${c.id}`);
  const rfa = isRfa(p);
  const ask = askOf(p, st, upper, rfa);
  if (ask.capHit > teamPays(st, c.id, dir, p, upper, rfa)) return null;
  const g = groupOf(p.position);
  if (cannotSign(st, c.id, p, ask, true, reserveFor(st, c, upper, g)) !== null) return null;
  const mine = c.players.filter((q) => groupOf(q.position) === g);
  const rank = mine
    .map((q) => ({ id: q.id, pays: teamPays(st, c.id, dir, q, upper, isRfa(q)) }))
    .sort((a, b) => b.pays - a.pays || (a.id < b.id ? -1 : 1))
    .slice(0, M.keep[g]);
  if (rank.some((r) => r.id === p.id) || (rfa && hasUpside(p, st))) return ask;
  return null;
}

/** The re-signing window closes: computer teams (and the user's staff when `auto` or `staff`) decide, the rest go to the pool. */
function closeResign(state: LeagueState, staff: boolean): LeagueState {
  let st = state;
  const m = marketOf(st);
  const upper = nextUpper(st);
  const order = standings(st).map((r) => r.club).reverse();
  const names = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, p.name] as const)));
  const pool: FreeAgent[] = [...(st.freeAgents ?? [])];
  const holes: string[] = [];
  for (const id of order) {
    const mine = st.clubs.find((c) => c.id === id)!.players.filter((p) => p.expiring === true).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
    const acts = id !== st.userClub || m.auto || staff;
    const gone = new Set<string>();
    for (const p of mine) {
      const terms = acts ? wantsToKeep(st, st.clubs.find((c) => c.id === id)!, p, upper) : null;
      if (terms !== null) st = signTo(st, id, p.id, terms, 'resign');
      else gone.add(p.id);
    }
    if (gone.size === 0) continue;
    const c = st.clubs.find((x) => x.id === id)!;
    const leaving = c.players.filter((p) => gone.has(p.id));
    const r = without(c, gone, (pid) => names.get(pid) ?? pid, 'left');
    if (id === st.userClub) holes.push(...r.holes);
    st = { ...st, clubs: st.clubs.map((x) => (x.id === id ? r.club : x)) };
    for (const p of leaving) {
      const { expiring: _x, ...plain } = p;
      pool.push({ player: plain, from: id, ask: askOf(plain, st, upper, false), day: 0 });
    }
  }
  const out: LeagueState = { ...st, freeAgents: pool };
  if (holes.length > 0 && out.offseason !== null) out.offseason = { ...out.offseason, holes: [...out.offseason.holes, ...holes] };
  return out;
}

/**
 * One step of the summer's market. In this task: 'resign' → computer teams (and the user's staff when `auto` or `staff`) decide on their expiring men,
 * the rest go to the pool, then the summer completes ('done'). Task 3 puts free agency between.
 */
export function advanceMarket(st: LeagueState, opts?: { staff?: boolean }): LeagueState {
  const m = marketOf(st);
  if (m.step === 'done') return st;
  if (m.step === 'season') throw new Error('the re-signing window is not open: the draft is not over');
  const closed = m.step === 'resign' ? closeResign(st, opts?.staff === true) : st;
  const finished = completeSummer(closed);
  return { ...finished, market: { ...finished.market!, step: 'done', day: 0 } };
}

/** `advanceMarket` until the summer is done. */
export function marketSim(st: LeagueState, opts?: { staff?: boolean }): LeagueState {
  let s = st;
  for (let guard = 0; guard < 40 && marketOf(s).step !== 'done'; guard++) s = advanceMarket(s, opts);
  return s;
}

/**
 * A trade (leagues made with `trades`): when the window is open, whether a deal is legal (`cannotTrade`, the first rule it breaks in plain words, or null), and carrying one out
 * (`makeTrade`, a new state). Players move with their contracts (a share of the cap hit may stay with the old team as dead money), prospects change team, picks change owner;
 * the old team loses the man from every line, unit, lock, goalie choice and scratch list. Clauses: a no-move or no-trade man agrees to a contender (or a bubble team when his own
 * is retooling or rebuilding); a modified clause names ten teams he will not go to, drawn once for the contract from the stream `trade:list:<last season>`.
 * Nothing else draws from a stream. States are replaced, never edited.
 */
import { calendarDate, seasonDay as tradeStamp } from './season-day';
import { prepareReserves } from './medical-roster';
import { settleRoles } from './role-promise';
import { settlePromises } from './people';
import { ordinal } from './careers';
import { streamOf } from './growth';
import { firstYear } from './labels';
import { capNext, firstSeasonOf, gmHeld, upperFor } from './market';
import { recap } from './market-gm';
import { without } from './offseason';
import { dayNumber } from './util';
import { followBook } from './stats';
import { pushNews } from './season';
import { TUNING } from './tuning';
import { groupOf } from './value';
import { assetValue, directionIn } from './trade-value';
import type { Asset, ClubState, Contract, Deal, LeaguePlayer, LeagueState, MovedAsset, OwnedPick, Prospect, TradeRecord } from './types';

const D = TUNING.trade.deal;
type Group = 'F' | 'D' | 'G';
const GROUPS: readonly Group[] = ['F', 'D', 'G'];
const LIMIT: Record<Group, number> = {
  F: TUNING.rookies.minimum.F + TUNING.prospects.arrive.over.F,
  D: TUNING.rookies.minimum.D + TUNING.prospects.arrive.over.D,
  G: TUNING.rookies.minimum.G + TUNING.prospects.arrive.over.G,
};
const DRESS: Record<Group, number> = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };

// ---------------------------------------------------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------------------------------------------------

/** The day index (calendar days from the season's first day) of the first Friday of March of the season's second year: the last day of the window. */
export function deadlineDay(st: LeagueState): number {
  const march = dayNumber(`${firstYear(st.season) + 1}-03-01`);
  const weekday = (((march + 4) % 7) + 7) % 7; // 0 is Sunday; day 0 of the day numbers (1970-01-01) was a Thursday
  return march + ((5 - weekday + 7) % 7) - dayNumber(st.start);
}

export { tradeStamp };

/** Where on the calendar the state is, for the record of a trade: the season, the summer's draft (from its opening until the re-signing window), the re-signing days, the free-agency days, the completion. */
export function tradeStep(st: LeagueState): NonNullable<TradeRecord['step']> {
  if (st.offseason === null) return 'season';
  const m = st.market?.step;
  return m === 'resign' ? 'resign' : m === 'fa' ? 'fa' : m === 'done' ? 'close' : 'draft';
}

const daysOf = new WeakMap<LeagueState['schedule'], { n: number; byDay: Map<number, LeagueState['schedule']> }>();
/** The games of one day of the schedule (the schedule is only added to after the regular season, when the window is shut). */
function gamesOn(st: LeagueState, day: number): LeagueState['schedule'] {
  let k = daysOf.get(st.schedule);
  if (k === undefined || k.n !== st.schedule.length) {
    const byDay = new Map<number, LeagueState['schedule']>();
    for (const g of st.schedule) { const l = byDay.get(g.day); if (l === undefined) byDay.set(g.day, [g]); else l.push(g); }
    k = { n: st.schedule.length, byDay };
    daysOf.set(st.schedule, k);
  }
  return k.byDay.get(day) ?? [];
}

/** Whether the man played in a game of today (`st.day`): his team's game of the day has a result with him in it (a result with no box score, trimmed, counts for his team's whole game). */
function playedToday(st: LeagueState, id: string, team: string): boolean {
  for (const g of gamesOn(st, st.day)) {
    if (g.home !== team && g.away !== team) continue;
    const r = st.results[g.id];
    if (r === undefined) continue;
    if (r.trimmed === true) return true;
    if (r.result.skaters.some((x) => x.id === id) || r.result.goalies.some((x) => x.id === id)) return true;
  }
  return false;
}

/** Whether the team still has a game of today (`st.day`) to play. */
const gameToPlay = (st: LeagueState, team: string): boolean => gamesOn(st, st.day).some((g) => (g.home === team || g.away === team) && st.results[g.id] === undefined);

/** Open from day 0 of the regular season to the end of deadline day, closed until the summer opens, open from then to the start of the next season. False without `trades`. */
export function tradeOpen(st: LeagueState): boolean {
  if (st.trade === undefined) return false;
  if (st.offseason !== null) return true;
  return st.phase === 'regular' && st.day <= deadlineDay(st);
}

// ---------------------------------------------------------------------------------------------------------------------
// Clauses
// ---------------------------------------------------------------------------------------------------------------------

const clubOf = (st: LeagueState, id: string): ClubState => {
  const c = st.clubs.find((x) => x.id === id);
  if (c === undefined) throw new Error('No such team');
  return c;
};

/** The clause that counts: the entry of the contract for `firstSeasonOf` (this season's in the season, and the season just finished at the summer's draft step, where the market has not moved on; the next season's from the re-signing window on), else the contract's own. */
export function clauseOf(st: LeagueState, p: LeaguePlayer): Contract['clause'] {
  const c = p.contract;
  if (c === null) return null;
  const y = c.years.find((x) => x.season === firstSeasonOf(st));
  return y !== undefined ? y.clause : c.clause;
}

/** The ten teams a man with a modified clause will not go to: none for any other man. The first ten of a seeded shuffle of all 32 teams (his own may be on it), stream `trade:list:<the contract's last season>`. */
export function noGo(st: LeagueState, p: LeaguePlayer): string[] {
  const c = p.contract;
  const clause = clauseOf(st, p);
  if (c === null || (clause !== 'M-NTC' && clause !== 'M-NMC')) return [];
  const left = st.clubs.map((x) => x.id).sort();
  const r = streamOf(st.seed, p.id, 'trade:list:' + c.through);
  // The first ten of one shuffle of every team: the same wherever he plays (it may name his own team).
  const order: string[] = [];
  while (left.length > 0) order.push(left.splice(Math.floor(r() * left.length), 1)[0]!);
  return order.slice(0, D.noGo).sort();
}

/** Whether he accepts a move to `to`: no clause, yes; no-move or no-trade, a contender, or a bubble team when his own is retooling or rebuilding; modified, a team not on his list. */
export function waives(st: LeagueState, p: LeaguePlayer, to: string): boolean {
  const clause = clauseOf(st, p);
  if (clause === null) return true;
  // Asked by his own GM this season: what he said.
  const said = st.trade?.asked?.find((a) => a.id === p.id && a.to === to && a.season === st.season);
  if (said !== undefined) return said.yes;
  if (clause === 'M-NTC' || clause === 'M-NMC') return !noGo(st, p).includes(to);
  const d = directionIn(st, to);
  if (d === 'contending') return true;
  const own = st.clubs.find((x) => x.players.some((q) => q.id === p.id));
  if (d !== 'bubble' || own === undefined) return false;
  const was = directionIn(st, own.id);
  return was === 'retooling' || was === 'rebuilding';
}

// ---------------------------------------------------------------------------------------------------------------------
// What a deal moves
// ---------------------------------------------------------------------------------------------------------------------

/** A share a team may keep: a whole percent of his cap hit, up to `deal.keepMost`. */
export const shareOk = (keep: number): boolean => keep >= 0 && keep <= D.keepMost && Math.abs(keep * 100 - Math.round(keep * 100)) < 1e-9;

type Move =
  | { kind: 'player'; p: LeaguePlayer; sender: string; receiver: string; keep: number }
  | { kind: 'prospect'; pr: Prospect; sender: string; receiver: string; keep: 0 }
  | { kind: 'pick'; pick: OwnedPick; sender: string; receiver: string; keep: 0 };

const keyOf = (a: Asset): string => (a.kind === 'pick' ? `pick:${a.year}/${a.round}/${a.original}` : `${a.kind}:${a.id}`);

/** Whether the pick of an open draft has been used (or is behind the clock). */
function pickUsed(st: LeagueState, a: { year: number; round: number; original: string }): boolean {
  const d = st.draft;
  if (d === undefined || d === null || d.year !== a.year) return false;
  const i = d.picks.findIndex((x) => x.round === a.round && (x.from ?? x.club) === a.original);
  return i >= 0 && (d.picks[i]!.prospect !== null || i < d.at);
}

/** Every asset of the deal as a move, or null when a side does not own what it gives (or an asset is named twice, or is not a thing that can move). */
function gather(st: LeagueState, deal: Deal, a: ClubState, b: ClubState): Move[] | null {
  const moves: Move[] = [];
  const seen = new Set<string>();
  for (const [assets, sender, receiver] of [[deal.gives, a, b], [deal.gets, b, a]] as const) {
    for (const x of assets) {
      const key = keyOf(x);
      if (seen.has(key)) return null;
      seen.add(key);
      if (x.kind === 'player') {
        const keep = x.keep ?? 0;
        if (!shareOk(keep)) return null;
        const p = sender.players.find((q) => q.id === x.id);
        if (p === undefined || p.contract === null) return null;
        moves.push({ kind: 'player', p, sender: sender.id, receiver: receiver.id, keep });
      } else if (x.kind === 'prospect') {
        if ((x as { keep?: unknown }).keep !== undefined) return null;
        const pr = st.prospects?.find((q) => q.id === x.id);
        if (pr === undefined || pr.club !== sender.id) return null;
        moves.push({ kind: 'prospect', pr, sender: sender.id, receiver: receiver.id, keep: 0 });
      } else if (x.kind === 'pick') {
        if ((x as { keep?: unknown }).keep !== undefined) return null;
        const pick = st.trade?.picks.find((q) => q.year === x.year && q.round === x.round && q.original === x.original);
        if (pick === undefined || pick.owner !== sender.id || pickUsed(st, pick)) return null;
        moves.push({ kind: 'pick', pick, sender: sender.id, receiver: receiver.id, keep: 0 });
      } else return null;
    }
  }
  return moves;
}

/** The mover's contract with the kept share taken off this season's cap hit and every later one (rounded to the dollar), and the dead money the old team carries for it. */
function kept(st: LeagueState, p: LeaguePlayer, keep: number): { player: LeaguePlayer; dead: { id: string; name: string; hit: number; through: string; kept: true } | null } {
  const c = p.contract!;
  if (keep === 0) return { player: p, dead: null };
  const first = firstSeasonOf(st);
  const cut = (hit: number): number => Math.round(hit * (1 - keep));
  const contract: Contract = { ...c, capHit: cut(c.capHit), years: c.years.map((y) => (y.season >= first && (c.ext === undefined || y.season < c.ext) ? { ...y, capHit: cut(y.capHit) } : y)), kept: keep };
  // One figure (this season's share) is the dead money for every season to `through`: real cap hits are flat, so a contract's later seasons carry the same hit.
  return { player: { ...p, contract }, dead: { id: p.id, name: p.name, hit: c.capHit - contract.capHit, through: c.ext === undefined ? c.through : c.years.filter((y) => y.season < c.ext!).at(-1)?.season ?? c.through, kept: true } };
}

/** The two clubs after the moves (rosters, kept dead money, lines of the old team), and the holes it left in the GM's own lines. Pure. */
function swapClubs(st: LeagueState, moves: Move[], a: ClubState, b: ClubState): { clubs: ClubState[]; holes: string[] } {
  const names = new Map(moves.flatMap((m) => (m.kind === 'player' ? [[m.p.id, m.p.name] as const] : [])));
  let holes: string[] = [];
  const clubs = st.clubs.map((c) => {
    if (c.id !== a.id && c.id !== b.id) return c;
    const out = moves.filter((m) => m.kind === 'player' && m.sender === c.id);
    const into = moves.filter((m) => m.kind === 'player' && m.receiver === c.id);
    if (out.length === 0 && into.length === 0) return c;
    const r = out.length === 0 ? { club: c, holes: [] as string[] } : without(c, new Set(out.map((m) => (m as Extract<Move, { kind: 'player' }>).p.id)), (id) => names.get(id) ?? id, 'traded');
    if (c.id === st.userClub) holes = r.holes;
    const dead: NonNullable<ClubState['deadMoney']> = [];
    for (const m of out) { const k = kept(st, (m as Extract<Move, { kind: 'player' }>).p, m.keep); if (k.dead !== null) dead.push(k.dead); }
    const arrive = into.map((m) => kept(st, (m as Extract<Move, { kind: 'player' }>).p, m.keep).player);
    const next: ClubState = { ...r.club, players: [...r.club.players, ...arrive] };
    if (dead.length > 0) next.deadMoney = [...(c.deadMoney ?? []), ...dead];
    return next;
  });
  return { clubs, holes };
}

// ---------------------------------------------------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------------------------------------------------

const countOf = (c: ClubState): Record<Group, number> => {
  const n = { F: 0, D: 0, G: 0 };
  for (const p of c.players) if (p.expiring !== true) n[groupOf(p.position)]++;
  return n;
};

/** The cap as `cannotSign` counts it (this season's in the season, the next one's in the summer), with what the GM's team holds back in the two windows. */
const capOf = (st: LeagueState, id: string): number => capNext(st, id) + (id === st.userClub && st.market !== undefined ? gmHeld(st) : 0);

/** Why this deal is not allowed, in plain words (the first rule it breaks), or null. */
export function cannotTrade(st: LeagueState, deal: Deal): string | null {
  if (!tradeOpen(st)) return 'Window closed';
  if (deal.from === deal.to) return 'Same team';
  if (deal.gives.length === 0 && deal.gets.length === 0) return 'Nothing to trade';
  if (deal.gives.length > D.pieces || deal.gets.length > D.pieces) return 'Too many pieces';
  const a = st.clubs.find((c) => c.id === deal.from), b = st.clubs.find((c) => c.id === deal.to);
  if (a === undefined || b === undefined) return 'Not his';
  const moves = gather(st, deal, a, b);
  if (moves === null) return 'Not his';
  const summer = st.offseason !== null;
  if (summer && moves.some((m) => m.kind === 'player' && m.p.expiring === true)) return 'His contract is ending';
  // A man who played today is not sent to a team whose game of the day is still to come (he would play twice in a day); the day open after the GM's game is the case.
  if (!summer && moves.some((m) => m.kind === 'player' && playedToday(st, m.p.id, m.sender) && gameToPlay(st, m.receiver))) return 'He played tonight';
  const got = st.trade!.got;
  for (const m of moves) {
    const id = m.kind === 'player' ? m.p.id : m.kind === 'prospect' ? m.pr.id : null;
    const was = id === null ? undefined : got[id];
    if (was !== undefined && was.season === st.season && was.from === m.receiver) return 'Cannot go straight back';
  }
  const first = firstSeasonOf(st);
  for (const c of [a, b]) {
    const asked = moves.filter((m) => m.sender === c.id && m.keep > 0);
    if (asked.length === 0) continue;
    const carried = (c.deadMoney ?? []).filter((d) => d.kept === true && d.through >= first).length;
    if (carried + asked.length > D.kept || asked.some((m) => m.kind === 'player' && m.p.contract!.kept !== undefined)) return 'Kept too often';
  }
  for (const m of moves) if (m.kind === 'player' && !waives(st, m.p, m.receiver)) return 'He will not waive';
  const { clubs } = swapClubs(st, moves, a, b);
  const after = { ...st, clubs };
  const post = [clubs.find((c) => c.id === a.id)!, clubs.find((c) => c.id === b.id)!];
  const counts = post.map(countOf);
  // A team over a limit may make a deal that does not raise its count in that group; one at or under may not go over.
  const was = [a, b].map(countOf);
  if (counts.some((n, i) => GROUPS.some((g) => n[g] > LIMIT[g] && n[g] > was[i]![g]))) return 'No roster room';
  // In the season, and in the summer once it is complete (nothing fills a team after it), no group under the men needed to dress.
  if ((!summer || st.market?.step === 'done') && counts.some((n) => GROUPS.some((g) => n[g] < DRESS[g]))) return 'Too few to dress';
  // A team whose cap does not rise is never refused for it (one over the limit may shed).
  const upper = upperFor(st);
  for (const c of post) if (capOf(after, c.id) > upper && capOf(after, c.id) > capOf(st, c.id)) return 'Over the cap';
  return null;
}

/**
 * The rules of a deal read on a state (the scorecard's check after every day), the way `cannotTrade` reads them: a team's cap as it counts it (this season's in the season, next season's in
 * the summer) over the limit for the day's season, and a count of men in a group over `cannotSign`'s limit, are breaches only when they rose since `before` (the state a step earlier; without it
 * every team is read: a team already over a limit may stay there, nothing else may put it there); fewer than the dressing numbers in the season and the playoffs, and more than `deal.kept`
 * kept contracts, are breaches whenever they are. Plain words, one for each team and rule broken; empty when none.
 */
export function breaches(st: LeagueState, before?: LeagueState): string[] {
  const out: string[] = [];
  const upper = upperFor(st), first = firstSeasonOf(st);
  for (const c of st.clubs) {
    const n = countOf(c), old = before?.clubs.find((x) => x.id === c.id);
    const was = old === undefined ? null : countOf(old);
    if (capOf(st, c.id) > upper && (old === undefined || capOf(st, c.id) > capOf(before!, c.id))) out.push(`${c.id}: over the cap`);
    for (const g of GROUPS) {
      if (n[g] > LIMIT[g] && (was === null || n[g] > was[g])) out.push(`${c.id}: more than ${LIMIT[g]} ${g}`);
      if (st.offseason === null && n[g] < DRESS[g]) out.push(`${c.id}: fewer than ${DRESS[g]} ${g}`);
    }
    if ((c.deadMoney ?? []).filter((d) => d.kept === true && d.through >= first).length > D.kept) out.push(`${c.id}: more than ${D.kept} kept contracts`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Carrying it out
// ---------------------------------------------------------------------------------------------------------------------

/** An asset in words: a man's name, a pick as "2028 3rd (TOR)" (the team whose finish places it). Throws `Gone`. */
export function assetText(st: LeagueState, a: Asset): string {
  if (a.kind === 'pick') return `${a.year} ${ordinal(a.round)} (${a.original})`;
  if (a.kind === 'prospect') {
    const pr = st.prospects?.find((q) => q.id === a.id);
    if (pr === undefined) throw new Error('Gone');
    return pr.name;
  }
  for (const c of st.clubs) { const p = c.players.find((q) => q.id === a.id); if (p !== undefined) return p.name; }
  throw new Error('Gone');
}

/** The pick on the clock while the draft is on (`pick`, its overall number); nothing before it starts or once it is over. */
function onFloor(st: LeagueState): { pick?: number } {
  const d = st.draft;
  if (st.offseason === null || d === undefined || d === null || d.done || (d.at === 0 && d.interviewsClosed !== true)) return {};
  const pk = d.picks[d.at];
  return pk === undefined ? {} : { pick: pk.overall };
}

/** How big a deal was: the larger side, each the sum of what the team receiving it makes of each piece (never below 0 a piece), in whole points. Worked out on the state before the trade. */
function sizeOf(st: LeagueState, deal: Deal): number {
  const side = (to: string, assets: Asset[]): number => assets.reduce((n, a) => n + Math.max(0, assetValue(st, to, a)), 0);
  return Math.round(Math.max(side(deal.to, deal.gives), side(deal.from, deal.gets)));
}

export const moved = (st: LeagueState, assets: Asset[]): MovedAsset[] =>
  assets.map((a) => {
    const m: MovedAsset = { kind: a.kind, text: assetText(st, a) };
    if (a.kind !== 'pick') m.id = a.id;
    if (a.kind === 'player' && a.keep !== undefined && a.keep > 0) m.keep = a.keep;
    return m;
  });

/** "Conor Garland (25% kept), 2028 3rd", or "future considerations" for an empty side. */
export const listOf = (assets: MovedAsset[]): string =>
  assets.length === 0 ? 'future considerations' : assets.map((m) => (m.kind === 'pick' ? m.text.replace(/ \([^)]*\)$/, '') : m.keep !== undefined ? `${m.text} (${Math.round(m.keep * 100)}% kept)` : m.text)).join(', ');

/**
 * Carries the deal out and returns the new state (the old one is untouched). Throws the `cannotTrade` text when the deal is not legal. Players move with their contracts, the old team's
 * share of a kept salary stays on its cap as dead money to the contract's last season, both teams' caps are made again, the old team's lines lose him (the GM's own keep a hole, told in the
 * news or, in the summer, with the summer's holes), prospects change team, picks change owner (and a pick of the open draft its place on the clock). A man's row in this season's
 * stats follows him (the old team goes on his `teams`); in the summer the finished season's rows stay as they were.
 */
export function makeTrade(st: LeagueState, deal: Deal): LeagueState {
  const why = cannotTrade(st, deal);
  if (why !== null) throw new Error(why);
  const trade = st.trade!;
  const a = clubOf(st, deal.from), b = clubOf(st, deal.to);
  const moves = gather(st, deal, a, b)!;
  const record: TradeRecord = {
    id: trade.next, day: st.day, date: calendarDate(st), season: st.season, from: deal.from, to: deal.to,
    gives: moved(st, deal.gives), gets: moved(st, deal.gets), stamp: tradeStamp(st), step: tradeStep(st), size: sizeOf(st, deal), ...onFloor(st),
  };

  const swapped = swapClubs(st, moves, a, b);
  let out: LeagueState = recap(recap({ ...st, clubs: swapped.clubs }, a.id), b.id);

  const men = moves.filter((m): m is Extract<Move, { kind: 'player' }> => m.kind === 'player');
  const prospects = moves.filter((m): m is Extract<Move, { kind: 'prospect' }> => m.kind === 'prospect');
  const picks = moves.filter((m): m is Extract<Move, { kind: 'pick' }> => m.kind === 'pick');

  if (prospects.length > 0) {
    const to = new Map(prospects.map((m) => [m.pr.id, m.receiver] as const));
    out = { ...out, prospects: st.prospects!.map((q) => (to.has(q.id) ? { ...q, club: to.get(q.id)! } : q)) };
  }

  let ownedPicks = trade.picks;
  if (picks.length > 0) {
    const owner = new Map(picks.map((m) => [keyOf({ kind: 'pick', year: m.pick.year, round: m.pick.round, original: m.pick.original }), m.receiver] as const));
    ownedPicks = trade.picks.map((x) => {
      const o = owner.get(keyOf({ kind: 'pick', year: x.year, round: x.round, original: x.original }));
      return o === undefined ? x : { ...x, owner: o };
    });
    const d = st.draft;
    if (d !== undefined && d !== null) {
      const list = d.picks.slice();
      for (const m of picks) {
        if (m.pick.year !== d.year) continue;
        const i = list.findIndex((x) => x.round === m.pick.round && (x.from ?? x.club) === m.pick.original);
        if (i < 0 || list[i]!.prospect !== null) continue;
        const { from: _from, ...rest } = list[i]!;
        list[i] = m.receiver === m.pick.original ? { ...rest, club: m.receiver } : { ...rest, club: m.receiver, from: m.pick.original };
      }
      out = { ...out, draft: { ...d, picks: list } };
    }
  }

  // Stats rows of the season in progress follow the man; the finished season's stay with the team he played for.
  if (st.offseason === null && men.length > 0) {
    let regular = st.stats.regular, playoffs = st.stats.playoffs;
    for (const m of men) { regular = followBook(regular, m.p.id, m.receiver); playoffs = followBook(playoffs, m.p.id, m.receiver); }
    out = { ...out, stats: { regular, playoffs } };
    // A trade can leave a team short before its next game. Lines must
    // show the same replacement the coach will have available then.
    if (out.health) {
      out = { ...out, health: { ...out.health, reserves: { ...out.health.reserves } } };
      for (const team of out.clubs) if (team.id === deal.from || team.id === deal.to) prepareReserves(out, team);
    }
  }

  // The news: one item for each team, and the GM's holes (in the summer with the summer's holes).
  const news = { ...out, news: st.news.slice() };
  const nameA = a.name, nameB = b.name;
  const text = `${nameA} trade ${listOf(record.gives)} to ${nameB} for ${listOf(record.gets)}`;
  // One item: the GM's team when he is in the deal, else the team that gives.
  pushNews(news, st.day, { kind: 'trade', text, club: deal.to === st.userClub ? deal.to : deal.from, stamp: record.stamp, step: record.step });
  if (swapped.holes.length > 0) {
    if (st.offseason !== null) out = { ...out, offseason: { ...st.offseason, holes: [...st.offseason.holes, ...swapped.holes] } };
    else pushNews(news, st.day, { kind: 'lineup', text: `Lines: ${swapped.holes.join('; ')}`, club: st.userClub });
  }

  const got: typeof trade.got = {};
  for (const [id, g] of Object.entries(trade.got)) if (g.season === st.season) got[id] = g;
  for (const m of moves) {
    if (m.kind === 'player') got[m.p.id] = { from: m.sender, day: tradeStamp(st), season: st.season };
    else if (m.kind === 'prospect') got[m.pr.id] = { from: m.sender, day: tradeStamp(st), season: st.season };
  }
  const gone = new Set(moves.flatMap((m) => (m.kind === 'player' ? [m.p.id] : m.kind === 'prospect' ? [m.pr.id] : [])));
  // A man told he would not be traded, or that he would, hears how that went the day it happens.
  return settlePromises({
    ...(out.talk?.roles?.some(r => !r.outcome && gone.has(r.id)) ? settleRoles(out) : out),
    news: news.news,
    trade: { ...trade, picks: ownedPicks, got, done: [...trade.done, record].slice(-D.record), block: trade.block.filter((id) => !gone.has(id)), next: trade.next + 1 },
  });
}

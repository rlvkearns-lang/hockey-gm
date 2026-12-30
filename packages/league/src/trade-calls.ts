/**
 * The other teams' GMs pick up the phone (leagues made with `trades`): about one of the GM's men, or to sell him one of theirs. The computer teams' own trades (trade-day.ts) are not touched: the
 * calls have their own stream (`trade:calls:<season>:<day>`). A call may open low; the same team may come back about the same man with a better one. What was asked is kept in `trade.calls`.
 */
import { streamOf } from './growth';
import { cannotTrade, deadlineDay, tradeOpen, tradeStamp, tradeStep } from './trade';
import { blockOf, dealKey, heldFor, offerFor, untouchable } from './trade-ai';
import { canCover, directionIn, fills } from './trade-value';
import { TUNING } from './tuning';
import type { ClubState, Deal, LeaguePlayer, LeagueState } from './types';

const C = TUNING.trade.calls;
export type Call = { deal: Deal; team: string; id: string; fair: boolean };

/** The mean calls of the day. */
export function callsMean(st: LeagueState): number {
  if (!tradeOpen(st)) return 0;
  const mine = st.clubs.find((c) => c.id === st.userClub)!;
  const block = Math.min(C.blockMen, st.trade!.block.filter((id) => mine.players.some((p) => p.id === id)).length) * C.block;
  const step = tradeStep(st);
  if (step !== 'season') return (step === 'draft' ? C.draft : C.summer) + block;
  const dl = deadlineDay(st), first = dl - C.lastDays;
  if (st.day >= dl) return C.deadline + block;
  return (st.day <= first ? C.early : C.early + ((C.late - C.early) * (st.day - first)) / C.lastDays) + block;
}

/** The stream of the day's calls. */
export const callStream = (st: LeagueState): (() => number) => streamOf(st.seed, 'trade', `trade:calls:${st.season}:${tradeStamp(st)}:${tradeStep(st)}`);

function draw<X>(r: () => number, list: { x: X; w: number }[]): X | undefined {
  let u = r() * list.reduce((s, e) => s + e.w, 0);
  for (const e of list) { u -= e.w; if (u < 0) return e.x; }
  return list[list.length - 1]?.x;
}

const movable = (st: LeagueState, p: LeaguePlayer): boolean =>
  p.contract !== null && !(st.offseason !== null && p.expiring === true) && canCover(st, p.id) && !heldFor(st, p.id);

/** Whether this team may ask about this man today: `open`, `better` (its low offer went nowhere: it may come up), or null. */
function mayAsk(st: LeagueState, team: string, id: string): 'open' | 'better' | null {
  const now = tradeStamp(st);
  const last = st.trade!.calls?.filter((c) => c.team === team && c.id === id && c.season === st.season).pop();
  if (last === undefined || now - last.stamp >= C.again) return 'open';
  if (st.trade!.offers.some((o) => o.from === team)) return null;
  return !last.fair && now - last.stamp >= C.better ? 'better' : null;
}

/** One call: who, about whom and with what; null when nobody has anything to say. */
export function callPlan(st: LeagueState, r: () => number): Call | null {
  const gm = st.clubs.find((c) => c.id === st.userClub)!;
  const others = st.clubs.filter((c) => c.id !== gm.id);
  const onTable = new Set(st.trade!.offers.map((o) => dealKey(o.deal)));
  const good = (deal: Deal | undefined): deal is Deal => deal !== undefined && !onTable.has(dealKey(deal)) && cannotTrade(st, deal) === null;
  const block = new Set(st.trade!.block);
  const best = untouchable(st, gm.id);
  for (let i = 0; i < C.tries; i++) {
    if (r() < C.sell) {
      // One of theirs for something of his: a man they would move who fills a need of his team.
      const T = others[Math.floor(r() * others.length)]!;
      const men = blockOf(st, T.id).map((b) => T.players.find((p) => p.id === b.id)!).filter((p) => fills(st, gm.id, p) && mayAsk(st, T.id, p.id) === 'open');
      const man = men[Math.floor(r() * men.length)];
      if (man === undefined) continue;
      const made = offerFor(st, T.id, gm.id, man.id);
      if (good(made?.deal)) return { deal: made!.deal, team: T.id, id: man.id, fair: true };
      continue;
    }
    const T = draw(r, others.map((x) => ({ x, w: weightOf(st, x) })))!;
    const men = gm.players.filter((p) => movable(st, p) && (block.has(p.id) || fills(st, T.id, p)))
      .map((p) => ({ x: { p, how: mayAsk(st, T.id, p.id) }, w: block.has(p.id) ? C.blockWeight : best.has(p.id) ? C.starWeight : 1 })).filter((e) => e.x.how !== null);
    const pick = draw(r, men);
    if (pick === undefined) continue;
    const fair = r() < C.fair || pick.how === 'better';
    const made = (fair ? offerFor(st, gm.id, T.id, pick.p.id) : null) ?? (pick.how === 'better' ? null : offerFor(st, gm.id, T.id, pick.p.id, false));
    if (!good(made?.deal)) continue;
    return { deal: made!.deal, team: T.id, id: pick.p.id, fair };
  }
  return null;
}

/** A team in the race buys more than one that is not; near the deadline more so. */
function weightOf(st: LeagueState, c: ClubState): number {
  const d = directionIn(st, c.id);
  const near = st.offseason === null && deadlineDay(st) - st.day <= C.lastDays;
  return d === 'contending' ? (near ? 3 : 1.5) : d === 'bubble' ? (near ? 2 : 1.25) : 1;
}

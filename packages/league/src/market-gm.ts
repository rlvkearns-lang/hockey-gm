/**
 * The GM's own commands in the market (only in a league made with `market`): re-signing his expiring men, qualifying restricted men, buy-outs, bids on free agents,
 * Auto contracts, signing a free agent at once, the check that his team may start the season, and turning the switch on. Each returns a new state, or throws `Error` with
 * a short plain-words message and changes nothing.
 */
import { releaseWithDeadMoney, buyOutOf, cannotSign, signTo, askToday, upperFor, firstSeasonOf, capNext, gmStanding } from './market';
import { groupOf, maxHitOf, askOf, preferredYears, worth } from './value';
import { TUNING } from './tuning';
import type { ClubState, GmOffer, LeaguePlayer, LeagueState, MarketState, ResignTalk, Terms } from './types';

const M = TUNING.market;

const marketOf = (st: LeagueState): MarketState => {
  if (st.market === undefined) throw new Error('The market is off');
  return st.market;
};
const userOf = (st: LeagueState): ClubState => {
  const c = st.clubs.find((x) => x.id === st.userClub);
  if (c === undefined) throw new Error(`no team ${st.userClub}`);
  return c;
};
const isRfa = (p: LeaguePlayer): boolean => p.contract?.expiry === 'RFA';
const withMarket = (st: LeagueState, patch: Partial<MarketState>): LeagueState => ({ ...st, market: { ...marketOf(st), ...patch } });

/** The team's stored cap made again from its players and dead money for the season a deal signed now starts in. */
export function recap(st: LeagueState, clubId: string): LeagueState {
  // In the two windows every stored cap is still last season's: views read `capNext` there, and `settleCaps` sets them at the end.
  if (st.market !== undefined && (st.market.step === 'resign' || st.market.step === 'fa')) return st;
  const upper = upperFor(st);
  const first = firstSeasonOf(st);
  return {
    ...st,
    clubs: st.clubs.map((c) => {
      if (c.id !== clubId) return c;
      const hit = c.players.reduce((a, p) => a + (p.expiring === true ? 0 : p.contract?.capHit ?? 0), 0);
      const dead = (c.deadMoney ?? []).filter((d) => d.through >= first).reduce((a, d) => a + d.hit, 0);
      return { ...c, cap: { hit, dead, space: upper - hit - dead } };
    }),
  };
}

/** An offer to one of the GM's expiring men. He signs, or the talk records his counter. */
export function offerResign(st: LeagueState, playerId: string, terms: Terms): LeagueState {
  const m = marketOf(st);
  if (m.step !== 'resign' && m.step !== 'fa') throw new Error('Not in the summer');
  const club = userOf(st);
  const p = club.players.find((x) => x.id === playerId);
  if (p === undefined) throw new Error('Not your player');
  if (p.expiring !== true) throw new Error('Not expiring');
  const talks = m.talks;
  const talk = talks.find((t) => t.player === playerId);
  if (m.step === 'resign' && (talk?.refused ?? 0) >= 3) throw new Error('He will not talk until free agency');
  const bad = cannotSign(st, club.id, p, terms, true, gmStanding(st, groupOf(p.position), p.id, true));
  if (bad !== null) throw new Error(bad);

  const rfa = isRfa(p);
  const upper = upperFor(st);
  const ask = askOf(p, st, upper, rfa);
  const prefer = preferredYears(p, st);
  if (worth(terms, prefer) >= (rfa ? M.reservation.rfa : M.reservation.ufa) * ask.capHit - 1e-6) {
    const signed = signTo(st, club.id, playerId, terms, 'resign');
    return withMarket(signed, { talks: talks.filter((t) => t.player !== playerId), unqualified: m.unqualified.filter((id) => id !== playerId) });
  }
  const gap = Math.abs(terms.years - prefer);
  let counter: Terms = ask;
  let short: ResignTalk['short'] = 'money';
  if (gap === 0) counter = ask;
  else if (gap === 1) {
    // The offered years stay; the cap hit is raised until its worth is his ask's.
    const f = 1 - M.yearCost * gap;
    const raised = Math.ceil((ask.capHit / f) / M.round - 1e-9) * M.round;
    // Past the league's maximum he asks for his own years instead, so he never refuses his own counter.
    if (raised <= maxHitOf(upper)) counter = { years: terms.years, capHit: raised };
  } else short = prefer > terms.years ? 'longer' : 'shorter';
  const next: ResignTalk = { player: playerId, refused: (talk?.refused ?? 0) + 1, counter, short };
  return withMarket(st, { talks: talk === undefined ? [...talks, next] : talks.map((t) => (t.player === playerId ? next : t)) });
}

/** Keeps or gives up the rights to one of the GM's expiring restricted men (the re-signing window only). */
export function setQualify(st: LeagueState, playerId: string, on: boolean): LeagueState {
  const m = marketOf(st);
  if (m.step !== 'resign') throw new Error('Not in the re-signing window');
  const p = userOf(st).players.find((x) => x.id === playerId);
  if (p === undefined) throw new Error('Not your player');
  if (p.expiring !== true) throw new Error('Not expiring');
  if (!isRfa(p)) throw new Error('Not a restricted player');
  const rest = m.unqualified.filter((id) => id !== playerId);
  return withMarket(st, { unqualified: on ? rest : [...rest, playerId] });
}

function buyOutMan(st: LeagueState, playerId: string): LeaguePlayer {
  const p = userOf(st).players.find((x) => x.id === playerId);
  if (p === undefined) throw new Error('Not your player');
  if (p.expiring === true || p.contract === null) throw new Error('He has no contract to buy out');
  return p;
}

/** What a buy-out would cost: the dead money a season and through which season. */
export function buyOutCost(st: LeagueState, playerId: string): { hit: number; through: string; seasons: number } {
  const m = marketOf(st);
  if (m.step !== 'resign' && m.step !== 'fa' && m.step !== 'done') throw new Error('Not in the summer');
  return buyOutOf(st, buyOutMan(st, playerId));
}

/** Buys out one of the GM's contracts: he goes to the pool barred from this team, the team carries dead money. */
export function buyOut(st: LeagueState, playerId: string): LeagueState {
  const m = marketOf(st);
  if (m.step !== 'resign' && m.step !== 'fa' && m.step !== 'done') throw new Error('Not in the summer');
  const man = buyOutMan(st, playerId);
  const out = releaseWithDeadMoney(st, st.userClub, playerId);
  if (m.step === 'done') {
    // Nothing fills a short spot after the summer: he may go only if the team keeps its minimum or the pool holds men it could sign for his place.
    const g = groupOf(man.position);
    const need = TUNING.dress[g === 'F' ? 'forwards' : g === 'D' ? 'defence' : 'goalies'];
    const lack = need - userOf(out).players.filter((p) => groupOf(p.position) === g).length;
    if (lack > 0) {
      const takers = (out.freeAgents ?? []).filter((f) => f.barred !== st.userClub && groupOf(f.player.position) === g
        && cannotSign(out, st.userClub, f.player, { years: 1, capHit: askToday(out, f) }, f.from === st.userClub, 0) === null);
      if (takers.length < lack) throw new Error('No one to take his place');
    }
  }
  const day = m.step === 'fa' ? m.day : m.step === 'resign' ? 0 : 11;
  const pool = (out.freeAgents ?? []).map((f) => (f.player.id === playerId ? { ...f, day } : f));
  return recap({ ...out, freeAgents: pool }, st.userClub);
}

/** Places or replaces the GM's offer to a free agent (free agency only). */
export function bid(st: LeagueState, playerId: string, terms: Terms): LeagueState {
  const m = marketOf(st);
  if (m.step !== 'fa') throw new Error('Free agency is not open');
  const f = (st.freeAgents ?? []).find((x) => x.player.id === playerId);
  if (f === undefined) throw new Error('Not a free agent');
  if (f.barred === st.userClub) throw new Error('He cannot sign with the team that bought him out');
  const bad = cannotSign(st, st.userClub, f.player, terms, f.from === st.userClub, gmStanding(st, groupOf(f.player.position), playerId, true));
  if (bad !== null) throw new Error(bad);
  const offer: GmOffer = { player: playerId, name: f.player.name, terms };
  const rest = m.offers.filter((o) => o.player !== playerId);
  return withMarket(st, { offers: [...rest, offer] });
}

/** Takes the GM's offer to a free agent back (or clears one he lost). */
export function withdrawBid(st: LeagueState, playerId: string): LeagueState {
  const m = marketOf(st);
  const offers = m.offers;
  if (!offers.some((o) => o.player === playerId)) throw new Error('No offer to him');
  return withMarket(st, { offers: offers.filter((o) => o.player !== playerId) });
}

/** Auto contracts: the staff act for the user's team in the summer. */
export function setAutoContracts(st: LeagueState, on: boolean): LeagueState {
  marketOf(st);
  return withMarket(st, { auto: on });
}

/** Signs a free agent at once for one year at today's ask (in the season, or after the summer for next season). */
export function signFreeAgent(st: LeagueState, playerId: string): LeagueState {
  const m = marketOf(st);
  if (m.step === 'fa') throw new Error('Free agency is open: place an offer');
  if (m.step === 'resign' || (m.step === 'season' && st.offseason !== null)) throw new Error('Not now');
  const f = (st.freeAgents ?? []).find((x) => x.player.id === playerId);
  if (f === undefined) throw new Error('Not a free agent');
  if (f.barred === st.userClub) throw new Error('He cannot sign with the team that bought him out');
  const terms: Terms = { years: 1, capHit: askToday(st, f) };
  const bad = cannotSign(st, st.userClub, f.player, terms, f.from === st.userClub, 0);
  if (bad !== null) throw new Error(bad);
  return recap(signTo(st, st.userClub, playerId, terms, 'fa'), st.userClub);
}

/** Why the GM's team cannot start the season, as short labels; empty when it can. */
export function marketProblems(st: LeagueState): string[] {
  marketOf(st);
  const club = userOf(st);
  const out: string[] = [];
  const over = capNext(st, club.id) - upperFor(st);
  if (over > 0) out.push('Over the cap by $' + (Math.ceil(over / 1e5) / 10).toFixed(1) + 'M');
  const have = { F: 0, D: 0, G: 0 };
  for (const p of club.players) if (p.expiring !== true) have[groupOf(p.position)]++;
  const need = TUNING.dress;
  const words = { F: ['forward', 'forwards'], D: ['defenceman', 'defencemen'], G: ['goalie', 'goalies'] } as const;
  for (const [g, min] of [['F', need.forwards], ['D', need.defence], ['G', need.goalies]] as const) {
    const lack = min - have[g];
    if (lack > 0) out.push(`Short ${lack} ${words[g][lack === 1 ? 0 : 1]}`);
  }
  return out;
}

/** Turns the switch on for a league without it, outside a summer; any other state is returned as it is. */
export function enableMarket(st: LeagueState): LeagueState {
  if (st.market !== undefined || st.offseason !== null || !st.growth) return st;
  return { ...st, market: { step: 'season', day: 0, auto: false, directions: {}, bids: [], offers: [], signed: [], talks: [], unqualified: [] } };
}

/**
 * The contracts market as the page sees it: the Contracts page (rows, totals, cap, the expiring men), the free-agent pool with the GM's offers, the summer's steps
 * with who signed and left, and the news lines of signings. Everything is made from the league state on each request: the page stores nothing of it.
 */
import {
  early, mayExtend, nextBooks, peopleOf, resignRoom, talkDay, summerDays,  medicalReport, askAfterTalks, askToday, clauseTerms, mayClause, moodOf, preferredYears, wantsOf, buyOutCost, cannotSign, capNext, capRoomOf, gmHeld, gmStanding, firstSeasonOf, groupOf, lowerOf, marketHit, marketProblems, nextSeasonLabel, nextUpper, upperFor, TUNING,
  type ClubState, type ContractYear, type GivenClause, type FreeAgent, type GmOffer, type LeaguePlayer, type LeagueState, type LostReason, type Mood, type OfferStand, type ResignTalk, type Said, type Want,
} from '@hockey/league';
import { addDays } from './format';
import type { CapView, ClauseView, ContractRow, Potential, ContractsView, ExpiringRow, MoodWord, FreeAgentRow, FreeAgentsView, NewsLine, OffseasonView } from './protocol';
import { wholeRating } from './views';
import { potentialOf } from './views-growth';

/** What a person reads for where an offer stands, why a man chose elsewhere, and what a refused offer lacked. One map each, for the screens to use. */
export const STAND_WORD: Record<OfferStand, string> = { leading: 'Leading', mix: 'In the mix', behind: 'Leaning elsewhere' };
export const LOST_WORD: Record<LostReason, string> = {
  money: 'More money', longer: 'Longer term', shorter: 'Shorter term', role: 'Bigger role', contender: 'A contender', home: 'Stayed home', close: 'Close call',
};
export const SHORT_WORD: Record<NonNullable<ResignTalk['short']>, string> = { money: 'More money', longer: 'Longer term', shorter: 'Shorter term', clause: 'With a clause' };

/** A clause as an offer holds it, for the page. */
const clauseIn = (c: GivenClause | undefined): ClauseView | null => (c === undefined ? null : clauseTerms(c));
/** The clause a deal was signed with: its first kind, the teams on it, and how many seasons have one when not all do. */
const clauseOn = (years: readonly ContractYear[]): ClauseView | null => {
  const has = years.filter((y) => y.clause !== null), y = has[0];
  return y === undefined ? null : { kind: (y.clause === 'M-NMC' ? 'M-NTC' : y.clause) as ClauseView['kind'], ...(y.list === undefined ? {} : { list: y.list }), ...(has.length < years.length ? { years: has.length } : {}) };
};
/** His clause in a season, with the teams on his list. */
const clauseNow = (p: LeaguePlayer, season: string): Pick<ContractRow, 'clause' | 'list'> => {
  const y = p.contract?.years.find((x) => x.season === season), clause = y === undefined ? p.contract?.clause ?? null : y.clause;
  return { clause, ...(clause?.startsWith('M-') ? { list: y?.list ?? TUNING.trade.deal.noGo } : {}) };
};
const KINDS: ClauseView['kind'][] = ['M-NTC', 'NTC', 'NMC'];

type Step = ContractsView['step'];
const stepOf = (st: LeagueState): Step => st.market?.step ?? 'season';
const inWindow = (st: LeagueState): boolean => { const s = stepOf(st); return s === 'resign' || s === 'fa'; };

const userTeam = (st: LeagueState): ClubState => {
  const c = st.clubs.find((x) => x.id === st.userClub);
  if (c === undefined) throw new Error(`no team ${st.userClub}`);
  return c;
};

/** The season label a deal signed now would start in: next season through the summer, the current one in the season. */
const firstOf = (st: LeagueState): string => (st.market !== undefined ? firstSeasonOf(st) : st.offseason !== null ? nextSeasonLabel(st.season) : st.season);

const sumOffers = (offers: GmOffer[]): number => offers.reduce((a, o) => (o.lost === undefined ? a + o.terms.capHit : a), 0);

/** The user's team's cap: in the two windows made from next season's deals (stored caps are still last season's), otherwise the stored cap and limits. */
function capView(st: LeagueState): CapView {
  const c = userTeam(st);
  const offers = st.market === undefined ? 0 : sumOffers(st.market.offers);
  if (!inWindow(st)) return { hit: c.cap.hit, dead: c.cap.dead, space: c.cap.space, upper: st.capLimits.upper, lower: st.capLimits.lower, offers: 0, held: 0 };
  const first = firstOf(st);
  const dead = (c.deadMoney ?? []).filter((d) => d.through >= first).reduce((a, d) => a + d.hit, 0);
  const hit = capNext(st, c.id) - dead;
  const upper = nextUpper(st);
  const held = st.market === undefined ? 0 : gmHeld(st);
  return { hit, dead, space: upper - hit - dead - offers - held, upper, lower: lowerOf(upper), offers, held };
}

const MOOD_WORD: Record<Mood, MoodWord> = { [-2]: 'Cold', [-1]: 'Cool', 0: 'Open', 1: 'Warm', 2: 'Keen' };
const WANT_WORD: Record<Want, 'Money' | 'Term' | 'Winning' | 'Staying'> = { money: 'Money', term: 'Term', winning: 'Winning', staying: 'Staying' };
const SAY_LABEL: [Said, string][] = [['wants', 'What matters'], ['direction', 'Our direction'], ['stay', 'Stay for less'], ['last', 'Last offer']];

/** The stars and the colour the player page draws a potential in. */
const toneOf = (x: Potential | null): ContractRow['potential'] =>
  (x === null ? null : { stars: x.stars, tone: x.locked ? 'locked' : x.sure === 'low' ? 'low' : x.sure === 'high' ? 'high' : 'mid' });

const isRfa = (p: LeaguePlayer): boolean => p.contract?.expiry === 'RFA';

/** Next season's books before the summer: what an offer to a man in his last year is held against. */
function nextYear(st: LeagueState): NonNullable<ContractsView['early']> {
  const b = nextBooks(st, st.userClub), upper = nextUpper(st);
  return { next: nextSeasonLabel(st.season), hit: b.hit, dead: b.dead, upper, space: upper - b.hit - b.dead };
}

export function contractsView(st: LeagueState): ContractsView {
  const c = userTeam(st);
  const m = st.market;
  const step = stepOf(st);
  const first = firstOf(st);
  const seasons: string[] = [first];
  while (seasons.length < 5) seasons.push(nextSeasonLabel(seasons[seasons.length - 1]!));
  const signed = c.players.filter((p) => p.expiring !== true);
  const rows: ContractRow[] = signed.map((p) => ({
    id: p.id, name: p.name, medical: medicalReport(st, p.id), age: p.age, position: p.position, overall: wholeRating(p.overall),
    hits: seasons.map((s) => p.contract?.years.find((y) => y.season === s)?.capHit ?? null),
    expiry: p.contract?.expiry ?? 'UFA',
    expiring: p.contract !== null && p.contract.through === first,
    ...clauseNow(p, first),
    potential: toneOf(potentialOf(st, p.id)),
  })).sort((a, b) => (b.hits[0] ?? 0) - (a.hits[0] ?? 0) || b.overall - a.overall || (a.id < b.id ? -1 : 1));
  const dead: ContractsView['dead'] = (c.deadMoney ?? []).filter((d) => d.through >= first).map((d) => ({ name: d.name, kept: d.kept === true, hits: seasons.map((s) => (s <= d.through ? d.hit : null)) }));
  const totals = seasons.map((_, i) => rows.reduce((a, r) => a + (r.hits[i] ?? 0), 0) + dead.reduce((a, d) => a + (d.hits[i] ?? 0), 0));
  const counts = { F: 0, D: 0, G: 0 };
  for (const p of signed) counts[groupOf(p.position)]++;

  const expiring: ExpiringRow[] = [];
  const ahead = early(st);
  if (m !== undefined && (inWindow(st) || ahead)) {
    // The room the cap rule leaves for him, from the same standing `offerResign` checks.
    const roomOf = (p: LeaguePlayer): number => resignRoom(st, p);
    const unq = new Set(m.unqualified);
    const talk = new Map(m.talks.map((t) => [t.player, t] as const));
    const open = c.players.filter((p) => (ahead ? mayExtend(st, p) : p.expiring === true)).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
    for (const p of open) {
      const rfa = isRfa(p);
      const t = talk.get(p.id);
      const resign = m.step === 'resign' || ahead;
      const day = talkDay(st);
      const closed: ExpiringRow['closed'] = !resign ? null : t?.broke === true || moodOf(st, p.id) === -2 ? 'fa' : t?.off === day ? 'today' : null;
      const said = t?.said ?? [];
      const asked = resign && said.includes('wants');
      expiring.push({
        id: p.id, name: p.name, medical: medicalReport(st, p.id), age: p.age, position: p.position, overall: wholeRating(p.overall), lastHit: p.contract?.capHit ?? 0,
        status: rfa ? 'RFA' : 'UFA', ask: askAfterTalks(st, p), qualified: rfa && !ahead ? !unq.has(p.id) : null,
        refused: t?.refused ?? 0, counter: t?.counter ?? null, counterClause: clauseIn(t?.counterClause), short: t?.short ?? null, talks: t !== undefined, signed: null, signedClause: null, room: roomOf(p),
        mood: MOOD_WORD[moodOf(st, p.id)],
        wants: asked ? wantsOf(st, p).map((w) => WANT_WORD[w]) : null, prefer: asked ? preferredYears(p, st) : null,
        askMove: Math.round(((t?.ease ?? 1) - 1) * 100) + 0,
        thinking: t?.thinking === undefined ? null : { years: t.thinking.terms.years, capHit: t.thinking.terms.capHit, clause: clauseIn(t.thinking.clause) },
        canOffer: resign ? closed === null && t?.offered !== day && t?.thinking === undefined : true,
        canTalk: resign && closed === null && t?.talked !== day,
        closed,
        say: resign ? SAY_LABEL.map(([key, label]) => ({ key, label, on: !said.includes(key) && (key !== 'last' || (t?.last !== undefined && t.thinking === undefined)) })) : [],
        clauses: mayClause(st, p) ? KINDS : [],
        ...(st.offseason !== null && p.expiring === true ? { canRelease: true as const } : {}),
      });
    }
    // Men the GM re-signed this summer stay on the list with what they signed for.
    const done = new Set<string>();
    for (const s of ahead ? (m.ahead ?? []).filter((x) => x.team === st.userClub) : m.signed.filter((x) => x.kind === 'resign' && x.to === st.userClub)) {
      if (done.has(s.id)) continue;
      const p = c.players.find((x) => x.id === s.id);
      if (p === undefined) continue;
      done.add(s.id);
      const terms = { years: s.years, capHit: s.capHit };
      expiring.push({
        id: p.id, name: p.name, medical: medicalReport(st, p.id), age: p.age, position: p.position, overall: wholeRating(p.overall), lastHit: null,
        status: p.contract?.expiry ?? 'UFA', ask: terms, qualified: null, refused: 0, counter: null, counterClause: null, short: null, talks: false, signed: terms, signedClause: clauseOn((p.contract?.years ?? []).slice(-s.years)), room: 0,
        mood: MOOD_WORD[moodOf(st, p.id)], wants: null, prefer: null, askMove: 0, thinking: null, canOffer: false, canTalk: false, closed: null, say: [], clauses: [],
      });
    }
  }
  const inResign = m !== undefined && m.step === 'resign';
  const signedLeague: ContractsView['signedLeague'] = [];
  if (inResign) {
    const others = m.signed.filter((s) => (s.kind === 'resign' || s.kind === 'qualify') && s.to !== st.userClub);
    for (let i = others.length - 1; i >= 0; i--) { const s = others[i]!; signedLeague.push({ day: s.day, name: s.name, team: s.to, years: s.years, capHit: s.capHit }); }
    signedLeague.sort((a, b) => b.day - a.day);
    signedLeague.length = Math.min(signedLeague.length, 30);
  }
  const problems = m !== undefined && step !== 'season' ? marketProblems(st) : [];
  return {
    seasons, rows, totals, cap: capView(st), counts,
    dead,
    step, expiring, day: inResign ? Math.max(1, m.day) : 0, days: TUNING.market.resign.days, signedLeague, auto: m?.auto === true, problems,
    canBuyOut: m !== undefined && (step === 'resign' || step === 'fa' || step === 'done'),
    ...(ahead ? { early: nextYear(st) } : {}), ...(peopleOf(st) === undefined ? {} : { people: true as const }),
  };
}

/** What buying out one of the user team's men would cost (the league's words when he cannot be). */
export function buyOutCostView(st: LeagueState, player: string): { hit: number; through: string; seasons: number } {
  return buyOutCost(st, player);
}

/** The men of a league in the pool, by id. */
const poolOf = (st: LeagueState) => st.freeAgents ?? [];

// Sign gives a one-year deal. The list, profile and hover card must quote the same terms.
const outright = (st: LeagueState) => st.market?.step === 'done' || (st.market?.step === 'season' && st.offseason === null);
const poolAsk = (st: LeagueState, f: FreeAgent) => ({ years: outright(st) ? 1 : f.ask.years, capHit: askToday(st, f) });

/** A man in the free-agent pool: his player, the team he left and his ask today; undefined when he is not in it. */
export function poolMan(st: LeagueState, id: string): { player: LeaguePlayer; from: string | null; ask: { years: number; capHit: number } } | undefined {
  const f = poolOf(st).find((x) => x.player.id === id);
  return f === undefined ? undefined : { player: f.player, from: f.from, ask: poolAsk(st, f) };
}

const typeOf = (p: LeaguePlayer): string | null => (p.position === 'G' ? null : p.style?.primary ?? null);

export function freeAgentsView(st: LeagueState): FreeAgentsView {
  const m = st.market;
  const step = stepOf(st);
  const user = st.userClub;
  const bids = new Map<string, number>();
  for (const b of m?.bids ?? []) bids.set(b.player, (bids.get(b.player) ?? 0) + 1);
  const offers = new Map<string, GmOffer>((m?.offers ?? []).map((o) => [o.player, o] as const));
  const rows: FreeAgentRow[] = poolOf(st).map((f) => {
    const p = f.player;
    const ask = poolAsk(st, f);
    const o = offers.get(p.id);
    const standing = m === undefined ? 0 : gmStanding(st, groupOf(p.position), p.id, true);
    return {
      id: p.id, name: p.name, medical: medicalReport(st, p.id), age: p.age, position: p.position, type: typeOf(p), overall: wholeRating(p.overall), potential: potentialOf(st, p.id),
      from: f.from, ask, offers: bids.get(p.id) ?? 0,
      mine: o === undefined || o.lost !== undefined ? null : { terms: { ...o.terms }, clause: clauseIn(o.clause), stand: o.stand ?? null }, clauses: mayClause(st, p) ? KINDS : [],
      lost: null,
      fits: cannotSign(st, user, p, { years: 1, capHit: ask.capHit }, f.from === user, standing) === null,
      room: capRoomOf(st, user, standing),
      barred: f.barred === user,
    };
  }).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  // A man the GM bid for who signed elsewhere is no longer in the pool: his row says where he went.
  const here = new Set(rows.map((r) => r.id));
  for (const o of m?.offers ?? []) {
    if (o.lost === undefined || here.has(o.player)) continue;
    let p: LeaguePlayer | undefined;
    for (const c of st.clubs) { p = c.players.find((x) => x.id === o.player); if (p !== undefined) break; }
    if (p === undefined) continue;
    here.add(o.player);
    rows.push({
      id: p.id, name: p.name, medical: medicalReport(st, p.id), age: p.age, position: p.position, type: typeOf(p), overall: wholeRating(p.overall), potential: potentialOf(st, p.id), from: null,
      ask: { ...o.lost.terms }, offers: 0, mine: null, clauses: [], lost: { to: o.lost.to, terms: { ...o.lost.terms }, reason: o.lost.reason }, fits: false, barred: false, room: 0,
    });
  }
  return {
    step, day: m?.step === 'fa' ? m.day : 0, days: TUNING.market.fa.days, rows, cap: capView(st), auto: m?.auto === true,
    canBid: step === 'fa',
    canSign: outright(st),
  };
}

/** The summer's steps as labels with the current one lit; a league with no market has no re-signing or free agency. */
export function summerSteps(st: LeagueState, now: string | null): OffseasonView['steps'] {
  const all: OffseasonView['steps'] = [
    { key: 'lottery', label: 'Lottery', on: false, done: false },
    { key: 'draft', label: 'Draft', on: false, done: false },
    { key: 'resign', label: 'Re-signing', on: false, done: false },
    { key: 'fa', label: 'Free agency', on: false, done: false },
    { key: 'ready', label: 'Ready', on: false, done: false },
  ];
  const list = st.market === undefined ? all.filter((s) => s.key !== 'resign' && s.key !== 'fa') : all;
  const at = list.findIndex((s) => s.key === now);
  return list.map((s, i) => ({ ...s, on: i === at, done: at >= 0 && i < at }));
}

/** Who joined the user's team in the summer's market (men who were on it already are not here) and who left it. */
export function signedLeft(st: LeagueState): Pick<OffseasonView, 'signed' | 'left'> {
  const m = st.market;
  const me = st.userClub;
  if (m === undefined) return { signed: [], left: [] };
  const signed = m.signed.filter((s) => s.to === me && s.from !== me)
    .map((s) => ({ id: s.id, name: s.name, position: s.position, from: s.from, years: s.years, capHit: s.capHit }));
  const left: OffseasonView['left'] = m.signed.filter((s) => s.from === me && s.to !== me)
    .map((s) => ({ id: s.id, name: s.name, position: s.position, to: s.to, years: s.years, capHit: s.capHit }));
  const gone = new Set(left.map((l) => l.id));
  for (const f of poolOf(st)) if (f.from === me && !gone.has(f.player.id)) left.push({ id: f.player.id, name: f.player.name, position: f.player.position, to: null, years: null, capHit: null });
  return { signed, left };
}

const money = (n: number): string => `$${+(n / 1e6).toFixed(2)}M`;

/**
 * The news lines of the summer's signings, newest first: every signing by the user's team, then those of a man among the 30 highest market hits of the pool as it was on
 * day 1 (the men still in it and the men signed from it). Made from the market's list each time; nothing is stored.
 */
/** Men who signed again with their own team in the season: the GM's own, and the big names elsewhere. */
function aheadNews(st: LeagueState): NewsLine[] {
  const at = (x: { years: number; capHit: number }): string => `${x.years === 1 ? '1 year' : `${x.years} years`} \u00B7 ${money(x.capHit)}`, big = 0.06 * nextUpper(st);
  return [...(st.market?.ahead ?? [])].reverse().filter((x) => x.team === st.userClub || x.capHit >= big)
    .map((x) => ({ day: st.day, date: x.date, kind: 'signing' as const, text: `${x.name} stays with ${x.team} \u00B7 ${at(x)}`, club: x.team, player: x.id }));
}

export function signingNews(st: LeagueState): NewsLine[] {
  const m = st.market;
  if (m === undefined) return [];
  if (m.signed.length === 0) return aheadNews(st);
  const me = st.userClub;
  const on = st.prospects === undefined ? null : summerDays(st, st.day);
  // The day of the window he signed on.
  const dateOf = (s: { kind: string; day: number }): string => (on === null ? addDays(st.start, st.day) : addDays(s.kind === 'fa' || s.kind === 'fill' ? on.freeAgency : on.resign, Math.max(0, s.day - 1)));
  let notable: Set<string> | null = null;
  const top = (): Set<string> => {
    if (notable !== null) return notable;
    const upper = upperFor(st);
    const men = new Map<string, LeaguePlayer>(poolOf(st).map((f) => [f.player.id, f.player] as const));
    const taken = new Set(m.signed.filter((s) => s.kind === 'fa').map((s) => s.id));
    if (taken.size > 0) for (const c of st.clubs) for (const p of c.players) if (taken.has(p.id)) men.set(p.id, p);
    const ranked = [...men.values()].map((p) => ({ id: p.id, hit: marketHit(p, st, upper) })).sort((a, b) => b.hit - a.hit || (a.id < b.id ? -1 : 1)).slice(0, 30);
    notable = new Set(ranked.map((x) => x.id));
    return notable;
  };
  const mine: NewsLine[] = [], others: NewsLine[] = [];
  for (let i = m.signed.length - 1; i >= 0; i--) {
    const s = m.signed[i]!;
    const own = s.to === me;
    if (!own && (s.kind !== 'fa' || !top().has(s.id))) continue;
    const years = s.years === 1 ? '1 year' : `${s.years} years`;
    (own ? mine : others).push({ day: st.day, date: dateOf(s), kind: 'signing', text: `${s.name} signs with ${s.to} · ${years} · ${money(s.capHit)}`, club: s.to, player: s.id });
  }
  return [...mine, ...others];
}

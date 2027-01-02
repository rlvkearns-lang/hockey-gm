/**
 * The trade views, built in the worker: the Trades page (the GM's assets and another team's, with the values his own staff puts on them), what a deal as built comes to, the cards of a trade as
 * a thread shows them, a GM's message as the page shows it and the prompt the AI is asked for it. Nothing of another team's own numbers, and no hidden number of a man, is sent: a value
 * here is always `assetValue(st, userClub, …)`, rounded.
 */
import { positionLabel } from './positions';
import {
  shareOk, clauseStand, supposeYes, toAsk, lotteryShown, answer, assetText, assetValue, blockOf, cheaperPickOffer, counterFor, offerForAll, whatItTakes, directionIn, cardState, talkToday, cannotTrade, capNext, deadlineDay, firstSeasonOf, gmFrom, gmHeld, gmOf, heldFor, needsOf, noGo, offersNow, picksOf, shownAge, threadOf, tradeOpen, tradeStamp, wontSell, teamPays, upperFor, waives, TUNING,
  medicalReport, type Asset, type ClubState, type Deal, type LeaguePlayer, type LeagueState, type TradeOffer, type Message, type MovedAsset, type OwnedPick, type TradeCard, type TradeRecord,
} from '@hockey/league';
import { GM_KINDS, isGmKind, promptForGm, type GmFacts } from './ai-voice';
import { addDays, monthDay, money } from './format';
import { goalieTotals, skaterTotals, standings } from '@hockey/league';
import { potentialOf } from './views-growth';
import type { AssetRow, CardView, DealCheck, RowMark, OfferRow, SaidLine, TradeTeam, TradesView, Views } from './protocol';
import { todayOf } from './today';
import { wholeRating } from './views';
import { contractShape } from './views-club';
import { kidMark, kidsOf } from './views-look';

export { GM_KINDS };

/** What a person reads for a team's direction and for each need. */
export const DIRECTION_WORD: Record<string, string> = { contending: 'Contending', bubble: 'On the bubble', retooling: 'Retooling', rebuilding: 'Rebuilding' };
export const NEED_WORD: Record<string, string> = {
  F1: 'Top-six forward', F2: 'Bottom-six forward', D1: 'Top-four defenceman', D2: 'Third-pair defenceman', G1: 'Starting goalie', G2: 'Backup goalie', picks: 'Picks',
};

const clubOf = (st: LeagueState, id: string): ClubState => {
  const c = st.clubs.find((x) => x.id === id);
  if (c === undefined) throw new Error('No such team');
  return c;
};
const nameOfTeam = (st: LeagueState, id: string): string => st.clubs.find((c) => c.id === id)?.name ?? id;
const tradesOrThrow = (st: LeagueState): NonNullable<LeagueState['trade']> => {
  if (st.trade === undefined) throw new Error('Trades are off');
  return st.trade;
};

// ---------------------------------------------------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------------------------------------------------

/** What the rules say about the man himself (not the deal he is in): said beside him in the other team's list. */
const HIS: ReadonlySet<string> = new Set(['His contract is ending', 'He will not waive', 'Cannot go straight back']);

/** A man's line: "RW · 30 · 83 · $6.0M · 6 YR" (the years left as the contract chip counts them, this season as 1; "YR" for 1 too). */
function manLine(p: LeaguePlayer): string {
  const c = p.contract;
  return [positionLabel(p), String(p.age), String(wholeRating(p.overall)), ...(c === null ? [] : [`${money(c.capHit)} · ${contractShape(c)!.yearsLeft} YR`])].join(' · ');
}

/** A value by the GM's own staff, a whole number; 0 for something the league no longer has. */
function valueOf(st: LeagueState, a: Asset): number {
  try { return Math.round(assetValue(st, st.userClub, a)); } catch (e) { if (e instanceof Error && e.message === 'Gone') return 0; throw e; }
}

/** Whether the GM's own staff would pay this man less than 90% of his cap hit (the hit after the share kept). */
function overFor(st: LeagueState, a: Asset, owner?: string): boolean {
  if (a.kind !== 'player') return false;
  const p = (owner === undefined ? undefined : clubOf(st, owner).players.find((x) => x.id === a.id)) ?? st.clubs.flatMap((c) => c.players).find((x) => x.id === a.id);
  if (p === undefined || p.contract === null) return false;
  return teamPays(st, st.userClub, directionIn(st, st.userClub), p, upperFor(st)) < 0.9 * p.contract.capHit * (1 - (a.keep ?? 0));
}

const markOf = (st: LeagueState, a: Asset, owner?: string): RowMark => ({ value: valueOf(st, a), ...(overFor(st, a, owner) ? { over: true as const } : {}) });

const pickUsed = (st: LeagueState, a: OwnedPick): boolean => {
  const d = st.draft;
  if (d === undefined || d === null || d.year !== a.year) return false;
  const i = d.picks.findIndex((x) => x.round === a.round && (x.from ?? x.club) === a.original);
  return i >= 0 && (d.picks[i]!.prospect !== null || i < d.at);
};

/** The row of one asset. `team` is whose it is (for the pick's "Own" / "From TOR"). */
export function assetRow(st: LeagueState, a: Asset, team: string): AssetRow {
  let sub = '';
  if (a.kind === 'pick') sub = a.original === team ? 'Own' : `From ${a.original}`;
  else if (a.kind === 'prospect') { const p = st.prospects?.find((x) => x.id === a.id); sub = p === undefined ? '' : [p.position, String(shownAge(p, st.season)), p.team].join(' · '); }
  else { const p = clubOf(st, team).players.find((x) => x.id === a.id) ?? st.clubs.flatMap((c) => c.players).find((x) => x.id === a.id); sub = p === undefined ? '' : manLine(p); }
  const medical = a.kind === 'player' ? medicalReport(st, a.id) : undefined;
  const kid = kidMark(st, a);
  return { asset: a, text: assetText(st, a), sub, ...markOf(st, a, team), ...(medical ? { medical } : {}), ...(kid === undefined ? {} : { kid }) };
}

type Season = { gp: number; g?: number; a?: number; p?: number; w?: number; savePct?: number | null; gaa?: number | null };
/** Every man's season, skaters and goalies, by id. */
const seasonOf = (st: LeagueState, opts: { club?: string } = {}): Map<string, Season> => new Map([...skaterTotals(st, opts), ...goalieTotals(st, opts)].map((s) => [s.id, s]));

function playerRow(st: LeagueState, team: ClubState, p: LeaguePlayer, stats?: Season): AssetRow {
  const asset: Asset = { kind: 'player', id: p.id };
  const potential = potentialOf(st, p.id);
  const row = assetRow(st, asset, team.id);
  row.player = {
    pos: p.position, age: p.age, ovr: wholeRating(p.overall), pot: potential?.tier ?? '—',
    gp: stats?.gp ?? 0, ...(p.position === 'G' ? { net: { w: stats?.w ?? 0, svPct: stats?.savePct ?? null, gaa: stats?.gaa ?? null } } : {}), g: stats?.g ?? 0, a: stats?.a ?? 0, pts: stats?.p ?? 0,
    salary: p.contract?.capHit ?? 0, years: contractShape(p.contract)?.yearsLeft ?? 0, photo: p.nhlId ?? null,
    potential, clause: p.contract?.clause ?? null, until: p.contract?.through ?? null,
  };
  return row;
}

function teamAssets(st: LeagueState, team: ClubState): Pick<TradeTeam, 'players' | 'prospects' | 'picks'> {
  const mine = team.id === st.userClub;
  const summer = st.offseason !== null;
  const hold = mine ? new Set<string>() : wontSell(st, team.id);
  const totals = seasonOf(st, summer ? {} : { club: team.id });
  const players: AssetRow[] = team.players.slice().sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1)).map((p) => {
    const row = playerRow(st, team, p, totals.get(p.id));
    const asset = row.asset;
    // A man's own rule, in its own words: an ending contract in the summer, then (for another team's man) the team's own "not for sale" and the clause or the straight-back rule.
    let blocked: string | undefined;
    if (summer && p.expiring === true) blocked = 'His contract is ending';
    else if (!mine && (hold.has(p.id) || heldFor(st, p.id))) blocked = 'Not for sale';
    else if (!mine) { const why = cannotTrade(st, { from: st.userClub, to: team.id, gives: [], gets: [asset] }); if (why !== null && HIS.has(why)) blocked = why; }
    return blocked === undefined ? row : { ...row, blocked };
  });
  const prospects = (st.prospects ?? []).filter((p) => p.club === team.id).sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => assetRow(st, { kind: 'prospect', id: p.id }, team.id));
  const picks = picksOf(st, team.id).filter((p) => !pickUsed(st, p)).map((p) => assetRow(st, { kind: 'pick', year: p.year, round: p.round, original: p.original }, team.id));
  return { players, prospects, picks };
}

// The other GM's minimum is still the answer to "what would it take?".
// Our staff can ask for a pick, or two if no one pick works for both teams.
function capReturn(st: LeagueState, deal: Deal, picks: AssetRow[]): Views['tradeTargets'] {
  const quote = { cards: [cardOfDeal(st, deal)] };
  const room = TUNING.trade.deal.pieces - deal.gets.length;
  if (room < 1 || !deal.gets.some(a => a.kind === 'player' && assetValue(st, st.userClub, a) < 0)
    || answer(st, st.userClub, deal, { counter: false }).yes) return quote;
  const available = picks.filter(row => !row.blocked && !deal.gets.includes(row.asset))
    .map(row => ({ asset: row.asset, value: assetValue(st, st.userClub, row.asset) }));
  const options = available.map(({ asset, value }) => ({ picks: [asset], value }));
  if (room > 1) {
    for (const [i, a] of available.entries()) for (const b of available.slice(i + 1)) {
      options.push({ picks: [a.asset, b.asset], value: a.value + b.value });
    }
  }
  options.sort((a, b) => a.picks.length - b.picks.length || a.value - b.value);
  for (const option of options) {
    const paid = { ...deal, gets: [...deal.gets, ...option.picks] };
    if (answer(st, st.userClub, paid, { counter: false }).yes && answer(st, deal.to, paid, { counter: false }).yes) {
      return { ...quote, compensated: cardOfDeal(st, paid) };
    }
  }
  return quote;
}

// Read-only preview. Re-resolve the selection against today's roster, including
// current pick ownership and locks. Never post a message or submit a proposal.
export function tradeTargets(st: LeagueState, team: string, assets: Asset[]): Views['tradeTargets'] {
  const other = st.clubs.find(c => c.id === team);
  if (!other || team === st.userClub || !st.trade || !tradeOpen(st) || !assets.length) return { cards: [] };
  const pool = teamAssets(st, other);
  const wanted = [...pool.players, ...pool.prospects, ...pool.picks].filter(({ asset: b }) =>
    assets.some(a => a.kind === 'pick'
      ? b.kind === 'pick' && a.year === b.year && a.round === b.round && a.original === b.original
      : b.kind === a.kind && a.id === b.id));
  if (wanted.length !== assets.length || wanted.some(r => r.blocked)) return { cards: [] };
  const shares = new Map<string, number>();
  for (const a of assets) {
    if (a.kind !== 'player' || a.keep === undefined || a.keep === 0) continue;
    if (!shareOk(a.keep)) return { cards: [], refused: 'Invalid salary share' };
    shares.set(a.id, a.keep);
  }
  const targets = wanted.map(({ asset: a }): Asset =>
    a.kind === 'player' && shares.has(a.id) ? { ...a, keep: shares.get(a.id)! } : a);
  // For a bundle, check the exact selection including a sweetener.
  // Single contracts use the same quote as a direct call to the GM.
  if (targets.length > 1 && targets.some(a => a.kind === 'player')) {
    const exact: Deal = { from: st.userClub, to: team, gives: [], gets: targets };
    if (answer(st, team, exact, { counter: false }).yes) return capReturn(st, exact, pool.picks);
  }
  const single = targets[0];
  if (targets.length === 1 && single?.kind === 'player') {
    const deals = whatItTakes(st, single.id, single.keep);
    if (typeof deals !== 'string' && deals.length === 1 && deals[0]!.gives.length === 0) return capReturn(st, deals[0]!, pool.picks);
    return typeof deals === 'string' ? { cards: [], refused: deals } : { cards: deals.map(d => cardOfDeal(st, d)) };
  }
  // The league quotes a package from its owner's perspective. The builder
  // and comparison cards always show the user's side first.
  // A generated proposal can change the lead contract. Discard it if
  // it changed the requested terms and ask for a price on the exact deal.
  const proposal = offerForAll(st, team, st.userClub, targets);
  const quote = proposal?.deal.gives.every(a =>
    a.kind !== 'player' || (a.keep ?? 0) === (shares.get(a.id) ?? 0)) ? proposal : null;
  const deal: Deal = { from: st.userClub, to: team, gives: quote?.deal.gets ?? [], gets: quote?.deal.gives ?? targets };
  if (!quote) {
    // Pick-only swaps rarely satisfy two AI buyers. Ask the existing price
    // helper what one asset would cover the request, then check the seller's
    // actual response. This is a draft for the user, never a sent offer.
    const price = counterFor(st, team, deal);
    if (!price) {
      const pair = cheaperPickOffer(st, deal);
      return { cards: pair ? [cardOfDeal(st, pair)] : [] };
    }
    deal.gives = [price];
  }
  if (!answer(st, team, deal, { counter: false }).yes) return { cards: [] };
  // Keep the original available. Two smaller picks can cost less than
  // one early pick even when the other team would accept either.
  const alternative = targets.length > 1 ? cheaperPickOffer(st, deal) : undefined;
  const options = alternative ? [alternative, deal] : [deal];
  return { cards: options.map(d => cardOfDeal(st, d)) };
}

function tradeTeam(st: LeagueState, id: string): TradeTeam {
  const club = clubOf(st, id);
  const mine = id === st.userClub;
  const upper = upperFor(st);
  const held = mine && st.market !== undefined ? gmHeld(st) : 0;
  const block = blockOf(st, id).map((e) => {
    const p = club.players.find((x) => x.id === e.id)!;
    return { id: p.id, name: p.name, line: manLine(p), wants: e.wants };
  });
  return {
    id, name: club.name, gm: mine ? null : { id: gmOf(st, id).id, name: gmOf(st, id).name },
    direction: DIRECTION_WORD[directionIn(st, id)] ?? '', needs: needsOf(st, id).map((n) => NEED_WORD[n] ?? n), capLimit: upper, capSpace: upper - capNext(st, id) - held,
    ...teamAssets(st, club), block,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Cards and his lines
// ---------------------------------------------------------------------------------------------------------------------

/** A deal that cannot be made as it stands because a piece is no longer with the team the card has it on. */
const held = (st: LeagueState, a: Asset, owner: string): boolean => (a.kind === 'player' ? clubOf(st, owner).players.some((p) => p.id === a.id)
    : a.kind === 'prospect' ? (st.prospects ?? []).some((p) => p.id === a.id && p.club === owner)
    : picksOf(st, owner).some((p) => p.year === a.year && p.round === a.round && p.original === a.original && !pickUsed(st, p)));
function stale(st: LeagueState, deal: Deal): boolean {
  const has = (a: Asset, owner: string): boolean => held(st, a, owner);
  try { return !deal.gives.every((a) => has(a, deal.from)) || !deal.gets.every((a) => has(a, deal.to)); } catch { return false; }
}

/** What is left of a deal that was not made: the pieces both teams still have, to put on the Trades page again. Null when nothing is left, or there is no trading now. */
function again(st: LeagueState, card: TradeCard): CardView['again'] {
  if (!tradeOpen(st)) return undefined;
  const { deal } = card, keep = (key: 'gives' | 'gets', owner: string) => deal[key].map((a, i) => ({ a, text: card[key][i] ?? assetText(st, a) })).filter((x) => { try { return held(st, x.a, owner); } catch { return false; } });
  const gives = keep('gives', deal.from), gets = keep('gets', deal.to);
  return gives.length + gets.length === 0 ? undefined : { gives: gives.map((x) => x.text), gets: gets.map((x) => x.text), deal: { from: deal.from, to: deal.to, gives: gives.map((x) => ({ ...x.a })), gets: gets.map((x) => ({ ...x.a })) } };
}

const worthOf = (st: LeagueState, d: Deal): NonNullable<CardView['values']> => ({ gives: d.gives.map((a) => valueOf(st, a)), gets: d.gets.map((a) => valueOf(st, a)) });

/** A card of a message: its lines as said, the deal, the offer's id and where the offer stands (for an offer's own card). */
export function cardView(st: LeagueState, card: TradeCard, state: CardView['state'] = null): CardView {
  const back = state === 'lapsed' || state === 'declined' ? again(st, card) : undefined;
  // An offer on the table says what each piece is worth and what we know of the prospects in it.
  const kids = state === 'open' ? kidsOf(st, [...card.deal.gives, ...card.deal.gets]) : [], priced = state === 'open' && !stale(st, card.deal);
  return { ...(priced ? { values: worthOf(st, card.deal) } : {}), ...(kids.length === 0 ? {} : { kids }), ...(back === undefined ? {} : { again: back }), ...(state === null && stale(st, card.deal) ? { stale: true as const } : {}), gives: card.gives.slice(), gets: card.gets.slice(), deal: { from: card.deal.from, to: card.deal.to, gives: card.deal.gives.map((a) => ({ ...a })), gets: card.deal.gets.map((a) => ({ ...a })) }, ...(card.offer === undefined ? {} : { offer: card.offer }), state };
}

/** A piece's words; a pick of the draft in hand says its number once the lottery is known ("Pick 22 · 2027 1st (DAL)"). */
function pieceText(st: LeagueState, a: Asset): string {
  const d = st.draft, text = assetText(st, a);
  if (a.kind !== 'pick' || d === undefined || d === null || d.done || d.year !== a.year || lotteryShown(d) < d.lottery.length) return text;
  const at = d.picks.find((k) => k.round === a.round && (k.from ?? k.club) === a.original);
  return at === undefined ? text : `Pick ${at.overall} \u00B7 ${text}`;
}

/** A card made of a deal as it reads today (for what no message carries, in a league without talk). */
export function cardOfDeal(st: LeagueState, deal: Deal, state: CardView['state'] = null): CardView {
  const card = cardView(st, { deal, gives: deal.gives.map((a) => pieceText(st, a)), gets: deal.gets.map((a) => pieceText(st, a)) }, state);
  if (state === 'open' && stale(st, deal)) card.stale = true;
  if (!card.stale && state === null) card.values = worthOf(st, deal);
  return card;
}

/** A GM's message as the page shows it: his words (the AI's when kept), and the ask while the AI has not written it. */
export function saidLine(st: LeagueState, m: Message): SaidLine {
  const gm = gmFrom(st, m.who);
  const ask = gmPromptOf(st, m);
  return { id: m.id, who: gm?.name ?? m.who, text: m.ai ?? m.text, ask };
}

// ---------------------------------------------------------------------------------------------------------------------
// The AI's prompt for a GM's line
// ---------------------------------------------------------------------------------------------------------------------

const ROUND_WORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** A card line in words: a pick "2028 3rd (TOR)" as "a third-round pick in 2028 (Toronto Maple Leafs pick)"; a man's name as it is. */
function lineWords(st: LeagueState, line: string): string {
  const m = /^(\d{4}) (\d)(?:st|nd|rd|th) \(([A-Z]+)\)$/.exec(line);
  return m === null ? line : `a ${ROUND_WORD[Number(m[2]) - 1] ?? 'late'}-round pick in ${m[1]} (${nameOfTeam(st, m[3]!)} pick)`;
}
const WANT_WORD: Record<string, string> = {
  'A 1st': 'a first-round pick', 'A 2nd': 'a second-round pick', 'A pick': 'a pick', 'A young F': 'a young forward', 'A young D': 'a young defenceman', 'A goalie': 'a goalie', 'Cap space': 'cap room', Anything: 'anything',
};
/** The engine's reasons in plain words, from his side of the phone. */
const WHY: Record<string, string> = {
  'Not enough': 'what he offered is not enough for what he asked for',
  'Nothing in it for us': 'the deal does nothing for your team',
  'Not for sale': 'your team is keeping that player',
  'Not today': 'the other general manager already put this same deal to your team today and your team turned it down; nothing has changed',
  'No fit': 'you would move that player, but nothing he has makes a deal',
  'He will not waive': 'the player has a clause and will not agree to go',
  'His contract is ending': "the player's contract is ending",
  'Cannot go straight back': 'the player cannot go straight back to the team he came from',
  'Window closed': 'trades are closed right now',
};

/** The facts a GM's line is written from; null when the AI is not to be asked (a scout's message, a line already kept, a message with no key, a deal that cannot be found). */
export function gmFactsOf(st: LeagueState, m: Message): GmFacts | null {
  if (m.from !== 'them' || m.ai !== undefined || m.k === undefined || !isGmKind(m.kind)) return null;
  const gm = gmFrom(st, m.who);
  if (gm === null) return null;
  // A lapsed or declined offer's line is not asked for (an open or accepted one may be).
  if (m.kind === 'offer') { const c = cardState(st, m); if (c === 'lapsed' || c === 'declined') return null; }
  const thread = threadOf(st, m.who);
  // Today's direction and needs only for a line said today (its key's stamp is today's trade stamp).
  const today = m.k.split('|')[1] === String(tradeStamp(st)) && m.date === talkToday(st) && (m.off === true) === (st.offseason !== null);
  const words = (c: TradeCard, side: 'gives' | 'gets'): string[] => c[side].map((x, i) => {
    const a = c.deal[side][i];
    const share = a?.kind === 'player' && a.keep ? ' (' + Math.round(a.keep * 100) + '% retained by sender)' : '';
    return lineWords(st, x) + share;
  });
  const base: Omit<GmFacts, 'deal'> = {
    name: gm.name, team: nameOfTeam(st, gm.team), direction: today ? DIRECTION_WORD[directionIn(st, gm.team)] ?? '' : null, needs: today ? needsOf(st, gm.team).map((n) => NEED_WORD[n] ?? n) : [],
    with: nameOfTeam(st, st.userClub), kind: m.kind, meant: m.text,
    before: thread.filter((x) => x.id < m.id && x.text !== '').slice(-6).map((x) => ({ him: x.from === 'them', text: x.ai ?? x.text })),
  };
  const fromHis = (c: TradeCard): { ours: string[]; yours: string[] } => ({ ours: words(c, 'gives'), yours: words(c, 'gets') });
  const fromMine = (c: TradeCard): { ours: string[]; yours: string[] } => ({ ours: words(c, 'gets'), yours: words(c, 'gives') });
  const why = (r: string | undefined): string | null => (r === undefined ? null : WHY[r] ?? r.toLowerCase());
  if (m.kind === 'offer') {
    const c = m.cards?.[0];
    return c === undefined ? null : { ...base, deal: fromHis(c) };
  }
  if (m.kind === 'answer') {
    // His answer to a proposal (the GM's card, the message before) or his thanks for an offer taken (that offer's card).
    const done = m.k.split('|')[2] === 'done';
    const offerId = done ? Number(m.k.split('|')[3]) : undefined;
    const source = done ? thread.find((x) => x.kind === 'offer' && x.cards?.[0]?.offer === offerId) : thread.filter((x) => x.kind === 'proposal' && x.id < m.id).pop();
    const card = source?.cards?.[0];
    if (card === undefined) return null;
    const extra = m.cards?.[0];
    const counter = extra === undefined ? null : words(extra, 'gives').slice(card.gives.length).join('; ') || null;
    return { ...base, ...(done ? { taken: true as const } : {}), deal: done ? fromHis(card) : fromMine(card), decided: { yes: m.yes === true, why: m.yes === true ? null : why(m.reason), counter } };
  }
  if (m.kind === 'packages') {
    const packages = (m.cards ?? []).map(fromMine);
    // The man he asked about is on the GM's own question before his answer.
    const about = (m.about ?? thread.filter((x) => x.kind === 'ask' && x.id < m.id && x.about !== undefined).pop()?.about)?.name;
    return { ...base, deal: null, ...(about === undefined ? {} : { about }), ...(m.yes === true ? { packages } : { decided: { yes: false, why: why(m.reason), counter: null } }) };
  }
  // moving
  return { ...base, deal: null, moving: (m.men ?? []).map((x) => ({ name: x.name, wants: WANT_WORD[x.wants] ?? x.wants.toLowerCase() })) };
}

/** The prompt that asks the AI for one GM's line, with the key it will be kept under; null when it is not to be asked. */
export function gmPromptOf(st: LeagueState, m: Message): { k: string; prompt: string } | null {
  const f = gmFactsOf(st, m);
  return f === null || m.k === undefined ? null : { k: m.k, prompt: promptForGm(f) };
}

// ---------------------------------------------------------------------------------------------------------------------
// The Trades page
// ---------------------------------------------------------------------------------------------------------------------

/** The date the window ends, "Mar 5", and the days left to it; null outside the season's window. */
export function windowOf(st: LeagueState): { deadline: string | null; daysLeft: number | null } {
  if (st.trade === undefined || st.offseason !== null || !tradeOpen(st)) return { deadline: null, daysLeft: null };
  const last = deadlineDay(st);
  return { deadline: monthDay(addDays(st.start, last)), daysLeft: Math.max(0, last - todayOf(st)) };
}

/** An offer's clock as the page reads it: the date in the season, "Today" or the days left in the summer. */
function untilOf(st: LeagueState, until: number): string {
  if (st.offseason === null) return monthDay(addDays(st.start, until));
  const left = until - tradeStamp(st);
  return left <= 0 ? 'Today' : left === 1 ? '1 day' : `${left} days`;
}

/** The days an offer still waits as a number (0: today), counted the way `untilOf` counts them. */
export function leftOf(st: LeagueState, until: number): number {
  return Math.max(0, until - (st.offseason === null ? todayOf(st) : tradeStamp(st)));
}

const STEP_WORD: Record<NonNullable<TradeRecord['step']>, string> = { season: '', draft: 'Draft', resign: 'Re-signing', fa: 'Free agency', close: 'Summer' };
export const listOf = (assets: MovedAsset[]): string =>
  assets.length === 0 ? 'future considerations' : assets.map((m) => (m.kind === 'pick' ? m.text.replace(/ \([^)]*\)$/, '') : m.keep !== undefined ? `${m.text} (${Math.round(m.keep * 100)}% kept)` : m.text)).join(', ');

/** The league's trades still on record, newest first. A summer's trades all share one calendar date, so a summer trade reads as the step of the summer it was made in. */
function recentOf(st: LeagueState): TradesView['recent'] {
  return tradesOrThrow(st).done.slice().reverse().map((r) => ({
    date: r.step === undefined || r.step === 'season' ? monthDay(r.date) : STEP_WORD[r.step],
    sides: [
      { team: r.from, name: nameOfTeam(st, r.from), receives: listOf(r.gets), pieces: r.gets.map((x) => ({ ...x })) },
      { team: r.to, name: nameOfTeam(st, r.to), receives: listOf(r.gives), pieces: r.gives.map((x) => ({ ...x })) },
    ],
    text: `${nameOfTeam(st, r.from)} trade ${listOf(r.gives)} to ${nameOfTeam(st, r.to)} for ${listOf(r.gets)}`,
  }));
}

/** The GM's own kept contracts against the three a team may carry. */
function keptUsed(st: LeagueState): number {
  const first = firstSeasonOf(st);
  return (clubOf(st, st.userClub).deadMoney ?? []).filter((d) => d.kept === true && d.through >= first).length;
}

/** One offer made to the GM, with the words it came with. */
export function offerRow(st: LeagueState, o: TradeOffer): OfferRow {
  const gm = gmOf(st, o.from);
  const said = threadOf(st, gm.id).find((m) => m.kind === 'offer' && m.cards?.[0]?.offer === o.id);
  return {
    id: o.id, from: o.from, fromName: nameOfTeam(st, o.from), gm: gm.name,
    card: { ...cardOfDeal(st, o.deal, 'open'), offer: o.id, left: leftOf(st, o.until) }, until: untilOf(st, o.until), said: said === undefined ? null : saidLine(st, said),
    ...(toAsk(st, o.deal).length > 0 ? { ask: true as const } : {}),
  };
}

export function tradesView(st: LeagueState, withTeam: string | null): TradesView {
  const trade = tradesOrThrow(st);
  if (withTeam === st.userClub) throw new Error('Your team');
  if (withTeam !== null) clubOf(st, withTeam);
  const open = tradeOpen(st);
  const win = windowOf(st);
  const offers = offersNow(st).map((o) => offerRow(st, o));
  const blocks: TradesView['blocks'] = [];
  const totals = seasonOf(st);
  for (const c of st.clubs) {
    if (c.id === st.userClub) continue;
    for (const e of blockOf(st, c.id)) {
      const p = c.players.find(x => x.id === e.id)!;
      const row = playerRow(st, c, p, totals.get(p.id));
      blocks.push({ team: c.id, id: p.id, name: p.name, line: row.sub, wants: e.wants, row });
    }
  }
  return {
    open, deadline: win.deadline, daysLeft: win.daysLeft,
    mine: tradeTeam(st, st.userClub), other: withTeam === null ? null : tradeTeam(st, withTeam),
    teams: st.clubs.filter((c) => c.id !== st.userClub).map((c) => ({ id: c.id, name: c.name, space: upperFor(st) - capNext(st, c.id), direction: DIRECTION_WORD[directionIn(st, c.id)] ?? '' })),
    standing: Object.fromEntries(standings(st).map((r) => [r.club, { record: `${r.w}-${r.l}-${r.otl}`, rank: r.leagueRank }])),
    offers, myBlock: blockOf(st, st.userClub).map((e) => e.id), blocks, recent: recentOf(st),
    kept: { used: keptUsed(st), max: TUNING.trade.deal.kept as 3 },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// What a deal comes to
// ---------------------------------------------------------------------------------------------------------------------

const clauseOf = (st: LeagueState, p: LeaguePlayer): string | null => {
  const c = p.contract;
  if (c === null) return null;
  const y = c.years.find((x) => x.season === firstSeasonOf(st));
  return y !== undefined ? y.clause : c.clause;
};

export function dealCheck(st: LeagueState, deal: Deal): DealCheck {
  tradesOrThrow(st);
  const a = clubOf(st, deal.from), b = clubOf(st, deal.to);
  const rows = { gives: deal.gives.map((x) => markOf(st, x, deal.from)), gets: deal.gets.map((x) => markOf(st, x, deal.to)) };
  const sum = (r: RowMark[]): number => r.reduce((s, x) => s + x.value, 0);
  const hitOf = (x: Asset, owner: ClubState): number => {
    if (x.kind !== 'player') return 0;
    const c = owner.players.find((p) => p.id === x.id)?.contract;
    return c === null || c === undefined ? 0 : Math.round(c.capHit * (1 - (x.keep ?? 0)));
  };
  // What leaves a team's cap with a man is his hit less the share it keeps (which stays as dead money); what arrives is his hit less that share.
  const out = new Map<string, number>([[a.id, deal.gives.reduce((s, x) => s + hitOf(x, a), 0)], [b.id, deal.gets.reduce((s, x) => s + hitOf(x, b), 0)]]);
  const into = new Map<string, number>([[a.id, out.get(b.id)!], [b.id, out.get(a.id)!]]);
  const capOf = (id: string): number => capNext(st, id) + (id === st.userClub && st.market !== undefined ? gmHeld(st) : 0);
  const cap = (id: string): [number, number] => [capOf(id), capOf(id) - out.get(id)! + into.get(id)!];
  const clause: DealCheck['clause'] = [];
  for (const [assets, owner, to] of [[deal.gives, a, b], [deal.gets, b, a]] as const) {
    for (const x of assets) {
      if (x.kind !== 'player') continue;
      const p = owner.players.find((q) => q.id === x.id);
      const c = p === undefined ? null : clauseOf(st, p);
      if (p === undefined || c === null) continue;
      const word = c === 'NMC' ? 'No-move' : c === 'NTC' ? 'No-trade' : `No-trade list · ${to.name} ${noGo(st, p).includes(to.id) ? 'is' : 'is not'} on it`;
      if (owner.id === st.userClub) {
        const stand = clauseStand(st, p, to.id), would = stand !== 'no' ? [] : [...new Set((st.trade?.asked ?? []).filter((a) => a.id === p.id && a.season === st.season).flatMap((a) => a.would ?? []))];
        clause.push({ id: p.id, name: p.name, text: word, mine: true, ...(stand === 'ask' ? { ask: true as const } : { yes: stand !== 'no' }), ...(would.length === 0 ? {} : { would }) });
      } else clause.push({ id: p.id, name: p.name, text: word, yes: waives(st, p, to.id) });
    }
  }
  return { give: sum(rows.gives), get: sum(rows.gets), rows, problem: cannotTrade(supposeYes(st, deal), deal), cap: { mine: cap(st.userClub), other: cap(st.userClub === deal.from ? deal.to : deal.from) }, clause };
}

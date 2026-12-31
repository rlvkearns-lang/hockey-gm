/**
 * The other teams' GMs as people: each has a name and a light way of talking, worked out from the league's seed and his team (nothing of him is stored), and a Talk thread
 * (`gm:<team>`) where his calls with offers, the GM's proposals and questions, and his answers are written. The engine decides what is true (the deal, his answer and its reason,
 * what a man would take, who he would move); this file only says it, in his words from `gm-bits.ts`, with each trade as a card that keeps the names of its pieces as they were.
 * Every choice is a hash of the seed and the message; nothing draws from `Math.random` or the clock. A league without `talk` gets the engine's result with nothing said.
 */
import { streamOf } from './growth';
import { GM_BITS, ME_BITS, gmLines, type GmKey, type GmTone } from './gm-bits';
import { drawNameFrom, poolFor } from './names';
import { fill, slotsOk, unit } from './scout-note';
import { say, threadOf, type Message, type PersonId, type TradeCard } from './talk';
import { assetText, cannotTrade, tradeOpen, tradeStamp } from './trade';
import { blockOf, dealKey, heldFor, whatItTakes, wontSell } from './trade-ai';
import { answerOffer, offersNow, ownOffer, proposeTrade } from './trade-gm';
import { directionIn, needsOf } from './trade-value';
import { TUNING } from './tuning';
import type { Answer, Asset, Deal, LeagueState, TradeOffer } from './types';
import { hashString } from './util';

const G = TUNING.talk.gm;

export type Gm = { id: PersonId; team: string; name: string; talk: { words: 1 | 2 | 3; tone: 'dry' | 'even' | 'warm' } };
export const gmId = (team: string): PersonId => `gm:${team}`;

// ---------------------------------------------------------------------------------------------------------------------
// Who he is
// ---------------------------------------------------------------------------------------------------------------------

/** One of `list` by its share (the list's order is the tie order). */
function byShare<X>(r: () => number, list: readonly X[], share: (x: X) => number): X {
  const total = list.reduce((s, x) => s + share(x), 0);
  let u = r() * total;
  for (const x of list) { u -= share(x); if (u < 0) return x; }
  return list[list.length - 1]!;
}

let made: { key: string; gms: Map<string, Gm> } | null = null;

/**
 * Every team's GM, the GM's own team's seat too (so a man's name does not hang on which team the GM runs): teams in id order, each from its own stream (`gm:<team>`): his way of
 * talking first, then his name, not one of the scouts' or of a GM drawn before him.
 */
function allGms(st: LeagueState): Map<string, Gm> {
  const ids = st.clubs.map((c) => c.id).sort();
  const scouts = (st.scouts ?? []).map((s) => s.name);
  const key = `${st.seed}|${ids.join(',')}|${scouts.join(',')}`;
  if (made !== null && made.key === key) return made.gms;
  const taken = new Set(scouts);
  const gms = new Map<string, Gm>();
  const tones = Object.entries(G.tone) as [GmTone, number][];
  for (const team of ids) {
    const r = streamOf(st.seed, gmId(team), 'gm');
    const words = (byShare(r, [0, 1, 2], (i) => G.words[i]!) + 1) as 1 | 2 | 3;
    const tone = byShare(r, tones, (t) => t[1])[0];
    const name = drawNameFrom(r, poolFor(byShare(r, G.names, (n) => n[1])[0]), taken);
    taken.add(name);
    gms.set(team, { id: gmId(team), team, name, talk: { words, tone } });
  }
  made = { key, gms };
  return gms;
}

/** The GM of a team other than the GM's own. Throws `No such team`, and `Your team` for the GM's own. */
export function gmOf(st: LeagueState, team: string): Gm {
  if (team === st.userClub) throw new Error('Your team');
  const gm = allGms(st).get(team);
  if (gm === undefined) throw new Error('No such team');
  return gm;
}

/** The GM a thread belongs to; null when `who` is not another team's GM. */
export function gmFrom(st: LeagueState, who: PersonId): Gm | null {
  if (!who.startsWith('gm:')) return null;
  const team = who.slice(3);
  return team === st.userClub ? null : allGms(st).get(team) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// His words
// ---------------------------------------------------------------------------------------------------------------------

const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A bank line as a pattern of what was said with it, as a whole piece of a message (at its start or after a sentence's end): its slots read as words of one sentence. */
const patternOf = (t: string): RegExp => new RegExp(`(?:^|[.?!] )${esc(t).replace(/\\\{\w+\\\}/g, '[^.?!]+?')}(?= |$)`);
/** The words of four letters or more, for keeping two lines of one message from saying the same word. */
const bigWords = (t: string): Set<string> => new Set(t.toLowerCase().match(/[a-z']{4,}/g) ?? []);

/** Words of one family: two pieces of one message do not both say one (a thanks and its answer, "Thanks." ... "Pleasure."). */
const FAMILIES: readonly RegExp[] = [/\b(thanks|thank|pleasure)\b/i];
/** Whether `line` may be said in a message that already says `rest`: no big word of both (the names in `names` aside), no family of both. */
export function piecesApart(rest: string, line: string, names: readonly string[] = []): boolean {
  const own = (t: string): Set<string> => { const w = bigWords(t); for (const n of names) for (const x of bigWords(n)) w.delete(x); return w; };
  const used = own(rest);
  return ![...own(line)].some((w) => used.has(w)) && !FAMILIES.some((f) => f.test(rest) && f.test(line));
}

/** One piece of a message: a bank key and its slots; `must` pieces are said whatever his number of pieces. */
export type Part = { key: GmKey; slots?: Record<string, string>; must?: true };

const partCache = new Map<string, string[]>();

/**
 * His own lines of a key: of each list of the bank (its `any` lines and his tone's own) a share `TUNING.talk.gm.part` of it, never fewer than 2 (all of a shorter list), drawn for him on its
 * own stream (`gm:part:<key>:<list>`, the seed and his id) and kept in the bank's order. Fixed for him for good; nothing is stored. Two GMs rarely share a sentence.
 */
export function gmPart(st: LeagueState, team: string, key: GmKey): string[] {
  const gm = allGms(st).get(team);
  if (gm === undefined) throw new Error('No such team');
  const tone = gm.talk.tone;
  const k = `${st.seed}|${team}|${tone}|${key}`;
  const known = partCache.get(k);
  if (known !== undefined) return known.slice();
  const bank = GM_BITS[key] as { any: readonly string[] } & Partial<Record<GmTone, readonly string[]>>;
  const out: string[] = [];
  for (const [name, list] of [['any', bank.any], [tone, bank[tone]]] as const) {
    if (list === undefined) continue;
    const n = Math.min(list.length, Math.max(2, Math.round(G.part * list.length)));
    const r = streamOf(st.seed, gm.id, `gm:part:${key}:${name}`);
    const idx = list.map((_, i) => i);
    for (let i = 0; i < n; i++) { const j = i + Math.floor(r() * (idx.length - i)); [idx[i], idx[j]] = [idx[j]!, idx[i]!]; }
    for (const i of idx.slice(0, n).sort((a, b) => a - b)) out.push(list[i]!);
  }
  partCache.set(k, out);
  return out.slice();
}

/**
 * One line of a key for him, from his own part of the bank (`gmPart`; the whole bank only when no line of his part fits the slots): not one he has said in this thread while another line
 * has not been (the lines said least often there), not sharing a big word with `apart` (the rest of the message: such a line is passed over, and none is said when every line would), drawn
 * by a hash of `salt`. Null when nothing fits.
 */
function lineOf(said: readonly string[], key: GmKey, tone: GmTone, own: readonly string[], slots: Record<string, string>, salt: string, apart: string | null): string | null {
  const names = Object.values(slots);
  let pool = own.filter((t) => slotsOk(t, slots));
  if (pool.length === 0) pool = gmLines(key, tone).filter((t) => slotsOk(t, slots));
  if (apart !== null) pool = pool.filter((t) => piecesApart(apart, fill(t, slots), names));
  if (pool.length === 0) return null;
  const count = pool.map((t) => { const re = patternOf(t); return said.filter((x) => re.test(x)).length; });
  const least = Math.min(...count);
  const fresh = pool.filter((_, i) => count[i] === least);
  return fill(fresh[Math.floor(unit(hashString(salt)) * fresh.length)]!, slots);
}

/**
 * His message from its pieces: his usual number of them (`talk.words`), one fewer some of the time (`TUNING.talk.gm.fewer`), never fewer than the `must` ones; the `must` pieces
 * first chosen, then the others in order while there is room; said in the order given. The draws are hashes of the seed, him, the message's key and `about` (what the message is
 * about: a deal's key, so two deals the same day are not said alike).
 */
export function compose(st: LeagueState, gm: Gm, k: string, parts: Part[], about = ''): string {
  const said = threadOf(st, gm.id).filter((m) => m.from === 'them').map((m) => m.text);
  const base = `${st.seed}|${gm.id}|${k}|${about}`;
  const n = Math.max(1, gm.talk.words - (unit(hashString(`${base}|n`)) < G.fewer ? 1 : 0));
  const out: (string | null)[] = parts.map(() => null);
  const apart = (): string | null => { const s = out.filter((x) => x !== null).join(' '); return s === '' ? null : s; };
  const own = (p: Part): string[] => gmPart(st, gm.team, p.key);
  parts.forEach((p, i) => { if (p.must === true) out[i] = lineOf(said, p.key, gm.talk.tone, own(p), p.slots ?? {}, `${base}|${i}`, null); });
  let have = out.filter((x) => x !== null).length;
  parts.forEach((p, i) => {
    if (p.must === true || have >= n) return;
    const t = lineOf(said, p.key, gm.talk.tone, own(p), p.slots ?? {}, `${base}|${i}`, apart());
    if (t !== null) { out[i] = t; have++; }
  });
  return out.filter((x) => x !== null).join(' ');
}

/** The GM's own question: a line of `ME_BITS` not said in this thread while another has not been. */
export function myLine(st: LeagueState, who: PersonId, list: readonly string[], slots: Record<string, string>): string {
  const said = threadOf(st, who).filter((m) => m.from === 'me').map((m) => m.text);
  const count = list.map((t) => { const re = patternOf(t); return said.filter((x) => re.test(x)).length; });
  const least = Math.min(...count);
  const fresh = list.filter((_, i) => count[i] === least);
  return fill(fresh[Math.floor(unit(hashString(`${st.seed}|${who}|me|${st.talk?.next ?? 0}`)) * fresh.length)]!, slots);
}

/** The facts key of a message of his: the trade day, what it is, and the message's id to come (also the salt of its words). */
export const keyOf = (st: LeagueState, what: string): string => `trade|${tradeStamp(st)}|${what}|${st.talk?.next ?? 0}`;

// ---------------------------------------------------------------------------------------------------------------------
// The facts a line may use
// ---------------------------------------------------------------------------------------------------------------------

export const lastOf = (name: string): string => name.slice(name.indexOf(' ') + 1);
/** A man's or a prospect's full name as the league has it today; undefined for a pick or a man no longer in the league. */
export function nameOf(st: LeagueState, a: Asset): string | undefined {
  if (a.kind === 'pick') return undefined;
  if (a.kind === 'prospect') return st.prospects?.find((p) => p.id === a.id)?.name;
  for (const c of st.clubs) { const p = c.players.find((q) => q.id === a.id); if (p !== undefined) return p.name; }
  return undefined;
}
/** The last name of the first man of a side (a player before a prospect). */
function lastIn(st: LeagueState, side: Asset[]): string | undefined {
  const a = side.find((x) => x.kind === 'player') ?? side.find((x) => x.kind === 'prospect');
  const n = a === undefined ? undefined : nameOf(st, a);
  return n === undefined ? undefined : lastOf(n);
}
const ONES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
/** A first-round pick as they say it: "fourteen", "twenty-two". */
const numberWord = (n: number): string => (n < 20 ? ONES[n - 1]! : `${n < 30 ? 'twenty' : 'thirty'}${n % 10 === 0 ? '' : `-${ONES[(n % 10) - 1]}`}`);
const ROUNDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** A pick as `speaker` says it: "our third" (his team's own), "your second" (the GM's team's own), "a fourth"; "in 2028" after it when it is not the next draft. */
export function pickSaid(st: LeagueState, a: Extract<Asset, { kind: 'pick' }>, speaker: string): string {
  const whose = a.original === speaker ? 'our' : a.original === st.userClub ? 'your' : 'a';
  const next = Math.min(...(st.trade?.picks ?? []).map((p) => p.year));
  return `${whose} ${ROUNDS[a.round - 1] ?? 'late'}${a.year > next ? ` in ${a.year}` : ''}`;
}
const firstPick = (side: Asset[]): Extract<Asset, { kind: 'pick' }> | undefined => side.find((a): a is Extract<Asset, { kind: 'pick' }> => a.kind === 'pick');
const groupOf = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');
const NEED: Record<string, GmKey> = { F1: 'needF', F2: 'needF', D1: 'needD', D2: 'needD', G1: 'needG', G2: 'needG', picks: 'needPicks' };
/** His team's first need as a bank key; null when it has none. */
export const needOf = (st: LeagueState, team: string): GmKey | null => { const n = needsOf(st, team)[0]; return n === undefined ? null : NEED[n]!; };
/** The piece saying a need; "we're getting younger" (`{young}`) only from a team that is rebuilding or retooling. Exported for its test. */
export function needPart(st: LeagueState, team: string, key: GmKey): Part {
  const d = directionIn(st, team);
  return d === 'rebuilding' || d === 'retooling' ? { key, slots: { young: '' } } : { key };
}

/** A card of the deal as it reads today. */
export function cardOf(st: LeagueState, deal: Deal, offer?: number): TradeCard {
  const copy = (side: Asset[]): Asset[] => side.map((a) => ({ ...a }));
  return { deal: { from: deal.from, to: deal.to, gives: copy(deal.gives), gets: copy(deal.gets) }, gives: deal.gives.map((a) => assetText(st, a)), gets: deal.gets.map((a) => assetText(st, a)), ...(offer === undefined ? {} : { offer }) };
}

// ---------------------------------------------------------------------------------------------------------------------
// He calls
// ---------------------------------------------------------------------------------------------------------------------

/**
 * What his call is: his team moving salary (it gets nothing back and sends a man), buying (a man comes to it, none goes), selling (a man goes, none comes), a swap (men both ways), or
 * a deal with no man in it.
 */
function callOf(st: LeagueState, deal: Deal, floor?: number): Part[] {
  if (floor !== undefined) {
    const num: Record<string, string> = floor <= 32 ? { num: numberWord(floor) } : {};
    const pk = st.draft?.picks.find((x) => x.overall === floor);
    const up = !deal.gives.some((a) => a.kind === 'pick' && a.year === st.draft?.year && a.round === pk?.round && a.original === (pk.from ?? pk.club));
    return [{ key: up ? 'moveUp' : 'moveDown', must: true, slots: num }, { key: 'floorClose' }];
  }
  const sends = deal.gives.some((a) => a.kind === 'player'), takes = deal.gets.some((a) => a.kind === 'player');
  const his = lastIn(st, deal.gives), yours = lastIn(st, deal.gets);
  const pick = firstPick(deal.gives);
  const need = needOf(st, deal.from);
  const wanted = deal.gets.find((a) => a.kind === 'player');
  const man = wanted === undefined ? undefined : st.clubs.find((c) => c.id === st.userClub)?.players.find((p) => p.id === wanted.id);
  // His need is said with a call for a man only when the man fills it; with a sale only when what he wants is picks.
  const fits = man !== undefined && need !== null && need !== 'needPicks' && need === NEED[`${groupOf(man.position)}1`];
  const close: Part = { key: 'close' };
  if (deal.gets.length === 0 && sends && his !== undefined) return [{ key: 'salary', must: true, slots: pick === undefined ? { last: his } : { last: his, pick: pickSaid(st, pick, deal.from) } }, close];
  // "For one of ours" only when one man of his goes.
  const one: Record<string, string> = deal.gives.filter((a) => a.kind === 'player').length === 1 ? { one: '' } : {};
  if (sends && takes && yours !== undefined) return [{ key: 'swap', must: true, slots: { last: yours, ...one } }, ...(fits ? [needPart(st, deal.from, need!)] : []), close];
  if (takes && yours !== undefined) return [{ key: 'buy', must: true, slots: { last: yours } }, ...(fits ? [needPart(st, deal.from, need!)] : []), close];
  if (sends && his !== undefined) return [{ key: 'sell', must: true, slots: { last: his } }, ...(need === 'needPicks' ? [needPart(st, deal.from, need)] : []), close];
  return [{ key: 'other', must: true }, close];
}

/** His call with an offer to the GM: an `offer` message in his thread with the trade as a card (`offer` its id) and the three choices. `tradeDay` says each offer it makes. */
export function offerSaid(st: LeagueState, offer: TradeOffer): LeagueState {
  if (st.talk === undefined) return st;
  const gm = gmOf(st, offer.from);
  const k = keyOf(st, `offer|${offer.id}`);
  return say(st, {
    who: gm.id, from: 'them', kind: 'offer', k, text: compose(st, gm, k, callOf(st, offer.deal, offer.pick), dealKey(offer.deal)), cards: [cardOf(st, offer.deal, offer.id)],
    choices: [{ key: 'accept', label: 'Accept' }, { key: 'decline', label: 'Decline' }, { key: 'work', label: 'Work on it' }],
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The GM proposes
// ---------------------------------------------------------------------------------------------------------------------

/** His man the GM asked for whom his team will not move (the first such one; else the first man asked for). */
function keptMan(st: LeagueState, deal: Deal): string | undefined {
  const keep = wontSell(st, deal.to);
  const a = deal.gets.find((x) => x.kind !== 'pick' && (keep.has(x.id) || heldFor(st, x.id)));
  const n = a === undefined ? undefined : nameOf(st, a);
  return n === undefined ? lastIn(st, deal.gets) : lastOf(n);
}

/** His answer's pieces for the engine's answer; null for a reason he does not say (a rule's). */
function answerParts(st: LeagueState, deal: Deal, a: Answer): Part[] | null {
  if (a.yes) { const got = lastIn(st, deal.gets); return [{ key: 'yes', must: true }, { key: 'after', ...(got === undefined ? {} : { slots: { last: got } }) }]; }
  const retry: Part = { key: 'retry' };
  if (a.reason === 'Not enough' && a.counter !== undefined) {
    const c = a.counter;
    const slot: Part = c.kind === 'pick' ? { key: 'counterPick', slots: { pick: pickSaid(st, c, deal.to) } } : { key: 'counterMan', slots: { last: lastOf(nameOf(st, c) ?? '') } };
    return [{ key: 'Not enough' }, { ...slot, must: true }];
  }
  if (a.reason === 'Not enough') return [{ key: a.reason, must: true }, { key: 'retryMore' }];
  if (a.reason === 'Nothing in it for us') return [{ key: a.reason, must: true }, retry];
  if (a.reason === 'Not today') return [{ key: 'Not today', must: true }];
  if (a.reason === 'Not for sale') { const man = keptMan(st, deal); return man === undefined ? null : [{ key: 'Not for sale', must: true, slots: { last: man } }, { key: 'elsewhere' }]; }
  return null;
}

/**
 * The GM's deal put to the other team (`proposeTrade`), said in that GM's thread: the GM's `proposal` with the deal as a card, then his `answer` (`yes`, `reason` on a no, and a
 * card of the deal with his counter added to what the GM gives when he has one). A deal a rule forbids (`cannotTrade`'s words, the window) is not said: the answer comes back as
 * it is; a deal that is one of his open offers is accepted as the offer (`answerOfferTalk`). "Not today" is said once a day in a thread: a second one the same day adds no message. Throws what `proposeTrade` throws.
 */
export function proposeTalk(st: LeagueState, deal: Deal): { state: LeagueState; answer: Answer } {
  // His own offer sent back reads as pressing Accept on it: his offer message accepted and his short `done` line, no second card.
  if (deal.from === st.userClub && st.trade !== undefined) {
    const own = ownOffer(st, deal);
    if (own !== undefined) return { state: answerOfferTalk(st, own.id, true), answer: { yes: true } };
  }
  const r = proposeTrade(st, deal);
  const a = r.answer;
  if (st.talk === undefined || (!a.yes && cannotTrade(st, deal) !== null)) return r;
  const gm = gmOf(st, deal.to);
  const stamp = tradeStamp(st);
  if (!a.yes && a.reason === 'Not today' && threadOf(st, gm.id).some((m) => m.kind === 'answer' && m.reason === 'Not today' && m.k?.startsWith(`trade|${stamp}|`) === true)) return r;
  const parts = answerParts(st, deal, a);
  if (parts === null) return r;
  const counter = !a.yes && a.counter !== undefined ? cardOf(st, { ...deal, gives: [...deal.gives, a.counter] }) : undefined;
  const card = cardOf(st, deal);
  let out = say(r.state, { who: gm.id, from: 'me', kind: 'proposal', text: '', cards: [card] });
  const k = keyOf(out, 'answer');
  out = say(out, {
    who: gm.id, from: 'them', kind: 'answer', k, text: compose(out, gm, k, parts, `${dealKey(deal)}|${a.yes ? 'yes' : a.reason}`), yes: a.yes,
    ...(a.yes ? {} : { reason: a.reason }), ...(counter === undefined ? {} : { cards: [counter] }),
  });
  return { state: out, answer: a };
}

// ---------------------------------------------------------------------------------------------------------------------
// The GM answers an offer
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Accepts or declines an offer (`answerOffer`); its message, when there is one, is picked (`accept` / `decline`) and read; on accept, after the trade is made, he says a short
 * `answer` with `yes`. A throw of `answerOffer` (a stale offer, the window, a rule) passes through with nothing said or picked.
 */
export function answerOfferTalk(st: LeagueState, offerId: number, accept: boolean): LeagueState {
  const offer = st.trade?.offers.find((o) => o.id === offerId);
  const next = answerOffer(st, offerId, accept);
  const t = next.talk;
  if (t === undefined || offer === undefined) return next;
  const who = gmId(offer.from);
  const at = t.messages.findIndex((m) => m.who === who && m.kind === 'offer' && m.cards?.[0]?.offer === offerId);
  let out = next;
  if (at >= 0) {
    const messages = t.messages.slice();
    messages[at] = { ...messages[at]!, picked: accept ? 'accept' : 'decline', read: true };
    out = { ...next, talk: { ...t, messages } };
  }
  if (!accept) return out;
  const gm = gmOf(st, offer.from);
  const got = lastIn(st, offer.deal.gives);
  const k = keyOf(out, `done|${offerId}`);
  return say(out, { who, from: 'them', kind: 'answer', k, yes: true, text: compose(out, gm, k, [{ key: 'done', must: true }, { key: 'after', ...(got === undefined ? {} : { slots: { last: got } }) }]) });
}

// ---------------------------------------------------------------------------------------------------------------------
// The GM asks
// ---------------------------------------------------------------------------------------------------------------------

/** The no's said when asked what a man would take: `whatItTakes`'s words for the team's choice and for a rule that bars the man himself. */
const ASKED_NO: ReadonlySet<string> = new Set(['Not for sale', 'No fit', 'He will not waive', 'His contract is ending', 'Cannot go straight back']);

/**
 * "What would it take?" for another team's man (`whatItTakes`): the GM's `ask` with `about`, then his `packages`: up to three cards and `yes`, or `yes: false` with `reason` the
 * words of the no and his lines for them: `Not for sale` (his team keeps the man), `No fit` (he would move him, but nothing the GM has makes a deal), `He will not waive`, `His contract is ending`, `Cannot go straight back` (a rule that bars the
 * man himself), `Window closed` (the window is shut, whatever `whatItTakes` says). Other words of `whatItTakes` (the GM's own roster room, cap, dressing numbers, tonight's game)
 * are not said: they come back for the page. Throws `Trades are off`, `Gone` (a man in no team), `Not his` (the GM's own man).
 */
export function askTalk(st: LeagueState, playerId: string, keep?: number): { state: LeagueState; packages: Deal[] | string } {
  if (st.trade === undefined) throw new Error('Trades are off');
  const team = st.clubs.find((c) => c.players.some((p) => p.id === playerId));
  if (team === undefined) throw new Error('Gone');
  if (team.id === st.userClub) throw new Error('Not his');
  const packages = whatItTakes(st, playerId, keep);
  if (packages === 'Not his') return { state: st, packages };
  const shut = typeof packages === 'string' && !tradeOpen(st);
  if (st.talk === undefined || (typeof packages === 'string' && !shut && !ASKED_NO.has(packages))) return { state: st, packages };
  const gm = gmOf(st, team.id);
  const name = team.players.find((p) => p.id === playerId)!.name;
  const slots = { last: lastOf(name) };
  const question = keep ? { last: `${slots.last} if you keep ${Math.round(keep * 100)}%` } : slots;
  let out = say(st, { who: gm.id, from: 'me', kind: 'ask', about: { id: playerId, name }, text: myLine(st, gm.id, ME_BITS.ask, question) });
  const k = keyOf(out, `packages|${playerId}`);
  if (typeof packages === 'string') {
    // Only the team's own no leaves room for "something else"; a rule's does not.
    const reason = shut ? 'Window closed' : packages;
    // After his team's no, ask elsewhere; after no fit, another deal or another way; a rule's no is said on its own.
    const parts: Part[] = reason === 'Not for sale' ? [{ key: reason, must: true, slots }, { key: 'elsewhere' }]
      : reason === 'No fit' ? [{ key: reason, must: true, slots }, { key: 'retryMore' }] : [{ key: reason as GmKey, must: true, slots }];
    out = say(out, { who: gm.id, from: 'them', kind: 'packages', k, yes: false, reason, text: compose(out, gm, k, parts) });
  } else {
    const parts: Part[] = [{ key: packages.length > 1 ? 'packages' : 'package', must: true, slots }, { key: 'close' }];
    out = say(out, { who: gm.id, from: 'them', kind: 'packages', k, yes: true, text: compose(out, gm, k, parts), cards: packages.map((d) => cardOf(st, d)) });
  }
  return { state: out, packages };
}

/** "Who are you moving?": the GM's `ask`, then his `moving` message with the first `TUNING.talk.gm.moving` men of his block (`blockOf`'s order; their names as said today) and his line; an empty block has its own. */
export function movingTalk(st: LeagueState, team: string): LeagueState {
  if (st.trade === undefined) throw new Error('Trades are off');
  const club = st.clubs.find((c) => c.id === team);
  if (club === undefined) throw new Error('No such team');
  const gm = gmOf(st, team);
  if (st.talk === undefined) return st;
  const block = blockOf(st, team);
  const men = block.slice(0, G.moving).map((e) => ({ id: e.id, name: club.players.find((p) => p.id === e.id)!.name, wants: e.wants }));
  let out = say(st, { who: gm.id, from: 'me', kind: 'ask', text: myLine(st, gm.id, ME_BITS.moving, {}) });
  const k = keyOf(out, 'moving');
  const need = needOf(st, team);
  const extra: Part[] = [...(need === null ? [] : [needPart(st, team, need)]), { key: 'close' }];
  const parts: Part[] = men.length === 0 ? [{ key: 'nothing', must: true }]
    : men.length === 1 ? [{ key: 'moving1', must: true, slots: { last: lastOf(men[0]!.name) } }, ...extra]
    : [{ key: block.length > men.length ? 'movingSome' : 'moving', must: true }, ...extra];
  return say(out, { who: gm.id, from: 'them', kind: 'moving', k, men, text: compose(out, gm, k, parts) });
}

// ---------------------------------------------------------------------------------------------------------------------
// A card's state
// ---------------------------------------------------------------------------------------------------------------------

/** Where an `offer` message's offer stands: `done` (taken), `declined`, `open` while it is among `offersNow`, else `lapsed`; null for any other message. */
export function cardState(st: LeagueState, m: Message): 'open' | 'done' | 'declined' | 'lapsed' | null {
  if (m.kind !== 'offer') return null;
  if (m.picked === 'accept') return 'done';
  if (m.picked === 'decline') return 'declined';
  if (m.picked === 'changed') return 'lapsed';
  const id = m.cards?.[0]?.offer;
  return id !== undefined && offersNow(st).some((o) => o.id === id) ? 'open' : 'lapsed';
}

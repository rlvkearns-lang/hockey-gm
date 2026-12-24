/**
 * The GM's re-signing talks (only in a league made with `market`): what an expiring man wants, his mood, what can be said to him, what he would take, and the answers
 * of the men who think overnight. A man's personality never leaves this package: `wantsOf` is for a view to read only after "wants" was said to him.
 * Streams: `market:wants:<want>`, `market:resignday:<season>`, `market:think:<season>:<day>`.
 */
import { playerTalkId, remember, say, type Memo } from './talk';
import { streamOf } from './growth';
import { personalityOf } from './makeup';
import { cannotSign, gmStanding, signTo, upperFor } from './market';
import { askOf, directionOf, groupOf, maxHitOf, preferredYears, worth } from './value';
import { TUNING } from './tuning';
import type { GivenClause, LeaguePlayer, LeagueState, MarketState, Mood, ResignTalk, Said, Terms, Want } from './types';

const M = TUNING.market;
const R = M.resign;

const marketOf = (st: LeagueState): MarketState => {
  if (st.market === undefined) throw new Error('The market is off');
  return st.market;
};
const isRfa = (p: LeaguePlayer): boolean => p.contract?.expiry === 'RFA';
export const clampMood = (x: number): Mood => Math.max(-2, Math.min(2, Math.round(x))) as Mood;

/** The two things he wants most this summer, the stronger first (ties by the order money, term, winning, staying). Hidden until "wants" is said to him. */
export function wantsOf(st: LeagueState, p: LeaguePlayer): [Want, Want] {
  const P = personalityOf(st.seed, p.id);
  const a = p.age;
  const n = (k: Want): number => streamOf(st.seed, p.id, 'market:wants:' + k)() - 0.5;
  const scores: [Want, number][] = [
    ['money', P.ego + 0.3 + n('money')],
    ['term', (a >= 26 && a <= 31 ? 0.7 : 0) + n('term')],
    ['winning', 0.5 * P.team + (a >= 30 ? 0.8 : a >= 27 ? 0.2 : -0.3) + n('winning')],
    ['staying', P.loyal + (a >= 30 ? 0.3 : 0) + n('staying')],
  ];
  scores.sort((x, y) => y[1] - x[1]);
  return [scores[0]![0], scores[1]![0]];
}

const wantsTerm = (st: LeagueState, p: LeaguePlayer): boolean => wantsOf(st, p).includes('term');

/** The talk the GM has with a man, if any. */
export const talkOf = (st: LeagueState, playerId: string): ResignTalk | undefined => st.market?.talks.find((t) => t.player === playerId);

/** His mood: the one kept in the talk, else where he starts (open; warm for a loyal man, cool for a big ego). */
export function moodOf(st: LeagueState, playerId: string): Mood {
  const t = talkOf(st, playerId);
  if (t?.mood !== undefined) return t.mood;
  const P = personalityOf(st.seed, playerId);
  return clampMood((P.loyal > 0.8 ? 1 : 0) + (P.ego > 0.8 ? -1 : 0));
}

/** Whether a clause may be asked for him: he is 27 or older in the first season of the deal (next season, in the summer). */
export function mayClause(st: LeagueState, p: LeaguePlayer): boolean {
  const summer = st.market !== undefined && (st.market.step === 'resign' || st.market.step === 'fa' || st.market.step === 'done');
  return p.age + (summer ? 1 : 0) >= R.clauseAge;
}

/** What an offer is worth to him: as `worth`, but a man who wants term counts each year short of his preferred years twice. */
export function resignWorth(st: LeagueState, p: LeaguePlayer, terms: Terms): number {
  const prefer = preferredYears(p, st);
  if (terms.years >= prefer || !wantsTerm(st, p)) return worth(terms, prefer);
  return Math.round(terms.capHit * Math.max(0, 1 - 2 * M.yearCost * (prefer - terms.years)));
}

/**
 * The worth he says yes to today: his ask after the talks, times the reservation, less what a clause is worth to him (a man who wants term values it more).
 * With no talk and no clause it is the reservation times his ask, as `offerResign` always compared against.
 */
export function needOf(st: LeagueState, p: LeaguePlayer, clause?: GivenClause): number {
  const rfa = isRfa(p);
  const ask = askOf(p, st, upperFor(st), rfa);
  const ease = talkOf(st, p.id)?.ease ?? 1;
  const share = clause === undefined ? 0 : R.clause[clause] * (wantsTerm(st, p) ? R.termClause : 1);
  return (rfa ? M.reservation.rfa : M.reservation.ufa) * ask.capHit * ease * (1 - share);
}

/**
 * His ask after the talks: his ask's cap hit times the ease the talks gave, in the league's money steps (his years as they are). The figure the Contracts page shows as his ask
 * and the one he counters at; the reservation (`needOf`) stays hidden.
 */
export function askAfterTalks(st: LeagueState, p: LeaguePlayer): Terms {
  const ask = askOf(p, st, upperFor(st), isRfa(p));
  const ease = talkOf(st, p.id)?.ease;
  return ease === undefined || ease === 1 ? ask : { years: ask.years, capHit: Math.round((ask.capHit * ease) / M.round) * M.round };
}

/** The day of the re-signing window a computer team signs the men it keeps (1 to `days`; the same every time asked). */
export function teamResignDay(st: LeagueState, clubId: string): number {
  return 1 + Math.floor(streamOf(st.seed, clubId, 'market:resignday:' + st.season)() * R.days);
}

const userOf = (st: LeagueState) => {
  const c = st.clubs.find((x) => x.id === st.userClub);
  if (c === undefined) throw new Error(`no team ${st.userClub}`);
  return c;
};

/** The state with this talk stored (replacing his old one). */
export function putTalk(st: LeagueState, t: ResignTalk): LeagueState {
  // A man gone cold or broken off names no terms.
  const talk = t.broke === true || t.mood === -2 ? withoutKeys(t, ['counter', 'short']) : t;
  const m = marketOf(st);
  const has = m.talks.some((t) => t.player === talk.player);
  return { ...st, market: { ...m, talks: has ? m.talks.map((t) => (t.player === talk.player ? talk : t)) : [...m.talks, talk] } };
}

const withoutKeys = (t: ResignTalk, keys: (keyof ResignTalk)[]): ResignTalk => {
  const out = { ...t };
  for (const k of keys) delete out[k];
  return out;
};

/** His no to `terms`: his counter and what was short, one more refusal, his thinking over; `patch` is merged last. */
export function refusal(st: LeagueState, p: LeaguePlayer, terms: Terms, talk: ResignTalk, patch: Partial<ResignTalk>): ResignTalk {
  const upper = upperFor(st);
  const ask = askAfterTalks(st, p);
  const prefer = preferredYears(p, st);
  const gap = Math.abs(terms.years - prefer);
  const twice = terms.years < prefer && wantsTerm(st, p) ? 2 : 1;
  let counter: Terms = ask;
  let short: NonNullable<ResignTalk['short']> = 'money';
  if (gap === 0) counter = ask;
  else if (gap === 1) {
    // The offered years stay; the cap hit is raised until its worth is his ask's.
    const f = 1 - M.yearCost * gap * twice;
    const raised = Math.ceil((ask.capHit / f) / M.round - 1e-9) * M.round;
    // Past the league's maximum he asks for his own years instead, so he never refuses his own counter.
    if (raised <= maxHitOf(upper)) counter = { years: terms.years, capHit: raised };
  } else short = prefer > terms.years ? 'longer' : 'shorter';
  return { ...withoutKeys(talk, ['thinking']), refused: talk.refused + 1, counter, short, ...patch };
}

/** Standing in the GM's thinking: the offers he made to men who answer tomorrow (their dollars are held in `gmStanding`). */
export function answerThinking(state: LeagueState): LeagueState {
  let st = state;
  const m0 = marketOf(st);
  if (m0.step !== 'resign') return st;
  const day = Math.max(1, m0.day);
  for (const id of m0.talks.filter((t) => t.thinking !== undefined).map((t) => t.player)) {
    const m = marketOf(st);
    const talk = m.talks.find((t) => t.player === id)!;
    const th = talk.thinking!;
    const club = userOf(st);
    const p = club.players.find((x) => x.id === id);
    if (p === undefined || p.expiring !== true) { st = putTalk(st, withoutKeys(talk, ['thinking'])); continue; }
    const r = streamOf(st.seed, id, 'market:think:' + st.season + ':' + day)();
    const fits = cannotSign(st, club.id, p, th.terms, true, gmStanding(st, groupOf(p.position), p.id, true)) === null;
    if (r < R.thinkYes[moodOf(st, id) + 2]! && fits) {
      // His yes is dated the morning he answers (the offer's day and one, at most the last day of the window).
      const dated = { ...st, market: { ...m, day: Math.min(day + 1, R.days) } };
      const signed = signTo(dated, club.id, id, th.terms, 'resign', th.clause);
      const mm = marketOf(signed);
      st = { ...signed, market: { ...mm, day: m.day, talks: mm.talks.filter((t) => t.player !== id), unqualified: mm.unqualified.filter((x) => x !== id) } };
    } else {
      st = putTalk(st, refusal(st, p, th.terms, talk, {}));
    }
  }
  return st;
}

const SAID: Said[] = ['wants', 'direction', 'stay', 'last'];

/** Says one thing to one of the GM's expiring men (the re-signing window only): one talk a man a day, each thing once a summer. */
export function talkResign(st: LeagueState, playerId: string, topic: Said): LeagueState {
  // Resolve first. Rejected commands, reads and reloads cannot create a conversation.
  const result = negotiate(st, playerId, topic);
  if (!st.talk) return result;
  const p = userOf(st).players.find(x => x.id === playerId)!;
  return exchange(st, result, p, topic);
}

function negotiate(st: LeagueState, playerId: string, say: Said): LeagueState {
  const m = marketOf(st);
  if (m.step !== 'resign') throw new Error('Not in the re-signing window');
  if (!SAID.includes(say)) throw new Error('Nothing to say');
  const club = userOf(st);
  const p = club.players.find((x) => x.id === playerId);
  if (p === undefined) throw new Error('Not your player');
  if (p.expiring !== true) throw new Error('Not expiring');
  const day = Math.max(1, m.day);
  const talk = talkOf(st, playerId) ?? { player: playerId, refused: 0 };
  const mood = moodOf(st, playerId);
  if (talk.broke === true || mood === -2) throw new Error('He will not talk until free agency');
  if (talk.off === day) throw new Error('He will not talk today');
  if (talk.talked === day) throw new Error('Already talked today');
  if ((talk.said ?? []).includes(say)) throw new Error('Already said');
  if (say === 'last' && talk.last === undefined) throw new Error('No offer made');
  if (say === 'last' && talk.thinking !== undefined) throw new Error('He is thinking');

  const base: ResignTalk = { ...talk, said: [...(talk.said ?? []), say], talked: day };
  const ease = (x: number): number => (talk.ease ?? 1) * x;
  const wants = wantsOf(st, p);
  if (say === 'wants') return putTalk(st, base);
  if (say === 'direction') {
    if (!wants.includes('winning')) return putTalk(st, base);
    const dir = directionOf(st, club.id);
    if (dir === 'contending') return putTalk(st, { ...base, ease: ease(1 - R.direction), mood: clampMood(mood + 1) });
    if (dir === 'rebuilding') return putTalk(st, { ...base, mood: clampMood(mood - 1) });
    return putTalk(st, base);
  }
  if (say === 'stay') {
    if (wants.includes('staying')) return putTalk(st, { ...base, ease: ease(1 - R.stay), mood: clampMood(mood + 1) });
    if (wants.includes('money')) return putTalk(st, { ...base, mood: clampMood(mood - 1), off: day + 1 });
    return putTalk(st, { ...base, ease: ease(1 - R.stayPlain) });
  }
  // Last offer: on his standing offer. Open or warmer and within `last` of what he would take, he signs; otherwise he breaks off.
  const last = talk.last!;
  const need = needOf(st, p, last.clause);
  const ok = mood >= 0 && resignWorth(st, p, last.terms) >= (1 - R.last) * need - 1e-6
    && cannotSign(st, club.id, p, last.terms, true, gmStanding(st, groupOf(p.position), p.id, true)) === null;
  if (ok) {
    const signed = signTo(st, club.id, playerId, last.terms, 'resign', last.clause);
    const mm = marketOf(signed);
    return { ...signed, market: { ...mm, talks: mm.talks.filter((t) => t.player !== playerId), unqualified: mm.unqualified.filter((x) => x !== playerId) } };
  }
  return putTalk(st, { ...withoutKeys(base, ['thinking']), broke: true });
}

const yearsWord = (years: number): string => years === 1 ? 'one year' : years + ' years';

// Only use the two priorities after the GM asks about them. The term and
// any earlier offer belong to this negotiation, not a future view of it.
function priorities(first: Want, second: Want, term: string): string {
  const lead: Record<Want, string> = {
    staying: 'I’d rather be back in this room.',
    winning: 'I want a shot at the Cup.',
    money: 'The number has to be right.',
    term: 'I’m looking for ' + term + ' on this one.',
  };
  const rest: Record<Want, string> = {
    staying: 'I’d like to do it here.',
    winning: 'I want to be playing in May, too.',
    money: 'I’m looking for a fair number, too.',
    term: 'Can we make it ' + term + '?',
  };
  return lead[first] + ' ' + rest[second];
}

function exchange(st: LeagueState, result: LeagueState, p: LeaguePlayer, topic: Said): LeagueState {
  const who = playerTalkId(p.id);
  const { userClub: team, season } = st;
  const day = Math.max(1, marketOf(st).day);
  const old = talkOf(st, p.id);
  const next = talkOf(result, p.id);
  const history = (st.talk?.memory[who] ?? []).flatMap(m => m.negotiation?.team === team ? [m.negotiation] : []);
  const last = history.at(-1);
  const asked = history.slice().reverse().find(m => m.topic === 'wants');
  const negotiation: NonNullable<Memo['negotiation']> = { team, season, topic };
  let question: string;
  let reply: string;
  switch (topic) {
    case 'wants': {
      const years = preferredYears(p, st);
      const term = yearsWord(years);
      const [first, second] = wantsOf(st, p);
      negotiation.years = years;
      question = asked?.years
        ? 'Last time we talked term you wanted ' + yearsWord(asked.years) + '. Where are you now?'
        : 'What do you need from us on this deal?';
      reply = priorities(first, second, term);
      if (first !== 'term' && second !== 'term') reply += ' I’m thinking ' + term + '.';
      break;
    }
    case 'direction': {
      question = last?.topic === 'last' && last.signed === false
        ? 'We couldn’t get there on my last offer. Can we talk about where this team is headed?'
        : 'How do you feel about where this team is headed?';
      if (next?.ease !== old?.ease) reply = 'We’ve got a shot here. I can come down a bit to keep this group together.';
      else if (next?.mood !== undefined && next.mood < moodOf(st, p.id)) reply = 'How long before we’re in it again? That’s a lot of hockey to give up waiting.';
      else if (asked?.season === season && asked.years) reply = 'I’m looking at ' + yearsWord(asked.years) + ' here. Where do you see me fitting in?';
      else if (old?.counter) reply = 'I’d like to hear the plan, but we’re still apart on that offer.';
      else if (st.offseason?.champion === team) reply = 'We just won the Cup. How much of this group can you keep?';
      else if (st.offseason?.finalist === team) reply = 'We got to the Final. What do you think we were missing?';
      else {
        const loss = st.playoffs?.series.find(s => s.winner && s.winner !== team && (s.high === team || s.low === team));
        const winner = st.clubs.find(c => c.id === loss?.winner);
        reply = winner ? 'What do we need to get past the ' + winner.name + ' next time?' : 'What’s going to get us into the playoffs next year?';
      }
      break;
    }
    case 'stay': {
      question = last?.season === season && last.topic === 'direction'
        ? 'Given where we’re headed, could you come down a bit to stay?'
        : 'Would you take a little less to stay here?';
      if (next?.off === day + 1) reply = 'You’re asking me to give up money to stay? I need a couple days.';
      else if (asked?.season === season && asked.years && old?.counter) reply = 'I can come off my counter if we’re still talking ' + yearsWord(asked.years) + '.';
      else if (asked?.season === season && asked.years) reply = 'I can move a bit. Can we keep it at ' + yearsWord(asked.years) + '?';
      else reply = old?.counter ? 'I could come off that counter a bit. What can you do?' : 'I can give a little on the number. Send me something.';
      break;
    }
    case 'last': {
      const { terms: { years, capHit }, clause } = old!.last!;
      const protection = clause === 'NTC' ? ' with a no-trade clause' : clause === 'NMC' ? ' with a no-move clause' : '';
      negotiation.signed = next === undefined;
      question = 'I can do ' + yearsWord(years) + ' at $' + (capHit / 1_000_000) + 'M a year' + protection + '. That’s as far as I can go.';
      reply = negotiation.signed ? 'All right. Let’s get it signed.' : 'That won’t work for me. Let’s leave it there.';
      break;
    }
  }
  const context = { who, about: { id: p.id, name: p.name }, resign: { season, day, topic } };
  const sent = say(result, { ...context, kind: 'me', from: 'me', text: question });
  const answered = say(sent, { ...context, kind: 'resign', from: 'them', text: reply });
  // Remember the conversation without assigning an extra mood or changing his asking price.
  return remember(answered, who, { what: 'resign', weight: 0, negotiation });
}

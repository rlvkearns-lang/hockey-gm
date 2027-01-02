/**
 * A man's next deal, said across the desk. The engine decides (resign-talk.ts, market-gm.ts): what he would take, whether he sleeps on it, what cools him. This file puts the GM's offers and what else he says
 * about it in the man's thread with his answers, wherever they were made. A league without people gets the engine's result with nothing said.
 */
import { extendDay, mayExtend } from './market';
import { offerResign, releaseExpiring } from './market-gm';
import type { BitKey } from './people-bits';
import { PLAYER } from './people-bits';
import { line, me, memo, peopleOf, settlePromises, setOpen, them, turnsOf, type Sayable } from './people';
import { manOf, situationOf } from './people-read';
import { moodOf, putTalk, talkDay, talkOf, talkResign } from './resign-talk';
import { say, todayOf } from './talk';
import { askedToGiveUp, clauseSaid } from './clause';
import { TUNING } from './tuning';
import type { GivenClause, LeaguePlayer, LeagueState, ResignTalk, Said, Terms } from './types';
import { directionOf } from './value';

const W = TUNING.people.weights;
const YEARS = ['', 'One year', 'Two years', 'Three years', 'Four years', 'Five years', 'Six years', 'Seven years'];
const money = (n: number): string => (n < 1_000_000 ? `$${n.toLocaleString('en-US')}` : `$${+(n / 1e6).toFixed(3)} million`);
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
export const offerWords = (t: Terms, clause?: GivenClause): string => `${YEARS[t.years] ?? `${t.years} years`} at ${money(t.capHit)}.${clause === undefined ? '' : ` ${cap(clauseSaid(clause, t.years))}.`}`;

/** Whether his next deal can be talked about now: his last year, any day of the season, or the summer until he is free. */
export const dealOpen = (st: LeagueState, p: LeaguePlayer): boolean => st.market !== undefined && (mayExtend(st, p) || (p.expiring === true && (st.market.step === 'resign' || st.market.step === 'fa')));

const SAYS: Record<Exclude<Said, 'wants'>, (st: LeagueState) => string> = {
  direction: (st) => ({ contending: 'We’re going for it. I want you in the middle of that.', bubble: 'We’re close. I’d like you here when we get there.', retooling: 'We’re changing some things. You’re part of what stays.', rebuilding: 'We’re building something. I want you to be part of it.' })[directionOf(st, st.userClub)],
  stay: () => 'Would you take a bit less to stay?', last: () => 'That’s as high as I can go.',
};

/** What can be said about his deal now. */
export function dealRows(st: LeagueState, id: string): Sayable[] {
  const p = manOf(st, id);
  if (p === undefined || !dealOpen(st, p)) return [];
  const t = talkOf(st, id), day = talkDay(st);
  if (t?.broke === true || moodOf(st, id) === -2 || t?.off === day || t?.thinking !== undefined) return [];
  const talks = st.market!.step !== 'fa', said = (k: Said): boolean => (t?.said ?? []).includes(k), may = talks && t?.talked !== day;
  const rows: (Sayable | false)[] = [
    t?.offered !== day && { key: 'offer', text: t?.last === undefined ? 'I’ve got an offer for you.' : 'I’ve got another offer for you.', offer: true },
    may && !said('direction') && { key: 'd:direction', text: SAYS.direction(st) }, may && !said('stay') && { key: 'd:stay', text: SAYS.stay(st) }, may && t?.last !== undefined && !said('last') && { key: 'd:last', text: SAYS.last(st) },
  ];
  return rows.filter((x): x is Sayable => x !== false);
}

/** What he wants is known once he has said it. */
export function saidWant(st: LeagueState, id: string): LeagueState {
  const p = manOf(st, id);
  if (p === undefined || !dealOpen(st, p) || st.market!.step === 'fa') return st;
  const t: ResignTalk = talkOf(st, id) ?? { player: id, refused: 0 };
  return t.said?.includes('wants') === true ? st : putTalk(st, { ...t, said: [...(t.said ?? []), 'wants'] });
}

const signedNow = (before: LeagueState, after: LeagueState, id: string): boolean => {
  const a = manOf(before, id)?.contract?.through, p = manOf(after, id);
  return p !== undefined && p.expiring !== true && p.contract !== null && (p.contract.through !== a || manOf(before, id)?.expiring === true);
};
const about = (terms: Terms, clause?: GivenClause): string => `The offer: ${offerWords(terms, clause)}`;
/** Why he said no, as he would put it. */
const noBit = (before: LeagueState, after: LeagueState, id: string): BitKey => {
  const t = talkOf(after, id);
  if (moodOf(after, id) < moodOf(before, id)) return 'deal.low';
  if (t?.short === 'clause') return askedToGiveUp(after, id) ? 'deal.clause.again' : 'deal.clause';
  return t?.short === 'longer' ? 'deal.longer' : t?.short === 'shorter' ? 'deal.shorter' : 'deal.money';
};
const NO: Partial<Record<BitKey, string>> = { 'deal.low': 'The offer is far too low and he takes it badly.', 'deal.money': 'The money is short of what he wants.', 'deal.longer': 'He wants more years.', 'deal.clause': 'The money is short, but he would take it with a clause in it.', 'deal.clause.again': 'The money is short. He would take it with a clause in it, and he has not forgotten being asked to give his last one up.', 'deal.shorter': 'He wants fewer years.' };

/** The clause his answer asks for, in words (none: ''). */
const wantsIn = (st: LeagueState, id: string, years: number): string => { const t = talkOf(st, id); return t?.short === 'clause' && t.counterClause !== undefined ? clauseSaid(t.counterClause, years) : ''; };

/** The GM's offer, said, and what he makes of it. Throws what `offerResign` throws. */
export function offerTo(st: LeagueState, id: string, terms: Terms, clause?: GivenClause): LeagueState {
  let out = offerResign(st, id, terms, clause);
  if (peopleOf(out) === undefined) return out;
  const who = `player:${id}`, man = manOf(st, id)!;
  const on = (topic: string): LeagueState => setOpen(me(out, who, offerWords(terms, clause), man), who, { topic, date: todayOf(st), turns: Math.min(turnsOf(st, who) + 1, TUNING.people.turns - 1) });
  const s = situationOf(out, id)!;
  if (signedNow(st, out, id)) { out = settlePromises(memo(on('done'), who, 'straight', W.kept, 0)); return them(out, s, 'deal.yes', `He takes it. ${about(terms, clause)}`); }
  if (talkOf(out, id)?.thinking !== undefined) return them(on('done'), s, 'deal.think', `It is close. He will answer tomorrow. ${about(terms, clause)}`);
  const bit = noBit(st, out, id), wants = wantsIn(out, id, terms.years);
  out = on('deal');
  return them(bit === 'deal.low' ? memo(out, who, 'brushed', W.brushed) : out, s, bit, `${NO[bit]}${wants === '' ? '' : ` What he wants in it: ${wants}.`} ${about(terms, clause)}`, wants === '' ? {} : { clause: wants, Clause: cap(wants) });
}

/** One of the other things said about a deal, and his answer. Throws what `talkResign` throws. */
export function dealSay(st: LeagueState, id: string, key: Said): LeagueState {
  let out = talkResign(st, id, key);
  if (peopleOf(out) === undefined || key === 'wants') return out;
  const who = `player:${id}`, man = manOf(st, id)!, before = moodOf(st, id), after = signedNow(st, out, id) ? before : moodOf(out, id), s = situationOf(out, id)!;
  out = setOpen(me(out, who, SAYS[key](st), man), who, { topic: 'deal', date: todayOf(st), turns: Math.min(turnsOf(st, who) + 1, TUNING.people.turns - 1) });
  if (key === 'last') return signedNow(st, out, id) ? settlePromises(them(out, s, 'deal.yes', 'He was told it was the last offer, and he takes it.')) : them(out, s, 'deal.walk', 'He was told it was the last offer. He will not take it, and he is done talking.');
  if (key === 'direction') return them(out, s, after > before ? 'deal.up' : after < before ? 'deal.down' : 'deal.flat', after > before ? 'He wants to win and likes where the team is going.' : after < before ? 'He wants to win soon and the team is not there.' : 'Where the team is going does not change much for him.');
  return them(out, s, after > before ? 'less.yes' : after < before ? 'less.no' : 'less.some', after > before ? 'He would take less to stay.' : after < before ? 'He was asked to take less. He will not, and did not like being asked.' : 'He would take a little less, not much.');
}

/** The answers of the men who slept on an offer, said to the GM. */
export function sleptOn(before: LeagueState, after: LeagueState): LeagueState {
  if (peopleOf(after) === undefined || before === after) return after;
  let out = after;
  for (const t of before.market?.talks ?? []) {
    if (t.thinking === undefined || talkOf(after, t.player)?.thinking !== undefined || manOf(after, t.player) === undefined) continue;
    const who = `player:${t.player}`, yes = signedNow(before, after, t.player), s = situationOf(out, t.player)!;
    out = setOpen(out, who, { topic: yes ? 'done' : 'deal', date: todayOf(out), turns: 0 });
    const wants = yes ? '' : wantsIn(out, t.player, t.thinking.terms.years);
    out = them(yes ? memo(out, who, 'straight', W.kept, 0) : out, s, yes ? 'deal.yes.later' : wants === '' ? 'deal.no.later' : noBit(out, out, t.player),
      `He slept on the offer and ${yes ? 'takes it' : wants === '' ? 'says no' : `would take it with ${wants} in it`}. ${about(t.thinking.terms, t.thinking.clause)}`, wants === '' ? {} : { clause: wants, Clause: cap(wants) });
  }
  return out;
}

/** A morning of the season: the men who slept on it, and the other teams' own signings. */
export function dealsDay(st: LeagueState): LeagueState {
  const next = extendDay(st);
  return next === st ? st : settlePromises(sleptOn(st, next));
}

/** Lets a man whose deal is up go now, and he hears it from the GM. */
export function letGo(st: LeagueState, id: string): LeagueState {
  const man = manOf(st, id);
  const out = releaseExpiring(st, id);
  if (peopleOf(st) === undefined || man === undefined) return out;
  const who = `player:${id}`;
  const told = me(out, who, 'We’re going to let you go. I wanted you to hear it from me.', man);
  return settlePromises(say(told, { who, from: 'them', kind: 'chat', prospect: { id, name: man.name }, text: line(st, who, PLAYER.released, {}, 'released') }));
}

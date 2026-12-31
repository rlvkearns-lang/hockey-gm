/**
 * The GM and his own people: talking to a man on his team or to the coach, any day, and what comes of it. A talk goes back and forth: what can be said depends on what is going on with him and on what he
 * just said. What the GM says he will do is a promise and what happens on the ice and in the books settles it (`settlePromises`). A man with something on his mind may come in himself (`peopleDay`).
 * What he feels is never shown as a number: it moves a talk about a new deal, a waived clause, a request to leave, and how he plays, a little.
 * A league without `talk.people` is returned as it is by every function here.
 */
import { medicalReport } from './injuries';
import { mannerOf, personalityOf, type Personality } from './makeup';
import { COACH, PLAYER, said, type BitKey } from './people-bits';
import { dealRows, dealSay, saidWant } from './people-deal';
import { asides, coachAnswer, coachAsks, moreAnswer, moreFollow } from './people-more';
import { linesAreHis, swapOf, unitSwapOf } from './people-coach';
import { placeOf, short, wantQuestions, wishOf } from './people-wants';
import { concernsOf, feelingOfMan, gamesPlayed, manOf, situationOf, type Situation, type Topic } from './people-read';
import { emptyPeople, type Known, type ManPromise, type Open, type PeopleState, type Plan, type PromiseKind } from './people-state';
import { availableTeam } from './medical-roster';
import { promiseRole, roleOffer } from './role-promise';
import { fill, slotsOk } from './scout-note';
import { remember, say, standingWith, threadOf, todayOf, type MemoKind, type Message } from './talk';
import { deadlineDay } from './trade';
import { TUNING } from './tuning';
import type { LeaguePlayer, LeagueState } from './types';
import { dayNumber, hashString } from './util';
import { wantsOf } from './resign-talk';

const P = TUNING.people, W = P.weights;
const unit = (key: string): number => hashString(key) / 4294967296;
const idOf = (who: string): string => who.slice(who.indexOf(':') + 1);
export const lastOf = (name: string): string => name.slice(name.lastIndexOf(' ') + 1);
export const daysSince = (st: LeagueState, date: string): number => dayNumber(todayOf(st)) - dayNumber(date);
export const mine = (st: LeagueState) => st.clubs.find((c) => c.id === st.userClub)!;

export const peopleOf = (st: LeagueState): PeopleState | undefined => st.talk?.people;
/** Turns it on for a league with talk. */
export function withPeople(st: LeagueState): LeagueState {
  return st.talk === undefined || st.talk.people !== undefined ? st : { ...st, talk: { ...st.talk, people: emptyPeople() } };
}
const put = (st: LeagueState, patch: Partial<PeopleState>): LeagueState => ({ ...st, talk: { ...st.talk!, people: { ...st.talk!.people!, ...patch } } });
export const setAssistant = (st: LeagueState, on: boolean): LeagueState => (peopleOf(st) === undefined ? st : put(st, { auto: on }));

// ---------------------------------------------------------------------------------------------------------------------
// What is known of a man

const LABEL: Record<Topic, [string, Known['tone']]> = {
  sat: ['Wants back in', 'bad'], ice: ['Wants more ice', 'bad'], slump: ['Fighting it', 'bad'], losing: ['Tired of losing', 'bad'], trade: ['Uneasy about a trade', 'bad'], contract: ['Thinking about his next deal', 'even'],
  pay: ['Feels underpaid', 'bad'], gm: ['Doubts your word', 'bad'], hot: ['Feeling it', 'good'], winning: ['Enjoying the winning', 'good'], fine: ['Doing fine', 'good'], hurt: ['Itching to get back', 'even'], new: ['Settling in', 'even'],
};
const WANT = { money: 'Wants to be paid', term: 'Wants years', winning: 'Wants to win', staying: 'Wants to stay' } as const;
const MOOD: readonly string[] = ['hot', 'winning', 'fine', 'hurt', 'new'];

export function learn(st: LeagueState, id: string, row: Omit<Known, 'date'>): LeagueState {
  const p = peopleOf(st)!, key = MOOD.includes(row.key) ? 'mood' : row.key;
  return put(st, { known: { ...p.known, [id]: [...(p.known[id] ?? []).filter((k) => k.key !== key), { ...row, key, date: todayOf(st) }].slice(-P.known) } });
}
/** What is on his mind today; what was on it before and no longer is goes. */
function learnTopic(st: LeagueState, id: string, topic: Topic, by: string): LeagueState {
  const now = new Set<string>([topic, ...concernsOf(st, situationOf(st, id)!).map((c) => c.topic)]), p = peopleOf(st)!;
  const kept = (p.known[id] ?? []).filter((k) => !(k.key in LABEL) || now.has(k.key)).filter((k) => k.key !== 'mood' || LABEL[topic][1] !== 'bad');
  return learn(put(st, { known: { ...p.known, [id]: kept } }), id, { key: topic, label: LABEL[topic][0], tone: LABEL[topic][1], by });
}

/** What the GM knows of a man, the newest first. */
export const knownOf = (st: LeagueState, id: string): Known[] => [...(peopleOf(st)?.known[id] ?? [])].reverse();
/** What the GM has told him he would do, the newest first. */
export const promisesTo = (st: LeagueState, id: string): ManPromise[] => (peopleOf(st)?.promises ?? []).filter((p) => p.id === id).reverse();
export const openPromise = (st: LeagueState, id: string, kind?: PromiseKind): ManPromise | undefined => promisesTo(st, id).find((p) => p.outcome === undefined && (kind === undefined || p.kind === kind));
/** The team's games left before a promise of ice or a night is judged. */
export const promiseLeft = (st: LeagueState, p: ManPromise): number | null => (p.outcome !== undefined || (p.kind !== 'ice' && p.kind !== 'lineup') ? null : Math.max(0, (p.kind === 'ice' ? P.ice.games : 1) - (gamesPlayed(st) - p.at)));

// ---------------------------------------------------------------------------------------------------------------------
// Words

const TAGS: Record<string, (me: Personality & { wry: number; worry: number }, age: number) => boolean> = {
  // A man who says little does not joke his way through a talk.
  wry: (m) => m.wry > 0.7 && m.quiet < 0.8, worry: (m) => m.worry > 0.9 && m.ego < 0.8,
  quiet: (m) => m.quiet > 0.6, hot: (m) => m.temper > 0.7, proud: (m) => m.ego > 0.6, team: (m) => m.team > 0.6, lead: (m) => m.lead > 0.7, kid: (_, a) => a <= 22, vet: (_, a) => a >= 31,
};
/** One of the lines he would say, not one he or anyone else has said lately. */
export function line(st: LeagueState, who: string, bank: readonly string[], slots: Record<string, string>, salt: string): string {
  const man = who.startsWith('player:') ? manOf(st, idOf(who)) : undefined, me = { ...personalityOf(st.seed, man?.id ?? who), ...mannerOf(st.seed, man?.id ?? who) };
  const rows = bank.map((raw) => { const at = raw.indexOf('|'), tag = at < 0 ? '' : raw.slice(0, at); return { tag, text: raw.slice(at + 1) }; }).filter((r) => (r.tag === '' || TAGS[r.tag]!(me, man?.age ?? 50)) && slotsOk(r.text, slots));
  const heard = [...threadOf(st, who).slice(-14), ...(st.talk?.messages ?? []).slice(-40)].filter((m) => m.from === 'them').map((m) => m.text);
  const pattern = (t: string): string => t.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0]!;
  const fresh = rows.filter((r) => !heard.some((h) => h.includes(pattern(r.text))));
  const pool = (fresh.length > 0 ? fresh : rows).flatMap((r) => (r.tag === '' ? [r] : r.tag === 'quiet' && me.quiet > 1.1 ? [r, r, r, r] : [r, r]));
  const text = fill(pool[Math.floor(unit(`${st.seed}|${who}|${st.talk?.next}|${salt}`) * pool.length)]!.text, slots).trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const orderWord = ['', 'first', 'second', 'third', 'fourth'];
const time = (min: number): string => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** What is true of him today, for whoever puts words in his mouth: only things he would know himself. */
export function factsOf(st: LeagueState, s: Situation): Record<string, string | number | boolean> {
  const D = s.man.position === 'LD' || s.man.position === 'RD', last = s.nights[s.nights.length - 1], hurt = medicalReport(st, s.man.id), on = s.goalie || s.unit === null || st.offseason !== null ? null : placeOf(st, s.man);
  return {
    name: s.man.name, age: s.man.age, position: s.man.position,
    ...(s.goalie ? { starts: s.games } : { games: s.games, goals: s.goals, assists: s.assists }),
    ...(s.unit === null || st.offseason !== null ? {} : { role: `${orderWord[s.unit] ?? ''} ${D ? 'pair' : 'line'}`, linemates: s.mates.join(' and ') }),
    ...(on === null ? {} : { powerPlay: on.pp === null ? 'not on it' : `${orderWord[on.pp]} unit`, penaltyKill: on.pk === null ? 'not on it' : `${orderWord[on.pk]} unit` }),
    ...(s.sat > 0 ? { gamesScratchedInARow: s.sat } : {}),
    ...(s.ice === null ? {} : { iceTimeLastFive: time(s.ice) }), ...(s.iceBefore === null || s.ice === null || Math.abs(s.iceBefore - s.ice) < 1 ? {} : { iceTimeBeforeThat: time(s.iceBefore) }),
    ...(s.games >= 5 && !s.goalie ? { pointsLastFiveGames: s.hot } : {}), ...(s.dry >= 5 ? { gamesSinceHisLastPoint: s.dry } : {}), ...(s.saves === null ? {} : { savePercentageLastFive: s.saves.toFixed(3).replace(/^0/, '') }),
    ...(s.nights.length < 5 ? {} : { teamLastTen: `${s.last10.w} wins, ${s.last10.l} losses, ${s.last10.ot} overtime losses` }), ...(Math.abs(s.run) >= 3 ? { teamRun: `${Math.abs(s.run)} ${s.run > 0 ? 'wins' : 'losses'} in a row` } : {}),
    ...(last === undefined || st.offseason !== null ? {} : { lastGame: `${last.won ? 'won' : 'lost'} against the ${last.opponent}${last.dressed ? '' : ', he did not play'}` }),
    ...(s.lastYear ? { contract: 'in the last year of his deal' } : {}), ...(s.onBlock ? { tradeBlock: 'the GM has let other teams know he is available' } : {}),
    ...(s.since !== null && s.since < 60 ? { cameHere: `${s.since} days ago in a trade` } : {}), ...(hurt === undefined ? {} : { injury: hurt }), ...(st.offseason === null ? {} : { season: 'It is the summer. No games are being played.' }),
  };
}

export const about = (p: { id: string; name: string }) => ({ id: p.id, name: p.name });
export const me = (st: LeagueState, who: string, text: string, subject?: { id: string; name: string }): LeagueState => say(st, { who, from: 'me', kind: 'chat', text, ...(subject === undefined ? {} : { prospect: about(subject) }) });
export function them(st: LeagueState, s: Situation, bit: BitKey, means: string, slots: Record<string, string> = {}, more?: string): LeagueState {
  const who = `player:${s.man.id}`, bank = s.goalie && `${bit}.g` in PLAYER ? PLAYER[`${bit}.g` as BitKey] : PLAYER[bit];
  return say(st, { who, from: 'them', kind: 'chat', prospect: about(s.man), text: line(st, who, bank, { ...(s.mates[0] === undefined ? {} : { mate: lastOf(s.mates[0]) }), ...(s.sat >= 2 && s.sat <= 12 ? { n: said(s.sat) } : {}), ...slots }, bit) + (more === undefined ? '' : ` ${more}`), voice: { event: bit, facts: factsOf(st, s), intent: means } });
}
export function coachSays(st: LeagueState, bits: (keyof typeof COACH)[], means: string, facts: Record<string, string | number | boolean>, slots: Record<string, string>, subject?: { id: string; name: string }): LeagueState {
  const who = `coach:${st.userClub}`;
  return say(st, { who, from: 'them', kind: 'chat', ...(subject === undefined ? {} : { prospect: about(subject) }), text: bits.map((b) => line(st, who, COACH[b], slots, b)).join(' '), voice: { event: `coach.${bits[0]}`, facts, intent: means } });
}

// ---------------------------------------------------------------------------------------------------------------------
// What the GM can say

/** Something the GM can say: his words, and the promise in them if there is one. `pick`: he goes on to choose a player. */
export type Sayable = { key: string; text: string; promise?: PromiseKind | 'role'; pick?: true; /** He puts an offer in front of him. */ offer?: true };

/** The talk that is going on with him: today's, or one he came in with that has not been answered. */
function openWith(st: LeagueState, who: string): Open | undefined {
  const o = peopleOf(st)?.open[who];
  if (o === undefined) return undefined;
  return o.turns < P.turns && (o.date === todayOf(st) || (o.knock !== undefined && o.turns === 0)) ? o : undefined;
}
export const saidLately = (st: LeagueState, who: string, what: MemoKind, days: number): boolean => (st.talk?.memory[who] ?? []).some((m) => m.what === what && daysSince(st, m.date) < days);
export const askedLately = (st: LeagueState, who: string, text: string): boolean => threadOf(st, who).some((m) => m.from === 'me' && m.kind === 'chat' && m.text === text && daysSince(st, m.date) < P.rest);
const inSeason = (st: LeagueState): boolean => st.offseason === null && st.phase === 'regular';
const beforeDeadline = (st: LeagueState): boolean => inSeason(st) && st.trade !== undefined && st.day < deadlineDay(st) - 3;

const FOLLOW: Partial<Record<Topic | 'request' | `w:${string}`, (st: LeagueState, s: Situation) => (Sayable | false)[]>> = {
  sat: (st, s) => [
    inSeason(st) && !s.hurt && { key: 'in-next', text: 'You’re in the next game.', promise: 'lineup' }, { key: 'earn', text: 'The spot’s there. Go take it from somebody.' }, { key: 'coach', text: 'That’s the coach’s call. Talk to him.' }, { key: 'sorry-sat', text: 'I should have told you sooner.' },
  ],
  ice: (st) => [
    inSeason(st) && { key: 'more-ice', text: 'Give me ten games. You’ll get more ice.', promise: 'ice' }, { key: 'earn', text: 'The guys ahead of you are going. Go take it from them.' }, { key: 'coach', text: 'That’s the coach’s call. Talk to him.' },
  ],
  slump: () => [{ key: 'back', text: 'I’m not worried about you.' }, { key: 'push', text: 'We need it to turn. Soon.' }],
  losing: (st) => [beforeDeadline(st) && { key: 'help', text: 'I’ll get us some help before the deadline.', promise: 'help' }, { key: 'patience', text: 'I believe in this group. We stay with it.' }, { key: 'build', text: 'We’re building something. It’s going to take time.' }],
  trade: (st) => [inSeason(st) && { key: 'stay', text: 'You’re not going anywhere this season.', promise: 'stay' }, { key: 'honest', text: 'If the right offer comes, I have to listen.' }],
  contract: (st) => [{ key: 'deal', text: 'I want you here. We’ll get it done.', promise: 'deal' }, st.offseason === null && { key: 'wait', text: 'Play it out. We’ll talk in the summer.' }, { key: 'unsure', text: 'I don’t know yet. I’d rather tell you that.' }],
  gm: () => [{ key: 'sorry', text: 'I said I’d do it and I didn’t. That’s on me.' }, { key: 'reason', text: 'Things changed. I did what I thought was right for the team.' }],
  hot: () => [{ key: 'keep', text: 'Don’t change a thing.' }], winning: () => [{ key: 'keep', text: 'Good. Keep it going.' }],
  fine: (st, s) => [{ key: 'keep', text: 'Good. You know where I am.' }, s.man.age >= 28 && kidOf(st, s) !== undefined && { key: 'watch', text: 'Keep an eye on the young guys for me.' }],
  hurt: () => [{ key: 'rest', text: 'Take the time it takes.' }], new: () => [{ key: 'settle', text: 'We’re glad you’re here.' }],
  'w:pp': (st) => [inSeason(st) && { key: 'give-pp', text: 'I’ll get you on the power play.', promise: 'pp' }, { key: 'not-now', text: 'There are guys ahead of you for that right now.' }],
  'w:line': (st, s) => [inSeason(st) && { key: 'give-line', text: `I’ll get you a look on a higher ${s.man.position.endsWith('D') ? 'pair' : 'line'}.`, promise: 'line' }, { key: 'not-now', text: 'I like you where you are.' }],
  'w:pk': (st) => [inSeason(st) && { key: 'give-pk', text: 'You’ll kill penalties.', promise: 'pk' }, { key: 'not-now', text: 'I’ve got the guys I want for that.' }],
  'w:net': (st) => [inSeason(st) && { key: 'give-net', text: 'You’ll see the net more. Give me ten games.', promise: 'net' }, { key: 'not-now', text: 'He’s earned the starts. Keep pushing him.' }],
  'w:in': (st, s) => FOLLOW.sat!(st, s), 'w:ice': (st, s) => FOLLOW.ice!(st, s), 'w:win': (st, s) => FOLLOW.losing!(st, s), 'w:deal': (st, s) => FOLLOW.contract!(st, s), 'w:stay': (st, s) => [...FOLLOW.trade!(st, s)],
  'w:none': () => [{ key: 'keep', text: 'Good. You know where I am.' }],
  request: (st) => [beforeDeadline(st) && { key: 'find', text: 'OK. I’ll find you somewhere to go.', promise: 'move' }, { key: 'time', text: 'Give me a month to fix it.' }, { key: 'refuse', text: 'You’re under contract. I’m not moving you.' }],
};
export const kidOf = (st: LeagueState, s: Situation): LeaguePlayer | undefined => mine(st).players.filter((p) => p.age <= 22 && p.id !== s.man.id).sort((a, b) => a.age - b.age || (a.id < b.id ? -1 : 1))[0];

const ASK = {
  how: 'How’s it going?', sat: 'You’ve been sitting. Where are you at with it?', ice: 'Your ice time’s down. I wanted to hear it from you.', good: 'You’ve been one of our best lately.', cold: 'We need more from you.',
  block: 'You’ve probably heard your name around.', next: 'Have you thought about your next deal?', room: 'How’s the room?', request: 'About what you asked me.', wants: 'What do you want from me?',
} as const;
const COACH_ASK = { room: 'How’s the room?', good: 'Who’s going well for you?', bad: 'Who do you need more from?' } as const;

/** What can be said to him now; empty when there is nothing more to say today. */
export function sayables(st: LeagueState, who: string): Sayable[] {
  const p = peopleOf(st);
  if (p === undefined) return [];
  if (who === `coach:${st.userClub}`) return coachSayables(st);
  if (!who.startsWith('player:')) return [];
  const s = situationOf(st, idOf(who));
  if (s === null) return [];
  const open = openWith(st, who);
  if (open !== undefined) {
    const own = FOLLOW[open.topic as Topic]?.(st, s) ?? [], deal = open.topic === 'contract' || open.topic === 'deal' || open.topic === 'w:deal' ? dealRows(st, s.man.id) : [];
    // Once there is an offer between them, it is the offer they talk about.
    const rows = [...deal, ...(deal.length > 0 && dealt(st, s.man.id) ? own.filter((x) => x !== false && x.key === 'deal') : own), ...moreFollow(st, s, open.topic).filter((x) => !askedLately(st, who, x.text)), ...wantQuestions(st, s, open.topic)].filter((x): x is Sayable => x !== false && (x.promise === undefined || x.promise === 'role' || openPromise(st, s.man.id, x.promise) === undefined));
    if (rows.length > 0) return rows;
  }
  const day = p.open[who];
  if (day !== undefined && day.date === todayOf(st) && day.turns >= P.turns) return [];
  const has = (t: Topic): boolean => concernsOf(st, s).some((c) => c.topic === t);
  const role = roleOffer(st, s.man.id);
  // What he has just told the GM himself is not asked again, nor how it is going on the same day.
  const own = (p.known[s.man.id] ?? []).filter((k) => k.by === s.man.name && daysSince(st, k.date) < P.rest), told = (...t: (Topic | 'want')[]): boolean => own.some((k) => (t as string[]).includes(k.key));
  const today = own.some((k) => k.key !== 'mood' && k.date === todayOf(st));
  const deal = dealRows(st, s.man.id).filter((x) => x.offer === true && (dealt(st, s.man.id) || told('want')));
  const rows: (Sayable | false)[] = [
    p.low[s.man.id]?.asked !== undefined && { key: 'request', text: ASK.request }, has('sat') && !told('sat') && { key: 'sat', text: ASK.sat }, has('ice') && !has('sat') && !told('ice') && { key: 'ice', text: ASK.ice }, !today && { key: 'how', text: ASK.how },
    has('hot') && { key: 'good', text: ASK.good }, has('slump') && !told('slump') && { key: 'cold', text: ASK.cold }, (s.onBlock || s.askedToWaive) && { key: 'block', text: ASK.block }, ...deal, s.lastYear && !told('contract', 'want') && { key: 'next', text: ASK.next },
    { key: 'm:wants', text: ASK.wants }, s.games >= 5 && { key: 'room', text: ASK.room }, role !== undefined && { key: 'role', text: role.label, promise: 'role' },
  ];
  const out = rows.filter((x): x is Sayable => x !== false && !askedLately(st, who, x.text));
  // The rest of what there is to talk about, a couple a day so it is not a form to fill in.
  const more = asides(st, s).filter((x) => !askedLately(st, who, x.text));
  return [...out, ...more.slice(0, Math.max(1, Math.min(3, 7 - out.length)))];
}
/** Whether an offer has been put to him, or he has named his terms. */
const dealt = (st: LeagueState, id: string): boolean => { const t = st.market?.talks.find((x) => x.player === id); return t !== undefined && (t.last !== undefined || t.refused > 0 || t.thinking !== undefined); };

function coachSayables(st: LeagueState): Sayable[] {
  const who = `coach:${st.userClub}`, open = peopleOf(st)!.open[who], today = open !== undefined && open.date === todayOf(st);
  if (today && open.man !== undefined && open.turns < P.turns + 1) {
    const man = manOf(st, open.man);
    if (man !== undefined && st.offseason === null && man.position !== 'G') {
      const team = plannable(st), nick = lastOf(man.name), promised = COACHED.map((k) => openPromise(st, man.id, k)).find((x) => x !== undefined && x.told !== true);
      if (open.topic.startsWith('no:')) return [{ key: 'do-it', text: 'I’m asking you to do it.' }, { key: 'leave-it', text: 'Alright. Your bench.' }];
      const rows: (Sayable | false)[] = [
        promised !== undefined && { key: 'told', text: `I told ${nick} ${TOLD[promised.kind]}` },
        swapOf(team, man.id, 'up') !== null && { key: 'up', text: `Move ${nick} up a line.` }, swapOf(team, man.id, 'in') !== null && { key: 'in', text: `Get ${nick} in the lineup.` },
        swapOf(team, man.id, 'down') !== null && { key: 'down', text: `Move ${nick} down a line.` }, unitSwapOf(team, man.id, 'pp') !== null && short(st, man, 'pp') <= 5 && { key: 'pp', text: `Put ${nick} on the power play.` },
        unitSwapOf(team, man.id, 'pk') !== null && short(st, man, 'pk') <= 5 && { key: 'pk', text: `Have ${nick} kill penalties.` }, dressed(st, man.id) && { key: 'out', text: `Sit ${nick} a game.` },
      ];
      const out = rows.filter((x): x is Sayable => x !== false).map((r) => (man.position.endsWith('D') ? { ...r, text: r.text.replace('a line', 'a pair') } : r));
      return [...out, { key: 'about', text: 'About somebody else.', pick: true }];
    }
  }
  const rows: Sayable[] = [{ key: 'room', text: COACH_ASK.room }, ...(gamesPlayed(st) >= 8 && st.offseason === null ? [{ key: 'good', text: COACH_ASK.good }, { key: 'bad', text: COACH_ASK.bad }] : [])];
  return [{ key: 'about', text: 'About a player.', pick: true as const }, ...[...rows, ...coachAsks(st)].filter((x) => !askedLately(st, who, x.text))];
}
/** What the coach can be told he was promised, and how the GM puts it. */
const COACHED: readonly PromiseKind[] = ['lineup', 'ice', 'pp', 'line', 'pk'];
const TOLD: Partial<Record<PromiseKind, string>> = { ice: 'he’d get more ice.', lineup: 'he’s in the next game.', pp: 'he’d see the power play.', pk: 'he’d kill penalties.', line: 'he’d get a look higher up.' };
const plannable = (st: LeagueState) => availableTeam(st, mine(st));
const dressed = (st: LeagueState, id: string): boolean => { const s = situationOf(st, id); return s !== null && s.unit !== null; };

// ---------------------------------------------------------------------------------------------------------------------
// The talk

export const setOpen = (st: LeagueState, who: string, open: Open): LeagueState => put(st, { open: { ...peopleOf(st)!.open, [who]: open } });
export const memo = (st: LeagueState, who: string, what: MemoKind, weight: number, once: number = P.rest): LeagueState => (saidLately(st, who, what, once) ? st : remember(st, who, { what, weight }));

const MEANS: Record<Topic, string> = {
  sat: 'He is healthy and not playing. He wants in.', ice: 'He is playing less than he was, or less than he thinks he should.', slump: 'It is not going in for him, or he is letting in too many. He knows it.', losing: 'The team is losing and it is wearing on him.',
  trade: 'He has heard his name in trades. He wants to know where he stands.', contract: 'His deal is up after this season. It is on his mind.', pay: 'He thinks he plays better than he is paid.', gm: 'The GM told him something and it did not happen. He has not let it go.',
  hot: 'He is playing well and it feels good.', winning: 'The team is winning and he is enjoying it.', fine: 'Nothing is wrong.', hurt: 'He is hurt and cannot stand watching.', new: 'He came here in a trade a short while ago and is finding his feet.',
};

/** He says what is on his mind, or keeps it to himself. */
function answerHow(st: LeagueState, s: Situation, topic?: Topic): LeagueState {
  const who = `player:${s.man.id}`, per = personalityOf(st.seed, s.man.id), first = concernsOf(st, s)[0]!, on = topic ?? first.topic;
  const shut = topic === undefined && !first.good && !['sat', 'hurt', 'new'].includes(on) && per.quiet + (on === 'gm' ? 0.6 : 0) - 1.2 * standingWith(st, who) > 1.05;
  let out = setOpen(st, who, { topic: shut ? 'shut' : on, date: todayOf(st), turns: turnsOf(st, who) + 1 });
  out = memo(out, who, 'talked', W.talked);
  if (shut) return them(out, s, 'shut', 'Something is bothering him and he does not want to say what. He brushes the question off.');
  out = them(out, s, on === 'fine' && st.offseason !== null ? 'fine.off' : on, MEANS[on], {}, topic === undefined ? addsOn(st, s, on) : undefined);
  return learnTopic(out, s.man.id, on, s.man.name);
}
/** What he may add of his own: something the GM said he would do, done or still to come. Said once, not every time he is asked. */
function addsOn(st: LeagueState, s: Situation, on: Topic): string | undefined {
  if (on === 'gm') return undefined;
  const who = `player:${s.man.id}`, heard = threadOf(st, who).slice(-24).map((m) => m.text);
  for (const p of promisesTo(st, s.man.id)) {
    const age = daysSince(st, p.settled ?? p.date);
    if (!(p.outcome === undefined ? age >= 5 : p.outcome === 'kept' && age <= 45)) continue;
    const key = `back.${p.outcome === undefined ? 'open' : 'kept'}.${p.kind}`;
    if (!(key in PLAYER)) continue;
    const bank = PLAYER[key as BitKey] as readonly string[];
    if (bank.some((t) => heard.some((h) => h.includes(t))) || unit(`${st.seed}|${todayOf(st)}|${who}|adds`) > 0.7) continue;
    return line(st, who, bank, {}, key);
  }
  return undefined;
}
export const turnsOf = (st: LeagueState, who: string): number => { const o = peopleOf(st)?.open[who]; return o !== undefined && o.date === todayOf(st) ? o.turns : 0; };

function promise(st: LeagueState, s: Situation, kind: PromiseKind): LeagueState {
  const p = peopleOf(st)!, row: ManPromise = { id: s.man.id, name: s.man.name, kind, date: todayOf(st), at: gamesPlayed(st), season: st.season, msg: st.talk!.next - 1, ...(kind === 'ice' ? { from: s.sat > 0 ? 0 : s.ice ?? 0 } : kind === 'line' ? { from: placeOf(st, s.man).unit ?? 5, had: 0 } : kind === 'pp' || kind === 'pk' ? { had: 0 } : kind === 'net' ? { from: s.nights.slice(-P.role.games).filter((n) => n.started).length } : {}) };
  return put(st, { promises: [...p.promises, row].slice(-P.promises) });
}

/** The GM says it, and he answers. Throws when it is not something that can be said now. */
export function talkTo(st: LeagueState, who: string, key: string): LeagueState {
  if (peopleOf(st) === undefined) throw new Error('No talk');
  if (who === `coach:${st.userClub}`) return talkToCoach(st, key);
  const s = situationOf(st, idOf(who));
  if (s === null) throw new Error('Not on the team');
  const say0 = sayables(st, who).find((x) => x.key === key);
  if (say0 === undefined) throw new Error('Not now');
  if (key === 'role') { const offer = roleOffer(st, s.man.id); return offer === undefined ? st : promiseRole(st, s.man.id, offer.key); }
  if (key.startsWith('d:')) return dealSay(st, s.man.id, key.slice(2) as 'direction' | 'stay' | 'last');
  const per = personalityOf(st.seed, s.man.id), open = openWith(st, who), trust = standingWith(st, who);
  let out = me(st, who, say0.text, s.man);
  const next = (x: LeagueState, topic = 'done'): LeagueState => setOpen(x, who, { topic, date: todayOf(st), turns: turnsOf(st, who) + 1 });
  if (say0.promise !== undefined) {
    // He has heard this before: whether he believes it goes by how the last one ended.
    const burned = promisesTo(st, s.man.id).some((p) => p.outcome === 'broke' && daysSince(st, p.settled ?? p.date) < 400);
    const doubt = burned || trust < -0.3, kind = say0.promise as PromiseKind;
    out = memo(promise(next(out), s, kind), who, 'promise', doubt ? 0 : W.promise);
    if (kind === 'move' || kind === 'stay' || kind === 'deal') out = clearLow(out, s.man.id, kind === 'move');
    const bit: BitKey = kind === 'lineup' ? 'in-next' : kind === 'ice' ? 'more-ice' : kind === 'move' ? 'find' : kind === 'pp' || kind === 'pk' || kind === 'line' || kind === 'net' ? `give.${kind}` : kind;
    return them(out, s, doubt && kind !== 'move' ? 'doubt' : bit, doubt && kind !== 'move' ? 'The GM broke his word to him before. He is not sure he believes this one.' : 'The GM has just given him his word on this. He is glad of it, in his own way.');
  }
  if (key.startsWith('m:')) return moreAnswer(out, s, key.slice(2), open?.topic);
  switch (key) {
    case 'how': return answerHow(out, s);
    case 'sat': case 'ice': return answerHow(out, s, key);
    case 'block': return answerHow(out, s, 'trade');
    case 'request': return them(next(out, 'request'), s, 'request', 'He has asked to be traded and still wants it.');
    case 'next': {
      const want = wantsOf(st, s.man)[0];
      out = saidWant(out, s.man.id);
      out = learn(memo(next(out, 'contract'), who, 'talked', W.talked), s.man.id, { key: 'want', label: WANT[want], tone: 'even', by: s.man.name });
      return them(out, s, `want.${want}`, { money: 'What matters most to him is the money.', term: 'What matters most to him is a long deal.', winning: 'What matters most to him is a team that can win.', staying: 'He would like to stay here.' }[want]);
    }
    case 'good': {
      const again = saidLately(st, who, 'praise', 14);
      out = memo(next(out), who, 'praise', W.praise, 14);
      return them(out, s, again ? 'praise.again' : 'praise', again ? 'The GM has said this to him already, not long ago.' : 'The GM has told him he is playing well.');
    }
    case 'cold': case 'push': {
      const takes = per.team + per.lead - per.ego - 0.5 * per.temper + trust > -0.4;
      out = memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed);
      return them(learnTopic(out, s.man.id, 'slump', s.man.name), s, takes ? 'push.yes' : 'push.no', takes ? 'He agrees he has to be better.' : 'He does not like being told. He thinks he is doing what he can.');
    }
    case 'room': return roomBy(next(out), s);
    case 'not-now': {
      const takes = per.team + 0.4 * per.lead - per.ego - 0.4 * per.temper + 0.6 * trust > -0.35;
      return them(memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed), s, takes ? 'not-now.yes' : 'not-now.no', takes ? 'He asked for a bigger part and was told not now. He takes it well enough.' : 'He asked for a bigger part and was told not now. He does not agree.');
    }
    case 'earn': {
      const takes = per.team + 0.6 * per.lead - per.ego - 0.4 * per.temper - (s.man.age >= 30 ? 0.6 : 0) + (s.man.age <= 23 ? 0.6 : 0) > -0.1;
      return them(memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed), s, takes ? 'earn.yes' : 'earn.no', takes ? 'He was told to earn it. He takes that well.' : 'He was told to earn it. He thinks he already has.');
    }
    case 'coach': return them(memo(next(out), who, 'brushed', W.brushed), s, 'coach', 'The GM sent him to the coach. It feels like being passed along.');
    case 'sorry-sat': return them(memo(next(out), who, 'straight', W.straight), s, 'sorry', 'The GM owned up to not telling him why he was sitting.');
    case 'back': return them(memo(next(out), who, 'praise', W.praise, 14), s, 'back', 'The GM backs him while it is going badly.');
    case 'patience': case 'build': {
      const old = s.man.age >= 30, takes = per.team + 0.5 * per.loyal - (old ? 0.8 : 0) + (s.man.age <= 24 ? 0.7 : 0) - (key === 'build' ? 0.2 : 0) > -0.1;
      return them(memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed), s, `${key}.${takes ? 'yes' : 'no'}`, takes ? 'He is willing to see it through.' : 'He does not want to wait, and does not hide it.');
    }
    case 'honest': {
      const takes = per.ego * 0.3 - per.loyal + 0.4 + (s.man.age >= 30 ? 0.3 : 0) > 0;
      return them(memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed), s, takes ? 'honest.yes' : 'honest.no', takes ? 'He would rather be told the truth.' : 'He was told he might be traded. He hoped to hear something else.');
    }
    case 'wait': return them(memo(next(out), who, 'brushed', W.brushed / 2), s, 'wait', 'The GM will not talk about a new deal until the summer.');
    case 'unsure': return them(memo(next(out), who, per.temper > 0.8 ? 'brushed' : 'straight', per.temper > 0.8 ? W.brushed : W.straight), s, 'unsure', 'The GM does not know whether he will be kept.');
    case 'sorry': return them(memo(next(out), who, 'straight', -W.broke * 0.35, 60), s, 'sorry', 'The GM admitted he broke his word.');
    case 'reason': {
      const takes = per.team - 0.5 * per.temper > 0;
      return them(memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed), s, takes ? 'reason.yes' : 'reason.no', takes ? 'He can live with the reason, if not with how it was done.' : 'He does not think much of the reason.');
    }
    case 'watch': { const kid = kidOf(st, s); return them(memo(next(out), who, 'talked', W.talked), s, per.lead + per.team > 0 ? 'watch.yes' : 'watch.no', 'The GM asked him to look out for the younger players.', kid === undefined ? {} : { kid: lastOf(kid.name) }); }
    case 'rest': case 'settle': case 'keep': return them(memo(next(out), who, 'talked', W.talked), s, key, key === 'rest' ? 'He is told to take his time with the injury.' : 'A friendly word at the end of a short talk.');
    case 'time': {
      const takes = trust + 0.4 * per.loyal > -0.35;
      if (takes) out = put(out, { low: { ...peopleOf(out)!.low, [s.man.id]: { since: todayOf(st) } } });
      return them(memo(next(out), who, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed), s, takes ? 'time.yes' : 'time.no', takes ? 'He asked for a trade. He will give it a month.' : 'He asked for a trade and will not wait.');
    }
    case 'refuse': return them(memo(next(out), who, 'refused', W.refused), s, 'refuse', 'He asked for a trade and the GM said no.');
  }
  throw new Error(open === undefined ? 'Not now' : 'Nothing to say');
}
const clearLow = (st: LeagueState, id: string, asked: boolean): LeagueState => {
  const low = { ...peopleOf(st)!.low };
  if (low[id] === undefined) return st;
  // A trade he asked for and was promised is still on his mind.
  if (asked) return st;
  delete low[id];
  return put(st, { low });
};

/** Who is worst off in the room, as another man or the coach would notice; null when nobody is. */
export function troubled(st: LeagueState, but?: string): LeaguePlayer | null {
  let best: LeaguePlayer | null = null, worst = 0.38;
  for (const p of mine(st).players) {
    if (p.id === but) continue;
    const s = situationOf(st, p.id)!, c = concernsOf(st, s)[0]!;
    if (c.good || c.topic === 'hurt' || c.topic === 'new' || c.topic === 'contract') continue;
    if (c.weight > worst) { worst = c.weight; best = p; }
  }
  return best;
}
const roomState = (s: Situation): 'good' | 'flat' | 'losing' => (s.last10.w >= 6 ? 'good' : s.last10.l + s.last10.ot * 0.6 >= 5.5 ? 'losing' : 'flat');

function roomBy(st: LeagueState, s: Situation): LeagueState {
  const who = `player:${s.man.id}`, per = personalityOf(st.seed, s.man.id), other = troubled(st, s.man.id), trust = standingWith(st, who);
  let out = memo(st, who, 'talked', W.talked);
  if (other !== null && per.quiet - 0.6 * per.team - 1.2 * trust > 0.9) return them(out, s, 'room.shut', 'He was asked about the room and will not speak for the others.');
  if (other !== null && unit(`${st.seed}|${todayOf(st)}|${who}|room`) < 0.45 + 0.3 * trust + 0.12 * per.lead) {
    out = learn(out, other.id, { key: 'heard', label: 'Not himself lately', tone: 'bad', by: s.man.name });
    return them(out, s, 'room.man', `He is worried about ${other.name} and says so without giving away why.`, { name: lastOf(other.name) });
  }
  const mood = roomState(s);
  return them(out, s, `room.${mood}`, { good: 'The room is in good spirits.', flat: 'The room is so-so.', losing: 'The losing is getting to the room.' }[mood]);
}

// ---------------------------------------------------------------------------------------------------------------------
// The coach

/** Why he says it, from what the man has done: one plain sentence of his. */
function coachWhy(s: Situation, good: boolean): string {
  if (s.goalie) return s.saves === null ? '' : good ? 'He’s giving us a chance every night.' : 'A couple a night I’d like stopped.';
  const D = s.man.position.endsWith('D');
  if (good) return s.hot >= 4 ? `He’s got ${said(s.hot)} points in five games.` : D ? 'He’s moving it up ice and staying out of trouble.' : 'He’s on pucks.';
  if (s.dry >= 6 && !D) return `Nothing in ${said(s.dry)} games.`;
  return 'I can’t find him some nights.';
}
export const formOf = (s: Situation): number => (s.goalie ? (s.saves === null ? 0 : (s.saves - 0.905) * 20) : (s.hot - (s.man.position.endsWith('D') ? 1.3 : (s.goals + s.assists) / Math.max(1, s.games) * 5)) * 0.35 - Math.max(0, s.dry - (s.man.position.endsWith('D') ? 12 : 6)) * 0.08);

function talkToCoach(st: LeagueState, key: string): LeagueState {
  const who = `coach:${st.userClub}`, p = peopleOf(st)!, list = coachSayables(st), pick = key.startsWith('man:');
  if (pick ? !list.some((x) => x.pick === true) : !list.some((x) => x.key === key && x.pick !== true)) throw new Error('Not now');
  const today = todayOf(st), turns = turnsOf(st, who), open = p.open[who];
  if (pick) {
    const s = situationOf(st, key.slice(4));
    if (s === null) throw new Error('Not on the team');
    const form = formOf(s), mood = s.games < 5 ? 'fine' : form > 0.45 ? 'good' : form < -0.45 ? 'bad' : 'fine';
    let out = me(st, who, `What do you make of ${lastOf(s.man.name)} right now?`, s.man);
    out = setOpen(out, who, { topic: 'man', date: today, turns: 0, man: s.man.id });
    if (mood !== 'fine' && !s.hurt) out = learn(out, s.man.id, { key: 'coach', label: mood === 'good' ? 'Coach likes his game' : 'Coach wants more', tone: mood, by: 'Head coach' });
    if (s.hurt) return coachSays(out, ['think.hurt'], 'This player is hurt and he misses having him.', factsOf(st, s), { name: lastOf(s.man.name) }, s.man);
    return coachSays(out, [`think.${mood}`], mood === 'good' ? 'He likes what this player is giving him.' : mood === 'bad' ? 'He wants more from this player.' : 'This player is about what he expects.', factsOf(st, s), { name: lastOf(s.man.name), why: coachWhy(s, mood === 'good') }, s.man);
  }
  const row = list.find((x) => x.key === key)!;
  let out = me(st, who, row.text, open?.man === undefined || open.date !== today ? undefined : manOf(st, open.man));
  if (key === 'room') {
    const s = situationOf(st, mine(st).players[0]!.id)!, mood = roomState(s), other = troubled(st);
    out = memo(setOpen(out, who, { topic: 'room', date: today, turns: turns + 1 }), who, 'talked', W.talked);
    if (other !== null) out = learn(out, other.id, { key: 'heard', label: 'Not himself lately', tone: 'bad', by: 'Head coach' });
    return coachSays(out, [`room.${mood}`, ...(other === null ? [] : ['room.man' as const])], other === null ? 'How the players are, as he sees it.' : `How the players are, and that he is worried about ${other.name}.`,
      { teamLastTen: `${s.last10.w} wins, ${s.last10.l} losses, ${s.last10.ot} overtime losses`, ...(other === null ? {} : { player: other.name }) }, other === null ? {} : { name: lastOf(other.name) }, other ?? undefined);
  }
  if (key === 'good' || key === 'bad') {
    const men = mine(st).players.map((x) => situationOf(st, x.id)!).filter((x) => x.games >= 5 && !x.hurt && x.sat === 0).sort((a, b) => formOf(b) - formOf(a) || (a.man.id < b.man.id ? -1 : 1)), s = key === 'good' ? men[0] : men[men.length - 1];
    if (s === undefined) throw new Error('Not now');
    out = setOpen(out, who, { topic: 'man', date: today, turns: 0, man: s.man.id });
    out = learn(out, s.man.id, { key: 'coach', label: key === 'good' ? 'Coach likes his game' : 'Coach wants more', tone: key, by: 'Head coach' });
    return coachSays(out, [key], key === 'good' ? 'The player he is happiest with.' : 'The player he needs more from.', factsOf(st, s), { name: lastOf(s.man.name), why: coachWhy(s, key === 'good') }, s.man);
  }
  if (key.startsWith('m:')) return coachAnswer(setOpen(out, who, { topic: 'room', date: today, turns: turns + 1 }), key.slice(2));
  const s = open?.man === undefined ? null : situationOf(st, open.man);
  if (s === null || open === undefined) throw new Error('Not on the team');
  const kind = (key === 'do-it' ? open.topic.slice(3) : key === 'told' ? ({ lineup: 'in', ice: 'up', line: 'up', pp: 'pp', pk: 'pk' } as Record<string, string>)[COACHED.map((k) => openPromise(st, s.man.id, k)).find((x) => x !== undefined && x.told !== true)!.kind]! : key) as Plan['kind'], unit = kind === 'pp' || kind === 'pk';
  const again = (topic: string): LeagueState => setOpen(out, who, { topic, date: today, turns: turns + 1, man: s.man.id });
  if (key === 'leave-it') return remember(coachSays(again('man'), ['think.fine'], 'The GM leaves the decision to him. He is glad of it.', factsOf(st, s), { name: lastOf(s.man.name), why: '' }, s.man), who, { what: 'listened', about: s.man.id, weight: W.listened });
  if (unit ? mine(st).lineControl === 'manual' : linesAreHis(mine(st), s.man)) return coachSays(again('man'), ['yours'], 'The GM sets the lines himself, so this is not the coach’s to change.', factsOf(st, s), {}, s.man);
  const swap = kind === 'pp' || kind === 'pk' ? unitSwapOf(plannable(st), s.man.id, kind) : swapOf(plannable(st), s.man.id, kind), per = personalityOf(st.seed, who), trust = standingWith(st, who), C = P.coach, form = formOf(s), told = key === 'told';
  const agree = (bits: (keyof typeof COACH)[], means: string, weight: number): LeagueState => {
    const plan: Plan = { id: s.man.id, kind, at: gamesPlayed(st), season: st.season, games: kind === 'out' ? P.plan.sit : P.plan.games };
    let x = again('man');
    if (kind !== 'out' ? swap !== null : true) x = put(x, { plans: [...peopleOf(x)!.plans.filter((y) => (y.id !== s.man.id || (y.kind === 'pp' || y.kind === 'pk') !== unit) && y.season === st.season && gamesPlayed(st) < y.at + y.games), plan] });
    if (told) x = put(x, { promises: peopleOf(x)!.promises.map((y) => (y.id === s.man.id && y.outcome === undefined && COACHED.includes(y.kind) ? { ...y, told: true as const } : y)) });
    return remember(coachSays(x, bits, means, { ...factsOf(st, s), ...(swap === null ? {} : { wouldTakeThePlaceOf: swap.other.name }) }, { name: lastOf(s.man.name), other: swap === null ? 'Somebody' : lastOf(swap.other.name) }, s.man), who, { what: key === 'do-it' ? 'overruled' : 'asked', about: s.man.id, weight });
  };
  if (key === 'do-it') return agree(['ordered'], 'He was told to do it after he said no. He will, and he does not like it.', W.overruled);
  // How far from what he would do it is, against how much rope the GM has with him.
  const gap = kind === 'out' ? 1.5 + 3 * form : swap === null ? 0 : kind === 'down' ? s.man.overall - swap.other.overall + 2 * form : unit ? Math.max(0, short(st, s.man, kind as 'pp' | 'pk')) : swap.other.overall - s.man.overall;
  const rope = C.patience + C.trust * trust - 0.8 * per.loyal + (kind === 'up' || kind === 'in' || unit ? C.form * Math.max(-1, Math.min(1, form)) : 0) + (told ? C.promised : 0);
  if (gap <= rope) {
    const sure = gap <= rope - C.grudge;
    return agree([kind === 'out' ? 'sit.yes' : told ? 'told' : sure ? 'yes' : 'grudge'], sure ? 'He agrees with what the GM asked.' : 'He will do what the GM asked, though he would not have.', W.told);
  }
  out = again(`no:${kind}`);
  return remember(coachSays(out, [kind === 'out' ? 'sit.no' : 'no'], 'He does not want to do what the GM asked, and says why.', { ...factsOf(st, s), ...(swap === null ? {} : { wouldTakeThePlaceOf: swap.other.name }) }, { name: lastOf(s.man.name), other: swap === null ? 'Somebody' : lastOf(swap.other.name) }, s.man), who, { what: 'asked', about: s.man.id, weight: 0 });
}

// ---------------------------------------------------------------------------------------------------------------------
// What happens

const PROMISE_WORD: Record<PromiseKind, string> = { lineup: 'a place in the next game', ice: 'more ice over ten games', stay: 'that he would not be traded this season', help: 'a new player before the deadline', move: 'that he would find him a trade', deal: 'a new deal', pp: 'time on the power play', pk: 'time killing penalties', line: 'a look higher in the lineup', net: 'more starts' };
export const promiseWords = (k: PromiseKind): string => PROMISE_WORD[k];

/** How a promise came out, by what has happened since; undefined while it still stands. */
function outcomeOf(st: LeagueState, p: ManPromise): ManPromise['outcome'] {
  const man = manOf(st, p.id), over = p.season !== st.season;
  // Let go, or not signed: he is out there without a team.
  const loose = man === undefined && (st.freeAgents ?? []).some((f) => f.player.id === p.id);
  if (man === undefined) return p.kind === 'move' && !loose ? 'kept' : p.kind === 'stay' || (p.kind === 'deal' && (loose || st.market?.step === 'fa' || st.market?.step === 'done')) ? 'broke' : 'off';
  if (p.kind === 'lineup' || p.kind === 'ice') {
    if (over || st.offseason !== null) return 'off';
    const nights = situationOf(st, p.id)!.nights, since = nights.slice(nights.length - Math.max(0, gamesPlayed(st) - p.at)).filter((n) => !n.hurt);
    if (p.kind === 'lineup') return since.length === 0 ? undefined : since[0]!.dressed ? 'kept' : 'broke';
    if (since.length < P.ice.games) return undefined;
    const ten = since.slice(0, P.ice.games), ice = ten.reduce((s, n) => s + n.toi / 60, 0) / ten.length;
    return ice >= (p.from ?? 0) + P.ice.more ? 'kept' : 'broke';
  }
  if (p.kind === 'pp' || p.kind === 'pk' || p.kind === 'line' || p.kind === 'net') {
    if (over || st.offseason !== null) return 'off';
    const since = situationOf(st, p.id)!.nights.slice(-Math.max(0, gamesPlayed(st) - p.at) || Infinity).filter((n) => !n.hurt);
    if (gamesPlayed(st) === p.at) return undefined;
    if (p.kind === 'net') {
      const starts = since.slice(0, P.role.games).filter((n) => n.started).length;
      return starts >= Math.max(P.role.starts, (p.from ?? 0) + 1) ? 'kept' : since.length >= P.role.games ? 'broke' : undefined;
    }
    return (p.had ?? 0) >= P.role.need ? 'kept' : since.length >= P.role.games ? 'broke' : undefined;
  }
  if (p.kind === 'stay') return over || st.offseason !== null || st.phase === 'done' ? 'kept' : undefined;
  if (p.kind === 'help') {
    const men = mine(st).players, skaters = men.filter((x) => x.position !== 'G').sort((a, b) => b.overall - a.overall), bar = skaters[Math.min(8, skaters.length - 1)]!.overall;
    if (men.some((x) => { const got = st.trade?.got[x.id]; return got?.season === p.season && got.day >= dayNumber(p.date) - dayNumber(st.start) && x.overall >= bar; })) return 'kept';
    return over || st.offseason !== null || (st.trade !== undefined && st.day > deadlineDay(st)) ? 'broke' : undefined;
  }
  if (p.kind === 'move') return over || st.offseason !== null || st.day > deadlineDay(st) ? 'broke' : undefined;
  // A new deal: signed past the season it was said in.
  if (man.contract !== null && man.expiring !== true && man.contract.through > p.season) return 'kept';
  if (!over && !(st.market?.step === 'fa' || st.market?.step === 'done')) return undefined;
  return (st.market?.talks.find((t) => t.player === p.id)?.refused ?? 0) > 0 ? 'off' : 'broke';
}

/** Settles what the GM said against what happened. The man says something about it, as a rule; a quiet one may not. */
export function settlePromises(st: LeagueState): LeagueState {
  const open = peopleOf(st)?.promises.filter((p) => p.outcome === undefined) ?? [];
  let out = st;
  for (const p of open) {
    const outcome = outcomeOf(out, p);
    if (outcome === undefined) continue;
    const who = `player:${p.id}`, per = personalityOf(out.seed, p.id);
    out = put(out, { promises: peopleOf(out)!.promises.map((x) => (x === p ? { ...x, outcome, settled: todayOf(out) } : x)) });
    if (outcome === 'off') continue;
    const big = p.kind === 'lineup' ? 0.6 : p.kind === 'stay' || p.kind === 'deal' ? 1.2 : 1;
    out = remember(out, who, { what: outcome, weight: (outcome === 'kept' ? W.kept : W.broke) * big });
    if (outcome === 'broke' && (p.kind === 'stay' || p.kind === 'help')) for (const m of mine(out).players) {
      // Word gets around: the men who care about such things hear of it.
      const x = personalityOf(out.seed, m.id);
      if (m.id !== p.id && x.team + x.loyal > 1) out = remember(out, `player:${m.id}`, { what: 'word', weight: W.word });
    }
    if (outcome === 'broke' ? per.quiet > 1.4 : unit(`${out.seed}|${p.id}|${p.date}|thanks`) > 0.75 - 0.25 * per.quiet) continue;
    const s = situationOf(out, p.id), key = `${outcome === 'kept' ? 'kept' : 'broke'}.${p.kind}`;
    if (!(key in PLAYER)) continue;
    const text = line(out, who, PLAYER[key as BitKey], {}, key), means = outcome === 'kept' ? `The GM promised him ${PROMISE_WORD[p.kind]} and kept his word.` : `The GM promised him ${PROMISE_WORD[p.kind]} and it did not happen.`;
    out = say(out, { who, from: 'them', kind: 'chat', prospect: { id: p.id, name: p.name }, text, voice: { event: key, facts: { ...(s === null ? { name: p.name, traded: true } : factsOf(out, s)), promisedOn: p.date }, intent: means } });
    if (outcome === 'broke' && s !== null) out = setOpen(out, who, { topic: 'gm', date: todayOf(out), turns: 0, knock: out.talk!.next - 1 });
  }
  return out;
}

const COMES: readonly Topic[] = ['sat', 'ice', 'losing', 'trade', 'contract', 'gm', 'slump'];

/** A game more in which he had what he was promised: on the power play, killing penalties, or higher in the lineup than he was. */
function counted(st: LeagueState): LeagueState {
  const rows = peopleOf(st)!.promises;
  if (!rows.some((p) => p.outcome === undefined && p.had !== undefined)) return st;
  return put(st, { promises: rows.map((p) => {
    const man = p.outcome === undefined && p.had !== undefined && p.season === st.season && gamesPlayed(st) > p.at ? manOf(st, p.id) : undefined;
    if (man === undefined || situationOf(st, p.id)!.nights.at(-1)?.dressed !== true) return p;
    const on = placeOf(st, man), has = p.kind === 'line' ? on.unit !== null && on.unit < (p.from ?? 5) : on[p.kind as 'pp' | 'pk'] !== null;
    return has ? { ...p, had: p.had! + 1 } : p;
  }) });
}

/** After one of the team's games: promises settled, how each man feels carried to the ice, and maybe somebody at the door. */
export function peopleDay(state: LeagueState): LeagueState {
  if (peopleOf(state) === undefined || state.offseason !== null || state.phase === 'done') return state;
  let st = settlePromises(counted(state));
  const today = todayOf(st), draw = (id: string, what: string): number => unit(`${st.seed}|${st.season}|${today}|${id}|${what}`);
  const low = { ...peopleOf(st)!.low }, men = mine(st).players, feelings = new Map<string, number>(), top = new Map<string, ReturnType<typeof concernsOf>[number]>();
  for (const p of men) {
    const f = feelingOfMan(st, p.id);
    feelings.set(p.id, f);
    top.set(p.id, concernsOf(st, situationOf(st, p.id)!)[0]!);
    if (f < P.ask.feel) low[p.id] ??= { since: today };
    else if (f > P.ask.feel + 0.3) delete low[p.id];
  }
  for (const id of Object.keys(low)) if (!feelings.has(id)) delete low[id];
  st = put(st, { low });
  st = { ...st, clubs: st.clubs.map((c) => (c.id !== st.userClub ? c : { ...c, players: c.players.map((p) => { const m = Math.round(feelings.get(p.id)! * P.morale * 100) / 100; return p.morale === m ? p : { ...p, morale: m }; }) })) };
  st = unanswered(st);
  st = rounds(st, top);
  // One at the door at most, and not every day.
  const came = peopleOf(st)!.came, lately = came.filter((c) => daysSince(st, c.date) < 30 && daysSince(st, c.date) >= 0);
  if (lately.length >= P.knock.month || lately.some((c) => daysSince(st, c.date) < P.knock.gap)) return st;
  const free = men.filter((p) => !lately.some((c) => c.id === p.id && daysSince(st, c.date) < P.knock.own) && peopleOf(st)!.open[`player:${p.id}`]?.date !== today);
  if (inSeason(st) && !came.some((c) => c.topic === 'request' && daysSince(st, c.date) < P.ask.gap)) for (const p of free) {
    const l = low[p.id], per = personalityOf(st.seed, p.id);
    if (l === undefined || l.asked !== undefined || daysSince(st, l.since) < P.ask.days || standingWith(st, `player:${p.id}`) > P.ask.trust || openPromise(st, p.id) !== undefined) continue;
    if (draw(p.id, 'ask') < 0.1 * Math.max(0.15, 1 - 0.4 * per.loyal)) {
      st = put(st, { low: { ...peopleOf(st)!.low, [p.id]: { ...l, asked: today } } });
      return learn(comesIn(st, p.id, 'request'), p.id, { key: 'request', label: 'Wants a trade', tone: 'bad', by: p.name });
    }
  }
  for (const p of [...free].sort((a, b) => top.get(b.id)!.weight - top.get(a.id)!.weight || (a.id < b.id ? -1 : 1))) {
    const c = top.get(p.id)!, per = personalityOf(st.seed, p.id);
    if (c.weight < P.knock.from) break;
    if (c.good || !COMES.includes(c.topic) || (c.topic === 'sat' && situationOf(st, p.id)!.sat < 3) || openPromise(st, p.id) !== undefined) continue;
    if (draw(p.id, 'knock') >= P.knock.chance * (c.weight / P.knock.from) * Math.max(0.1, 1 - 0.4 * per.quiet + 0.2 * per.temper + 0.15 * per.ego)) continue;
    return learnTopic(comesIn(st, p.id, c.topic), p.id, c.topic, p.name);
  }
  return st;
}

function comesIn(st: LeagueState, id: string, topic: Topic | 'request'): LeagueState {
  const s = situationOf(st, id)!, who = `player:${id}`;
  const out = them(st, s, topic === 'request' ? 'request' : `knock.${topic}` as BitKey, topic === 'request' ? 'He has been unhappy for weeks. He is asking for a trade.' : `He came to the GM himself. ${MEANS[topic]}`);
  return put(setOpen(out, who, { topic, date: todayOf(st), turns: 0, knock: st.talk!.next }), { came: [...peopleOf(st)!.came, { id, date: todayOf(st), topic }].slice(-40) });
}

/** The men who came in and got no answer: the assistant has had a word, or they have noticed. */
function unanswered(st: LeagueState): LeagueState {
  let out = st;
  for (const [who, o] of Object.entries(peopleOf(st)!.open)) {
    if (o.knock === undefined || o.turns > 0 || daysSince(st, o.date) < P.waits) continue;
    out = setOpen(out, who, { ...o, turns: P.turns });
    if (!peopleOf(st)!.auto || o.topic === 'request') out = remember(out, who, { what: 'ignored', weight: W.ignored });
  }
  return out;
}

/** The assistant goes round the room: every so often he has a word with whoever has the most on his mind, and the GM knows a little more. */
function rounds(st: LeagueState, top: Map<string, ReturnType<typeof concernsOf>[number]>): LeagueState {
  if (!peopleOf(st)!.auto || gamesPlayed(st) % 4 !== 0) return st;
  const fresh = (id: string): boolean => knownOf(st, id).some((k) => daysSince(st, k.date) < 24);
  const next = [...top].filter(([id, c]) => c.topic !== 'fine' && !fresh(id)).sort((a, b) => b[1].weight - a[1].weight || (a[0] < b[0] ? -1 : 1))[0];
  return next === undefined ? st : learnTopic(st, next[0], next[1].topic, 'Assistant GM');
}

/** What his time here does to a talk about a new deal: -2 to 1. A man who has asked out does not want one. */
export function peopleMood(st: LeagueState, id: string): number {
  const p = peopleOf(st);
  if (p === undefined || manOf(st, id) === undefined) return 0;
  if (p.low[id]?.asked !== undefined) return -2;
  const f = 0.7 * standingWith(st, `player:${id}`) + 0.3 * feelingOfMan(st, id);
  return f > 0.4 ? 1 : f < -0.4 ? -1 : 0;
}
/** What it does to the chance he waives his clause. */
export const peopleWaive = (st: LeagueState, id: string): number => (peopleOf(st) === undefined ? 0 : peopleOf(st)!.low[id]?.asked !== undefined ? 0.5 : -0.2 * feelingOfMan(st, id));

/** A new season: what was promised for the old one is settled and nothing said in it is still open. What was learned and what is remembered stay. */
export function peopleNewSeason(st: LeagueState): LeagueState {
  if (peopleOf(st) === undefined) return st;
  return put(settlePromises(st), { plans: [], open: {}, low: {}, came: [] });
}

/** Whether this message is a man who came in himself and has not been answered. */
export const isWaiting = (st: LeagueState, m: Message): boolean => { const o = peopleOf(st)?.open[m.who]; return o !== undefined && o.knock === m.id && o.turns === 0; };

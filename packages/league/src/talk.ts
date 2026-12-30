/**
 * Talk: the people who write to the GM and what they remember (`LeagueState.talk`, optional). A message keeps the built-in words it was made with; the AI's words
 * are stored on it when they arrive (`keepAi`). Every function here is pure and returns a new state; none draws a number or reads the clock. A league without `talk`
 * is returned unchanged by every writer and reads as empty, so it plays as before.
 */
import type { RolePromise } from './role-promise';
import type { InterviewRecord } from './interviews';
import { peopleFromSaved, type PeopleState } from './people-state';
import { clean, repeatsReply } from './said';
import { TUNING } from './tuning';
import type { Feeling } from './scout-bits';
import type { Deal, LeagueState } from './types';
import { calendarDate } from './season-day';
import { dateOf, dayNumber, hashString } from './util';

export type PersonId = string;
/**
 * `near` and `gone`: a scout while another team picks (a man of his still there as the GM's pick comes near; one just taken). The other GMs (trade-talk.ts): `offer` his call with a
 * deal; `proposal` the GM's deal put to him; `answer` his answer to a proposal, or his word after the GM took his offer; `ask` the GM asking what a man would take or who he is
 * moving; `packages` what a man would take; `moving` the men he would move.
 */
export type MsgKind = 'chat' | 'role' | 'trip' | 'again' | 'asked' | 'reply' | 'draft' | 'after' | 'near' | 'gone' | 'me' | 'offer' | 'proposal' | 'answer' | 'ask' | 'packages' | 'moving';
export type Choice = { key: string; label: string };
/** A trade as it was when said: `gives` and `gets` are `assetText` lines of `deal.gives` / `deal.gets`; `offer` the id in `trade.offers` when it is an offer to the GM. */
export type TradeCard = { deal: Deal; gives: string[]; gets: string[]; offer?: number };
export type Message = {
  id: number; date: string;
  who: PersonId; from: 'them' | 'me'; kind: MsgKind;
  prospect?: { id: string; name: string };
  feeling?: Feeling;
  /** A private scouting request or answer. Never use as context for another voice. */
  interviewCheck?: true;
  text: string;
  k?: string;
  ai?: string;
  /** What this speaker knew at the time. No other thread may use it. */
  voice?: { event: string; facts: Record<string, string | number | boolean>; intent: string };
  choices?: Choice[]; picked?: string;
  read?: true;
  /** What he knew when he wrote it (a scout's letter): his own games of the man and how sure the staff was; a later letter tells what moved since. */
  knew?: { seen: number; sure: 'low' | 'medium' | 'high' };
  /** Said in the off-season: the league has no summer clock, so `date` is the season's last day all summer; the page shows "summer" for it. */
  off?: true;
  /** A GM's trade talk (trade-talk.ts): one card for an offer, a proposal or a counter; up to three for packages. */
  cards?: TradeCard[];
  /** The man the GM asked about. */
  about?: { id: string; name: string };
  /** What the engine decided: an `answer` or `packages` message (`reason` absent on a yes). */
  yes?: boolean; reason?: string;
  /** A `moving` message: the men he would move, their names as said that day, and what he wants for each. */
  men?: { id: string; name: string; wants: string }[];
  /** A scout's `draft` line of an older save that the pick was early for his man (Task 15): wait for a later pick (`next`) or move down (`down`). Read, never written now (Task 17). */
  early?: 'next' | 'down';
};
export type MemoKind = 'overruled' | 'trial' | 'keptRole' | 'brokeRole' | 'heard' | 'sentBack' | 'tookHis' | 'passedHis' | 'tookHisBust' | 'asked'
  | 'talked' | 'promise' | 'kept' | 'broke' | 'brushed' | 'straight' | 'ignored' | 'praise' | 'refused' | 'word' | 'told' | 'listened';
export type Memo = { date: string; what: MemoKind; about?: string; weight: number };
/** A scout's call: who, how he felt, the date of the letter that feeling stood in, where the man went; `said` the words of that letter as the GM read them (absent in an older save). */
export type Call = { scout: PersonId; prospect: string; name: string; feeling: Feeling; date: string; pick: { year: number; round: number; overall: number; team: string }; said?: string };
export type TalkState = { next: number; messages: Message[]; memory: Record<PersonId, Memo[]>; calls: Call[]; interviews?: InterviewRecord[]; roles?: RolePromise[]; people?: PeopleState };

export function emptyTalk(): TalkState {
  return { next: 1, messages: [], memory: {}, calls: [] };
}

/** An old save with scouts and no `talk` gets an empty one; a league without scouts is left alone. */
export function withTalk(st: LeagueState): LeagueState {
  if (st.talk !== undefined || st.scouts === undefined) return st;
  return { ...st, talk: emptyTalk() };
}

/** The calendar date of `st.day` (the date the league shows, in the summer too). */
export function todayOf(st: LeagueState): string {
  return calendarDate(st);
}

/** The summer: from the season's close (`openSummer`) until the next season starts. */
const offSeason = (st: LeagueState): boolean => st.offseason !== null;

/** Recompute the original subject and event key before preparing a private reply.
 * A consistency check for stale/mixed records, not authentication of imported saves. */
export function privateVoiceKey(st: LeagueState, msg: Message): string {
  return ['private', st.seed, st.userClub, msg.who, msg.id, msg.date, hashString(JSON.stringify([msg.voice, msg.prospect]))].join('|');
}

/**
 * A message from a person, dated today and given the next id; the oldest go past `TUNING.talk.cap`, a GM's thread's past `TUNING.talk.gm.cap` on their own (ids are never reused). One from the GM is born read; one said in the summer is
 * marked `off`. The choices are copied.
 */
export function say(st: LeagueState, m: Omit<Message, 'id' | 'date'>): LeagueState {
  const t = st.talk;
  if (t === undefined) return st;
  const msg: Message = {
    ...m, id: t.next, date: todayOf(st), ...(m.choices === undefined ? {} : { choices: m.choices.map((c) => ({ ...c })) }),
    ...(m.from === 'me' ? { read: true as const } : {}), ...(offSeason(st) ? { off: true as const } : {}),
  };
  if (msg.voice && (msg.kind === 'role' || msg.kind === 'chat') && msg.from === 'them') {
    msg.k = privateVoiceKey(st, msg);
  }
  return { ...st, talk: { ...t, next: t.next + 1, messages: capped([...t.messages, msg]) } };
}

/** A GM's thread (trade-talk.ts): his messages have their own cap. */
const isGm = (m: Message): boolean => m.who.startsWith('gm:');
/** The messages kept: the newest `TUNING.talk.gm.cap` of the GMs' threads and the newest `TUNING.talk.cap` of the rest, each on its own, in their order. */
function capped(list: Message[]): Message[] {
  let gm = 0, rest = 0;
  for (const m of list) if (isGm(m)) gm++; else rest++;
  let dropGm = Math.max(0, gm - TUNING.talk.gm.cap), dropRest = Math.max(0, rest - TUNING.talk.cap);
  if (dropGm === 0 && dropRest === 0) return list;
  return list.filter((m) => {
    if (isGm(m)) { if (dropGm > 0) { dropGm--; return false; } return true; }
    if (dropRest > 0) { dropRest--; return false; }
    return true;
  });
}

/** One person's messages, oldest first. */
export function threadOf(st: LeagueState, who: PersonId): Message[] {
  return (st.talk?.messages ?? []).filter((m) => m.who === who);
}

const isUnread = (m: Message): boolean => m.from === 'them' && m.read !== true;

/** Every person with a message: his last message and how many of his are unread; the thread with the newest message first. */
export function threads(st: LeagueState): { who: PersonId; last: Message; unread: number }[] {
  const by = new Map<PersonId, { who: PersonId; last: Message; unread: number }>();
  for (const m of st.talk?.messages ?? []) {
    const t = by.get(m.who);
    if (t === undefined) by.set(m.who, { who: m.who, last: m, unread: isUnread(m) ? 1 : 0 });
    else { t.last = m; if (isUnread(m)) t.unread++; }
  }
  return [...by.values()].sort((a, b) => b.last.id - a.last.id);
}

export function unreadCount(st: LeagueState): number {
  return (st.talk?.messages ?? []).filter(isUnread).length;
}

/** All of one person's messages read; the state is the same object when there was nothing to mark. */
export function markRead(st: LeagueState, who: PersonId): LeagueState {
  const t = st.talk;
  if (t === undefined || !t.messages.some((m) => m.who === who && isUnread(m))) return st;
  return { ...st, talk: { ...t, messages: t.messages.map((m) => (m.who === who && isUnread(m) ? { ...m, read: true as const } : m)) } };
}

function prepareAi(st: LeagueState, id: number, k: string, text: string): { talk: TalkState; index: number; message: Message } | 'repeat' | undefined {
  const t = st.talk;
  const c = clean(text);
  if (t === undefined || c === '') return;
  const i = t.messages.findIndex((m) => m.id === id);
  const m = t.messages[i];
  if (m === undefined || m.k === undefined || m.k !== k || m.ai !== undefined) return;
  if (m.kind === 'role') {
    if (!m.voice || m.from !== 'them' || m.read || k !== privateVoiceKey(st, m)
      || c.length < 5 || !/\p{L}/u.test(c) || /[<>{}]/.test(c)) return;
    const repeats = repeatsReply(c);
    if (repeats(m.text) || t.messages.some(other => other.kind === 'role' && other.ai && repeats(other.ai))) return 'repeat';
  }
  return { talk: t, index: i, message: { ...m, ai: c } };
}

/** Only a current, otherwise usable role reply can be retried. Keep the matching words local. */
export function isRepeatedRoleReply(st: LeagueState, id: number, k: string, text: string): boolean {
  return prepareAi(st, id, k, text) === 'repeat';
}

/** The AI's words for a message, cleaned; only when the message exists, was made from facts with key `k` and has none yet. */
export function keepAi(st: LeagueState, id: number, k: string, text: string): LeagueState {
  const reply = prepareAi(st, id, k, text);
  if (!reply || reply === 'repeat') return st;
  const messages = reply.talk.messages.slice();
  messages[reply.index] = reply.message;
  return { ...st, talk: { ...reply.talk, messages } };
}

/** A thing the person will remember, dated today; at most `TUNING.talk.memos` are kept for him (the oldest go). */
export function remember(st: LeagueState, who: PersonId, memo: Omit<Memo, 'date'>): LeagueState {
  const t = st.talk;
  if (t === undefined) return st;
  const kept = [...(t.memory[who] ?? []), { ...memo, date: todayOf(st) }].slice(-TUNING.talk.memos);
  return { ...st, talk: { ...t, memory: { ...t.memory, [who]: kept } } };
}

/** How he stands with the GM: the sum of his memos' weights, each halved every `fade.halfDays` since it happened; kept within -1 and 1. */
export function standingWith(st: LeagueState, who: PersonId): number {
  const now = dayNumber(todayOf(st));
  let sum = 0;
  for (const m of st.talk?.memory[who] ?? []) sum += m.weight * Math.pow(0.5, Math.max(0, now - dayNumber(m.date)) / TUNING.talk.fade.halfDays);
  return Math.max(-1, Math.min(1, sum));
}

/** His messages about that man, oldest first. */
export function earlier(st: LeagueState, who: PersonId, prospectId: string): Message[] {
  return (st.talk?.messages ?? []).filter((m) => m.who === who && m.prospect?.id === prospectId);
}

/**
 * What a scout said lately, for his note on a man (lower-cased texts, oldest first): his last `TUNING.talk.told` messages before his latest word on that man, or his last ones of all
 * when he has said nothing of him; with what the other scouts wrote the GM that day before that word (the staff writes from one bank). A note built from it does not say again what
 * he said lately; and the note on a man reads as his latest word did when he said it.
 */
export function toldOf(st: LeagueState, who: PersonId, prospectId: string): string[] {
  const all = st.talk?.messages ?? [];
  const mine = all.filter((m) => m.who === who && m.from === 'them');
  let end = mine.length;
  for (let i = mine.length - 1; i >= 0; i--) if (mine[i]!.prospect?.id === prospectId) { end = i; break; }
  const told = mine.slice(Math.max(0, end - TUNING.talk.told), end).map((m) => m.text.toLowerCase());
  const latest = mine[end];
  if (latest === undefined) return told;
  return [...told, ...all.filter((m) => m.who !== who && m.from === 'them' && m.date === latest.date && m.id < latest.id && isWord(m)).map((m) => m.text.toLowerCase())];
}
/** A scout's letter or answer about a man (not a draft line). */
const isWord = (m: Message): boolean => m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply';

/** What he said lately, all of it (his last `TUNING.talk.told` messages): what a word he is about to say should not repeat. */
export function toldNow(st: LeagueState, who: PersonId): string[] {
  return (st.talk?.messages ?? []).filter((m) => m.who === who && m.from === 'them').slice(-TUNING.talk.told).map((m) => m.text.toLowerCase());
}

/** Enough for two entire classes. Normal careers retain many more years of selected interviews. */
export const INTERVIEW_CAP = TUNING.prospects.classSize * 2;

const validDate = (s: string) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dateOf(dayNumber(s)) === s;

function savedInterviews(raw: unknown): InterviewRecord[] {
  const invalid = (): never => { throw new Error('damaged save: talk interviews'); };
  const words = (s: string) => typeof s === 'string' && s.length <= 400 && s.trim().length > 0;
  if (!Array.isArray(raw)) return invalid();
  const records = raw.slice(-INTERVIEW_CAP) as InterviewRecord[];
  const known = new Set<string>();
  for (const r of records) {
    if (!r || !Number.isInteger(r.year) || typeof r.id !== 'string' || !/^p\d{4}-\d+$/.test(r.id)
        || !r.id.startsWith('p' + r.year + '-') || !words(r.team) || known.has(r.id)
        || !Array.isArray(r.turns) || !r.turns.length || r.turns.length > 6) return invalid();
    known.add(r.id);
    const keys = new Set<string>(), asked = new Set<string>();
    let last = '', previous = '';
    for (const t of r.turns) {
      if (!t || !validDate(t.date) || t.date < last || !words(t.question) || !words(t.reply) || !words(t.subject)
          || !words(t.key) || !/^(game|character|type)\.\d{1,3}\.\d+(\.next)?$/.test(t.key)
          || t.key.split('.')[0] !== t.focus || keys.has(t.key)) return invalid();
      if (t.key.endsWith('.next') ? t.key !== previous + '.next' : asked.has(t.focus)) return invalid();
      keys.add(t.key);
      asked.add(t.focus);
      previous = t.key;
      last = t.date;
    }
    const c = r.check;
    if (c !== undefined && (!c || !words(c.who) || !keys.has(c.key) || !Number.isSafeInteger(c.seen) || c.seen < 0
        || !validDate(c.date) || c.date < r.turns.find(t => t.key === c.key)!.date
        || [c.returned, c.answered, c.resolved].some(flag => flag !== undefined && flag !== true))) return invalid();
  }
  return records;
}

/** `talk` from a save: checked, and cut to its caps; `next` is past every message id it holds; a message is kept as saved (its cards, `about`, `yes`, `reason` and `men` with it). Throws `damaged save: talk …`. */
export function talkFromSaved(x: unknown): TalkState {
  const bad = (why: string): never => { throw new Error(`damaged save: talk ${why}`); };
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return bad('is not an object');
  const t = x as Record<string, unknown>;
  if (!Array.isArray(t.messages)) return bad('has no list of messages');
  if (typeof t.memory !== 'object' || t.memory === null || Array.isArray(t.memory)) return bad('has no memory');
  if (!Array.isArray(t.calls)) return bad('has no list of calls');
  if (typeof t.next !== 'number' || !Number.isFinite(t.next)) return bad('has no next number');
  const memory: Record<PersonId, Memo[]> = {};
  for (const [who, list] of Object.entries(t.memory as Record<string, unknown>)) {
    if (!Array.isArray(list)) return bad(`has a damaged memory of ${who}`);
    memory[who] = (list as Memo[]).slice(-TUNING.talk.memos);
  }
  if (t.roles !== undefined) {
    if (!Array.isArray(t.roles)) return bad('has invalid role promises');
    for (const r of t.roles as RolePromise[]) {
      const p = r?.partner;
      if (p !== undefined && (!p || r.outcome !== 'kept' || r.played !== 10 || r.dressed < 6
          || typeof p.id !== 'string' || !p.id.trim() || p.id === r.id || typeof p.name !== 'string' || !p.name.trim()
          || !Number.isInteger(p.games) || p.games < 3 || p.games > r.dressed
          || !Number.isFinite(p.seconds) || p.seconds < 600 || !r.settled || !validDate(r.settled)
          || (p.asked !== undefined && (!p.asked || typeof p.asked.yes !== 'boolean'
            || (p.asked.opener !== undefined && (typeof p.asked.opener !== 'string' || !p.asked.opener))
            || !validDate(p.asked.date) || p.asked.date < r.settled)))) {
        return bad('has an invalid role partner');
      }
      const review = p?.review;
      if (review !== undefined && (!review || !p?.asked?.yes || !validDate(review.date) || review.date < p.asked.date
          || !Array.isArray(r.games) || !r.games.includes(review.game)
          || (review.focus !== 'for' && review.focus !== 'against')
          || (review.opener !== undefined && (typeof review.opener !== 'string' || !review.opener))
          || (review.pending !== undefined && (!review.checked || typeof review.pending !== 'string' || !review.pending))
          || (review.checked !== undefined && (!validDate(review.checked) || review.checked <= review.date)))) {
        return bad('has an invalid shift review');
      }
      if (!r || typeof r.id !== 'string' || !/^p\d{4}-\d+$/.test(r.id) || typeof r.team !== 'string'
          || typeof r.name !== 'string' || typeof r.date !== 'string' || typeof r.season !== 'string'
          || !Array.isArray(r.games) || r.games.length !== 10 || new Set(r.games).size !== 10
          || r.games.some(g => typeof g !== 'string') || !Number.isInteger(r.played) || r.played < 0 || r.played > 10
          || !Number.isInteger(r.dressed) || r.dressed < 0 || r.dressed > r.played
          || (r.coach !== undefined && (!r.coach || !r.games.includes(r.coach.game) || typeof r.coach.accepted !== 'boolean'
            || typeof r.coach.out !== 'string' || !r.coach.out || r.coach.out === r.id))
          || (r.outcome !== undefined && (!['kept', 'broken', 'traded', 'excused'].includes(r.outcome) || typeof r.settled !== 'string'))) {
        return bad('has an invalid role promise');
      }
    }
  }
  const messages = capped(t.messages as Message[]);
  const next = messages.reduce((n, m) => (typeof m.id === 'number' && m.id >= n ? m.id + 1 : n), t.next);
  return { next, messages, memory, calls: (t.calls as Call[]).slice(-TUNING.talk.calls.cap),
    ...(t.interviews === undefined ? {} : { interviews: savedInterviews(t.interviews) }),
    ...(t.roles === undefined ? {} : { roles: t.roles as RolePromise[] }),
    ...(t.people === undefined ? {} : { people: peopleFromSaved(t.people) }) };
}

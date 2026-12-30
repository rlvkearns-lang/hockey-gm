/**
 * A scout's letters to the GM (`LeagueState.talk`). After a month of viewings a scout may write about a kid of the coming class he watched that month and is the lead scout on: mostly
 * the one he feels most about, sometimes two, some months nobody (`scoutLetters`). The words are his note on the man (`scout-note.ts`, the same function the panel uses, so a letter and
 * the panel agree), built with the speaking gate lifted; a second letter about a man he has written about, once something moved, opens with a sentence of what moved (`BITS.again`).
 * The GM can ask the scout who knows a man best (`askScoutAbout`) and answer a letter (`answerLetter`). Every choice is a draw of a named stream or a hash: the same save writes the same
 * letters. Nothing here changes a rating, a ranking or a pick; a league without `talk` is returned as it is.
 */
import { answerCheck } from './interview-check';
import { draftYear } from './draft';
import { streamOf } from './growth';
import { isRealProspect } from './prospects';
import { colleagueOf, noteInput, report } from './report';
import { saidKey } from './said';
import { monthSteps } from './season';
import { BITS, type Feeling } from './scout-bits';
import { fill, note, noteParts, personasOf, slotsOk, unit, type NoteInput } from './scout-note';
import { splitPrefix } from './scout-tags';
import { sendScout, staffRead, staffView, tripScout } from './scouting';
import { earlier, remember, say, standingWith, todayOf, toldNow, type Choice, type Message } from './talk';
import { TUNING } from './tuning';
import type { LeagueState, Prospect, Scout } from './types';
import { addDays, hashString } from './util';

const L = TUNING.talk.letter;
const MIN_VIEWS = TUNING.scouting.findings.word.minViews;
const FEELINGS: readonly Feeling[] = ['bust', 'against', 'fine', 'for', 'must'];
const SURE = { low: 0, medium: 1, high: 2 } as const;
type Sure = keyof typeof SURE;

const sum = (v: readonly number[] | undefined): number => (v ?? []).reduce((a, b) => a + b, 0);
const lastName = (p: Prospect): string => p.name.slice(p.name.indexOf(' ') + 1);
const WORD = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times', 'eight times', 'nine times'];
/** How many games, as a person says it: "once", "twice", "three times"; "a lot" past nine. */
const times = (n: number): string => (n < WORD.length ? WORD[n]! : 'a lot');
/** Games seen since the last letter: "once more", "twice more", "three more times". */
const moreTimes = (n: number): string => (n === 1 ? 'once more' : n === 2 ? 'twice more' : n < WORD.length ? `${WORD[n]!.replace(' times', '')} more times` : 'a lot more');

/** A sentence of a small bank with its prefix (`splitPrefix`): the tokens it needs (every feeling named is one he may feel now; `up`, `still`, `once`, `lot`) and the text. */
type Line = { text: string; feelings: Feeling[]; up?: boolean; still?: boolean; once?: boolean; lot?: boolean };
function lineOf(raw: string): Line {
  const { tokens, text } = splitPrefix(raw);
  const line: Line = { text, feelings: [] };
  for (const t of tokens) {
    if ((FEELINGS as readonly string[]).includes(t)) line.feelings.push(t as Feeling);
    else if (t === 'up' || t === 'still' || t === 'once' || t === 'lot') line[t] = true;
    else throw new Error(`Unknown token "${t}" in "${raw}"`);
  }
  return line;
}
const AGAIN = { surer: BITS.again.surer.map(lineOf), cooler: BITS.again.cooler.map(lineOf), same: BITS.again.same.map(lineOf) };
const THIN = BITS.asked.thin.map(lineOf);

/** What a letter keeps of what he knew when he wrote it: his own games of the man, and how sure the staff was. */
type Knew = { seen: number; sure: Sure };
type Moved = 'surer' | 'cooler' | 'same';

/** What he has written or said about a man (his letters and his answers when asked), oldest first. */
const lettersAbout = (st: LeagueState, who: string, prospectId: string): Message[] => earlier(st, who, prospectId).filter((m) => !m.interviewCheck && m.from === 'them' && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply'));

/** What moved since his last letter about the man: his feeling (down: cooler; up: surer), the staff's sureness up (surer), or three games more (same); null when nothing did. */
export function movedSince(last: Message, feeling: Feeling, knew: Knew): { moved: Moved; up: boolean } | null {
  const before = last.feeling === undefined ? -1 : FEELINGS.indexOf(last.feeling), now = FEELINGS.indexOf(feeling);
  if (before >= 0 && now < before) return { moved: 'cooler', up: false };
  if (before >= 0 && now > before) return { moved: 'surer', up: true };
  const was = last.knew;
  if (was === undefined) return null;
  if (SURE[knew.sure] > SURE[was.sure]) return { moved: 'surer', up: false };
  if (knew.seen - was.seen >= L.moreViews) return { moved: 'same', up: false };
  return null;
}

/**
 * The first sentence of an `again` letter: one of what moved that fits how he feels now, not the one his last `again` letter opened with, nor one another scout wrote today (the staff
 * shares one bank); drawn by scout, man and month.
 */
function openingOf(st: LeagueState, scout: Scout, p: Prospect, feeling: Feeling, m: { moved: Moved; up: boolean }, more: number, stamp: string): string {
  const slots = { more: moreTimes(more) };
  const lastOpen = (st.talk?.messages ?? []).filter((x) => x.who === scout.id && x.kind === 'again').pop()?.text ?? null;
  // What anyone on the staff wrote today, his own letters too: no sentence of an opening is written twice in a day.
  const today = [...othersToday(st, scout.id), ...(st.talk?.messages ?? []).filter((x) => x.who === scout.id && x.from === 'them' && x.date === todayOf(st)).map((x) => x.text.toLowerCase())];
  const fits = (l: Line): boolean => (l.feelings.length === 0 || l.feelings.includes(feeling)) && (l.up !== true || m.up) && (l.still !== true || !m.up);
  const all = AGAIN[m.moved].filter(fits);
  // The line itself, whatever count it was filled with.
  const re = (l: Line): RegExp => new RegExp(l.text.split('{more}').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'i');
  const writtenToday = (l: Line): boolean => fill(l.text, slots).toLowerCase().split(/(?<=[.!?])\s+/).some((x) => today.some((t) => t.includes(x)));
  const opened = (l: Line): boolean => (lastOpen !== null && new RegExp(`^${re(l).source}`, 'i').test(lastOpen)) || writtenToday(l);
  const fresh = all.filter((l) => !opened(l));
  const pool = fresh.length > 0 ? fresh : all;
  return fill(pool[Math.floor(unit(hashString(`again|${stamp}|${scout.id}|${p.id}`)) * pool.length)]!.text, slots);
}

/** Past this many games of a man a scout does not say he has too little to go on. */
const THIN_MAX = 8;
/**
 * A short "not much to tell you": `seen` his own games of the man (at most `THIN_MAX`: it throws past it), `other` the scout who has seen him most when that is not him, and how many
 * games more ("a lot more" only from three).
 */
export function thinLine(seen: number, other: { name: string; more: number } | null, key: string, opts: { back?: boolean; avoid?: readonly string[] } = {}): string {
  if (seen > THIN_MAX) throw new Error('He has seen too much of him for that');
  const slots: Record<string, string> = { seen: times(seen), ...(other === null ? {} : { other: other.name }) };
  const all = THIN.filter((l) => (l.once !== true || seen === 1) && (l.lot !== true || (other !== null && other.more >= 3)) && slotsOk(l.text, slots) && (opts.back !== false || !PROMISES_TRIP.test(l.text)));
  // Not the words another scout wrote today.
  const fresh = all.filter((l) => !(opts.avoid ?? []).some((x) => x.toLowerCase().includes(fill(l.text, slots).toLowerCase())));
  const pool = fresh.length > 0 ? fresh : all;
  return fill(pool[Math.floor(unit(hashString(key)) * pool.length)]!.text, slots);
}
/** A thin line that asks to be sent back, or says he needs more looks: said only while a trip could still be made and none is waiting (`opts.back`). */
const PROMISES_TRIP = /send me back|more looks|see more of him/i;

/** Whether these words are a scout's "not much to tell you" (one of the thin lines of `thinLine`, whatever its slots were filled with): a pure read of his words, for a page that must not put them in other words. */
export function isThinLine(text: string): boolean {
  const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...THIN.map((l) => l.text), ...RETIRED_THIN].some((t) => new RegExp(`^${t.split(/\{\w+\}/).map(esc).join('.+?')}$`, 'i').test(text.trim()));
}
/** Thin lines of an older bank, still read as thin in an old save. */
const RETIRED_THIN: readonly string[] = ["Haven't seen enough of him to say much.", "{other}'s seen more of him than I have. I'd ask him."];

/**
 * Whether the GM can still send a scout back to see this man: the season is on with a month step still to come (the page's own rule for a trip), and the man is unpicked and of the
 * coming class.
 */
export function canGoBack(st: LeagueState, p: Prospect | undefined): boolean {
  return p !== undefined && p.club === null && p.year === draftYear(st) && !isRealProspect(p) && st.offseason === null && st.phase === 'regular' && monthSteps(st.start, st.trend?.day ?? -1, 300) > 0;
}
/** The words other scouts wrote to the GM today (their letters and answers), lower-cased: the staff writes from one bank, and two men do not write the same sentence the same day. */
function othersToday(st: LeagueState, who: string): string[] {
  const today = todayOf(st);
  return (st.talk?.messages ?? []).filter((m) => m.who !== who && m.from === 'them' && m.date === today && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply')).map((m) => m.text.toLowerCase());
}

const CHOICES: Record<'again' | 'noted', Choice> = { again: { key: 'again', label: 'See him again' }, noted: { key: 'noted', label: 'Noted' } };
/** "See him again" only while a trip to him could still be made and none is waiting; "Noted" always. */
const choicesFor = (st: LeagueState, prospectId: string): Choice[] =>
  (!(st.sent ?? []).includes(prospectId) && canGoBack(st, (st.prospects ?? []).find((p) => p.id === prospectId)) ? [CHOICES.again, CHOICES.noted] : [CHOICES.noted]);
/** Whether a "send me back" could be said of him now: a trip could be made, and none is waiting. */
const backOk = (st: LeagueState, p: Prospect): boolean => !(st.sent ?? []).includes(p.id) && canGoBack(st, p);

/** The month step (0: November ... 5: April) of the latest step, from `trend`; null before any. */
function monthOf(st: LeagueState): number | null {
  if (st.trend === null) return null;
  const step = (Number(addDays(st.start, st.trend.day).slice(5, 7)) + 1) % 12;
  return step <= 5 ? step : null;
}

/** Words in a text (anything with a letter in it). */
const wordsOf = (t: string): number => t.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;

/**
 * The note input a letter is built from, on the state it is written on: what he said lately said another way (`toldNow`), at most `cap.letter` findings; a second letter (`again`)
 * no lead, at most one finding he had not told the GM about this man, a night he had not told, his push.
 */
function forLetter(st: LeagueState, scoutId: string, p: Prospect, input: NoteInput, again: Moved | null): NoteInput {
  // What he said lately, and what the other scouts wrote today: a piece another man just wrote is said another way.
  const base: NoteInput = { ...input, told: [...toldNow(st, scoutId), ...othersToday(st, scoutId)], cap: L.cap.letter };
  return again !== null ? { ...base, again: true, heard: lettersAbout(st, scoutId, p.id).map((m) => m.text.toLowerCase()), moved: again } : base;
}

type Candidate = { p: Prospect; input: NoteInput | null; text: string | null; sent: boolean; score: number; kind: 'trip' | 'again'; moved: { moved: Moved; up: boolean } | null; knew: Knew; seen: number };

/**
 * After a month step: the letters the scouts write. `before` is the viewings table as it stood before `scoutMonth` ran; `sent` the trips that were waiting then (a man the GM sent a
 * scout to see is reported on the month the games are seen). Each scout in staff order: first a letter on each man he was sent to see and saw, then by one draw of
 * `streamOf(seed, season:month:scout, 'talk:letter')` the man with the highest score (feeling x talk x standing x repeat; `TUNING.talk.letter`) when the draw is under it, and the
 * second when the same draw is under its score x `second`; never more than two men in all. No letter about a man picked, out of the class, or with no report.
 */
export function scoutLetters(st: LeagueState, before: Record<string, number[]> | undefined, sent?: readonly string[]): LeagueState {
  const m = monthOf(st);
  if (st.talk === undefined || st.scouts === undefined || st.prospects === undefined || m === null) return st;
  const year = draftYear(st), stamp = `${st.season}:${m}`;
  const members = st.prospects.filter((p) => p.club === null && p.year === year && !isRealProspect(p));
  let out = st;
  st.scouts.forEach((scout, i) => {
    const rose = members.filter((p) => (st.viewings?.[p.id]?.[i] ?? 0) > (before?.[p.id]?.[i] ?? 0));
    if (rose.length === 0) return;
    const standing = standingWith(st, scout.id);
    const cands: Candidate[] = [];
    let checks = 0;
    for (const p of rose) {
      const wasSent = (sent ?? []).includes(p.id) && tripScout(st, p.id) === scout.id;
      if (wasSent && out.talk?.interviews) {
        const response = answerCheck(out, p, scout.id, true);
        // One trip, one answer from the scout who actually went, in place of a generic trip letter.
        if (response !== out) { out = response; checks++; continue; }
      }
      const input = noteInput(st, p);
      const lead = input !== null && input.scout.id === scout.id;
      const seen = st.viewings?.[p.id]?.[i] ?? 0;
      const view = staffView(st, p);
      const knew: Knew = { seen, sure: view.scouted ? view.sure : 'low' };
      const prev = lettersAbout(st, scout.id, p.id).pop();
      let moved = prev === undefined || !lead ? null : movedSince(prev, input.feeling, knew);
      // He has written about this man and nothing moved: no letter, unless the GM sent him (then he says he went and it is the same kid).
      if (prev !== undefined && moved === null) {
        if (!wasSent) continue;
        if (lead) moved = { moved: 'same', up: false };
      }
      const li = lead ? forLetter(st, scout.id, p, input, prev !== undefined && moved !== null ? moved.moved : null) : null;
      let text = li === null ? null : note(li);
      // Fewer than four words is not a letter (T.7): a man he was sent to see gets "not much to tell you" instead.
      if (text !== null && wordsOf(text) < L.minWords) text = null;
      if (text === null && !wasSent) continue;
      if (!wasSent && lead) {
        // He says why, or he waits (T.5): a man he is against, once he knows a worry about him.
        if (!saysWhy(li!, prev !== undefined && moved !== null ? 'again' : 'trip')) continue;
        // A man he is fine with is a letter only for a night worth telling, told in it (T.4); a second letter says why he cooled (a worry), not praise alone.
        if (!worthTelling(li!)) continue;
      }
      const talk = lead ? input.persona.talk : 2;
      const feel = lead ? L.feel[input.feeling] : L.feel.fine;
      const score = feel * L.talkFactor[talk - 1]! * (1 + L.listen * standing) * (wasSent ? 2 : 1);
      cands.push({ p, input: lead ? input : null, text, sent: wasSent, score, kind: prev !== undefined && moved !== null ? 'again' : 'trip', moved, knew, seen: Math.max(1, seen - (prev?.knew?.seen ?? 0)) });
    }
    if (cands.length === 0) return;
    const chosen: Candidate[] = cands.filter((c) => c.sent);
    const rest = cands.filter((c) => !c.sent).sort((a, b) => b.score - a.score || (a.p.id < b.p.id ? -1 : 1));
    const u = streamOf(st.seed, `${stamp}:${scout.id}`, 'talk:letter')();
    if (rest[0] !== undefined && chosen.length + checks < 2 && u < Math.min(1, rest[0].score)) {
      chosen.push(rest[0]);
      if (rest[1] !== undefined && chosen.length + checks < 2 && u < Math.min(1, rest[1].score) * L.second) chosen.push(rest[1]);
    }
    for (const c of chosen) { const letter = letterOf(out, scout, c, stamp, i); if (letter !== null) out = say(out, letter); }
  });
  return out;
}

/**
 * A man he is against or calls a bust is written about only when he says why (T.5): he knows a worry about him other than his age (T.10), his words are no turn from praise, and a first letter's words hold
 * a worry. True for any other feeling.
 */
function saysWhy(li: NoteInput, kind: 'trip' | 'again'): boolean {
  if (li.feeling !== 'against' && li.feeling !== 'bust') return true;
  if (!li.found.some((f) => f.side === 'minus' && !NO_WHY.has(f.key))) return false;
  const parts = noteParts(li);
  return !parts.flipped && (kind === 'again' || parts.pieces.some((x) => x.side === 'minus' && !NO_WHY.has(x.key)));
}
/**
 * A letter worth sending as written: a man he is fine with only for a night worth telling, told in it (T.4); a second letter that says he cooled on a man he still likes only with a
 * worry he had not told (a cooler letter of praise alone is not sent).
 */
function worthTelling(li: NoteInput): boolean {
  const parts = noteParts(li);
  if (li.feeling === 'fine' && !(li.night?.big === true && parts.saw !== null)) return false;
  if (li.again === true && li.moved === 'cooler' && (li.feeling === 'must' || li.feeling === 'for' || li.feeling === 'fine') && !parts.flipped) return parts.pieces.some((x) => x.side === 'minus');
  return true;
}
/** Worries that are no reason on their own (ruling T.10): a kid's age. They may stand beside a real one. */
const NO_WHY: ReadonlySet<string> = new Set(['old']);

/**
 * The letter on one man: his note (after the sentence of what moved, for an `again` letter), or, for a man the GM sent him to see, a short "not much to tell you" when he has no note
 * to give, or, past `THIN_MAX` games, what he has to say of him (his own note, else that it is the same kid he wrote about). Null (no letter) for a man the GM did not send whose words
 * came out too short once the letters before it this month were written (T.7). A thin line carries no feeling: it is no stand on the man.
 */
function letterOf(st: LeagueState, scout: Scout, c: Candidate, stamp: string, index: number): Omit<Message, 'id' | 'date'> | null {
  const rep = report(st, c.p);
  // His words are made now, after any letter he wrote before this one: what he said lately is said another way (`toldNow`).
  const li = c.input === null || c.text === null ? null : forLetter(st, scout.id, c.p, c.input, c.kind === 'again' && c.moved !== null ? c.moved.moved : null);
  const said0 = li === null ? null : note(li);
  let said = said0 !== null && wordsOf(said0) >= L.minWords ? said0 : null;
  if (said === null && !c.sent) return null;
  // The words as written now must still say why (T.5), and still be worth telling (T.4; a cooler letter gives a worry).
  if (!c.sent && li !== null && (!saysWhy(li, c.kind) || !worthTelling(li))) return null;
  if (said === null && c.knew.seen > THIN_MAX) said = said0;
  let text: string, feeling: Feeling | undefined = c.input?.feeling;
  if (said === null && c.knew.seen > THIN_MAX) {
    // A man he was sent to see and has seen a lot of, with no note of his own: his own words from the staff's findings when they come to a letter, else that it is the same kid.
    const own = c.input === null ? ownNote(st, scout, index, c.p) : null;
    if (own !== null) text = own;
    else { text = sameLine(st, scout, c.p, c.seen, stamp); feeling = undefined; }
  } else if (said === null) {
    const read = staffRead(st, c.p);
    const top = read === null ? null : read.reads.reduce((best, r) => (r.views > best.views ? r : best));
    // "{other} has seen more of him" only when he has.
    const other = top !== null && top.scout.id !== scout.id && top.views > c.knew.seen ? { name: top.scout.name, more: top.views - c.knew.seen } : null;
    text = thinLine(c.knew.seen, other, `thin|${stamp}|${scout.id}|${c.p.id}`, { back: backOk(st, c.p), avoid: othersToday(st, scout.id) });
    feeling = undefined;
  } else if (c.kind === 'again' && c.moved !== null) text = `${openingOf(st, scout, c.p, c.input!.feeling, c.moved, c.seen, stamp)} ${said}`;
  else text = said;
  return {
    who: scout.id, from: 'them', kind: said === null && feeling === undefined ? 'trip' : c.kind, prospect: { id: c.p.id, name: c.p.name },
    ...(feeling === undefined ? {} : { feeling }), text, ...(rep === null ? {} : { k: saidKey(rep) }), choices: choicesFor(st, c.p.id), knew: c.knew,
  };
}

/** A scout who is not the lead on a man, sent to see him and past `THIN_MAX` games of him: his note from the staff's findings, said in his own way (null when it comes to too little). */
function ownNote(st: LeagueState, scout: Scout, index: number, p: Prospect): string | null {
  const input = noteInput(st, p);
  const persona = personasOf(st.seed, st.scouts ?? []).get(scout.id);
  if (input === null || persona === undefined || (st.viewings?.[p.id]?.[index] ?? 0) <= THIN_MAX) return null;
  const words = note({ ...input, scout, persona, told: [...toldNow(st, scout.id), ...othersToday(st, scout.id)], cap: L.cap.letter });
  return words !== null && wordsOf(words) >= L.minWords ? words : null;
}

/** That he went and it is the same kid: a sentence of `again.same` of four words or more, `{more}` the games since he last wrote (or all he has seen). */
function sameLine(st: LeagueState, scout: Scout, p: Prospect, more: number, stamp: string): string {
  const pool = AGAIN.same.filter((l) => wordsOf(fill(l.text, { more: moreTimes(more) })) >= L.minWords);
  const others = othersToday(st, scout.id);
  const fresh = pool.filter((l) => !others.some((x) => x.includes(fill(l.text, { more: moreTimes(more) }).toLowerCase())));
  const list = fresh.length > 0 ? fresh : pool;
  return fill(list[Math.floor(unit(hashString(`same|${stamp}|${scout.id}|${p.id}`)) * list.length)]!.text, { more: moreTimes(more) });
}

/**
 * The GM asks the scout who knows a man best what he makes of him: the GM's question, then his answer (his note with one more finding than he would write, and the colleague who sees
 * him differently when there is one; a man he has seen fewer than `findings.word.minViews` games gets a short "not much to tell you"). He remembers being asked (`asked`).
 * Throws 'No talk', 'Nobody has seen him' (no report), 'Already picked', 'Not in this class', 'Already asked' (his last word on the man is an answer given today from the same
 * facts: one ask a man until the day or what the staff knows of him moves).
 */
export function askScoutAbout(st: LeagueState, prospectId: string): LeagueState {
  if (st.talk === undefined) throw new Error('No talk');
  const p = (st.prospects ?? []).find((q) => q.id === prospectId);
  if (p === undefined || st.scouts === undefined || isRealProspect(p)) throw new Error('Nobody has seen him');
  const read = staffRead(st, p);
  if (read === null) throw new Error('Nobody has seen him');
  if (p.club !== null) throw new Error('Already picked');
  if (p.year !== draftYear(st)) throw new Error('Not in this class');
  const today = todayOf(st);
  const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
  const scout = by.scout, key = `${today}|${scout.id}|${p.id}`;
  const rep = report(st, p), k = rep === null ? undefined : saidKey(rep);
  // One ask a man until something moved: his last word on the man is an answer, given today, from the same facts (in the summer the date does not move).
  const last = earlier(st, scout.id, p.id).filter((m) => !m.interviewCheck && m.from === 'them').pop();
  if (last !== undefined && last.kind === 'reply' && last.date === today && last.k === k) throw new Error('Already asked');
  const ask = BITS.gm.ask[Math.floor(unit(hashString(`ask|${key}`)) * BITS.gm.ask.length)]!;
  let out = say(st, { who: scout.id, from: 'me', kind: 'asked', prospect: { id: p.id, name: p.name }, text: fill(ask, { last: lastName(p) }) });
  const input = by.views >= MIN_VIEWS ? noteInput(st, p) : null;
  const said0 = input === null ? null : note({ ...input, more: 1, cap: L.cap.answer, told: toldNow(st, scout.id) });
  // Under four words is no answer (T.7); but a man he has seen past `THIN_MAX` games gets what he has to say of him.
  const said = said0 !== null && (wordsOf(said0) >= L.minWords || by.views > THIN_MAX) ? said0 : null;
  const thin = input === null || said === null;
  let text: string;
  if (thin && by.views > THIN_MAX) {
    // Seen a lot of him and nothing to say: where he was on him, when he has written about him; else nothing he would hang his hat on (no count he does not have).
    const wrote = lettersAbout(st, scout.id, p.id).length > 0;
    text = wrote ? 'Still where I was on him.' : "Nothing I'd hang my hat on yet.";
  } else if (thin) text = thinLine(by.views, null, `thin|${key}`, { back: backOk(st, p) });
  else {
    const col = colleagueOf(read.reads, by);
    const list = col === null ? [] : BITS.asked[col.side];
    text = col === null ? said : `${said} ${fill(list[Math.floor(unit(hashString(`colleague|${key}`)) * list.length)]!, { other: col.name })}`;
  }
  const view = staffView(st, p);
  out = say(out, {
    who: scout.id, from: 'them', kind: 'reply', prospect: { id: p.id, name: p.name }, ...(input === null || thin ? {} : { feeling: input.feeling }), text,
    ...(k === undefined ? {} : { k }), knew: { seen: by.views, sure: view.scouted ? view.sure : 'low' },
    // Too little to say: he leaves it with the GM, who can send him back (`answerLetter`).
    ...(thin ? { choices: choicesFor(st, p.id) } : {}),
  });
  return remember(out, scout.id, { what: 'asked', about: p.id, weight: TUNING.talk.weights.asked });
}

/**
 * The GM answers a letter: 'again' sends that scout back to see the man (as `sendScout` does, the focus left as it is) and says so; 'noted' is heard. He remembers either. Throws
 * 'No talk', 'No such message' (unknown, or not a letter with these choices), 'Already answered'; for 'again', 'He is gone' (picked or gone since), 'Not in this class' and 'Too late
 * to go back' (no month step left this season), and the letter stays unanswered. A trip to him already waiting is no error: the answer is kept and no second trip is sent.
 */
export function answerLetter(st: LeagueState, messageId: number, key: 'again' | 'noted'): LeagueState {
  const t = st.talk;
  if (t === undefined) throw new Error('No talk');
  const i = t.messages.findIndex((m) => m.id === messageId);
  const msg = i < 0 ? undefined : t.messages[i]!;
  if (msg === undefined || msg.choices === undefined || !msg.choices.some((c) => c.key === key)) throw new Error('No such message');
  if (msg.picked !== undefined) throw new Error('Already answered');
  let out: LeagueState = st;
  if (key === 'again') {
    const id = msg.prospect!.id, p = (st.prospects ?? []).find((q) => q.id === id);
    if (p === undefined || p.club !== null) throw new Error('He is gone');
    if (p.year !== draftYear(st) || isRealProspect(p)) throw new Error('Not in this class');
    // No month step left this season to see him in: the draft comes first.
    if (!canGoBack(st, p)) throw new Error('Too late to go back');
    // A trip to him already waiting: the answer stands, no second trip.
    if (!(st.sent ?? []).includes(id)) out = sendScout(out, id);
  }
  const messages = out.talk!.messages.slice();
  messages[i] = { ...msg, picked: key };
  out = { ...out, talk: { ...out.talk!, messages } };
  if (key === 'again') {
    const line = BITS.gm.again[Math.floor(unit(hashString(`gm-again|${messageId}`)) * BITS.gm.again.length)]!;
    out = say(out, { who: msg.who, from: 'me', kind: 'me', prospect: msg.prospect!, text: line });
    return remember(out, msg.who, { what: 'sentBack', about: msg.prospect!.id, weight: TUNING.talk.weights.sentBack });
  }
  return remember(out, msg.who, { what: 'heard', ...(msg.prospect === undefined ? {} : { about: msg.prospect.id }), weight: TUNING.talk.weights.heard });
}

/**
 * A scout's letters to the GM (`LeagueState.talk`). After a month of viewings a scout may write about a kid of the coming class he watched that month and is the lead scout on: mostly
 * the one he feels most about, sometimes two, some months nobody (`scoutLetters`). The words are his note on the man (`scout-note.ts`, the same function the panel uses, so a letter and
 * the panel agree), built with the speaking gate lifted; a second letter about a man he has written about, once something moved, opens with a sentence of what moved (`BITS.again`).
 * The GM can ask the scout who knows a man best (`askScoutAbout`) and answer a letter (`answerLetter`). Every choice is a draw of a named stream or a hash: the same save writes the same
 * letters. Nothing here changes a rating, a ranking or a pick; a league without `talk` is returned as it is.
 */
import { draftYear } from './draft';
import { streamOf } from './growth';
import { isRealProspect } from './prospects';
import { colleagueOf, noteInput, report } from './report';
import { saidKey } from './said';
import { BITS, type Feeling } from './scout-bits';
import { note, noteParts, type NoteInput } from './scout-note';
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
const unit = (h: number): number => h / 4294967296;
const fill = (text: string, slots: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => slots[k] ?? '');
const slotsOk = (text: string, slots: Record<string, string>): boolean => [...text.matchAll(/\{(\w+)\}/g)].every((m) => slots[m[1]!] !== undefined);
const lastName = (p: Prospect): string => p.name.slice(p.name.indexOf(' ') + 1);
const WORD = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times', 'eight times', 'nine times'];
/** How many games, as a person says it: "once", "twice", "three times"; "a lot" past nine. */
const times = (n: number): string => (n < WORD.length ? WORD[n]! : 'a lot');
/** Games seen since the last letter: "once more", "twice more", "three more times". */
const moreTimes = (n: number): string => (n === 1 ? 'once more' : n === 2 ? 'twice more' : n < WORD.length ? `${WORD[n]!.replace(' times', '')} more times` : 'a lot more');

/** A sentence of a small bank with its prefix: the tokens it needs (every feeling named is one he may feel now; `up`, `still`, `once`) and the text. */
type Line = { text: string; feelings: Feeling[]; up?: boolean; still?: boolean; once?: boolean };
function lineOf(raw: string): Line {
  const bar = raw.indexOf('|');
  const line: Line = { text: bar < 0 ? raw : raw.slice(bar + 1), feelings: [] };
  if (bar < 0) return line;
  for (const t of raw.slice(0, bar).split(' ')) {
    if (t === '') continue;
    if ((FEELINGS as readonly string[]).includes(t)) line.feelings.push(t as Feeling);
    else if (t === 'up') line.up = true;
    else if (t === 'still') line.still = true;
    else if (t === 'once') line.once = true;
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
const lettersAbout = (st: LeagueState, who: string, prospectId: string): Message[] => earlier(st, who, prospectId).filter((m) => m.from === 'them' && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply'));

/** What moved since his last letter about the man: his feeling (down: cooler; up: surer), the staff's sureness up (surer), or three games more (same); null when nothing did. */
function movedSince(last: Message, feeling: Feeling, knew: Knew): { moved: Moved; up: boolean } | null {
  const before = last.feeling === undefined ? -1 : FEELINGS.indexOf(last.feeling), now = FEELINGS.indexOf(feeling);
  if (before >= 0 && now < before) return { moved: 'cooler', up: false };
  if (before >= 0 && now > before) return { moved: 'surer', up: true };
  const was = last.knew;
  if (was === undefined) return null;
  if (SURE[knew.sure] > SURE[was.sure]) return { moved: 'surer', up: false };
  if (knew.seen - was.seen >= L.moreViews) return { moved: 'same', up: false };
  return null;
}

/** The first sentence of an `again` letter: one of what moved that fits how he feels now, not the one his last `again` letter opened with; drawn by scout, man and month. */
function openingOf(st: LeagueState, scout: Scout, p: Prospect, feeling: Feeling, m: { moved: Moved; up: boolean }, more: number, stamp: string): string {
  const slots = { more: moreTimes(more) };
  const lastOpen = (st.talk?.messages ?? []).filter((x) => x.who === scout.id && x.kind === 'again').pop()?.text ?? null;
  const fits = (l: Line): boolean => (l.feelings.length === 0 || l.feelings.includes(feeling)) && (l.up !== true || m.up) && (l.still !== true || !m.up);
  const all = AGAIN[m.moved].filter(fits);
  // The line itself, whatever count it was filled with.
  const opened = (l: Line): boolean => lastOpen !== null && new RegExp(`^${l.text.split('{more}').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?')}`).test(lastOpen);
  const fresh = all.filter((l) => !opened(l));
  const pool = fresh.length > 0 ? fresh : all;
  return fill(pool[Math.floor(unit(hashString(`again|${stamp}|${scout.id}|${p.id}`)) * pool.length)]!.text, slots);
}

/** A short "not much to tell you": `seen` his own games of the man, `other` the scout who has seen him most when that is not him. */
function thinLine(seen: number, other: string | null, key: string): string {
  const slots: Record<string, string> = { seen: times(seen), ...(other === null ? {} : { other }) };
  const pool = THIN.filter((l) => (l.once !== true || seen === 1) && slotsOk(l.text, slots));
  return fill(pool[Math.floor(unit(hashString(key)) * pool.length)]!.text, slots);
}

const CHOICES: Record<'again' | 'noted', Choice> = { again: { key: 'again', label: 'See him again' }, noted: { key: 'noted', label: 'Noted' } };
const choicesFor = (st: LeagueState, prospectId: string): Choice[] => ((st.sent ?? []).includes(prospectId) ? [CHOICES.noted] : [CHOICES.again, CHOICES.noted]);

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
function forLetter(st: LeagueState, scoutId: string, p: Prospect, input: NoteInput, again: boolean): NoteInput {
  const base: NoteInput = { ...input, told: toldNow(st, scoutId), cap: L.cap.letter };
  return again ? { ...base, again: true, heard: lettersAbout(st, scoutId, p.id).map((m) => m.text.toLowerCase()) } : base;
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
    for (const p of rose) {
      const wasSent = (sent ?? []).includes(p.id) && tripScout(st, p.id) === scout.id;
      const input = noteInput(st, p);
      const lead = input !== null && input.scout.id === scout.id;
      const seen = st.viewings?.[p.id]?.[i] ?? 0;
      const view = staffView(st, p);
      const knew: Knew = { seen, sure: view.scouted ? view.sure : 'low' };
      const prev = lettersAbout(st, scout.id, p.id).pop();
      const moved = prev === undefined || !lead ? null : movedSince(prev, input.feeling, knew);
      const li = lead ? forLetter(st, scout.id, p, input, prev !== undefined && moved !== null) : null;
      let text = li === null ? null : note(li);
      // Fewer than four words is not a letter (T.7): a man he was sent to see gets "not much to tell you" instead.
      if (text !== null && wordsOf(text) < L.minWords) text = null;
      if (text === null && !wasSent) continue;
      if (!wasSent && lead) {
        // He says why, or he waits (T.5): a man he is against, once he knows a worry about him.
        if ((input.feeling === 'against' || input.feeling === 'bust') && !input.found.some((f) => f.side === 'minus')) continue;
        // A man he is fine with is a letter only for a night worth telling, told in it (T.4).
        if (input.feeling === 'fine' && !(input.night?.big === true && noteParts(li!).saw !== null)) continue;
      }
      // Nothing new: the same words he wrote last time, with nothing moved, are not written again (a man he was sent to see is reported on all the same).
      if (!wasSent && prev !== undefined && moved === null && prev.text === text) continue;
      const talk = lead ? input.persona.talk : 2;
      const feel = lead ? L.feel[input.feeling] : L.feel.fine;
      const score = feel * L.talkFactor[talk - 1]! * (1 + L.listen * standing) * (wasSent ? 2 : 1) * (prev !== undefined && moved === null ? L.repeat : 1);
      cands.push({ p, input: lead ? input : null, text, sent: wasSent, score, kind: prev !== undefined && moved !== null ? 'again' : 'trip', moved, knew, seen: Math.max(1, seen - (prev?.knew?.seen ?? 0)) });
    }
    if (cands.length === 0) return;
    const chosen: Candidate[] = cands.filter((c) => c.sent);
    const rest = cands.filter((c) => !c.sent).sort((a, b) => b.score - a.score || (a.p.id < b.p.id ? -1 : 1));
    const u = streamOf(st.seed, `${stamp}:${scout.id}`, 'talk:letter')();
    if (rest[0] !== undefined && chosen.length < 2 && u < Math.min(1, rest[0].score)) {
      chosen.push(rest[0]);
      if (rest[1] !== undefined && chosen.length < 2 && u < Math.min(1, rest[1].score) * L.second) chosen.push(rest[1]);
    }
    for (const c of chosen) out = say(out, letterOf(out, scout, c, stamp));
  });
  return out;
}

/** The letter on one man: his note (after the sentence of what moved, for an `again` letter), or a short "not much to tell you" when he has no note to give. */
function letterOf(st: LeagueState, scout: Scout, c: Candidate, stamp: string): Omit<Message, 'id' | 'date'> {
  const rep = report(st, c.p);
  // His words are made now, after any letter he wrote before this one: what he said lately is said another way (`toldNow`).
  const said0 = c.input === null || c.text === null ? null : note(forLetter(st, scout.id, c.p, c.input, c.kind === 'again'));
  const said = said0 !== null && wordsOf(said0) >= L.minWords ? said0 : null;
  let text: string;
  if (said === null) {
    const read = staffRead(st, c.p);
    const top = read === null ? null : read.reads.reduce((best, r) => (r.views > best.views ? r : best));
    text = thinLine(c.knew.seen, top !== null && top.scout.id !== scout.id ? top.scout.name : null, `thin|${stamp}|${scout.id}|${c.p.id}`);
  } else if (c.kind === 'again' && c.moved !== null) text = `${openingOf(st, scout, c.p, c.input!.feeling, c.moved, c.seen, stamp)} ${said}`;
  else text = said;
  return {
    who: scout.id, from: 'them', kind: said === null ? 'trip' : c.kind, prospect: { id: c.p.id, name: c.p.name },
    ...(c.input === null ? {} : { feeling: c.input.feeling }), text, ...(rep === null ? {} : { k: saidKey(rep) }), choices: choicesFor(st, c.p.id), knew: c.knew,
  };
}

/**
 * The GM asks the scout who knows a man best what he makes of him: the GM's question, then his answer (his note with one more finding than he would write, and the colleague who sees
 * him differently when there is one; a man he has seen fewer than `findings.word.minViews` games gets a short "not much to tell you"). He remembers being asked (`asked`).
 * Throws 'Nobody has seen him' (no report), 'Already picked', 'Already asked today' (one ask a man a day).
 */
export function askScoutAbout(st: LeagueState, prospectId: string): LeagueState {
  const p = (st.prospects ?? []).find((q) => q.id === prospectId);
  if (p === undefined || st.scouts === undefined || isRealProspect(p)) throw new Error('Nobody has seen him');
  const read = staffRead(st, p);
  if (read === null) throw new Error('Nobody has seen him');
  if (p.club !== null) throw new Error('Already picked');
  const today = todayOf(st);
  if ((st.talk?.messages ?? []).some((m) => m.kind === 'asked' && m.prospect?.id === p.id && m.date === today)) throw new Error('Already asked today');
  const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
  const scout = by.scout, key = `${today}|${scout.id}|${p.id}`;
  const ask = BITS.gm.ask[Math.floor(unit(hashString(`ask|${key}`)) * BITS.gm.ask.length)]!;
  let out = say(st, { who: scout.id, from: 'me', kind: 'asked', prospect: { id: p.id, name: p.name }, text: fill(ask, { last: lastName(p) }) });
  const input = by.views >= MIN_VIEWS ? noteInput(st, p) : null;
  const said0 = input === null ? null : note({ ...input, more: 1, cap: L.cap.answer, told: toldNow(st, scout.id) });
  const said = said0 !== null && wordsOf(said0) >= L.minWords ? said0 : null;
  let text: string;
  if (input === null || said === null) text = thinLine(by.views, null, `thin|${key}`);
  else {
    const col = colleagueOf(read.reads, by);
    const list = col === null ? [] : BITS.asked[col.side];
    text = col === null ? said : `${said} ${fill(list[Math.floor(unit(hashString(`colleague|${key}`)) * list.length)]!, { other: col.name })}`;
  }
  const rep = report(st, p);
  const view = staffView(st, p);
  out = say(out, {
    who: scout.id, from: 'them', kind: 'reply', prospect: { id: p.id, name: p.name }, ...(input === null ? {} : { feeling: input.feeling }), text,
    ...(rep === null ? {} : { k: saidKey(rep) }), knew: { seen: by.views, sure: view.scouted ? view.sure : 'low' },
  });
  return remember(out, scout.id, { what: 'asked', about: p.id, weight: TUNING.talk.weights.asked });
}

/**
 * The GM answers a letter: 'again' sends that scout back to see the man (as `sendScout` does, the focus left as it is) and says so; 'noted' is heard. He remembers either. Throws
 * 'No such message' (unknown, or not a letter with these choices), 'Already answered', and what `sendScout` throws.
 */
export function answerLetter(st: LeagueState, messageId: number, key: 'again' | 'noted'): LeagueState {
  const t = st.talk;
  const i = t === undefined ? -1 : t.messages.findIndex((m) => m.id === messageId);
  const msg = i < 0 ? undefined : t!.messages[i]!;
  if (msg === undefined || msg.choices === undefined || !msg.choices.some((c) => c.key === key)) throw new Error('No such message');
  if (msg.picked !== undefined) throw new Error('Already answered');
  let out: LeagueState = st;
  if (key === 'again') {
    const id = msg.prospect!.id, p = (st.prospects ?? []).find((q) => q.id === id);
    if (p === undefined || p.club !== null) throw new Error('No such prospect');
    out = sendScout(out, id);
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

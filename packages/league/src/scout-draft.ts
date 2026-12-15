/**
 * The draft and the scouts (`LeagueState.talk`). When the GM's team is on the clock a scout whose man is still there speaks up, and one warns when the best man left on the public lists
 * is one he called a bust (`draftVoices`); after each pick a scout remembers what the GM did with his man and says so some of the time, and any team's pick of a man a scout wrote about
 * is kept as one of his calls (`afterPick`); `callsOf` reads a scout's calls against what each man is now. Every choice is a draw of a named stream or a hash: the same save says the
 * same things. Nothing here moves a ranking, a board or a pick; a league without `talk` is returned as it is, with no draw made.
 */
import { streamOf } from './growth';
import { firstYear } from './labels';
import { isRealProspect, publicRank } from './prospects';
import { BITS, type Feeling } from './scout-bits';
import { fill, personasOf, sharesFamily, slotsOk, unit, type Persona } from './scout-note';
import { splitPrefix } from './scout-tags';
import { ourBoard, staffView } from './scouting';
import { clean } from './said';
import { isThinLine } from './scout-letters';
import { remember, say, toldNow, type Call, type Message, type PersonId } from './talk';
import { TUNING } from './tuning';
import type { DraftPick, LeagueState, Prospect } from './types';
import { hashString } from './util';

const T = TUNING.talk;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const lastName = (p: Prospect): string => p.name.slice(p.name.indexOf(' ') + 1);

/** What one scout has written or said about one man: how many letters, and his last feeling and the letter it was in. */
type Wrote = { count: number; feeling: Feeling | null; last: Message | null };

/** Each scout's letters and answers about each man (`trip`, `again`, `reply`), by scout and man; a "not much to tell you" is none (it is no stand on the man). */
function wroteOf(st: LeagueState): Map<PersonId, Map<string, Wrote>> {
  const out = new Map<PersonId, Map<string, Wrote>>();
  for (const m of st.talk?.messages ?? []) {
    if (m.from !== 'them' || m.prospect === undefined || (m.kind !== 'trip' && m.kind !== 'again' && m.kind !== 'reply') || isThinLine(m.text)) continue;
    let mine = out.get(m.who);
    if (mine === undefined) { mine = new Map(); out.set(m.who, mine); }
    const w = mine.get(m.prospect.id);
    if (w === undefined) mine.set(m.prospect.id, { count: 1, feeling: m.feeling ?? null, last: m.feeling === undefined ? null : m });
    else { w.count++; if (m.feeling !== undefined) { w.feeling = m.feeling; w.last = m; } }
  }
  return out;
}
/** A man of his: one he must have or is for. */
const isHis = (w: Wrote | undefined): boolean => w !== undefined && (w.feeling === 'must' || w.feeling === 'for');

/** A bank line, its prefix read: a tone (`sure`, `hedge`) or an attitude (`hard`, `soft`), said only by a scout of that tone or attitude. */
function linesFor(list: readonly string[], persona: Persona | undefined, slots: Record<string, string>): string[] {
  return list.map(splitPrefix).filter(({ tokens, text }) => tokens.every((t) => t === persona?.tone || t === persona?.attitude) && slotsOk(text, slots)).map(({ text }) => text);
}
const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A bank line as a pattern of what was said with it: its slots read as any words. */
const patternOf = (t: string): RegExp => new RegExp(`^${esc(t).replace(/\\\{\w+\\\}/g, '.+')}$`, 'i');
/**
 * One line of `list` filled, drawn by `key`: not one he said in his last messages (`toldNow`), and not a line anyone said in `heard` (the voices of this draft so far: the table hears
 * each other), unless every line is.
 */
function lineOf(st: LeagueState, who: PersonId, list: readonly string[], persona: Persona | undefined, slots: Record<string, string>, key: string, heard: readonly string[]): string {
  const all = linesFor(list, persona, slots);
  const told = toldNow(st, who);
  const fresh = all.filter((t) => { const f = fill(t, slots).toLowerCase(), re = patternOf(t); return !told.some((x) => x.includes(f)) && !heard.some((h) => re.test(h)); });
  // Right after his own word at this draft, not a word of the same family again ("happy with him here" ... "happy with that one"); the names aside.
  const prev = (st.talk?.messages ?? []).filter((m) => m.who === who && m.from === 'them').pop();
  const near = prev !== undefined && (prev.kind === 'draft' || prev.kind === 'after' || prev.kind === 'near' || prev.kind === 'gone') ? prev : undefined;
  const bare = (t: string): string => (near?.prospect?.name ?? '').split(' ').concat(slots.last ?? '').filter((x) => x !== '').reduce((x, n) => x.split(n).join(''), t);
  const apart = near === undefined ? fresh : fresh.filter((t) => !sharesFamily(bare(near.text), bare(fill(t, slots))));
  const pool = apart.length > 0 ? apart : fresh.length > 0 ? fresh : all;
  return fill(pool[Math.floor(unit(hashString(key)) * pool.length)]!, slots);
}
/** What was said this draft in messages whose key starts with `stamp`. */
const heardOf = (st: LeagueState, stamp: string): string[] => (st.talk?.messages ?? []).filter((m) => m.k?.startsWith(stamp) === true).map((m) => m.text);
/** His last name, and the month of the letter his feeling stands in (`{when}`), none when that letter was written in the summer (`off`). */
const slotsOf = (p: Prospect, w: Wrote): Record<string, string> =>
  (w.last === null || w.last.off === true ? { last: lastName(p) } : { last: lastName(p), when: MONTHS[Number(w.last.date.slice(5, 7)) - 1]! });

type Voice = { scout: PersonId; p: Prospect; w: Wrote; kind: 'kid' | 'must' | 'must1' | 'warn' | 'still' | 'earlyNext' | 'earlyLater' | 'earlyDown'; strength: number; ours: number; order: number };

/**
 * An `earlyNext` line that names the GM's very next pick ("when we go again", "our next one"): said only when that pick has the man in range. When only a later pick of his does
 * (`earlyLater`), the line is one of the bank's others, which say "later" (the message is still `early: 'next'`: he would wait for a later pick of ours).
 */
const NAMES_NEXT = /\b(next one|go again|pick again|up again|come back around)\b/i;
const bankOf = (kind: Voice['kind']): readonly string[] =>
  (kind === 'earlyLater' ? BITS.draft.earlyNext.filter((raw) => !NAMES_NEXT.test(splitPrefix(raw).text)) : BITS.draft[kind]);

/** The most men still on the board the public list may have above a man at pick `o` for a scout to say "take him" there (Task 15). */
const roomOf = (o: number): number => Math.floor(T.draft.early.base + T.draft.early.share * o);
/** A man the staff marks as a gem: the test that puts the stone on his card for the GM (`views-prospects.ts`), read only. */
function gemOf(st: LeagueState, p: Prospect): boolean {
  if (isRealProspect(p)) return false;
  const v = staffView(st, p);
  return v.scouted && v.gem !== null;
}
/**
 * The in-range test of Task 15 for the class of `year` as the board stands (`left`: the men of the class still on it, by id): whether at pick `o` a man is a sensible pick, at most
 * `roomOf(o)` men still on the board above him on the public list, or `early.gem` times that for a man the staff marks as a gem. Shared by the voices on the clock and while waiting.
 */
function rangeOf(st: LeagueState, year: number, left: ReadonlyMap<string, Prospect>): (p: Prospect, o: number) => boolean {
  const ahead = new Map(publicRank(st, year).filter((id) => left.has(id)).map((id, i) => [id, i] as const));
  const gems = new Map<string, boolean>();
  return (p, o) => {
    const n = ahead.get(p.id) ?? Infinity;
    if (n <= roomOf(o)) return true;
    if (n > T.draft.early.gem * roomOf(o)) return false;
    let g = gems.get(p.id);
    if (g === undefined) { g = gemOf(st, p); gems.set(p.id, g); }
    return g;
  };
}
/** A message that this pick is early for his man: no voice of his for the man (it does not fade him, and it is no pass when the GM goes elsewhere). */
const isEarly = (m: Message): boolean => m.kind === 'draft' && m.early !== undefined;

/**
 * With the GM's team on the clock, the scouts speak (messages of kind `draft`), once a pick: each scout's strongest man still on the board (a must man before a man he is for, then the
 * man he wrote about most, then our order; a man he is for only within `draft.reach` of the top of our board among the men left), or else a warning when the best man left on the
 * public lists is one he called a bust (in the first `draft.warnRounds` rounds, once a draft a man). Nothing is said while the staff make the GM's picks (`auto`). A man he has not spoken for yet this draft is put forward only when the scout's draw (`talk:says`) is under `draft.says` (a man he is
 * for: `says.for` x his talk factor; a must man: `says.must`). One voice a pick, the strongest; a second, from another scout, when the pick's draw is under `draft.second`. A man he spoke up for at an
 * earlier pick of this draft, still there, is said as such (`still`), and only when a draw is under `draft.again` to the power of the times he has spoken for him; a man he said was
 * still there while the GM waited for this very pick (`near`) is said as `still` too, but that line does not fade him (final review, Important 1). A `still` line is one not yet
 * said this draft; when every `still` line his tone allows has been said, he speaks from the man's usual bank. No line is said twice in one draft while the bank has another.
 * Task 15: a man is put forward only where the pick is a sensible place for him: at most `roomOf(o)` men still on the board above him on the public list at pick `o` (twice that,
 * `early.gem`, for a man the staff marks as a gem). Out of range a man he is for is not put forward; a must man is said to be early (`earlyNext`: the GM's very next pick has
 * him in range; `earlyLater`: only a later pick does, said from the bank's lines that say "later"; `earlyDown`: none), by the same draw as a first must voice, once a draft a man a scout, below every in-range voice and above a warning; the message keeps
 * which (`early`). His early word is no voice for the man: at a pick where he is in range he speaks as for a man he has not put forward yet.
 */
export function draftVoices(st: LeagueState): LeagueState {
  const d = st.draft;
  // The staff making the GM's picks (auto): nobody speaks up to the GM (T.14).
  if (st.talk === undefined || st.scouts === undefined || st.prospects === undefined || d === undefined || d === null || d.done || d.auto) return st;
  const pk = d.picks[d.at];
  // `club` is the team that holds the pick now (a pick traded in the open draft is moved there: trade.ts).
  if (pk === undefined || pk.club !== st.userClub) return st;
  const stamp = `draft|${d.year}|${pk.overall}|`;
  if (st.talk.messages.some((m) => m.kind === 'draft' && m.k?.startsWith(stamp) === true)) return st;
  const byId = new Map(st.prospects.filter((p) => p.year === d.year && p.club === null).map((p) => [p.id, p] as const));
  const ours = new Map(ourBoard(st, d.year).filter((id) => byId.has(id)).map((id, i) => [id, i] as const));
  const best = publicRank(st, d.year).find((id) => byId.has(id));
  const wrote = wroteOf(st);
  // The voices of this draft so far: who spoke up for whom (a man he said was still there while the GM waited counts as one of them).
  const earlierVoices = st.talk.messages.filter((m) => (m.kind === 'draft' || m.kind === 'near') && m.k?.startsWith(`${m.kind}|${d.year}|`) === true && m.feeling !== 'bust' && !isEarly(m));
  // Who has said it is early for whom this draft: once a draft a man a scout (T.15 of this plan).
  const saidEarly = new Set(st.talk.messages.filter((m) => isEarly(m) && m.k?.startsWith(`draft|${d.year}|`) === true).map((m) => `${m.who}|${m.prospect?.id}`));
  // Whether a man is a sensible pick at a pick, as the board stands; the GM's later picks in this draft.
  const inRange = rangeOf(st, d.year, byId);
  const later = d.picks.slice(d.at + 1).filter((x) => x.club === st.userClub && x.prospect === null).map((x) => x.overall);
  // A man he said was still there while the GM waited for this very pick: said as still there, but that line is no reason to say it less often (only earlier picks fade him).
  const nearNow = `near|${d.year}|${pk.overall}|`;
  const saidNow = new Set(earlierVoices.filter((m) => m.kind === 'near' && m.k!.startsWith(nearNow)).map((m) => `${m.who}|${m.prospect?.id}`));
  // A warning is said once a draft a man, by anyone (T.15).
  const warned = new Set(st.talk.messages.filter((m) => m.kind === 'draft' && m.k?.startsWith(`draft|${d.year}|`) === true && m.feeling === 'bust').map((m) => m.prospect?.id));
  const warns = best !== undefined && pk.round <= T.draft.warnRounds && !warned.has(best);
  const spokeFor = new Map<string, number>();
  for (const m of earlierVoices) if (!(m.kind === 'near' && m.k!.startsWith(nearNow))) spokeFor.set(`${m.who}|${m.prospect?.id}`, (spokeFor.get(`${m.who}|${m.prospect?.id}`) ?? 0) + 1);
  const voices: Voice[] = [];
  const personas = personasOf(st.seed, st.scouts);
  st.scouts.forEach((scout, order) => {
    const mine = wrote.get(scout.id);
    if (mine === undefined) return;
    // Whether he speaks up for a man he has not spoken for yet this draft: likely, not certain (T.12). One draw a scout a pick, made only when he has such a man.
    let says: number | null = null;
    const saysNow = (): number => (says ??= streamOf(st.seed, `${d.year}:${pk.overall}:${scout.id}`, 'talk:says')());
    const his: Voice[] = [];
    for (const [id, w] of mine) {
      const p = byId.get(id);
      if (p === undefined || !isHis(w)) continue;
      const at = ours.get(id) ?? Infinity;
      if (w.feeling === 'for' && at >= T.draft.reach) continue;
      if (!inRange(p, pk.overall)) {
        // Too early for a man he is only for: he says nothing of him here. A must man: he says it is early, once a draft, on the same draw as a first must voice.
        if (w.feeling === 'for' || saidEarly.has(`${scout.id}|${id}`) || saysNow() >= T.draft.says.must) continue;
        // His very next pick has him in range: wait for it; only a later one: wait, said as later; none: move down.
        his.push({ scout: scout.id, p, w, kind: later.length > 0 && inRange(p, later[0]!) ? 'earlyNext' : later.some((o) => inRange(p, o)) ? 'earlyLater' : 'earlyDown', strength: 0.5, ours: at, order });
        continue;
      }
      // He has made his case for this man at earlier picks: he makes it again less and less often.
      const times = spokeFor.get(`${scout.id}|${id}`) ?? 0;
      if (times > 0 && streamOf(st.seed, `${d.year}:${pk.overall}:${scout.id}:${id}`, 'talk:draft')() >= Math.pow(T.draft.again, times)) continue;
      if (times === 0) {
        const chance = w.feeling === 'must' ? T.draft.says.must : Math.min(1, T.draft.says.for * T.letter.talkFactor[(personas.get(scout.id)?.talk ?? 2) - 1]!);
        if (saysNow() >= chance) continue;
      }
      const kind = times > 0 || saidNow.has(`${scout.id}|${id}`) ? 'still' : w.feeling === 'for' ? 'kid' : w.count >= 2 ? 'must' : 'must1';
      his.push({ scout: scout.id, p, w, kind, strength: w.feeling === 'must' ? 2 : 1, ours: at, order });
    }
    his.sort((a, b) => b.strength - a.strength || b.w.count - a.w.count || a.ours - b.ours);
    if (his[0] !== undefined) voices.push(his[0]);
    else if (warns && mine.get(best!)?.feeling === 'bust') voices.push({ scout: scout.id, p: byId.get(best)!, w: mine.get(best)!, kind: 'warn', strength: 0, ours: ours.get(best) ?? Infinity, order });
  });
  if (voices.length === 0) return st;
  voices.sort((a, b) => b.strength - a.strength || b.w.count - a.w.count || a.ours - b.ours || a.order - b.order);
  const first = voices[0]!;
  // A second voice: another scout, on another man, or one who warns against the man the first wants.
  const second = voices.slice(1).find((v) => (v.p.id !== first.p.id || (v.kind === 'warn') !== (first.kind === 'warn')) && !(v.kind === 'warn' && first.kind === 'warn'));
  const speak = [first];
  if (second !== undefined && streamOf(st.seed, `${d.year}:${pk.overall}`, 'talk:draft')() < T.draft.second) speak.push(second);
  let out = st;
  const heard = heardOf(st, `draft|${d.year}|`);
  for (const v of speak) {
    const slots = slotsOf(v.p, v.w);
    // A `still` line only while one his tone allows is yet unsaid this draft; when all are said, the man's usual words (no sentence twice in one draft).
    const used = v.kind === 'still' && linesFor(BITS.draft.still, personas.get(v.scout), slots).every((t) => heard.some((h) => patternOf(t).test(h)));
    const kind = !used ? v.kind : v.w.feeling === 'for' ? 'kid' : v.w.count >= 2 ? 'must' : 'must1';
    const text = lineOf(out, v.scout, bankOf(kind), personas.get(v.scout), slots, `${stamp}${v.scout}|${v.p.id}`, heard);
    heard.push(text);
    const early = v.kind === 'earlyNext' || v.kind === 'earlyLater' ? 'next' as const : v.kind === 'earlyDown' ? 'down' as const : undefined;
    // An early line's key is its own (the AI's words for a plain line are not its words).
    out = say(out, { who: v.scout, from: 'them', kind: 'draft', prospect: { id: v.p.id, name: v.p.name }, feeling: v.w.feeling!, text, k: early === undefined ? `${stamp}${v.p.id}` : `${stamp}${v.p.id}|early`, ...(early === undefined ? {} : { early }) });
  }
  return out;
}

/**
 * After any pick (`pick`, made; `st` the league just after it, its `draft.auto` true when the staff made the pick for the GM): every scout who wrote about the man taken keeps a call (his last feeling, the date and words of the letter it was in, the pick).
 * The GM's pick: a scout whose man he took remembers it (`tookHis`) and some of the time says so (`after` / `took`); one whose must man was still there remembers being passed over
 * (`passedHis`, once a draft a man: the first time; not when the man taken is one of his) and some of the time says so (`after` / `passed`, once a draft about one man); one who called the man taken a bust remembers that (`tookHisBust`), and says
 * nothing. One memo of each kind a scout a pick; one draw a scout a pick, of `streamOf(seed, year:overall:scout, 'talk:after')`, made only when he might speak.
 * Another team's pick with `gmPicks` (the GM making his own picks: auto off, not "Sim to end"; `st.draft.auto` is the staff's pick, true for another team's): a scout may say a man
 * of his just went (`gone`) or is still there as the GM's pick comes near (`near`), `waitVoice`.
 */
export function afterPick(st: LeagueState, pick: DraftPick, gmPicks = false): LeagueState {
  const d = st.draft;
  if (st.talk === undefined || st.scouts === undefined || st.prospects === undefined || d === undefined || d === null || pick.prospect === null) return st;
  const id = pick.prospect;
  const p = st.prospects.find((q) => q.id === id);
  if (p === undefined) return st;
  const wrote = wroteOf(st);
  let out = st;
  const calls: Call[] = [];
  for (const scout of st.scouts) {
    const w = wrote.get(scout.id)?.get(id);
    // His words on the man are the letter his feeling stood in, as the GM read it (the AI's when it was kept).
    if (w?.last != null && w.feeling !== null) {
      const said = clean(w.last.ai ?? w.last.text);
      calls.push({ scout: scout.id, prospect: id, name: p.name, feeling: w.feeling, date: w.last.date, pick: { year: d.year, round: pick.round, overall: pick.overall, team: pick.club }, ...(said === '' ? {} : { said }) });
    }
  }
  if (calls.length > 0) out = { ...out, talk: { ...out.talk!, calls: [...out.talk!.calls, ...calls].slice(-T.calls.cap) } };
  // Another team's pick while the GM makes his own: what a scout says while he waits.
  if (pick.club !== st.userClub && gmPicks) out = waitVoice(out, pick, p, wrote);
  // A computer team's pick, or the staff's pick for the GM (`auto`, T.14): only the calls.
  if (pick.club !== st.userClub || d.auto) return out;
  const personas = personasOf(st.seed, st.scouts);
  const stamp = `after|${d.year}|${pick.overall}|`;
  const heard = heardOf(st, `after|${d.year}|`);
  for (const scout of st.scouts) {
    const mine = wrote.get(scout.id);
    if (mine === undefined) continue;
    const persona = personas.get(scout.id);
    const draw = (): number => streamOf(st.seed, `${d.year}:${pick.overall}:${scout.id}`, 'talk:after')();
    const w = mine.get(id);
    if (isHis(w)) {
      out = remember(out, scout.id, { what: 'tookHis', about: id, weight: T.weights.tookHis });
      if (draw() < T.draft.took * T.letter.talkFactor[(persona?.talk ?? 2) - 1]!) {
        const text = lineOf(out, scout.id, BITS.after.took, persona, { last: lastName(p) }, `${stamp}${scout.id}`, heard);
        heard.push(text);
        out = say(out, { who: scout.id, from: 'them', kind: 'after', prospect: { id, name: p.name }, feeling: w!.feeling!, text, k: `${stamp}${scout.id}` });
      }
      continue;
    }
    // His must man still there when the GM picked: the one he wrote about most, then our order.
    // Once a draft a man (T.11): a must man the GM has already passed on is not counted again.
    const before = new Set((out.talk!.memory[scout.id] ?? []).filter((m) => m.what === 'passedHis').map((m) => m.about));
    // A man he said this pick was early for (Task 15): the GM waiting on him is no pass on his man.
    for (const m of out.talk!.messages) if (m.who === scout.id && isEarly(m) && m.k?.startsWith(`draft|${d.year}|${pick.overall}|`) === true) before.add(m.prospect?.id);
    const passed = [...mine].map(([pid, x]) => ({ q: st.prospects!.find((q) => q.id === pid), x }))
      .filter((c): c is { q: Prospect; x: Wrote } => c.q !== undefined && c.x.feeling === 'must' && c.q.year === d.year && c.q.club === null && !before.has(c.q.id))
      .sort((a, b) => b.x.count - a.x.count || (a.q.id < b.q.id ? -1 : 1))[0];
    if (passed !== undefined) {
      out = remember(out, scout.id, { what: 'passedHis', about: passed.q.id, weight: T.weights.passedHis });
      // He says it once a draft about a man; after that he lets it be.
      const saidSo = (out.talk!.messages).some((m) => m.kind === 'after' && m.who === scout.id && m.prospect?.id === passed.q.id && m.k?.startsWith(`after|${d.year}|`) === true);
      if (!saidSo && draw() < (persona?.attitude === 'hard' ? T.draft.passedHard : T.draft.passed)) {
        const text = lineOf(out, scout.id, BITS.after.passed, persona, { last: lastName(passed.q) }, `${stamp}${scout.id}`, heard);
        heard.push(text);
        out = say(out, { who: scout.id, from: 'them', kind: 'after', prospect: { id: passed.q.id, name: passed.q.name }, feeling: 'must', text, k: `${stamp}${scout.id}` });
      }
    }
    if (w?.feeling === 'bust') out = remember(out, scout.id, { what: 'tookHisBust', about: id, weight: T.weights.tookHisBust });
  }
  return out;
}

/** The teams' nicknames of two words: a team's name is its city and its nickname, the nickname one word unless it is one of these (the page splits names by the same list). */
export const TWO_WORD_NICKS: readonly string[] = ['Maple Leafs', 'Red Wings', 'Blue Jackets', 'Golden Knights'];
/** A team as a man says it at the table: its city, as the page's short name has it ("Colorado"); a New York team by its nickname ("the Rangers"), the two sharing a city. */
function teamSaid(st: LeagueState, id: string): string {
  const name = st.clubs.find((c) => c.id === id)?.name ?? id;
  const nick = TWO_WORD_NICKS.find((n) => name.endsWith(` ${n}`)) ?? name.slice(name.lastIndexOf(' ') + 1);
  const city = name.slice(0, Math.max(0, name.length - nick.length - 1));
  return city === '' ? name : city === 'New York' ? `the ${nick}` : city;
}
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

type Wait = { scout: PersonId; p: Prospect; w: Wrote; kind: 'gone' | 'near'; strength: number; ours: number; order: number; bank: readonly string[] };

/**
 * Another team has just made `pick` (of `taken`), the GM making his own picks and one still to make in this draft (`st.draft.at` the pick on the clock next): a scout whose man was
 * just taken says so (`gone`), or one whose man is still there with the GM's pick 1 to `wait.near` picks away says that (`near`), some of the time (`TUNING.talk.draft.wait`). One
 * draw a scout a pick of each, `talk:gone` and `talk:near`; a `near` chance is x `draft.again` for each time this draft he has brought that man up already (on the clock or here).
 * At most `wait.perPick` lines, and at most `wait.nearPerOwn` near lines for one pick of the GM's across the table. A man he has brought up already (on the clock, waiting, or
 * after a pick of the GM's) is said from `near.again`; a man he spoke up for at a pick the GM has made (another taken), from `gone.passed`. Task 15: a `near` line only for a man in
 * range at the GM's coming pick (`rangeOf`); a line that a pick was early for the man is no case made for him (not `gone.passed`).
 * Nothing is remembered: the GM had no pick to make.
 */
function waitVoice(st: LeagueState, pick: DraftPick, taken: Prospect, wrote: Map<PersonId, Map<string, Wrote>>): LeagueState {
  const d = st.draft!, W = T.draft.wait;
  const g = d.picks.findIndex((pk, i) => i >= d.at && pk.club === st.userClub && pk.prospect === null);
  if (g < 0) return st;
  // The picks to be made before the GM's: from the one on the clock next.
  const n = g - d.at, gm = d.picks[g]!.overall;
  const personas = personasOf(st.seed, st.scouts!);
  const factor = (id: PersonId): number => T.letter.talkFactor[(personas.get(id)?.talk ?? 2) - 1]!;
  const board = ourBoard(st, d.year);
  const at = new Map(board.map((id, i) => [id, i] as const));
  const byId = new Map(st.prospects!.filter((p) => p.year === d.year && p.club === null).map((p) => [p.id, p] as const));
  const left = new Map(board.filter((id) => byId.has(id)).map((id, i) => [id, i] as const));
  const nearFor = st.talk!.messages.filter((m) => m.kind === 'near' && m.k?.startsWith(`near|${d.year}|${gm}|`) === true);
  const nearSaid = new Set(nearFor.map((m) => `${m.who}|${m.prospect?.id}`));
  // At most `nearPerOwn` near lines for one pick of the GM's, across the whole table (more reads as a countdown).
  const nearOpen = nearFor.length < W.nearPerOwn;
  // How many times this draft each scout has brought each man up (on the clock or while waiting): he says it again less and less often, as on the clock.
  const spokeFor = new Map<string, number>();
  for (const m of st.talk!.messages) if ((m.kind === 'draft' || m.kind === 'near') && m.feeling !== 'bust' && m.k?.startsWith(`${m.kind}|${d.year}|`) === true) spokeFor.set(`${m.who}|${m.prospect?.id}`, (spokeFor.get(`${m.who}|${m.prospect?.id}`) ?? 0) + 1);
  // A man he named after one of the GM's picks this draft ("I'd have gone him") he has brought up too: the next word on him is from `near.again` (it does not fade him).
  const named = new Set(st.talk!.messages.filter((m) => m.kind === 'after' && m.k?.startsWith(`after|${d.year}|`) === true).map((m) => `${m.who}|${m.prospect?.id}`));
  // He spoke up for the man just taken at one of the GM's picks of this draft, and the GM took another: on the clock (`draft`), or while waiting for a pick of the GM's since made (`near`).
  // A line that the pick was early for him is no case made for him (Task 15): the GM waited on him as the scout said.
  const passedFor = (who: PersonId): boolean => st.talk!.messages.some((m) => m.who === who && m.prospect?.id === taken.id && m.feeling !== 'bust' && !isEarly(m)
    && (m.kind === 'draft' || m.kind === 'near') && m.k?.startsWith(`${m.kind}|${d.year}|`) === true
    && d.picks[Number(m.k.split('|')[2]) - 1]?.prospect != null);
  // A man said to be still there only where the GM's coming pick is a sensible place for him (Task 15: the same test as on the clock).
  const inRange = rangeOf(st, d.year, byId);
  const cands: Wait[] = [];
  st.scouts!.forEach((scout, order) => {
    const mine = wrote.get(scout.id);
    if (mine === undefined) return;
    const w = mine.get(taken.id);
    if (isHis(w) && (w!.feeling === 'must' || n <= W.near)) {
      const chance = Math.min(1, (w!.feeling === 'must' ? W.gone.must : W.gone.for) * factor(scout.id));
      if (streamOf(st.seed, `${d.year}:${pick.overall}:${scout.id}`, 'talk:gone')() < chance) {
        cands.push({ scout: scout.id, p: taken, w: w!, kind: 'gone', strength: w!.feeling === 'must' ? 2 : 1, ours: at.get(taken.id) ?? Infinity, order, bank: passedFor(scout.id) ? BITS.wait.gone.passed : BITS.wait.gone.plain });
      }
    }
    if (!nearOpen || n < 1 || n > W.near) return;
    const his: Wait[] = [];
    for (const [id, x] of mine) {
      const p = byId.get(id), place = left.get(id) ?? Infinity;
      if (p === undefined || !isHis(x) || (x.feeling === 'for' && place >= T.draft.reach) || nearSaid.has(`${scout.id}|${id}`) || !inRange(p, gm)) continue;
      his.push({ scout: scout.id, p, w: x, kind: 'near', strength: x.feeling === 'must' ? 2 : 1, ours: at.get(id) ?? Infinity, order, bank: (spokeFor.get(`${scout.id}|${id}`) ?? 0) > 0 || named.has(`${scout.id}|${id}`) ? BITS.wait.near.again : BITS.wait.near.first });
    }
    if (his.length === 0) return;
    his.sort((a, b) => b.strength - a.strength || b.w.count - a.w.count || a.ours - b.ours);
    const draw = streamOf(st.seed, `${d.year}:${pick.overall}:${scout.id}`, 'talk:near')();
    const v = his.find((x) => draw < Math.min(1, (x.w.feeling === 'must' ? W.says.must : W.says.for) * factor(scout.id)) * Math.pow(T.draft.again, spokeFor.get(`${scout.id}|${x.p.id}`) ?? 0));
    if (v !== undefined) cands.push(v);
  });
  if (cands.length === 0) return st;
  cands.sort((a, b) => b.strength - a.strength || (a.kind === 'gone' ? 0 : 1) - (b.kind === 'gone' ? 0 : 1) || b.w.count - a.w.count || a.ours - b.ours || a.order - b.order);
  const heard = [`draft|${d.year}|`, `after|${d.year}|`, `near|${d.year}|`, `gone|${d.year}|`].flatMap((x) => heardOf(st, x));
  let out = st;
  for (const v of cands.slice(0, W.perPick)) {
    const slots: Record<string, string> = v.kind === 'gone' ? { last: lastName(v.p), team: teamSaid(st, pick.club) }
      : { last: lastName(v.p), n: NUMBERS[n - 1]!, picks: `${NUMBERS[n - 1]!} pick${n === 1 ? '' : 's'}` };
    const said = lineOf(out, v.scout, v.bank, personas.get(v.scout), slots, `${v.kind}|${d.year}|${pick.overall}|${v.scout}|${v.p.id}`, heard);
    // Each sentence starts with a capital (a slot may open one: "two more to go").
    const text = said.replace(/(^|[.?!:] )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
    heard.push(text);
    out = say(out, { who: v.scout, from: 'them', kind: v.kind, prospect: { id: v.p.id, name: v.p.name }, feeling: v.w.feeling!, text, k: v.kind === 'gone' ? `gone|${d.year}|${pick.overall}|${v.p.id}` : `near|${d.year}|${gm}|${v.p.id}|${d.at}` });
  }
  return out;
}

/** His NHL regular-season games, points and (a goalie) wins to date: his past seasons in the league (`careers`) and, while a season is open, this one's books. A goalie's points are none. */
function playedOf(st: LeagueState, id: string): { gp: number; pts: number; w: number | null } {
  let gp = 0, pts = 0, w: number | null = null;
  for (const l of st.careers?.[id]?.r ?? []) {
    gp += l[2] as number;
    // A skater's line: [year, team, gp, g, a, ...] (9 long); a goalie's: [year, team, gp, w, ...] (10 long).
    if (l.length === 9) pts += (l[3] as number) + (l[4] as number);
    else w = (w ?? 0) + (l[3] as number);
  }
  if (st.offseason === null) {
    const s = st.stats.regular.skaters[id], g = st.stats.regular.goalies[id];
    if (s !== undefined) { gp += s.gp; pts += s.g + s.a; } else if (g !== undefined) { gp += g.gp; w = (w ?? 0) + g.w; }
  }
  return { gp, pts, w };
}

/**
 * One scout's calls, oldest first, each with what the man is now: on a team's roster (that team, his games and points to date, a goalie's wins too (`w`; his points 0), his overall), a prospect whose rights a team holds
 * (that team, no overall), or gone (null). A mark only `calls.after` seasons after the pick or more: good when a man he must have or was for has played `calls.games` NHL games or one
 * he was against or called a bust fewer than `calls.few`; bad the other way round; else none.
 */
export function callsOf(st: LeagueState, scout: PersonId): { call: Call; now: { team: string | null; gp: number; pts: number; w?: number; overall: number | null } | null; mark: 'good' | 'bad' | null }[] {
  const C = T.calls;
  // Seasons played since a draft: the draft of the season in progress is played next season.
  const done = firstYear(st.season) + (st.offseason === null ? 0 : 1);
  return (st.talk?.calls ?? []).filter((c) => c.scout === scout).map((call) => {
    const { gp, pts, w } = playedOf(st, call.prospect);
    const club = st.clubs.find((c) => c.players.some((x) => x.id === call.prospect));
    const held = st.prospects?.find((q) => q.id === call.prospect && q.club !== null);
    const goalie = club?.players.find((x) => x.id === call.prospect)?.position === 'G' || held?.position === 'G';
    const wins = goalie || w !== null ? { w: w ?? 0 } : {};
    const now = club !== undefined ? { team: club.id, gp, pts, ...wins, overall: club.players.find((x) => x.id === call.prospect)!.overall }
      : held !== undefined ? { team: held.club, gp, pts, ...wins, overall: null } : null;
    const likes = call.feeling === 'must' || call.feeling === 'for', doubts = call.feeling === 'bust' || call.feeling === 'against';
    let mark: 'good' | 'bad' | null = null;
    if (done - call.pick.year >= C.after && (likes || doubts)) {
      if (gp >= C.games) mark = likes ? 'good' : 'bad';
      else if (gp < C.few) mark = likes ? 'bad' : 'good';
    }
    return { call, now, mark };
  });
}

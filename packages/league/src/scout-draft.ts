/**
 * The draft and the scouts (`LeagueState.talk`). When the GM's team is on the clock the table talks about the men around the pick: a scout whose man is one of them speaks up, another
 * who doubts that man may say so, and with nobody speaking up one may warn of the man the public lists have first (`draftVoices`); after each pick a scout remembers what the GM did with his man and says so some of the time, and any team's pick of a man a scout wrote about
 * is kept as one of his calls (`afterPick`); `callsOf` reads a scout's calls against what each man is now. Every choice is a draw of a named stream or a hash: the same save says the
 * same things. Nothing here moves a ranking, a board or a pick; a league without `talk` is returned as it is, with no draw made.
 */
import { streamOf } from './growth';
import { finishCheck } from './interview-check';
import { firstYear } from './labels';
import { isRealProspect, publicRank } from './prospects';
import { BITS, type Feeling } from './scout-bits';
import { fill, personasOf, sharesFamily, slotsOk, unit, type Persona } from './scout-note';
import { splitPrefix } from './scout-tags';
import { ourBoard, staffView } from './scouting';
import { clean } from './said';
import { leadOf } from './report';
import { isThinLine } from './scout-letters';
import { remember, say, toldNow, type Call, type Message, type PersonId } from './talk';
import { TUNING } from './tuning';
import type { DraftPick, LeagueState, Prospect } from './types';
import { hashString } from './util';

const T = TUNING.talk;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const lastName = (p: Prospect): string => p.name.slice(p.name.indexOf(' ') + 1);

/**
 * What one scout has written or said about one man: how many letters, and his last feeling and the letter it was in. `seen`: no letter, only the staff's read of a man he leads on
 * (`viewsOf`): he has told the GM nothing of him.
 */
type Wrote = { count: number; feeling: Feeling | null; last: Message | null; seen?: true };

/** Each scout's letters and answers about each man (`trip`, `again`, `reply`), by scout and man; a "not much to tell you" is none (it is no stand on the man). */
function wroteOf(st: LeagueState): Map<PersonId, Map<string, Wrote>> {
  const out = new Map<PersonId, Map<string, Wrote>>();
  for (const m of st.talk?.messages ?? []) {
    if (m.interviewCheck && !m.feeling) continue; // No prediction to stand behind.
    if (m.from !== 'them' || m.prospect === undefined || (m.kind !== 'trip' && m.kind !== 'again' && m.kind !== 'reply') || isThinLine(m.text)) continue;
    let mine = out.get(m.who);
    if (mine === undefined) { mine = new Map(); out.set(m.who, mine); }
    const w = mine.get(m.prospect.id);
    if (w === undefined) mine.set(m.prospect.id, { count: 1, feeling: m.feeling ?? null, last: m.feeling === undefined ? null : m });
    else { w.count++; if (m.feeling !== undefined) { w.feeling = m.feeling; w.last = m; } }
  }
  return out;
}
/**
 * Who has a view on each of `men` (Task 17 fix round 1): each scout's letters (`wrote`), and the staff's lead on a man he has seen at least `findings.word.minViews` games
 * (`leadOf`), with the feeling his note would carry. A letter's feeling wins over the read's (his last word stands); a lead who wrote about the man with no feeling takes the read's.
 */
function viewsOf(st: LeagueState, wrote: Map<PersonId, Map<string, Wrote>>, men: ReadonlyMap<string, Prospect>): Map<PersonId, Map<string, Wrote>> {
  const out = new Map([...wrote].map(([who, mine]) => [who, new Map(mine)] as const));
  for (const [id, p] of men) {
    const lead = leadOf(st, p);
    if (lead === null) continue;
    let mine = out.get(lead.scout.id);
    if (mine === undefined) { mine = new Map(); out.set(lead.scout.id, mine); }
    const had = mine.get(id);
    if (had === undefined) mine.set(id, { count: 0, feeling: lead.feeling, last: null, seen: true });
    else if (had.feeling === null) mine.set(id, { ...had, feeling: lead.feeling });
  }
  return out;
}
/**
 * A table line that leans on an earlier letter or word to the GM ("I told you", "I wrote you", "you know where I stand", "remember", a month): not said of a man he has only seen.
 * Read against every line of `kid`, `must`, `must1`, `warn` and `doubt`.
 */
const SAID_BEFORE = /\{when\}|\b(told you|wrote you|talking about|stop saying|know where I stand|keep going on|remember)\b/i;
/** The lines a scout says of a man he has only seen: a must man from `must` and `must1` together, a man he is for from `kid`, a doubt from its bank; none that leans on an earlier word. */
const seenLines = (kind: 'kid' | 'must' | 'must1' | 'warn' | 'doubt' | 'still'): string[] =>
  (kind === 'must' || kind === 'must1' ? [...BITS.draft.must, ...BITS.draft.must1] : BITS.draft[kind]).filter((raw) => !SAID_BEFORE.test(splitPrefix(raw).text));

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

/** `warn` and `doubt`: a scout who called the man against or a bust (`warn` when the man is the one the public lists have first among the pick's men, `doubt` otherwise). */
type Voice = { scout: PersonId; p: Prospect; w: Wrote; kind: 'kid' | 'must' | 'must1' | 'warn' | 'doubt' | 'still'; strength: number; ours: number; order: number; plain?: true };

/** The most men still on the board the public list may have above a man at pick `o` for him to be one of the men the table chooses between there (Task 15). */
const roomOf = (o: number): number => Math.floor(T.draft.early.base + T.draft.early.share * o);
/** A man the staff marks as a gem: the test that puts the stone on his card for the GM (`views-prospects.ts`), read only. */
function gemOf(st: LeagueState, p: Prospect): boolean {
  if (isRealProspect(p)) return false;
  const v = staffView(st, p);
  return v.scouted && v.gem !== null;
}
/**
 * The in-range test of Task 15 for the class of `year` as the board stands (`left`: the men of the class still on it, by id): whether at pick `o` a man is a sensible pick, at most
 * `roomOf(o)` men still on the board above him on the public list, or `early.gem` times that for a man the staff marks as a gem. Shared by the voices on the clock, the words after
 * the GM's pick, the lines while waiting and `aroundPick`.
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
/**
 * A line of an older save that a pick was early for his man (Task 15; no such line is written now): no voice of his for the man (it does not fade him, and it is no pass when the
 * GM goes elsewhere).
 */
const isEarly = (m: Message): boolean => m.kind === 'draft' && m.early !== undefined;
/** A line on the clock against a man (a warning or a doubt): no voice for him. */
const isWarn = (m: Message): boolean => m.feeling === 'bust' || m.feeling === 'against';
/** The men of the open draft's class on the board just before pick `overall` was made (the men taken at it or later back on it), by id. */
function boardBefore(st: LeagueState, overall: number): Map<string, Prospect> {
  const d = st.draft!;
  const gone = new Set(d.picks.slice(0, Math.max(0, overall - 1)).map((x) => x.prospect));
  return new Map((st.prospects ?? []).filter((p) => p.year === d.year && !gone.has(p.id)).map((p) => [p.id, p] as const));
}

/**
 * With the GM's team on the clock, the scouts speak (messages of kind `draft`), once a pick, about the pick's men: the men still on the board that `rangeOf` has as a sensible pick
 * here (Task 17). Nobody else is put forward, warned about or named at this pick; a man far down the lists comes up when the draft gets near him. Each scout's strongest man among
 * them (a must man before a man he is for, then the man he wrote about most, then our order; a man he is for only within `draft.reach` of the top of our board among the men left).
 * Nothing is said while the staff make the GM's picks (`auto`). A man he has not spoken for yet this draft is put forward only when the scout's draw (`talk:says`) is under
 * `draft.says` (a man he is for: `says.for` x his talk factor; a must man: `says.must`). One voice a pick, the strongest. A second when the pick's draw is under `draft.second`:
 * first another scout who called the first voice's man against or a bust in his letters (bust before against, then the one who wrote about him most, then staff order), said from
 * `warn` when that man is the one the public lists have first among the pick's men and from `doubt` otherwise; else another scout's man; else, in the first `draft.warnRounds`
 * rounds, a warning on the public lists' first man from a scout who called him a bust. With nobody putting a man forward that warning can be the only voice. A man is warned about
 * once a draft, by anyone. A man he spoke up for at an earlier pick of this draft, still there, is said as such (`still`), and only when a draw is under `draft.again` to the power
 * of the times he has spoken for him; a man he said was still there while the GM waited for this very pick (`near`) is said as `still` too, but that line does not fade him (final
 * review, Important 1). A `still` line is one not yet said this draft; when every `still` line his tone allows has been said, he speaks from the man's usual bank. No line is said
 * twice in one draft while the bank has another. When no scout has a view on any of the pick's men, nobody speaks.
 * Fix round 1: a scout's view is his letters, or his read of a man he is the staff's lead on (`viewsOf`); a man he has only seen is never `still` and is said from the lines that
 * lean on no earlier word (`seenLines`). The lead on our board's first man among the pick's men may put him forward though he thinks him no more than fine, from those `kid`
 * lines on the `says.for` draw (stored feeling `fine`), after any man a scout must have or is for. When every such line his tone allows has been said this draft, he lets it be.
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
  // The pick's men: the men the table is choosing between here.
  const inRange = rangeOf(st, d.year, byId);
  const men = new Map([...byId].filter(([, p]) => inRange(p, pk.overall)));
  const best = publicRank(st, d.year).find((id) => men.has(id));
  // Who has a view on the pick's men: his letters, and the lead's read of a man he has seen enough (fix round 1).
  const wrote = viewsOf(st, wroteOf(st), men);
  // Our board's first man among the pick's men, and the staff's lead on him: the lead may put him forward though he thinks no more of him than fine (fix round 1).
  const top = [...ours.keys()].find((id) => men.has(id));
  const topLead = top === undefined ? null : leadOf(st, men.get(top)!)?.scout.id ?? null;
  // The voices of this draft so far: who spoke up for whom (a man he said was still there while the GM waited counts as one of them; an older save's early line does not).
  const earlierVoices = st.talk.messages.filter((m) => (m.kind === 'draft' || m.kind === 'near') && m.k?.startsWith(`${m.kind}|${d.year}|`) === true && !isWarn(m) && !isEarly(m));
  // A man he said was still there while the GM waited for this very pick: said as still there, but that line is no reason to say it less often (only earlier picks fade him).
  const nearNow = `near|${d.year}|${pk.overall}|`;
  const saidNow = new Set(earlierVoices.filter((m) => m.kind === 'near' && m.k!.startsWith(nearNow)).map((m) => `${m.who}|${m.prospect?.id}`));
  // A warning is said once a draft a man, by anyone (T.15).
  const warned = new Set(st.talk.messages.filter((m) => m.kind === 'draft' && m.k?.startsWith(`draft|${d.year}|`) === true && isWarn(m)).map((m) => m.prospect?.id));
  const spokeFor = new Map<string, number>();
  for (const m of earlierVoices) if (!(m.kind === 'near' && m.k!.startsWith(nearNow))) spokeFor.set(`${m.who}|${m.prospect?.id}`, (spokeFor.get(`${m.who}|${m.prospect?.id}`) ?? 0) + 1);
  const voices: Voice[] = [];
  const personas = personasOf(st.seed, st.scouts);
  const heard = heardOf(st, `draft|${d.year}|`);
  const orderOf = new Map(st.scouts.map((s, i) => [s.id, i] as const));
  st.scouts.forEach((scout, order) => {
    const mine = wrote.get(scout.id);
    if (mine === undefined) return;
    // Whether he speaks up for a man he has not spoken for yet this draft: likely, not certain (T.12). One draw a scout a pick, made only when he has such a man.
    let says: number | null = null;
    const saysNow = (): number => (says ??= streamOf(st.seed, `${d.year}:${pk.overall}:${scout.id}`, 'talk:says')());
    const his: Voice[] = [];
    for (const [id, w] of mine) {
      const p = men.get(id);
      // Our first man here, a fine man to his lead: he may say he would take him, as he would a man he is for.
      const fine = id === top && scout.id === topLead && w.feeling === 'fine';
      if (p === undefined || (!isHis(w) && !fine)) continue;
      const at = ours.get(id) ?? Infinity;
      if (w.feeling === 'for' && at >= T.draft.reach) continue;
      // He has made his case for this man at earlier picks: he makes it again less and less often.
      const times = spokeFor.get(`${scout.id}|${id}`) ?? 0;
      if (times > 0 && streamOf(st.seed, `${d.year}:${pk.overall}:${scout.id}:${id}`, 'talk:draft')() >= Math.pow(T.draft.again, times)) continue;
      if (times === 0) {
        const chance = w.feeling === 'must' ? T.draft.says.must : Math.min(1, T.draft.says.for * T.letter.talkFactor[(personas.get(scout.id)?.talk ?? 2) - 1]!);
        if (saysNow() >= chance) continue;
      }
      // A man he has only seen: never `still` (he has told the GM nothing of him), and his words come from `seenLines`.
      // Our first man, fine to him: from `kid`, none of it leaning on an earlier word, and after any man he is for or must have.
      const kind = fine ? 'kid' : w.seen === true ? (w.feeling === 'for' ? 'kid' : 'must') : times > 0 || saidNow.has(`${scout.id}|${id}`) ? 'still' : w.feeling === 'for' ? 'kid' : w.count >= 2 ? 'must' : 'must1';
      // Those few lines all said this draft (in his tone): he lets it be, rather than say one twice.
      if ((fine || w.seen === true) && linesFor(seenLines(kind), personas.get(scout.id), slotsOf(p, w)).every((t) => heard.some((h) => patternOf(t).test(h)))) continue;
      his.push({ scout: scout.id, p, w, kind, strength: w.feeling === 'must' ? 2 : fine ? 0.5 : 1, ours: at, order, ...(fine || w.seen === true ? { plain: true as const } : {}) });
    }
    his.sort((a, b) => b.strength - a.strength || b.w.count - a.w.count || a.ours - b.ours);
    if (his[0] !== undefined) voices.push(his[0]);
  });
  voices.sort((a, b) => b.strength - a.strength || b.w.count - a.w.count || a.ours - b.ours || a.order - b.order);
  /** A scout other than `not` who called `p` one of `feelings` in his letters, as a voice against him (bust before against, then the most letters, then staff order); none once he was warned about this draft. */
  const against = (p: Prospect, not: PersonId | null, feelings: readonly string[]): Voice | undefined => {
    if (warned.has(p.id)) return undefined;
    const them = st.scouts!.flatMap((s) => {
      const w = wrote.get(s.id)?.get(p.id);
      return s.id === not || w === undefined || w.feeling === null || !feelings.includes(w.feeling) ? [] : [{ scout: s.id, p, w, kind: p.id === best ? 'warn' as const : 'doubt' as const, strength: 0, ours: ours.get(p.id) ?? Infinity, order: orderOf.get(s.id)! }];
    });
    them.sort((a, b) => (a.w.feeling === 'bust' ? 0 : 1) - (b.w.feeling === 'bust' ? 0 : 1) || b.w.count - a.w.count || a.order - b.order);
    return them[0];
  };
  // The public lists' first man here, warned of by a scout who called him a bust: in the first rounds only (T.15).
  const listsWarn = (not: PersonId | null): Voice | undefined => (best !== undefined && pk.round <= T.draft.warnRounds ? against(men.get(best)!, not, ['bust']) : undefined);
  const first = voices[0] ?? listsWarn(null);
  if (first === undefined) return st;
  const speak = [first];
  if (first.kind !== 'warn' && first.kind !== 'doubt') {
    // A second voice: one who doubts the first's man; else another scout on another man; else a warning on the lists' first man.
    const second = against(first.p, first.scout, ['bust', 'against']) ?? voices.slice(1).find((v) => v.p.id !== first.p.id) ?? (best === first.p.id ? undefined : listsWarn(first.scout));
    if (second !== undefined && streamOf(st.seed, `${d.year}:${pk.overall}`, 'talk:draft')() < T.draft.second) speak.push(second);
  }
  let out = st;
  for (const v of speak) {
    const slots = slotsOf(v.p, v.w);
    // A `still` line only while one his tone allows is yet unsaid this draft; when all are said, the man's usual words (no sentence twice in one draft).
    const used = v.kind === 'still' && linesFor(BITS.draft.still, personas.get(v.scout), slots).every((t) => heard.some((h) => patternOf(t).test(h)));
    const kind = !used ? v.kind : v.w.feeling === 'for' ? 'kid' : v.w.count >= 2 ? 'must' : 'must1';
    const plain = v.plain === true || v.w.seen === true;
    // A second voice from the few lines of a man he has only seen, all of them said by now: he lets it be.
    if (plain && linesFor(seenLines(kind), personas.get(v.scout), slots).every((t) => heard.some((h) => patternOf(t).test(h)))) continue;
    const text = lineOf(out, v.scout, plain ? seenLines(kind) : BITS.draft[kind], personas.get(v.scout), slots, `${stamp}${v.scout}|${v.p.id}`, heard);
    heard.push(text);
    out = say(out, { who: v.scout, from: 'them', kind: 'draft', prospect: { id: v.p.id, name: v.p.name }, feeling: v.w.feeling!, text, k: `${stamp}${v.p.id}` });
  }
  return out;
}

/**
 * The men around the GM's pick that a line at the table was said for (Task 17), for the AI's facts: a `draft` line, the pick's men at its pick (the board as it stood just before it);
 * a `gone` line, the men still in range at the GM's coming pick just after that pick was made. In our board's order, the line's own man left out, each with the speaker's last
 * feeling from his letters (null: he has not written about him). Empty for any other line, a line of another draft, or a `gone` line with no pick of the GM's after it.
 */
export function aroundPick(st: LeagueState, m: Message): { id: string; name: string; feeling: Feeling | null }[] {
  const d = st.draft;
  if (st.prospects === undefined || d === undefined || d === null || m.k === undefined || (m.kind !== 'draft' && m.kind !== 'gone')) return [];
  const [, y, o] = m.k.split('|');
  const overall = Number(o);
  if (Number(y) !== d.year || !Number.isInteger(overall) || overall < 1) return [];
  const at = m.kind === 'draft' ? overall : d.picks.slice(overall).find((x) => x.club === st.userClub)?.overall;
  if (at === undefined) return [];
  const board = boardBefore(st, m.kind === 'draft' ? overall : overall + 1);
  const inRange = rangeOf(st, d.year, board);
  const men = new Map(ourBoard(st, d.year).flatMap((id) => { const p = board.get(id); return p === undefined || id === m.prospect?.id || !inRange(p, at) ? [] : [[id, p] as const]; }));
  // His view of each: his letters, else his read as the staff's lead on the man (fix round 1).
  const mine = viewsOf(st, wroteOf(st), men).get(m.who);
  return [...men].map(([id, p]) => ({ id, name: p.name, feeling: mine?.get(id)?.feeling ?? null }));
}

/**
 * After any pick (`pick`, made; `st` the league just after it, its `draft.auto` true when the staff made the pick for the GM): every scout who wrote about the man taken keeps a call (his last feeling, the date and words of the letter it was in, the pick).
 * The GM's pick: a scout whose man he took remembers it (`tookHis`) and some of the time says so (`after` / `took`); one whose must man was still there remembers being passed over
 * (`passedHis`, once a draft a man: the first time; not when the man taken is one of his) and some of the time says so (`after` / `passed`, once a draft about one man; only
 * about one of that pick's men, the board as it stood just before it: a man far down the lists is not named at this pick, Task 17); one who called the man taken a bust remembers that (`tookHisBust`), and says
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
  // A checked opinion enters the same ledger as a letter, including on an automatic pick.
  let out = st.talk.interviews ? finishCheck(st, id) : st;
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
  // Whether a man was one of this pick's men, the board as it stood just before it (the man taken back on it).
  let rangeHere: ((q: Prospect, o: number) => boolean) | null = null;
  const wasHere = (q: Prospect): boolean => (rangeHere ??= rangeOf(st, d.year, boardBefore(st, pick.overall)))(q, pick.overall);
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
    // A man he said this pick was early for (an older save's line, Task 15): the GM waiting on him is no pass on his man.
    for (const m of out.talk!.messages) if (m.who === scout.id && isEarly(m) && m.k?.startsWith(`draft|${d.year}|${pick.overall}|`) === true) before.add(m.prospect?.id);
    const passed = [...mine].map(([pid, x]) => ({ q: st.prospects!.find((q) => q.id === pid), x }))
      .filter((c): c is { q: Prospect; x: Wrote } => c.q !== undefined && c.x.feeling === 'must' && c.q.year === d.year && c.q.club === null && !before.has(c.q.id))
      .sort((a, b) => b.x.count - a.x.count || (a.q.id < b.q.id ? -1 : 1))[0];
    if (passed !== undefined) {
      out = remember(out, scout.id, { what: 'passedHis', about: passed.q.id, weight: T.weights.passedHis });
      // He says it once a draft about a man; after that he lets it be.
      const saidSo = (out.talk!.messages).some((m) => m.kind === 'after' && m.who === scout.id && m.prospect?.id === passed.q.id && m.k?.startsWith(`after|${d.year}|`) === true);
      if (!saidSo && wasHere(passed.q) && draw() < (persona?.attitude === 'hard' ? T.draft.passedHard : T.draft.passed)) {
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

/**
 * The `gone.plain` lines a lead may say of our first man around the coming pick when he goes (fix round 1): all but the one that calls him "my guy" (he made no case for him).
 * Each of the others says only that he went, that it stings, or that he was a good one: none that he rated him above the lists, wanted him more than anyone, or told the GM before.
 */
const GONE_TOOK = BITS.wait.gone.plain.filter((raw) => !/\bmy guy\b/i.test(splitPrefix(raw).text));

type Wait = { scout: PersonId; p: Prospect; w: Wrote; kind: 'gone' | 'near'; strength: number; ours: number; order: number; bank: readonly string[] };

/**
 * Another team has just made `pick` (of `taken`), the GM making his own picks and one still to make in this draft (`st.draft.at` the pick on the clock next): a scout whose man was
 * just taken says so (`gone`), or one whose man is still there with the GM's pick 1 to `wait.near` picks away says that (`near`), some of the time (`TUNING.talk.draft.wait`). One
 * draw a scout a pick of each, `talk:gone` and `talk:near`; a `near` chance is x `draft.again` for each time this draft he has brought that man up already (on the clock or here).
 * At most `wait.perPick` lines, and at most `wait.nearPerOwn` near lines for one pick of the GM's across the table. A man he has brought up already (on the clock, waiting, or
 * after a pick of the GM's) is said from `near.again`; a man he spoke up for at a pick the GM has made (another taken), from `gone.passed`. Task 15: a `near` line only for a man in
 * range at the GM's coming pick (`rangeOf`); an older save's line that a pick was early for the man is no case made for him (not `gone.passed`). Task 17: a `gone` line only for a
 * man who was in range at the GM's coming pick when he was taken (the board as it stood just before the pick): a man far from our pick going off the board is not remarked on.
 * Fix round 1: our board's first man among those around our coming pick (the board just before the pick), taken by another team 1 to `wait.near` picks before ours: the staff's
 * lead on him may say he went, on a for man's draw (`wait.gone.for`), from `GONE_TOOK`: not when his letters make the man one of his (that line is the letters'), nor when his
 * letter, or else his read, is against the man or calls him a bust. Nothing is remembered: the GM had no pick to make.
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
  for (const m of st.talk!.messages) if ((m.kind === 'draft' || m.kind === 'near') && !isWarn(m) && m.k?.startsWith(`${m.kind}|${d.year}|`) === true) spokeFor.set(`${m.who}|${m.prospect?.id}`, (spokeFor.get(`${m.who}|${m.prospect?.id}`) ?? 0) + 1);
  // A man he named after one of the GM's picks this draft ("I'd have gone him") he has brought up too: the next word on him is from `near.again` (it does not fade him).
  const named = new Set(st.talk!.messages.filter((m) => m.kind === 'after' && m.k?.startsWith(`after|${d.year}|`) === true).map((m) => `${m.who}|${m.prospect?.id}`));
  // He spoke up for the man just taken at one of the GM's picks of this draft, and the GM took another: on the clock (`draft`), or while waiting for a pick of the GM's since made (`near`).
  // An older save's line that the pick was early for him is no case made for him (Task 15): the GM waited on him as the scout said.
  const passedFor = (who: PersonId): boolean => st.talk!.messages.some((m) => m.who === who && m.prospect?.id === taken.id && !isWarn(m) && !isEarly(m)
    && (m.kind === 'draft' || m.kind === 'near') && m.k?.startsWith(`${m.kind}|${d.year}|`) === true
    && d.picks[Number(m.k.split('|')[2]) - 1]?.prospect != null);
  // A man said to be still there only where the GM's coming pick is a sensible place for him (Task 15: the same test as on the clock).
  const inRange = rangeOf(st, d.year, byId);
  // The man just taken was one of the men around our coming pick, the board as it stood just before he went (Task 17).
  const before = new Map([...byId, [taken.id, taken]]), nearBefore = rangeOf(st, d.year, before);
  const wasNear = nearBefore(taken, gm);
  // He was our board's first among them: the staff's lead on him may say he went, as of a man he would simply have taken (fix round 1), unless he is against him (a letter's word first).
  const topLead = wasNear && board.find((id) => { const q = before.get(id); return q !== undefined && nearBefore(q, gm); }) === taken.id ? leadOf(st, taken) : null;
  const cands: Wait[] = [];
  st.scouts!.forEach((scout, order) => {
    const mine = wrote.get(scout.id);
    const w = mine?.get(taken.id);
    if (wasNear && isHis(w) && (w!.feeling === 'must' || n <= W.near)) {
      const chance = Math.min(1, (w!.feeling === 'must' ? W.gone.must : W.gone.for) * factor(scout.id));
      if (streamOf(st.seed, `${d.year}:${pick.overall}:${scout.id}`, 'talk:gone')() < chance) {
        cands.push({ scout: scout.id, p: taken, w: w!, kind: 'gone', strength: w!.feeling === 'must' ? 2 : 1, ours: at.get(taken.id) ?? Infinity, order, bank: passedFor(scout.id) ? BITS.wait.gone.passed : BITS.wait.gone.plain });
      }
    } else if (topLead !== null && scout.id === topLead.scout.id && !isHis(w) && !['against', 'bust'].includes(w?.feeling ?? topLead.feeling) && n <= W.near) {
      // Our first man around the coming pick, gone, said by his lead on a man he is for's draw: from the plain lines that say only that he went (`GONE_TOOK`).
      if (streamOf(st.seed, `${d.year}:${pick.overall}:${scout.id}`, 'talk:gone')() < Math.min(1, W.gone.for * factor(scout.id))) {
        cands.push({ scout: scout.id, p: taken, w: { count: w?.count ?? 0, feeling: w?.feeling ?? topLead.feeling, last: null }, kind: 'gone', strength: 1, ours: at.get(taken.id) ?? Infinity, order, bank: GONE_TOOK });
      }
    }
    if (mine === undefined) return;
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

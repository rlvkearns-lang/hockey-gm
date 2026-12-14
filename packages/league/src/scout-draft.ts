/**
 * The draft and the scouts (`LeagueState.talk`). When the GM's team is on the clock a scout whose man is still there speaks up, and one warns when the best man left on the public lists
 * is one he called a bust (`draftVoices`); after each pick a scout remembers what the GM did with his man and says so some of the time, and any team's pick of a man a scout wrote about
 * is kept as one of his calls (`afterPick`); `callsOf` reads a scout's calls against what each man is now. Every choice is a draw of a named stream or a hash: the same save says the
 * same things. Nothing here moves a ranking, a board or a pick; a league without `talk` is returned as it is, with no draw made.
 */
import { streamOf } from './growth';
import { firstYear } from './labels';
import { publicRank } from './prospects';
import { BITS, type Feeling } from './scout-bits';
import { fill, personasOf, sharesFamily, slotsOk, unit, type Persona } from './scout-note';
import { splitPrefix } from './scout-tags';
import { ourBoard } from './scouting';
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

/** A bank line, its tone prefix read: said only by a scout of that tone. */
function linesFor(list: readonly string[], persona: Persona | undefined, slots: Record<string, string>): string[] {
  return list.map(splitPrefix).filter(({ tokens, text }) => tokens.every((t) => t === persona?.tone) && slotsOk(text, slots)).map(({ text }) => text);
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
  const near = prev !== undefined && (prev.kind === 'draft' || prev.kind === 'after') ? prev : undefined;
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

type Voice = { scout: PersonId; p: Prospect; w: Wrote; kind: 'kid' | 'must' | 'must1' | 'warn' | 'still'; strength: number; ours: number; order: number };

/**
 * With the GM's team on the clock, the scouts speak (messages of kind `draft`), once a pick: each scout's strongest man still on the board (a must man before a man he is for, then the
 * man he wrote about most, then our order; a man he is for only within `draft.reach` of the top of our board among the men left), or else a warning when the best man left on the
 * public lists is one he called a bust (in the first `draft.warnRounds` rounds, once a draft a man). Nothing is said while the staff make the GM's picks (`auto`). A man he has not spoken for yet this draft is put forward only when the scout's draw (`talk:says`) is under `draft.says` (a man he is
 * for: `says.for` x his talk factor; a must man: `says.must`). One voice a pick, the strongest; a second, from another scout, when the pick's draw is under `draft.second`. A man he spoke up for at an
 * earlier pick of this draft, still there, is said as such (`still`), and only when a draw is under `draft.again` to the power of the times he has spoken for him; no line is said
 * twice in one draft while the bank has another.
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
  // The voices of this draft so far: who spoke up for whom.
  const earlierVoices = st.talk.messages.filter((m) => m.kind === 'draft' && m.k?.startsWith(`draft|${d.year}|`) === true && m.feeling !== 'bust');
  // A warning is said once a draft a man, by anyone (T.15).
  const warned = new Set(st.talk.messages.filter((m) => m.kind === 'draft' && m.k?.startsWith(`draft|${d.year}|`) === true && m.feeling === 'bust').map((m) => m.prospect?.id));
  const warns = best !== undefined && pk.round <= T.draft.warnRounds && !warned.has(best);
  const spokeFor = new Map<string, number>();
  for (const m of earlierVoices) spokeFor.set(`${m.who}|${m.prospect?.id}`, (spokeFor.get(`${m.who}|${m.prospect?.id}`) ?? 0) + 1);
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
      // He has made his case for this man at earlier picks: he makes it again less and less often.
      const times = spokeFor.get(`${scout.id}|${id}`) ?? 0;
      if (times > 0 && streamOf(st.seed, `${d.year}:${pk.overall}:${scout.id}:${id}`, 'talk:draft')() >= Math.pow(T.draft.again, times)) continue;
      if (times === 0) {
        const chance = w.feeling === 'must' ? T.draft.says.must : Math.min(1, T.draft.says.for * T.letter.talkFactor[(personas.get(scout.id)?.talk ?? 2) - 1]!);
        if (saysNow() >= chance) continue;
      }
      const kind = times > 0 ? 'still' : w.feeling === 'for' ? 'kid' : w.count >= 2 ? 'must' : 'must1';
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
    const text = lineOf(out, v.scout, BITS.draft[v.kind], personas.get(v.scout), slotsOf(v.p, v.w), `${stamp}${v.scout}|${v.p.id}`, heard);
    heard.push(text);
    out = say(out, { who: v.scout, from: 'them', kind: 'draft', prospect: { id: v.p.id, name: v.p.name }, feeling: v.w.feeling!, text, k: `${stamp}${v.p.id}` });
  }
  return out;
}

/**
 * After any pick (`pick`, made; `st` the league just after it, its `draft.auto` true when the staff made the pick for the GM): every scout who wrote about the man taken keeps a call (his last feeling, the date and words of the letter it was in, the pick).
 * The GM's pick: a scout whose man he took remembers it (`tookHis`) and some of the time says so (`after` / `took`); one whose must man was still there remembers being passed over
 * (`passedHis`, once a draft a man: the first time; not when the man taken is one of his) and some of the time says so (`after` / `passed`, once a draft about one man); one who called the man taken a bust remembers that (`tookHisBust`), and says
 * nothing. One memo of each kind a scout a pick; one draw a scout a pick, of `streamOf(seed, year:overall:scout, 'talk:after')`, made only when he might speak.
 */
export function afterPick(st: LeagueState, pick: DraftPick): LeagueState {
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

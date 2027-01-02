/**
 * Going on with a scout after his word on a kid: what worries him, what he likes, a night he saw him, who he reminds him of, whether he would take him with our pick, him or another. Each answer is
 * something he has not told the GM about the kid, or he says there is no more. What he answers is his read and nothing else moves by it.
 */
import { ourBoard, staffRead, staffView } from './scouting';
import { draftYear } from './draft';
import { isRealProspect } from './prospects';
import { noteInput, report } from './report';
import { fill, moreOf, note, type NoteInput } from './scout-note';
import { askScoutAbout } from './scout-letters';
import { earlier, say, threadOf, toldNow, type Message } from './talk';
import { TUNING } from './tuning';
import type { LeagueState, Prospect } from './types';
import { hashString } from './util';

const MIN = TUNING.scouting.findings.word.minViews;
const lastName = (p: { name: string }): string => p.name.slice(p.name.indexOf(' ') + 1);

const TEXT = {
  worry: { none: ['That’s all I’ve got against him.', 'Nothing else that bothers me.', 'I’ve told you the bad. There isn’t more.'], never: ['I keep looking for something and I haven’t found it.', 'Nothing yet. Ask me again after a few more games.', 'Not a lot, to be honest.'] },
  like: { none: ['You’ve heard what I like.', 'That’s about all I like, to be honest.', 'I’ve told you the good. It’s not a long list.'], never: ['I’d be reaching.', 'Not enough to change my mind.', 'I tried. No.'] },
  comp: { yes: ['I see some {comp} in him.', '{comp}. Not saying he gets there. That’s just who I think of.', 'Bit of {comp}, the way he plays.', 'You’ll laugh, but {comp}.'], none: ['Nobody yet. I’d be guessing.', 'I don’t have one for him.', 'I’ve tried. He’s not like anybody I can think of.'] },
  night: { good: ['I was there when they played {opp}. {did}.', 'The {opp} game. {did}, and he looked like it was easy.', '{did} against {opp}. I drove home thinking about that one.'], bad: ['Caught him against {opp}. {did}. Long night.', 'The {opp} game. {did}. I wasn’t impressed.', 'I saw him against {opp} and he didn’t do much. {did}.'], none: ['No one night sticks out.', 'I’ve told you the ones worth telling.'] },
  here: { yes: ['Yeah. I’d take him there.', 'I would. I wouldn’t think about it long either.', 'If he’s there, yes.'], love: ['I’d run up there with the card.', 'Yes. Don’t let anybody talk you out of it.'], early: ['Not there. That’s too rich for me.', 'No. You can get a better player there.', 'I like him fine, just not that high.'], gone: ['He won’t be there. If he is, take him.', 'You’d need him to fall. I don’t see it.'], no: ['No. Let somebody else take him.', 'Not with ours.', 'I’d pass.'] },
  other: { this: ['{last}.', 'Give me {last}.', '{last} for me.', '{last}, and I don’t think it’s that close.'], that: ['{other}.', 'I’d go {other}.', '{other} for me. Sorry.', 'Honestly? {other}.'] },
  more: { none: ['That’s everything I’ve got on him.', 'You’ve got all of it. I’d have to go see him again.', 'Nothing new. I’m where I was on him.', 'I’d just be saying it twice.'] },
  watch: { yes: ['Have you looked at {name}?', '{name}. I keep coming back to him.', 'Keep {name} in mind.', '{name} is one I’d want you to know about.'], none: ['Nobody I haven’t told you about.', 'You’ve got my guys. Give me a few more trips.', 'It’s early for me to stand on the table for anybody.'] },
} as const;

const OUT = 'He has told the GM everything he has on this kid.';
type Key = 'worry' | 'like' | 'night' | 'comp' | 'here' | 'other' | 'watch';
/** A line of a bank he has not used lately, its slots filled. */
export const lineOf = (st: LeagueState, scout: string, list: readonly string[], slots: Record<string, string>, salt: string): string => {
  const heard = threadOf(st, scout).slice(-20).filter((m) => m.from === 'them').map((m) => m.text);
  const said = (t: string): boolean => { const part = t.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0]!; return part.length > 4 && heard.some((h) => h.includes(part)); };
  const fresh = list.filter((t) => !said(t)), pool = fresh.length > 0 ? fresh : list;
  const text = fill(pool[hashString(`${st.seed}|${scout}|${st.talk?.next}|${salt}`) % pool.length]!, slots);
  return (text.charAt(0).toUpperCase() + text.slice(1)).replace(/\.\./g, '.');
};

/** The kid the scout spoke of last, while he can still be drafted and this scout can say more of him. */
function subjectOf(st: LeagueState, scout: string): { p: Prospect; input: NoteInput } | null {
  const last = threadOf(st, scout).filter((m) => m.from === 'them' && m.prospect !== undefined && !m.interviewCheck).pop();
  const p = last === undefined ? undefined : st.prospects?.find((q) => q.id === last.prospect!.id);
  return p === undefined ? null : speaksOf(st, scout, p);
}
function speaksOf(st: LeagueState, scout: string, p: Prospect): { p: Prospect; input: NoteInput } | null {
  if (p.club !== null || p.year !== draftYear(st) || isRealProspect(p)) return null;
  const mine = staffRead(st, p)?.reads.find((r) => r.scout.id === scout);
  if (mine === undefined || mine.views < MIN) return null;
  const input = noteInput(st, p);
  return input === null ? null : { p, input };
}
/** Everything he has told the GM about him, as both read it. */
const heardOf = (st: LeagueState, scout: string, id: string): string[] => earlier(st, scout, id).filter((m) => m.from === 'them').flatMap((m) => [m.text.toLowerCase(), ...(m.ai === undefined ? [] : [m.ai.toLowerCase()])]);
const nightTold = (heard: readonly string[], opponent: string, did: string): boolean => heard.some((h) => h.includes(opponent.toLowerCase()) && h.includes(did.toLowerCase()));

/** Our next pick in the draft that is open; null outside one. */
const nextPick = (st: LeagueState): number | null => (st.draft === undefined || st.draft === null || st.draft.done ? null : st.draft.picks.find((x) => x.club === st.userClub && x.prospect === null)?.overall ?? null);

/** The kid beside him on our board that this scout knows as well: who else he might mean. */
function besideOf(st: LeagueState, scout: string, p: Prospect): Prospect | null {
  const board = ourBoard(st, p.year), at = board.indexOf(p.id), byId = new Map((st.prospects ?? []).map((q) => [q.id, q] as const));
  const near = board.map((id, i) => ({ q: byId.get(id), d: Math.abs(i - at) })).filter((x) => x.q !== undefined && x.q.id !== p.id && x.q.club === null && x.d <= 10).sort((a, b) => a.d - b.d);
  for (const { q } of near) if (speaksOf(st, scout, q!) !== null) return q!;
  return null;
}

function questions(st: LeagueState, scout: string): { key: Key; text: string }[] {
  const s = subjectOf(st, scout), out: { key: Key; text: string }[] = [];
  if (s !== null) {
    const last = lastName(s.p), heard = heardOf(st, scout, s.p.id), pick = nextPick(st);
    if (pick !== null) out.push({ key: 'here', text: `Would you take ${last} with our pick?` });
    out.push(s.input.feeling === 'against' || s.input.feeling === 'bust' ? { key: 'like', text: `Is there anything you like about ${last}?` } : { key: 'worry', text: `What worries you about ${last}?` });
    if (s.input.night && !nightTold(heard, s.input.night.opponent, s.input.night.did)) out.push({ key: 'night', text: `Is there a night with ${last} that stands out?` });
    const beside = besideOf(st, scout, s.p);
    if (beside !== null) out.push({ key: 'other', text: `${last} or ${lastName(beside)}?` });
    if (s.input.slots.comp !== undefined) out.push({ key: 'comp', text: `Who does ${last} remind you of?` });
  }
  if (draftYear(st) > 0 && st.draft?.done !== true) out.push({ key: 'watch', text: 'Who should I be watching?' });
  return out;
}

/** What the GM can go on to ask him: nothing he has asked already while the scout has seen no more of the kid. */
export function scoutAsks(st: LeagueState, scout: string): { key: string; text: string }[] {
  if (st.talk === undefined || !(st.scouts ?? []).some((s) => s.id === scout)) return [];
  const s = subjectOf(st, scout), seen = s === null ? 0 : seenOf(st, scout, s.p), today = say(st, { who: scout, from: 'me', kind: 'chat', text: '' }).talk!.messages.at(-1)!.date;
  const asked = threadOf(st, scout).filter((m) => m.from === 'me' && m.kind === 'chat');
  return questions(st, scout).filter((q) => !asked.some((m) => m.text === q.text && (q.key === 'watch' ? m.date === today : m.knew?.seen === seen)));
}
const seenOf = (st: LeagueState, scout: string, p: Prospect): number => staffRead(st, p)?.reads.find((r) => r.scout.id === scout)?.views ?? 0;

type Said = Pick<Message, 'text'> & { means: string; facts?: Record<string, string> };
function exchange(st: LeagueState, scout: string, p: Prospect | null, ask: string, event: string, x: Said, asked: Prospect | null = p): LeagueState {
  const of = (q: Prospect | null) => (q === null ? {} : { prospect: { id: q.id, name: q.name } });
  const plain = (t: string): string => t.replace(/’/g, "'");
  const out = say(st, { who: scout, from: 'me', kind: 'chat', text: ask, ...of(asked), ...(asked === null ? {} : { knew: { seen: seenOf(st, scout, asked), sure: 'medium' as const } }) });
  return say(out, { who: scout, from: 'them', kind: 'chat', text: plain(x.text), ...of(p), voice: { event: `scout.${event}`, facts: { ...(p === null ? {} : { player: p.name }), ...x.facts }, intent: x.means } });
}

/** The GM asks one of `scoutAsks`, and the scout answers. */
export function askScoutMore(st: LeagueState, scout: string, key: string): LeagueState {
  const q = scoutAsks(st, scout).find((x) => x.key === key);
  if (q === undefined) throw new Error('Not now');
  const pick = (list: readonly string[], slots: Record<string, string> = {}): string => lineOf(st, scout, list, slots, key);
  if (key === 'watch') {
    const told = new Set(threadOf(st, scout).flatMap((m) => (m.prospect === undefined ? [] : [m.prospect.id])));
    const rank = { must: 0, for: 1, fine: 2, against: 9, bust: 9 } as const;
    let best: { p: Prospect; input: NoteInput; score: number } | null = null;
    for (const p of st.prospects ?? []) {
      if (told.has(p.id)) continue;
      const s = speaksOf(st, scout, p);
      if (s === null || rank[s.input.feeling] > 2) continue;
      const score = rank[s.input.feeling] * 60 + Number(s.input.slots.ours);
      if (best === null || score < best.score) best = { ...s, score };
    }
    if (best === null || (rank[best.input.feeling] === 2 && Number(best.input.slots.ours) > 40)) return exchange(st, scout, null, q.text, 'watch', { text: pick(TEXT.watch.none), means: 'He has nobody new to name.' });
    const said = (rank[best.input.feeling] === 2 ? moreOf(best.input, 'plus', [])?.text : note({ ...best.input, cap: 1, told: toldNow(st, scout) })) ?? '';
    return exchange(st, scout, best.p, q.text, 'watch', { text: `${pick(TEXT.watch.yes, { name: best.p.name })} ${said}`.trim(), means: 'A kid he has not brought up yet, and the one thing about him that got his attention.' }, null);
  }
  const { p, input } = subjectOf(st, scout)!, heard = heardOf(st, scout, p.id), last = lastName(p);
  switch (key as Key) {
    case 'worry': case 'like': {
      const side = key === 'worry' ? 'minus' : 'plus', more = moreOf(input, side, heard), told = moreOf(input, side, []) !== null;
      return exchange(st, scout, p, q.text, key, more === null ? { text: pick(TEXT[key as 'worry' | 'like'][told ? 'none' : 'never']), means: 'He has nothing to add on that.' } : { text: more.text, means: key === 'worry' ? 'The one thing that worries him, said the way it bothers him.' : 'The one thing he does like, though he would still pass.' });
    }
    case 'night': {
      const n = input.night!;
      return exchange(st, scout, p, q.text, key, { text: pick(n.good ? TEXT.night.good : TEXT.night.bad, { did: n.did.charAt(0).toUpperCase() + n.did.slice(1), opp: n.opponent }), means: n.good ? 'A good night he watched.' : 'A poor night he watched.', facts: { opponent: n.opponent, that_night: n.did } });
    }
    case 'comp': return exchange(st, scout, p, q.text, key, { text: pick(TEXT.comp.yes, { comp: input.slots.comp! }), means: 'Who the kid reminds him of, a little embarrassed to say it.', facts: { comparison: input.slots.comp! } });
    case 'here': {
      const at = nextPick(st)!, view = staffView(st, p), ours = view.scouted ? view.ourRank : 999, lists = Number(input.slots.board);
      const how = input.feeling === 'bust' || input.feeling === 'against' ? 'no' : ours > at + Math.max(6, at * 0.35) ? 'early' : input.feeling === 'must' ? 'love' : 'yes';
      return exchange(st, scout, p, q.text, key, { text: pick(TEXT.here[how === 'yes' && lists < at * 0.5 && at > 10 ? 'gone' : how]), means: { no: 'He would not take him.', early: 'He would take him later, not with this pick.', love: 'He badly wants him with this pick.', yes: 'He would take him with this pick.' }[how] });
    }
    case 'other': {
      const q2 = besideOf(st, scout, p)!, theirs = speaksOf(st, scout, q2)!.input, rank = { must: 0, for: 1, fine: 2, against: 3, bust: 4 } as const;
      const mine = rank[input.feeling] * 12 + Number(input.slots.ours), his = rank[theirs.feeling] * 12 + Number(theirs.slots.ours), first = mine <= his;
      const w = first ? { p, input } : { p: q2, input: theirs }, why = moreOf(w.input, 'plus', heardOf(st, scout, w.p.id));
      return exchange(st, scout, w.p, q.text, key, { text: `${pick(first ? TEXT.other.this : TEXT.other.that, { last, other: lastName(q2) })}${why === null ? '' : ` ${why.text}`}`, means: `Between the two he would take ${w.p.name}.`, facts: { choice: `${p.name} or ${q2.name}` } }, p);
    }
  }
  throw new Error('Not now');
}

/**
 * "What do you make of him?" about any kid of the class. The first time he gives his word (`askScoutAbout`); asked again with nothing seen since, he goes on from what he said instead of saying it again.
 * The state, and the scout asked.
 */
export function askScoutFor(st: LeagueState, id: string): { st: LeagueState; who: string } {
  const p = st.prospects?.find((q) => q.id === id), read = p === undefined ? null : staffRead(st, p);
  const by = read?.reads.reduce((best, r) => (r.views > best.views ? r : best));
  const wrote = by === undefined ? undefined : earlier(st, by.scout.id, id).filter((m) => m.from === 'them' && !m.interviewCheck && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply')).pop();
  const s = p === undefined || by === undefined ? null : speaksOf(st, by.scout.id, p);
  if (s === null || wrote === undefined || (wrote.knew?.seen ?? -1) !== by!.views || report(st, p!) === null) {
    const next = askScoutAbout(st, id);
    return { st: next, who: next.talk!.messages.at(-1)!.who };
  }
  const scout = by!.scout.id, heard = heardOf(st, scout, id), minus = s.input.feeling === 'against' || s.input.feeling === 'bust', sides = minus ? ['minus', 'plus'] as const : ['plus', 'minus'] as const;
  const ask = `Anything else on ${lastName(p!)}?`;
  // He has said there is no more since he last saw him: the GM is back in the same talk, and he does not say it again.
  if (earlier(st, scout, id).some((m) => m.id > wrote.id && m.voice?.event === 'scout.out')) return { st, who: scout };
  const n = s.input.night, more = moreOf(s.input, sides[0], heard) ?? moreOf(s.input, sides[1], heard);
  const said: Said = more !== null ? { text: more.text, means: 'One more thing about him he has not said yet.' }
    : n && !nightTold(heard, n.opponent, n.did) ? { text: lineOf(st, scout, n.good ? TEXT.night.good : TEXT.night.bad, { did: n.did.charAt(0).toUpperCase() + n.did.slice(1), opp: n.opponent }, 'night'), means: 'A night he watched.', facts: { opponent: n.opponent, that_night: n.did } }
    : { text: lineOf(st, scout, TEXT.more.none, {}, 'none'), means: OUT };
  return { st: exchange(st, scout, p!, ask, said.means === OUT ? 'out' : 'more', said), who: scout };
}

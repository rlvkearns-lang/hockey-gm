/**
 * A quick look at a prospect another team holds: one a GM is offering, or one the GM wants. The monthly trips (`sendScout`) are for the class and his own men, and take too long for an offer that waits
 * three days, so in the season the scout is back in two; in the summer nobody plays and he goes through the tape the same day. What he sees goes into the same viewings as every other trip, and he
 * says what he thinks when he is back. One look at a time a scout. An offer that would run out while he is away waits for him: the GM asks the other one for the time.
 */
import { calendarDate } from './season-day';
import { draftYear } from './draft';
import { estimatedCeil, isRealProspect } from './prospects';
import { noteInput } from './report';
import { lineOf } from './scout-more';
import { plainNote } from './scout-note';
import { readOf, regionOfLeague } from './scouting';
import { say } from './talk';
import { deadlineDay, tradeStamp } from './trade';
import { gmFrom } from './trade-talk';
import { TUNING } from './tuning';
import type { LeagueState, Prospect, Scout } from './types';
import { addDays } from './util';

const L = TUNING.scouting.look;
const last = (p: { name: string }): string => p.name.slice(p.name.indexOf(' ') + 1);

const TEXT = {
  ask: ['Can you get out to see {last} for me?', 'I need somebody to look at {last}.', 'Go watch {last}. I want to know what we’d be getting.', 'How soon can you see {last}?'],
  askTape: ['Can you go through the tape on {last}?', 'Have a look at the tape on {last} for me.', 'I need your eyes on {last}. Whatever tape we have.'],
  back: ['Saw {last} for you.', 'Just back from {team}.', 'Got out to see {last}.', 'Okay, {last}.'],
  tape: ['Went through the tape on {last}.', 'Okay, {last}. I watched what we have.', 'Spent the afternoon on {last}.'],
  up: ['I’d want him.', 'I like him more than most people seem to.', 'He’s better than his name is right now.', 'If you can get him, get him.'],
  down: ['I wouldn’t pay much for him.', 'People are higher on him than I am.', 'I’d ask for somebody else.', 'He’s going for more than I’d give.'],
  even: ['About what I figured.', 'He’s worth what people say he’s worth.', 'I’d be fine having him.'],
  /** A real prospect gets numbers, never a verdict from a made-up scout. */
  real: ['My numbers on him are in.', 'I put my numbers on his page.', 'It’s all written up for you.'],
  wait: ['Can you give me a couple of days on {last}? I want somebody to see him first.', 'I’m sending a scout to see {last}. Hold that for me until he’s back.'],
  sure: ['Sure. Go see him.', 'That’s fair. I’d want to see him too.', 'Fine by me. Call me when your guy’s back.', 'I can wait a couple of days.'],
} as const;

const theMan = (st: LeagueState, id: string): Prospect | undefined => (st.prospects ?? []).find((p) => p.id === id);
const away = (st: LeagueState): NonNullable<LeagueState['looks']> => { const today = calendarDate(st); return (st.looks ?? []).filter((x) => x.done !== true || x.back === today); };

/** The scout who would go: the one of his region, else the head scout, whoever is free; null when both are spoken for. */
function whoGoes(st: LeagueState, p: Prospect): Scout | null {
  const scouts = st.scouts ?? [], region = regionOfLeague(p.league), busy = new Set(away(st).map((x) => x.scout));
  return [scouts.find((s) => s.region === region), scouts.find((s) => s.region === 'any')].find((s) => s !== undefined && !busy.has(s.id)) ?? null;
}

/**
 * Where a look at him stands. `can`: a scout can go now; `out`: one is on his way, back on `back`; `busy`: the ones who could go are out, the first is free the day after `back`.
 * Null for one who is not another team's prospect (the class and his own men have the monthly trips).
 */
export function lookAt(st: LeagueState, id: string): { state: 'can' | 'out' | 'busy'; back?: string } | null {
  const p = theMan(st, id);
  if (p === undefined || p.club === null || p.club === st.userClub || st.scouts === undefined || st.trade === undefined) return null;
  const on = away(st), his = on.find((x) => x.id === id && x.done !== true);
  if (his !== undefined) return { state: 'out', back: his.back };
  if (whoGoes(st, p) !== null) return { state: 'can' };
  const region = regionOfLeague(p.league), able = new Set(st.scouts.filter((s) => s.region === region || s.region === 'any').map((s) => s.id));
  return { state: 'busy', back: on.filter((x) => able.has(x.scout)).map((x) => x.back).sort()[0]! };
}

/** Sends him. Throws 'Not a prospect', 'Already out' or 'Nobody free'. */
export function sendLook(st: LeagueState, id: string): LeagueState {
  const at = lookAt(st, id), p = theMan(st, id);
  if (at === null || p === undefined) throw new Error('Not a prospect');
  if (at.state === 'out') throw new Error('Already out');
  const scout = whoGoes(st, p);
  if (scout === null) throw new Error('Nobody free');
  const tape = st.offseason !== null, back = addDays(calendarDate(st), tape ? 0 : L.days);
  const line = lineOf(st, scout.id, tape ? TEXT.askTape : TEXT.ask, { last: last(p) }, `look|${id}`);
  let out = say({ ...st, looks: [...away(st), { id, scout: scout.id, back }] }, { who: scout.id, from: 'me', kind: 'chat', text: line, prospect: { id, name: p.name } });
  if (!tape) out = holdOffers(out, p);
  return looksHome(out);
}

/** The open offers with him in them wait until the day after the scout is back; a GM whose offer would have run out is asked for the time. */
function holdOffers(st: LeagueState, p: Prospect): LeagueState {
  const trade = st.trade;
  if (trade === undefined) return st;
  const until = Math.min(tradeStamp(st) + L.days + 1, deadlineDay(st));
  const late = trade.offers.filter((o) => o.until < until && o.until >= tradeStamp(st) && [...o.deal.gives, ...o.deal.gets].some((a) => a.kind === 'prospect' && a.id === p.id));
  if (late.length === 0) return st;
  const ids = new Set(late.map((o) => o.id));
  let out: LeagueState = { ...st, trade: { ...trade, offers: trade.offers.map((o) => (ids.has(o.id) ? { ...o, until } : o)) } };
  for (const team of new Set(late.map((o) => o.from))) {
    const who = `gm:${team}`;
    if (gmFrom(out, who) === null) continue;
    out = say(out, { who, from: 'me', kind: 'ask', text: lineOf(out, who, TEXT.wait, { last: last(p) }, 'wait') });
    out = say(out, { who, from: 'them', kind: 'answer', text: lineOf(out, who, TEXT.sure, {}, 'sure') });
  }
  return out;
}

/** The scouts due back today or before: what they saw goes into the book and each says his piece. The same state when nobody is due. */
export function looksHome(st: LeagueState): LeagueState {
  const today = calendarDate(st), due = (st.looks ?? []).filter((x) => x.done !== true && x.back <= today);
  if (due.length === 0) return st;
  let out: LeagueState = { ...st, looks: (st.looks ?? []).filter((x) => x.done !== true || x.back === today).map((x) => (due.includes(x) ? { ...x, back: today, done: true as const } : x)) };
  for (const x of due) out = saw(out, x.id, x.scout);
  return out;
}

/** The month step (`seenIn`) the games of a day count in: October and November's first step is 0. */
const stepOf = (date: string): number => (Number(date.slice(5, 7)) + 2) % 12;

function saw(st: LeagueState, id: string, scoutId: string): LeagueState {
  const p = theMan(st, id), scouts = st.scouts ?? [], i = scouts.findIndex((s) => s.id === scoutId);
  // Signed, or gone from the game, while the scout was on the road: there is nothing left to say.
  if (p === undefined || i < 0) return st;
  const tape = st.offseason !== null, n = tape ? L.tape : L.games;
  const views = scouts.map((_, k) => st.viewings?.[id]?.[k] ?? 0);
  views[i]! += n;
  while (views.length > 0 && views.at(-1) === 0) views.pop();
  let out: LeagueState = { ...st, viewings: { ...st.viewings, [id]: views } };
  const m = stepOf(calendarDate(st));
  if (!tape && m <= 5) {
    const seen = (st.seenIn?.[id] ?? []).slice();
    while (seen.length <= m) seen.push(0);
    seen[m]! += n;
    out = { ...out, seenIn: { ...st.seenIn, [id]: seen } };
  }
  if (st.talk === undefined) return out;
  const slots = { last: last(p), team: p.team }, read = readOf(out, p)!, who = scoutId, prospect = { id, name: p.name };
  const first = lineOf(out, who, tape ? TEXT.tape : TEXT.back, slots, `back|${id}`);
  if (isRealProspect(p)) return say(out, { who, from: 'them', kind: 'chat', prospect, text: `${first} ${lineOf(out, who, TEXT.real, slots, `real|${id}`)}` });
  const input = noteInput(out, p), body = input === null ? null : plainNote(input);
  const gap = read.ceil - estimatedCeil(p, 'public', st.seed, st.season).value, way = gap >= L.gap ? 'up' : gap <= -L.gap ? 'down' : 'even';
  const end = lineOf(out, who, TEXT[way], slots, `way|${id}`);
  const offered = (st.trade?.offers ?? []).some((o) => o.deal.gives.some((a) => a.kind === 'prospect' && a.id === id));
  return say(out, {
    who, from: 'them', kind: 'chat', prospect, text: [first, body, end].filter((t) => t !== null).join(' '),
    voice: {
      event: 'scout.look', facts: { player: p.name, team: p.team, ...(body === null ? {} : { whatHeSaw: body }), howHeWatched: tape ? 'on tape' : 'in person', ...(offered ? { offeredInTrade: true } : {}) },
      intent: way === 'up' ? 'Likes him more than most people do, and would want him.' : way === 'down' ? 'Less high on him than most people, and would not pay much.' : 'Thinks he is about what people say he is.',
    },
  });
}

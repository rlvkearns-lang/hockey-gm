/**
 * The Talk views, built in the worker: a thread for each person who has written to the GM (`threads`), and one person's lines (`threadOf`). A scout's name and job come from the staff;
 * a line's words are the AI's when they were kept (`ai ?? text`). A line carries `ai` only while the AI may still be asked for it: a scout's letter whose facts key is today's key, or a
 * line at the draft while that draft is open. A scout's `ability`, `leaning` and `sure` and a person's standing never reach a view.
 */
import { medicalReport, placeOf, backRows, piecesOf, promiseStands, howHeFeels, standingWith, gmOf, isWaiting, knownOf, peopleOf, promisesTo, promiseLeft, sayables, scoutAsks, type LeaguePlayer, type ManPromise, filmOptions, filmOffer, coachOffer, aroundPick, cardState, earlier, offersNow, gmFrom, isRealProspect, isThinLine, letterReport, personasOf, report, saidKey, staffView, talkToday, threadOf, threads, tradeOpen, type CompPlayer, type LeagueState, type Message, type Prospect, type Region } from '@hockey/league';
import { addDays, monthDay } from './format';
import { contractsView } from './views-market';
import { isGmKind, isScoutKind, promptForMessage, type Before, type Facts } from './ai-voice';
import { chatPrompt } from './chat-voice';
import type { BoardMan, BoardPromise, BoardView, DealView, Face, KnownRow, PeopleView, PromiseRow, SimAlerts, TalkLine, TalkListView, TalkThreadView } from './protocol';
import { clubInjuries, retiredOf } from './views';
import { classYear, ofOlderClass, stepLeft } from './views-prospects';
import { cardView, gmPromptOf, leftOf } from './views-trade';

/** The job a scout is given on the page: his place by region. */
const JOB: Record<Region, string> = { west: 'Scout, Western Canada', ontario: 'Scout, Ontario', quebec: 'Scout, Quebec', usa: 'Scout, U.S.', nordic: 'Scout, Sweden and Finland', east: 'Scout, Eastern Europe', any: 'Head scout' };

const privateThread = (id: string) => id.startsWith('player:') || id.startsWith('coach:');

const who = (st: LeagueState, id: string, last?: Message): { name: string; job: string } => {
  // His words and name stay on file even after he leaves the team.
  if (id.startsWith('coach:')) return { name: 'Head coach', job: st.clubs.find((c) => c.id === id.slice(6))?.name ?? id.slice(6) };
  if (id.startsWith('player:')) return { name: last?.prospect?.name ?? 'Player', job: jobOf(st, id.slice(7)) };
  // Another team's GM: his name and "GM, <his team's name>".
  const gm = gmFrom(st, id);
  if (gm !== null) return { name: gm.name, job: `GM, ${st.clubs.find((c) => c.id === gm.team)?.name ?? gm.team}` };
  const s = (st.scouts ?? []).find((x) => x.id === id);
  return s === undefined ? { name: id, job: '' } : { name: s.name, job: JOB[s.region] };
};

/** A man of the team as the talk heads him: his position and where he plays tonight ("RW · Line 3 · PP 2"), or why he does not. Somebody who has left is just a player. */
export function jobOf(st: LeagueState, id: string): string {
  const p = st.clubs.find((c) => c.id === st.userClub)?.players.find((x) => x.id === id);
  if (p === undefined) return 'Player';
  const at: string[] = [p.position];
  if (st.offseason !== null) return at[0]!;
  const hurt = medicalReport(st, id), on = placeOf(st, p);
  if (hurt !== undefined) at.push('Injured');
  else if (p.position === 'G') { const team = st.clubs.find((c) => c.id === st.userClub)!, best = team.players.filter((x) => x.position === 'G').sort((a, b) => b.overall - a.overall)[0]!; at.push((team.goalie ?? best.id) === id ? 'Starter' : 'Backup'); }
  else if (on.unit === null) at.push('Scratched');
  else at.push(`${p.position.endsWith('D') ? 'Pair' : 'Line'} ${on.unit}`, ...(on.pp === null ? [] : [`PP ${on.pp}`]), ...(on.pk === null ? [] : [`PK ${on.pk}`]));
  return at.join(' · ');
}

/** What the page shows of a line's words: the AI's when kept. */
export const shown = (m: Message): string => privateThread(m.who) && !m.voice ? m.text : m.ai ?? m.text;

/** A line's date: "Dec 14" (with the year when it is not this year's), "Off-season" for a summer line, "Draft 2027" at the draft. */
function dateOf(st: LeagueState, m: Message): string {
  if (m.kind === 'draft' || m.kind === 'after' || m.kind === 'near' || m.kind === 'gone') {
    const year = m.k?.split('|')[1];
    if (year !== undefined && /^\d{4}$/.test(year)) return `Draft ${year}`;
  }
  if (m.off === true) return 'Off-season';
  const day = monthDay(m.date);
  return m.date.slice(0, 4) === talkToday(st).slice(0, 4) ? day : `${day} ${m.date.slice(0, 4)}`;
}

/** What the GM did with a letter he marked "Noted": his own short line (drawn from the answer, so an old save's answered letters show it too). */
const NOTED = 'Noted.';

function letterChoices(st: LeagueState, all: readonly Message[]) {
  // Buttons only under a scout's newest letter about a man (T.18), judged among the lines that can be answered: a draft line or a plain answer about him takes no buttons away.
  const latest = new Map<string, Map<string, number>>();
  for (const m of all) {
    if (!answerable(m)) continue;
    let letters = latest.get(m.who);
    if (!letters) latest.set(m.who, letters = new Map());
    letters.set(m.prospect!.id, m.id);
  }
  const byId = new Map((st.prospects ?? []).map((p) => [p.id, p] as const));
  const year = classYear(st), canSend = stepLeft(st);
  /** A letter's buttons: none once he is picked or out of the class; "See him again" only while a month step is still to come this season. */
  const choicesOf = (m: Message): TalkLine['choices'] => {
    const p = m.prospect === undefined ? undefined : byId.get(m.prospect.id);
    if (!p || p.club !== null || p.year !== year || latest.get(m.who)?.get(p.id) !== m.id) return [];
    return (m.choices ?? []).filter((c) => c.key !== 'again' || (canSend && !isRealProspect(p))).map((c) => ({ ...c }));
  };
  return choicesOf;
}

// Compare identities, not inbox counts. An older offer can expire on the
// same day another arrives. A GM's offer also has a message, so count it once.
export function simAlerts(before: LeagueState, st: LeagueState): SimAlerts {
  const offers: SimAlerts['offers'] = [];
  if (tradeOpen(st)) {
    const known = new Set(offersNow(before).map(o => o.id));
    for (const o of offersNow(st)) {
      if (known.has(o.id)) continue;
      known.add(o.id);
      offers.push({ id: o.id, team: o.from });
    }
  }

  const talks: SimAlerts['talks'] = [];
  const alerts: SimAlerts = { offers, talks };
  // Missed games replace old case rows. Only appended cases from games
  // played on this advance can start a notice, even in a long sim.
  if (before.health && st.health && before.season === st.season && before.userClub === st.userClub) {
    const injuries = clubInjuries(st, before.health.cases.length)
      .filter(c => !before.results[c.game]).map(({ missed, ...notice }) => notice);
    if (injuries.length) alerts.injuries = injuries;
  }
  // A man who came to ask for a trade does not wait for the end of a long sim.
  for (const m of st.talk?.messages ?? []) {
    if (m.id < (before.talk?.next ?? 1) || m.kind !== 'chat' || m.voice?.event !== 'request' || !isWaiting(st, m)) continue;
    talks.push({ who: m.who, name: who(st, m.who, m).name, about: '' });
  }
  // Message IDs increase even when old mail falls out of the history. Only a
  // newer letter can supersede a new one, so the old threads need no scan.
  const messages = st.talk?.messages ?? [];
  const first = before.talk?.next ?? 1;
  let start = messages.length;
  while (start > 0 && messages[start - 1]!.id >= first) start--;
  const letters = messages.slice(start).filter(answerable);
  if (!letters.length) return alerts;
  const choices = letterChoices(st, letters);
  const seen = new Set<string>();
  for (const m of letters.reverse()) {
    if (m.read || m.picked !== undefined || seen.has(m.who)) continue;
    if (st.sent?.includes(m.prospect!.id) || !choices(m).some(c => c.key !== 'noted')) continue;
    seen.add(m.who);
    talks.push({ who: m.who, name: who(st, m.who).name, about: m.prospect!.name });
  }
  return alerts;
}

export function talkListView(st: LeagueState): TalkListView {
  const messages = st.talk?.messages ?? [];
  const choices = letterChoices(st, messages);
  const waiting = new Set<string>();
  for (const m of messages) {
    if (m.kind === 'chat' && isWaiting(st, m)) { waiting.add(m.who); continue; }
    if (privateThread(m.who) || m.picked !== undefined || waiting.has(m.who)) continue;
    if (m.kind === 'offer' ? cardState(st, m) === 'open' : choices(m).length > 0) waiting.add(m.who);
  }
  return {
    threads: threads(st).map((t) => ({
      waiting: waiting.has(t.who), who: t.who, ...who(st, t.who, t.last), last: t.last.from === 'me' ? `You: ${shown(t.last)}` : t.last.picked === 'noted' ? `You: ${NOTED}` : shown(t.last), date: dateOf(st, t.last), unread: t.unread,
    })),
  };
}

/** A line the GM can still answer from the page: a scout's letter, or a "not much to tell you" answer, that came with choices. Draft lines, after-pick lines and plain answers are not. */
const answerable = (m: Message): boolean => m.from === 'them' && m.prospect !== undefined && (m.choices?.length ?? 0) > 0 && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply');

const copies = new WeakMap<Prospect[], Map<string, Prospect[]>>();
/**
 * A man already taken, read as he stood a moment before: the state with the class list holding him as a copy with no team, so the report (his comp among the class's) is the one his panel gave.
 * The list is kept per class list and man, so the report's own caches keep working.
 */
function unpicked(st: LeagueState, p: Prospect): { st: LeagueState; man: Prospect } {
  if (p.club === null) return { st, man: p };
  const list = st.prospects!;
  let by = copies.get(list);
  if (by === undefined) { by = new Map(); copies.set(list, by); }
  let held = by.get(p.id);
  if (held === undefined) { const man = { ...p, club: null }; held = list.map((q) => (q === p ? man : q)); by.set(p.id, held); }
  return { st: { ...st, prospects: held }, man: held.find((q) => q.id === p.id)! };
}

/**
 * What a scout has said to the GM lately about other players (Task 10): his lines about a man other than `prospectId` (before the line `before` when given), the AI's words where they
 * were kept, at most the newest four, oldest first. A "not much to tell you" is no line; the GM's own lines are not his.
 */
export function latelyOf(messages: readonly Message[], who: string, prospectId: string, before?: number): string[] {
  if (privateThread(who)) return [];
  return messages.filter((x) => !x.interviewCheck && x.who === who && x.from === 'them' && x.prospect !== undefined && x.prospect.id !== prospectId && (before === undefined || x.id < before) && !isThinLine(x.text))
    .slice(-4).map(shown);
}

/**
 * The man and the facts a scout's line is written from, when they still stand: the letter's key is today's key, or the draft is open. Null: the AI is not asked. A line at the
 * table also carries the other men around the GM's pick (`aroundPick`, Task 17). An older save's line that a pick was early for his man (Task 15) is not asked again: it shows its
 * stored words.
 */
function factsOf(st: LeagueState, m: Message, past?: readonly CompPlayer[]): { facts: Facts; before: Before[]; meant?: string } | null {
  if (m.from !== 'them' || m.ai !== undefined || m.k === undefined || m.prospect === undefined || m.early !== undefined) return null;
  const letter = m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply';
  const draft = m.kind === 'draft' || m.kind === 'near' || m.kind === 'gone', gone = m.kind === 'gone';
  if (!letter && !draft) return null;
  const scout = (st.scouts ?? []).find((s) => s.id === m.who);
  const p = (st.prospects ?? []).find((q) => q.id === m.prospect!.id);
  if (scout === undefined || p === undefined || ofOlderClass(st, p) || (p.club !== null && !gone) || p.year !== classYear(st)) return null;
  if (draft) {
    const d = st.draft, year = Number(m.k.split('|')[1]);
    if (d === undefined || d === null || d.done || d.year !== year) return null;
  }
  // A kid already taken (a `gone` line) is read as he stood a moment before: still unpicked, so the notes the line is written from are his.
  const { st: st2, man } = unpicked(st, p);
  const v = staffView(st2, man);
  if (!v.scouted) return null;
  // A letter is asked for only while the staff knows him as the letter's key says; a thin letter ("not much to tell you") is not put in other words.
  const now = report(st2, man, past);
  if (letter && (now === null || saidKey(now) !== m.k || isThinLine(m.text))) return null;
  // The facts are the ones a letter is written from (the speaking gate lifted); a draft line stands on what the staff has said of him.
  const rep = letterReport(st2, man, past);
  if (rep === null || rep.said === null || rep.facts === null || rep.said.by !== scout.name) return null;
  const persona = personasOf(st.seed, st.scouts ?? []).get(scout.id);
  if (persona === undefined) return null;
  const before: Before[] = earlier(st, m.who, p.id).filter((x) => !x.interviewCheck && x.from === 'them' && x.id < m.id && x.kind !== 'me' && !isThinLine(x.text))
    .map((x) => ({ date: x.date, ...(x.off === true ? { off: true } : {}), ...(x.kind === 'draft' || x.kind === 'after' || x.kind === 'near' || x.kind === 'gone' ? { draft: true } : {}), text: shown(x) }));
  return {
    facts: {
      last: p.name.split(' ').slice(1).join(' ') || p.name, facts: rep.facts, character: rep.character?.words ?? [], ours: v.ourRank, board: v.consensus, feeling: draft ? m.feeling ?? rep.said.feeling : rep.said.feeling, talk: persona.talk, tone: persona.tone,
      seed: `${scout.id}|${p.id}|${m.k}`, lately: latelyOf(st.talk?.messages ?? [], scout.id, p.id, m.id),
      ...(m.kind === 'draft' || gone ? { around: aroundPick(st, m).map((x) => ({ name: x.name, feeling: x.feeling })) } : {}),
    },
    before, ...(draft ? { meant: m.text } : {}),
  };
}

/**
 * The prompt that asks the AI for one message: a GM's message goes to `promptForGm`, a scout's to `promptForMessage` with what the scout said before about the man; null when it is not to be asked
 * (a line of the GM's own, a line kept already, a scout's line whose facts no longer stand).
 */
export function promptOf(st: LeagueState, m: Message, past?: readonly CompPlayer[]): { k: string; prompt: string } | null {
  if (m.kind === 'chat') return chatPrompt(st, m);
  if (privateThread(m.who)) return null;
  if (isGmKind(m.kind)) return gmPromptOf(st, m);
  if (!isScoutKind(m.kind)) return null;
  if (m.interviewCheck) return null;
  const f = factsOf(st, m, past);
  return f === null || m.k === undefined ? null : { k: m.k, prompt: promptForMessage(f.facts, { kind: m.kind, before: f.before, ...(f.meant === undefined ? {} : { meant: f.meant }) }) };
}

export const faceOf = (p: LeaguePlayer): Face => ({ id: p.id, name: p.name, position: p.position, number: p.number, ...(p.nhlId > 0 ? { nhlId: p.nhlId } : {}) });
const knownRow = (st: LeagueState, k: ReturnType<typeof knownOf>[number]): KnownRow => ({ label: k.label, tone: k.tone, by: k.by, date: k.date.slice(0, 4) === talkToday(st).slice(0, 4) ? monthDay(k.date) : `${monthDay(k.date)} ${k.date.slice(0, 4)}` });
const PROMISE: Record<ManPromise['kind'], string> = { lineup: 'In the next game', ice: 'More ice', stay: 'No trade this season', help: 'Help by the deadline', move: 'A trade', deal: 'A new deal', pp: 'Power play time', pk: 'Killing penalties', line: 'A look higher up', net: 'More starts' };
const clock = (min: number): string => { const x = Math.round(min * 60); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
const DEAL_NOTE = { none: 'No offer yet', thinking: 'Thinking it over', no: 'He said no to the last one', closed: 'Not talking now' } as const;
function promiseRow(st: LeagueState, p: ManPromise): PromiseRow {
  const left = promiseLeft(st, p), now = promiseStands(st, p);
  const note = now === null ? undefined : now.ice !== undefined ? (now.ice.now === null ? `${clock(now.ice.was)} a night then` : `${clock(now.ice.was)} then, ${clock(now.ice.now)} now`)
    : p.kind === 'net' ? `${now.games!.done} of ${now.games!.of} starts` : now.on !== undefined ? (now.on ? { pp: 'On the power play', pk: 'Killing penalties', line: 'Playing higher up' } : { pp: 'Not on the power play', pk: 'Not killing penalties', line: 'Not moved up yet' })[p.kind as 'pp' | 'pk' | 'line']
    : now.by !== undefined ? `By ${monthDay(addDays(st.start, now.by))}` : now.deal !== undefined ? DEAL_NOTE[now.deal] : p.kind === 'lineup' ? (now.going === 'good' ? 'In the lineup' : 'Not in the lineup yet') : now.going === 'bad' ? 'On your trade block' : 'Off the trade block';
  return { label: PROMISE[p.kind], date: monthDay(p.date), state: p.outcome ?? 'open', ...(left === null || p.kind !== 'ice' ? {} : { left }), ...(now === null ? {} : { going: now.going, note: note! }), ...(now?.games === undefined ? {} : { bar: now.games }) };
}
const ORDER = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
const byPlace = (a: LeaguePlayer, b: LeaguePlayer): number => ORDER.indexOf(a.position) - ORDER.indexOf(b.position) || b.overall - a.overall || (a.id < b.id ? -1 : 1);

/** Everybody the GM can start a talk with. */
export function peopleView(st: LeagueState): PeopleView {
  const unread = new Set(threads(st).filter((t) => t.unread > 0).map((t) => t.who)), mine = st.clubs.find((c) => c.id === st.userClub)!;
  const fresh = (id: string): { new?: true } => (unread.has(id) ? { new: true } : {});
  const coach = `coach:${st.userClub}`;
  return {
    auto: peopleOf(st)?.auto ?? false,
    team: [...mine.players].sort(byPlace).map((p) => { const k = knownOf(st, p.id)[0]; return { ...faceOf(p), ...fresh(`player:${p.id}`), ...(k === undefined ? {} : { known: knownRow(st, k) }) }; }),
    staff: [{ who: coach, name: 'Head coach', job: mine.name, ...fresh(coach) }, ...(st.scouts ?? []).map((s) => ({ who: s.id, name: s.name, job: JOB[s.region], ...fresh(s.id) }))],
    gms: st.trade === undefined ? [] : st.clubs.filter((c) => c.id !== st.userClub).map((c) => ({ team: c.id, name: gmOf(st, c.id).name, teamName: c.name })).sort((a, b) => a.teamName.localeCompare(b.teamName)),
  };
}

const said5 = (x: number, edge: readonly [number, number]): number => (x > edge[1] ? 2 : x > edge[0] ? 1 : x < -edge[1] ? -2 : x < -edge[0] ? -1 : 0);
const ACT: Record<ManPromise['kind'], (id: string) => { label: string; href: string }> = {
  lineup: () => ({ label: 'Lineup', href: '#/lines' }), ice: () => ({ label: 'Lineup', href: '#/lines' }), pp: () => ({ label: 'Lineup', href: '#/lines' }), pk: () => ({ label: 'Lineup', href: '#/lines' }), line: () => ({ label: 'Lineup', href: '#/lines' }), net: () => ({ label: 'Lineup', href: '#/lines' }), stay: () => ({ label: 'Trade block', href: '#/trades/blocks' }), help: () => ({ label: 'Trades', href: '#/trades' }),
  move: (id) => ({ label: 'Find a trade', href: `#/player/${encodeURIComponent(id)}` }), deal: (id) => ({ label: 'Make an offer', href: `#/talk/${encodeURIComponent(`player:${id}`)}/offer` }),
};

/** The GM's people at a glance: his team, the ones who need him first, then his staff, and what he has promised. */
export function boardView(st: LeagueState): BoardView {
  const people = peopleOf(st), mine = st.clubs.find((c) => c.id === st.userClub)!, unread = new Set(threads(st).filter((t) => t.unread > 0).map((t) => t.who));
  if (people === undefined) return { men: [], staff: [], promises: [] };
  // The last thing he said in a talk; a day-old line is still how he feels, last season's is not.
  const last = (who: string): { text: string; date: string } | undefined => { const m = threadOf(st, who).filter((x) => x.from === 'them' && x.kind === 'chat').at(-1); return m === undefined ? undefined : { text: shown(m), date: dateOf(st, m) }; };
  const of = (who: string) => { const w = last(who); return { trust: said5(standingWith(st, who), [0.12, 0.45]), ...(w === undefined ? {} : { words: w }), ...(unread.has(who) ? { new: true as const } : {}) }; };
  const men = mine.players.map((p): BoardMan & { at: number } => {
    const who = `player:${p.id}`, known = knownOf(st, p.id), heard = known.length > 0 || last(who) !== undefined, f = howHeFeels(st, p.id), asked = people.low[p.id]?.asked !== undefined;
    return { who, face: faceOf(p), mood: heard ? said5(f, [0.15, 0.42]) : null, ...of(who), known: known.slice(0, 3).map((k) => knownRow(st, k)), promises: promisesTo(st, p.id).filter((x) => x.outcome === undefined).length, ...(asked ? { asked: true as const } : {}), at: (heard ? f : 0.05) - (asked ? 2 : 0) - (unread.has(who) ? 0.5 : 0) };
  }).sort((a, b) => a.at - b.at || (a.who < b.who ? -1 : 1)).map(({ at: _at, ...m }) => m);
  const here = new Map(mine.players.map((p) => [p.id, p] as const));
  const all = [...people.promises].reverse().map((p): BoardPromise => {
    const man = here.get(p.id) ?? st.clubs.flatMap((c) => c.players).find((x) => x.id === p.id);
    return { ...promiseRow(st, p), who: `player:${p.id}`, face: man === undefined ? { id: p.id, name: p.name, position: '' } : faceOf(man), ...(p.outcome === undefined && here.has(p.id) ? { act: ACT[p.kind](p.id) } : {}) };
  });
  const coach = `coach:${st.userClub}`;
  return {
    men, promises: [...all.filter((p) => p.state === 'open'), ...all.filter((p) => p.state !== 'open')],
    staff: [{ who: coach, name: 'Head coach', job: mine.name, ...of(coach) }, ...(st.scouts ?? []).map((s) => ({ who: s.id, name: s.name, job: JOB[s.region], ...of(s.id) }))],
  };
}

/** The man's next deal, while it can be talked about. */
function dealView(st: LeagueState, id: string): DealView | undefined {
  const r = contractsView(st).expiring.find((x) => x.id === id && x.signed === null);
  return r === undefined ? undefined : { status: r.status, now: r.lastHit, ask: r.ask, counter: r.counter, counterClause: r.counterClause, short: r.short, thinking: r.thinking, refused: r.refused, clauses: r.clauses, room: r.room, canOffer: r.canOffer, maxYears: 7 };
}

/** What the GM can say in this thread now, and what is known of the man in it. */
function talkOf(st: LeagueState, id: string): Pick<TalkThreadView, 'say' | 'men' | 'man'> {
  if (peopleOf(st) === undefined) return {};
  const rows = privateThread(id) ? sayables(st, id) : scoutAsks(st, id);
  const say = rows.map((r) => ({ key: r.key, text: r.text, ...('promise' in r && r.promise !== undefined ? { promise: true as const } : {}), ...('pick' in r && r.pick === true ? { pick: true as const } : {}), ...('offer' in r && r.offer === true ? { offer: true as const } : {}) }));
  const mine = st.clubs.find((c) => c.id === st.userClub)!, man = id.startsWith('player:') ? mine.players.find((p) => p.id === id.slice(7)) : undefined, deal = man === undefined ? undefined : dealView(st, man.id);
  return {
    ...(deal === undefined ? {} : { deal }),
    ...(say.length === 0 ? {} : { say }), ...(say.some((x) => x.pick) ? { men: [...mine.players].sort(byPlace).map(faceOf) } : {}),
    ...(man === undefined ? {} : { man: { face: faceOf(man), known: knownOf(st, man.id).map((k) => knownRow(st, k)), promises: promisesTo(st, man.id).slice(0, 5).map((p) => promiseRow(st, p)) } }),
  };
}

/** One person's lines, oldest first. The AI is offered for the newest `ASKABLE` lines that can still be asked for (the page asks for them once, newest first). */
export function talkThreadView(st: LeagueState, id: string, past?: readonly CompPlayer[]): TalkThreadView {
  const all = threadOf(st, id);
  // His ID follows him to the NHL. Resolve it against today's profiles while
  // keeping the name and words from the day the scout wrote to us.
  const ids = new Set((st.prospects ?? []).map((p) => p.id));
  const players = new Set(st.clubs.flatMap(c => c.players.map(p => p.id)));
  for (const f of st.freeAgents ?? []) players.add(f.player.id);
  const profile = (p: Message['prospect']): TalkLine['prospect'] => {
    if (!p) return null;
    if (players.has(p.id) || retiredOf(st, p.id)) return { id: p.id, name: p.name, player: true };
    return { id: ids.has(p.id) ? p.id : null, name: p.name };
  };
  // Only the isolated personal voice path can write these lines. Never pass
  // the exchange to a scout, GM or public writer.
  const offer = id.startsWith('player:') ? coachOffer(st, id.slice(7)) : undefined;
  const film = id.startsWith('player:') ? filmOffer(st, id.slice(7)) : undefined;
  const reviews = id.startsWith('player:') ? filmOptions(st, id.slice(7)) : [];
  const asks = new Map<number, { k: string; prompt: string }>();
  if (privateThread(id)) for (const m of all.slice(-ASKABLE - 3)) { const a = m.kind === 'chat' ? chatPrompt(st, m) : null; if (a !== null) asks.set(m.id, a); }
  const mate = id.startsWith('player:') ? st.clubs.find((c) => c.id === st.userClub)!.players.find((p) => p.id === id.slice(7)) : undefined;
  const words = new Map(id.startsWith('player:') ? promisesTo(st, id.slice(7)).filter((p) => p.msg !== undefined).map((p) => [p.msg!, p] as const) : []);
  if (privateThread(id)) return {
    ...talkOf(st, id),
    ...(reviews.length ? { filmOptions: reviews } : {}),
    ...(film ? { filmOffer: film } : {}),
    ...(offer ? { coachOffer: offer } : {}),
    who: id, ...who(st, id, all.at(-1)), ...(mate === undefined ? {} : { name: mate.name }),
    lines: all.map(m => ({
      id: m.id, kind: m.kind, date: dateOf(st, m), mine: m.from === 'me', text: shown(m),
      prospect: profile(m.prospect), choices: [], picked: null, ai: asks.get(m.id) ?? null, ...(m.kind === 'chat' ? { back: true as const } : {}), ...(words.has(m.id) ? { word: promiseRow(st, words.get(m.id)!) } : {}),
    })),
  };
  const ask = new Map<number, { k: string; prompt: string }>();
  for (let i = all.length - 1; i >= 0 && ask.size < ASKABLE; i--) { const a = promptOf(st, all[i]!, past); if (a !== null) ask.set(all[i]!.id, a); }
  const choicesOf = letterChoices(st, all);
  const lines: TalkLine[] = all.flatMap((m) => {
    const line: TalkLine = {
      id: m.id, date: dateOf(st, m), mine: m.from === 'me', text: shown(m),
      prospect: profile(m.prospect),
      choices: m.picked === undefined ? choicesOf(m) : [], picked: m.picked ?? null, ai: ask.get(m.id) ?? null, ...(m.kind === 'chat' ? { back: true as const } : {}),
    };
    if (gmFrom(st, m.who) !== null) {
      // A GM's line: its cards (an offer's card says where the offer stands) and what he decided; an open offer carries its three choices.
      const state = cardState(st, m);
      line.kind = m.kind;
      if (m.cards !== undefined) {
        line.cards = m.cards.map((c) => {
          const v = cardView(st, c, m.kind === 'offer' ? state : null);
          const o = state === 'open' && c.offer !== undefined ? offersNow(st).find((x) => x.id === c.offer) : undefined;
          return o === undefined ? v : { ...v, left: leftOf(st, o.until), ...(tradeOpen(st) ? {} : { shut: true as const }) };
        });
      }
      if (m.yes !== undefined) line.yes = m.yes;
      if (m.reason !== undefined) line.reason = m.reason;
      if (m.about !== undefined) line.about = { ...m.about };
      if (m.men !== undefined) line.men = m.men.map((x) => ({ ...x }));
      line.choices = state === 'open' && m.picked === undefined ? (m.choices ?? []).map((c) => ({ ...c })) : [];
    }
    // "Noted": his own short line under the letter, on his side (a negative id: a line of the page, never asked for, never answered).
    if (m.picked !== 'noted') return [line];
    return [line, { id: -m.id, date: '', mine: true, text: NOTED, prospect: null, choices: [], picked: null, ai: null }];
  });
  const gm = gmFrom(st, id);
  if (gm === null) return { who: id, ...who(st, id), lines, ...talkOf(st, id) };
  const say = tradeOpen(st) ? backRows(st, gm.team) : [];
  return { who: id, ...who(st, id), lines, ...(say.length === 0 ? {} : { say, pieces: piecesOf(st, gm.team).map(({ key, text, kind }) => ({ key, text, kind })) }) };
}
const ASKABLE = 3;

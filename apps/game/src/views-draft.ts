/**
 * Draft day, as the page sees it: the lottery turned over so far, the picks made, the pick on the clock and the user's next one, and the plain-fact
 * news lines for them. Nothing here reads a prospect's `level` or `ceil`; what is not yet turned over (a lottery place, the order before it is shown,
 * a pick not yet made) is not in the view at all.
 */
import { lotteryShown, offersNow, pickWait, summerDays, threadOf, TUNING, type LeagueState, type Message, type MovedAsset, type NewsItem, type CompPlayer } from '@hockey/league';
import { ord } from './format';
import type { DraftDayView } from './protocol';
import { draftOver } from './views';
import { promptOf } from './views-talk';
import { listOf, offerRow } from './views-trade';

/** A man picked: a prospect still held, else a player now on a roster (he arrived this summer, with the id he had). */
function pickedMan(st: LeagueState): Map<string, { id: string; name: string; position: string; player: boolean }> {
  const out = new Map<string, { id: string; name: string; position: string; player: boolean }>();
  for (const c of st.clubs) for (const p of c.players) out.set(p.id, { id: p.id, name: p.name, position: p.position, player: true });
  for (const p of st.prospects ?? []) out.set(p.id, { id: p.id, name: p.name, position: p.position, player: false });
  return out;
}

const nameOfClub = (st: LeagueState, id: string): string => st.clubs.find((c) => c.id === id)?.name ?? id;

/** What a side of a trade at the draft got: this draft's picks by their number ("Pick 22"), the rest as the league says it. */
const pieces = (d: NonNullable<LeagueState['draft']>, list: MovedAsset[]): string => (list.length === 0 ? listOf(list) : list.map((a) => {
  const m = a.kind === 'pick' ? /^(\d{4}) (\d)\w\w \((\w+)\)$/.exec(a.text) : null;
  const at = m === null || Number(m[1]) !== d.year ? undefined : d.picks.find((k) => k.round === Number(m[2]) && (k.from ?? k.club) === m[3]);
  return at === undefined ? listOf([a]) : `Pick ${at.overall}`;
}).join(', '));

/** The lottery places turned over, the 16th first. */
function revealed(st: LeagueState): NonNullable<LeagueState['draft']>['lottery'] {
  const d = st.draft!;
  return d.lottery.slice().sort((a, b) => b.after - a.after).slice(0, lotteryShown(d));
}

/**
 * What the scouts said about the pick on the clock (`draftVoices` wrote it as `draft` messages): only for the GM's own pick with auto off, strongest first (the order they were said in).
 * The band reads them; it makes none of its own.
 */
function voicesOf(st: LeagueState, at: { overall: number; club: string } | undefined, past?: readonly CompPlayer[]): DraftDayView['voices'] {
  const d = st.draft;
  if (d === undefined || d === null || at === undefined || at.club !== st.userClub || d.auto) return [];
  const stamp = `draft|${d.year}|${at.overall}|`;
  const out: DraftDayView['voices'] = [];
  for (const who of new Set((st.talk?.messages ?? []).filter((m) => m.kind === 'draft' && m.k?.startsWith(stamp) === true).map((m) => m.who))) {
    for (const m of threadOf(st, who)) {
      if (m.kind !== 'draft' || m.from !== 'them' || m.k?.startsWith(stamp) !== true || m.prospect === undefined) continue;
      out.push(voiceOf(st, m, past));
    }
  }
  return out.sort((a, b) => a.id - b.id);
}

/** One scout line as the band has it. */
function voiceOf(st: LeagueState, m: Message, past?: readonly CompPlayer[]): DraftDayView['voices'][number] {
  const name = (st.scouts ?? []).find((s) => s.id === m.who)?.name ?? m.who;
  return { id: m.id, who: m.who, name, text: m.ai ?? m.text, prospect: { id: m.prospect!.id, name: m.prospect!.name }, ai: promptOf(st, m, past) };
}

/** At most this many waiting lines stand in the band. */
export const WAITING_MAX = 3;

/**
 * What the scouts said while another team is on the clock (`near` and `gone` lines): those made since the GM's last pick, newest first, at most three. A `near` line stays only until the next pick is made by anyone (its stamp's fifth field is the picks made when it was said) and while the pick is still his; a `gone` line stays until his pick. A line belongs to this
 * draft by its stamp (`kind|year|overall|man`) and is since his last pick when the pick it is stamped with (a `gone` line: the pick taken; a `near` line: his coming pick) is
 * after the last pick he made. Nothing while he is on the clock, with auto draft on or when the draft is over.
 */
function waitingOf(st: LeagueState, at: { overall: number; club: string } | undefined, past?: readonly CompPlayer[]): DraftDayView['voices'] {
  const d = st.draft;
  if (d === undefined || d === null || at === undefined || at.club === st.userClub || d.auto) return [];
  let last = 0;
  for (let i = 0; i < d.at; i++) { const k = d.picks[i]!; if (k.club === st.userClub && k.prospect !== null) last = Math.max(last, k.overall); }
  return (st.talk?.messages ?? [])
    .filter((m) => {
      if ((m.kind !== 'near' && m.kind !== 'gone') || m.from !== 'them' || m.prospect === undefined || m.k === undefined) return false;
      const f = m.k.split('|');
      if (f[1] !== String(d.year) || !(Number(f[2]) > last)) return false;
      // A `near` line counts picks to go: true only until the next pick is made, and while the pick it counts to is still his (a save from before the count was stamped shows none).
      return m.kind === 'gone' || (f[4] === String(d.at) && d.picks[Number(f[2]) - 1]?.club === st.userClub);
    })
    .sort((a, b) => b.id - a.id).slice(0, WAITING_MAX).map((m) => voiceOf(st, m, past));
}

/** Draft day for the draft in hand; null when there is none (a league with no prospects, a season still being played). `bands` false: no voices or waiting lines (no prompts built). */
export function draftDayView(st: LeagueState, past?: readonly CompPlayer[], bands = true): DraftDayView | null {
  const d = st.draft;
  if (d === undefined || d === null) return null;
  const me = st.userClub;
  const all = lotteryShown(d) >= d.lottery.length;
  const men = pickedMan(st);
  const picks = all ? d.picks.map((k) => {
    const p = k.prospect === null ? undefined : men.get(k.prospect);
    return { round: k.round, overall: k.overall, club: k.club, mine: k.club === me, ...(k.from !== undefined && k.from !== k.club ? { from: k.from } : {}), prospect: p ?? null };
  }) : [];
  const over = draftOver(st);
  const clock = all && !over ? d.picks[d.at] : undefined;
  const next = all && !over ? d.picks.slice(d.at).find((k) => k.club === me) : undefined;
  return {
    year: d.year,
    ...(d.interviewsClosed ? { interviewsClosed: true as const } : {}),
    lottery: revealed(st).map((l) => {
      // Who holds this team's first-round pick, when it is another team (a traded pick).
      const owner = st.trade?.picks.find((x) => x.year === d.year && x.round === 1 && x.original === l.club)?.owner;
      return { club: l.club, name: nameOfClub(st, l.club), before: l.before, after: l.after, mine: l.club === me, ...(owner !== undefined && owner !== l.club ? { heldBy: owner } : {}) };
    }),
    lotteryOf: d.lottery.length,
    odds: d.lottery.slice().sort((a, b) => a.before - b.before).map((l) => {
      const owner = st.trade?.picks.find((x) => x.year === d.year && x.round === 1 && x.original === l.club)?.owner;
      return { club: l.club, name: nameOfClub(st, l.club), odds: TUNING.draft.odds[l.before - 1] ?? 0, mine: l.club === me, ...(owner !== undefined && owner !== l.club ? { heldBy: owner } : {}) };
    }),
    picks, at: d.at,
    onClock: clock === undefined ? null : { round: clock.round, overall: clock.overall, club: clock.club, mine: clock.club === me },
    mineNext: next === undefined ? null : { round: next.round, overall: next.overall },
    auto: d.auto, done: over,
    wait: clock === undefined || clock.club === me ? null : pickWait(st.seed, d.year, clock.overall, clock.round),
    voices: over || !bands ? [] : voicesOf(st, clock, past),
    waiting: over || !bands ? [] : waitingOf(st, clock, past),
    trades: !all ? [] : (st.trade?.done ?? []).filter((r) => r.season === st.season && r.pick !== undefined).map((r) => ({
      id: r.id, pick: r.pick!,
      sides: [{ team: r.from, name: nameOfClub(st, r.from), receives: pieces(d, r.gets) }, { team: r.to, name: nameOfClub(st, r.to), receives: pieces(d, r.gives) }],
    })),
    calls: over || !all || st.trade === undefined ? [] : offersNow(st).filter((o) => o.pick !== undefined).map((o) => offerRow(st, o)),
    canTrade: st.trade !== undefined && !over,
  };
}

/** Plain facts, newest first: a lottery place turned over that moved up, and each pick made (the first round and the user's team's). */
export type DraftLine = { id: string; kind: 'lotteryFirst' | 'lotteryUp' | 'pick'; text: string; club: string; date: string; day: number; ctx: Record<string, string | number> };

export function draftLines(st: LeagueState): DraftLine[] {
  const d = st.draft;
  if (d === undefined || d === null) return [];
  const on = summerDays(st, st.day);
  const out: DraftLine[] = [];
  const men = pickedMan(st);
  // Newest first: the picks (latest first), then the lottery (the best place, turned over last, first).
  for (let i = d.at - 1; i >= 0; i--) {
    const k = d.picks[i]!;
    const p = k.prospect === null ? undefined : men.get(k.prospect);
    if (p === undefined || (k.round > 1 && k.club !== st.userClub)) continue;
    out.push({ id: `pick:${d.year}:${k.overall}`, kind: 'pick', text: `${nameOfClub(st, k.club)} select ${p.name}, ${ord(k.overall)} overall`, club: k.club, date: k.round === 1 ? on.draft : on.draftLast, day: st.day, ctx: { c: k.club, p: p.name, n: ord(k.overall), r: k.round, pos: p.position } });
  }
  for (const l of revealed(st).reverse()) {
    if (l.after >= l.before) continue;
    out.push(l.after === 1
      ? { id: `lottery:${d.year}:${l.club}`, kind: 'lotteryFirst', text: `${nameOfClub(st, l.club)} win the lottery`, club: l.club, date: on.lottery, day: st.day, ctx: { c: l.club } }
      : { id: `lottery:${d.year}:${l.club}`, kind: 'lotteryUp', text: `${nameOfClub(st, l.club)} move up to ${ord(l.after)}`, club: l.club, date: on.lottery, day: st.day, ctx: { c: l.club, n: ord(l.after) } });
  }
  return out;
}

/** What the league wrote into its news when the draft opened and as it ran: the page tells these itself, a line at a time, as they are turned over. */
export const isDraftNews = (n: NewsItem): boolean => n.kind === 'milestone' && /win the draft lottery$|select .+ first overall$|select .+, round \d+, pick \d+$/.test(n.text);

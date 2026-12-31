/**
 * The Inbox: everything that reached the GM, newest first. A person's conversation is one row; an injury and a return are rows of their own; so is what his own
 * team did that is worth a line. Built from the league as it stands; only which rows he has opened is kept (`st.inboxRead`).
 */
import { calendarDate, injuryFor, medicalReport, unreadCount, type LeagueState } from '@hockey/league';
import { addDays, isDraftNews, monthDay } from './format';
import type { InboxItem, InboxView } from './protocol';
import { clubInjuries, players } from './views';
import { talkListView } from './views-talk';

const dayNumber = (d: string): number => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/** A row older than this many days is not shown as new, even if it was never opened. */
const NEW_DAYS = 14;
const READ_CAP = 400;
const TEAM_NEWS: Record<string, string> = { hatTrick: 'Hat trick', shutout: 'Shutout', milestone: 'Milestone', clinch: 'Playoffs', eliminated: 'Playoffs', series: 'Playoffs', champion: 'Champions', streak: 'Streak', lineup: 'Lineup', trade: 'Trade' };

/** The medical rows of our own men this season: one when he is hurt, one when he is back. */
export function medicalItems(st: LeagueState): InboxItem[] {
  if (st.health === undefined) return [];
  const read = new Set(st.inboxRead ?? []), now = dayNumber(st.offseason === null ? addDays(st.start, st.day) : calendarDate(st)), who = players(st);
  const missed = new Map(clubInjuries(st).map((c) => [`${c.id}|${c.game}`, c]));
  const out: InboxItem[] = [];
  for (const c of st.health.cases) {
    const row = missed.get(`${c.id}|${c.game}`);
    if (row === undefined || row.departed) continue;
    const p = who.get(c.id)?.p;
    const man = { id: c.id, name: c.name, number: p?.number, position: p?.position, ...(p !== undefined && p.nhlId > 0 ? { nhlId: p.nhlId } : {}) };
    const isOut = injuryFor(st, c.id) === c;
    const [what = c.region, until] = (isOut ? medicalReport(st, c.id) ?? c.region : `${c.diagnosis} · ${addDays(st.start, c.cleared)}`).split(' · ');
    const over = c.ending === true;
    const add = (kind: 'injury' | 'back', day: number, sub: string): void => {
      const id = `${kind}-${st.season}-${c.id}-${c.day}`, date = addDays(st.start, day);
      out.push({
        id, kind, title: man.name, sub, date, day: monthDay(date), unread: !read.has(id) && dayNumber(date) >= now - NEW_DAYS, player: man, game: c.game,
        injury: { what, out: isOut, missed: row.missed, ...(until && !over ? { until: monthDay(until) } : {}), ...(over ? { over: true as const } : {}) },
      });
    };
    add('injury', c.day, !isOut ? what : over ? `${what} · his career is over` : `${what}${until ? ` · out until ${monthDay(until)}` : ''}`);
    if (!isOut) add('back', c.cleared, 'Back in the lineup');
  }
  return out;
}

/** What the menu's number counts: messages not read, and our injuries and returns not opened. */
export const inboxUnread = (st: LeagueState): number => unreadCount(st) + medicalItems(st).filter((i) => i.unread).length;

export function inboxView(st: LeagueState): InboxView {
  const last = new Map<string, string>();
  for (const m of st.talk?.messages ?? []) last.set(m.who, m.date);
  const nhl = players(st);
  const people: InboxItem[] = talkListView(st).threads.map((t) => {
    const p = t.who.startsWith('player:') ? nhl.get(t.who.slice(7))?.p : undefined;
    return {
      id: `talk-${t.who}`, kind: t.who.startsWith('gm:') ? 'gm' : 'person', who: t.who, title: t.name, job: t.job, sub: t.last, date: last.get(t.who) ?? '', day: t.date, unread: t.unread > 0, count: t.unread,
      ...(t.waiting ? { waiting: true as const } : {}), ...(t.who.startsWith('gm:') ? { team: t.who.slice(3) } : {}),
      ...(p === undefined ? {} : { player: { id: p.id, name: p.name, number: p.number, position: p.position, ...(p.nhlId > 0 ? { nhlId: p.nhlId } : {}) } }),
    };
  });
  const team: InboxItem[] = st.news.filter((n) => n.club === st.userClub && TEAM_NEWS[n.kind] !== undefined && !(n.kind === 'lineup' && / · /.test(n.text))).slice(0, 60).map((n, i) => ({
    id: `team-${n.day}-${i}`, kind: 'team', title: isDraftNews(n.kind, n.text) ? 'Draft' : TEAM_NEWS[n.kind]!, sub: n.text.replace(/\bclub(s?)\b/g, 'team$1'), date: n.date, day: monthDay(n.date), unread: false,
    href: n.game !== undefined ? `#/game/${encodeURIComponent(n.game)}` : n.kind === 'trade' ? '#/trades/history' : n.kind === 'lineup' ? '#/lines' : n.player !== undefined ? `#/player/${encodeURIComponent(n.player)}` : '#/standings',
  }));
  // The same day keeps what needs him first: people, then the injured, then the rest.
  const order = { person: 0, gm: 0, injury: 1, back: 2, team: 3 } as const;
  const items = [...people, ...medicalItems(st), ...team].sort((a, b) => (a.date === b.date ? order[a.kind] - order[b.kind] : a.date < b.date ? 1 : -1));
  return { items, unread: inboxUnread(st) };
}

/** Marks rows as opened; with no ids, every one there is. */
export function readInbox(st: LeagueState, ids: readonly string[]): LeagueState {
  const had = st.inboxRead ?? [], add = ids.filter((x) => !had.includes(x) && /^(injury|back)-/.test(x));
  return add.length === 0 ? st : { ...st, inboxRead: [...had, ...add].slice(-READ_CAP) };
}

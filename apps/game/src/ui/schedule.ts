/** Schedule and scores: one day at a time (#/schedule/YYYY-MM-DD) or the club's own season (#/schedule/club). */
import { dateLong, dateShort } from '../format';
import type { ClubScheduleView, DayView, GameLine } from '../protocol';
import type { App } from './app';
import { h } from './dom';
import { boxHref, opponent, resultCell, resultFor, scoreboard } from './games';
import { sortableTable } from './table';

export async function schedulePage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const club = args[0] === 'club';
  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Schedule views' },
    h('a', { href: '#/schedule', 'aria-current': club ? null : 'page' }, 'By day'),
    h('a', { href: '#/schedule/club', 'aria-current': club ? 'page' : null }, 'My club'));
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Schedule and scores'), tabs));
  if (club) return clubSchedule(app, root);

  const date = args[0] !== undefined && /^\d{4}-\d\d-\d\d$/.test(args[0]) ? args[0] : undefined;
  const v: DayView = await app.client.get(date === undefined ? { kind: 'day' } : { kind: 'day', date });
  const me = app.summary?.userClub;
  const stepper = h('div', { class: 'stepper' },
    v.prev !== null ? h('a', { class: 'btn', href: `#/schedule/${v.prev}`, 'aria-label': `Previous game day, ${dateLong(v.prev)}` }, '‹ ', dateShort(v.prev)) : h('span', { class: 'btn off' }, '‹'),
    h('h2', { class: 'day' }, dateLong(v.date)),
    v.next !== null ? h('a', { class: 'btn', href: `#/schedule/${v.next}`, 'aria-label': `Next game day, ${dateLong(v.next)}` }, dateShort(v.next), ' ›') : h('span', { class: 'btn off' }, '›'));
  const mine = v.games.filter((g) => g.home === me || g.away === me), rest = v.games.filter((g) => g.home !== me && g.away !== me);
  root.append(stepper,
    v.games.length === 0 ? h('p', { class: 'muted' }, 'No games this day.')
      : h('div', { class: 'scores' }, ...[...mine, ...rest].map((g) => scoreboard(g, me))));
}

async function clubSchedule(app: App, root: HTMLElement): Promise<void> {
  const v: ClubScheduleView = await app.client.get({ kind: 'clubSchedule' });
  const me = v.club;
  let w = 0, l = 0, o = 0;
  const rec = new Map<string, string>();
  for (const g of v.games) {
    const r = resultFor(g, me);
    if (r === null || g.label !== undefined) continue;
    if (r === 'W') w++; else if (r === 'L') l++; else o++;
    rec.set(g.id, `${w}-${l}-${o}`);
  }
  root.append(sortableTable<GameLine>([
    { key: 'n', label: '#', value: (g) => v.games.indexOf(g) + 1, ascFirst: true },
    { key: 'date', label: 'Date', value: (g) => g.date, align: 'left', render: (g) => h('a', { href: `#/schedule/${g.date}` }, dateShort(g.date)), ascFirst: true },
    { key: 'opp', label: 'Opponent', value: (g) => (g.home === me ? g.away : g.home), align: 'left', render: (g) => opponent(g, me) },
    { key: 'res', label: 'Result', value: (g) => resultFor(g, me) ?? '', align: 'left', render: (g) => (g.score !== undefined ? h('a', { href: boxHref(g.id) }, resultCell(g, me)) : g.label ?? '') },
    { key: 'rec', label: 'Record', value: (g) => rec.get(g.id) ?? '', align: 'right', sortable: false },
  ], v.games, { rowClass: (g) => (g.score === undefined ? 'upcoming' : ''), class: 'compact' }));
}

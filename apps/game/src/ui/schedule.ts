/**
 * Calendar (#/schedule): the club's month as a grid (#/schedule or #/schedule/YYYY-MM), one day's scores around the
 * league (#/schedule/day, #/schedule/YYYY-MM-DD), or the club's whole season as a table (#/schedule/club).
 */
import { dateLong, dateShort, dayHead, monthDay } from '../format';
import type { ClubScheduleView, DayView, GameLine } from '../protocol';
import type { App } from './app';
import { monthCells, monthName, monthOf, monthsFrom, monthStats, shiftMonth } from './calendar';
import { h, shortName } from './dom';
import { boxHref, opponent, outcomeOf, resultCell, resultFor, resultLetter, scoreboard, suffix } from './games';
import { sortableTable } from './table';

type View = 'month' | 'day' | 'club';

function tabs(current: View): HTMLElement {
  const tab = (view: View, href: string, label: string) => h('a', { href, 'aria-current': view === current ? 'page' : null }, label);
  return h('nav', { class: 'tabs', 'aria-label': 'Calendar views' }, tab('month', '#/schedule', 'Month'), tab('day', '#/schedule/day', 'By day'), tab('club', '#/schedule/club', 'Whole season'));
}

export async function schedulePage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const a = args[0];
  const view: View = a === 'club' ? 'club' : a === 'day' || (a !== undefined && /^\d{4}-\d\d-\d\d$/.test(a)) ? 'day' : 'month';
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Calendar'), tabs(view)));
  if (view === 'club') return clubSchedule(app, root);
  if (view === 'month') return monthPage(app, root, a !== undefined && /^\d{4}-\d\d$/.test(a) ? a : undefined);

  const v: DayView = await app.client.get(a === 'day' ? { kind: 'day' } : { kind: 'day', date: a });
  const me = app.summary?.userClub;
  const stepper = h('div', { class: 'stepper' },
    v.prev !== null ? h('a', { class: 'btn', href: `#/schedule/${v.prev}`, 'aria-label': `Previous game day, ${dateLong(v.prev)}` }, '‹ ', dateShort(v.prev)) : h('span', { class: 'btn off' }, '‹'),
    h('h2', { class: 'day' }, dateLong(v.date)),
    v.next !== null ? h('a', { class: 'btn', href: `#/schedule/${v.next}`, 'aria-label': `Next game day, ${dateLong(v.next)}` }, dateShort(v.next), ' ›') : h('span', { class: 'btn off' }, '›'));
  const mine = v.games.filter((g) => g.home === me || g.away === me), rest = v.games.filter((g) => g.home !== me && g.away !== me);
  root.append(stepper,
    v.games.length === 0 ? h('p', { class: 'empty' }, 'No games this day')
      : h('div', { class: 'scores' }, ...[...mine, ...rest].map((g) => scoreboard(g, me))));
}

/** "W 4-1", "L 2-3 OT": the club's result as the calendar prints it (an overtime loss is an L here). */
/** "W 4-1", "L 2-3 OT" (an overtime or shootout loss reads L with its OT or SO): the letter bold and coloured; a game to come shows its round label. */
function resultText(g: GameLine, me: string): HTMLElement {
  const o = outcomeOf(g, me);
  if (g.score === undefined || o === null) return h('span', { class: 'res' }, g.label ?? '');
  const home = g.home === me;
  const mine = home ? g.score.home : g.score.away, theirs = home ? g.score.away : g.score.home;
  return h('span', { class: 'res' }, resultLetter(o.letter === 'OTL' ? { letter: 'L', cls: 'rl-otl' } : o), ` ${mine}-${theirs}${suffix(g)}`);
}

const oppText = (g: GameLine, me: string) => (g.home === me ? shortName(g.away) : `at ${shortName(g.home)}`);

async function monthPage(app: App, root: HTMLElement, wanted: string | undefined): Promise<void> {
  const v: ClubScheduleView = await app.client.get({ kind: 'clubSchedule' });
  const me = v.club;
  const today = app.summary?.date ?? '';
  const months = monthsFrom(v.games);
  if (months.length === 0) { root.append(h('p', { class: 'empty' }, 'No games')); return; }
  const first = months[0]!, last = months[months.length - 1]!;
  const want = wanted ?? monthOf(today);
  const ym = want < first ? first : want > last ? last : want;
  const byDate = new Map(v.games.map((g) => [g.date, g] as const));
  const { name, year } = monthName(ym);
  const prev = ym > first ? shiftMonth(ym, -1) : null, next = ym < last ? shiftMonth(ym, 1) : null;
  const nav = h('div', { class: 'month-nav' },
    prev !== null ? h('a', { href: `#/schedule/${prev}`, 'aria-label': `${monthName(prev).name} ${monthName(prev).year}` }, monthName(prev).name) : null,
    next !== null ? h('a', { href: `#/schedule/${next}`, 'aria-label': `${monthName(next).name} ${monthName(next).year}` }, monthName(next).name) : null);

  const cells = monthCells(ym).map((date) => {
    const g = byDate.get(date);
    const inMonth = monthOf(date) === ym;
    const isToday = date === today;
    const day = Number(date.slice(8));
    const num = isToday ? `${day} · today` : inMonth ? String(day) : `${monthName(monthOf(date)).name.slice(0, 3)} ${day}`;
    const played = g?.score !== undefined;
    const body = g === undefined ? [] : [
      h('b', { class: `opp${g.home === me ? ' home' : ''}` }, oppText(g, me)),
      resultText(g, me),
    ];
    return h('div', { class: `cell${isToday ? ' today' : ''}${inMonth ? '' : ' out'}${played ? ' past' : ''}`, 'data-date': date },
      h('a', { class: 'n cover', href: `#/schedule/${date}`, 'aria-label': `${dateLong(date)}: scores` }, num),
      g === undefined ? null : played ? h('a', { class: 'game', href: boxHref(g.id), 'aria-label': `Box score, ${dateLong(date)}` }, ...body) : h('div', { class: 'game' }, ...body));
  });

  const list = h('ul', { class: 'cal-list' }, ...v.games.filter((g) => monthOf(g.date) === ym).map((g) => {
    return h('li', { class: `${g.date === today ? 'today' : ''}${g.score !== undefined ? ' past' : ''}`.trim() || null },
      h('a', { href: g.score !== undefined ? boxHref(g.id) : `#/schedule/${g.date}` },
        h('span', { class: 'n' }, g.date === today ? `${dayHead(g.date)} · today` : dayHead(g.date)),
        h('b', { class: `opp${g.home === me ? ' home' : ''}` }, oppText(g, me)),
        resultText(g, me)));
  }));

  // The side: today's game (or the next one, or the last when the season is over), and the month so far.
  const ahead = v.games.find((g) => g.score === undefined && g.date >= today);
  const lastPlayed = [...v.games].reverse().find((g) => g.score !== undefined);
  const stats = monthStats(v.games, me, ym);
  const big = (n: string, label: string) => h('span', null, n, h('i', null, label));
  const side = h('aside', { class: 'cal-side' },
    ahead !== undefined
      ? h('section', { class: 'panel' }, h('h2', null, ahead.date === today ? `Today · ${monthDay(ahead.date)}` : dateShort(ahead.date)),
        h('a', { class: 'headline s', href: `#/schedule/${ahead.date}` }, shortName(ahead.away), ' at ', shortName(ahead.home)),
        h('div', { class: 'sub' }, ahead.label ?? (ahead.home === me ? 'Home' : 'Road')))
      : lastPlayed !== undefined
        ? h('section', { class: 'panel' }, h('h2', null, `Last game · ${monthDay(lastPlayed.date)}`),
          h('div', { class: 'result-line' }, resultLetter(outcomeOf(lastPlayed, me)!, true),
            h('a', { class: 'headline s', href: boxHref(lastPlayed.id) }, shortName(lastPlayed.away), ' ', lastPlayed.score!.away, ', ', shortName(lastPlayed.home), ' ', lastPlayed.score!.home)),
          h('div', { class: 'sub' }, `Final${suffix(lastPlayed)}`))
        : null,
    h('section', { class: 'panel' }, h('h2', null, name),
      h('div', { class: 'bigs' },
        big(stats.playoffs ? `${stats.w}-${stats.l}` : `${stats.w}-${stats.l}-${stats.otl}`, 'So far'),
        big(String(stats.left), 'Left'),
        big(String(stats.road), 'On the road'))));

  root.append(h('div', { class: 'cal' },
    h('div', { class: 'cal-main' },
      h('div', { class: 'cal-title' }, h('div', { class: 'month-name' }, name, ' ', h('span', null, year)), nav),
      h('div', { class: 'cal-legend' }, h('span', { class: 'lg-home' }, 'Home game'), h('span', null, 'at Road game')),
      h('div', { class: 'dows', 'aria-hidden': 'true' }, ...['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => h('span', null, d))),
      h('div', { class: 'cal-grid' }, ...cells),
      list),
    side));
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

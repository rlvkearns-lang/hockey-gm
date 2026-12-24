/**
 * Calendar (#/schedule): the club's month as a grid (#/schedule or #/schedule/YYYY-MM), one day's scores around the
 * league (#/schedule/day, #/schedule/YYYY-MM-DD), or the club's whole season as a table (#/schedule/club).
 */
import { addDays, dateLong, dateShort, dayHead, monthDay } from '../format';
import type { ClubScheduleView, DayView, GameLine, KeyDate } from '../protocol';
import type { App } from './app';
import { daysUntil, monthCells, monthName, monthOf, monthsFrom, monthStats, shiftMonth } from './calendar';
import { h, shortName, teamHeading } from './dom';
import { logoMark } from './logos';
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
  root.append(teamHeading('Calendar', app.summary), h('div', { class: 'league-views' }, tabs(view)));
  if (view === 'club') return clubSchedule(app, root);
  if (view === 'month') return monthPage(app, root, a !== undefined && /^\d{4}-\d\d$/.test(a) ? a : undefined);

  const v: DayView = await app.client.get(a === 'day' ? { kind: 'day' } : { kind: 'day', date: a });
  const me = app.summary?.userClub;
  const stepper = h('div', { class: 'stepper' },
    v.prev !== null ? h('a', { class: 'btn', href: `#/schedule/${v.prev}`, 'aria-label': `Previous game day, ${dateLong(v.prev)}` }, '‹ ', dateShort(v.prev)) : h('span', { class: 'btn off' }, '‹'),
    h('h2', { class: 'day' }, dateLong(v.date)),
    v.next !== null ? h('a', { class: 'btn', href: `#/schedule/${v.next}`, 'aria-label': `Next game day, ${dateLong(v.next)}` }, dateShort(v.next), ' ›') : h('span', { class: 'btn off' }, '›'));
  const mine = v.games.filter((g) => g.home === me || g.away === me), rest = v.games.filter((g) => g.home !== me && g.away !== me);
  // After today, the day shown can be simmed to (until the season is over).
  const today = app.summary?.date ?? '';
  let simDay: HTMLElement | null = null;
  if (app.summary?.phase !== 'done' && app.summary?.phase !== 'offseason' && v.date > today) {
    const cs: ClubScheduleView = await app.client.get({ kind: 'clubSchedule' });
    const lastDay = cs.games.reduce((m, g) => (g.date > m ? g.date : m), v.date);
    simDay = simToDate(app, addDays(today, 1), lastDay > v.date ? lastDay : v.date, v.date, true, 'sim-day');
  }
  root.append(simDay ?? '', stepper,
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

/** A team's small logo and name in one unbreakable piece (what Home's Last game line does). */
const fin = (id: string, tail = ''): HTMLElement => h('span', { class: 'fin' }, logoMark(id), `${shortName(id)}${tail}`);
const oppText = (g: GameLine, me: string) => (g.home === me ? shortName(g.away) : `at ${shortName(g.home)}`);

/** Sim-to-date state of the Month tab: the selected day (null: none). Lives for one visit to the page. */
type Pick = { date: string | null };

/** A date input and a button that sims to its date. `follow`: the button reads "Sim to <the input's date>" (else "Sim to date"). */
function simToDate(app: App, first: string, last: string, initial: string | null, follow: boolean, cls: string): HTMLElement {
  const input = h('input', { type: 'date', min: first, max: last, 'aria-label': 'Date', value: initial });
  const button = h('button', { type: 'button', class: 'primary' }, follow && initial !== null ? `Sim to ${monthDay(initial)}` : 'Sim to date');
  const valid = () => /^\d{4}-\d\d-\d\d$/.test(input.value) && input.value >= first && input.value <= last;
  input.addEventListener('input', () => { if (follow && valid()) button.textContent = `Sim to ${monthDay(input.value)}`; });
  button.addEventListener('click', () => { if (valid()) void app.sim({ date: input.value }); });
  return h('div', { class: cls }, input, button);
}

const simButton = (app: App, date: string) => h('button', { type: 'button', class: 'primary', onclick: () => { void app.sim({ date }); } }, `Sim to ${monthDay(date)}`);

const keyClass = (k: KeyDate): string => `key key-${k.kind}${k.done ? ' key-done' : ''}`;
/** The small coloured square that marks a key date (the amber of the deadline, blue for the rest; grey once done). */
const keySquare = (k: KeyDate): HTMLElement => h('span', { class: `kd-sq key-${k.kind}${k.done ? ' key-done' : ''}`, 'aria-hidden': 'true' });

/** The "Key dates" block: every entry in order, a coloured square, the label, the date short and, on the next one not yet done, the days left. */
function keyDatesBlock(keys: KeyDate[], today: string): HTMLElement {
  const next = keys.find((k) => !k.done);
  const toggle = next && keys.length > 1 ? h('label', { class: 'kd-toggle' },
    h('input', { type: 'checkbox' }), 'All dates') : null;
  return h('section', { class: 'panel kd-panel' },
    h('div', { class: 'kd-heading' }, h('h2', null, 'Key dates'), toggle),
    h('ul', { class: 'kd-list' }, ...keys.map((k) => {
      const inner = [keySquare(k), h('span', { class: 'kd-name' }, k.label),
        h('span', { class: 'kd-date' }, k.date === null ? '' : monthDay(k.date)),
        h('span', { class: 'kd-left' }, k === next && k.date !== null ? `${Math.max(0, daysUntil(today, k.date))} d` : '')];
      return h('li', { class: `${keyClass(k)}${k === next ? ' next' : ''}`, 'data-kind': k.kind },
        k.date === null ? h('div', { class: 'kd-row' }, ...inner) : h('a', { class: 'kd-row', href: `#/schedule/${monthOf(k.date)}` }, ...inner));
    })));
}

async function monthPage(app: App, root: HTMLElement, wanted: string | undefined): Promise<void> {
  const v: ClubScheduleView = await app.client.get({ kind: 'clubSchedule' });
  const me = v.club;
  const today = app.summary?.date ?? '';
  const months = monthsFrom(v.games);
  if (months.length === 0) {
    root.append(h('div', { class: 'cal' }, h('div', { class: 'cal-main' }, h('p', { class: 'empty' }, 'No games')), h('aside', { class: 'cal-side' }, keyDatesBlock(v.keyDates, today))));
    return;
  }
  const first = months[0]!, last = months[months.length - 1]!;
  const want = wanted ?? monthOf(today);
  const ym = want < first ? first : want > last ? last : want;
  const byDate = new Map(v.games.map((g) => [g.date, g] as const));
  const keyOn = new Map<string, KeyDate[]>();
  for (const k of v.keyDates) if (k.date !== null) keyOn.set(k.date, [...(keyOn.get(k.date) ?? []), k]);
  const { name, year } = monthName(ym);
  const prev = ym > first ? shiftMonth(ym, -1) : null, next = ym < last ? shiftMonth(ym, 1) : null;
  const monthLink = (target: string | null, arrow: string) => {
    if (!target) return h('span', { 'aria-hidden': 'true' });
    const month = monthName(target);
    const label = `${month.name} ${month.year}`;
    return h('a', { href: `#/schedule/${target}`, title: label, 'aria-label': label }, arrow);
  };
  const nav = h('nav', { class: 'month-nav', 'aria-label': 'Months' },
    monthLink(prev, '‹'), h('a', { href: '#/schedule' }, 'Today'), monthLink(next, '›'));

  const title = root.querySelector('.page-head h1');
  if (title) {
    title.classList.add('month-name');
    title.replaceChildren(name, ' ', h('span', null, year));
    root.querySelector('.league-views')?.append(nav);
  }

  // Days after today up to the last scheduled game can be simmed to, until the season is over.
  const lastDay = v.games.reduce((m, g) => (g.date > m ? g.date : m), '');
  const open = app.summary?.phase !== 'done' && app.summary?.phase !== 'offseason';
  const pickable = (date: string) => open && date > today && date <= lastDay;
  const pick: Pick = { date: null };
  const lastPlayed = [...v.games].reverse().find((g) => g.score !== undefined);
  // Include the prior month when checking for consecutive nights.
  const nights = [...byDate.keys()].sort();
  const secondNight = new Set(nights.filter((date, i) => i > 0 && daysUntil(nights[i - 1]!, date) === 1));
  const turnaround = (date: string) => secondNight.has(date)
    ? h('span', { class: 'cal-b2b', title: 'Second night of a back-to-back', 'aria-label': 'Second night of a back-to-back' }, 'B2B')
    : null;
  const stats = monthStats(v.games, me, ym);
  const big = (n: string, label: string) => h('span', null, n, h('i', null, label));

  const dates = keyDatesBlock(v.keyDates, today);
  const cal = h('div', { class: 'cal' });
  const draw = (focus?: string) => {
    const select = (date: string | null) => { pick.date = date; draw(date ?? undefined); };
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
    const cells = monthCells(ym, weekdays[0]).map((date) => {
      const g = byDate.get(date);
      const inMonth = monthOf(date) === ym;
      const isToday = date === today;
      const day = Number(date.slice(8));
      const num: string | (string | HTMLElement)[] = isToday ? [String(day), h('span', { class: 'tw' }, ' · today')] : inMonth ? String(day) : `${monthName(monthOf(date)).name.slice(0, 3)} ${day}`;
      const played = g?.score !== undefined;
      const can = pickable(date);
      const visitor = g && g.home !== me;
      const body = g === undefined ? [] : [
        h('b', { class: 'opp', title: oppText(g, me) }, logoMark(visitor ? g.home : g.away),
          h('span', { class: 'opp-name' }, shortName(visitor ? g.home : g.away))),
        resultText(g, me), turnaround(date),
      ];
      const keys = keyOn.get(date) ?? [];
      const label = dateLong(date) + (g ? ', ' + oppText(g, me) : '');
      const cover = can
        ? h('button', { type: 'button', class: 'n cover', 'data-pick': date, 'aria-pressed': pick.date === date ? 'true' : 'false', 'aria-label': `${label}: select`, onclick: () => select(date) }, ...(Array.isArray(num) ? num : [num]))
        : h('a', { class: 'n cover', href: `#/schedule/${date}`, 'aria-label': `${label}: scores` }, ...(Array.isArray(num) ? num : [num]));
      if (g) cover.title = oppText(g, me);
      return h('div', { class: `cell${isToday ? ' today' : ''}${inMonth ? '' : ' out'}${played ? ' past' : ''}${can ? ' pickable' : ''}${pick.date === date ? ' sel' : ''}${keys.length === 0 ? '' : ` ${keyClass(keys[0]!)}`}`, 'data-date': date },
        cover, visitor ? h('span', { class: 'road-mark', 'aria-label': 'Away' }, '@') : null,
        ...keys.map((k) => h('span', { class: `kd key-${k.kind}${k.done ? ' key-done' : ''}` }, k.label)),
        g === undefined ? null : played ? h('a', { class: 'game', href: boxHref(g.id), 'aria-label': `Box score, ${label}` }, ...body) : h('div', { class: 'game' }, ...body));
    });

    const row = (g: GameLine) => {
      const can = pickable(g.date);
      const inner = [
        h('span', { class: 'n' }, g.date === today ? `${dayHead(g.date)} · today` : dayHead(g.date), turnaround(g.date)),
        h('b', { class: `opp${g.home === me ? ' home' : ''}` }, logoMark(g.home === me ? g.away : g.home), oppText(g, me)),
        resultText(g, me)];
      const keys = keyOn.get(g.date) ?? [];
      const cls = `${g.date === today ? 'today' : ''}${g.score !== undefined ? ' past' : ''}${can ? ' pickable' : ''}${pick.date === g.date ? ' sel' : ''}${keys.length === 0 ? '' : ` ${keyClass(keys[0]!)}`}`.trim();
      inner.push(...keys.map((k) => h('span', { class: `kd key-${k.kind}${k.done ? ' key-done' : ''}` }, k.label)));
      return h('li', { class: cls || null, 'data-date': g.date },
        can ? h('button', { type: 'button', class: 'row', 'data-pick': g.date, 'aria-pressed': pick.date === g.date ? 'true' : 'false', onclick: () => select(g.date) }, ...inner)
          : h('a', { href: g.score !== undefined ? boxHref(g.id) : `#/schedule/${g.date}` }, ...inner),
        pick.date === g.date ? h('div', { class: 'sim-to' }, simButton(app, g.date)) : null);
    };
    // A key date with no game of ours has a row of its own, in date order with the games.
    const keyRow = (date: string, keys: KeyDate[]) => h('li', { class: `${date === today ? 'today ' : ''}${keyClass(keys[0]!)}`, 'data-date': date },
      h('div', { class: 'kd-day' }, h('span', { class: 'n' }, date === today ? `${dayHead(date)} · today` : dayHead(date)),
        ...keys.map((k) => h('span', { class: `kd key-${k.kind}${k.done ? ' key-done' : ''}` }, keySquare(k), k.label))));
    const items: { date: string; li: HTMLElement }[] = [
      ...v.games.filter((g) => monthOf(g.date) === ym).map((g) => ({ date: g.date, li: row(g) })),
      ...[...keyOn].filter(([date]) => monthOf(date) === ym && !byDate.has(date)).map(([date, keys]) => ({ date, li: keyRow(date, keys) }))];
    const list = h('ul', { class: 'cal-list' }, ...items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((x) => x.li));

    // The side: the selected day, else today's game (or the next one, or the last when the season is over), and the month so far.
    const ahead = v.games.find((g) => g.score === undefined && g.date >= today);
    const chosen = pick.date === null ? undefined : byDate.get(pick.date);
    const headPanel = pick.date !== null
      ? h('section', { class: 'panel' }, h('h2', null, dateShort(pick.date)),
        chosen === undefined ? h('div', { class: 'headline s muted-head' }, 'No game')
          : h('div', { class: 'headline s' }, fin(chosen.away), ' at ', fin(chosen.home)),
        h('div', { class: 'sim-to' }, simButton(app, pick.date)))
      : ahead !== undefined
        ? h('section', { class: 'panel' }, h('h2', null, ahead.date === today ? `Today · ${monthDay(ahead.date)}` : dateShort(ahead.date)),
          h('a', { class: 'headline s', href: `#/schedule/${ahead.date}` }, fin(ahead.away), ' at ', fin(ahead.home)),
          h('div', { class: 'sub' }, ahead.label ?? (ahead.home === me ? 'Home' : 'Road')))
        : lastPlayed !== undefined
          ? h('section', { class: 'panel' }, h('h2', null, `Last game · ${monthDay(lastPlayed.date)}`),
            h('div', { class: 'result-line' }, resultLetter(outcomeOf(lastPlayed, me)!, true),
              h('a', { class: 'headline s', href: boxHref(lastPlayed.id) }, fin(lastPlayed.away, ` ${lastPlayed.score!.away}`), ', ', fin(lastPlayed.home, ` ${lastPlayed.score!.home}`))),
            h('div', { class: 'sub' }, `Final${suffix(lastPlayed)}`))
          : null;
    const matchup = pick.date ? chosen : ahead;
    if (matchup && headPanel) {
      headPanel.classList.add('cal-match');
      const opponent = matchup.home === me ? matchup.away : matchup.home;
      const series = v.games.filter(g => g.score && (g.home === opponent || g.away === opponent) && !g.label && !matchup.label);
      const wins = series.filter(g => outcomeOf(g, me)?.letter === 'W').length;
      if (series.length) headPanel.append(h('div', { class: 'cal-series' },
        h('span', null, 'Season series'), h('b', null, `${me}　${wins} – ${series.length - wins}　${opponent}`)));
      headPanel.append(h('a', { class: 'btn', href: '#/lines' }, 'Lineup ›'));
    }
    const side = h('aside', { class: 'cal-side' },
      headPanel,
      dates,
      h('section', { class: 'panel' }, h('h2', null, name),
        h('div', { class: 'bigs' },
          big(stats.playoffs ? `${stats.w}-${stats.l}` : `${stats.w}-${stats.l}-${stats.otl}`, 'So far'),
          big(String(stats.left), 'Left'),
          big(String(stats.road), 'On the road'))));

    // Tomorrow to the last scheduled day: the phone's way to reach a day without a game.
    const tomorrow = addDays(today, 1);
    cal.replaceChildren(
      h('div', { class: 'cal-main' },
        open && tomorrow <= lastDay ? simToDate(app, tomorrow, lastDay, null, false, 'cal-pick') : null,
        h('div', { class: 'cal-legend' }, h('span', { class: 'lg-home' }, 'Home game'), h('span', null, '@ Road game'), h('span', null, 'B2B · Second night')),
        h('div', { class: 'dows', 'aria-hidden': 'true' }, ...weekdays.map((d) => h('span', null, d))),
        h('div', { class: 'cal-grid' }, ...cells),
        list),
      side);
    if (focus !== undefined) {
      // The grid is hidden at phone width and the list at desktop width: focus the one that shows.
      const both = [...cal.querySelectorAll<HTMLElement>(`.cell[data-date="${focus}"] button.n, .cal-list li[data-date="${focus}"] button.row`)];
      (both.find((el) => el.offsetParent !== null) ?? both[0])?.focus();
      // On tablets the grid is visible but its confirmation panel is below it.
      if (pick.date && window.matchMedia?.('(min-width:701px) and (max-width:900px)').matches) {
        const action = side.querySelector('.sim-to');
        if (action && action.getBoundingClientRect().bottom + parseFloat(getComputedStyle(action).scrollMarginBottom) > window.innerHeight) {
          action.scrollIntoView({ block: 'end' });
        }
      }
    }
  };
  // Escape clears the selection and puts focus back on its day.
  cal.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || pick.date === null || e.target instanceof HTMLInputElement) return;
    const was = pick.date;
    pick.date = null;
    draw(was);
  });
  draw();
  root.append(cal);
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

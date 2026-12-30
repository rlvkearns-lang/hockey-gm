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
  if (view === 'club') return clubSchedule(app, root, args[1] === 'injuries');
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
  return h('span', { class: 'res' }, resultLetter(o.letter === 'OTL' ? { letter: 'L', cls: 'rl-otl' } : o),
    ` ${mine}-${theirs}`, suffix(g) ? h('span', { class: 'decision' }, suffix(g)) : null);
}

/** A team's small logo and name in one unbreakable piece (what Home's Last game line does). */
const fin = (id: string, tail = ''): HTMLElement => h('span', { class: 'fin' }, logoMark(id), `${shortName(id)}${tail}`);
const oppText = (g: GameLine, me: string) => (g.home === me ? shortName(g.away) : `at ${shortName(g.home)}`);

/** A date input and a button that sims to its date. `follow`: the button reads "Sim to <the input's date>" (else "Sim to date"). */
function simToDate(app: App, first: string, last: string, initial: string | null, follow: boolean, cls: string): HTMLElement {
  const input = h('input', { type: 'date', min: first, max: last, 'aria-label': 'Date', value: initial });
  const button = h('button', { type: 'button', class: 'primary' }, follow && initial !== null ? `Sim to ${monthDay(initial)}` : 'Sim to date');
  const valid = () => /^\d{4}-\d\d-\d\d$/.test(input.value) && input.value >= first && input.value <= last;
  input.addEventListener('input', () => { if (follow && valid()) button.textContent = `Sim to ${monthDay(input.value)}`; });
  button.addEventListener('click', () => { if (valid()) void app.sim({ date: input.value }); });
  return h('div', { class: cls }, input, button);
}

const simButton = (app: App, date: string) => h('button', { type: 'button', class: 'primary', onclick: () => { void app.sim({ date }); } },
  'Sim to ', h('span', null, monthDay(date)));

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
  // The calendar runs on to the summer's last date.
  const first = months[0]!, last = v.keyDates.reduce((m, k) => (k.date !== null && monthOf(k.date) > m ? monthOf(k.date) : m), months[months.length - 1]!);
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
  const tomorrow = addDays(today, 1);
  // The phone's typed date is independent of the row selected below it.
  const dateField = open && tomorrow <= lastDay ? simToDate(app, tomorrow, lastDay, null, false, 'cal-pick') : null;
  const cal = h('div', { class: 'cal' });
  const monthBody = () => {
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
    const cells = monthCells(ym, weekdays[0]).map((date) => {
      const g = byDate.get(date);
      const inMonth = monthOf(date) === ym;
      const isToday = date === today;
      const day = Number(date.slice(8));
      const num = [
        !inMonth && !isToday ? h('span', { class: 'adjacent-month' }, monthName(monthOf(date)).name.slice(0, 3) + ' ') : null,
        String(day), isToday ? h('span', { class: 'tw' }, ' · today') : null,
      ];
      const played = g?.score !== undefined;
      const can = pickable(date);
      const visitor = g && g.home !== me;
      const body = g === undefined ? [] : [
        h('b', { class: 'opp', title: oppText(g, me) }, logoMark(visitor ? g.home : g.away),
          h('span', { class: 'opp-name' }, shortName(visitor ? g.home : g.away))),
        resultText(g, me), turnaround(date),
      ];
      const keys = keyOn.get(date) ?? [];
      const label = [dateLong(date), g && oppText(g, me), ...keys.map(k => k.label)].filter(Boolean).join(', ');
      const cover = can
        ? h('button', { type: 'button', class: 'n cover', 'data-pick': date, 'aria-pressed': 'false', 'aria-label': `${label}: select` }, ...num)
        : h('a', { class: 'n cover', href: `#/schedule/${date}`, 'aria-label': `${label}: scores` }, ...num);
      if (isToday) cover.setAttribute('aria-current', 'date');
      if (g) cover.title = oppText(g, me);
      return h('div', { class: `cell${isToday ? ' today' : ''}${inMonth ? '' : ' out'}${played ? ' past' : ''}${can ? ' pickable' : ''}${keys.length === 0 ? '' : ` ${keyClass(keys[0]!)}`}`, 'data-date': date },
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
      const cls = `${g.date === today ? 'today' : ''}${g.score !== undefined ? ' past' : ''}${can ? ' pickable' : ''}${keys.length === 0 ? '' : ` ${keyClass(keys[0]!)}`}`.trim();
      inner.push(...keys.map((k) => h('span', { class: `kd key-${k.kind}${k.done ? ' key-done' : ''}` }, k.label)));
      return h('li', { class: cls || null, 'data-date': g.date },
        can ? h('button', { type: 'button', class: 'row', 'data-pick': g.date, 'aria-pressed': 'false' }, ...inner)
          : h('a', { href: g.score !== undefined ? boxHref(g.id) : `#/schedule/${g.date}` }, ...inner));
    };
    // A key date with no game of ours has a row of its own, in date order with the games.
    const keyRow = (date: string, keys: KeyDate[]) => h('li', { class: `${date === today ? 'today ' : ''}${keyClass(keys[0]!)}`, 'data-date': date },
      h('div', { class: 'kd-day' }, h('span', { class: 'n' }, date === today ? `${dayHead(date)} · today` : dayHead(date)),
        ...keys.map((k) => h('span', { class: `kd key-${k.kind}${k.done ? ' key-done' : ''}` }, keySquare(k), k.label))));
    const items: { date: string; li: HTMLElement }[] = [
      ...v.games.filter((g) => monthOf(g.date) === ym).map((g) => ({ date: g.date, li: row(g) })),
      ...[...keyOn].filter(([date]) => monthOf(date) === ym && !byDate.has(date)).map(([date, keys]) => ({ date, li: keyRow(date, keys) }))];
    const list = h('ul', { class: 'cal-list' }, ...items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((x) => x.li));

    return h('div', { class: 'cal-main' },
      dateField,
      h('div', { class: 'cal-legend' }, h('span', { class: 'lg-home' }, 'Home game'), h('span', null, '@ Road game'), h('span', null, 'B2B · Second night')),
      h('div', { class: 'dows', 'aria-hidden': 'true' }, ...weekdays.map((d) => h('span', null, d))),
      h('div', { class: 'cal-grid' }, ...cells),
      list);
  };

  const ahead = v.games.find(g => g.score === undefined && g.date >= today);
  const matchPanel = (date: string | null) => {
    const chosen = date === null ? undefined : byDate.get(date);
    const headPanel = date !== null
      ? h('section', { class: 'panel' }, h('h2', null, dateShort(date)),
        chosen === undefined ? h('div', { class: 'headline s muted-head' }, logoMark(me), 'No game')
          : h('div', { class: 'headline s' }, fin(chosen.away), ' at ', fin(chosen.home)))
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
    const matchup = date ? chosen : ahead;
    if (matchup && headPanel) {
      const opponent = matchup.home === me ? matchup.away : matchup.home;
      const series = v.games.filter(g => g.score && (g.home === opponent || g.away === opponent) && !g.label && !matchup.label);
      const wins = series.filter(g => outcomeOf(g, me)?.letter === 'W').length;
      if (series.length) headPanel.append(h('div', { class: 'cal-series' },
        h('span', null, 'Season series'), h('b', null, `${me}　${wins} – ${series.length - wins}　${opponent}`)));
    }
    if (headPanel && (matchup || date)) {
      headPanel.classList.add('cal-match');
      // Keep the confirmation immediately above Lineup, including on days off.
      if (date) headPanel.append(h('div', { class: 'sim-to' }, simButton(app, date)));
      headPanel.append(h('a', { class: 'btn', href: '#/lines' }, 'Lineup ›'));
    }
    return headPanel;
  };

  const main = monthBody();
  let panel = matchPanel(null);
  const side = h('aside', { class: 'cal-side' },
    panel,
    dates,
    !v.games.some((g) => monthOf(g.date) === ym) ? null : h('section', { class: 'panel' }, h('h2', null, name),
      h('div', { class: 'bigs' },
        big(stats.playoffs ? `${stats.w}-${stats.l}` : `${stats.w}-${stats.l}-${stats.otl}`, 'So far'),
        big(String(stats.left), 'Left'),
        big(String(stats.road), 'On the road'))));

  cal.append(main, side);

  // Change just the picked day and matchup. Keep the date input, focus and
  // scroll position on the original grid or phone list throughout the visit.
  const buttons = [...main.querySelectorAll<HTMLButtonElement>('button[data-pick]')];
  let picked: HTMLButtonElement | null = null;
  const select = (button: HTMLButtonElement) => {
    const day = button.dataset.pick!;
    picked = picked?.dataset.pick === day ? null : button;
    const date = picked ? day : null;
    main.querySelector('.sim-to')?.remove();
    for (const target of buttons) {
      const active = target.dataset.pick === date;
      if (target.getAttribute('aria-pressed') === String(active)) continue;
      target.setAttribute('aria-pressed', String(active));
      target.parentElement!.classList.toggle('sel', active);
      if (active && date && target.classList.contains('row')) {
        target.after(h('div', { class: 'sim-to' }, simButton(app, date)));
      }
    }
    panel?.remove();
    panel = matchPanel(date);
    if (panel) side.prepend(panel);
    button.focus();
    // Reveal the grid's confirmation above the bottom bar. List rows have their own.
    if (date && button.classList.contains('cover') && window.matchMedia?.('(max-width:900px)').matches) {
      const action = side.querySelector('.sim-to');
      if (action && action.getBoundingClientRect().bottom + parseFloat(getComputedStyle(action).scrollMarginBottom) > window.innerHeight) {
        action.scrollIntoView({ block: 'end' });
      }
    }
  };
  for (const button of buttons) button.addEventListener('click', () => select(button));
  cal.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !picked || e.target instanceof HTMLInputElement) return;
    // The window may have changed width since selection.
    const current = picked.offsetParent !== null ? picked :
      buttons.find(b => b.dataset.pick === picked?.dataset.pick && b.offsetParent !== null) ?? picked;
    select(current);
  });
  root.append(cal);
}

async function clubSchedule(app: App, root: HTMLElement, openInjuries: boolean): Promise<void> {
  const v: ClubScheduleView = await app.client.get({ kind: 'clubSchedule' });
  const me = v.club;
  if (v.injuries?.length) {
    const games = new Map(v.games.map(g => [g.id, g]));
    const entries = v.injuries.flatMap(injury => {
      const game = games.get(injury.game);
      return game?.score ? [{ game, injury }] : [];
    }).sort((a, b) => b.game.date.localeCompare(a.game.date));
    if (entries.length) root.append(h('details', { class: 'unit-results', open: openInjuries },
      h('summary', null, 'Injuries · ', entries.length),
      h('ul', { class: 'list' }, ...entries.map(({ game, injury }) =>
        h('li', null,
          h('a', { href: boxHref(game.id), 'aria-label': `${dateLong(game.date)}, ${oppText(game, me)}, ${injury.name}` }, monthDay(game.date)),
          h('span', null, injury.name, ' · ', injury.missed, injury.missed === 1 ? ' game' : ' games', ' missed for ', me,
            injury.out && !injury.departed ? h('strong', null, ' · Still out') : null))))));
  }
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

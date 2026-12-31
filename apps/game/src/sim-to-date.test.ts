/** Task 18: the Calendar page selects a future day and sims to it. Booted in jsdom as boot.test.ts does. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';
import { monthDay } from './format';

const FILE = leagueJson as unknown as LeagueFile;
let stop: (() => void) | null = null;

async function until<T>(f: () => T | null | undefined | false, ms = 20_000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for the page');
    await new Promise((r) => setTimeout(r, 10));
  }
}
const $ = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const $$ = <E extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll<E>(sel)];
const throwing = () => { throw new Error('Worker is blocked'); };
const idle = () => until(() => !$('.topbar')!.classList.contains('busy'));

async function newGame(club = 'VAN'): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: throwing });
  await until(() => $('#start'));
  $<HTMLInputElement>(`input[name=club][value=${club}]`)!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.front'));
}
async function calendar(hash = '#/schedule'): Promise<void> {
  location.hash = hash;
  await until(() => $('.cal-grid'));
}
const pick = (date: string) => $<HTMLButtonElement>(`.cell[data-date="${date}"] button.n`)!;
/** The first future cell (after today) that has a game of the club. */
const futureGame = () => $$('.cell.pickable').find((c) => c.querySelector('.game'))!;

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; });

describe('Calendar: the month follows the date', () => {
  it('Week pressed on a month of its own page: when the date moves into the next month the calendar shows that month', async () => {
    await newGame();
    // To the last days of October, then look at October by its own address (as after a click on a month link).
    await client().sim({ date: '2026-10-29' });
    await calendar('#/schedule/2026-10');
    expect($('.month-name')!.textContent).toMatch(/^October/);
    const week = () => $$<HTMLButtonElement>('.topbar button').find((b) => b.textContent === 'Week')!;
    // An offer can stop a Week inside October, where nothing moves: it is pressed until the date is in November.
    for (let i = 0; i < 5 && (await client().get({ kind: 'summary' })).date < '2026-11'; i++) {
      expect($('.month-name')!.textContent).toMatch(/^October/);
      week().click();
      await idle();
    }
    await until(() => /^November/.test($('.month-name')?.textContent ?? ''));
    expect(location.hash).toBe('#/schedule');
    // Inside the month nothing moves: a Day in early November leaves the page where it is.
    location.hash = '#/schedule/2026-11';
    await until(() => location.hash === '#/schedule/2026-11' && $('.cal-grid'));
    await idle();
    $$<HTMLButtonElement>('.topbar button').find((b) => b.textContent === 'Day')!.click();
    await idle();
    expect(location.hash).toBe('#/schedule/2026-11');
  }, 60000);
});

describe('Calendar: sim to a date', () => {
  it('clicking a future day selects it in place: outlined cell, its date, its game, one button "Sim to <date>"', async () => {
    await newGame();
    await calendar();
    const cell = futureGame();
    const date = cell.dataset.date!;
    pick(date).click();
    await until(() => $('.cell.sel'));
    expect($('.cell.sel')!.dataset.date).toBe(date);
    expect($$('.cell.sel')).toHaveLength(1);
    expect(location.hash).toBe('#/schedule');
    const side = $('.cal-side')!;
    expect(side.textContent).toMatch(/ at /);
    const buttons = side.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toBe(`Sim to ${monthDay(date)}`);
    expect(buttons[0]!.classList.contains('primary')).toBe(true);
    // Focus stays on the cell's button after the redraw.
    expect(document.activeElement).toBe(pick(date));
  });

  it('a day with no game shows "No game" and the button', async () => {
    await newGame();
    await calendar();
    const empty = $$('.cell.pickable').find((c) => !c.querySelector('.game'));
    if (empty === undefined) return; // every day of the month has a game: nothing to check
    pick(empty.dataset.date!).click();
    await until(() => $('.cell.sel'));
    expect($('.cal-side')!.textContent).toContain('No game');
    expect($('.cal-side button')!.textContent).toBe(`Sim to ${monthDay(empty.dataset.date!)}`);
  });

  it('pressing the button sims to that date, leaves the top bar on it and shows the calendar with nothing selected', async () => {
    await newGame();
    await calendar();
    const date = futureGame().dataset.date!;
    pick(date).click();
    await until(() => $('.cell.sel'));
    $<HTMLButtonElement>('.cal-side button.primary')!.click();
    await until(() => /Played \d+ game/.test($('.status')!.textContent ?? ''));
    await idle();
    await until(() => $('.cal-grid') && !$('.cell.sel'));
    expect($('.bar-date')!.textContent).toContain(monthDay(date));
    expect((await client().get({ kind: 'summary' })).date).toBe(date);
    expect($('.cell.today')!.dataset.date).toBe(date);
    expect(location.hash).toBe('#/schedule');
  });

  it('a played cell is not selectable and still opens its box score; today keeps its link', async () => {
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => /Played/.test($('.status')!.textContent ?? ''));
    await idle();
    await calendar();
    const played = $$('.cell.past')[0]!;
    expect(played.classList.contains('pick')).toBe(false);
    expect(played.querySelector('button.n')).toBeNull();
    expect(played.querySelector<HTMLAnchorElement>('a.game')!.getAttribute('href')).toMatch(/^#\/game\//);
    expect($('.cell.today button.n')).toBeNull();
  });

  it('Escape clears the selection', async () => {
    await newGame();
    await calendar();
    const date = futureGame().dataset.date!;
    pick(date).click();
    await until(() => $('.cell.sel'));
    $('.cal')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await until(() => !$('.cell.sel'));
    expect($('.cal-side button.primary')).toBeNull();
    expect(document.activeElement).toBe(pick(date));
  });

  it('the phone list: tapping a future game row selects it and shows the button under the row; a date input + "Sim to date" sits above', async () => {
    await newGame();
    await calendar('#/schedule/2026-10');
    const input = $<HTMLInputElement>('.cal-pick input[type=date]')!;
    expect(input.min > '2026-01-01').toBe(true);
    expect(input.max >= input.min).toBe(true);
    expect($('.cal-pick button')!.textContent).toBe('Sim to date');
    const row = $$<HTMLButtonElement>('.cal-list li.pickable button.row')[0]!;
    const date = row.closest('li')!.dataset.date!;
    row.click();
    await until(() => $('.cal-list li.sel'));
    const li = $('.cal-list li.sel')!;
    expect(li.dataset.date).toBe(date);
    expect(li.querySelector('.sim-to button')!.textContent).toBe(`Sim to ${monthDay(date)}`);
    li.querySelector<HTMLButtonElement>('.sim-to button')!.click();
    await until(() => /Played \d+ game/.test($('.status')!.textContent ?? ''));
    expect((await client().get({ kind: 'summary' })).date).toBe(date);
  });

  it('can clear a selected row by touch without advancing or losing the typed date', async () => {
    await newGame();
    await calendar('#/schedule/2026-11');
    const before = (await client().get({ kind: 'summary' })).date;
    const field = () => $<HTMLInputElement>('.cal-pick input')!;
    field().value = '2026-11-28';
    const rows = () => $$<HTMLButtonElement>('.cal-list li.pickable button.row');
    rows()[0]!.click();
    rows()[1]!.click();
    expect(rows()[1]!.getAttribute('aria-pressed')).toBe('true');
    expect($$('.cal-list .sim-to')).toHaveLength(1);
    rows()[1]!.click();
    expect(rows()[1]!.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(rows()[1]);
    expect($('.cal-list .sim-to')).toBeNull();
    expect($('.cal-side .sim-to')).toBeNull();
    expect(field().value).toBe('2026-11-28');
    expect((await client().get({ kind: 'summary' })).date).toBe(before);
  });

  it('the date input sims to the typed date', async () => {
    await newGame();
    await calendar();
    const input = $<HTMLInputElement>('.cal-pick input[type=date]')!;
    input.value = input.min;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    $<HTMLButtonElement>('.cal-pick button')!.click();
    await until(() => $('.bar-date')!.textContent!.includes(monthDay(input.min)));
    expect((await client().get({ kind: 'summary' })).date).toBe(input.min);
  });

  it('By day: a day after today has an input and "Sim to <date>"; a past day has none', async () => {
    await newGame();
    const sum = await client().get({ kind: 'summary' });
    const later = (await client().get({ kind: 'day', date: undefined })).next!;
    location.hash = `#/schedule/${later}`;
    await until(() => $('.stepper'));
    expect($('.sim-day button')!.textContent).toBe(`Sim to ${monthDay(later)}`);
    expect($<HTMLInputElement>('.sim-day input[type=date]')!.value).toBe(later);
    $<HTMLButtonElement>('.sim-day button')!.click();
    await until(() => /Played/.test($('.status')!.textContent ?? ''));
    await idle();
    expect((await client().get({ kind: 'summary' })).date).toBe(later);
    expect(sum.date < later).toBe(true);
    location.hash = `#/schedule/${sum.date}`;
    await until(() => $('.stepper') && !$('.sim-day'));
    expect($('.sim-day')).toBeNull();
  });

  it('when the season is over no day is selectable and no button shows', async () => {
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="seasonEnd"]')!.click();
    await until(() => /Played/.test($('.status')!.textContent ?? ''));
    await idle();
    $<HTMLButtonElement>('.sim button[data-stop="end"]')!.click();
    await until(() => $('.tb-place')?.textContent === 'Off-season');
    await idle();
    await calendar();
    expect($$('.cell.pickable')).toHaveLength(0);
    expect($('.cal-pick')).toBeNull();
    expect($('.cal-list li.pickable')).toBeNull();
  });

  it('a date stop that only crosses a day with no games says nothing; "OFF-SEASON" only when the season is over', async () => {
    await newGame();
    await calendar('#/schedule/2026-11');
    const go = async (date: string) => {
      const input = $<HTMLInputElement>('.cal-pick input[type=date]')!;
      input.value = date;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      $<HTMLButtonElement>('.cal-pick button')!.click();
      await until(() => $('.bar-date')!.textContent!.includes(monthDay(date)));
      await idle();
    };
    await go('2026-11-20'); // a day with no games anywhere: it becomes today
    await calendar('#/schedule/2026-11');
    await go('2026-11-21'); // plays nothing
    expect((await client().get({ kind: 'summary' })).date).toBe('2026-11-21');
    expect($('.status')!.textContent).toBe('');
    $<HTMLButtonElement>('.sim button[data-stop="seasonEnd"]')!.click();
    await until(() => /Played/.test($('.status')!.textContent ?? ''));
    await idle();
    $<HTMLButtonElement>('.sim button[data-stop="end"]')!.click();
    await until(() => $('.tb-place')?.textContent === 'Off-season');
    await idle();
    expect($('.status')!.textContent).not.toMatch(/Nothing left/);
  });

  it('Escape inside the date input leaves the selection alone', async () => {
    await newGame();
    await calendar();
    const date = futureGame().dataset.date!;
    pick(date).click();
    await until(() => $('.cell.sel'));
    const input = $<HTMLInputElement>('.cal-pick input[type=date]')!;
    const cell = $('.cell.sel')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect($('.cell.sel')).toBe(cell);
    expect($('.cell.sel')!.dataset.date).toBe(date);
  });
});

describe('Home: the next seven days', () => {
  it('a future day is selected in place (no change of page) and "Sim to <date>" plays up to it', async () => {
    await newGame();
    const days = $$<HTMLButtonElement>('.week button.wd');
    expect(days).toHaveLength(5);
    expect($('.week .wd.today')!.tagName).toBe('DIV');
    expect($$('.week a')).toHaveLength(0);
    const day = days[2]!, date = day.dataset.date!;
    day.click();
    expect(location.hash).toBe('#/home');
    expect(day.getAttribute('aria-pressed')).toBe('true');
    expect($$('.week button[aria-pressed="true"]')).toHaveLength(1);
    expect($<HTMLButtonElement>('.week-act button')!.textContent).toBe(`Sim to ${monthDay(date)}`);
    // Another day moves the selection; the same day again clears it.
    days[4]!.click();
    expect($$('.week button[aria-pressed="true"]')).toHaveLength(1);
    expect($('.week-act button')!.textContent).toBe(`Sim to ${monthDay(days[4]!.dataset.date!)}`);
    days[4]!.click();
    expect($('.week-act button')).toBeNull();
    day.click();
    $<HTMLButtonElement>('.week-act button')!.click();
    await idle();
    expect((await client().get({ kind: 'summary' })).date).toBe(date);
    await until(() => !document.contains(day));
    expect(location.hash).toBe('#/home');
    expect($('.front')).not.toBeNull();
    expect($$('.week button[aria-pressed="true"]')).toHaveLength(0);
  });
});

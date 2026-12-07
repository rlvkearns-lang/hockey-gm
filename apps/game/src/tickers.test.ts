/** Task 9: the calendar ticker and the social ticker in the top bar. Booted in jsdom as rail.test.ts does (no layout: the structure is tested). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';

const FILE = leagueJson as unknown as LeagueFile;
const KEY = 'hockey-gm.tickers';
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

async function start(): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: throwing });
}
async function newGame(club = 'VAN'): Promise<void> {
  await until(() => $('#start'));
  $<HTMLInputElement>(`input[name=club][value=${club}]`)!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
}
const idle = () => until(() => !$('.topbar')!.classList.contains('busy'));
async function playGame(): Promise<void> {
  $<HTMLButtonElement>('.sim button[data-stop="nextUserGame"]')!.click();
  await until(() => /Played \d+ game/.test($('.status')!.textContent ?? ''));
  await idle();
}
async function playWeek(): Promise<void> {
  $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
  await until(() => /Played \d+ game/.test($('.status')!.textContent ?? ''));
  await idle();
}
const forget = () => { try { localStorage.removeItem(KEY); } catch { /* none */ } };

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  forget();
});
afterEach(() => { stop?.(); stop = null; forget(); });

const calendar = () => $('.tkr-cal');
const band = () => $('.tkr-social');
const chip = (name: string) => $$<HTMLButtonElement>('.tkr-chip').find((b) => b.textContent === name);
const hide = (what: string) => $<HTMLButtonElement>(`button[aria-label="Hide ${what} ticker"]`)!;
const days = () => $$('.tkr-day');
const posts = () => $$('.tkr-social:not([hidden]) .tkr-post');

describe('the calendar ticker', () => {
  it('shows nothing before a game exists, and no chip', async () => {
    await start();
    await until(() => $('#start'));
    expect(days()).toHaveLength(0);
    expect($$('.tkr-chip')).toHaveLength(0);
    expect(calendar()!.hidden).toBe(true);
    expect(band()?.hidden ?? true).toBe(true);
  });

  it('shows seven days after a new game with today marked, each game linking to its day on the Calendar', async () => {
    await start();
    await newGame();
    await until(() => days().length === 7);
    expect(days()[0]!.classList.contains('tkr-today')).toBe(true);
    expect(days()[0]!.textContent).toMatch(/^TODAY/);
    expect($$('.tkr-today')).toHaveLength(1);
    const v = await client().get({ kind: 'tickers' });
    expect(v.days).toHaveLength(7);
    expect(v.days[0]!.today).toBe(true);
    expect(days()[1]!.textContent).toMatch(/^[A-Z]{3} \d+/);
    const withGame = v.days.filter((d) => d.game !== null);
    expect(withGame.length).toBeGreaterThan(0);
    const links = $$<HTMLAnchorElement>('a.tkr-day');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(withGame.map((d) => `#/schedule/${d.date}`));
    // A day with no game is a dim dash, not a link.
    for (const d of v.days.filter((x) => x.game === null)) expect(days()[v.days.indexOf(d)]!.textContent).toContain('—');
    expect(document.body.textContent).not.toMatch(/\bclubs?\b/i);
  });

  it('home games are bold and say "vs", away games "at", with the opponent\'s abbreviation', async () => {
    await start();
    await newGame();
    await until(() => days().length === 7);
    const v = await client().get({ kind: 'tickers' });
    v.days.forEach((d, i) => {
      if (d.game === null) return;
      const el = days()[i]!;
      expect(el.textContent).toContain(`${d.game.home ? 'vs' : 'at'} ${d.game.opp}`);
      expect(el.querySelector('b') !== null).toBe(d.game.home);
    });
  });

  it('after a game the day shows the result', async () => {
    await start();
    await newGame();
    await playGame();
    await until(() => $$('.tkr-res').length > 0);
    const v = await client().get({ kind: 'tickers' });
    const played = v.days.find((d) => d.game?.played)!;
    expect(played.game!.result).toMatch(/^(W|L) \d+-\d+/);
    expect($$('.tkr-res')[0]!.textContent).toMatch(/^(W|L) \d+-\d+/);
  });

  it('pressing the dash leaves a CALENDAR + chip, and the chip brings it back', async () => {
    await start();
    await newGame();
    await until(() => days().length === 7);
    expect(hide('calendar').getAttribute('aria-expanded')).toBe('true');
    hide('calendar').click();
    await until(() => chip('CALENDAR +'));
    expect(days()).toHaveLength(0);
    expect(chip('CALENDAR +')!.getAttribute('aria-label')).toBe('Show calendar ticker');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['calendar']);
    chip('CALENDAR +')!.click();
    await until(() => days().length === 7);
    expect(chip('CALENDAR +')).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([]);
  });

  it('remembers a hidden ticker on the next page load', async () => {
    localStorage.setItem(KEY, JSON.stringify(['calendar']));
    await start();
    await newGame();
    await until(() => chip('CALENDAR +'));
    expect(days()).toHaveLength(0);
  });

  it('with localStorage throwing both tickers still draw and can be hidden for the visit', async () => {
    const proto = Object.getPrototypeOf(localStorage) as Storage;
    const orig = { get: proto.getItem, set: proto.setItem };
    proto.getItem = () => { throw new Error('blocked'); };
    proto.setItem = () => { throw new Error('blocked'); };
    try {
      await start();
      await newGame();
      await playGame();
      await until(() => days().length === 7);
      await until(() => posts().length === 1);
      hide('calendar').click();
      await until(() => chip('CALENDAR +'));
      chip('CALENDAR +')!.click();
      await until(() => days().length === 7);
    } finally { proto.getItem = orig.get; proto.setItem = orig.set; }
  });

  it('in the off-season it reads OFF-SEASON and shows no days', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="seasonEnd"]')!.click();
    await until(() => /Played/.test($('.status')!.textContent ?? ''));
    await idle();
    $<HTMLButtonElement>('.sim button[data-stop="end"]')!.click();
    await until(() => $('.page-offseason'), 60_000);
    await idle();
    await until(() => /OFF-SEASON/.test(calendar()?.textContent ?? ''));
    expect(days()).toHaveLength(0);
    expect(calendar()!.textContent).not.toMatch(/TODAY/);
  }, 90_000);
});

describe('the social ticker', () => {
  it('shows nothing and takes no height before a game is played', async () => {
    await start();
    await newGame();
    await until(() => days().length === 7);
    expect(band()!.hidden).toBe(true);
    expect(posts()).toHaveLength(0);
    expect(chip('SOCIAL +')).toBeUndefined();
  });

  it('shows one post at a time with the handle first, and steps with the buttons', async () => {
    await start();
    await newGame();
    await playWeek();
    await until(() => posts().length === 1);
    const v = await client().get({ kind: 'tickers' });
    expect(v.posts.length).toBeGreaterThan(2);
    expect(v.posts.length).toBeLessThanOrEqual(20);
    const shown = () => `${$('.tkr-handle')!.textContent} ${$('.tkr-text')!.textContent}`;
    const at = (i: number) => `${v.posts[i]!.handle} ${v.posts[i]!.text}`;
    expect($('.tkr-handle')!.textContent).toMatch(/^@/);
    expect(shown()).toBe(at(0));
    const next = $<HTMLButtonElement>('button[aria-label="Next post"]')!;
    const prev = $<HTMLButtonElement>('button[aria-label="Previous post"]')!;
    expect(next.textContent).toBe('›');
    expect(prev.textContent).toBe('‹');
    next.click();
    expect(shown()).toBe(at(1));
    next.click();
    expect(shown()).toBe(at(2));
    prev.click();
    expect(shown()).toBe(at(1));
    prev.click();
    prev.click();
    expect(shown()).toBe(at(v.posts.length - 1));
  });

  it('pressing the dash leaves a SOCIAL + chip, and the chip brings the band back', async () => {
    await start();
    await newGame();
    await playGame();
    await until(() => posts().length === 1);
    hide('social').click();
    await until(() => chip('SOCIAL +'));
    expect(band()!.hidden).toBe(true);
    expect(chip('SOCIAL +')!.getAttribute('aria-label')).toBe('Show social ticker');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['social']);
    chip('SOCIAL +')!.click();
    await until(() => posts().length === 1);
    expect(chip('SOCIAL +')).toBeUndefined();
  });

  it('hiding one leaves the other', async () => {
    await start();
    await newGame();
    await playGame();
    await until(() => posts().length === 1);
    hide('social').click();
    await until(() => chip('SOCIAL +'));
    expect(days()).toHaveLength(7);
    hide('calendar').click();
    await until(() => chip('CALENDAR +'));
    expect(JSON.parse(localStorage.getItem(KEY)!).sort()).toEqual(['calendar', 'social']);
  });

  it('the timer is cleared when the page stops', async () => {
    await start();
    await newGame();
    await playGame();
    await until(() => posts().length === 1);
    stop!();
    stop = null;
    // Nothing throws or draws after the page is gone (the interval would find no band).
    await new Promise((r) => setTimeout(r, 50));
  });
});

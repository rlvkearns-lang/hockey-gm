/** Task 9: the calendar ticker and the social ticker in the top bar. Booted in jsdom as rail.test.ts does (no layout: the structure is tested). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';
import type { Summary, TickersView } from './protocol';
import { tickers } from './ui/tickers';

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
    await until(() => $('.page-lottery, .page-draft'), 60_000);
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

  it('shows one post at a time with the handle first, and steps with the dots', async () => {
    await start();
    await newGame();
    await playWeek();
    await until(() => posts().length === 1);
    const v = await client().get({ kind: 'tickers' });
    expect(v.posts.length).toBeGreaterThan(2);
    expect(v.posts.length).toBeLessThanOrEqual(20);
    const shown = () => `${$('.tkr-handle')!.textContent} ${$('.tkr-text')!.textContent}`;
    const at = (i: number) => `${v.posts[i]!.handle} ${v.posts[i]!.text}`;
    const dots = () => $$<HTMLButtonElement>('.tkr-dots button');
    expect($('.tkr-handle')!.textContent).toMatch(/^@/);
    expect(shown()).toBe(at(0));
    expect(dots()).toHaveLength(Math.min(8, v.posts.length));
    dots()[1]!.click();
    expect(shown()).toBe(at(1));
    dots()[2]!.click();
    expect(shown()).toBe(at(2));
    dots()[0]!.click();
    expect(shown()).toBe(at(0));
    expect(dots().filter((d) => d.getAttribute('aria-current') === 'true')).toHaveLength(1);
    expect(dots()[0]!.getAttribute('aria-current')).toBe('true');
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

describe('the social band as a component (fake timers)', () => {
  const sum = (over: Partial<Summary> = {}) => ({ season: '2026-27', seed: 1, userClub: 'VAN', record: { gp: 1, w: 1, l: 0, otl: 0, pts: 2 }, date: '2026-10-10', phase: 'regular', nextSeason: null, summer: null, round: null, rounds: null, userAlive: true, champion: null, stops: [], divisionRank: 1, conferenceRank: 1, ...over }) as Summary;
  const posts = ['one', 'two', 'three'].map((text, i) => ({ id: `p${i}`, handle: '@BlueLineBanter', text, date: '2026-10-10', mine: true }));
  const view = (): TickersView => ({ days: [], posts });
  let tk: ReturnType<typeof tickers>;
  const shown = () => tk.band.querySelector('.tkr-text')!.textContent;
  const dot = (i: number) => tk.band.querySelectorAll<HTMLButtonElement>('.tkr-dots button')[i]!;
  const click = (el: Element, detail: number) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
  beforeEach(() => {
    vi.useFakeTimers();
    try { localStorage.removeItem(KEY); } catch { /* none */ }
    document.body.replaceChildren();
    tk = tickers();
    document.body.append(tk.cal, tk.chips, tk.band);
    tk.setSummary(sum());
    tk.setView(view());
  });
  afterEach(() => { tk.stop(); vi.useRealTimers(); delete (window as unknown as { matchMedia?: unknown }).matchMedia; });

  it('steps to the next post after eight seconds, and round again', () => {
    expect(shown()).toBe('one');
    vi.advanceTimersByTime(7999);
    expect(shown()).toBe('one');
    vi.advanceTimersByTime(1);
    expect(shown()).toBe('two');
    vi.advanceTimersByTime(16000);
    expect(shown()).toBe('one');
  });

  it('does not step while the pointer is over it, and goes on when it leaves', () => {
    tk.band.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(20000);
    expect(shown()).toBe('one');
    tk.band.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('two');
  });

  it('does not step while a key has focus on it; a mouse press on a button does not hold it', () => {
    const next = dot(1);
    next.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
    next.focus();
    vi.advanceTimersByTime(20000);
    expect(shown()).toBe('one');
    next.blur();
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('two');
    next.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    next.focus();
    click(dot(2), 1);
    expect(shown()).toBe('three');
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('one');
  });

  it('bringing the band back with a mouse click on its chip does not freeze it; with the key it holds', () => {
    click(tk.band.querySelector('button[aria-label="Hide social ticker"]')!, 1);
    expect(tk.band.hidden).toBe(true);
    click(tk.chips.querySelector('button[data-show="social"]')!, 1);
    expect(tk.band.hidden).toBe(false);
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('two');
    click(tk.band.querySelector('button[aria-label="Hide social ticker"]')!, 0);
    click(tk.chips.querySelector('button[data-show="social"]')!, 0);
    vi.advanceTimersByTime(20000);
    expect(shown()).toBe('two');
  });

  it('tabbing into the band from outside holds it, even after the mouse was used on it earlier', () => {
    const next = dot(1);
    tk.band.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
    next.focus();
    vi.advanceTimersByTime(20000);
    expect(shown()).toBe('one');
  });

  it('a hover does not stick after the band is hidden under the pointer', () => {
    tk.band.dispatchEvent(new MouseEvent('mouseenter'));
    click(tk.band.querySelector('button[aria-label="Hide social ticker"]')!, 1);
    expect(tk.band.hidden).toBe(true);
    click(tk.chips.querySelector('button[data-show="social"]')!, 1);
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('two');
  });

  it('a hover does not stick after a touch tap (the emulated mouseenter)', () => {
    tk.band.dispatchEvent(new Event('touchstart', { bubbles: true }));
    tk.band.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('two');
  });

  it('has one dot a post, at most eight, one of them current, and no arrow buttons', () => {
    const dots = [...tk.band.querySelectorAll('.tkr-dots button')];
    expect(dots).toHaveLength(3);
    expect(dots.filter((d) => d.getAttribute('aria-current') === 'true')).toHaveLength(1);
    expect(dots.map((d) => d.getAttribute('aria-label'))).toEqual(['Post 1 of 3', 'Post 2 of 3', 'Post 3 of 3']);
    const grp = tk.band.querySelector('.tkr-dots')!;
    expect(grp.getAttribute('role')).toBe('group');
    expect(grp.getAttribute('aria-label')).toBe('Social posts');
    expect(tk.band.querySelector('[aria-label="Previous post"], [aria-label="Next post"]')).toBeNull();
    expect(tk.band.textContent).not.toMatch(/[\u2039\u203A]/);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, handle: '@BlueLineBanter', text: `m${i}`, date: '2026-10-10', mine: true }));
    tk.setView({ days: [], posts: many });
    expect(tk.band.querySelectorAll('.tkr-dots button')).toHaveLength(8);
    expect(tk.band.querySelector('.tkr-dots button:last-child')!.getAttribute('aria-label')).toBe('Post 8 of 8');
  });

  it('clicking the third dot shows the third post and moves the current mark; after eight seconds the next dot is current', () => {
    click(dot(2), 1);
    expect(shown()).toBe('three');
    expect(dot(2).getAttribute('aria-current')).toBe('true');
    expect(dot(0).hasAttribute('aria-current')).toBe(false);
    vi.advanceTimersByTime(8000);
    expect(shown()).toBe('one');
    expect(dot(0).getAttribute('aria-current')).toBe('true');
    vi.advanceTimersByTime(8000);
    expect(dot(1).getAttribute('aria-current')).toBe('true');
  });

  it('the arrow keys on a dot go to the previous and next post and keep the focus on the current dot', () => {
    dot(0).focus();
    dot(0).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
    expect(shown()).toBe('two');
    expect(document.activeElement).toBe(dot(1));
    dot(1).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowLeft' }));
    dot(0).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowLeft' }));
    expect(shown()).toBe('three');
  });

  it('a change slides: the old post goes out to the left over 350 ms and the new one comes in; going back slides the other way', () => {
    const stage = tk.band.querySelector('.tkr-stage')!;
    click(dot(1), 1);
    expect(stage.classList.contains('tkr-sliding')).toBe(true);
    expect(stage.querySelectorAll('.tkr-post')).toHaveLength(2);
    expect(stage.querySelector('.tkr-post.tkr-in-r')!.textContent).toContain('two');
    expect(stage.querySelector('.tkr-post.tkr-out-l')!.textContent).toContain('one');
    vi.advanceTimersByTime(349);
    expect(stage.classList.contains('tkr-sliding')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(stage.classList.contains('tkr-sliding')).toBe(false);
    expect(stage.querySelectorAll('.tkr-post')).toHaveLength(1);
    expect(shown()).toBe('two');
    click(dot(0), 1);
    expect(stage.querySelector('.tkr-post.tkr-in-l')).not.toBeNull();
    expect(stage.querySelector('.tkr-post.tkr-out-r')).not.toBeNull();
  });

  it('with reduced motion nothing slides, the change is at once, and it still does not step by itself', () => {
    (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: /reduce/.test(q), media: q });
    click(dot(1), 1);
    expect(shown()).toBe('two');
    expect(tk.band.querySelector('.tkr-sliding')).toBeNull();
    expect(tk.band.querySelectorAll('.tkr-post')).toHaveLength(1);
    expect(tk.band.querySelector('[class*="tkr-in-"], [class*="tkr-out-"]')).toBeNull();
    vi.advanceTimersByTime(40000);
    expect(shown()).toBe('two');
  });

  it('the stage is sized from the incoming post once it is laid out in the page (not from a detached one)', () => {
    const orig = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return !this.isConnected ? 0 : this.querySelector('.tkr-text')!.textContent === 'two' ? 70 : 30; } });
    try {
      click(dot(1), 1);
      expect((tk.band.querySelector('.tkr-stage') as HTMLElement).style.height).toBe('70px');
    } finally { if (orig) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', orig); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight; }
  });

  it('a click on a dot restarts the eight-second wait', () => {
    vi.advanceTimersByTime(7000);
    click(dot(2), 1);
    expect(shown()).toBe('three');
    vi.advanceTimersByTime(2000);
    expect(shown()).toBe('three');
    vi.advanceTimersByTime(6000);
    expect(shown()).toBe('one');
  });

  it('keyboard focus stays on the pressed dot when the dots are redrawn', () => {
    dot(1).focus();
    const more = Array.from({ length: 5 }, (_, i) => ({ id: `q${i}`, handle: '@BlueLineBanter', text: `q${i}`, date: '2026-10-10', mine: true }));
    tk.setView({ days: [], posts: [...posts, ...more] });
    expect(document.activeElement).toBe(dot(1));
  });

  it('stop() mid-slide leaves no timer', () => {
    click(dot(1), 1);
    expect(tk.band.querySelector('.tkr-sliding')).not.toBeNull();
    tk.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not step by itself with reduced motion', () => {
    (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: /reduce/.test(q), media: q });
    vi.advanceTimersByTime(40000);
    expect(shown()).toBe('one');
  });

  it('stop() leaves no timer', () => {
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    tk.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a different game clears the old view at once', () => {
    expect(tk.band.hidden).toBe(false);
    tk.setSummary(sum({ seed: 2, userClub: 'TOR' }));
    expect(tk.band.hidden).toBe(true);
    expect(tk.cal.hidden).toBe(true);
    expect(tk.band.querySelector('.tkr-text')!.textContent).toBe('');
  });

  it('in the playoffs with no game of the team\'s in the week it shows the round, not dashes', () => {
    tk.setSummary(sum({ phase: 'playoffs', round: 2, rounds: 4 }));
    const dash = Array.from({ length: 7 }, (_, i) => ({ date: `2027-04-${10 + i}`, label: `D ${i}`, today: i === 0, game: null }));
    tk.setView({ days: dash, posts });
    expect(tk.cal.textContent).not.toContain('\u2014');
    tk.setView({ days: [], posts });
    expect(tk.cal.textContent).toContain('ROUND 2');
  });
});

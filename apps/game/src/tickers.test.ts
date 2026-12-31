/** The posts on Home. Booted in jsdom as rail.test.ts does (no layout: the structure is tested). */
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
  await until(() => $('.front'));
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

const band = () => $('.tkr-social');
const posts = () => $$('.tkr-social:not([hidden]) .tkr-post');

describe('the social ticker', () => {
  it('shows nothing and takes no height before a game is played', async () => {
    await start();
    await newGame();
    expect(band()!.hidden).toBe(true);
    expect(posts()).toHaveLength(0);
  });

  it('shows one post at a time with the handle first, and steps with the dots', async () => {
    await start();
    await newGame();
    // A full week: an offer can stop the first press after a day or two.
    const date = async () => (await client().get({ kind: 'summary' })).date;
    const end = new Date(Date.parse(await date()) + 7 * 864e5).toISOString().slice(0, 10);
    do await playWeek(); while (await date() < end);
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
    document.body.append(tk.band);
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

  it('tabbing into the band from outside holds it, even after the mouse was used on it earlier', () => {
    const next = dot(1);
    tk.band.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
    next.focus();
    vi.advanceTimersByTime(20000);
    expect(shown()).toBe('one');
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
    expect(tk.band.querySelector('.tkr-text')!.textContent).toBe('');
  });

});

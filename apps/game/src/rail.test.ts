/** Task 8: the side rail, the bottom bar and the Menu page. Booted in jsdom as boot.test.ts does (no layout: the structure is tested). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { boot } from './boot';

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

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; });

const rail = () => $('nav[aria-label="Pages"]')!;
const railLinks = () => [...rail().querySelectorAll<HTMLElement>('.rail-top, .rail-sub')];
const ALL: [string, string][] = [['Home', '#/home'], ['Inbox', '#/inbox'], ['Calendar', '#/schedule'],
  ['Lineup', '#/lines'], ['Roster', '#/roster'], ['Contracts', '#/contracts'], ['People', '#/people'], ['Prospects', '#/prospects'], ['Staff', '#/staff'], ['Tactics', '#/tactics'],
  ['Trades', '#/trades'], ['Free agents', '#/free-agents'], ['Draft', '#/draft'],
  ['Standings', '#/standings'], ['Stats', '#/stats'], ['Playoffs', '#/playoffs'], ['History', '#/history'], ['Saves', '#/saves'], ['Settings', '#/settings']];
const GROUPS = ['TEAM', 'MOVES', 'LEAGUE', 'MORE'];
const word = (a: Element) => a.querySelector('.nav-label')!.textContent;

describe('the side rail and the bottom bar', () => {
  it('the rail has the nineteen entries in order with their addresses, and nothing for a page that does not exist', async () => {
    await start();
    await newGame();
    expect(railLinks().map((a) => [word(a), a.getAttribute('href')])).toEqual(ALL);
    expect($$('.rail-head').map((b) => b.textContent)).toEqual(GROUPS);
    expect(rail().textContent).not.toMatch(/Waivers|Injuries|Development|Socials|Menu/);
    expect($('.rail')!.contains(rail())).toBe(true);
    expect($('.tb-crest')!.title).toContain('Canucks');
    expect(document.body.textContent).not.toMatch(/\bclubs?\b/i);
  });

  it('the rail adds no class that another page already uses: a result letter carries none of the menu\'s classes', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="nextUserGame"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game/.test($('.status')!.textContent ?? ''));
    location.hash = '#/home';
    const letter = await until(() => $('.page-home .rl'));
    const mine = /^(rail|bbar|menu)(-|$)/;
    expect([...letter.classList].filter((c) => mine.test(c))).toEqual([]);
    // Every class the menu draws is prefixed, so none can collide with a page's own.
    const used = new Set([...document.querySelectorAll('.rail, .rail *, .bbar, .bbar *, .page-menu *')].flatMap((e) => [...e.classList]));
    const allowed = /^(rail|bbar|menu|nav|page|unread)(-|$)|^(wordmark|icon|sr-only)$/;
    expect([...used].filter((c) => !allowed.test(c))).toEqual([]);
    expect(document.querySelectorAll('.page-home .rl.rail-top, .page-home .rl.rail-sub')).toHaveLength(0);
  });

  it('on Standings its link is current; no other link is current', async () => {
    await start();
    await newGame();
    location.hash = '#/standings';
    await until(() => $('.page-standings'));
    expect(rail().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(rail().querySelector('a[href="#/standings"]')!.getAttribute('aria-current')).toBe('page');
  });

  it('the bottom bar is Home, Inbox, Lineup, Trades, Menu; Menu is current on the Menu page and on a page the others do not hold', async () => {
    await start();
    await newGame();
    const bar = () => $('nav[aria-label="Main"]')!;
    expect([...bar().querySelectorAll('a')].map((a) => [a.querySelector('span')!.textContent, a.getAttribute('href')])).toEqual([['Home', '#/home'], ['Inbox', '#/inbox'], ['Lineup', '#/lines'], ['Trades', '#/trades'], ['Menu', '#/menu']]);
    const cur = () => [...bar().querySelectorAll('[aria-current="page"]')].map((a) => a.querySelector('span')!.textContent);
    expect(cur()).toEqual(['Home']);
    location.hash = '#/lines';
    await until(() => $('.lines .chip'));
    expect(cur()).toEqual(['Lineup']);
    location.hash = '#/stats';
    await until(() => $('.page-stats'));
    expect(cur()).toEqual(['Menu']);
    location.hash = '#/menu';
    await until(() => $('.page-menu .menu-row'));
    expect(cur()).toEqual(['Menu']);
  });

  it('#/menu lists the whole menu, grouped, as rows, and a row opens its page', async () => {
    await start();
    await newGame();
    location.hash = '#/menu';
    await until(() => $('.page-menu .menu-row'));
    expect($$('.page-menu h2').map((x) => x.textContent)).toEqual(GROUPS);
    expect($$('.page-menu .menu-row').map((a) => [word(a), a.getAttribute('href')])).toEqual(ALL);
    $<HTMLAnchorElement>('.page-menu a[href="#/standings"]')!.click();
    await until(() => $('.page-standings'));
    expect(location.hash).toBe('#/standings');
  });

  it('before a game only Saves and Settings are links (rail, Menu page, bottom bar); the rest are aria-disabled; Saves opens', async () => {
    await start();
    await until(() => $('#start'));
    expect($('.wordmark')!.textContent).toBe('Hockey GM');
    expect($('.tb-meta')!.textContent).toBe('No game yet');
    expect(railLinks().filter((e) => e.tagName === 'A').map((e) => e.textContent)).toEqual(['Saves', 'Settings']);
    expect(railLinks().filter((e) => e.getAttribute('aria-disabled') === 'true')).toHaveLength(17);
    location.hash = '#/menu';
    await until(() => $('.page-menu .menu-row'));
    expect($$('.page-menu a').map((e) => e.textContent)).toEqual(['Saves', 'Settings']);
    expect($$('.page-menu [aria-disabled="true"]')).toHaveLength(17);
    expect($$('nav[aria-label="Main"] a').map((e) => e.textContent)).toEqual(['Menu']);
    $<HTMLAnchorElement>('.page-menu a[href="#/saves"]')!.click();
    await until(() => $('.ways'));
  });

  it('the sim buttons keep their data-stop in the top bar, and the rail holds none', async () => {
    await start();
    await newGame();
    expect($$('.topbar .sim button').map((b) => b.dataset.stop)).toEqual(expect.arrayContaining(['nextUserGame', 'day', 'week']));
    expect($('.rail .sim')).toBeNull();
    $<HTMLButtonElement>('.sim button[data-stop="day"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game/.test($('.status')!.textContent ?? ''));
  });
});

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
  await until(() => $('.home-grid'));
}
const forget = () => { try { localStorage.removeItem('hockey-gm.rail'); } catch { /* none */ } };

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  forget();
});
afterEach(() => { stop?.(); stop = null; forget(); });

const rail = () => $('nav[aria-label="Pages"]')!;
const railLinks = () => [...rail().querySelectorAll<HTMLElement>('.rail-top, .rail-sub')];
const head = (g: string) => rail().querySelector<HTMLButtonElement>(`button[data-group="${g}"]`)!;
const ALL: [string, string][] = [['Home', '#/home'], ['Calendar', '#/schedule'], ['Lineup', '#/lines'], ['Trades', '#/trades'], ['Roster', '#/roster'], ['Contracts', '#/contracts'], ['Prospects', '#/prospects'], ['Staff', '#/staff'], ['Talk', '#/talk'], ['Tactics', '#/tactics'],
  ['Standings', '#/standings'], ['Stats', '#/stats'], ['Records', '#/records'], ['Draft', '#/draft'], ['Free agents', '#/free-agents'], ['Playoffs', '#/playoffs'], ['Saves', '#/saves']];

describe('the side rail and the bottom bar', () => {
  it('the rail has the seventeen entries in order with their addresses, and nothing for a page that does not exist', async () => {
    await start();
    await newGame();
    expect(railLinks().map((a) => [a.textContent, a.getAttribute('href')])).toEqual(ALL);
    expect($$('.rail-head').map((b) => b.firstChild!.textContent)).toEqual(['TEAM', 'LEAGUE', 'MORE']);
    expect(rail().textContent).not.toMatch(/Waivers|Injuries|Development|Socials|Inbox|Menu/);
    expect($('.rail')!.contains(rail())).toBe(true);
    expect($('.rail .brand')!.textContent).toContain('Canucks');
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
    const allowed = /^(rail|bbar|menu|brand|id|stack|bar-date|bar-deadline|nav|page|rail-nav)(-|$)|^(brand-name|brand-rec|brand-season|logo|logo-m)$/;
    expect([...used].filter((c) => !allowed.test(c))).toEqual([]);
    expect(document.querySelectorAll('.page-home .rl.rail-top, .page-home .rl.rail-sub')).toHaveLength(0);
  });

  it('on Standings its link is current and the LEAGUE heading is open; no other link is current', async () => {
    await start();
    await newGame();
    location.hash = '#/standings';
    await until(() => $('.page-standings'));
    expect(rail().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(rail().querySelector('a[href="#/standings"]')!.getAttribute('aria-current')).toBe('page');
    expect(head('LEAGUE').getAttribute('aria-expanded')).toBe('true');
  });

  it('pressing a heading folds its links and remembers it; pressing again opens them; the group of the current page never folds', async () => {
    await start();
    await newGame();
    const shown = () => ['#/roster', '#/tactics'].map((h) => !rail().querySelector<HTMLElement>(`a[href="${h}"]`)!.closest<HTMLElement>('.rail-group')!.hidden);
    expect(shown()).toEqual([true, true]);
    head('TEAM').click();
    expect(head('TEAM').getAttribute('aria-expanded')).toBe('false');
    expect(shown()).toEqual([false, false]);
    expect(JSON.parse(localStorage.getItem('hockey-gm.rail')!)).toEqual(['TEAM']);
    expect(document.activeElement).toBe(head('TEAM'));
    head('TEAM').click();
    expect(head('TEAM').getAttribute('aria-expanded')).toBe('true');
    expect(shown()).toEqual([true, true]);
    expect(localStorage.getItem('hockey-gm.rail')).toBe('[]');
    head('TEAM').click();
    location.hash = '#/tactics';
    await until(() => $('.tactic input'));
    expect(head('TEAM').getAttribute('aria-expanded')).toBe('true');
    expect(shown()).toEqual([true, true]);
    // Pressing the heading of the group that holds this page does nothing and records nothing.
    head('TEAM').click();
    expect(head('TEAM').getAttribute('aria-expanded')).toBe('true');
    expect(JSON.parse(localStorage.getItem('hockey-gm.rail')!)).toEqual(['TEAM']);
  });

  it('a folded group is still folded when the page starts again', async () => {
    await start();
    await newGame();
    head('MORE').click();
    stop?.();
    await start();
    await newGame();
    expect(head('MORE').getAttribute('aria-expanded')).toBe('false');
    expect(head('TEAM').getAttribute('aria-expanded')).toBe('true');
  });

  it('with localStorage throwing the rail still draws with every group open, and folding works for the visit', async () => {
    const proto = Object.getPrototypeOf(localStorage) as Storage;
    const orig = { get: proto.getItem, set: proto.setItem };
    proto.getItem = () => { throw new Error('blocked'); };
    proto.setItem = () => { throw new Error('blocked'); };
    try {
      await start();
      await newGame();
      expect(railLinks()).toHaveLength(17);
      expect($$('.rail-head').map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'true']);
      head('MORE').click();
      expect(head('MORE').getAttribute('aria-expanded')).toBe('false');
    } finally { proto.getItem = orig.get; proto.setItem = orig.set; }
  });

  it('the bottom bar is Home, Calendar, Lineup, Trades, Menu; Menu is current on the Menu page and on a page the others do not hold', async () => {
    await start();
    await newGame();
    const bar = () => $('nav[aria-label="Main"]')!;
    expect([...bar().querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Home', '#/home'], ['Calendar', '#/schedule'], ['Lineup', '#/lines'], ['Trades', '#/trades'], ['Menu', '#/menu']]);
    const cur = () => [...bar().querySelectorAll('[aria-current="page"]')].map((a) => a.textContent);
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

  it('#/menu lists the three groups with their links as rows, and a row opens its page', async () => {
    await start();
    await newGame();
    location.hash = '#/menu';
    await until(() => $('.page-menu .menu-row'));
    expect($$('.page-menu h2').map((x) => x.textContent)).toEqual(['TEAM', 'LEAGUE', 'MORE']);
    expect($$('.page-menu .menu-row').map((a) => [a.textContent, a.getAttribute('href')])).toEqual(ALL.slice(4));
    $<HTMLAnchorElement>('.page-menu a[href="#/standings"]')!.click();
    await until(() => $('.page-standings'));
    expect(location.hash).toBe('#/standings');
  });

  it('before a game only Saves is a link (rail, Menu page, bottom bar); the rest are aria-disabled; Saves opens', async () => {
    await start();
    await until(() => $('#start'));
    expect($('.brand-name')!.textContent).toBe('Hockey GM');
    expect($('.bar-date')!.textContent).toBe('No game yet');
    expect(railLinks().filter((e) => e.tagName === 'A').map((e) => e.textContent)).toEqual(['Saves']);
    expect(railLinks().filter((e) => e.getAttribute('aria-disabled') === 'true')).toHaveLength(16);
    location.hash = '#/menu';
    await until(() => $('.page-menu .menu-row'));
    expect($$('.page-menu a').map((e) => e.textContent)).toEqual(['Saves']);
    expect($$('.page-menu [aria-disabled="true"]')).toHaveLength(12);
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

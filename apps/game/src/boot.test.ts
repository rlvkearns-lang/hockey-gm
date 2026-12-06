/**
 * The page booted in jsdom: no worker can start (the constructor throws), so the in-thread fallback runs the league;
 * the new-game button starts without any form; the save as text round-trips; storage throwing on every access.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { loadFromJson, type LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';
import { decodeSave, encodeSave } from './store';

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

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; });

describe('the page', () => {
  it('boots with a throwing Worker: the fallback runs the league, a new game starts and sims', async () => {
    await start();
    await until(() => $('#start'));
    expect(client().mode).toBe('local');
    expect($('.notice.engine')!.hidden).toBe(false);
    expect(document.querySelector('form')).toBeNull();
    // Vancouver is picked; the Start button works by click (no submit event involved).
    expect($<HTMLInputElement>('input[name=club]:checked')!.value).toBe('VAN');
    // The page does not state the season's length (owner, 2026-12-06: "no need for 84 games a club").
    expect(document.body.textContent).not.toContain('games a club');
    $<HTMLButtonElement>('#start')!.click();
    await until(() => $('.home-grid'));
    expect($('.brand')!.textContent).toContain('Canucks');
    $<HTMLButtonElement>('.sim button[data-stop="nextUserGame"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game/.test($('.status')!.textContent ?? ''));
    // Play next game opens the box score of the game just played (he has just played it).
    await until(() => $('.box-head'));
    expect(location.hash).toMatch(/^#\/game\//);
    expect($('.brand-rec')!.textContent).toMatch(/^\d+-\d+-\d+, \d+ pts/);
    $<HTMLAnchorElement>('.nav a[href="#/home"]')!.click();
    await until(() => $('.home-grid') && $('.lastline'));
    // The other sim buttons do not navigate.
    $<HTMLButtonElement>('.sim button[data-stop="day"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game/.test($('.status')!.textContent ?? ''));
    await until(() => $('.home-grid'));
    expect(location.hash).toBe('#/home');
  });

  it('Enter on the club list starts the game too', async () => {
    await start();
    await until(() => $('.club-grid'));
    $('.club-grid')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => $('.home-grid'));
  });

  it('with storage throwing on every access the page works and says autosave is off', async () => {
    await start();
    await until(() => $('#start'));
    expect($('.notice:not(.engine)')!.hidden).toBe(false);
    expect($('.notice:not(.engine)')!.textContent).toContain('No autosave here');
    await newGame('TOR');
    location.hash = '#/saves';
    await until(() => $('.ways'));
    expect($('.ways')!.textContent).toContain('Autosave in this browser: off');
    expect($('.ways')!.textContent).toContain('Copy as text: always works');
  });

  it('the save as text round-trips: show it, paste it into Load, the same state comes back', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played/.test($('.status')!.textContent ?? ''));
    const before = await client().get({ kind: 'save' });
    location.hash = '#/saves';
    await until(() => $('#show-save'));
    $<HTMLButtonElement>('#show-save')!.click();
    const text = await until(() => $<HTMLTextAreaElement>('#save-text')!.value);
    expect(text.length).toBeGreaterThan(0);
    // Start another game, then load the pasted text.
    location.hash = '#/new';
    await newGame('TOR');
    location.hash = '#/saves';
    await until(() => $('#load-text'));
    $<HTMLTextAreaElement>('#load-text')!.value = text;
    $<HTMLButtonElement>('#load-pasted')!.click();
    await until(() => location.hash === '#/home' && $('.home-grid'));
    const after = await client().get({ kind: 'save' });
    expect(loadFromJson(after)).toEqual(loadFromJson(before));
    expect($('.brand')!.textContent).toContain('Canucks');
  });

  it('a bad paste is refused with a message and the game kept', async () => {
    await start();
    await newGame();
    location.hash = '#/saves';
    await until(() => $('#load-text'));
    $<HTMLTextAreaElement>('#load-text')!.value = 'hello';
    $<HTMLButtonElement>('#load-pasted')!.click();
    await until(() => /Could not load/.test(document.body.textContent ?? ''));
    expect(document.body.textContent).toContain('not a hockey-gm save');
  });
});

describe('the owner\'s pages', () => {
  it('roster, lines, tactics, a player, a club, stats and playoffs all draw; the heading takes the focus on a new page', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played/.test($('.status')!.textContent ?? ''));
    for (const [hash, sel] of [['#/roster', '.page-roster table'], ['#/lines', '.lines select'], ['#/tactics', '.tactic input'], ['#/stats', '.stats-out table'], ['#/stats/goalies', '.stats-out table'], ['#/playoffs', '.series'], ['#/club/TOR', '.page-club table']] as const) {
      location.hash = hash;
      await until(() => $(sel));
      expect(document.body.textContent).not.toContain('Something went wrong');
      expect(document.activeElement?.tagName).toBe('H1');
    }
    const link = $<HTMLAnchorElement>('.page-club a.plink')!;
    location.hash = link.getAttribute('href')!;
    await until(() => $('.ratings'));
    expect($('.ratings')!.textContent).toContain('Shooting');
    expect($('.nav a[aria-current="page"]')).toBeNull();
  });

  it('a scratched man picked into a line is refused with the league\'s words, and the old line kept', async () => {
    await start();
    await newGame();
    location.hash = '#/roster';
    await until(() => $('button[data-scratch]'));
    const id = $<HTMLButtonElement>('button[data-scratch]')!.dataset.scratch!;
    $<HTMLButtonElement>('button[data-scratch]')!.click();
    await until(() => /scratched/.test($('.status')!.textContent ?? '') && $(`button[data-scratch="${id}"]`)?.textContent === 'Dress');
    location.hash = '#/lines';
    await until(() => $('[data-coach="forwards"]'));
    $<HTMLInputElement>('[data-coach="forwards"]')!.click();
    await until(() => /Forward lines: yours now/.test($('.status')!.textContent ?? '') && !$<HTMLSelectElement>('select[data-group="forwards"]')!.disabled);
    const sel = $<HTMLSelectElement>('select[data-group="forwards"][data-unit="0"][data-slot="1"]')!;
    const before = sel.value;
    const dbg = () => JSON.stringify({ vals: [...document.querySelectorAll<HTMLSelectElement>('select[data-group="forwards"]')].map((x) => x.value), st: $('.status')!.textContent, pages: document.querySelectorAll('.page').length, id });
    const d0 = dbg();
    sel.value = id;
    sel.dispatchEvent(new Event('change'));
    await until(() => $('.alert:not([hidden])'));
    // The alert comes only after the redraw: the refused name is never beside it.
    expect($<HTMLSelectElement>('select[data-group="forwards"][data-unit="0"][data-slot="1"]')!.value).not.toBe(id);
    expect($('.alert')!.textContent).toMatch(/is scratched but is in forward line 1 C/);
    expect($<HTMLSelectElement>('select[data-group="forwards"][data-unit="0"][data-slot="1"]')!.value, d0 + '\n' + dbg()).toBe(before);
  });
});

describe('the Lines page by hand', () => {
  const sel = (g: string, u: number, s: number) => $<HTMLSelectElement>(`select[data-group="${g}"][data-unit="${u}"][data-slot="${s}"]`)!;
  async function ownForwards(): Promise<void> {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => $('[data-coach="forwards"]'));
    $<HTMLInputElement>('[data-coach="forwards"]')!.click();
    await until(() => /yours now/.test($('.status')!.textContent ?? '') && !sel('forwards', 0, 1).disabled && sel('forwards', 0, 1).value !== '');
  }

  it('picking a man who is already in another line swaps the two', async () => {
    await ownForwards();
    const top = sel('forwards', 0, 1).value, fourth = sel('forwards', 3, 1).value;
    expect(top).not.toBe(fourth);
    sel('forwards', 0, 1).value = fourth;
    sel('forwards', 0, 1).dispatchEvent(new Event('change'));
    await until(() => sel('forwards', 0, 1).value === fourth && sel('forwards', 3, 1).value === top);
    expect($('.alert:not([hidden])')).toBeNull();
    expect($('.status')!.textContent).toMatch(/Line 1 C: .+ Counts from the next game/);
    // Each man is in the forward lines once.
    const all = [...document.querySelectorAll<HTMLSelectElement>('select[data-group="forwards"]')].map((s) => s.value);
    expect(new Set(all).size).toBe(all.length);
  });

  it('a defenceman at forward is allowed, listed under "out of position", and marked on the page and in the status', async () => {
    await ownForwards();
    const s = sel('forwards', 0, 0);
    const groups = [...s.querySelectorAll('optgroup')].map((g) => g.label);
    expect(groups).toEqual(['Forwards', 'Out of position: defencemen']);
    const d = s.querySelector<HTMLOptionElement>('optgroup:nth-of-type(2) option')!.value;
    s.value = d;
    s.dispatchEvent(new Event('change'));
    await until(() => sel('forwards', 0, 0).value === d && $('.slot.off .oop'));
    expect($('.slot.off .oop')!.textContent).toBe('Out of position');
    expect($('.status')!.textContent).toContain('out of position (a defenceman at forward)');
    expect($('.alert:not([hidden])')).toBeNull();
  });
});

describe('the Lines page when the page cannot redraw', () => {
  it('a refused change whose redraw fails still shows the refusal, and nothing is left unhandled', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => { unhandled.push(e); };
    process.on('unhandledRejection', onUnhandled);
    try {
      await start();
      await newGame();
      location.hash = '#/roster';
      await until(() => $('button[data-scratch]'));
      const id = $<HTMLButtonElement>('button[data-scratch]')!.dataset.scratch!;
      $<HTMLButtonElement>('button[data-scratch]')!.click();
      await until(() => $(`button[data-scratch="${id}"]`)?.textContent === 'Dress');
      location.hash = '#/lines';
      await until(() => $('[data-coach="forwards"]'));
      $<HTMLInputElement>('[data-coach="forwards"]')!.click();
      await until(() => /yours now/.test($('.status')!.textContent ?? '') && !$<HTMLSelectElement>('select[data-group="forwards"]')!.disabled);
      // From here the lines cannot be fetched.
      const c = client();
      const get = c.get.bind(c);
      c.get = ((view: { kind: string }) => (view.kind === 'lines' ? Promise.reject(new Error('worker gone')) : get(view as never))) as typeof c.get;
      try {
        const sel = $<HTMLSelectElement>('select[data-group="forwards"][data-unit="0"][data-slot="1"]')!;
        sel.value = id;
        sel.dispatchEvent(new Event('change'));
        await until(() => $('.alert:not([hidden])'));
        expect($('.alert')!.textContent).toMatch(/Not saved: .*is scratched/);
        expect($('.alert')!.textContent).toMatch(/could not update the lines/);
        await new Promise((r) => setTimeout(r, 50));
        expect(unhandled).toEqual([]);
      } finally {
        c.get = get;
      }
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});

describe('the Stats page', () => {
  it('keeps the club filter between skaters and goalies', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played/.test($('.status')!.textContent ?? ''));
    location.hash = '#/stats';
    await until(() => $('.stats-out table'));
    const club = $<HTMLSelectElement>('#st-club')!;
    club.value = 'TOR';
    club.dispatchEvent(new Event('change'));
    await until(() => [...document.querySelectorAll('.stats-out tbody tr')].length > 0 && [...document.querySelectorAll('.stats-out tbody tr')].every((tr) => tr.textContent!.includes('TOR')));
    location.hash = '#/stats/goalies';
    await until(() => $('.stats-out table') && $<HTMLSelectElement>('#st-pos') === null);
    expect($<HTMLSelectElement>('#st-club')!.value).toBe('TOR');
    await until(() => [...document.querySelectorAll('.stats-out tbody tr')].length > 0);
    expect([...document.querySelectorAll('.stats-out tbody tr')].every((tr) => tr.textContent!.includes('TOR'))).toBe(true);
  });
});

describe('save text', () => {
  it('compressed or plain, decodeSave gives back the JSON', async () => {
    const json = JSON.stringify({ version: 1, x: 'é'.repeat(1000) });
    const enc = await encodeSave(json);
    expect(await decodeSave(enc)).toBe(json);
    expect(await decodeSave(`  ${json}\n`)).toBe(json);
    if (enc.startsWith('hgm1:')) {
      expect(enc.length).toBeLessThan(json.length);
      await expect(decodeSave(enc.slice(0, 20))).rejects.toThrow(/damaged/);
    }
    await expect(decodeSave('nope')).rejects.toThrow(/not a hockey-gm save/);
  });
});

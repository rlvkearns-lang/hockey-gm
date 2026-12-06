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
    $<HTMLButtonElement>('#start')!.click();
    await until(() => $('.home-grid'));
    expect($('.brand')!.textContent).toContain('VAN');
    $<HTMLButtonElement>('.sim button[data-stop="nextUserGame"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game/.test($('.status')!.textContent ?? ''));
    await until(() => $('.home-grid') && $('.res-link'));
    expect($('.brand-rec')!.textContent).toMatch(/^\d+-\d+-\d+, \d+ pts/);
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
    expect($('.notice:not(.engine)')!.textContent).toContain('not saved automatically');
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
    expect($('.brand')!.textContent).toContain('VAN');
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

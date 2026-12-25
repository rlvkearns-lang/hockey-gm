/** The rail highlights where a prospect card was opened from: Prospects from a team's page, Draft from the board. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import { boot } from './boot';

const FILE = leagueJson as unknown as LeagueFile;
let stop: (() => void) | null = null;
async function until<T>(f: () => T | null | undefined | false, ms = 20_000): Promise<T> {
  const t0 = Date.now();
  for (;;) { const v = f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out waiting for the page'); await new Promise((r) => setTimeout(r, 10)); }
}
const $ = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);
beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; });
const current = () => [...document.querySelectorAll('nav[aria-label="Pages"] a[aria-current="page"]')].map((a) => a.textContent);

describe('the rail on a prospect card', () => {
  it('follows the page he was opened from', async () => {
    document.body.replaceChildren(); location.hash = '';
    stop = await boot({ file: FILE, prospects: prospectsJson as unknown as ProspectsFile, makeWorker: () => { throw new Error('Worker is blocked'); } });
    await until(() => $('#start'));
    $<HTMLButtonElement>('#start')!.click();
    await until(() => $('.home-grid'));
    location.hash = '#/prospects/TOR';
    await until(() => $('table.prospects tbody a.plink'));
    // A click on the name chooses the row; the panel's name opens the card.
    $<HTMLAnchorElement>('table.prospects tbody a.plink')!.click();
    await until(() => $('.pp-name a'));
    $<HTMLAnchorElement>('.pp-name a')!.click();
    await until(() => $('.prospect-grid'));
    expect(current()).toEqual(['Prospects']);
    expect($('.pr-rights')!.getAttribute('href')).toBe('#/club/TOR');
    expect($('.pr-rights')!.textContent).toContain('Rights');
    expect($('.pr-header .pr-pick')!.textContent).toMatch(/R[0-9]+ · #[0-9]+/);
    location.hash = '#/draft';
    await until(() => $('table.prospects tbody a.plink') && $('.page-draft'));
    // A click on the name chooses the row; the panel's name opens the card.
    $<HTMLAnchorElement>('table.prospects tbody a.plink')!.click();
    await until(() => $('.pp-name a'));
    $<HTMLAnchorElement>('.pp-name a')!.click();
    await until(() => $('.prospect-grid') && $('.page-prospect'));
    await until(() => current()[0] === 'Draft');
    expect(current()).toEqual(['Draft']);
    expect($('.pr-rights')).toBeNull();
    expect($('.pr-pick')).toBeNull();
  });
});

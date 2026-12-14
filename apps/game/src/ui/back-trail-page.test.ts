/** The trail on the booted page: a sideways wheel run steps back and forward along the screens drawn, with the address changing or refused. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { CareersFile, LeagueFile, ProspectsFile } from '@hockey/league';
import { boot } from '../boot';

const FILE = leagueJson as unknown as LeagueFile;
const REAL = careersJson as unknown as CareersFile;
const PROSPECTS = prospectsJson as unknown as ProspectsFile;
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
const shown = () => document.querySelector('main .page')?.className.match(/page-([\w-]+)/)?.[1];

/** One two-finger swipe: fingers moving right (sign -1) is back. */
function swipe(sign: -1 | 1, target: Element = document.body): void {
  for (let i = 0; i < 8; i++) target.dispatchEvent(new WheelEvent('wheel', { deltaX: sign * 25, deltaY: 0, bubbles: true, cancelable: true }));
}
/** jsdom stamps events itself; push its clock past the lock between swipes. */
const nextSwipe = () => new Promise((r) => setTimeout(r, 650));

async function start(): Promise<void> {
  document.body.replaceChildren();
  stop = await boot({ file: FILE, careers: REAL, prospects: PROSPECTS, makeWorker: throwing });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
}
async function walk(): Promise<void> {
  $<HTMLAnchorElement>('.nav a[href="#/standings"]')!.click();
  await until(() => shown() === 'standings');
  const team = await until(() => $<HTMLAnchorElement>('main a[href^="#/roster/"], main a[href^="#/club/"]'));
  team.click();
  await until(() => shown() === 'roster' || shown() === 'club');
}

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; vi.unstubAllGlobals(); });

const run = (label: string) => describe(label, () => {
  it('Home, Standings, a team: back, back, forward', async () => {
    if (label.includes('refuses')) vi.stubGlobal('location', { get hash() { return ''; }, set hash(_v: string) { /* refused */ }, replace() { /* refused */ }, reload() {}, href: 'about:srcdoc' });
    else location.hash = '';
    await start();
    expect(shown()).toBe('home');
    await walk();
    const team = shown();
    swipe(-1);
    await until(() => shown() === 'standings');
    await nextSwipe();
    swipe(-1);
    await until(() => shown() === 'home');
    await nextSwipe();
    swipe(-1);
    await new Promise((r) => setTimeout(r, 100));
    expect(shown()).toBe('home'); // the start of the trail: nothing happens
    await nextSwipe();
    swipe(1);
    await until(() => shown() === 'standings');
    await nextSwipe();
    swipe(1);
    await until(() => shown() === team);
    expect(document.querySelector('.page.slide-fwd')).not.toBeNull();
  }, 60_000);

  it('a sim on Standings adds no step', async () => {
    if (label.includes('refuses')) vi.stubGlobal('location', { get hash() { return ''; }, set hash(_v: string) { /* refused */ }, replace() { /* refused */ }, reload() {}, href: 'about:srcdoc' });
    else location.hash = '';
    await start();
    $<HTMLAnchorElement>('.nav a[href="#/standings"]')!.click();
    await until(() => shown() === 'standings');
    $<HTMLButtonElement>('.sim button[data-stop="day"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game|^$/.test($('.status')!.textContent ?? ''));
    await new Promise((r) => setTimeout(r, 200));
    expect(shown()).toBe('standings');
    swipe(-1);
    await until(() => shown() === 'home');
    await nextSwipe();
    swipe(-1);
    await new Promise((r) => setTimeout(r, 100));
    expect(shown()).toBe('home');
  }, 60_000);
});
run('with the address changing');
run('with a host that refuses to change the address');

describe('a redirect leaves no dead step', () => {
  it('the New game screen is replaced by Home when a game starts, so back does not return to it', async () => {
    location.hash = '';
    await start();
    expect(shown()).toBe('home');
    swipe(-1);
    await new Promise((r) => setTimeout(r, 100));
    expect(shown()).toBe('home');
  }, 60_000);
});

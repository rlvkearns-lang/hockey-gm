/** The trail across games and seasons: a new game or a loaded save starts a fresh trail, and a step onto a screen that now redirects is skipped. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { CareersFile, LeagueFile, ProspectsFile } from '@hockey/league';
import type { FromWorker, Request, Summary } from '../protocol';
import { boot } from '../boot';
import { encodeSave } from '../store';
import { createHandler } from '../worker';

const FILE = leagueJson as unknown as LeagueFile;
const REAL = careersJson as unknown as CareersFile;
const PROSPECTS = prospectsJson as unknown as ProspectsFile;
let stop: (() => void) | null = null;
let readySave = '';
let otherSave = '';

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
const follow = (href: string) => { const a = document.createElement('a'); a.href = href; document.body.append(a); a.click(); a.remove(); };
const key = (init: KeyboardEventInit) => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
const back = () => key({ key: 'ArrowLeft', altKey: true });
const pause = (ms = 250) => new Promise((r) => setTimeout(r, ms));

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROSPECTS);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply?.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  return call;
}

beforeAll(async () => {
  const a = rig();
  a({ type: 'new', club: 'VAN', seed: 7 });
  a({ type: 'sim', stop: 'end' });
  a({ type: 'lotteryReveal', all: true });
  a({ type: 'draftSim', until: 'end' });
  a({ type: 'marketSim' });
  readySave = await encodeSave(a<string>({ type: 'get', view: { kind: 'save' } }));
  const b = rig();
  b({ type: 'new', club: 'TOR', seed: 11 });
  b({ type: 'sim', stop: 'week' });
  otherSave = await encodeSave(b<string>({ type: 'get', view: { kind: 'save' } }));
}, 240_000);

async function start(): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, careers: REAL, prospects: PROSPECTS, makeWorker: throwing });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.front'));
}
async function loadPasted(text: string): Promise<void> {
  follow('#/saves');
  await until(() => shown() === 'saves' && $('#load-text'));
  $<HTMLTextAreaElement>('#load-text')!.value = text;
  $<HTMLButtonElement>('#load-pasted')!.click();
  await until(() => shown() === 'home' && /Loaded/.test($('.status')?.textContent ?? ''));
}
const noError = () => expect(document.querySelector('main')!.textContent).not.toContain('Something went wrong');

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; vi.unstubAllGlobals(); });

describe('a loaded save or a new game starts a fresh trail', () => {
  it('a loaded save: back goes nowhere, and never into the earlier game', async () => {
    await start();
    $<HTMLButtonElement>('.sim button[data-stop="nextUserGame"]')!.click();
    await until(() => $('.box-head'));
    const player = await until(() => $<HTMLAnchorElement>('main a[href^="#/player/"]'));
    player.click();
    await until(() => shown() === 'player');
    await loadPasted(otherSave);
    back();
    await pause();
    expect(shown()).toBe('home');
    noError();
    back();
    await pause();
    expect(shown()).toBe('home');
    noError();
  }, 120_000);

  it('a new game: back goes nowhere, and never into the earlier game', async () => {
    await start();
    $<HTMLButtonElement>('.sim button[data-stop="nextUserGame"]')!.click();
    await until(() => $('.box-head'));
    follow('#/standings');
    await until(() => shown() === 'standings');
    follow('#/new');
    await until(() => $('#start'));
    $<HTMLInputElement>('input[name=club][value=TOR]')!.click();
    $<HTMLButtonElement>('#start')!.click();
    await until(() => shown() === 'home' && $('.tb-crest')?.title.includes('Maple Leafs'));
    back();
    await pause();
    expect(shown()).toBe('home');
    noError();
  }, 120_000);
});

describe('a step onto a screen that now redirects', () => {
  it('is skipped: back from the second season never shows the same screen twice and reaches the start', async () => {
    await start();
    await loadPasted(readySave);
    expect((await until(() => $('.bbar [data-start], [data-start]'))).textContent).toMatch(/^Start /);
    follow('#/standings'); await until(() => shown() === 'standings');
    follow('#/offseason'); await until(() => shown() === 'offseason');
    follow('#/home'); await until(() => shown() === 'home');
    follow('#/stats'); await until(() => shown() === 'stats');
    $<HTMLButtonElement>('[data-start]')!.click();
    await until(() => shown() === 'home' && !$('[data-start]'));
    const seen: (string | undefined)[] = [shown()];
    for (let i = 0; i < 8; i++) {
      back();
      await pause(200);
      const s = shown();
      if (s === seen[seen.length - 1]) break;
      seen.push(s);
      noError();
    }
    // Home, Stats, Home, (the old off-season page is skipped), Standings, Home
    expect(seen).toEqual(['home', 'stats', 'home', 'standings', 'home']);
  }, 180_000);
});

describe('logos and the box score that is not kept', () => {
  it('Home in the summer leads back to the season just played, a series heading shows both marks, and the Calendar side panel shows the teams\' marks', async () => {
    await start();
    await loadPasted(readySave);
    expect($('.summer-strip a[href="#/offseason"]')).not.toBeNull();
    follow('#/playoffs');
    const series = await until(() => $<HTMLAnchorElement>('main a.series'));
    follow(series.getAttribute('href')!);
    await until(() => $('main h1 .fin'));
    expect(document.querySelectorAll('main h1 .fin img.logo').length).toBe(2);
    // the season over: the Calendar's last result
    follow('#/schedule');
    await until(() => shown() === 'schedule' && [...document.querySelectorAll('.cal-side .panel')].some((p) => /Last game/.test(p.textContent ?? '')));
    const last = [...document.querySelectorAll('.cal-side .panel')].find((p) => /Last game/.test(p.textContent ?? ''))!;
    expect(last.querySelectorAll('.fin img.logo').length).toBe(2);
    // the season in play: a new game on the page, the Calendar's matchup line
    follow('#/new');
    await until(() => $('#start'));
    $<HTMLButtonElement>('#start')!.click();
    await until(() => shown() === 'home');
    follow('#/schedule');
    await until(() => shown() === 'schedule' && $('.cal-side .headline'));
    expect(document.querySelectorAll('.cal-side .headline.s .fin img.logo').length).toBe(2);
  }, 120_000);

  it('a box score that is not kept says so under the page\'s own heading, not on the error page', async () => {
    await start();
    follow('#/game/not-a-game');
    await until(() => shown() === 'game');
    expect($('main h1')!.textContent).toBe('Box score');
    expect($('main')!.textContent).toContain('Box score not kept');
    noError();
  }, 60_000);
});

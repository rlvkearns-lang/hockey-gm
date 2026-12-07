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

const chip = (g: string, u: number, k: number) => $<HTMLButtonElement>(`.chip[data-group="${g}"][data-unit="${u}"][data-slot="${k}"]`)!;

describe('the owner\'s pages', () => {
  it('roster, lines, tactics, a player, a club, stats and playoffs all draw; the heading takes the focus on a new page', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played/.test($('.status')!.textContent ?? ''));
    for (const [hash, sel] of [['#/roster', '.page-roster table'], ['#/lines', '.lines .chip'], ['#/tactics', '.tactic input'], ['#/stats', '.stats-out table'], ['#/stats/goalies', '.stats-out table'], ['#/playoffs', '.series'], ['#/club/TOR', '.page-club table']] as const) {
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
    await until(() => /Forward lines: yours/.test($('.status')!.textContent ?? '') && !$<HTMLButtonElement>('.chip[data-group="forwards"]')!.disabled);
    const before = chip('forwards', 0, 1).dataset.player;
    // Click the slot, then the scratched man in the tray: refused with the league's words, the old line kept.
    chip('forwards', 0, 1).click();
    expect(chip('forwards', 0, 1).classList.contains('picked')).toBe(true);
    $<HTMLButtonElement>(`.chip[data-tray="forwards"][data-player="${id}"]`)!.click();
    await until(() => $('.alert:not([hidden])'));
    // The alert comes only after the redraw: the refused name is never beside it.
    expect(chip('forwards', 0, 1).dataset.player).not.toBe(id);
    expect($('.alert')!.textContent).toMatch(/is scratched but is in forward line 1 C/);
    expect(chip('forwards', 0, 1).dataset.player).toBe(before);
  });
});

describe('the Lines page by hand', () => {
  async function ownForwards(): Promise<void> {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => $('[data-coach="forwards"]'));
    $<HTMLInputElement>('[data-coach="forwards"]')!.click();
    await until(() => /yours/.test($('.status')!.textContent ?? '') && !chip('forwards', 0, 1).disabled && chip('forwards', 0, 1).dataset.player !== '');
  }
  const all = () => [...document.querySelectorAll<HTMLButtonElement>('.chip[data-group="forwards"]')].map((s) => s.dataset.player);

  it('a slot is picked up by a click, put down by a second click on it and by Escape; no select is left on the page', async () => {
    await ownForwards();
    expect($('.lines select')).toBeNull();
    chip('forwards', 0, 1).click();
    expect(chip('forwards', 0, 1).classList.contains('picked')).toBe(true);
    expect(chip('forwards', 0, 1).getAttribute('aria-pressed')).toBe('true');
    chip('forwards', 0, 1).click();
    expect($('.chip.picked')).toBeNull();
    chip('forwards', 0, 1).click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($('.chip.picked')).toBeNull();
    expect($('.alert:not([hidden])')).toBeNull();
  });

  it('clicking two slots swaps the two men and the page is redrawn with them swapped', async () => {
    await ownForwards();
    const top = chip('forwards', 0, 1).dataset.player, fourth = chip('forwards', 3, 1).dataset.player;
    expect(top).not.toBe(fourth);
    chip('forwards', 0, 1).click();
    chip('forwards', 3, 1).click();
    await until(() => chip('forwards', 0, 1).dataset.player === fourth && chip('forwards', 3, 1).dataset.player === top);
    expect($('.alert:not([hidden])')).toBeNull();
    expect($('.chip.picked')).toBeNull();
    expect($('.status')!.textContent).toMatch(/Line 1 C.+Line 4 C/);
    // Each man is in the forward lines once.
    expect(new Set(all()).size).toBe(all().length);
  });

  it('while a change is on its way, clicks on chips are ignored: a second move is never computed from the stale line-up', async () => {
    await ownForwards();
    const a = chip('forwards', 0, 1).dataset.player, b = chip('forwards', 3, 1).dataset.player;
    const c = chip('forwards', 1, 1).dataset.player, d = chip('forwards', 2, 1).dataset.player;
    chip('forwards', 0, 1).click();
    chip('forwards', 3, 1).click();
    // The reply has not come: these two go nowhere.
    chip('forwards', 1, 1).click();
    chip('forwards', 2, 1).click();
    expect($('.chip.picked')).toBeNull();
    await until(() => chip('forwards', 0, 1).dataset.player === b && chip('forwards', 3, 1).dataset.player === a);
    expect(chip('forwards', 1, 1).dataset.player).toBe(c);
    expect(chip('forwards', 2, 1).dataset.player).toBe(d);
    // Once the page has redrawn, a move works again.
    chip('forwards', 1, 1).click();
    chip('forwards', 2, 1).click();
    await until(() => chip('forwards', 1, 1).dataset.player === d && chip('forwards', 2, 1).dataset.player === c);
  });

  it('a tray man takes the slot picked first, and a tray man picked first takes the slot clicked after; the man replaced goes to the tray', async () => {
    await ownForwards();
    const tray = () => [...document.querySelectorAll<HTMLButtonElement>('.chip[data-tray="forwards"]')];
    const spare = tray().find((c) => !c.classList.contains('scratched'))?.dataset.player;
    if (spare === undefined) throw new Error('no dressed spare in the forward tray');
    const out = chip('forwards', 1, 0).dataset.player!;
    chip('forwards', 1, 0).click();
    $<HTMLButtonElement>(`.chip[data-tray="forwards"][data-player="${spare}"]`)!.click();
    await until(() => chip('forwards', 1, 0).dataset.player === spare);
    expect($(`.chip[data-tray="forwards"][data-player="${out}"]`)).not.toBeNull();
    expect($(`.chip[data-tray="forwards"][data-player="${spare}"]`)).toBeNull();
    // The other way round: the man who went to the tray comes back.
    $<HTMLButtonElement>(`.chip[data-tray="forwards"][data-player="${out}"]`)!.click();
    expect($(`.chip[data-tray="forwards"][data-player="${out}"]`)!.classList.contains('picked')).toBe(true);
    chip('forwards', 1, 0).click();
    await until(() => chip('forwards', 1, 0).dataset.player === out);
    expect($('.alert:not([hidden])')).toBeNull();
  });

  it('a defenceman at forward is allowed, marked on the page and in the status', async () => {
    await ownForwards();
    $<HTMLInputElement>('[data-coach="defence"]')!.click();
    await until(() => /Defence pairs: yours/.test($('.status')!.textContent ?? '') && !$<HTMLButtonElement>('.chip[data-group="defence"]')!.disabled);
    const d = $<HTMLButtonElement>('.chip[data-group="defence"][data-unit="2"][data-slot="1"]')!.dataset.player!;
    chip('forwards', 0, 0).click();
    $<HTMLButtonElement>('.chip[data-group="defence"][data-unit="2"][data-slot="1"]')!.click();
    await until(() => chip('forwards', 0, 0).dataset.player === d && $('.slot.off .oop'));
    expect($('.slot.off .oop')!.textContent).toBe('Out of position');
    expect($('.alert:not([hidden])')).toBeNull();
  });

  it('the starting goalie is a row of chips: a click chooses, "Coach rotates" gives it back', async () => {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => $('.chip[data-goalie]'));
    const goalies = [...document.querySelectorAll<HTMLButtonElement>('.chip[data-goalie]')];
    expect(goalies[0]!.dataset.goalie).toBe('');
    expect(goalies[0]!.getAttribute('aria-pressed')).toBe('true');
    const g = goalies.find((c) => c.dataset.goalie !== '')!.dataset.goalie!;
    $<HTMLButtonElement>(`.chip[data-goalie="${g}"]`)!.click();
    await until(() => $(`.chip[data-goalie="${g}"]`)!.getAttribute('aria-pressed') === 'true' && /Starter: /.test($('.status')!.textContent ?? ''));
    $<HTMLButtonElement>('.chip[data-goalie=""]')!.click();
    await until(() => $('.chip[data-goalie=""]')!.getAttribute('aria-pressed') === 'true');
  });
});

describe('the status line', () => {
  it('takes no room on a page while there is nothing to say, and shows when there is', async () => {
    await start();
    await newGame();
    const home = () => $('.status-home')!;
    expect(home().classList.contains('has-status')).toBe(false);
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => /Played/.test($('.status')!.textContent ?? ''));
    expect(home().classList.contains('has-status')).toBe(true);
    expect($('.status')!.parentElement).toBe(home());
    // The live region is never taken out of the page (no display:none, no hidden): it only collapses while empty.
    expect(home().hidden).toBe(false);
    expect($('.status')!.isConnected).toBe(true);
    location.hash = '#/lines';
    await until(() => $('.lines-bar .status'));
    expect($('.lines-bar .status')).not.toBeNull();
    // On Lines the status is in the button row, so the home stays collapsed whatever the text.
    expect(home().classList.contains('has-status')).toBe(false);
  });

  it('a status shown and then cleared collapses again, and the live region stays in the page in both states', async () => {
    await start();
    await newGame();
    const real = globalThis.setTimeout;
    let clear: (() => void) | null = null;
    globalThis.setTimeout = ((fn: () => void, ms?: number, ...a: unknown[]) => (ms === 6000 ? ((clear = fn), 0 as never) : real(fn, ms, ...a))) as typeof setTimeout;
    try {
      $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
      await until(() => /Played/.test($('.status')!.textContent ?? ''));
    } finally { globalThis.setTimeout = real; }
    const home = $('.status-home')!, live = $('.status')!;
    expect(home.classList.contains('has-status')).toBe(true);
    expect(live.getAttribute('role')).toBe('status');
    expect(clear).not.toBeNull();
    clear!();
    expect(live.textContent).toBe('');
    expect(home.classList.contains('has-status')).toBe(false);
    expect(live.isConnected).toBe(true);
    expect(home.hidden).toBe(false);
  });
});

describe('locks on the Lines page', () => {
  const lock = (g: string, u: number, k: number) => $<HTMLButtonElement>(`button.lock[data-lock-group="${g}"][data-lock-unit="${u}"][data-lock-slot="${k}"]`)!;
  it('in a group the coach decides, a move by click locks the man, the mark shows it, unlocking gives the slot back, and "Let the coach decide everything" clears the locks', async () => {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => $('.chip[data-group="forwards"]'));
    expect(chip('forwards', 0, 1).disabled).toBe(false);
    expect(lock('forwards', 0, 1).getAttribute('aria-label')).toMatch(/^Lock/);
    const a = chip('forwards', 0, 1).dataset.player;
    // The man picked first is the one moved: he is locked on line 4; the man he swaps with is the coach's, not locked.
    chip('forwards', 0, 1).click();
    chip('forwards', 3, 1).click();
    await until(() => chip('forwards', 3, 1).dataset.player === a && lock('forwards', 3, 1).getAttribute('aria-pressed') === 'true');
    expect(lock('forwards', 3, 1).getAttribute('aria-label')).toMatch(/^Unlock/);
    // The label names only the man locked and his slot (the coach places the other).
    expect($('.status')!.textContent).toMatch(/^Locked: Line 4 C: [^·]+$/);
    expect(chip('forwards', 3, 1).classList.contains('locked')).toBe(true);
    expect(lock('forwards', 0, 1).getAttribute('aria-pressed')).toBe('false');
    expect(chip('forwards', 0, 1).classList.contains('locked')).toBe(false);
    expect($('.alert:not([hidden])')).toBeNull();
    // Unlock: the slot is the coach's again.
    lock('forwards', 3, 1).click();
    await until(() => lock('forwards', 3, 1).getAttribute('aria-pressed') === 'false');
    expect(chip('forwards', 3, 1).classList.contains('locked')).toBe(false);
    // Lock a slot as it stands.
    lock('forwards', 1, 0).click();
    await until(() => lock('forwards', 1, 0).getAttribute('aria-pressed') === 'true');
    $<HTMLButtonElement>('#all-coach')!.click();
    await until(() => document.querySelectorAll('button.lock[aria-pressed="true"]').length === 0);
  });

  it('the keyboard stays on the lock mark after a press, and while a change is on its way the coach box, the goalie chips and the reset are ignored', async () => {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => lock('forwards', 1, 0));
    lock('forwards', 1, 0).focus();
    lock('forwards', 1, 0).click();
    await until(() => lock('forwards', 1, 0).getAttribute('aria-pressed') === 'true');
    expect(document.activeElement).toBe(lock('forwards', 1, 0));
    // A change is on its way (the lock above was answered; send another and poke the controls before the reply).
    lock('forwards', 2, 0).click();
    const box = $<HTMLInputElement>('[data-coach="defence"]')!;
    box.click();
    expect(box.checked).toBe(true); // put back at once: ignored
    $<HTMLButtonElement>('.chip[data-goalie]:not([data-goalie=""])')!.click();
    await until(() => lock('forwards', 2, 0).getAttribute('aria-pressed') === 'true');
    expect($('.chip[data-goalie=""]')!.getAttribute('aria-pressed')).toBe('true');
    expect($<HTMLInputElement>('[data-coach="defence"]')!.checked).toBe(true);
  });

  it('a group the owner sets shows no lock marks', async () => {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => $('[data-coach="forwards"]'));
    $<HTMLInputElement>('[data-coach="forwards"]')!.click();
    await until(() => /Forward lines: yours/.test($('.status')!.textContent ?? ''));
    expect(document.querySelectorAll('[data-group="forwards"] button.lock').length).toBe(0);
    expect(document.querySelectorAll('section[data-group="defence"] button.lock').length).toBeGreaterThan(0);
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
      await until(() => /yours/.test($('.status')!.textContent ?? '') && !$<HTMLButtonElement>('.chip[data-group="forwards"]')!.disabled);
      // From here the lines cannot be fetched.
      const c = client();
      const get = c.get.bind(c);
      c.get = ((view: { kind: string }) => (view.kind === 'lines' ? Promise.reject(new Error('worker gone')) : get(view as never))) as typeof c.get;
      try {
        chip('forwards', 0, 1).click();
        $<HTMLButtonElement>(`.chip[data-tray="forwards"][data-player="${id}"]`)!.click();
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

/**
 * The page booted in jsdom: no worker can start (the constructor throws), so the in-thread fallback runs the league;
 * the new-game button starts without any form; the save as text round-trips; storage throwing on every access.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import { loadFromJson, type CareersFile, type LeagueFile, type ProspectsFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';
import { decodeSave, encodeSave } from './store';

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
const $$ = <E extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll<E>(sel)];
const throwing = () => { throw new Error('Worker is blocked'); };

async function start(): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, careers: REAL, prospects: PROSPECTS, makeWorker: throwing });
}

async function newGame(club = 'VAN'): Promise<void> {
  await until(() => $('#start'));
  $<HTMLInputElement>(`input[name=club][value=${club}]`)!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
}

/** Sits a bench man out from the Lines page: picks his chip in the forwards' tray, presses Scratch. Returns his id; the page ends on Lines with him scratched. */
async function scratchOnLines(): Promise<string> {
  location.hash = '#/lines';
  const chip = await until(() => $<HTMLButtonElement>('.chip[data-tray="forwards"]:not(.scratched)'));
  const id = chip.dataset.player!;
  chip.click();
  const b = await until(() => $<HTMLButtonElement>(`button[data-scratch="${id}"]`));
  expect(b.textContent).toBe('Scratch');
  b.click();
  await until(() => /scratched/.test($('.status')!.textContent ?? '') && $(`.chip[data-tray="forwards"][data-player="${id}"].scratched`));
  return id;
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
    // The season is in the header of every page (owner, 2026-12-08: "i need the year to be more around"): in the rail and in the top bar.
    expect([...document.querySelectorAll('.brand-season')].map((e) => e.textContent)).toEqual(['2026-27', '2026-27']);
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

describe('the Trades address', () => {
  it('picking a team on the page puts that team in the address: no new history entry, the page is not drawn again, and coming back restores the deal', async () => {
    await start();
    await newGame();
    location.hash = '#/trades/ANA';
    const sel = await until(() => $<HTMLSelectElement>('.page-trades select[data-act="team"]'));
    expect(sel.value).toBe('ANA');
    const rootEl = $('.page-trades')!;
    const len = history.length;
    sel.value = 'CHI';
    sel.dispatchEvent(new Event('change'));
    await until(() => location.hash === '#/trades/CHI');
    await new Promise((r) => setTimeout(r, 150));
    expect(history.length).toBe(len);
    expect($('.page-trades')).toBe(rootEl);
    expect($<HTMLSelectElement>('.page-trades select[data-act="team"]')!.value).toBe('CHI');
  });

  const shownPage = () => document.querySelector('main .page')?.className.match(/page-([\w-]+)/)?.[1];
  const backKey = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
  const backLink = () => $<HTMLAnchorElement>('.page-player p.back a')!;
  const pause = (ms = 150) => new Promise((r) => setTimeout(r, ms));

  it('native Back to Find keeps the package and the next in-game Back leaves Find', async () => {
    await start();
    await newGame();
    location.hash = '#/standings';
    await until(() => $('.page-standings'));
    location.hash = '#/trades/find';
    const player = '.tr-find .tr-add-name a[href^="#/player/"]';
    const link = await until(() => $<HTMLAnchorElement>(player));
    const check = link.closest('li')!.querySelector<HTMLInputElement>('input')!;
    check.click();
    const selected = await until(() => $<HTMLInputElement>('.tr-find li input:checked'));
    const key = selected.dataset.id;
    expect(key).toBeTruthy();
    selected.closest('li')!.querySelector<HTMLAnchorElement>('a.plink')!.click();
    await until(() => $('.page-player'));
    expect(backLink().hash).toBe('#/trades/find');
    history.back();
    await until(() => $(player));
    expect($<HTMLInputElement>('.tr-find li input:checked')?.dataset.id).toBe(key);
    backKey();
    await until(() => location.hash !== '#/trades/find');
    expect(location.hash).toBe('#/standings');
  });

  it('native Back through the original team of a pick returns to Find once, with the pick still selected', async () => {
    await start();
    await newGame();
    location.hash = '#/standings';
    await until(() => $('.page-standings'));
    location.hash = '#/trades/find';
    const team = await until(() => $<HTMLButtonElement>('.tr-find .tr-pick-team'));
    const row = team.closest('li')!;
    const pick = row.querySelector<HTMLInputElement>('input')!;
    pick.click();
    const key = pick.dataset.id;
    expect(key).toBeTruthy();
    const roster = '#/club/' + team.textContent;
    row.querySelector<HTMLButtonElement>('.tr-pick-team')!.click();
    const powerPlay = await until(() => $<HTMLAnchorElement>('.cl-nav a[href$="/powerPlay"]'));
    expect(location.hash).toBe(roster);
    powerPlay.click();
    await until(() => $('.cl-nav a[aria-current][href$="/powerPlay"]'));
    history.back();
    await until(() => $('.cl-nav a[aria-current][href="' + roster + '"]'));
    history.back();
    await until(() => $('.tr-find'));
    expect($<HTMLInputElement>('.tr-find li input:checked')?.dataset.id).toBe(key);
    backKey();
    await until(() => location.hash !== '#/trades/find');
    expect(location.hash).toBe('#/standings');
  });

  it('Trade on a player page: Trades draws with him in the deal and his team in the address; Back lands on his page once, its back link as it was', async () => {
    await start();
    await newGame();
    location.hash = '#/club/TOR';
    const link = await until(() => $<HTMLAnchorElement>('.page-club a.plink'));
    const href = link.getAttribute('href')!;
    const id = decodeURIComponent(href.replace('#/player/', ''));
    location.hash = href;
    await until(() => $('.page-player [data-act="trade"]'));
    const label = backLink().textContent;
    const to = backLink().getAttribute('href');
    expect(to).toBe('#/club/TOR');
    $<HTMLButtonElement>('.page-player [data-act="trade"]')!.click();
    await until(() => $(`.page-trades .tr-box.theirs .tr-asset[data-key="p:${id}"]`));
    await until(() => location.hash === '#/trades/TOR');
    await pause();
    backKey();
    await until(() => shownPage() === 'player');
    expect(location.hash).toBe(href);
    expect(backLink().textContent).toBe(label);
    expect(backLink().getAttribute('href')).toBe(to);
    await pause();
    backKey();
    await until(() => shownPage() === 'club');
    expect(location.hash).toBe('#/club/TOR');
  });

  it('a team picked on the page names it in the address in place of its step; a name, then Back, Back: the deal as it was, then the page before Trades, no dead press', async () => {
    await start();
    await newGame();
    location.hash = '#/standings';
    await until(() => shownPage() === 'standings');
    location.hash = '#/trades/CHI';
    await until(() => $<HTMLSelectElement>('.page-trades select[data-act="team"]')?.value === 'CHI');
    location.hash = '#/trades/ANA';
    const sel = await until(() => { const x = $<HTMLSelectElement>('.page-trades select[data-act="team"]'); return x?.value === 'ANA' ? x : null; });
    const rootEl = $('.page-trades')!;
    const len = history.length;
    sel.value = 'CHI';
    sel.dispatchEvent(new Event('change'));
    await until(() => location.hash === '#/trades/CHI');
    await pause();
    expect(history.length).toBe(len);
    expect($('.page-trades')).toBe(rootEl);
    // One of theirs in the deal, then his name.
    $<HTMLButtonElement>('.page-trades [data-act="add-theirs"]')!.click();
    // The Add page: tick one of theirs, then the one button (back to the deal, with no step of its own left behind).
    const add = await until(() => $<HTMLInputElement>('.page-trades [data-act="add-theirs"][data-id^="p:"]:not([disabled])'));
    const key = add.dataset.id!;
    add.click();
    $<HTMLButtonElement>('.page-trades [data-act="add-done"]')!.click();
    const name = await until(() => $<HTMLAnchorElement>(`.page-trades .tr-box.theirs .tr-asset[data-key="${key}"] a[href^="#/player/"]`));
    name.click();
    await until(() => shownPage() === 'player');
    expect(backLink().textContent).toBe('\u2039 Trades');
    expect(backLink().getAttribute('href')).toBe('#/trades/CHI');
    await pause();
    backKey();
    await until(() => $(`.page-trades .tr-box.theirs .tr-asset[data-key="${key}"]`));
    expect(location.hash).toBe('#/trades/CHI');
    expect($<HTMLSelectElement>('.page-trades select[data-act="team"]')!.value).toBe('CHI');
    await pause();
    backKey();
    await until(() => shownPage() === 'standings');
    expect(location.hash).toBe('#/standings');
  });

  it.each(['link', 'browser'])('inspects a player in Add and uses %s Back, then adds him without reopening his profile', async (via) => {
    await start();
    await newGame();
    location.hash = '#/standings';
    await until(() => shownPage() === 'standings');
    location.hash = '#/trades/CHI';
    (await until(() => $<HTMLAnchorElement>('.page-trades [data-act="add-theirs"]'))).click();
    const picker = '.page-trades input[data-act="add-theirs"][data-id^="p:"]:enabled';
    const player = await until(() => $<HTMLInputElement>(picker));
    const key = player.dataset.id!;
    player.click();
    $<HTMLInputElement>(picker)!.closest('li')!.querySelector<HTMLAnchorElement>('a.plink')!.click();
    await until(() => shownPage() === 'player');
    expect(backLink().hash).toBe('#/trades/add/theirs');
    if (via === 'link') backLink().click(); else history.back();
    await until(() => $(picker));
    expect($<HTMLInputElement>(picker)!.checked).toBe(true);
    $('[data-act="add-done"]')!.click();
    await pause();
    expect(location.hash).toBe('#/trades/CHI');
    expect($(`.tr-box.theirs .tr-asset[data-key="${key}"]`)).not.toBeNull();
    backKey();
    await until(() => shownPage() === 'standings');
  });

  it('a worker reply that comes after he has left Trades changes nothing: the address, the trail and the back link are the page he is on', async () => {
    await start();
    await newGame();
    location.hash = '#/trades/ANA';
    const sel = await until(() => $<HTMLSelectElement>('.page-trades select[data-act="team"]'));
    const c = client();
    const real = c.get.bind(c);
    const held: (() => void)[] = [];
    (c as { get: unknown }).get = (view: { kind: string; with?: string | null }) => (view.kind === 'trades' && view.with === 'CHI'
      ? new Promise((res, rej) => { held.push(() => { real(view as never).then(res, rej); }); })
      : real(view as never));
    try {
      sel.value = 'CHI';
      sel.dispatchEvent(new Event('change'));
      await until(() => held.length === 1);
      location.hash = '#/standings';
      await until(() => shownPage() === 'standings');
      held[0]!();
      await pause(300);
    } finally { (c as { get: unknown }).get = real; }
    expect(location.hash).toBe('#/standings');
    const team = await until(() => $<HTMLAnchorElement>('main a[href^="#/club/"], main a[href^="#/roster/"]'));
    team.click();
    await until(() => shownPage() === 'club' || shownPage() === 'roster');
    const pl = await until(() => $<HTMLAnchorElement>('main a.plink'));
    const here = location.hash;
    pl.click();
    await until(() => shownPage() === 'player');
    expect(backLink().getAttribute('href')).toBe(here);
    await pause();
    backKey();
    await until(() => location.hash === here);
    await pause();
    backKey();
    await until(() => shownPage() === 'standings');
    await pause();
    backKey();
    await until(() => shownPage() === 'trades');
    expect(location.hash).toBe('#/trades/ANA');
  });
});

describe('the owner\'s pages', () => {
  it.each(['Advance', 'Tickers'])('finishing a page load keeps focus in %s if it was opened during the wait', async control => {
    await start();
    await newGame();
    const c = client();
    const real = c.get.bind(c);
    let waiting = false;
    let resume!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    (c as { get: unknown }).get = async (view: { kind: string }) => {
      if (view.kind === 'trades') {
        waiting = true;
        await gate;
      }
      return real(view as never);
    };
    try {
      location.hash = '#/trades';
      await until(() => waiting);
      if (control === 'Tickers') {
        const toggle = $<HTMLButtonElement>('.topbar .ticker-toggle')!;
        toggle.focus();
        toggle.click();
        const panel = $('#ticker-panel')!;
        expect(document.activeElement === panel).toBe(true);
        resume();
        await until(() => $('main .page-trades .tr-deal'));
        expect(document.activeElement === panel).toBe(true);
        panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(toggle);
        return;
      }
      const advance = $<HTMLDetailsElement>('.topbar .advance')!;
      const summary = advance.querySelector('summary')!;
      summary.click();
      const day = advance.querySelector<HTMLButtonElement>('[data-stop=day]')!;
      day.focus();
      expect(document.activeElement).toBe(day);
      resume();
      await until(() => $('main .page-trades .tr-deal'));
      expect(document.activeElement === day).toBe(true);
      expect(advance.open).toBe(true);
      day.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(advance.open).toBe(false);
      expect(document.activeElement).toBe(summary);
    } finally {
      resume();
      (c as { get: unknown }).get = real;
    }
  });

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
    const id = await scratchOnLines();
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
      const id = await scratchOnLines();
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
  it('keeps the sorted column and compact choice across Stats tabs', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played/.test($('.status')!.textContent ?? ''));
    location.hash = '#/stats/goalies';
    await until(() => $('.stats-out th[data-key="shutouts"] button'));
    $<HTMLButtonElement>('.stats-out th[data-key="shutouts"] button')!.click();
    await until(() => $('.stats-out th[data-key="shutouts"][aria-sort]'));
    $<HTMLButtonElement>('.st-compact')!.click();
    expect($('.stats-out.st-short th[data-key="shutouts"]')!.classList.contains('st-extra')).toBe(false);
    expect($('.stats-out.st-short th[data-key="gs"].st-extra')).not.toBeNull();
    location.hash = '#/stats/skaters';
    await until(() => $('.stats-out th[data-key="g"]'));
    expect($('.st-compact')!.getAttribute('aria-pressed')).toBe('true');
    $<HTMLButtonElement>('.st-compact')!.click();
    expect($('.stats-out.st-short')).toBeNull();
  });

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

/** Plays the user's team to the end of the final with the top-bar buttons. */
async function playToTheFinal(): Promise<void> {
  const idle = () => until(() => !$('.topbar')!.classList.contains('busy'));
  $<HTMLButtonElement>('.sim button[data-stop="seasonEnd"]')!.click();
  await until(() => /Played/.test($('.status')!.textContent ?? ''));
  await idle();
  $<HTMLButtonElement>('.sim button[data-stop="end"]')!.click();
  await until(() => $('.page-lottery, .page-draft, .page-offseason'), 60_000);
  await idle();
}

describe('the off-season', () => {
  it('opens on the lottery page when the final ends; the bar steps Draft lottery, Draft, Start 2027-28; the page holds the summer in order', async () => {
    await start();
    await newGame();
    await playToTheFinal();
    expect(location.hash).toBe('#/lottery');
    expect($('.sim [data-step]')!.getAttribute('aria-current')).toBe('page');
    // The top bar: one filled button, no sim buttons, the status; no way to start the season yet.
    expect($$('.sim button, .sim a').map((b) => b.textContent)).toEqual(['Draft lottery']);
    expect($('.sim [data-step]')!.classList.contains('primary')).toBe(true);
    expect($('.sim [data-start]')).toBeNull();
    (await until(() => $<HTMLButtonElement>('button[data-act="reveal-all"]'))).click();
    await until(() => $$('.sim a').map((b) => b.textContent).join() === 'Draft');
    expect($('.sim [data-start]')).toBeNull();
    // Every place turned over: the page's "Draft" goes to the Draft page.
    (await until(() => $<HTMLButtonElement>('button[data-act="to-draft"]'))).click();
    await until(() => $('.page-draft') && location.hash === '#/draft');
    expect($('.sim [data-step]')!.getAttribute('aria-current')).toBe('page');
    // The staff run the draft from its page; the bar then offers the season, and so does the page's band.
    (await until(() => $<HTMLButtonElement>('button[data-act="auto"]'))).click();
    const simEnd = await until(() => $<HTMLButtonElement>('button[data-act="sim-end"]'));
    await client().draftSim('end');
    await client().marketSim();
    simEnd.click();
    await until(() => $('.draft-bar [data-start]'));
    expect($$('.sim button').map((b) => b.textContent)).toEqual(['Start 2027-28']);
    location.hash = '#/offseason';
    await until(() => $$('.page-offseason h2').some((e) => e.textContent === 'New players'), 20_000);
    let o = await client().get({ kind: 'offseason' });
    expect($$('.sim button').map((b) => b.textContent)).toEqual(['Start 2027-28']);
    expect($('.sim button')!.classList.contains('primary')).toBe(true);
    expect($('.bar-date')!.textContent).toBe('OFF-SEASON');
    // The champion over the finalist as the headline.
    const head = $('.page-offseason h1')!.textContent!;
    expect(head).toContain(o.champion.name.split(' ').slice(-1)[0]!);
    expect(head).toContain(o.finalist.name.split(' ').slice(-1)[0]!);
    // The sections, in order, then the button again.
    // "Released" is drawn beside "Retired" only when somebody was released.
    // The lottery is turned over on the Draft page; the summer's rest is here once the draft is done.
    o = await client().get({ kind: 'offseason' });
    expect($$('.page-offseason h2').map((e) => e.textContent)).toEqual(['Awards', ...((o.moves?.trades.length ?? 0) > 0 ? ['Biggest trades'] : []), ...((o.moves?.signings.length ?? 0) > 0 ? ['Biggest signings'] : []), 'Your team', 'Draft class', 'Retired', ...((o.released ?? []).length > 0 ? ['Released'] : []), 'Risers', 'Fallers', 'New players', 'Re-signed', ...(o.signed.length > 0 ? ['Signed'] : []), ...(o.left.length > 0 ? ['Left'] : [])]);
    expect($$('.page-offseason .os-drafted tbody tr')).toHaveLength(o.drafted!.length);
    expect($$('.page-offseason .os-released tbody tr:not(.group)').length).toBe((o.released ?? []).length);
    expect($('.page-offseason')!.textContent).toContain(o.club.record);
    expect($('.page-offseason')!.textContent).toContain(o.club.rank);
    expect(o.club.rank).toMatch(/^\d+(st|nd|rd|th) [A-Za-z ]+$/);
    // Retired men: the user's team first, every name links to his page.
    const rows = $$('.page-offseason .os-retired tbody tr:not(.group)');
    expect(rows.length).toBe(o.retired.length);
    const shown = rows.map((r) => r.classList.contains('mine'));
    expect(shown.filter(Boolean)).toHaveLength(o.retired.filter((r) => r.mine).length);
    expect(shown).toEqual([...shown].sort((a, b) => Number(b) - Number(a)));
    expect($$('.page-offseason a.plink').filter((a) => a.closest('.os-drafted') === null).every((a) => /^#\/player\//.test(a.getAttribute('href')!))).toBe(true);
    expect($$('.page-offseason .os-risers li').length).toBe(o.risers.length);
    expect($$('.page-offseason .os-fallers li').length).toBe(o.fallers.length);
    expect($$('.page-offseason .os-rookies tbody tr').length).toBe(o.rookies.length);
    for (const r of o.resigned) expect($('.page-offseason .os-resigned')!.textContent).toContain(r.name);
    if (o.holes.length > 0) {
      expect($('.page-offseason .os-holes')!.textContent).toContain(o.holes[0]!);
      expect($('.page-offseason .os-holes a')!.getAttribute('href')).toBe('#/lines');
    } else expect($('.page-offseason .os-holes')).toBeNull();
    expect($$('.page-offseason button.primary').map((b) => b.textContent)).toEqual(['Start 2027-28']);
    expect($('.page-offseason')!.textContent).not.toMatch(/\bclub\b/i);
  });

  it('offers no way to sim: no selectable day on Home or the Calendar, no "Sim to"', async () => {
    await start();
    await newGame();
    await playToTheFinal();
    location.hash = '#/home';
    await until(() => $('.home-grid'));
    expect($$('.week button')).toHaveLength(0);
    expect($('.headline')!.getAttribute('href')).toBe('#/offseason');
    expect(document.body.textContent).not.toContain('Sim to');
    location.hash = '#/schedule';
    await until(() => $('.cal-grid'));
    expect($$('.cell.pickable')).toHaveLength(0);
    expect($('.cal-pick')).toBeNull();
    expect(document.body.textContent).not.toContain('Sim to');
    // Every page stays usable.
    for (const [hash, sel] of [['#/roster', '.page-roster table'], ['#/lines', '.lines .chip'], ['#/standings', '.standings'], ['#/stats', '.stats-out table']] as const) {
      location.hash = hash;
      await until(() => $(sel));
      expect(document.body.textContent).not.toContain('Something went wrong');
    }
  });

  it('Start 2027-28 on the Draft page begins the next season and goes Home: season 2027-28, a 0-0-0 record, the sim buttons back', async () => {
    await start();
    await newGame();
    await playToTheFinal();
    // The Draft page's band starts the season once the draft is done.
    (await until(() => $<HTMLButtonElement>('button[data-act="reveal-all"]'))).click();
    (await until(() => $<HTMLButtonElement>('button[data-act="to-draft"]'))).click();
    (await until(() => $<HTMLButtonElement>('button[data-act="auto"]'))).click();
    const simEnd = await until(() => $<HTMLButtonElement>('button[data-act="sim-end"]'));
    await client().draftSim('end');
    await client().marketSim();
    simEnd.click();
    (await until(() => $<HTMLButtonElement>('.draft-bar button[data-start]'))).click();
    await until(() => $('.home-grid') && location.hash === '#/home');
    await until(() => !$('.topbar')!.classList.contains('busy'));
    expect($('.season-tag')!.textContent).toBe('2027-28');
    expect($('.brand-rec')!.textContent).toBe('0-0-0, 0 pts');
    expect($('.brand-season')!.textContent).toBe('2027-28');
    expect($('.sim button[data-stop="day"]')).not.toBeNull();
    expect($('.sim button[data-start]')).toBeNull();
    expect((await client().get({ kind: 'summary' })).season).toBe('2027-28');
    // The real numbers are labelled by their own season, not "last season"; a man who played the season just closed has its sim line, then the Career row.
    const withReal = (await client().get({ kind: 'roster' })).rows.find((r) => r.position !== 'G' && r.gp === 0)!;
    location.hash = `#/player/${withReal.id}`;
    await until(() => $('.ratings') && $('.pl-id h1')?.textContent === withReal.name);
    expect($('.page-player')!.textContent).toContain('2025-26');
    expect($('.page-player')!.textContent).toContain('Career');
    expect($('.page-player')!.textContent).not.toContain('Last season');
    // The off-season page is not there outside the summer.
    location.hash = '#/offseason';
    await until(() => location.hash === '#/home');
  });
});

describe('the summer shows names, never ids', () => {
  const lone = (root: ParentNode) => [...root.querySelectorAll('td, .nm, .m, .plink, a, span')].filter((e) => /^\d{7}$/.test((e.textContent ?? '').trim()));
  it('after the final no Home, Stats or box-score cell is a bare id; a retired man\'s page draws', async () => {
    await start();
    await newGame();
    await playToTheFinal();
    const o = await client().get({ kind: 'offseason' });
    const home = await client().get({ kind: 'home' });
    location.hash = '#/home';
    await until(() => $('.home-grid'));
    expect(lone(document)).toHaveLength(0);
    for (const hash of ['#/stats', '#/stats/goalies']) {
      location.hash = hash;
      await until(() => $('.stats-out tbody tr'));
      expect(lone(document)).toHaveLength(0);
    }
    location.hash = `#/game/${home.last!.id}`;
    await until(() => $('.box-head'));
    expect(lone(document)).toHaveLength(0);
    const gone = o.retired.find((r) => r.mine) ?? o.retired[0]!;
    location.hash = `#/player/${gone.id}`;
    await until(() => $('.page-player .retired'));
    expect($('.page-player h1')!.textContent).toBe(gone.name);
    expect($('.page-player')!.textContent).toContain('Retired');
    expect(document.body.textContent).not.toContain('Something went wrong');
  });
});

describe('the trend marks', () => {
  it('a man who rose shows a green mark on the Team row and the player page; one who fell, a red one', async () => {
    await start();
    await newGame();
    const rows = (await client().get({ kind: 'roster' })).rows.filter((r) => r.potential !== null);
    const up = rows[0]!, down = rows[1]!;
    const st = loadFromJson(await client().get({ kind: 'save' }));
    const forced = { ...st, day: 50, trend: { day: 40, overall: { [up.id]: st.clubs.flatMap((c) => c.players).find((p) => p.id === up.id)!.overall - 3, [down.id]: st.clubs.flatMap((c) => c.players).find((p) => p.id === down.id)!.overall + 3 } } };
    await client().load(JSON.stringify(forced));
    location.hash = '#/roster';
    await until(() => $('.page-roster table'));
    const row = (id: string) => $(`.page-roster a.plink[href="#/player/${id}"]`)!.closest('tr')!;
    expect(row(up.id).querySelector('.trend.up')!.getAttribute('aria-label')).toBe('Rising');
    expect(row(down.id).querySelector('.trend.down')!.getAttribute('aria-label')).toBe('Falling');
    location.hash = `#/player/${down.id}`;
    await until(() => $('.pl-id h1')?.textContent === down.name);
    expect($('.pl-id .big-ovr .trend.down')!.getAttribute('aria-label')).toBe('Falling');
    location.hash = `#/player/${up.id}`;
    await until(() => $('.pl-id h1')?.textContent === up.name);
    expect($('.pl-id .big-ovr .trend.up')!.getAttribute('aria-label')).toBe('Rising');
  });
});

describe('potential on the pages', () => {
  const rowsOf = async () => (await client().get({ kind: 'roster' })).rows;

  it("a category's stars are white: no potential colour class, labelled with the star count", async () => {
    await start();
    await newGame();
    const r = (await rowsOf())[0]!;
    location.hash = `#/player/${r.id}`;
    await until(() => $('.ratings') && $('.pl-id h1')?.textContent === r.name);
    const heads = $$('.ratings .rhead .stars');
    expect(heads.length).toBeGreaterThan(0);
    for (const el of heads) {
      expect(el.getAttribute('aria-label')).toMatch(/^\d(\.5)? stars?$/);
      expect(el.className).not.toMatch(/pot-|locked/);
    }
  });

  it('a locked player\'s page has .pot.locked, grey stars and no certainty or range; a young one shows tier, certainty and range', async () => {
    await start();
    await newGame();
    const rows = await rowsOf();
    const locked = rows.find((r) => r.potential?.locked === true)!;
    const open = rows.find((r) => r.potential !== null && !r.potential.locked && r.potential.range !== null)!;
    location.hash = `#/player/${locked.id}`;
    await until(() => $('.ratings') && $('.pl-id h1')?.textContent === locked.name);
    const pot = $('.pl-id .pot')!;
    expect(pot.classList.contains('locked')).toBe(true);
    expect(pot.querySelector('.stars')!.getAttribute('aria-label')).toMatch(/^\d(\.5)? stars, locked$/);
    expect(pot.textContent).toContain(locked.potential!.tier);
    expect(pot.querySelector('.pot-sure')).toBeNull();
    expect(pot.querySelector('.pot-range')).toBeNull();
    expect($$('.rb-pot')).toHaveLength(0);
    location.hash = `#/player/${open.id}`;
    await until(() => $('.pl-id h1')?.textContent === open.name);
    const p2 = $('.pl-id .pot')!;
    expect(p2.classList.contains('locked')).toBe(false);
    expect(p2.querySelector('.pot-sure')!.textContent).toBe(open.potential!.sure!.toUpperCase());
    expect(p2.querySelector('.pot-range')!.textContent).toBe(`${open.potential!.range![0]}–${open.potential!.range![1]}`);
    // Two-part bars: an outline to the potential on attributes that can still grow.
    const pv = await client().get({ kind: 'player', id: open.id });
    const growing = pv.ratings.flatMap((g) => g.items).filter((i) => i.potential !== null).length;
    expect(growing).toBeGreaterThan(0);
    expect($$('.rb-pot')).toHaveLength(growing);
  });

  it('a Team row has a .pot cell labelled "N stars, certainty", the column sorts by stars, a locked man\'s stars are grey', async () => {
    await start();
    await newGame();
    location.hash = '#/roster';
    await until(() => $('.page-roster table'));
    const pot = $('.page-roster tbody tr:not(.group) .pot')!;
    expect(pot.getAttribute('aria-label')).toMatch(/^\d(\.5)? stars, (high|medium|low|locked)$/);
    expect($$('.page-roster tbody .pot.locked').length).toBeGreaterThan(0);
    const th = $('.page-roster th[data-key="pot"]')!;
    expect(th.previousElementSibling!.getAttribute('data-key')).toBe('ovr');
    th.querySelector('button')!.click();
    // The forwards: the rows before the second group heading (a sort reorders inside each group).
    const stars = () => {
      const rows = [...$$('.page-roster table')[0]!.querySelectorAll('tbody tr')];
      const end = rows.findIndex((r, i) => i > 0 && r.classList.contains('group'));
      return rows.slice(1, end).map((r) => Number(r.querySelector('.pot')!.getAttribute('aria-label')!.split(' ')[0]));
    };
    expect(stars().every((n, i, a) => i === 0 || n <= a[i - 1]!)).toBe(true);
    expect(stars()[0]).toBeGreaterThan(stars()[stars().length - 1]!);
  });

  it('a Lines chip carries the stars at the right end of the type line', async () => {
    await start();
    await newGame();
    location.hash = '#/lines';
    await until(() => $('.lines .chip'));
    const c = chip('forwards', 0, 0);
    expect(c.querySelector('.chip-sub .chip-pot')!.getAttribute('aria-label')).toMatch(/ stars, (high|medium|low|locked)$/);
    expect($('.chip-sub')!.lastElementChild!.classList.contains('chip-pot')).toBe(true);
  });

  it('a save with growth off draws none of it', async () => {
    await start();
    await newGame();
    const { newLeague } = await import('@hockey/league');
    await client().load(JSON.stringify(newLeague(FILE, 'VAN', 3)));
    location.hash = '#/roster';
    await until(() => $('.page-roster table'));
    expect($$('.pot')).toHaveLength(0);
    expect($('th[data-key="pot"]')).toBeNull();
    const id = (await rowsOf())[0]!.id;
    location.hash = `#/player/${id}`;
    await until(() => $('.ratings'));
    expect($('.pot')).toBeNull();
    expect($('.pl-id .trend')).toBeNull();
    expect($$('.rb-pot')).toHaveLength(0);
  });
});

describe('the player page back link', () => {
  const back = () => $<HTMLAnchorElement>('.page-player p.back a')!;
  const open = async (hash: string, sel: string) => { location.hash = hash; await until(() => $(sel)); };
  it('Back from Team preserves the profile origin, while choosing the same player on the roster starts there', async () => {
    await start();
    await newGame();
    location.hash = '#/lines';
    const player = await until(() => $<HTMLElement>('.slots-forwards .chip-name[data-go]'));
    player.click();
    const club = await until(() => $<HTMLAnchorElement>('.pl-facts .clink'));
    const href = location.hash;
    const team = club.getAttribute('href')!;
    expect(back().getAttribute('href')).toBe('#/lines');
    club.click();
    await until(() => $('.page-club'));
    history.back();
    await until(() => $('.page-player'));
    expect(location.hash).toBe(href);
    expect(back().getAttribute('href')).toBe('#/lines');
    $('.pl-facts .clink')!.click();
    const row = await until(() => $<HTMLAnchorElement>(`.page-club a[href="${href}"]`));
    row.click();
    await until(() => $('.page-player'));
    expect(back().getAttribute('href')).toBe(team);
  });

  it('native Back from the rights team keeps the original team’s Prospects return link', async () => {
    await start();
    await newGame();
    const source = '#/prospects/TOR';
    await open(source, '.page-prospects .c-name a.plink');
    $('.page-prospects .c-name a.plink')!.click();
    const name = await until(() => $<HTMLAnchorElement>('.page-prospects .pp-name a.plink'));
    const profile = name.hash;
    name.click();
    const rights = await until(() => $<HTMLAnchorElement>('.page-prospect a.pr-rights'));
    expect(rights.hash).toBe('#/club/TOR');
    expect($('.page-prospect p.back a')!.getAttribute('href')).toBe(source);
    rights.click();
    await until(() => $('.page-club'));
    history.back();
    const link = await until(() => $<HTMLAnchorElement>('.page-prospect p.back a'));
    expect(location.hash).toBe(profile);
    expect(link.hash).toBe(source);
    expect(link.textContent).toBe('‹ Prospects');
    link.click();
    await until(() => $('.page-prospects'));
    expect(location.hash).toBe(source);
    expect($<HTMLSelectElement>('#pr-team')!.value).toBe('TOR');
  });

  it('goes to the page he was opened from, labelled with its nav word, and keeps it from player to player', async () => {
    await start();
    await newGame();
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played/.test($('.status')!.textContent ?? ''));
    await open('#/roster', '.page-roster a.plink');
    const pl = $<HTMLAnchorElement>('.page-roster a.plink')!.getAttribute('href')!;
    const other = $$<HTMLAnchorElement>('.page-roster a.plink').map((a) => a.getAttribute('href')!).find((x) => x !== pl)!;
    const cases: [string, string, string][] = [['#/lines', '.lines .chip', 'Lineup'], ['#/roster', '.page-roster table', 'Roster'], ['#/stats', '.stats-out table', 'Stats'], ['#/club/TOR', '.page-club table', 'Roster'], ['#/home', '.home-grid', 'Home'], ['#/standings', '.page-standings', 'Standings']];
    for (const [hash, sel, label] of cases) {
      await open('#/tactics', '.tactic input');
      try { await open(hash, sel); } catch (e) { throw new Error(`${hash}: ${(e as Error).message}`); }
      await open(pl, '.page-player .ratings');
      expect(back().textContent).toBe(`‹ ${label}`);
      expect(back().getAttribute('href')).toBe(hash);
      const section = hash === '#/home' ? hash : hash === '#/lines' || hash === '#/roster' ? '#/lines' : '#/menu';
      for (const nav of ['.mast', '.bbar']) {
        expect($(nav + ' a[aria-current="page"]')?.getAttribute('href')).toBe(section);
      }
    }
    // Player to player: the origin stays.
    await open('#/stats', '.stats-out table');
    await open(pl, '.page-player .ratings');
    await open(other, '.page-player .ratings');
    expect(back().textContent).toBe('‹ Stats');
    expect(back().getAttribute('href')).toBe('#/stats');
  });
});

/** The skaters' Scratch / Dress button: the goalies' (a third goalie has one) sit in the goalie panel. */
const SK = '[data-group]:not([data-group="goalie"]) button[data-scratch]';
describe('scratching on the Lines page', () => {
  it('the Team table has no Dress column or Scratch button; the Lines page shows the button only when a bench chip is picked, a scratched man reads Dress, and each sends the same call', async () => {
    await start();
    await newGame();
    location.hash = '#/roster';
    await until(() => $('table.roster'));
    expect($$('table.roster thead th').map((t) => t.textContent)).not.toContain('Dress');
    expect($(SK)).toBeNull();
    location.hash = '#/lines';
    const chip = await until(() => $<HTMLButtonElement>('.chip[data-tray="forwards"]:not(.scratched)'));
    expect($(SK)).toBeNull();
    expect(document.body.textContent).not.toContain('Scratch or dress on the roster');
    const id = chip.dataset.player!;
    const sent: unknown[] = [];
    const c = client();
    const scratch = c.scratch.bind(c);
    c.scratch = ((p: string, out: boolean) => { sent.push([p, out]); return scratch(p, out); }) as typeof c.scratch;
    try {
      chip.click();
      const b = await until(() => $<HTMLButtonElement>(SK));
      expect(b.textContent).toBe('Scratch');
      expect(b.dataset.scratch).toBe(id);
      b.click();
      await until(() => /scratched\./.test($('.status')!.textContent ?? ''));
      expect(sent).toEqual([[id, true]]);
      await until(() => $(`.chip[data-tray="forwards"][data-player="${id}"].scratched`));
      expect($(SK)).toBeNull();
      // Picked again, he reads Dress; it sends the opposite and the status says he is available.
      $<HTMLButtonElement>(`.chip[data-tray="forwards"][data-player="${id}"]`)!.click();
      const d = await until(() => $<HTMLButtonElement>(SK));
      expect(d.textContent).toBe('Dress');
      d.click();
      await until(() => /is available again/.test($('.status')!.textContent ?? ''));
      expect(sent).toEqual([[id, true], [id, false]]);
      await until(() => $(`.chip[data-tray="forwards"][data-player="${id}"]:not(.scratched)`));
    } finally {
      c.scratch = scratch;
    }
  });
});

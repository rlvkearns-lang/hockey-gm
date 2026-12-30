/** The Lines page's chips: the numbers row, the Stats / Contract switch, the swipe, the age. Booted in jsdom like boot.test.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';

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
const chip = (g: string, u: number, k: number) => $<HTMLButtonElement>(`.chip[data-group="${g}"][data-unit="${u}"][data-slot="${k}"]`)!;
const last = (c: Element) => c.querySelector('.chip-last')!.textContent!;

async function open(weeks = 1): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: () => { throw new Error('Worker is blocked'); } });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
  for (let i = 0; i < weeks; i++) await client().sim('week');
  location.hash = '#/lines';
  await until(() => $('.lines .chip'));
}

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  try { localStorage.clear(); } catch { /* none */ }
});
afterEach(() => { stop?.(); stop = null; vi.restoreAllMocks(); });

function touch(el: Element, type: 'touchstart' | 'touchend', x: number, y = 100, at = 0): void {
  const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown[]; changedTouches: unknown[] };
  Object.defineProperty(e, 'timeStamp', { value: at });
  const t = { clientX: x, clientY: y, identifier: 1, target: el };
  e.changedTouches = [t];
  e.touches = type === 'touchend' ? [] : [t];
  el.dispatchEvent(e);
}
/** A flick: touchstart at x0, touchend at x1 after `ms`. */
function flick(el: Element, x0: number, x1: number, ms: number, y1 = 100): void {
  touch(el, 'touchstart', x0, 100, 5000);
  touch(el, 'touchend', x1, y1, 5000 + ms);
}

describe('Lineup portraits', () => {
  it('matches skaters, reserves and goalies to NHL identities and keeps the crest on failure', async () => {
    await open(0);
    const view = await client().get({ kind: 'lines' });
    const players = [...view.skaters, ...view.goalies];
    const cards = $$('.even-board .chip:not(.rotate)');
    expect(cards.length).toBeGreaterThan(20);
    expect($('.rotate .line-portrait')).toBeNull();
    for (const card of cards) {
      const id = card.dataset.player || card.dataset.goalie;
      const player = players.find(p => p.id === id)!;
      const frame = card.querySelector('.line-portrait')!;
      const photo = frame.querySelector<HTMLImageElement>('img:not(.logo)')!;
      expect(player.nhlId).toBeGreaterThan(0);
      expect(photo.src).toBe('https://assets.nhle.com/mugs/nhl/latest/' + player.nhlId + '.png');
      expect(photo.draggable).toBe(false);
      expect(frame.querySelector('[data-team-logo="VAN"]')).not.toBeNull();
      const success = Boolean(card.dataset.goalie);
      photo.dispatchEvent(new Event(success ? 'load' : 'error'));
      expect(frame.childElementCount).toBe(1);
      expect(frame.contains(photo)).toBe(success);
      expect(frame.querySelector('.logo') !== null).toBe(!success);
    }
  });
});

describe('the numbers on a Lines chip', () => {
  it('a skater\'s last row reads N GP · N G · N A · N P, a goalie\'s N GP · N W · .917, and the first row no longer has pts', async () => {
    await open();
    const v = await client().get({ kind: 'lines' });
    const c = chip('forwards', 0, 0);
    const o = v.skaters.find((x) => x.id === c.dataset.player)!;
    expect(last(c)).toBe(`${o.gp} GP · ${o.g} G · ${o.a} A · ${o.g + o.a} P`);
    expect(c.querySelector('.chip-meta')!.textContent).not.toMatch(/pts/);
    const gk = $$('.goalie-chip[data-goalie]').find((b) => b.dataset.goalie !== '')!;
    const go = v.goalies.find((x) => x.id === gk.dataset.goalie)!;
    expect(last(gk)).toBe(`${go.gp} GP · ${go.wins} W${go.svPct === '' ? '' : ` · ${go.svPct}`}`);
    expect(gk.querySelector('.chip-meta')!.textContent).not.toMatch(/\d-\d-\d|\./);
  });
  it('trays show the same row', async () => {
    await open();
    expect($$('.tray .chip').length).toBeGreaterThan(0);
    for (const t of $$('.tray .chip')) expect(last(t)).toMatch(/^\d+ GP · \d+ G · \d+ A · \d+ P$|^\d+ GP · \d+ W/);
  });
  it('the aria-label names what is on screen', async () => {
    await open();
    expect(chip('forwards', 0, 0).getAttribute('aria-label')).toMatch(/, \d+ GP, \d+ G, \d+ A, \d+ P$/);
  });
});

describe('a name on a chip', () => {
  it('opens his page when nothing is picked up; with a chip picked up a click on a name puts it down there instead', async () => {
    await open();
    const a = chip('forwards', 0, 0), b = chip('forwards', 1, 0);
    const idA = a.dataset.player!, idB = b.dataset.player!;
    // Picked up by the rest of the chip, put down on another man's name: the two swap, the page stays.
    a.querySelector<HTMLElement>('.chip-last')!.click();
    expect(chip('forwards', 0, 0).classList.contains('picked')).toBe(true);
    chip('forwards', 1, 0).querySelector<HTMLElement>('.chip-name')!.click();
    await until(() => chip('forwards', 0, 0).dataset.player === idB);
    expect(chip('forwards', 1, 0).dataset.player).toBe(idA);
    expect(location.hash).toBe('#/lines');
    // Nothing picked up: his name opens his page.
    await until(() => !document.querySelector('.chip.picked'));
    chip('forwards', 0, 0).querySelector<HTMLElement>('.chip-name')!.click();
    expect(location.hash).toBe(`#/player/${encodeURIComponent(idB)}`);
  });
});

describe('the age on a chip', () => {
  it('the first row ends with the age on both sides, and the aria-label says age N, trays included', async () => {
    await open();
    const v = await client().get({ kind: 'lines' });
    for (const side of ['Stats', 'Contract']) {
      [...document.querySelectorAll<HTMLElement>('.chips-switch button')].find((b) => b.textContent === side)!.click();
      const chips = $$('.chip[data-player]');
      expect(chips.length).toBeGreaterThan(20);
      for (const c of chips) {
        const o = [...v.skaters, ...v.goalies].find((x) => x.id === c.dataset.player)!;
        expect(c.querySelector('.chip-meta')!.textContent).toBe(`${o.position} ${o.overall} · ${o.shoots} · ${o.age}y`);
        expect(c.getAttribute('aria-label')).toContain(`age ${o.age}`);
      }
    }
  });
});

describe('the Stats / Contract switch', () => {
  const sw = () => $('.chips-switch')!;
  const btn = (label: string) => [...sw().querySelectorAll('button')].find((b) => b.textContent === label)!;

  it('is a labelled group of two buttons, Stats pressed to begin with', async () => {
    await open();
    expect(sw().getAttribute('role')).toBe('group');
    expect(sw().getAttribute('aria-label')).toBe('Chip shows');
    expect(btn('Stats').getAttribute('aria-pressed')).toBe('true');
    expect(btn('Contract').getAttribute('aria-pressed')).toBe('false');
    expect($('.page-head')!.contains(sw())).toBe(true);
  });
  it('Contract flips every chip, trays included: the last row starts with $, and the aria-label follows', async () => {
    await open();
    btn('Contract').click();
    expect(btn('Contract').getAttribute('aria-pressed')).toBe('true');
    expect(btn('Stats').getAttribute('aria-pressed')).toBe('false');
    const all = $$('.chip[data-player]');
    expect(all.length).toBeGreaterThan(20);
    for (const c of all) expect(last(c)).toMatch(/^(\$\d+(\.\d)?[MK] · \d+ yrs? · [UR]FA|—)$/);
    expect(last(chip('forwards', 0, 0))).toMatch(/^\$/);
    expect(chip('forwards', 0, 0).getAttribute('aria-label')).toMatch(/, \$[\d.]+[MK], \d+ yrs?, [UR]FA$/);
    expect($$('.tray .chip').some((c) => /^\$/.test(last(c)))).toBe(true);
    btn('Stats').click();
    expect(last(chip('forwards', 0, 0))).toMatch(/GP/);
  });
  it('says 1 yr, not 1 yrs', async () => {
    await open();
    btn('Contract').click();
    const v = await client().get({ kind: 'lines' });
    const one = v.skaters.find((o) => o.contract !== null && o.contract.yearsLeft === 1)!;
    expect(last($(`.chip[data-player="${one.id}"]`)!)).toMatch(/ · 1 yr · /);
  });
  it('the choice is kept in localStorage, survives a redraw and a new visit', async () => {
    await open();
    btn('Contract').click();
    expect(localStorage.getItem('hockey-gm.chips')).toBe('contract');
    chip('forwards', 0, 0).click(); // a pick-up redraws the page
    expect(last(chip('forwards', 0, 1))).toMatch(/^\$|^—$/);
    stop?.();
    await open(0);
    expect(btn('Contract').getAttribute('aria-pressed')).toBe('true');
    expect(last(chip('forwards', 0, 0))).toMatch(/^\$|^—$/);
  });
  it('with localStorage throwing the page still draws, on Stats, and the switch still works', async () => {
    const boom = () => { throw new Error('blocked'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    await open();
    expect(last(chip('forwards', 0, 0))).toMatch(/GP/);
    btn('Contract').click();
    expect(last(chip('forwards', 0, 0))).toMatch(/^\$|^—$/);
  });
});

describe('the swipe', () => {
  const side = () => [...document.querySelectorAll('.chips-switch button')].find((b) => b.getAttribute('aria-pressed') === 'true')!.textContent;
  it('a quick sideways flick, either way, flips the side and picks nothing up', async () => {
    await open();
    flick(chip('forwards', 0, 0), 100, 190, 150);
    expect(side()).toBe('Contract');
    expect($$('.chip.picked')).toHaveLength(0);
    flick(chip('forwards', 0, 1), 190, 100, 150);
    expect(side()).toBe('Stats');
  });
  it('a flick that ends on a chip does not also click it', async () => {
    await open();
    const c = chip('forwards', 0, 0);
    flick(c, 100, 190, 150);
    c.click();
    expect($$('.chip.picked')).toHaveLength(0);
  });
  it('a touch held past the hold time, a short move, and a vertical one do not flip', async () => {
    await open();
    flick(chip('forwards', 0, 0), 100, 190, 300);
    flick(chip('forwards', 0, 0), 100, 140, 100);
    flick(chip('forwards', 0, 0), 100, 190, 100, 250);
    expect(side()).toBe('Stats');
  });
});

describe('Lineup overview', () => {
  it('keeps the same overall on both sides of each card and across team, player and trade views', async () => {
    await open(0);
    const roster = await client().get({ kind: 'roster' });
    const trades = await client().get({ kind: 'trades', with: null });
    const ratings = new Map(roster.rows.map(r => [r.id, r.overall]));
    for (const row of trades.mine.players) {
      expect(row.asset.kind).toBe('player');
      if (row.asset.kind === 'player') expect(row.player!.ovr).toBe(ratings.get(row.asset.id));
    }
    const goalie = $('.goalie-chip[data-goalie]:not([data-goalie=""])')!.dataset.goalie!;
    for (const id of [chip('forwards', 0, 0).dataset.player!, chip('defence', 0, 0).dataset.player!, goalie]) {
      expect((await client().get({ kind: 'player', id })).overall).toBe(ratings.get(id));
      expect((await client().get({ kind: 'playerCard', id })).overall).toBe(ratings.get(id));
    }
    for (const expanded of [false, true]) {
      if (expanded) $('.line-details')!.click();
      for (const button of $$('.chips-switch button')) {
        button.click();
        const cards = $$('.chip[data-player]:not([data-player=""]), .goalie-chip[data-goalie]:not([data-goalie=""])');
        expect(cards.length).toBeGreaterThan(20);
        for (const card of cards) {
          const id = card.dataset.player ?? card.dataset.goalie!;
          expect(card.querySelector('.chip-meta strong')!.textContent).toBe(String(ratings.get(id)));
          expect(card.querySelectorAll('.line-readout > :not([aria-hidden])')).toHaveLength(1);
          expect(card.querySelector('.line-readout > [aria-hidden=true]')).not.toBeNull();
          expect(card.querySelector('.chip-last')!.closest('[aria-hidden=true]')).toBeNull();
        }
      }
    }
  });

  it('keeps Details in the toolbar when a unit already shows full names', async () => {
    await open(0);
    const details = $<HTMLButtonElement>('.line-details')!;
    details.click();
    for (const unit of $$('.lines-bar .profile-nav button')) {
      unit.click();
      expect($('.line-details')).toBe(details);
      expect(details.hidden).toBe(false);
      expect(details.disabled).toBe(!['Even strength', 'All'].includes(unit.getAttribute('aria-label')!));
      expectDetails(true);
    }
  });

  async function revisitLineup(): Promise<void> {
    location.hash = '#/home';
    await until(() => $('.home-grid'));
    location.hash = '#/lines';
    await until(() => $('.lines .chip'));
  }

  function expectDetails(on: boolean): void {
    expect($('.line-details')!.getAttribute('aria-pressed')).toBe(String(on));
    expect($('.lines')!.classList.contains('compact-lines')).toBe(!on);
  }

  it('remembers Details after leaving Lineup, advancing a week and reopening the game', async () => {
    await open(0);
    expectDetails(false);
    $('.line-details')!.click();
    await revisitLineup();
    expectDetails(true);

    const before = $('.line-details')!;
    $('.advance summary')!.click();
    $('.advance button[data-stop="week"]')!.click();
    await until(() => !before.isConnected && $('.lines .chip'));
    expectDetails(true);

    stop?.();
    await open(0);
    expectDetails(true);
    $('.line-details')!.click();
    await revisitLineup();
    expectDetails(false);
  });

  it('keeps Details for the session even when browser storage is blocked', async () => {
    await open(0);
    const blocked = () => { throw new Error('storage blocked'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    $('.line-details')!.click();
    await revisitLineup();
    expectDetails(true);
  });

  it('keeps each compact unit switch accessible and updates coach reset after a lock', async () => {
    await open(0);
    const units = $$<HTMLButtonElement>('.lines-bar .profile-nav button');
    expect(units.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Even strength', 'Power play', 'Penalty kill', 'Scratches', 'Overtime', 'All',
    ]);
    // Start on All and finish back on Even strength so each click changes views.
    for (const b of units.slice().reverse()) {
      b.click();
      expect(document.activeElement).toBe(b);
      expect(units.filter((u) => u.getAttribute('aria-pressed') === 'true')).toEqual([b]);
    }
    const reset = $<HTMLButtonElement>('#all-coach')!;
    const lock = () => $('button.lock[data-lock-group="forwards"][data-lock-unit="0"][data-lock-slot="0"]')!;
    expect(reset.disabled).toBe(true);
    lock().click();
    await until(() => lock().getAttribute('aria-pressed') === 'true');
    expect(reset.disabled).toBe(false);
    reset.click();
    await until(() => lock().getAttribute('aria-pressed') === 'false');
    expect(reset.disabled).toBe(true);
  });

  it('keeps the picked slot while switching to full details and shows only the supplied goalie roles', async () => {
    await open();
    const v = await client().get({ kind: 'lines' });
    const first = () => chip('forwards', 0, 0);
    const name = v.skaters.find((o) => o.id === first().dataset.player)!.name;
    expect(first().querySelector('.chip-name')!.getAttribute('title')).toBe(name);
    first().click();
    $('.line-details')!.click();
    expect(first().getAttribute('aria-pressed')).toBe('true');
    expect(first().querySelector('.chip-name')!.textContent).toBe(name);
    expect($('.lines')!.classList.contains('compact-lines')).toBe(false);
    const role = (id: string) => $(`[data-goalie="${id}"] .keeper-role`)?.textContent;
    expect(role(v.goalie.starter)).toBe('Starter');
    const backup = v.goalie.backup!;
    expect(role(backup)).toBe('Backup');
    $(`[data-goalie="${backup}"]`)!.click();
    await until(() => role(backup) === 'Starter');
    expect(role(v.goalie.starter)).toBeUndefined();
  });

  it('links scratched players and dresses them using the existing scratch action', async () => {
    await open();
    const spare = $('.chip[data-tray="forwards"]:not(.scratched)')!;
    const id = spare.dataset.player!;
    spare.click();
    $('.tray-scratch')!.click();
    const out = () => $(`.chip.scratched[data-player="${id}"]`);
    await until(out);
    $$('.lines-bar .profile-nav button').find((b) => b.textContent === 'Scratches')!.click();
    const dress = $(`.scratch-row [data-scratch="${id}"]`)!;
    expect(dress.closest('.scratch-row')!.querySelector('a')!.hash).toBe(`#/player/${encodeURIComponent(id)}`);
    dress.click();
    await until(() => $(`.chip[data-tray="forwards"][data-player="${id}"]:not(.scratched)`));
    expect((await client().get({ kind: 'lines' })).skaters.find((o) => o.id === id)!.scratched).toBe(false);
  });
});

/** A held Lineup chip on a phone: still for 650 ms it is put down and the player card shows; a drag or a tap is what it was. Booted in jsdom like lines-chip.test.ts. */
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
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const $ = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const chip = (g: string, u: number, k: number) => $<HTMLButtonElement>(`.chip[data-group="${g}"][data-unit="${u}"][data-slot="${k}"]`)!;
const cardName = () => $('.pc-card .pc-name')?.textContent ?? null;
const lineup = () => [...document.querySelectorAll<HTMLElement>('.group[data-group=forwards] .chip[data-slot]')].map((c) => c.dataset.player ?? '');

async function open(): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: () => { throw new Error('Worker is blocked'); } });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
  await client().sim('week');
  location.hash = '#/lines';
  await until(() => $('.lines .chip'));
}
beforeEach(() => {
  window.scrollTo = () => {};
  document.elementFromPoint = () => null;
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  try { localStorage.clear(); } catch { /* none */ }
});
afterEach(() => { stop?.(); stop = null; vi.restoreAllMocks(); });

function pointer(el: Element, type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', x: number, y: number): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, button: 0 });
  el.dispatchEvent(e);
}
function touch(el: Element, type: 'touchstart' | 'touchmove' | 'touchend', x: number, y: number): Event {
  const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown[]; changedTouches: unknown[] };
  const t = { clientX: x, clientY: y, identifier: 1, target: el };
  e.changedTouches = [t];
  e.touches = type === 'touchend' ? [] : [t];
  el.dispatchEvent(e);
  return e;
}
const press = (el: Element, x = 40, y = 40) => { pointer(el, 'pointerdown', x, y); touch(el, 'touchstart', x, y); };
const lift = (el: Element, x = 40, y = 40) => { pointer(el, 'pointerup', x, y); touch(el, 'touchend', x, y); };

describe('a finger held on a Lineup chip', () => {
  it('still for 650 ms: nothing picked up, nothing swapped, the card of that chip shows, and it stays after the lift', async () => {
    await open();
    const c = chip('forwards', 1, 0), id = c.dataset.player!, before = lineup();
    const name = $(`.chip[data-player="${id}"] .chip-name`)?.textContent ?? '';
    press(c);
    await wait(400);
    expect(c.classList.contains('dragging')).toBe(true);
    expect(cardName()).toBeNull();
    await wait(450);
    expect(c.classList.contains('dragging')).toBe(false);
    expect(document.body.classList.contains('chip-dragging')).toBe(false);
    expect($('.chip.picked')).toBeNull();
    await until(() => cardName() !== null, 2000);
    expect(cardName()).toContain(name.split(' ').pop()!);
    const end = touch(c, 'touchend', 40, 40);
    pointer(c, 'pointerup', 40, 40);
    expect(end.defaultPrevented).toBe(true);
    // The mouse events a phone makes after a lift (the page may have been redrawn) do not bring up another man's card.
    const other = chip('forwards', 1, 1);
    other.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    other.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    await wait(500);
    expect(cardName()).toContain(name.split(' ').pop()!);
    expect($('.chip.picked')).toBeNull();
    expect(lineup()).toEqual(before);
  });

  it('moving past the slop before 650 ms is a drag: no card, and the drop swaps', async () => {
    await open();
    const a = chip('forwards', 1, 0), b = chip('forwards', 1, 1), before = lineup();
    document.elementFromPoint = () => b;
    press(a);
    await wait(320);
    expect(a.classList.contains('dragging')).toBe(true);
    pointer(a, 'pointermove', 90, 90);
    await wait(500);
    expect(cardName()).toBeNull();
    pointer(a, 'pointerup', 90, 90);
    lift(a, 90, 90);
    await wait(300);
    await until(() => lineup()[3] !== before[3], 3000);
    expect(lineup().slice(3, 5)).toEqual([before[4], before[3]]);
    expect(cardName()).toBeNull();
  });

  it('a drag lifted over nothing redraws the page: the mouse events that follow, long after the press began, bring up no card', async () => {
    await open();
    const a = chip('forwards', 1, 0);
    press(a);
    await wait(320);
    pointer(a, 'pointermove', 60, 60);
    await wait(500);
    pointer(a, 'pointerup', 60, 60); // the page is redrawn here: the old chip leaves it, so its touchend never reaches the document
    const other = chip('forwards', 1, 1);
    other.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await wait(700);
    expect(cardName()).toBeNull();
  });

  it('a long-press menu is refused, and a cancel while held (the browser took the gesture) leaves nothing picked up and no card', async () => {
    await open();
    const a = chip('forwards', 1, 0);
    press(a);
    await wait(400);
    const menu = new Event('contextmenu', { bubbles: true, cancelable: true });
    a.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    pointer(a, 'pointercancel', 40, 40);
    touch(a, 'touchend', 40, 40);
    await wait(800);
    expect($('.chip.dragging, .chip.picked, body.chip-dragging')).toBeNull();
    expect(cardName()).toBeNull();
  });

  it('a short tap and a cancel show no card and leave nothing picked up', async () => {
    await open();
    const a = chip('forwards', 1, 0);
    press(a);
    await wait(100);
    lift(a);
    await wait(800);
    expect(cardName()).toBeNull();
    press(a);
    await wait(400);
    pointer(a, 'pointercancel', 40, 40);
    touch(a, 'touchend', 40, 40);
    await wait(500);
    expect(a.classList.contains('dragging')).toBe(false);
    expect($('.chip.dragging, body.chip-dragging')).toBeNull();
    expect(cardName()).toBeNull();
  });

  const click = (el: Element) => { const e = new MouseEvent('click', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };
  const hold650 = async (el: Element) => { press(el); await wait(750); lift(el); };

  it('the lift after a hold is not a tap even when another chip is picked up (no card can show): the picked one stays picked and nothing swaps', async () => {
    await open();
    chip('forwards', 0, 0).click();
    const picked = () => $('.chip.picked')?.dataset.player;
    const first = picked();
    expect(first).toBeTruthy();
    const before = lineup(), b = chip('forwards', 1, 1);
    const held: (string | undefined)[] = [];
    document.addEventListener('chip-hold', (e) => held.push((e.target as HTMLElement).dataset.player), { once: true });
    await hold650(b);
    expect(held).toEqual([b.dataset.player]);
    click(b);
    await wait(50);
    expect(lineup()).toEqual(before);
    expect(picked()).toBe(first);
  });

  it('the card not drawn yet: hold, lift, click picks nothing up', async () => {
    await open();
    document.body.append(Object.assign(document.createElement('div'), { className: 'topbar busy' })); // no card can draw
    const before = lineup(), b = chip('forwards', 1, 1);
    await hold650(b);
    expect(cardName()).toBeNull();
    click(b);
    await wait(50);
    expect($('.chip.picked')).toBeNull();
    expect(lineup()).toEqual(before);
  });

  it('a tap 500 ms after such a lift works as before', async () => {
    await open();
    document.body.append(Object.assign(document.createElement('div'), { className: 'topbar busy' })); // no card: only the page's own suppression is in play
    const b = chip('forwards', 1, 1);
    await hold650(b);
    await wait(500);
    click(chip('forwards', 1, 1));
    await wait(50);
    expect($('.chip.picked')).not.toBeNull();
  });

  it('a hold on an empty slot shows no card', async () => {
    await open();
    const empty = [...document.querySelectorAll<HTMLButtonElement>('.chip[data-slot]')].find((c) => !c.dataset.player);
    if (empty === undefined) return; // every slot is filled in this league: nothing to hold
    press(empty);
    await wait(800);
    expect(cardName()).toBeNull();
  });

  it('a hold on a Starting goalie chip still shows his card at 500 ms', async () => {
    await open();
    const g = [...document.querySelectorAll<HTMLElement>('.chip[data-goalie]')].find((c) => c.dataset.goalie)!;
    press(g);
    await wait(700);
    expect(cardName()).not.toBeNull();
  });
});

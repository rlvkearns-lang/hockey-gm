/** Handedness on the Lineup chips and the hover card, and the hover card on the Starting goalie chips. Booted in jsdom like lines-chip.test.ts. */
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
const meta = (c: Element) => c.querySelector('.chip-meta')!.textContent!;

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
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  try { localStorage.clear(); } catch { /* none */ }
});
afterEach(() => { stop?.(); stop = null; vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the hand on a Lineup chip', () => {
  it('the first row reads position, overall, hand, age; the hand says which side; both faces', async () => {
    await open();
    const v = await client().get({ kind: 'lines' });
    const check = () => {
      const skaters = $$('.chip[data-player]').filter((c) => c.dataset.player !== '');
      expect(skaters.length).toBeGreaterThan(10);
      for (const c of skaters) {
        const o = v.skaters.find((x) => x.id === c.dataset.player)!;
        expect(meta(c)).toBe(`${o.position} ${o.overall} · ${o.shoots} · ${o.age}y`);
        const hand = c.querySelector('.chip-meta [title]')!;
        expect(hand.textContent).toBe(o.shoots);
        expect(hand.getAttribute('title')).toBe(o.shoots === 'L' ? 'Shoots left' : 'Shoots right');
        expect(hand.getAttribute('aria-label')).toBe(hand.getAttribute('title'));
        expect(c.getAttribute('aria-label')).toContain(hand.getAttribute('title'));
      }
    };
    check();
    expect(v.skaters.some((o) => o.shoots === 'L') && v.skaters.some((o) => o.shoots === 'R')).toBe(true);
    $$<HTMLButtonElement>('.chips-switch button').find((b) => /contract/i.test(b.textContent!))!.click();
    await until(() => $('.chip-last')?.textContent?.includes('$'));
    check();
  });

  it('a goalie\'s chip says Catches left or right, from catches', async () => {
    await open();
    const v = await client().get({ kind: 'lines' });
    const gk = $$('.goalie-chip').filter((b) => b.dataset.goalie !== '');
    expect(gk.length).toBeGreaterThan(1);
    for (const c of gk) {
      const o = v.goalies.find((x) => x.id === c.dataset.goalie)!;
      expect(meta(c)).toBe(`G ${o.overall} · ${o.shoots} · ${o.age}y`);
      expect(c.querySelector('.chip-meta [title]')!.getAttribute('title')).toBe(o.shoots === 'L' ? 'Catches left' : 'Catches right');
    }
  });
});

describe('the card on the Starting goalie chips', () => {
  const touch = (el: Element, type: 'touchstart' | 'touchend'): void => {
    const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown[]; changedTouches: unknown[] };
    const t = { clientX: 50, clientY: 50, identifier: 1, target: el };
    e.changedTouches = [t];
    e.touches = type === 'touchend' ? [] : [t];
    el.dispatchEvent(e);
  };
  const asked = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => c[0] as { kind: string; id?: string }).filter((v) => v.kind === 'playerCard');

  it('hover asks for that goalie; Coach rotates asks for nothing; a click still chooses the starter', async () => {
    await open();
    const gk = $$('.goalie-chip').filter((b) => b.dataset.goalie !== '')[1]!;
    const rotate = $<HTMLElement>('.goalie-chip[data-goalie=""]')!;
    const get = vi.spyOn(client(), 'get');
    const set = vi.spyOn(client(), 'setClub');
    // Real timers: the page's own client waits on timers too, so a fake clock would leave the answer pending.
    rotate.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 700));
    expect(asked(get)).toHaveLength(0);
    rotate.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    gk.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await until(() => asked(get).length > 0);
    expect(asked(get)).toEqual([{ kind: 'playerCard', id: gk.dataset.goalie }]);
    await until(() => $('.pc-card'));
    gk.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, buttons: 1 }));
    gk.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    gk.click();
    expect(set).toHaveBeenCalledWith('VAN', { goalie: gk.dataset.goalie });
  });

  it('press and hold shows the card and does not choose the starter; a tap still does', async () => {
    await open();
    const gk = $$('.goalie-chip').filter((b) => b.dataset.goalie !== '')[1]!;
    const get = vi.spyOn(client(), 'get');
    const set = vi.spyOn(client(), 'setClub');
    touch(gk, 'touchstart');
    await until(() => asked(get).length > 0);
    expect(asked(get)).toEqual([{ kind: 'playerCard', id: gk.dataset.goalie }]);
    await until(() => $('.pc-card'));
    touch(gk, 'touchend');
    gk.click();
    expect(set).not.toHaveBeenCalled();
    touch(gk, 'touchstart'); touch(gk, 'touchend');
    gk.click();
    expect(set).toHaveBeenCalledWith('VAN', { goalie: gk.dataset.goalie });
  });
});

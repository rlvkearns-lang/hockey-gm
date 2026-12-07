/** Side task 3: a rating category's heading shows how its number and stars changed at the last growth step (30 days). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile, type LeagueState } from '@hockey/league';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { boot } from './boot';
import { client } from './client';
import { stars } from './ui/dom';
import type { PlayerView } from './protocol';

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
beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; });

async function start(): Promise<LeagueState> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: () => { throw new Error('Worker is blocked'); } });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
  return newLeague(FILE, 'VAN', 3, { growth: true });
}
async function load(st: LeagueState, day: number, id: string, before: (number | undefined)[] | null): Promise<PlayerView> {
  const trend = { day: 40, overall: {}, ...(before === null ? {} : { attrs: { [id]: before } }) };
  await client().load(JSON.stringify({ ...st, day, trend }));
  return (await client().get({ kind: 'player', id })) as PlayerView;
}
const nowOf = (st: LeagueState, id: string, keys: readonly string[], goalie: boolean): number[] => {
  const p = st.clubs.flatMap((c) => c.players).find((q) => q.id === id)!;
  return keys.map((k) => (goalie ? (p.goalie as unknown as Record<string, number>)[k]! : (p.attrs as unknown as Record<string, number>)[k]!));
};
/** Every attribute `d` lower before the step (so the player rose by d everywhere). */
const lowered = (now: number[], d: number) => now.map((x) => x - d);
const heading = (name: string): HTMLElement => [...document.querySelectorAll<HTMLElement>('.rgroup')].find((g) => g.querySelector('h2 .rname')!.textContent === name)!.querySelector('h2')!;

/** Each of the five places as the overlays it holds: "full", "half", "half+right-gain" ... */
const placesOf = (el: Element): string[] => [...el.querySelectorAll(':scope > .st')].map((st) => [...st.querySelectorAll(':scope > .on')].map((o) => [...o.classList].filter((c) => c !== 'on').join('-')).join('+'));
const hasMarkText = (el: Element) => /[▲▼]/.test(el.textContent ?? '');

describe('stars with a change drawn in them', () => {
  const was = (from: number, to: number) => placesOf(stars(to, { change: { from, to } }));
  it('3 to 3½: three normal stars, the fourth star\'s left half green', () => {
    expect(was(3, 3.5)).toEqual(['full', 'full', 'full', 'half-gain', '']);
  });
  it('2½ to 3½: the third star\'s right half and the fourth\'s left half green', () => {
    expect(was(2.5, 3.5)).toEqual(['full', 'full', 'half+half-right-gain', 'half-gain', '']);
  });
  it('3½ to 3: the fourth star\'s left half stays, red', () => {
    expect(was(3.5, 3)).toEqual(['full', 'full', 'full', 'half-loss', '']);
  });
  it('4 to 3: the fourth star whole and red', () => {
    expect(was(4, 3)).toEqual(['full', 'full', 'full', 'full-loss', '']);
  });
  it('no change, or no change option: exactly what stars() draws', () => {
    expect(stars(3.5, { change: { from: 3.5, to: 3.5 } }).outerHTML).toBe(stars(3.5).outerHTML);
  });
  it('a label that says the change', () => {
    expect(stars(3.5, { change: { from: 3, to: 3.5 } }).getAttribute('aria-label')).toBe('3½ stars, up half a star');
    expect(stars(3, { change: { from: 4, to: 3 } }).getAttribute('aria-label')).toBe('3 stars, down 1 star');
    expect(stars(4.5, { change: { from: 3, to: 4.5 } }).getAttribute('aria-label')).toBe('4½ stars, up 1½ stars');
    expect(stars(1, { change: { from: 0.5, to: 1 } }).getAttribute('aria-label')).toBe('1 star, up half a star');
  });
});

describe('category headings after a growth step', () => {
  it('a skater whose shooting rose: old number grey, new green, in the heading', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const v = await load(st, 50, m.id, lowered(nowOf(st, m.id, SKATER_ATTRS, false), 8));
    const g = v.ratings.find((x) => x.group === 'Shooting')!;
    expect(g.was).toBeDefined();
    expect(g.was!.average).toBeLessThan(g.average);
    location.hash = `#/player/${m.id}`;
    await until(() => $('.ratings .attr'));
    const h2 = heading('Shooting');
    expect(h2.querySelector('.was')!.textContent).toBe(String(g.was!.average));
    const nv = h2.querySelector('.rval')!;
    expect(nv.textContent).toBe(String(g.average));
    expect(nv.classList.contains('up')).toBe(true);
  });

  it('the stars change is drawn in the stars: no mark text, a label that says it', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const now = nowOf(st, m.id, SKATER_ATTRS, false);
    let hit = false;
    for (const d of [4, 8, 14, 25]) {
      const v = await load(st, 50, m.id, lowered(now, d));
      location.hash = '#/roster';
      await until(() => !$('.ratings .attr'));
      location.hash = `#/player/${m.id}`;
      await until(() => $('.ratings .attr'));
      for (const g of v.ratings) {
        const h2 = heading(g.group);
        const row = h2.querySelector('.stars')!;
        expect(h2.querySelector('.smark')).toBeNull();
        expect(hasMarkText(h2)).toBe(false);
        if (g.was === undefined || g.was.stars === g.stars) {
          expect(row.outerHTML).toBe(stars(g.stars).outerHTML);
        } else {
          hit = true;
          expect(row.outerHTML).toBe(stars(g.stars, { change: { from: g.was.stars, to: g.stars } }).outerHTML);
          expect(row.querySelector(g.stars > g.was.stars ? '.gain' : '.loss')).not.toBeNull();
          expect(row.getAttribute('aria-label')).toMatch(/, (up|down) /);
        }
      }
    }
    expect(hit).toBe(true);
  });

  it('a category with no change has no was and no mark', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const v = await load(st, 50, m.id, nowOf(st, m.id, SKATER_ATTRS, false));
    expect(v.ratings.every((g) => g.was === undefined)).toBe(true);
    location.hash = `#/player/${m.id}`;
    await until(() => $('.ratings .attr'));
    expect(document.querySelector('.rgroup h2 .was, .rgroup h2 .gain, .rgroup h2 .loss')).toBeNull();
  });

  it('outside the window nothing shows', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const before = lowered(nowOf(st, m.id, SKATER_ATTRS, false), 8);
    expect((await load(st, 70, m.id, before)).ratings.some((g) => g.was !== undefined)).toBe(true);
    expect((await load(st, 71, m.id, before)).ratings.every((g) => g.was === undefined)).toBe(true);
  });

  it('a save from before deking (one old entry short) gives no false change on Playmaking', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const now = nowOf(st, m.id, SKATER_ATTRS, false);
    const short = now.slice(0, SKATER_ATTRS.length - 1);
    expect(SKATER_ATTRS[SKATER_ATTRS.length - 1]).toBe('deking');
    const v = await load(st, 50, m.id, short);
    expect(v.ratings.every((g) => g.was === undefined)).toBe(true);
  });

  it('a goalie works the same way', async () => {
    const st = await start();
    const g = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'G')!;
    const v = await load(st, 50, g.id, lowered(nowOf(st, g.id, GOALIE_ATTRS, true), 8));
    const grp = v.ratings.find((x) => x.group === 'Goaltending')!;
    expect(grp.was!.average).toBeLessThan(grp.average);
    location.hash = `#/player/${g.id}`;
    await until(() => $('.ratings .attr'));
    expect(heading('Goaltending').querySelector('.was')!.textContent).toBe(String(grp.was!.average));
  });
});

describe('category heading colours', () => {
  const css = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  const decl = (sel: string): string => {
    const i = css.indexOf(`\n${sel} {`);
    return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
  };
  it('the old number in a category heading is the attributes\' grey, beating `.rgroup h2 .num` (same specificity, later rule)', () => {
    expect(decl('.rhead .stars .on.gain')).toContain('var(--win)');
    expect(decl('.rhead .stars .on.loss')).toContain('var(--loss)');
    expect(css.indexOf('\n.rhead .stars .on.gain {')).toBeGreaterThan(css.indexOf('\n.rhead .stars .on {'));
    expect(decl('.was')).toContain('color: var(--faint)');
    expect(decl('.rgroup h2 .was')).toContain('color: var(--faint)');
    expect(css.indexOf('\n.rgroup h2 .was {')).toBeGreaterThan(css.indexOf('\n.rgroup h2 .num {'));
  });

  it('a category that fell: the new number is red and the lost stars are red', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const v = await load(st, 50, m.id, lowered(nowOf(st, m.id, SKATER_ATTRS, false), -10));
    const g = v.ratings.find((x) => x.group === 'Shooting')!;
    expect(g.was!.average).toBeGreaterThan(g.average);
    location.hash = `#/player/${m.id}`;
    await until(() => $('.ratings .attr'));
    const h2 = heading('Shooting');
    expect(h2.querySelector('.rval')!.classList.contains('down')).toBe(true);
    const d = g.stars - g.was!.stars;
    const row = h2.querySelector('.stars')!;
    expect(h2.querySelector('.smark')).toBeNull();
    if (d === 0) expect(row.querySelector('.gain, .loss')).toBeNull();
    else { expect(d).toBeLessThan(0); expect(row.querySelector('.loss')).not.toBeNull(); expect(row.querySelector('.gain')).toBeNull(); }
    // some category lost stars at this size of fall
    expect(v.ratings.some((x) => x.was !== undefined && x.stars < x.was.stars)).toBe(true);
  });
});

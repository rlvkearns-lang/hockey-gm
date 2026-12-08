/** Another team's page shows its lines, read only. Booted in jsdom like boot.test.ts. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

async function open(): Promise<void> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: () => { throw new Error('Worker is blocked'); } });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
}

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  try { localStorage.clear(); } catch { /* none */ }
});
afterEach(() => { stop?.(); stop = null; });

describe('another team\'s lines', () => {
  it('the lines view takes a team: its own men, four lines, three pairs; without one it is still the owner\'s', async () => {
    await open();
    const sjs = await client().get({ kind: 'lines', club: 'SJS' });
    expect(sjs.club).toBe('SJS');
    const men = new Set(FILE.clubs.find((c) => c.id === 'SJS')!.players.map((p) => p.id));
    const f = sjs.groups.find((g) => g.key === 'forwards')!, d = sjs.groups.find((g) => g.key === 'defence')!;
    expect(f.units.map((u) => u.slots.length)).toEqual([3, 3, 3, 3]);
    expect(d.units.map((u) => u.slots.length)).toEqual([2, 2, 2]);
    for (const g of sjs.groups) for (const u of g.units) for (const s of u.slots) expect(men.has(s.playing)).toBe(true);
    expect(men.has(sjs.goalie.starter)).toBe(true);
    expect((await client().get({ kind: 'lines' })).club).toBe('VAN');
  });

  it('a team\'s page shows them: every name a link to the player, nothing to press', async () => {
    await open();
    location.hash = '#/club/SJS';
    const box = await until(() => $('.page-club .club-lines'));
    const sjs = await client().get({ kind: 'lines', club: 'SJS' });
    const hrefs = (sel: string) => $$<HTMLAnchorElement>(`.club-lines ${sel} a.plink`).map((a) => decodeURIComponent(a.getAttribute('href')!.split('/').pop()!));
    const playing = (key: string) => sjs.groups.find((g) => g.key === key)!.units.flatMap((u) => u.slots.map((s) => s.playing));
    expect(hrefs('.cl-forwards')).toEqual(playing('forwards'));
    expect(hrefs('.cl-defence')).toEqual(playing('defence'));
    expect(hrefs('.cl-powerPlay')).toEqual(playing('powerPlay'));
    expect(hrefs('.cl-penaltyKill')).toEqual(playing('penaltyKill'));
    expect(hrefs('.cl-goalies')).toEqual([sjs.goalie.starter, sjs.goalie.backup]);
    // First initial and last name, the whole name on hover.
    const first = sjs.skaters.find((o) => o.id === playing('forwards')[0])!;
    expect($('.club-lines .cl-forwards a.plink')!.textContent).toBe(first.name.replace(/^(\S)\S*\s+(?=\S)/, '$1. '));
    expect($('.club-lines .cl-forwards .cl-man')!.getAttribute('title')).toContain(first.name);
    expect(box.querySelector('button, input, select')).toBeNull();
    expect(box.querySelector('h2')!.textContent).toBe('Lines');
    // The owner's own Team page keeps its Lines tab instead.
    location.hash = '#/roster';
    await until(() => $('.page-roster table'));
    expect($('.club-lines')).toBeNull();
  });
});

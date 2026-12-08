/** Potential stars are coloured by how sure the estimate is; the rating stars are white. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';
import { potStars } from './ui/dom';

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
const STATES = ['pot-high', 'pot-medium', 'pot-low', 'locked'];

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
});
afterEach(() => { stop?.(); stop = null; });

/** A VAN game whose first four forwards have each of the four states. */
async function forced(): Promise<{ id: string; name: string; sure: 'high' | 'medium' | 'low' | null }[]> {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, makeWorker: () => { throw new Error('Worker is blocked'); } });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.home-grid'));
  const st = newLeague(FILE, 'VAN', 3, { growth: true });
  const men = st.clubs.find((c) => c.id === 'VAN')!.players.filter((p) => p.position !== 'G').slice(0, 4);
  const sures = ['high', 'medium', 'low', null] as const;
  const shown = { ...st.shown };
  men.forEach((m, i) => { shown[m.id] = { ...shown[m.id]!, sure: sures[i]!, locked: sures[i] === null, range: sures[i] === null ? null : [80, 88] }; });
  await client().load(JSON.stringify({ ...st, shown }));
  return men.map((m, i) => ({ id: m.id, name: m.name, sure: sures[i]! }));
}

describe('potStars', () => {
  it('sets the class and ends the label and title with the certainty', () => {
    for (const [sure, cls, word] of [['high', 'pot-high', 'high'], ['medium', 'pot-medium', 'medium'], ['low', 'pot-low', 'low'], [null, 'locked', 'locked']] as const) {
      const el = potStars(4, { locked: sure === null, sure });
      expect(el.classList.contains(cls), cls).toBe(true);
      expect(STATES.filter((c) => el.classList.contains(c))).toEqual([cls]);
      expect(el.getAttribute('aria-label')).toBe(`4 stars, ${word}`);
      expect(el.getAttribute('title')).toBe(`4 stars, ${word}`);
    }
  });
});

describe('an open estimate with no certainty', () => {
  it('is never labelled locked: no certainty word, none of the four classes', () => {
    const el = potStars(4, { locked: false, sure: null });
    expect(el.getAttribute('aria-label')).toBe('4 stars');
    expect(el.getAttribute('title')).toBe('4 stars');
    expect(STATES.some((c) => el.classList.contains(c))).toBe(false);
  });
});

describe('the four colours in the style sheet', () => {
  const css = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  /** The text of a rule (its body) for a selector, as written. */
  const rule = (sel: string): string => {
    const m = new RegExp(`${sel.replace(/[.*+?^$()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css);
    expect(m, sel).not.toBeNull();
    return m![1]!;
  };
  it.each([['pot-low', 'var(--loss)'], ['pot-medium', 'var(--accent)'], ['pot-high', 'var(--win)']])('%s stars are %s, the token the range fill uses, and no hex colour', (cls, token) => {
    const body = rule(`.stars.${cls} .on`);
    expect(body).toMatch(new RegExp(`color:\\s*${token.replace(/[()]/g, '\\$&')}`));
    expect(body).not.toContain('#');
  });
  it('locked stars are grey by a token and the rating stars beside the headings are white', () => {
    const body = rule('.stars.locked .on');
    expect(body).toMatch(/color:\s*var\(--faint\)/);
    expect(body).not.toContain('#');
    expect(css).toMatch(/\.rhead \.stars \.on\s*\{[^}]*color:\s*#ece7da/i);
  });
});

describe('on the pages', () => {
  it('the player page shows each of the four states: class, label, and the word in the same colour class', async () => {
    const men = await forced();
    for (const m of men) {
      location.hash = `#/player/${m.id}`;
      await until(() => $('.pl-id h1')?.textContent === m.name && $('.pl-id .pot'));
      const s = $('.pl-id .pot .stars')!;
      const cls = m.sure === null ? 'locked' : `pot-${m.sure}`;
      expect(STATES.filter((c) => s.classList.contains(c)), m.name).toEqual([cls]);
      expect(s.getAttribute('aria-label')).toMatch(new RegExp(`^\\d(\\.5)? stars, ${m.sure ?? 'locked'}$`));
      const word = $('.pl-id .pot .pot-sure');
      if (m.sure === null) expect(word).toBeNull();
      else { expect(word!.textContent).toBe(m.sure.toUpperCase()); expect(word!.classList.contains(`sure-${m.sure}`)).toBe(true); }
      // The rating stars beside the headings are not potential.
      const cat = $$('.rgroup .rhead .stars');
      expect(cat.length).toBeGreaterThan(0);
      for (const c of cat) expect(STATES.some((k) => c.classList.contains(k))).toBe(false);
    }
  });
  it('a Roster row carries the class matching the view\'s sure', async () => {
    const men = await forced();
    location.hash = '#/roster';
    await until(() => $('.page-roster table'));
    const v = await client().get({ kind: 'roster' });
    for (const m of men) {
      const row = $$('.page-roster tbody tr').find((r) => r.querySelector(`a[href$="/${m.id}"]`) !== null)!;
      expect(row).toBeDefined();
      const want = v.rows.find((r) => r.id === m.id)!.potential!;
      const el = row.querySelector('.pot')!;
      expect(el.classList.contains(want.locked ? 'locked' : `pot-${want.sure}`)).toBe(true);
    }
  });
  it('a Lines chip\'s .pot-chip stars carry the class matching the view\'s sure', async () => {
    await forced();
    location.hash = '#/lines';
    await until(() => $('.lines .chip'));
    const v = await client().get({ kind: 'lines' });
    let seen = 0;
    for (const c of $$('.chip[data-slot]')) {
      const o = v.skaters.find((x) => x.id === c.dataset.player);
      const el = c.querySelector('.chip-pot');
      if (o?.potential == null || el === null) continue;
      expect(el.classList.contains(o.potential.locked ? 'locked' : `pot-${o.potential.sure}`)).toBe(true);
      seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });
});

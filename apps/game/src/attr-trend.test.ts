/** Task 17: an attribute that changed in the latest growth step shows its old number (grey) and the new one (green or red) for 30 days. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile, type LeagueState } from '@hockey/league';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { boot } from './boot';
import { client } from './client';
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
/** The state with `day` and a step on day 40 that left `id`'s attributes at `before` (a full list, or none for an old save). */
async function load(st: LeagueState, day: number, id: string, before: number[] | null): Promise<PlayerView> {
  const trend = { day: 40, overall: {}, ...(before === null ? {} : { attrs: { [id]: before } }) };
  await client().load(JSON.stringify({ ...st, day, trend }));
  return (await client().get({ kind: 'player', id })) as PlayerView;
}
const items = (v: PlayerView) => v.ratings.flatMap((g) => g.items);
const nowOf = (st: LeagueState, id: string, keys: readonly string[], goalie: boolean): number[] => {
  const p = st.clubs.flatMap((c) => c.players).find((q) => q.id === id)!;
  return keys.map((k) => (goalie ? (p.goalie as unknown as Record<string, number>)[k]! : (p.attrs as unknown as Record<string, number>)[k]!));
};
/** Old values: the first attribute 3 higher (it fell), the second 3 lower (it rose), the third a hair off (same whole number), the rest equal. */
const shifted = (now: number[]): number[] => now.map((x, i) => (i === 0 ? x + 3 : i === 1 ? x - 3 : i === 2 ? Math.round(x) + (x - Math.round(x) >= 0 ? -0.2 : 0.2) : x));

describe('attribute rows after a growth step', () => {
  it('a skater: up is old grey then new green, down is red, unchanged is one number', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const now = nowOf(st, m.id, SKATER_ATTRS, false);
    const v = await load(st, 50, m.id, shifted(now));
    const rows = items(v);
    const byKey = (k: string) => rows.find((r) => r.key === k)! as typeof rows[number] & { was: number | null };
    const [k0, k1, k2, k3] = SKATER_ATTRS;
    expect(byKey(k0!).was).toBe(Math.round(now[0]! + 3));
    expect(byKey(k1!).was).toBe(Math.round(now[1]! - 3));
    expect(byKey(k2!).was).toBeNull();
    expect(byKey(k3!).was).toBeNull();
    location.hash = `#/player/${m.id}`;
    await until(() => $('.ratings .attr'));
    const attrRows = [...document.querySelectorAll<HTMLElement>('.ratings .attr')];
    const down = attrRows.find((r) => r.querySelector('.rname')!.textContent === byKey(k0!).label)!;
    expect(down.querySelector('.was')!.textContent).toBe(String(byKey(k0!).was));
    const dv = down.querySelector<HTMLElement>('.rval')!;
    expect(dv.classList.contains('down')).toBe(true);
    expect(dv.getAttribute('title')).toBe(`${byKey(k0!).value}, down from ${byKey(k0!).was}`);
    expect(dv.getAttribute('aria-label')).toBe(dv.getAttribute('title'));
    const up = attrRows.find((r) => r.querySelector('.rname')!.textContent === byKey(k1!).label)!;
    expect(up.querySelector('.rval')!.classList.contains('up')).toBe(true);
    expect(up.querySelector('.rval')!.getAttribute('title')).toBe(`${byKey(k1!).value}, up from ${byKey(k1!).was}`);
    const same = attrRows.find((r) => r.querySelector('.rname')!.textContent === byKey(k3!).label)!;
    expect(same.querySelector('.was')).toBeNull();
    expect(same.querySelector('.rval')!.className).toBe('rval num');
    expect(same.querySelector('.rval')!.hasAttribute('title')).toBe(false);
  });

  it('31 days after the step every row is back to one number', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const v30 = await load(st, 70, m.id, shifted(nowOf(st, m.id, SKATER_ATTRS, false)));
    expect(items(v30).some((r) => (r as { was: number | null }).was !== null)).toBe(true);
    const v31 = await load(st, 71, m.id, shifted(nowOf(st, m.id, SKATER_ATTRS, false)));
    expect(items(v31).every((r) => (r as { was: number | null }).was === null)).toBe(true);
  });

  it('an old save (a trend with no attrs) shows single numbers and no error', async () => {
    const st = await start();
    const m = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'C')!;
    const v = await load(st, 50, m.id, null);
    expect(items(v).every((r) => (r as { was: number | null }).was === null)).toBe(true);
    location.hash = `#/player/${m.id}`;
    await until(() => $('.ratings .attr'));
    expect(document.querySelector('.ratings .was')).toBeNull();
  });

  it('a goalie works the same', async () => {
    const st = await start();
    const g = st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'G')!;
    const now = nowOf(st, g.id, GOALIE_ATTRS, true);
    const v = await load(st, 50, g.id, shifted(now));
    const rows = items(v) as { key: string; value: number; was: number | null }[];
    expect(rows.find((r) => r.key === GOALIE_ATTRS[0])!.was).toBe(Math.round(now[0]! + 3));
    expect(rows.find((r) => r.key === GOALIE_ATTRS[1])!.was).toBe(Math.round(now[1]! - 3));
    expect(rows.find((r) => r.key === GOALIE_ATTRS[3])!.was).toBeNull();
  });
});

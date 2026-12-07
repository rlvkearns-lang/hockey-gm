/** Task 3 of the deking plan: the pages list Deking right after Puck handling, for skaters only, and an old save shows it with no mark. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, saveToJson, type LeagueFile, type LeagueState } from '@hockey/league';
import { SKATER_ATTRS } from '@hockey/engine';
import { boot } from './boot';
import { client } from './client';
import { wholeRating } from './views';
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
const view = async (id: string) => (await client().get({ kind: 'player', id })) as PlayerView;
const items = (v: PlayerView) => v.ratings.flatMap((g) => g.items);
const mine = (st: LeagueState, pos: string) => st.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === pos)!;

describe('Deking on the pages', () => {
  it('a skater lists Deking right after Puck handling, with his rating as the page rounds it', async () => {
    const st = await start();
    for (const pos of ['C', 'LD']) {
      const m = mine(st, pos);
      const v = await view(m.id);
      const play = v.ratings.find((g) => g.group === 'Playmaking')!;
      const labels = play.items.map((i) => i.label);
      expect(labels.indexOf('Deking'), pos).toBe(labels.indexOf('Puck handling') + 1);
      expect(play.items.find((i) => i.key === 'deking')!.value).toBe(wholeRating(m.attrs.deking));
    }
  });

  it('a goalie has no Deking', async () => {
    const st = await start();
    const v = await view(mine(st, 'G').id);
    expect(items(v).some((i) => i.key === 'deking' || i.label === 'Deking')).toBe(false);
  });

  it('every skater still has a Playmaking number', async () => {
    const st = await start();
    for (const p of st.clubs.flatMap((c) => c.players).filter((q) => q.position !== 'G').slice(0, 60)) {
      const g = (await view(p.id)).ratings.find((r) => r.group === 'Playmaking')!;
      expect(Number.isFinite(g.average), p.name).toBe(true);
      expect(g.average).toBeGreaterThan(0);
    }
  });

  it('a save from before deking shows Deking with no mark and no old number', async () => {
    const st = await start();
    const m = mine(st, 'C');
    const o = JSON.parse(saveToJson({ ...st, day: 50 })) as LeagueState;
    for (const p of o.clubs.flatMap((c) => c.players)) delete (p.attrs as Partial<typeof p.attrs>).deking;
    // Every other attribute changed in the latest step; the trend's list is one short (no deking entry).
    const before = SKATER_ATTRS.slice(0, -1).map((k) => (m.attrs as unknown as Record<string, number>)[k]! + 5);
    o.trend = { day: 40, overall: {}, attrs: { [m.id]: before } };
    await client().load(JSON.stringify(o));
    const v = await view(m.id);
    const row = items(v).find((i) => i.key === 'deking')! as { value: number; was: number | null; potential: number | null };
    expect(row.value).toBe(wholeRating(m.attrs.puckHandling));
    expect(row.was).toBeNull();
    expect(items(v).filter((i) => (i as { was: number | null }).was !== null).length).toBeGreaterThan(5);
    location.hash = `#/player/${m.id}`;
    await until(() => $('.ratings .attr'));
    const el = [...document.querySelectorAll<HTMLElement>('.ratings .attr')].find((r) => r.querySelector('.rname')!.textContent === 'Deking')!;
    expect(el.querySelector('.was')).toBeNull();
    expect(el.querySelector('.rval')!.className).toBe('rval num');
  });
});

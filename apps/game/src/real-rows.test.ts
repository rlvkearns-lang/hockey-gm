/** The real NHL numbers on a player's page: one row for each real season, a finished one "2025-26 (real)", the one in progress "2026-27 (real, to Dec 5)". */
import { afterEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import { newLeague, type CareersFile, type LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { playerView } from './views-club';

const FILE = leagueJson as unknown as LeagueFile;
const REAL = careersJson as unknown as CareersFile;
const all = FILE.clubs.flatMap((c) => c.players);
const find = (name: string) => all.find((p) => p.name === name)!;

describe('the real part-season row of a player view', () => {
  it('Willander has the part-season row, not counted in the Career row, and real rows before it', () => {
    const st = newLeague(FILE, 'VAN', 1, { growth: true, careers: REAL });
    const v = playerView(st, find('Tom Willander').id, REAL);
    const rows = v.career.regular;
    expect(rows.map((r) => r.kind)).toContain('part');
    expect(rows.find((r) => r.kind === 'part')!.label).toBe('2026-27 (real, to Dec 5)');
    expect(rows.findIndex((r) => r.kind === 'part')).toBeGreaterThan(rows.findIndex((r) => r.kind === 'real'));
    for (const r of rows) expect(r.cells.some((c) => /undefined|NaN/.test(c))).toBe(false);
  });

  it('a goalie\'s part row carries save percentage and goals against', () => {
    const st = newLeague(FILE, 'VAN', 1, { growth: true, careers: REAL });
    const g = all.find((p) => p.position === 'G' && p.realSeasons!.some((s) => s.through !== undefined && s.gp > 0))!;
    const part = playerView(st, g.id, REAL).career.regular.find((r) => r.kind === 'part')!;
    expect(part.cells[4]).toMatch(/^\.\d{3}$/);
    expect(part.cells[5]).toMatch(/^\d\.\d\d$/);
  });

  it('a man with no real numbers has an empty table', () => {
    const st = newLeague(FILE, 'VAN', 1, { growth: true, careers: REAL });
    const none = all.find((p) => p.real === null && REAL.players[p.id] === undefined)!;
    expect(playerView(st, none.id, REAL).career.regular).toEqual([]);
  });
});

describe('the page', () => {
  let stop: (() => void) | null = null;
  afterEach(() => { stop?.(); stop = null; });
  const until = async <T,>(f: () => T | null | undefined | false): Promise<T> => {
    const t0 = Date.now();
    for (;;) { const v = f(); if (v) return v; if (Date.now() - t0 > 20_000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); }
  };
  it('draws the seasons table with the switch and a Career row', async () => {
    window.scrollTo = () => {};
    document.body.replaceChildren();
    location.hash = '';
    stop = await boot({ file: FILE, careers: REAL, makeWorker: () => { throw new Error('blocked'); } });
    await until(() => document.querySelector('#start'));
    document.querySelector<HTMLInputElement>('input[name=club][value=VAN]')!.click();
    document.querySelector<HTMLButtonElement>('#start')!.click();
    await until(() => document.querySelector('.home-grid'));
    const id = find('Tom Willander').id;
    location.hash = `#/player/${id}`;
    await until(() => document.querySelector('.ratings') && document.querySelector('.pl-id h1')?.textContent === 'Tom Willander');
    const text = document.querySelector('.page-player')!.textContent!;
    expect(document.querySelector('.career-block .phase-switch')).not.toBeNull();
    expect(text).toContain('2026-27 (real, to Dec 5)');
    expect(text).toContain('Career');
    expect(text).not.toMatch(/undefined|NaN/);
    const second = document.querySelectorAll<HTMLButtonElement>('.career-block .phase-switch button')[1]!;
    second.click();
    expect(document.querySelector('.career-block')!.textContent).not.toMatch(/undefined|NaN/);
    second.parentElement!.querySelector<HTMLButtonElement>('button')!.click();
  });
});

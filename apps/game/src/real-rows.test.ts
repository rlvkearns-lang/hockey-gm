/** The real NHL numbers on a player's page: one row for each real season, a finished one "2025-26 (real)", the one in progress "2026-27 (real, to Dec 5)". */
import { afterEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { boot } from './boot';
import { playerView } from './views-club';

const FILE = leagueJson as unknown as LeagueFile;
const all = FILE.clubs.flatMap((c) => c.players);
const find = (name: string) => all.find((p) => p.name === name)!;

describe('the real rows of a player view', () => {
  it('Willander has two rows whose games add up to his real games, neither over 84', () => {
    const st = newLeague(FILE, 'VAN', 1);
    const v = playerView(st, find('Tom Willander').id);
    expect(v.realRows.map((r) => r.label)).toEqual(['2025-26 (real)', '2026-27 (real, to Dec 5)']);
    expect(v.realRows.reduce((a, r) => a + r.line.gp, 0)).toBe(v.real!.gp);
    for (const r of v.realRows) expect(r.line.gp).toBeLessThanOrEqual(84);
  });

  it('a goalie\'s rows each carry shots against and saves', () => {
    const st = newLeague(FILE, 'VAN', 1);
    const g = all.find((p) => p.position === 'G' && p.realSeasons!.length === 2)!;
    const v = playerView(st, g.id);
    expect(v.realRows).toHaveLength(2);
    for (const r of v.realRows) expect(typeof r.line.shotsAgainst === 'number' && typeof r.line.saves === 'number').toBe(true);
  });

  it('a man with no real numbers has no rows', () => {
    const st = newLeague(FILE, 'VAN', 1);
    const none = all.find((p) => p.real === null)!;
    expect(playerView(st, none.id).realRows).toEqual([]);
  });

  it('a state whose players lack realSeasons shows one row of the sum, labelled 2025-27', () => {
    const st = newLeague(FILE, 'VAN', 1);
    const clubs = st.clubs.map((c) => ({ ...c, players: c.players.map(({ realSeasons: _drop, ...p }) => p) }));
    const old = { ...st, clubs };
    const v = playerView(old, find('Tom Willander').id);
    expect(v.realRows).toHaveLength(1);
    expect(v.realRows[0]!.label).toBe('2025-27 (real)');
    expect(v.realRows[0]!.line).toEqual(find('Tom Willander').real);
  });
});

describe('the page', () => {
  let stop: (() => void) | null = null;
  afterEach(() => { stop?.(); stop = null; });
  const until = async <T,>(f: () => T | null | undefined | false): Promise<T> => {
    const t0 = Date.now();
    for (;;) { const v = f(); if (v) return v; if (Date.now() - t0 > 20_000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); }
  };
  it('draws a skater\'s two real rows', async () => {
    window.scrollTo = () => {};
    document.body.replaceChildren();
    location.hash = '';
    stop = await boot({ file: FILE, makeWorker: () => { throw new Error('blocked'); } });
    await until(() => document.querySelector('#start'));
    document.querySelector<HTMLInputElement>('input[name=club][value=VAN]')!.click();
    document.querySelector<HTMLButtonElement>('#start')!.click();
    await until(() => document.querySelector('.home-grid'));
    const id = find('Tom Willander').id;
    location.hash = `#/player/${id}`;
    await until(() => document.querySelector('.ratings') && document.querySelector('.pl-id h1')?.textContent === 'Tom Willander');
    const text = document.querySelector('.page-player')!.textContent!;
    expect(text).toContain('2025-26 (real)');
    expect(text).toContain('2026-27 (real, to Dec 5)');
  });
});

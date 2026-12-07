/** A save made before deking (no `attrs.deking`, per-attribute arrays one short) loads, plays and saves again (Task 1 of the deking plan). */
import { describe, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { SKATER_ATTRS } from '@hockey/engine';
import { fakeSim, leagueFile } from './helpers';

const players = (st: LeagueState) => st.clubs.flatMap((c) => c.players);

/** `st` as a save from before deking wrote it. */
function asBefore(st: LeagueState): string {
  const o = JSON.parse(saveToJson(st)) as LeagueState;
  for (const p of players(o)) delete (p.attrs as Partial<typeof p.attrs>).deking;
  for (const id of Object.keys(o.dev)) if (players(o).find((p) => p.id === id)!.position !== 'G') o.dev[id]!.pot.pop();
  if (o.trend?.attrs) for (const [id, a] of Object.entries(o.trend.attrs)) if (players(o).find((p) => p.id === id)!.position !== 'G') a.pop();
  for (const s of Object.values(o.shown)) if (s.pot !== null && s.pot.length === SKATER_ATTRS.length) s.pot.pop();
  return JSON.stringify(o);
}

describe('an old save without deking', () => {
  it('gets his puck handling, shifts no array, plays a month and saves and loads again equal', () => {
    const sim = fakeSim();
    const st = simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), sim, { date: '2026-11-02' });
    const old = asBefore(st);
    expect(old).not.toContain('"deking"');
    const loaded = loadFromJson(old);
    for (const p of players(loaded)) expect(p.attrs.deking, p.name).toBe(p.attrs.puckHandling);
    const was = JSON.parse(old) as LeagueState;
    // Nothing shifts: the 27 old entries stay, a skater gets a 28th (his puck handling's pot).
    const pi = SKATER_ATTRS.indexOf('puckHandling');
    for (const id of Object.keys(was.dev)) {
      const isG = players(loaded).find((p) => p.id === id)!.position === 'G';
      const a = was.dev[id]!.pot, b = loaded.dev[id]!.pot;
      if (isG) expect(b, id).toEqual(a);
      else {
        expect(b.length, id).toBe(SKATER_ATTRS.length);
        expect(b.slice(0, a.length), id).toEqual(a);
        expect(b[SKATER_ATTRS.length - 1], id).toBe(a[pi]);
      }
    }
    expect(loadFromJson(saveToJson(loaded))).toEqual(loaded);
    // A month plays, with growth, without a number gone wrong.
    const later = simUntil(loaded, sim, { date: '2026-12-05' });
    for (const p of players(later)) for (const k of SKATER_ATTRS) expect(Number.isFinite(p.attrs[k]), `${p.name} ${k}`).toBe(true);
    for (const p of players(later)) expect(p.attrs.deking, p.name).toBeGreaterThan(0);
    const again = loadFromJson(saveToJson(later));
    expect(again).toEqual(later);
  });

  it('lets a young man\'s deking rise over a season of growth (it could not with a short pot)', () => {
    const sim = fakeSim();
    const st = simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), sim, { date: '2026-11-02' });
    const loaded = loadFromJson(asBefore(st));
    const later = simUntil(loaded, sim, { date: '2027-04-01' });
    const young = players(loaded).filter((p) => p.position !== 'G' && p.age <= 21);
    expect(young.length).toBeGreaterThan(0);
    const rose = young.filter((p) => players(later).find((q) => q.id === p.id)!.attrs.deking > p.attrs.deking);
    expect(rose.length).toBeGreaterThan(0);
  });
});

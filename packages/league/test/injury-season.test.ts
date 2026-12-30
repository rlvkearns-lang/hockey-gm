import { expect, it } from 'vitest';
import { simulateQuick } from '@hockey/sim';
import { injuryFor, loadFromJson, medicalReport, newLeague, saveToJson, simUntil } from '../src';
import { nextHealth } from '../src/injuries';
import { addDays } from '../src/util';
import { leagueFile } from './helpers';

it('keeps old saves playable, and never makes up an incident on import', () => {
  const old = newLeague(leagueFile(), 'NYI', 7);
  const loaded = loadFromJson(saveToJson(old));
  expect(loaded.health).toBeUndefined();
  expect(simUntil(loaded, simulateQuick, 'day').health).toBeUndefined();
});

it('keeps the same absences through a split day, reload, time off and a new season', () => {
  const start = newLeague(leagueFile(), 'NYI', 7, { injuries: true });
  const date = { date: addDays(start.start, 21) };
  const end = simUntil(start, simulateQuick, date);
  const partial = simUntil(start, simulateQuick, 'nextUserGame');
  const before = saveToJson(partial);
  const again = simUntil(loadFromJson(before), simulateQuick, date);
  expect(saveToJson(partial)).toBe(before);
  expect(start.health!.cases).toHaveLength(0);
  expect(again.records).toEqual(end.records);
  // A user's game can be played before the rest of that day.
  const ordered = (s: typeof end) => s.health!.cases.slice().sort((a,b) => a.game.localeCompare(b.game) || a.id.localeCompare(b.id));
  expect(ordered(again)).toEqual(ordered(end));
  const cases = ordered(end);
  for (const kind of ['hit', 'block', 'save']) expect(cases.some(c => c.kind === kind)).toBe(true);
  for (const c of cases) {
    expect(c.missed).not.toContain(c.game);
    for (const id of c.missed) {
      const s = end.schedule.find(g => g.id === id)!;
      expect(s.day).toBeGreaterThan(c.day);
      expect(s.day).toBeLessThan(c.cleared);
    }
    if (c.kind === 'save') expect(c.diagnosis).toMatch(/Knee|Groin|Hip/);
    if (c.kind === 'block') expect(c.diagnosis).toMatch(/hand|foot|ankle/i);
  }
  const hurt = cases.find(c => c.cleared > end.day && c.day < end.day)!;
  expect(injuryFor(end, hurt.id)).toEqual(hurt);
  const ours = { ...end, userClub: hurt.team };
  expect(medicalReport({ ...ours, day: hurt.day }, hurt.id)).toBe(hurt.region);
  expect(medicalReport(ours, hurt.id)).toContain(hurt.diagnosis);
  expect(medicalReport({ ...ours, day: hurt.cleared }, hurt.id)).toBeUndefined();
  const carry = nextHealth(end, addDays(end.start, hurt.cleared - 1));
  expect(carry.cases[carry.latest[hurt.id]!]).toMatchObject({ cleared: 1, missed: [] });
  expect(nextHealth(end, addDays(end.start, 366)).cases).toHaveLength(0);
  const broken = JSON.parse(saveToJson(end));
  delete broken.health.cases[0].cleared;
  expect(() => loadFromJson(JSON.stringify(broken))).toThrow(/health/);
});

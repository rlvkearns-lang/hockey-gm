import { describe, expect, it } from 'vitest';
import { generateSchedule } from '../src/schedule';
import { newLeague } from '../src/season';
import type { GameSlot } from '../src/types';
import { addDays, dateOf, dayNumber } from '../src/util';
import { leagueFile } from './helpers';

const clubsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `C${i}`, conference: i % 2 ? 'East' : 'West', division: `D${i % 4}` }));

function checkSchedule(slots: GameSlot[], ids: string[], games: number) {
  const count = new Map(ids.map((id) => [id, { all: 0, home: 0 }]));
  const perDay = new Map<number, Set<string>>();
  for (const s of slots) {
    expect(s.home).not.toBe(s.away);
    count.get(s.home)!.all++; count.get(s.home)!.home++; count.get(s.away)!.all++;
    const day = perDay.get(s.day) ?? new Set<string>();
    expect(day.has(s.home) || day.has(s.away), `${s.id} day ${s.day}`).toBe(false);
    day.add(s.home); day.add(s.away);
    perDay.set(s.day, day);
  }
  for (const [id, c] of count) {
    expect(c.all, id).toBe(games);
    expect(Math.abs(2 * c.home - games), id).toBeLessThanOrEqual(2);
  }
  expect(new Set(slots.map((s) => s.id)).size).toBe(slots.length);
  for (let i = 1; i < slots.length; i++) expect(slots[i]!.day).toBeGreaterThanOrEqual(slots[i - 1]!.day);
}

describe('the schedule', () => {
  it('counts days without Date', () => {
    expect(dayNumber('1970-01-01')).toBe(0);
    expect(dayNumber('2027-04-10') - dayNumber('2026-09-29')).toBe(193);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    for (let z = -1000; z < 30000; z += 37) expect(dayNumber(dateOf(z))).toBe(z);
  });

  it('uses the real file: every club plays exactly its scheduled games (84 with the real file), dates mapped to days', () => {
    const file = leagueFile();
    const st = newLeague(file, 'TOR', 1);
    expect(st.schedule.length).toBe(1344);
    expect(st.start).toBe(file.schedule![0]!.date);
    checkSchedule(st.schedule, st.clubs.map((c) => c.id), 84);
    for (const s of st.schedule) expect(addDays(st.start, s.day)).toBe(s.date);
    expect(st.schedule.map((s) => s.id).sort()).toEqual(file.schedule!.map((s) => s.id).sort());
  });

  it('generates a legal schedule for 32 clubs (84 and 82 games), 33 clubs, 2 and 3 clubs', () => {
    for (const [n, g] of [[32, 84], [32, 82], [33, 82], [33, 84], [2, 10], [3, 4], [5, 6], [31, 82]] as const) {
      const clubs = clubsOf(n);
      const slots = generateSchedule(clubs, 42, g);
      checkSchedule(slots, clubs.map((c) => c.id), g);
    }
    // Default 84; deterministic; the seed matters.
    const a = generateSchedule(clubsOf(32), 1), b = generateSchedule(clubsOf(32), 1), c = generateSchedule(clubsOf(32), 2);
    expect(a.length).toBe(32 * 84 / 2);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('refuses an impossible request (odd clubs times odd games, or one club)', () => {
    expect(() => generateSchedule(clubsOf(33), 1, 83)).toThrow();
    expect(() => generateSchedule(clubsOf(1), 1, 82)).toThrow();
  });

  it('spreads a generated season over about NHL length, with each pair meeting about evenly', () => {
    const slots = generateSchedule(clubsOf(32), 3, 84);
    const days = slots[slots.length - 1]!.day - slots[0]!.day + 1;
    expect(days).toBeGreaterThan(150);
    expect(days).toBeLessThan(200);
    const meet = new Map<string, number>();
    for (const s of slots) { const k = [s.home, s.away].sort().join('-'); meet.set(k, (meet.get(k) ?? 0) + 1); }
    for (const v of meet.values()) expect(v).toBeGreaterThanOrEqual(2);
  });
});

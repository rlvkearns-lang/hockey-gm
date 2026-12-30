import { describe, expect, it } from 'vitest';
import { monthCells, monthName, monthStats, monthsFrom, shiftMonth } from './ui/calendar';
import type { GameLine } from './protocol';

const g = (id: string, date: string, home: string, away: string, score?: [number, number], decidedIn: GameLine['decidedIn'] = 'regulation', label?: string): GameLine => ({
  id, date, home, away, ...(score ? { score: { home: score[0], away: score[1] }, decidedIn } : {}), ...(label ? { label } : {}),
});

describe('calendar months', () => {
  it('lists the months from the first game to the last, with no gaps', () => {
    expect(monthsFrom([g('a', '2026-10-07', 'VAN', 'EDM'), g('b', '2027-01-03', 'CGY', 'VAN')])).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']);
    expect(monthsFrom([])).toEqual([]);
  });

  it('shifts a month and names it', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthName('2026-11')).toEqual({ name: 'November', year: '2026' });
  });

  it('lays out the Monday-first calendar through the last Sunday, even across years', () => {
    const feb = monthCells('2027-02', 'Mon');
    expect(feb).toHaveLength(28);
    expect(feb[0]).toBe('2027-02-01');
    expect(feb.at(-1)).toBe('2027-02-28');
    const dec = monthCells('2024-12', 'Mon');
    expect(dec).toHaveLength(42);
    expect(dec[0]).toBe('2024-11-25');
    expect(dec.at(-1)).toBe('2025-01-05');
  });

  it('cells run Sunday to Saturday in whole weeks and cover the month', () => {
    const c = monthCells('2026-11');
    expect(c.length % 7).toBe(0);
    expect(new Date(`${c[0]}T00:00:00Z`).getUTCDay()).toBe(0);
    expect(c).toContain('2026-11-01');
    expect(c).toContain('2026-11-30');
    expect(c[0]! <= '2026-11-01').toBe(true);
    expect(c[c.length - 1]! >= '2026-11-30').toBe(true);
    expect(c.length).toBeLessThanOrEqual(42);
    // October 2026 starts on a Thursday: the grid opens on Sunday Sept 27 and ends on Saturday Oct 31.
    const o = monthCells('2026-10');
    expect(o[0]).toBe('2026-09-27');
    expect(o[o.length - 1]).toBe('2026-10-31');
    expect(o.length).toBe(35);
    // February 2026 starts on a Sunday and has 28 days: exactly four weeks.
    expect(monthCells('2026-02').length).toBe(28);
  });
});

describe('the month so far', () => {
  const games = [
    g('1', '2026-11-01', 'MIN', 'VAN', [3, 2], 'overtime'),
    g('2', '2026-11-03', 'VAN', 'NSH', [4, 1]),
    g('3', '2026-11-06', 'UTA', 'VAN', [4, 1]),
    g('4', '2026-11-17', 'VAN', 'EDM'),
    g('5', '2026-11-19', 'SEA', 'VAN'),
    g('6', '2026-11-21', 'SJS', 'VAN'),
    g('7', '2026-12-01', 'VAN', 'CGY'),
  ];
  it('counts the record, the games left and how many of those are on the road', () => {
    expect(monthStats(games, 'VAN', '2026-11')).toEqual({ w: 1, l: 1, otl: 1, playoffs: false, left: 3, road: 2 });
    expect(monthStats(games, 'VAN', '2026-12')).toEqual({ w: 0, l: 0, otl: 0, playoffs: false, left: 1, road: 0 });
  });
  it('a playoff month has wins and losses only (an overtime loss is a loss)', () => {
    const p = [g('p1', '2027-04-20', 'VAN', 'EDM', [2, 3], 'overtime', 'Round 1, game 1'), g('p2', '2027-04-22', 'VAN', 'EDM', [3, 1], 'regulation', 'Round 1, game 2')];
    expect(monthStats(p, 'VAN', '2027-04')).toEqual({ w: 1, l: 1, otl: 0, playoffs: true, left: 0, road: 0 });
  });
});

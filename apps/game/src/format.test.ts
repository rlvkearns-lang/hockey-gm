import { describe, expect, it } from 'vitest';
import { addDays, clock, dateLong, dateShort, decimal, dayHead, initialName, inkOn, monthDay, pct3, periodLabel, ratingTier, record, signed, splitClub, toi } from './format';

describe('format', () => {
  // Task 12: the tiers were 85 / 70 / 55 on the scale before it was raised; they move with it (RATING_MAP: 89.2 / 78.7 / 68.2, as whole numbers 89 / 79 / 68).
  it('colours a rating by tier on the raised scale', () => {
    expect([99, 90, 89].map(ratingTier)).toEqual(['hi', 'hi', 'hi']);
    expect([88, 80, 79].map(ratingTier)).toEqual(['mid', 'mid', 'mid']);
    expect([78, 70, 68].map(ratingTier)).toEqual(['lo', 'lo', 'lo']);
    expect([67, 65, 40].map(ratingTier)).toEqual(['low', 'low', 'low']);
  });

  it('records, signs and rates', () => {
    expect(record(10, 5, 2)).toBe('10-5-2');
    expect(signed(3)).toBe('+3');
    expect(signed(-2)).toBe('−2');
    expect(signed(0)).toBe('0');
    expect(pct3(0.9123)).toBe('.912');
    expect(pct3(1)).toBe('1.000');
    expect(pct3(0)).toBe('.000');
    expect(decimal(2.456, 2)).toBe('2.46');
  });

  it('times: ice time and game clock as m:ss', () => {
    expect(toi(1265)).toBe('21:05');
    expect(toi(59.6)).toBe('1:00');
    expect(clock(0)).toBe('0:00');
    expect(clock(1199)).toBe('19:59');
  });

  it('periods: 1st to 3rd, OT, 2OT in the playoffs, SO', () => {
    expect(periodLabel(1, false)).toBe('1st');
    expect(periodLabel(3, false)).toBe('3rd');
    expect(periodLabel(4, false)).toBe('OT');
    expect(periodLabel(4, true)).toBe('OT');
    expect(periodLabel(5, true)).toBe('2OT');
  });

  it('dates without the local time zone', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(dateShort('2026-10-06')).toBe('Tue Oct 6');
    expect(dateLong('2026-10-06')).toBe('Tuesday, October 6, 2026');
  });

  it('picks dark or light ink for a chip colour', () => {
    expect(inkOn('#FFB81C')).toBe('#111');
    expect(inkOn('#00205B')).toBe('#fff');
    expect(inkOn('#CFCFCF')).toBe('#111');
  });

  it('night-edition short forms: day heads, month and day, club city and nickname, initials', () => {
    expect(dayHead('2026-11-17')).toBe('Tue 17');
    expect(monthDay('2026-11-07')).toBe('Nov 7');
    expect(splitClub('Vancouver Canucks')).toEqual({ city: 'Vancouver', nick: 'Canucks' });
    expect(splitClub('Toronto Maple Leafs')).toEqual({ city: 'Toronto', nick: 'Maple Leafs' });
    expect(splitClub('Vegas Golden Knights')).toEqual({ city: 'Vegas', nick: 'Golden Knights' });
    expect(splitClub('St. Louis Blues')).toEqual({ city: 'St. Louis', nick: 'Blues' });
    expect(splitClub('Tampa Bay Lightning')).toEqual({ city: 'Tampa Bay', nick: 'Lightning' });
    expect(splitClub('Columbus Blue Jackets')).toEqual({ city: 'Columbus', nick: 'Blue Jackets' });
    expect(initialName('Elias Pettersson')).toBe('E. Pettersson');
    expect(initialName('A.J. Greer')).toBe('A.J. Greer');
    expect(initialName('Madonna')).toBe('Madonna');
    expect(initialName('Jean-Gabriel Pageau')).toBe('J. Pageau');
  });
});

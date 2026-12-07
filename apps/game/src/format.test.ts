import { describe, expect, it } from 'vitest';
import { addDays, clock, dateLong, dateShort, decimal, dayHead, initialName, inkOn, money, monthDay, pct3, periodLabel, record, signed, splitClub, starsOf, toi, untilYear } from './format';

describe('format', () => {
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

describe('money', () => {
  it('shows millions with one decimal and thousands as K', () => {
    expect(money(11_600_000)).toBe('$11.6M');
    expect(money(104_000_000)).toBe('$104.0M');
    expect(money(1_000_000)).toBe('$1.0M');
    expect(money(925_000)).toBe('$925K');
    expect(money(913_333)).toBe('$913K');
    expect(money(953_750)).toBe('$954K');
    expect(money(999_600)).toBe('$1.0M');
    expect(money(0)).toBe('$0');
  });
  it('writes a debt with a minus sign and a missing amount as a dash', () => {
    expect(money(-821_473)).toBe('−$821K');
    expect(money(-1_250_000)).toBe('−$1.3M');
    expect(money(null)).toBe('—');
  });
  it('reads the end year of a season span', () => {
    expect(untilYear('2031-32')).toBe(2032);
    expect(untilYear('2026-27')).toBe(2027);
  });

  it('starsOf: one scale for the game, 66 or less is half a star, 96 or more is five, rounded to a half', () => {
    const table: [number, number][] = [[79, 2.5], [85, 3.5], [90, 4], [93, 4.5], [96, 5], [40, 0.5], [66, 0.5], [99, 5]];
    for (const [v, s] of table) expect(starsOf(v), String(v)).toBe(s);
    for (let v = 0; v <= 100; v++) {
      const s = starsOf(v);
      expect(s * 2 % 1, String(v)).toBe(0);
      expect(s).toBeGreaterThanOrEqual(0.5);
      expect(s).toBeLessThanOrEqual(5);
    }
  });
});

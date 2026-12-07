/** Task 18: players who are still good do not retire. */
import { describe, expect, it } from 'vitest';
import { simulateQuick, type SimSetup } from '@hockey/sim';
import { closeSeason, newLeague, retireChance, simUntil, startNextSeason } from '../src/index';
import { leagueFile } from './helpers';

const man = (age: number, overall: number) => ({ age, overall });

describe('retireChance', () => {
  it('a man of 36 rated 88 has under 5%, rated 74 over 50%', () => {
    expect(retireChance(man(36, 88), 60)).toBeLessThan(0.05);
    expect(retireChance(man(36, 74), 60)).toBeGreaterThan(0.5);
  });
  it('a man of 45 always retires; a man of 33 under replacement level retires as before', () => {
    expect(retireChance(man(45, 99), 60)).toBe(1);
    expect(retireChance(man(33, 59), 60)).toBe(1);
    expect(retireChance(man(31, 59), 60)).toBe(0);
    expect(retireChance(man(33, 90), 60)).toBe(0);
  });
});

describe('who retires', () => {
  it('over three summers at a fixed seed few retired skaters aged 37 or younger had 50 or more points in their last season (under 6% of the retired skaters)', () => {
    let st = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    const sim = (s: SimSetup) => simulateQuick(s);
    let hot = 0, all = 0;
    for (let i = 0; i < 3; i++) {
      const closed = closeSeason(simUntil(st, sim, 'end'));
      for (const r of closed.offseason!.retired) if (r.position !== 'G') { all++; if (r.age <= 37 && r.last!.p >= 50) hot++; }
      st = startNextSeason(closed);
    }
    expect(hot / all).toBeLessThan(0.06);
  }, 240000);
});

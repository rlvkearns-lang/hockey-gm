import { expect, it } from 'vitest';
import { simulateQuick, type ContactPlay, type SimSetup } from '../src';
import { trace } from '../src/trace';
import { averageTeam } from './helpers';

it.each(['regular', 'playoff'] as const)('reports contact from actual shifts without changing a %s result', kind => {
  const setup: SimSetup = { home: averageTeam(1, 'Home', 'HOM'), away: averageTeam(2, 'Away', 'AWY'), seed: 42, kind };
  const before = simulateQuick(setup);
  const plays: ContactPlay[] = [];
  let n = 0;
  trace.hook = stretch => {
    while (n < plays.length) {
      const play = plays[n++]!;
      const against = play.side === 'home' ? 'away' : 'home';
      expect(play.period).toBe(stretch.period);
      expect(play.elapsed).toBeGreaterThanOrEqual(stretch.start);
      expect(play.elapsed).toBeLessThanOrEqual(stretch.start + stretch.played);
      expect(stretch[against]).toContain(play.other);
      if (play.kind !== 'save') expect(stretch[play.side]).toContain(play.id);
    }
  };
  try {
    expect(simulateQuick({ ...setup, onContact: p => plays.push(p) })).toEqual(before);
  } finally { trace.hook = null; }
  expect(n).toBe(plays.length);
  for (const p of before.skaters) {
    expect(plays.filter(a => a.kind === 'block' && a.id === p.id)).toHaveLength(p.blocks);
    expect(plays.filter(a => a.kind === 'hit' && a.other === p.id)).toHaveLength(p.hits);
  }
  for (const p of before.goalies) expect(plays.filter(a => a.kind === 'save' && a.id === p.id)).toHaveLength(p.saves);
});

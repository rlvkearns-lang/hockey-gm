import { expect, it } from 'vitest';
import { simulateQuick, type BlockPlay, type SimSetup } from '../src';
import { KINDS } from '../src/ratings';
import { trace } from '../src/trace';
import { averageTeam } from './helpers';

const home = averageTeam(1, 'Home', 'HOM');
const away = averageTeam(2, 'Away', 'AWY');

it.each(['regular', 'playoff'] as const)('observes credited blocks at the shot without changing the %s game', kind => {
  const setup: SimSetup = { home, away, seed: 11, kind, trackUnits: 'home' };
  const original = simulateQuick(setup);
  const plays: BlockPlay[] = [];
  let checked = 0;
  trace.hook = stretch => {
    let last = stretch.start;
    while (checked < plays.length) {
      const play = plays[checked++]!;
      expect(play.period).toBe(stretch.period);
      expect(play.elapsed).toBeGreaterThanOrEqual(last);
      expect(play.elapsed).toBeLessThanOrEqual(stretch.start + stretch.played);
      last = play.elapsed;
      expect(stretch[play.side]).toContain(play.blocker);
      expect(stretch[play.side === 'home' ? 'away' : 'home']).toContain(play.shooter);
      expect(KINDS).toContain(play.kind);
      // The goal summaries round to seconds. Ignore ambiguous ordering within a scoring second.
      const clock = Math.round(play.elapsed);
      if (original.goals.some(g => g.period === play.period && g.clock === clock)) continue;
      const before = original.goals.filter(g => g.period < play.period || (g.period === play.period && g.clock < clock));
      expect(play.margin).toBe(before.reduce((lead, g) => lead + (g.side === play.side ? 1 : -1), 0));
    }
  };
  try {
    const observed = simulateQuick({ ...setup, onBlock: play => plays.push(play) });
    expect(observed).toStrictEqual(original);
    expect(observed).not.toHaveProperty('onBlock');
  } finally { trace.hook = null; }
  expect(checked).toBe(plays.length);
  for (const side of ['home', 'away'] as const) {
    const blocks = plays.filter(p => p.side === side);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks).toHaveLength(original.team[side].blocks);
    for (const skater of original.skaters.filter(s => s.side === side)) {
      expect(blocks.filter(p => p.blocker === skater.id)).toHaveLength(skater.blocks);
    }
  }
});

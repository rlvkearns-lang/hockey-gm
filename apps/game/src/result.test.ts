/** The user club's result letter and its colour class: win, regulation loss, overtime and shootout losses, home and away. */
import { describe, expect, it } from 'vitest';
import type { GameLine } from './protocol';
import { outcomeOf } from './ui/games';

const game = (home: number, away: number, decidedIn: GameLine['decidedIn'] = 'regulation', label?: string): GameLine => ({ id: 'g', date: '2026-10-07', home: 'VAN', away: 'CGY', score: { home, away }, decidedIn, ...(label ? { label } : {}) });

describe('outcomeOf', () => {
  it('a win is a green W, home or away', () => {
    expect(outcomeOf(game(3, 0), 'VAN')).toEqual({ letter: 'W', cls: 'rl-w' });
    expect(outcomeOf(game(0, 3), 'CGY')).toEqual({ letter: 'W', cls: 'rl-w' });
    expect(outcomeOf(game(4, 3, 'overtime'), 'VAN')).toEqual({ letter: 'W', cls: 'rl-w' });
  });
  it('a regulation loss is a red L, home or away', () => {
    expect(outcomeOf(game(1, 2), 'VAN')).toEqual({ letter: 'L', cls: 'rl-l' });
    expect(outcomeOf(game(2, 1), 'CGY')).toEqual({ letter: 'L', cls: 'rl-l' });
  });
  it('an overtime or shootout loss reads OTL, in red', () => {
    expect(outcomeOf(game(2, 3, 'overtime'), 'VAN')).toEqual({ letter: 'OTL', cls: 'rl-otl' });
    expect(outcomeOf(game(3, 2, 'shootout'), 'CGY')).toEqual({ letter: 'OTL', cls: 'rl-otl' });
  });
  it('a playoff overtime loss is a plain loss; a game not played has none', () => {
    expect(outcomeOf(game(2, 3, 'overtime', 'Round 1, game 3'), 'VAN')).toEqual({ letter: 'L', cls: 'rl-l' });
    expect(outcomeOf({ id: 'g', date: 'd', home: 'VAN', away: 'CGY' }, 'VAN')).toBeNull();
  });
});

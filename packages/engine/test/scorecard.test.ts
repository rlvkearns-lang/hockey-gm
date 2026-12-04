import { describe, it, expect } from 'vitest';
import { tacticRow, tacticsMarkdown } from '../scripts/scorecard';
import { NHL_REFERENCE } from '../scripts/nhl-reference';
import type { GameRecord } from './helpers';

/** A game record with only what the tactics table reads (score; team lines for attempts and shots). */
const game = (home: number, away: number): GameRecord => ({
  score: { home, away },
  team: { home: { attempts: 50, shots: 25 }, away: { attempts: 48, shots: 24 } },
} as unknown as GameRecord);

describe('scorecard tactics table (information, no band)', () => {
  it('reads a points share, wins plus half the ties, beside the win share', () => {
    const r = tacticRow('x', [game(3, 1), game(2, 2), game(1, 1), game(0, 4)]);
    expect(r.win).toBe(0.25);
    expect(r.tie).toBe(0.5);
    expect(r.points).toBe(0.5);
  });

  it('prints the points share and its difference from the default', () => {
    const base = tacticRow('default', [game(1, 0), game(1, 1), game(0, 1), game(0, 1)]);
    const rush = tacticRow('offence rush', [game(2, 0), game(2, 0), game(1, 1), game(0, 1)]);
    const md = tacticsMarkdown([base, rush]).join('\n');
    expect(md).toContain('points share');
    // default: 0.25 + 0.25 / 2 = 0.375; rush: 0.5 + 0.25 / 2 = 0.625; +0.250 on points (+0.250 on wins too).
    const line = md.split('\n').find((l) => l.startsWith('| offence rush'))!;
    expect(line).toContain('0.625');
    expect(line.split('|').map((c) => c.trim())).toContain('+0.250');
    const head = md.split('\n').find((l) => l.startsWith('| home tactic'))!;
    expect(head.split('|').length).toBe(line.split('|').length);
  });
});

describe('scorecard: rows ruled known out of band', () => {
  // Controller ruling 2026-12-03 (with the owner's approval of the test changes): takeaways and attempts per
  // offensive-zone possession keep their bands and stay red; the scorecard marks them as owned by Part B.
  it('marks exactly takeaways and attempts per zone possession, bands unchanged', () => {
    const marked = NHL_REFERENCE.filter((r) => r.knownOut !== undefined);
    expect(marked.map((r) => r.key).sort()).toEqual(['attemptsPerOzonePossession', 'takeaways']);
    for (const r of marked) expect(r.knownOut).toBe('known out of band; owned by Part B (how a pressed puck is valued)');
    expect(NHL_REFERENCE.find((r) => r.key === 'attemptsPerOzonePossession')!.band[0]).toBe(0.30);
    expect(NHL_REFERENCE.find((r) => r.key === 'takeaways')!.band.map((x) => +x.toFixed(2))).toEqual([4.42, 8.22]);
  });
});

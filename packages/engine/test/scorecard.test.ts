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
  // Contact and flow, Task 13 (the plan): takeaways are back in band; a row still marked (attempts per offensive-zone
  // possession, if still out) is owned by the penalties round. (Replaces the controller's 2026-12-03 Part B marking test.)
  it('takeaways are no longer marked known out of band; any row still marked is owned by the penalties round', () => {
    expect(NHL_REFERENCE.find((r) => r.key === 'takeaways')!.knownOut).toBeUndefined();
    expect(NHL_REFERENCE.find((r) => r.key === 'takeaways')!.band.map((x) => +x.toFixed(2))).toEqual([4.42, 8.22]);
    for (const r of NHL_REFERENCE.filter((x) => x.knownOut !== undefined)) expect(r.knownOut).toContain('penalties round');
    // (Task 13 review, Minor 6: kept from the replaced test; the brief keeps this band.)
    expect(NHL_REFERENCE.find((r) => r.key === 'attemptsPerOzonePossession')!.band[0]).toBe(0.30);
  });
  // Task 13 rulings (controller, 2026-12-05): the cherry row is the loiter share; carrierEngagedShare at most 0.15; hard
  // clears 5 to 25.
  it('the contact and flow rows are on the scorecard with their bands', () => {
    for (const [k, lo, hi] of [['standstillOpenIceShare', 0, 0.016], ['strongerWinsShare', 0.60, 0.75], ['fallsPerGame', 6, 16], ['cherryLoiterShare', 0, 0.12], ['knockdownShare', 0.10, 0.35], ['carrierEngagedShare', 0, 0.15], ['hardClearsPerGame', 5, 25]] as const)
      expect(NHL_REFERENCE.find((r) => r.key === k)!.band).toEqual([lo, hi]);
  });
});

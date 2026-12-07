/** A rookie's deking follows the league file's gap to puck handling by group (final fix wave, I2). */
import { describe, expect, it } from 'vitest';
import { groupOf } from '@hockey/engine/src/styles';
import { makeRookie } from '../src/index';
import { streamOf } from '../src/growth';
import { leagueFile } from './helpers';

const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
const players = () => leagueFile().clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G');

describe("a rookie's deking minus puck handling, by group", () => {
  for (const [g, positions] of [['F', ['C', 'LW', 'RW']], ['D', ['LD', 'RD']]] as const) {
    it(`1,500 ${g === 'F' ? 'forwards' : 'defencemen'}: the median is within 1.5 of the league file's`, () => {
      const file = med(players().filter((p) => groupOf(p.position) === g).map((p) => p.attrs.deking - p.attrs.puckHandling));
      const made = Array.from({ length: 1500 }, (_, i) => {
        const id = `r2027-${i}`;
        return makeRookie(streamOf(7, id, 'rookie:test'), 'TOR', positions[i % positions.length]!, 66 + (i % 12), id, '2027-28');
      });
      const got = med(made.map((p) => p.attrs.deking - p.attrs.puckHandling));
      expect(Math.abs(got - file), `rookies ${got}, file ${file}`).toBeLessThanOrEqual(1.5);
    });
  }
});

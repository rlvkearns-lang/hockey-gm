import { expect, it } from 'vitest';
import league from '@hockey/data/league.json';
import { positionLabel, positionsOf } from './positions';

it('keeps primary first and does not infer a second position from a name or a line slot', () => {
  expect(positionLabel({ id: '8478444', position: 'RW' })).toBe('RW/LW');
  expect(positionsOf('8484901', 'C')).toEqual(['C', 'LW']);
  expect(positionsOf('8478444', 'G')).toEqual(['G']);
  expect(positionsOf('generated-1', 'RW')).toEqual(['RW']);
  const teams = new Set<string>();
  for (const team of league.clubs) for (const player of team.players) {
    const roles = positionsOf(player.id, player.position);
    expect(roles[0]).toBe(player.position);
    if (roles.length === 1) continue;
    expect(new Set(roles).size).toBe(roles.length);
    expect(roles.every(p => ['C', 'RW', 'LW'].includes(p))).toBe(true);
    teams.add(team.id);
  }
  expect(teams.size).toBe(league.clubs.length);
});

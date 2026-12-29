import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { loadFromJson, newLeague, saveToJson, simUntil, type LeagueFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { linesView, sharedIce } from './views-club';
import { fiveOnFive } from './ui/lines';
import { toi } from './format';

it('shows only measured minutes for the same skaters, team and phase across reload', () => {
  const start = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
  const plain = simUntil(start, simulateQuick, 'week');
  const st = simUntil(start, simulateQuick, 'week', undefined, { archiveSpecialTeams: true });
  expect(st.records).toEqual(plain.records);
  expect(sharedIce(plain)).toEqual({});
  const view = linesView(loadFromJson(saveToJson(st)));
  expect(view.together).toEqual(sharedIce(st).together);
  expect(linesView(st, 'EDM').together).toBeUndefined();
  expect(fiveOnFive(view, 'playoffs')).toBeNull();
  const group = view.together!.regular[0]!;
  const rows = fiveOnFive(view, 'regular')!.querySelectorAll('tbody tr');
  expect(rows[0]!.querySelectorAll('a')).toHaveLength(group.ids.length);
  expect(rows[0]!.textContent).toContain(toi(group.seconds));
  expect(rows[0]!.textContent).toContain(group.attemptsFor + '–' + group.attemptsAgainst);
  const without = { ...view, skaters: view.skaters.filter(p => p.id !== group.ids[0]) };
  expect(fiveOnFive(without, 'regular')?.querySelector('a[href*="' + group.ids[0] + '"]') ?? null).toBeNull();
  const played = st.schedule.filter(slot => {
    const game = st.results[slot.id];
    if (!game) return false;
    if (slot.home !== 'VAN' && slot.away !== 'VAN') {
      expect('units' in game.result).toBe(false);
      return false;
    }
    return true;
  });
  const measured = played.flatMap(s => {
    const game = st.results[s.id]!;
    return game.trimmed ? [] : game.result.units!;
  }).filter(g => g.ids.join() === group.ids.join());
  expect(measured.reduce((s, g) => s + g.seconds, 0)).toBe(group.seconds);
  expect(group.seconds).toBeGreaterThanOrEqual(600);
  const playoff = { ...st, schedule: played.map(slot => ({ ...slot, round: 1 as const })) };
  expect(sharedIce(playoff).together).toEqual({ regular: [], playoffs: view.together!.regular });
});

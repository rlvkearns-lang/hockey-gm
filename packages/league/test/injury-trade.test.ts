import { expect, it } from 'vitest';
import { nextHealth, recordAbsences } from '../src/injuries';
import { loadFromJson, saveToJson } from '../src/save';
import { newLeague } from '../src/season';
import { addDays } from '../src/util';
import { leagueFile } from './helpers';

it('attributes a missed game against the former club to the holder at puck drop', () => {
  const st = newLeague(leagueFile(), 'VAN', 7, { injuries: true });
  const [hit, first, meeting, next] = st.schedule.filter(g => [g.home, g.away].includes(st.userClub));
  const original = st.clubs.find(c => c.id === st.userClub)!;
  const other = st.clubs.find(c => c.id !== original.id && [meeting!.home, meeting!.away].includes(c.id))!;
  const player = original.players[0]!;
  st.health!.cases.push({
    id: player.id, name: player.name, team: original.id, season: st.season, game: hit!.id,
    day: hit!.day, period: 2, elapsed: 120, other: 'opponent', kind: 'hit', region: 'Upper body',
    diagnosis: 'Bruise', cleared: next!.day + 3, missed: [],
  });
  st.health!.latest[player.id] = 0;
  st.day = first!.day;
  recordAbsences(st, original, first!.id);
  const reload = () => loadFromJson(saveToJson(st)).health!.cases[0]!;
  expect(reload()).not.toHaveProperty('missedElsewhere');

  // A trade that morning. Both clubs record the same fixture ID.
  st.day = meeting!.day;
  const former = { ...original, players: original.players.filter(p => p.id !== player.id) };
  const holder = { ...other, players: [...other.players, player] };
  recordAbsences(st, former, meeting!.id);
  recordAbsences(st, holder, meeting!.id);
  expect(reload()).toMatchObject({ team: original.id, missed: [first!.id, meeting!.id], missedElsewhere: [meeting!.id] });

  // A later move back cannot reassign the earlier absence.
  st.day = next!.day;
  recordAbsences(st, original, next!.id);
  expect(reload()).toMatchObject({ missed: [first!.id, meeting!.id, next!.id], missedElsewhere: [meeting!.id] });
  const carry = nextHealth(st, addDays(st.start, st.day + 1)).cases[0]!;
  expect(carry.missed).toEqual([]);
  expect(carry).not.toHaveProperty('missedElsewhere');
  expect(reload().missedElsewhere).toEqual([meeting!.id]);
  for (const invalid of [[hit!.id], [meeting!.id, meeting!.id], null, 'not a list']) {
    Object.assign(st.health!.cases[0]!, { missedElsewhere: invalid });
    expect(reload).toThrow(/health/);
  }
});

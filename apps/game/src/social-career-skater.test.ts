import { expect, it } from 'vitest';
import { careerBaseFrom, makeRookie, newLeague, simUntil, type LeagueState, type SkaterLine } from '@hockey/league';
import { streamOf } from '@hockey/league/src/growth';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from './league-file';
import { socialPosts } from './social';

it('credits point 500 once when a multi-point night takes a skater past it, only with supporting totals', () => {
  const id = 'p2017-74';
  const team = leagueFile.clubs.find(c => c.id === 'TOR')!;
  const man = makeRookie(streamOf(7, id, 'centre'), team.id, 'C', 96, id, leagueFile.season);
  const spot = team.players.filter(p => p.position === 'C').sort((a, b) => b.overall - a.overall)[0]!;
  const players = team.players.map(p => p === spot ? { ...man, age: 27, number: spot.number } : p);
  const clubs = leagueFile.clubs.map(c => c === team ? { ...team, players } : c);
  let st = newLeague({ ...leagueFile, clubs }, team.id, 7, { growth: true });
  const points = (s: LeagueState) => {
    const line = s.stats.regular.skaters[id];
    return line ? line.g + line.a : 0;
  };
  // Replay the first multi-point game with a controlled six-season book.
  // Leave the entire current season, including the scoring plays, untouched.
  for (let i = 0; i < 20; i++) {
    const next = simUntil(st, simulateQuick, 'nextUserGame');
    if (points(next) - points(st) < 2) { st = next; continue; }
    const r = Array.from({ length: 6 }, (_, j): SkaterLine =>
      [2020 + j, team.id, 80, 32, j === 5 ? 57 - points(st) : 50, 8, 14, 211, 92000]);
    st.careers = { [id]: { r, p: [] } };
    st.careerBase = careerBaseFrom(st.clubs, undefined, st.careers);
    const base = st.careerBase[id]!;
    const gp = base[0]!, goals = base[1]!, assists = base[2]!;
    expect(goals + assists + points(st)).toBe(499);
    const night = simUntil(st, simulateQuick, 'nextUserGame');
    expect(goals + assists + points(night)).toBeGreaterThan(500);
    const marks = (s: LeagueState) => socialPosts(s, 100).filter(p =>
      p.id.startsWith('milestone:') && p.id.includes(':' + id + ':') && p.text.includes('500 career points'));
    expect(marks(night)).toHaveLength(1);
    expect(marks(night)[0]!.text).toContain(man.name);
    expect(marks({ ...night, careerBase: {} })).toEqual([]);
    expect(marks({ ...night, careerBase: { [id]: [gp, goals, assists - 20] } })).toEqual([]);
    return;
  }
  throw Error('No multi-point game in the opening twenty');
}, 30000);

/**
 * The coach: the same deployment the ratings were calibrated under (packages/data season.ts simTeam) for every real
 * club, a legal line-up from a short or odd roster (Review Focus 1), and the owner's lines kept where they can be and
 * filled by the coach, with a note, where they name a man who cannot play (Review Focus 2).
 */
import { describe, expect, it } from 'vitest';
import { coachUnits, mapDiff, simulateQuick, type SimTeam } from '@hockey/sim';
import { simTeam } from '../../data/src/season';
import { backupEvery, clubUnits, coachPlan, coachSetup, startsBackup } from '../src/coach';
import { newLeague } from '../src/season';
import type { ClubState, LeaguePlayer } from '../src/types';
import { leagueFile } from './helpers';

const league = () => newLeague(leagueFile(), 'TOR', 1);

/** A seed on which the coach's rotation keeps the starter in net, whatever the gap between the club's goalies. */
function starterSeed(): number {
  const any = (s: number) => [0, mapDiff(12), Infinity].some((gap) => startsBackup({ backToBack: false, gameSeed: s }, gap));
  let s = 1; while (any(s)) s++; return s;
}

/** The line-up is legal: each dressed man once, nobody scratched or missing in a slot, 4 lines and 3 pairs when possible. */
function expectLegal(team: SimTeam, club: ClubState) {
  const ids = [...team.lines.forwards.flat(), ...team.lines.defence.flat()];
  expect(new Set(ids).size).toBe(ids.length);
  const roster = new Map(club.players.map((p) => [p.id, p]));
  const scratched = new Set(team.scratches ?? []);
  for (const id of [...ids, team.lines.goalie]) {
    expect(roster.has(id), id).toBe(true);
    expect(scratched.has(id), id).toBe(false);
    expect(club.scratches.includes(id), id).toBe(false);
  }
  expect(ids.includes(team.lines.goalie)).toBe(false);
  for (const id of club.scratches) expect(scratched.has(id)).toBe(true);
}

describe('the coach', () => {
  it('lines up every real club exactly as the calibration did (data season.ts simTeam)', () => {
    const file = leagueFile();
    const st = league();
    const seed = starterSeed();
    for (const fc of file.clubs) {
      const club = st.clubs.find((c) => c.id === fc.id)!;
      const mine = coachSetup(club, { backToBack: false, gameSeed: seed });
      const theirs = simTeam(fc);
      expect(mine.lines, fc.id).toEqual(theirs.lines);
      expect([...(mine.scratches ?? [])].sort(), fc.id).toEqual([...(theirs.scratches ?? [])].sort());
      expect(mine.tactics).toEqual(theirs.tactics);
      expect(mine.id).toBe(theirs.id);
      expect(mine.abbr).toBe(theirs.abbr);
    }
  });

  it('starts the backup on the second day of a back-to-back and one game in backupEvery(gap) otherwise (every club)', () => {
    for (const club of league().clubs) {
      // The coach's order: overall, then real ice time, then the NHL id.
      const g = club.players.filter((p) => p.position === 'G').sort((a, b) => b.overall - a.overall || (b.real?.toi ?? 0) - (a.real?.toi ?? 0) || a.nhlId - b.nhlId);
      expect(coachSetup(club, { backToBack: true, gameSeed: 7 }).lines.goalie, club.id).toBe(g[1]!.id);
      let backup = 0;
      for (let s = 0; s < 1000; s++) if (coachSetup(club, { backToBack: false, gameSeed: s }).lines.goalie === g[1]!.id) backup++;
      const want = 1000 / backupEvery(g[0]!.overall - g[1]!.overall);
      expect(Math.abs(backup - want), club.id).toBeLessThan(50);
    }
  });

  it('rotates a close pair more: one in 3 within 5 points of overall, one in 4 within 12, else one in 5', () => {
    // Gaps of 5 and 12 overall points on the tuned scale, moved by the sim's RATING_MAP (Task 12, ruling T12.1).
    expect([0, 5, 6, 12, 13, 40].map(mapDiff).map(backupEvery)).toEqual([3, 3, 4, 4, 5, 5]);
  });

  it('ices a legal line-up from a short or odd roster, and the game plays (Review Focus 1)', () => {
    const base = league().clubs.find((c) => c.id === 'EDM')!;
    const by = (pos: string[]) => base.players.filter((p) => pos.includes(p.position));
    const odd = { ...by(['C'])[0]!, id: 'odd1', position: 'X' } as unknown as LeaguePlayer;
    const rosters: [string, LeaguePlayer[]][] = [
      ['11 forwards, 5 defencemen, 1 goalie', [...by(['C', 'LW', 'RW']).slice(0, 11), ...by(['LD', 'RD']).slice(0, 5), by(['G'])[0]!]],
      ['8 forwards, 9 defencemen, 2 goalies', [...by(['C', 'LW', 'RW']).slice(0, 8), ...by(['LD', 'RD']), ...base.players.filter((p) => p.position === 'LD').map((p) => ({ ...p, id: p.id + 'b' })), ...by(['G'])]],
      ['a player at a position the lines do not use', [...by(['C', 'LW', 'RW']).slice(0, 11), odd, ...by(['LD', 'RD']).slice(0, 6), ...by(['G'])]],
      ['only centres and one defenceman', [...by(['C']), ...base.players.filter((p) => p.position !== 'G').slice(0, 2).map((p) => ({ ...p, id: p.id + 'c', position: 'C' as const })), by(['LD', 'RD'])[0]!, by(['G'])[0]!]],
      ['no goalie', [...by(['C', 'LW', 'RW']), ...by(['LD', 'RD'])]],
    ];
    const other = coachSetup(league().clubs.find((c) => c.id === 'TOR')!, { backToBack: false, gameSeed: 1 });
    for (const [what, players] of rosters) {
      const club: ClubState = { ...base, players };
      const team = coachSetup(club, { backToBack: false, gameSeed: 3 });
      if (what !== 'no goalie') expectLegal(team, club);
      const res = simulateQuick({ home: team, away: other, seed: 5, kind: 'regular' });
      expect(res.score.home + res.score.away, what).toBeGreaterThanOrEqual(0);
      expect(res.skaters.filter((l) => l.side === 'home').length, what).toBeGreaterThanOrEqual(Math.min(18, players.filter((p) => p.position !== 'G').length) - 1);
    }
  });

  it('keeps the owner lines and fills a scratched or missing man with the coach, saying so (Review Focus 2)', () => {
    const base = league().clubs.find((c) => c.id === 'TOR')!;
    const coach = coachSetup(base, { backToBack: false, gameSeed: starterSeed() });
    const own = structuredClone(coach.lines);
    // Swap lines 1 and 2: a legitimate owner choice the coach must keep.
    [own.forwards[0], own.forwards[1]] = [own.forwards[1]!, own.forwards[0]!];
    const scratchedMan = own.forwards[0]![1];
    own.defence[2]![0] = 'nobody-123';
    const club: ClubState = { ...base, lines: own, scratches: [scratchedMan] };
    const plan = coachPlan(club, { backToBack: false, gameSeed: 1 });
    expectLegal(plan.team, club);
    expect(plan.team.lines.forwards[1]).toEqual(coach.lines.forwards[0]);
    expect(plan.team.lines.forwards[0]![0]).toBe(own.forwards[0]![0]);
    expect(plan.team.lines.forwards[0]![2]).toBe(own.forwards[0]![2]);
    expect(plan.team.lines.forwards[0]![1]).not.toBe(scratchedMan);
    expect(plan.team.lines.defence[2]![0]).not.toBe('nobody-123');
    expect(plan.notes.some((n) => n.includes(base.players.find((q) => q.id === scratchedMan)!.name) && n.includes('scratched') && !n.includes(scratchedMan))).toBe(true);
    expect(plan.notes.some((n) => !n.includes('nobody-123') && n.includes('not on the roster'))).toBe(true);
    // A man named twice is kept once.
    const twice = structuredClone(coach.lines);
    twice.forwards[3]![0] = twice.forwards[0]![0];
    const p2 = coachPlan({ ...base, lines: twice }, { backToBack: false, gameSeed: 1 });
    expectLegal(p2.team, base);
    expect(p2.notes.some((n) => n.includes('already'))).toBe(true);
    // The owner's goalie starts every game; a scratched owner goalie falls back to the coach, with a note.
    const g = base.players.filter((p) => p.position === 'G').sort((a, b) => a.overall - b.overall)[0]!;
    expect(coachSetup({ ...base, goalie: g.id }, { backToBack: true, gameSeed: 1 }).lines.goalie).toBe(g.id);
    const p3 = coachPlan({ ...base, goalie: g.id, scratches: [g.id] }, { backToBack: false, gameSeed: starterSeed() });
    expect(p3.team.lines.goalie).not.toBe(g.id);
    expect(p3.notes.some((n) => n.includes(g.name) && !n.includes(g.id))).toBe(true);
  });

  it('leaves the units to the sim, which plays exactly the coachUnits units (ruling S1)', () => {
    const st = league();
    for (const [h, a] of [['TOR', 'MTL'], ['EDM', 'CGY'], ['COL', 'DAL']] as const) {
      const home = coachSetup(st.clubs.find((c) => c.id === h)!, { backToBack: false, gameSeed: 9 });
      const away = coachSetup(st.clubs.find((c) => c.id === a)!, { backToBack: false, gameSeed: 10 });
      expect(home.units).toBeUndefined();
      const implicit = simulateQuick({ home, away, seed: 77, kind: 'regular' });
      const explicit = simulateQuick({ home: { ...home, units: coachUnits(home) }, away: { ...away, units: coachUnits(away) }, seed: 77, kind: 'regular' });
      expect(explicit).toEqual(implicit);
    }
    const tor = st.clubs.find((c) => c.id === 'TOR')!;
    expect(clubUnits(tor).powerPlay.length).toBe(2);
    expect(clubUnits(tor).penaltyKill[0]!.length).toBe(4);
  });

  it('never dresses more than 12 forwards, 6 defencemen and 2 goalies', () => {
    for (const club of league().clubs) {
      const team = coachSetup(club, { backToBack: false, gameSeed: 2 });
      const out = new Set(team.scratches);
      const dressed = club.players.filter((p) => !out.has(p.id));
      expect(dressed.filter((p) => p.position === 'G').length).toBe(2);
      expect(dressed.length).toBe(20);
    }
  });
});

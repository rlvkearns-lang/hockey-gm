/**
 * Three seasons roll over on the real file through the real stats sim (Task 5; run by `npm -w packages/league run
 * test:seasons`, not by the default test run): seed 1, growth on, every team left to the coach, each season the regular
 * season, the playoffs, `closeSeason` and `startNextSeason` (scripts/seasons-scorecard.ts `playSeed`, the scorecard's
 * own reading). Bars: goals a game 2.90 to 3.25 each season; the mean overall of dressed players within 1.0 of season
 * 1's; every team dresses a legal line-up on each day 0 (twelve forwards, six defencemen and a goalie of its own, no man
 * twice; after a summer, at least 14 forwards, 8 defencemen and 3 goalies); the runaway guards each season: no player
 * gains more than 16 overall in a year, scores more than 165 points or more than 80 goals.
 */
import { describe, expect, it } from 'vitest';
import { coachSetup } from '../src/coach';
import type { LeagueState } from '../src/types';
import { playSeed } from '../scripts/seasons-scorecard';
import { leagueFile } from './helpers';

const SEASONS = 3;

describe('three seasons on the real file', () => {
  it('goals a game in band each season, the dressed overall holds, a legal line-up every day 0, no runaway player', () => {
    let day0 = 0;
    const legal = (st: LeagueState) => {
      for (const c of st.clubs) {
        const g = { F: 0, D: 0, G: 0 };
        for (const p of c.players) g[p.position === 'G' ? 'G' : p.position === 'LD' || p.position === 'RD' ? 'D' : 'F']++;
        if (day0 > 0) {
          expect(g.F, `${st.season} ${c.id} forwards`).toBeGreaterThanOrEqual(14);
          expect(g.D, `${st.season} ${c.id} defencemen`).toBeGreaterThanOrEqual(8);
          expect(g.G, `${st.season} ${c.id} goalies`).toBeGreaterThanOrEqual(3);
        }
        const team = coachSetup(c, { backToBack: false, gameSeed: 1 });
        const ids = new Set(c.players.map((p) => p.id));
        const f = team.lines.forwards.flat(), d = team.lines.defence.flat();
        expect([f.length, d.length], `${st.season} ${c.id}`).toEqual([12, 6]);
        expect(new Set([...f, ...d]).size, `${st.season} ${c.id}`).toBe(18);
        for (const id of [...f, ...d, team.lines.goalie]) expect(ids.has(id), `${st.season} ${c.id} ${id}`).toBe(true);
      }
      day0++;
    };
    const rec = playSeed(leagueFile(), 1, SEASONS, legal);
    expect(day0).toBe(SEASONS + 1);
    const first = rec.seasons[0]!.dressedOverall;
    rec.seasons.forEach((s, i) => {
      const gpg = s.goals / s.teamGames;
      console.log(`season ${i + 1}: goals a game ${gpg.toFixed(3)}, dressed overall ${s.dressedOverall.toFixed(2)}`);
      expect(gpg, `season ${i + 1} goals a game`).toBeGreaterThanOrEqual(2.9);
      expect(gpg, `season ${i + 1} goals a game`).toBeLessThanOrEqual(3.25);
      expect(Math.abs(s.dressedOverall - first), `season ${i + 1} dressed overall`).toBeLessThanOrEqual(1);
      expect(s.maxGain, `season ${i + 1} largest one-year gain`).toBeLessThanOrEqual(16);
      expect(s.maxPoints, `season ${i + 1} most points`).toBeLessThanOrEqual(165);
      expect(s.maxGoals, `season ${i + 1} most goals`).toBeLessThanOrEqual(80);
    });
  }, 300_000);
});

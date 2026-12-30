import { expect, it } from 'vitest';
import { simulateQuick, type SimSetup, type SimUnit } from '../src';
import { trace, type TraceStretch } from '../src/trace';
import { averageTeam } from './helpers';

const home = averageTeam(1, 'Home', 'HOM');
const away = averageTeam(2, 'Away', 'AWY');

/** Rebuild from the untracked game, including the whistle in the attempt
 * totals and removing its penalty shots before crediting the skaters. */
function fromTrace(stretches: TraceStretch[], side: 'home' | 'away'): SimUnit[] {
  const rows = new Map<string, SimUnit>();
  for (const [i, x] of stretches.entries()) {
    if (x.homePulled || x.awayPulled || x.home.length !== 5 || x.away.length !== 5) continue;
    const attempts = {
      home: x.homeAttempts - (stretches[i - 1]?.homeAttempts ?? 0),
      away: x.awayAttempts - (stretches[i - 1]?.awayAttempts ?? 0),
    };
    for (const p of x.penalties) if (p.kind === 'shot') attempts[p.side === 'home' ? 'away' : 'home']--;
    const other = side === 'home' ? 'away' : 'home';
    for (const ids of [x[side].slice(0, 3).sort(), x[side].slice(3).sort()]) {
      const key = JSON.stringify(ids);
      const prev = rows.get(key);
      rows.set(key, {
        ids, seconds: (prev?.seconds ?? 0) + x.played,
        attemptsFor: (prev?.attemptsFor ?? 0) + attempts[side],
        attemptsAgainst: (prev?.attemptsAgainst ?? 0) + attempts[other],
        goalsFor: (prev?.goalsFor ?? 0) + Number(x.goal?.side === side),
        goalsAgainst: (prev?.goalsAgainst ?? 0) + Number(x.goal?.side === other),
      });
    }
  }
  return [...rows.values()];
}

it('tracks the skaters who shared five-on-five ice without changing a play', () => {
  // Pulled goalie, replacements, four on four, both overtime formats, a penalty shot.
  const games: SimSetup[] = [1, 2, 11, 62].map(seed => ({ home, away, seed, kind: 'regular' }));
  games.push({ home, away, seed: 11, kind: 'playoff' });
  for (const setup of games) {
    const stretches: TraceStretch[] = [];
    trace.hook = x => stretches.push(x);
    let original;
    try { original = simulateQuick(setup); } finally { trace.hook = null; }
    expect(original).not.toHaveProperty('units');
    for (const side of ['home', 'away'] as const) {
      const { units, ...result } = simulateQuick({ ...setup, trackUnits: side });
      expect(JSON.stringify(result)).toBe(JSON.stringify(original));
      expect(units).toEqual(fromTrace(stretches, side));
    }
  }
});

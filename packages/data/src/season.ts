/**
 * Playing the league file in the stats sim (the build's calibration and the sanity script): each club dresses its twelve
 * forwards, six defencemen and two goalies with the most real ice time over the two seasons, the goalie with the most
 * starting every game (the sim's coach makes the lines and units), and the clubs meet in rotation by the circle method,
 * home and away alternating.
 */
import { simulateQuick, type SimResult, type SimTeam } from '@hockey/sim';
import type { ClubFile, LeaguePlayer } from './build';

const toi = (p: LeaguePlayer) => p.real?.toi ?? 0;
export const isForward = (p: { position: string }) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
export const isDefence = (p: { position: string }) => p.position === 'LD' || p.position === 'RD';

/** The players a club dresses: twelve forwards, six defencemen, two goalies by real ice time (overall breaks ties). */
export function dressed(c: ClubFile): { forwards: LeaguePlayer[]; defence: LeaguePlayer[]; goalies: LeaguePlayer[] } {
  const most = (f: (p: LeaguePlayer) => boolean, n: number) => c.players.filter(f).sort((a, b) => toi(b) - toi(a) || b.overall - a.overall || a.nhlId - b.nhlId).slice(0, n);
  return { forwards: most(isForward, 12), defence: most(isDefence, 6), goalies: most((p) => p.position === 'G', 2) };
}

export function simTeam(c: ClubFile): SimTeam {
  const d = dressed(c);
  const on = new Set([...d.forwards, ...d.defence, ...d.goalies].map((p) => p.id));
  return {
    id: c.id.toLowerCase(), name: c.name, abbr: c.id, players: c.players,
    lines: { forwards: [], defence: [], goalie: d.goalies[0]!.id },
    tactics: { forecheck: 'balanced', shiftSeconds: { forwards: 45, defence: 55 } },
    scratches: c.players.filter((p) => !on.has(p.id)).map((p) => p.id),
  };
}

/** Round r of the circle method over n clubs (n even): [home, away] index pairs. */
export function round(n: number, r: number): [number, number][] {
  const m = n - 1, k = r % m;
  const at = (j: number) => (j === 0 ? 0 : 1 + ((j - 1 + k) % m));
  const out: [number, number][] = [];
  for (let j = 0; j < n / 2; j++) { const x = at(j), y = at(n - 1 - j); out.push((j + r) % 2 === 0 ? [x, y] : [y, x]); }
  return out;
}

/** Plays `rounds` rounds (each club one game a round) with seeds from `seed`; calls `each` with every result. */
export function playRounds(clubs: ClubFile[], rounds: number, seed: number, each: (res: SimResult, home: number, away: number) => void): void {
  const teams = clubs.map(simTeam);
  for (let r = 0; r < rounds; r++) {
    for (const [h, a] of round(teams.length, r)) each(simulateQuick({ home: teams[h]!, away: teams[a]!, seed: seed + r * 1000 + h, kind: 'regular' }), h, a);
  }
}

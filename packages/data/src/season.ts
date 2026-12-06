/**
 * Playing the league file in the stats sim (the build's calibration and the sanity script), as the season layer will:
 * each club dresses its twelve forwards, six defencemen and two goalies with the best overall (real ice time breaks
 * ties), and hands the sim its lines: forwards in threes by the sim's even-strength value (roles.ts: line 1 the best
 * three, and so on; the centre slot to a centre of the three if there is one, the wings by their side where they can),
 * defencemen in pairs by it (a right shot on the right), the goalie with the best overall starting every game. The sim's coach makes the special
 * units. The clubs meet in rotation by the circle method, home and away alternating.
 */
import { evenValue, mapLevel, simulateQuick, type SimResult, type SimTeam } from '@hockey/sim';
import type { ClubFile, LeaguePlayer } from './build';

const toi = (p: LeaguePlayer) => p.real?.toi ?? 0;
export const isForward = (p: { position: string }) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
export const isDefence = (p: { position: string }) => p.position === 'LD' || p.position === 'RD';

const byOverall = (a: LeaguePlayer, b: LeaguePlayer) => b.overall - a.overall || toi(b) - toi(a) || a.nhlId - b.nhlId;
/** Line order: the sim's even-strength value (offence and defence, packages/sim roles.ts), then as byOverall. */
const byEven = (a: LeaguePlayer, b: LeaguePlayer) => evenValue(b) - evenValue(a) || byOverall(a, b);

/** The players a club dresses: twelve forwards, six defencemen, two goalies by overall (real ice time breaks ties). */
export function dressed(c: ClubFile): { forwards: LeaguePlayer[]; defence: LeaguePlayer[]; goalies: LeaguePlayer[] } {
  const most = (f: (p: LeaguePlayer) => boolean, n: number) => c.players.filter(f).sort(byOverall).slice(0, n);
  return { forwards: most(isForward, 12), defence: most(isDefence, 6), goalies: most((p) => p.position === 'G', 2) };
}

export function simTeam(c: ClubFile): SimTeam {
  const d = dressed(c);
  const on = new Set([...d.forwards, ...d.defence, ...d.goalies].map((p) => p.id));
  return {
    id: c.id.toLowerCase(), name: c.name, abbr: c.id, players: c.players,
    lines: lines(d.forwards, d.defence, d.goalies[0]!),
    tactics: { forecheck: 'balanced', shiftSeconds: { forwards: 45, defence: 55 } },
    scratches: c.players.filter((p) => !on.has(p.id)).map((p) => p.id),
  };
}

/** A forward trio as [LW, C, RW]: a centre in the middle (the best if two), the others on their own side where they can. */
function trio(three: LeaguePlayer[]): [string, string, string] {
  const rest = [...three];
  const ci = rest.findIndex((p) => p.position === 'C');
  const centre = rest.splice(ci >= 0 ? ci : 0, 1)[0]!;
  const li = Math.max(0, rest.findIndex((p) => p.position === 'LW') >= 0 ? rest.findIndex((p) => p.position === 'LW') : rest.findIndex((p) => p.position !== 'RW'));
  const left = rest[li]!, right = rest[1 - li]!;
  return [left.id, centre.id, right.id];
}

/** Lines by the even-strength value (forwards best first in threes, defencemen in pairs as [LD, RD]) and the starter. */
export function lines(forwards: LeaguePlayer[], defence: LeaguePlayer[], goalie: LeaguePlayer): SimTeam['lines'] {
  const f = [...forwards].sort(byEven), d = [...defence].sort(byEven);
  const fl: [string, string, string][] = [];
  for (let i = 0; i + 3 <= f.length; i += 3) fl.push(trio(f.slice(i, i + 3)));
  const dl: [string, string][] = [];
  for (let i = 0; i + 2 <= d.length; i += 2) {
    const [a, b] = [d[i]!, d[i + 1]!];
    dl.push(a.position === 'RD' && b.position !== 'RD' ? [b.id, a.id] : [a.id, b.id]);
  }
  return { forwards: fl, defence: dl, goalie: goalie.id };
}

/** Round r of the circle method over n clubs (n even): [home, away] index pairs. */
export function round(n: number, r: number): [number, number][] {
  const m = n - 1, k = r % m;
  const at = (j: number) => (j === 0 ? 0 : 1 + ((j - 1 + k) % m));
  const out: [number, number][] = [];
  for (let j = 0; j < n / 2; j++) { const x = at(j), y = at(n - 1 - j); out.push((j + r) % 2 === 0 ? [x, y] : [y, x]); }
  return out;
}

/** A rating on the tuned scale as the shown scale stores it: through the map, to one decimal (exact for a whole old rating). */
export const shownRating = (old: number): number => Math.round(mapLevel(old) * 10) / 10;
/** A man with his ratings on the shown scale (the sim reads those; it moves them back to the tuned scale it was fitted on). */
export function shownPlayer<T extends { attrs: object; goalie: object | null }>(p: T): T {
  const move = <R extends object>(r: R): R => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, shownRating(v as number)])) as R;
  return { ...p, attrs: move(p.attrs), goalie: p.goalie === null ? null : move(p.goalie) };
}

/**
 * Plays `rounds` rounds (each club one game a round) with seeds from `seed`; calls `each` with every result. `fromTuned`: the
 * clubs hold ratings on the tuned scale (the build's calibration), moved to the shown one before they play; else they are the
 * league file's.
 */
export function playRounds(clubs: ClubFile[], rounds: number, seed: number, each: (res: SimResult, home: number, away: number) => void, fromTuned = false): void {
  const teams = clubs.map((c) => (fromTuned ? simTeam({ ...c, players: c.players.map(shownPlayer) }) : simTeam(c)));
  for (let r = 0; r < rounds; r++) {
    for (const [h, a] of round(teams.length, r)) each(simulateQuick({ home: teams[h]!, away: teams[a]!, seed: seed + r * 1000 + h, kind: 'regular' }), h, a);
  }
}

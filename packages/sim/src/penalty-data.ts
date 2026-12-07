/**
 * The NHL's penalties as the sim draws them: the table of moments (what each side was called for at one whistle, and how
 * often in each period), who commits each call, and the real numbers the bars are measured against. All of it is read
 * from data/nhl-penalties-2025-26.json (and the playoffs' file), written by scripts/fetch-nhl-penalties.mjs; nothing here
 * is typed in by hand but the wording of a call.
 *
 * A call is `descKey:TYPEminutes` in the file (`roughing:MIN2`). Types: MIN minor (a double minor is MIN of 4), BEN bench
 * minor, MAJ major, MIS misconduct, GAM game misconduct, MAT match penalty, PS penalty shot (0 minutes).
 *
 * A moment is in one of three families. `fight`: it holds a fighting major. `call`: not that, and one side only was
 * called. `scrum`: both sides were called and nobody fought. (A moment with fighting on one side only, one in the 2025-26
 * season, is a fight too: its other fighter was not given a penalty.)
 */
import raw from '../../../data/nhl-penalties-2025-26.json';
import rawPlayoffs from '../../../data/nhl-penalties-2025-26-playoffs.json';

export type CallType = 'MIN' | 'BEN' | 'MAJ' | 'MIS' | 'GAM' | 'MAT' | 'PS';
export type CallItem = { key: string; type: CallType; minutes: number; label: string; bench: boolean };
export type Moment = { family: 'call' | 'scrum' | 'fight'; a: CallItem[]; b: CallItem[]; n: number; byPeriod: [number, number, number, number]; answer: boolean };

type File = {
  games: number; penalties: number; pim: number;
  byTypePos: Record<string, { F?: number; D?: number; G?: number; bench?: number }>;
  byPeriod: Record<string, number>;
  groups: Record<string, { n: number; p: [number, number, number, number] }>;
  fights: { total: number; games: number; byPeriod: Record<string, number>; perGame: Record<string, number> };
  players: { fights: number[]; pimTop: number[] };
};
const FILE = raw as unknown as File;
const PLAYOFFS = rawPlayoffs as unknown as File;

const TYPES: readonly string[] = ['MIN', 'BEN', 'MAJ', 'MIS', 'GAM', 'MAT', 'PS'];

// --- Wording ---------------------------------------------------------------------------------------------------------

const WORDS: Record<string, string> = {
  'delaying-game': 'Delay of game',
  'delaying-game-puck-over-glass': 'Delay of game, puck over the glass',
  'delaying-game-unsuccessful-challenge': 'Delay of game, unsuccessful challenge',
  'delaying-game-face-off-violation': 'Delay of game, face-off violation',
  'delaying-game-bench-face-off-violation': 'Delay of game, face-off violation',
  'delaying-game-illegal-play-by-goalie': 'Delay of game, illegal play by goalie',
  'delaying-game-smothering-puck': 'Delay of game, smothering the puck',
  'delaying-game-bench': 'Delay of game',
  'too-many-men-on-the-ice': 'Too many men on the ice',
  'high-sticking-double-minor': 'High-sticking',
  'high-sticking': 'High-sticking',
  'cross-checking': 'Cross-checking',
  'abuse-of-officials': 'Abuse of officials',
  'game-misconduct-head-coach': 'Game misconduct, head coach',
  'interference-goalkeeper': 'Goalie interference',
  'goalie-leave-crease': 'Goalie leaving the crease',
  'closing-hand-on-puck': 'Closing hand on puck',
  'roughing-removing-opponents-helmet': 'Roughing, removing opponent\'s helmet',
  'playing-without-a-helmet': 'Playing without a helmet',
  'unsportsmanlike-conduct-bench': 'Unsportsmanlike conduct',
  'interference-bench': 'Interference',
};
const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A call as the NHL words it: "Tripping", "Fighting (major)", "Too many men on the ice (bench)", "High-sticking (double minor)". */
export function callLabel(key: string, type: CallType, minutes: number): string {
  if (type === 'PS') {
    const what = key.replace(/^ps-/, '').replace(/-on-breakaway$/, '').replace(/-/g, ' ');
    return `Penalty shot, ${what}`;
  }
  const base = WORDS[key] ?? sentence(key.replace(/-/g, ' '));
  if (type === 'MAJ') return `${base} (major)`;
  if (type === 'BEN') return `${base} (bench)`;
  if (type === 'MIN' && minutes === 4) return `${base} (double minor)`;
  if (type === 'MAT' && key !== 'match-penalty') return `${base} (match)`;
  return base;
}

// --- Who commits a call ----------------------------------------------------------------------------------------------

/** Shares (sum 1) of who commits a call, by `key|TYPE|minutes`; a call only the bench makes is not in it. */
export const CALL_SPLIT: Record<string, { F: number; D: number; G: number }> = (() => {
  const out: Record<string, { F: number; D: number; G: number }> = {};
  for (const [k, v] of Object.entries(FILE.byTypePos)) {
    const F = v.F ?? 0, D = v.D ?? 0, G = v.G ?? 0, s = F + D + G;
    if (s > 0) out[k] = { F: F / s, D: D / s, G: G / s };
  }
  return out;
})();

/** Whether a call is the bench's (a coach, too many men): more of its calls were made by no player than by players. */
const isBench = (k: string): boolean => {
  const v = FILE.byTypePos[k];
  return v !== undefined && (v.bench ?? 0) > (v.F ?? 0) + (v.D ?? 0) + (v.G ?? 0);
};

// --- The table of moments --------------------------------------------------------------------------------------------

function parseCall(s: string): CallItem {
  const m = /^(.+):([A-Z]+)(\d+)$/.exec(s);
  if (m === null || !TYPES.includes(m[2]!)) throw new Error(`NHL penalties: bad call ${s}`);
  const key = m[1]!, type = m[2] as CallType, minutes = Number(m[3]);
  return { key, type, minutes, label: callLabel(key, type, minutes), bench: type === 'BEN' || key.includes('coach') || isBench(`${key}|${type}|${minutes}`) };
}

const HITS = ['boarding', 'charging', 'elbowing', 'kneeing', 'clipping', 'checking-from-behind', 'illegal-check-to-head'];
const isFighting = (c: CallItem): boolean => c.key === 'fighting' && c.type === 'MAJ';

function moments(f: File): { call: Moment[]; scrum: Moment[]; fight: Moment[] } {
  const out = { call: [] as Moment[], scrum: [] as Moment[], fight: [] as Moment[] };
  for (const [sig, g] of Object.entries(f.groups)) {
    const sides = sig.split(' vs ').map((s) => s.split('+').map(parseCall));
    const a = sides[0] ?? [], b = sides[1] ?? [];
    const family: Moment['family'] = [...a, ...b].some(isFighting) ? 'fight' : b.length === 0 ? 'call' : 'scrum';
    const answer = family === 'fight' && [...a, ...b].some((c) => HITS.includes(c.key) || (c.type === 'MAJ' && c.key !== 'fighting'));
    out[family].push({ family, a, b, n: g.n, byPeriod: [g.p[0], g.p[1], g.p[2], g.p[3]], answer });
  }
  return out;
}

export const MOMENTS: { call: Moment[]; scrum: Moment[]; fight: Moment[] } = moments(FILE);

// --- The real numbers ------------------------------------------------------------------------------------------------

const sumMoments = (list: Moment[], f: (c: CallItem) => boolean): number =>
  list.reduce((s, m) => s + m.n * [...m.a, ...m.b].filter(f).length, 0);
const ALL = [...MOMENTS.call, ...MOMENTS.scrum, ...MOMENTS.fight];
const count = (f: (c: CallItem) => boolean): number => sumMoments(ALL, f);

const games = FILE.games;
const calls = FILE.penalties;
const playerCalls = (g: 'F' | 'D' | 'G'): number => Object.values(FILE.byTypePos).reduce((s, v) => s + (v[g] ?? 0), 0);
const perGame = FILE.fights.perGame;
const fightPeriods = [1, 2, 3].map((p) => FILE.fights.byPeriod[String(p)] ?? 0);
const fightSum = fightPeriods.reduce((s, x) => s + x, 0);
const minutesOf = (types: string[]): number => ALL.reduce((s, m) => s + m.n * [...m.a, ...m.b].filter((c) => types.includes(c.type)).reduce((x, c) => x + c.minutes, 0), 0);
const shares: Record<string, number> = {};
for (const [k, n] of Object.entries(FILE.byTypePos)) {
  const total = (n.F ?? 0) + (n.D ?? 0) + (n.G ?? 0) + (n.bench ?? 0);
  if ((100 * total) / calls >= 1.5) shares[k] = (100 * total) / calls;
}

/**
 * The real numbers the bars are measured against. Per team a game: `callsPerTeamGame`, `pimPerTeamGame`,
 * `minorMinutesPerTeamGame` (all minutes less majors, misconducts, game misconducts and match penalties). Per game (both
 * teams): `fights`, `misconducts`, `benchMinors`, `doubleMinors`. Percent: `gamesWithFight`, `gamesWithTwoFights`,
 * `fightsByPeriod` (periods 1 to 3), `callsByPeriod` (periods 1 to 3 and overtime), `defenceShare` (of defencemen and
 * forwards' calls), `callShares` (each call with 1.5% or more of all calls, by `key|TYPE|minutes`). Per 100 games:
 * `otherMajorsPer100` (majors that are not fighting, and match penalties), `gameMisconductsPer100`, `penaltyShotsPer100`,
 * `goalieCallsPer100`. The season of the real league: `mostFights`, `playersWithFight`, `playersWithFiveFights`,
 * `mostPim`, `tenthPim`.
 */
export const PENALTY_FACTS = {
  games, penalties: calls, pim: FILE.pim,
  callsPerTeamGame: calls / (2 * games),
  pimPerTeamGame: FILE.pim / (2 * games),
  minorMinutesPerTeamGame: (FILE.pim - minutesOf(['MAJ', 'MIS', 'GAM', 'MAT'])) / (2 * games),
  fights: FILE.fights.total / games,
  gamesWithFight: (100 * FILE.fights.games) / games,
  gamesWithTwoFights: (100 * Object.entries(perGame).filter(([k]) => Number(k) >= 2).reduce((s, [, n]) => s + n, 0)) / games,
  fightsByPeriod: fightPeriods.map((x) => (100 * x) / fightSum) as [number, number, number],
  misconducts: count((c) => c.type === 'MIS') / games,
  benchMinors: count((c) => c.type === 'BEN') / games,
  doubleMinors: count((c) => c.type === 'MIN' && c.minutes === 4) / games,
  otherMajorsPer100: (100 * count((c) => (c.type === 'MAJ' && c.key !== 'fighting') || c.type === 'MAT')) / games,
  gameMisconductsPer100: (100 * count((c) => c.type === 'GAM')) / games,
  penaltyShotsPer100: (100 * count((c) => c.type === 'PS')) / games,
  goalieCallsPer100: (100 * playerCalls('G')) / games,
  callShares: shares,
  callsByPeriod: [1, 2, 3, 4].map((p) => (100 * (FILE.byPeriod[String(p)] ?? 0)) / calls) as [number, number, number, number],
  defenceShare: (100 * playerCalls('D')) / (playerCalls('D') + playerCalls('F')),
  mostFights: FILE.players.fights[0] ?? 0,
  playersWithFight: FILE.players.fights.length,
  playersWithFiveFights: FILE.players.fights.filter((n) => n >= 5).length,
  mostPim: FILE.players.pimTop[0] ?? 0,
  tenthPim: FILE.players.pimTop[9] ?? 0,
};

const playoffMoments = moments(PLAYOFFS);
/** The playoffs: games, fights, and scrums (moments of both sides called with no fight). */
export const PLAYOFF_FACTS = {
  games: PLAYOFFS.games,
  fights: PLAYOFFS.fights.total,
  scrums: playoffMoments.scrum.reduce((s, m) => s + m.n, 0),
};

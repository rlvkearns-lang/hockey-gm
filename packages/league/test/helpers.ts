import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GameSimulator, SimResult, SimSetup } from '@hockey/sim';
import type { LeagueFile, LeagueState, PicksFile } from '../src/types';
import { TUNING } from '../src/tuning';

let cached: LeagueFile | null = null;
/** The committed league file (packages/data/league.json), parsed once. */
export function leagueFile(): LeagueFile {
  if (cached === null) cached = JSON.parse(readFileSync(resolve(__dirname, '../../data/league.json'), 'utf8')) as LeagueFile;
  return cached;
}

let picks: PicksFile | null = null;
/** The committed picks file (packages/data/picks.json), parsed once. */
export function picksFile(): PicksFile {
  if (picks === null) picks = JSON.parse(readFileSync(resolve(__dirname, '../../data/picks.json'), 'utf8')) as PicksFile;
  return picks;
}

/**
 * A fast fake simulator: the score from the seed only; goals to the first dressed skaters, a decision for each goalie.
 * `calls` collects each setup's seed and kind, so tests can check nothing is played twice.
 */
export function fakeSim(calls?: { seed: number; home: string; away: string; kind: string }[]): GameSimulator {
  return (setup: SimSetup): SimResult => {
    calls?.push({ seed: setup.seed, home: setup.home.id, away: setup.away.id, kind: setup.kind });
    let s = setup.seed >>> 0;
    const r = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return (s >>> 8) / 16777216; };
    let h = Math.floor(r() * 6), a = Math.floor(r() * 6);
    let decidedIn: SimResult['decidedIn'] = 'regulation';
    if (h === a) { decidedIn = setup.kind === 'playoff' || r() < 0.6 ? 'overtime' : 'shootout'; if (r() < 0.5) h++; else a++; }
    const winner = h > a ? 'home' : 'away';
    const sides = [['home', setup.home, h], ['away', setup.away, a]] as const;
    const skaters: SimResult['skaters'] = [];
    const goalies: SimResult['goalies'] = [];
    const goals: SimResult['goals'] = [];
    for (const [side, team, score] of sides) {
      const scratched = new Set(team.scratches ?? []);
      const sk = team.players.filter((p) => p.position !== 'G' && !scratched.has(p.id)).slice(0, 18);
      sk.forEach((p, i) => skaters.push({
        id: p.id, side, goals: i === 0 ? score : 0, assists: 0, shots: i < 6 ? 3 : 1, attempts: 4, hits: 1, blocks: 1, giveaways: 0, takeaways: 0,
        faceoffsWon: 0, faceoffsLost: 0, plusMinus: 0, pim: 0, fights: 0, ppGoals: 0, ppAssists: 0, shGoals: 0, shAssists: 0, gwg: 0,
        toi: 1000, toiPp: 0, toiSh: 0, soAttempts: 0, soGoals: 0,
      }));
      const other = side === 'home' ? a : h;
      goalies.push({
        id: team.lines.goalie, side, shotsAgainst: 30, saves: 30 - other, goalsAgainst: other, toi: 3600,
        decision: winner === side ? 'W' : decidedIn === 'regulation' || setup.kind === 'playoff' ? 'L' : 'OTL', shutout: other === 0, pim: 0,
      });
      for (let g = 0; g < score; g++) goals.push({ period: 1, clock: 60 * g, side, scorer: sk[0]!.id, assists: [], strength: 'even', emptyNet: false, kind: 'wrist' });
    }
    const line = (goalsFor: number) => ({ goals: goalsFor, shots: 30, attempts: 50, hits: 20, blocks: 12, giveaways: 8, takeaways: 6, faceoffsWon: 28, pim: 6, benchPim: 0, ppOpportunities: 3, ppGoals: 0, shGoals: 0, enGoals: 0 });
    return {
      score: { home: h, away: a }, winner, decidedIn, periods: decidedIn === 'regulation' ? 3 : 4,
      team: { home: line(h), away: line(a) }, skaters, goalies, goals, penalties: [], shootout: [],
      stars: [skaters[0]!.id, goalies[0]!.id, goalies[1]!.id], seed: setup.seed,
    };
  };
}

/**
 * The league with every scout's viewings of every man cut to fewer than `findings.word.minViews` (Task 17 fix round 1): the staff keep a read on each man they saw, a board and
 * its gem marks, but no scout has seen a man enough to be the staff's lead on him, so nobody at the draft table speaks of a man from what he saw. For tests whose voices come
 * only from the letters they plant.
 */
export function unseen(st: LeagueState): LeagueState {
  if (st.viewings === undefined) return st;
  const most = TUNING.scouting.findings.word.minViews - 1;
  return { ...st, viewings: Object.fromEntries(Object.entries(st.viewings).map(([id, v]) => [id, v.map((n) => Math.min(n, most))])) };
}

/** The same league with one man's clause gone, for a test about the price of a trade and not about where he would go. */
export const noClause = (st: LeagueState, id: string): LeagueState => ({ ...st, clubs: st.clubs.map((c) => ({ ...c, players: c.players.map((p) => (p.id !== id || p.contract === null ? p : { ...p, contract: { ...p.contract, clause: null, years: p.contract.years.map((y) => ({ ...y, clause: null })) } })) })) });

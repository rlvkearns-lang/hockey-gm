/**
 * A whole game: two line-ups (deploy.ts), the clubs' and goalies' nights, three periods of stretches (play.ts) with lines
 * rotating by ice-time share, then the result: decision, game-winning goal, three stars.
 *
 * Each stretch draws from its own stream (the game seed hashed with the stretch's number), so a change that alters one
 * stretch leaves every other stretch's draws as they were.
 *
 * Task 1 plays only even strength: no penalties, no empty net, and a game tied after sixty minutes is decided by one
 * drawn goal (`decidedIn: 'overtime'`, period 4). Task 2 replaces `breakTie` with overtime and the shootout.
 */
import type { Side } from '@hockey/engine';
import { buildLineup, nextLine, rotation, type Rotation } from './deploy';
import { pickOn, playStretch, type GameState, type TacticNumbers, type TeamState } from './play';
import { goalieRates, skaterRates } from './ratings';
import { createRng, hashSeed, type Rng } from './rng';
import { TUNING } from './tuning';
import type { SimGoalieLine, SimResult, SimSetup, SimSkaterLine, SimTeam, SimTeamLine } from './types';

const T = TUNING;

const emptySkaterLine = (id: string, side: Side): SimSkaterLine => ({
  id, side, goals: 0, assists: 0, shots: 0, attempts: 0, hits: 0, blocks: 0, giveaways: 0, takeaways: 0,
  faceoffsWon: 0, faceoffsLost: 0, plusMinus: 0, pim: 0, ppGoals: 0, ppAssists: 0, shGoals: 0, shAssists: 0, gwg: 0,
  toi: 0, toiPp: 0, toiSh: 0, soAttempts: 0, soGoals: 0,
});
const emptyTeamLine = (): SimTeamLine => ({
  goals: 0, shots: 0, attempts: 0, hits: 0, blocks: 0, giveaways: 0, takeaways: 0, faceoffsWon: 0, pim: 0,
  ppOpportunities: 0, ppGoals: 0, shGoals: 0, enGoals: 0,
});

function tacticNumbers(team: SimTeam): TacticNumbers {
  const fc = T.tactics.forecheck[team.tactics.forecheck] ?? T.tactics.forecheck.balanced;
  const d = team.tactics.defence === 'pressure' ? T.tactics.pressure : T.tactics.collapse;
  return { share: fc.share, hits: fc.hits, takeaways: fc.takeaways * d.takeaways, dangerAgainst: fc.dangerAgainst, block: d.block };
}

type Prepared = { state: TeamState; forwards: number[][]; defence: number[][]; fRot: Rotation; dRot: Rotation };

function prepare(team: SimTeam, side: Side, rng: Rng): Prepared {
  const lineup = buildLineup(team);
  const rates = lineup.skaters.map(skaterRates);
  if (team.tactics.offence === 'pointShots') for (const r of rates) if (r.isD) r.shootW *= T.tactics.pointShots;
  const stamina = (unit: number[]) => (unit.length === 0 ? 1 : unit.reduce((s, i) => s + rates[i]!.toiF, 0) / unit.length);
  const goalie = goalieRates(lineup.goalie);
  const state: TeamState = {
    side, rates,
    lines: lineup.skaters.map((p) => emptySkaterLine(p.id, side)),
    goalie,
    goalieLine: { id: lineup.goalie.id, side, shotsAgainst: 0, saves: 0, goalsAgainst: 0, toi: 0, decision: null, shutout: false },
    totals: emptyTeamLine(),
    tactics: tacticNumbers(team),
    shareShift: rng.gauss() * T.night.club + goalie.share,
    goalieNight: Math.exp(rng.gauss() * T.night.goalie),
    score: 0, on: [0, 0, 0, 0, 0], n: 0, centre: 0, edge: 0,
  };
  return {
    state, forwards: lineup.forwards, defence: lineup.defence,
    fRot: rotation(T.shares.forwards, lineup.forwards.map(stamina)),
    dRot: rotation(T.shares.defence, lineup.defence.map(stamina)),
  };
}

/** Puts forward line `f` and pair `d` on the ice (a man in both counts once). */
function setOn(t: TeamState, f: number[], d: number[]): void {
  t.n = 0;
  for (const i of f) t.on[t.n++] = i;
  t.centre = f.length >= 2 ? 1 : 0;
  for (const i of d) {
    let dup = false;
    for (let k = 0; k < t.n; k++) if (t.on[k] === i) dup = true;
    if (!dup) t.on[t.n++] = i;
  }
}

/** Task 1's stand-in for overtime: one drawn goal by the first line and pair of the side that wins it (g.rng). */
function breakTie(g: GameState, h: Prepared, a: Prepared): void {
  const rng = g.rng;
  const att = rng.next() < T.tieBreakHome ? h : a;
  const def = att === h ? a : h;
  setOn(h.state, h.forwards[0] ?? [], h.defence[0] ?? []);
  setOn(a.state, a.forwards[0] ?? [], a.defence[0] ?? []);
  const t = att.state;
  const slot = Math.max(0, pickOn(g, t, (p) => p.shootW));
  const scorer = t.lines[t.on[slot]!]!;
  scorer.goals++; scorer.shots++; scorer.attempts++;
  t.totals.goals++; t.totals.shots++; t.totals.attempts++;
  t.score++;
  def.state.goalieLine.shotsAgainst++;
  def.state.goalieLine.goalsAgainst++;
  const assists: string[] = [];
  if (rng.next() < T.assist.setUp) {
    const first = pickOn(g, t, (p) => p.passW, slot);
    if (first >= 0) {
      const l = t.lines[t.on[first]!]!;
      l.assists++;
      assists.push(l.id);
    }
  }
  g.goals.push({ period: T.period.count + 1, clock: Math.floor(rng.next() * 300), side: t.side, scorer: scorer.id, assists, strength: 'even', emptyNet: false, kind: 'wrist' });
}

function stars(skaters: SimSkaterLine[], goalies: SimGoalieLine[]): string[] {
  const S = T.stars;
  const scored: { id: string; v: number }[] = [];
  for (const l of skaters) scored.push({ id: l.id, v: S.goal * l.goals + S.assist * l.assists + S.shot * l.shots + S.gwg * l.gwg + S.plusMinus * l.plusMinus + S.hit * l.hits + S.block * l.blocks });
  for (const l of goalies) scored.push({ id: l.id, v: S.save * l.saves + S.goalAgainst * l.goalsAgainst + (l.decision === 'W' ? S.win : 0) + (l.shutout ? S.shutout : 0) });
  scored.sort((x, y) => y.v - x.v || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return scored.slice(0, 3).map((s) => s.id);
}

export function simulateQuick(setup: SimSetup): SimResult {
  const rng = createRng(setup.seed);
  const h = prepare(setup.home, 'home', rng);
  const a = prepare(setup.away, 'away', rng);
  const g: GameState = { home: h.state, away: a.state, goals: [], rng: createRng(0), faceoffNext: true, w: [0, 0, 0, 0, 0] };
  const secs = T.stretchSeconds;
  const perPeriod = Math.round(T.period.seconds / secs);
  let stretch = 0;
  for (let period = 1; period <= T.period.count; period++) {
    g.faceoffNext = true;
    for (let s = 0; s < perPeriod; s++) {
      const elapsed = stretch * secs;
      setOn(h.state, h.forwards[nextLine(h.fRot, elapsed, secs)] ?? [], h.defence[nextLine(h.dRot, elapsed, secs)] ?? []);
      setOn(a.state, a.forwards[nextLine(a.fRot, elapsed, secs)] ?? [], a.defence[nextLine(a.dRot, elapsed, secs)] ?? []);
      g.rng.reseed(hashSeed(setup.seed, stretch + 1));
      playStretch(g, period, s * secs, secs);
      stretch++;
    }
  }
  const regulation = h.state.score !== a.state.score;
  if (!regulation) {
    g.rng.reseed(hashSeed(setup.seed, stretch + 1));
    breakTie(g, h, a);
  }

  const winner: Side = h.state.score > a.state.score ? 'home' : 'away';
  const win = winner === 'home' ? h.state : a.state, lose = winner === 'home' ? a.state : h.state;
  const played = T.period.count * T.period.seconds;
  for (const t of [h.state, a.state]) { t.goalieLine.toi = played; t.goalieLine.saves = t.goalieLine.shotsAgainst - t.goalieLine.goalsAgainst; }
  win.goalieLine.decision = 'W';
  lose.goalieLine.decision = regulation ? 'L' : 'OTL';
  win.goalieLine.shutout = win.goalieLine.goalsAgainst === 0;

  // The game-winner: the winner's goal that put it one ahead of the loser's final score.
  let n = 0;
  for (const goal of g.goals) {
    if (goal.side !== winner) continue;
    if (++n === lose.score + 1) { const l = win.lines.find((x) => x.id === goal.scorer); if (l) l.gwg++; break; }
  }

  const skaters = [...h.state.lines, ...a.state.lines];
  const goalies = [h.state.goalieLine, a.state.goalieLine];
  return {
    score: { home: h.state.score, away: a.state.score },
    winner,
    decidedIn: regulation ? 'regulation' : 'overtime',
    periods: regulation ? T.period.count : T.period.count + 1,
    team: { home: h.state.totals, away: a.state.totals },
    skaters, goalies,
    goals: g.goals,
    penalties: [],
    shootout: [],
    stars: stars(skaters, goalies),
    seed: setup.seed,
  };
}

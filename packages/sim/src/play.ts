/**
 * One stretch of play at even strength (TUNING.stretchSeconds, one shift for both benches):
 *
 * 1. Faceoff: the stretch opens with one at the start of a period, after a goal, else with chance faceoff.perStretch. The
 *    centres' faceoff ratings set the winner, who gets faceoff.tilt more of the play in the stretch.
 * 2. Share of the play: 0.5 + possession.perPoint * ((home attack - away defence) - (away attack - home defence)), plus home
 *    ice, both clubs' and goalies' nights and puck handling, tactics, the score (the trailing side presses), the tilt.
 * 3. Shot attempts: Poisson with mean attemptsPerSecond * seconds * 2 * share per side, played in clock order. Each picks
 *    a shooter (shootW) and a kind (kindW), then is blocked (block.base by kind, his blockedF, the defenders' blocking),
 *    missed (miss.base by kind, his missF), or on goal.
 * 4. A shot on goal scores with goal.base by kind times his goalF, the set-up man's passDanger, the units' edge, the
 *    goalie's factors and night. A save gives a rebound (the goalie's rebound chance) or a freeze and a faceoff.
 * 5. Hits and takeaways by the side without the puck, giveaways by the side with it: Poisson counts from the unit's mean
 *    factor, each to a man picked by his weight. Ice time to the ten skaters.
 *
 * Penalties and other strengths come in Task 2: the strength of every event here is 'even'.
 */
import type { Side } from '@hockey/engine';
import type { Rng } from './rng';
import { KINDS, ONE_TIMER, REBOUND, TIP, unitAttack, unitDefence, up, type GoalieRates, type SkaterRates } from './ratings';
import { TUNING } from './tuning';
import type { GoalSummary, SimGoalieLine, SimSkaterLine, SimTeamLine } from './types';

const T = TUNING;

/** Tactics resolved to the numbers play reads ('pointShots' is applied to the defencemen's shootW when the team is prepared). */
export type TacticNumbers = { share: number; hits: number; takeaways: number; dangerAgainst: number; block: number };

export type TeamState = {
  side: Side;
  rates: SkaterRates[];
  lines: SimSkaterLine[];
  goalie: GoalieRates;
  goalieLine: SimGoalieLine;
  totals: SimTeamLine;
  tactics: TacticNumbers;
  /** Share shift (club night plus goalie puck handling) and the goalie's night factor on goals against. */
  shareShift: number;
  goalieNight: number;
  score: number;
  /** Skater indices on the ice (first `n`); the centre is on[centre]. */
  on: number[];
  n: number;
  centre: number;
  /** This stretch's attack minus the opponent's defence (rating points from 70). */
  edge: number;
};

export type GameState = {
  home: TeamState;
  away: TeamState;
  goals: GoalSummary[];
  rng: Rng;
  faceoffNext: boolean;
  /** Scratch weights for picks (no allocation in play). */
  w: number[];
};

/** Index into t.on of a man picked by `weight`, skipping on-ice slots `skipA` and `skipB` (-1 for none); -1 if none can be. */
export function pickOn(g: GameState, t: TeamState, weight: (p: SkaterRates) => number, skipA = -1, skipB = -1): number {
  let total = 0;
  for (let i = 0; i < t.n; i++) {
    const x = i === skipA || i === skipB ? 0 : weight(t.rates[t.on[i]!]!);
    g.w[i] = x;
    total += x;
  }
  if (!(total > 0)) return -1;
  let u = g.rng.next() * total, last = -1;
  for (let i = 0; i < t.n; i++) {
    if (g.w[i]! > 0) last = i;
    u -= g.w[i]!;
    if (u < 0) return i;
  }
  return last;
}

const lineAt = (t: TeamState, slot: number): SimSkaterLine => t.lines[t.on[slot]!]!;
const rateAt = (t: TeamState, slot: number): SkaterRates => t.rates[t.on[slot]!]!;

/** A faceoff between the two centres; returns the winning team. */
export function faceoff(g: GameState): TeamState {
  const h = g.home, a = g.away;
  if (h.n === 0 || a.n === 0) return h.n === 0 ? a : h;
  const hc = rateAt(h, h.centre), ac = rateAt(a, a.centre);
  const F = T.faceoff;
  const p = Math.min(F.max, Math.max(F.min, 0.5 + F.perPoint * T.ratingScale * (hc.faceoff - ac.faceoff) + hc.faceoffBonus - ac.faceoffBonus));
  const homeWins = g.rng.next() < p;
  const win = homeWins ? h : a, lose = homeWins ? a : h;
  lineAt(win, win.centre).faceoffsWon++;
  lineAt(lose, lose.centre).faceoffsLost++;
  win.totals.faceoffsWon++;
  return win;
}

function unitMean(t: TeamState, f: (p: SkaterRates) => number): number {
  if (t.n === 0) return 0;
  let s = 0;
  for (let i = 0; i < t.n; i++) s += f(rateAt(t, i));
  return s / t.n;
}

const shootW = (p: SkaterRates) => p.shootW;
const passW = (p: SkaterRates) => p.passW;
const netW = (p: SkaterRates) => p.netW;
const blockW = (p: SkaterRates) => p.blockW;
const hitW = (p: SkaterRates) => p.hitW;
const giveW = (p: SkaterRates) => p.giveW;
const takeW = (p: SkaterRates) => p.takeW;
const blockF = (p: SkaterRates) => p.blockF;
const hitF = (p: SkaterRates) => p.hitF;
const giveF = (p: SkaterRates) => p.giveF;
const takeF = (p: SkaterRates) => p.takeF;

function pickKind(g: GameState, p: SkaterRates): number {
  const w = p.kindW;
  let total = 0;
  for (let k = 0; k < w.length; k++) total += w[k]!;
  let u = g.rng.next() * total;
  for (let k = 0; k < w.length; k++) {
    u -= w[k]!;
    if (u < 0) return k;
  }
  return 0;
}

/** A goal by on-ice slot `scorer` of `att`, set up by slot `passer` (-1 for none). */
function goal(g: GameState, att: TeamState, def: TeamState, scorer: number, passer: number, kind: number, period: number, clock: number): void {
  const rng = g.rng;
  att.score++;
  att.totals.goals++;
  lineAt(att, scorer).goals++;
  def.goalieLine.goalsAgainst++;
  const assists: string[] = [];
  if (passer >= 0 && passer !== scorer) {
    lineAt(att, passer).assists++;
    assists.push(lineAt(att, passer).id);
    if (rng.next() < T.assist.secondary) {
      const second = pickOn(g, att, passW, scorer, passer);
      if (second >= 0) {
        lineAt(att, second).assists++;
        assists.push(lineAt(att, second).id);
      }
    }
  }
  for (let i = 0; i < att.n; i++) lineAt(att, i).plusMinus++;
  for (let i = 0; i < def.n; i++) lineAt(def, i).plusMinus--;
  g.goals.push({ period, clock: Math.round(clock), side: att.side, scorer: lineAt(att, scorer).id, assists, strength: 'even', emptyNet: false, kind: KINDS[kind]! });
  g.faceoffNext = true;
}

/** A shot on goal by slot `shooter`; `setUp` is the set-up man's slot for a rebound (the first shooter), else -2 to draw one. */
function shotOnGoal(g: GameState, att: TeamState, def: TeamState, shooter: number, kind: number, setUp: number, period: number, clock: number): void {
  const rng = g.rng;
  att.totals.shots++;
  lineAt(att, shooter).shots++;
  def.goalieLine.shotsAgainst++;
  let passer = setUp;
  if (passer === -2) passer = kind === ONE_TIMER || kind === TIP || rng.next() < T.assist.setUp ? pickOn(g, att, passW, shooter) : -1;
  const s = rateAt(att, shooter);
  const gl = def.goalie;
  const side = rng.next() < T.goalie.gloveSide ? gl.gloveF : gl.blockerF;
  const p = T.goal.base[kind]! * s.goalF[kind]! * (passer >= 0 ? rateAt(att, passer).passDanger : 1) *
    up(T.neutral + att.edge, T.goal.unitEdge) * def.tactics.dangerAgainst * gl.kindF[kind]! * side * def.goalieNight;
  if (rng.next() < p) { goal(g, att, def, shooter, passer, kind, period, clock); return; }
  def.goalieLine.saves++;
  if (kind !== REBOUND && rng.next() < gl.rebound) {
    const second = pickOn(g, att, netW);
    if (second < 0) return;
    att.totals.attempts++;
    lineAt(att, second).attempts++;
    if (rng.next() < T.miss.base[REBOUND]! * rateAt(att, second).missF[REBOUND]!) return;
    shotOnGoal(g, att, def, second, REBOUND, second === shooter ? -1 : shooter, period, clock);
  } else if (rng.next() < T.goalie.freeze) {
    faceoff(g);
  }
}

function attempt(g: GameState, att: TeamState, def: TeamState, period: number, clock: number): void {
  const rng = g.rng;
  const shooter = pickOn(g, att, shootW);
  if (shooter < 0) return;
  const s = rateAt(att, shooter);
  const kind = pickKind(g, s);
  att.totals.attempts++;
  lineAt(att, shooter).attempts++;
  if (def.n > 0 && rng.next() < T.block.base[kind]! * s.blockedF * unitMean(def, blockF) * def.tactics.block) {
    const blocker = pickOn(g, def, blockW);
    if (blocker >= 0) {
      lineAt(def, blocker).blocks++;
      def.totals.blocks++;
      return;
    }
  }
  if (rng.next() < T.miss.base[kind]! * s.missF[kind]!) return;
  shotOnGoal(g, att, def, shooter, kind, -2, period, clock);
}

/** A Poisson count of events of mean `mean`, each credited to a man of `t` picked by `weight`. */
function boxDraw(g: GameState, t: TeamState, mean: number, weight: (p: SkaterRates) => number, field: 'hits' | 'giveaways' | 'takeaways'): void {
  const n = g.rng.poisson(mean);
  for (let k = 0; k < n; k++) {
    const i = pickOn(g, t, weight);
    if (i < 0) return;
    lineAt(t, i)[field]++;
    t.totals[field]++;
  }
}

/** The home side's share of the play in this stretch, before the faceoff tilt. */
function homeShare(g: GameState): number {
  const h = g.home, a = g.away, P = T.possession;
  const aH = unitAttack(h.rates, h.on, h.n), dH = unitDefence(h.rates, h.on, h.n);
  const aA = unitAttack(a.rates, a.on, a.n), dA = unitDefence(a.rates, a.on, a.n);
  h.edge = aH - dA;
  a.edge = aA - dH;
  const diff = h.score - a.score;
  const scoreEffect = -Math.sign(diff) * Math.min(Math.abs(diff), P.scoreMaxGoals) * P.scorePerGoal;
  return 0.5 + P.perPoint * T.ratingScale * (h.edge - a.edge) + P.homeEdge + h.shareShift - a.shareShift + h.tactics.share - a.tactics.share + scoreEffect;
}

/** Plays `secs` seconds from `start` (seconds into `period`) with the units already on the ice. */
export function playStretch(g: GameState, period: number, start: number, secs: number): void {
  const rng = g.rng, h = g.home, a = g.away, P = T.possession;
  let share = homeShare(g);
  if (g.faceoffNext || rng.next() < T.faceoff.perStretch) {
    g.faceoffNext = false;
    share += faceoff(g) === h ? T.faceoff.tilt : -T.faceoff.tilt;
  }
  share = Math.min(P.max, Math.max(P.min, share));

  const mh = T.attemptsPerSecond * secs * 2 * share, ma = T.attemptsPerSecond * secs * 2 * (1 - share);
  const n = rng.poisson(mh + ma);
  const pHome = mh / (mh + ma);
  for (let k = 0; k < n; k++) {
    const clock = start + (secs * (k + rng.next())) / n;
    if (rng.next() < pHome) attempt(g, h, a, period, clock); else attempt(g, a, h, period, clock);
  }

  boxScore(g, h, share, secs);
  boxScore(g, a, 1 - share, secs);
}

/** Hits, giveaways and takeaways of `t` with `own` of the play, and its skaters' ice time. */
function boxScore(g: GameState, t: TeamState, own: number, secs: number): void {
  boxDraw(g, t, T.hits.perSecond * secs * 2 * (1 - own) * unitMean(t, hitF) * t.tactics.hits, hitW, 'hits');
  boxDraw(g, t, T.giveaways.perSecond * secs * 2 * own * unitMean(t, giveF), giveW, 'giveaways');
  boxDraw(g, t, T.takeaways.perSecond * secs * 2 * (1 - own) * unitMean(t, takeF) * t.tactics.takeaways, takeW, 'takeaways');
  for (let i = 0; i < t.n; i++) lineAt(t, i).toi += secs;
}

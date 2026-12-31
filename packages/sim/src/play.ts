/**
 * One stretch of play (at most TUNING.stretchSeconds, one shift for both benches) at whatever strength the game loop
 * (game.ts) has set on each side (`strength`, `attemptF`, `dangerF`, `pulled`):
 *
 * 1. Faceoff: the stretch opens with one at the start of a period, after a goal or a penalty, else with chance
 *    faceoff.perStretch. The centres' faceoff ratings set the winner, who gets faceoff.tilt more of the play in it.
 * 2. Share of the play: 0.5 + possession.perPoint * ((home attack - away defence) - (away attack - home defence)), plus home
 *    ice, both clubs' and goalies' nights and puck handling, tactics, the score (the trailing side presses), the tilt.
 * 3. A whistle: each side is called at its penaltyRate (its men's discipline and aggression, the other side's attack,
 *    its tempo, the period's factor) and the ten men on the ice scrum or fight at roughRate (their roughF, the period's
 *    factor, the game's heat, the playoffs' factor);
 *    the first of these ends the stretch and is left in g.whistle for the game loop (penalties.ts `whistle` draws the
 *    moment and sends the men to the box).
 * 4. Shot attempts: Poisson with mean attemptsPerSecond * seconds * 2 * share * attemptF per side (attemptF: manpower,
 *    the kill's clears, the short-handed rush, an extra attacker, an empty net to shoot at), played in clock order. Each
 *    picks a shooter (shootW) and a kind (kindW), then is blocked (block.base by kind, his blockedF, the defenders'
 *    blocking), missed (miss.base by kind, his missF), or on goal. A goal ends the stretch.
 * 5. A shot on goal scores with goal.base by kind times his goalF, the set-up man's passDanger, the units' edge, the
 *    side's dangerF, the goalie's factors and night. A save gives a rebound (the goalie's rebound chance) or a freeze
 *    and a faceoff. With the goalie pulled, a shot on goal is in.
 * 6. Hits and takeaways by the side without the puck, giveaways by the side with it: Poisson counts, each to a man picked
 *    by his weight. Hits and takeaways come at the unit's mean pick weight (rating factors times habit) over the
 *    reference weight (a club of hitters hits more), giveaways at its mean factor. Ice time to the men on, by strength.
 */
import { depthAttempt, depthGoal, depthShot, depthStopped, depthThrough, depthTime, type Depth } from './depth';
import type { Side } from '@hockey/engine';
import type { Rng } from './rng';
import { shotChance } from './overtime';
import { KINDS, ONE_TIMER, REBOUND, TIP, unitAttack, unitDefence, up, type GoalieRates, type SkaterRates } from './ratings';
import { TUNING } from './tuning';
import type { GoalSummary, SimGoalieLine, SimSetup, SimSkaterLine, SimTeamLine, Strength } from './types';

const T = TUNING;

/** Tactics resolved to the numbers play reads ('pointShots' is applied to the defencemen's shootW when the team is prepared). */
export type TacticNumbers = { share: number; hits: number; takeaways: number; dangerAgainst: number; block: number; tempo: number };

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
  /** This stretch's strength (by penalties) and the factors on the side's attempts and the goal chance of its shots. */
  strength: Strength;
  attemptF: number;
  dangerF: number;
  /** The in-depth lines, when the game keeps them. */
  depth?: Depth;
  /** Its goalie is pulled for an extra attacker (the other side shoots at an empty net). */
  pulled: boolean;
};

export type GameState = {
  home: TeamState;
  away: TeamState;
  goals: GoalSummary[];
  onContact?: SimSetup['onContact'];
  onBlock?: SimSetup['onBlock'];
  rng: Rng;
  faceoffNext: boolean;
  /** Scratch weights for picks (no allocation in play). */
  w: number[];
  /** Set by playStretch: a goal ended the stretch; or a whistle did: a side called, or a scrum (null for none). */
  scored: boolean;
  whistle: null | { kind: 'call'; on: TeamState } | { kind: 'rough' };
  /**
   * The period's factors on the call clock and the rough clock, the factor on a rough-clock fire being a fight, and the
   * index (0..3) of its column in the table of moments; set by the game loop.
   */
  periodF: { call: number; rough: number; fight: number; idx: number };
  /** The game's heat (it multiplies the rough clock), the level it cools towards, and whether this is a playoff game. */
  heat: number;
  heatStart: number;
  playoff: boolean;
};

/**
 * The heat the rough clock runs at in `period` with the score as it is: the game's heat, times `blowout` in a third period
 * or later with the score three goals apart or more; never past `max`.
 */
export function heatNow(g: GameState, period: number): number {
  const gap = Math.abs(g.home.score - g.away.score);
  return Math.min(T.heat.max, g.heat * (period >= 3 && gap >= 3 ? T.heat.blowout : 1));
}

/** Raises the heat by `by` (to at most `max`). */
export function warm(g: GameState, by: number): void {
  g.heat = Math.min(T.heat.max, g.heat + by);
}

/** Cools the heat towards where it started over `secs` seconds. */
export function cool(g: GameState, secs: number): void {
  g.heat = g.heatStart + (g.heat - g.heatStart) * Math.pow(0.5, secs / T.heat.halfLife);
}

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
const ppShootW = (p: SkaterRates) => p.ppShootW;
const ppPassW = (p: SkaterRates) => p.ppPassW;
const netW = (p: SkaterRates) => p.netW;
const blockW = (p: SkaterRates) => p.blockW;
const hitW = (p: SkaterRates) => p.hitW;
const giveW = (p: SkaterRates) => p.giveW;
const takeW = (p: SkaterRates) => p.takeW;
const blockF = (p: SkaterRates) => p.blockF;
const giveF = (p: SkaterRates) => p.giveF;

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
  const strength = att.strength, emptyNet = def.pulled;
  att.score++;
  att.totals.goals++;
  if (strength === 'powerPlay') att.totals.ppGoals++;
  else if (strength === 'shortHanded') att.totals.shGoals++;
  if (emptyNet) att.totals.enGoals++;
  else def.goalieLine.goalsAgainst++;
  const sc = lineAt(att, scorer);
  sc.goals++;
  if (strength === 'powerPlay') sc.ppGoals++; else if (strength === 'shortHanded') sc.shGoals++;
  const assists: string[] = [];
  let first = -1, other = -1;
  const assist = (slot: number) => {
    const l = lineAt(att, slot);
    l.assists++;
    if (strength === 'powerPlay') l.ppAssists++; else if (strength === 'shortHanded') l.shAssists++;
    assists.push(l.id);
  };
  if (passer >= 0 && passer !== scorer) {
    assist(passer);
    first = passer;
    if (rng.next() < T.assist.secondary) {
      const second = pickOn(g, att, strength === 'powerPlay' ? ppPassW : passW, scorer, passer);
      if (second >= 0) { assist(second); other = second; }
    }
  }
  if (att.depth) depthGoal(att, def, scorer, first, other, kind, emptyNet);
  // Plus/minus as the NHL keeps it: not on a power-play goal; on every other goal (short-handed, empty net, with an
  // extra attacker) every man on for each side.
  if (strength !== 'powerPlay') {
    for (let i = 0; i < att.n; i++) lineAt(att, i).plusMinus++;
    for (let i = 0; i < def.n; i++) lineAt(def, i).plusMinus--;
  }
  g.goals.push({ period, clock: Math.round(clock), side: att.side, scorer: sc.id, assists, strength, emptyNet, kind: KINDS[kind]! });
  g.faceoffNext = true;
  g.scored = true;
}

/**
 * A penalty shot for `att` against `def` at `clock` of `period`: the shooter is picked among its men on the ice by the
 * weight that picks a shooter (shootW), and scores with the shootout's chance (shotChance). A goal is a goal of the game
 * with no assists, at even strength, in nobody's plus-minus. Every shot that does not score is a save. When the other
 * goalie is out for an extra attacker the shot is awarded as a goal (the NHL's rule), an empty-net goal.
 */
export function penaltyShot(g: GameState, att: TeamState, def: TeamState, period: number, clock: number): void {
  const slot = pickOn(g, att, shootW);
  if (slot < 0) return;
  const sc = lineAt(att, slot);
  att.totals.attempts++;
  sc.attempts++;
  att.totals.shots++;
  sc.shots++;
  const emptyNet = def.pulled;
  if (!emptyNet) def.goalieLine.shotsAgainst++;
  if (!emptyNet && !(g.rng.next() < shotChance(att, att.on[slot]!, def))) {
    def.goalieLine.saves++;
    g.onContact?.({ kind: 'save', side: def.side, id: def.goalieLine.id, other: sc.id, period, elapsed: clock });
    return;
  }
  att.score++;
  att.totals.goals++;
  sc.goals++;
  if (emptyNet) att.totals.enGoals++; else def.goalieLine.goalsAgainst++;
  g.goals.push({ period, clock: Math.round(clock), side: att.side, scorer: sc.id, assists: [], strength: 'even', emptyNet, kind: 'wrist', penaltyShot: true });
  g.faceoffNext = true;
}

/** A shot on goal by slot `shooter`; `setUp` is the set-up man's slot for a rebound (the first shooter), else -2 to draw one. */
function shotOnGoal(g: GameState, att: TeamState, def: TeamState, shooter: number, kind: number, setUp: number, period: number, clock: number): void {
  const rng = g.rng;
  att.totals.shots++;
  lineAt(att, shooter).shots++;
  const pp = att.strength === 'powerPlay';
  let passer = setUp;
  if (passer === -2) passer = kind === ONE_TIMER || kind === TIP || rng.next() < T.assist.setUp ? pickOn(g, att, pp ? ppPassW : passW, shooter) : -1;
  if (def.pulled) { if (att.depth) depthShot(att, def, shooter, kind, null); goal(g, att, def, shooter, passer, kind, period, clock); return; }
  def.goalieLine.shotsAgainst++;
  const s = rateAt(att, shooter);
  const gl = def.goalie;
  const side = rng.next() < T.goalie.gloveSide ? gl.gloveF : gl.blockerF;
  const pr = passer >= 0 ? rateAt(att, passer) : null;
  const p = T.goal.base[kind]! * s.goalF[kind]! * (pp ? s.ppGoalF[kind]! : 1) * (pr === null ? 1 : pp ? pr.ppPassDanger : pr.passDanger) *
    up(T.neutral + att.edge, T.goal.unitEdge) * att.dangerF * def.tactics.dangerAgainst * gl.kindF[kind]! * side * def.goalieNight;
  if (att.depth) {
    depthShot(att, def, shooter, kind, T.goal.base[kind]! * (s.isD ? T.goal.defence : 1) * (pp ? s.ppGoalF[kind]! : 1) * (pr === null ? 1 : pp ? pr.ppPassDanger : pr.passDanger) *
      up(T.neutral + att.edge, T.goal.unitEdge) * att.dangerF * def.tactics.dangerAgainst);
  }
  if (rng.next() < p) { goal(g, att, def, shooter, passer, kind, period, clock); return; }
  def.goalieLine.saves++;
  g.onContact?.({ kind: 'save', side: def.side, id: def.goalieLine.id, other: lineAt(att, shooter).id,
    period, elapsed: clock, shot: KINDS[kind]! });
  if (kind !== REBOUND && rng.next() < gl.rebound) {
    const second = pickOn(g, att, netW);
    if (second < 0) return;
    att.totals.attempts++;
    lineAt(att, second).attempts++;
    const wide = rng.next() < T.miss.base[REBOUND]! * rateAt(att, second).missF[REBOUND]!;
    if (att.depth) { depthAttempt(att, def); depthThrough(att, def, second, wide); }
    if (wide) return;
    shotOnGoal(g, att, def, second, REBOUND, second === shooter ? -1 : shooter, period, clock);
  } else if (rng.next() < T.goalie.freeze) {
    faceoff(g);
  }
}

function attempt(g: GameState, att: TeamState, def: TeamState, period: number, clock: number): void {
  const rng = g.rng;
  const shooter = pickOn(g, att, att.strength === 'powerPlay' ? ppShootW : shootW);
  if (shooter < 0) return;
  const s = rateAt(att, shooter);
  const kind = pickKind(g, s);
  att.totals.attempts++;
  lineAt(att, shooter).attempts++;
  if (att.depth) depthAttempt(att, def);
  const en = def.pulled ? T.emptyNet.block : 1;
  if (def.n > 0 && rng.next() < T.block.base[kind]! * s.blockedF * unitMean(def, blockF) * def.tactics.block * en) {
    const blocker = pickOn(g, def, blockW);
    if (blocker >= 0) {
      const line = lineAt(def, blocker);
      line.blocks++;
      def.totals.blocks++;
      if (att.depth) depthStopped(att, shooter);
      g.onContact?.({ kind: 'block', side: def.side, id: line.id, other: lineAt(att, shooter).id,
        period, elapsed: clock, shot: KINDS[kind]! });
      g.onBlock?.({
        side: def.side, blocker: line.id, shooter: lineAt(att, shooter).id, kind: KINDS[kind]!,
        period, elapsed: clock, margin: def.score - att.score,
      });
      return;
    }
  }
  const wide = rng.next() < T.miss.base[kind]! * s.missF[kind]! * (def.pulled ? T.emptyNet.miss : 1);
  if (att.depth) depthThrough(att, def, shooter, wide);
  if (wide) return;
  shotOnGoal(g, att, def, shooter, kind, -2, period, clock);
}

/** A Poisson count of events of mean `mean`, each credited to a man of `t` picked by `weight`. */
function boxDraw(g: GameState, t: TeamState, mean: number, weight: (p: SkaterRates) => number, field: 'hits' | 'giveaways' | 'takeaways', period = 0, start = 0, seconds = 0): void {
  const n = g.rng.poisson(mean);
  for (let k = 0; k < n; k++) {
    const i = pickOn(g, t, weight);
    if (i < 0) return;
    lineAt(t, i)[field]++;
    t.totals[field]++;
    if (field === 'hits' && g.onContact) {
      const opp = t === g.home ? g.away : g.home;
      // Hits are drawn for the current stretch. Pair with an opponent on this
      // shift and space hits inside the stretch without consuming a game draw.
      if (opp.n > 0) {
        const elapsed = start + seconds * (k + 1) / (n + 1);
        const index = (Math.imul(Math.floor(elapsed * 1000) + t.totals.hits, 2654435761) >>> 0) % opp.n;
        g.onContact({ kind: 'hit', side: opp.side, id: lineAt(opp, index).id, other: lineAt(t, i).id, period, elapsed });
      }
    }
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

const penF = (p: SkaterRates) => p.penF;

/** Side `t`'s penalty rate per second with `opp` (whose edge is its attack against t's defence) on the ice. */
export function penaltyRate(t: TeamState, opp: TeamState): number {
  const P = T.penalties;
  return (P.perSecond * unitMean(t, penF) * t.n) / 5 * up(T.neutral + opp.edge, P.oppAttack) * t.tactics.tempo;
}

const roughF = (p: SkaterRates) => p.roughF;

/** The rate per second of a scrum: the rough clock times the mean roughF of the men on the ice of both sides. */
export function roughRate(h: TeamState, a: TeamState): number {
  const n = h.n + a.n;
  if (n === 0) return 0;
  return (T.penalties.rough.perSecond * (unitMean(h, roughF) * h.n + unitMean(a, roughF) * a.n)) / n;
}

/**
 * Plays up to `secs` seconds from `start` (seconds into `period`) with the units already on the ice; returns the seconds
 * played. It ends early at a goal (g.scored) or at a whistle (g.whistle: a side to call, or a scrum).
 */
export function playStretch(g: GameState, period: number, start: number, secs: number): number {
  const rng = g.rng, h = g.home, a = g.away, P = T.possession;
  g.scored = false;
  g.whistle = null;
  let share = homeShare(g);
  if (g.faceoffNext || rng.next() < T.faceoff.perStretch) {
    g.faceoffNext = false;
    share += faceoff(g) === h ? T.faceoff.tilt : -T.faceoff.tilt;
  }
  share = Math.min(P.max, Math.max(P.min, share));

  const rh = penaltyRate(h, a) * g.periodF.call, ra = penaltyRate(a, h) * g.periodF.call;
  const rr = roughRate(h, a) * g.periodF.rough * heatNow(g, period) * (g.playoff ? T.fights.playoff.scrums : 1);
  let limit = secs, called = false;
  if (rh + ra + rr > 0) {
    const at = -Math.log(1 - rng.next()) / (rh + ra + rr);
    if (at < secs) { limit = at; called = true; }
  }

  const mh = T.attemptsPerSecond * limit * 2 * share * h.attemptF, ma = T.attemptsPerSecond * limit * 2 * (1 - share) * a.attemptF;
  const n = rng.poisson(mh + ma);
  const pHome = mh / (mh + ma);
  let played = limit;
  for (let k = 0; k < n; k++) {
    const clock = start + (limit * (k + rng.next())) / n;
    if (rng.next() < pHome) attempt(g, h, a, period, clock); else attempt(g, a, h, period, clock);
    if (g.scored) { played = clock - start; break; }
  }
  if (!g.scored && called) {
    const u = rng.next() * (rh + ra + rr);
    g.whistle = u < rh ? { kind: 'call', on: h } : u < rh + ra ? { kind: 'call', on: a } : { kind: 'rough' };
    g.faceoffNext = true;
  }

  if (h.depth && a.depth) depthTime(h, a, played);
  boxScore(g, h, share, played, period, start);
  boxScore(g, a, 1 - share, played, period, start);
  return played;
}

/** Hits, giveaways and takeaways of `t` with `own` of the play, and its skaters' ice time. */
function boxScore(g: GameState, t: TeamState, own: number, secs: number, period: number, start: number): void {
  boxDraw(g, t, T.hits.perSecond * secs * 2 * (1 - own) * (unitMean(t, hitW) / T.hits.reference) * t.tactics.hits, hitW, 'hits', period, start, secs);
  boxDraw(g, t, T.giveaways.perSecond * secs * 2 * own * unitMean(t, giveF), giveW, 'giveaways');
  boxDraw(g, t, T.takeaways.perSecond * secs * 2 * (1 - own) * (unitMean(t, takeW) / T.takeaways.reference) * t.tactics.takeaways, takeW, 'takeaways');
  for (let i = 0; i < t.n; i++) {
    const l = lineAt(t, i);
    l.toi += secs;
    if (t.strength === 'powerPlay') l.toiPp += secs; else if (t.strength === 'shortHanded') l.toiSh += secs;
  }
}

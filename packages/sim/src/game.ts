/**
 * A whole game: two line-ups (deploy.ts) and their special-teams units (units.ts), the clubs' and goalies' nights, then
 * periods played as a run of stretches (play.ts), and the result: decision, game-winning goal, three stars.
 *
 * The clock is event-driven: a stretch runs at most TUNING.stretchSeconds and ends early at the end of the period, when
 * a serving penalty runs out, when a trailing side's time to pull its goalie comes, at a goal and at a whistle (a penalty
 * call or a scrum: the NHL's moment is drawn and its men sent to the box, penalties.ts `whistle`). At
 * the start of each stretch both sides' manpower is worked out from the box (5 less the men serving, at least 3; in
 * 3-on-3 overtime a penalty adds a man to the other side instead), the units are chosen for it (even strength: the next
 * line and pair; 4-on-4: two and two of them; 3-on-3: an overtime trio; power play and kill: the next unit; a pulled
 * goalie adds an extra attacker), and the strength factors are set (TUNING.strength, pull, emptyNet).
 *
 * Tied after regulation: in the regular season five minutes of 3-on-3, first goal wins, then the shootout (overtime.ts);
 * in the playoffs twenty-minute 5-on-5 periods until a goal. Penalties carry over into overtime.
 *
 * Each stretch draws from its own stream (the game seed hashed with the stretch's number), so a change that alters one
 * stretch leaves the draws of the others as they were (though not where they fall: stretch ends move with the events).
 */
import type { Side } from '@hockey/engine';
import { depthPenalties, emptyDepthGoalie, newDepth } from './depth';
import { buildLineup, charge, isDefence, nextLine, rotation, type Rotation } from './deploy';
import { shootout } from './overtime';
import { EPS, newBox, nextExpiry, periodFactors, release, tick, whistle, type Box } from './penalties';
import { cool, playStretch, type GameState, type TacticNumbers, type TeamState } from './play';
import { down, goalieRates, skaterRates, up } from './ratings';
import { createRng, hashSeed, type Rng } from './rng';
import { trace } from './trace';
import { TUNING } from './tuning';
import type { PenaltySummary, SimGoalieLine, SimResult, SimSetup, SimSkaterLine, SimTeam, SimTeamLine, SimUnit } from './types';
import { addBest, composeInto, teamUnits, type Rank, type UnitKind } from './units';

const T = TUNING;

const emptySkaterLine = (id: string, side: Side): SimSkaterLine => ({
  id, side, goals: 0, assists: 0, shots: 0, attempts: 0, hits: 0, blocks: 0, giveaways: 0, takeaways: 0,
  faceoffsWon: 0, faceoffsLost: 0, plusMinus: 0, pim: 0, fights: 0, ppGoals: 0, ppAssists: 0, shGoals: 0, shAssists: 0, gwg: 0,
  toi: 0, toiPp: 0, toiSh: 0, soAttempts: 0, soGoals: 0,
});
const emptyTeamLine = (): SimTeamLine => ({
  goals: 0, shots: 0, attempts: 0, hits: 0, blocks: 0, giveaways: 0, takeaways: 0, faceoffsWon: 0, pim: 0, benchPim: 0,
  ppOpportunities: 0, ppGoals: 0, shGoals: 0, enGoals: 0,
});
const emptyGoalieLine = (id: string, side: Side): SimGoalieLine => ({
  id, side, shotsAgainst: 0, saves: 0, goalsAgainst: 0, toi: 0, decision: null, shutout: false, pim: 0,
});

function tacticNumbers(team: SimTeam): TacticNumbers {
  const fc = T.tactics.forecheck[team.tactics.forecheck] ?? T.tactics.forecheck.balanced;
  const d = team.tactics.defence === 'pressure' ? T.tactics.pressure : T.tactics.collapse;
  const tempo = T.penalties.tempo[team.tactics.forecheck] ?? 1;
  return { share: fc.share, hits: fc.hits, takeaways: fc.takeaways * d.takeaways, dangerAgainst: fc.dangerAgainst, block: d.block, tempo };
}

type Prepared = {
  state: TeamState;
  team: SimTeam;
  change?: { starter: SimGoalieLine; goalsBefore: number };
  forwards: number[][]; defence: number[][];
  pp: number[][]; pk: number[][]; ot: number[][];
  fRot: Rotation; dRot: Rotation; ppRot: Rotation; pkRot: Rotation; otRot: Rotation;
  rank: Record<UnitKind, Rank>;
  isD: boolean[];
  box: Box;
  /** Skater indices out for the game, independent of any running penalty. */
  withdrawn?: Set<number>;
  /** Seconds left in regulation at which it pulls its goalie down one and down two. */
  pullAt: [number, number];
  /** Units charged this stretch (rotation, unit), to correct when the stretch ends early; and a scratch list. */
  charged: [Rotation, number][];
  wanted: number[];
};

function prepare(team: SimTeam, side: Side, rng: Rng): Prepared {
  const lineup = buildLineup(team);
  const rates = lineup.skaters.map(skaterRates);
  if (team.tactics.offence === 'pointShots') for (const r of rates) if (r.isD) { r.shootW *= T.tactics.pointShots; r.ppShootW *= T.tactics.pointShots; }
  const stamina = (unit: number[]) => (unit.length === 0 ? 1 : unit.reduce((s, i) => s + rates[i]!.toiF, 0) / unit.length);
  const goalie = goalieRates(lineup.goalie);
  const units = teamUnits(team, lineup);
  const state: TeamState = {
    side, rates,
    lines: lineup.skaters.map((p) => emptySkaterLine(p.id, side)),
    goalie,
    goalieLine: emptyGoalieLine(lineup.goalie.id, side),
    totals: emptyTeamLine(),
    tactics: tacticNumbers(team),
    shareShift: rng.gauss() * T.night.club + goalie.share,
    goalieNight: Math.exp(rng.gauss() * T.night.goalie),
    score: 0, on: [0, 0, 0, 0, 0, 0], n: 0, centre: 0, edge: 0,
    strength: 'even', attemptF: 1, dangerF: 1, pulled: false,
  };
  const ones = (u: number[][]) => u.map(() => 1);
  return {
    state, team, forwards: lineup.forwards, defence: lineup.defence, pp: units.pp, pk: units.pk, ot: units.ot,
    fRot: rotation(T.shares.forwards, lineup.forwards.map(stamina)),
    dRot: rotation(T.shares.defence, lineup.defence.map(stamina)),
    ppRot: rotation(T.units.shares.powerPlay, ones(units.pp), true),
    pkRot: rotation(T.units.shares.penaltyKill, ones(units.pk), true),
    otRot: rotation(T.units.shares.overtime, ones(units.ot)),
    rank: units.rank, isD: lineup.skaters.map(isDefence), box: newBox(lineup.skaters.length),
    pullAt: [0, 0], charged: [], wanted: [],
  };
}

/** Skaters a side ices with `own` and `opp` men serving penalties: 5 less its own (at least 3); in 3-on-3, 3 plus the other side's extra. */
function manpower(own: number, opp: number, base: number): number {
  return base === T.overtime.regularSkaters ? base + Math.max(0, opp - own) : Math.max(3, base - own);
}

/** Sends out P's men for `m` skaters a side when it has `d` more than the other (plus an extra attacker when pulled). */
function setUnits(P: Prepared, m: number, d: number, secs: number): void {
  const t = P.state;
  P.charged.length = 0;
  let kind: UnitKind, wanted: number[], centre = -1;
  const use = (rot: Rotation, units: number[][]): number[] => { const u = nextLine(rot, secs); P.charged.push([rot, u]); return units[u]!; };
  if (d > 0 && P.pp.length > 0) { kind = 'pp'; wanted = use(P.ppRot, P.pp); }
  else if (d < 0 && P.pk.length > 0) { kind = 'pk'; wanted = use(P.pkRot, P.pk); }
  else if (m >= 4 || P.ot.length === 0) {
    kind = 'even';
    const f = use(P.fRot, P.forwards), pair = use(P.dRot, P.defence);
    wanted = P.wanted;
    wanted.length = 0;
    for (const i of f) wanted.push(i);
    for (const i of pair) wanted.push(i);
    centre = f[1] ?? -1;
  } else { kind = 'ot'; wanted = use(P.otRot, P.ot); }
  let n = composeInto(t.on, wanted, m, P.box.count, P.rank[kind], P.isD, kind, P.withdrawn);
  if (t.pulled) {
    const added = addBest(t.on, n, n + 1, P.box.count, P.rank.pp, P.withdrawn);
    if (P.withdrawn && added === n) t.pulled = false;
    n = added;
  }
  t.n = n;
  // The centre: the line's centre if he is on, else the best man on the draw (forwards first).
  t.centre = 0;
  let best = -Infinity;
  for (let k = 0; k < n; k++) {
    const i = t.on[k]!;
    if (i === centre) { t.centre = k; best = Infinity; break; }
    const v = t.rates[i]!.faceoff - (P.isD[i] ? 1000 : 0);
    if (v > best) { best = v; t.centre = k; }
  }
}

function onMean(t: TeamState, f: (k: number) => number): number {
  if (t.n === 0) return T.neutral;
  let s = 0;
  for (let k = 0; k < t.n; k++) s += f(t.on[k]!);
  return s / t.n;
}

/** Sets each side's strength and its factors on attempts and danger for `mH` against `mA` skaters (not counting extra attackers). */
function situate(h: TeamState, a: TeamState, mH: number, mA: number): void {
  const S = T.strength;
  const open = S.open[Math.min(mH, mA)];
  for (const [t, o, d] of [[h, a, mH - mA], [a, h, mA - mH]] as const) {
    const i = Math.max(-2, Math.min(2, d)) + 2;
    t.strength = d > 0 ? 'powerPlay' : d < 0 ? 'shortHanded' : 'even';
    let af = (open?.attempts ?? 1) * S.attempts[i]!, df = (open?.danger ?? 1) * S.danger[i]!;
    if (d > 0) af *= down(onMean(o, (k) => o.rates[k]!.clear), S.clears);
    if (d < 0) af *= up(onMean(t, (k) => t.rates[k]!.rush), S.rush);
    if (t.pulled) { af *= T.pull.attempts; df *= T.pull.danger; }
    if (o.pulled) af *= T.emptyNet.attempts;
    t.attemptF = af;
    t.dangerF = df;
  }
}

/** Whether `t` (trailing `opp`) has its goalie out at `now` of a period of `length`; returns when that next changes (Infinity: not this period). */
function pullCheck(P: Prepared, opp: TeamState, now: number, length: number): number {
  const t = P.state;
  const deficit = opp.score - t.score;
  const at = deficit === 1 ? P.pullAt[0] : deficit >= 2 && deficit <= T.pull.maxDeficit ? P.pullAt[1] : 0;
  if (!(at > 0)) { t.pulled = false; return Infinity; }
  if (length - now <= at + EPS) { t.pulled = true; return Infinity; }
  t.pulled = false;
  return length - at;
}

type UnitLog = { side: Side; rows: Map<number, SimUnit> };
type Ctx = {
  seed: number; g: GameState; H: Prepared; A: Prepared; penalties: PenaltySummary[]; stretch: number; units?: UnitLog;
  withdrawals?: SimSetup['withdrawals']; relief?: SimSetup['relief'];
};
type Mode = 'regulation' | 'threeOnThree' | 'suddenDeath';

/** A save can leave a goalie needing relief. While his net is empty the
 * request waits for the next stretch with a goalie actually in net. */
function relieve(c: Ctx, requests: NonNullable<SimSetup['relief']>, period: number, elapsed: number): void {
  for (const id of requests.pending) {
    const side = c.H.state.goalieLine.id === id ? c.H : c.A.state.goalieLine.id === id ? c.A : null;
    if (side && !side.change && side.state.goalieLine.saves > 0) {
      const { state, team } = side;
      if (state.pulled) continue;
      const backup = team.players.find(p => p.position === 'G' && p.goalie != null && p.id !== id && !team.scratches?.includes(p.id));
      if (backup) {
        side.change = { starter: state.goalieLine, goalsBefore: c.g.goals.length };
        const goalie = goalieRates(backup);
        state.shareShift += goalie.share - state.goalie.share;
        state.goalie = goalie;
        // Negative salts keep each backup's night independent of the stretch streams.
        const rng = createRng(hashSeed(c.seed, state.side === 'home' ? -1 : -2));
        state.goalieNight = Math.exp(rng.gauss() * T.night.goalie);
        state.goalieLine = { ...emptyGoalieLine(backup.id, state.side), relief: true };
        if (state.depth) { state.depth.goalie = emptyDepthGoalie(backup.id, state.side); state.depth.goalies.push(state.depth.goalie); }
        requests.onChange(id, backup.id, period, elapsed);
      }
    }
    requests.pending.delete(id);
  }
}

/** The previous stretch is complete, including its hits, ice time and whistle.
 * Only a new stretch (or a shootout) confirms that play will continue. */
function withdraw(c: Ctx, period: number, elapsed: number): void {
  const requests = c.withdrawals;
  if (!requests?.pending.size) return;
  for (const id of requests.pending) {
    for (const team of [c.H, c.A]) {
      const i = team.state.lines.findIndex(line => line.id === id);
      if (i < 0) continue;
      const out = team.withdrawn ??= new Set<number>();
      // On a depleted bench keep at least three skaters and one outside the box.
      if (out.has(i) || team.state.lines.length - out.size <= 3) break;
      if (!team.box.count.some((n, j) => n === 0 && j !== i && !out.has(j))) break;
      out.add(i);
      requests.onExit(id, period, elapsed);
      break;
    }
  }
  requests.pending.clear();
}

/** At five on five composeInto fills the three forward slots first, then the pair,
 * replacing men in the box in place. Index by the actual skaters (at most 18 per
 * side), so a new combination gets its own time even in the middle of a game. */
function recordUnits(log: UnitLog, t: TeamState, seconds: number, attemptsFor: number, attemptsAgainst: number, scored?: Side): void {
  for (let start = 0; start < 5; start += 3) {
    const end = start === 0 ? 3 : 5;
    let mask = 0;
    for (let i = start; i < end; i++) mask |= 1 << t.on[i]!;
    let row = log.rows.get(mask);
    if (!row) {
      const ids = t.on.slice(start, end).map(i => t.lines[i]!.id).sort();
      row = { ids, seconds: 0, attemptsFor: 0, attemptsAgainst: 0, goalsFor: 0, goalsAgainst: 0 };
      log.rows.set(mask, row);
    }
    row.seconds += seconds;
    row.attemptsFor += attemptsFor;
    row.attemptsAgainst += attemptsAgainst;
    if (scored === t.side) row.goalsFor++;
    else if (scored) row.goalsAgainst++;
  }
}

/** Plays `period` of `length` seconds (overtime modes stop at the first goal). */
function playPeriod(c: Ctx, period: number, length: number, mode: Mode): void {
  const { g, H, A } = c;
  const h = H.state, a = A.state;
  const base = mode === 'threeOnThree' ? T.overtime.regularSkaters : 5;
  const last = mode === 'regulation' && period === T.period.count;
  g.faceoffNext = true;
  g.periodF = periodFactors(period, mode === 'threeOnThree');
  let now = 0;
  while (length - now > EPS) {
    if (mode !== 'regulation' && h.score !== a.score) break;
    withdraw(c, period, now);
    let end = Math.min(now + T.stretchSeconds, length);
    if (last) end = Math.min(end, pullCheck(H, a, now, length), pullCheck(A, h, now, length));
    end = Math.min(end, now + nextExpiry(H.box), now + nextExpiry(A.box));
    const secs = end - now;
    const kH = H.box.serving.length, kA = A.box.serving.length;
    const mH = manpower(kH, kA, base), mA = manpower(kA, kH, base);
    setUnits(H, mH, mH - mA, secs);
    setUnits(A, mA, mA - mH, secs);
    if (c.relief?.pending.size) relieve(c, c.relief, period, now);
    situate(h, a, mH, mA);
    g.rng.reseed(hashSeed(c.seed, ++c.stretch));
    const beforeH = c.units ? h.totals.attempts : 0, beforeA = c.units ? a.totals.attempts : 0;
    const played = playStretch(g, period, now, secs);
    for (const [rot, i] of H.charged) charge(rot, i, played - secs);
    for (const [rot, i] of A.charged) charge(rot, i, played - secs);
    if (!h.pulled) h.goalieLine.toi += played;
    if (!a.pulled) a.goalieLine.toi += played;
    tick(H.box, played);
    tick(A.box, played);
    cool(g, played);
    const goal = g.scored ? g.goals[g.goals.length - 1]! : null;
    // Count only play. A whistle can add a penalty shot to the totals below.
    if (c.units && mH === 5 && mA === 5 && h.n === 5 && a.n === 5 && !h.pulled && !a.pulled) {
      const home = c.units.side === 'home';
      const atH = h.totals.attempts - beforeH, atA = a.totals.attempts - beforeA;
      recordUnits(c.units, home ? h : a, played, home ? atH : atA, home ? atA : atH, goal?.side);
    }
    const callsBefore = c.penalties.length;
    if (goal !== null) {
      if (goal.strength === 'powerPlay') release((goal.side === 'home' ? A : H).box);
    } else if (g.whistle !== null) {
      whistle(g, { H, A }, period, now + played, c.penalties);
    }
    if (trace.hook !== null) {
      const ids = (t: TeamState) => { const out: string[] = []; for (let k = 0; k < t.n; k++) out.push(t.lines[t.on[k]!]!.id); return out; };
      trace.hook({ period, start: now, played, home: ids(h), away: ids(a), homePulled: h.pulled, awayPulled: a.pulled, homeStrength: h.strength, awayStrength: a.strength,
        homeAttempts: h.totals.attempts, awayAttempts: a.totals.attempts, goal, penalties: c.penalties.slice(callsBefore) });
    }
    now += played;
  }
  h.pulled = false;
  a.pulled = false;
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
  const H = prepare(setup.home, 'home', rng);
  const A = prepare(setup.away, 'away', rng);
  for (const P of [H, A]) P.pullAt = [T.pull.oneGoal + rng.gauss() * T.pull.jitter, T.pull.twoGoals + rng.gauss() * T.pull.jitter];
  const h = H.state, a = A.state;
  const heat = Math.min(T.heat.max, 1 + (setup.heat ?? 0));
  const g: GameState = {
    home: h, away: a, goals: [], onBlock: setup.onBlock, onContact: setup.onContact, rng: createRng(0), faceoffNext: true, w: [0, 0, 0, 0, 0, 0], scored: false, whistle: null,
    periodF: { call: 1, rough: 1, fight: 1, idx: 0 }, heat, heatStart: heat, playoff: setup.kind === 'playoff',
  };
  const c: Ctx = { seed: setup.seed, g, H, A, penalties: [], stretch: 0, withdrawals: setup.withdrawals, relief: setup.relief };
  if (setup.depth) for (const t of [h, a]) t.depth = newDepth(t.lines.map((l) => l.id), t.goalieLine.id, t.side);
  if (setup.trackUnits) c.units = { side: setup.trackUnits, rows: new Map() };
  for (let period = 1; period <= T.period.count; period++) playPeriod(c, period, T.period.seconds, 'regulation');

  let decidedIn: SimResult['decidedIn'] = 'regulation';
  let periods = T.period.count;
  const so: SimResult['shootout'] = [];
  let soWinner: Side | null = null;
  if (h.score === a.score) {
    decidedIn = 'overtime';
    if (setup.kind === 'regular') {
      periods++;
      playPeriod(c, periods, T.overtime.regularSeconds, 'threeOnThree');
      if (h.score === a.score) {
        decidedIn = 'shootout';
        withdraw(c, periods, T.overtime.regularSeconds);
        g.rng.reseed(hashSeed(setup.seed, ++c.stretch));
        soWinner = shootout(g.rng, h, a, H.box.count, A.box.count, so, H.withdrawn, A.withdrawn);
        (soWinner === 'home' ? h : a).score++;
      }
    } else {
      while (h.score === a.score) playPeriod(c, ++periods, T.period.seconds, 'suddenDeath');
    }
  }

  const winner: Side = h.score > a.score ? 'home' : 'away';
  const win = winner === 'home' ? H : A, lose = winner === 'home' ? A : H;
  // Use goal order, including penalty shots, because the summary clocks are rounded.
  // A shootout follows every goal in play and belongs to the goalies still playing.
  let decidingIndex = g.goals.length;
  if (soWinner === null) {
    let n = 0;
    for (let i = 0; i < g.goals.length; i++) {
      const goal = g.goals[i]!;
      if (goal.side !== winner) continue;
      if (++n === lose.state.totals.goals + 1) {
        decidingIndex = i;
        const scorer = win.state.lines.find(x => x.id === goal.scorer);
        if (scorer) scorer.gwg++;
        break;
      }
    }
  }
  // Pulling for an extra attacker leaves the last active goalie on record.
  const ofRecord = (p: Prepared) => p.change && decidingIndex < p.change.goalsBefore ? p.change.starter : p.state.goalieLine;
  ofRecord(win).decision = 'W';
  ofRecord(lose).decision = decidedIn === 'regulation' || setup.kind === 'playoff' ? 'L' : 'OTL';
  h.goalieLine.shutout = !H.change && a.totals.goals === 0;
  a.goalieLine.shutout = !A.change && h.totals.goals === 0;

  const skaters = [...h.lines, ...a.lines];
  const goalies = [H.change?.starter ?? h.goalieLine, A.change?.starter ?? a.goalieLine];
  if (H.change) goalies.push(h.goalieLine);
  if (A.change) goalies.push(a.goalieLine);
  if (h.depth && a.depth) depthPenalties({ home: h.depth, away: a.depth }, c.penalties);
  return {
    score: { home: h.score, away: a.score },
    winner,
    decidedIn,
    periods,
    team: { home: h.totals, away: a.totals },
    skaters, goalies,
    goals: g.goals,
    penalties: c.penalties,
    shootout: so,
    stars: stars(skaters, goalies),
    seed: setup.seed,
    ...(c.units ? { units: [...c.units.rows.values()] } : {}),
    ...(h.depth && a.depth ? { deep: [...h.depth.skaters, ...a.depth.skaters], deepGoalies: [h.depth, a.depth].flatMap((d) => d.goalies), five: { home: h.depth.five, away: a.depth.five } } : {}),
  };
}

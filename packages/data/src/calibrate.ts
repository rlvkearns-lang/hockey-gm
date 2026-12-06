/**
 * Shooting and passing solved through the sim, finishing nudged (Task 4 fix rounds 1 and 2, I-2): each real count
 * enters the sim once, and the ratings a fan reads stay the stats' ranks.
 *
 * The sim multiplies many ratings into a man's attempts (his shoot habit, speed, iq, acceleration, shooting talent, his
 * line's share of the play), his goals per attempt (accuracy, power, poise, hand-eye, his passer, his unit's edge) and
 * his assists (pass habit, passing, vision, his linemates' finishing). So the build plays the league in the sim
 * (season.ts: dressed and lined up by overall, as the season layer will; `rounds` rounds a pass, seeds from `seed`, not
 * the sanity check's) and, for every man dressed, moves:
 *   - his shoot habit until his attempts a minute are his real ones;
 *   - his wristAccuracy and slapAccuracy by one offset, at most `accuracy.reach` from their ranked values, until his
 *     goals per attempt are his real ones (above the curve's top only for a man ranked at the `accuracy.elite`
 *     percentile of the pool or above, never above `accuracy.cap`, and for a man under the pool's floor of shots
 *     never above TUNING.accuracyPool.thinCap's rating); the gap the offset cannot reach goes into his shoot habit (more or fewer
 *     attempts, for his goals), and what is left stays as a residual;
 *   - his pass habit until his assists a minute are his real ones;
 * each by his gap less the league's common gap (Task 6: relative), the league's finishing set by one level of rating
 * points on every man, chased to the NHL's goals a game (past 89 only for a man ranked in the pool's top tenth). Each moves
 * by step[i] of the log of the gap in pass i (accuracy at `perPoint` of the log of goals per attempt a point).
 * Habits are held to `habits.band` unless his real rate is in the group's outer `habits.tail` (then 0..1).
 * The targets are his real rates pulled with TUNING.calibrate.k (a regular to the regulars' mean, anyone else to the
 * replacement-level prior). Badges and overalls are worked out again before each pass (the lines follow them). A man not dressed (call-up, scratch) gets his shoot
 * and pass habits from the dressed men of his group: the straight line of solved habit on the log of the real rate.
 */
import { earnedBadges } from '@hockey/engine/src/badges';
import { TUNING as SIM } from '@hockey/sim';
import { skaterRates } from '@hockey/sim/src/ratings';
import { referenceRow } from '@hockey/sim/src/reference';
import type { ClubFile, LeaguePlayer } from './build';
import { overall } from './overall';
import { curve } from './rates';
import { isDefence, isForward, playRounds, shownPlayer } from './season';
import { TUNING } from './tuning';

/** A man's real line the sim is moved to: attempts, goals and assists a minute on the ice, and minutes a game. */
export type Target = {
  attempts: number; goals: number; assists: number; toi: number; shots: { wrist: number; slap: number };
  /** His hits and takeaways a minute over his group's regulars' (pulled to the prior), for the hit and forecheck habits. */
  hits: number; takeaways: number;
};

/** What the calibration could not reach, over the men it moved (last pass). */
export type CalibrationReport = {
  moved: number;
  /** Men whose accuracy offset sits at the reach (either way). */
  atReach: number;
  /** Mean and largest |log(sim goals per attempt / real)| left, and the mean signed. */
  goalGap: { meanAbs: number; max: number; mean: number };
  /** The common part of the log gaps in the last pass (dressed men's real over sim: finishing, attempts, assists), not chased. */
  common: { goals: number; attempts: number; assists: number };
  /** The league's level of finishing: rating points on every dressed man's ranked accuracy. */
  level: number;
};

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** The q-quantile of xs. */
function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
}

/** `production`: each skater's production rating for his overall (build.ts productionReadings). */
export function calibrate(clubs: ClubFile[], targets: Map<string, Target>, production: Map<string, number> = new Map()): CalibrationReport {
  const C = TUNING.calibrate;
  const HB = SIM.habitBase;
  const skaters = clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G');
  const ranked = new Map(skaters.map((p) => [p.id, { wrist: p.attrs.wristAccuracy, slap: p.attrs.slapAccuracy }]));
  const offset = new Map<string, number>();
  // The nudge goes past the curve's top only for a man ranked at the pool's `accuracy.elite` percentile or above, and
  // never past `accuracy.cap`.
  const top = TUNING.curve[TUNING.curve.length - 1]![1];
  // A man under the rank pool's floor of shots (TUNING.accuracyPool) stays at or under the pool's thinCap rating.
  const P = TUNING.accuracyPool;
  const thinTop = curve(P.thinCap);
  // Ceilings on the shown rating (ranked value r plus the league's level): a man under the floor at most the thinCap
  // rating plus the level; the pool's top twentieth up to the cap; its top tenth up to the curve's top (or his own
  // value); anyone else up to `accuracy.ordinary` (or his own value): the nudge does not make a top-tenth finisher of a
  // man the stats rank below the top tenth.
  const ceiling = (r: number, shots: number, floor: number) => Math.min(C.accuracy.cap, Math.round(
    shots < floor ? Math.max(r, Math.round(thinTop)) + level : r >= curve(C.accuracy.elite) ? C.accuracy.cap
      : r >= curve(C.accuracy.topTenth) ? Math.max(r + level, top) : Math.max(r + level, C.accuracy.ordinary)));
  const gaps = new Map<string, number>();
  let common = { goals: 0, attempts: 0, assists: 0 };
  // The league's level of finishing (rating points added to every dressed man's ranked accuracy), chased to the NHL's
  // goals a game; each man's own offset (at most the reach) only shares it out.
  let level = 0;

  // Habit bands by group: 0..1 for a man whose real rate is in the outer tails of his group's, else the band.
  const withTarget = skaters.filter((p) => targets.has(p.id));
  const bands = new Map<string, { shoot: [number, number]; pass: [number, number] }>();
  for (const group of [isForward, isDefence]) {
    const g = withTarget.filter(group);
    const tails = (f: (t: Target) => number) => [quantile(g.map((p) => f(targets.get(p.id)!)), C.habits.tail), quantile(g.map((p) => f(targets.get(p.id)!)), 1 - C.habits.tail)] as const;
    const at = tails((t) => t.attempts), as = tails((t) => t.assists);
    for (const p of g) {
      const t = targets.get(p.id)!;
      const band = (x: number, [lo, hi]: readonly [number, number]): [number, number] => [x <= lo ? 0 : C.habits.band[0], x >= hi ? 1 : C.habits.band[1]];
      bands.set(p.id, { shoot: band(t.attempts, at), pass: band(t.assists, as) });
    }
  }
  const refresh = () => { for (const p of skaters) { p.badges = earnedBadges(p); p.overall = overall(p, production.get(p.id)); } };

  let tally = new Map<string, { toi: number; attempts: number; goals: number; assists: number }>();
  C.rounds.forEach((rounds, pass) => {
    const step = C.step[pass]!;
    refresh();
    tally = new Map();
    let leagueGoals = 0, sides = 0;
    playRounds(clubs, rounds, C.seed + pass * 100_000_000, (res) => {
      for (const side of ['home', 'away'] as const) { leagueGoals += res.team[side].goals; sides++; }
      for (const l of res.skaters) {
        const t = tally.get(l.id) ?? { toi: 0, attempts: 0, goals: 0, assists: 0 };
        t.toi += l.toi / 60; t.attempts += l.attempts; t.goals += l.goals; t.assists += l.assists;
        tally.set(l.id, t);
      }
    }, true);
    // A count of nought is read as half an event (the log needs a number).
    const logGaps = (p: LeaguePlayer) => {
      const t = tally.get(p.id), want = targets.get(p.id);
      if (!t || !want || t.toi === 0) return null;
      const per = (x: number) => Math.max(x, 0.5) / t.toi;
      return { t, want, per, goals: Math.log((want.goals / want.attempts) / (per(t.goals) / per(t.attempts))), attempts: Math.log(want.attempts / per(t.attempts)), assists: Math.log(want.assists / per(t.assists)) };
    };
    // Relative: the common part of each gap (the dressed men's mean, weighted by sim minutes, or attempts for finishing)
    // is not chased. The dressed men's real rates are above the league's (in the NHL depth men and call-ups play the
    // games they miss), so chasing it would push every habit and offset the same way into its bound; the league's
    // totals stay where the sim's NHL fit puts them, and the calibration only shares them out.
    const all = skaters.map(logGaps).filter((x) => x !== null);
    const wmean = (f: (x: (typeof all)[number]) => number, w: (x: (typeof all)[number]) => number) => all.reduce((a, x) => a + f(x) * w(x), 0) / all.reduce((a, x) => a + w(x), 0);
    common = { goals: wmean((x) => x.goals, (x) => x.t.attempts), attempts: wmean((x) => x.attempts, (x) => x.t.toi), assists: wmean((x) => x.assists, (x) => x.t.toi) };
    // Finishing's common part is chased only as far as the NHL's goals a game (league row 'goals', a club's), through
    // the league's level: the league scores as the NHL does, each man's offset shares it out.
    level += (step * Math.log((referenceRow('goals').value + C.goalsOffset) / (leagueGoals / sides))) / C.perPoint;
    for (const p of skaters) {
      const lg = logGaps(p);
      if (lg === null) continue;
      const { t, want, per } = lg;
      const gap = lg.goals - common.goals;
      gaps.set(p.id, -gap);
      const before = offset.get(p.id) ?? 0;
      const after = clamp(before + (step * gap) / C.perPoint, -C.accuracy.reach, C.accuracy.reach);
      offset.set(p.id, after);
      const residual = step * gap - (after - before) * C.perPoint;
      const band = bands.get(p.id)!;
      const shoot = (HB.shoot + p.tendencies.shoot!) * Math.exp(step * (lg.attempts - common.attempts) + residual) - HB.shoot;
      const pass2 = (HB.pass + p.tendencies.pass!) * Math.exp(step * (lg.assists - common.assists)) - HB.pass;
      p.tendencies = { ...p.tendencies, shoot: r3(clamp(shoot, ...band.shoot)), pass: r3(clamp(pass2, ...band.pass)) };
      const r = ranked.get(p.id)!;
      const cw = ceiling(r.wrist, want.shots.wrist, P.floor.wrist), cs = ceiling(r.slap, want.shots.slap, P.floor.slap);
      p.attrs = { ...p.attrs, wristAccuracy: clamp(Math.round(r.wrist + level + after), 1, cw), slapAccuracy: clamp(Math.round(r.slap + level + after), 1, cs) };
    }
  });

  // Men not moved show the league's level of finishing too (no offset of their own).
  for (const p of skaters) {
    if (offset.has(p.id)) continue;
    const r = ranked.get(p.id)!, want = targets.get(p.id);
    const cw = want ? ceiling(r.wrist, want.shots.wrist, P.floor.wrist) : C.accuracy.cap, cs = want ? ceiling(r.slap, want.shots.slap, P.floor.slap) : C.accuracy.cap;
    p.attrs = { ...p.attrs, wristAccuracy: clamp(Math.round(r.wrist + level), 1, cw), slapAccuracy: clamp(Math.round(r.slap + level), 1, cs) };
  }
  // Men not moved: shoot and pass habits from the moved men of their group (least squares of habit on log real rate).
  const moved = skaters.filter((p) => offset.has(p.id));
  for (const group of [isForward, isDefence]) {
    const fit = moved.filter(group), rest = withTarget.filter((p) => group(p) && !offset.has(p.id));
    for (const [habit, rate] of [['shoot', 'attempts'], ['pass', 'assists']] as const) {
      const x = fit.map((p) => Math.log(targets.get(p.id)![rate])), y = fit.map((p) => p.tendencies[habit]!);
      const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
      let sxy = 0, sxx = 0;
      x.forEach((v, i) => { sxy += (v - mx) * (y[i]! - my); sxx += (v - mx) ** 2; });
      const b = sxx > 0 ? sxy / sxx : 0;
      for (const p of rest) {
        const h = my + b * (Math.log(targets.get(p.id)![rate]) - mx);
        p.tendencies = { ...p.tendencies, [habit]: r3(clamp(h, ...bands.get(p.id)![habit])) };
      }
    }
  }
  refresh();
  // Hit and forecheck habits: the sim's club hit and takeaway rates are its men's mean pick weight (factor times habit
  // base plus habit) over SIM.hits.reference and SIM.takeaways.reference. Each man's weight is c times his real rate's
  // ratio times the reference (his habit held to 0..1), one c for the league, so the dressed men's mean weight over
  // their minutes in the last pass is the reference: the league's totals are the NHL's, the heaviest hitters held at 1.
  const minutes = new Map([...tally].map(([id, t]) => [id, t.toi]));
  for (const [habit, ratio, ref, factor] of [
    ['hit', (t: Target) => t.hits, SIM.hits.reference, (p: LeaguePlayer) => skaterRates(shownPlayer(p)).hitF],
    ['forecheck', (t: Target) => t.takeaways, SIM.takeaways.reference, (p: LeaguePlayer) => skaterRates(shownPlayer(p)).takeF],
  ] as const) {
    const base = HB[habit];
    const men = withTarget.map((p) => ({ p, r: ratio(targets.get(p.id)!), f: factor(p), m: minutes.get(p.id) ?? 0 }));
    const h = (x: (typeof men)[number], c: number) => clamp((c * x.r * ref) / x.f - base, 0, 1);
    const meanWeight = (c: number) => men.reduce((a, x) => a + x.m * (base + h(x, c)) * x.f, 0) / men.reduce((a, x) => a + x.m, 0);
    let lo = 0.2, hi = 5;
    for (let i = 0; i < 60; i++) { const c = (lo + hi) / 2; if (meanWeight(c) < ref) lo = c; else hi = c; }
    for (const x of men) x.p.tendencies = { ...x.p.tendencies, [habit]: r3(h(x, (lo + hi) / 2)) };
  }
  const g = moved.map((p) => gaps.get(p.id)!);
  return {
    moved: moved.length,
    atReach: moved.filter((p) => Math.abs(offset.get(p.id)!) >= C.accuracy.reach).length,
    goalGap: { meanAbs: g.reduce((a, b) => a + Math.abs(b), 0) / g.length, max: Math.max(...g.map(Math.abs)), mean: g.reduce((a, b) => a + b, 0) / g.length },
    common,
    level,
  };
}

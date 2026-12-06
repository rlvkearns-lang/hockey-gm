/**
 * Finishing, shooting and passing solved through the sim (Task 4 fix round 1, I-2): each real count enters the sim once.
 *
 * The sim multiplies many ratings into a man's shot attempts (his shoot habit, speed, iq, acceleration, shooting talent,
 * and his line's share of the play), into his goals per attempt (accuracy, power, poise, hand-eye, his passer's vision
 * and passing, his unit's edge) and into his assists (pass habit, passing, vision, his linemates' finishing). A rank for
 * each rating from his scoring would count his scoring once in every one of them. So the build plays the league in the
 * sim (season.ts: every club's dressed men, `rounds` rounds a pass, seeds from `seed`, not the sanity check's) and moves,
 * for every man dressed:
 *   - his shoot habit, until his attempts a game in the sim are his real ones;
 *   - his wristAccuracy and slapAccuracy together (his finishing), until his goals per attempt are his real ones;
 *   - his pass habit, until his assists a game are his real ones;
 * each by `step` of the log of the gap a pass (accuracy at `perPoint` of the log of goals per attempt a rating point),
 * habits held to 0..1 and ratings to 1..100. The real numbers are per game, two seasons blended (this season weighted),
 * each per-60 rate pulled to its replacement-level prior with TUNING.calibrate.k minutes, times his ice time a game.
 * Badges are earned again from his ratings before each pass. Men not dressed keep the habits they had; their accuracy
 * is read off the dressed men of their group: the straight line of solved accuracy on the log of goals per attempt.
 */
import { earnedBadges } from '@hockey/engine/src/badges';
import { TUNING as SIM } from '@hockey/sim';
import type { ClubFile, LeaguePlayer } from './build';
import { dressed, isDefence, isForward, playRounds } from './season';
import { TUNING } from './tuning';

/**
 * A man's real line the sim is moved to: attempts, goals and assists a minute on the ice, minutes a game, and his goals
 * per attempt as the ranks read it (`finish`).
 */
export type Target = { attempts: number; goals: number; assists: number; toi: number; finish: number };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * Moves the dressed men of `clubs` (in place) towards their `targets` (by player id); returns the gaps of the last pass
 * (sim over real, summed over the men moved).
 */
export function calibrate(clubs: ClubFile[], targets: Map<string, Target>): { attempts: number; goals: number; assists: number } {
  const C = TUNING.calibrate;
  const HB = SIM.habitBase;
  const moved: LeaguePlayer[] = [];
  for (const c of clubs) { const d = dressed(c); for (const p of [...d.forwards, ...d.defence]) if (targets.has(p.id)) moved.push(p); }
  // Accuracy is moved as a real number and rounded for each pass, so small steps add up.
  const acc = new Map(moved.map((p) => [p.id, { wrist: p.attrs.wristAccuracy, slap: p.attrs.slapAccuracy }]));
  let last = { attempts: 0, goals: 0, assists: 0 };
  C.rounds.forEach((rounds, pass) => {
    const step = C.step[pass]!;
    for (const p of moved) p.badges = earnedBadges(p);
    const tally = new Map<string, { gp: number; toi: number; attempts: number; goals: number; assists: number }>();
    playRounds(clubs, rounds, C.seed + pass * 100_000_000, (res) => {
      for (const l of res.skaters) {
        const t = tally.get(l.id) ?? { gp: 0, toi: 0, attempts: 0, goals: 0, assists: 0 };
        t.gp++; t.toi += l.toi / 60; t.attempts += l.attempts; t.goals += l.goals; t.assists += l.assists;
        tally.set(l.id, t);
      }
    });
    last = { attempts: 0, goals: 0, assists: 0 };
    let ra = 0, rg = 0, rs = 0;
    for (const p of moved) {
      const t = tally.get(p.id), real = targets.get(p.id)!;
      if (!t || t.toi === 0) continue;
      const want = real;
      last.attempts += t.attempts / t.toi; last.goals += t.goals / t.toi; last.assists += t.assists / t.toi;
      ra += want.attempts; rg += want.goals; rs += want.assists;
      // A count of nought is read as half an event (the log needs a number).
      const per = (x: number) => Math.max(x, 0.5) / t.toi;
      const shoot = (HB.shoot + p.tendencies.shoot!) * (want.attempts / per(t.attempts)) ** step - HB.shoot;
      const pass2 = (HB.pass + p.tendencies.pass!) * (want.assists / per(t.assists)) ** step - HB.pass;
      const gap = Math.log((want.goals / want.attempts) / (per(t.goals) / per(t.attempts)));
      const a = acc.get(p.id)!;
      a.wrist = clamp(a.wrist + (step * gap) / C.perPoint, C.accuracy.min, C.accuracy.max);
      a.slap = clamp(a.slap + (step * gap) / C.perPoint, C.accuracy.min, C.accuracy.max);
      p.tendencies = { ...p.tendencies, shoot: Math.round(clamp(shoot, 0, 1) * 1000) / 1000, pass: Math.round(clamp(pass2, 0, 1) * 1000) / 1000 };
      p.attrs = { ...p.attrs, wristAccuracy: Math.round(a.wrist), slapAccuracy: Math.round(a.slap) };
    }
    last = { attempts: last.attempts / ra, goals: last.goals / rg, assists: last.assists / rs };
  });
  // A man with NHL games who was not moved (not dressed) gets his accuracy on the same scale: the straight line (least
  // squares) through the moved men of his group (forwards, defencemen) of solved accuracy on the log of their goals per
  // attempt as the ranks read it (pulled to the prior with the ranks' k), read at his own.
  const movedIds = new Set(moved.map((p) => p.id));
  const all = clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G' && targets.has(p.id));
  const lgpa = (p: LeaguePlayer) => Math.log(targets.get(p.id)!.finish);
  for (const group of [isForward, isDefence]) {
    const fit = moved.filter(group), rest = all.filter((p) => group(p) && !movedIds.has(p.id));
    for (const key of ['wristAccuracy', 'slapAccuracy'] as const) {
      const x = fit.map(lgpa), y = fit.map((p) => p.attrs[key]);
      const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
      let sxy = 0, sxx = 0;
      x.forEach((v, i) => { sxy += (v - mx) * (y[i]! - my); sxx += (v - mx) ** 2; });
      const b = sxx > 0 ? sxy / sxx : 0;
      for (const p of rest) p.attrs = { ...p.attrs, [key]: Math.round(clamp(my + b * (lgpa(p) - mx), C.accuracy.min, C.accuracy.max)) };
    }
  }
  for (const c of clubs) for (const p of c.players) if (p.position !== 'G') p.badges = earnedBadges(p);
  return last;
}

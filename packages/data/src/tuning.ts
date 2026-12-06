/**
 * Every constant of the ratings build (packages/data). A real rate is read over this season and last (this season's
 * games count `thisSeasonWeight` times), pulled towards its group's mean by n / (n + k) (n its denominator: minutes,
 * shots, faceoffs, games; `k` below in the same unit), ranked within the group (forwards, defencemen) and mapped to a
 * rating by `curve`.
 */
import { mapDiff, mapLevel, RATING_MAP } from '@hockey/sim';

/**
 * Every constant in rating points below is the one the build was tuned with on the scale the sim was tuned on, moved to
 * the shown scale by the sim's RATING_MAP (Task 12: new = 99 - 0.7 * (99 - old), packages/sim tuning.ts): a level (a
 * rating, a knot of the curve, a centre) through `mapLevel(old)`, a size or a difference (noise, points a year, a reach)
 * through `mapDiff(old)`, so the old number stays in view. Change the map there, not the numbers here.
 */
export const TUNING = {
  thisSeasonWeight: 1.5,
  /**
   * Rank to rating: percentile (rank + 0.5) / N, linear between these knots. On the tuned scale: median 68, 90th
   * percentile 85, best about 97 (the brief's curve); the bottom tenth from 52 down to 30. Shown: median 77.3, 90th
   * 89.2, best 97.6, the bottom tenth from 66.1 down to 50.7.
   */
  curve: ([[0, 30], [0.1, 52], [0.25, 61], [0.5, 68], [0.75, 76], [0.9, 85], [0.97, 91], [1, 97]] as [number, number][]).map(([p, r]): [number, number] => [p, mapLevel(r)]),
  /**
   * k of each stat, in its denominator's unit: per-60 rates in minutes on the ice, shooting percentages in shots on goal,
   * goals per attempt and the on-net share in attempts, faceoff share in faceoffs, ice time a game in games.
   */
  k: {
    goals60: 900, assists60: 400, primary60: 500, points60: 300, attempts60: 150, shots60: 150,
    ppPoints60: 150, tipGoals60: 1500, tipShots60: 600, slapGoals60: 1500,
    shPct: 400, wristPct: 400, goalsPerAttempt: 500, slapPct: 80, onNet: 250,
    hits60: 120, blocks60: 150, takeaways60: 300, giveaways60: 300, drawn60: 500, minors60: 500, majors60: 800,
    faceoffPct: 250,
    toiPerGame: 4, ppPerGame: 8, shPerGame: 8,
    /** Tracking: top skating and shot speed in games, bursts per 60 in minutes, shot speed in shots, hard shots in attempts. */
    speedMax: 15, bursts22: 600, bursts20: 400, topShot: 15, avgShot: 100, hardShots: 150,
  },
  /**
   * Who sets the scale of a rank: a roster player of the group with at least this many weighted games (this season's
   * games times thisSeasonWeight plus last season's) is a regular; the curve's percentiles are read against the regulars,
   * and anyone else's value is placed among them.
   */
  regularGames: 30,
  /**
   * Older seasons as a lower-weight prior (Task 11, ruling T6.6): the two seasons before last fill a man's recent sample
   * (this season's games plus last season's, plain) up to `games`, a goalie's (shots against) up to `goalieShots`. Each
   * older season counts at `weights` (the season before last first, last season being 1), all scaled down together
   * when they hold more than the gap; a man with a full recent sample takes nothing from them. The filled seasons count
   * in every rate, in the pull to the prior (as evidence at their weight) and in whether he is a regular. A goalie's
   * target is higher than one season: a season's save percentage is mostly noise (about .007 on 1,800 shots).
   */
  older: { games: 82, goalieShots: 3000, weights: [0.6, 0.35] as [number, number] },
  /**
   * The rank pool of the two shooting percentages (rates.ts rateFinish): only regulars with at least `floor` shots of
   * that kind over the two seasons (plain sum) are ranked; a man under the floor is pulled to the prior with `thinK`
   * times the stat's k and placed among the pool by that value, no higher than the pool's `thinCap` percentile (a
   * handful of shots says little; the calibration's nudge does not take him past that rating either).
   */
  accuracyPool: { floor: { wrist: 75, slap: 25 }, thinK: 3, thinCap: 0.75 },
  /**
   * Ratings with no stat (speed, acceleration, agility, balance, strength): `base` plus build terms per standard deviation
   * of height and weight in the group (z), an age term, `styleShare` of his styles' attribute bias, and seeded noise of
   * `noise` points.
   */
  build: {
    base: mapLevel(68),
    /** Speed and acceleration of a man the tracking service has no number for (below the tracked regulars' median: 62 against 68 before the map). */
    untracked: mapLevel(62),
    speed: { height: mapDiff(-1.5), weight: mapDiff(-1.5) },
    acceleration: { height: mapDiff(-1.5), weight: mapDiff(-2) },
    agility: { height: mapDiff(-2.5), weight: mapDiff(-1) },
    balance: { height: mapDiff(0.5), weight: mapDiff(2.5) },
    strength: { height: mapDiff(1.5), weight: mapDiff(5) },
    /** Skating ratings lose this many points a year past `peak` years of age, and as many a year under `young`. */
    age: { peak: 28, perYear: mapDiff(0.8), young: 21 },
    styleShare: mapDiff(0.5),
    noise: mapDiff(5),
  },
  /**
   * Fighting (skater-ratings.ts fighting()): majors per 60 pulled towards none with `k` minutes, `none` with no major up
   * to `top` at `full` majors per 60, seeded noise.
   */
  fighting: { k: 600, none: mapLevel(25), top: mapLevel(95), full: 0.6, noise: mapDiff(3) },
  /** Durability: share of his clubs' games played in the seasons he was a regular (`regularToi` minutes a game, `minGames` games). */
  durability: { regularToi: { F: 12, D: 15 }, minGames: 20, noise: mapDiff(5) },
  /**
   * A player with no NHL game in either season: base `top` for the first pick, falling `perLog` points for each tenfold
   * later pick (an undrafted or unknown pick reads as `unknownPick`), plus `perYear` a year of age over 19 up to `ageCap`
   * years (development), his styles' bias at `styleShare`, and noise. Clearly below the regulars (median 77.3 shown, 68 before the map).
   */
  rookie: { top: mapLevel(56), perLog: mapDiff(5), unknownPick: 150, perYear: mapDiff(0.6), ageCap: 26, styleShare: mapDiff(0.5), noise: mapDiff(5) },
  /** Goalies: save percentage pulled to the league's with k shots; each rating that sv% sets gets seeded noise. */
  goalie: { k: 1500, noise: mapDiff(2), puckHandlingNoise: mapDiff(6), centre: mapLevel(68), skaterAttrs: mapLevel(20), skaterNoise: mapDiff(5) },
  /**
   * The calibration through the sim (calibrate.ts): passes of `rounds` rounds each (every club a game a round), seeds
   * from `seed`; pass i moves a habit by step[i] of the log of its gap (smaller steps later, so the sim's noise and the
   * coach's line changes as ratings move average out) and the accuracy offset by step[i] of the log of the gap in
   * goals per attempt over `perPoint` (about the sim's change in goals per attempt a point of accuracy: goal chance and
   * misses), the offset held to +/- accuracy.reach of the ranked rating (what it cannot reach goes to the shoot habit).
   * Each man is moved by his gap less the league's common gap (minute-weighted, attempt-weighted for finishing): the
   * league's level of finishing is one number of rating points on every man, chased to the NHL's goals a game plus
   * `goalsOffset` (the sim gives fewer shutouts than the NHL at a level of scoring: a little under the NHL's goals
   * holds both rows).
   * The shown accuracy goes past the curve's top only for a man ranked at the accuracy.elite percentile, past
   * accuracy.ordinary only for one ranked at the accuracy.topTenth percentile, and never above accuracy.cap.
   * Shoot and pass habits are held to habits.band unless his real rate is in his group's outer habits.tail.
   * `k`: minutes pulling his real attempts and assists a minute, and attempts pulling his goals per attempt, toward the
   * regulars' mean (a regular) or the replacement prior (anyone else) for the targets. Heavy (Task 6): one season's
   * hot shooting is partly luck, and the sim adds its own, so unshrunk targets crowd the top (20 hundred-point men).
   * A man with more than `kGames` games over the two seasons has the stats marked in `ease` pulled with k times kGames
   * over his games (fix round 1: a proven finisher keeps more of his level; fix round 2: a proven set-up man too, with
   * the assists' k lighter: the heavier pull held the elite scorers some 15-20% under their real pace).
   * accuracy.reach (fix round 2: 8 -> 10): a man whose ratings shoot more than his real attempts even at the shoot
   * habit's floor is held nearer his real goals by a lower finishing offset; at 8 such men (high-rated forwards who
   * shoot little) scored some 12% over their real rates and crowded the 100-point row. Further (12) and the shown
   * accuracy strays from the stats' ranks (face.test.ts reads it against goals a game).
   */
  calibrate: { rounds: [100, 100, 150, 200, 250, 300], step: [1, 0.8, 0.6, 0.45, 0.35, 0.25], seed: 7_000_001, perPoint: 0.012 / RATING_MAP.factor, goalsOffset: -0.04, accuracy: { reach: mapDiff(10), elite: 0.95, topTenth: 0.9, ordinary: mapLevel(89), cap: mapLevel(99) }, habits: { band: [0.1, 0.9] as [number, number], tail: 0.03 }, k: { attempts: 60, goalsPerAttempt: 600, assists: 300 }, kGames: 60, ease: { attempts: false, goalsPerAttempt: true, assists: true } },
  /**
   * Production in the overall (Task 11 fix round 2, overall.ts): a skater's scoring a 60 minutes as the calibration
   * chases it (calibrate.ts targets: his real goals and assists a minute, pulled to the prior), goals counting `goals`
   * and assists `assists` (secondary assists carry less of a scorer's worth than his goals), ranked among his group's
   * regulars and put on the rating curve; the overall blends that rating in at `share` of the way from his ratings'
   * weighted mean (by group: forwards, defencemen). A man with no NHL game has no production and keeps the mean.
   */
  production: { goals: 1, assists: 0.7, share: { F: 0.4, D: 0 } },
  /**
   * The overall (overall.ts): a weighted mean of his ratings (position weights plus his styles' attribute bias at
   * `styleWeight` a bias point), stretched about `centre` by `stretch` (skaters) or `goalieStretch` (goalies), clamped 1..99.
   */
  overall: { centre: mapLevel(68), stretch: { above: 1.4, below: 0.9 }, defenceStretch: { above: 1.25, below: 0.9 }, goalieStretch: { above: 3.2, below: 1.5 }, styleWeight: 0.1, secondaryShare: 0.5, roleShare: 0.8, forwardRoleShare: 0.5 },
} as const;

/**
 * Every constant of the ratings build (packages/data). A real rate is read over this season and last (this season's
 * games count `thisSeasonWeight` times), pulled towards its group's mean by n / (n + k) (n its denominator: minutes,
 * shots, faceoffs, games; `k` below in the same unit), ranked within the group (forwards, defencemen) and mapped to a
 * rating by `curve`.
 */
export const TUNING = {
  thisSeasonWeight: 1.5,
  /**
   * Rank to rating: percentile (rank + 0.5) / N, linear between these knots. Median 68, 90th percentile 85, best about
   * 97 (the brief's curve); the bottom tenth from 52 down to 30.
   */
  curve: [[0, 30], [0.1, 52], [0.25, 61], [0.5, 68], [0.75, 76], [0.9, 85], [0.97, 91], [1, 97]] as [number, number][],
  /**
   * k of each stat, in its denominator's unit: per-60 rates in minutes on the ice, shooting percentages in shots on goal,
   * goals per attempt and the on-net share in attempts, faceoff share in faceoffs, ice time a game in games.
   */
  k: {
    goals60: 900, assists60: 400, primary60: 500, points60: 300, attempts60: 150, shots60: 150,
    ppPoints60: 150, tipGoals60: 1500, slapGoals60: 1500,
    shPct: 400, wristPct: 400, goalsPerAttempt: 500, slapPct: 80, onNet: 250,
    hits60: 120, blocks60: 150, takeaways60: 300, giveaways60: 300, drawn60: 500, minors60: 500, majors60: 800,
    faceoffPct: 250,
    toiPerGame: 4, ppPerGame: 8, shPerGame: 8,
  },
  /**
   * Who sets the scale of a rank: a roster player of the group with at least this many weighted games (this season's
   * games times thisSeasonWeight plus last season's) is a regular; the curve's percentiles are read against the regulars,
   * and anyone else's value is placed among them.
   */
  regularGames: 30,
  /**
   * Ratings with no stat (speed, acceleration, agility, balance, strength): `base` plus build terms per standard deviation
   * of height and weight in the group (z), an age term, `styleShare` of his styles' attribute bias, and seeded noise of
   * `noise` points.
   */
  build: {
    base: 68,
    speed: { height: -1.5, weight: -1.5 },
    acceleration: { height: -1.5, weight: -2 },
    agility: { height: -2.5, weight: -1 },
    balance: { height: 0.5, weight: 2.5 },
    strength: { height: 1.5, weight: 5 },
    /** Skating ratings lose this many points a year past `peak` years of age, and as many a year under `young`. */
    age: { peak: 28, perYear: 0.8, young: 21 },
    styleShare: 0.5,
    noise: 5,
  },
  /** Fighting (skater-ratings.ts fighting()): a man with a major from the curve at percentile from..1; a man with none at `none`. */
  fighting: { from: 0.6, none: 40, noise: 6 },
  /** Durability: share of his clubs' games played in the seasons he was a regular (`regularToi` minutes a game, `minGames` games). */
  durability: { regularToi: { F: 12, D: 15 }, minGames: 20, noise: 5 },
  /**
   * A player with no NHL game in either season: base `top` for the first pick, falling `perLog` points for each tenfold
   * later pick (an undrafted or unknown pick reads as `unknownPick`), plus `perYear` a year of age over 19 up to `ageCap`
   * years (development), his styles' bias at `styleShare`, and noise. Clearly below the regulars (median 68).
   */
  rookie: { top: 60, perLog: 5, unknownPick: 150, perYear: 0.6, ageCap: 26, styleShare: 0.5, noise: 5 },
  /** Goalies: save percentage pulled to the league's with k shots; each rating that sv% sets gets seeded noise. */
  goalie: { k: 1500, noise: 2, puckHandlingNoise: 6, centre: 68, skaterAttrs: 20, skaterNoise: 5 },
  /**
   * The overall (overall.ts): a weighted mean of his ratings (position weights plus his styles' attribute bias at
   * `styleWeight` a bias point), stretched about `centre` by `stretch` (skaters) or `goalieStretch` (goalies), clamped 1..99.
   */
  overall: { centre: 68, stretch: 1.45, goalieStretch: 1.6, styleWeight: 0.04, secondaryShare: 0.5 },
} as const;

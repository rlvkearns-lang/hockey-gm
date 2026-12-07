import { mapDiff } from '@hockey/sim';

/** The season layer's constants (one object, as the plan asks). */
export const TUNING = {
  /** Dressed each game. */
  dress: { forwards: 12, defence: 6, goalies: 2 },
  /** Lines and pairs a full line-up plays. */
  lines: 4, pairs: 3,
  /**
   * The backup starts one game in this many (besides the second day of a back-to-back) when the starter's overall is
   * more than the last `backupRotation` gap above his; one in `every` of the first entry whose `gap` the two goalies'
   * overalls are within (a close pair splits the net more, as NHL clubs do: about 59% of the starts to the busiest). The
   * gaps are overall points, 5 and 12 on the scale the model was tuned on, moved by the sim's RATING_MAP.
   */
  backupEvery: 5,
  backupRotation: [{ gap: mapDiff(5), every: 3 }, { gap: mapDiff(12), every: 4 }],
  /** Default tactics: the ones the ratings were calibrated under (packages/data season.ts). */
  tactics: { forecheck: 'balanced', shiftSeconds: { forwards: 45, defence: 55 } } as const,
  /** Full box scores are kept for this many days back (and always for the user's club). */
  keepFullDays: 7,
  /** The news list's length. */
  newsCap: 200,
  /** Season milestones (regular season): goals and points. */
  milestones: { goals: [20, 30, 40, 50, 60], points: [50, 75, 100, 125], goalieWins: [30, 40] },
  /** Career marks (regular season): a goal total every `goalsEvery`, point and game totals, wins from `winsFrom` every `winsEvery`, shutouts. */
  careerMarks: { goalsEvery: 100, points: [500, 1000, 1500, 2000], games: [500, 1000, 1500], winsFrom: 200, winsEvery: 100, shutouts: [50, 100] },
  /** The user club's win or winless streaks are news from this length. */
  streakNews: 4,
  /** The day's three stars: a skater scores goals and assists, a goalie saves (per save), a shutout and a win. */
  dayStars: { goal: 3, assist: 2, gwg: 1, save: 0.125, shutout: 3, win: 1 },
  /** Days between a club's playoff games, and from the end of one round to the start of the next. */
  playoffGap: 2,
  /** First day of a generated schedule, when the season string does not give a year. */
  defaultStart: '2026-10-07',
  /**
   * Growth and ageing (growth.ts). Fitted to the multi-season bars (scripts/seasons-scorecard.ts, docs/superpowers/reviews/seasons-scorecard.md). Ratings are on the shown
   * scale. `peak`: the effective age growth ends, by kind; `fadeFrom`: the effective age decline starts (effective age =
   * age - the player's timing).
   */
  growth: {
    peak: { legs: 24, hands: 26, body: 27, head: 29, goalie: 28.5 },
    fadeFrom: { legs: 29, hands: 31, body: 32, head: 34, goalie: 34, fixed: 33, durability: 30 },
    /** Share of the gap to potential closed in a year: `far` at `farYears` or more before the peak, falling in a line to `near` at the peak. */
    close: { far: 0.55, near: 0.55, farYears: 5 },
    /** Points a year lost after `fadeFrom`: `base` times (1 + `perYear` * years past) times his `fade`. Fixed kinds lose `fixed` a year. */
    lose: { base: 0.55, perYear: 0.22, fixed: 0.1 },
    /** A step's luck factor (growth only). */
    luck: { min: 0.6, max: 1.4 },
    /** Potential above current per year left before the peak, times his ceiling factor and a per-attribute noise. */
    gapPerYear: 1.0,
    /** The same for a goalie's ratings (his overall climbs far faster than a skater's for the same gap). */
    goalieGapPerYear: 0.35,
    /** The gap is scaled by (ceil - attribute) / `headroom` (at most 1; 0 = off): an attribute within `headroom` of 99 has less room to grow. The tool bonus is not scaled. */
    headroom: 35,
    ceiling: { min: 0.3, max: 2.2 },
    noise: { min: 0.6, max: 1.4 },
    /** A tool: this share of skaters under `under` get one legs, hands or head attribute with `min` to `max` more potential. */
    tool: { share: 0.15, under: 23, min: 8, max: 14 },
    /** Hidden traits: timing (standard deviation, rounded to halves, limit), fade (log-normal with mean 1, sd of its log, redrawn inside min..max), drive (mean 1, standard deviation, range). */
    timing: { sd: 1, limit: 2 },
    fade: { sd: 0.25, min: 0.6, max: 1.6 },
    drive: { sd: 0.2, min: 0.5, max: 1.5 },
    /** One month step is this share of a year's change; `played` is 1 at `playedFull` of his club's games, a line below, `playedAtLeast` at the least. */
    monthShare: 0.08, playedFull: 0.6, playedAtLeast: 0.3,
    /** Growth is scaled by `playedFloor` + (1 - `playedFloor`) * played (0 to 1). */
    playedFloor: 0.7,
    /** Ratings stay in this range (an attribute already below `floor` is never lifted by the clamp). */
    floor: 40, ceil: 99,
    /** A skater's shoot and pass habits were solved for the ratings he had when they were set: once his overall is above
     *  that, they move toward the league's usual habit for his new level, all the way (keeping `floor` of his own
     *  difference) after a rise of `rise` points, in a line before. At or below it they are his own. */
    habits: { rise: 6, floor: 0.35 },
  },
  /**
   * Potential as shown (potential.ts). `ladders`: tiers best first with the lowest shown overall each needs (the last is
   * the floor tier); a goalie has no rung at 86. Stars: 0.5 at `starsFrom` or less to 5 at `starsTo` or more, halves.
   * Error (one standard deviation, overall points): `err.base` at 18 with no games, less `err.perYear` a year of age and
   * `err.per82` per 82 games, never under `err.min`. Sure: high under `sure.high`, medium under `sure.medium`, else low.
   * Range: the estimate plus and minus `rangeErrors` errors. `lockEarly`/`lockAge`: age he is locked (timing at or under `lockTiming`).
   * `attr`: the per-attribute error is `attr.scale` times the error, `attr.shared` of it the same draw as the overall's.
   */
  potential: {
    ladders: {
      F: [['Franchise', 94], ['Elite', 90], ['Top line', 86], ['Top 6', 82], ['Top 9', 78], ['Depth', 0]],
      D: [['Franchise', 94], ['Elite', 90], ['Top pair', 86], ['Top 4', 82], ['Bottom pair', 78], ['Depth', 0]],
      G: [['Franchise', 94], ['Elite', 90], ['Starter', 82], ['Backup', 78], ['Depth', 0]],
    },
    starsFrom: 66, starsTo: 96,
    err: { base: 7, perYear: 0.6, per82: 9, min: 1 },
    sure: { high: 2, medium: 4 },
    rangeErrors: 1.5,
    lock: { early: 26, late: 27, timing: -1 },
    attr: { scale: 0.7, shared: 0.6 },
  },
  /**
   * The summer (offseason.ts): one growth step of `share` of a year. The potential shift: every `pot` moves by `skill`
   * points times d (his rank by production minus his rank by overall, as a share of the group, -1 to 1) plus uniform
   * noise of plus or minus `noise`; d is 0 under `minGames` games.
   */
  offseason: { share: 0.52, shift: { skill: 2.5, noise: 0.8, minGames: 20 } },
  /**
   * Retirements (offseason.ts): at `always` for certain; from `from` with chance `base` + `perYear` * (age - from) -
   * `perOverall` * (overall - `centre`) - `perPoint` * (his points a game last season) clamped to `min`..`max`; from `under.from` with chance `under.chance` when his
   * overall is under the replacement level (the `replacement` place among the league's spare forwards, defencemen and goalies).
   */
  retire: {
    always: 45, from: 34, base: 0.38, perYear: 0.21, perOverall: 0.24, perPoint: 0.22, centre: 81.5, min: 0, max: 0.9,
    under: { from: 32, chance: 1 },
    replacement: { F: 2, D: 1, G: 1 },
  },
  /**
   * Re-signing (offseason.ts): a man with no contract year left signs again with his own team for `years` (`first.years`
   * at `first.age` or older, `second.years` at `second.age` or older, else `third`), a UFA at `ufaAge` or older, else an RFA, at a
   * cap hit by overall: `floor` under `from`, then a straight line to `top` at `topAt`, rounded to `round`.
   */
  resign: {
    first: { age: 33, years: 1 }, second: { age: 28, years: 2 }, third: 3, ufaAge: 27,
    floor: 900_000, from: 76, top: 13_500_000, topAt: 95, round: 25_000,
  },
  /** The cap limits rise `raise` a year (the upper rounded to `round`); the lower is `lower` of it (rounded down to $100K). */
  capLimits: { raise: 0.05, round: 500_000, lower: 0.74 },
  /**
   * Rookies (rookies.ts): clubs short of `minimum` men take one each in turn (worst record first). Age `age.min` to
   * `age.max`. Level (shown overall) drawn around `level.mean` (standard deviation `sd`, floor and top), one in `bonusOneIn` gets
   * `bonus` more. `countries`: the shares of COUNTRIES (names.ts) in order. His ceiling factor is drawn from `ceiling` (wider than the league's).
   */
  rookies: {
    minimum: { F: 14, D: 8, G: 3 },
    age: { min: 19, max: 23 },
    level: { mean: 70.5, sd: 4, floor: 64, top: 82, bonusOneIn: 25, bonus: 6 },
    contract: { years: 3, capHit: 975_000 },
    ceiling: { min: 1.8, max: 3.3 },
    countries: [42, 28, 9, 7, 5, 5, 2, 1, 1],
    /** His shoot and pass habits are one of the `near` league skaters' of his group nearest his potential overall,
     *  leaving out the `outer` share at each end by shoot habit (rookies.ts takeHabits). */
    habits: { near: 15, outer: 0.25 },
    /** The league file's median of (deking minus puck handling) by group, on the scale `makeRookie` works in (the file's
     *  forwards deke above their hands, its defencemen well below), added to a rookie's deking like a style bias
     *  (rookies.ts makeRookie). */
    dekingBias: { F: 4.9, D: -9.8 },
    /** The top share of the table an Enforcer draws from, by group (the measured share of Enforcer primaries among rookies is
     *  0.095 for forwards, 0 for defencemen; the forwards' is cut to 0.08 so that the season-10 "five or more fights" row
     *  holds, 24.3 at 0.095, 29.3 at 0.08): an Enforcer draws his fighting quantile from the top `enforcerShare` of the table, everyone else from below it,
     *  so the group's whole spread stays the table's (rookies.ts takeFighting). */
    enforcerShare: { F: 0.08, D: 0 },
  },
  /**
   * Awards (awards.ts). Scores: `lindsay` = points + `goals` x goals (a defenceman x `defence`); a goalie (`minGames`+) `gsaa` x GSAA + `wins` x
   * wins. `hart`: the Lindsay score x (1 + `lean`) when his team made the playoffs. `norris`: points + `goals` x goals + `toi` x (minutes a
   * game - `base`) + `pm` x plus-minus. `vezina`: GSAA + `wins` x wins. `calder`: rookies (under `maxAge`, `maxGames` or fewer games before); points
   * + the Lindsay goal weight x goals, x `defence` for a defenceman (no Lindsay defenceman factor), a goalie's Vezina score x `goalie`. `selke`: forwards with `minGames`+.
   * `byng`: the top `top` in points with `minGames`+, points - `pim` x penalty minutes. `smythe`: a skater's playoff points + `goals` x goals,
   * a goalie's (GSAA + `wins` x wins) x `goalie`; the champion's players x `champion`. `defD`: defencemen with `minGames`+.
   */
  awards: {
    finalists: 2,
    lindsay: { goals: 0.25, defence: 1.1, gsaa: 2.2, wins: 0.8 },
    hart: { lean: 0.1 },
    norris: { goals: 0.25, toi: 1.5, base: 20, pm: 0.25 },
    vezina: { wins: 0.5, minGames: 25 },
    calder: { defence: 1.15, goalie: 1.5, maxAge: 26, maxGames: 25 },
    selke: { takeaways: 1, blocks: 0.5, killMinutes: 0.15, faceoffs: 2, pm: 0.5, points: 0.4, minGames: 60 },
    byng: { pim: 2, top: 50, minGames: 60 },
    smythe: { goals: 0.25, wins: 0.5, goalie: 1.5, champion: 1.3 },
    defD: { blocks: 1, hits: 0.4, takeaways: 1, killMinutes: 0.3, pm: 0.5, minGames: 60 },
  },
} as const;

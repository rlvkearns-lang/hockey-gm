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
  /** The user club's win or winless streaks are news from this length. */
  streakNews: 4,
  /** The day's three stars: a skater scores goals and assists, a goalie saves (per save), a shutout and a win. */
  dayStars: { goal: 3, assist: 2, gwg: 1, save: 0.125, shutout: 3, win: 1 },
  /** Days between a club's playoff games, and from the end of one round to the start of the next. */
  playoffGap: 2,
  /** First day of a generated schedule, when the season string does not give a year. */
  defaultStart: '2026-10-07',
} as const;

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
  /** A goalie's good start (hockey-reference's quality start, on a flat .900 for today's league average; .885 with few shots) and his really bad one. */
  stats: { start: { good: 0.9, fewShots: 20, goodFew: 0.885, bad: 0.85 } },
  /** Full box scores are kept for this many days back (and always for the user's club). */
  keepFullDays: 7,
  /** The news list's length. */
  newsCap: 200,
  /**
   * Talk (talk.ts). `cap`: messages kept (the oldest go); `memos`: what one person remembers (the oldest go); `calls.cap`: the scouts' calls kept; `told`: the messages of his a scout's
   * next note does not repeat (`toldOf`). A memo's `weight` fades by half every
   * `fade.halfDays` days; a person's standing is their sum (kept within -1 and 1). `weights`: what each thing the GM does counts for the person it was done with.
   */
  /**
   * The GM's own men (people.ts). `rest`: days before the same thing said again counts, or is offered. `turns`: exchanges in one talk. `waits`: days a man who came to the GM waits for an answer.
   * `contractFrom`: the day of the season a man in his last year starts to think about it. `knock`: the chance a day he comes in, by how much it weighs on him; `gap` days between two of anyone's, `own` of
   * one man's, `month` the most in thirty days. `ask`: a man below `feel` for `days` with the GM's name worn to `trust` asks out; `gap` days between two of those. `morale`: his feeling's share of `morale`
   * (engine: a point of rating at most). `weights`: what he remembers and for how much. `ice`: the minutes more, over `games`, that keep a promise of more ice.
   */
  people: {
    rest: 7, turns: 3, waits: 10, contractFrom: 70, promises: 80, known: 6,
    knock: { chance: 0.055, from: 0.34, gap: 5, own: 24, month: 4 }, ask: { feel: -0.5, days: 45, gap: 60, trust: 0 }, morale: 0.5,
    weights: { talked: 0.05, promise: 0.08, kept: 0.32, broke: -0.5, brushed: -0.08, straight: 0.05, ignored: -0.15, praise: 0.08, refused: -0.25, word: -0.06, told: 0.05, overruled: -0.25, listened: 0.05 },
    ice: { games: 10, more: 1.2 }, role: { games: 10, need: 6, starts: 4 }, plan: { games: 10, sit: 1 }, coach: { patience: 3, trust: 3, form: 1.5, promised: 1.5, grudge: 1.5 }, check: 7,
  },
  talk: {
    cap: 400, memos: 40, told: 8, fade: { halfDays: 240 }, weights: { heard: 0.1, sentBack: 0.15, tookHis: 0.5, passedHis: -0.3, tookHisBust: -0.4, asked: 0.05 },
    /**
     * A scout's letter after a month (scout-letters.ts): a man's score is `feel[feeling]` x `talkFactor[talk - 1]` x (1 + `listen` x his standing with the GM) x 2 for a man the GM sent
     * him to see x `repeat` for a man he has written about with nothing moved since. He writes about the top man when the month's draw is under his score (at most 1), the second when
     * the same draw is under the second's score x `second`. `moreViews`: the games more of a man since his last letter that count as something moved. `feel`: the plan's with
     * `must` raised (a quiet scout's must man went unwritten half the time), `for` raised (ruling T.4, again at T.8) and `bust` back to 0.55 (T.8: on seeds 5 and 9 against and
     * bust letters at most half a season's, must and for at least 40%). A letter names at most `cap.letter` findings, an answer when asked
     * `cap.answer`; one of fewer than `minWords` words is not sent (T.6, T.7).
     */
    letter: {
      feel: { must: 1.25, bust: 0.55, for: 0.75, against: 0.3, fine: 0.12 }, talkFactor: [0.75, 1, 1.3], listen: 0.3, repeat: 0.15, second: 0.35, moreViews: 3,
      cap: { letter: 2, answer: 3 }, minWords: 4,
    },
    /**
     * The draft (scout-draft.ts). With the GM's team on the clock one scout speaks, a second when the pick's draw is under `second`; a man he is for speaks only within `reach` places
     * of the top of our board among the men left. After the GM's pick, a scout whose man he took says so when his draw is under `took` x his talk factor (`letter.talkFactor`); one
     * whose must man he passed, under `passed` (`passedHard` for a hard scout). A man he has spoken up for at n earlier picks of the draft is brought up again when a draw is under
     * `again` to the power n (Task 3, not in the brief: without it a passed must man was pleaded for at every one of the GM's picks). A first voice is likely, not certain (T.12):
     * a man he is for, when the scout's draw is under `says.for` x his talk factor (at most 1); a must man, under `says.must`. A warning only while the GM's pick is in the first
     * `warnRounds` rounds (T.15).
     * `wait`: while another team picks and the GM makes his own picks. A man of a scout's just taken (`gone`): a must man at any point before the GM's next pick, a man he is for
     * only with the GM's pick `near` picks away or fewer; said when his draw is under `gone.must` / `gone.for` x his talk factor (at most 1). A man of his still there with the GM's
     * pick 1 to `near` picks away (`near`; a man he is for only within `reach` of the top of our board among the men left): said when his draw is under `says.must` / `says.for` x
     * his talk factor (at most 1), once a man a scout for one pick of the GM's. At most `perPick` new lines after one pick, the strongest feeling first, `gone` before `near`;
     * at most `nearPerOwn` near lines for one pick of the GM's across the whole table (final review, Minor 1).
     * `early` (Task 15): at pick `o` a man is in range when at most `floor(base + share x o)` men still on the board are above him on the public list (`gem` times that for a man
     * the staff marks as a gem). The men in range are the pick's men (Task 17): nobody else is put forward, warned about or named at the pick, and a man taken while out of range
     * at the GM's coming pick is not remarked on.
     */
    draft: {
      second: 0.25, reach: 12, took: 0.5, passed: 0.35, passedHard: 0.5, again: 0.5, says: { for: 0.6, must: 0.9 }, warnRounds: 2,
      early: { base: 2, share: 0.25, gem: 2 },
      wait: { near: 3, says: { must: 0.8, for: 0.15 }, gone: { must: 0.85, for: 0.35 }, perPick: 1, nearPerOwn: 1 },
    },
    /** A scout's calls (scout-draft.ts): `cap` kept; marked only `after` seasons or more after the pick: right or wrong by `games` NHL games played or fewer than `few`. */
    calls: { cap: 400, after: 3, games: 120, few: 20 },
    /**
     * The other teams' GMs (trade-talk.ts), worked out from the seed and never stored. `names`: the country shares his name is drawn from (country code, share). `words`: the shares of
     * how many pieces of talk he strings together (one, two, three); `tone`: the shares of dry, even and warm. `fewer`: the chance a message of his has one piece fewer than his usual.
     * `cap`: messages kept in the GMs' threads (`gm:`), on their own: the scouts' and everyone else's keep `talk.cap` to themselves. `moving`: the men he names when asked who he is moving.
     * `part`: the share of each list of a bank (its `any` lines and his tone's) that is his, drawn for him from the seed and never fewer than 2, so two GMs rarely say the same sentence.
     */
    gm: {
      names: [['CAN', 0.52], ['USA', 0.3], ['SWE', 0.07], ['FIN', 0.05], ['CZE', 0.03], ['CHE', 0.03]] as readonly (readonly [string, number])[],
      words: [0.3, 0.45, 0.25], tone: { dry: 0.3, even: 0.4, warm: 0.3 }, fewer: 0.35, cap: 300, moving: 4, part: 0.6,
    },
  },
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
  /**
   * The value model (value.ts). `curve`, `age` and `rfa` are fitted to the 804 real contracts in packages/data/league.json by
   * `npm run market:fit` (scripts/fit-market.ts): knots are [x, y], straight lines between, flat past the ends. `curve`: a man's
   * share of the upper limit by overall and position group (men aged 25 to 31, UFA); `age`: the factor by age (1.0 at 27); `rfa`:
   * a factor on the position curve by overall for a restricted free agent (set by hand from the real men aged 22 to 25 past an entry deal). `potential`: the share of the gap to his shown
   * potential he is paid for. `askSpread`: his personal factor on the market hit. `yearCost`: a year's worth lost per year away
   * from the years he prefers. `direction`: ranks and ages that sort a team, `bend` what a team pays over market for a man it wants (a contender for
   * a man of `old` or more, a rebuilding team for one of `young` or less). Task 5 (scorecard tuning): the knots from 93 up of the F and D curves are set by hand (the fit has too few
   * men there to reach the real top cap hit; the G curve is fitted all the way: hand-set knots from 86 up moved two scorecard rows OUT and were left out), `askSpread`, `direction.old` and `direction.young`, `keep`, `rights` and `fa.eager` / `fa.eagerMax` were set by hand to bring the scorecard's market rows in.
   */
  market: {
    minShare: 0.0085, maxShare: 0.2, round: 25_000, potential: 0.35, askSpread: [0.94, 1.08], yearCost: 0.04,
    maxYears: { own: 7, other: 6 }, teamError: 0.06,
    /** Computer teams re-sign only men among their best `keep` of the group. A team keeps room for the men `TUNING.rookies.minimum` asks (each spot short is counted at the rookie cap hit). */
    keep: { F: 10, D: 6, G: 2 },
    /**
     * Free agency (market.ts): `days` of it, `offersPerDay` new bids a computer team makes a day; a man signs the best offer when its worth
     * (cap hit with the years rule, times the team's fit) is at least his bar: `bar` of his ask on day 1, `barDrop` less each later day. His cap ask
     * falls `askDrop` of the original a day from day `askDropFrom`, never under `askFloor` of his market hit. A team bids `eager` of the gap between
     * what it would pay and his ask above the ask, at most `eagerMax`. `fit`: role, contending (rebuilding is minus; swapped for a man of 23 or
     * younger), his old team, and the personal draw (plus or minus). `stand`: within this of the best offer is 'mix'; `close`: a gap under this names no reason.
     */
    fa: {
      days: 10, offersPerDay: 2, bar: 0.97, barDrop: 0.03, askDropFrom: 4, askDrop: 0.03, askFloor: 0.85, eager: 1, eagerMax: 0.2,
      fit: { role: 0.06, contend: 0.04, home: 0.03, personal: 0.05 }, stand: 0.05, close: 0.02, youngAge: 23,
    },
    /** Bidding heat: every team's `teamPays` is multiplied by this (1: none). */
    heat: 1,
    /** A team under the lower limit overpays: on each free-agency day it bids this share more over what it would pay, and when free agency has ended it signs men for one year at up to this share over their ask. */
    floorOver: 0.15,
    /** The GM's re-signing talks: he signs when the offer's worth is at least this share of his ask (an unrestricted, a restricted man). */
    reservation: { ufa: 0.97, rfa: 0.92 },
    /**
     * The re-signing window (market.ts, resign-talk.ts): `days` of it. An offer within `think` below what he would take makes him think until the next morning, when he says yes with
     * the share `thinkYes` gives for his mood (cold to keen); an offer under `low` of it cools him. What is said: `direction` and `stay` (a man who wants it) or `stayPlain` take that
     * share off what he would take; `last` is how close a last offer must be. A clause (`clause` below) only goes to a man of `clauseAge` or more in the
     * deal's first season.
     */
    resign: { days: 5, think: 0.07, thinkYes: [0, 0.2, 0.45, 0.7, 0.85], low: 0.85, direction: 0.04, stay: 0.06, stayPlain: 0.02, last: 0.04, clauseAge: 27 },
    /**
     * Clauses (clause.ts). A list is `least` to `most` teams, in a talk one of `sizes`. `worth`: the share of his price a full clause for the whole deal takes off, a list its teams over `listOf`
     * of a full no-trade, a part of the deal its share of the seasons, all times what it means to him (1, moved by his loyalty, `old` from `oldAge`, wanting `term` or `staying`, having been
     * `asked` to give one up; kept inside `cares`). `asks`: he brings one up himself from a price of `from`, for the years, to stay, or from `age`; a full one from that share of the cap.
     * `usual`: what the real deals of men of 28 and up hold, by their share of the cap: `any` clause, and of those the full ones (packages/data/league.json); `oneYear` of it on a one-year deal; a full one
     * on a deal of `fade.years` or more becomes a list halfway in this share of them.
     */
    clause: {
      least: 3, most: 20, sizes: [5, 8, 10, 12, 15, 20], worth: { NTC: 0.05, NMC: 0.07 }, listOf: 24,
      cares: [0.5, 1.8], loyal: 0.2, oldAge: 31, old: 0.2, term: 0.35, staying: 0.25, asked: 0.25,
      asks: { from: 2_500_000, age: 30, NTC: 0.05, NMC: 0.075, bump: 0.015 },
      usual: [{ under: 0.02, any: 0.1, NMC: 0.2, NTC: 0.3 }, { under: 0.04, any: 0.6, NMC: 0.18, NTC: 0.22 }, { under: 0.06, any: 0.85, NMC: 0.27, NTC: 0.19 }, { under: 0.08, any: 0.97, NMC: 0.48, NTC: 0.21 }, { under: Infinity, any: 0.98, NMC: 0.84, NTC: 0.07 }],
      oneYear: 0.4, fade: { years: 4, chance: 0.5 },
    },
    /** Before the summer (market.ts `extendDay`): days after which a talk that went nowhere starts over; the share of men another team would sign ahead, and the days of the season it does it on. */
    early: { forget: 21, share: 0.35, from: 15, over: 170 },
    /** A restricted man's team keeps his rights (he stays `expiring` through free agency and signs one year at the end) when it would pay at least this share of his ask. */
    rights: 0.85,
    /** A buy-out: dead money for twice the remaining years, each year this share of the cap hit (`youngShare` for a man under `youngAge`). */
    buyout: { share: 1 / 3, youngShare: 1 / 6, youngAge: 26 },
    direction: { contendRank: 10, bubbleRank: 18, youngAge: 27.5, bend: 0.08, old: 28, young: 24 },
    curve: {
      F: [[71, 0.0093], [73, 0.0109], [74, 0.0109], [75, 0.0109], [76, 0.0244], [77, 0.0244], [79, 0.0244], [81, 0.0344], [83, 0.0453], [85, 0.0636], [88, 0.0737], [91, 0.0744], [93, 0.105], [95, 0.145], [99, 0.19]],
      D: [[69, 0.0085], [72, 0.0085], [74, 0.0092], [75, 0.0107], [76, 0.0363], [77, 0.0363], [78, 0.0363], [81, 0.054], [84, 0.0547], [87, 0.0737], [90, 0.0761], [93, 0.095], [95, 0.13], [99, 0.18]],
      G: [[70, 0.0214], [74, 0.0214], [78, 0.0379], [82, 0.0517], [86, 0.0517], [90, 0.0538]],
    },
    age: [[26, 1], [27, 1], [28, 1.019], [29, 1.0706], [30, 1.1389], [31, 1.1677], [32, 1.1468], [33, 1.0909], [34, 1.0703], [35, 1.0948], [36, 1.1144], [37, 1.0188], [38, 0.8613], [39, 0.6306], [40, 0.5402]],
    rfa: [[76, 0.7], [80, 0.9], [84, 0.95]],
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
  /**
   * Prospects (prospects.ts). `classSize`: a draft class. `ceilAt`: the ceiling (shown overall) by true rank in the class,
   * straight lines between the points, plus a draw of `ceilSd`; a real prospect's rank is his overall pick. `stale`: points
   * a real prospect's ceiling is pulled down for each year since his draft. `gap`: ceiling minus level at 18 (mean, sd,
   * least; `ready`: a skater (never a goalie: a ready goalie went too high in the draft) with a ceiling of `ceil` or more has `chance` of arriving nearly ready, his gap drawn evenly from `gap` in place of the usual draw, on a stream of its own; 0.4 / 88 / 0 to 6 brings the top rookie closest to the NHL's numbers on six seeds; report.ts never calls such a kid slow to develop); `close`: the share of that gap closed a year (a prospect's own speed times it, 0.7 to 1.3). `estimate`: the error
   * (one standard deviation, overall points) is `max(floor, errAt18 - perYear * (age - 18))` times `seen` for his league's
   * grade, the half-width of the shown range. A viewer's value is the truth plus `spread` x that error x (`shared` x one draw every viewer shares + `own` x its own draw); the 'public' viewer has only the shared part (and its range is `shared` times as wide), so each team's read leans on the consensus. `sure` is 5 at an error up to the first mark, then 4, 3, 2, and 1 above the last. `roles`: the lowest estimated ceiling
   * for each role, by group (best first). (a league's grade lives in places.ts) `pool.perTeam`: a generated pool's size for a save with no file. `line`: a
   * season's games by grade, points a game at level 60 by grade, the growth of points a game per level point, the spread of a
   * month's points, a defenceman's share of a forward's points, the share of points that are goals by position, a goalie's
   * games as a share of a skater's, his save percentage (x 1000) at level 60 and its slope, and `monthShare`: the share of a
   * season one monthly step plays. `build`: height (inches) and weight (pounds) mean and sd by position, and their correlation.
   * `shootsLeft`: the share of each position who shoot left. `fallbackShares`: the real shares, used when no file is given.
   */
  prospects: {
    classSize: 300,
    ceilAt: [[1, 90], [5, 85], [15, 81.5], [32, 79], [64, 74], [100, 73.5], [160, 73], [224, 72.5], [300, 69.5]],
    ceilSd: 3,
    /** The class's ceilings are handed out best first by a weighted draw among the members left (prospects.ts `makeClass`): the weight of a league grade by rank band (`to`: the last rank of the band; the last band has none). */
    rankByGrade: [{ to: 32, A: 1, B: 1, C: 0.15, D: 0 }, { to: 100, A: 1, B: 1, C: 0.8, D: 0.3 }, { to: 300, A: 1, B: 1, C: 1, D: 1 }],
    stale: 0.5,
    gap: { mean: 17, sd: 3, min: 8, ready: { chance: 0.4, ceil: 88, gap: [0, 6] as [number, number] } },
    close: 0.2,
    estimate: { spread: 0.5, shared: 0.6, own: 0.8, errAt18: 6, perYear: 1.2, floor: 1.5, seen: { A: 0.75, B: 0.9, C: 1.05, D: 1.2 }, sure: [2, 3.2, 4.4, 5.6] },
    roles: {
      franchise: 91,
      F: [[82, 'Top-line forward'], [78, 'Top-six forward'], [74, 'Middle-six forward'], [70, 'Depth forward']],
      D: [[83, 'Top-pair defenceman'], [77, 'Top-four defenceman'], [71, 'Depth defenceman']],
      G: [[80, 'Starting goalie'], [72, 'Backup goalie']],
    },
    pool: { perTeam: 18 },
    /**
     * The summer step (prospects.ts `growProspects`): a prospect with rights closes `at18` of the gap from his level to his ceiling at 18, `fall`
     * less for each year older (his age less his own timing, a half-year step drawn once from his id), never under `min`; the share is scaled by
     * 1 + `luckSd` x a normal draw (not under 0). A draw under -1 also lowers his ceiling a little (never below his level). `bloom`: the one way a ceiling rises: a held prospect who will be 19 to 22 next season has a yearly `chance` of a late bloom, his ceiling rising by a draw between `min` and `max` to at most `top` (his own stream), and his level then moves toward the new ceiling as usual.
     * `release`: the age (next season) at which a skater or a goalie leaves; `keep`: from `age` next season, he leaves when his own team's
     * estimate of his ceiling is under `below`.
     */
    grow: { at18: 0.3, fall: 0.04, min: 0.08, luckSd: 0.35, slip: { per: 0.6, most: 2 }, bloom: { chance: 0.09, min: 4.5, max: 8, top: 87 } },
    /**
     * A prospect's primary style by his true ceiling (makeup.ts): weights in the fixed order skilled first (forwards Playmaker, Sniper, Two-Way Forward, Speedster,
     * Power Forward, Shutdown Forward, Grinder, Enforcer; defencemen Offensive, Two-Way, Defensive) at three ceilings, rows from the top down, a straight line
     * between and flat outside. The secondary is weighted by the same row (his primary left out). The forwards' rows are the league file's own shares of its players of overall
     * 84 and up, 76 to 83 and under 76, set at the ceilings 84, 78 and 72 (an Enforcer: none, 2 and 4 in a hundred).
     */
    styles: {
      F: [{ at: 84, w: [42, 30, 16, 8, 3, 1, 0, 0] }, { at: 78, w: [7, 11, 33, 11, 26, 8, 2, 2] }, { at: 72, w: [1, 5, 29, 3, 32, 9, 17, 4] }],
      D: [{ at: 84, w: [40, 45, 15] }, { at: 78, w: [30, 36, 34] }, { at: 72, w: [22, 33, 45] }],
    },
    release: { skater: 23, goalie: 24 },
    keep: { age: 20, below: 62 },
    /**
     * Arrivals (rookies.ts `arrive`, offseason.ts): a team short of its `rookies.minimum` in a group takes its best prospect of the group of at least `floor`
     * (else a free agent is made); then a prospect whose level is at least the weakest dressed man's overall in his group plus `margin` arrives too,
     * best first, at most `maxPerTeam` prospects a team a summer; he is `minAge` or older. A team carries at most the minimum plus `over` (by group) in a group:
     * past that, its weakest man of the group who did not arrive this summer is released. `enforcerShare`: as `rookies.enforcerShare`, for an arrival's fighting
     * (a lower share puts his Enforcers higher in the table: with better men at the bottom of every roster fewer Enforcers dress, and the season-10 fights rows need them). `D` is 0.02, not the rookies' 0: at 0 every defenceman Enforcer who arrives would draw the table's maximum fighting).
     * `tough`: the chance, by primary style, that an arrival who is not an Enforcer draws his fighting from that top share as an Enforcer does (rookies.ts
     * takeFighting). Enforcers are as rare among prospects as in the league file (`styles`), so most of a season's fighters are Grinders and Power Forwards;
     * at 0.7 and 0.25 with the share at 0.006 the season-10 fights rows held (30.0 players with five or more, 0.212 a game over three seeds; with no `tough`
     * no share reached 25 players). When goalies began to go later in the draft (`draft.goalieTop`) more skaters arrived and fewer tough men dressed
     * (20.0 and 0.194 a game); 0.85 and 0.35 bring the rate back (24.3 and 0.202).
     */
    arrive: { margin: -4, floor: 64, minAge: 18, maxPerTeam: 3, over: { F: 2, D: 1, G: 0 }, enforcerShare: { F: 0.006, D: 0.02 }, tough: { Grinder: 0.85, 'Power Forward': 0.35 } as Record<string, number> },
    line: {
      games: { A: 55, B: 62, C: 46, D: 30 }, ppg: { A: 0.45, B: 1.0, C: 0.85, D: 1.2 }, slope: 0.045, defence: 0.5,
      goals: { C: 0.38, LW: 0.45, RW: 0.45, LD: 0.18, RD: 0.18 }, goalieGames: 0.55, sv: { at60: 890, slope: 1.1, A: -6, B: 0, C: 0, D: 4, min: 840, max: 940 },
      monthShare: 1 / 6,
    },
    /**
     * A prospect's games (games.ts). `form`: sd of his season's form on his scoring rate (shared by all his games); `shots`: shots a game besides his goals
     * by group; `toi`: minutes on ice by group [mean, sd]; `pim`: penalty minutes a game by group; `pm`: sd of one game's plus/minus; `sa`: a goalie's shots
     * against a game [mean, sd]; `gsd`: sd of a goalie's season form in save percentage points (a thousandth each); `first`: the first day of October games.
     * `away`: the chance a game is away; `centre`: the level the slopes are read from; `formFloor`: least share of his scoring rate his form leaves; `shotsSlope`:
     * shots a game by this share per level point above `centre`; `toiSlope`: minutes of ice time per level point; `toiClamp`: [least, most] minutes;
     * `saFloor`: fewest shots against a goalie faces; `pmPoint`: plus/minus per point he scores in the game; `pmA`: plus/minus lost a game in the top grade.
     */
    games: {
      form: 0.12, shots: { F: 1.9, D: 1.2 }, toi: { F: [17, 2.5], D: [20, 2.5] }, pim: { F: 0.55, D: 0.6 }, pm: 0.9, sa: [27, 5], gsd: 9, first: 8,
      away: 0.5, centre: 60, formFloor: 0.3, shotsSlope: 0.01, toiSlope: 0.05, toiClamp: [8, 28], saFloor: 10, pmPoint: 0.35, pmA: 0.1,
    },
    build: { C: [72.9, 2.25, 185, 14.2], LW: [72.9, 2.2, 185.4, 15.8], RW: [72.8, 2.1, 186.2, 15.5], LD: [74.3, 2.2, 191.5, 16.7], RD: [74, 2.2, 193.3, 14.9], G: [75.1, 1.8, 186.4, 15.6], r: 0.65,
      /** A generated skater's size goes with his primary style (`makeClass`, after his ceiling is dealt): [whole inches, pounds] added to the size drawn (heights are whole inches: a half inch would round up), then the floors, then the limits 64 to 80 in and 140 to 250 lb. A shift, not a draw. The styles with no shift before are shifted down so that the class's mean size is the real prospects' own (the sum of the shifts is about zero over a class). */
      byStyle: { 'Power Forward': [2, 14], Enforcer: [2, 18], Grinder: [0, 6], 'Shutdown Forward': [0, 5], 'Defensive Defenceman': [2, 10], Speedster: [-1, -8], Playmaker: [-1, -5], 'Offensive Defenceman': [-1, -6], Sniper: [-1, -9], 'Two-Way Forward': [-1, -9], 'Two-Way Defenceman': [-1, -9] } as Record<string, readonly [number, number]>,
      floor: { 'Power Forward': [71, 185], Enforcer: [73, 200], 'Defensive Defenceman': [72, 190] } as Record<string, readonly [number, number]>,
    },
    shootsLeft: { C: 0.7, LW: 0.91, RW: 0.21, LD: 1, RD: 0, G: 0.93 },
    fallbackShares: {
      leagues: [['OHL', 0.1543], ['WHL', 0.1427], ['USHL', 0.107], ['SWEDEN-JR.', 0.0955], ['QMJHL', 0.0794], ['RUSSIA-JR.', 0.0767], ['FINLAND-JR.', 0.0428], ['NTDP', 0.0366], ['NTDP - USHL', 0.0232], ['FINLAND', 0.0223], ['HIGH-MN', 0.0223], ['SWEDEN', 0.0187], ['RUSSIA', 0.0169], ['BCHL', 0.0152], ['BIG10', 0.0125], ['Other', 0.1338]],
      countries: [['CAN', 0.3836], ['USA', 0.2123], ['SWE', 0.1097], ['RUS', 0.1079], ['FIN', 0.0616], ['CZE', 0.0393], ['SVK', 0.0152], ['BLR', 0.0134], ['DEU', 0.0134], ['CHE', 0.0116], ['Other', 0.0321]],
      positions: [['C', 0.2721], ['LD', 0.1989], ['RW', 0.1552], ['LW', 0.1409], ['RD', 0.1302], ['G', 0.1026]],
      ages: [[18, 0.818], [19, 0.1106], [20, 0.0642], [21, 0.0071]],
    },
  },
  /** The summer's dates (season-day.ts): the draft is the last Friday on or before June `draftBy`; the lottery and the combine so many days before it; `rest`: days between the final and the lottery, at least. */
  summerDates: { draftBy: 24, lotteryBefore: 16, combineBefore: 11, rest: 2 },
  /**
   * Trades on the draft floor (draft-floor.ts), by round (the last figure for every round after it). `up`: the chance a pick brings a look for a team that wants to move up to it, from at most `reach`
   * picks back, when the man it would take is `want` points better in its eyes than what will be left at its own pick; it pays at most `over` above the pick's worth, and puts a pick two drafts away forward only when it is `far` cheaper. The first `top[0]` picks are looked at `top[1]` times as often. `man`: the chance the team on
   * the clock looks to buy a player with the pick; one that costs a first is rated `firstFor` or more. `call`: the chance a team calls the GM about his pick on the clock, `second` that another does
   * too. `back`: the chance the team on the clock calls the GM to move back to his pick.
   */
  draftFloor: {
    up: [0.12, 0.12, 0.1, 0.065], top: [3, 0.2], reach: [14, 24, 32, 40], want: [1.2, 0.8, 0.6, 0.4], over: 0.3,
    man: [0.16, 0.12, 0.09, 0.04], firstFor: 82, men: 12,
    call: [0.8, 0.55, 0.4, 0.3], second: 0.35, back: [0.08, 0.04, 0.02, 0.01], far: 0.3, short: 0.15,
  },
  /**
   * The draft (draft.ts). `odds`: the lottery's weights for the 16 teams that missed the playoffs, worst first; two draws (picks 1 and 2); a team
   * moves up at most `maxJump` places; a team that has won `winsIn.count` times in the last `winsIn.years` drafts (this one included) is out
   * of the draws. A rival picks the prospect with the highest `blend` of its own estimate of his ceiling and his level, plus `need` for the
   * position group it is thinnest in (rosters and prospects against `rookies.minimum`: forwards or defence; goalies only when it holds fewer than the minimum).
   * Goalies go later than their talent, as in the NHL (2010 to 2025: about 0.7 a first round and none in half the drafts, almost never in the top ten,
   * about 2 in round 2 and 3 in round 3, about 21 a draft): only `goalieTop.keep` of a goalie's score above `goalieTop.from` counts, for every team and for
   * the public; the public ranking and the staff's board also take `goalieEase` points off him (a team's own estimate needs none: among so many skaters the
   * best of 32 noisy reads is already a skater more often); a team's own choice takes at most `goalieMax` goalies in one draft.
   */
  draft: {
    rounds: 7,
    odds: [18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.5, 0.5, 0.5],
    maxJump: 10,
    winsIn: { count: 2, years: 5 },
    need: 2,
    goalieEase: 3,
    goalieTop: { from: 75, keep: 0.5 },
    goalieMax: 2,
    blend: { ceil: 0.8, level: 0.2 },
  },
  /**
   * Scouting (scouting.ts). Each scout makes `perMonth` viewings a month: first those a sent player is owed (`sentViews`), then `own` on the team's own prospects in his region, then the
   * rest on the class, drawn by `topWeight` (weight by public rank band, keyed by the band's last rank; the last band covers the rest) times `starBoost` for a starred player; no player is
   * watched more than `maxPerPlayerMonth` times in a month. A scout's `ability` and `sure` (under 1 = too sure) are normal draws clamped to min..max; `leanings` are the shares.
   */
  scouting: {
    perMonth: 14, sentViews: 3,
    /** A quick look at a man some team has drafted (scout-look.ts): `days` away in the season for `games` viewings; in the summer the tape the same day, worth `tape`. `gap`: points between the scout's ceiling and the public's before he says so. */
    look: { days: 2, games: 3, tape: 2, gap: 2 },
    /** The viewings (all scouts together) from which each part of a report is known; a trip with a focus gives a part at once. A `potential` trip is owed `potentialViews` games (never more than he plays that month) and the per-player cap does not hold it back. */
    reveal: { traits: 2, type: 3, likes: 3, worries: 3, comp: 4, character: 5 },
    focus: { potentialViews: 5 }, starBoost: 2, own: 2, maxPerPlayerMonth: 4,
    topWeight: { 32: 3, 100: 1.5, 300: 0.6 } as Record<number, number>,
    ability: { mean: 0.55, sd: 0.18, min: 0.2, max: 0.95 },
    sure: { mean: 1, sd: 0.2, min: 0.6, max: 1.3 },
    leanings: { size: 0.15, skill: 0.15, numbers: 0.15, small: 0.1, home: 0.1, none: 0.35 },
    /**
     * What the staff knows (scouting.ts `staffView`). A scout's read of a ceiling = the truth + `err(v)` x a draw of his own for that prospect + his leaning's tilt;
     * `err(v) = max(floor, base / sqrt(1 + ability x v / k))` for `v` viewings (`floor` by age: `at18` less `perYear` a year, never under `min`). The staff's value is the mean of the
     * public estimate (weighted as an error of `publicSd`, fixed) and each scout's read (weighted by 1/err^2); the shown half-range is the staff's own idea of its error
     * (the same blend with the public estimate counted as an error of `priorSd`, a prior wider than the public's real error) x `rangeK` x the mean `sure` of the scouts who saw him (by viewings). `sure`: the half-range at most `high` is high, at most `medium` medium, else low. `nowShare`: his level's read error as a share of the
     * ceiling read's. A scout's real error is `err / sure` (a too-sure scout is wrong by more than he says; the staff weighs every read by `err`). `tilt`: the most a leaning moves a read (points); `home`: a scout's tilt for a player from his region; `tall`/`heavy`: the inches / pounds at which `size` reaches
     * full tilt (from 73 in and 190 lb); `small`: under this many inches (full tilt `smallFull` inches under it); `skill` styles tilt fully; `numbers`: tilt per 100% of points a game above
     * the grade's mean (full at `numbersFull`).
     */
    read: {
      base: 6, k: 0.19, floor: { at18: 0.6, perYear: 0.1, min: 0.4 }, publicSd: 3, priorSd: 6, rangeK: 1.7, sure: { high: 3, medium: 5.5 }, nowShare: 0.6,
      tilt: 3.5, home: 3, size: { from: [73, 190], full: [4, 30] }, small: 71, smallFull: 3, numbersFull: 0.5,
    },
    /** A gem: scouted, and `ourRank <= consensus - max(min, consensus x share)`; the same distance the other way is `overrated`. */
    gem: { min: 7.5, share: 0.38 },
    /** A gem whose staff level now is at least this is ready early. */
    readyNow: 62,
    /**
     * A finding is misread (a scout's type reading and each of his findings) with a chance `max(floor, base / (1 + ability x v / k))`; the draw is fixed for the scout and the
     * prospect, so a misreading only ever goes away with more viewings.
     */
    misread: { base: 0.4, k: 2, floor: 0.04 },
    /**
     * Findings. `big` / `small`: the height (inches) from and to which size is a finding (a goalie `goalie` inches more); `young` / `old`: his age (years above 18 on September 15 of his draft year) at most / least;
     * `numbers`: the share a skater's points a game is above or below the grade's; `sv`: a goalie's save percentage points (thousandths); `minGames`: games before his numbers count; `early`: a timing draw this far from 0 reads early or late; `strong`: the least strength of a character finding that earns
     * a line of the scout's own. `show`: the least strength (points above or below his level, the mean of the ratings a finding reads) from which a like or a worry is written; `personality`: how many standard
     * deviations from the middle a personality axis reads as a word; `lazy`: a work draw this far below 0 reads Lazy; `dog`: his `compete` points above his level from which he is a dog on a bone.
     * `word.minViews`: the viewings by the lead scout before his paragraph gives a standing against the board or shows his leaning.
     */
    findings: { big: 75, small: 70, goalie: 2, young: 0.25, old: 1.3, numbers: 0.3, sv: 8, minGames: 8, early: 0.6, strong: 1.2, show: 10.5, personality: 1.7, lazy: 1.8, dog: 13, word: { minViews: 2 } },
    /**
     * A comp: once a prospect has `reveal.comp` viewings (or a trip learned it) his report names a player of the same position group (past players when the file is given, and league players aged `minAge`+)
     * whose overall is within `band` of the staff's ceiling rounded to 2. Best by the type score (`typeWeight` for the stated type as primary, `secondWeight` as secondary, `kinWeight` for a style that plays like it), then how well known he is (`fameWeight`, all of it from `fameEnough` on; a man of the league by his overall or his career, `fame`), then closeness of
     * overall (per `band`), height (per inch scale `hInch`) and weight (per `wPounds`); a draw of up to `jitter` (fixed for the prospect and the candidate, so near-equal candidates differ from one prospect to the next); one of the `among` best by the prospect's own draw; no player is the comp of more than `cap` members of a class (the next of the list is taken).
     */
    comp: { minAge: 24, band: 4, among: 5, cap: 4, typeWeight: 10, secondWeight: 5, kinWeight: 3, hInch: 3, wPounds: 25, jitter: 3,
      fameWeight: 24, fameEnough: 0.65, fame: { now: 0.1, overall: [74, 14], points: 900, pointsD: 600, goals: 380, wins: 380, service: [350, 1900] } },
    /**
     * A scout's note (scout-note.ts). A bust: overrated and the public board has him at `bustBoard` or better; `must`: a gem we have at least `must` gem gaps above the board. He speaks
     * (from `findings.word.minViews` viewings) with the chance `speak[feeling]` (`fine`: `top` for a man both lists have in the top ten, else `fine` + `perView` a viewing past the first
     * he may speak at, at most `fineMax`), times `talk[talk - 1]`, at most 1. A finding's weight: its strength x (1 +- `jitter`) x (1 + `lean` when his leaning reaches for it) x
     * `attitude` for a character finding said against him. `other`: the chance of one piece from the other side; `lead`, `push`: the chances of a first and a last sentence. A `top` piece
     * only for a finding of `topStrength` x `findings.show` or more in a man whose range tops out at `topCeil` or more. `saw`: the chance a note tells of a night the staff watched (when
     * there is one to tell and he has no standout); `dwell`: the chance he stays on a standout of a man he likes (a second piece of it) rather than going on to something else.
     * `traitScale`: a trait finding's strength is put on a like's units before it is weighed or tested against the standout line (the median known like / worry strength over the
     * median known trait strength of a class: 1.94 and 1.98 on seeds 5 and 9), as `foundOf` does for character findings; nothing shown reads it.
     */
    note: {
      bustBoard: 64, must: 1.6,
      speak: { must: 0.95, bust: 0.95, for: 0.8, against: 0.8, top: 0.3, fine: 0.06, perView: 0.03, fineMax: 0.3, talk: [0.8, 1, 1.25] },
      lean: 0.6, attitude: { hard: 1.6, soft: 0.5 }, jitter: 0.25, other: 0.7, lead: 0.4, push: { must: 0.9, bust: 0.9, for: 0.6, against: 0.6, fine: 0.3 }, topCeil: 82, topStrength: 2, saw: 0.5, dwell: 0.5, traitScale: 2,
    },
  },
  /**
   * What an asset is worth (trade-value.ts), in points; a pick in the middle of the first round is 42.5 to a team on the bubble. A player: each season `scarcity` x what he is worth above
   * `replacement` x the league minimum (a share of the cap), plus what he is worth less what he costs; seasons later count `yearDiscount` a year, his worth moved by his age (`age`: a
   * step a year, `rise` up to `riseTo`, level up to `levelTo`, `fall` after, `oldFall` from `oldFrom`), all times `scale`. `now` weighs this season, `later` the later seasons, picks and prospects,
   * by the team's direction. `need`: what a man who fills a need adds. `ownProspect`: a team's lift for its own prospects. A pick: the points of `slots` ([overall slot, points], straight lines), x
   * `pickYear` a year away; its expected place is pulled to the middle by `1 - games / paceGames` and by `pull` for each year further out. A prospect is worth the pick at `1 + (rank - 1) x prospectSlot`.
   */
  trade: {
    /**
     * A season of a man (trade-value.ts): `scale x (depth x max(0, q - replacement x min) + scarcity x max(0, q - star x min) + surplus x (q - cost))`, q his worth and cost his cap hit as
     * shares of the upper limit, min the minimum's share: a little for any man above replacement, most of it only above what July's market always has, the cap saved counted at `surplus`.
     * After an RFA's contract, each season until the one he is `TUNING.resign.ufaAge` counts at a fair price (no surplus) times `control`. This season's weight is
     * `now x (playoffs + (1 - playoffs) x the share of the season left)`: a team that will play in the spring keeps `playoffs` of it to the deadline. The plain value has
     * none; the sanity check of an answer reads a man the team gets with its own share (`springValue`).
     */
    depth: 0.2, scarcity: 1.0, star: 5, surplus: 0.6, control: 0.8,
    playoffs: { contending: 0.75, bubble: 0.45, retooling: 0, rebuilding: 0 },
    replacement: 1.6, yearDiscount: 0.85, scale: 925,
    age: { riseTo: 25, rise: 1.05, levelTo: 29, fall: 0.94, oldFrom: 33, oldFall: 0.88 },
    now: { contending: 2.0, bubble: 1.3, retooling: 0.8, rebuilding: 0.5 },
    later: { contending: 0.8, bubble: 1.0, retooling: 1.1, rebuilding: 1.2 },
    /**
     * What his scoring does to it (trade-form.ts): `goal` a goal against an assist, last season at `last` of its games, `least` games before it is read, half weight at `half` games; `up` and `down`
     * the most of the gap between his rating's price and his scoring's that is paid; in each later season of his deal `fade` of it is left.
     */
    form: { goal: 1.25, last: 0.5, least: 10, half: 20, up: 0.75, down: 0.35, fade: 0.7 },
    need: 0.15, ownProspect: 1.1, pickYear: 0.9, pull: 0.5, paceGames: 30,
    slots: [[1, 136], [3, 93.5], [5, 72.25], [10, 52.7], [16, 42.5], [24, 34], [32, 28.9], [48, 22], [64, 16], [80, 12], [112, 7], [144, 4.5], [176, 3], [208, 2], [224, 1.5]],
    prospectSlot: 0.45,
    /** A deal: assets a side, kept contracts a team may carry, the largest share of a cap hit a team may keep (any whole percent up to it), the teams on a modified clause's list, the trades kept in the record. */
    deal: { pieces: 5, kept: 3, keepMost: 0.5, noGo: 10, record: 120 },
    /**
     * Who a man puts on his list (trade-list.ts). He uses it to stay when `loyal` times his loyalty (less `lost` on a rebuilding team) is over `team` times how much winning means to him (and `ring` from
     * `ringAge`). Each team's points: by where it is going, for a man who wants to `win` or to `stay`; a team of his own division `rival`; and up to `own` of his own.
     */
    list: { loyal: 0.6, lost: 0.4, team: 0.5, ring: 0.4, ringAge: 30, win: { rebuilding: 1.1, retooling: 0.7, bubble: 0.2, contending: 0 }, stay: { contending: 1, bubble: 0.6, retooling: 0.2, rebuilding: 0.1 }, rival: 0.75, own: 0.9 },
    /**
     * A computer team's answer (trade-ai.ts): yes when what it gets, `fade`d by rank (best whole, the rest less; a burden counts as it is) less `spot` points for each man beyond those it sends,
     * is `margin` above what it gives, and by plain values (a man it gets with its own spring) it loses no more than `sanity` (a team at its limit counts a man it values below 0 at that value when it gives him). Not for sale: its `keepBest` men (a rebuilding team: its `youngBest` best of `youngAge` or under, and its
     * `bestProspects` best prospects), any team's man of `starAge` or under rated `starOverall` or more, a man it got within `holdDays` (a young star is not on offer by itself, but asked for he counts `starPrice` times what he is worth to his team, and is not refused). A refusal for value within `counterGap` of what it gives
     * names a counter. `offerDays`: how long an offer to the GM waits. An offer for a man (`offerFor`) aims at `share` of what he is worth to the buyer: `shareLow` for a man whose fair price is
     * `shareFrom` of the limit or less, in a line up to 1 at `shareTo`; a piece worth under `dust` of that aim goes in only when it is what makes the seller say yes. A team does not pay for a man with a better one
     * (rated higher as shown), but a rebuilding team moves a veteran of `payOld` or older for a younger man, however he is rated.
     */
    ai: {
      margin: 0.05, fade: [1, 0.9, 0.75, 0.5], spot: 3, sanity: 0.2, keepBest: 3, youngAge: 24, youngBest: 5, bestProspects: 2, holdDays: 30, counterGap: 0.25, offerDays: 3,
      starAge: 23, starOverall: 88, starPrice: 1.5, shareLow: 0.5, shareFrom: 0.03, shareTo: 0.06, dust: 0.08, payOld: 28,
      /** A buyer short of cap room asks for a share rounded up to this. */ keepStep: 0.05,
    },
    /**
     * Computer teams' own trades and their offers to the GM (trade-day.ts): the mean attempts a day, `early` from day 0 rising in a line over the `lastDays` before the deadline to `late`, `deadline` on
     * deadline day, `draft` the day the draft opens, `summer` on each free-agency day and when the summer completes; the weights of a rental / hockey / cap trade; `rentalAge`: a man this old or older
     * on an ending contract is a rental; `blockLift`: a team on the GM's block is this much likelier as a partner; `maxOffers`: offers waiting at once. A team out of a playoff place sells only after `afterGames` games. A hockey attempt looks at the `pairs` closest pairs in plain value, tries up to `hockeyTries` of those the rules allow (closest first) and lets the lower side add one of its
     * `picks` least valuable picks; a cap attempt is for a team at `tight` (a share) of the limit or over, tries its `capMen` lowest-valued men, each to the `takers` teams with the most room.
     * `busy`: a team that has traded for men this league year (the season and the summer after it) is asked `busy` to the power of that many times as often: its weight in a draw, and the chance it is
     * not passed over where teams are asked one by one; 1 is no damping. The GM's team without staff is never damped. `like`: the most overall points a hockey attempt's two men may be apart. A team's core
     * (its starting goalie, six best forwards and four best defencemen) is on no block and in no cap attempt.
     */
    day: { early: 0.52, late: 5, lastDays: 10, deadline: 16, draft: 14, summer: 0.5, rental: 0.85, hockey: 1.2, cap: 0.8, rentalAge: 27, blockLift: 2, maxOffers: 3,
      afterGames: 50, pairs: 50, hockeyTries: 6, picks: 12, tight: 0.93, takers: 4, capMen: 2, busy: 0.75, like: 4 },
    /**
     * The other teams' calls to the GM (trade-calls.ts; none in a league run by its staff): the mean a day, `early` rising over the `lastDays` before the deadline to `late`, `deadline` on the day,
     * `draft` and `summer` after the season, `block` more for each man on his block (up to `blockMen`). `sell`: the share that offer him one of theirs. `fair`: the share that open with what his own staff
     * would take; the rest start low. `block` men are asked about `blockWeight` times as often, his best men `starWeight`. The same man is not asked about by the same team for `again` days, but a low
     * offer may be bettered after `better`. `tries`: how many ideas a caller has before he hangs up.
     */
    calls: { early: 0.16, late: 0.7, lastDays: 21, deadline: 2, draft: 0.5, summer: 0.15, block: 0.06, blockMen: 4, sell: 0.35, fair: 0.5, blockWeight: 6, starWeight: 0.3, again: 30, better: 2, tries: 5, kept: 60 },
    /**
     * What a man says when his own GM asks him to waive (trade-waive.ts): the chance of a yes by where the other team is going (`to`) and where his own is (`from`); `list`: it is on his modified list; `gave`: this GM gave him the clause himself; `would`: the most teams he names that he would go to instead;
     * `loyal` a point of loyalty; `ring`: `ringAge` or older and the team is a contender; `again`: he was asked before this season. `mood`: what being asked does to his mood when his contract is up.
     */
    waive: { to: { contending: 0.8, bubble: 0.45, retooling: 0.2, rebuilding: 0.08 }, from: { contending: -0.25, bubble: 0, retooling: 0.12, rebuilding: 0.2 }, list: -0.3, loyal: -0.12, ring: 0.12, ringAge: 31, again: 0.08, low: 0.03, high: 0.96, mood: -1, moodDays: 365, gave: -0.1, would: 2 },
  },
  /** The draft clock (draft-wait.ts), in real seconds. */
  draftClock: {
    /** Real seconds a computer team waits before its pick, by round: [low, high], drawn evenly. */
    wait: { first: [10, 28], early: [5, 14], late: [3, 8] },   // round 1; rounds 2 and 3; rounds 4 to 7
    /** Now and then a long one: the wait times `factor`, never over `max`. */
    long: { chance: 0.08, factor: 2.5, max: 70 },
    /** A team's time out: only in the first `rounds` rounds; adds `extra` seconds to the wait. */
    timeout: { chance: 0.03, rounds: 2, extra: 20 },
    /** Pace "Quick": every wait times this, never under `quickMin` seconds. */
    quick: 0.25, quickMin: 1,
  },
} as const;

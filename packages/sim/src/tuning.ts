/**
 * Every constant of the stats sim. A rating r enters through a factor 1 + slope * (r - 70) (`up`) or 1 - slope * (r - 70)
 * (`down`), so 70 is neutral and a rating moves its outcome smoothly and about linearly round there; slopes are per
 * rating point. Rates are per second of play per side at an even share of the play.
 *
 * The league-wide rates (attempts, misses, blocks, goal chances, box-score events, penalties, faceoffs, strength factors,
 * the pull, home ice, the score effect, nights, the shootout) are fitted to the NHL scorecard (Task 3:
 * packages/sim/scripts/scorecard.ts against data/nhl-reference-2025-26.json, `npm run sim:scorecard`).
 */
/**
 * The rating scale's map (Task 12, owner request 2026-12-06): every rating moved from the scale the model was tuned on
 * (old) to the shown one (new) by new = anchor - factor * (anchor - old), so 99 stays 99 and the order of players does
 * not change: 97 -> 97.6, 85 -> 89.2, 70 -> 78.7, 60 -> 71.7. These two numbers are the only knob: the sim, the ratings
 * build (packages/data) and the league read the scale from here. Moving the scale again is changing them (and
 * rebuilding packages/data/league.json). The league file stores ratings on the shown scale to one decimal (the map of a
 * whole tuned rating is exact to one decimal); the sim reads each back to the tuned scale it was fitted on (`tuned`), so
 * the games are exactly the tuned ones, and every constant below stays in tuned points.
 */
export const RATING_MAP = { anchor: 99, factor: 0.7 } as const;
/** A level on the tuned (old) scale as a level on the shown (new) scale. */
export function mapLevel(old: number): number { return RATING_MAP.anchor - RATING_MAP.factor * (RATING_MAP.anchor - old); }
/** A level on the shown scale as a level on the tuned scale (to 1e-6: a stored one-decimal rating gives its whole tuned rating exactly). */
export function tuned(shown: number): number { return Math.round((RATING_MAP.anchor - (RATING_MAP.anchor - shown) / RATING_MAP.factor) * 1e6) / 1e6; }
/** A difference or a size in points of the tuned scale as points of the shown scale. */
export function mapDiff(old: number): number { return RATING_MAP.factor * old; }

export const TUNING = {
  /** The neutral rating: a factor is 1 here. */
  neutral: 70,
  /**
   * Multiplies every per-rating-point slope (the `up`/`down` slopes and the per-point share, faceoff and goalie puck
   * handling terms): 1 is the tuned model, 0 makes every rating count for nothing. One constant to fit the spread of
   * club results. (Typed as a number so a calibration run may set it.)
   */
  ratingScale: 1 as number,
  /**
   * Habits (0..1) enter a pick weight as (base + habit), so a man with no habit still gets a share; `block` is the block
   * habit when a player has none. Tip's weight is scaled by net-front habit / tipNetFront (1 at that habit).
   */
  habitBase: { shoot: 0.5, pass: 0.4, block: 0.3, netFront: 0.3, hit: 0.3, carry: 0.5, forecheck: 0.4 },
  habitDefault: { block: 0.5 },
  tipNetFront: 0.5,
  /** Factors never fall below this. */
  minFactor: 0.2,
  period: { count: 3, seconds: 1200 },
  /** A stretch of play (one shift for both benches); divides a period exactly. */
  stretchSeconds: 40,
  /**
   * Ice-time shares, top line and top pair first (before stamina). Task 6 fix round 2: the forwards' base is flatter
   * and staminaShare steeper, so a club rides its lines by its men's stamina (the data build reads it from their real
   * minutes): a club whose top line plays the most in the NHL gets more of it here, a balanced club less.
   */
  shares: { forwards: [0.26, 0.255, 0.25, 0.235], defence: [0.36, 0.335, 0.305] },
  /**
   * A line's (a pair's) share is scaled by 1 + staminaShare.forwards (.defence) * (its mean stamina - 70), then all are
   * renormalised (fix round 2: the forwards' steeper; the pairs' as before, which already hold the NHL's spread).
   */
  staminaShare: { forwards: 0.012, defence: 0.006 },
  /** Form and morale (-1..1 each) add their mean times this many rating points to every skater rating. */
  formPoints: 4,

  /** Composites (weighted means of ratings) of a skater's part in attack and defence. */
  attack: { passing: 0.2, vision: 0.15, puckHandling: 0.2, speed: 0.15, acceleration: 0.1, iq: 0.2 },
  defence: { defensivePositioning: 0.4, stickChecking: 0.15, strength: 0.15, compete: 0.15, iq: 0.15 },
  /** A defenceman counts this much in his unit's attack composite (a forward 1); a forward this much in defence. */
  unitWeight: { defenceInAttack: 0.7, forwardInDefence: 0.7 },

  /**
   * Share of the play for home: 0.5 + perPoint * ((home attack - away defence) - (away attack - home defence)) + home
   * edge + nights + score effect + faceoff tilt + tactics, clamped.
   */
  possession: { perPoint: 0.006, homeEdge: 0.016, min: 0.25, max: 0.75, scorePerGoal: 0.075, scoreMaxGoals: 2 },
  /** A club's night: its share moves by a normal draw times this. A goalie's night: his goals-against chance times exp(normal * this). */
  night: { club: 0.025, goalie: 0.09 },

  /** Shot attempts per second per side at share 0.5 (scaled by 2 * share). */
  attemptsPerSecond: 0.0153,
  /** Shooter pick: position weight times (0.5 + shoot habit) times rating factors. */
  shooter: { forward: 1, defence: 0.7, speed: 0.006, iq: 0.006, acceleration: 0.002, talent: 0.006 },
  /** Kind of an attempt, by position (wrist, backhand, slap, one-timer, tip); tip by net-front habit / 0.5. */
  kinds: {
    forward: [0.58, 0.12, 0.06, 0.1, 0.14],
    defence: [0.45, 0.03, 0.37, 0.12, 0.03],
    tipHandEye: 0.01, slapPower: 0.005, oneTimerSlapAccuracy: 0.004,
  },
  /** Blocked: base by kind (wrist, backhand, slap, oneTimer, tip, rebound) times shooter and blocker factors. */
  block: {
    base: [0.245, 0.137, 0.363, 0.309, 0.055, 0.045],
    shooterPoise: 0.006, shooterIq: 0.003,
    /** Defending unit's mean of up(shotBlocking) * up(compete). */
    shotBlocking: 0.006, compete: 0.002,
    /** Blocker pick: position weight times (0.3 + block habit) times rating factors. */
    pickDefence: 2, pickForward: 1, pickShotBlocking: 0.012, pickCompete: 0.004,
  },
  /** Missed the net (of those not blocked): base by kind times down(accuracy for the kind) times down(poise). */
  miss: { base: [0.35, 0.39, 0.39, 0.36, 0.54, 0.32], accuracy: 0.009, poise: 0.004 },
  /** Goal chance of a shot on goal: base by kind, then factors. */
  goal: {
    base: [0.0883, 0.0778, 0.0725, 0.1404, 0.1576, 0.2424],
    /** A defenceman's shot: his chance times this (from the point). */
    defence: 0.45,
    accuracy: 0.007, power: 0.005, handEye: 0.009, poise: 0.003,
    /** A rebound reads wristAccuracy at this slope (half the shot's). */
    reboundAccuracy: 0.0035,
    /** (shooting unit's attack - 70) - (defending unit's defence - 70), per point. */
    unitEdge: 0.004,
    /** The passer: up(vision) * up(passing). */
    passerVision: 0.005, passerPassing: 0.003,
  },
  /** Assists: share of shots set up by a pass (one-timers, tips and rebounds always are); the second assist's chance. */
  assist: { setUp: 0.9, secondary: 0.85, forward: 1, defence: 0.35, passing: 0.012, vision: 0.01 },
  /** The goalie's factors on the goal chance (down), by what applies; rebounds and freezes. */
  goalie: {
    reflexes: 0.0045, positioning: 0.0045, poise: 0.002, glove: 0.004, blocker: 0.004, lateral: 0.006,
    /** His share of the play: puck handling moves his team's share by this per point. */
    puckHandlingShare: 0.0006,
    /** A save gives a rebound with this chance times down(reboundControl). */
    rebound: 0.08, reboundControl: 0.014,
    /** Without a rebound, he freezes the puck (a faceoff) with this chance. */
    freeze: 0.3,
    /**
     * Share of shots on goal that go to the glove side. With no positions on the ice a shot has no location, so the
     * goalie's catching hand (`catches`) cannot tell which side a shot goes to: half go to each.
     */
    gloveSide: 0.5,
    /** A skater standing in net (no goalie dressed) has every goalie rating at this. */
    standIn: 20,
  },
  /** Rebound shooter pick: forward 1, defence this, times (0.3 + net-front habit) times up(strength) and up(handEye). */
  netFront: { defence: 0.25, strength: 0.005, handEye: 0.005 },
  faceoff: {
    /** Chance a stretch opens with a faceoff (the first of a period and the one after a goal always do). */
    perStretch: 0.32,
    perPoint: 0.004, strengthWeight: 0.15, min: 0.2, max: 0.8,
    /** The winner of a stretch's opening faceoff gets this much more of the play in it. */
    tilt: 0.03,
  },
  /**
   * Box-score rates per second per side: hits and takeaways while defending (2 * (1 - share)), giveaways while attacking
   * (2 * share). Hits and takeaways: perSecond times the unit's mean pick weight (factor times (habit base + habit)) over
   * `reference`, times the tactics' factor, so a club of men at the reference weight playing the default tactics
   * (balanced forecheck, collapse) has the NHL's rate (packages/data solves the real men's hit and forecheck habits
   * against the reference). Fitted on the generated clubs (time-weighted mean weight 0.8215 and 1.0483, tactics mix
   * 1.0375 and 1.0485 against the default's 1 and 0.95). Giveaways: perSecond times the unit's mean factor.
   */
  hits: { perSecond: 0.005588, reference: 0.8523, bodyChecking: 0.012, aggression: 0.008, strength: 0.005 },
  giveaways: { perSecond: 0.00425, puckHandling: 0.01, agility: 0.005, balance: 0.005, fortitude: 0.004, poise: 0.004 },
  takeaways: { perSecond: 0.0013264, reference: 1.157, stickChecking: 0.012, compete: 0.006, acceleration: 0.005, iq: 0.003 },
  /** Tactics' stated nudges. */
  tactics: {
    forecheck: {
      passive: { share: -0.008, hits: 0.9, takeaways: 0.9, dangerAgainst: 0.97 },
      balanced: { share: 0, hits: 1, takeaways: 1, dangerAgainst: 1 },
      aggressive: { share: 0.01, hits: 1.12, takeaways: 1.12, dangerAgainst: 1.05 },
    },
    /** 'pointShots': defencemen's shooter weight times this. */
    pointShots: 1.3,
    /** 'collapse' blocks more, 'pressure' takes the puck away more. */
    collapse: { block: 1.08, takeaways: 0.95 },
    pressure: { block: 0.92, takeaways: 1.08 },
  },
  /** Badges' stated bonuses (multipliers unless noted). */
  badges: {
    tipPick: 1.3, tipGoal: 1.15,
    oneTimerPick: 1.3, oneTimerGoal: 1.12,
    quickReleaseGoal: 1.08, quickReleaseBlocked: 0.85,
    heavySlapGoal: 1.12, heavySlapPick: 1.2,
    netFrontFinisherGoal: 1.12,
    netFrontPresencePick: 1.2,
    playmakerAssist: 1.2, playmakerDanger: 1.06,
    shotBlocker: 1.3, stickChecker: 1.25, bigHitter: 1.25, boardBattler: 1.1,
    /** Added to the faceoff win chance. */
    faceoffSpecialist: 0.03,
    burnerShooter: 1.08, elusiveGiveaways: 0.9, stickhandlerGiveaways: 0.88, tirelessShare: 1.03,
    /** Rating points added to his attack (Breakout Passer) or defence (Shutdown) composite. */
    breakoutPasser: 2, shutdown: 2,
    reboundControl: 0.8, gloveHand: 0.9,
  },
  /**
   * Penalties (penalties.ts). The call clock: a side's rate per second is perSecond times the sum of its on-ice men's
   * penalty factors (down(discipline) * up(aggression)) over five, times up(70 + the other side's attack edge, oppAttack)
   * (a side hemmed in takes more), times its forecheck's tempo, times the period's factor (the table's call moments in that
   * period over the mean of the three regulation periods, `overtime` in regular-season overtime, the third period's in
   * playoff overtime). When it fires, a whole `call` moment of the NHL's table is drawn for that side (penalty-data.ts):
   * each call of it goes to a man by his group's real split (CALL_SPLIT), then by his penalty factor.
   * The rough clock (scrums): `rough.perSecond` times the period's factor for scrums times the mean of the ten men's roughF
   * (up(aggression, rough.aggression) * down(discipline, rough.discipline)); it draws a `scrum` moment (both sides called,
   * no fight; fights are Task 3's), each side's men picked by roughF. `group.D`: a defenceman's weight in the choice of the
   * group of a call (forward, defenceman, goalie), times his split's share: 1 leaves the NHL's split as it is.
   */
  penalties: {
    perSecond: 0.00082,
    discipline: 0.014, aggression: 0.004,
    oppAttack: 0.01,
    tempo: { passive: 0.94, balanced: 1, aggressive: 1.06 },
    rough: { perSecond: 0.00011, aggression: 0.01, discipline: 0.008 },
    /** The factor on both clocks in regular-season overtime (3-on-3, five minutes). */
    overtime: 0.65,
    group: { D: 1 },
    /** A minor is this many seconds; at most `maxServing` men a side serve at once (a third waits). */
    minorSeconds: 120,
    /** A major is this many seconds, a misconduct this many more (served beside a minor, after it). */
    majorSeconds: 300,
    misconductSeconds: 600,
    maxServing: 2,
  },
  /**
   * Strength (play.ts). By the manpower difference d = own skaters - other's (penalties only, not a pulled goalie),
   * index d + 2 for d = -2..2: a factor on a side's shot attempts and on the goal chance of its shots. `open`: both
   * factors for both sides when the side with fewer men has 4 or 3 (4-on-4, 3-on-3: more open ice).
   */
  strength: {
    attempts: [0.2, 0.395, 1, 1.7, 2.3],
    danger: [0.9, 0.9, 1, 1.32, 1.75],
    open: { 4: { attempts: 1.06, danger: 1.12 }, 3: { attempts: 1.4, danger: 1.5 } } as Record<number, { attempts: number; danger: number }>,
    /** On a power play: its attempts times down(the kill's mean clear composite, clears) (clears cut its time in the zone). */
    clears: 0.024,
    /** Short-handed: its attempts times up(its mean rush composite, rush) (the kill's rare rushes). */
    rush: 0.006,
    /**
     * The power play's point man: a defenceman's weight to set up a shot (pass) and to take it (shoot) times these, his
     * shot's goal chance times `goal` (a screened point shot, not a long shot) and, for a slapshot or one-timer, times
     * up(slapAccuracy, slap) * up(slapPower, slap); a shot he sets up times up(his passing, passing).
     */
    ppPoint: { pass: 1.6, shoot: 2, goal: 1.5, slap: 0.012, passing: 0.014 },
  },
  /** A skater's clearing (kill) and rushing (short-handed attack: speed, and iq read as anticipation) composites. */
  clear: { stickChecking: 0.3, iq: 0.25, puckHandling: 0.15, passing: 0.15, strength: 0.15 },
  rush: { speed: 0.45, acceleration: 0.2, iq: 0.35 },
  /**
   * The pulled goalie (game.ts): in the last regulation period the trailing side pulls its goalie with oneGoal seconds
   * left down one, twoGoals seconds left down two (not when further behind), each moved by a per-game normal draw times
   * jitter; he goes back in when the score is level or the deficit grows past maxDeficit. The extra attacker's side
   * has its attempts and danger times these.
   */
  pull: { oneGoal: 170, twoGoals: 240, maxDeficit: 2, jitter: 15, attempts: 1.45, danger: 1.1 },
  /** Shooting at an empty net: attempts times `attempts` (every clear is a shot), blocked and missed chances times these; on goal is in. */
  emptyNet: { attempts: 0.8, block: 0.6, miss: 1.4 },
  /**
   * Role values (roles.ts), what the coaches rank men by: weighted means of ratings. `even`: the order of the forward
   * lines and defence pairs; `powerPlay`: the power-play units. Fitted on the NHL's 2025-26 deployment (each club's men
   * ordered by the value into lines and units against their real even-strength and power-play ice time).
   */
  roles: {
    even: {
      forward: { puckHandling: 2, iq: 3, vision: 1, passing: 0.5, wristAccuracy: 1, defensivePositioning: 1, stamina: 3.5 },
      defence: { iq: 2, defensivePositioning: 2, passing: 1, vision: 1, stickChecking: 1, agility: 1, slapPower: 1, stamina: 5.5 },
    },
    powerPlay: {
      forward: { puckHandling: 1, vision: 1, passing: 0.5, wristAccuracy: 0.5, iq: 0.5, wristPower: 0.3 },
      defence: { vision: 1, passing: 0.5, slapAccuracy: 0.3, slapPower: 0.3, iq: 0.3 },
    },
  },
  /**
   * Special-teams units (units.ts): the coach's composites (rating weights) and the units' ice-time shares. Power play:
   * by the men's power-play value (roles); the kill by penaltyKill (positioning above all, then blocking, the stick,
   * strength, compete and the draw: fitted on the NHL's 2025-26 short-handed ice time, fix round 1); overtime trios by
   * overtime (overall skill and speed).
   */
  units: {
    penaltyKill: { defensivePositioning: 5, shotBlocking: 1, stickChecking: 0.5, strength: 0.5, compete: 0.5, faceoffs: 0.5 },
    overtime: { speed: 0.2, acceleration: 0.1, puckHandling: 0.15, passing: 0.15, iq: 0.15, wristAccuracy: 0.1, defensivePositioning: 0.1, stamina: 0.05 },
    shares: { powerPlay: [0.76, 0.24], penaltyKill: [0.55, 0.45], overtime: [0.4, 0.33, 0.27] },
  },
  /** Overtime: the regular season plays `regularSeconds` of 3-on-3, then a shootout; the playoffs play 5-on-5 periods until a goal. */
  overtime: { regularSeconds: 300, regularSkaters: 3 },
  /**
   * The shootout (overtime.ts): three rounds, then sudden death; shooters by the shootout composite, best first, nobody
   * twice before everyone eligible has shot. A shot scores with base * up(composite, slope) times the goalie's wrist-shot
   * factor and his mean glove and blocker factor and his night, clamped to [min, max]. The home club shoots second.
   */
  shootout: {
    rounds: 3, base: 0.31, slope: 0.006, min: 0.03, max: 0.9,
    rating: { wristAccuracy: 0.35, puckHandling: 0.3, handEye: 0.2, poise: 0.15 },
  },
  /** Three stars: points for each line item. */
  stars: { goal: 3, assist: 2, shot: 0.15, gwg: 1, plusMinus: 0.4, hit: 0.05, block: 0.1, save: 0.1, goalAgainst: -1, win: 1, shutout: 3 },
} as const;

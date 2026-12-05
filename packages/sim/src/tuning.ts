/**
 * Every constant of the stats sim. A rating r enters through a factor 1 + slope * (r - 70) (`up`) or 1 - slope * (r - 70)
 * (`down`), so 70 is neutral and a rating moves its outcome smoothly and about linearly round there; slopes are per
 * rating point. Rates are per second of play per side at an even share of the play.
 */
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
  /** Ice-time shares, top line and top pair first (before stamina). */
  shares: { forwards: [0.34, 0.29, 0.21, 0.16], defence: [0.39, 0.33, 0.28] },
  /** A line's share is scaled by 1 + stamina * (its mean stamina - 70), then all are renormalised. */
  staminaShare: 0.006,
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
  possession: { perPoint: 0.006, homeEdge: 0.028, min: 0.25, max: 0.75, scorePerGoal: 0.012, scoreMaxGoals: 2 },
  /** A club's night: its share moves by a normal draw times this. A goalie's night: his goals-against chance times exp(normal * this). */
  night: { club: 0.035, goalie: 0.12 },

  /** Shot attempts per second per side at share 0.5 (scaled by 2 * share). */
  attemptsPerSecond: 0.015,
  /** Shooter pick: position weight times (0.5 + shoot habit) times rating factors. */
  shooter: { forward: 1, defence: 0.8, speed: 0.006, iq: 0.006, acceleration: 0.002, talent: 0.006 },
  /** Kind of an attempt, by position (wrist, backhand, slap, one-timer, tip); tip by net-front habit / 0.5. */
  kinds: {
    forward: [0.58, 0.12, 0.06, 0.1, 0.14],
    defence: [0.45, 0.03, 0.37, 0.12, 0.03],
    tipHandEye: 0.01, slapPower: 0.005, oneTimerSlapAccuracy: 0.004,
  },
  /** Blocked: base by kind (wrist, backhand, slap, oneTimer, tip, rebound) times shooter and blocker factors. */
  block: {
    base: [0.27, 0.15, 0.4, 0.34, 0.06, 0.05],
    shooterPoise: 0.006, shooterIq: 0.003,
    /** Defending unit's mean of up(shotBlocking) * up(compete). */
    shotBlocking: 0.006, compete: 0.002,
    /** Blocker pick: position weight times (0.3 + block habit) times rating factors. */
    pickDefence: 2, pickForward: 1, pickShotBlocking: 0.012, pickCompete: 0.004,
  },
  /** Missed the net (of those not blocked): base by kind times down(accuracy for the kind) times down(poise). */
  miss: { base: [0.27, 0.3, 0.3, 0.28, 0.42, 0.25], accuracy: 0.009, poise: 0.004 },
  /** Goal chance of a shot on goal: base by kind, then factors. */
  goal: {
    base: [0.087, 0.077, 0.072, 0.14, 0.155, 0.24],
    /** A defenceman's shot: his chance times this (from the point). */
    defence: 0.55,
    accuracy: 0.007, power: 0.005, handEye: 0.009, poise: 0.003,
    /** A rebound reads wristAccuracy at this slope (half the shot's). */
    reboundAccuracy: 0.0035,
    /** (shooting unit's attack - 70) - (defending unit's defence - 70), per point. */
    unitEdge: 0.004,
    /** The passer: up(vision) * up(passing). */
    passerVision: 0.005, passerPassing: 0.003,
  },
  /** Assists: share of shots set up by a pass (one-timers, tips and rebounds always are); the second assist's chance. */
  assist: { setUp: 0.9, secondary: 0.85, forward: 1, defence: 0.8, passing: 0.012, vision: 0.01 },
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
    perStretch: 0.42,
    perPoint: 0.004, strengthWeight: 0.15, min: 0.2, max: 0.8,
    /** The winner of a stretch's opening faceoff gets this much more of the play in it. */
    tilt: 0.03,
  },
  /** Box-score rates per second per side: hits and takeaways while defending (2 * (1 - share)), giveaways while attacking (2 * share). */
  hits: { perSecond: 0.0058, bodyChecking: 0.012, aggression: 0.008, strength: 0.005 },
  giveaways: { perSecond: 0.0024, puckHandling: 0.01, agility: 0.005, balance: 0.005, fortitude: 0.004, poise: 0.004 },
  takeaways: { perSecond: 0.0019, stickChecking: 0.012, compete: 0.006, acceleration: 0.005, iq: 0.003 },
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
  /** Task 1's stand-in for overtime: the home side scores the deciding goal with this chance. */
  tieBreakHome: 0.52,
  /** The drawn deciding goal's clock is uniform over this many seconds of period 4. */
  tieBreakSeconds: 300,
  /** Three stars: points for each line item. */
  stars: { goal: 3, assist: 2, shot: 0.15, gwg: 1, plusMinus: 0.4, hit: 0.05, block: 0.1, save: 0.1, goalAgainst: -1, win: 1, shutout: 3 },
} as const;

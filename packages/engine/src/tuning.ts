import type { GoalieAttrs, SkaterAttrs } from './attributes';
import type { PenaltyCall, PenaltySource, SavePose } from './types';

type SkaterWeights = Partial<Record<keyof SkaterAttrs, number>>;
/** Read-only all the way down (tuples stay tuples). */
type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/** Freezes `o` and everything in it. */
function deepFreeze<T>(o: T): DeepReadonly<T> {
  if (typeof o === 'object' && o !== null) {
    for (const v of Object.values(o)) deepFreeze(v);
    Object.freeze(o);
  }
  return o as DeepReadonly<T>;
}

/**
 * Every tunable number of the hockey logic (player brain, passes and shots, goalies, contests, fatigue), in one place
 * so calibration (scripts/calibrate.ts) can work through them group by group. Modules read these values; geometry
 * (rink lines, spots, line-ups) and the parity curve (winProb) are not tunables and live with their modules.
 *
 * Internal and frozen: it is not part of the public surface (index.ts), and nothing can change it at run time (some
 * values are baked into module constants at import, so a change would only half take effect).
 */
/**
 * Task 13b (real-world scale): an average skater's top speed now over before (9.94 / 8.74 m/s at every rating 70). The
 * constants that assumed the old speeds are scaled by it where they are speeds (m/s), accelerations or times-for-a-
 * distance (listed where each is set).
 */
export const SPEED_SCALE = 9.94 / 8.74;

export const TUNING = deepFreeze({
  /** The carrier's decision (brain.ts). */
  brain: {
    /**
     * Decision points (brain.ts, Task 8 fix round 2; Task 8b). After a pick he holds his plan holdZone s in the zone he
     * attacks (hold s elsewhere), times 1 - holdPressure * pressure; a carry's target is reached within `arrive` m; an
     * option seen as worth `margin` more than his plan makes him choose again (marginHeld once the hold has run out:
     * while his plan is still the best he sees he keeps at it); the slot is rx slotRx or more within
     * slotLy m of the middle. Pressure (Task 8b): a checker is on him once within pressIn m and until beyond pressOut m
     * (hysteresis); his arrival is a decision point once, and no other arrival is one for pressCooldown s after it; a
     * change of his situation is not a decision point within readGap s of his last decision. Outside the zone he attacks,
     * arriveLead s (plus one look) before he would reach a carry's target, he carries on up the same lane unless he sees
     * better. Inside a hold he weighs his plan against the rest once per betterEvery s.
     */
    decide: { holdZone: 1.5, hold: 1.0, holdPressure: 0.3, arrive: 1.5, margin: 0.08, marginHeld: 0.035, slotRx: 17, slotLy: 6, pressIn: 3, pressOut: 4.5, pressCooldown: 3, readGap: 0.8, arriveLead: 0.3, betterEvery: 0.4 },
    /** Shot quality falls as exp(-distance / shotDistanceScale); nothing beyond maxShotDistance (m). */
    shotDistanceScale: 9,
    maxShotDistance: 25,
    /** The shoot option's own skill factor (shooting accuracy .6, power .4): base + perPoint * rating. */
    shootSkill: { base: 0.6, perPoint: 0.008 },
    /** Calm (scales the shot's chance): 1 - pressure * (base - perPoise * poise). */
    calm: { base: 0.555, perPoise: 0.0015 },
    /** Speed cap while carrying: base + perPoint * puckHandling; in the zone he attacks (no breakaway) times inZone. */
    /** Task 14: a share of his effort: TUNING.effort.sprint (hard skating), or allOut on a breakaway or an odd-man rush. */
    carrySpeed: { base: 0.86, perPoint: 0.001, inZone: 0.75 },
    /** A shot's chance is scaled by openNetWeight[0] with the goalie square, up to the sum of both with him shaded openNetShade m off. */
    openNetWeight: [0.85, 0.5] as [number, number],
    openNetShade: 0.6,
    /**
     * A shot's chance is scaled by calm (1 at no pressure) to this power. Task 8b, set from play (seeds 1-16, task-8b-report.md):
     * a shooter with a man 1.8 to 3 m off scores as often as a free one in this engine (his shot is only a little wilder);
     * what makes a shot poor is a checker in stick reach (TUNING.shot.rushed). It was 3.6, which valued those shots 3 to 4
     * times too low.
     */
    shootPressure: 0.6,
    /**
     * Largest share any one kind of option (all passing lanes together count as one kind, all carry lanes another) may
     * have of the carrier's draw in an ordinary state when another kind is on his list (options.ts chooseOption).
     */
    maxShare: 0.97,
    /** Passes shorter or longer than this (m) are not considered. */
    passRange: [2.5, 35] as [number, number],
    /** How far ahead (m) a carrier aims each carry decision outside the offensive zone. */
    carryAhead: 8,
    /**
     * Outside the offensive zone with a teammate wholly in it, he carries (or backs away shielding it) no closer than this
     * (m) to the blue line. Task 8b: 2 (was 1: the puck, 0.9 m ahead of him on his blade, slid over the line as he stopped).
     * Task 13b: times SPEED_SCALE, as his stopping distance.
     */
    holdUpGap: 2 * SPEED_SCALE,
    /** A teammate counts as in the zone if he will be wholly in it this many seconds from now at his speed. */
    offsideLookahead: 0.5,
    /**
     * The longer he has had the puck the more he wants to move it on: each second (TUNING.value.hold, at most holdCap)
     * adds hold * holdBoost.shoot to a shot's value and hold * holdBoost.pass to a pass's (options.ts). Task 8b: time with
     * the puck no longer pushes him to shoot (shoot 0, was 0.3: with patience he waits for a look), and moves him to pass
     * more (pass 6, was 2); in his first second with it (not settled) a pass is held back by `unsettled` instead.
     * Task 13b (Task 8b review, Minor 6): declared, like patience: pass 6 and unsettled 1.33 are a calibration set by hand
     * in Task 8b to hold the 600-900 passes bar, not a measurement (0.036 after 3 s with the puck, up to 0.18 at holdCap,
     * against a pick temperature of about 0.018: time with the puck favours passing). Task 14 tunes it.
     */
    holdBoost: { shoot: 0, pass: 6, unsettled: 1.33 },
    /**
     * Shielding (brain.ts): he keeps moving at `speed` of top speed, heading `ahead` m away along the direction that turns
     * his back to the nearest opponent and stays `offBoards` m off the boards; with nobody within `alone` m he carries on
     * with it instead of standing. (Contact and flow, Task 9: it replaces protectStep 2 and protectSpeedCap 0.4, a near stop
     * stepping 2 m off the nearest man.)
     */
    shield: { speed: 0.75, ahead: 4, offBoards: 1.5, alone: 3,
      /**
       * Task 9 fix round 1 (controller rulings 1 and 2). `closeSeconds`: protect is offered only when an opponent is within
       * `alone` m or closing so as to be inside it within this many seconds (options.ts shieldReachable). `bodyGap`: the man
       * pressing a shielding carrier plays the body: his target is this far (m, centre to centre, inside body contact) from
       * the carrier, on the side he is on (job-targets.ts bodySpot), so the contact model (push, grip drain) decides the puck.
       */
      closeSeconds: 1, bodyGap: 0.6 },
    /** Holding the puck behind the net (carry lane `hold`) he skates at this fraction of top speed (protectSpeedCap's value before Task 9). */
    holdSpeedCap: 0.4,
  },

  /** The night (game.ts): drawn once per game. */
  night: {
    /**
     * Each team's jump: a normal shift with this standard deviation (rating points) of its contest ratings
     * only (not faceoffs, skating, passing, shooting or decisions), a small part of a 10-point talent gap.
     */
    teamJumpSd: 3,
    /** Each goalie's night (a hot or cold game): a normal shift of his save log-odds with this standard deviation. */
    goalieSd: 0.38, // Task 14b: 0.35 -> 0.38 (1,000 games: the 66 won 0.104 against its 0.10 floor, se 0.006); Task 14 (parity): 0.2 -> 0.35; the 76 beat the 66 in 0.83 of 300 games (band 0.70 to 0.80)
  },

  /**
   * Skating (skating.ts): top speed (m/s) and acceleration (m/s^2), base plus per point of speed / acceleration.
   * Slowing down (m/s^2): glideDecel coasting, easeDecel light braking (and the deceleration he plans an arrival or a
   * turn with), brake a hard stop (base plus per point of agility). carve is the largest sideways acceleration his
   * edges hold in a turn (m/s^2, per point of agility); carveLoss the share of speed along his blades lost per radian
   * turned (as dexp(-carveLoss * turn)). backward is his backward top speed as a share of forward (per point of agility).
   */
  skating: {
    /**
     * Task 13b (real-world scale, the owner's request): top speed 8.90 m/s (19.9 mph) at speed 40, 9.60 (21.5 mph) at
     * 60, 9.94 (22.2 mph) at 70 (the mean of generated skaters), 10.29 (23.0 mph) at 80, 10.95 (24.5 mph) at 99. It was
     * 7.62 + 0.016 per point (8.26 to 9.20 m/s, 18.5 to 20.6 mph). SPEED_SCALE (below: 9.94 / 8.74 at 70) scales what
     * goes with it so the feel holds: accel, easeDecel and brake times SPEED_SCALE (the same time to top speed and to
     * stop; stopping distances times SPEED_SCALE), carve times SPEED_SCALE^2 (the same turn radius at top speed).
     * glideDecel (the ice's drag on a glide) is physical and unchanged.
     */
    topSpeed: { base: 7.51, perPoint: 0.03475 },
    accel: { base: 7.8 * SPEED_SCALE, perPoint: 0.02 * SPEED_SCALE },
    /**
     * Task 14 (real effort; the addendum's headline 3): the share of his acceleration gone at his top speed. His push is
     * accel * (1 - accelFade * speed / top speed): an all-70 skater is at half his top speed in 0.7 s, at 90% after about
     * 2.3 s and 15 m of straight ice, at 99% after 4.5 s. Before, acceleration was constant (top speed in 0.95 s), which
     * is why skaters spent a quarter of their time at 90% of top speed or more (6,850 bursts over 20 mph a game against
     * an NHL game's few dozen).
     */
    accelFade: 0.98,
    glideDecel: 0.6,
    easeDecel: 2.5 * SPEED_SCALE,
    brake: { base: 6 * SPEED_SCALE, perPoint: 0.03 * SPEED_SCALE },
    carve: { base: 4.5 * SPEED_SCALE * SPEED_SCALE, perPoint: 0.05 * SPEED_SCALE * SPEED_SCALE },
    carveLoss: 0.1,
    backward: { base: 0.6, perPoint: 0.0012 },
  },

  /**
   * The body between contacts (contact and flow, Task 4: skating.ts stepBody). Balance (BodyState.bal) runs from 1 (set
   * and square) down to balFloor; at 0 or below he goes down, and he is up again when it is back to upAt.
   */
  body: {
    /** Above `steady` he has all his control; at 0 he has `minControl` of it (acceleration, braking, carve). He is up again at `upAt`. */
    steady: 0.6, upAt: 0.35, minControl: 0.25, balFloor: -1,
    /** Balance regained per second on his feet: base + perPoint * mean(balance, agility); times 1 - speedCost * (speed / top speed), 1 - turnCost * (turn load 0..1), 1 - joltCost while his jolt is over joltLive m/s. */
    recover: { base: 0.36, perPoint: 0.008, speedCost: 0.5, turnCost: 0.4, joltCost: 0.7, joltLive: 0.5 },
    /** Balance regained per second while down: (base + perPoint * mean(balance, agility)) * (energyFloor + (1 - energyFloor) * energy) * (windFloor + (1 - windFloor) * wind). */
    // Task 13 (re-tune): up.base 0.45 -> 0.5: the longest time down in 200 calibration games read 2.57 s (bar 2.5); 2.33 now.
    // Then energyFloor and windFloor 0.7 -> 0.85: a tired man still got up too slowly (longest down 2.67 s on 1,000 games; 2.03 now).
    up: { base: 0.5, perPoint: 0.004, energyFloor: 0.85, windFloor: 0.85 },
    /** His jolt fades with this time constant (s); spin decays at spinGrip per second and is capped at spinMax (rad/s). */
    joltFade: 0.3, spinGrip: 6, spinMax: 8,
    /** Wind regained per second: base + perPoint * mean(stamina, fortitude); on the bench benchRate. Low wind: effort and acceleration times floor + (1 - floor) * wind. */
    wind: { base: 0.015, perPoint: 0.000225, benchRate: 0.5, floor: 0.6 },
    /**
     * Task 13 (behaviour change: most falls were men off the puck running into each other at about 9 m/s closing). A man
     * not going for the other (game.ts: not the carrier, not finishing a check, not steered by a contest; the other not
     * the man he marks, nor, for an opponent, the carrier) whose body would meet another's within `horizon` s at their
     * present velocities, closing faster than `minClosing` m/s, skates for a waypoint beside where that man will be,
     * `round` m clear, on the side away from his line (bodies.ts routeAroundMoving), as he skates round a man down.
     */
    avoid: { horizon: 1, minClosing: 3, round: 0.3 },
  },

  /**
   * Contact at onset (contact and flow, Task 5: contact.ts). Two bodies newly touching exchange a real impulse; where it
   * lands, how set each man is and one draw (against winProb, clamped) scale what each takes: knock, turn, balance, wind
   * and grip.
   */
  contact: {
    /**
     * Fix round 2 (controller ruling: physics-centred split): physics gives each man his own balance, turn, wind and grip;
     * the one draw shifts each quantity's physical share s0: logit(s) = logit(s0) + split * (z(u) - z(p)), z the normal
     * quantile (contact.ts shareOf).
     */
    split: 2,
    /** Awareness: a man not finishing a check is braced brace * (awareAt0 + (1 - awareAt0) * front); a hit from behind finds him least set. */
    awareAt0: 0.3,
    /** A pair newly touching with at least this closing speed (m/s) gets an impulse; restitution of the bodies. */
    minClosing: 0.5, restitution: 0.15,
    /** The man bringing this share of the closing speed drove into the other. */
    driverShare: 0.65,
    /** The edge (rating points): attrScale * (rating difference) + momentum difference / momentumScale + bracePoints * (brace difference) + balPoints * (balance difference) + the teams' jump difference. */
    attrScale: 0.5, momentumScale: 50 * SPEED_SCALE, bracePoints: 8, balPoints: 8,
    checker: { bodyChecking: 0.5, strength: 0.3, balance: 0.2 } as SkaterWeights,   // a man finishing a check
    stander: { balance: 0.45, strength: 0.35, poise: 0.2 } as SkaterWeights,       // anyone else
    /** Brace: front * sawIt + clamp(bal) * set + (1 - turn load) * edges, and 1 for a man finishing a check. */
    brace: { sawIt: 0.4, set: 0.4, edges: 0.2 },
    /** His edges hold up to this share of the impulse on him, times his brace, times strength / 100. */
    hold: 0.5,
    /** Velocity change at most this (m/s). */
    knockMax: 10 * SPEED_SCALE,
    /** Spin: impulse * lever * (side weight) * (front weight + 0.5) / (mass * gyration^2); glancing adds glance * sliding speed / radius. */
    lever: 0.25, gyration: 0.3, glance: 0.15,
    /** Balance lost: (velocity change / vRef)^1.5 (fix round 2: a hard knock costs more than its share of speed, a light one less) * (front * zone.front + side * zone.side + back * zone.back) * (1 - braceCut * brace) * attr, attr from balAt0 (balance 0) to balAt100. */
    vRef: 6.3, zone: { front: 0.7, side: 1.15, back: 1.6 }, braceCut: 0.5, balAt0: 1.3, balAt100: 0.7,
    /** Wind lost: max(0, impulse * (front + back) - windFrom) / windScale * (1 - (strength + fortitude) / 400). */
    windFrom: 250, windScale: 900,
    /**
     * Grip lost by a carrier: (velocity change / gripRef) * hands * his shield (below), hands from gripAt0 (puckHandling 0)
     * to gripAt100. Task 6 fix round 2: the boolean stick-side multiplier and the spin term (1 + |spin| / spinRef) are gone:
     * both encoded "a knock on the shoulder, toward the blade", which the shield's continuous blade geometry now carries
     * (they double counted it, and the stick-side flag flipped on the sign of a rounding residue head on). gripRef and
     * splitGrip are fitted to contact.test.ts's puck tests (6 m/s square on 0.15 to 0.75 for either shot, the loss-v-speed
     * curve, the hands gradient, far below and above), not to game totals.
     */
    gripRef: 2.9, gripAt0: 1.3, gripAt100: 0.7,
    /**
     * Brushes (fix rounds 1 and 2): a man's brace absorbs up to brush * brace (kg m/s) of impulse at no cost to his
     * balance, turn or grip (they take 1 - absorbed / impulse of their size), and his wind goes only beyond it. Two teammates
     * give way: they absorb at least the impulse they would bring at mateClosing (m/s).
     */
    brush: 250, mateClosing: 6,
    /** A contact emits a `contact` event when a man went down, the puck came loose, or either man lost this much balance, turned this fast (rad/s) or lost this much wind. */
    record: { bal: 0.3, turn: 4, wind: 0.1 },
    /** A pair is no longer touching beyond their radii plus releaseGap (m); parted, the contact is kept keepSeconds so that meeting again is the same contact (same draw). */
    releaseGap: 0.25, keepSeconds: 0.5,
    /** A puck knocked off him leaves with looseCarry of his velocity after the contact, plus loosePush of his velocity change, plus his spin gained times looseLever (m) across his facing. */
    looseCarry: 0.6, loosePush: 0.5, looseLever: 0.8,
    /** A puck stripped in contact and picked up first by the stripper within stripSeconds is watched as his takeaway. */
    stripSeconds: 1,
    /**
     * Task 6 (controller rulings on Task 5's re-review and Task 6 fix round 2): the carrier's grip lost is his physical
     * grip loss times exp(splitGrip * (z(u) - z(p))) seen from his side (1 at u = p, under 1 when the draw favours him,
     * over 1 when it goes against him), with no clip: the chance of losing the puck rises smoothly with the knock.
     * splitGrip is grip's own, smaller spread than `split`.
     */
    splitGrip: 0.5,
    /**
     * Task 6 fix round 2: between contacts a carrier regathers the puck: his grip comes back toward 1 at 1 / T a second,
     * T from regather.at0 s (puckHandling 0) to at100 s (puckHandling 100) (contact.ts regather).
     */
    regather: { at0: 1.5, at100: 0.6 },
    /**
     * Task 6 fix round 1: his body shields the puck (contact.ts shieldOf). Grip lost is times shield.min + (1 - min) *
     * clamp01((c - edge) / (1 - edge)), c the cosine between the knock's direction and his blade's, edge from edgeAt0
     * (puck protection 0) to edgeAt100: the better he protects it, the wider the arc his body covers. gripBrushed: whether
     * his brace's brush (above) also spares his grip; false: only teammates giving way (mateClosing) spare it, and the
     * shield is what protects the puck (a bump on the stick can knock the puck when the body absorbs it). Fix round 2:
     * edgeAt0 0.3 -> 0, edgeAt100 0.6 -> 0.5, so that with the stick-side and spin terms gone a 9 m/s knock on his blade
     * side still strips more often than the 6 m/s square-on bump (the brief's test).
     */
    shield: { min: 0.05, edgeAt0: 0, edgeAt100: 0.5 },
    gripBrushed: false,
    /**
     * Task 7 (sustained contact, contact.ts sustain). Push (N): (base + perPoint * strength) * (0.5 + 0.5 * compete / 100)
     * * clamp(bal, 0, 1) * lean, lean 0..1 how far the direction he wants to go points at the other man; `ref` is a full push.
     */
    push: { base: 300, perPoint: 6, ref: 600 },
    /**
     * Out-pushed, he loses balDrain of balance per second at a net push of `ref`. Across the line they slide with this
     * friction (share of the sliding speed lost per second at a contact force of `ref`).
     */
    balDrain: 0.25, friction: 0.25,
    /**
     * Fix round 1 (controller ruling: continuous). A man's balance recovery (skating.ts stepBody) is cut in proportion to
     * the net push against him: times max(0, 1 - (net / ref) / recoverCut), full at no push, none at a net push of
     * recoverCut * ref. Set once so contact.test.ts's "the stronger man drives the other back" passes at a neutral draw (fix round 2: 0.921; 0.38 reads 0.992).
     */
    recoverCut: 0.36,
    /**
     * Fix round 1 (controller ruling): the contact's one onset draw also shifts the push split for the life of the
     * contact, as at onset: logit(s) = logit(s0) + pushSplit * (z(p) - z(u)), s0 = a's push over both men's (u under p
     * favours a). Set so a 75 v 65 strength pair is won by the stronger man in a clear majority, not always (contact.test.ts).
     */
    pushSplit: 0.1,
    /**
     * A carrier under a push of `ref` loses gripDrain of grip per second, times his shield against the man pushing (the
     * stick side carried by the blade geometry, shieldOf, as at onset since Task 6 fix round 2), his hands factor
     * (gripAt0..gripAt100) and his scale from the contact's one draw (gripScale). He regains it only when free, by
     * `regather` (Task 6 fix round 2; the brief's gripRecover is that same mechanism, not a second one).
     */
    gripDrain: 0.5,
  },

  /**
   * Commitment (commit.ts). A held spot is re-issued without a trigger only after holdSeconds and once the wanted spot
   * is more than moveEnough (m) from it (moveEnoughNet for the attackers' net-front man, Task 13b: he works to stay
   * in the goalie's sight line, on the line from the puck to the net); a team's committed phase follows the raw one after it has differed for
   * phaseDelay (s); a loose-puck chaser hands over only to a teammate closer to the puck by more than chaserMargin (m).
   */
  commit: { holdSeconds: 0.4, moveEnough: 1.5, phaseDelay: 0.5, chaserMargin: 1, moveEnoughNet: 0.4 },
  /**
   * Effort (commit.ts): the share of top speed each effort wants. A positional job sprints to a spot more than
   * sprintFrom (m) away and glides within glideWithin, else skates. Below sprintMinEnergy only the puck jobs sprint.
   */
  /**
   * Task 14 (real effort; NHL EDGE: a team's skaters pass 20 mph about 20 times a game and 22 mph about once, so a
   * game is played well under top speed): glide 0.5, skate 0.68 (cruising), sprint 0.8 (skating hard: 17.8 mph for
   * the mean skater), allOut 1 where a stride decides it: inside a race for a loose puck or a hit (the contests set
   * it), getting back onside (commit.ts ALL_OUT) and a carrier on a breakaway or an odd-man rush (brain.ts). They were
   * 0.55 / 0.8 / 1, with every cover and puck job at 1: skaters spent a quarter of their time at 90% of top speed or more.
   */
  effort: { glide: 0.5, skate: 0.68, sprint: 0.8, allOut: 1, sprintFrom: 8, glideWithin: 3, sprintMinEnergy: 0.2 },
  /**
   * Jobs (jobs.ts): a man holding a job is keep (m) nearer its anchor than anyone else when the jobs are handed out
   * (keepNet for the net-front defender: the man at the net stays there rather than swapping with his partner).
   * (keepNet was 6; Task 8b: 10, and the attackers' net-front man keeps his own job by keepNet too.)
   * openRadius (m): a skater getting open looks at 8 spots this far round his job's anchor (officeRadius behind the net).
   * reboundRange (m): a rebound loose within this far of the net is the net-front men's to go for (job-targets.ts).
   */
  jobs: { keep: 3, keepNet: 10, openRadius: 3, officeRadius: 1.2, reboundRange: 6 },
  /**
   * Passing lanes (lanes.ts): a lane is open with `open` (m) of clear ice round it and no opponent within `space` (m) of
   * its end; a skater has a clear path to the net with no opponent ahead within clearPath (m) of his line to it.
   */
  lanes: { open: 1.0, space: 1.5, clearPath: 2.5 },
  /**
   * Covering a man (job-targets.ts coverSpot, "man, you, puck"): off him toward the carrier, shaded goal-side by
   * goalShade, gapNear (m) off a man near the net, looser by gapPerMetre for each metre he is beyond gapFrom (m) from it,
   * at most gapFar. A defender keeps the man he covers unless the rule's man is keepMan (m) nearer him. A lane is
   * shadowed from a cover spot within shadowReach (m) of it. `gap` (m): the net-front defender's goal-side gap.
   */
  cover: {
    gap: 1.2, goalShade: 0.35, gapNear: 1.5, gapFar: 5, gapFrom: 10, gapPerMetre: 0.25, keepMan: 4, shadowReach: 3,
    /** A covering forward's spot is no higher up the ice than: his own blue line less ownLine (own-zone jobs); the puck plus abovePuck, and the red line less redLine once the puck is in his half (backcheck jobs). m. */
    ownLine: 1, abovePuck: 4, redLine: 1,
  },
  /** A goalie's body (bodies.ts resolveGoalies): skaters are kept this far (m) plus their own radius from his centre. */
  goalieBody: { radius: 0.55 },
  /**
   * The carrier's option values (options.ts). An option's value is chance it works * (threat it leads to - threat here)
   * - (1 - chance) * what losing the puck here costs (the threat here plus turnoverCost * the other side's threat from
   * here). He picks by a draw weighted by exp(value / T), with temperature T = pick.base + pick.perPoint * (100 - iq) +
   * pick.pressure * pressure - pick.perPoise * poise (at least pick.min): a smart, poised player usually takes the best
   * option. A judging error of noise.persist * T stays with him for noise.readSeconds at a time while he has the puck
   * (keyed by his plan's seed; builder's addition); the option he is committed to gets `stick` more, fading to nothing
   * over holdCap seconds with the puck (Task 6: a carrier held behind the net for minutes). On a breakaway a carry that ends in a deke
   * near the net is worth `deke` of a shot from there. A pass lane under TUNING.lanes.open is
   * worth `shadowed` of an open one. `hold`: each second he has had the puck adds this much to shooting and passing and
   * takes it off carrying and protecting (at most holdCap seconds).
   * Builder's additions: `goal` scales a shot's chance to score (shotQuality * skill * goal); a habit also leans a value by
   * habitShift * (tendency - 0.5); a pass or carry that puts
   * his team offside costs `offside`; a dump from his own half (icing) costs `icing`; a rim or dump goes to his team
   * with a chance of raceBase + racePerMetre * (how much nearer his nearest teammate is than their nearest man), at
   * most raceMax.
   * Task 8b (calibrated to play, task-8b-report.md): `goal` 0.13 -> 0.2 (free shooters scored 1.5 times what was valued;
   * the rest of the 3.5 the Task 8 fit found was pressured shots, now valued through shootPressure and TUNING.shot.rushed),
   * and TUNING.options.threat.shot with it (0.15 -> 0.23: a spot is worth the shot from it); `traffic` 0.02 -> 0.1 (a screen,
   * a tip and a rebound with a man in front: point shots wait for traffic); pick.base 0.017 -> 0.0147 and pick.perPoint
   * 0.0001 -> 0.00012 (Task 13b, Task 8b review Minor 3, what it does: values grew about 1.5 times, V.goal 0.13 -> 0.2,
   * while the temperature fell about 8%, 0.020 -> 0.018 at IQ 70, so relative to the values the pick is about 40% colder,
   * which suppresses poor (rushed) picks; a limited player errs more);
   * `stick` 0.03 -> 0.034 and `hold` 0.002 -> 0.003 (kept in proportion to the larger values).
   */
  value: {
    noise: { persist: 0.95, readSeconds: 4 },
    deke: 0.6,
    /** A pass's chance falls by skill.pass per point of passing under 100, a carry's by skill.carry per point of puckHandling under 100, pressured or not. */
    skill: { pass: 0.001, carry: 0.001 },
    pick: { base: 0.0147, perPoint: 0.00012, pressure: 0.0045, perPoise: 0.000067, min: 0.003 },
    /**
     * The shot's value (Task 7; Task 7 review, Important 2): P(goal) * (1 - here) plus, for each thing that can follow a
     * shot that does not score (blocked, wide, held, steered to a corner, a rebound: Task 8's outcome model), its chance
     * times (its spot value - here), the same `here` as every other option (options.ts shotAfter). A shot from 11 m or
     * more gains `traffic` in its chance to score with a teammate in front of the net (job netFront within 3 m of the net
     * centre). A pass across the slot to a man whose threat is over oneTimerThreat is a one-timer pass; his first decision
     * values the shot oneTimerBonus higher.
     */
    /**
     * traffic, Task 13b: NOT refitted (task-13b-report.md, item 3, a concern for the controller). With the screen played
     * as the share of the goalie's sight blocked, play gives a lift of 0.02 to 0.065 between runs (se 0.013 to 0.028 on 32
     * games; scripts/fit-valuation.ts); a screen squarely in his eyes from 12 m scores 4.3 times a clean shot
     * (test/badge-lab.ts labScreen). Set to the lift (0.04 or 0.06), point shots fall by a fifth and tips under 2 a game
     * and net presence at point-shot saves under 40% (item 3's guards). test/valuation-calibration.test.ts reads the gap.
     */
    traffic: 0.045, oneTimerThreat: 0.06, oneTimerBonus: 0.1,
    /**
     * What follows in the zone he attacks (Task 8 fix round), measured in play at 43d6dcf, seeds 1-16
     * (task-8-report.md, "Fix round 1"): `keep`, the share of cases in which his team (or nobody) has the puck in the zone
     * 6 s later; `rush`, the share in which the other team carries it out past centre within 6 s. A carry in the zone (and
     * a completed pass: 0.53 / 0.09) is the baseline. These describe the engine, not a target.
     */
    after: {
      // Measured again in the Task 8b close-out (seeds 1-12, task-8-follow-measure.ts; the engine shoots half as often and
      // from set-up possessions now). At 43d6dcf: carry 0.51 / 0.07, passFailed 0.29 / 0.32, held 0.41 / 0.19, steered
      // 0.42 / 0.15, rebound 0.32 / 0.13, blocked 0.24 / 0.34, wide 0.28 / 0.15.
      // Task 13b: re-measured by test/valuation-calibration.test.ts (test/valuation-fit.ts afterShares, the definitions of
      // task-8-follow-measure.ts). Not refitted here: refitting them at 7f1a4b9's play took a fifth of the attempts away
      // (task-13b-report.md, item 4); Task 14 refits them after it tunes. (Superseded for held, steered, rebound, blocked
      // and wide by the Task 10 refit below; carry and passFailed are still the Task 8 values.)
      carry: { keep: 0.51, rush: 0.06 },
      passFailed: { keep: 0.32, rush: 0.26 },
      // Task 10 fix round 1: held, steered, rebound, blocked and wide refitted by scripts/fit-valuation.ts (seeds 1-128,
      // after the per-option keep): held 0.375 / 0.210, steered 0.324 / 0.170, rebound 0.175 / 0.114, blocked 0.254 /
      // 0.326, wide 0.265 / 0.171 (they were 0.43 / 0.11, 0.36 / 0.12, 0.19 / 0.08, 0.30 / 0.23, 0.31 / 0.14). Set to two
      // places, not consistently (0.375 and 0.175 down, 0.265 up; Task 10 review, Minor 3): each is well inside the
      // calibration check's 0.05, so they are left as set.
      // Contact and flow, Task 13: scripts/fit-valuation.ts (seeds 1-32) after the re-tune (332ebab) reads held 0.339 /
      // 0.276, steered 0.289 / 0.193, rebound 0.150 / 0.115, blocked 0.220 / 0.348, wide 0.247 / 0.202: all inside the
      // calibration check's 0.05 but held's rush (0.066 off). Held for a ruling, not set: held 0.34 / 0.28 set, options.test's
      // slot patience reads 0.582 against at least 0.6 (all five refitted: 0.5305).
      // After saves 2.41 (e8fac6e), seeds 1-128: blocked 0.235 / 0.388 (its rush 0.058 off: set, 0.24 / 0.39), held 0.387 /
      // 0.245, steered 0.314 / 0.175, rebound 0.165 / 0.120, wide 0.241 / 0.192 (all inside 0.05: left as set).
      held: { keep: 0.37, rush: 0.21 },
      steered: { keep: 0.32, rush: 0.17 },
      rebound: { keep: 0.17, rush: 0.11 },
      blocked: { keep: 0.24, rush: 0.39 },
      wide: { keep: 0.27, rush: 0.17 },
    },
    stick: 0.034, shadowed: 0.5, turnoverCost: 0.6, hold: 0.003, holdCap: 10,
    // (Task 10 fix round 1: scripts/fit-valuation.ts reads V.goal x 0.82 (0.13) on seeds 1-128, free shots, V.goal alone.
    // Held for a ruling, not set: set, options.test's slot patience reads 0.41 against at least 0.6; see
    // task-10-report.md, fix round 1. Review fix round 1: read again x 0.83 (0.131, seeds 1-32); set, slot patience reads
    // 0.4425: still held, carried to Task 13. Contact and flow, Task 13 fix round: with fit-valuation's refit repaired (a
    // goal from a shot valued 0 had stalled it at x 1.00), seeds 1-128 read x 0.82 (0.1296); set, slot patience reads 0.426
    // against at least 0.6. Not set: the controller carried the refit to the penalties round (ruling R13.11).)
    goal: 0.158, habitShift: 0.03, offside: 0.03, icing: 0.05, raceBase: 0.35, racePerMetre: 0.06, raceMax: 0.85,
  },

  /**
   * The weights inside the carrier's option values (options.ts), each a chance or a worth (Task 5; moved here in the
   * Task 5 review fixes). threat(rx, ly) = threat.base + threat.ice * r^2 + threat.shot * shot quality, with r = (rx + 30)
   * / 60 in [0, 1]. A spot within openAt.from (m) of an opponent is worth openAt.min of itself, rising to 1 over openAt.over
   * (m) more. A pass works with chance pass.base - pass.perMetre per metre over pass.from (Task 10 fix round 1: the
   * pressure term refitted away), times pass.settleMin rising to 1 over his first pass.settle (s) with the puck,
   * times pass.narrowFactor under pass.narrow (m) of lane, times pass.crowded + space / pass.crowdedPer with an opponent
   * within TUNING.lanes.space of the receiver, times pass.hand for how he must play it (Task 6: a backhand or a pass
   * behind him goes wider); a pass across the front adds V.goal * pass.across * his shot quality *
   * (sideways metres / pass.acrossFull, at most 1). A carry works with carry.base (Task 10 review fix round 1: its pressure
   * term refitted away), less laneCost * (laneFrom - lane) / laneFrom under laneFrom (m) of lane. Behind
   * the net the hold works with hold.base - pressure * hold.pressure and keeps hold.keep of his best pass out front; a
   * wrap works with wrap.base (its pressure term refitted away) - wrap.laneCost per metre of lane under wrap.laneFrom, and
   * scores with V.goal * wrap.goal * (the goalie's distance from the post / wrap.open, 0.1 to 1) * skill. Protect keeps it
   * with protect.base - pressure * (protect.loss - protect.lossPerPoint * (puckHandling, strength)) and costs protect.idle
   * unpressured; a clear costs clearIdle unpressured. A rim to nobody gets blindRim of its race chance. A shot through a
   * lane under shotLane (m) has shotBlocked of its chance; score effects act on a shot at scoreSoft of their size.
   */
  options: {
    /** A shot from farShot (m) or more is a point shot; traffic is a netFront teammate within trafficNear (m) of the net centre (Task 7; moved here, review Minor 5). */
    farShot: 11, trafficNear: 3,
    /** A rebound lands about rebound.out m out; each metre nearer it than the other side's nearest man is worth rebound.edge of the chance of getting it (options.ts shotAfter). */
    rebound: { out: 2.5, edge: 0.15 },
    threat: { base: 0.005, ice: 0.035, shot: 0.181 },
    openAt: { min: 0.6, from: 1, over: 4 },
    pass: {
      base: 0.97, perMetre: 0.006, from: 12, settle: 1, settleMin: 0.9,
      narrow: 0.5, narrowFactor: 0.2, crowded: 0.5, crowdedPer: 3, across: 0.6, acrossFull: 6,
      hand: { forehand: 1, backhand: 0.85, behind: 0.65 },
      /** A covered lane (passing.ts PassPlan.cover, 0 to 1) takes sqrt(cover) * (cover - coverPerPoint * passing) off the chance. */
      cover: 1.0, coverPerPoint: 0.005,
      /**
       * A contested catch (PassPlan.contest, 0 to 1) takes contest * `contest` off the chance (beyond its receive chance).
       * Task 7 review: set from play (seeds 1-4 after the slow-pass fix: a fully contested pass completes 0.56 against 0.79
       * open, a cost of 0.3); it was 0.9.
       */
      contest: 0.3,
      /**
       * Task 8b, set from play (seeds 1-6, passes thrown, by the chance the terms above gave them): valued 0.14 completed
       * 0.40 to 0.55, 0.39 completed 0.59, 0.63 completed 0.73 to 0.81, 0.78 completed 0.85, 0.89 completed 0.87. The
       * chance used is fit.base + fit.slope * that product.
       */
      // (Task 10 fix round 1: scripts/fit-valuation.ts reads base 0.404, slope 0.532 on seeds 1-128, every pass, after the
      // pressure term was refitted away. Held for a ruling, not set: set, it fails hard-clear.test, shots.test and
      // options.test's pressured-low shoot share; see task-10-report.md, fix round 1. Review fix round 1: read again 0.396 /
      // 0.539 (seeds 1-32); set, hard-clear.test reads 0.1845 and shots.test's point shot 0.0865: still held, to Task 13.)
      fit: { base: 0.2, slope: 0.78 },
    },
    /**
     * Task 8b, set from play (seeds 1-6, decisions in the zone he attacks; the other side has the puck within 2 s): after
     * a carry 0.11 with nobody within 5 m and 0.18 with a checker in stick reach (it was valued 0.08 and 0.29); after a
     * protect 0.04 and 0.13 (valued 0.03 and 0.255). carry.pressure was 0.35, protect.loss 0.4; outside that zone, where
     * it was not measured, they still are (pressureOut, lossOut).
     * Task 10 review fix round 1: with keepThrough multiplying these chances, the pressure terms that stood in for losing
     * the puck to a checker are refitted by scripts/fit-valuation.ts (likelihood, against the other side having it within
     * 2 s; seeds 1-32): carry.pressure (0.24, in the zone) and pressureOut (0.35) fit to nothing (as one coefficient,
     * -0.04 and below -0.3: a negative pressure term, the wrong way round) and are gone with pressurePerPoint.
     * hold.pressure read 0.175 with them still in, and 0.100 to 0.115 once they were gone: 0.1 stands. wrap.pressure (0.2) read 0.035 and then 0.015, within half a
     * log-likelihood unit of no term at all (n 903): fitted to nothing, gone.
     */
    carry: { base: 0.95, laneFrom: 2.5, laneCost: 0.5 },
    // Contact and flow, Task 13: hold.pressure refitted by scripts/fit-valuation.ts. Readings: after the re-tune (332ebab,
    // seeds 1-32) 0.055 (log-likelihood -1174.5 against -1200.6 at 0.1; n 4,802), set at 1aa9b71; at 23c7c2e's play seeds
    // 1-32 read 0.090 and seeds 1-128 0.115 (n 19,649); at 96fde7f's play seeds 1-128 (the slow check's sample) 0.120
    // (log-likelihood -6823.3 against -7077.7 at 0.055; n 18,496). Task 13 review (Important 2): set to the seeds 1-128 fit.
    hold: { base: 0.97, pressure: 0.12, keep: 0.8 },
    wrap: { base: 0.9, laneFrom: 1.5, laneCost: 0.3, goal: 0.55, open: 1.2 },
    protect: { base: 0.97, loss: 0.275, lossOut: 0.4, lossPerPoint: 0.0025, idle: 0.01 },
    /**
     * Contact and flow, Task 10: how long (s) each option leaves the puck on his blade in contact's reach. The option's
     * chance is times contact.ts keepThrough over that horizon, skating the option (fix round 1: its own velocity and
     * facing); protect's keep is the smaller of its own and keepThrough's. A pass and a shot have no term: they are released
     * on the tick he decides them (actions.ts executePass / executeShot: no wind-up), so nothing in execution can take
     * the puck off him first (fix round 1 ruling).
     * Fix round 2 (controller ruling): the onset keepThrough predicts (each opponent keeping his velocity) lands with
     * chance 1 / (1 + exp(-(c + lands.perSecond * t))), t (s) its predicted time, c lands.coming when that man is coming
     * for him (finishing a check on him, or the man pressing him), else lands.free (contact.ts landsOf). Fitted by
     * scripts/fit-valuation.ts (every carry and protect decision with a predicted contact: did that pair touch within the
     * horizon), never set by hand: seeds 1-32 read free 0.780, coming 1.141, perSecond -4.602 (n 15,033, 6,966 coming),
     * the third pass of fit and set (the first two read 0.860 / 1.182 / -4.717 and 0.793 / 1.145 / -4.546). Refitted at
     * fix round 3 with `closing` set: 0.826 / 1.173 / -4.780 (n 15,541), set 0.80 / 1.18 / -4.77.
     * Fix round 3 (controller ruling): how hard it lands. The onset's closing speed (each man's speed along the line
     * between them) is scaled by `closing` before the resolver's rules read it (contact.ts keepPiecesOf): fitted by
     * scripts/fit-valuation.ts as the actual over the predicted closing speed of predicted contacts that landed (ratio of
     * the means; seeds 1-32: 4.35 / 6.42 = 0.678, n 7,026; coming 0.663, free 0.696, too close for two values).
     */
    // Contact and flow, Task 13: lands and closing refitted by scripts/fit-valuation.ts (seeds 1-32) after the re-tune
    // (332ebab): free 0.827, coming 1.137, perSecond -4.618 (n 16,279); closing 0.658 (n 7,576).
    contact: { protect: 1.0, carry: 0.6, lands: { free: 0.83, coming: 1.14, perSecond: -4.62 }, closing: 0.66 },
    clearIdle: 0.04,
    blindRim: 0.6,
    /** A rim's chance is rimFit.base + rimFit.slope * its race chance (Task 8b close-out, set from play: see options.ts). */
    rimFit: { base: 0.3, slope: 0.65 },
    /** A shot at a goalie still in his last save's pose is worth 1 + recovering times as much at its start (Task 8b). */
    recovering: 2,
    shotLane: [0.5, 1.0] as [number, number],
    shotBlocked: [0.3, 0.6] as [number, number],
    scoreSoft: 0.5,
  },

  /**
   * Patience (Task 8b, a controller ruling; options.ts patienceOf). Real players do not compute exact expected value:
   * they wait for a good enough look. In the zone he attacks, the puck is worth to the carrier at least patience * the
   * best look the possession can realistically still produce: the worth of the puck in the low slot, `look` m out from
   * the net (threat there). It holds for where he is and for every spot in the zone an option leads to, so it is in
   * every option comparison alike and not in the shot's own value: a shot that does not score gives up part of a
   * possession worth that much, a risky pass or carry risks it.
   * patience = (base - perShoot * (his shoot tendency - 0.5)) * situation * tacticFactor, within [0, max]:
   * - a shooter is less patient (perShoot);
   * - situation: what the possession can still produce. On an odd-man rush, `rush`. Otherwise from `alone` (none of his
   *   team in the zone with him: a lone rush builds nothing better) up to `setUp` once `setUp` teammates are in the zone
   *   (men in their jobs can produce a slot chance). On a breakaway there is no floor (his carry is worth its own end);
   * - tacticFactor: the team's offensive-zone tactic (Task 11, TUNING.tactics.patience: cycle low the most patient,
   *   shoot from the point less, rush least).
   * Set once so Task 8b's guards pass; Task 14 tunes it to NHL attempt numbers (see task-8b-report.md).
   */
  /**
   * Task 14: situation.pointTraffic (declared with the dial, like the tactic factor): a man at the point (options.farShot
   * m or more out) with his net-front man in front of the net is that much as patient. The valuation's traffic
   * (V.traffic) is now the measured lift of a man in front (0.06: 7.8% against 1.5% of unblocked far attempts), which
   * by itself no longer clears a possession valued at patience times the slot look; the screen being set is what he
   * was waiting for.
   */
  /**
   * Contact and flow, Task 13 (re-tune; 200 calibration games, after the avoidance commit: attempts 65.5, shots 38.0, goals
   * 3.15 a team): situation.alone 0.5 -> 0.8 (a carrier with fewer of his men in the zone still waits for something),
   * rush 1 -> 1.15 and pointTraffic 0.35 -> 0.45 (the odd-man rush and the screened point shot let fewer poor looks go).
   * setUp and base untouched (options.test's slot patience binds them). With the shot, block and save changes below:
   * attempts 56.9, shots 30.0, goals 2.49, save % .919 a team.
   */
  patience: { base: 1.1, perShoot: 0.8, look: 4, setUp: 3, situation: { setUp: 1, rush: 1.15, alone: 0.8, pointTraffic: 0.45 }, max: 2 },

  /**
   * Team tactics (tactics.ts, Task 11). Every factor a tactic applies is here; tactics shade option values and jobs and
   * never decide (no option is removed, every chance stays inside its clamp). The defaults (zoneEntry mixed, offence
   * cycle, defence collapse, pinch sometimes; forecheck as set) keep the carrier's valuation exactly as before, but they
   * do not play exactly as the engine did before tactics: three job rules are new for every team (pinching, collapse
   * holding the front of the net, the post held for the whole wait).
   *
   * A factor k is applied to an option's value as + T * ln k, T the carrier's own pick temperature at that decision
   * (TUNING.value.pick; tactics.ts shade, Task 11 review fix): it multiplies the option's weight in his draw by k,
   * whoever he is. (The brief's plain multiple of the value did next to nothing: values are small differences, often below 0.)
   * - entry: factors on the carrier's neutral-zone options (options.ts): `carryIn` on a carry toward the zone, `dump` on
   *   the dump. Set from play, far above the brief's 1.25 / 0.6 and 0.8 / 1.6: before tactics a team dumped about 4% of
   *   its entries (a dump sits 0.02 to 0.07 below his best option at the line, three to five temperatures); a weight
   *   factor of 30 on the dump gave 28%, 240 gave 32 to 40%, 3,000 gave 45%. Close-out ruling: the binding bar is the
   *   dump team at least 1.6 times the carry team's share and 0.25 or more, so 60 / 0.25. Numbers in task-11-report.md.
   *   The bend below raises a factor to a power over 1 for a line keener than 0.5 on what is asked, so 60 is not the
   *   ceiling: a grinder line (dump habit 0.6) plays the dump at 60 ** 1.2, about 136, and carryIn at 0.19.
   * - bend: the men on the ice bend an entry tactic: its factor f becomes f ** e, e = max(min, perHabit * h), h the
   *   mean habit of the on-ice forwards for what the tactic asks for (tend.carry under 'carry', tend.dump under 'dump').
   *   An average line (0.5) plays it as written; a line that does not like it (grinders asked to carry) plays it less.
   *   (The brief's 0.5 + h bends too little for its own test: grinders asked to carry would dump 1.16 times as often
   *   as a skilled line, against 1.3.)
   * - offence: factors (lowCycle on a rim, a pass to a man below the dots and the office carry; pointPass on a pass to
   *   a point man; pointShot on a shot from options.farShot m or more; rushShot on a shot on an odd-man rush; hold on
   *   protecting it in the zone and holding it behind the net). options.ts uses them divided by the default's (cycle),
   *   so the default plays as before. The brief's, except pointShots' pointPass 2 and pointShot 4 (brief 1.4 / 1.4:
   *   defencemen's attempts rose 1.26 times, against the brief's 1.4).
   * - patience: TUNING.patience's tactic factor by offence (rush 0.5: at 0.8 a cycle team's possessions in the zone were
   *   1.14 times a rush team's, at 0.6 1.19, against the brief's 1.2).
   *   Task 14b (headline 6, tactics balance; 300 games a variant against an equal team on the default tactics): rushShot
   *   1.3 -> 1.1. The rush's patience stays 0.5: 0.7 brought its attempts from 80 to 69 a team but its zone time is then
   *   not 1.2 times shorter than a cycle team's (1.12 to 1.14 over six team pairs and on gameSetup(1)), the Task 11 ratio
   *   that says the tactic plays differently; see task-14b-report.md; pointShots'
   *   pointShot 4 -> 3 (attempts 72 -> 66 at 2.5; 3 keeps its defencemen's-attempts ratio, 1.4x, after the
   *   interception change); passiveF1.trapGap 0.6 -> 0.8 (a trap took 9 attempts a
   *   game off the other team and won 0.612; 0.568 at 0.8, 0.505 at 1.0).
   * - pointIn (m): with pointShots the point men hold this much further in.
   * - joinRush: the joinRush tendency a defenceman needs for the dJoin job (rush tactic: `rush`; otherwise `other`).
   * - passiveF1 (rx, m): with a passive forecheck the first forechecker holds at the top of the circles (`hold`, on the
   *   carrier's line, within `holdLy` m of the middle) while the carrier is below it; the gap defencemen then meet the
   *   carrier in the neutral zone at `trapGap` of their usual gap (close-out: unpressured, the other side's carry in
   *   the neutral zone was certain in 39% of its decisions there, and certainty over all decisions read 0.153).
   * - pressure: defence 'pressure' (job-targets.ts): the wingers cover their point men at `gap` m; the corner man and the
   *   centre both go at a carrier below the dots (the second `second` m off him toward the slot); the man who has a
   *   carrier behind the net goes round after him at once. 'collapse': one man has the carrier (pressing below the dots,
   *   containing above), the wingers cover at TUNING.cover's gap; with the carrier behind the net the man who has him
   *   waits at the post (job-targets.ts BEHIND_CHASE_SECONDS) and the others hold in front of the goal line.
   * - pinch (m): a point man goes down the wall for a loose or contested puck on his side within this far of him (and
   *   more than pinchDepth m deeper than him: one nearer the line is his to keep in, as before tactics), and
   *   only while a teammate with job highForward is above the puck (nearer the blue line than it; the brief said above
   *   the point man: jobs.ts heldAtPoint says why not). pinchEager (m): one
   *   who may goes as if that much nearer the puck than he is (negative: further), against the other men for it.
   * - natural: generateTeam's rules (naturalTactics), from the roster alone (the brief's numbers).
   */
  tactics: {
    entry: { carry: { carryIn: 1.25, dump: 0.6 }, mixed: { carryIn: 1, dump: 1 }, dump: { carryIn: 0.25, dump: 60 } },
    bend: { perHabit: 2, min: 0.2 },
    offence: {
      cycle: { lowCycle: 1.3, pointPass: 1, pointShot: 0.8, rushShot: 1, hold: 1.2 },
      pointShots: { lowCycle: 1, pointPass: 2, pointShot: 3, rushShot: 1, hold: 1 },
      rush: { lowCycle: 0.8, pointPass: 0.9, pointShot: 1, rushShot: 1.1, hold: 0.8 },
    },
    patience: { cycle: 1, pointShots: 1, rush: 0.5 },
    pointIn: 1,
    joinRush: { rush: 0.45, other: 0.6 },
    passiveF1: { hold: 15.5, holdLy: 6, trapGap: 0.8 },
    pressure: { gap: 1.2, second: 2.2 },
    pinch: { often: 9, sometimes: 6, rarely: 3 },
    pinchEager: { often: 5, sometimes: 0, rarely: -4 },
    pinchDepth: 3,
    natural: {
      entry: { carry: 0.15, dump: -0.05 },
      pointShots: { slapPower: 74, shoot: 0.35 },
      rush: { speed: 73, joinRush: 0.55 },
      forecheck: { aggressive: 0.62, passive: 0.48 },
      pressure: { bodyChecking: 72 },
      pinch: { often: 0.5, rarely: 0.3 },
    },
  },

  /**
   * Score effects (team-play.ts scoreMargin, brain, poke checks), kept to real-hockey size. A margin is comfortable from
   * `lead` goals, or `lateLead` in the third period. The team comfortably ahead shoots at leaderShoot of normal and
   * presses and pokes at sitBack of normal; the team comfortably behind shoots at trailerShoot; a team down by one in
   * the third shoots up to 1 + latePush as the period runs out. The shoot factor never passes maxShoot.
   */
  scoreEffects: { lead: 3, lateLead: 2, leaderShoot: 0.85, sitBack: 0.85, trailerShoot: 1.2, latePush: 0.25, maxShoot: 1.3 },

  /** Passes and interceptions (actions.ts). */
  pass: {
    /**
     * Builder's constants (Task 7; moved here, review Minor 5): an opponent reaches for a lane at closeSpeed (m/s); his body
     * within bodyInLane (m) of a lane ahead of the puck stands in it; he closes on a receiver at contestClose (m/s).
     * (Task 13b: the two speeds times SPEED_SCALE.)
     */
    closeSpeed: 4 * SPEED_SCALE, bodyInLane: 0.3, contestClose: 1 * SPEED_SCALE,
    /** Speed (m/s): base plus per point of passing. */
    speed: { base: 13, perPoint: 0.09 },
    /** Direction error (rad, one standard deviation): a floor, per point of passing below 100, and at full pressure. */
    error: { base: 0.032, perPoint: 0.0003, pressure: 0.03 },
    /** A pass stays "pending" (its receiver chases it) for its travel time plus this long (s). */
    graceSeconds: 1,
    /** An opponent this close (m) to a pass's path gets his one chance to intercept it. */
    interceptRange: 0.9,
    /** Interception chance: base + perStick * stickChecking + perPositioning * defensivePositioning... */
    // Task 14b: base 0.206 -> 0.18 (pass completion 0.702 -> 0.711 on 1,000 games and 0.700 -> 0.724 on seeds 1-16, against
    // the 0.70 floor; the valuation reads the same interceptChance).
    // Contact and flow, Task 13 (re-tune): base 0.18 -> 0.15 (pass completion 0.700 -> 0.714 on 200 calibration games).
    intercept: { base: 0.15, perStick: 0.002, perPositioning: 0.0012 },
    /** ...falling linearly from full at interceptSpeed[0] m/s to half at interceptSpeed[1] and above, then clamped to [0.03, 0.97]. */
    interceptSpeed: [12, 22] as [number, number],
    /** Below interceptSpeed[0] the chance rises linearly to slowFactor times as much for a dead puck (Task 7 review). */
    slowFactor: 1.5,
    /**
     * Opponents this close (m) to the passer as he lets it go get no interception try at it on the tick of its release
     * and the clearTicks ticks after it (their pressure is in its error); after that they try like anyone (Task 8 review).
     */
    clearOfPasser: 1.5, clearTicks: 2,
    /** After those ticks the passer's checker tries for the pass at this share of the chance (he was tied up with the passer; Task 8b close-out). */
    checkerTry: 0.4,
    /** Share of interceptions that are clean takes; the rest are deflections that leave the puck loose. */
    // Task 13 (re-tune): 0.6 -> 0.45 (more interceptions are a stick on the puck, fewer a clean take): giveaways (clean
    // takes off an unpressured passer) 7.7 -> 5.7 a team (band 3.52 to 6.54).
    interceptTake: 0.45,
    /** A deflected pass keeps this share of its speed and turns by a random angle in this range (rad), either way. */
    deflectKeep: 0.35,
    deflectTurn: [0.5, 1.5] as [number, number],
    /**
     * passing.ts (Task 6). An opponent closes a lane when his distance to the pass's path less stickReach (m), skated at
     * 4 m/s, gets him there before the puck. His blade within stickLane (m) of the path tries with interceptChance times
     * stickFactor. No pass arrives faster than maxReceiveSpeed (m/s). A point man is aimed no nearer the blue line than
     * pointInside (m). A backhand goes at `speed` of a forehand's weight with `error` times its direction error, no
     * further than `range` (m); so does a pass behind him.
     */
    stickReach: 1.2,
    stickLane: 0.75,
    stickFactor: 1.5,
    /** A man reaching into a covered lane (passing.ts laneReach) tries with interceptChance times reach times his reach (0 to 1). */
    reach: 0.5,
    /**
     * A catch contested by an opponent on the receiver (passing.ts receiverContest: within stickReach plus what he can
     * close as it travels, fading over contestRange m beyond) loses up to `contested` of the receive chance.
     */
    contested: 0.1,
    contestRange: 1.5,
    maxReceiveSpeed: 16,
    pointInside: 1.5,
    /**
     * Task 8b close-out (passing.ts planPass): no pass whose line, carried on up to netBeyond m past its aim, reaches his
     * own goal line inside the posts, with netCone m of margin per metre travelled (Task 8b review, Important 2: not the net
     * he attacks); no backhand or blind pass within ownNetClear m of the centre of his own net.
     */
    netBeyond: 4.5, netCone: 0.06, ownNetClear: 3.5,
    /**
     * The cover (0 to 1) a pass has when the stick blade of a man level with or behind the puck is within stickLane of its
     * lane (Task 8b close-out). Task 13b (Task 8b review, Minor 8): set from the mechanism, not by hand (was 0.8). In play
     * the passer's checker reaches with stickInterceptChance times checkerTry: a 70 checker on a 15 m/s pass, 0.548 *
     * 0.4 = 0.22, so 0.78 of those passes get by him. The valuation keeps 1 - sqrt(cover) * (options.pass.cover -
     * coverPerPoint * passing) of a pass's chance: 0.78 at passing 70 needs sqrt(cover) = 0.22 / 0.65, cover 0.11.
     */
    checkerCover: 0.11,
    backhand: { speed: 0.75, error: 1.6, range: 15 },
    behind: { speed: 0.6, error: 2.2, range: 8 },
  },

  /**
   * The stick blade (blade.ts, Task 6): forward (m) ahead of his centre along his facing and side (m) to his shooting
   * side. A loose puck is picked up with the blade within pickupReach (m) of it.
   */
  blade: { forward: 0.9, side: 0.4, pickupReach: 0.75 },

  /** Shots (actions.ts). */
  shot: {
    /**
     * Speed (m/s) of a wrist or snap shot: base plus per point of wristPower. Task 13b (real-world scale): 31.3 m/s
     * (70 mph) at power 40, 35.8 (80 mph) at 70, 40.2 (90 mph) at 99; it was 29 + 0.1 per point (65 to 87 mph) for every
     * type. Slapshots and one-timers have their own (types).
     */
    speed: { base: 25.3, perPoint: 0.15 },
    /** Spread at the net (m, one standard deviation): a floor, per point of accuracy below 100, per metre out, at full pressure. */
    spread: { base: 0.15, perPoint: 0.0025, perMetre: 0.006, pressure: 0.2 },
    /**
     * A wild shot (mishit or rushed) misses the net outright: chance base + perPoint per point of accuracy below 100 +
     * pressure at full pressure + perMetre per metre out, clamped to [0.03, 0.97]. It goes `clear` m plus a half-normal
     * `spread` m wide of the post on his aiming side, or (highShare of them) that far over the bar.
     */
    // Task 13 (re-tune): base 0.06 -> 0.13: a fifth of attempts went on net more than the NHL's half (shots 38 of 65.5 a
    // team); the valuation reads the same chance (options.ts shotAfter).
    wild: { base: 0.13, perPoint: 0.002, pressure: 0.15, perMetre: 0.004, clear: 0.12, spread: 0.6, highShare: 0.3 },
    /**
     * A rushed shot (Task 8b; actions.ts shotRush): with a checker within `reach` m of him the shooter has no time. How
     * rushed, 0 to 1: (reach - the checker's distance) / (reach - full), so fully at `full` m or closer. Fully rushed, it
     * leaves at 1 - speed of its speed, with 1 + spread times its spread and `wild` more chance of missing the net outright,
     * aimed 1 - aim as far from the middle of the net (he just gets it on net);
     * and the checker gets his stick on it with chance (stick.base + stick.perPoint * (stickChecking - 50)) * how rushed
     * (within [0.03, 0.97]): stick.block of those are blocked at his stick (a `block`), the rest go on deflected wide at
     * stick.keep of their speed. The valuation (options.ts) takes the same stick chance off the shot's chance to score,
     * and `value` * how rushed more for the lost speed and accuracy (set from play, close-out: a fully rushed shot scores
     * 0.13 to 0.19 of a free one from the same spot per attempt, 0.36 to 0.52 per shot on goal; see task-8b-report.md).
     */
    rushed: { reach: 1.8, full: 1.0, speed: 0.3, spread: 0.2, wild: 0.15, aim: 0.8, stick: { base: 0.3, perPoint: 0.004, block: 0.5, keep: 0.6 }, value: 0.77 },
    /** Task 14: the hardest shot there is (m/s; 48.2 is 107.8 mph: the hardest shots tracked are about 100 to 105 mph, skills-competition records near 108). */
    maxSpeed: 48.2,
    /** Shooters aim this far (m) from the centre of the net, either side, and this high. */
    aimY: [0.3, 0.65] as [number, number],
    aimZ: [0.1, 0.8] as [number, number],
    /** The aim's distance from the middle is scaled by base + perPoint * his accuracy for the kind (attributes.ts accuracyFor). */
    aimReach: { base: 0.4, perPoint: 0.006 },
    /** Chance of aiming at the open side: 0.5, plus this per metre the goalie is shaded off centre, at most openSideMax. */
    openSidePull: 0.6,
    openSideMax: 0.8,
    /**
     * Shot types (Task 7, actions.ts executeShot): speed (a slapshot's and a one-timer's their own, base plus per point of
     * slapPower; a backhand's times a wrist shot's) and spread (sigma) multipliers. A wraparound goes `speed` m/s
     * along the ice at the near post. A slapshot is taken from slapFrom m or more under slapPressure; a one-timer within
     * oneTimerTicks of taking a one-timer pass; a wraparound within wrapPost m of a post off a wrap.
     */
    types: {
      /** Task 13b: a slapshot 37.5 m/s (84 mph) at power 40, 42 (94 mph) at 70, 46.4 (104 mph) at 99; a one-timer about 1.5 m/s under it. */
      slap: { speed: { base: 31.5, perPoint: 0.15 }, spread: 1.15 },
      oneTimer: { speed: { base: 30, perPoint: 0.15 }, spread: 1.25 },
      /** A backhand: `speed` times a wrist shot's. */
      backhand: { speed: 0.75, spread: 1.4 },
      wraparound: { speed: 9 },
      slapFrom: 11, slapPressure: 0.3, oneTimerTicks: 2, wrapPost: 1.2,
      /** A one-timer pass crosses y = 0 beyond rx oneTimerRx; a wraparound is aimed wrapInside (m) inside the near post, wrapSpread (m, one sd) off it. */
      oneTimerRx: 18, wrapInside: 0.15, wrapSpread: 0.1,
      /**
       * A shooter turns his body up to setTurn rad per metre out toward his forehand as he winds up (Task 8: a
       * backhand is a shot in tight with the net off his forehand, or with it well behind him). Task 8b: 8 degrees a
       * metre (was 10): with fewer rushed shots in tight, backhands had fallen to 3 to 6% of attempts.
       */
      setTurn: (8 * Math.PI) / 180,
    },
  },

  /**
   * Rims and clears (actions.ts executeRim, executeClear). A rim goes at speed.base + perPoint * passing (16 to 20 m/s),
   * aimed at the boards `ahead` m along his line to its target (a man, or with nobody named the far low corner, `back`
   * m out from the goal line and `y` m across); a rim to a man is his pass for `path` times the straight-line time. A
   * clear goes at clearSpeed toward the boards at rx `clear.x` (out past his own blue line) on his side.
   */
  rim: { speed: { base: 16, perPoint: 0.04 }, ahead: 4, corner: { back: 1, y: 8 }, path: 1.8, clearSpeed: { base: 14, perPoint: 0.04 }, clear: { x: -3 } },
  /**
   * The hard clear (Task 13b; actions.ts executeHardClear, options.ts). From his own zone he fires or flips it down the
   * ice: within glassWall (m) of the boards he fires it off the glass on his side at speed.base + perPoint *
   * slapPower (m/s), aimed at the boards glassAhead m up ice of him (at most to glassMaxRx) and meeting them glassZ m
   * up; otherwise he flips it high up the middle toward the far corner on his side (the far goal line, aimY m off
   * centre: not at the net) at flip.speed, to flip.peak m. A lifted clear lands on its edge and keeps landKeep of its
   * speed (game.ts). An opponent whose stick (or, below
   * knock.maxZ m, his body) it passes within reach knocks it down with interceptChance (TUNING.pass) times knock.factor
   * (times TUNING.pass.stickFactor off the stick); it drops dead at his feet (knock.keep m/s). Slower than knock.minSpeed
   * (m/s; game.ts's loose-puck pickup speed) it is a loose puck anyone may pick up, not a clear to knock down.
   * Valued (options.ts) on where it can first be played: what it leads to there (his team first, by the race; else the
   * other team's possession there), knocked down near the knocker, icing (a faceoff at his own end's dot, from the threat
   * there, and no change) when it would reach the far goal line untouched and the other team would win the race; a
   * clean clear is worth change * how tired his line is (1 - mean energy, over tiredSpan) and lateLead * how late it is
   * with a lead in the last period. In his own zone every loss of the puck (and an icing's faceoff) costs 1 + tiredLoss *
   * tired times as much: a tired line defends worse.
   */
  hardClear: {
    // Task 14b (section 4): speed base 22 -> 25 m/s and the flip's 12 -> 14 (a hard clear off the glass at 60 to 70 mph,
    // was 50 to 60): icing on seeds 1-16 read 3.4 a game against the guard's 4 (se 0.35; 5.5 on the 1,000-game set,
    // against 4 to 12, middle 8); with these 5.1, hard clears 15.4 -> 12.2 a game (the valuation reads the same plan, so
    // the icing it risks is priced in).
    speed: { base: 25, perPoint: 0.08 }, glassWall: 3.5, glassAhead: 14, glassMaxRx: -4, glassZ: 1.6, aimY: 9,
    flip: { speed: { base: 14, perPoint: 0.05 }, peak: 3 }, landKeep: 0.5,
    knock: { maxZ: 1.8, factor: 1, keep: 2, minSpeed: 12 },
    change: 0.03, tiredSpan: 0.4, tiredLoss: 1, lateLead: 0.03,
    /** It is an option only under pressure (pressureFrom or more) with no safe outlet: no pass that works safePass of the time to a man with openSpace m of ice. */
    // Task 14 (headline 2: 54 hard clears a game; a last resort): pressureFrom 0.75 -> 0.9, a checker on him (within
    // 1.4 m, stick reach), not closing from 2 m.
    // settle (s) and turn (rad): he must have had the puck that long (a beat to get it on his blade), and its aim must be within that angle of his facing.
    pressureFrom: 0.9, safePass: 0.6, openSpace: 2, settle: 0.25, turn: 2.0,
    /**
     * Set from play (seeds 1-6, 494 hard clears, task-13b-report.md item 1): the icing race read from where the men stand
     * (0.5 + V.racePerMetre per metre) called 0.1 / 0.3 / 0.5 / 0.7 / 0.9 was iced 0.47 / 0.36 / 0.51 / 0.75 / 0.84 of the
     * time (the forwards do not always race for it; the other team's men skate back): the chance used is ice.base +
     * ice.slope * that read. A clear that reaches the far end and is not iced (or is played before it) was his team's 0.55
     * of the time, not V.raceMax: `played`. After the flip (a lifted clear lands and dies) most stop short of the line;
     * those were his team's 0.14 of the time against the race's 0.26 (seeds 5-8, 192 clears): `race` times the race chance.
     */
    fit: { ice: { base: 0.32, slope: 0.51 }, played: 0.55, race: 0.5 },
  },
  /** Dumps (actions.ts): to a spot this deep and wide (attack-relative m), chipped up at vz m/s; speed base + perPoint * passing. */
  dump: { spot: { x: 25.5, y: 8 }, vz: 2, speed: { base: 16, perPoint: 0.05 }, errorFactor: 1.5 },

  /**
   * The boards (puck.ts, Task 7; moved here, review Minor 5): they give back `restitution` of the speed into them at `soft`
   * (m/s) or less, falling linearly to hardRestitution at `hard` or more; a real hit (`skim` m/s or more into them) keeps
   * `along` of the speed along them.
   */
  boards: { restitution: 0.55, hardRestitution: 0.2, soft: 8, hard: 25, along: 0.9, skim: 2 },

  /** Goalies (goalie.ts). */
  goalie: {
    /**
     * Facing a shot (Task 8; moved here in the Task 8 review fixes). He faces a shot at his plane only when it is on its
     * way in clear of the posts by the puck's and the post's radius plus postClear (m) and under the bar by barClear (m);
     * a save needs the puck's line within `reach` (m) of his centre (a sharp-angle shot passing wider is a goal, a post
     * or a miss).
     */
    face: { postClear: 0.01, barClear: 0.05, reach: 1.6 },
    /** How long (s) he shows a save pose; while in it his next save is harder (save.recovering, scaled by how much is left). */
    poseSeconds: 0.6,
    /** An attacker screens him within `off` (m) of a shot's line, `near` to `far` (m) in front of him. */
    /**
     * Task 13b: every tick of a shot's flight his sight line to the puck is blocked when an attacker's body (his radius
     * plus `pad` m) is across it, more than `near` m in front of him and short of the puck (shots.ts watchSight, attackers
     * only, the shooter and the tipper not). The share of the flight blocked makes him react later (times 1 - react *
     * share) and read it worse (save.screened * share off the log-odds).
     */
    // Task 14: `flag`: a shot is `screened` (the events, the held-rebound chance) with that share of its flight hidden or more. off and far are no longer read.
    screen: { off: 0.6, near: 0.8, far: 4, pad: 0.1, react: 1, flag: 0.5 },
    /** Top speed along his arc (m/s): base plus per point of lateral. */
    speed: { base: 1.5, perPoint: 0.035 },
    /**
     * Penalties round, Task 3: his skating speed (m/s) out of his net to his bench door when pulled, and back to his net
     * from more than `far` m away (after returning; in play he is never that far from where he wants to be).
     */
    skate: { speed: 6, far: 3 },
    /** How fast he turns square to the puck (rad/s): base plus per point of positioning. */
    squareRate: { base: 2, perPoint: 0.06 },
    /** Depth out from the goal line (m): min with the puck `near` m away or closer, growing perMetre per metre, at most max. */
    depth: { min: 0.4, max: 1.3, near: 2, perMetre: 0.06 },
    /**
     * He covers a loose puck slower than speed (m/s), within reach (m) of him, when an opponent is within threat (m) of
     * it: in his crease, or (Task 13) just outside it with his body in it (never behind his goal line); no higher than
     * maxZ (m). Under that pressure he also skates to a slow loose puck in his crease to cover it.
     */
    cover: { speed: 3, reach: 1.0, threat: 2.5, maxZ: 0.3 },
    /**
     * A puck that was not shot (a pass, a centring feed, a loose puck) sliding over his goal line between the posts (Task 8b
     * review, Important 2): he stops it with stick or pad with chance logistic(base - perSpeed * its speed - perMetre * (how
     * far its line passes from his centre, plus his squareness error, beyond `body` m)), within [0.03, 0.97]. A pass that
     * slides within `reach` (m) of him on its way (through his crease) gets the same one try, its line's distance from him
     * the miss.
     */
    slide: { base: 4.5, perSpeed: 0.2, body: 0.3, perMetre: 2, reach: 1.1 },
    /**
     * Save chance, as a logistic: base, plus perReactionSecond per second the puck takes to arrive (at most 1 s
     * counted), plus the goalie-skill term, less the penalties. Clamped to [0.03, 0.97].
     */
    save: {
      // Contact and flow, Task 13 (re-tune): 2.34 -> 2.41 (1,000 calibration games: save % .9146 at 2.40, .9204 at 2.425,
      // .9193 at 2.41 with goals 2.46 a team).
      // (Earlier: Task 14b 2.36 -> 2.34 with the goalie's night 0.38; 1,000 games: save % .9198 -> about .917; task-14b-report.md.)
      base: 2.41,
      perReactionSecond: 1.75,
      /**
       * Goalie skill: per point below 70 (perPoint) or above it (perPointAbove) near 70, flattening as
       * per * skillSpan * tanh((skill - 70) / skillSpan): a weak goalie leaks more than a strong one gains.
       */
      perPoint: 0.025,
      perPointAbove: 0.015,
      skillSpan: 25,
      screened: 1.0,
      /** Per m/s he is still moving when the puck arrives. */
      perMovingSpeed: 0.25,
      /** Per metre the shot passes wide of his centre beyond his body's reach, and again (steeper) beyond his stretch. */
      body: 0.45, perBodyMetre: 2,
      stretch: 1, perStretchMetre: 5,
      /** Per metre the shot arrives above `highFrom` (just under the bar is hardest). */
      highFrom: 0.9, perHighMetre: 1.5,
      /** A tipped shot (Task 8); a goalie still in his last save's pose, at the start of it (scaled by how much of it is left). */
      tipped: 0.9, recovering: 1.1,
      /**
       * A slow shot is easier to read (Task 8b close-out, controller ruling 7): perSlowSpeed per m/s under slowFrom, at
       * most slowMax, in full from slowFull m out and in proportion closer in (in tight he has no time to read anything).
       * A rushed shot (TUNING.shot.rushed) is slow, so the ones that get on net score clearly less often.
       */
      slowFrom: 31, perSlowSpeed: 0.22, slowMax: 1.8, slowFull: 6,
    },
    /** Goalie skill for the save: weights of his attributes. */
    saveSkill: { reflexes: 0.35, positioning: 0.25, glove: 0.1, blocker: 0.1, lateral: 0.1, poise: 0.1 } as Partial<Record<keyof GoalieAttrs, number>>,
    /** How much of his facing error (rad) counts as extra lateral miss (m). */
    squareMissPerRad: 0.4,
    /** A save is held (frozen) with chance base + perPoint * reboundControl, by pose, clamped to [0.03, 0.97]. */
    freeze: {
      glove: { base: 0.45, perPoint: 0.004 },
      blocker: { base: 0.05, perPoint: 0.002 },
      pad: { base: 0.15, perPoint: 0.003 },
      butterfly: { base: 0.25, perPoint: 0.004 },
    } as Record<SavePose, { base: number; perPoint: number }>,
    /**
     * What a save does with the puck (rebounds.ts, Task 8). Held: freeze[pose] less heldPerSpeed per m/s over heldFrom,
     * less heldScreened, less heldTipped. Of the rest, steered: steered.base + steered.perPoint * (reboundControl - 50),
     * less steered.tipped; the rest leave a rebound. A steered puck goes 6 to 9 m/s toward the corner on the side it came
     * to, 55 to 80 degrees off straight out. A rebound (Task 8 review, Important 2: it depends on the save, the shot and
     * the goalie) leaves at the shot's speed times speedShare (base less perPoint * reboundControl, within [min, max])
     * times poseSpeed[pose] (a pad or a blocker gives it back livelier than the chest or the glove), kept within `speed`
     * (2.5 to 6 m/s); its direction is `reflect` of the shot's reflected line off straight out, turned blockerTurn (a
     * blocker save) or padTurn (a pad save) further toward the side it met him on, a chest or glove save dropping it in
     * front, plus a normal error of spread.base + spread.perPoint * (100 - reboundControl) rad, all within maxAngle.base +
     * maxAngle.perPoint * (100 - reboundControl) rad of straight out. He shows holding the puck for coverSeconds.
     */
    rebound: {
      heldFrom: 25, heldPerSpeed: 0.004, heldScreened: 0.08, heldTipped: 0.12,
      steered: { base: 0.3, perPoint: 0.005, tipped: 0.1 },
      steeredSpeed: [6, 9] as [number, number],
      steeredAngle: [(55 * Math.PI) / 180, (80 * Math.PI) / 180] as [number, number],
      speed: [2.5, 6] as [number, number],
      speedShare: { base: 0.18, perPoint: 0.0012, min: 0.06, max: 0.3 },
      poseSpeed: { glove: 0.5, blocker: 1, pad: 1, butterfly: 0.7 } as Record<SavePose, number>,
      reflect: 0.5, blockerTurn: 0.5, padTurn: 0.3,
      spread: { base: 0.15, perPoint: 0.006 },
      maxAngle: { base: (35 * Math.PI) / 180, perPoint: (0.3 * Math.PI) / 180 },
      coverSeconds: 1.2,
    },
  },

  /** A shot released within windowSeconds of a save on that net is a rebound shot (Task 8, rebounds.ts). */
  rebound: { windowSeconds: 3 },
  /**
   * Tips in front (tips.ts, Task 8): chance base + perPoint * (hand-eye - 50); a shot below maxZ (m) from minDistance (m)
   * out, an attacker's blade within reach (m) of its path; turned by gauss * turn (rad), vz changed by gauss * lift (m/s),
   * keeping `keep` of its speed.
   */
  tip: { base: 0.22, perPoint: 0.004, reach: 0.9, maxZ: 1.2, minDistance: 9, turn: 0.12, lift: 2.5, keep: 0.85, netRange: 4.5 },
  /**
   * Hand-eye (attribute changes, Task 2): meeting a moving puck with the stick, every effect neutral at `neutral` (70).
   * tip: the tip chance's composite (tips.ts). hardPass: taking a pass, the pace penalty (each m/s over 12, passing.ts
   * receiveChance) times 1 + hardPass * (neutral - handEye). oneTimer: a one-timer's spread (actions.ts spreadOf) times
   * 1 + oneTimer * (neutral - handEye). air: the chance to knock a hard clear down (actions.ts knockChance) times
   * 1 + air * (handEye - neutral). attributes.ts handEyeFactor / handEyeChance. oneTimerRef (m): the distance, unpressured,
   * at which valuation turns a one-timer's hand-eye factor into slap accuracy points (actions.ts oneTimerAccuracy; final
   * review I2, 2026-12-05: a reference, not a tuned number).
   */
  handEye: { tip: { handEye: 0.7, iq: 0.3 }, hardPass: 0.01, oneTimer: 0.004, air: 0.005, neutral: 70, oneTimerRef: 10 },

  /**
   * Shot blocks (goalie.ts): below maxZ (m), by a defender within path (m) of its path, more than clearOfShooter (m) from
   * the shooter; chance base + perPoint * shotBlocking + perHabit * (his block habit - 0.5) (Task 12 close-out: how
   * willing he is to get in front of it; 0.5, the default, changes nothing).
   */
  block: {
    // Task 13 (re-tune): base 0.40 -> 0.55: with fewer attempts, blocks fell to 7.6 a team (band 8 to 12); 8.7 now.
    maxZ: 1.1, path: 0.55, clearOfShooter: 1.5, base: 0.55, perPoint: 0.004, perHabit: 0.2,
    /** A blocked puck stops at the blocker and keeps this share of its speed, turned by up to `spread` (rad) either side of straight back. */
    keep: [0.1, 0.3] as [number, number],
    spread: 1.2,
  },

  /** Poke checks (contests/poke-check.ts). */
  poke: {
    /** A defender this close (m) to the puck (on the carrier's blade) and at least minReach from it, in front of the carrier or beside him, pokes at it... */
    triggerRange: 1.6,
    /** ...where "beside" reaches this far behind square: the cosine of the angle off the carrier's facing is at least this... */
    frontCos: -0.2,
    /** ...when he makes up his mind to (a draw against pokeAttemptChance), which he does at most once per this many seconds. */
    cooldownSeconds: 1.5,
    /** Attempt chance: attemptBase + attemptPerPoint * (stickChecking - 50), within [0.03, 0.97]. */
    attemptBase: 0.12,
    attemptPerPoint: 0.004,
    /**
     * Task 9: the checker reaches from a stick length: while the stick goes out he makes for the point standOff (m) from the
     * puck on his side of it, facing it; at the end of the reach he pokes only from minReach to stickReach (m) from the puck
     * (closer, he is on top of it; further, the stick cannot get there): else the contest ends with no result.
     */
    standOff: 1.5,
    minReach: 0.9,
    stickReach: 1.9,
    /** The carrier is favoured by this many rating points. */
    carrierEdge: 12,
    /** A won poke check gives the checker the puck this often; otherwise it is knocked loose. */
    takeShare: 0.5,
    /** A failed poke leaves the checker beaten with this chance at an even contest, scaled by 2 * (1 - his win chance). */
    beatenChance: 0.15,
    /** A knocked-loose puck leaves at this speed range (m/s), away from the checker, plus half the carrier's velocity. */
    looseSpeed: [3, 6] as [number, number],
    looseSpread: 0.8,
    stick: { stickChecking: 0.6, defensivePositioning: 0.25, iq: 0.15 } as SkaterWeights,
    hands: { puckHandling: 0.6, poise: 0.25, balance: 0.15 } as SkaterWeights,
    /**
     * Contact and flow, Task 11: a checker beaten by the carrier (he lunged and missed) loses this much balance
     * (BodyState.bal), and the contest ends there. The spec's 0.3 (fix round 2: the round-1 ruling of 0.8, chosen to cut
     * his speed at once, cost 4.4 falls a game and was reversed). From full balance he stays above TUNING.body.steady:
     * he is off balance, and the next knock takes him off his edges sooner.
     */
    lungeBal: 0.3,
  },

  /**
   * Finishing a check (contact and flow, Task 8: check.ts). A hit is a decision plus the contact (contact.ts); the hit
   * contest, its stages and degrees are gone.
   */
  check: {
    /** As TUNING.hit was: he thinks about it on a man with the puck (or rid of it under releaseWindowSeconds ago) within triggerRange m whom he closes on faster than minClosing, once per decideSeconds. */
    triggerRange: 1.8, minClosing: 7.2 * SPEED_SCALE, releaseWindowSeconds: 0.3, decideSeconds: 10,
    /** He aims this far (m) through the man. Finishing it he drives for driveSeconds after contact with driveForce times his push. */
    through: 1.5, driveSeconds: 0.2, driveForce: 1.5,
    /** A finished check whose impulse is at least this (kg m/s) is a hit. `degree` on its event: knockdown if the man fell, stagger from this balance lost, else bump. */
    hitImpulse: 220, staggerFrom: 0.35,
    /**
     * Fix round 1 (controller ruling 2): a finished check delivers more than two men bumping. The balance the man hit
     * loses (physical, before the draw) is times 1 + deliver * clamp01(checker rating / 100) * c / (c + deliverSpeed), c
     * the checker's own speed into him (m/s) (contact.ts deliveryOf). Fix round 2 (controller ruling, replacing a draw
     * offset): throwing himself into it the checker risks his own feet, his own balance lost times 1 + expose * c /
     * (c + deliverSpeed) (exposureOf). Continuous; no draw. Fitted to check.test.ts (lands 65-90% / 10-45%, put down
     * under 12% / over 50%) and play.test.ts (hits, knockdown share, bins, stronger man, puck loss by thirds).
     */
    deliver: 2, deliverSpeed: 3, expose: 3,
  },

  /** Board battles (contests/board-battle.ts). */
  boardBattle: {
    /** Trigger: the puck this close (m) to the boards, slower than this (m/s), with a skater of each team this close (m) to it. */
    triggerBoards: 1.2,
    triggerSpeed: 6,
    triggerRange: 2,
    /** With nobody pinned, this many dig rounds without a side winning two in a row traps the puck. */
    digMaxRounds: 2,
    /** Rating points: first man in, a pinned man digging (against him), a supporting teammate; mass difference (kg) per point. */
    firstEdge: 6,
    pinnedEdge: 10,
    supportEdge: 8,
    massPerPoint: 4,
    /** A free teammate this close (m) to the spot joins as his side's support. */
    supportRange: 2.5,
    /**
     * Task 9: a supporting player stands supportOff (m) from the spot toward his own net, at least supportBoards (m) off the
     * boards (rink.ts supportSpot); the winner of a clean win is steered comeAway (m) further off the boards with it while
     * the battle resolves; a win by support is passed to the supporter at passSpeed (m/s).
     */
    supportOff: 2,
    supportBoards: 1.2,
    comeAway: 1.2,
    passSpeed: [6, 8] as [number, number],
    /** The winner comes away with it clean this often; otherwise it squirts along the boards at squirtSpeed m/s. */
    cleanShare: 0.75,
    squirtSpeed: [2, 4] as [number, number],
    /** Afterwards nobody in it starts another board battle for this long (s), and the loser does not poke at once. */
    cooldownSeconds: 2.5,
    loserPokeCooldown: 1,
    /** A carrier pulled into a battle shields the puck: his rating (protect) against the other man's (strip), plus this edge. */
    protectEdge: -3,
    protect: { strength: 0.35, puckHandling: 0.35, balance: 0.3 } as SkaterWeights,
    strip: { stickChecking: 0.4, strength: 0.35, compete: 0.25 } as SkaterWeights,
    pin: { strength: 0.45, balance: 0.3, compete: 0.25 } as SkaterWeights,
    dig: { stickChecking: 0.35, puckHandling: 0.3, compete: 0.2, agility: 0.15 } as SkaterWeights,
    /**
     * Stage lengths (s; contact and flow, Task 11: shorter, the design's call): `protect` (a carried puck) lasts protect;
     * `arrive` arrive[0] to [1]; `pin` pin[0] to [1]; each dig round digRound[0] to [1] and the dig at least digMin;
     * `resolve` (the hand-over) resolve. Were 0.5, [0.3, 0.8], [0.8, 1.6], [0.5, 0.62], 1 and 0.3.
     */
    stages: { protect: 0.3, arrive: [0.2, 0.5] as [number, number], pin: [0.6, 1.2] as [number, number], digRound: [0.4, 0.5] as [number, number], digMin: 0.5, resolve: 0.15 },
  },

  /** Net-front battles (contests/net-front.ts). */
  netFront: {
    /** Trigger: an attacking forward this close (m) to his net-front spot, with a defender this close (m) to him. */
    spotRange: 1.5,
    triggerRange: 1.5,
    /** Neither may start another for this long (s) after one ends. */
    cooldownSeconds: 1,
    massPerPoint: 4,
    body: { strength: 0.4, balance: 0.3, compete: 0.3 } as SkaterWeights,
    /** The round comes after roundSeconds of jostling (Task 11: was 1.2); what it wins (the screen, or the tie-up) lasts effectSeconds. */
    roundSeconds: 0.8,
    effectSeconds: 1.2,
  },

  /** Loose-puck races (contests/loose-race.ts). */
  looseRace: {
    /** Trigger: a loose puck slower than this (m/s), more than this far (m) from the boards, ... */
    maxPuckSpeed: 12,
    boardsClear: 1.2,
    /** ...that each side's first man would reach within raceWindow s of the other's, both within raceHorizon s. */
    raceWindow: 0.4 / SPEED_SCALE,
    raceHorizon: 1.5 / SPEED_SCALE,
    /** Rating points per second of arrival-time difference (Task 13b: the three times scaled by SPEED_SCALE, the same distances). */
    edgePerSecond: 130 * SPEED_SCALE,
    /** Each man gives up this much of his winning chance to a bounce off both sticks, which nobody gets (see raceChances). */
    bounceBand: 0.08,
    /** The man who won the last net-front round has this edge for the rebound. */
    reboundEdge: 10,
    /** Neither racer may start another race for this long (s). */
    cooldownSeconds: 0.8,
    race: { compete: 0.4, agility: 0.3, balance: 0.3 } as SkaterWeights,
  },

  /**
   * Box-score takeaways and giveaways (turnovers.ts): a clean turnover counts once the winning side has kept the puck
   * keepSeconds; a pass picked off from a passer under less than unforcedPressure (0..1, see pressureOn) is a giveaway.
   */
  boxScore: { keepSeconds: 2, unforcedPressure: 0.5, controlSeconds: 2.5 },

  /** Faceoffs (faceoff.ts): the centres' rating difference is scaled by edgeScale before winProb. */
  faceoff: {
    edgeScale: 0.5,
    /**
     * Lining up (faceoff.ts): within faceWithin (m) of his spot he turns to his line-up facing (toward a point faceAhead m
     * along it; squared up, skating.ts Drive.squareWithin); he sprints to it from further than sprintFrom (m).
     */
    lineup: { faceWithin: 1.5, faceAhead: 10, sprintFrom: 20 },
  },

  /** Scoring (goalie.ts): a teammate's touch earns an assist only if he had the puck within this long (s) of the goal. */
  scoring: { assistWindowSeconds: 10 },

  /**
   * Engagements (engagements.ts, Task 10): two opponents whose bodies come within `contact` (m, beyond their radii) battle
   * for position, when they meet at under maxRelSpeed (m/s; Task 13b: times SPEED_SCALE) one against the other (faster, they glance off or it is a hit);
   * coming together ties each up by startTie (so getting loose takes two draws won in a row). One draw every
   * drawSeconds: the loser's tie rises by tieUp, the winner's falls by tieDown; two wins in a
   * row take inside position. A draw is winProb of the `weights` composite difference, plus mass difference / massPerPoint,
   * plus insideEdge for the man inside. A man's speed cap is times 1 - slow * his tie. It ends `released` beyond contact +
   * releaseGap (m); a man with tie freeAt or less whose target is over breakAway (m) from the other who wins a draw gets
   * loose. Near a net (the pair within netRange m of its centre) it is a box-out. Its event is emitted from eventSeconds.
   * A tied-up man's limits: pass reception x (1 - receive * tie), shot spread x (1 + spread * tie), shot value x (1 -
   * shootValue * tie), tip chance x (1 - tip * tie), loose-puck reach x (1 - reach * tie).
   */
  engage: {
    contact: 0.15, drawSeconds: 0.4, slow: 0.5, massPerPoint: 4, insideEdge: 5, tieUp: 0.3, tieDown: 0.2,
    weights: { strength: 0.35, balance: 0.3, compete: 0.35 },
    startTie: 0.3, maxRelSpeed: 2.4 * SPEED_SCALE, releaseGap: 1.0, freeAt: 0.15, breakAway: 3, netRange: 6, eventSeconds: 0.3,
    limits: { receive: 0.6, spread: 1, shootValue: 0.5, tip: 0.6, reach: 0.5 },
  },

  /**
   * Builder's constants moved here (Task 8b review, Minor 4; Task 13b): `pressure` is the pressure ramp (actions.ts
   * pressureOn, options.ts lookLeft): 0 with nobody within `from` m, 1 with an opponent `from - over` m off or closer;
   * clearedSpeed (m/s, bench.ts): the puck moving out of a team's zone this fast with nobody carrying lets it change;
   * stoppedPush (m, game.ts): how far a goalie's body may push a skater in one tick while play is stopped; protectOffLine
   * (m, brain.ts): a protecting carrier's target stays this far on the puck's side of a goal line; carryMin (m,
   * options.ts): a carry lane in the zone is offered only when its end is this far from him; checkerNear (m, passing.ts):
   * a passer's checker is an opponent this near the puck as he lets it go; faceNear (m, team-play.ts): the attacking
   * jobs that face the play do so only within this far of their spot.
   */
  builder: { pressure: { from: 5, over: 4 }, clearedSpeed: 3, stoppedPush: 0.4, protectOffLine: 0.6, carryMin: 2.5, checkerNear: 2.5, faceNear: 2 },

  /** Fatigue and line changes (bench.ts). */
  fatigue: {
    /**
     * Energy drain per second on the ice: fullDrain at full effort (top speed) for stamina 50, of which idleShare is
     * spent even standing still; times 1 + (50 - stamina) * staminaPerPoint.
     */
    fullDrain: 0.01,
    idleShare: 0.3,
    staminaPerPoint: 0.009,
    /** On the bench the gap to full energy keeps benchKeep of itself every benchSeconds s. */
    benchKeep: 0.2,
    benchSeconds: 90,
    /** On the ice while play is stopped, a skater recovers at this fraction of the bench rate. */
    stoppageRecovery: 0.5,
    /** A unit is due a change when its mean energy is below this. */
    tired: 0.45,
  },

  /**
   * Styles (styles.ts, Task 12). A generated skater has a secondary style with chance secondaryChance; his habits are
   * secondaryShare of the secondary's and the rest the primary's; his attributes take the primary's bias plus
   * secondaryBias of the secondary's. styleOf scores each style of his group by attrWeight of how well his attributes
   * match its bias (0.5 + the mean bias-weighted difference from his own mean / attrSpan, within 0 to 1) and the rest by
   * how well his habits match its habits (1 - the mean absolute difference); the next best is his secondary when its
   * score is at least secondaryWithin of the best. Task 13b: his declared style (his type's) is kept as primary unless
   * another scores keepMargin more (it flipped on a one-point change near a tie; 6.5% of generated skaters read as
   * another primary than their type). Task 14b (Task 13b review, Minor 11): the secondary has a margin too: the one his
   * habits were built with (styles.ts builtSecondary) is kept unless another scores keepMargin more, and shown while it
   * scores secondaryWithin - secondaryMargin of the primary; with none built in, another is shown only from
   * secondaryWithin + secondaryMargin.
   */
  styles: { secondaryChance: 0.6, secondaryShare: 1 / 3, secondaryBias: 0.5, attrWeight: 0.5, attrSpan: 40, secondaryWithin: 0.85, keepMargin: 0.05, secondaryMargin: 0.05 },

  /**
   * Badges (badges.ts, Task 12): each badge's one effect, small, read where the badge acts (one guarded line there).
   * Every chance it shades is clamped again ([0.1, 0.9] through winProb for contests, [0.03, 0.97] otherwise).
   */
  badges: {
    /** Heavy Slapshot: a slapshot's speed times this. */
    heavySlapSpeed: 1.08,
    /** One-Timer: a one-timer's spread times this instead of TUNING.shot.types.oneTimer.spread. */
    oneTimerSpread: 0.8,
    /** Quick Release: pressure counts this share in his shot spread; the goalie's reaction time to his shot times reaction. */
    quickReleasePressure: 0.6, quickReleaseReaction: 0.9,
    /** Net-Front Finisher: tip chance plus tip; spread on a rebound shot times reboundSpread. */
    finisherTip: 0.08, finisherReboundSpread: 0.85,
    /** Tip (attribute changes, Task 3): tip chance plus this (the Finisher's size; a man with both gets both, inside the clamp). */
    tipBadge: 0.08,
    /** Burner: top speed times this. */
    burnerSpeed: 1.03,
    /** Elusive: carve times carve; the poke checker's carrier edge (TUNING.poke.carrierEdge) plus pokeEdge against him. */
    elusiveCarve: 1.1, elusivePokeEdge: 4,
    /** Tireless: energy drain times this. */
    tirelessDrain: 0.85,
    /** Playmaker's Vision: sees this many more pass options; the error of his read of an option times readError. */
    visionExtraPasses: 1, visionReadError: 0.7,
    /** Stickhandler: rating points in a poke check's hands rating. */
    stickhandlerHands: 5,
    /** Breakout Passer: passes from his own zone: direction error times error, forehand range plus range (m). */
    breakoutError: 0.75, breakoutRange: 5,
    /** Shot Blocker: block chance plus this. */
    // Task 13 (re-tune): 0.08 -> 0.095, kept a small real effect (badges.test 1.1 to 1.5 times) with block.base 0.55.
    shotBlockerChance: 0.095,
    /** Stick Checker: rating points in a poke check's stick rating; stick-in-lane interception factor (TUNING.pass.stickFactor 1.5). */
    stickCheckerStick: 5, stickCheckerLaneFactor: 1.7,
    /** Big Hitter: rating points as the checker in a contact (contact.ts; Task 8: the hit-degree bonus went with the degrees). */
    bigHitterRating: 5,
    /** Shutdown: poke (stick) and strip rating points against the man he marks; his cover gap is this much tighter (m). */
    shutdownRating: 4, shutdownGap: 0.3,
    /** Board Battler: rating points in a board battle's pin and dig draws. */
    boardBattlerRating: 5,
    /** Net-Front Presence: net-front body rating points; engagement rating points within netRange (m) of a net. */
    netFrontBody: 6, netFrontEngage: 4, netFrontRange: 5,
    /** Faceoff Specialist: faceoffs rating points. */
    faceoffRating: 5,
    /** Rebound Control (goalie): held and steered chances plus this each. */
    reboundControlShare: 0.06,
    /** Glove Hand (goalie): save log-odds on his catching side above gloveHeight (m); held chance on a glove save. */
    gloveSave: 0.25, gloveHeight: 0.5, gloveHeld: 0.08,
    /**
     * What the carrier's valuation sees of the shot badges (options.ts shotBadgeFactor; Task 12 close-out): each is the
     * lift in the chance a shot scores measured from executed shots against a 70 goalie (20,000 paired shots each, 70
     * shooters): a one-timer from the slot 1.053; a slapshot from the point 1.081; a wrist shot with a checker 1.2 m off
     * (pressure about 1) 1.136, so quickRelease is per unit of pressure; a rebound shot from 5 m 1.003 (from that close the
     * spread barely matters); a wrist shot from the point with a Net-Front Finisher screening 1.087 (his tips 6.7% -> 9.7%).
     * Task 13b, re-measured with real shot speeds and the screen as a share of sight (test/badge-lab.ts, 40,000 paired
     * shots each): one-timer 1.048, slapshot 1.074, Quick Release with nobody near 1.076 (the goalie's 0.9 reaction: it
     * was valued 1) and with a checker 1.2 m off (pressure 0.95) 1.098, so quickReleaseCalm * (1 + quickRelease *
     * pressure) with 1.08 and 0.02; rebound 1.006; Net-Front Finisher screening 1.185 (a screen now hides more of the
     * shot, so his tips count for more). Re-measured by test/valuation-calibration.test.ts.
     */
    value: { oneTimer: 1.05, heavySlap: 1.08, quickReleaseCalm: 1.06, quickRelease: 0.02, finisherRebound: 1.0, finisherScreen: 1.15 },
  },

  /**
   * Special-teams units (penalties round, Task 2; units.ts unitsFor), hand-set, not fitted. The coach ranks his dressed
   * forwards and defencemen for each kind by a rating, each the weights below over the player's attributes divided by
   * their sum: the power play by shooting, passing, vision, hands and sense; the kill by defensive positioning, stick
   * and shot blocking, sense, stamina, speed and discipline; the 3-on-3 trios by an overall of skating, hands, sense and
   * defence. `shiftSeconds`: how long a unit of each kind stays on before the next of its kind (as tactics.shiftSeconds
   * for a line; half of it at a stoppage).
   */
  units: {
    powerPlay: { wristAccuracy: 3, wristPower: 1, slapAccuracy: 1, slapPower: 1, passing: 3, vision: 2, puckHandling: 2, handEye: 1, iq: 2 } as SkaterWeights,
    penaltyKill: { defensivePositioning: 3, stickChecking: 2, shotBlocking: 2, iq: 1, stamina: 1, speed: 1, discipline: 1 } as SkaterWeights,
    overall: {
      speed: 2, acceleration: 1, agility: 1, puckHandling: 2, passing: 2, vision: 1, iq: 2, wristAccuracy: 1, wristPower: 1,
      defensivePositioning: 2, stickChecking: 1, compete: 1, stamina: 1,
    } as SkaterWeights,
    shiftSeconds: { powerPlay: 60, penaltyKill: 40, overtime: 40 },
  },

  /**
   * The penalty box (penalties round, Task 2; strength.ts). `door`: where a man leaves the box, on his bench side of the
   * rink at the red line (home at -x, away at +x; the bench doors are at x -7 and 7 on the same boards).
   */
  box: { door: { x: 1.5, y: -12.2 } },

  /**
   * Penalties (penalties round, Task 4; penalties.ts). A penalty is a second outcome of an action the engine already
   * resolves: each PenaltySource has a base chance per time that action happens, and foulChance is
   * strictness * base * the offender's terms (each a factor round 1, none below 0.1):
   * - discipline: 1 + discipline * (50 - his discipline) / 50 (the main term; the first use of the rating);
   * - aggression (the hit rows only): 1 + aggression * (his aggression - 50) / 50;
   * - tired: 1 + tired * (1 - his energy);
   * - beaten: 1 + beaten * how beaten he was (0 to 1: reaching from behind, losing the round, how late the hit);
   * - poise: 1 + poise * the threat near his own net (0 to 1) * (100 - his poise) / 100.
   * `strictness` is the referee's one number [owner]: 0 calls nothing at all (no draw is made, no delay of game). `calls`:
   * the calls each source gives, by weight (callFor); `doubleMinorHighStick` is the share of high sticks that are 4
   * minutes. `cost`: what a penalty costs the offender's team (goals against over a kill); a check, hit, pin or hard clear
   * that risks one is valued with foulChance * cost * the weight of the moment (1, or `lateClose` in a close third period:
   * team-play.ts scoreMargin, as sitBack reads it). Hand-set for a working start (Task 4: 2 to 4 power plays a team a
   * game); Task 10 fits them. `glassOut`: the share of hard clears off the glass (and of flipped ones) fired from his own
   * zone that leave the rink over the glass (a delay of game: always called). Hand-set, not measured: the 100-game run of
   * Task 4 measured about 0.028 off the glass (0.04 of 1.44 a game) and 0.0011 flipped (0.01 of 8.89), before fix round 1
   * stopped calling a clear blocked or deflected on its way out; Task 10 fits them. Read only above strictness 0.
   */
  penalties: {
    strictness: 1,
    base: { pokeBeaten: 0.07, pokeBehind: 0.0125, stickLift: 0.0075, hitBoards: 0.07, hitLate: 0.057, hitHigh: 0.015, pin: 0.03, netFront: 0.004 } as Record<PenaltySource, number>,
    discipline: 0.8, aggression: 0.5, tired: 1, beaten: 1.5, poise: 1,
    doubleMinorHighStick: 0.25,
    cost: 0.2,
    lateClose: 1.5,
    glassOut: { glass: 0.015, flip: 0.002 },
    calls: {
      pokeBeaten: { tripping: 0.7, hooking: 0.3 },
      pokeBehind: { hooking: 0.5, tripping: 0.3, slashing: 0.2 },
      stickLift: { hooking: 0.4, slashing: 0.4, highSticking: 0.2 },
      hitBoards: { boarding: 1 },
      hitLate: { interference: 1 },
      hitHigh: { roughing: 1 },
      pin: { holding: 1 },
      netFront: { crossChecking: 0.5, slashing: 0.3, interference: 0.2 },
    } as Record<PenaltySource, Partial<Record<PenaltyCall, number>>>,
  },
});

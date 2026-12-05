# Attributes: wrist and slap shooting, hand-eye, durability, the Tip badge

Owner, 2026-12-05: "can we split the shooting into wrist shot and slap shot accuracy and power? maybe add handeye attribute, good for things like receiving hard passes or tips? maybe change injury proneness to a different name, like durability or something. maybe add a Tip badge as well."

Done before the real NHL players are rated, so ratings are made once, for the final list. Choices marked **[my call]** are Claude's and are reworked if the owner dislikes them.

## 1. The attribute list

Removed: `shootingAccuracy`, `shootingPower`, `injuryProneness`.
Added: `wristAccuracy`, `wristPower`, `slapAccuracy`, `slapPower`, `handEye`, `durability`.
The list goes from 24 to 27 skater attributes. Order **[my call]**: the four shooting ratings first (wristAccuracy, wristPower, slapAccuracy, slapPower), the rest in their present order, `handEye` after `puckHandling`, `durability` last where `injuryProneness` was. Goalie attributes do not change.

## 2. Which shot reads which rating

| Shot kind | Accuracy | Power |
|---|---|---|
| wrist (also stands in for a snap shot) | wristAccuracy | wristPower |
| backhand | wristAccuracy | wristPower (times the backhand factor, as now) |
| slap | slapAccuracy | slapPower |
| oneTimer | slapAccuracy | slapPower |
| wraparound | none, as now | none, as now |

- No new shot kind is added: there is no `snap` kind in the engine and none is needed for the ratings to mean something **[my call]**.
- Every place that executes a shot reads the rating of the kind being taken (spread, speed, aim reach, wild-miss chance).
- Valuation matches execution: every place that values a shot uses the kind that would be taken. The shooter's own shot: the kind `shotTypeFor` would pick now. A pass valued for the receiver's shot: slap ratings if the pass would be a one-timer pass, else wrist. The shot at the end of a breakaway carry: wrist. The shot's aftermath (`shotAfter`) uses the kind's own speed and accuracy.
  - *Changed 2026-12-05 (final review I1):* "else wrist" and "breakaway carry: wrist" are replaced by **the kind that would be taken**. One helper in `actions.ts`, `shotKindAt(distance, pressure, oneTimer)`, gives it (one-timer if the pass is a one-timer pass; slap from `slapFrom` m or more under `slapPressure`; else wrist), and `shotTypeFor` itself calls it, so execution and valuation cannot drift apart. A pass receiver's shot is valued by the kind he would take at his spot (his distance, and the pressure his space implies, as `lookLeft` maps it); the shot at the end of any carry lane by the kind he would take at the lane's end. A D-to-D pass along the blue line is no one-timer, and the man receiving it, 11 m or more out and unpressured, would take a slapshot: it is valued with his slap ratings.
- A hard clear reads `slapPower`; the team-level "point shots" tactic reads the defencemen's mean `slapPower` **[my call]**.
- Badges: Heavy Slapshot needs `slapPower` 88; One-Timer needs `slapAccuracy` 85 (and the shoot habit as now); Quick Release needs `wristAccuracy` 88 (and poise as now).

## 3. Hand-eye

A rating for meeting a moving puck with the stick. Every effect is neutral at 70, so a player rated 70 plays as he does today.

- **Tips.** The tip chance's hand-eye composite becomes `handEye` 0.7 and `iq` 0.3 **[my call]** (it was puck handling 0.5, shooting accuracy 0.3, iq 0.2).
- **Taking a pass.** The per-point term reads the mean of `puckHandling` and `handEye`. The penalty for a hard pass (each m/s over 12) is scaled by hand-eye: 30% smaller at 100, 30% larger at 40, linear through 70 **[my call]**.
- **One-timer contact.** A one-timer's spread is scaled by hand-eye: 0.4% per point either side of 70 **[my call]**.
- **Pucks in the air.** The chance to knock down a hard clear in the air is scaled by hand-eye: 0.5% per point either side of 70 **[my call]**.
- Valuation reads the same functions, so it follows.
  - *Changed 2026-12-05 (final review I2):* for the one-timer it did not: the shot's valuation read only accuracy and power. It now reads an effective slap accuracy (`actions.ts oneTimerAccuracy`): the accuracy whose spread at a reference distance (`TUNING.handEye.oneTimerRef`, 10 m, unpressured) equals his hand-eye-scaled one-timer spread. The shooter's own one-timer and the pass to a one-timer receiver are valued with it.

## 4. Durability

`injuryProneness` is renamed `durability` and the scale is turned over: high is good. Nothing reads it yet (there are no injuries); the injury model, when built, reads it this way.

## 5. The Tip badge

- Name: `Tip` **[my call: the owner's word]**. Earned with `handEye` 88 and the net-front habit at 0.5 or more **[my call]**.
- Effect: +0.08 on the tip chance (the same size as Net-Front Finisher's tip bonus; a player with both gets both, inside the usual clamp). Valuation mirrors it wherever the Finisher's tip bonus is valued.
  - *Changed 2026-12-05 (final review I3):* the screener's lift on a screened point shot is read from his tip chance (`tips.ts tipChance`, the function play draws against), not from his badges alone: `1 + (finisherScreen - 1) / finisherTip * (tipChance(screener) - tip chance of an all-70 man)`. An all-70 Finisher keeps 1.15, a Tip man the same, a man with both is additive as in play, and the lift follows hand-eye with no valued step at 88 beyond the badge's own +0.08.
- The catalogue grows from 19 to 20 badges; a player still carries at most four.

## 6. Generated players and styles

- The generator gives every new attribute a value as it does the others (overall, plus the style's bias, plus noise).
- Style biases that named the old shooting ratings name the new ones **[my call]**: Sniper wrist accuracy +18, wrist power +12, slap accuracy +10, slap power +8, hand-eye +5; Playmaker wrist power -5, slap power -5, hand-eye +4; Power Forward hand-eye +5; the shoot-first defenceman slap power +14, slap accuracy +8, wrist accuracy +4; every other bias that named shooting accuracy or power applies the same number to both the wrist and the slap rating.
- Style scoring uses the mean over the list; the list changing may move a few generated players between styles. That is accepted.
  - *Changed 2026-12-05 (final review M10):* the mean leaves out `durability`, which is not a skill.

## 7. What this does to the numbers

Play changes a little (ratings differ per player; hand-eye is a new source of difference), so the golden games are re-pinned. No re-tune is done here: the penalties round re-tunes next. The check is a 300-game scorecard: goals, shots, save percentage, passes completed and tips per game stay inside their bands, or the task reports which moved. The known-red list (`packages/engine/test/KNOWN-RED.md`) is updated with what moved; no bar is changed by a builder.

## 8. Out of scope

Injuries; a snap-shot kind; ratings for real players (the playable-season stage); showing ratings anywhere (the tables page).

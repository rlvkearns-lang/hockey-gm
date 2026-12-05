# Known-red engine tests

These tests are red at the head of branch `engine-contact-and-flow` and are carried to the penalties round's re-tune by controller rulings (R13.1 to R13.14, RF.1; the ledger is `.superpowers/sdd/2026-12-04-contact-and-flow/progress.md`). Builders are not to change their bars or measures to make them green; the re-tune takes them as part of its work. A red test that is not in this file is a defect.

Readings are from the Task 13 report's final red list (`.superpowers/sdd/2026-12-04-contact-and-flow/task-13-report.md`, "Fix round 2 (review)"), with the fast suite re-run after the final review fixes.

## Fast suite (`npm -w packages/engine run test`): nine red

| File | Test | Reading | Bar | Ruling |
| --- | --- | --- | --- | --- |
| `bench.test.ts` | tired legs are slower in the game | 8.937 | under 8.854 | Knife-edge, carried (progress.md, Task 13 "remaining knife-edge reds"; R13.1 to R13.14 carry) |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: forecheck passive | 0.157 | under 0.15 | Knife-edge, carried (Task 13 note above); worsened a little by R13.13 |
| `certainty-fast.test.ts` | tactics shade, they never decide: zoneEntry carry | 0.1524 | under 0.15 | R13.13 (new red from hold.pressure 0.12, converged fit stands) |
| `options.test.ts` | pressured down low he does not just protect: shoot 1.5% to 15% | 0.0135 | over 0.015 | R13.14 (moved by the fitted blocked after-share, 23c7c2e; red at task base) |
| `play.test.ts` | A1: real effort: bursts over 22 mph | 10.125 | under 10 | R13.9 (breakaway chasers; the 20 mph clause is green) and R13.13 (failing clause moved) |
| `play.test.ts` | A3: the pick stays a draw: the cap binds | 0.168 | under 0.15 | R13.14 (fitted term stands; red at task base) |
| `play.test.ts` | A3: the carrier decides at most 3,200 times a game | 3,730 | at most 3,200 | R13.14 (needs look cadence; red at task base) |
| `play.test.ts` | icing is called 4 to 12 times a game (seeds 1-16) | 3.75 | at least 4 | Knife-edge, carried (Task 13 note above) |
| `faceoff.test.ts` | at every drop of a game the two centres are within 10 degrees of square (seeds 4 and 5) | 0.2236 rad (12.8 degrees) | under 10 degrees | R13.13 (one drop of 135; the line-up rule is not broken) |

## perf (`npx vitest run test/perf.test.ts`, run on its own)

Not in the fast suite count above. The wall-clock clause (best of five games under 2,500 ms) is red on a 4-core cloud machine (2.4 to 2.9 s readings) and is accepted (R13.1). The ratio clause is the gate: five games' CPU against the reference workload, baseline 8.58 with 25% tolerance, so under 10.7. The ratio is asserted first, so a real slowdown turns the test red for its own reason; read the failure message to tell which clause failed. Last ratio readings 8.2 to 8.7.

## Slow suite (`npm run test:calibration`): fourteen red

Readings are from the Task 13 fix round 2 slow run (not re-run for this file; no play changed since).

| File | Test | Reading | Bar | Ruling |
| --- | --- | --- | --- | --- |
| `calibration.test.ts` | shots, rebounds and the zone: attemptsPerOzonePossession | 0.2686 | at least 0.30 | Known out, penalties round (progress.md, Task 13 carries) |
| `calibration.test.ts` | a game runs within budget | 2,744 ms | under 2.5 s | R13.1 (wall clock on worker threads; speed is the playable-season step's job) |
| `calibration.test.ts` | style parity: hit, Power Forward over Speedster | 0.767 of 253 | at most 0.75 | R13.13 (new from hold.pressure 0.12) |
| `calibration.test.ts` | no freak scores: few 0-0 games | 18 in 1,000 | at most 15 | R13.8 (bar moved 5 to 15), made red by R13.13; heavy tails are RF.1 / review I5 |
| `valuation-calibration.test.ts` | goal chance by distance | first failing band 0-5 m: ratio 0.54 (measured 0.051 of 468, valued 0.094) | ratio 0.8 to 1.25 in each band | R13.11 (V.goal x0.82 and shotDistanceScale refit first in the re-tune; RF.1) |
| `valuation-calibration.test.ts` | contact: the valued chance to keep the puck through contact is within 0.06 of the share who kept it in each band (low band) | 84 cases | at least 150 | Carried reds after Task 10; R13.1 to R13.14 carry |
| `valuation-calibration.test.ts` | low-to-high pass | valued 0.636 v completed 0.753 of 1,532 | within 0.06 | Held `pass.fit` refit (progress.md "pass.fit stays held"; RF.1) |
| `tactics-defence.test.ts` | against a carrier behind the net a pressure team chases | 0.663 | at least 0.671 | Knife-edge, carried (Task 13 note) |
| `tactics-defence.test.ts` | a pressure team presses the carrier in its zone more than a collapse team | 1.260 | over 1.302 | R13.13 (new from hold.pressure 0.12) |
| `tactics-slow.test.ts` | cycle team low support (tactics-slow) | 0.6546 | over 0.6631 | Knife-edge, carried (Task 13 note) |
| `certainty-entry.test.ts` | zoneEntry carry (six pairs) | 0.1539 | under 0.15 | Knife-edge, carried; same mechanism as the fast red above |
| `certainty-jobs.test.ts` | forecheck passive (six pairs) | 0.1668 | under 0.15 | Knife-edge, carried; same mechanism as the fast red above |
| `certainty-jobs.test.ts` | pinch often | 0.1501 | under 0.15 | R13.13 (new from hold.pressure 0.12) |
| `look-interval.test.ts` | A3: halving or doubling the look interval changes shots and passes a game by under 10% | 0.149 | under 0.10 | R13.13 (read 0.1035 once before; new from hold.pressure 0.12) |

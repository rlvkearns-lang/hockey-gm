# Known-red engine tests

These tests are red at the head of branch `attributes-shots-handeye` (the attribute changes: wrist and slap shooting, hand-eye, durability, the Tip badge) and are carried to the penalties round's re-tune. Builders are not to change their bars or measures to make them green; the re-tune takes them as part of its work. A red test that is not in this file is a defect.

Each line is marked **carried** (in this file before the attribute changes, from the contact-and-flow rulings R13.1 to R13.14, RF.1; ledger `.superpowers/sdd/2026-12-04-contact-and-flow/progress.md`) or **new after the attribute changes** (red since that plan: controller ruling A1.1 for the Task 1 reds, and the Task 2 and Task 3 reports in `.superpowers/sdd/2026-12-05-attributes-shots-handeye/`). Nothing was tuned toward any bar and no bar or measure was changed.

Readings: fast suite from the Task 3 final run (2026-12-05, after the Tip badge and the golden re-pin); slow suite from the Task 3 run of `npm run test:calibration` at the same code.

## Fast suite (`npm -w packages/engine run test`): twelve red of 808

| File | Test | Reading | Bar | Status |
| --- | --- | --- | --- | --- |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: forecheck passive | 0.1752 | mean under 0.15 | carried (was 0.157) |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: forecheck aggressive | 0.150002 | mean under 0.15 | new after the attribute changes (A1.1, knife-edge) |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: defence pressure | 0.1565 | mean under 0.15 | new after the attribute changes (A1.1) |
| `certainty-fast.test.ts` | tactics shade, they never decide: zoneEntry carry | 0.1537 | mean under 0.15 | carried (was 0.1524) |
| `options.test.ts` | pressured down low he does not just protect: shoot 1.5% to 15% | 0.0135 | over 0.015 | carried (unchanged) |
| `play.test.ts` | A3: the pick stays a draw: the cap binds | 0.1552 | under 0.15 | carried (was 0.168) |
| `play.test.ts` | A3: the carrier decides at most 3,200 times a game | 3,681.7 | at most 3,200 | carried (was 3,730) |
| `play.test.ts` | A4: backhands are 5% to 20% of attempts (seeds 1-16) | 0.0494 | at least 0.05 | new after the attribute changes (Task 2 report, knife-edge) |
| `play.test.ts` | cherry picking: spells of 2 s a game (failing clause) | 25 | under 25 | new after the attribute changes (A1.1; was 26.6 at Task 1) |
| `play.test.ts` | cherry picking (information): any forward beyond the red line | 0.1911 | under 0.19 | new after the attribute changes (A1.1) |
| `tactics-play.test.ts` | a cycle team holds the zone longer than a rush team (8 games each) | 4.141 | over 4.267 | new after the attribute changes (Task 2 report) |
| `tactics-play.test.ts` | a point-shot team shoots more from the defence and from the point (8 games each) | 0.2810 | over 0.2879 | new after the attribute changes (Task 2 report) |

## perf (`npx vitest run test/perf.test.ts`, run on its own)

Not in the fast suite count above. The wall-clock clause (best of five games under 2,500 ms) is red on a 4-core cloud machine and is accepted (R13.1); last reading 2,686 ms. The ratio clause is the gate: five games' CPU against the reference workload, baseline 8.58 with 25% tolerance, so under 10.7. Last ratio reading 8.5. The ratio is asserted first, so a real slowdown turns the test red for its own reason; read the failure message to tell which clause failed.

## Slow suite (`npm run test:calibration`): seventeen red of 46

| File | Test | Reading | Bar | Status |
| --- | --- | --- | --- | --- |
| `calibration.test.ts` | shots, rebounds and the zone: attemptsPerOzonePossession | 0.2712 | at least 0.30 | carried (was 0.2686) |
| `calibration.test.ts` | a game runs within budget | 3,924 ms | under 2.5 s | carried (R13.1; was 2,744 ms, wall clock on worker threads) |
| `calibration.test.ts` | style parity: hit (failing pair now Power Forward over Playmaker) | 0.768 of 177 | at most 0.75 | carried (was Power Forward over Speedster 0.767 of 253) |
| `calibration.test.ts` | no freak scores: few 0-0 games | 16 in 1,000 | at most 15 | carried (was 18) |
| `valuation-calibration.test.ts` | goal chance by distance (first failing band 0-5 m) | ratio 0.72 (measured 0.068 of 383, valued 0.095) | ratio 0.8 to 1.25 in each band | carried (was 0.54) |
| `valuation-calibration.test.ts` | contact: valued keep chance within 0.06 of the share kept (low band) | 49 cases | at least 150 | carried (was 84) |
| `valuation-calibration.test.ts` | low-to-high pass | valued 0.623 v completed 0.722 of 1,415 | within 0.06 | carried (was 0.636 v 0.753) |
| `tactics-defence.test.ts` | against a carrier behind the net a pressure team chases (failing clause now: a collapse team chases under 0.3) | 0.349 | under 0.3 | carried (was the pressure team's 0.663 v at least 0.671) |
| `tactics-defence.test.ts` | a pressure team presses the carrier in its zone more than a collapse team | 1.160 | over 1.251 | carried (was 1.260 v over 1.302) |
| `tactics-slow.test.ts` | a cycle team has a man in low support more (six pairs) | 0.6612 | over 0.6659 | carried (was 0.6546 v 0.6631) |
| `certainty-entry.test.ts` | zoneEntry carry (six pairs) | 0.1643 | mean under 0.15 | carried (was 0.1539) |
| `certainty-entry.test.ts` | offence pointShots (six pairs) | 0.1519 | mean under 0.15 | new after the attribute changes |
| `certainty-entry.test.ts` | offence rush (six pairs; failing clause: one pair) | 0.1748 | every pair under 0.17 | new after the attribute changes |
| `certainty-jobs.test.ts` | forecheck passive (six pairs) | 0.1727 | mean under 0.15 | carried (was 0.1668) |
| `certainty-jobs.test.ts` | forecheck aggressive (six pairs) | 0.1513 | mean under 0.15 | new after the attribute changes |
| `certainty-jobs.test.ts` | defence pressure (six pairs) | 0.1530 | mean under 0.15 | new after the attribute changes |
| `certainty-jobs.test.ts` | pinch rarely (six pairs) | 0.1558 | mean under 0.15 | new after the attribute changes |

## In this file before the attribute changes, now green

- Fast: `bench.test.ts` tired legs are slower in the game (was 8.937 v under 8.854).
- Fast: `play.test.ts` A1: real effort: bursts over 22 mph (was 10.125 v under 10).
- Fast: `play.test.ts` icing is called 4 to 12 times a game (was 3.75 v at least 4).
- Fast: `faceoff.test.ts` at every drop the two centres are within 10 degrees of square, seeds 4 and 5 (was 12.8 degrees).
- Slow: `certainty-jobs.test.ts` pinch often (was 0.1501 v under 0.15).
- Slow: `look-interval.test.ts` A3: halving or doubling the look interval changes shots and passes a game by under 10% (was 0.149).

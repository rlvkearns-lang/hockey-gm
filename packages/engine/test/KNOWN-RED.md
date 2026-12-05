# Known-red engine tests

These tests are red at the head of branch `attributes-shots-handeye` (the attribute changes: wrist and slap shooting, hand-eye, durability, the Tip badge) and are carried to the penalties round's re-tune. Builders are not to change their bars or measures to make them green; the re-tune takes them as part of its work. A red test that is not in this file is a defect.

Each line is marked **carried** (in this file before the attribute changes, from the contact-and-flow rulings R13.1 to R13.14, RF.1; ledger `.superpowers/sdd/2026-12-04-contact-and-flow/progress.md`) or **new after the attribute changes** (red since that plan: controller ruling A1.1 for the Task 1 reds, and the Task 2 and Task 3 reports in `.superpowers/sdd/2026-12-05-attributes-shots-handeye/`). Nothing was tuned toward any bar and no bar or measure was changed.

Readings: fast suite from the penalties round's Task 4 run (before it: the final fix wave's eleven, read the same through Tasks 1 to 3); slow suite not re-run since Task 1 (Task 4 changes every game, so its readings are stale until the next slow run); slow suite from the penalties round's Task 1 run at f4f08d6 (identical to the base 982369e).

## Fast suite (`npm -w packages/engine run test`): twenty-one red of 887 (penalties round, Task 4)

**Task 4 (real penalties, 2026-12-05, at 1968bee).** Every game now has penalties called out of play, so every whole-game reading moves. Twenty-one red of 887 (twenty-four before the golden re-pin; the three golden games are green again after it). **Carried** means red in this table before Task 4 (its reading then, from the final fix wave and Tasks 1 to 3, in brackets); **new after Task 4** means green before it. Nothing was tuned toward any bar and no bar or measure was changed. Ten of the new reds are scenario tests (a forced penalty, a set piece, a bench rule or a seeded decision) that a real penalty or the hit decision's foul cost now reaches; the controller is to rule whether the existing 5-on-5 tests run with `strictness` 0 (Task 4 report).

| File | Test | Reading | Bar | Status |
| --- | --- | --- | --- | --- |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: forecheck passive | 0.1695 | mean under 0.15 | carried (was 0.1798) |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: forecheck aggressive | 0.1635 | mean under 0.15 | carried (was 0.1514) |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: defence pressure | 0.1574 | mean under 0.15 | new after Task 4 |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: pinch often | 0.1624 | mean under 0.15 | carried (was 0.1541) |
| `certainty-fast-jobs.test.ts` | tactics shade, they never decide: pinch rarely | 0.1557 | mean under 0.15 | carried (was 0.1570) |
| `certainty-fast.test.ts` | tactics shade, they never decide: zoneEntry carry | 0.1589 | mean under 0.15 | carried (was 0.1585) |
| `certainty-fast.test.ts` | tactics shade, they never decide: offence pointShots | 0.15038 | mean under 0.15 | new after Task 4 |
| `certainty-fast.test.ts` | tactics shade, they never decide: offence rush | 0.1594 | mean under 0.15 | carried (was 0.1552) |
| `options.test.ts` | pressured down low he does not just protect: shoot 1.5% to 15% | 0.0135 | over 0.015 | carried (unchanged) |
| `play.test.ts` | A3: the pick stays a draw: the cap binds | 0.1597 | under 0.15 | carried (was 0.1533) |
| `play.test.ts` | A3: the carrier decides at most 3,200 times a game | 3,666.7 | at most 3,200 | carried (was 3,724.7) |
| `play.test.ts` | icing is called 4 to 12 times a game (seeds 1-16) | 2.75 | at least 4 | carried (was 3.875) |
| `tactics-play.test.ts` | an aggressive forecheck has two men deep; a trap has at most one (failing clause: passive two-deep share) | 0.1155 | under 0.10 | carried (was 0.1557) |
| `bench.test.ts` | ice time follows the line order | 959.8 | over 1,001.5 (the next line's) | new after Task 4 |
| `bench.test.ts` | changes go through the bench door, a stoppage change is done before the drop | 6 violations | none | new after Task 4 (a man to or from the penalty box goes on and off at the box door) |
| `check.test.ts` | a glancing finish under 220 kg m/s is a contact and no hit | no contact on one seed | a check contact on every seed | new after Task 4 (the hit decision is scaled by its foul cost: a seeded decision no longer comes) |
| `strength-changes.test.ts` | A: the kill ends while its unit is changing in its own zone | scene not found | found | new after Task 4 (a real penalty changes the scene) |
| `strength-changes.test.ts` | pulled while short-handed (seeds 3, 5, 8) | scene not found | found | new after Task 4 |
| `strength-changes.test.ts` | a penalty to the side while its goalie is pulled (seeds 3, 5, 8) | scene not found | found | new after Task 4 |
| `strength.test.ts` | his side has 4 skaters for the 120 s of live clock | 3 | 4 | new after Task 4 (a second, real penalty to the same side) |
| `strength.test.ts` | save and load mid-penalty resumes to the same log (failing clause: one man in the box at 60 s) | 2 | 1 | new after Task 4 (a real penalty) |

No test red before Task 4 is green after it.

### Red before the final fix wave, now green

- `certainty-fast-jobs.test.ts` defence pressure (was 0.1565).
- `play.test.ts` A4: backhands are 5% to 20% of attempts (was 0.0494).
- `play.test.ts` cherry picking: spells of 2 s a game (was 25).
- `play.test.ts` cherry picking (information): any forward beyond the red line (was 0.1911).
- `tactics-play.test.ts` a cycle team holds the zone longer than a rush team (was 4.141).
- `tactics-play.test.ts` a point-shot team shoots more from the defence and from the point (was 0.2810; the final review tied it to I1).

## perf (`npx vitest run test/perf.test.ts`, run on its own)

Not in the fast suite count above. The wall-clock clause (best of five games under 2,500 ms) is red on a 4-core cloud machine and is accepted (R13.1); last reading 2,867 ms (final fix wave). The ratio clause is the gate: five games' CPU against the reference workload, baseline 8.58 with 25% tolerance, so under 10.7. Last ratio reading 8.9 (final fix wave); 8.6 and 8.4 after the penalties round's Task 1 (the base read 8.9 and 8.6 in the same session), best game 2,704 to 2,725 ms. The ratio is asserted first, so a real slowdown turns the test red for its own reason; read the failure message to tell which clause failed.

## Slow suite (`npm run test:calibration`): sixteen red of 46

**Run at f4f08d6 (penalties round, Task 1: the game pool and four play-identical speed wins), 2026-12-05**, wall time 3,149 s. The same suite at the base commit 982369e (after the final fix wave, before Task 1) gives the same sixteen reds with the same readings to the last digit (all but the wall-clock budget), so every change against the previous table (last run at 0e21a8d, before the final fix wave) comes from the final fix wave (I1, I2, I3, M10), not from Task 1. **Carried** means in this table before (its earlier reading in brackets); **new after the final fix wave** means green or not run red before. Nothing was tuned toward any bar and no bar or measure was changed.

| File | Test | Reading | Bar | Status |
| --- | --- | --- | --- | --- |
| `calibration.test.ts` | shots, rebounds and the zone: attemptsPerOzonePossession | 0.2714 | at least 0.30 | carried (was 0.2712) |
| `calibration.test.ts` | battles, hits and no teleports: puck jumps (failing clause: puckJumpsPerGame) | 0.0033 a game (one jump in 300 games; the scorecard on 100 reads the largest, one hand-over of 1.24 m after a won poke check) | 0 jumps, the largest at most 1.2 m | new after the final fix wave (expected: the scorecard after the fix wave read 0.003 and 1.24) |
| `calibration.test.ts` | no freak scores (failing clause now: the largest game) | 21 goals | at most 17 | carried (was the 0-0 clause, 16 in 1,000 against at most 15; that clause is not reached now) |
| `calibration.test.ts` | a game runs within budget | 3,409 ms | under 2.5 s | carried (R13.1; was 3,924 ms, wall clock while the other slow files run) |
| `valuation-calibration.test.ts` | contact: valued keep chance within 0.06 of the share kept (low band) | 57 cases | at least 150 | carried (was 49) |
| `valuation-calibration.test.ts` | low-to-high pass | valued 0.620 v completed 0.730 of 1,464 | within 0.06 | carried (was 0.623 v 0.722 of 1,415) |
| `tactics-defence.test.ts` | against a carrier behind the net a pressure team chases (failing clause: a collapse team chases under 0.3) | 0.327 | under 0.3 | carried (was 0.349) |
| `tactics-slow.test.ts` | a cycle team has a man in low support more (six pairs) | 0.6590 | over 0.6610 | carried (was 0.6612 v 0.6659) |
| `certainty-entry.test.ts` | zoneEntry carry (six pairs) | 0.1604 | mean under 0.15 | carried (was 0.1643) |
| `certainty-entry.test.ts` | offence pointShots (six pairs; failing clause now: one pair) | 0.1718 | every pair under 0.17 | carried (was the mean, 0.1519) |
| `certainty-entry.test.ts` | offence rush (six pairs; failing clause now: the mean) | 0.1552 | mean under 0.15 | carried (was one pair, 0.1748) |
| `certainty-jobs.test.ts` | forecheck passive (six pairs) | 0.1755 | mean under 0.15 | carried (was 0.1727) |
| `certainty-jobs.test.ts` | forecheck aggressive (six pairs) | 0.1521 | mean under 0.15 | carried (was 0.1513) |
| `certainty-jobs.test.ts` | defence pressure (six pairs) | 0.1502 | mean under 0.15 | carried (was 0.1530) |
| `certainty-jobs.test.ts` | pinch often (six pairs) | 0.1533 | mean under 0.15 | new after the final fix wave (green at 0e21a8d; red before the attribute changes at 0.1501) |
| `certainty-jobs.test.ts` | pinch rarely (six pairs) | 0.1581 | mean under 0.15 | carried (was 0.1558) |

### Slow reds before the final fix wave, now green

- `calibration.test.ts` style parity: hit (was Power Forward over Playmaker 0.768 of 177).
- `valuation-calibration.test.ts` goal chance by distance (was ratio 0.72 in the 0-5 m band).
- `tactics-defence.test.ts` a pressure team presses the carrier in its zone more than a collapse team (was 1.160 v over 1.251).

## In this file before the attribute changes, now green

- Fast: `bench.test.ts` tired legs are slower in the game (was 8.937 v under 8.854).
- Fast: `play.test.ts` A1: real effort: bursts over 22 mph (was 10.125 v under 10).
- Fast: `play.test.ts` icing is called 4 to 12 times a game (was 3.75 v at least 4).
- Fast: `faceoff.test.ts` at every drop the two centres are within 10 degrees of square, seeds 4 and 5 (was 12.8 degrees).
- Slow: `certainty-jobs.test.ts` pinch often (was 0.1501 v under 0.15): green at 0e21a8d, red again after the final fix wave (0.1533; see the slow table above).
- Slow: `look-interval.test.ts` A3: halving or doubling the look interval changes shots and passes a game by under 10% (was 0.149).

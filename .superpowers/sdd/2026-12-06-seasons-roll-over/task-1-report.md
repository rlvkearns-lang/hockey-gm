# Task 1 report: hidden growth values and the growth step

Commits: 74e1364 (overallRaw), ff4173d (dependency + lockfile entry), 96ed449 (growth, Dev, TUNING.growth, tests). Pushed to `season`.

## Changes by file
- packages/data/src/overall.ts: `overallRaw(def, production?)` (stretch result, unrounded); `overall` = `clampOverall(overallRaw(...))`.
- packages/data/test/production.test.ts: test `overall === clamp(round(overallRaw))` over generated C/LD/G fixtures, with and without production. Seen failing first against the old overall.ts ("overallRaw is not a function"); passes now.
- packages/league/package.json + package-lock.json: `@hockey/data` moved to dependencies (`npm install --package-lock-only`, one entry changed).
- packages/league/src/types.ts: `Dev` (LeaguePlayer and LeagueState untouched).
- packages/league/src/tuning.ts: `TUNING.growth` (all numbers; starting values).
- packages/league/src/growth.ts: `Kind`, `KIND_OF`, `makeDev`, `growthStep`, `rerate`.
- packages/league/test/growth.test.ts: 13 tests (the brief's 8 plus kinds, ranges, determinism/dev unchanged, tool/room, goalie).
- packages/league/scripts/growth-sanity.ts: the distribution below (`npx tsx packages/league/scripts/growth-sanity.ts`).

## Tests
Test-first: `npm -w packages/league run test -- growth` before growth.ts existed failed (whole file, import of `../src/growth` unresolved; so each test "failed" only through the missing module, not individually). After implementing, one real failure: my "pot <= 99" assertion, because the league file holds attributes up to 99.7 (tuned 100 mapped); relaxed to `<= max(99, v)`. Then: league 14 files / 126 tests pass (113 old + 13), data 74 pass, `npm run typecheck` clean.

## Sanity: mean yearly change in overall, one year of steps, played = 1, seed 7, real league
| band | skaters (n) | goalies (n) |
|---|---|---|
| 19-22 | +3.46 (99) | +8.47 (3) |
| 23-26 | +1.40 (204) | +4.14 (19) |
| 27-30 | +0.05 (208) | +0.43 (24) |
| 31-34 | -0.48 (151) | -0.43 (17) |
| 35+ | -1.15 (68) | -1.70 (9) |

## Decisions and uncertainties
- Stochastic rounding: attributes are stored to one decimal, and a monthly step (e.g. 0.55 x 0.08 = 0.044) would round to nothing every time, so decline would never happen. `growthStep` rounds to the decimal at random from its own seeded stream (same seed, id, stamp gives the same result; unbiased on average).
- KIND_OF is one record, so a goalie's `puckHandling` and `poise` carry the skater kinds there; inside growth.ts a goalie's every rating is treated as kind 'goalie' (`kindOf`).
- The league file has attributes below 40 (min 31.8) and above 99 (99.7). The 40..99 clamp never lifts an attribute already below 40 and never forces growth under a value it already has; a loss clamps to 99. The 20-year test therefore picks players whose attributes start at 40 or more.
- `durability` has no peak (no growth), loses at the standard rate from 30; fixed kinds lose 0.1 a year from 33. `fixed` kind has no growth.
- Choices not in the brief (all in TUNING.growth): timing = gaussian sd 1 rounded to halves, limit 2; fade = 1 + gauss*0.25 clamped 0.6..1.6; drive = 1 + gauss*0.2 clamped 0.5..1.5; ceiling factor uniform 0.3..2.2; noise uniform 0.6..1.4; luck is one factor per step; played scales growth only, by `0.4 + 0.6*played`; tool is one attribute with uniform 8..14 more, potential capped at 99 (or the current value if higher).
- `rerate` takes overall = round1(mapLevel(overallRaw(tuned def)) + offset), clamped 40..99; badges from `earnedBadges` on the tuned def. Exact for an unchanged player (tested for all 804).
- Nothing fitted; the table is just the starting values' output. Young goalies rise a lot (+8.5, n=3) because all goalie attributes share one peak and potential gap.

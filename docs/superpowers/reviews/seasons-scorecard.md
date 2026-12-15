# Seasons scorecard (seasons roll over, Task 5)

`npm run seasons:scorecard -- [seeds=3] [seasons=10] [workers=4] [firstSeed=1]` plays the real league file
(packages/data/league.json) with the real stats sim and growth on, every team left to the coach (the user team is the
first and gets no hand-set lines). Each season: the regular season, the playoffs, `closeSeason`, `startNextSeason`.
One seed a worker; 3 seeds x 10 seasons take about 28 s on 4 workers, 3 seeds x 20 seasons about 53 s. It prints a row per bar and
exits 1 if any is OUT. `npm -w packages/league run test:seasons` plays three seasons on seed 1 (about 7 s).

## How each row is read

A row is IN when every seed is IN.

- Goals a game: each season's regular-season goals over team-games; every season must be in band.
- Scoring leader: the regular season's most points on an 82-game pace (times 82/84), the mean over the seasons.
- Dressed players: every man with regular-season games, weighted by his games, with his overall and age at the season's
  start. Overall: each season against season 1 (the worst season is shown). Age and the share 35 or older: the mean over the seasons.
- Ten best skaters: the ten highest skater overalls at each season's start, against season 1 (the worst season).
- The 50 top scorers: mean age (at the season's start), the mean over the seasons.
- Yearly change in overall: every man present at the start of a season and of the next, by his age in the first, pooled.
- Rookies (generated men) who played a season at or past their lock age: the first shown estimate (made when signed)
  against the best overall they ended a season with; the share 8 or more away.
- Tier at the lock against the tier at 20: every man seen unlocked at 20 and later locked; the share whose tier differs.
- Retirements a year: the mean of summers 2 to the last (gated). Summer 1 (the file's first summer, about 110 men) is
  printed on its own line and not gated; so is the share of dressed players aged 32 or older each season.
- Save: `saveToJson` of the state after each season is closed (results still in it: the largest point); the row is the
  largest of every season, under 4.8 MB. A second row: the save after season 10 against after season 1, at most +3%.
- Runaway guards (every season, raw totals): the largest one-year gain in overall by any player at most 16, the most
  points by one player at most 165, the most goals by one player at most 80.
- Long run (gated only when seasons >= 20): the ten best skaters, mean of the last three seasons, within 1.5 of season
  1; the mean scoring leader of seasons 11 to 20 in 120 to 145. Every ten-season row is read on seasons 1 to 10.
- New league (extra bar, rulings of 2026-12-07): the shown tiers of a new league on the real file, growth on, read per
  league: of unlocked men, Franchise 1% to 6% in each league and 1% to 5% as the mean over the seeds run; Franchise
  plus Elite at most 15% in each league; and in each group no tier above Top line / Top pair / Starter (Franchise,
  Elite) over a quarter, in each league.
- The rookies row leans to rookies signed at 21 to 23: a man must have played a season at or past his lock age (26 or
  27) inside the run to count, so in ten seasons the 19-year-olds of the late summers do not.

## Fitted values (packages/league/src/tuning.ts)

| block | value | start | final |
|---|---|---|---|
| growth | close (far / near) | .34 / .10 | .55 / .55 |
| growth | gapPerYear | 1.5 | 1.0 |
| growth | goalieGapPerYear (new knob) | (1.5, shared) | 0.35 |
| growth | headroom (new knob: gap times (99 - attribute) / headroom, at most 1; 0 = off; the tool bonus is not scaled) | (off) | 35 |
| growth | playedFloor | 0.4 | 0.7 |
| growth | habits (new, fix round 2: above the overall his habits were set at, shoot and pass move toward the league's usual habit for his level, fully after `rise` points, keeping `floor` of his own difference) | (habits never moved) | rise 6, floor 0.35 |
| potential | err (base / per82) | 6 / 0.5 | 7 / 9 (fix round 3; was 7 / 3) |
| retire | from / base / perYear / perOverall | 35 / .12 / .10 / .02 | 34 / .5 / .2 / .035 |
| retire | under (from / chance) | 32 / .5 | 32 / 1 |
| retire | replacement (F / D / G) | 12 / 6 / 2 | 2 / 1 / 1 |
| rookies | level mean / sd | 70 / 3.5 | 70.5 / 4 |
| rookies | ceiling | 0.6 to 2.6 | 1.8 to 3.3 (fix round 1; was 2.0 to 2.8) |
| rookies | habits (new, fix round 1) | (the blend's habits) | shoot and pass from a league skater of his group near his potential overall: one of the 15 nearest, outer quarter at each end by shoot habit left out (`near` 15, `outer` 0.25); remembered at that potential overall, so they are his own until he grows past it |

## Habits follow growth (fix round 2)

The file's shoot and pass habits were solved (packages/data/src/calibrate.ts) so that each man's attempts a minute match
his real rate at his file ratings. Growth raises the ratings and used to leave the habit alone: a prospect whose habit
was solved high for weak ratings (Trevor Connelly, shoot 0.88 at overall 85) grew to 94 and scored 90 goals. Now each
skater's `dev.habits` remembers his habits and the overall they were set at (the file overall for a file man; for a
rookie, the potential overall `takeHabits` took them for). The state's `habitLine` holds the usual shoot and pass
habit on overall, a straight line per group (forwards, defencemen) fitted on the league's skaters when it is made
(kept inside the habits seen). After each growth step, a man above his remembered overall has his habits moved toward
the usual one for his level by min(1, rise / 6) x (1 - 0.35); at or below it they are exactly his own. A save without
the fields gets them on load (remembered at the overall in the save). Growth off: no `habitLine`, nothing changes.

## Seeds 1 to 3 (fitted), 10 seasons

`npm run seasons:scorecard -- 3 10`: every row IN.

| measure | band | seed 1 | seed 2 | seed 3 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.04–3.18 | 2.97–3.15 | 3.08–3.18 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 126.7 | 125.2 | 129.3 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.56 | +0.57 | +0.34 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.62 | -0.45 | -0.75 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.74 | 27.82 | 27.83 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.5 | 4.8 | 4.6 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.46 | 28.67 | 28.64 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.29 | +3.21 | +3.27 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.92 | +0.90 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.03 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.46 | -0.47 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.22 | -1.18 | -1.10 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 14.4 | 13.5 | 11.1 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 48.2 | 52.6 | 55.8 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 57.3 | 55.8 | 56.7 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.64 | 4.68 | 4.63 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | -3.2 | +1.2 | -1.6 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 13.1 | 13.9 | 13.0 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 145 | 144 | 158 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 73 | 71 | 64 | IN |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 3.8 | 3.8 | 3.8 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 3.8 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 11.1 | 12.7 | 12.0 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 7.4 | 4.5 / 9.5 | 4.0 / 9.4 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 3.2 / 7.5 | 3.2 / 5.3 | 3.2 / 7.4 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 4.8 / 4.8 | 0.0 / 19.0 | 5.3 / 0.0 | IN |

## Seeds 1 to 3 (fitted), 20 seasons

`npm run seasons:scorecard -- 3 20`. The ten-season rows are read on seasons 1 to 10; the tier row reads every man
who locked inside the run, and the retirements row reads summers 2 to 20.

| measure | band | seed 1 | seed 2 | seed 3 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.02–3.18 | 2.95–3.16 | 3.07–3.21 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 126.7 | 125.2 | 129.3 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.56 | +0.57 | +0.34 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.62 | -0.45 | -0.75 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.74 | 27.82 | 27.83 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.5 | 4.8 | 4.6 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.46 | 28.67 | 28.64 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.29 | +3.21 | +3.27 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.92 | +0.90 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.03 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.46 | -0.47 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.22 | -1.18 | -1.10 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 13.2 | 14.9 | 13.3 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 60.1 | 63.4 | 57.9 | IN |
| Retirements a year (summers 2 to 20) | 50 to 110 | 58.5 | 58.6 | 58.2 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.64 | 4.68 | 4.63 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | -3.2 | +1.2 | -1.6 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 15.6 | 13.9 | 13.0 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 145 | 144 | 158 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 77 | 77 | 72 | IN |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 3.8 | 3.8 | 3.8 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 3.8 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 11.1 | 12.7 | 12.0 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 7.4 | 4.5 / 9.5 | 4.0 / 9.4 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 3.2 / 7.5 | 3.2 / 5.3 | 3.2 / 7.4 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 4.8 / 4.8 | 0.0 / 19.0 | 5.3 / 0.0 | IN |
| Long run: ten best skaters, mean of the last three seasons, against season 1 | within 1.5 | -1.34 | -0.03 | -0.67 | IN |
| Long run: mean scoring leader, seasons 11 to 20 (82-game pace) | 120 to 145 | 125.3 | 116.6 | 123.3 | **OUT** |

## Seen seeds 4 to 12, 10 seasons

Run in earlier rounds and looked at (and used in the fix round 3 tier trials), so not out of sample.
`npm run seasons:scorecard -- 9 10 4 4`

| measure | band | seed 4 | seed 5 | seed 6 | seed 7 | seed 8 | seed 9 | seed 10 | seed 11 | seed 12 | |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.08–3.22 | 3.03–3.12 | 3.06–3.24 | 3.12–3.19 | 3.06–3.23 | 2.99–3.14 | 2.97–3.22 | 3.06–3.17 | 3.05–3.19 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 132.0 | 121.4 | 128.4 | 134.9 | 137.3 | 129.7 | 124.1 | 128.1 | 132.2 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.46 | +0.39 | +0.72 | +0.60 | +0.35 | +0.27 | +0.37 | +0.29 | +0.52 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.40 | -1.12 | -0.20 | -0.26 | +0.08 | -0.51 | -0.97 | -1.36 | -0.50 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.85 | 27.78 | 27.79 | 27.71 | 27.68 | 27.85 | 27.89 | 27.86 | 27.73 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 5.2 | 4.4 | 4.9 | 4.6 | 4.0 | 4.5 | 4.9 | 5.0 | 4.5 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.76 | 28.76 | 28.55 | 28.21 | 28.54 | 28.59 | 28.88 | 28.77 | 28.40 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.23 | +3.22 | +3.23 | +3.33 | +3.27 | +3.18 | +3.21 | +3.21 | +3.36 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.88 | +0.92 | +0.87 | +0.90 | +0.90 | +0.92 | +0.91 | +0.85 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.04 | -0.04 | -0.04 | -0.03 | -0.04 | -0.04 | -0.03 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.46 | -0.46 | -0.46 | -0.47 | -0.49 | -0.47 | -0.45 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.16 | -1.16 | -1.19 | -1.23 | -1.15 | -1.29 | -1.19 | -1.15 | -1.16 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 11.3 | 13.6 | 9.9 | 8.3 | 8.7 | 9.8 | 9.6 | 13.9 | 8.4 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 53.9 | 62.9 | 54.3 | 46.8 | 50.6 | 57.3 | 48.3 | 56.3 | 46.0 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 55.9 | 55.2 | 57.0 | 57.1 | 56.3 | 55.3 | 55.3 | 56.2 | 56.3 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.65 | 4.63 | 4.68 | 4.65 | 4.69 | 4.63 | 4.68 | 4.62 | 4.73 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | -4.9 | -2.4 | -1.1 | +0.5 | +4.0 | -2.0 | -0.7 | -4.5 | -5.4 | **OUT** |
| Largest one-year gain in overall, any player (every season) | at most 16 | 12.7 | 12.6 | 14.2 | 13.0 | 14.1 | 12.5 | 12.4 | 14.1 | 11.9 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 153 | 135 | 146 | 156 | 161 | 157 | 155 | 157 | 152 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 77 | 72 | 70 | 67 | 81 | 71 | 89 | 75 | 78 | **OUT** |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 3.5 | 3.8 | 5.4 | 6.1 | 5.7 | 2.8 | 3.8 | 2.2 | 4.8 | **OUT** |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 4.2 (all seeds) |  |  |  |  |  |  |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 13.5 | 12.7 | 11.2 | 12.8 | 12.0 | 11.6 | 11.4 | 9.7 | 11.6 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 10.5 | 4.0 / 9.0 | 6.5 / 5.0 | 8.6 / 5.6 | 6.5 / 7.0 | 3.0 / 9.0 | 4.5 / 7.5 | 3.0 / 8.0 | 6.1 / 6.6 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 3.3 / 7.7 | 3.2 / 8.4 | 3.2 / 6.3 | 2.1 / 8.3 | 4.2 / 5.3 | 2.1 / 8.3 | 3.2 / 7.5 | 1.0 / 7.3 | 2.2 / 8.8 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 0.0 / 15.0 | 5.0 / 10.0 | 5.3 / 10.5 | 0.0 / 10.5 | 4.5 / 4.5 | 4.5 / 9.1 | 0.0 / 9.5 | 0.0 / 4.8 | 4.5 / 0.0 | IN |

## Seeds 13 to 15 and 16 to 18, 10 seasons

Seen in earlier rounds; not used in any fit of fix round 3 (the tier trials read seeds 1 to 12).
`npm run seasons:scorecard -- 3 10 4 13`, `npm run seasons:scorecard -- 3 10 4 16`

| measure | band | seed 13 | seed 14 | seed 15 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.03–3.16 | 3.02–3.22 | 3.08–3.16 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 128.4 | 131.0 | 133.6 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.82 | +0.24 | +0.36 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.67 | -0.52 | -0.19 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.67 | 27.81 | 27.82 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.4 | 4.7 | 4.7 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.56 | 28.91 | 28.37 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.25 | +3.25 | +3.26 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.88 | +0.87 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.44 | -0.47 | -0.48 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.20 | -1.15 | -1.20 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 12.9 | 11.8 | 8.3 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 46.7 | 54.4 | 51.9 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 55.2 | 55.4 | 55.4 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.68 | 4.70 | 4.72 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | +0.5 | -0.8 | -3.6 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 13.3 | 11.9 | 11.7 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 166 | 144 | 153 | **OUT** |
| Most goals by one player in a season (raw, every season) | at most 80 | 68 | 77 | 91 | **OUT** |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 2.9 | 4.8 | 3.1 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 3.6 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 10.5 | 12.8 | 12.5 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 3.5 / 8.5 | 5.6 / 7.6 | 3.9 / 9.4 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 2.1 / 5.3 | 4.3 / 7.6 | 2.1 / 9.5 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 0.0 / 10.5 | 0.0 / 13.6 | 0.0 / 9.1 | IN |

| measure | band | seed 16 | seed 17 | seed 18 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.10–3.17 | 3.10–3.20 | 3.05–3.13 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 134.1 | 132.6 | 128.2 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.73 | +0.60 | -0.24 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.45 | -0.40 | -0.87 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.73 | 27.76 | 27.84 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.7 | 4.6 | 4.7 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.56 | 28.48 | 28.75 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.26 | +3.18 | +3.19 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.86 | +0.90 | +0.88 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.04 | -0.03 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.48 | -0.46 | -0.47 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.24 | -1.20 | -1.20 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 11.2 | 14.6 | 13.6 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 49.5 | 46.7 | 51.5 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 55.9 | 54.6 | 56.7 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.66 | 4.71 | 4.66 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | -1.0 | -0.2 | +0.2 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 11.3 | 11.1 | 14.3 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 155 | 162 | 145 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 81 | 72 | 67 | **OUT** |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 4.1 | 2.9 | 4.2 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 3.7 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 11.5 | 11.3 | 9.9 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 9.6 | 3.6 / 8.7 | 4.0 / 7.0 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 4.2 / 3.1 | 2.1 / 7.4 | 4.3 / 4.3 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 5.0 / 5.0 | 0.0 / 9.1 | 4.8 / 0.0 | IN |

New league, shown Franchise of unlocked, mean over seeds 1 to 5 (the ruling's reading; the printed mean row averages
the seeds run): 3.8, 3.8, 3.8, 3.5, 3.8, mean 3.7, IN (1 to 5).

## Every OUT, plainly

Parked by the coordinator's ruling T5.7 (the bars stay as written and keep printing OUT; nothing more fitted):
- **Seeds 1 to 3, 20 seasons, long-run mean scoring leader of seasons 11 to 20 (120 to 145): OUT on seed 2 (116.6).**
  Seeds 1 and 3 are 125.3 and 123.3.
- **Most goals by one player (at most 80): seed 8, 81; seed 10, 89 (Trevor Connelly in season 6: overall 93.2, shoot
  habit 0.52 after the move from his own 0.88); seed 15, 91 (a generated rookie at 93.1, his own habit 0.49 taken for
  a potential overall of 93.7, so not moved); seed 16, 81.**
- **Most points by one player (at most 165): seed 13, 166.**
- **Closed-season save after season 10 against season 1 (at most +3%): seed 8, +4.0.**
- **New league, Franchise per league (1 to 6): seed 7, 6.1.** (Seed 6 was 6.1 in fix round 2; it is 5.4 now.)

Every other row is IN on every seed 1 to 18, including the tier row (46.0 to 62.9 at ten seasons, 57.9 to 63.4 at
twenty) after fix round 3.

## Fix round 3 trials (tier row; `TUNING.potential` only; seeds 1 to 12, 10 seasons; budget 3)

| trial | values | tier at the lock differs (seeds 1 to 12) | rookies 8+ | Franchise per league |
|---|---|---|---|---|
| before | err base 7, perYear 0.6, per82 3 | 51.7 to 70.8, mean 58.0; seed 5 OUT | 8.3 to 14.4 | seeds 6, 7 OUT (6.1, 6.4) |
| 1 | base 5, perYear 0.4 | 49.5 to 56.2 on seeds 1 to 5 | **3.2 to 6.1, OUT** | IN on seeds 1 to 5 |
| 2 | per82 6 | 47.1 to 67.4, mean 54.8; seed 5 OUT | unchanged | seed 7 6.1 OUT |
| 3 | per82 9 (**kept**) | 46.0 to 62.9, mean 52.7; all IN | unchanged (rookies have no NHL games) | seed 7 6.1 OUT |

The mean lands a little under the 55 to 60 aimed at; every seed is IN. `per82` only shrinks the shown error of men
with NHL games, so the rookies row (first estimate at signing, no games) does not move.

## Fix round 2 trials (seeds 1 to 3, 20 seasons; budget 8)

| trial | values | OUT rows |
|---|---|---|
| 1 | habits rise 6, floor 0.25; rookie ceiling 1.8 to 3.3 | leader (10 seasons) 119.3; goals 83; long-run leader 117.9 |
| 2 | rise 6, floor 0.25; ceiling 1.8 to 3.6 | goals a game 3.29; dressed overall +1.24; tier 66.5; save +3.2%; goals 87 |
| 3 | rise 8, floor 0.4; ceiling 1.8 to 3.4 | tier 65.7; goals 86; long-run leader 113.9 |
| 4 | rise 10, floor 0.6; ceiling 1.8 to 3.3 | goals 87 (Connelly); long-run top ten -1.64 |
| 5 | rise 6, floor 0.45; ceiling 1.8 to 3.3 | goals 81; long-run leader 117.7 / 119.6 |
| 6 | rise 6, floor 0.45; rookie level mean 70, one in 10 +8 | largest gain 16.4; points 168; goals 84 / 86; long-run leader 116.4 |
| 7 | rise 6, floor 0.35; ceiling 1.8 to 3.5 | dressed overall +1.00 / +1.09; largest gain 16.6 |
| 8 | rise 6, floor 0.35; ceiling 1.8 to 3.3 (**kept**) | long-run leader 116.6 (seed 2); tier 65.9 (20 seasons) |

The rows that still fight: **the long-run scoring leader (at least 120)** against **the dressed overall (within 1.0)
and the largest one-year gain (at most 16)**, both moved by the rookie ceiling. The goal and point runaways are IN on
seeds 1 to 3 at the kept values.

## Notes

- Retirements in summer 1 are 109 to 115 a seed (the file's oldest men going at once); summers 2 to 10 sit at 54.6 to
  57.3. The share of dressed players aged 32 or older is about 25% in season 1 and 19% to 23% after.
- The closed-season save is 4.4 to 4.7 MB on every season of every seed, almost all of it the season's results (the
  user team's full box scores kept by stage 1); at the next season's start it is about 1.44 MB.

## Trades (trades plan, Task 6)

`npm run seasons:scorecard -- [seeds=3] [seasons=10] [workers=4] [firstSeed=1]` now makes the league with `trades: true` and the carried picks
(`packages/data/picks.json`); `TRADES=0` makes it with the market only (the rows above, to the digit: the table of a `TRADES=0` run equals the
table of the script before this task, row for row), `MARKET=0` as before. The GM's team trades as a computer team (`staff: true` on every step:
`simUntil`, `openSummer`, `advanceMarket`, `closeSeason`). The regular season is played a day at a time (`simUntil 'day'`) and the summer a step at a time
(the measuring pass), and `breaches(state, before)` (packages/league/src/trade.ts, the rules of `cannotTrade` read on a state) is read on the state after each.

**How a league year is counted.** A league year here is a regular season plus the summer after it: year k = season k, then summer k. Ten seasons give ten whole
years of one season and one summer each, the same content as "from one summer's opening to the next" shifted half a year (that reading would give nine whole years:
summers 1 to 9 with seasons 2 to 10, and leave season 1 and summer 10 as halves). Season 1's trades are the file league's first season (there is no summer before it);
year 10 ends with summer 10 (its draft, re-signing and free agency, the summer's completion).

| row | band | how it is counted |
|---|---|---|
| Trades a league year | 40 to 100 | trades of the regular season plus the summer after it, mean of the ten years |
| Share of a season's trades in the last 14 days | 20% to 50% | regular-season trades with day from deadline day minus 13 up to deadline day, over all regular-season trades, the ten seasons pooled |
| First-round picks changing hands a year | 4 to 15 | every pick of round 1 named in a deal (whoever's it was), season and summer, mean of the ten years |
| Trades with salary kept a year | 3 to 20 | trades in which a man goes with a kept share, mean of the ten years |
| At the deadline, picks and prospects to the bottom half | at least 65% | picks and prospects in the trades of those 14 days; the receiver is in the bottom half of `leagueOrder` on the morning the trade was made; pooled |
| Teams with no trade in a year | at most 8 | teams in no trade of the year (season and summer); the worst year |
| Most players one team trades for in a year | at most 9 | men (not prospects or picks) a team receives in the year's trades; the largest team and year |
| Breaches | 0 | `breaches` after every regular-season day, after the playoffs, and after each summer step (the draft opens, each re-signing day, each free-agency day, the completion), all years |
| Champions with a player traded for that season | 3 to 10 of ten | the champion received a man by a regular-season trade and still has him when the playoffs end |

`breaches(st, before)`: a team's cap as `cannotTrade` counts it (this season's in the season, next season's in the summer, the GM's held room included) over the limit for the
day's season, and a group over `cannotSign`'s limit, are breaches only when they rose since `before` (a team already over a limit may stay there: the file's first season starts some
teams over, and the re-signing window has teams over next season's limit that no trade put there); fewer than 12 F / 6 D / 2 G in the season and the playoffs, and more than 3 kept
contracts, are breaches whenever they are. Run without trades the check finds none in any summer of seeds 1 to 6.

### Seeds 1 to 3 and 4 to 6, 10 seasons, trades on, `TUNING.trade` as committed

`npm run seasons:scorecard -- 3 10 4 1` (70.4 s on 4 workers) and `-- 3 10 4 4` (64.6 s), after the final review's fix wave (directions settle over `paceGames` games, He played tonight, a dump with a
sweetener is weighed, the core is on no block and in no cap attempt, a hockey pair is within `like` overall points, summer trades carry their step). The trade rows:

| measure | band | seed 1 | seed 2 | seed 3 | seed 4 | seed 5 | seed 6 | |
|---|---|---:|---:|---:|---:|---:|---:|:-:|
| Trades a league year | 40 to 100 | 47.4 | 42.3 | 46.6 | 44.5 | 44.0 | 43.8 | IN |
| Share of a season's trades in the last 14 days (%) | 20 to 50 | 28.1 | 29.9 | 29.3 | 28.6 | 31.8 | 30.9 | IN |
| First-round picks changing hands a year | 4 to 15 | 4.7 | 4.5 | 5.3 | 5.5 | 4.7 | 5.1 | IN |
| Trades with salary kept a year | 3 to 20 | 18.4 | 16.8 | 18.1 | 19.2 | 17.9 | 18.8 | IN |
| At the deadline, picks and prospects to the bottom half (%) | at least 65 | 94.4 | 96.9 | 98.0 | 95.7 | 94.4 | 96.0 | IN |
| Teams with no trade in a year (worst year) | at most 8 | 2 | 3 | 3 | 2 | 1 | 4 | IN |
| Most players one team trades for in a year | at most 9 | 7 | 7 | 7 | 8 | 8 | 7 | IN |
| Breaches | 0 | 0 | 0 | 0 | 0 | 0 | 0 | IN |
| Champions with a player traded for that season | 3 to 10 of ten | 10 | 9 | 10 | 10 | 10 | 10 | IN |

Men traded two times or more in one regular season, a year (mean): 4.0, 3.3, 4.4, 2.8, 4.7, 3.8 (a count in the details, not a row).

The wave first came out with one row OUT on seeds 1 to 3 (trades with salary kept, 20.7 / 18.6 / 19.4, with hockey swaps, which keep no salary, down from about 14 to about 10 a year once
a pair must be within `like` points, and rentals, which carry the kept salary, a larger share); four tuning rounds on seeds 1 to 3 (`hockey` 0.9 to 1.2, then `early` 0.45 to 0.52) put every trade row IN; the two runs above are at the committed values.

Other rows OUT in these runs (none is a trade row): seeds 1 to 3: first-round picks with an NHL game within five years (67.5 on seed 3, band 70 to 95), retired skaters with 50 points (4.2 / 7.7 / 6.3,
band 0 to 6), teams under the lower limit (0 to 2, 0 to 5, 0 to 3), lowest payroll (66.2 to 76.2, 60.4 to 74.0, 55.3 to 84.4). Seeds 4 to 6: goals a game (3.27 on seed 5, band to 3.25),
top-scoring rookies aged 18 (55.6%, band 15 to 55), retired skaters with 50 points (5.7 / 4.8 / 7.4), the save after season 10 (+4.9 on seed 5), teams under the lower limit (1 to 3, 0 to 4, 0 to 3),
payroll of the league (87.8 on seed 5, band 88 to 98), lowest payroll. Against the run before the wave: restricted men rated 88 or more changing teams (seed 1), the mean scoring leader (seeds 4 to 6) and
the retirements a year (seed 6) are now IN; first-round picks with an NHL game (seed 3), the league's payroll (seed 5) and the retired skaters with 50 points (seeds 2 and 3) moved OUT or further out. The
previous run's non-trade table was not kept beside this one, so these moves are read against the paragraph it left here, not row by row.

### Values chosen (`TUNING.trade`)

`day`: `early` 0.52, `late` 5, `lastDays` 10, `deadline` 16, `draft` 14, `summer` 0.5, `rental` 0.85, `hockey` 1.2, `cap` 0.8, `pairs` 50, `hockeyTries` 6, `tight` 0.93, `busy` 0.75 (a team that has traded for
men this league year is asked `busy` to the power of that many times as often; 1 is off), `like` 4 (new: the most overall points a hockey attempt's two men may be apart). `deal.record` 120. First-round `slots` times 0.85 (a pick in the middle of the first round is 42.5; the slots as
they were gave 3.0 to 4.0 first-round picks a year on one seed in every round that had the other rows in). `ai.holdDays` stays 30 (a Task 4 test pins thirty days).


### Prices a fan believes (trades in the game, Task 4)

Seven mechanisms (packages/league/src/trade-value.ts, trade-ai.ts, trade-day.ts, trade-talk.ts): a restricted man's seasons of control after his deal count at `control` 0.8 of a
season (aged by the growth step, cost = his quality, no surplus); this season's weight carries a playoffs share by direction (`playoffs`: contending 0.4, bubble 0.25, retooling and
rebuilding 0; `plain` 0, the share `plainValue` uses); a season is worth `scale x (depth x max(0, q - replacement x min) + scarcity x max(0, q - star x min) + surplus x (q - cost))`
with `depth` 0.2, `star` 5, `scarcity` 0.7 (the old 0.6 `scarcity` is gone), `surplus` 0.5; the package for a man stops at the seller's share of the buyer's budget (`ai.shareLow` 0.5
rising to 1 between `shareFrom` 0.03 and `shareTo` 0.075 of the upper limit by the man's `marketShare`), is built largest piece first by the seller's value with no piece under `dust`
0.08 of the share, and between computer teams grows toward the whole budget until the seller says yes (an offer to the GM's team stops at the share); a man of 23 or under rated 88 or
more is untouchable (`ai.starAge` 23, `ai.starOverall` 88); a deadline-day offer stays answerable that day (already so; now pinned by a test); each GM speaks `talk.gm.part` 0.6 of each
tone list of a bank (never fewer than 2), drawn from the league seed and his id.

New rows (read on the first ten years like the rows above):

| row | band | how it is counted |
|---|---|---|
| First-round picks given for a man rated under 82 a year | at most 1.0 | a round-1 pick in the side that got a man (not a prospect) rated under 82, mean of the ten years |
| Pieces a side (mean) | at most 2.0 | men, prospects and picks on each non-empty side of each trade |
| Trades with a side of four or more pieces (%) | at most 10 | of all trades |
| Men of 23 or under rated 88 or more traded, in ten years | 0 | rating and age on the day of the trade |

The details add, for trades in the last 14 days, the median plain value returned for a man on an ending deal rated under 82 / 82 to 86 / 87 or more and the share with a first, and
twenty trades of year 1 in words.

`npm run seasons:scorecard -- 3 10 4 1` and `-- 3 10 4 4` at the committed values (old = the commit before this task, run the same day):

| measure | band | s1 old | s1 | s2 old | s2 | s3 old | s3 | s4 old | s4 | s5 old | s5 | s6 old | s6 | |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|:-:|
| Trades a league year | 40 to 100 | 47.4 | 44.6 | 42.3 | 40.4 | 46.6 | 44.7 | 44.5 | 42.6 | 44.0 | 43.5 | 43.8 | 43.3 | IN |
| Share of a season's trades in the last 14 days (%) | 20 to 50 | 28.1 | 26.7 | 29.9 | 28.2 | 29.3 | 27.7 | 28.6 | 25.4 | 31.8 | 28.0 | 30.9 | 29.3 | IN |
| First-round picks changing hands a year | 4 to 15 | 4.7 | **1.5** | 4.5 | **1.7** | 5.3 | **1.9** | 5.5 | **1.7** | 4.7 | **1.9** | 5.1 | **2.0** | **OUT** |
| Trades with salary kept a year | 3 to 20 | 18.4 | 19.3 | 16.8 | 17.6 | 18.1 | 19.2 | 19.2 | 16.9 | 17.9 | 19.3 | 18.8 | 18.1 | IN |
| At the deadline, picks and prospects to the bottom half (%) | at least 65 | 94.4 | 92.1 | 96.9 | 93.8 | 98.0 | 89.2 | 95.7 | 89.1 | 94.4 | 84.6 | 96.0 | 92.0 | IN |
| Teams with no trade in a year (worst year) | at most 8 | 2 | 1 | 3 | 2 | 3 | 3 | 2 | 4 | 1 | 4 | 4 | 3 | IN |
| Most players one team trades for in a year | at most 9 | 7 | 7 | 7 | 7 | 7 | 7 | 8 | 6 | 8 | 7 | 7 | 9 | IN |
| Breaches | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | IN |
| Champions with a player traded for that season | 3 to 10 of ten | 10 | 10 | 9 | 10 | 10 | 8 | 10 | 9 | 10 | 10 | 10 | 9 | IN |
| First-round picks given for a man under 82 a year | at most 1.0 | | 0.1 | | 0.0 | | 0.1 | | 0.0 | | 0.1 | | 0.1 | IN |
| Pieces a side (mean) | at most 2.0 | | 1.34 | | 1.36 | | 1.33 | | 1.32 | | 1.34 | | 1.35 | IN |
| Trades with a side of four or more pieces (%) | at most 10 | | 0.0 | | 0.0 | | 0.0 | | 0.5 | | 0.5 | | 0.2 | IN |
| Men of 23 or under rated 88+ traded | 0 | | 0 | | 0 | | 0 | | 0 | | 0 | | 0 | IN |

Deadline returns at these values (ending deals, last 14 days, medians in plain points, seeds 1 to 3): under 82 2.0 / 3.9 / 2.9; 82 to 86 4.2 / 4.0 / 4.6; 87 or more 8.5 / 7.4 / 10.1,
no first in any. This is the brief's stop case: only `First-round picks changing hands a year` is OUT while the new first row is IN; it is left for the controller. A `TRADES=0` run of seeds
1 to 3 gives the same table as the commit before this task, row for row.

Five fitting rounds on seeds 1 to 3 (trade rows that moved; every other trade row stayed IN unless said):

| round | values (against the committed) | firsts a year | salary kept a year | 87+ ending median, % with a first |
|---|---|---|---|---|
| 1 | as committed | 1.5 / 1.7 / 1.9 OUT | 19.3 / 17.6 / 19.2 | 7 to 10, 0% |
| 2 | `playoffs.plain` 0.4 | 3.2 / 2.7 / 3.5 OUT | 22.0 / 19.8 / 20.7 OUT | 27 to 30, 11 to 14% |
| 3 | `scarcity` 1.0, `playoffs` 0.55 / 0.35, `plain` 0.55 | 4.2 / 4.1 / 3.6 OUT | 21.0 / 19.7 / 21.4 OUT | 43 to 48, 15 to 19% |
| 4 | round 3 with `day.rental` 0.75, `ai.shareTo` 0.06 | 4.0 / 3.8 / 4.5 OUT | 22.2 / 19.2 / 20.6 OUT | |
| 5 | `scarcity` 1.0, `surplus` 0.75, `playoffs` 0.55 / 0.35, `plain` 0.55, `ai.shareTo` 0.06 | 5.3 / 5.1 / 4.9 IN | 24.3 / 20.7 / 21.3 OUT | 43 to 52, 17 to 25% |

Round 5 on seeds 4 to 6: firsts 4.5 / 4.7 / 5.3 IN, salary kept 20.1 / 22.8 / 21.4 OUT, first-round picks for a man under 82 0.2 / 0.2 / 0.9. The cap on deadline returns is the sanity
check: it compares plain values, and with `plain` 0 a rental's plain value is the rest of one season without the playoffs share, about a quarter of a season, so a buyer may not give more.

Other rows that moved IN or OUT against the old run (none is a trade row; trades move the league, so these follow from them): seeds 1 to 3, now OUT: goals a game (3.26 on seed 3),
retirements a year (49.7 on seed 3), the save after season 10 (+3.6 on seed 3), gems on the board (26 on seed 3), most points by one player (166 on seed 1), the league's payroll (87.9 on
seed 3), restricted men rated 88+ changing teams (2 on seed 1); now IN: first-round picks with an NHL game (seed 3). Seeds 4 to 6, now OUT: seasons with a rookie at 70+ (14.8), the shown
tier at the lock (65.5 on seed 4); now IN: top-scoring rookies aged 18, the save after season 10.

#### Round 2: the sanity check reads each team's own spring

The sanity check of an answer (by plain values a team loses no more than `ai.sanity`) now counts a man the team GETS with that team's own `playoffs` share of this season (`springValue`,
trade-value.ts; a team out of the race: 0, the plain value), so a contender is not stopped from paying for a spring; what it gives, and every other use of `plainValue` (a hockey attempt's pairs,
the rental man's choice, the scorecard's medians), stay plain with no playoffs share. The `playoffs.plain` knob of round 1 is gone. An offer to the GM's team that a later trade of the same day
made illegal now lapses that day (it lapsed only the next morning before; a test saw one waiting while illegal).

**Bars (the controller's ruling):** `Trades with salary kept a year` is now 3 to 26 (it was 3 to 20; NHL seasons run about 15 to 25 trades with salary retained). `First-round picks changing hands
a year` stays 4 to 15. A new row: `Men rated 84 or more with term given for a depth rental, in ten years`, at most 1: a side that gets a man rated under 80 on an ending contract and no other man
rated 80 or more, no prospect and no first, and gives a man rated 84 or more with two or more seasons after this one (`yearsLeft` 3 or more; in the summer counted from the coming season). The
details add the men rated 90 or more on ending deals sold for one prospect or one pick that is not a first, and the five trades of the ten years in which a side loses most by plain value (what it
gets counted with its own spring).

Fitting (from round 1's round 5, R4.1 in place of `playoffs.plain`; four rounds):

| round | values | seeds 1 to 3: firsts / kept / term for depth | 87+ deadline median, % with a first | seeds 4 to 6 |
|---|---|---|---|---|
| 1 | `scarcity` 1.0, `surplus` 0.75, `playoffs` 0.55 / 0.35, `shareTo` 0.06 | 4.9 / 4.2 / **3.5** OUT; 23.1 / 21.9 / 21.3; 1 / 0 / 0 | 44.4 / 49.8 / 43.8; 21 / 13 / 4% | |
| 2 | `playoffs` 0.65 / 0.4 | 4.4 / 4.8 / 4.7; 22.1 / 18.9 / 20.5; **2** / 0 / 0 OUT | 57.0 / 57.1 / 45.7; 10 / 26 / 25% | |
| 3 | `surplus` 0.6, `playoffs` 0.65 / 0.4 | 4.9 / 4.8 / 4.3; 22.3 / 19.3 / 20.1; 1 / 0 / 0 | 55.5 / 56.7 / 39.6; 9 / 19 / 29% | firsts **3.6** / 4.6 / 4.9 OUT |
| 4 | `surplus` 0.6, `playoffs` 0.75 / 0.45 (committed) | 4.6 / 4.8 / 5.3; 20.6 / 18.5 / 19.5; 1 / 0 / 0 | 46.6 / 55.3 / 55.0; 14 / 21 / 19% | every trade row IN |

Committed (`npm run seasons:scorecard -- 3 10 4 1` and `-- 3 10 4 4`):

| measure | band | seed 1 | seed 2 | seed 3 | seed 4 | seed 5 | seed 6 | |
|---|---|---:|---:|---:|---:|---:|---:|:-:|
| Trades a league year | 40 to 100 | 50.4 | 44.3 | 46.8 | 47.7 | 47.5 | 46.0 | IN |
| Share of a season's trades in the last 14 days (%) | 20 to 50 | 31.5 | 34.6 | 34.7 | 31.1 | 34.3 | 34.2 | IN |
| First-round picks changing hands a year | 4 to 15 | 4.6 | 4.8 | 5.3 | 4.1 | 4.0 | 4.8 | IN |
| Trades with salary kept a year | 3 to 26 | 20.6 | 18.5 | 19.5 | 20.0 | 19.8 | 19.2 | IN |
| At the deadline, picks and prospects to the bottom half (%) | at least 65 | 90.5 | 82.9 | 93.1 | 87.9 | 85.8 | 89.6 | IN |
| Teams with no trade in a year (worst year) | at most 8 | 4 | 4 | 3 | 2 | 3 | 3 | IN |
| Most players one team trades for in a year | at most 9 | 8 | 7 | 7 | 7 | 8 | 7 | IN |
| Breaches | 0 | 0 | 0 | 0 | 0 | 0 | 0 | IN |
| Champions with a player traded for that season | 3 to 10 of ten | 9 | 10 | 8 | 10 | 9 | 9 | IN |
| First-round picks given for a man under 82 a year | at most 1.0 | 0.5 | 0.0 | 0.5 | 0.2 | 0.9 | 0.4 | IN |
| Pieces a side (mean) | at most 2.0 | 1.43 | 1.45 | 1.44 | 1.42 | 1.41 | 1.45 | IN |
| Trades with a side of four or more pieces (%) | at most 10 | 1.0 | 0.9 | 1.3 | 0.4 | 1.1 | 2.0 | IN |
| Men of 23 or under rated 88+ traded | 0 | 0 | 0 | 0 | 0 | 0 | 0 | IN |
| Men rated 84+ with term given for a depth rental | at most 1 | 1 | 0 | 0 | 0 | 0 | 0 | IN |

Deadline returns (ending deals, last 14 days, medians in plain points; a late first is about 29 to 34): under 82 4.5 / 3.9 / 6.2 / 5.7 / 4.9 / 6.9 (0 to 1% with a first); 82 to 86
18.6 / 14.9 / 24.2 / 22.4 / 26.0 / 21.3 (4 to 11%); 87 or more 46.6 / 55.3 / 55.0 / 37.6 / 54.4 / 56.2, with a first in 14 / 21 / 19 / 16 / 17 / 21% (the aim was a third). Men rated 90+ on
ending deals sold for one prospect or one pick not a first: one in sixty seasons (Tage Thompson, 91, for one prospect, November, seed 5). A `TRADES=0` run of seeds 1 to 3 gives the same table
as before this task, row for row.

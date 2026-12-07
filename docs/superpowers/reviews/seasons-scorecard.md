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
- Retirements a year: the mean of summers 2 to 10 (gated). Summer 1 (the file's first summer, about 110 men) is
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
| potential | err (base / per82) | 6 / 0.5 | 7 / 3 |
| retire | from / base / perYear / perOverall | 35 / .12 / .10 / .02 | 34 / .5 / .2 / .035 |
| retire | under (from / chance) | 32 / .5 | 32 / 1 |
| retire | replacement (F / D / G) | 12 / 6 / 2 | 2 / 1 / 1 |
| rookies | level mean / sd | 70 / 3.5 | 70.5 / 4 |
| rookies | ceiling | 0.6 to 2.6 | 1.8 to 3.3 (fix round 1; was 2.0 to 2.8) |
| rookies | habits (new, fix round 1) | (the blend's habits) | shoot and pass from a league skater of his group near his potential overall: one of the 15 nearest, outer quarter at each end by shoot habit left out (`near` 15, `outer` 0.25) |

## Seeds 1 to 3 (fitted), 10 seasons

`npm run seasons:scorecard -- 3 10`

| measure | band | seed 1 | seed 2 | seed 3 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.04–3.16 | 3.04–3.14 | 3.08–3.16 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 133.8 | 127.7 | 125.4 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.68 | +0.76 | +0.25 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.92 | -0.42 | -0.76 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.73 | 27.83 | 27.82 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.5 | 4.8 | 4.6 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.33 | 28.61 | 28.57 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.34 | +3.19 | +3.24 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.90 | +0.89 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.03 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.46 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.22 | -1.18 | -1.16 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 12.6 | 12.6 | 10.7 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 53.0 | 60.0 | 61.6 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 56.7 | 55.9 | 56.7 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.64 | 4.60 | 4.62 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | -2.7 | -1.6 | -4.8 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 13.5 | 13.9 | 13.6 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 147 | 145 | 158 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 90 | 74 | 63 | **OUT** |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 4.4 | 4.8 | 5.4 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 4.9 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 13.3 | 11.5 | 12.7 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 10.4 | 5.5 / 7.0 | 5.4 / 8.4 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 5.4 / 6.5 | 4.3 / 4.3 | 5.3 / 6.3 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 4.8 / 4.8 | 0.0 / 14.3 | 5.3 / 0.0 | IN |

## Seeds 1 to 3 (fitted), 20 seasons

`npm run seasons:scorecard -- 3 20`. The ten-season rows are read on seasons 1 to 10, so they match the table above;
the goals-a-game and runaway rows read all 20 seasons.

| measure | band | seed 1 | seed 2 | seed 3 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.04–3.18 | 3.02–3.16 | 3.06–3.17 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 133.8 | 127.7 | 125.4 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.68 | +0.76 | +0.25 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.92 | -0.42 | -0.76 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.73 | 27.83 | 27.82 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.5 | 4.8 | 4.6 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.33 | 28.61 | 28.57 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.34 | +3.19 | +3.24 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.90 | +0.89 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.03 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.46 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.22 | -1.18 | -1.16 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 12.8 | 14.8 | 13.6 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 62.1 | 64.6 | 62.1 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 56.7 | 55.9 | 56.7 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.64 | 4.60 | 4.62 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | -2.7 | -1.6 | -4.8 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 13.5 | 13.9 | 13.6 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 157 | 150 | 158 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 90 | 90 | 70 | **OUT** |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 4.4 | 4.8 | 5.4 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 4.9 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 13.3 | 11.5 | 12.7 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 10.4 | 5.5 / 7.0 | 5.4 / 8.4 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 5.4 / 6.5 | 4.3 / 4.3 | 5.3 / 6.3 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 4.8 / 4.8 | 0.0 / 14.3 | 5.3 / 0.0 | IN |
| Long run: ten best skaters, mean of the last three seasons, against season 1 | within 1.5 | -0.83 | -0.17 | -0.70 | IN |
| Long run: mean scoring leader, seasons 11 to 20 (82-game pace) | 120 to 145 | 134.1 | 130.6 | 120.0 | **OUT** |

## Seen seeds 4 to 9, 10 seasons

These seeds were run during the first fit and looked at, so they are not out of sample.
`npm run seasons:scorecard -- 6 10 4 4`

| measure | band | seed 4 | seed 5 | seed 6 | seed 7 | seed 8 | seed 9 | |
|---|---|---:|---:|---:|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.06–3.17 | 3.04–3.18 | 3.06–3.18 | 3.09–3.19 | 3.04–3.21 | 2.96–3.13 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 129.4 | 131.2 | 131.3 | 135.5 | 134.4 | 131.1 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.40 | +0.36 | +0.76 | +0.51 | +0.39 | +0.36 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.37 | -1.11 | -0.21 | -0.25 | -0.10 | -0.39 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.89 | 27.77 | 27.76 | 27.72 | 27.77 | 27.83 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 5.3 | 4.3 | 4.8 | 4.6 | 4.1 | 4.5 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.87 | 28.64 | 28.59 | 28.28 | 28.61 | 28.48 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.24 | +3.18 | +3.22 | +3.33 | +3.22 | +3.18 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.88 | +0.92 | +0.89 | +0.89 | +0.88 | +0.91 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.04 | -0.04 | -0.04 | -0.04 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.47 | -0.46 | -0.46 | -0.47 | -0.49 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.17 | -1.18 | -1.18 | -1.22 | -1.14 | -1.27 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 11.8 | 15.1 | 10.8 | 7.8 | 10.6 | 10.9 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 56.8 | 65.6 | 64.1 | 55.3 | 48.2 | 60.0 | **OUT** |
| Retirements a year (summers 2 to 10) | 50 to 110 | 56.6 | 53.8 | 56.0 | 55.8 | 54.9 | 55.1 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.60 | 4.58 | 4.60 | 4.62 | 4.61 | 4.63 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | +2.7 | -3.4 | -1.5 | -1.5 | +2.0 | -1.0 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 11.3 | 10.6 | 11.5 | 13.0 | 13.0 | 13.8 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 147 | 143 | 147 | 159 | 169 | 158 | **OUT** |
| Most goals by one player in a season (raw, every season) | at most 80 | 73 | 76 | 75 | 76 | 66 | 75 | IN |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 4.2 | 3.8 | 6.1 | 6.4 | 5.4 | 3.8 | **OUT** |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 4.9 (all seeds) |  |  |  |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 14.8 | 12.4 | 11.5 | 13.4 | 13.9 | 11.6 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 5.0 / 11.5 | 4.5 / 8.0 | 7.0 / 5.0 | 8.6 / 6.1 | 6.0 / 10.6 | 4.0 / 8.0 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 3.3 / 7.7 | 2.1 / 10.5 | 3.2 / 6.3 | 3.1 / 8.3 | 4.2 / 5.3 | 2.1 / 8.3 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 0.0 / 15.0 | 5.0 / 5.0 | 10.5 / 5.3 | 0.0 / 10.5 | 4.5 / 4.5 | 9.1 / 4.5 | IN |

## Out-of-sample seeds 10 to 12, 10 seasons

`npm run seasons:scorecard -- 3 10 4 10`

| measure | band | seed 10 | seed 11 | seed 12 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.05–3.22 | 3.08–3.14 | 3.07–3.16 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 128.9 | 129.1 | 128.9 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.35 | +0.28 | +0.60 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.88 | -1.18 | -0.26 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.87 | 27.93 | 27.76 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.8 | 5.1 | 4.5 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.62 | 28.77 | 28.34 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.22 | +3.19 | +3.37 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.91 | +0.86 | +0.90 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.45 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.19 | -1.15 | -1.17 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 7.8 | 13.1 | 8.8 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 58.0 | 58.6 | 55.2 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 55.8 | 55.0 | 55.6 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.59 | 4.59 | 4.62 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | +1.8 | -2.9 | -2.5 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 13.8 | 14.5 | 13.0 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 144 | 157 | 140 | IN |
| Most goals by one player in a season (raw, every season) | at most 80 | 92 | 76 | 91 | **OUT** |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 4.4 | 2.8 | 5.5 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 4.2 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 11.7 | 10.7 | 12.2 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 5.0 / 7.5 | 3.5 / 7.0 | 6.6 / 7.1 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 4.3 / 6.5 | 2.1 / 9.4 | 3.3 / 7.7 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 0.0 / 9.5 | 0.0 / 9.5 | 4.5 / 0.0 | IN |

## Unseen seeds 13 to 15, 10 seasons (run once at the final values, not fitted)

`npm run seasons:scorecard -- 3 10 4 13`

| measure | band | seed 13 | seed 14 | seed 15 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, every season | 2.90 to 3.25 | 3.04–3.17 | 3.00–3.21 | 3.00–3.14 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 130.5 | 139.6 | 129.2 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | +0.83 | +0.27 | +0.40 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.55 | -0.71 | -0.15 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.69 | 27.86 | 27.85 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.5 | 4.8 | 4.8 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.33 | 28.76 | 28.30 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.26 | +3.23 | +3.29 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.89 | +0.89 | +0.91 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.44 | -0.47 | -0.47 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.19 | -1.14 | -1.19 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 12.6 | 11.1 | 10.0 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 53.3 | 52.8 | 58.2 | IN |
| Retirements a year (summers 2 to 10) | 50 to 110 | 55.8 | 56.3 | 55.4 | IN |
| Closed-season save, largest of every season (MB) | under 4.8 | 4.61 | 4.65 | 4.67 | IN |
| Closed-season save after season 10 against season 1 (%) | at most +3 | +0.5 | +2.9 | -4.3 | IN |
| Largest one-year gain in overall, any player (every season) | at most 16 | 13.3 | 12.2 | 11.7 | IN |
| Most points by one player in a season (raw, every season) | at most 165 | 167 | 158 | 154 | **OUT** |
| Most goals by one player in a season (raw, every season) | at most 80 | 68 | 75 | 70 | IN |
| New league, shown Franchise of unlocked (%) | 1 to 6 | 2.9 | 4.5 | 4.1 | IN |
| New league, shown Franchise of unlocked, mean over the seeds (%) | 1 to 5 | 3.8 (all seeds) |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%) | at most 15 | 12.1 | 12.8 | 12.2 | IN |
| New league, forwards: Franchise / Elite share (%) | each at most 25 | 4.0 / 9.0 | 5.1 / 8.1 | 4.9 / 7.4 | IN |
| New league, defencemen: Franchise / Elite share (%) | each at most 25 | 1.1 / 8.4 | 4.3 / 7.6 | 3.2 / 9.5 | IN |
| New league, goalies: Franchise / Elite share (%) | each at most 25 | 0.0 / 15.8 | 0.0 / 13.6 | 0.0 / 9.1 | IN |

## Every OUT, plainly

- **Most goals by one player, at most 80: OUT on seeds 1 (90), 10 (92), 12 (91), and at 20 seasons on seeds 1 (90) and
  2 (90).** On seed 1 it is Trevor Connelly, a file player (shoot habit 0.88, overall 85 at 20, 93 to 94 by 24 to 26),
  who scores 85 to 90 goals three seasons running; no rookie value reaches him, and the data may not change. The
  only value seen to hold him under 80 is a larger growth headroom (45), which also takes the dressed overall down 0.6
  to 1.0, the ten best skaters down 1.5 to 1.8 in ten seasons and 3.3 to 4.2 in twenty, and the long-run leader to
  111 to 115 (trial 6 below). On seed 2 at season 17 it is a generated rookie, Hudson Brooks (overall 94, shoot habit
  0.42, 90 goals, then 64 the next season).
- **Most points by one player, at most 165: OUT on seeds 8 (169) and 13 (167).** In band on seeds 1 to 3 at 10 and 20
  seasons.
- **Players whose shown tier at the lock differs from the tier at 20, 35 to 65: OUT on seed 5 (65.6).** This row moves
  by about 3 points between seeds at the same values (60.4 to 68.2 across the trials on seeds 1 to 3).
- **New league, Franchise per league, 1 to 6: OUT on seed 7 (6.4).** The mean over seeds 4 to 9 is in band.
- **Long run, mean scoring leader of seasons 11 to 20, 120 to 145: OUT on seed 3 (120.0 printed, just under 120 before
  rounding).** Seeds 1 and 2 are 134.1 and 130.6.
- No other row is OUT on any seed.

## Fix round 1 trials (seeds 1 to 3, 20 seasons; budget 8)

| trial | values | OUT rows |
|---|---|---|
| 1 | rookie habits from a random one of the 15 nearest (all of them); ceiling 2.0 to 2.8 | tier 65.5; points 167; goals 96 / 83; long-run top ten -3.01 / -1.67 / -3.20; long-run leader 119.7 |
| 2 | ceiling 2.6 to 3.4 | goals a game 3.33 to 3.36; dressed overall +1.6 to +2.0; tier 65.6; goals 114 / 85 / 93 |
| 3 | ceiling 2.1 to 3.1 | tier 68.2; goals 93 / 97; long-run top ten -1.70 |
| 4 | ceiling 1.8 to 3.4 | largest gain 16.3; goals 91 / 94 |
| 5 | habits from the middle half by shoot habit; ceiling 1.8 to 3.3 (**kept**) | goals 90 / 90; long-run leader 120.0 on seed 3 |
| 6 | trial 5 habits, headroom 45, ceiling 1.9 to 3.4 | goals a game; dressed overall -1.05; ten best -1.80; top-50 age 29.3; tier 66.9; long-run top ten -3.3 to -4.2; long-run leader 111 to 115 (goals IN: 76 / 73 / 73) |
| 7 | headroom 38, ceiling 1.9 to 3.5 | tier 66.2; goals 86; long-run leader 118.6 |
| 8 | ceiling 1.9 to 3.4 | goals a game 3.29; dressed overall +1.05; tier 67.9; largest gain 16.4; goals 98 / 81 |

The two rows that fight: **most goals by one player (at most 80)** against **the long-run ten best skaters and
scoring leader** (and, at ten seasons, the dressed overall and the ten best skaters). What holds the goal row down
(slower growth near the top) is what lets the top of the league slide over twenty seasons.

## Notes

- Retirements in summer 1 are about 110 to 115 a seed (the file's oldest men going at once); summers 2 to 10 sit near
  55 to 58. The share of dressed players aged 32 or older is about 25% in season 1 and 18% to 25% after.
- The closed-season save is 4.4 to 4.7 MB on every season of every seed, almost all of it the season's results (the
  user team's full box scores kept by stage 1); at the next season's start it is about 1.44 MB. After season 10 it is
  within a few percent of after season 1.
- The scoring leader and the goal leader are sensitive to how far generated rookies can grow: a wide rookie ceiling
  (0.8 to 4.5, an early fit) let a rookie grow 20 points in a year and score 130 goals.

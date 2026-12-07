# Seasons scorecard (seasons roll over, Task 5)

`npm run seasons:scorecard -- [seeds=3] [seasons=10] [workers=4] [firstSeed=1]` plays the real league file
(packages/data/league.json) with the real stats sim and growth on, every team left to the coach (the user team is the
first and gets no hand-set lines). Each season: the regular season, the playoffs, `closeSeason`, `startNextSeason`.
One seed a worker; 3 seeds x 10 seasons take about 23 s on 4 workers (about 22 s a seed). It prints a row per bar and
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
- Retirements a year: the mean over the summers.
- Save: `saveToJson` of the state after the last season is closed (results still in it: the largest point).
- New league (extra bar, ruling of 2026-12-07): the shown tiers of a new league on the real file, growth on, averaged
  over the seeds run (the bar is read on seeds 1 to 3): of unlocked men, Franchise 1% to 5%, Franchise plus Elite at most
  15%, and in each group no tier above Top line / Top pair / Starter (Franchise, Elite) over a quarter.

## Fitted values (packages/league/src/tuning.ts)

| block | value | start | final |
|---|---|---|---|
| growth | close (far / near) | .34 / .10 | .55 / .55 |
| growth | gapPerYear | 1.5 | 1.0 |
| growth | goalieGapPerYear (new knob) | (1.5, shared) | 0.35 |
| growth | headroom (new knob: gap times (99 - attribute) / headroom, at most 1; 0 = off) | (off) | 35 |
| growth | playedFloor | 0.4 | 0.7 |
| potential | err (base / per82) | 6 / 0.5 | 7 / 3 |
| retire | from / base / perYear / perOverall | 35 / .12 / .10 / .02 | 34 / .5 / .2 / .035 |
| retire | under (from / chance) | 32 / .5 | 32 / 1 |
| retire | replacement (F / D / G) | 12 / 6 / 2 | 2 / 1 / 1 |
| rookies | level mean / sd | 70 / 3.5 | 70.5 / 4 |
| rookies | ceiling | 0.6 to 2.6 | 2.0 to 2.8 |

## Seeds 1 to 3 (fitted), 10 seasons

| measure | band | seed 1 | seed 2 | seed 3 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, each season | 2.90 to 3.25 | 3.02–3.16 | 3.07–3.16 | 3.06–3.16 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 134.2 | 131.0 | 131.6 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | -0.17 | +0.28 | -0.09 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -1.13 | -0.47 | -0.92 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.79 | 27.81 | 27.85 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.6 | 4.8 | 4.7 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.38 | 28.50 | 28.53 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.08 | +3.01 | +3.09 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.87 | +0.86 | +0.86 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.03 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.46 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.22 | -1.18 | -1.15 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 14.4 | 11.6 | 9.1 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 54.2 | 62.1 | 55.8 | IN |
| Retirements a year | 60 to 110 | 61.0 | 62.8 | 61.1 | IN |
| Save after the last season, as JSON (MB) | under 4.5 | 4.45 | 4.36 | 4.43 | IN |
| New league, shown Franchise of unlocked (%, mean over seeds) | 1 to 5 | 4.9 |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%, mean over seeds) | at most 15 | 12.5 |  |  | IN |
| New league, forwards: largest tier above Top line (%, mean over seeds) | at most 25 | Franchise 5.0, Elite 8.6 |  |  | IN |
| New league, defencemen: largest tier above Top pair (%, mean over seeds) | at most 25 | Franchise 5.0, Elite 5.7 |  |  | IN |
| New league, goalies: largest tier above Starter (%, mean over seeds) | at most 25 | Franchise 3.3, Elite 6.3 |  |  | IN |

## Seeds 4 to 6 (fresh), 10 seasons

| measure | band | seed 4 | seed 5 | seed 6 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, each season | 2.90 to 3.25 | 3.01–3.18 | 3.05–3.18 | 3.06–3.14 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 131.1 | 127.5 | 129.2 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | -0.25 | -0.22 | +0.36 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.73 | -1.39 | -0.23 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.96 | 27.82 | 27.79 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 5.4 | 4.5 | 4.8 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.72 | 28.70 | 28.57 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.04 | +3.03 | +3.02 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.83 | +0.87 | +0.85 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.04 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.47 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.18 | -1.17 | -1.18 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 12.4 | 15.6 | 10.4 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 62.5 | 64.4 | 60.9 | IN |
| Retirements a year | 60 to 110 | 60.8 | 61.7 | 61.6 | IN |
| Save after the last season, as JSON (MB) | under 4.5 | 4.40 | 4.41 | 4.42 | IN |
| New league, shown Franchise of unlocked (%, mean over seeds) | 1 to 5 | 4.7 |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%, mean over seeds) | at most 15 | 12.9 |  |  | IN |
| New league, forwards: largest tier above Top line (%, mean over seeds) | at most 25 | Franchise 5.5, Elite 8.2 |  |  | IN |
| New league, defencemen: largest tier above Top pair (%, mean over seeds) | at most 25 | Franchise 2.9, Elite 8.2 |  |  | IN |
| New league, goalies: largest tier above Starter (%, mean over seeds) | at most 25 | Franchise 5.2, Elite 8.4 |  |  | IN |

## Seeds 7 to 9 and 10 to 12 (fresh), 10 seasons

| measure | band | seed 7 | seed 8 | seed 9 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, each season | 2.90 to 3.25 | 3.06–3.19 | 3.06–3.19 | 2.99–3.12 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 138.9 | 134.6 | 127.5 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | -0.25 | -0.17 | -0.18 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -0.53 | -0.17 | -0.96 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.76 | 27.78 | 27.89 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.6 | 4.1 | 4.6 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.40 | 28.57 | 28.56 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.10 | +3.08 | +2.99 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.84 | +0.84 | +0.86 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.47 | -0.49 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.23 | -1.15 | -1.27 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 8.4 | 11.5 | 11.4 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 56.4 | 52.9 | 57.8 | IN |
| Retirements a year | 60 to 110 | 61.1 | 61.9 | 61.3 | IN |
| Save after the last season, as JSON (MB) | under 4.5 | 4.61 | 4.51 | 4.39 | **OUT** |
| New league, shown Franchise of unlocked (%, mean over seeds) | 1 to 5 | 5.2 |  |  | **OUT** |
| New league, shown Franchise + Elite of unlocked (%, mean over seeds) | at most 15 | 13.0 |  |  | IN |
| New league, forwards: largest tier above Top line (%, mean over seeds) | at most 25 | Franchise 6.2, Elite 8.2 |  |  | IN |
| New league, defencemen: largest tier above Top pair (%, mean over seeds) | at most 25 | Franchise 3.1, Elite 7.3 |  |  | IN |
| New league, goalies: largest tier above Starter (%, mean over seeds) | at most 25 | Franchise 4.5, Elite 6.5 |  |  | IN |

| measure | band | seed 10 | seed 11 | seed 12 | |
|---|---|---:|---:|---:|:-:|
| Goals a game, each season | 2.90 to 3.25 | 3.04–3.20 | 3.04–3.15 | 3.08–3.16 | IN |
| Mean scoring leader (82-game pace) | 120 to 145 | 132.0 | 126.3 | 130.0 | IN |
| Mean overall of dressed players, against season 1 (worst season) | within 1.0 | -0.25 | -0.20 | +0.32 | IN |
| Mean overall of the ten best skaters, against season 1 (worst season) | within 1.5 | -1.24 | -1.37 | -0.71 | IN |
| Mean age of dressed players | 26.5 to 28.5 | 27.90 | 27.93 | 27.78 | IN |
| Share of dressed players 35 or older (%) | 3 to 8 | 4.9 | 5.0 | 4.5 | IN |
| Mean age of the 50 top scorers | 25 to 29 | 28.64 | 28.64 | 28.39 | IN |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 | +3.03 | +2.97 | +3.17 | IN |
| Mean yearly change in overall, ages 23 to 26 | 0 to +1.5 | +0.88 | +0.81 | +0.86 | IN |
| Mean yearly change in overall, ages 27 to 30 | −0.5 to +0.5 | -0.03 | -0.04 | -0.04 | IN |
| Mean yearly change in overall, ages 31 to 34 | −1.5 to −0.3 | -0.47 | -0.45 | -0.46 | IN |
| Mean yearly change in overall, ages 35 and up | −3 to −1 | -1.18 | -1.15 | -1.17 | IN |
| Rookies whose best season ends 8+ overall from the first estimate (%) | 5 to 20 | 8.2 | 13.8 | 8.9 | IN |
| Players whose shown tier at the lock differs from the tier at 20 (%) | 35 to 65 | 55.7 | 58.6 | 54.0 | IN |
| Retirements a year | 60 to 110 | 61.6 | 61.1 | 61.9 | IN |
| Save after the last season, as JSON (MB) | under 4.5 | 4.55 | 4.40 | 4.46 | **OUT** |
| New league, shown Franchise of unlocked (%, mean over seeds) | 1 to 5 | 4.2 |  |  | IN |
| New league, shown Franchise + Elite of unlocked (%, mean over seeds) | at most 15 | 11.6 |  |  | IN |
| New league, forwards: largest tier above Top line (%, mean over seeds) | at most 25 | Franchise 5.0, Elite 7.2 |  |  | IN |
| New league, defencemen: largest tier above Top pair (%, mean over seeds) | at most 25 | Franchise 3.2, Elite 7.8 |  |  | IN |
| New league, goalies: largest tier above Starter (%, mean over seeds) | at most 25 | Franchise 1.5, Elite 6.3 |  |  | IN |

## Notes

- The save row is not a growth property: the save after season 1 is closed is already 4.47 to 4.61 MB on these seeds
  (almost all of it the season's results, the user team's full box scores kept by stage 1), and the save after season 10
  is closed is the same or smaller (4.36 to 4.61). At the next season's start it is 1.42 MB. Whether it passes depends
  on the seed (how far the user team goes in the playoffs), and no value in the four tuning blocks moves it.
- Retirements sit near 61 to 62 on every seed: with nobody retiring under 32 (a pinned rule) and rookies entering at 19
  to 23, a career lasts at least about ten years, which caps the yearly count of about 805 men near the low 60s.
- The scoring leader is sensitive to how far generated rookies can grow: with a wider rookie ceiling (0.8 to 4.5, an
  earlier fit) a rookie on seed 4 grew 20 points in a year and scored 130 goals beside McDavid; the final ceiling (2.0 to
  2.8) keeps the largest yearly gain near 12.
- New league on seeds 7 to 9: shown Franchise 5.2% (the bar is read on seeds 1 to 3, where it is 4.9%).

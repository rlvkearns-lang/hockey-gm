# Real-league season scorecard (Task 6, fix round 1)

This scorecard plays the committed `packages/data/league.json` (the 32 real clubs and their real 1,344-game schedule) through the season layer and the stats sim, and reads the result against the NHL. It covers one hundred regular seasons, seeds 1–100.

- **Produced by:** `npm run season:scorecard` (packages/league/scripts/season-scorecard.ts, 100 seasons on 4 workers, about 34 s).
- **Code:** commit `c887cab` (league.json rebuilt after the last TUNING change).
- **Fix round 1:**
  - The coach orders lines and power-play units by role values.
  - The power play's first unit takes 76% of the time.
  - Goalies rotate by the gap between their overalls.
  - Scoring styles carry their weight in the overall.
  - The finishing shrink eases with games.
  - The season-shape test runs on 40 seasons.

## Sources of the NHL readings

- **League rows:** the Task 3 reference (`packages/sim/src/reference.ts`): the NHL's stats service for 2025-26, with bands.
- **Season shape:** the 2025-26 regular season, from the snapshot `data/nhl/2026-12-05/season-20252026`. Skaters come from `skater-summary.json` and `skater-timeonice.json`, with ranks over men with 40+ games. Goalies come from `goalie-summary.json`, with save % over 30+ games. The busiest goalie's share is each club's most-starting goalie's share of its goalies' starts.
- **Deployment:** the blended real ice time a game, from both seasons:
  - 2025-26 from `season-20252026/skater-timeonice.json`;
  - 2026-27 to date from `skater-timeonice.json`;
  - this season's games weighted 1.5, as the ratings blend them.

  This replaces the review's comparison against 2025-26 alone, which made a declining veteran look like a miss.
- **Club pace:** `standings.json` (2026-27 to date, scaled to 84 games).
- **Sim counts:** each season's totals × 82/84.

## Before and after (100 seasons, seeds 1–100)

"Before" is head `bedb8e2` (Task 6 as approved), read with this scorecard script.

| reading | NHL | before | after |
|---|---:|---:|---:|
| goals a game | 3.082 | 3.061 | 3.062 |
| power-play % | 21.11 (19.61–22.61) | 21.58 | 22.23 |
| short-handed goals | .078 (.073–.083) | .081 | .076 |
| blocks | 14.19 (13.34–15.04) | 14.95 | 14.73 |
| to shootout % | 36.5 (35–38) | 35.83 | 36.17 |
| shootout success % | 32.59 (31.09–34.09) | 33.45 | 33.05 |
| shutouts a season | 3.531 | 3.527 | 3.516 |
| club points SD | 12.97 (12.19–13.75) | 14.41 | 14.74 |
| scoring leader (mean) | 138 | 133.0 | 130.2 |
| seasons with a leader over 150 | | 1 of 100 | 8 of 100 |
| 100-point players | 8 | 7.0 | 6.4 |
| 50-goal players | 2 | 2.0 | 1.9 |
| 40-goal players | 15 | 15.6 | 13.8 |
| goal leader | 53 | 55.5 | 54.9 |
| forward ice time: top, 30th | 22.99, 20.18 | 23.11, 21.48 | 22.41, 20.92 |
| defenceman ice time: top | 27.74 | 26.14 | 26.53 |
| power-play time: top, 10th, 30th, 60th | 4.49, 3.92, 3.52, 3.28 | 3.42, 3.28, 3.14, 3.01 | 3.88, 3.72, 3.55, 3.41 |
| goalies with 30+ games | 51 | 37.8 | 52.1 |
| busiest goalie's share of starts | 59.4% | 68.8% | 62.4% |
| best / worst starter save % | .921 / .870 | .915 / .872 | .917 / .868 |
| ice-time correlation, forwards: all, even strength | | .837, .756 | .891, .881 |
| ice-time correlation, defencemen: all, even strength | | .805, .712 | .865, .800 |
| ice-time correlation, power play | | .801 | .829 |
| points gap vs ice-time gap; vs power-play gap | | .528; .460 | .481; .435 |
| regulars' points / goals correlation | ≥ .80 / ≥ .70 | .924 / .895 | .933 / .910 |

The review counted 6 leaders over 150 in seeds 2001–2100. On seeds 1–100 the approved model read 1.

## How often the scoring leader passes 150

The earlier version of this document said one season in 100 passes 150. That was true of seeds 1–100 only; the review found 6 in 100 on seeds 2001–2100.

The league leader is nearly always McDavid. His simulated season averages about 130–136 points with a standard deviation of about 13, close to his real season-to-season spread. So a season over 150 comes in about 3–12% of seasons, depending on the window:

| seeds | seasons over 150 |
|---|---|
| 1–100 | 8 of 100 |
| 1001–1040 | 1 of 40 |
| 2001–2040 | 0 of 40 |
| 3001–3040 | 4 of 40 (exactly the 10% bar) |
| 4001–4040 | 0 of 40 |
| 5001–5040 | 2 of 40 |

## The test's windows (ruling T6.3)

`packages/league/test/season-shape.test.ts` now plays 40 seasons, seeds 1–40, and has 12 tests. `SEASON_SHAPE_FIRST=<seed>` runs the same test on other seeds. All 12 tests pass on seeds 1–40 and on each of the five fresh windows, 1001–1040 through 5001–5040.

| window | PP % | SH goals | to SO % | SO success % | shutouts | blocks | leader mean | over 150 | D even-strength corr. |
|---|---|---|---|---|---|---|---|---|---|
| 1001–1040 | 22.34 | .077 | 36.29 | 33.09 | 3.578 | 14.71 | 127.9 | 1 | .800 |
| 2001–2040 | 22.31 | .076 | 36.01 | 33.31 | 3.580 | 14.71 | 129.4 | 0 | .799 |
| 3001–3040 | 22.39 | .076 | 36.21 | 33.01 | 3.475 | 14.74 | 131.7 | 4 | .799 |
| 4001–4040 | 22.26 | .077 | 36.72 | 33.09 | 3.496 | 14.74 | 129.9 | 0 | .799 |
| 5001–5040 | 22.25 | .077 | 36.34 | 33.41 | 3.500 | 14.72 | 130.1 | 2 | .800 |

## What could not be held

- **Club points SD** reads 14.74 against 12.97. That is within the brief's 20% bar (+14%) but out of its Task 3 band: the real rosters are more unequal than the generated clubs.
- **Power-play % (22.2) sits near the top of its band (22.61).**
  - The real clubs' first units are much stronger than their second units, and the generated clubs' units are flat.
  - The kill's clears slope (.024) holds both: the generated clubs read 20.4 and the real league 22.2.
- **Defencemen's even-strength ice-time correlation reads .80**, at the T6.4a target with no margin, so its test bar is .77.
  - Partners on a sim pair play the same minutes, which caps the correlation.
- **Elite scorers still read low.**
  - Kucherov (102 against 140), MacKinnon (97 against 130) and the review's true misses Kadri (14.5 minutes against a blend of 18.75; 1.1 power-play minutes against 3.4) and Oleksiak (22.9 against 17.1) remain.
  - Their role values (from their ratings) rank them below club-mates the NHL plays less.
  - The flatter forward shares (needed for the 30th forward's ice time) also take time from every first line.
- **Ovechkin is not a miss.** He is a declining veteran who is correctly not promoted.
  - Real: 17.45 minutes and 4.49 power-play minutes in 2025-26, then 13.14 and 2.67 in 2026-27 to date, with 1-6-7 in 26 games.
  - Sim: 14.1 minutes and 1.1 power-play minutes.
  - The sim's power-play time is below even this season's.

## The 100-season card (verbatim)

100 seasons, 134400 regular-season games.

### League rows (Task 3 reference, 2025-26)

| row | NHL | band | sim | in band |
|---|---:|---:|---:|:-:|
| goals | 3.082 | 2.897–3.266 | 3.062 | in |
| shots | 27.83 | 26.16–29.50 | 27.64 | in |
| shotAttempts | 58.27 | 54.77–61.76 | 58.91 | in |
| savePct | 89.58 | 88.08–91.08 | 89.55 | in |
| powerPlays | 2.879 | 2.706–3.052 | 2.894 | in |
| powerPlayPct | 21.11 | 19.61–22.61 | 22.23 | in |
| shortHandedGoals | 0.078 | 0.073–0.083 | 0.076 | in |
| emptyNetGoals | 0.194 | 0.182–0.205 | 0.195 | in |
| penaltyMinutes | 6.767 | 6.361–7.173 | 6.843 | in |
| hits | 20.45 | 19.22–21.68 | 20.60 | in |
| blocks | 14.19 | 13.34–15.04 | 14.73 | in |
| giveaways | 14.93 | 14.04–15.83 | 15.36 | in |
| takeaways | 4.611 | 4.334–4.888 | 4.565 | in |
| faceoffsWon | 28.01 | 26.33–29.69 | 28.08 | in |
| faceoffShare | 50.00 | 48.50–51.50 | 50.00 | in |
| pastRegulation | 24.85 | 23.35–26.35 | 23.66 | in |
| toShootout | 36.50 | 35.00–38.00 | 36.17 | in |
| shootoutSuccess | 32.59 | 31.09–34.09 | 33.05 | in |
| homeWins | 52.21 | 50.71–53.71 | 52.91 | in |
| shutoutsPerSeason | 3.531 | 3.319–3.743 | 3.516 | in |
| pointsSd | 12.97 | 12.19–13.75 | 14.74 | **OUT** |
| defenceGoalShare | 15.16 | 13.66–16.66 | 16.34 | in |
| defenceAssistShare | 31.27 | 29.77–32.77 | 30.70 | in |

pointsSd is each season's 84-game points times 82/84; best club COL 116.1, worst VAN 67.7 (mean 84-game points over the seasons).

### Season shape (82-game pace; NHL 2025-26 from the snapshot)

| reading | NHL | sim mean | sim range over seasons | note |
|---|---:|---:|---:|---|
| scoring leader (points) | 138.0 | 130.2 | 110.3–155.2 | most points, 82-game pace |
| 100-point players | 8.0 | 6.4 | 1.0–12.0 |  |
| 50-goal players | 2.0 | 1.9 | 0.0–6.0 |  |
| 40-goal players | 15.0 | 13.8 | 8.0–21.0 |  |
| goal leader | 53.0 | 54.9 | 46.9–72.2 |  |
| forward ice time a game, top (min) | 22.99 | 22.41 | 22.16–22.88 | 40+ games |
| forward ice time a game, 30th (min) | 20.18 | 20.92 | 20.79–21.11 | 40+ games |
| forward ice time a game, 90th (min) | 18.23 | 18.15 | 17.98–18.28 | 40+ games |
| forward ice time a game, 180th (min) | 15.89 | 14.84 | 14.77–14.92 | 40+ games |
| defenceman ice time a game, top (min) | 27.74 | 26.53 | 26.28–26.93 | 40+ games |
| defenceman ice time a game, 30th (min) | 23.09 | 23.38 | 23.22–23.50 | 40+ games |
| defenceman ice time a game, 60th (min) | 21.62 | 21.39 | 21.20–21.56 | 40+ games |
| defenceman ice time a game, 120th (min) | 18.75 | 18.16 | 18.03–18.30 | 40+ games |
| power-play ice time a game, top (min) | 4.49 | 3.88 | 3.60–4.25 | 40+ games |
| power-play ice time a game, 10th (min) | 3.92 | 3.72 | 3.51–3.98 | 40+ games |
| power-play ice time a game, 30th (min) | 3.52 | 3.55 | 3.39–3.70 | 40+ games |
| power-play ice time a game, 60th (min) | 3.28 | 3.41 | 3.30–3.51 | 40+ games |
| power-play ice time a game, 120th (min) | 2.85 | 3.17 | 3.00–3.28 | 40+ games |
| best save % (30+ games) | .921 | .917 | .910–.929 |  |
| worst save % (30+ games) | .870 | .868 | .843–.878 |  |
| goalies with 30+ games | 51.0 | 52.1 | 47.0–57.0 |  |
| club's busiest goalie, share of starts (%) | 59.4 | 62.4 | 60.5–64.4 | mean over clubs |
| most shutouts | 7.0 | 6.4 | 3.9–9.8 |  |
| share of goals: C | 39.2 | 40.2 | 38.9–41.7 | percent |
| share of goals: LW | 22.3 | 20.4 | 19.4–21.5 | percent |
| share of goals: RW | 23.3 | 23.1 | 21.8–23.9 | percent |
| share of goals: D | 15.2 | 16.3 | 14.9–17.7 | percent |

### Regulars (493: 40+ NHL games in 2025-26, dressed in the sim)

Correlation of simulated and real per-game: goals 0.910, assists 0.920, points 0.933, shots 0.807. Points per 82: real mean 43.5 sd 23.5, sim mean 39.8 sd 21.2.

Twenty worst misses (points per 82, then goals-assists-points-shots per 82, real -> sim):

| player | club | pos | real GP | real G-A-P-S | sim G-A-P-S | points gap |
|---|---|---|---:|---|---|---:|
| Nikita Kucherov | TBL | RW | 76 | 47-93-140-249 | 37-65-102-250 | -38 |
| Nathan MacKinnon | COL | C | 80 | 54-76-130-359 | 39-58-97-231 | -33 |
| Jason Zucker | BUF | LW | 62 | 32-28-60-169 | 15-16-31-109 | -28 |
| Mats Zuccarello | LAK | RW | 59 | 21-54-75-170 | 17-31-48-133 | -27 |
| Alex Ovechkin | WSH | LW | 82 | 32-32-64-244 | 15-22-38-120 | -26 |
| Troy Terry | ANA | RW | 61 | 26-51-77-216 | 21-30-51-162 | -26 |
| Macklin Celebrini | SJS | C | 82 | 45-70-115-287 | 37-55-91-231 | -24 |
| Tom Wilson | WSH | RW | 72 | 34-36-71-174 | 21-26-47-139 | -23 |
| Sidney Crosby | PIT | C | 68 | 35-54-89-193 | 25-41-67-167 | -23 |
| William Nylander | TOR | RW | 65 | 38-62-100-197 | 28-49-78-190 | -22 |
| Evgeni Malkin | PIT | C | 56 | 28-62-89-217 | 23-45-68-144 | -21 |
| Simon Holmstrom | NYI | RW | 79 | 20-23-43-104 | 29-35-64-192 | 21 |
| Corey Perry | LAK | RW | 72 | 19-23-42-129 | 9-12-21-68 | -21 |
| David Pastrnak | BOS | RW | 77 | 31-76-106-278 | 31-54-85-237 | -21 |
| Artemi Panarin | LAK | LW | 78 | 29-59-88-235 | 27-41-67-216 | -21 |
| Oliver Ekman-Larsson | TOR | LD | 78 | 8-33-41-114 | 4-16-20-84 | -21 |
| Matt Duchene | DAL | C | 57 | 23-42-65-128 | 15-29-44-130 | -21 |
| Zach Werenski | CBJ | LD | 75 | 24-65-89-284 | 18-50-68-247 | -21 |
| Connor Bedard | CHI | C | 69 | 36-53-89-269 | 27-41-69-203 | -21 |
| Shayne Gostisbehere | CAR | LD | 55 | 19-55-75-173 | 12-43-54-110 | -20 |

Deployment over the regulars: correlation of simulated and blended real ice time a game (2025-26 and 2026-27 to date, this season's games weighted 1.5), forwards 0.891 (even strength 0.881), defencemen 0.865 (even strength 0.800); power-play ice time a game 0.829. The points gap correlates 0.481 with the ice-time gap and 0.435 with the power-play ice-time gap.

Seasons with a scoring leader over 150 points: 8 of 100 (8.0%).

### Names a fan checks

Per 82 games: G-A-P (2025-26, and 2026-27 to date: games, then G-A-P as counted). Ice time and power-play ice time a game in minutes: 2025-26, 2026-27 to date, the blend (this season weighted 1.5, as the ratings are), and the sim.

| player | club | pos | 2025-26 GP, G-A-P/82 | 2026-27 GP, G-A-P | sim G-A-P/82 | ice time 25-26 / 26-27 / blend / sim | PP time 25-26 / 26-27 / blend / sim |
|---|---|---|---|---|---|---|---|
| Connor McDavid | EDM | C | 82, 48-90-138 | 31, 18-49-67 | 46-84-129 | 22.99 / 23.84 / 23.29 / 22.27 | 3.61 / 4.05 / 3.77 / 3.26 |
| Nathan MacKinnon | COL | C | 80, 54-76-130 | 20, 10-20-30 | 39-58-97 | 22.26 / 20.21 / 21.70 / 19.72 | 4.29 / 4.18 / 4.26 / 3.41 |
| Leon Draisaitl | EDM | C | 65, 44-78-122 | 31, 27-26-53 | 50-64-114 | 21.58 / 22.36 / 21.90 / 22.24 | 3.59 / 4.08 / 3.79 / 3.28 |
| Nikita Kucherov | TBL | RW | 76, 47-93-140 | 26, 10-23-33 | 37-65-102 | 20.34 / 20.59 / 20.42 / 19.85 | 4.24 / 4.46 / 4.32 / 3.36 |
| Auston Matthews | TOR | C | 60, 37-36-72 | 30, 15-22-37 | 36-43-79 | 20.80 / 20.75 / 20.78 / 21.71 | 2.77 / 3.28 / 2.99 / 3.32 |
| David Pastrnak | BOS | RW | 77, 31-76-106 | 25, 11-21-32 | 31-54-85 | 20.66 / 19.54 / 20.29 / 19.01 | 3.65 / 3.74 / 3.68 / 3.34 |
| Cale Makar | COL | RD | 75, 22-65-86 | 24, 7-22-29 | 21-56-77 | 24.85 / 23.01 / 24.25 / 26.03 | 4.18 / 3.88 / 4.08 / 3.39 |
| Quinn Hughes | MIN | LD | 74, 8-76-84 | 25, 8-27-35 | 13-57-70 | 27.74 / 27.84 / 27.77 / 24.26 | 4.17 / 4.56 / 4.30 / 3.33 |
| Brady Tkachuk | FLA | LW | 60, 30-51-81 | 29, 13-15-28 | 34-42-76 | 16.96 / 16.55 / 16.79 / 17.13 | 3.28 / 3.98 / 3.57 / 3.28 |
| Sidney Crosby | PIT | C | 68, 35-54-89 | 28, 6-12-18 | 25-41-67 | 19.23 / 19.57 / 19.36 / 19.34 | 3.10 / 3.16 / 3.12 / 3.36 |
| Alex Ovechkin | WSH | LW | 82, 32-32-64 | 26, 1-6-7 | 15-22-38 | 17.45 / 13.14 / 16.06 / 14.09 | 4.49 / 2.67 / 3.90 / 1.12 |
| Nazem Kadri | COL | C | 77, 17-36-53 | 28, 7-15-22 | 15-25-39 | 19.03 / 18.22 / 18.75 / 14.50 | 3.25 / 3.69 / 3.41 / 1.07 |
| Elias Pettersson | VAN | C | 74, 17-40-57 | 24, 6-17-23 | 21-44-65 | 18.96 / 20.69 / 19.53 / 22.21 | 3.21 / 3.55 / 3.32 / 3.31 |
| Elias Pettersson | VAN | LD | 70, 4-8-12 | 30, 3-1-4 | 4-6-9 | 14.98 / 18.00 / 16.16 / 16.64 | 0.05 / 0.05 / 0.05 / 0.00 |
| Macklin Celebrini | SJS | C | 82, 45-70-115 | 30, 15-24-39 | 37-55-91 | 21.32 / 22.60 / 21.77 / 21.64 | 3.66 / 4.40 / 3.93 / 3.33 |
| **The review's examples** | | | | | | | |
| Alex Ovechkin | WSH | LW | 82, 32-32-64 | 26, 1-6-7 | 15-22-38 | 17.45 / 13.14 / 16.06 / 14.09 | 4.49 / 2.67 / 3.90 / 1.12 |
| Nazem Kadri | COL | C | 77, 17-36-53 | 28, 7-15-22 | 15-25-39 | 19.03 / 18.22 / 18.75 / 14.50 | 3.25 / 3.69 / 3.41 / 1.07 |
| Zach Hyman | EDM | LW | 58, 44-30-74 | 14, 4-2-6 | 27-31-58 | 19.98 / 17.23 / 19.25 / 17.37 | 3.62 / 3.01 / 3.45 / 3.21 |
| Trevor Zegras | PHI | C | 81, 26-42-68 | 31, 5-11-16 | 19-32-51 | 18.72 / 18.09 / 18.49 / 18.28 | 2.99 / 3.45 / 3.16 / 3.33 |
| Corey Perry | LAK | RW | 72, 19-23-42 | 24, 2-1-3 | 9-12-21 | 13.67 / 11.43 / 12.92 / 10.21 | 2.33 / 1.20 / 1.95 / 0.00 |
| Sidney Crosby | PIT | C | 68, 35-54-89 | 28, 6-12-18 | 25-41-67 | 19.23 / 19.57 / 19.36 / 19.34 | 3.10 / 3.16 / 3.12 / 3.36 |
| Vasily Podkolzin | EDM | RW | 82, 19-18-37 | 31, 16-11-27 | 22-21-43 | 15.38 / 18.32 / 16.44 / 15.02 | 0.46 / 2.27 / 1.12 / 1.08 |
| Ryan Leonard | WSH | RW | 75, 22-27-49 | 26, 10-13-23 | 26-33-59 | 14.41 / 14.57 / 14.47 / 16.28 | 2.34 / 2.27 / 2.32 / 3.43 |
| Jamie Oleksiak | VAN | LD | 78, 5-11-16 | 29, 2-7-9 | 5-20-25 | 16.93 / 17.39 / 17.09 / 22.90 | 0.02 / 0.01 / 0.01 / 1.02 |

### Clubs: mean simulated points (84 games) beside the real pace (this season to date, scaled to 84)

| club | sim | sim range | real pace | real GP |
|---|---:|---:|---:|---:|
| COL | 116.1 | 92–141 | 117.0 | 28 |
| MIN | 112.4 | 94–128 | 124.6 | 31 |
| VGK | 110.4 | 90–128 | 112.0 | 30 |
| CAR | 109.6 | 92–129 | 135.0 | 28 |
| EDM | 108.8 | 86–125 | 119.2 | 31 |
| MTL | 107.6 | 87–128 | 95.6 | 29 |
| DAL | 106.7 | 90–124 | 108.0 | 28 |
| OTT | 106.6 | 88–122 | 109.2 | 30 |
| TBL | 106.0 | 88–131 | 112.0 | 27 |
| BUF | 104.4 | 74–123 | 87.0 | 28 |
| ANA | 98.7 | 77–119 | 75.3 | 29 |
| WSH | 98.3 | 75–119 | 84.0 | 26 |
| WPG | 98.0 | 74–118 | 92.4 | 30 |
| NYR | 95.2 | 73–117 | 93.0 | 28 |
| BOS | 95.2 | 73–115 | 102.7 | 27 |
| NJD | 94.3 | 73–114 | 121.7 | 29 |
| FLA | 93.8 | 73–111 | 107.2 | 29 |
| NYI | 92.8 | 70–116 | 95.6 | 29 |
| TOR | 91.7 | 73–117 | 72.8 | 30 |
| UTA | 91.7 | 68–113 | 94.8 | 31 |
| SJS | 89.8 | 66–113 | 73.5 | 32 |
| STL | 88.5 | 71–107 | 95.6 | 29 |
| CBJ | 87.5 | 66–114 | 74.3 | 26 |
| NSH | 86.3 | 68–107 | 108.0 | 28 |
| SEA | 85.8 | 64–107 | 90.5 | 26 |
| PHI | 85.8 | 62–108 | 70.5 | 31 |
| PIT | 78.6 | 63–106 | 66.0 | 28 |
| LAK | 77.1 | 61–101 | 77.5 | 26 |
| CHI | 76.3 | 57–95 | 72.8 | 30 |
| DET | 76.3 | 53–97 | 69.0 | 28 |
| CGY | 68.0 | 49–87 | 72.8 | 30 |
| VAN | 67.7 | 50–82 | 39.2 | 30 |

Correlation of the clubs' simulated points with their real pace: 0.785.

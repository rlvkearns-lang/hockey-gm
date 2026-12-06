# Real-league season scorecard (Task 6)

One hundred regular seasons of the committed `packages/data/league.json` (the 32 real clubs, their real 1,344-game schedule) through the season layer (`newLeague`, `simUntil(..., 'seasonEnd')`) and the stats sim, read against the NHL. Produced by `npm run season:scorecard` (packages/league/scripts/season-scorecard.ts, 100 seasons on 4 worker threads, about 30 s) at commit `c25756e`.

## Sources of the NHL readings

- **League rows:** the Task 3 reference (`packages/sim/src/reference.ts`), from the NHL's stats service for 2025-26, with their bands.
- **Season shape** (scoring, ice time, save %, shutouts and goals by position): the NHL's 2025-26 regular season, read by `readNhl()` from the snapshot `data/nhl/2026-12-05`.
  - `season-20252026/skater-summary.json`: goals, assists, shots, games, and `timeOnIcePerGame` for skaters with 40+ games.
  - `season-20252026/goalie-summary.json`: save % and shutouts for goalies with 30+ games.
  - `standings.json`: the 2026-27 standings to the snapshot's date, used for each club's points pace, scaled to 84 games.
- **Counts on an 82-game pace:** the NHL's counts are raw season counts (8 hundred-point players, 2 fifty-goal players, 15 forty-goal players). On an 82-game pace among men with 40+ games they are 10, 2 and 19, since the sim's men miss no games.
- **Sim readings:** the sim's counts are each season's totals × 82/84, because the real schedule is 84 games.

## Bars held by `packages/league/test/season-shape.test.ts` (20 seasons, seeds 1–20)

All the bars below pass. The test runs in about 15 s.

| bar | limit | 20 seasons | 100 seasons |
|---|---|---|---|
| Task 3 league rows from the NHL service (pointsSd apart) | each in band | all in | all in |
| club points SD | within 20% of 12.97 | in | 14.41 (+11%) |
| scoring leader | 100 to 150 every season | in | 112.3–151.3 (one season of 100 over 150) |
| regulars' correlation | points ≥ 0.80, goals ≥ 0.70 | in | 0.924, 0.895 |
| 100-point players | mean 5–15 | in | 7.0 |
| 50-goal players | mean 1–4 | in | 2.0 |
| 40-goal players | mean 10–22 | in | 15.6 |
| forward ice time: top, 30th | each within 1.5 of the NHL | in | +0.12, +1.30 |
| forward ice time: 90th | within 1 | in | +0.37 |
| forward ice time: 180th | within 1.5 | in | −0.70 |
| defenceman ice time: top | within 2 | in | −1.60 |
| defenceman ice time: 30th | within 1.5 | in | +0.64 |
| defenceman ice time: 60th, 120th | each within 1 | in | +0.18, −0.43 |
| best and worst save % (30+ games) | each within .010 | in | .915 / .872 against .921 / .870 |
| goals by position (C, LW, RW, D) | each within 2.5 points | in | +0.1, −1.6, +0.6, +0.9 |

## What could not be held

- **Club points SD against its Task 3 band (12.19–13.75).** It reads 14.41, inside the brief's 20% bar but out of the band.
  - The real clubs differ more than the generated ones, and the sim reads their rosters faithfully: the clubs' simulated points correlate 0.78 with their real pace.
  - Squeezing it would need flatter rating slopes. Those would take the stars' scoring and the correlations down with it.
- **Goalies with 30+ games:** 37.8 against the NHL's 51. The league's coach starts its first goalie far more often than NHL clubs do. That is packages/league's starter rule, which this task may not change, so no bar is set.
- **The scoring leader's tail:** in one season in 100 it passes 150 (151.3).
  - The test's 20 seeds stay under. Read the bar as a 20-season bar, not a guarantee for every seed.
  - The NHL leader itself passed 150 in 2022-23.
- **The 30th forward and top defenceman sit at the edge of their bars.** The 30th forward plays 1.3 minutes more than the NHL's. The top defenceman plays 1.6 minutes less: no sim pair plays 27+ minutes, because the top-pair share is capped by the even-strength rotation and the kill's two units.

## The 100-season card (verbatim)

100 seasons, 134400 regular-season games.

### League rows (Task 3 reference, 2025-26)

| row | NHL | band | sim | in band |
|---|---:|---:|---:|:-:|
| goals | 3.082 | 2.897–3.266 | 3.061 | in |
| shots | 27.83 | 26.16–29.50 | 27.43 | in |
| shotAttempts | 58.27 | 54.77–61.76 | 58.80 | in |
| savePct | 89.58 | 88.08–91.08 | 89.48 | in |
| powerPlays | 2.879 | 2.706–3.052 | 2.909 | in |
| powerPlayPct | 21.11 | 19.61–22.61 | 21.58 | in |
| shortHandedGoals | 0.078 | 0.073–0.083 | 0.081 | in |
| emptyNetGoals | 0.194 | 0.182–0.205 | 0.195 | in |
| penaltyMinutes | 6.767 | 6.361–7.173 | 6.872 | in |
| hits | 20.45 | 19.22–21.68 | 20.53 | in |
| blocks | 14.19 | 13.34–15.04 | 14.95 | in |
| giveaways | 14.93 | 14.04–15.83 | 15.28 | in |
| takeaways | 4.611 | 4.334–4.888 | 4.572 | in |
| faceoffsWon | 28.01 | 26.33–29.69 | 28.05 | in |
| faceoffShare | 50.00 | 48.50–51.50 | 50.00 | in |
| pastRegulation | 24.85 | 23.35–26.35 | 23.86 | in |
| toShootout | 36.50 | 35.00–38.00 | 35.83 | in |
| shootoutSuccess | 32.59 | 31.09–34.09 | 33.45 | in |
| homeWins | 52.21 | 50.71–53.71 | 52.88 | in |
| shutoutsPerSeason | 3.531 | 3.319–3.743 | 3.527 | in |
| pointsSd | 12.97 | 12.19–13.75 | 14.41 | **OUT** |
| defenceGoalShare | 15.16 | 13.66–16.66 | 16.08 | in |
| defenceAssistShare | 31.27 | 29.77–32.77 | 31.19 | in |

pointsSd is each season's 84-game points times 82/84; best club COL 114.4, worst VAN 66.6 (mean 84-game points over the seasons).

### Season shape (82-game pace; NHL 2025-26 from the snapshot)

| reading | NHL | sim mean | sim range over seasons | note |
|---|---:|---:|---:|---|
| scoring leader (points) | 138.0 | 133.0 | 112.3–151.3 | most points, 82-game pace |
| 100-point players | 8.0 | 7.0 | 2.0–11.0 |  |
| 50-goal players | 2.0 | 2.0 | 0.0–6.0 |  |
| 40-goal players | 15.0 | 15.6 | 9.0–22.0 |  |
| goal leader | 53.0 | 55.5 | 46.9–70.3 |  |
| forward ice time a game, top (min) | 22.99 | 23.11 | 22.78–23.44 | 40+ games |
| forward ice time a game, 30th (min) | 20.18 | 21.48 | 21.32–21.67 | 40+ games |
| forward ice time a game, 90th (min) | 18.23 | 18.60 | 18.46–18.70 | 40+ games |
| forward ice time a game, 180th (min) | 15.89 | 15.19 | 15.11–15.25 | 40+ games |
| defenceman ice time a game, top (min) | 27.74 | 26.14 | 25.88–26.47 | 40+ games |
| defenceman ice time a game, 30th (min) | 23.09 | 23.73 | 23.61–23.88 | 40+ games |
| defenceman ice time a game, 60th (min) | 21.62 | 21.80 | 21.64–21.95 | 40+ games |
| defenceman ice time a game, 120th (min) | 18.75 | 18.32 | 18.15–18.48 | 40+ games |
| best save % (30+ games) | .921 | .915 | .905–.927 |  |
| worst save % (30+ games) | .870 | .872 | .843–.883 |  |
| goalies with 30+ games | 51.0 | 37.8 | 33.0–43.0 |  |
| most shutouts | 7.0 | 6.7 | 4.9–9.8 |  |
| share of goals: C | 39.2 | 39.3 | 37.8–40.6 | percent |
| share of goals: LW | 22.3 | 20.7 | 19.2–21.6 | percent |
| share of goals: RW | 23.3 | 23.9 | 23.1–25.0 | percent |
| share of goals: D | 15.2 | 16.1 | 15.0–16.9 | percent |

### Regulars (493: 40+ NHL games in 2025-26, dressed in the sim)

Correlation of simulated and real per-game: goals 0.895, assists 0.915, points 0.924, shots 0.807. Points per 82: real mean 43.5 sd 23.5, sim mean 39.8 sd 21.7.

Twenty worst misses (points per 82, then goals-assists-points-shots per 82, real -> sim):

| player | club | pos | real GP | real G-A-P-S | sim G-A-P-S | points gap |
|---|---|---|---:|---|---|---:|
| Alex Ovechkin | WSH | LW | 82 | 32-32-64-244 | 14-17-31-100 | -33 |
| Nikita Kucherov | TBL | RW | 76 | 47-93-140-249 | 38-70-108-255 | -33 |
| Trevor Zegras | PHI | C | 81 | 26-42-68-169 | 14-22-36-117 | -32 |
| Zach Hyman | EDM | LW | 58 | 44-30-74-225 | 20-23-43-159 | -30 |
| Nathan MacKinnon | COL | C | 80 | 54-76-130-359 | 40-62-101-243 | -29 |
| Sidney Crosby | PIT | C | 68 | 35-54-89-193 | 22-40-62-135 | -28 |
| Mats Zuccarello | LAK | RW | 59 | 21-54-75-170 | 17-30-48-129 | -27 |
| Nazem Kadri | COL | C | 77 | 17-36-53-227 | 10-16-26-103 | -27 |
| Troy Terry | ANA | RW | 61 | 26-51-77-216 | 21-30-50-155 | -26 |
| Justin Brazeau | PIT | RW | 64 | 22-22-44-133 | 10-9-19-71 | -25 |
| Corey Perry | LAK | RW | 72 | 19-23-42-129 | 7-12-19-59 | -23 |
| Vasily Podkolzin | EDM | RW | 82 | 19-18-37-139 | 33-27-60-168 | 23 |
| Brayden Point | TBL | C | 63 | 23-42-65-168 | 16-27-43-142 | -22 |
| Martin Necas | COL | C | 78 | 40-65-105-217 | 33-50-83-201 | -22 |
| Zach Werenski | CBJ | LD | 75 | 24-65-89-284 | 17-50-66-235 | -22 |
| Oliver Ekman-Larsson | TOR | LD | 78 | 8-33-41-114 | 4-16-20-84 | -21 |
| Jason Zucker | BUF | LW | 62 | 32-28-60-169 | 18-21-38-123 | -21 |
| Ryan Leonard | WSH | RW | 75 | 22-27-49-167 | 33-37-70-226 | 21 |
| Mason Marchment | SJS | LW | 68 | 23-31-54-144 | 17-17-34-130 | -21 |
| Jakob Chychrun | WSH | LD | 80 | 27-35-62-227 | 12-29-41-165 | -20 |

### Clubs: mean simulated points (84 games) beside the real pace (this season to date, scaled to 84)

| club | sim | sim range | real pace | real GP |
|---|---:|---:|---:|---:|
| COL | 114.4 | 92–133 | 117.0 | 28 |
| MIN | 112.0 | 94–131 | 124.6 | 31 |
| CAR | 109.3 | 90–128 | 135.0 | 28 |
| EDM | 109.2 | 95–138 | 119.2 | 31 |
| VGK | 107.7 | 88–128 | 112.0 | 30 |
| DAL | 107.3 | 88–131 | 108.0 | 28 |
| OTT | 106.0 | 84–126 | 109.2 | 30 |
| BUF | 105.5 | 85–122 | 87.0 | 28 |
| MTL | 105.5 | 81–125 | 95.6 | 29 |
| TBL | 104.3 | 87–125 | 112.0 | 27 |
| WPG | 99.7 | 70–118 | 92.4 | 30 |
| WSH | 99.2 | 76–123 | 84.0 | 26 |
| ANA | 96.8 | 76–120 | 75.3 | 29 |
| BOS | 96.4 | 80–117 | 102.7 | 27 |
| FLA | 94.9 | 75–111 | 107.2 | 29 |
| NYR | 94.4 | 75–117 | 93.0 | 28 |
| UTA | 93.3 | 78–114 | 94.8 | 31 |
| NJD | 92.7 | 78–112 | 121.7 | 29 |
| NYI | 91.9 | 74–113 | 95.6 | 29 |
| TOR | 91.7 | 70–117 | 72.8 | 30 |
| CBJ | 91.6 | 72–112 | 74.3 | 26 |
| SJS | 91.2 | 73–108 | 73.5 | 32 |
| STL | 87.5 | 63–106 | 95.6 | 29 |
| NSH | 86.3 | 60–106 | 108.0 | 28 |
| SEA | 86.2 | 68–102 | 90.5 | 26 |
| PHI | 84.6 | 60–103 | 70.5 | 31 |
| PIT | 80.2 | 55–99 | 66.0 | 28 |
| CHI | 79.0 | 55–98 | 72.8 | 30 |
| LAK | 78.5 | 62–100 | 77.5 | 26 |
| DET | 77.7 | 52–99 | 69.0 | 28 |
| CGY | 67.0 | 43–91 | 72.8 | 30 |
| VAN | 66.6 | 52–84 | 39.2 | 30 |

Correlation of the clubs' simulated points with their real pace: 0.776.

# Real-league season scorecard (Task 6, fix round 2)

This scorecard plays the committed `packages/data/league.json` (the 32 real clubs and their real 1,344-game schedule) through the season layer and the stats sim, and reads the result against the NHL. It covers one hundred regular seasons, seeds 1–100.

- **Produced by:** `npm run season:scorecard` (packages/league/scripts/season-scorecard.ts, 100 seasons on 4 workers, about 30 s).
- **Code:** commit `631911b` (league.json rebuilt after the last TUNING change; it equals a fresh build).
- **Fix round 2 (the elite scorers, ruling T6.5):**
  - The assists' shrink eases with games, as finishing's already did, and its k is lighter (900 → 300).
  - The calibration's finishing reach is 10 points (was 8), so a high-rated forward who shoots little is held nearer his real goals.
  - A club rides its forward lines by its men's stamina, which the data build reads from their real minutes. The base shares are flatter (.26/.255/.25/.235, was .275/.26/.245/.22) and the forwards' staminaShare is steeper (.012, was .006); the pairs keep .006.
  - 3-on-3 danger is back at 1.5 (from 1.48), which holds the generated league's shootout share in band.
  - Kept from fix round 1: power-play units .76/.24, the role values, goalie rotation by the overall gap, 40-season test windows.
- **The test's leader bar (ruling T6.5):** the mean leader 125–145 and at most 20% of seasons over 150. New bars: the 2nd, 3rd and 5th scorers within 10% of the NHL's, and 100-point players within 2 of the NHL's.

## Sources of the NHL readings

- **League rows:** the Task 3 reference (`packages/sim/src/reference.ts`): the NHL's stats service for 2025-26, with bands.
- **Season shape:** the 2025-26 regular season, from the snapshot `data/nhl/2026-12-05/season-20252026`.
  - Skaters come from `skater-summary.json` and `skater-timeonice.json`, with ice-time ranks over men with 40+ games.
  - The scorer ranks (1st, 2nd, 3rd, 5th) and the 100-point count are read from the same skater table by the scorecard: 138, 130, 127, 103 and 8 points-men. They are season totals, not paces.
  - Goalies come from `goalie-summary.json`, with save % over 30+ games. The busiest goalie's share is each club's most-starting goalie's share of its goalies' starts.
- **Deployment and the face check:** both seasons blended:
  - 2025-26 from `season-20252026/`, 2026-27 to date from the snapshot's top-level files;
  - this season's games weighted 1.5, as the ratings blend them.
- **Club pace:** `standings.json` (2026-27 to date, scaled to 84 games).
- **Sim counts:** each season's totals × 82/84 (82-game pace; the sim's men miss no games).

## Before and after (100 seasons, seeds 1–100)

"Fix round 1" is commit `9cb8236`. Its 2nd, 3rd and 5th scorers are from seeds 1–40, read with this round's script, because the round 1 card did not print them.

| reading | NHL | fix round 1 | fix round 2 |
|---|---:|---:|---:|
| scoring leader (mean) | 138 | 130.2 | 136.3 |
| seasons with a leader over 150 | | 8 of 100 | 14 of 100 |
| 2nd scorer | 130 (bar 117–143) | 118.0 (seeds 1–40) | 123.7 |
| 3rd scorer | 127 (bar 114.3–139.7) | 109.6 (seeds 1–40) | 117.0 |
| 5th scorer | 103 (bar 92.7–113.3) | 103.6 (seeds 1–40) | 109.3 |
| 100-point players | 8 (bar 6–10) | 6.4 | 9.2 |
| 50-goal players | 2 | 1.9 | 1.8 |
| 40-goal players | 15 | 13.8 | 15.5 |
| goal leader | 53 | 54.9 | 55.5 |
| goals a game | 3.082 | 3.062 | 3.074 |
| power-play % | 21.11 (19.61–22.61) | 22.23 | 22.03 |
| short-handed goals | .078 | .076 | .077 |
| to shootout % | 36.5 (35–38) | 36.17 | 35.68 |
| shootout success % | 32.59 | 33.05 | 32.75 |
| club points SD | 12.97 (test bar ≤ 15.56) | 14.74 | 14.94 |
| forward ice time: top, 30th | 22.99, 20.18 | 22.41, 20.92 | 23.72, 21.24 |
| defenceman ice time: top, 30th | 27.74, 23.09 | 26.53, 23.40 | 26.58, 23.40 |
| power-play time: top, 10th, 30th, 60th | 4.49, 3.92, 3.52, 3.28 | 3.88, 3.72, 3.55, 3.41 | 3.89, 3.73, 3.56, 3.42 |
| goalies with 30+ games; busiest share | 51; 59.4% | 52.1; 62.4% | 52.1; 62.4% |
| best / worst starter save % | .921 / .870 | .917 / .868 | .917 / .868 |
| ice-time correlation, forwards: all, even strength | | .891, .881 | .902, .888 |
| ice-time correlation, defencemen: all, even strength | | .865, .800 | .862, .799 |
| ice-time correlation, power play | | .829 | .830 |
| regulars' points / goals correlation | ≥ .80 / ≥ .70 | .933 / .910 | .938 / .907 |

## The real top ten scorers (face check, ruling T6.5)

These are the ten top scorers of 2025-26, read man by man. The aim is that each man's simulated points per 82 sit within about 15% of his blended real pace. This is a face check, not a hard bar.

| player | blend /82 | round 1 sim (seeds 1–40) | round 2 sim | round 2 v blend | points/60 blend / sim | ice time blend / sim | PP time blend / sim |
|---|---:|---:|---:|---:|---|---|---|
| Connor McDavid | 152.2 | 129.3 | 135.3 | −11.1% | 4.78 / 4.18 | 23.29 / 23.72 | 3.77 / 3.30 |
| Nikita Kucherov | 128.0 | 102.6 | 110.9 | −13.4% | 4.59 / 3.92 | 20.42 / 20.70 | 4.32 / 3.39 |
| Nathan MacKinnon | 128.2 | 96.6 | 110.3 | −14.0% | 4.32 / 4.02 | 21.70 / 20.09 | 4.26 / 3.39 |
| Macklin Celebrini | 112.0 | 91.3 | 96.6 | −13.8% | 3.77 / 3.22 | 21.77 / 21.97 | 3.93 / 3.31 |
| Mark Scheifele | 100.4 | 98.3 | 108.9 | +8.4% | 3.41 / 3.48 | 21.56 / 22.88 | 3.22 / 3.36 |
| Nick Suzuki | 93.3 | 87.1 | 93.1 | −0.2% | 3.29 / 3.03 | 20.76 / 22.45 | 3.50 / 3.52 |
| David Pastrnak | 106.0 | 84.2 | 88.9 | **−16.1%** | 3.82 / 3.42 | 20.29 / 19.05 | 3.68 / 3.35 |
| Martin Necas | 103.2 | 84.1 | 84.9 | **−17.8%** | 3.61 / 3.17 | 20.91 / 19.58 | 4.00 / 3.37 |
| Leon Draisaitl | 129.8 | 114.2 | 118.0 | −9.1% | 4.34 / 3.78 | 21.90 / 22.87 | 3.79 / 3.29 |
| Jason Robertson | 98.2 | 87.3 | 87.5 | −10.9% | 3.57 / 3.37 | 20.12 / 18.97 | 3.76 / 3.25 |

Eight of the ten are within 15%. The two misses are Pastrnak (−16%) and Necas (−18%). Both play about 1.3 minutes a game less than their real ice time, and every first-unit man's power-play time is flat at about 3.3–3.4 minutes, against 3.7–4.0 for these two in the NHL.

## Why the elite read low, and what moved them

The re-review blamed a −22% per-60 shortfall on three causes: the assists shrink, the first-line share, and power-play time offsetting per-minute habits. I measured each man's calibration target, the calibration's last-pass rate and the season's rate. Four things were found.

1. **The shrink.** With assists k 900 and goals per attempt k 600, the targets of the top ten sat 12–14% under their blended real rates. Fix round 2 eases assists by games, as finishing already was, with k 300. The targets now sit 3–5% under.
2. **The common gap.** About 11% (log .10–.11) comes out of every dressed man's rate.
   - The dressed men's real rates are above the league's, because in the NHL depth men and call-ups play the games the regulars miss.
   - The calibration does not chase that part, so the league still scores the NHL's goals. It applies to everyone.
   - This is why even a man the calibration fits perfectly reads about 10% under his blended pace.
   - It is structural, and this round leaves it alone.
3. **The habit floor and the finishing reach.** 78 skaters sat at the shoot habit's floor (.10). Their ratings make them shoot more than their real attempts even there, and an 8-point accuracy offset could not take back the extra goals.
   - These men (Scheifele, Stützle, Eichel, Stone, Rantanen) read about 12% over the men the calibration could fit. They crowded the 100-point row while the elite were under.
   - A 10-point reach holds them nearer their real goals.
   - A 12-point reach did more, but the shown wristAccuracy then strayed from the stats' ranks: face.test's Spearman with goals a game fell to .48 against a bar of .50. At 10 it reads .55.
4. **Ice time.** The coach gave every club's first line the same share.
   - Riding lines by stamina gives clubs whose top lines the NHL rides more of it: McDavid now plays 23.7 minutes and Kucherov 20.7.
   - MacKinnon rose from 19.7 to 20.1 minutes against 21.7; COL's second line is strong too.
   - The pairs keep their old tilt. At .012 the 30th defenceman played 24.6 minutes, past his bar.

What did not help:
- A larger pass-habit step in the calibration (convergence was not the limit).
- Wider habit bands (the habit base caps the range).
- Moving only the first-line base share. That lifts every first-liner together, so the 100-point count rose as fast as the 3rd scorer.

The new bars pull against each other:
- the 2nd and 3rd scorers want more top-end;
- the 100-point count, the 5th scorer and club points SD want less.

Along the line the levers allow, +1 on the 3rd scorer costs about +0.4 on the 100-point count and roughly +0.1 on club SD. Fix round 2 sits at 3rd ≈ 116–117, 100-point ≈ 9, and SD ≈ 14.9 in the 40-season windows.

## How often the scoring leader passes 150 (ruling T6.5)

The leader is McDavid in most seasons, with mean 136.3 over seeds 1–100. He passes 150 in 14 of 100 seasons, and in 3–7 of 40 in each window (8–18%). Ruling T6.5's bar is 20%.

## The test's windows

`packages/league/test/season-shape.test.ts` plays 40 seasons and has 13 tests; `SEASON_SHAPE_FIRST=<seed>` runs the same test on other seeds. All 13 pass on seeds 1–40 and on each of the five fresh windows.

Each window was also read with `npm run season:scorecard -- 40 4 <first>`, on the same league.json and code:

| window | leader mean | over 150 | 2nd | 3rd | 5th | 100-pt | club SD | PP % | to SO % | 30th D | D even-strength corr. |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1–40 | 134.7 | 5 | 124.6 | 117.2 | 109.1 | 9.1 | 15.06 | 21.98 | 35.91 | 23.39 | .800 |
| 1001–1040 | 134.5 | 5 | 123.0 | 115.8 | 108.8 | 8.8 | 14.97 | 22.18 | 36.37 | 23.40 | .799 |
| 2001–2040 | 137.0 | 4 | 123.0 | 116.9 | 108.6 | 8.7 | 15.04 | 22.02 | 35.48 | 23.39 | .799 |
| 3001–3040 | 138.9 | 7 | 123.1 | 116.7 | 108.8 | 9.3 | 14.74 | 22.13 | 35.63 | 23.41 | .799 |
| 4001–4040 | 137.8 | 3 | 121.5 | 115.2 | 108.3 | 9.0 | 14.85 | 21.99 | 35.82 | 23.40 | .799 |
| 5001–5040 | 136.7 | 4 | 123.6 | 115.9 | 109.6 | 9.0 | 14.50 | 22.02 | 36.56 | 23.39 | .800 |

The bars are 3rd ≥ 114.3, 100-point ≤ 10, club SD ≤ 15.56, and over 150 at most 8 of 40.

## What could not be held

- **Margins are thin.**
  - The 3rd scorer's worst window reads 115.2 against 114.3.
  - The 100-point count's worst reads 9.3 against 10.
  - Club SD's worst reads 15.06 against 15.56.
  - Defencemen's even-strength ice-time correlation reads .80 against its .77 bar.
  - In the generated clubs' scorecard (deterministic), toShootout reads 37.8 against a band top of 38.0, and pointsSd reads 13.70 against 13.75.
- **Club points SD** reads 14.94 against 12.97. That is inside the test's 20% bar but out of the Task 3 band. More production for the stars makes the clubs that have them stronger.
- **Pastrnak and Necas** read 16–18% under their blended pace. Both play about 1.3 minutes a game short of their real ice time, and power-play time is flat across first units.
  - Per-club power-play minutes were deferred, and are not done here.
- **The common gap** (about −10%) is still in every man's rate; see above.
- **Deferred, as the coordinator set out:**
  - Kadri still plays 14.5 minutes against a blend of 18.75.
  - Oleksiak still plays 22.9 against 17.1.
  - The duplicate `weighted()` remains.
- **Ovechkin is still correctly not promoted:** 13.9 minutes and 1.1 power-play minutes, against this season's real 13.1 and 2.7.

## The 100-season card (verbatim)

100 seasons, 134400 regular-season games.

### League rows (Task 3 reference, 2025-26)

| row | NHL | band | sim | in band |
|---|---:|---:|---:|:-:|
| goals | 3.082 | 2.897–3.266 | 3.074 | in |
| shots | 27.83 | 26.16–29.50 | 27.63 | in |
| shotAttempts | 58.27 | 54.77–61.76 | 58.90 | in |
| savePct | 89.58 | 88.08–91.08 | 89.51 | in |
| powerPlays | 2.879 | 2.706–3.052 | 2.895 | in |
| powerPlayPct | 21.11 | 19.61–22.61 | 22.03 | in |
| shortHandedGoals | 0.078 | 0.073–0.083 | 0.077 | in |
| emptyNetGoals | 0.194 | 0.182–0.205 | 0.195 | in |
| penaltyMinutes | 6.767 | 6.361–7.173 | 6.842 | in |
| hits | 20.45 | 19.22–21.68 | 20.64 | in |
| blocks | 14.19 | 13.34–15.04 | 14.70 | in |
| giveaways | 14.93 | 14.04–15.83 | 15.33 | in |
| takeaways | 4.611 | 4.334–4.888 | 4.564 | in |
| faceoffsWon | 28.01 | 26.33–29.69 | 28.09 | in |
| faceoffShare | 50.00 | 48.50–51.50 | 50.00 | in |
| pastRegulation | 24.85 | 23.35–26.35 | 23.81 | in |
| toShootout | 36.50 | 35.00–38.00 | 35.68 | in |
| shootoutSuccess | 32.59 | 31.09–34.09 | 32.75 | in |
| homeWins | 52.21 | 50.71–53.71 | 52.85 | in |
| shutoutsPerSeason | 3.531 | 3.319–3.743 | 3.500 | in |
| pointsSd | 12.97 | 12.19–13.75 | 14.94 | **OUT** |
| defenceGoalShare | 15.16 | 13.66–16.66 | 16.16 | in |
| defenceAssistShare | 31.27 | 29.77–32.77 | 30.93 | in |

pointsSd is each season's 84-game points times 82/84; best club COL 115.7, worst VAN 66.0 (mean 84-game points over the seasons).

### Season shape (82-game pace; NHL 2025-26 from the snapshot)

| reading | NHL | sim mean | sim range over seasons | note |
|---|---:|---:|---:|---|
| scoring leader (points) | 138.0 | 136.3 | 113.2–157.2 | most points, 82-game pace |
| 2nd scorer (points) | 130.0 | 123.7 | 111.3–146.4 | 82-game pace |
| 3rd scorer (points) | 127.0 | 117.0 | 104.5–131.8 | 82-game pace |
| 5th scorer (points) | 103.0 | 109.3 | 97.6–121.0 | 82-game pace |
| 100-point players | 8.0 | 9.2 | 4.0–15.0 |  |
| 50-goal players | 2.0 | 1.8 | 0.0–5.0 |  |
| 40-goal players | 15.0 | 15.5 | 8.0–26.0 |  |
| goal leader | 53.0 | 55.5 | 46.9–69.3 |  |
| forward ice time a game, top (min) | 22.99 | 23.72 | 23.16–24.13 | 40+ games |
| forward ice time a game, 30th (min) | 20.18 | 21.24 | 21.05–21.44 | 40+ games |
| forward ice time a game, 90th (min) | 18.23 | 18.07 | 17.82–18.29 | 40+ games |
| forward ice time a game, 180th (min) | 15.89 | 14.91 | 14.79–15.04 | 40+ games |
| defenceman ice time a game, top (min) | 27.74 | 26.58 | 26.32–27.05 | 40+ games |
| defenceman ice time a game, 30th (min) | 23.09 | 23.40 | 23.29–23.50 | 40+ games |
| defenceman ice time a game, 60th (min) | 21.62 | 21.29 | 21.09–21.47 | 40+ games |
| defenceman ice time a game, 120th (min) | 18.75 | 18.20 | 18.03–18.34 | 40+ games |
| power-play ice time a game, top (min) | 4.49 | 3.89 | 3.61–4.27 | 40+ games |
| power-play ice time a game, 10th (min) | 3.92 | 3.73 | 3.57–3.96 | 40+ games |
| power-play ice time a game, 30th (min) | 3.52 | 3.56 | 3.38–3.71 | 40+ games |
| power-play ice time a game, 60th (min) | 3.28 | 3.42 | 3.31–3.51 | 40+ games |
| power-play ice time a game, 120th (min) | 2.85 | 3.18 | 3.05–3.30 | 40+ games |
| best save % (30+ games) | .921 | .917 | .908–.935 |  |
| worst save % (30+ games) | .870 | .868 | .847–.877 |  |
| goalies with 30+ games | 51.0 | 52.1 | 47.0–57.0 |  |
| club's busiest goalie, share of starts (%) | 59.4 | 62.4 | 60.5–64.4 | mean over clubs |
| most shutouts | 7.0 | 6.5 | 3.9–9.8 |  |
| share of goals: C | 39.2 | 40.3 | 38.9–41.6 | percent |
| share of goals: LW | 22.3 | 20.5 | 19.5–21.4 | percent |
| share of goals: RW | 23.3 | 23.1 | 21.9–24.1 | percent |
| share of goals: D | 15.2 | 16.2 | 15.0–17.6 | percent |

### Regulars (494: 40+ NHL games in 2025-26, dressed in the sim)

Correlation of simulated and real per-game: goals 0.907, assists 0.933, points 0.938, shots 0.814. Points per 82: real mean 43.4 sd 23.6, sim mean 39.9 sd 22.5.

Twenty worst misses (points per 82, then goals-assists-points-shots per 82, real -> sim):

| player | club | pos | real GP | real G-A-P-S | sim G-A-P-S | points gap |
|---|---|---|---:|---|---|---:|
| Nikita Kucherov | TBL | RW | 76 | 47-93-140-249 | 38-73-111-260 | -29 |
| Alex Ovechkin | WSH | LW | 82 | 32-32-64-244 | 15-20-36-117 | -28 |
| Jason Zucker | BUF | LW | 62 | 32-28-60-169 | 20-14-34-147 | -25 |
| Mats Zuccarello | LAK | RW | 59 | 21-54-75-170 | 18-33-51-132 | -24 |
| Kent Johnson | CBJ | C | 76 | 8-16-24-123 | 18-30-48-147 | 24 |
| Jakob Chychrun | WSH | LD | 80 | 27-35-62-227 | 11-26-38-176 | -24 |
| Corey Perry | LAK | RW | 72 | 19-23-42-129 | 8-12-20-62 | -22 |
| Justin Brazeau | PIT | RW | 64 | 22-22-44-133 | 11-10-22-80 | -22 |
| Simon Holmstrom | NYI | RW | 79 | 20-23-43-104 | 31-34-64-197 | 22 |
| Martin Necas | COL | C | 78 | 40-65-105-217 | 33-51-85-204 | -20 |
| Oliver Ekman-Larsson | TOR | LD | 78 | 8-33-41-114 | 4-17-21-89 | -20 |
| Tyler Bertuzzi | CHI | LW | 79 | 33-27-60-170 | 18-22-40-134 | -20 |
| Aliaksei Protas | WSH | LW | 76 | 27-29-56-172 | 15-21-36-127 | -20 |
| Nathan MacKinnon | COL | C | 80 | 54-76-130-359 | 40-70-110-236 | -20 |
| Sidney Crosby | PIT | C | 68 | 35-54-89-193 | 24-46-69-157 | -20 |
| Troy Terry | ANA | RW | 61 | 26-51-77-216 | 24-33-57-181 | -20 |
| William Nylander | TOR | RW | 65 | 38-62-100-197 | 29-51-80-192 | -20 |
| Matt Duchene | DAL | C | 57 | 23-42-65-128 | 15-30-45-123 | -20 |
| Tom Wilson | WSH | RW | 72 | 34-36-71-174 | 23-28-51-145 | -19 |
| Zach Benson | BUF | LW | 65 | 16-38-54-146 | 24-50-73-175 | 19 |

Deployment over the regulars: correlation of simulated and blended real ice time a game (2025-26 and 2026-27 to date, this season's games weighted 1.5), forwards 0.902 (even strength 0.888), defencemen 0.862 (even strength 0.799); power-play ice time a game 0.830. The points gap correlates 0.511 with the ice-time gap and 0.477 with the power-play ice-time gap.

Seasons with a scoring leader over 150 points: 14 of 100 (14.0%).

### Names a fan checks

Per 82 games: G-A-P (2025-26, and 2026-27 to date: games, then G-A-P as counted). Ice time and power-play ice time a game in minutes: 2025-26, 2026-27 to date, the blend (this season weighted 1.5, as the ratings are), and the sim.

| player | club | pos | 2025-26 GP, G-A-P/82 | 2026-27 GP, G-A-P | sim G-A-P/82 | ice time 25-26 / 26-27 / blend / sim | PP time 25-26 / 26-27 / blend / sim |
|---|---|---|---|---|---|---|---|
| Connor McDavid | EDM | C | 82, 48-90-138 | 31, 18-49-67 | 48-87-135 | 22.99 / 23.84 / 23.29 / 23.72 | 3.61 / 4.05 / 3.77 / 3.30 |
| Nathan MacKinnon | COL | C | 80, 54-76-130 | 20, 10-20-30 | 40-70-110 | 22.26 / 20.21 / 21.70 / 20.09 | 4.29 / 4.18 / 4.26 / 3.39 |
| Leon Draisaitl | EDM | C | 65, 44-78-122 | 31, 27-26-53 | 44-74-118 | 21.58 / 22.36 / 21.90 / 22.87 | 3.59 / 4.08 / 3.79 / 3.29 |
| Nikita Kucherov | TBL | RW | 76, 47-93-140 | 26, 10-23-33 | 38-73-111 | 20.34 / 20.59 / 20.42 / 20.70 | 4.24 / 4.46 / 4.32 / 3.39 |
| Auston Matthews | TOR | C | 60, 37-36-72 | 30, 15-22-37 | 39-44-83 | 20.80 / 20.75 / 20.78 / 22.25 | 2.77 / 3.28 / 2.99 / 3.32 |
| David Pastrnak | BOS | RW | 77, 31-76-106 | 25, 11-21-32 | 34-55-89 | 20.66 / 19.54 / 20.29 / 19.05 | 3.65 / 3.74 / 3.68 / 3.35 |
| Cale Makar | COL | RD | 75, 22-65-86 | 24, 7-22-29 | 20-64-83 | 24.85 / 23.01 / 24.25 / 26.03 | 4.18 / 3.88 / 4.08 / 3.37 |
| Quinn Hughes | MIN | LD | 74, 8-76-84 | 25, 8-27-35 | 12-68-81 | 27.74 / 27.84 / 27.77 / 24.25 | 4.17 / 4.56 / 4.30 / 3.32 |
| Brady Tkachuk | FLA | LW | 60, 30-51-81 | 29, 13-15-28 | 32-46-78 | 16.96 / 16.55 / 16.79 / 17.23 | 3.28 / 3.98 / 3.57 / 3.28 |
| Sidney Crosby | PIT | C | 68, 35-54-89 | 28, 6-12-18 | 24-46-69 | 19.23 / 19.57 / 19.36 / 19.87 | 3.10 / 3.16 / 3.12 / 3.39 |
| Alex Ovechkin | WSH | LW | 82, 32-32-64 | 26, 1-6-7 | 15-20-36 | 17.45 / 13.14 / 16.06 / 13.91 | 4.49 / 2.67 / 3.90 / 1.13 |
| Nazem Kadri | COL | C | 77, 17-36-53 | 28, 7-15-22 | 15-26-42 | 19.03 / 18.22 / 18.75 / 14.51 | 3.25 / 3.69 / 3.41 / 1.10 |
| Elias Pettersson | VAN | C | 74, 17-40-57 | 24, 6-17-23 | 22-46-68 | 18.96 / 20.69 / 19.53 / 22.61 | 3.21 / 3.55 / 3.32 / 3.32 |
| Elias Pettersson | VAN | LD | 70, 4-8-12 | 30, 3-1-4 | 4-5-10 | 14.98 / 18.00 / 16.16 / 16.66 | 0.05 / 0.05 / 0.05 / 0.00 |
| Macklin Celebrini | SJS | C | 82, 45-70-115 | 30, 15-24-39 | 37-60-97 | 21.32 / 22.60 / 21.77 / 21.97 | 3.66 / 4.40 / 3.93 / 3.31 |
| **The review's examples** | | | | | | | |
| Alex Ovechkin | WSH | LW | 82, 32-32-64 | 26, 1-6-7 | 15-20-36 | 17.45 / 13.14 / 16.06 / 13.91 | 4.49 / 2.67 / 3.90 / 1.13 |
| Nazem Kadri | COL | C | 77, 17-36-53 | 28, 7-15-22 | 15-26-42 | 19.03 / 18.22 / 18.75 / 14.51 | 3.25 / 3.69 / 3.41 / 1.10 |
| Zach Hyman | EDM | LW | 58, 44-30-74 | 14, 4-2-6 | 29-28-57 | 19.98 / 17.23 / 19.25 / 17.76 | 3.62 / 3.01 / 3.45 / 3.23 |
| Trevor Zegras | PHI | C | 81, 26-42-68 | 31, 5-11-16 | 20-34-54 | 18.72 / 18.09 / 18.49 / 18.19 | 2.99 / 3.45 / 3.16 / 3.33 |
| Corey Perry | LAK | RW | 72, 19-23-42 | 24, 2-1-3 | 8-12-20 | 13.67 / 11.43 / 12.92 / 9.94 | 2.33 / 1.20 / 1.95 / 0.00 |
| Sidney Crosby | PIT | C | 68, 35-54-89 | 28, 6-12-18 | 24-46-69 | 19.23 / 19.57 / 19.36 / 19.87 | 3.10 / 3.16 / 3.12 / 3.39 |
| Vasily Podkolzin | EDM | RW | 82, 19-18-37 | 31, 16-11-27 | 23-22-44 | 15.38 / 18.32 / 16.44 / 15.38 | 0.46 / 2.27 / 1.12 / 1.09 |
| Ryan Leonard | WSH | RW | 75, 22-27-49 | 26, 10-13-23 | 23-31-54 | 14.41 / 14.57 / 14.47 / 16.03 | 2.34 / 2.27 / 2.32 / 3.43 |
| Jamie Oleksiak | VAN | LD | 78, 5-11-16 | 29, 2-7-9 | 6-18-23 | 16.93 / 17.39 / 17.09 / 22.89 | 0.02 / 0.01 / 0.01 / 1.02 |

### The real top ten scorers (face check, ruling T6.5)

Points per 82: 2025-26, the blend of both seasons (this one weighted 1.5), and the sim; points a 60 minutes and ice time a game (minutes), blended real against the sim. The aim is each within about 15% of the blend.

| player | club | 2025-26 /82 | blend /82 | sim /82 | sim v blend | points/60 blend / sim | ice time blend / sim | PP time blend / sim |
|---|---|---:|---:|---:|---:|---|---|---|
| Connor McDavid | EDM | 138.0 | 152.2 | 135.3 | -11.1% | 4.78 / 4.18 | 23.29 / 23.72 | 3.77 / 3.30 |
| Nikita Kucherov | TBL | 140.3 | 128.0 | 110.9 | -13.4% | 4.59 / 3.92 | 20.42 / 20.70 | 4.32 / 3.39 |
| Nathan MacKinnon | COL | 130.2 | 128.2 | 110.3 | -14.0% | 4.32 / 4.02 | 21.70 / 20.09 | 4.26 / 3.39 |
| Macklin Celebrini | SJS | 115.0 | 112.0 | 96.6 | -13.8% | 3.77 / 3.22 | 21.77 / 21.97 | 3.93 / 3.31 |
| Mark Scheifele | WPG | 103.0 | 100.4 | 108.9 | +8.4% | 3.41 / 3.48 | 21.56 / 22.88 | 3.22 / 3.36 |
| Nick Suzuki | MTL | 101.0 | 93.3 | 93.1 | -0.2% | 3.29 / 3.03 | 20.76 / 22.45 | 3.50 / 3.52 |
| David Pastrnak | BOS | 106.5 | 106.0 | 88.9 | **-16.1%** | 3.82 / 3.42 | 20.29 / 19.05 | 3.68 / 3.35 |
| Martin Necas | COL | 105.1 | 103.2 | 84.9 | **-17.8%** | 3.61 / 3.17 | 20.91 / 19.58 | 4.00 / 3.37 |
| Leon Draisaitl | EDM | 122.4 | 129.8 | 118.0 | -9.1% | 4.34 / 3.78 | 21.90 / 22.87 | 3.79 / 3.29 |
| Jason Robertson | DAL | 96.0 | 98.2 | 87.5 | -10.9% | 3.57 / 3.37 | 20.12 / 18.97 | 3.76 / 3.25 |

### Clubs: mean simulated points (84 games) beside the real pace (this season to date, scaled to 84)

| club | sim | sim range | real pace | real GP |
|---|---:|---:|---:|---:|
| COL | 115.7 | 100–129 | 117.0 | 28 |
| MIN | 112.4 | 90–134 | 124.6 | 31 |
| VGK | 111.0 | 91–127 | 112.0 | 30 |
| CAR | 110.6 | 94–127 | 135.0 | 28 |
| EDM | 109.9 | 88–127 | 119.2 | 31 |
| DAL | 106.8 | 86–122 | 108.0 | 28 |
| OTT | 106.2 | 85–125 | 109.2 | 30 |
| MTL | 106.1 | 82–123 | 95.6 | 29 |
| TBL | 105.6 | 85–128 | 112.0 | 27 |
| BUF | 105.5 | 90–121 | 87.0 | 28 |
| ANA | 98.7 | 76–121 | 75.3 | 29 |
| WPG | 98.5 | 76–118 | 92.4 | 30 |
| BOS | 98.1 | 75–119 | 102.7 | 27 |
| WSH | 97.2 | 77–114 | 84.0 | 26 |
| NYR | 96.1 | 78–116 | 93.0 | 28 |
| FLA | 94.2 | 73–113 | 107.2 | 29 |
| NYI | 93.5 | 72–116 | 95.6 | 29 |
| UTA | 92.6 | 70–115 | 94.8 | 31 |
| TOR | 92.4 | 65–119 | 72.8 | 30 |
| NJD | 92.3 | 62–113 | 121.7 | 29 |
| SJS | 90.1 | 68–112 | 73.5 | 32 |
| CBJ | 88.4 | 69–110 | 74.3 | 26 |
| STL | 87.0 | 69–104 | 95.6 | 29 |
| SEA | 85.8 | 71–107 | 90.5 | 26 |
| NSH | 84.8 | 63–107 | 108.0 | 28 |
| PHI | 84.2 | 63–109 | 70.5 | 31 |
| PIT | 79.1 | 62–104 | 66.0 | 28 |
| CHI | 77.5 | 62–97 | 72.8 | 30 |
| LAK | 77.5 | 56–102 | 77.5 | 26 |
| DET | 77.2 | 59–104 | 69.0 | 28 |
| CGY | 66.8 | 48–87 | 72.8 | 30 |
| VAN | 66.0 | 43–94 | 39.2 | 30 |

Correlation of the clubs' simulated points with their real pace: 0.780.

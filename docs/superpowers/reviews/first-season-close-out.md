# First season: close-out

Branch `season`, code at commit `c6fbe0a`; numbers below updated 2026-12-06 for the raised rating scale (Task 12, rulings T12.0 and T12.1 at the end). A statistics sim, a season on the 32 real clubs and the real 84-game schedule, and a plain game page. Playing the whole season works in the browser.

## What runs

| check | result |
|---|---|
| Tests: sim | 96 passed |
| Tests: data | 54 passed |
| Tests: league | 63 passed, 1 failed (club points spread bar in the 40-season window: 15.568 v 15.564, see below) |
| Tests: game page | 50 passed |
| Typecheck, all packages | clean |
| Sim scorecard, 20,000 games | 23 of 23 rows in band |
| Season scorecard, 100 seasons | 22 of 23 league rows in band; points spread out (see below) |
| Single-file build | built |
| Browser walk-through, 1280 and 390 wide | whole season and playoffs played, no page errors in the game itself |

Not part of this stage: the engine and viewer packages are parked. Engine fails 11 tests and viewer 14, the same at `1da8eef` (before this plan's last task) as on `season`. On `main` both are green (engine 623 passed, viewer 211 passed), so the red came in with the engine work that `season` carries and the plan never touched. Not fixed here.

## Speed and size

| | |
|---|---:|
| One game, node (sim scorecard) | 0.64 ms |
| One regular season, node (1,344 games) | about 1.1 s |
| 100 seasons, 4 workers | 30.6 s |
| One regular season, in the browser page | 0.7 to 0.9 s |
| The playoffs, in the browser page | about 0.1 s |
| Built page (one file) | 1.04 MB (234 KB zipped) |
| A save, as text | about 0.6 MB (3.9 MB uncompressed) |

## Numbers against the NHL

NHL 2025-26. Sim: 100 seasons of the real clubs.

### League rows (per game unless noted)

| row | NHL | sim |
|---|---:|---:|
| goals | 3.08 | 3.09 |
| shots | 27.83 | 27.61 |
| shot attempts | 58.27 | 58.80 |
| save % | 89.58 | 89.46 |
| power plays | 2.88 | 2.90 |
| power-play % | 21.11 | 21.78 |
| short-handed goals | 0.078 | 0.078 |
| empty-net goals | 0.194 | 0.193 |
| penalty minutes | 6.77 | 6.85 |
| hits | 20.45 | 20.66 |
| blocks | 14.19 | 14.62 |
| giveaways | 14.93 | 15.29 |
| takeaways | 4.61 | 4.56 |
| faceoffs won | 28.01 | 28.09 |
| games past regulation % | 24.85 | 23.73 |
| games to a shootout % | 36.5 | 36.1 |
| shootout success % | 32.6 | 33.0 |
| home wins % | 52.2 | 53.0 |
| shutouts a club a season | 3.53 | 3.43 |
| defence share of goals % | 15.2 | 16.0 |
| defence share of assists % | 31.3 | 30.8 |
| **points spread of clubs (SD)** | **12.97** | **15.38 (out)** |

The sim scorecard (average clubs, 20,000 games) has all 23 rows in band, with the points spread at 13.69 against the NHL 12.97.

### Scorers (82-game pace)

| | NHL | sim |
|---|---:|---:|
| Scoring leader | 138 | 137.5 |
| 2nd scorer | 130 | 127.9 |
| 3rd scorer | 127 | 116.3 |
| 5th scorer | 103 | 108.8 |
| 100-point players | 8 | 8.6 |
| 50-goal players | 2 | 2.6 |
| 40-goal players | 15 | 15.1 |
| Goal leader | 53 | 56.8 |
| Seasons with a leader over 150 | 1 in the last 5 | 14 of 100 |
| Best save % (30+ games) | .921 | .916 |
| Worst save % (30+ games) | .870 | .867 |
| Most shutouts | 7 | 6.1 |

### Ice time a game (minutes)

| | NHL | sim |
|---|---:|---:|
| Top forward | 22.99 | 23.35 |
| 30th forward | 20.18 | 21.30 |
| 180th forward | 15.89 | 14.84 |
| Top defenceman | 27.74 | 26.54 |
| 30th defenceman | 23.09 | 23.30 |
| 120th defenceman | 18.75 | 18.19 |
| Top power-play time | 4.49 | 3.90 |

### Stars (points per 82)

| player | NHL blend of both seasons | sim |
|---|---:|---:|
| McDavid | 152.2 | 136.6 |
| Kucherov | 128.0 | 110.3 |
| MacKinnon | 128.2 | 104.1 |
| Celebrini | 112.0 | 99.9 |
| Scheifele | 100.4 | 105.3 |
| Suzuki | 93.3 | 91.5 |
| Pastrnak | 106.0 | 89.5 |
| Necas | 103.2 | 86.0 |
| Draisaitl | 129.8 | 125.8 |
| Robertson | 98.2 | 86.8 |

Over the 489 regulars the sim's goals, assists, points and shots a game track the real ones with correlations of .91, .93, .94 and .81. Points per 82 average 40.0 in the sim against 43.7 real.

### Clubs

Sim points for the 84 games run from 64.4 (CGY) to 114.0 (COL) on average. The spread of clubs is wider than the NHL's (SD 15.38 v 12.97). The sim's clubs correlate .754 with the real points pace so far this season. Biggest differences: CAR 109.7 v 135.0 pace, NJD 95.7 v 121.7, NSH 84.8 v 108.0, VAN 69.2 v 39.2, ANA 103.4 v 75.3, TOR 99.8 v 72.8.

## Known to be off

- Club points spread is 15.38 against the NHL 12.97 (outside the NHL band); best and worst clubs are COL 114.0 and CGY 64.4. The real-club bar is up to 15.56, and in the league test's 40-season window the spread reads 15.568, over the bar by 0.004 (it was 15.06 before the scale was raised; the raised-scale build moved the random streams and the calibration, and the spread moved with them. Not tuned, bar not moved: left for the owner).
- Power-play time for the top men is short: top 3.90 v 4.49; every club gets about 4.4 power-play minutes a game, so COL, TBL and MIN top men are about 0.9 short.
- Stars sit under their real points: MacKinnon -19%, Pastrnak -16%, Necas -17%, Kucherov -14%, McDavid -10%. Ovechkin 36 v 64 real, Zucker 25 v 60, Reinhart 49 v 78, Kadri and Perry under-used on the power play.
- A 150-point leader shows up in 14% of seasons (the NHL had one in five seasons). A rare 155-point McDavid season is accepted.
- 3rd scorer 116.3 v 127; 30th forward ice time 21.30 v 20.18; goalies' busiest starter 63.1% v 59.4%.
- Every dressed man runs about 10% under his real per-minute rate: the sim has no injuries or call-ups.
- Stats: penalty minutes are low by design (minors only; PIM leaders about 84). Missed shots about 16.6 v NHL 14.87 (padded to fit shot attempts). Goals offset -0.04 is a fudge for shutouts.
- Ratings (every figure here is on the raised scale, new = 99 - 0.7 * (99 - old); the old figure is in brackets where it was written before): players with few games read low (the 48 skaters aged 24+ with under 30 games in the window; Barkov 74 [63] was the example). A player with only older seasons is rated from them. No age adjustment (Hedman +4 [+6], Danforth +7 [+10], Wallstedt -3 [-4]). Hellebuyck 78 [69] and Matthews 92 [89] v O'Reilly 96 [94] were the oddities flagged; O'Reilly/Stone 95 [93] and LaCombe 93 [90] read generous. E. Pettersson (C) reads Shutdown Forward.
- Accuracy oddities (raised scale): B. Tkachuk 66 to 69 [52 to 56], Mittelstadt 99 [99], Amadio 98 [97], MacKinnon 79 [70]. Star scorers lean on goals (41.9% v 37.5% of points).
- Oleksiak plays 22.95 minutes (real 17.1). Players on new clubs: a traded goalie's starts go to his last club.
- The page still prints "one game in N" about goalie rest although rotation now follows the overall gap (ui/lines.ts, views-club.ts, protocol.ts).
- Walk-through log: one browser warning, "Not allowed to load local resource ... index.html#/new", from opening the built file from disk. No network requests, no page errors.
- Skipped on purpose in the sim: 5-skater roster with 3 boxed gets pull factors; a penalty expiring in 3-on-3 overtime returns to 3-on-3 (NHL: 4-on-4); PP1/PP2 time split is .533, not .6; no delayed, major or matching penalties.
- Parked: the detailed engine (branch `penalties-and-overtime`), the viewer; both stay red as above.
- Small items kept in the ledger: stamina slope chosen by position, not slot; a few thin test margins (3rd scorer 114.8 v bar 114.3 before the scale was raised and 113.6 on one build of it, leader over 150 at exactly 20.0% before and 14% now, points SD 13.70 v 13.75 on the generated league before and 13.69 now, club SD 15.06 v 15.56 before and 15.568 v 15.564 now); undressed men keep old habits; hit leaders are defencemen; giveaways fall with puck handling; takeaways triple-counted; duplicate `weighted()` in units.ts and roles.ts; no coach lines when no goalie is dressed; below 5 skaters throws mid-season; generated schedules have no back-to-backs; no age or injury model; saves.ts:28 still hedges ("probably blocked").

## Rulings the owner should know

| ruling | what |
|---|---|
| T3.1 | The two home-pair checks use average clubs and the NHL bands. League reads 3.07 goals v NHL 3.08. |
| T3.2 | The scorecard plays 20,000 games, not 2,000. Bands unchanged. |
| T4.3 | The "five-game start" test is read as: not above a typical 40-goal regular. |
| T5.1 | The league uses the real 84-game schedule, not 82. |
| T6.3, T6.5 | Leader bar: mean 125 to 145, at most 20% of seasons over 150. |
| T11.1 | Goalies are rated on about 3,000 shots over several seasons. One season moves them less. Swayman -2, Knight -2, Wallstedt -3, Hellebuyck +4 (raised scale; -3, -3, -4, +6 before). |
| T11.3 | The face test is re-scoped, slightly stricter. |
| T11.4 | Scorers' overall now counts production. The seven-of-fifteen bar did not move. |
| T12.0 | Owner's request: every rating (each attribute, each goalie attribute, the overall) moved through new = 99 - 0.7 * (99 - old). 99 stays 99, 97 becomes 97.6, 70 becomes 78.7, 51 becomes 65.4; the worst player in the league is 65. The order of players does not change. The map's two numbers live in one place (`RATING_MAP`, packages/sim/src/tuning.ts); the sim, the ratings build and the league read them. Old saves (version 1) are refused. |
| T12.1 | Test bars stated in rating points were restated through the same map (a level by the map, a difference times 0.7); bars not in rating points were left alone. |

## Left for the GM-job stage

Fixes owed by the numbers: club points spread, star scoring, power-play time by club, ratings for thin samples, an age curve, injuries and call-ups.

The owner's requests recorded on 2026-12-06 (listed as asked, not designed):

1. Ratings for thin samples: use 2024-25 and 2023-24 stats at lower weight as the prior (Barkov 63, Tanev 70, Romanov 68, Chytil 61, Gustafsson 72). Review reputation oddities.
2. Remove explanatory copy across the game page: labels and numbers only.
3. Restyle the game page to the "sports page night" look on the design canvas.
4. Home screen with a strip of the next few days' events; a separate calendar page (waivers, offers expiring, injuries re-checked, key season dates).
5. Potential shown as a tier (Franchise, Elite, Top line F / Top pair D / Starter, Top 6 F / Top 4 D, Top 9 F / Bottom pair D / Backup, Depth) with stars, a certainty (High / Medium / Low) and an overall range that narrows with age and games. Hidden true ceiling.
6. Draft screens: the prospect's type, gems (our scouts rank a player 4+ spots above consensus), a report on click (traits, pros and cons, personality), scouts as named people with regions and viewings, a rare personal word from a scout (can be a warning, may be wrong), a yellow marker for it, a stats tab with league level grades, one dropdown to filter by position.
7. Socials: a drawer that can be closed or minimised and a full screen; fan mood; posts reacting to a pick, trade, signing, waiver or result; invented handles only.
8. Lines screens: separate even strength, power play and penalty kill; chemistry number and reason per line and unit; an arrow and colour when form rating moves, only the current number; a flame for hot players; blue note for cold. Rating moves only with form, health and morale, never with chemistry or slot.
9. Power play and penalty kill on a half rink: change who is on each unit and who is the quarterback; the coach can pick.
10. Player profile page reachable from anywhere (roster, lines, trades): all attributes (28 skater attributes, including Fighting, Offensive awareness replacing Hockey IQ, Defensive awareness, Deking, Vision), development over time, stats over time, contract, what we know about his mood, updates, badges (a new system to design), per-attribute potential bars. Prefer air and a scrolling page over a crowded screen. Change SKATER_ATTRS and the data ratings build when attributes are next touched.
11. A Talks screen: talk to players, the assistant GM, scouts or anyone; "Make a promise" lives inside the talk; the coach can be told about a promise; a scout sends a short report on a few players.
12. Majors and fighting are wanted in the game (minors only was a build-order choice). Check `docs/superpowers/specs/notes-*.md` before re-asking settled decisions.
13. Next stage questions asked: potential and trades.

# Stats sim scorecard against the NHL (2025-26)

Run: `npm run sim:scorecard -- 20000` on 2026-12-05, after the Task 3 tuning (commit f51a62a). 20,000 regular-season games, 0.68 ms a game.

## What it measures

- **Reference:** `data/nhl-reference-2025-26.json`. It was written by `scripts/fetch-nhl-reference.mjs` from the NHL's stats service (api.nhle.com/stats/rest and api-web.nhle.com) for the 2025-26 regular season (1,312 games). Every row is a team a game unless the row says otherwise, and every row comes from the service (`api`). No row is an estimate.
- **Bands:** the reference value ± 6% for a rate, and ± 1.5 points for a percentage.
- **League:** 32 clubs from the engine's `generateTeam` (through `averageTeam` in test/helpers). Their overalls are 70 + 0.9 × evenly spaced normal quantiles, so the standard deviation is about 0.9 rating points. This spread was picked so that the spread of club points comes out near the NHL's. It stands in for the real clubs' spread, which Task 6 fits with the real rosters through `TUNING.ratingScale`.
- **Schedule:** the clubs meet in rounds (the circle method), and a season is 82 rounds. Points are 2 for a win and 1 for an overtime or shootout loss.

## Scorecard (20,000 games)

| row | NHL 2025-26 | band | sim | in band |
|---|---:|---:|---:|:-:|
| goals (shootout winners not counted) | 3.082 | 2.897–3.266 | 3.072 | in |
| shots on goal | 27.83 | 26.16–29.50 | 27.89 | in |
| shot attempts (on goal + missed + blocked) | 58.27 | 54.77–61.76 | 58.74 | in |
| save percentage | 89.6 | 88.1–91.1 | 89.6 | in |
| power plays | 2.879 | 2.706–3.052 | 2.860 | in |
| power-play % | 21.1 | 19.6–22.6 | 21.1 | in |
| short-handed goals | 0.078 | 0.073–0.083 | 0.080 | in |
| empty-net goals | 0.194 | 0.182–0.205 | 0.198 | in |
| penalty minutes (minors only) | 6.767 | 6.361–7.173 | 6.736 | in |
| hits | 20.45 | 19.22–21.68 | 20.38 | in |
| blocked shots | 14.19 | 13.34–15.04 | 14.25 | in |
| giveaways | 14.93 | 14.04–15.83 | 14.97 | in |
| takeaways | 4.611 | 4.334–4.888 | 4.610 | in |
| faceoffs won | 28.01 | 26.33–29.69 | 28.15 | in |
| faceoff share % | 50.0 | 48.5–51.5 | 50.0 | in |
| games past regulation % | 24.9 | 23.4–26.4 | 24.5 | in |
| of those, to a shootout % | 36.5 | 35.0–38.0 | 36.1 | in |
| shootout success % | 32.6 | 31.1–34.1 | 33.0 | in |
| home wins % | 52.2 | 50.7–53.7 | 52.5 | in |
| shutouts a club a season | 3.531 | 3.319–3.743 | 3.487 | in |
| standard deviation of club points (fitted in Task 6) | 12.97 | 12.19–13.75 | 13.57 | in |
| defencemen's share of goals % | 15.4 | 13.9–16.9 | 15.8 | in |
| defencemen's share of assists % | 31.1 | 29.6–32.6 | 30.6 | in |

All 23 rows are in band. `test/scorecard.test.ts` plays these same 20,000 games and asserts the 22 rows other than the points spread.

## Before the tuning

The same scorecard on 5,008 games with the Task 2 model (club spread 2) had 7 of 23 rows in band. These were the largest misses:

| row | sim then | NHL |
|---|---:|---:|
| giveaways | 8.4 | 14.9 |
| takeaways | 8.5 | 4.6 |
| defencemen's share of assists | 43.6% | 31.1% |
| defencemen's share of goals | 20.2% | 15.4% |
| shutouts a season | 6.2 | 3.5 |
| goals | 2.78 | 3.08 |
| shot attempts | 53.8 | 58.3 |
| short-handed goals | 0.057 | 0.078 |
| games past regulation | 19.7% | 24.9% |
| of those, to a shootout | 45% | 36.5% |

## Notes on the numbers

- **Short-handed goals:** the NHL figure is 0.078 a team a game (206 in 1,312 games; the skaters' short-handed goals add up to the same 206). It includes short-handed goals into an empty net, and the sim counts those as short-handed too. An estimate of 0.03–0.04 was going round; the service does not support it.
- **Power-play opportunities:** the NHL counts each minor that a coincidental minor does not offset, and a double minor counts as two. A 5-on-3 adds one, and so does a minor taken while the other side is already short. I checked this on 40 games: the box score's count agreed with "minors not offset" for 78 of 80 sides, and with "onsets of a man advantage" for only 64 of 80 (270 opportunities against 272 and 253). The sim now counts the same way.
- **Penalty minutes, minors only:** the team penalty minutes, less 5 for each major and 10 for each misconduct, game misconduct or match penalty: 6.77 a team a game. All penalty minutes are 8.99, and 2 × minors is 6.47; the gap is double minors and bench minors. The sim calls coincidental minors: at full strength, 10% of calls take a man from each side for two minutes with no power play. That is how the sim reaches the NHL's penalty minutes and the NHL's power plays together. Without them, the penalty minutes would always be exactly twice the power plays (the NHL's ratio is 2.35).
- **Sampling noise:** over 2,000 games three rows move by about as much as their band. Across ten 2,000-game blocks the standard deviations were: share reaching a shootout 2.3 points (band ± 1.5), shutouts 9% (± 6%), short-handed goals 5% (± 6%). Hence the 20,000 games in the test.
- **Schedule:** the 2026-27 regular season is stored as `data/nhl/2026-12-05/schedule.json`. It has 1,344 games, 84 a club.

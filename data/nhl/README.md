# Real-league snapshot

`2026-12-05/` is one snapshot of the real NHL taken on that day, for personal use in this game.

- `teams.json`, `standings.json`, `roster-XXX.json`: the NHL's public stats service (api-web.nhle.com).
- `skater-*.json`, `goalie-*.json`: season 2026-27, games up to and including 2026-12-04, from api.nhle.com/stats/rest. `season-20252026/` holds the full previous season; `season-20242025/` and `season-20232024/` the two before it (skater and goalie season reports read on 2026-12-06 with the same script, no date limit; Task 11: the ratings' older-season prior). These were re-read (Task 4 of the stats-sim plan) with `node scripts/fetch-nhl-player-stats.mjs <dir> <seasonId> [lastGameDate]`, which sorts every paged request by player and club and checks the rows are unique and complete: the first read paged without a sort and had lost and doubled rows (time on ice: 641 players of 803). The re-read added `skater-shottype.json` (goals and shots by kind of shot) and `skater-scoringpergame.json` (primary and secondary assists) for both seasons.
- `cap/XXX.json`: each club's page data from capwages.com: contracts (cap hit, clause, expiry), how each player was acquired, draft picks with trades and conditions, reserve list, cap summary.

Re-take it with `node scripts/fetch-nhl-snapshot.mjs <out-dir>` and `node scripts/fetch-nhl-season.mjs <out-dir> <seasonId>`, then re-read the stat reports with `fetch-nhl-player-stats.mjs` (the first two page without a sort) (one request per team page, with a pause between). No logos are stored.

- `edge-skaters.json`: the NHL's player-tracking numbers (EDGE, api-web.nhle.com/v1/edge) for every rostered skater, regular season 2025-26 and 2026-27: top skating speed, speed bursts over 22, 20-22 and 18-20 mph, top and average shot speed and shots over 80 mph (mph). Read with `node scripts/fetch-nhl-edge.mjs <dir>` on 2026-12-06; the service has no date filter, so 2026-27 runs to the games of 2026-12-05 (one day past the stat reports). A skater the service does not track (no NHL game in the season) has no row: 729 of 732 skaters have at least one.

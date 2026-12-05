# Real-league snapshot

`2026-12-05/` is one snapshot of the real NHL taken on that day, for personal use in this game.

- `teams.json`, `standings.json`, `roster-XXX.json`: the NHL's public stats service (api-web.nhle.com).
- `skater-*.json`, `goalie-*.json`: season 2026-27 to date, from api.nhle.com/stats/rest. `season-20252026/` holds the full previous season.
- `cap/XXX.json`: each club's page data from capwages.com: contracts (cap hit, clause, expiry), how each player was acquired, draft picks with trades and conditions, reserve list, cap summary.

Re-take it with `node scripts/fetch-nhl-snapshot.mjs <out-dir>` and `node scripts/fetch-nhl-season.mjs <out-dir> <seasonId>` (one request per team page, with a pause between). No logos are stored.

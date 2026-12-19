# Team redesign

Check each route after desktop and phone play, including older saves. Compare origin/season before integration.

## Features
- [x] Settings on New game, desktop rail and mobile Menu. Dark, Light and System, spacing, portraits and draft pace. Verified live switching, reload and offline play in Chromium.
- [x] Initial shared theme, Home and Lineup (ef458cc)
- [ ] Verify selected colours, contrast, fonts, team logos, G/A/PTS, goalie GP/SV%/GAA and chemistry across phases
- [ ] Player banner and headshots (offline logo tested, online source still needs verification)
- [ ] Audit draft year/team/round/pick, all seasons and playoffs, alumni and free agents
- [ ] Test recorded player trades both ways. Source verified earlier trades and contracts. Record future contracts without guessing missing history.
- [ ] Calendar and standings
- [ ] Compare PR #1 bd82ae1 and latest season. Preserve panels, cap bars, offers, block, history and trade actions.
- [ ] All AGENTS checks, standalone delivery, one PR into season, no merge

## Routes
- [ ] new
- [ ] home
- [ ] standings
- [ ] schedule
- [ ] game
- [ ] roster
- [ ] club
- [ ] lines
- [ ] tactics
- [ ] player
- [ ] stats
- [ ] records
- [ ] draft
- [ ] contracts
- [ ] free-agents
- [ ] lottery
- [ ] prospects
- [ ] staff
- [ ] talk
- [ ] trades
- [ ] prospect
- [ ] playoffs
- [ ] saves
- [ ] offseason
- [ ] menu

## Profile progress
- [x] Save new market agreements with team, first season, term and cap hit. Show newest first on active, free agent and alumni profiles. Save/reload and identity tests passed.
- [x] Chromium standalone smoke check at 1440 and 390 px, fresh Vancouver game, Home, Lineup, Roster to Elias Pettersson. No page-width overflow on Home, Lineup or profile.
- [x] Record entry agreements for arriving prospects and generated rookies (d0750f2). Isolated Node check with stubbed dependencies passed for market floor, non-market terms and immutable prior history.
- [ ] Verify rookie agreements in a full rollover and reload. Audit other deals outside signTo, source verified past agreements, play through rollover and inspect all profile types. No backfill from guessed signing dates.
- [x] Keep free-agent goalie columns and partial seasons even without a complete year. Career and profile history tests passed (16).

- [x] Keep unsigned departures distinct from releases and retirements on profiles and hover cards.
- [ ] Check all three departure labels after rollover in the standalone game.

## Playable team preview

- [x] Full-width player identity, season totals and separate views for career, recorded transactions, awards and game log. Tested Vancouver in Chromium at 390 and 1440 px. The profile rendered a downloaded NHL portrait served locally at the requested URL, and the logo when offline. Direct browser access to the image host still needs a check on a normal connection.
- [x] Reflow Home scoring boards, limit the news list height, separate Lineup units with an All view, show calendar opponent marks and highlight standings. Verified the unit switch and phase controls preserve the chosen group on a stats change.
- [x] Applied the five-file trade change from PR #1 (bd82ae1) on top of the redesign. Recheck against season before merging.
- [x] Check rookie agreements against the signed contracts after startNextSeason and save/reload.
- [ ] No dataset for full pre-save signing and trade histories is bundled. Only recorded events appear. Do not treat a change of team in a stats row as evidence of a trade.

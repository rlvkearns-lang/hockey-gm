# Team redesign

Check each route after desktop and phone play, including older saves. Compare origin/season before integration.

## Features
- [x] Settings on New game, desktop rail and mobile Menu. Dark, Light and System, spacing, portraits and draft pace. Verified live switching, reload and offline play in Chromium.
- [x] Initial shared theme, Home and Lineup (ef458cc)
- [x] Check stable controls, profile ratings and Lineup Details across taps, navigation and Advance. Test goalie profiles separately from starter selection.
- [x] Verify team colours, contrast, fonts, logos, skater G/A/PTS and goalie GP/SV%/GAA across phases.
- [ ] Show chemistry when the game supplies a line or pair score.
- [x] Player banner, portrait rendering and offline team crests.
- [x] Show headshots on Lineup, including special teams, goalies, bench and scratches. Respect the Team logos setting and keep crests offline.
- [x] Confirm live NHL portrait delivery in connected profiles and the trade picker, and verify the crest offline (December 24).
- [x] Audit draft year/team/round/pick, all seasons and playoffs, alumni and free agents
- [x] Test recorded player trades both ways and check an entry contract after rollover and reload.
- [x] Include earlier trades and contract seasons where the bundled records agree. Omit missing or ambiguous events. Coverage is partial (December 24).
- [x] Calendar and standings
- [x] Compare PR #1 bd82ae1 and latest season. Preserve panels, cap bars, offers, block, history and trade actions.
- [x] Trades, Offers, Trade block, Find a trade and History. Checked mixed packages, retained salary, projected cap, simultaneous offers and the actual offer visible on return from profiles.
- [ ] Recheck Shop and Acquire, multi-player offers, portraits and public prospect estimates after the gameplay changes reach season. Keep the existing scouting limits.
- [x] All AGENTS checks and standalone delivery at 4feb797. Redesign PR #2 targets season and remains unmerged.
- [ ] Repeat checks on the final integrated build before marking #2 ready.

## Routes

Checks below cover the visual pass and desktop and phone navigation. Open dependencies and alternate states are listed in the run notes.

- [x] new
- [x] home
- [x] standings
- [x] schedule
- [x] game
- [x] roster
- [x] club
- [x] lines
- [x] tactics
- [x] player
- [x] stats
- [x] records
- [x] draft
- [x] contracts
- [x] free-agents
- [x] lottery
- [x] prospects
- [x] staff
- [x] talk
- [x] trades
- [x] prospect
- [x] playoffs
- [x] saves
- [x] offseason
- [x] menu
- [x] settings

## Run history

The Features and Routes lists above track current status. Earlier entries below record what was open at the time. For example, later checks covered the older save fixtures and the rookie agreement after rollover.

## Profile progress
- [x] Save new market agreements with team, first season, term and cap hit. Show newest first on active, free agent and alumni profiles. Save/reload and identity tests passed.
- [x] Chromium standalone smoke check at 1440 and 390 px, fresh Vancouver game, Home, Lineup, Roster to Elias Pettersson. No page-width overflow on Home, Lineup or profile.
- [x] Record entry agreements for arriving prospects and generated rookies (d0750f2). Isolated Node check with stubbed dependencies passed for market floor, non-market terms and immutable prior history.
- [ ] Verify rookie agreements in a full rollover and reload. Audit other deals outside signTo, source verified past agreements, play through rollover and inspect all profile types. No backfill from guessed signing dates.
- [x] Keep free-agent goalie columns and partial seasons even without a complete year. Career and profile history tests passed (16).

- [x] Keep unsigned departures distinct from releases and retirements on profiles and hover cards.
- [x] Checked all three departure labels after rollover. Released and unsigned used fixture flags.

## Playable team preview

- [x] Full-width player identity, season totals and separate views for career, recorded transactions, awards and game log. Tested Vancouver in Chromium at 390 and 1440 px. The profile rendered a downloaded NHL portrait served locally at the requested URL, and the logo when offline. Direct browser access to the image host still needs a check on a normal connection.
- [x] Reflow Home scoring boards, limit the news list height, separate Lineup units with an All view, show calendar opponent marks and highlight standings. Verified the unit switch and phase controls preserve the chosen group on a stats change.
- [x] Applied the five-file trade change from PR #1 (bd82ae1) on top of the redesign. Recheck against season before merging.
- [x] Check rookie agreements against the signed contracts after startNextSeason and save/reload.
- [ ] No dataset for full pre-save signing and trade histories is bundled. Only recorded events appear. Do not treat a change of team in a stats row as evidence of a trade.

## Trades integration · Dec 19
- [x] Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 (0 behind at redesign 2134535). No new gameplay routes. Open #1 panels and cap bars already represented here. #3 roadmap only, pending. Keep #2 draft.
- [x] Trades → Find a trade and Trade block → Add use searchable, sortable roster rows with regular-season G/A/PTS, displayed potential tier, age, position, OVR, salary, term, logo and optional portrait. Value bars use the same roster maximum. Selection changes clear stale results.
- [x] Typecheck, 63 trade UI tests, build:single, isolated Chromium Vancouver at 1440 and 390. Filtered both lists, sorted by points, selected a player and received offers. Offline logo fallback checked. Full suites and connected portraits still pending.
- [ ] Extend detail to listed players and other teams. Preserve Find selections and results across profiles. Check unscouted prospect estimates and confidence, multi-asset comparison, picks and retention when supported by gameplay. Verify light theme and older saves.

### Dec 19 · Other blocks
- Season still at integrated 96702f394e03742a76804fa4d8af4aed20ffa531. Redesign dce783f includes multi-asset tables and split stats. Pending #4 Shop/Acquire, retention, browsing and portraits overlap Trades. Reconcile after landing. #1 and #3 still open.
- #/trades/blocks searches displayed listing details across teams and within the team filter. Node syntax and isolated stub checks passed for multiple terms, changing teams, no matches and clearing. Full game, phone, desktop, typecheck, suites and standalone rebuild pending (clone TLS failure and missing Chromium binary).

### Dec 19 · Your trade block
- Integrated season unchanged at 96702f394e03742a76804fa4d8af4aed20ffa531. #1 panels/cap, #3 roadmap, #4 and #5 trade flows pending. Keep #2 draft and reconcile after landing.
- 4b73ad3 #/trades/blocks shows roster-relative value, displayed potential and skater G/A/PTS. Shared bar with Find and Add.
- Typecheck and build:single passed with cached dependencies. Trade UI 67/69 passed before 2 GB heap exhaustion. Isolated block add/remove and five closing address/offer cases passed. Use NODE_OPTIONS=--max-old-space-size=4096 for full rerun. Full suites and desktop/phone gameplay pending (Chromium launcher missing binary).

### Dec 19 · Find Trade profile return
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at both fetches. Draft #2 continues from 122453c. #1 cap panels, #3 roadmap, #4 and #5 overlapping trade work remain open and unmerged.
- [x] #/trades/find → player or prospect → Back keeps selected assets, query, category, sort and active offer in memory. Replacing the game summary drops the preview. Search skips accents. Selected assets can be removed even when filtered out.
- [x] #/trades/find and #/trades/add/* show mobile value bars, contract term and G/A/PTS. Checked Team-Colours.pdf and Performance.pdf.
- [x] npm install, typecheck, all 70 trades.test.ts cases with 5 GB heap, build:single and diff check. Local standalone Chromium with new VAN games at 390 px touch and 1440 px desktop. Searched, selected, visited a profile, found offers, inspected the second offer's player, returned and removed the selection. No page overflow. External requests blocked.
- [ ] Check rapid Back before profile load finishes (one premature browser return lost the selection), prospect and mixed-pick trips, light theme, portraits and older saves. Reconcile pending PRs after season integration. Full suites and remaining route checklist still pending.

### Dec 19 · Trade searches and rapid Back
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at both checks. Continued #2 from 23bbf36. #1 cap panels, #3 roadmap, #4 and #5 trade gameplay still open and separate.
- [x] #/trades/find keeps player and pick through overlapping Back renders. #/trades/add/block, mine and theirs share accent-insensitive asset search. #/trades/blocks uses the row width for relative value.
- [x] npm install, typecheck, build:single, 72 trade UI tests with 5 GB heap, diff check. Fresh offline VAN games on local standalone Chromium at 390 px touch and 1440 px desktop. Quick profile Back kept both selections. Filtered block, checked Hronek, searched to zero results, restored and added him without overflow.
- [ ] Prospect detours, light theme, portrait integration, older saves, remaining routes and full suites still pending.

### Dec 19 · Incoming offers
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at both checks. Continued #2 from d71c247. #1 cap panels, #3 roadmap and #4/#5 trade work remain open and separate.
- [x] #/trades/offers lists each incoming and outgoing asset before opening an offer. Uses existing offer descriptions and one page scroll.
- [x] Install, typecheck, build:single, diff check and all 73 trade UI tests passed. Offline Chromium with a new VAN game at 1440 px dark and 390 px light showed Laba and NYR’s 2029 third for Lekkerimäki without page overflow. Opened the offer in the builder.
- [ ] Prospect navigation, portrait integration, older save fixtures, remaining routes and full suites pending.

### Dec 19 · Prospect and pick sorting
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 44e868a. #1 cap panels, #3 roadmap and #4/#5 trade work remain separate and open.
- [x] #/trades/find and #/trades/add/mine and theirs support sorting prospects and picks by label or value in filtered lists.
- [x] Install, typecheck, build:single, 74 trade UI tests and diff check passed. New VAN standalone Chromium game at 1440 and 390 px. Sorted picks and prospects, opened #/prospect/8486074 and returned to Prospects. All showed both selections and no document overflow.
- [ ] Portrait integration, old save fixtures, remaining routes and full suites pending.

### Dec 19 · Rival trade blocks
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from b8017a2. #1 cap panels, #3 roadmap and #4/#5 trade work remain open and separate.
- [x] #/trades/blocks adds team marks to own listings, accent-insensitive rival search and alphabetical ordering by player, team or asking price description. Rival listings lack numeric trade values.
- [x] Install, typecheck, build:single, diff check and 75 trade UI tests passed. New VAN standalone Chromium at 1440 dark and 390 light. Added a player, tried each order, filtered teams, found six Montréal listings with montreal and loaded #/trades/MTL. No page overflow.
- [ ] Portrait integration, older save fixtures, remaining routes and full suites pending.

### Dec 19 · Standings
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 1997946. #1 cap panels, #3 roadmap and #4/#5 portraits and trades remain open and separate.
- [x] #/standings division, wildcard and league show the selected team's record, points and ranks. Find team focuses the current row after sorting.
- [x] Install, typecheck, 10 rail tests, diff check and standalone build passed. Chromium with a fresh VAN game at 1440 dark and 390 light. Checked all three views, points sort and focus on VAN with no page overflow.
- [ ] Older saves, non-NHL standings, portrait integration, remaining routes and full suites pending.

### Dec 19 · Game results
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from f188f1f. #1 cap panels, #3 roadmap and #4/#5 portraits and trades remain open and separate.
- [x] #/game/:id aligns logos on mobile and compares team totals with away and home values beside the stat. Fractions and pairs of zeroes retain text only.
- [x] Install, typecheck, nine box and navigation tests, diff check and standalone build passed. Simulated a week in fresh VAN games. Opened VGK at VAN from Home in Chromium at 1440 dark and 390 light. Seven bars, no page overflow, returned Home.
- [ ] Summary-only older saves, portrait integration, remaining routes and full suites pending.

### Dec 19 · Calendar key dates
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from df3b53b. #1 cap panels, #3 roadmap, #4/#5 trade and portrait work and new #6 complete draft order remain open and separate.
- [x] #/schedule month highlights the next event. Phone shows the next date with an All dates checkbox. Desktop retains the season list.
- [x] Install, typecheck, final game typecheck, diff check and standalone build passed. First run caught an extra button in the selected day panel. Switched to a checkbox and all 21 key date and sim-to-date tests passed. In fresh VAN Chromium at 1440 dark and 390 light checked eight dates, expansion through Oct 1 selection, collapse and opener link to September without page overflow.
- [ ] Older saves, portrait integration, remaining routes and full suites pending.

### Dec 19 · Salary cap
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 8623c58. #1 trade panels and cap bars, #3 roadmap, #4/#5 trade and portrait work and #6 draft order remain open and separate.
- [x] #/contracts, #/free-agents, #/roster and #/club/:id share a salary cap bar using reported space. Includes summer holds and offers where applicable. Overages show in text and colour.
- [x] Install, typecheck, 45 Contracts and Free agents tests, standalone build and diff check passed. Fresh VAN game in Chromium at 1440 dark and 390 light. All three VAN views showed $16.635M free and MTL showed $3.83M free without page overflow.
- [ ] Older saves, portrait integration, remaining routes and full suites pending.

### Dec 20 · Key stats
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 47bcd9c. #1 cap panels, #3 roadmap, #4/#5 trades and portraits, #6 draft order and new #7 Stats player search remain open and separate.
- [x] #/stats/skaters and #/stats/goalies share Key stats. Compact by default at 700 px and below, retains the active sort column and keeps all columns available.
- [x] Install, typecheck, standalone build and diff check passed. Both targeted Stats boot tests passed after simulating a week in the new test. Fresh VAN Chromium game at 1440 dark and 390 light. Both compact tables fit 358 px, toggled full view and verified shutouts stayed visible when sorted.
- [ ] Recheck with #7 when integrated. Older saves, portrait integration, remaining routes and full suites pending.

### Dec 20 · Prospect profiles
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 67c28a2. #1 cap panels, #3 roadmap, #4/#5 public estimates and portraits, #6 draft order and #7 Stats search remain open and separate.
- [x] #/prospect/:id shows current rights separately from recorded draft details, bio and latest season with games. No hidden ratings or inferred drafting team.
- [x] Install, typecheck, standalone build, diff check and 19 prospect tests passed including legacy pool loading. Fresh VAN game in Chromium at 1440 dark and 390 light. Checked before and after six simulated weeks, OHL totals and Back to #/trades/find with the prospect still checked.
- [ ] Integrate estimates and portraits after gameplay lands. Remaining routes, broader older-save testing and full suites pending.

### Dec 20 · Prospect board filters
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Resumed #2 from 103581c. Open #1 cap panels, #3 roadmap, #4/#5 trade packages and faces, #6 draft order and #7 Stats search remain separate.
- [x] #/prospects and #/draft filter the current board by name across Scouting and Stats, ignoring case and combining accents. Live count includes other filters. No save changes.
- [x] Install, typecheck, standalone build, diff check and 8 prospect navigation and board tests passed. Fresh VAN Chromium checks at 390 (28 prospects) and 1440 (300 draft entries) covered filtering, switching views, no matches, clearing and page width.
- [ ] Trade integrations pending gameplay landing. Remaining routes, older saves and full checks still pending.

### Dec 20 · Trade filters
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from bc2a3a8. #1 cap panels, #3 roadmap, #4/#5 packages and portraits, #6 draft order and #7 Stats search remain open and separate.
- [x] #/trades/find and #/trades/add/* show matching counts per group and clear empty searches plus position filters without dropping checked assets. Chromium fresh VAN, Find at 390 and Block Add at 1440 verified selection and width.
- [x] Install, game typecheck, standalone build and diff check passed. Trade worker exhausted heap after 67/75 passes. Targeted rerun covering final cases passed 13/13.
- [ ] Full checks, route and older save coverage and pending gameplay integration remain.

### Dec 20 · Phone trade sorting
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Resumed #2 from 1aaad24. #1 cap panels, #3 roadmap, #4/#5 packages and portraits, #6 draft order and #7 Stats search remain open separately.
- [x] #/trades/find and #/trades/add/* expose all player sort controls below 701px. Direction arrows at every width. CSS only.
- [x] Install, standalone build, diff check and four targeted trade tests passed. Fresh VAN in Chromium at 320 and 390 Find and 1440 Block Add. Checked age order, salary, points and overall controls, retained selection and viewport fit.
- [ ] Full checks, remaining routes, older saves and gameplay integration pending.

### Dec 20 · Tablet trade tables
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Resumed #2 from 31d086b. Open #1 cap panels, #3 roadmap, #4/#5 trade packages and faces, #6 draft order and #7 Stats search remain separate.
- [x] #/trades/find and #/trades/add/* use compact rows when the panel has less than 900px available. Kept phone actions separate.
- [x] Install, standalone build and diff check passed. Fresh VAN Chromium checks on Find and Block Add at 390, 701, 768, 1024, 1180 and 1440. Age sorting retained selection. Player table overflow at 768 fell from 184px to zero across both screens.
- [ ] Full suites, remaining routes, older saves and gameplay integration pending.

### Dec 20 · Standings on phones
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 697ff66. #1 cap panels, #3 roadmap, #4/#5 packages and faces, #6 draft order and #7 Stats search remain separate.
- [x] #/standings/{division,wildcard,league} pins the team column on horizontal scroll. Phones keep the logo and abbreviation with full names available to screen readers.
- [x] Install, standalone build and diff check passed. Fresh VAN Chromium at 390 and 1440 checked points sorting and team navigation. All three phone views held team cells at the left edge through the last column.
- [ ] Non-NHL formats, older saves, remaining screens, gameplay integrations and full suites pending.

### Dec 20 · Records book
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 84f6d42. #1 cap panels, #3 roadmap, #4/#5 packages and faces, #6 draft order and #7 Stats player search remain open separately.
- [x] #/records/champions and #/records/awards filter the displayed history by team, season or name with a matching count. Switching awards retains the query.
- [x] Install, game typecheck, 14 records tests, standalone build and diff check passed. Fresh VAN Chromium at 390 and 1440 checked 1993-94 results, no matches, clearing and switching awards.
- [ ] Career lists, older saves, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Season and career leaders
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from c1d823b. #1 cap panels, #3 roadmap, #4/#5 packages and faces, #6 draft order and #7 Stats player search remain separate.
- [x] #/records/records keeps rank, player and total together with season and team under the player. No record data changes.
- [x] Install, game typecheck, 14 records tests, standalone build and diff check passed. Fresh VAN Chromium at 320, 390 and 1440 switched both ways, checked 215 and 2857 points and measured zero horizontal overflow on all six boards.
- [ ] Older saves, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Menu
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 562b94f. #1 cap panels, #3 roadmap, #4/#5 trade packages and portraits, #6 draft order and #7 Stats search remain separate.
- [x] #/menu shows two columns on phones and three on desktop. Preserved navigation, Settings and unread badges. Marked Records after the previous two passes.
- [x] Install, standalone build, 10 navigation tests and diff check passed. Fresh VAN Chromium at 320, 390 and 1440 confirmed 13 links, page fit and navigation to Standings. At 390 × 844 the Saves link ends at 719px instead of 959px.
- [ ] Older saves, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Saves
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from a1f0339. #1 cap panels, #3 roadmap, #4/#5 packages and portraits, #6 draft order and #7 Stats search remain separate.
- [x] #/saves groups storage status above Save and Load, stacks actions on phones and separates restart controls. CSS only.
- [x] Install, standalone build, diff check and two boot tests for blocked storage and text round-trip passed. Fresh isolated VAN in Chromium at 320, 390 and 1440, no panel overflow. Text export and reload returned to Home.
- [ ] Older saves, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Staff
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from fe4bcdf. #1 cap panels, #3 roadmap, #4/#5 packages and portraits, #6 draft order and #7 Stats search remain separate.
- [x] #/staff groups scout figures and assignment controls on phones. Monthly game bars retain exact totals and overload indicators. No assignment logic changes.
- [x] Install, game typecheck, 15 Staff tests, standalone build and diff check passed. Fresh VAN Chromium at 320, 390 and 1440 opened and closed the assignment form with no horizontal overflow.
- [ ] Older saves, remaining routes, gameplay integrations and full checks pending.

### Dec 20 · Talk conversations
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 1bfb46b. Open #1 cap panels, #3 roadmap, #4/#5 packages and portraits, #6 draft order and #7 Stats search remain separate.
- [x] #/talk/:who shows a conversation sidebar from 1080px, refreshed after replies and offers. Phones retain single-thread navigation. Message bubbles and larger reply targets use existing dialogue.
- [x] Install, game typecheck, 42 Talk and Back tests, standalone build and diff check passed. Fresh VAN Chromium after nine weekly advances, opened Talk and returned to list. Sidebar visible at 1440, hidden at 390 and 320. No page overflow.
- [ ] Day grouping and pending replies, older saves, remaining screens, gameplay integration and full checks pending.

### Dec 20 · Talk dates and replies
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 9ef6e39. #1 and #3–7 listed above still open and separate.
- [x] #/talk and #/talk/:who mark open offers and actionable scout letters independently of unread counts. Adjacent same-day lines share a centered date.
- [x] Install, game typecheck, standalone build and diff check passed. Chromium fresh game after nine weeks showed two pending threads, a read thread with choices still marked and no page overflow at 1440/390/320.
- [ ] Talk and Back 41/42 initially. Forward opened p2027-163 vs expected p2027-51. All four Back tests passed unchanged on isolated rerun. Investigate first prospect link versus asked player in multi-player threads. Older saves, remaining routes, gameplay integration and full checks still pending.

### Dec 20 · Asset sorting
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from a17e3a1. #1 and #3–7 still pending separately.
- [x] Find and Add (mine/theirs) now sort prospects and picks by name and value. Block remains players only. Fresh Chromium standalone Find and Add mine verified both directions and retained checks at 1440/390/320 with no page overflow.
- [x] Game typecheck, standalone build and diff check passed. Trade worker exited after 67/75 passed. Final four suites passed separately (22 tests including remaining eight).
- [ ] Pending gameplay integration, older saves, Talk navigation investigation, remaining routes and full checks.

### Dec 20 · Return from player profiles
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 7621757. Open #1, #3–7 remain separate.
- [x] #/trades/add/{block,mine,theirs} restores eligible selections, sort, chip and search after inspecting a profile. In-memory only, scoped to side, game summary and opposing partner when relevant.
- [x] Fresh Chromium standalone, all three routes at 1440/390/320. Sorted by age, checked a player, searched, opened profile and went back. Selection and query intact without page overflow. Game typecheck, standalone build, diff check and 19 targeted trade tests passed.
- [ ] Older saves, Talk navigation investigation, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Review pending selections
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 13ddede. #1 and #3–7 remain open and separate.
- [x] #/trades/add/{block,mine,theirs} shares the removable selection list with #/trades/find. Filtered-out assets remain visible above search.
- [x] Standalone fresh Chromium on all four routes at 1440/390/320. Checked two players, filtered out both, removed each without clearing search, verified no checked rows or horizontal page overflow. Game typecheck, standalone build, eight targeted trade tests and diff check passed.
- [ ] Remaining screens, older saves, Talk navigation investigation, gameplay integration and full checks pending.

### Dec 20 · Find Trade keyboard browsing
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 36a4db4. #1 and #3–7 remain open and separate.
- [x] #/trades/find dialog cycles focus through controls and the current offer, announces position and supports arrows throughout. Escape returns focus to Find.
- [x] Game typecheck, standalone build, five targeted trade tests and diff check passed. Fresh Chromium 1440/390/320, switched to second offer, tabbed both ways and closed with selection intact. First immediate focus assertion missed Find. Two repeated runs waiting for focus passed at all widths.
- [ ] Remaining screens, older saves, Talk navigation investigation, gameplay integration and full checks pending.

### Dec 20 · Responsive offer cards
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at recheck. Continued #2 from 91ea40b. #1 and #3–7 remain separate.
- [x] Shared Trades and Talk cards label each team's outgoing assets. Side by side on wide cards, stacked below 426px. Larger Find offer action.
- [x] Fresh standalone Chromium #/trades/find switched to offer two of five. VAN/BOS one for five assets, 1440 two columns, 390/320 stacked, no horizontal dialog overflow. Game typecheck, standalone build, ten targeted tests including Talk links and diff check passed.
- [ ] Remaining routes, older saves, Talk navigation investigation, gameplay integration and full checks pending.

### Dec 20 · Wild card race
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 18fdd9b. #1 and #3–7 still open separately.
- [x] #/standings/wildcard compares WC2 and first out in each conference by official rank, points and GP with links to clubs. No standings rules changed.
- [x] Fresh Chromium standalone after three weeks, 1440/390/320 both conferences fit. Checked tied and unequal points and followed the first-out club link. Game typecheck, build, 15 rail and home link tests and diff check passed.
- [ ] Older saves, Talk navigation investigation, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Calendar turnaround
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 56dd127. Open #1 and #3–7 remain separate.
- [x] #/schedule month grid and phone list mark the second night of back-to-backs from scheduled dates across months. No simulation change.
- [x] Standalone Chromium fresh VAN November 2026 marked Nov 16 and 22 after games on 15 and 21. Selected a marked game and verified sim control. No page overflow at 1440/390/320. Game typecheck, build, ten calendar/home link tests and diff check passed.
- [ ] Older saves, Talk navigation investigation, remaining routes, gameplay integration and full checks pending.

### Dec 20 · Career totals
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 3c8dc83. Open #1 and #3–7 remain separate.
- [x] #/player Career shows GP/G/A/PTS or goalie GP/W/SV%/GAA above the full table for the selected phase. Uses existing totals, including split-season handling.
- [x] Fresh standalone Chromium via Find Trade, skater and goalie regular season and playoff totals matched table at 1440/390/320 with no page overflow. Game typecheck, standalone build, 25 career/draft/back tests and diff check passed.
- [ ] Older saves, Talk navigation investigation, remaining routes, gameplay integration and full checks pending.

### Performance layout pass 1
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued draft #2 from 2bf9ad2. Open #1 and #3–7 remain separate.
- [x] Shared navigation and #/home first pass. Desktop shortcuts, Menu, Inbox and Advance, matchup and form, division, scoring and club rates. Phone retains bottom tabs.
- [x] Compared standalone Chromium to Performance Home at 1440, checked 390 and fixed compressed phone matchup. Fresh Vancouver start and three Week advances. Game typecheck and standalone build passed.
- [x] Rail, tickers and Home suites passed (68 tests).
- [ ] Home still differs in ticker placement, eight division rows and GF/GA-based metrics in place of unavailable special teams rates. Recheck desktop deadline and draft access, all phases and themes. Next Lineup and profile against PDFs. Full AGENTS checks pending.

### Team-Colours Lineup pass
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 760e313. Open #1, #3–7 separate.
- [x] #/lines even strength places goalies next to forwards and pairs across the bottom at desktop width. Collapsible benches. Original group order on narrow screens and for keyboard navigation.
- [x] Compared with Team-Colours page 3 and Performance page 3. Standalone Chromium fresh Vancouver, three weeks advanced, bench toggle at 1440/390/320, no page overflow, Contract and profile navigation. Game typecheck, standalone build and 68 Lineup tests passed after correcting group order.
- [ ] More vertical space than reference for controls, tickers and third goalie. No fit score in LineGroup. Await gameplay data for chemistry. Profile pass, full checks and previous outstanding work remain.

### Team-Colours profile pass
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 7966b91. Pending #1 and #3–7 remain separate.
- [x] Active #/player header uses player's club, existing potential estimate, cap and term. Overview shows seven strongest attributes, recent box links, team and draft details. Full ratings and contract have separate tabs.
- [x] Compared with Team-Colours pp. 1–2. Standalone Chromium fresh Vancouver via Lineup after three weeks, desktop 1440 and phone 390/320 without page overflow. Switched Attributes, Contract, Game log, Career, Overview and opened a box score. Game typecheck, standalone build and 83 targeted tests passed.
- [ ] Verify Montreal, light mode, goalies, retired and free agents. Header tickers add height. Team panel uses available facts in place of unavailable line mates and coach quotes. Calendar and standings next, remaining routes and full checks pending.

### Performance calendar and standings pass
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from c2b1953. Open #1 and #3–7 remain separate.
- [x] #/schedule month navigation, selected matchup, regular season series from completed games, Lineup link and phone score spacing. #/standings opens the user's division with individual tabs, all divisions, wild card, league and extra columns.
- [x] Compared to Performance pages 4–5. Standalone Chromium fresh Vancouver after three Week advances, 1440/390/320 without page overflow. Selected future date, switched standings views, checked Pacific row count and sorted RW via More stats. Game typecheck, standalone build and 41 targeted tests passed.
- [ ] Sunday-first calendar, phone list, key dates, extra navigation and status tickers retained. No invented puck drop or venue. Trades comparison with page 2 next. Earlier route verification and full checks pending.

### Performance trade builder pass
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 17c0ea9. Open #1 panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/trades side-by-side team headings, Add actions, term, cap hit, value and retained salary. Preserved checked payroll bars and proposal controls. Corrected duplicate sorting and reversed name order in Find and Add tables.
- [x] Compared with Performance p. 2. Standalone Chromium fresh Vancouver 1440/390/320, two players and pick with 25% salary retained across profile return, light mode, block add, Find player plus pick, 29 picks alphabetic with selection retained. Typecheck and standalone passed. Initial default heap exhausted. After GM link and sort fixes all 103 trade UI, view and worker tests passed with NODE_OPTIONS=--max-old-space-size=5120.
- [ ] Builder keeps extra controls, rule notices and both cap bars. Check remaining trade tabs and alternate states, follow up on quick retention interaction during redraw, then other routes and full AGENTS checks.

### Dec 21 · Salary retention and trade rows
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on fetch. Continued #2 from 21846de. Separate open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search unchanged.
- [x] #/trades direct retention selector survives quick Add flow. Find and Add (including block) show term with expiry, PTS, selected rows and equal-width value tracks regardless of contract marker.
- [x] Compared builder with Performance p. 2, extrapolated asset lists. Fresh standalone Vancouver Chromium 1440/390/320 dark, 390 light. Immediate 25% retention and three assets survived profile return. Checked term sort, block addition, mixed Find selection and 29 picks sorted by name. Game typecheck and standalone passed.
- [x] All 103 trade UI, view and worker tests passed.
- [ ] Offers and history visual review, pending portraits, remaining route and alternate-state checks, full AGENTS suite still outstanding.

### Dec 21 · Trade history and incoming offers
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 1dd38f7. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/trades/history now pairs team logos with each return from completed trades, stacked on phones. #/trades/offers uses a responsive grid. Extrapolated both from Performance p. 2.
- [x] Game typecheck, standalone and 93 trade UI/view tests passed. Chromium fresh Vancouver at 1440/390/320 showed ten deals and empty Offers. Checked populated offer fixture markup at 1440/320.
- [ ] No active offers appeared during the browser check, so opening one timed out. Verify live offer interaction, multiple cards, light theme, remaining routes and full AGENTS suite.

### Dec 21 · Home dashboard proportions
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 1bf39e0. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] Home week uses abbreviations and away markers with full opponent labels. Team-coloured wins and bounded matchup logos. Fixed competing grid rules across 901–1100px.
- [x] Compared Performance p. 1 and Team-Colours p. 1 navigation with fresh Vancouver Chromium. Checked 1440/1100/1024/999/901/390/320 widths, three weekly advances and Sim to Oct 21. Game typecheck, standalone build and 25 Home tests passed.
- [ ] Social and sim status still add height. Phone week scrolls horizontally. Remaining route reviews, live offers and full suite pending.

### Dec 21 · Lineup stat layout
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 9251ec3. Pending #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/lines aligned skater GP/G/A/PTS and goalie GP/W/SV%/GAA with team-coloured points. Compared Team-Colours p. 3 and standalone Vancouver. Bench, contract and profile navigation checked. No totals overflow at 1440/1040/390/320. Game typecheck, standalone and 68 lineup tests passed.
- [ ] Extra controls, styles, potential and third goalie still add height. Chemistry awaits data. Remaining route reviews, live offers and full checks pending.

### Dec 21 · Profile season strip
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 38a226d. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/player season and team, SH%, TOI/GP and FO% from existing totals. Retained hits. Reordered tabs and highlighted wins and scoring to match Team-Colours p. 1.
- [x] Standalone Chromium Vancouver dark skater 1440/1081/1024/390/320 and light goalie 1440/1024/390/320. Checked tabs and recent box score links. Game typecheck, standalone and 61 player tests passed.
- [ ] Montreal, retired and free-agent states, remaining routes, live offers and full AGENTS checks pending.

### Dec 21 · Montreal and player status
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 901585a. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/player precise cap hits, asking terms for free agents, shared banner and career navigation for alumni. Added asking-term regression test.
- [x] Compared Team-Colours p. 2 with standalone Montreal Suzuki at 1440/1024/390/320. Fresh pool empty, so inspected free-agent and alumni fixture markup at 1440/320. Game typecheck and standalone passed. Initial player/market run 81/82. Restored released status in facts and reran affected file, 8/8 passed including new coverage.
- [ ] Final alumni status placement and offseason navigation need live browser verification. Remaining routes, live offers and full checks pending.

### Dec 21 · Team and opponent rosters
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 16ce6b2. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/roster and #/club/:id use full-width player tables with record, ranks and payroll above. Extrapolated from Performance p. 5. Preserved separate cap hit when commitments differ.
- [x] Standalone Chromium Vancouver and Montreal opponent at 1440/1024/390/320. Sorted both tables and opened profiles. Seven roster stats tests, game typecheck and standalone build passed.
- [ ] Phone tables scroll internally. Check light theme, playoff and offseason states, remaining routes, live offers and full suite.

### Dec 21 · Contracts and free agents
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from f24a654. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/contracts and #/free-agents share a club payroll panel with day controls and cap meter. Free agent rows use the available width when no offer is open. Extrapolated from Performance p. 2.
- [x] Standalone Chromium with isolated summer fixtures at 1440/1024/390/320. Opened desktop and inline offers, filtered by cap, visited a profile and advanced both phases to day two. Game typecheck, 48 market tests and standalone build passed.
- [ ] Light mode and in-season visual review, remaining routes and full checks pending.

### Dec 21 · Home and shared navigation colour review
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 014e2a6. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] Compared Performance and Team-Colours opening pages against Home and shared Advance. Used primary team colour with contrasting text for Advance and today. Fixed light theme gradient overriding today.
- [x] Standalone Chromium, fresh Vancouver seasons, week simulation in dark and light at 1440/901/390/320 with no page overflow. Game typecheck, 10 format tests and standalone build passed.
- [ ] Remaining routes, team contrast sweep and full checks pending.

### Dec 21 · Lineup density and season rollover
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 3dc2e7c. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] Compared both page 3 lineups and Team-Colours p. 1. #/lines groups coach reset with unit tabs and fits all three pairs at 1440×990. #/player Overview shows current bars with both numbers, growth outlines in Attributes. #/home restores visible season by record.
- [x] Chromium fresh Vancouver at 1440/390/320. Simulated three weeks, switched units, bench, contracts and profile tabs, opened a game. Home also checked at 901. Typecheck and standalone passed. Fixed duplicate potential outlines, then 73/74 boot and lines tests passed. Fixed missing season and reran the one failure successfully.
- [ ] Chemistry awaits gameplay data. Remaining routes, light review and full regression checks pending.

### Dec 21 · Skater and goalie stats
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 705c423. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/stats, #/stats/skaters and #/stats/goalies adapted from Performance p. 5. Team and date header, separate tabs, larger logos and narrower sticky player column on phones.
- [x] Standalone Chromium, three weeks simulated, both themes at 1440/390/320. Checked mobile default, key stats toggle, team filter, GP sort, goalie tab and profile link. Typecheck and standalone passed.
- [ ] Boot and stats tests 49/50 initially. Rollover test at boot.test.ts:743 selected Caleb Malhotra and expected 2025-26 history from the first zero-GP skater. Passed on isolated retry. Investigate fixture assumption before final PR review. No history fabricated or tests changed. Full checks and remaining route reviews pending.

### Dec 21 · Game report
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 04bff1a. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/game/:id adapted from Performance p. 1. Paired period totals with Three stars and scoring with team totals. Kept penalties, shootout, individual tables and summary-only reports. Team names wrap on phones.
- [x] Chromium standalone after three weeks from a fresh Vancouver season. Opened from Home, checked dark/light at 1440/1024/390/320 and followed a star to his profile. Game typecheck, standalone build, four box tests and two selected boot tests passed.
- [ ] Check shootout and archived summary layouts in browser. Remaining routes, gameplay dependencies and full checks pending.

### Dec 21 · Tactics
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on recheck. Continued #2 from 4ec4f26. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] #/tactics extrapolated from Team-Colours p. 3. Team logo, team navigation, current control and reset above the forecheck comparison. Effect arrows wrap with their stats.
- [x] Standalone Chromium, fresh Vancouver games in dark/light at 1440/1024/390/320. Checked pointer and keyboard changes, reset to coach and return to Lines. Four selected tests, game typecheck and standalone build passed.
- [ ] Remaining route reviews, gameplay dependencies and full suite pending.

### Dec 23 · Scouting, draft and Home
- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged at both checks. Confirmed the previous Tactics work on draft #2 at d7f32f8. Open #1 cap panels, #3 roadmap, #4–5 packages and portraits, #6 draft order and #7 search remain separate.
- [x] Compared Home with Performance p. 1 and team navigation with Team-Colours p. 1. Sized matchup and week logos for the artwork's side margins, tightened all eight division rows and brightened the active team colour. The social ticker and status still add height.
- [x] Extrapolated #/prospects, #/draft and #/lottery from Performance p. 5, #/prospect/:id from Team-Colours p. 1. Report first on phones, player and latest season in the banner. Compared screenshots to those reference pages. Kept the pre-existing pick order, scouting and clock logic. Empty goalie percentages use a dash.
- [x] Isolated Chromium, fresh Vancouver and simulated lottery. Checked 1440, 1024, 390 and 320, plus 1280 draft board. Tested sort, filter, resize and close, Games, star, scout and cancel, profile return, Reveal, Reveal all, sim to pick and drafting from the phone report. Tables scroll within their panels on phones. Measured team accent contrast against base, raised and hover panels and accent ink across all 32 teams in both themes, minimum 6.35 to 1 in Chromium.
- [x] Game typecheck and standalone build passed. Draft/prospect suite 148 passed. Two playoff links initially failed when Stats received no date. Guarded the optional date display and reran Home, player and Stats rank tests, 92 passed. No test changes. Reopened the standalone, advanced three weeks and followed Stats to a goalie profile in a fresh game.
- [ ] Recheck draft with #6 after it lands and older saves before sign-off. Next visual reviews include playoffs, offseason, staff and Talk. Chemistry data, verified histories, pending gameplay PRs and full repository checks still outstanding. Draft #2 stays open.

### Dec 23 · Playoffs, offseason, Staff and Talk

- Integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 unchanged on fetch and recheck. Resumed draft #2 at b7d9ebb. Open #1 cap panels, #3 roadmap, #4–5 trade packages and portraits, #6 draft order and #7 player search remain separate.
- [x] Compared #/home and desktop navigation to Performance p. 1. Adjusted the links and inbox spacing and kept the matchup logos together. The social ticker and temporary status remain above the dashboard. On #/player/:id, Awards follows Career for active and retired players.
- [x] Compared the new layouts with Performance p. 5 and Team-Colours p. 1. Neither shows these routes directly. Used the standings hierarchy for #/playoffs, #/playoffs/conference/:name, #/staff and #/talk. Applied the profile banner and tabs to #/offseason, /awards and /moves. Kept #/talk/:who replies and the list side by side on wide screens, with a single conversation on phones. The season totals sit beside Auto scouting.
- [x] Isolated Chromium standalone at 1440, 1024, 390 and 320. Checked race sorting and switching conferences, #/playoffs/:id to a game, champion and final, awards, moves and lottery. Sent a scouting trip, changed focus, cancelled, answered a scout and returned to the inbox. Checked light mode and started 2027–28 after a simulated draft and market. Fixed a clipped completed step at 320. Message previews truncate by design. Fresh Home advanced three weeks at desktop size and was also checked at 901, 390 and 320.
- [x] Workspace typecheck, game typecheck, standalone build and 142 targeted tests passed (139 existing and three new). Fixed initial matchup, awards ordering and empty Talk failures in the UI. Initialized the summary in the new test fixture. No existing tests changed.
- [ ] Review New game, Menu, Settings, Saves and Records against the PDFs, plus older saves and remaining route edge cases. Outstanding gameplay dependencies include chemistry, verified earlier histories and pending PRs. Full league and game suites still required before sign-off.

### Dec 23 · Team selection, Menu, Settings, Saves and Records

- [x] Compared #/new with Team-Colours p. 1 and #/records, /awards and /records with Performance p. 5. Used the same heading and panel layout for #/menu, #/settings and #/saves. No exact utility pages in the PDFs. The selected team colours the banner and Start button. Available autosaves come first. Current crests appear for exact name matches on the champions list. Missing finalists use a dash.
- [x] Isolated Chromium standalone at 1440, 1024, 390 and 320. Fixed a 27 px overflow on New game. Compared Vancouver, Boston and Montréal. Started Montréal and confirmed light mode, compact spacing, logos and Quick persisted through reload. Exported and pasted that test save, checked team, date and record, filtered champions and switched to career records.
- [x] Synthetic older saves only. Imported a v2 fixture, advanced a week and checked 18 routes at 1280 and 390 with no page overflow or error screen. A summer fixture without the market or trades reached the lottery. Reopened 2027–28 after rollover, checked retired and free agent profiles, a three-year LAK rookie agreement and both directions of the LAK/FLA trade against the ledger.
- [x] Generated the first Vancouver offer with seed 7. Opened the Winnipeg offer, inspected a player and returned to the same two assets. Declined it in the disposable game and opened Winnipeg from its GM thread. Inspected Offers, the builder, both cap bars and the GM conversation at all four widths.
- [x] Rechecked integrated season 96702f394e03742a76804fa4d8af4aed20ffa531 and redesign 4126387. #1, #3, #4, #5, #6 and #7 still open against season. No gameplay change integrated.
- [x] npm install, workspace typecheck and build:single passed. Hockey-GM-Playoffs.html matches the rebuilt standalone. League suite 1,087 passed before a worker exited. All 32 remaining trade-day tests passed separately. Game suite initially lost the Boot and Trades workers and failed two assertions. Changed the game log points label to PTS to match the profile strip and distinguish it from the career table. Both failed tests passed on retry. Full rerun with three workers and a 4096 MB Node heap passed 1,221 tests in 112 files. No existing assertion changed.
- [ ] Intermittent rail.test.ts failure when the first game produces unread mail. The class list excludes unread-badge and unread-dot, which ui/talk.test.ts requires. Kept the indicators and both tests. Remaining visual checks include archived box scores and shootouts, multiple simultaneous offers, offline and online portrait behavior, and more profile states. Chemistry, unverified historical data and gameplay integrations remain open. Keep #2 a draft.

### Dec 23 · Home, navigation and Lineup

- [x] Rechecked integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` and redesign `af8e54c`. No new season commits. Open season PRs remain separate. Track #1 for trade panels and cap bars, #3 for planning, #4 and #5 for trade packages and faces, #6 for draft order and #7 for search. Continue draft #2 only.
- [x] Compared rendered Home and navigation, Lineup and the player header with Performance and Team-Colours. Home places the current social post beside News. The compact header retains access to tickers elsewhere. PP and PK use complete regular-season boxes and show a dash when unavailable. Expand the rates for goal differential, goals against and opportunity counts.
- [x] In an isolated Vancouver game, advanced weeks, checked light mode, News, ticker continuity and Lineup → player → back. Checked layouts from 320 to 1440 px, including all three defence pairs at 1440 × 840. Adjusted the offline crest and back link. The Lineup check covers the layout only. No chemistry score is supplied by gameplay.
- [x] Game detail at 1440, 1024, 390 and 320 px. Opened a trimmed game and a shootout from a disposable test season, verified six attempts, opened a player and returned to Home.
- [x] Workspace typecheck, standalone build, final game typecheck, 192 tests across 17 targeted files and diff check passed. Added tests for unavailable rates, weighted PP/PK and ticker continuity. No test weakened. Standalone Hockey-GM-Home-Lineup.html and five-page PDF preview prepared privately.
- [ ] Continue profile states and online image verification, remaining unchecked routes, simultaneous trade offers and pending gameplay integrations. Run the complete AGENTS checks again before marking #2 ready.

### Dec 23 · Player profiles

- [x] Fetched and rechecked integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` and redesign `3fc1573`. No new season commits. #1 trade panels and cap bars, #3 roadmap, #4–5 packages and faces, #6 draft order and #7 search remain open. No gameplay PRs merged.
- [x] Compared #/player/:id with Team-Colours pages 1 and 2 and the Performance navigation. The Team panel links to the actual forward line, defence pair or goalies, with active unit labels from Lineup. Development holds potential, style, badges, available estimates and recent changes. Kept Trade in the action slot. No player conversation endpoint or coach quote is available. Retained Hits, the back link, extra tabs and verified draft details.
- [x] Disposable Vancouver and Montréal seasons in standalone Chromium, 320–1440 px. Checked the overview at eight widths, all core tabs at 320, 390 and 1440, career phase switches, linemate links, back to Lineup, goalies, light mode and dark mode. Fixed Suzuki's badges overflowing on phones. Verified NHL images over the test proxy and blocked requests for fallback logos.
- [x] Imported disposable summer and 2027–28 saves at 1440, 390 and 320. Checked free agency, Burns's Minnesota draft slot and completed season, and a Philadelphia signing against the ledger. Used two synthetic departure flags on test copies for Released and Unsigned.
- [x] Workspace typecheck, final game typecheck, build:single and diff check passed. Targeted game tests passed 212/213 initially. The known rollover case selected a rookie without a 2025–26 line and passed in isolation. All 97 profile-related tests rerun after badge fix passed, including two new tests. No existing assertions changed. Standalone Hockey-GM-Profiles.html and four-page preview prepared privately.
- [ ] Remaining work includes unchecked team and league routes, trade and draft integrations, full regression runs, chemistry data and verifiable prior agreements. Keep #2 in draft.

### Dec 23 · Navigation, Overview and Trades

- [x] Rechecked integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` and redesign `3c0bc7a`. No new season changes. Reviewed #1 (bd82ae1) and retained both panels, projected cap bars and current payroll markers. No PRs merged. #3 roadmap, #4–5 two-way packages, retention and portraits, #6 draft order and #7 player search are still pending.
- [x] Compared the shared header and #/trades with Performance p. 2, and #/player/:id with Team-Colours p. 1 and the supplied profile preview. The full desktop header height and space between labels now belong to the links. Added Blocks beside Hits on the same season or playoff line. On smaller screens the team and season sit above the numbers.
- [x] Standalone Chromium with disposable Vancouver games only. Verified the two numbers against the save at twelve widths from 320 to 1440 px, checked goalie rates and opened every main shortcut near its edges at 1440, 901, 390 and 320 px. The mobile bottom tabs already use the whole cell.
- [x] #/trades and #/trades/:team now have a team picker on the receiving side, compact pick labels, expandable salary controls and visible retained rates. Checked both cap bars, team needs and three assets with 25% retained after a profile visit. Checked long team names, both themes, six widths and #/trades/history.
- [x] #/trades/add, /blocks and /find use a common zero for each team's asset bars. Negative values extend left. Added to the block, sorted by term and returned from a profile to a filtered player-and-pick search with both selections intact.
- [x] #/trades/offers tested at 1440, 390 and 320 px with two simultaneous in-game deadline offers (VAN seed 70). Opened both, returned from each profile with matching assets and declined Nashville. Minnesota stayed available.
- [x] Workspace typecheck, standalone build, diff check and 136/136 targeted tests passed (profile, back links, logos, trades, rail and Talk). The initial trade run ran out of heap. Reran with more memory. Three new tests cover retention, signed bars and blocks in both phases. Existing assertions unchanged. Prepared Hockey-GM-Redesign.html and a five-page private preview.
- [ ] The route check covers the current game. Revisit Trades when #4–5 land. Remaining work includes unchecked route states, verified earlier transactions, chemistry data and full AGENTS checks before #2 is ready.

### Dec 23 · Lineup card sizes

- [x] Rechecked integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` and redesign `ac15bab`. Both unchanged. #1 and #3–7 remain open and separate.
- [x] #/lines uses equal card sizes within each bench, unit group and goalie list. The last bench row keeps its column widths. Long names can wrap. Compared the desktop lines and pairs with page 3 of Performance and Team-Colours. The expanded bench uses four columns at 1440 px and two on phones.
- [x] Standalone Chromium with two disposable Vancouver games, opening day and March 5. Checked Stats and Contract in all five views at ten widths from 320 to 1440 px. No uneven card sizes or overflow detected across 880 group checks. Tested bench selection, Escape, scratching a skater and a goalie, and opening a scratched player's profile.
- [x] Workspace typecheck, single-file build, diff check and 70/70 Lineup tests passed. CSS only. Full redesign gates remain open.

### Dec 23 · Other teams and league pages

- [x] Fetched and rechecked season `96702f394e03742a76804fa4d8af4aed20ffa531`, already integrated at redesign `85952a5`. No new gameplay changes. PR #2 remains the redesign draft. #1 (trade panels and cap bars), #3 (roadmap), #4–5 (trade packages, browsing and faces), #6 (draft order) and #7 (search) remain open and separate.
- [x] Compared Home, navigation, Lineup and profiles to Performance and Team-Colours. Adapted the page 3 lineup to #/club/:id using read-only cards for forwards, defence and goalies. Added unit tabs and a Roster shortcut. Compared Calendar and Standings with Performance pages 4–5. #/schedule, #/standings and #/stats now share the team and current date heading. The calendar keeps today's date when browsing another month.
- [x] Standalone Chromium, disposable games. Checked 180 opponent layouts in March, after round one and at the Final from 320–1440 px, including playoff stats, empty slots, links from card edges, back to the chosen unit and roster sorting. All 32 clubs checked at six widths in light mode. Verified both crest sets decode, theme changes update existing marks, and coloured player, prospect and summer banners retain their contrast.
- [x] Checked calendar month, day and team schedule, all three standings views, extra stats, skater and goalie filters, sorting and tactics. Checked contracts, free agency, prospects, lottery and draft through summer. Imported a synthetic v2 Toronto game, checked ten pages at 1440, 390 and 320 px and advanced a week.
- [x] Audited 11 distinct active, retired and free-agent profiles including goalies, undrafted players and split seasons. Matched draft facts against the save, and every regular season and playoff GP row and career total against careers.json plus simulated seasons at summer free agency. No split-team double counts. Checked career tables at 1440, 390 and 320 px.
- [x] Offline npm install, workspace typecheck, league 1,119/1,119, game 1,231/1,231 (two workers), standalone build and diff check passed. The first game run was in progress during the logo edit and failed the new refreshLogos test. On the final source 93 focused checks and the entire fresh run passed. No existing assertions changed. Private build Hockey-GM-Teams.html and screenshot Opponent-Lineup.png.
- [ ] Keep #2 in draft. Recheck gameplay integrations when they land, including public prospect estimates and two-way trade offers. No supplied chemistry score or full verified pre-save transaction data. Keep missing values out of the UI.

### Dec 23 · Home week and recent results

- [x] Fetched and rechecked both branches and season PRs before committing. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is already in redesign `336d85c`. No new gameplay changes. #1 cap panels remain accounted for. #3 roadmap, #4–5 trade packages, estimates and faces, #6 draft order and #7 Stats search remain open and separate. No merge.
- [x] Compared #/home with Performance p. 1 and the shared navigation with Team-Colours p. 1 at 1440 × 840. Aligned the eight division rows with the five scoring rows, retained all teams and the Season / Last 5 switch, made the five results equal in size and linked the complete last score to #/game/:id. The selected team comes first even after a loss. Full names remain in the link label and tooltip. No invented game times.
- [x] Regular-season phones show all seven dates with the logos over the opponent codes. The longer playoff labels can scroll without moving the Sim to button. Tested 14 widths from 320 to 1440 in standalone Chromium with disposable VAN, MTL, PIT and VGK games on opening day and in both themes after four weeks. Checked the box link, Escape and advancing to the chosen date. No page overflow. Checked the February 18 TOR dashboard, a team out of the playoffs, round one and summer at nine widths. Rechecked the final playoff label spacing and Sim to control after scrolling to the last day. The existing sim stopped at the first playoff game.
- [x] Offline install, typecheck, diff check and standalone build passed. League 1,119/1,119. Game 1,232/1,234 in the two-worker run, including three new Home checks. The known boot rollover test expected 2025–26 for Caleb Malhotra and Talk Forward expected a different prospect ID. Both passed on isolated reruns (rollover 1/1, talk-back 4/4). No assertions weakened. Private build Hockey-GM-Home-Week.html.
- [ ] Draft #2 stays open for gameplay integration, line chemistry and verified earlier transaction history.

### Dec 23 · Lineup overview and Scratches

- [x] Fetched both heads and rechecked open PRs against season before committing. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is already an ancestor of redesign `a903d91`. No new gameplay or overlapping writes. #1 panels and cap bars remain covered. #3 roadmap, #4–5 two-way trade packages, estimates and faces, #6 draft order and #7 Stats search remain open. #5 also includes older work from #2. None merged.
- [x] Compared #/lines against page 3 of both PDFs. The shared team date and crest, position headings, numbered rows and pairs, shorter names, ratings and stats follow Team-Colours. Kept GP, wins, overtime, All, coach, lock and bench controls. Details restores full names, age, hand, style and potential without dropping a picked slot. Goalie roles follow the starter choice and the supplied coach rotation. Scratches links to profiles and uses the existing Dress action. No gameplay or save changes.
- [x] Standalone Chromium with disposable games. Checked 312 regular-season layouts for VAN dark and MTL light across 13 widths from 320 through 1440 px, including expanded benches, five unit views, Stats and Contract. Checked 52 more with an imported round-one FLA test season, comparing playoff and regular GP, scoring and goalie rates in both card layouts. No measured page overflow or uneven cards within groups. Tested locks, swaps, Escape, scratching a skater and a goalie, dressing, selecting a starter, returning to rotation and opening a profile and going back. Checked the Scratches view at seven widths. Compared Home to Performance p. 1 and the player overview with Hits and Blocks to Team-Colours pp. 1–2.
- [x] Offline npm install, workspace typecheck, league 1,119/1,119 and game 1,236/1,236 with two workers, single-file build and diff check passed. Two additional regression tests, no existing assertions changed. Private Hockey-GM-Lineup-Overview.html and five-page Hockey-GM-Lineup-Overview.pdf verified.
- [ ] Leave #2 in draft. Recheck open gameplay dependencies when they land. LinesView still supplies no chemistry score. Use only verified prior transactions and recorded in-save history.

### Dec 23 · Player overview, Calendar and Standings

- [x] Fetched season `96702f394e03742a76804fa4d8af4aed20ffa531` and redesign `5ba9083` and rechecked both heads and the PRs before committing. Season is already integrated. #1 panels and cap bars remain covered. #3 roadmap, #4–5 trade packages, estimates and faces, #6 draft order and #7 Stats search remain separate. No merge or gameplay changes.
- [x] Compared #/player/:id against Team-Colours pp. 1–2. Extended each rating bar to the potential only when supplied. Kept Hits beside Blocks, Awards and Trade. Last five shares a month heading only when it applies to all dates. Checked a mixed October–November log, the box score links and Back. Tested the profile tabs on a phone. Checked 53 players across 18 widths from 320 to 1440 in offline Chromium with fresh VAN dark and MTL light games. No measured page overflow or wrapping of headline numbers.
- [x] Compared #/schedule and #/standings with Performance pp. 4–5 on February 18, 2027 at 1440 × 840. Monday-first month grid, road markers, larger crests and matchup panel. Used the actual opponents without speculative times or venues. Kept the phone list and date input. Short team names and all eight division rows now fit the reference view. Full names remain in the link labels, tooltips and expanded desktop table.
- [x] Checked 4- and 6-week calendars, box scores, Escape, month navigation and Sim to date at desktop size, plus both months at ten widths per team. Checked seven standings views at ten widths in both themes with and without More stats, sorting, Find team and team links. Tested touch navigation, advancing to a game, the box score, By day and Whole season on a 390 px TOR game and compact standings at six widths. No page overflow.
- [x] Offline install, typecheck, diff check and single-file build passed. League 1,118/1,119 under load. The month step measured 102.1 ms and passed on its own at 61.0 ms. During edits the first game run (1,238/1,239) saw the new Monday test with the prior Sunday implementation. All 40 focused checks and all 1,239 game tests in a fresh two-worker run passed on the final source. Three new tests, no assertions weakened. Private standalone Hockey-GM-December-23.html and nine-page Hockey-GM-December-23.pdf.
- [ ] Keep #2 in draft pending gameplay integration and verification. LinesView still has no supplied chemistry score. Preserve only verified pre-save history and recorded in-save events.

### Dec 23 · Trade builder and comparing offers

- [x] Resumed from `85a54fa`. Integrated season `96702f394e03742a76804fa4d8af4aed20ffa531`, zero new commits. #1 trade panels and live payroll bars remain present. #3 roadmap, #4–5 two-way packages, scouting estimates and portraits, #6 draft order and #7 Stats search remain open and separate. Reconcile the older redesign in #5 only after season changes. No gameplay, AI, simulation or save edits.
- [x] Compared #/trades with Performance p. 2 and the team colours in Team-Colours. Aligned the two panels and three asset columns. Kept individual values beside the player or pick, both salary controls, committed payroll and the change in room. Phone layout keeps salary and term together and gives the tabs, Add and Remove larger targets. Compared the phone Home and Lineup layouts with Performance p. 1 and Team-Colours p. 3.
- [x] #/trades/find previously restored the offer number while displaying the first team. Wait for the returning page to have a width before positioning and focusing the offer. Reproduced in Chromium and checked team, players and picks on return with the profile link and browser Back. Verified the second of five offers at eight sizes including landscape and 320 px. Tested the 44 px controls, closing, reopening and loading a four-asset offer.
- [x] Offline standalone, disposable VAN game. Checked 48 layouts across 12 widths from 320 to 1440 px in dark and light, including a long name, expanded and collapsed retention, and team selection. No measured horizontal overflow. Both retained rates survived a profile visit. Played an overtime game, checked the same-day trade restriction and received a counter on a revised picks-only proposal. Tested #/trades/blocks, adding and removing assets, Clear, Team needs and the GM link.
- [x] #/trades/offers and #/trades/history. Loaded an isolated TOR seed 1 season with simultaneous San Jose and Columbus offers. Checked both cards at five widths. At 320 px, declined the first deal tested and accepted the other. Verified both prospects, both firsts and the outgoing player's 50% retention in History.
- [x] Offline npm install, workspace typecheck, league 1,119/1,119 and game 1,240/1,240 with two workers. The full game run had already tested Trades before the profile-return fix. Reran the entire Trades file on the final code, 79/79 including the additional mount regression. Typecheck, single-file build and diff check passed on final code. No assertions weakened. Verified private Hockey-GM-Trade-Desk.html against the build and reviewed the nine-page Hockey-GM-Trade-Desk.pdf.
- [ ] Rechecked both heads and the open PRs before committing. Keep #2 in draft while waiting for gameplay integration, supplied line chemistry and verified earlier transactions. Check portraits online and finish archived game and shootout review.

### Dec 23 · Trading for a target, defence pairs and game controls

- [x] Resumed from `e541a15`. Integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` unchanged. #1 panels and cap bars preserved. #3 roadmap, #4–5 packages, scouting and portraits, #6 draft order and #7 Stats search remain separate. The player conversation work on `codex/living-league-talks` is also separate until it lands in season.
- [x] Compared #/home, #/lines and #/trades with Performance pp. 1–3 and Team-Colours p. 3. Ryan requested two departures. Play next game sits beside Advance (Play on phones), and the three pairs run down the page with LD beside RD. Advance offers the existing Calendar date stop until the deadline. A disposable VAN game reached Mar 5 with trading open. Checked the header and lineup at widths from 320 to 1440.
- [x] #/trades/add and #/trades/find accept taps on the card and leave links, disabled items and checkboxes independent. #/trades/blocks opens by team with larger rows, view-safe stats, team filter, reversible metric sorting and logo fallback. #/talk has two-line previews and properly sized reply bubbles. Confirmed short replies no longer wrap prematurely on a phone.
- [x] #/trades/find can browse one other roster independently of the current builder. Picks retain original team, round and year. The worker validates ownership and locks, then uses the league’s existing whatItTakes, offerForAll, counterFor and answer helpers without changing AI policy or sending a proposal. Only their exports changed in the league. Recheck against #4–5 when merged. Avoid rendering a temporary interactive tab while the router loads the real one.
- [x] Chromium, isolated leagues only. Verified sorting, tapping a block entry, switching immediately to Toronto, comparing a player, opening a profile, returning to the same selection and loading Toronto’s Colorado 2027 first on the receiving side. Checked 320, 390 and 1440 px, archived and full shootout boxes, autosave after browser restart and JSON import from a prior HTML into a clean profile. Checked logo fallback with network disabled.
- [x] Offline npm install, workspace typecheck, single-file build, league 1,119/1,119 and game 1,245/1,245 passed on the first pass. Six focused cases also passed after adding the price lookup and metric tests. The final router fix passed game typecheck, build and Chromium. A rerun hit the default Node heap limit. With 5 GB, all 84 Trades tests passed but boot exposed a Back link regression. See the follow-up below.
- [ ] Keep #2 in draft. Pending gameplay branches, line chemistry, verified prior history and online portrait delivery remain open. Save handling is unchanged. Back up with Saves before changing viewers.

### Dec 23 · Home navigation and returning from a player

- [x] Resumed from `049da86`. Fetched both heads and confirmed season `96702f394e03742a76804fa4d8af4aed20ffa531` is already an ancestor. #2 remains the redesign draft. No open gameplay PR merged.
- [x] Compared #/home with Performance p. 1 and #/player and #/trades with Team-Colours p. 1 and Performance p. 2 respectively. Restored desktop space after HGM and between the links with Play beside Advance. At 1440 px the Home and Inbox labels start around 238 and 1022 px. Checked Home and Lineup widths 320, 375, 390, 901, 960, 1040, 1100, 1199, 1280, 1350 and 1440. No horizontal page overflow. Tickers can wrap on narrow phones. Verified taps near the top left corner of Home, Calendar, Lineup and Trades at 390 and 1440. Compared February Calendar with Performance p. 4.
- [x] Fixed #/trades/add → #/player → picker → deal. The browser entry records the original deal. A picker reached through an in-game profile link no longer blindly steps back into that profile. Checked both Back paths in Chromium at 390 and 1440, including the correct team, adding the player and leaving Trades. Added two boot regressions that verify selection persistence.
- [x] Built Hockey-GM-December-23-Trade-Finder.html. Verified private build bytes, imported a disposable older VAN save, played the next game and reopened Chromium with the updated 1-0-1 record. No live saves used.
- [x] The combined rerun during edits caught the profile return case and a 2027–28 rollover failure. Fixed a type error in the new test. Game typecheck, boot alone (40/40), then all three files together on final code (84 Trades, 40 boot, 1 Advance) passed with a 5 GB Node heap. Diff check and standalone build passed. No test expectations relaxed. The full suite counts above precede these navigation edits.
- [ ] Recheck after season changes. #1 panels and cap bars, #3 roadmap, #4 packages and faces, #5 overlapping integration based on an older #2, #6 draft order, #7 search and #8 player re-signing threads remain open. Keep quick simulation, current scouting limits and the recorded history. Line chemistry and verified older transactions still need source data.

### Dec 23 · Home spacing, Lineup and profile navigation

- [x] Resumed from `d4657e9`. Fetched both branches. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new gameplay routes to port. Kept #2 as the single redesign draft. No other branch or live save changed.
- [x] Visually compared Chromium at 1440 × 840 with Performance pp. 1–5 and Team-Colours pp. 1–3. Matched the Home column spacing, score strip and evenly spaced shortcuts. Kept all eight division teams, Play next game, the social feed and calendar controls. The summer headline now shows only the champion's crest. At 320 px the standard Play, Advance, Inbox and Tickers controls fit one row.
- [x] Compared Vancouver and Montréal profiles. #/player retains its source section on both navigation bars. #/roster and #/tactics share the Lineup shortcut. Checked #/standings, #/schedule and a #/trades → #/player round trip with a player on each side and a pick. Confirmed both players and the pick remained in the deal. The extra controls, true roster size, public potential labels, Hits and Blocks take precedence over sample data in the PDFs.
- [x] #/lines gives goalies the full card width with separate Scratch and Dress targets. Coach rotates stays the default and appears below the cards. Checked one, two and three goalies, starter selection, return to rotation, scratching, dressing, Details, Contract and profile taps. Checked #/home and #/lines from 320 to 1440 px, plus light mode, score links into #/game and four weekly advances. No page-width overflow. Toronto and Montréal reached summer in disposable leagues. Confirmed regular totals for a team outside the playoffs and playoff GP, G, A, PTS, SV% and GAA for an active team at 320, 390 and 1440.
- [x] Built Hockey-GM-December-23-Lineup.html and compared its bytes with dist-single/index.html. At 390 px imported a new Vancouver save from Hockey-GM-December-23-Trade-Finder.html, played the next game and verified automatic restoration at 1–0–1 after a full Chromium restart. Used isolated browser storage and offline logo fallback. Export through Saves before changing files or viewers.
- [x] Offline npm install, workspace typecheck, build:single, git diff --check, league 1,119/1,119 and the clean game run 1,250/1,250 across all 115 files passed. Used two Vitest workers and a 5 GB Node heap. The first game run spanned edits. It caught the changed order of Coach rotates, reported two crests on the new summer test and lost a Trades worker. Restored the original control order and removed the extra crest. The focused checks and clean full run passed, including all 84 Trades tests. No assertions relaxed.
- [ ] Rechecked both heads and PRs before commit. #1 trade panels and cap bars are accounted for. #3 roadmap, #4 packages and faces, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing memory are unchanged and open. Revisit their screens when they reach season. Keep #2 in draft pending gameplay integrations, a supplied line chemistry score, verified earlier transaction data and live portrait verification.

## Dec 23 · Offline typography and team colours

- [x] Resumed from b635061. Fetched both heads at start and before commit. Integrated season remains 96702f394e03742a76804fa4d8af4aed20ffa531 with no new routes or gameplay changes.
- [x] Bundled DM Sans and Space Grotesk with the SIL Open Font License in the single file. Both loaded in Chromium with external requests blocked. Compared rendered Home, navigation, Trades, Lineup, Calendar and Standings to Performance and the Vancouver and Montréal profiles and Lineup to Team-Colours. Used the reference sizes for the desktop headings, tabs and stats. Kept Play, all eight division teams, the profile back link, Hits and Blocks, vertical defence pairings and the separate lineup controls.
- [x] Verified the reference blue and red fills and tints, light mode and increased contrast. Visiting Montréal, Toronto, Boston and Vancouver profiles kept Vancouver navigation. Checked page width at 1440, 390 and 320 px on Home, Lineup, player, standings, schedule, trades, roster, contracts, prospects, staff, talk, tactics, stats, records, draft, free agents, playoffs, saves, menu and settings. Checked intermediate widths on the six reference screens. No page overflow. Verified nav edge taps, goalie card sizing, starts and rotation, Scratch and Dress, the score link, four weekly advances and trade selection across profile visits. Toronto reached the playoffs phase and summer in an isolated league.
- [x] Hockey-GM-December-23-Offline-Fonts.html matches the standalone output. At 390 px imported a disposable save from the prior Lineup build, played another game and confirmed the same 1–0–1 record after restarting Chromium. Use Saves to transfer between files.
- [x] Offline npm install, workspace typecheck, build:single, diff checks, league 1,119/1,119 and game 1,250/1,250 passed with two Vitest workers and a 5 GB heap. The game suite overlapped the final title and colour adjustments. Reran seven focused files without cache after those edits, 156/156 passed. No tests changed.
- [ ] Keep #2 in draft. Rechecked open #1 panels and cap bars already represented, #3 roadmap, #4 packages and faces, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing memory. Revisit when gameplay reaches season. Still awaiting an actual line chemistry score, verified pre-save transaction history and a live portrait delivery check. No inferred stats or history.

## Dec 23 · Multiple positions and profile taps

- [x] Resumed the local changes on 5d3cbe2. Fetched both branches at start and before commit. Integrated season remains 96702f394e03742a76804fa4d8af4aed20ffa531. No new season routes or gameplay to integrate.
- [x] Show the two listed positions of 286 forwards across all 32 teams on Lineup details, player pages and hover cards, Team, Contracts, Free agents, Stats and Trades. Sources and matching criteria are in apps/game/src/positions.ts. Only explicit listings qualify. The coach, simulation, trade valuations and save format still use the original primary position.
- [x] Find a trade and Add use both position filters and keep one selection. Trade block includes both roles in its text and search. A tap beside a name selects the row. A tap on the text opens the profile. Kept the same distinction between moving a Lineup card and opening a profile.
- [x] Compared Home and navigation, Lineup, player and Trades renders with Performance and Team-Colours. Retained separate game controls, vertical pairs and live cap bars. In isolated Chromium at 1440, 390 and 320 px, tested a tap 4 px past a name, wrapped links, Toronto and Vancouver rows, profile return, switching filters, moving Boeser from RW to LW, simulating a week, and matching totals in both Stats filters. Checked Team, Contracts and player widths. Phone sizes used touch emulation.
- [x] Hockey-GM-December-23-Multiple-Positions.html matches build:single. At 390 px loaded a disposable 2–1–1 game from the previous offline-font build and verified profile return on both sides of Add.
- [x] Offline npm install, workspace typecheck, standalone build and diff checks passed. League 1,119/1,119. Two Lineup assertions initially caught a display mismatch. Moved the label to the Lineup view and passed 96 focused tests. Talk back failed under load and passed 4/4 in isolation. Final full game run passed 1,253/1,253 across 117 files with two workers and a 5 GB heap. No assertions weakened.
- [ ] Keep #2 in draft. Reviewed #1 panels and cap bars already represented, #3 roadmap, #4 packages and faces, #5 overlapping integration, #6 draft order, #7 player search and #8 re-signing conversations. None merged. Recheck affected routes when gameplay reaches season. Line chemistry, verified prior transactions and live portrait delivery remain open.

### December 24 — Home and navigation through the postseason

- [x] Fetched both branches and reviewed open PRs against season. Redesign started at b08e716. Integrated season remains `96702f394e03742a76804fa4d8af4aed20ffa531` (already an ancestor). No new gameplay to bring across.
- [x] Matched the Home header, navigation, week, matchup, standings and score strip against Performance. Kept the calendar and scores in place during simulation. Show five ranked clubs around the selected team and expand to all eight. Use the season in the matchup and link the final score to the box when there is no next game. Keep seven playoff dates visible down to 320 px.
- [x] Compared rendered Home, Lineup and player pages with Performance and Team-Colours. At 1440 × 840 the week starts at 166 px, matchup at 266 px and scores at 775 px (reference 165, 267 and 778). Checked Vancouver and Montréal at the deadline, in the playoffs and in summer at 1440, 1151, 1024, 901, 390 and 320 px.
- [x] In isolated Chromium at 1440 px and touch emulation at 390 and 320 px tested Home expansion, scoring filters, News, game box, Lineup, player, Calendar, club and standings navigation, light and higher contrast, simulation from Dec 8 to 10 and reload. No live saves used.
- [x] Offline npm install, typecheck, build:single, byte comparison with Hockey-GM-December-24-Home.html and diff checks passed. Fixed a nullable logo type error. One new link test failed during edits. Focused rerun 78/78 and clean full game rerun 1,257/1,257 in 117 files passed. League 1,119/1,119 in 70 files passed. No assertions weakened.
- [ ] Keep #2 in draft. Pending #1 trade panels and cap bars already represented, #3 roadmap, #4 packages and faces, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing memory. Recheck affected screens after gameplay lands. Line chemistry, verified pre-save transactions and live headshot delivery remain open.

### December 24 — Player transactions and Lineup checks

- [x] Redesign base 838a6ff. Season still integrated through `96702f394e03742a76804fa4d8af4aed20ffa531`. Affected route #/player/:id including alumni. No simulation, save, trade engine or worker changes.
- [x] Matched the Dec 5 NHL rosters by name and birth date, then used NHL IDs. Required agreement between the Dec 5 and 6 CapWages snapshots. Show 736 verified 2025–26 contract seasons with signing team and cap hit and 105 dated acquisitions with corroborating NHL team records. These are partial histories. No guessed signing dates, contract lengths or trades from team changes. Excluded stale acquisition text such as Liljegren's. Newer in-save moves appear first and exact duplicates appear once.
- [x] Compared the player header, tabs and overview with Team-Colours. In isolated Chromium at 1440 px and emulated touch at 390 and 320 px checked Rossi's MIN → VAN transaction, signing team, cap hit, team links, omitted stale trade, offline crest and light higher contrast. Loaded a previous disposable game at 390 px.
- [x] Started Montréal, simulated through deadline, season end, round one and summer at all three widths. Verified skater point totals, goalie GP, SV% and GAA, playoff vs regular splits and the unchanged historical record. Used primary navigation in summer when the champion replaces the matchup link.
- [x] Offline install, workspace typecheck, node scripts/profile-archive.mjs --check, 15 profile tests, build:single and byte comparison with Hockey-GM-December-24-Transactions.html passed. Full reruns started separately.
- [ ] Keep #2 in draft for gameplay dependencies listed above. No chemistry value is available in LineGroup. Live NHL image delivery remains unverified in this environment.

### December 24 — Standalone verification at 9f0374e

- [x] In a fresh 390 px touch game, Find a trade retained Rossi through Transactions and back. Checked the no-offer state, then cycled through offers for Ohgren and completed a trade with Carolina. On reload his profile kept VAN → CAR above MIN → VAN and his 2025–26 Minnesota contract. Verified the delivered HTML still matches build:single.
- [x] All 1,119 league and 1,261 game cases passed across runs. Neither final full run was clean. League had one worker exit and a timing failure. Trade-day passed 32/32 separately and growth passed 17/17 with a 61.1 ms step day. Game lost the Boot and Trades workers and failed Talk back. Separate runs passed Trades 85/85, Talk back 4/4 and Boot 39/40. The failed draft rollover case selected a rookie without a 2025–26 season and passed on its own. No changes to tests or thresholds.
- [x] Rechecked both branches and open PRs. Integrated season still `96702f394e03742a76804fa4d8af4aed20ffa531`. No pending gameplay PR incorporated. Keep #2 in draft.

### December 24 — Lineup with three goalies

- [x] Started at 2f3ed59 and rechecked both heads. Integrated season remains `96702f394e03742a76804fa4d8af4aed20ffa531`. Only #/lines changed. No simulation, roster rules, save or AI changes.
- [x] Visually compared Home and navigation with Performance, Lineup with Team-Colours p. 3 and Pettersson's overview with p. 1. The compact goalie column spans both groups so a third goalie no longer pushes the pairs down. Kept Ryan's three stacked LD/RD pairs, the separate locks and all roster actions. Vancouver fits through Coach rotates at 1440 × 840 and 1024 × 840.
- [x] Isolated Chromium checked all 32 starting teams at nine widths from 320 to 1440 px. No clipped names, uneven heights within a group or page overflow in 288 layouts. Detroit at 1000 and 1024 px and Edmonton at 1000 px need a short vertical scroll at 840 px high to keep long names readable.
- [x] Tested touch at 1440, 1024, 390 and 320 px with an older disposable game. Checked every unit tab, details, locks, contracts, goalie choice and rotation, equal bench cards, moving a spare to line four, opening his profile, returning and reloading. Checked light high contrast. Home navigation, simulation and reload passed at 1440 and 390 px.
- [x] Offline install, workspace typecheck, diff check, league 1,119/1,119 and build:single passed. Hockey-GM-December-24-Lineup.html matches the build byte for byte. Advanced that file on a 390 px touch viewport from Dec 8 to the Mar 5 deadline, then checked stats, contracts, details and the expanded defence bench at 14 widths.
- [x] At 5b5594a the full game suite passed 1,261/1,261 across 118 files with two workers. Both full suites passed without retries, worker exits or test changes. Rechecked season and the open PRs after testing. No changes to integrate.
- [ ] Keep #2 in draft. Open #1 panels and cap bars are represented. #3 roadmap, #4 packages and portraits, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain separate. Recheck affected routes when they land. No chemistry score in LineGroup. Live NHL portrait request returned ERR_EMPTY_RESPONSE here. Verified crest fallback.

### December 24 — Profile layout and live NHL portraits

- [x] Started from 94b2191. Season remains integrated through `96702f394e03742a76804fa4d8af4aed20ffa531`. Only #/player/:id styling changed. Home, navigation, Lineup, Settings and Trades checked in isolated Chromium. No save, simulation, roster or negotiation changes.
- [x] Compared Home with Performance p. 1 and Lineup with Team-Colours p. 3. Compared Pettersson and Suzuki against Team-Colours pp. 1–2 with both logos and photos. Kept the return link, all extra profile tabs and Hits and Blocks. The three panels now sit together at 981–1100 px. At 1024 px the Vancouver overview ended at 790 px instead of 1315 px. Phone navigation uses the available row width and a 44 px back link.
- [x] Checked 36 profiles including the longest name from each team at 15 widths from 320 to 1440 px. All 540 layouts passed overflow checks. Opened skater and goalie tabs by touch at 320 px. Confirmed light high contrast and the portrait preference.
- [x] NHL returned real 336 × 336 PNGs for Pettersson, Suzuki and Rossi through the configured proxy in an isolated browser with its test CA. No proxy settings shipped. The trade picker showed Rossi’s photo, tapping it selected him and the selection survived a profile visit. Offline and logo-only profiles showed the crest.
- [x] Offline install, workspace typecheck, diff check and build:single passed. Hockey-GM-December-24-Profiles.html matches the build byte for byte. Tested that copy with a new Vancouver season, simulation, live profiles and the phone trade picker.
- [x] At 8356519 all 1,119 league and 1,261 game tests passed with two workers, no retries or assertion changes. Rechecked both branches and open PRs after testing. No new season changes.
- [ ] Keep #2 in draft. #1 panels and cap bars are represented. #3 roadmap, #4 packages and portraits, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain open. Recheck affected routes after season receives changes. Still no line or pair chemistry score from gameplay.

### December 24 — Calendar and Standings touch layouts

- [x] Resumed at be35361. Season remains integrated through `96702f394e03742a76804fa4d8af4aed20ffa531`. Changes are confined to Calendar and Standings presentation and navigation. No save, roster, AI or simulation changes.
- [x] Compared #/schedule and #/standings at 1440 × 840 with Performance pp. 4–5 on February 18, 2027. Aligned month controls, calendar cells and matchup panel, table crests, ranks and streaks. Kept team colours, game results, road and back-to-back marks, extra views and the phone list. Opponents stand in for times and venues the game does not supply.
- [x] Crest and deadline taps reach the date, with separate box links for played games. Selected labels stay legible. Tablet confirmations clear the bottom bar. Fixed #/schedule/day overflowing by 7 px at 320 px. Day scores align on the right.
- [x] Checked isolated Chromium layouts from 320 to 1440 px at nine widths for month, day, future date, season schedule, division, all divisions, wild card and league. At 320, 390, 768, 1024 and 1440 px checked month arrows, Today, selection, Escape, box scores, PTS sorting, extra stats, Find team and team links. Checked dark and light with compact tables. Simulated Vancouver to February 18 and then February 20 by touch.
- [x] Offline install, workspace typecheck, diff check and build:single passed. Hockey-GM-December-24-Calendar.html matches the build byte for byte. Verified the saved copy with a fresh Montréal season in higher contrast, simulation, All dates, box score, keyboard selection, Lineup and both standings table modes.
- [x] Calendar build at 1055afc passed 1,119 league tests. The game suite had one timeout in the 2027–28 Draft transition. That case passed alone in 7.9 seconds before the Trades changes. Draft #2 remains open against season. #1 panels and cap bars are represented. #3 roadmap, #4 packages and portraits, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain separate. Recheck affected screens after integration. No line or pair chemistry score is available from gameplay.

### December 24 — Trade panels and asset lists

- [x] Resumed at 1055afc. Fetched both branches and checked PRs into season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains an ancestor with no new changes to integrate. This pass changes only trade presentation, UI tests and these notes.
- [x] Compared #/trades at 1440 × 840 to Performance p. 2 and checked the team accent against Team-Colours p. 3. Kept both cap bars, terms, values, team records, salary retention, GM link and roster warnings. At 768 px both panels and actions now fit together. Checked retention at 13 widths from 320 to 1440 px. Panels stack through 700 px. Philadelphia fits on one line at 320 px.
- [x] #/trades/find and #/trades/add share collapsible filters and sort controls on smaller screens. Pick and prospect headings show the actual value order when switching from a skater metric. Added a regression test for reversing that order without losing a player. At 390 px rows start 165 px higher. Fixed a 7 px horizontal scroll at 961 px. Checked list widths at 19 sizes and light high contrast at 320 px.
- [x] In isolated Chromium, tapped beside names at 390 and 1440 px, visited player and prospect profiles and kept selections. Tested a player plus a pick both ways. Returned from a profile to Carolina's second offer of five, resized and loaded the four assets. Confirmed 25% retained salary after a profile visit. Sorted, reversed and searched #/trades/blocks, added and removed a player.
- [x] Offline install, typecheck, diff check, 1,119 league tests and build:single passed. Hockey-GM-December-24-Trades.html matches the output byte for byte. At 390 px imported a disposable Montréal save from Calendar, played to 1–1–0, checked Sim to deadline, selected a pick and reopened the file in the same browser context. Home restored the record. No live saves used.
- [x] At 4feb797 the full two-worker runs passed 1,119/1,119 league and 1,262/1,262 game tests with no failures. Repeated the Trades file separately after the last selector and spacing changes, 86/86 passed. No assertions weakened. Rechecked both remote heads, open PRs and the standalone copy after the runs.
- [ ] Keep redesign #2 in draft. #1 panels and cap bars are represented. #3 roadmap, #4 trade packages and portraits, #5 overlapping integration, #6 draft order, #7 player search and #8 persistent re-signing conversations remain separate. Recheck after season receives changes. LineGroup still lacks a chemistry score. Prospect rows have no public potential or confidence fields in AssetRow, so keep using the supplied bio and profile link.

### December 24 — Talk inbox and conversations

- [x] Resumed at 257c729 and fetched both branches. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is still fully integrated. No new gameplay changes. Reviewed the open PRs into season. #2 remains the only redesign PR. #1 cap bars and panels are represented. #3 roadmap, #4 packages and portraits, #5 overlapping integration, #6 draft order, #7 Stats search and #8 persistent re-signing talks remain separate.
- [x] Compared rendered Home, Lineup and player overview with Performance p. 1 and Team-Colours pp. 3 and 1. Kept the full navigation targets, Play next game, stacked defence pairs, Hits and Blocks. Neither PDF shows Talk. Used the Messages layout from the Talk design, the header and spacing from Performance p. 2 and the Vancouver palette from Team-Colours p. 1.
- [x] #/talk keeps messages unread until opened. All, Scouts and GMs appear when both groups have conversations. #/talk/:who keeps a 290 px list above 900 px and a single conversation on smaller screens. Selecting a filter leaves the conversation open. Reply choices span the column. The newest message scrolls into view after both panes mount. Returning from a prospect restores the reading position, including the top of the page.
- [x] Tested the standalone file in isolated Chromium from 320 to 1440 px. Checked the 900/901 px breakpoint, 17 conversations, a long GM exchange, the selected row, unread counts and a reply. At 320 × 640 the bottom buttons clear the navigation. Opened two different prospects in one thread and returned to the exact scroll positions. Checked a Winnipeg offer in light mode with increased contrast and opened its deal in Trades. No changes to dialogue, trade decisions or simulation.
- [x] At 390 × 844 imported a disposable 18-week Vancouver save exported by the preceding Trades build. Answered a scout, simulated another week, closed and reopened the file in the same browser context. The 17–34–7 record, Feb 9 date and reply all survived. No live saves used.
- [x] Offline install, workspace typecheck, 1,119 league tests, standalone build and diff checks passed. Hockey-GM-December-24-Messages.html is byte-identical to the build. The full game run passed 1,263/1,263 across 118 files. The scroll and sidebar fixes landed during that run.
- [x] Separately checked the final d90f9d2 code. All 52 Talk tests passed and 39/40 boot tests passed. The 2027–28 rollover case passed unchanged in isolation. Its first zero-GP skater was Caleb Malhotra in the failed run. The careers file has no 2025–26 entry for 8486065, so his empty history is correct. This fixture issue is already noted on #2. No test was weakened.
- [x] Rechecked season, the redesign branch and the eight PRs into season after the tests. No changes to integrate. Verified the standalone copy again.
- [ ] Keep #2 in draft pending the gameplay data for line and pair chemistry and public prospect estimates and confidence. Recheck trade packages, portraits and affected routes when season changes.

### December 24 — Team navigation and compact Lineup

- [x] Fetched both branches and reviewed the eight PRs into season before and after the UI work. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is already an ancestor of redesign `267ca67`. No new gameplay to integrate. #1 panels and cap bars are represented. #3 roadmap, #4 trade packages and portraits, #5 overlapping changes, #6 draft order, #7 search and #8 re-signing conversations remain separate.
- [x] Compared Home and the shared header to Performance p. 1, Lineup to Team-Colours p. 3 and the player overview to Team-Colours p. 1. Kept Play, vertical pairs, extra stats and all six unit choices. Route titles still receive focus for announcement. Keyboard controls keep their focus ring.
- [x] Team, Lineup and Tactics now share full-width phone tabs. Lineup keeps one row of unit choices with full accessible names. At 390 px the first player starts at 345 px instead of 441. Contract hides the playoff switch and Stats restores it. No simulation, save format or AI changes.
- [x] Isolated Chromium with disposable Vancouver regular-season and Montréal playoff fixtures. Checked Lineup at 24 widths from 320 to 1440 px, including 900/901. Tapped all units at 320, 390 and 1440. Checked Details, Stats, Contract, both phases, a lock and coach reset, Team, Tactics, profiles and light mode with increased contrast.
- [x] Hockey-GM-December-24-Navigation.html matches the standalone build byte for byte. On the saved copy, tapped the edges of Calendar, Lineup, Trades, Menu and Home, checked Sim to deadline in Advance, played through to two final scores and used the keyboard to reach Tactics at 320 and 1440 px.
- [x] Workspace and final game typechecks, standalone build, diff check and all 71 Lineup tests passed. The first version of the new focus test clicked the already active view. The final version changes views on every click and checks focus and selection for all six. No existing assertion changed.
- [ ] Full league and game suites started before the layout changes. Record results when finished. Keep #2 in draft pending actual chemistry and public scouting estimates and confidence. Recheck affected screens after gameplay lands.

### December 24 — Phone profiles and trade selection

- [x] Fetched both branches and checked all eight open PRs into season at the start and again after the build. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated in redesign `01ff921`. No new gameplay. Draft #2 remains the redesign PR. #1’s panels and cap bars are represented. #3 roadmap, #4 packages and portraits, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain separate.
- [x] Compared rendered Home, Trades, Lineup, Calendar and Standings with Performance pp. 1–5 and the Vancouver and Montréal profiles and Lineup with Team-Colours pp. 1–3. Kept team colours, Play, vertical defence pairs, extra controls and actual stats. Used disposable Chromium games only. No gameplay, AI or save changes.
- [x] #/player keeps four headline figures together on small phones and skater totals in two rows. Checked six players including a goalie and a long name at 29 widths from 320 to 1440 px, then tapped the edges of every available view at 320 and 1440. No page overflow. At 390 px played Ottawa at Vancouver to a 5–2 final, opened a player through Lineup and checked updated stats and light mode with increased contrast.
- [x] #/trades gives both totals room and keeps the proposal buttons visible at 1280 × 720 and 1366 × 768 with a clause, cap and roster warnings. Checked 18 viewport sizes with a player for a player and a pick, plus retention and team needs at 390 and 1440. #/trades/blocks shows one crest when offline. Tested ten sort choices, reversal, search and team filtering at 320, 390 and 1440.
- [x] #/trades/find and Add use larger names and portraits. Reproduced a 54 px list jump that could register a second tap on the wrong player. Compensate for the measured change in the checkbox position when the selection wraps or disappears. Checked 60 taps across both teams in Add. At the top of the page the browser can limit compensation when removing the last item. Added a regression test without changing existing assertions.
- [x] Hockey-GM-December-24-Profiles-and-Trades.html matches build:single byte for byte. Checked Find at 22 widths. On the saved copy, three taps at the same blank spot next to a name selected, deselected and reselected that player at 320, 390 and 1440. Name links still open profiles. Kept a player and first-round pick across Back. Returned to Buffalo offer 2 of 5 at 390 px and Toronto’s offer for Stecher and a seventh at 1440 px. Checked the empty result too.
- [x] Offline install, workspace typecheck, build:single, diff check and all 1,119 league tests passed. The full two-worker game run reported 1,252 of 1,264 passing before an unexpected worker exit. 117 files passed. Trades was the only unfinished file. The two focused tap tests passed after the fix.
- [x] Reran the complete Trades file on the final code. All 87 passed including the new row position test. The other 117 files passed 1,178 cases, giving 1,265 distinct passes across runs. The combined run was not clean.
- [ ] Keep #2 in draft until season provides line and pair chemistry and public prospect estimates and confidence. Recheck affected routes, offers and portraits and repeat all checks at integration.

## December 24 · Home and navigation on smaller screens

- [x] Continued from 58de0b8. Fetched both branches and confirmed season 96702f394e03742a76804fa4d8af4aed20ffa531 remains integrated. Only the shared navigation and Home styles changed. Used isolated games throughout.
- [x] Compared #/home and navigation with Performance p. 1. Kept the three desktop columns, seven dates, team colours and Play. At 660–900 px the division and scoring boards sit beside the matchup and team stats. On narrower phones the matchup and Lineup shortcut fit sooner. Checked the initial Vancouver view at 320 × 640 and Washington playoff labels in landscape at 667 × 375.
- [x] Checked Vancouver, Philadelphia and Washington at 32 widths from 320 to 1440 px in Chromium. All seven dates fit. Expanded the division and rates and switched to Last 5 at seven widths. Checked links near both edges on Home, Lineup, Trades and Menu. Extended the six adjacent desktop navigation targets to smaller laptops and enlarged Tickers and the Lineup shortcut.
- [x] Rechecked the page width and shared navigation on all 26 routes at ten widths, including the off-season, plus Offers, Trade block, Find and History. Compared Calendar and Standings with Performance pp. 4–5 and the Vancouver player and Lineup views with Team-Colours pp. 1 and 3. Kept vertical pairs, controls and actual stats.
- [ ] #2 remains a draft. #1 panels and cap bars are represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations are still separate. Recheck when season changes. Do not infer line or pair chemistry or expose private prospect ratings.
- [x] Hockey-GM-December-24-Responsive-Home.html matches the standalone output byte for byte. On the saved revision at 390, 768, 901 and 1440 px, tapped navigation edges, checked Sim to deadline, selected and cleared a date, opened Lineup from the matchup and toggled Tickers. Played Ottawa at Vancouver to a 5–2 final, opened Pettersson from Last 5 and checked light mode with increased contrast. Used Chromium viewports and simulated touch.
- [x] Offline install, workspace typecheck, single-file build, diff check and all 1,119 league tests passed. The two-worker game run reported 1,257 passes, failures in lines-hold and talk-back and one unexpected worker exit. Trades was the only file without a completed result. In Chromium at 390 px, releasing a drag outside the lineup three times left the lineup unchanged and no card open. A stationary long press opened DeBrusk.
- [x] All three files passed when run one at a time. Lineup holds 10/10, Talk navigation 4/4 and Trades 87/87. All 1,265 distinct game tests passed across runs. The combined run was not clean. No test changes. Rechecked both branch heads and all open PRs targeting season before commit.

## December 24 · Lineup on phones and tablets

- [x] Resumed from 10ca207. Fetched both branches and verified season 96702f394e03742a76804fa4d8af4aed20ffa531 is still integrated. Changed styles only on #/lines and #/club/:team. No changes to saves, gameplay or tests.
- [x] Visually compared the running Home, navigation, Lineup and Vancouver player overview with Performance pp. 1 and 3 and Team-Colours pp. 1 and 3. Kept the goalie column on desktop, the three rows of defence pairs, GP, lock buttons and extra controls. At 390 × 844 the Vancouver example now fits all four forward lines before the bench. Below 360 px and in expanded Details on phones, keep the stacked cards.
- [x] In isolated Chromium with touch emulation and external requests blocked, checked stats, contracts and both Details views at 31 widths from 320 to 1440 px. Repeated compact stats in light mode with increased contrast. Checked clipping, card heights, lock clearance and player alignment. Tested long names and three-digit points using temporary display text.
- [x] In fresh Vancouver seasons, simulated three weeks, tapped the Lineup navigation edge, opened the bench, checked all six tabs, locked and unlocked a slot, swapped players manually, restored coach control, opened Pettersson and played the next game. Swapped a forward with a defenceman and verified both warnings and equal card heights at 360, 390, 768 and 1440 px.
- [x] Offline install, workspace typecheck, diff check and single-file build passed. Hockey-GM-December-24-Responsive-Lineup.html matches the tested standalone build byte for byte.
- [ ] Keep #2 in draft. #1 trade panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations are still open separately. Recheck when season changes. The lineup still has no line or pair chemistry score, and trade rows lack public scouting estimates and confidence for unscouted prospects.
- [x] Checked Montréal, Edmonton, Washington, Philadelphia, Utah and Toronto at 22 widths each. At 390 px tapped the corner of a Toronto player card, returned from the profile and checked all six team tabs. Rechecked both branch heads and all open PRs targeting season. Final logs confirm 1,119 league tests and 1,265 game tests passed. The standalone copy kept the three trade assets and the Toronto player and pick through profile visits.

## December 24 · Player profiles on phones and tablets

- [x] Resumed from 6df2d1a. Fetched both branches and confirmed season 96702f394e03742a76804fa4d8af4aed20ffa531 is still integrated. The only interface change is CSS for #/player/:id. No gameplay, saves or test changes.
- [x] Compared Home and navigation to Performance p. 1, Lineup to Team-Colours p. 3, and the Vancouver and Montréal player pages to Team-Colours pp. 1–2. Retained Back, Trade, the extra views, Hits and Blocks and real team and draft details. Kept the live result beside Back on larger screens. Phones use separate rows. The profile now fits the full stats strip and all nine tabs across at 720 px. Attributes and recent games sit side by side from 660 px.
- [x] In isolated Chromium with external requests blocked, simulated three weeks and checked Pettersson, Demko and Suzuki at 54 widths from 320 to 1600 px. Repeated Pettersson with light theme and higher contrast. Tested the available tabs, recent game, browser Back, return to Lineup and Trade with the player selected. Checked a long forward name from each of Montréal’s 31 opponents at 20 widths each. No page overflow or clipped stats observed.
- [x] Opened all 26 routes and the trade tabs at nine widths from 320 to 1440 px. Used Play next game at phone width, then simulated to the end of the season and through the playoffs to the lottery. No page overflow or browser errors.
- [x] Offline install, workspace typecheck, diff check and single-file build passed. Hockey-GM-December-24-Responsive-Profiles.html matches the tested build byte for byte. At 390 px the saved copy kept all three assets through a player profile and the Toronto player and pick through filtering, sorting and a Find profile visit.
- [x] Verified cb04ea5 against the remote and rechecked season and the open PRs. Both complete suites passed with no retries. League passed 1,119 tests in 70 files with two workers. Game passed 1,265 tests in 118 files with one worker. The game suite started before the CSS edits. Browser checks used the rebuilt HTML after the edits.
- [ ] Keep #2 in draft. No gameplay PR integrated. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain separate. Recheck after season supplies chemistry by unit and public estimates and confidence for unscouted prospects.

## December 24 · Player type and Development charts

- [x] Resumed at 7bee910 and rechecked both branches and open PRs. Season 96702f394e03742a76804fa4d8af4aed20ffa531 remains integrated. No gameplay PRs merged. The outstanding integrations above are unchanged.
- [x] #/player/:id shows the Lineup type beneath the name when supplied, including for free agents. Development shows expandable skill bars, the latest recorded gains and losses within 30 days and current versus visible potential. No invented trend history, hidden ratings or save changes.
- [x] Offline install, workspace typecheck, diff check, standalone build and 144 focused tests passed across profile, draft details, cards, player views, growth and boot. Hockey-GM-December-24-Development.html matches the build byte for byte.
- [x] Checked the type line and charts on desktop and phone in the layout pass below.

## December 24 · Lineup Details

- [x] Resumed from 200040d. Season 96702f394e03742a76804fa4d8af4aed20ffa531 remains integrated. No changes in pending PRs #1 and #3–8. Redesign #2 stays in draft.
- [x] #/lines remembers Details through Home, Advance and reopening the game. With storage blocked it lasts for the session. This preference is separate from saves.
- [x] Both new tests reproduced the reset before the fix. All 65 Lineup, boot and profile tests passed after it, along with workspace typecheck, diff check and standalone build. Hockey-GM-December-24-Lineup-Details.html matches the build byte for byte.
- [x] Checked expanded Lineup and the new profile charts in Chromium below.

## December 24 · Button positions and overall ratings

- [x] Continued from 362612b. Rechecked season 96702f394e03742a76804fa4d8af4aed20ffa531 and draft #2. No new season commits. PRs #1 and #3–8 are still separate, including the trade changes and public scouting estimates.
- [x] Shared status feedback uses the existing top gutter. Stabilized the Home division toggle and removed the Build-only offset on short screens in Trades. On Lineup, reserve room for locks, status, Details, phase switches and the tallest stats or contract line on each card. Anchor the overall next to the name on detailed cards. Restore focus without calling for a scroll.
- [x] Compared rating values in Lineup, Team, Trades, player cards and profiles in an isolated season. Checked that inactive figures have aria-hidden on each Lineup card. No changes to the simulation, saves or ratings.
- [x] Ran the expanded layout script in the next pass with a local Chromium executable.
- [x] Workspace typecheck, diff check, standalone build and all 230 focused tests in 14 files passed. Hockey-GM-December-24-Layout.html matches the build byte for byte.

## December 24 · Stable navigation and view controls

- [x] Resumed from aff7371. Fetched both branches and verified that season `96702f394e03742a76804fa4d8af4aed20ffa531` remains an ancestor. No new season changes. Only presentation, the browser check and this checklist changed.
- [x] Compared rendered Home, navigation, trade builder, Lineup, Calendar and Standings with Performance pp. 1–5. Compared Vancouver and Montréal profiles and Lineup with Team-Colours pp. 1–3. Kept Play, the vertical list of pairs, live cap bars, player type and the extra views. The profile result now shares the Back row on larger screens.
- [x] Fixed Inbox moving when the count changed and when leaving Home, Advance wrapping on small phones, Scratches extending beyond its button, Calendar tabs shifting by 32 px, the Standings stats toggle changing width and Team needs moving when opened. Older browsers without ::details-content keep the native disclosure layout.
- [x] After build:single, run `node apps/game/scripts/check-layout.mjs` with Playwright. Optionally set CHROMIUM_PATH to a local executable. The main Home selector now distinguishes the separate lower grid. With the original one-pixel tolerance, all five sizes passed from 320 to 1440 px. Checked button edges, week advances, Details, bench, unit locks, overall values, player tabs, Calendar, Standings, Stats, trade tabs and Team needs.
- [x] Checked all 26 routes for page overflow at 11 widths in isolated Chromium, including Play next game, season end, playoffs and lottery. Checked header and Calendar transitions and both Standings toggle states at 47 widths. Rechecked light mode with higher contrast, Lineup Details after reload and the Development charts. No live saves used.
- [x] Toronto and Vancouver kept all three trade assets and 25% retention after a profile visit. Checked Trade block, sorting 29 picks and keeping two Find selections. A Toronto player and pick also survived a profile visit. The search returned no offers for that package.
- [x] Hockey-GM-December-24-Checked-Layout.html matches the standalone build byte for byte. In offline Chromium touch emulation at 320, 390 and 430 px, tapped through Lineup, profile, Development, Calendar, Home, Play, Trades and reload. Team needs stayed in place at each width.
- [ ] Keep #2 in draft. #1 panel and cap bar behaviour remains represented. #3 roadmap, #4 trade packages, faces and estimates, #5 overlapping integration, #6 draft order, #7 player search and #8 re-signing conversations remain separate. Recheck after gameplay reaches season. LineGroup still has no unit chemistry score. Do not infer prospect potential or confidence from private ratings.
- [x] Offline npm install, workspace typecheck, standalone build, browser script and diff check passed. League passed 1,119 tests in 70 files. The two-worker game run lost the Trades worker after 24 of its 87 tests. The other 117 files passed 1,184 tests. Reran the entire Trades file alone with one worker and a 6,400 MB heap. All 87 passed, for 1,271 distinct game tests across both runs. No assertions changed. Repeat on final integration.

## December 24 · Home scoring and profile alignment

- [x] Resumed at 101c974. Fetched both branches and rechecked the open PRs into season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay changes. Edited Home and player profiles, plus the browser check and checklist.
- [x] Compared Home and navigation with Performance p. 1, Lineup with Team-Colours p. 3 and the Vancouver and Montréal profiles with Team-Colours pp. 1–2. Kept the extra Play and Back actions, vertical pairs, player type and additional stats. The desktop player banner fits the three reference lines when space allows. Longer bios can wrap.
- [x] Home’s Last 5 toggle previously pushed team rates, links and finals down 71 px. Both scorer lists now share one space. Desktop results use the existing matchup links. On small screens recent scores remain beside the scoring table, below its rows. In isolated Chromium touch tests, all five box scores opened and returned at each of 320, 390, 901 and 1440 px.
- [x] The OVR column moved up to 31 px across three sampled Vancouver profiles. Checked the four columns across 28 Vancouver and 25 Montréal profiles at 320, 390, 720, 981, 1151 and 1440 px. All stayed aligned without value overflow. Extended check-layout.mjs to compare Home controls, results destinations and different profiles. All five browser sizes passed including Lineup, Advance, Calendar, Standings, Stats and Trades.
- [x] Offline npm install, workspace typecheck, 147 focused tests in 13 files, standalone build and diff check passed. Hockey-GM-December-24-Stable-Home.html matches the tested build byte for byte. No live saves used. The full suites last ran on the parent and need repeating at final integration.
- [ ] Keep #2 in draft. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain separate. Recheck when season changes. Unit chemistry and public unscouted potential and confidence still need gameplay data.

## December 24 · Home date selection

- [x] Resumed from 8025c10. Fetched both branches and checked open PRs into season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay changes. Only Home, the browser check and this checklist changed.
- [x] Compared the rendered Home and navigation with Performance p. 1, and Vancouver’s profile and Lineup with Team-Colours pp. 1 and 3. Kept Play, the vertical list of pairs and the additional stats. Selecting a future day used to move the matchup down 54 px at 390 px and 46 px at 1440 px. Sim to now shares the heading with the date. Escape from the action returns focus to the selected day. Narrow away labels fit inside the week.
- [x] In offline Chromium, Philadelphia’s week stayed in place from opening day to the deadline and through date selection at 18 widths from 320 to 1440 px. Checked touch selection and cancellation at 16 widths. In light mode with higher contrast and compact tables, tapped through five date advances at 320, 390, 667, 901 and 1440 px. No live saves used.
- [x] Extended check-layout.mjs to cover all six dates, opponent fit, keyboard cancellation, repeat selection and simming to the requested day. Passed all five sizes including navigation, Lineup, profiles, Calendar, Standings, Stats and Trades. Offline install, workspace typecheck, 170 focused tests in 15 files, standalone build and diff check passed. Hockey-GM-December-24-Sim-to-Date.html matches the tested build byte for byte.
- [ ] Keep #2 in draft and repeat full suites on final integration. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing conversations remain separate. Recheck when season changes. Line and pair chemistry and public estimates and confidence for unscouted prospects still need gameplay data.

## December 24 · Home and navigation when hiding tickers

- [x] Resumed from 6db311c. Fetched both branches and reviewed open PRs into season at the start and again before committing. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No gameplay changes. Affected Home and the shared header on all routes.
- [x] Compared Home and navigation with Performance p. 1 and Lineup and the player profile with Team-Colours pp. 3 and 1. Hiding a post previously added 52 px above Home at 390 px and shifted Calendar 146 px at 1440 px. Social + now takes the post's place on Home. Other pages keep both restore buttons in Tickers. Escape returns focus to Tickers.
- [x] Advanced three weeks in a disposable Vancouver game. Checked all eight posts, minimize, route changes, restore and player profile at 320, 390, 768, 901, 1024, 1151 and 1440 px in offline Chromium. Also tested touch with light theme, higher contrast and compact tables at five widths. Both hidden choices survived a reload and restored at 320 px. No live saves used.
- [x] Offline install, workspace typecheck, 203 focused tests in 16 files, standalone build and diff check passed. Extended check-layout.mjs with post changes, keyboard focus and restoring both tickers. All five sizes passed through Home, Calendar, Lineup, profiles, Standings, Stats and Trades. Hockey-GM-December-24-Tickers.html matches the tested build byte for byte.
- [ ] Keep #2 in draft. #1 panels and cap bars remain represented. Track #3 roadmap, #4 packages, faces and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing separately. Recheck after season changes and repeat full suites at final integration. Line and pair chemistry and public estimates and confidence for unscouted prospects still need gameplay data.

## December 24 · Profile alignment and goalie selection

- [x] Resumed draft #2 from 3182947. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is integrated. Affected routes are Lineup and player profiles. No changes to simulation, AI, gameplay rules or save data.
- [x] Compared Home and navigation with Performance p. 1 and Lineup and profiles with Team-Colours pp. 3 and 1. At 390 px a long name previously pushed the ratings down 28 px. At 720 px the Awards tab could push Trade onto another row. Names can now use two lines beside the crest on phones. The type label gives way to the full type on narrow tablets. A goalie without a skater type keeps the same space around his details.
- [x] Simmed three weeks in an offline Vancouver game. Checked 18 skaters and three goalies at 22 widths from 320 to 1440 px. Banner height, ratings position, tab bar height and Trade position matched within each width. Tested profile tabs with light theme, higher contrast, compact tables and touch at 320, 390, 720 and 1440 px. Opened Trades from a profile.
- [x] Reproduced a goalie name click sending a starter change before opening his profile. Added a failing regression test and fixed the click handler. Tested both goalie names, Back, selecting each starter from the card and restoring coach rotation by touch at all four sizes. Only disposable test games used.
- [x] Offline install, workspace typecheck, standalone build and diff check passed. Expanded check-layout.mjs to compare forwards, defence and goalies, verify starter selection, and check tab rows and clipping. Passed Home, Calendar, Lineup, profiles, Standings, Stats and Trades at 320, 390, 720, 768, 1024 and 1440 px. Hockey-GM-December-24-Profile-Layout.html matches the tested build byte for byte.
- [x] Rechecked both remote branches and all open PRs into season before committing. The preceding run passed all 1,119 league tests and the focused goalie and touch checks. Resumed with an identical rebuild and clean typecheck. The interrupted full game run needs a fresh result.
- [ ] Keep #2 in draft. Track #1 panels and cap bars (already represented), #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing separately. Recheck on changes to season. Line and pair chemistry and public unscouted estimates and confidence still require gameplay data.

## December 24 · Steady goalie cards

- [x] Compared the rebuilt Home and navigation with Performance p. 1 and Lineup and profiles with Team-Colours pp. 3 and 1 at desktop and phone widths. Preserved Play, the requested defence layout, Details and separate Scratch controls.
- [x] Fixed a 12 px shift at 320 px when picking a starter removed the coach's Backup label. The space remains empty when the coach no longer assigns that role. At 720 px Advance briefly removed the status row, shifting the bottom cards by 23 px. Preserving that row kept the scroll position through four weekly advances.
- [x] Checked all three Vancouver goalies, both Toronto goalies and coach rotation in compact and Details views at 13 widths from 320 to 1440 px. Verified Scratch and Dress on Vancouver’s third goalie. Repeated the Toronto check on Hockey-GM-December-24-Goalie-Cards.html, identical to the tested standalone build. Only disposable offline games used.
- [x] Full game suite passed across runs. After a worker exited during Trades, the other 117 files passed 1,185 tests. Three batches passed 29, 32 and 26 Trades tests. Matched test names to confirm all 87 ran exactly once in the batches, for 1,272 game tests total. The game suite started before the final CSS changes. No assertions weakened.
- [x] Offline install, typecheck, single-file build and diff check passed. The expanded browser check passed at 320, 390, 720, 768, 1024 and 1440 px on the rebuilt HTML, covering Home, Calendar, Lineup, profiles, Trades, Standings and Stats. On the saved build, also chose System with light mode, higher contrast, compact table spacing and team logos. Reloaded and repeated the 13-width check with Montréal.
- [x] In Find a trade at 390 and 1440 px, checked locked assets and selected two available Toronto players and a pick by the edge of each row. Anthony Stolarz showed 82 OVR in the list and on his profile. Back kept Toronto and all three selections.
- [x] All 1,119 league tests passed in 70 files, including advancing from a midseason save. Fetched both branches and reviewed the eight open PRs into season again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is still integrated. No new gameplay changes to apply.
- [ ] Keep #2 in draft and recheck after gameplay lands. #1 panels and cap bars are represented. #3 roadmap, #4 trade packages, faces and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate. Wait for public unscouted estimates and confidence and line or pair chemistry scores. Repeat full verification on final integration.

## December 24 · Home results and division standings

- [x] Home only. Compared Vancouver with Performance page 1 and reviewed navigation, Lineup and the player profile against Team-Colours pages 3 and 1. The default division keeps the five nearby teams. All 8 now shows two columns in rank order, with each team's points, GP and W-L-OT. At narrow widths team codes replace clipped cities. Escape restores the five and returns focus to the button.
- [x] Reproduced a 132 px shift at 320 px on All 8. Added checks for the surrounding controls, eight reachable team links, scoring switches and keyboard return. Reserved the form and last result space from opening day without creating links to unplayed games. Fixed a second 41 px shift after a Vancouver overtime loss. Measured opening day through two weekly advances at nine widths.
- [x] Used disposable offline Chromium games. Checked division switching and clipping at 99 widths from 320 to 1920 px with Vancouver and Philadelphia. In System light with higher contrast and compact tables, used Advance to the deadline and three more weeks. Verified a shootout result, two 100-point teams and the eighth team's link. Reopened Hockey-GM-December-24-Home-Standings.html and advanced three weeks. Saved copy matches the single-file build.
- [x] Offline install, typecheck, 82 tests across boot, Home and logo pages, build:single and diff check passed. The extended layout check passed at 320, 390, 720, 768, 1024 and 1440 px. Full league and game suites were last run in the preceding pass.
- [x] Fetched both branches and reviewed PRs into season again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 only. #1 panels and cap bars remain represented. #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [ ] Recheck Shop and Acquire when gameplay lands. Public unscouted estimates, confidence and line or pair chemistry are still pending. Repeat full verification on the final integration.

## December 24 · Home team stats

- [x] Compared Home and navigation against Performance page 1 and Team-Colours pages 1 and 3. Reproduced the team stats expansion pushing League leaders and News down 180 px at 320 px and 88 px at 1440 px. The existing four cards now show the extra numbers in place. The whole panel still toggles by touch and keyboard. Only Home changed. Gameplay and saves are unchanged.
- [x] Checked for movement, clipping and overlap at 63 widths from 320 to 1920 px in each of two isolated Chromium games. Used Vancouver after three weeks in dark mode and Philadelphia a week past the deadline in System light with higher contrast and compact tables. Corrected a narrow tablet overlap and both runs passed.
- [x] Offline install, typecheck, 92 focused tests in seven files, build:single and diff check passed. The extended layout check passed at 320, 390, 720, 768, 1024 and 1440 px. Reopened Hockey-GM-December-24-Home-Stats.html and played five games across phone, tablet and desktop widths. Returned Home from each box score, checked the expanded stats and reopened the same result via Last game. Checked Lineup and player profiles. Full game and league suites were not rerun for this slice.
- [x] Fetched both branches and reviewed PRs into season again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 only. #1 panels and cap bars remain represented. #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [ ] Recheck Shop and Acquire when gameplay lands. Public unscouted estimates, confidence and line or pair chemistry are still pending. Repeat full verification on the final integration.

## December 24 · Home after Play next game

- [x] Compared the rendered Home and navigation with Performance page 1, then Lineup and a player with Team-Colours pages 3 and 1. Changed Home only. The result letter had inherited the opponent logo row's height. A shootout pushed the matchup and Lineup link down 78 px at 320 px and 35 px at 1440 px. Kept all seven dates, opponent logos, scores and overtime markers. Allowed 6 px more space on portrait phones and 4 px in short landscape before play. Kept the Last game date inside its row. With no next fixture, Final now uses the same result row above Lineup and shows the round or season.
- [x] Reproduced the initial failure at 320 px in the layout script. Isolated the new Play checks in fresh offline contexts so the prior game's status cannot satisfy the Advance check. Checked the new flow at nine sizes including 430 × 932, 844 × 390 and 1350 × 840.
- [x] Checked Hockey-GM-December-24-Home-Results.html at 91 viewport sizes per team in disposable Chromium games. Compared opening day, game one and game five for Vancouver in dark mode and Philadelphia in higher contrast System light with compact tables. Checked Colorado before and after a 4–3 playoff OT win against Winnipeg. No strip height changes, clipped results or Lineup link movement over 1 px. Verified Final and five Last game links against their box scores and navigated to Lineup and a profile. The saved file matches the standalone build.
- [x] Offline install, typecheck, 92 focused tests in seven files, all six broader layout checks from 320 to 1440 px, build:single and diff check passed. Full game and league suites remain for the final integrated build.
- [x] Rechecked both branches and PRs into season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Continued draft #2. #1 panels and cap bars remain represented. #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [ ] Recheck Shop and Acquire when gameplay lands. Public estimates and confidence for unscouted prospects and line or pair chemistry remain pending.

## December 24 · Lineup totals and player roles

- [x] Compared Home and navigation with Performance page 1 and Lineup and player profiles with Team-Colours pages 3 and 1. Changed `#/lines` and `#/player/:id`. Compact cards retain GP beside G, A and PTS. Used fixed-width digits with more room for assists and points. Kept the separate lock control, ratings, coach settings and pair order. Profile banners now show the Lineup role directly, without the Type prefix. Goalies with no skater role still omit it.
- [x] Reproduced a split assist total and increased row height on the prior build at ten widths between 360 and 460 px. Checked 42 widths from 320 to 1920 px with Details off and on. The revised layout passed. Added a browser regression check that temporarily substitutes 82 GP, 58 goals, 108 assists and 166 points in the rendered text only and restores it. No changes to player data.
- [x] Reopened Hockey-GM-December-24-Lineup-Stats.html in a fresh offline Chromium game, advanced three weeks, visited Home and Lineup, and checked forward and defence banners at nine phone, tablet and desktop sizes from 320 to 1440 px. No clipped roles or page overflow. The saved copy matches build:single.
- [x] Offline install, workspace typecheck, build:single, diff check and 1,119 league tests passed. Chromium crashed in the first layout run. The fresh run of the final build passed nine Home checks and all six full layouts (320, 390, 720, 768, 1024 and 1440 px).
- [x] All 1,273 game tests passed across runs. The first run had loaded the earlier Type prefix before the banner edit and lost three workers. The fresh three-worker run passed 1,186 tests in 117 files, with a heap failure partway through Trades. A standalone Trades run also lost its worker. Ran the complete Trades file in five non-overlapping groups (22 + 20 + 23 + 9 + 13 = 87 passes). No thresholds relaxed. The profile test now requires an exact match with the Lineup role.
- [x] Rechecked both remotes and PRs into season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated, with no new gameplay routes. Continued draft #2. #1 panels and cap bars are represented. #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [ ] After gameplay integration, recheck Shop and Acquire, unscouted estimates and confidence, and line or pair chemistry. Repeat final checks.

## December 24 · Advance and shared navigation

- [x] Compared Home and navigation to Performance p. 1, Lineup and the player overview to Team-Colours pp. 3 and 1. Changed the shared bar across in-game routes. Kept Play beside Advance. Reserved its space once there is no game to play, so Inbox, Tickers and Advance stay put. The previous build shifted Inbox up to 132 px.
- [x] Reproduced Advance overlapping the phone tabs at 568 × 320. Made the options at least 44 px tall, paired short actions on short screens and left room for the bottom tabs. A new check caught another 2 px overlap on wide desktops. The menu now starts at the bottom edge of the header at all three header heights. Browser checks cover edge clicks, Escape, focus return, two games and the transition through the playoffs to the lottery.
- [x] Reopened Hockey-GM-December-24-Advance.html offline in fresh Chromium games. Checked Home, Lineup and player navigation. Simulated to March 5, the playoffs and the draft lottery. Compared header positions and sizes with opening day at 26 widths from 320 to 1440 px. No movement. Checked navigation and menu targets with compact spacing in light and higher-contrast dark at 30 widths from 320 to 1920 px. No gameplay or save changes.
- [x] Tapped 6 px inside the edges of Calendar, Home, Advance and Day at 320, 390, 568, 901, 1151 and 1440 px. Each advanced one day after returning Home. The first temporary probe waited for a slash before the hash in the file URL. Corrected the probe and repeated all six.
- [x] Rechecked both remotes and PRs targeting season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Kept draft #2 separate from #1 (panels and cap bars represented), #3 roadmap, #4 packages, portraits and estimates, #5 combined branch, #6 draft order, #7 search and #8 re-signing.
- [x] Offline install, workspace typecheck, 83 tests across boot, rail and tickers, build:single and diff check passed. Final offline Chromium build passed all ten Home sizes and all six broader layout checks. The saved HTML matches the build byte for byte.
- [ ] Repeat full league and game suites at final integration. Recheck Shop and Acquire after gameplay lands. Public unscouted estimates and confidence and line or pair chemistry still need gameplay data.

## December 25 · Home scores

- [x] Compared Home and navigation with Performance p. 1 and Lineup and the player overview with Team-Colours pp. 3 and 1. Updated the final scores strip on `#/home`. Kept the actual date, team crests, overtime and shootout marks, team underline and all box links. At 1440 px five matchups fit in a single row on a full night. At 320 px two matchups fit with the teams stacked. Only the matchups scroll. The date and All scores remain visible.
- [x] Checked the standalone Hockey-GM-December-25-Scores.html in isolated offline Chromium games. On an eight-game night, swiped the strip, opened the last `#/game/:id`, returned and opened `#/schedule/:date` for October 1 at widths 320, 390, 568, 720, 901, 1151 and 1440 px. Tested two-digit scores with SO in the rendered text only at 34 widths in compact light and higher-contrast dark. Added regression checks for keyboard focus, tap targets, home and away winners, incomplete games and links.
- [x] Rechecked both branch heads and PRs targeting season. Integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` is unchanged. No new gameplay routes. Continued draft #2. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [x] Offline install, workspace typecheck, 76 tests in six Home, logo and ticker files, build:single, diff check, all ten Home browser sizes and six broader layout checks passed. Saved HTML matches the build byte for byte.
- [ ] Recheck Shop and Acquire when gameplay lands. Line and pair chemistry and public unscouted estimates and confidence still need gameplay data. Repeat full league and game suites for final integration.

## December 25 · Lineup controls and special teams

- [x] Compared Home and navigation with Performance p. 1, Lineup and profiles with Team-Colours pp. 3 and 1. Applied the Lineup card layout to Power play, Penalty kill and Overtime. A complete unit fits across a panel from 1020 px of usable width. Narrow panels and phones stack the cards. Coach decides and Bench have 44 px click targets. On wide screens status messages share the tabs row with Reset.
- [x] Fixed returning from a player to the wrong unit. The existing router remembers the tab at `#/lines/{powerPlay,penaltyKill,overtime,scratches,all}` without adding a history entry for each tap. A fresh `#/lines` opens Even strength. No save, gameplay or simulation changes.
- [x] Tested Hockey-GM-December-25-Lineup.html in isolated offline Chromium games. Verified six profile round trips, browser Back, and a week of Advance from each of six tabs at 390 and 1440 px. Checked special teams Stats and Contract alignment at 11 widths from 320 to 1440 px, locks and handoffs at 390, 1200 and 1440, and keyboard and touch control of forwards in light and higher-contrast dark at 20 widths from 320 to 1680 px.
- [x] Rechecked the branches and PRs into season. Integrated season `96702f394e03742a76804fa4d8af4aed20ffa531` is unchanged. Draft #2 continues. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [x] Offline install, workspace typecheck, 130 tests in nine files, build:single, diff check, ten Home sizes and six broader browser checks passed. The saved HTML matches the build byte for byte.
- [ ] Recheck Shop and Acquire after gameplay lands. Line and pair chemistry and public unscouted estimates and confidence still require gameplay data. Repeat the full league and game suites for final integration.

## December 25 · Player profiles and game log

- [x] Compared Home and navigation with Performance p. 1, Lineup with Team-Colours p. 3 and Vancouver and Montréal profiles with pp. 1–2. Extended the Overview panel style to Game log, Career and Contract. The log keeps G, A and PTS together on phones, holds the date while scrolling sideways and reserves space for sort arrows.
- [x] The selected view at `#/player/:id/:view` survives Advance. Changing tabs replaces the current address. Fresh player links open Overview and unavailable tabs fall back to the first available view. Browser Back from `#/game/:id` restores the Game log and its return link to the original Lineup unit. No save or gameplay changes.
- [x] Played Hockey-GM-December-25-Profiles.html in disposable offline Chromium games. Checked a week of Advance from each of Attributes, Development, Career, Contract and Game log at 390 and 1440 px. Returned from box scores to the log and then to Power play. Checked date pinning, sorting and overflow for skaters and goalies at 14 widths from 320 to 1440 in light and higher-contrast dark. Added layout checks and a retired profile fallback test.
- [x] Rechecked season `96702f394e03742a76804fa4d8af4aed20ffa531` and the open PRs. No new season changes. Draft #2 continues. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [x] Offline install, workspace typecheck, game typecheck, build:single, diff check, ten Home sizes and six broader layouts passed. Start 2027-28 initially failed the historical season assertion, then passed alone and with all 130 focused tests in eight files. No assertions relaxed. Saved HTML matches the build byte for byte.
- [ ] Recheck Shop and Acquire after gameplay lands. Line and pair chemistry and public estimates and confidence for unscouted prospects still need gameplay data. Repeat full league and game suites for final integration.

## December 25 · Standings on desktop and phones

- [x] Rechecked Home, navigation, Lineup and profiles against Performance and Team-Colours, then Calendar and Standings against Performance pp. 4–5. Matched the team heading to the city column, gave sorting arrows their own space, and fit the division links and More stats into two rows on phones. Sorting by points moved columns by up to 13 px before this pass and 0 px after it at 320, 390, 720, 1024 and 1440 px.
- [x] At `#/standings`, the current address keeps expanded stats and each table's sort across Advance and Back from `#/club/:id`. Opening Standings fresh starts in the usual order. No gameplay or save changes.
- [x] Verified Hockey-GM-December-25-Standings.html in isolated offline Chromium games. Tested Advance, team visits, Back and independent wild-card sorts at 320, 390 and 1440 px. Checked light mode and tapped 161 sortable headings across seven widths. Advanced Montréal to the deadline. The 320 px conference panels initially clipped PTS. After widening the tables, five views passed at 15 widths from 320 to 1440 px in standard and higher contrast. The saved HTML matches build:single byte for byte.
- [x] Offline install, workspace typecheck, standalone build, ten Home and six full browser layouts passed. Corrected the new test's table type and its stale link snapshot. All 1,119 league tests and 1,278 game tests passed. Checked all 119 game test files across runs (101 focused, 1,090 remaining, 87 Trades in five separate groups to limit memory). No existing assertions changed.
- [x] Fetched and checked both branches and open PRs again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new changes. Draft #2 continues. #1 panels and cap bars remain represented. #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing remain separate.
- [ ] Recheck Shop and Acquire after gameplay lands. Line and pair chemistry and public estimates and confidence for unscouted prospects still need gameplay data. Repeat checks on the final integrated build before review.

## December 25 · Calendar date selection

- [x] Compared Home and navigation, Lineup and player profiles against Performance and Team-Colours, then the February grid and matchup against Performance p. 4. At `#/schedule` and `#/schedule/YYYY-MM`, aligned the month tabs and matchup panel, separated today from the selected day and kept Lineup and key dates in place. Show the actual teams and season series when available. The schedule has no venue or puck-drop times.
- [x] A second tap or Escape clears the selection. A typed date survives row changes. On phones the Sim button fits beside the selected game. Only confirmation starts simulation. Added checks for stable controls, focus and the date field. The new focus check initially failed when redrawing the grid. Keeping the original date buttons fixed it. No simulation, save or AI changes.
- [x] Verified Hockey-GM-December-25-Calendar.html byte for byte against build:single. Played offline in disposable Chromium games. Checked February and March across 17 widths from 320 to 1440 px, including light and higher contrast. Confirmed no selection shifts, keyboard focus after resizing, phone simulation to March 9 across the deadline, November 1 without a game and the Lineup link.
- [x] Offline install, workspace typecheck, build:single, diff check, ten Home sizes, six full layouts and 1,119 league tests passed. Checked all 119 game files. The combined run passed 1,189 of 1,192 outside Trades. Season rollover, lifting a Lineup drag and Talk history failed once. All three files passed separately (40, 10 and 4 tests). At 390 px three drags outside Lineup left the players unchanged and no card open. A stationary hold opened DeBrusk. All 87 Trades tests passed in five groups. No tests weakened.
- [x] Fetched both branches again and reviewed open PRs targeting season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is still integrated. No new gameplay changes. Draft #2 continues with #1 panels and cap bars represented. Kept #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing separate.
- [ ] Recheck Shop and Acquire after gameplay lands. Line and pair chemistry and public prospect estimates and confidence still need gameplay data. Repeat checks on the final integrated build.

## December 25 · Trade Block and Find a trade

- [x] Compared Home, navigation, Lineup and player profiles with Performance and Team-Colours. Neither PDF shows Trade Block, so used the standings columns on Performance p. 5 as the reference. On `#/trades/blocks`, made wide column headers sortable and sticky for other teams and grouped labelled stats on phones. Both lists share the same value scale across searches and filters. Profile visits restore the team, search, sort, direction and both scroll positions until the game changes.
- [x] Kept the search, rows and actions steady when adding or removing assets on `#/trades/find` and `#/trades/add/{mine,theirs,block}`. Added browser checks for alignment and selection changes, plus tests for sorting, the common scale and profile returns. No changes to trade values, scouting, AI, simulation or saves.
- [x] Verified Hockey-GM-December-25-Trade-Block.html against build:single. In disposable offline Chromium games checked block rows at 26 widths from 320 to 1440 px and selections at 22 widths. Fixed clipping at 1120 px and page movement on return. Checked light and higher contrast, mixed player and pick selection, and returning from Jack McBain at 320, 390 and 1440 px. Found four offers and returned from Filip Hronek to Carolina's second offer at all three widths. Loaded all three assets at 320 and 1440 px without submitting.
- [x] Offline install, workspace typecheck, build:single, diff check, ten Home checks, six full layouts and 1,119 league tests passed. Ran all 119 game files. All 88 Trades tests passed in five groups. Of the other 1,192 tests, 1,191 passed together. Back navigation missed the final Home after rollover once. All five tests in back-trail-games.test.ts passed in isolation. No tests weakened.
- [x] Fetched both branches again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is integrated with no new changes. Reviewed open season PRs. Draft #2 continues with #1 panels and cap bars represented. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 player search and #8 re-signing separate.
- [ ] Await gameplay data for line and pair chemistry and public prospect estimates and confidence. Recheck Shop and Acquire and the full integrated build when changes land on season.

## December 25 · Advance focus and Build trade

- [x] Compared the rendered Home, navigation, Lineup, player profile and trade builder with Performance pp. 1–3 and Team-Colours pp. 1 and 3. Kept team colours, existing gameplay controls, records, clauses and cap bars alongside the reference layout.
- [x] Shared navigation on Home, playoffs, lottery and Trades. At 568 × 320, Advance intermittently lost focus at season end. Reproduced by holding the Trades page response. A page finishing its load now leaves an open or focused Advance menu alone. Verified normal page heading focus and Escape. Three additional landscape runs passed through the lottery.
- [x] On `#/trades` and `#/trades/<team>`, reserved space for both crests, team names, standings, arrows and Add. The phone action grid keeps three buttons together and four in two rows. Kept team totals aligned on narrow screens. Small cap balances show dollars on both the builder and Add screens so a shortfall cannot round to −$0.0M. No valuation, simulation, AI or save changes.
- [x] Tested ten partners across 44 widths from 320 to 1920 px. Cycled all 31 partners at 320, 390, 768 and 1440 px with touch or keyboard, including light and high contrast. Verified both arrows have 44 px targets. In disposable offline games at 320, 390 and 1440 px, checked a player for a player and a pick, Toronto's $21,898 shortfall and Vancouver retaining 25% on Hronek after switching to Utah. Checked all four actions without submitting a trade.
- [x] Offline install, typecheck, build:single, diff check, ten Home sizes, six full layouts and 1,119 league tests passed. Verified Hockey-GM-December-25-Trade-Builder.html byte for byte. Covered all 119 game test files. All 89 Trades tests passed in five groups. The other files passed 1,191 of 1,192 together. Talk Forward reached the wrong prospect once, then all four talk-back tests passed in isolation. After the Advance fix all 41 boot tests passed, including the new regression. No assertions weakened.
- [x] Fetched both branches again and reviewed PRs targeting season. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No gameplay changes have landed. Draft #2 retains the panels and cap bars from the #1 design. Left #3 roadmap, #4 trade packages, faces and estimates, #5 overlapping integration, #6 draft order, #7 player search and #8 re-signing separate.
- [ ] Await line and pair chemistry and public prospect estimates and confidence from gameplay. Recheck Shop and Acquire, profile returns and the full integrated build when changes reach season.

## December 25 · Home from opening day through the first results

- [x] Compared Home and navigation with Performance p. 1, then Vancouver and Montréal profiles and Lineup with Team-Colours pp. 1–3. Changed only Home (`#/home`). Kept the extra Play, stats and social controls, team colours, actual scores and both team marks.
- [x] At 390 px the first week pushed team rates, League leaders and News down 294 px. On desktop the first post shifted links up to 11 px. Reserved the five scoring rows and aligned the five recent results with the matchup. Empty positions have no stats or links. Enlarged result targets and kept long overtime scores within their own column.
- [x] Chromium offline with fresh VAN dark, MTL and PHI light compact games with higher contrast for the latter two. Measured the controls after each of three weeks across 16 widths from 320 to 1920 px including Last 5. No movement over 1 px. Opened a box score from the corner of a result at 390 px and returned to Home for each team. Also checked long score labels separately using temporary display text. Reopened Hockey-GM-December-25-Home.html offline, advanced three weeks, visited Lineup and a profile and compared the file byte for byte with build:single.
- [x] Offline install, typecheck, build:single, diff check, ten Home sizes and six full layouts passed. League passed 1,118/1,119 together. Growth took 100.1 ms under load, then 59.6 ms alone with all 17 tests passing. Covered all 119 game files. All 89 Trades tests passed in groups. The other 118 files started before the Home edits and passed 1,192/1,194 together. The two new Home assertions failed in that run. All 15 Home links tests passed on a fresh run, then all 139 tests across nine affected files passed together. No assertions weakened.
- [x] Fetched both branches again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay to bring in. Draft #2 retains the two panels and cap bars from the #1 design. Left #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 player search and #8 re-signing separate.
- [ ] Await line and pair chemistry and public prospect estimates and confidence from gameplay. Check Shop and Acquire, profile returns and the complete build again once gameplay lands on season.

## December 25 · Even strength cards and benches

- [x] Compared Home and navigation with Performance p. 1, Lineup with both p. 3 designs and the Vancouver and Montréal profiles with Team-Colours pp. 1–2. Only the Lineup layout changed (#/lines). Kept the three stacked LD/RD pairs, GP, locks, coaching and goalie actions. No changes to gameplay, AI or saves.
- [x] Matched the compact forward and defence card heights to the available space. At 1440 × 840 Vancouver now fits through Coach rotates. At 768 px both groups use 74 px cards. Longer names can expand a group. On desktops Bench sits beside Coach decides and opens immediately below it. The goalie controls stay put. Phones retain the bench below each group.
- [x] Tested all 32 starting teams at nine viewport sizes from 320 to 1440 px. No clipped names, uneven cards within a group or horizontal page overflow. Detroit, Washington, Edmonton and Seattle need some vertical scrolling at certain desktop sizes. Checked both Montréal benches by keyboard and touch, including picking and clearing a reserve, at five sizes with light theme, higher contrast and compact spacing.
- [x] Offline install, typecheck, build:single, diff check, ten Home sizes, six full browser layouts and 1,119 league tests passed. Covered all 119 game files. All 89 Trades tests passed in six groups. The other 118 files passed 1,193/1,194 together. Talk Forward opened the wrong prospect once. All four talk-back tests passed alone. No assertions weakened. Reopened Hockey-GM-December-25-Lineup-Cards.html offline with fresh Vancouver and Montréal games, advanced three weeks each, inspected Home, Lineup and profiles, and verified the file against build:single byte for byte.
- [x] Fetched both branches again. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay landed. Draft #2 retains the two panels and cap bars from the #1 design. Reviewed and left separate #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing.
- [ ] Await gameplay data for chemistry and public prospect estimates and confidence. Verify Shop and Acquire, profile returns and the full build after integration.

## December 25 · Player overview and Team navigation

- [x] Compared Home and navigation with Performance p. 1, Lineup with Team-Colours p. 3 and Vancouver and Montréal profiles with Team-Colours pp. 1–2. On `#/player/:id` and its tabs, Career now leads into Contract as in the PDF. Transactions and Awards retain their own positions when present. Team uses larger mixed-case values, a clearer crest and 44 px links. Kept recorded facts in place of sample coach dialogue.
- [x] Fixed browser Back through a teammate or `#/club/:id` so the profile keeps its original return link. Choosing the player again on the roster still starts a new visit. Checked returns to `#/lines` and `#/trades/find`. At 390 and 1440 px both Vancouver and Anaheim searches retained two players and a pick through player tabs and club visits.
- [x] Compared all 21 Vancouver lineup profiles at 25 widths from 320 to 1920 px. No clipped Team links or tab shifts. The previous 106 px jump at 1440 px is gone. Checked light theme, compact spacing, higher contrast, touch and keyboard navigation. Verified 60 direct taps on Game log sorting across six widths.
- [x] Offline install, build:single, typecheck, diff check, ten Home sizes and six full Chromium layouts passed. Initial browser checks caught the wrong return link, automatic sideways scrolling before a tap and measuring during the Back animation. The test now scrolls vertically, verifies zero horizontal offset and waits for the slide to finish. Corrected element types in the new test. No assertions weakened.
- [x] All 1,119 league tests passed. All 119 game files passed across runs (1,194 tests together plus 89 Trades tests in six groups). Reran 75 profile tests after the layout edits and 195 tests in all 19 files importing boot after the navigation fix, including the new regression. Played Hockey-GM-December-25-Player-Overview.html offline through three weeks each with fresh Vancouver and Montréal games. Verified the file byte for byte against build:single. No changes to gameplay, simulation or saves.
- [x] Fetched both branches at start and again before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay landed. Draft #2 retains the panels and cap bars from the #1 design. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing separate.
- [ ] Await gameplay data for line and pair chemistry and public prospect estimates and confidence. Recheck Shop, Acquire, profile returns and the full build after integration.

## December 25 · Phone calendar and player awards

- [x] Compared the standalone game with all five Performance and three Team-Colours pages, starting with Home, navigation, Lineup and both profile colours. Adapted Performance p. 4 for phones on `#/schedule` and month links. Every day is visible, including days off. Keep the list for names, detailed results and key dates. The matchup and Lineup sit below the grid. Simulation still needs confirmation.
- [x] On `#/player/:id`, grouped Awards with Seasons in the page content. Moving the tab too broke the one-row check at 768 px. Restored the fixed visual and keyboard order and verified all six widths without changing the test.
- [x] Added touch checks for seven columns, stable controls, visible confirmation, selection between grid and list, Escape focus and independent date entry. Played Hockey-GM-December-25-Phone-Calendar.html offline from fresh Vancouver and Montréal starts through three weeks. Checked four months at 16 widths from 320 to 1440 px in dark and high-contrast light layouts. Opened past box scores, selected and cancelled game days and days off, and confirmed advances to Oct 22 and Oct 23. No simulation or save changes.
- [x] Offline install, typecheck, build:single, byte comparison, diff check, ten Home sizes and six full browser layouts passed. League passed 1,119 tests. Game passed 1,284 across runs, including 89 Trades tests in six groups. The initial run had three failures. Fixed Awards ordering, and season startup and Back navigation passed on rerun. All 57 tests in those three files passed together on the final source.
- [x] Fetched both branches at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is already integrated. No new season routes changed. Draft #2 keeps the panels and cap bars from #1. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 search and #8 re-signing separate.
- [ ] Await gameplay data for line and pair chemistry and public prospect estimates and confidence. Recheck Shop, Acquire, multi-player offers and profile returns, then repeat all checks after integration.

## December 25 · Home week and Find a trade on narrow phones

- [x] Compared Home and navigation against Performance p. 1, then Lineup and both profile colours against Team-Colours pp. 1–3. Checked Trades, Lineup, Calendar and Standings against Performance pp. 2–5. Kept team colours, Play next game and the live controls.
- [x] On `#/home`, Play moved the finished day's date and opponent by 6–10 px even when the card stayed still. Reserved score space on all seven days and aligned dates and crests. Phone scores put OT or SO beside the result letter. Added browser checks inside the cards. Fixed the uneven row caught at 568 px. Verified before and after two games at 33 widths from 320 to 1920 px with Vancouver and Philadelphia, including compact light mode with higher contrast. Stress-tested a 10–11 shootout score at 30 widths.
- [x] At 320, 390, 768 and 1440 px, tapping the score in `#/schedule/club` and `#/club/EDM` opened the same box score with the correct result from each team's perspective. On `#/trades/find`, the team selector now fits the full name at 320 px. Checked all team labels with space for the native arrow and verified selecting assets after changing teams.
- [x] Offline install, typecheck, build:single, diff check, ten Home sizes and six full Chromium layouts passed. Tested Hockey-GM-December-25-Home-Week.html offline with fresh Vancouver and Montréal games and three weekly Advance selections each. Matched the build byte for byte. No changes to gameplay or saves.
- [x] League passed 1,119 tests. Game passed 1,284 across runs. The first pass had one failure in second-season Back navigation out of 1,195 tests. All five tests in that file passed on a separate rerun without edits. All 89 Trades tests passed in six groups.
- [x] Fetched both branches at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new gameplay. Draft #2 retains side-by-side panels and cap bars from the #1 design. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await gameplay data for line and pair chemistry and public prospect estimates and confidence. Recheck Shop and Acquire, mixed offers and profile returns when integrated, then repeat the full checks.

## December 25 · Vertical defence pairs

- [x] Compared Home and navigation with Performance p. 1, then Lineup and the Vancouver and Montréal profiles with Team-Colours pp. 1–3. Checked Trades, Lineup, Calendar and Standings against Performance pp. 2–5. Used live rosters, team colours and stats throughout.
- [x] On `#/lines` in Even strength and All, stack LD over RD in each numbered pair. Use the full desktop width below two goalies. For a third goalie, keep Scratch, Dress and rotation beside the skaters. On small screens stack whole pairs when needed. Added browser assertions for both compact and Details layouts. Warnings have their own row. Very long names and expanded bios can still increase row height.
- [x] Fixed the phone name spacing after detecting clipped text at 430 px. Checked all 32 starting teams at 14 widths from 320 to 1440 px for clipping, overflow and pair alignment. Checked Boston and Vancouver in compact, Details and after swapping a forward with a defender at 36 widths up to 1920 px, including high-contrast light mode. Checked starter, rotation, bench and applicable scratch controls at 320, 390, 1024 and 1440 px. Stress-tested three-digit totals at 49 widths.
- [x] Offline install, typecheck, build:single, diff check, ten Home sizes and six full Chromium layouts passed. League passed 1,119 tests. Game passed 1,284 across runs, including all 89 Trades tests in six groups. No test failures. Played Hockey-GM-December-25-Defence-Pairs.html offline from fresh Vancouver and Montréal starts through three weekly advances each. Verified the build byte for byte. No gameplay or save changes.
- [x] Fetched both branches and reviewed PRs at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new season routes changed. Draft #2 retains the panels and cap bars from the #1 design. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Line and pair chemistry and public prospect estimates and confidence still need gameplay data. After integration, verify Shop, Acquire, mixed offers, portraits and profile returns and rerun all checks.

## December 25 · Last game on Home

- [x] Compared Home and navigation with Performance p. 1, then Lineup and Vancouver and Montréal profiles with Team-Colours pp. 1–3. Compared Trades, Lineup, Calendar and Standings with Performance pp. 2–5. Kept team colours, both crests and the extra game actions.
- [x] On `#/home`, grouped the goals ahead of the venue and opponent and aligned the team record and date with the desktop heading. The label, date, gap and result share a 44 px link to `#/game/:id`. The empty state reserves the space. Checked tap, keyboard and Back at five sizes from 320 to 1440 px. Stress-tested 10–11 SO in the DOM at 55 widths up to 1920 px, including compact high-contrast light mode.
- [x] Played Hockey-GM-December-25-Last-Game.html offline through three weekly advances with Vancouver and Montréal. Checked Vancouver out of the playoffs and Colorado after a playoff OT win at six widths. Used fresh games. No changes to saves, rules or simulation.
- [x] The browser check sometimes measured profile tabs after Trade had left `#/player/:id`. Kept all position checks for tab presses and now verify the player in `#/trades` and compare the same controls on Back. Checked four skaters at 1024 px. All ten Home sizes and six full Chromium layouts passed on the final script.
- [x] Offline install, workspace typecheck, standalone build, byte comparison and diff check passed. League 1,119 passed. Game 1,284 passed across runs including 89 Trades tests in six groups. Two Home assertions saw the previous accessible label during edits. All 15 passed fresh. The 2027–28 rollover assertion failed twice on rerun when it picked Caleb Malhotra (8486065), who has no 2025–26 entry in careers.json. All 42 boot tests then passed unchanged. The first zero-GP skater is still an unreliable choice for that test.
- [x] Fetched both branches and reviewed PRs at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new season changes. Draft #2 retains #1's panels and cap bars. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await line and pair chemistry and public prospect estimates and confidence. After gameplay integration recheck Shop, Acquire, mixed offers, portraits and profile returns, then repeat the full checks.

## December 27 · Home on shorter desktops

- [x] Compared Home and navigation with Performance p. 1, then Lineup and the Pettersson and Suzuki profiles with Team-Colours pp. 1–3. Compared Build trade, Lineup, Calendar and Standings with Performance pp. 2–5. Kept the extra game controls, team accents, crests, player types and actual season data.
- [x] Changed `#/home` only. The matchup now ends level with the links below the stats. Both fixture links fill their rows, with the records at the right. Reserved space for the social feed before the first result and when minimized. Reduced vertical space on short desktops. After three weeks at 1280 × 720 the score strip ended at 701 px instead of 826 px. At 901 × 720 it ended at 703 px instead of 843 px.
- [x] Played Hockey-GM-December-27-Home.html offline with fresh games. Checked Vancouver and Montréal after three weekly advances on phones, tablets and desktops and Montréal in compact, high-contrast light mode. Tested Vancouver after a week and Philadelphia at the trade deadline at 48 sizes each. No shift or overflow detected when changing scoring, division or team stats. Checked three Play and Home round trips and post changes at seven widths. Used the edges of the matchup links to reach Calendar at 901, 1151 and 1440 px.
- [x] Added eight desktop checks for the matchup links, alignment and bottom of the score strip. All ten Home results sizes and six full Chromium layouts passed. Offline install, workspace typecheck, standalone build, byte comparison and diff check passed. League 1,119 passed. Game 1,284 passed including all 89 Trades tests in six groups. No test failures. No changes to simulation, gameplay or saves.
- [x] Fetched both branches and reviewed open season PRs at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new affected routes. Draft #2 retains #1's trade panels and cap bars. Left #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await line and pair chemistry and public prospect estimates and confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when the gameplay lands in season. Repeat the final integrated checks before marking #2 ready.

## December 28 · Lineup on shorter desktops

- [x] Compared Home and navigation against Performance p. 1, Lineup against both p. 3 layouts and the Pettersson and Suzuki profiles against Team-Colours pp. 1–2. Also compared Build trade, Calendar and Standings with Performance pp. 2, 4 and 5. Kept the team accents and extra controls. The lineup uses the actual goalie count and leaves out unverified chemistry.
- [x] Updated `#/lines`. On shorter desktops, position and pair headings share space with Coach and Bench when the bench is closed. All six skater rows, goalie cards and rotation fit. Vancouver's board now ends at 697 px instead of 771 at 1280 × 720 and 704 instead of 785 at 1024 × 720. Fixed extra height from long player names found during the first sweep.
- [x] Played Hockey-GM-December-28-Lineup.html offline with disposable games. Compared Vancouver and Montréal after three weekly advances on desktop, tablet and phone, plus Montréal in compact light mode with higher contrast. Checked 32 opening rosters at 12 desktop sizes each. Stats and Contract kept the same board height with no measured overflow or heading overlap. Added regression checks for Vancouver, Montréal and Detroit at five sizes each.
- [x] Offline install passed after restoring the matching workspace dependencies for a missing cached package. Typecheck, standalone build, byte comparison and diff check passed. League 1,119 passed. Game 1,284 passed including 89 Trades tests split into six groups. All 15 laptop cases, ten Home results sizes and six full browser layouts passed. No test failures. No gameplay, AI or save changes.
- [x] Fetched both branches and checked season PRs at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the panels and cap bars from the design in #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await public line and pair chemistry, prospect estimates and confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay lands in season. Repeat integrated verification before marking #2 ready.

## December 28 · Player profiles on short desktops and phones

- [x] Compared Home and navigation with Performance p. 1, Lineup with both p. 3 layouts and the Vancouver and Montréal profiles with Team-Colours pp. 1–2. Also compared Trades, Calendar and Standings with Performance pp. 2, 4 and 5. Kept the additional controls, team accents, actual player types and recorded team and draft facts.
- [x] Updated `#/player/:id`. Long names now use the space beside the crest without shifting the ratings or tabs in the tested lineups. On a 1280 × 720 desktop, Pettersson’s overview ends at 692 px instead of 802. At 1024 × 720 it ends at 683 instead of 772. On a 320 × 640 phone, his totals end at 565 instead of 616, above the bottom navigation at 584.
- [x] Played Hockey-GM-December-28-Profiles.html offline in fresh Chromium sessions. Advanced three weeks each with Vancouver, Montréal and Detroit. Fixed shifts at 320 and 720 px found on the first pass. Checked all 62 lineup profiles across 20 sizes each. The ratings, tabs and season totals where present held position. No horizontal clipping measured and all desktop overviews fit. Also inspected Montréal in light compact mode with higher contrast.
- [x] Added checks comparing Detroit's shortest and longest forward names at eight sizes, including 44 px game links on desktop. All 15 laptop Lineup cases, ten Home results sizes and six full layouts passed. Offline install, workspace typecheck, standalone build, byte comparison and diff check passed. Game passed 1,284 tests including 89 Trades cases in six groups. Rechecked 103 player tests. League passed 1,118 of 1,119 under load. The month timing check failed, then all 17 growing tests passed in isolation. No test changes to lower thresholds.
- [x] Fetched both branches and reviewed season PRs at the start and before committing. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new affected routes. Draft #2 keeps #1's trade panels and cap bars. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No gameplay, simulation, AI or save changes.
- [ ] Await public line and pair chemistry, prospect estimates and confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay lands in season. Repeat final integrated checks before marking #2 ready.

## December 28 · Calendar and division standings on shorter desktops

- [x] Resumed from `b914bf7`. Compared Home and navigation with Performance p. 1, Lineup with both p. 3 layouts, profiles with Team-Colours pp. 1–2 and Trades, Calendar and Standings with Performance pp. 2, 4 and 5. Kept real opponents and available actions. Omitted unverified start times and arenas.
- [x] Updated `#/schedule` and `#/schedule/YYYY-MM`. Four to six weeks share the space beside the matchup. B2B sits by the date. On narrow desktops with B2B, only the adjacent month prefix is omitted from the visible date. At 1280 × 720 in Vancouver, October's grid ended at 686 px instead of 893 and February's at 684 instead of 743. Played games retain 44 px links on desktop.
- [x] Updated `#/standings` and `#/standings/:division`. At 1280 × 720 all eight teams fit down to 697 px instead of 790. Fixed a 53 px shift found when toggling More stats. Checked both directions across four divisions, 15 desktop sizes and three teams, including Montréal in compact light mode with higher contrast.
- [x] Played Hockey-GM-December-28-Calendar-and-Standings.html offline with fresh games. Simulated to dates in October, November, December and February at 320, 901, 390 and 1280 px respectively and opened a box score. Checked seven months and four divisions at 16 desktop sizes each for Vancouver, Montréal and Philadelphia. All 528 layouts fit. Added browser checks for all three month lengths, matchup alignment, opening a result and steady division rows at five sizes.
- [x] Offline install, workspace typecheck, standalone build, byte comparison and diff check passed. League passed 1,119 tests. Game passed 1,284 including 89 Trades cases in six groups. Rechecked 31 calendar, simulation and standings cases. All 15 laptop Lineup cases, ten Home results sizes and six full layouts passed. No failed checks or lowered thresholds. No changes to gameplay, AI, simulation or saves.
- [x] Fetched both branches and reviewed season PRs at the start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await public line and pair chemistry, prospect estimates and confidence. Recheck Shop, Acquire, mixed offers, portraits and selections after profile visits when gameplay reaches season. Repeat final integrated checks before marking #2 ready.

## December 28 · Trade builder on tablets and phones

- [x] Resumed from `9b1c894`. Compared Home and navigation with Performance p. 1, Lineup with both p. 3 layouts, Vancouver and Montréal profiles with Team-Colours pp. 1–2 and Calendar and Standings with Performance pp. 4–5. Compared the trade builder at desktop and phone sizes with Performance p. 2. Kept the team accent, partner controls, player links, clause and roster warnings, trade values and cap bars.
- [x] Updated `#/trades` and `#/trades/:team`, including the shared tabs for Offers, Trade block, Find a trade and History. Both packages now fit side by side from 561 px up. At 650 × 880 the proposal controls for a mixed trade ended at 682 px instead of 1,176. At 390 × 844 one player on each side and a roster warning fit above the bottom navigation. Additional assets, clauses or retention can extend the page. Buttons stay at least 44 px tall.
- [x] Fixed a 21 px shift when switching to an over-cap team on narrow cards. Checked all 31 Vancouver trade partners at nine widths. Added checks at ten sizes for empty panels, Colorado's overage, players and a mixed package. Checked 26 widths in a fresh game, including a profile round trip with four players, two picks and 25% retention. Also checked light compact mode with higher contrast, Team needs, retention, remove and Clear at six sizes.
- [x] Played Hockey-GM-December-28-Trade-Builder.html offline in disposable Chromium sessions. Selected players and picks at 390 px and completed the trade at 650 px. The panels cleared and History showed Vancouver getting Oliver Ekman-Larsson and a 2029 third for Tom Willander and a 2027 fourth. All 15 laptop Lineup cases, ten Home results sizes and six full layouts passed on the final build.
- [x] Offline install, workspace typecheck, standalone build, byte comparison and diff check passed. League passed 1,119 of 1,119. Game passed 1,283 of 1,284 initially, including all 89 Trades tests in six groups. The known 2027–28 Draft rollover assertion in boot.test.ts also failed on its first isolated rerun. Caleb Malhotra had no 2025–26 record in the bundled data. All 42 boot tests then passed unchanged. No assertions weakened or history invented.
- [x] Fetched both branches and reviewed season PRs at the start and before committing. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No changes to simulation, AI, gameplay or saves.
- [ ] Await public line and pair chemistry, prospect estimates and confidence. After gameplay reaches season, recheck Shop, Acquire, mixed offers, portraits and selections after profile visits. Repeat final integrated verification before marking #2 ready.

## December 28 · Trade block and Find a trade

- [x] Resumed from `6fe90b9`. Compared Home, navigation, Lineup, profiles, Calendar and Standings with Performance pp. 1, 3–5 and Team-Colours pp. 1–3. Used the trade layout on Performance p. 2 and the table on p. 5 for the lists, which have no dedicated PDF page.
- [x] Aligned overall, age, position, potential, contract and scoring columns across `#/trades/blocks`, `#/trades/find` and `#/trades/add/{block,mine,theirs}`. At 1024 × 720 the sortable table shows six full rival listings instead of three. At 390 × 844 the first listing shrank from 161 to 132 px. Find controls share one row on laptops. The fixed Add button has a solid background on phones. Locked profiles remain readable and accessible.
- [x] Checked Find and Trade block at 37 widths from 320 to 1600 px and inspected all 32 teams at seven list widths. Added regression checks for ratings, points, overflow, headings and controls on three routes at nine widths. Final Chromium run passed laptop Lineup for Vancouver, Montréal and Detroit, trade packages and lists, profiles, calendar and standings, ten Home result sizes and six full layouts.
- [x] Played Hockey-GM-December-28-Trade-Lists.html offline in fresh Chromium sessions. Advanced three weeks, added and removed Willander and Boeser, sorted by overall, filtered Anaheim, opened Killorn and returned with the filters intact, then loaded him into a deal. At phone width, Willander and a first stayed selected through a profile visit. The second of five offers stayed open after another visit. Checked Toronto in light compact mode with higher contrast. Matthews was locked and his profile opened. Also checked an offer for Roslovic.
- [x] Offline install, workspace typecheck, league 1,119/1,119, game 1,284/1,284 (1,195 plus all 89 Trades cases across six groups), standalone build, byte comparison with tested build and diff check passed. No test failures or weakened assertions.
- [x] Fetched both branches and reviewed season PRs at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` is still integrated. No new gameplay routes. Draft #2 retains panels and cap bars covered by #1. Left #1, #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, rules or save changes.
- [ ] Await public line and pair chemistry and prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay lands on season. Repeat integrated checks before marking #2 ready.

## December 28 · Comparing offers in Find a trade

- [x] Resumed from `9dbe7a5`. Visually compared the rendered Vancouver Home, navigation, Lineup, profile, Calendar, Standings and trade builder against Performance pp. 1–5 and Team-Colours pp. 1–3. The PDFs have no Find results dialog. Used the two team panels and typography from Performance p. 2 for `#/trades/find`.
- [x] Kept both packages side by side down to 320 px, with counts for each side and a scrollable list for long returns. The pager and Load stay put. Previously Load moved 42 px between Buffalo and Montréal on a laptop and started below the screen on a 568 × 320 phone. Tested five offers at 16 sizes from 320 to 1440 px. At 568 × 320 all five now fit with Load visible. Confirmed keyboard scrolling with an artificially extended pick list in the browser.
- [x] Fixed rapid presses losing a step. Two Right presses 60 ms apart from offer two previously ended on three. The counter now goes straight to three and four. Checked touch swipes both ways, two quick taps, rotation, light compact mode with higher contrast, and returning from a profile to Montréal with both assets still selected. Loaded Ottawa’s three picks opposite Willander and Vancouver’s first in a fresh offline game. No deal was submitted.
- [x] Added layout checks for unequal offers, counts, action placement, rapid navigation and the profile round trip. Chromium passed the three laptop Lineup teams, trade and profile checks, ten Home results sizes and six full layouts. Install, typecheck, league 1,119/1,119, game 1,284/1,284 including 89 Trades cases in six groups, standalone build and diff check passed. Repeated Trades and 39 Talk tests after the shared card changes. Hockey-GM-December-28-Trade-Offers.html matches the tested build byte for byte.
- [x] Fetched both branches and checked PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No changed gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No AI, simulation, gameplay or save changes.
- [ ] Await line and pair chemistry and public prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay reaches season. Repeat integrated verification before marking #2 ready.

## December 28 · Menu and team navigation

- [x] Resumed from `1f9d2b1`. Compared the rendered Home, navigation, Lineup, player profile, Trades, Calendar and Standings with Performance pp. 1–5 and Team-Colours pp. 1–3. Neither PDF includes a Menu page. Used the team header, quiet dividers and team-colour links from the reference pages.
- [x] Paired Team and League lists in `#/menu` and put Saves and Settings together. All 14 shortcuts fit above the bottom bar at 320 × 568 and 667 × 375 with targets at least 44 px tall. Shorter screens such as 568 × 320 scroll vertically. Opened every destination and returned at 1440, 320, 568 and 390 px, including light compact mode with higher contrast.
- [x] Kept Team, Lines and Tactics tabs in place across `#/roster`, `#/lines` and `#/tactics`. At 1440 × 840 their left edge previously jumped between 629, 232 and 40 px. Now all three start at 244 px. Matched positions at 16 sizes and added regression checks for tab movement and Menu targets at eight sizes. Allowed the forecheck confirmation to wrap on narrow phones.
- [x] Played Hockey-GM-December-28-Menu.html in disposable offline Chromium sessions. Changed and reset forecheck, advanced a week from Team and returned to Lineup with Details still selected. Simulated through the final, revealed the lottery and returned to the live Draft from Menu. Checked the pick clock and 14 unread messages at five sizes from 320 to 1440 px.
- [x] Offline install, workspace typecheck, league 1,119/1,119, game 1,284/1,284 (1,195 plus 89 Trades cases in six groups), standalone build, byte comparison and diff check passed. Chromium passed Menu, three laptop Lineup teams, Trades, profiles, Calendar, Standings, ten Home result sizes and six full layouts. No failed or weakened checks.
- [x] Fetched both branches and reviewed PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the trade panels and cap bars covered by #1. Left #1, #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, gameplay or save changes.
- [ ] Await public line and pair chemistry and trade prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when the gameplay reaches season. Repeat checks on the integrated build before marking #2 ready.

## December 28 · Team and opponent rosters

- [x] Resumed from `bd54524`. Compared Home, navigation, Lineup and profiles with Performance pp. 1 and 3 and Team-Colours pp. 1 and 3. Neither PDF has a roster page. Used the season totals strip from Team-Colours p. 1 and the table hierarchy from Performance p. 5 for `#/roster` and `#/club/:id/roster`. The shared record and payroll strip also appears on the other team views.
- [x] At 320 × 568 after three weeks with Vancouver, the first player link starts at 453 px instead of 588 px and now fits above the bottom bar. Kept record, ranks, goals, streak, cap, next lineup and dressed counts. Names wrap and stay visible while scrolling. A long badge list no longer stretches one row. All sort buttons and player links have at least 44 px targets. Tab and Shift+Tab reveal the focused column past the pinned names.
- [x] Checked all 32 teams and the user's roster in light compact mode with higher contrast at 320, 390, 900, 901 and 1440 px. Verified 4,160 player links across these layouts. Added Chromium checks for scrolling, sorting, keyboard focus, player names, OVR, games played and profile returns. A reserve with no games has no season strip. Fixed the new test to check his name and OVR and compare games for a skater who played. An interim layout run lost its input during a rebuild. The complete suite passed on the final standalone build.
- [x] Played Hockey-GM-December-28-Roster.html in fresh offline Chromium sessions. Sorted all 32 skater and 19 goalie columns both ways without moving headers on desktop, checked keyboard navigation at five widths, opened Lineup and advanced through the final. Switched Edmonton between regular season and playoff totals at 320, 390 and 1440 px.
- [x] Offline install, workspace typecheck, league 1,119/1,119, game 1,284/1,284 (1,195 plus 89 Trades cases across six groups), standalone build, byte comparison and diff check passed. Additional 12-file rerun after the keyboard fix passed 188/189 with the known Draft rollover failure. That test passed alone. No test weakened. Chromium passed Menu, three laptop Lineup teams, rosters, Trades, profiles, Calendar, Standings, ten Home result sizes and six full layouts.
- [x] Fetched both branches and reviewed open PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 keeps the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, gameplay or save changes.
- [ ] Await public line and pair chemistry and trade prospect estimates with confidence. Check Shop, Acquire, mixed offers, portraits and profile returns after gameplay reaches season. Repeat integrated verification before marking #2 ready.

## December 28 · League stats

- [x] Resumed from `16d4c37`. Compared Home, navigation, Lineup and profiles with Performance pp. 1 and 3 and Team-Colours pp. 1 and 3. Neither PDF shows league player stats. Used the tabs, date, separators and team highlight from Performance p. 5 for `#/stats`, `#/stats/skaters` and `#/stats/goalies`. Kept all columns in order, with hits and blocks ahead of ice time and fights last.
- [x] At 768 px the ice time header jumped from x 356 to 716 and down 22 px after a tap. It now stays at x 414, y 340 with a 70 × 44 px button. Sorting preserves the table scroll position. Key stats fits both tables at 320 px. A sorted extra column can scroll alongside pinned names. Paging shows the first result. Shared filters stay put between tabs.
- [x] Tested Hockey-GM-December-28-Stats.html in fresh offline Chromium games. Checked touch layouts from 320 to 1440 px, including landscape. In light compact mode with higher contrast, tabbed both ways through each table at four widths, sorted all 24 skater and 14 goalie columns both ways at 1440 px and checked team, position and rookie filters. Simulated through the final and compared regular and playoff views at five widths. The keyboard probe initially targeted hidden columns until it explicitly selected full stats. A 320 px profile return exposed an offscreen sorted column. Fixed the restoration after the page mounts and verified the return.
- [x] Added layout checks for both tabs, paging, profile returns, rate sorting, targets and clipped values. Chromium passed Menu, three laptop Lineup teams, rosters, Stats, Trades, profiles, Calendar, Standings, ten Home result sizes and six full layouts. Offline install, workspace typecheck, league 1,119/1,119, game 1,284/1,284 (1,195 plus 89 Trades tests across six groups), standalone build, byte comparison and diff check passed. Repeated typecheck and both Stats page tests after the profile return fix. Final Chromium build matches the saved HTML byte for byte. No tests weakened.
- [x] Fetched both branches and reviewed season PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, gameplay or save changes.
- [ ] Recheck search against the Stats filters when #7 lands. Await public line and pair chemistry and trade estimates with confidence. Verify Shop, Acquire, mixed offers, portraits and profile returns once gameplay reaches season. Repeat the integrated checks before marking #2 ready.

## December 28 · Box scores

- [x] Resumed from `19c2d8d`. Compared rendered Home, navigation, Lineup and profiles with Performance pp. 1 and 3 and Team-Colours pp. 1 and 3. Neither PDF has a box score. Used the matchup on Performance p. 1 and table hierarchy on p. 5 for `#/game/:id`. Kept the complete game report and the shorter view for games with limited history.
- [x] In the 320 px Vancouver opener, five scoring or penalty descriptions overflowed. The game-winning scorer had 33 px for an 80 px name. Moving the team below the clock and the tags below the score left 141 px for the names and eliminated all five overflows. At 768 px the final and date now sit above both teams so Vancouver fits without splitting mid-word.
- [x] Kept G, A and P visible together on phones. Player names stay pinned while scrolling through the rest of the skater and goalie stats. Added Chromium checks for clipping, 44 px minimum heights for sort buttons and table player links, sideways scrolling and stable headers when reversing ice time order.
- [x] Checked Hockey-GM-December-28-Box-Score.html in fresh offline games. Viewed dark and light layouts, compact spacing and higher contrast. Tabbed both ways through skater and goalie headers at eight widths from 320 to 1440 px. Sorted all 48 buttons both ways on desktop. Opened a profile and returned on a phone. Checked regulation, overtime, shootout and summary-only results after two weeks. Simulated through the playoffs and inspected a conference final from the bracket at six widths, then returned Home.
- [x] Offline install, workspace typecheck, league 1,119/1,119, game 1,284/1,284 (1,195 plus 89 Trades tests across six groups), standalone build, byte comparison and diff check passed. Chromium passed Menu, three laptop Lineup teams, ten Home result and box score sizes and six full layouts including rosters, Stats, Trades, profiles, Calendar and Standings. No tests weakened.
- [x] Fetched both branches and reviewed season PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, gameplay or save changes.
- [ ] Await public line and pair chemistry and trade prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay reaches season. Check search with Stats filters when #7 lands and repeat integrated verification before marking #2 ready.

## December 28 · Playoffs

- [x] Resumed from `7e9004d`. Visually compared rendered Home, navigation, Lineup and player pages with Performance p. 1 and Team-Colours pp. 1 and 3. Neither PDF depicts Playoffs. Used the matchup on Performance p. 1 and standings on p. 5 for `#/playoffs`, `#/playoffs/conference/:name` and `#/playoffs/:id`.
- [x] On a 320 px screen the two standings tables measured 435 and 368 px. Both now fit the available 273 px, with GP, PTS and goal difference on screen. Team codes and logos keep the projected matchups in two columns on phones. All three conference rounds fit side by side on tablets. The series score clears both logos even at 320 px.
- [x] Added Chromium checks for stable columns when switching conferences and sorting twice, visible keyboard focus across the playoff cutoff, 44 px minimum heights for sort and game report controls, and opening a final and its box score by touch. Checked all 25 race controls with Tab and Shift+Tab at 320, 568, 768 and 1440 px.
- [x] Tested fresh offline Vancouver and NY Rangers games in Chromium. Checked both conferences late in March with three-digit points, opened a team and returned, checked upcoming games, simulated through the final, inspected all 15 series at 320, 390, 700 and 1440 px and returned from the overtime box score to the bracket. Reviewed dark, light, compact and higher contrast layouts.
- [x] Offline install, typecheck, league 1,119/1,119, standalone build, byte comparison and diff check passed. Game suite passed 1,194/1,195 on the first run plus 89/89 Trades tests in six groups. The second-season Back test missed Standings on the first run. The unchanged back-trail-games.test.ts passed 5/5 in isolation. No tests weakened. Final Chromium suite passed Menu, three laptop Lineup teams, ten Home results sizes and six complete layouts. Saved Hockey-GM-December-28-Playoffs.html in Library.
- [x] Fetched both branches and reviewed season PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, gameplay or save changes.
- [ ] Await public chemistry scores for lines and pairs and public prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay reaches season. Check search with the Stats filters when #7 lands. Repeat the integrated checks before marking #2 ready.

## December 28 · Records

- [x] Resumed from `ddf4a19`. Compared rendered Home, navigation, Lineup and player profiles with Performance p. 1 and Team-Colours pp. 1 and 3. Neither PDF shows Records. Used the standings table on Performance p. 5 and the panels on Team-Colours p. 1 for `#/records/champions`, `#/records/awards` and `#/records/records`.
- [x] Awards previously needed 350 px where phones had 273 or 343 px available. Winners and team crests now stack on narrow screens. Show finalists beside or below the winner only for seasons with recorded results. All six single-season and career boards keep ranks and totals aligned as the layout changes from three columns to one.
- [x] Kept team code search alongside full names for in-save awards. Verified that opening a player and coming back restores the selected award and query, and that advancing clears the query. New Chromium checks cover 44 px player links, clipping, fixed controls across searches and switches, scoring totals, in-save finalists and profile returns.
- [x] Checked the standalone offline with fresh Vancouver and Montréal games, including a week and a full season through the final. Reviewed dark, light, compact and higher contrast layouts, all 13 award choices and phone and desktop results from 320 to 1440 px. The player preview opens on keyboard focus. After dismissing it with Escape, all 18 linked Hart entries cleared both navigation bars with Tab and Shift+Tab at 320, 390, 568, 768 and 1440 px.
- [x] Offline install, workspace typecheck, league 1,119/1,119, game 1,284/1,284 (1,195 plus 89 Trades cases split into six batches for memory), standalone build, byte comparison and diff check passed. No tests weakened. Chromium passed Menu, three laptop Lineup teams, ten Home results sizes and six full layouts. Saved Hockey-GM-December-28-Records.html in Library.
- [x] Fetched both branches and reviewed open season PRs before work and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated. No new gameplay routes. Draft #2 retains the trade panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages and portraits, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate. No simulation, AI, gameplay or save changes.
- [ ] Await public line and pair chemistry and trade prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay reaches season. Check Stats filters with #7 when it lands. Repeat integrated checks before marking #2 ready.

## December 28 · Lineup headshots

- [x] Resumed from `ce446c3`. Compared Home and navigation with Performance p. 1, profiles with Team-Colours p. 1 and Lineup with Team-Colours p. 3. Added the faces Ryan asked about to the skater cards and goalie crest positions. Kept the three forward columns, vertical defence pairs and goalie column on laptops. On phones the position and overall share the space beside the photo, clear of the lock.
- [x] `#/lines` and `#/trades` now share a thumbnail that uses the existing NHL ID and Settings preference. Keep the team logo while waiting, offline, when a photo fails or when no NHL ID exists. No photo requests in Team logos mode. No simulation, AI, gameplay or save changes.
- [x] Checked 28 Vancouver NHL images and replayed the downloaded PNGs in fresh Chromium games. All 21 dressed skater and goalie photos loaded without moving player cards, controls or stats at 320, 390, 768, 1000 and 1440 px. Checked dark, light and compact views, Details, bench, special units and All. Swapped players by dragging from the photo on desktop and tapping on phone. Checked the new faces after swapping and returning from a profile. Scratched and dressed a goalie and checked his row with the photo at all five widths.
- [x] Measured Vancouver, Montréal and Detroit across 16 widths from 320 to 1440 px. No portrait overlap with names, locks, ratings or stats. Checked late-season totals at 15 widths. Added identity and image failure tests plus offline portrait checks in the layout suite.
- [x] Offline install, workspace typecheck, league 1,119/1,119, game 1,285/1,285 (1,196 plus all 89 Trades tests in six memory-safe batches), standalone build, byte comparison and diff check passed. No tests weakened. Chromium passed Menu, three laptop Lineup teams, ten Home results sizes and six full layouts. Saved Hockey-GM-December-28-Lineup-Headshots.html in Library.
- [x] Fetched both branches and reviewed open PRs targeting season at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await public line and pair chemistry scores and prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay reaches season. Check Stats filters with #7 when it lands. Repeat integrated checks before marking #2 ready.

## December 28 · Contracts and re-signing

- [x] Resumed at `2894fa1`. Compared Home and navigation with Performance p. 1, Lineup with Team-Colours p. 3 and profiles with Team-Colours p. 1. Neither PDF has a Contracts page. Used the table hierarchy and dividers from Performance p. 5 for `#/contracts`.
- [x] On phones, show the current cap hit immediately beside the player and keep the name in view through all five years. Details shows potential, overall, age and clause on smaller screens. Preserved expiries, retained salary, buyouts and yearly totals. The two sort orders and Details survive market replies on the page. Tab and Shift+Tab bring each heading fully into view.
- [x] Keep expiring players' requests, status, Talk, Qualify, offer fields and answers together without sideways scrolling. Buyout costs and both decisions stay in view even at the far end of the payroll. Cancel gets focus first and returns it to Buy out. No changes to gameplay, simulation, AI or save data.
- [x] Checked Vancouver, Detroit and Montréal at 16 widths from 320 to 1440 px in fresh offline Chromium games, including compact light with higher contrast. Checked payroll sorting, yearly totals, Details, profile returns and keyboard focus. Played through the draft and checked summer offers and free agency at 18 widths from 320 to 1600 px. Tested Talk, offer validation and submission, sorting, buyout cancellation and confirmation, dead money and totals. Added layout checks for payroll and summer and a test for sort and Details retention.
- [x] Passed offline install, workspace typecheck, 1,119 league tests and 1,286 game tests (1,197 plus all 89 Trades tests in six batches). After the keyboard fix, repeated typecheck, all 46 Contracts and badges tests, standalone build, Menu, three laptop Lineup teams, ten Home results sizes and six full Chromium layouts. No tests weakened. Diff and byte comparison passed. Saved Hockey-GM-December-28-Contracts.html in Library.
- [x] Fetched both branches and reviewed open PRs targeting season at start and before commit. Season `96702f394e03742a76804fa4d8af4aed20ffa531` remains integrated with no new gameplay routes. Draft #2 retains the panels and cap bars covered by #1. Left #1, #3 roadmap, #4 trade packages, portraits and estimates, #5 overlapping integration, #6 draft order, #7 Stats search and #8 re-signing separate.
- [ ] Await public line and pair chemistry scores and prospect estimates with confidence. Recheck Shop, Acquire, mixed offers, portraits and profile returns when gameplay reaches season. Check Stats filters with #7 and re-signing conversation history with #8 when they land. Repeat the integrated checks before marking #2 ready.

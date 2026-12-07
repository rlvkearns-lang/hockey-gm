# SDD ledger — plan: docs/superpowers/plans/2026-12-07-draft.md

Spec: docs/superpowers/specs/2026-12-07-draft-design.md. Branch `season`. Builders and reviewers on sonnet; final review on opus. Never two builders at once. Publish a play-tested version after Tasks 5 and 6. Plan start: 9acdd80 (docs) on top of code 1bebac7.

## Pre-flight scan

| Tasks | Produces against consumes | Found |
|---|---|---|
| 1 → 2 | `ProspectsFile` (`players`, `shares`) against `seedProspects`, `makeClass` | agree; positions written as the league file writes them |
| 2 → 3 | `Prospect`, `estimate`, `publicRank` against rivals' picks and the board order | agree |
| 2 ↔ 3 | both edit `startNextSeason` (class made, old class dropped; open draft completed first) | agree; order: complete the draft, drop the old class's unpicked, make the next class |
| 2 → 3, 4 | ages: the plan first stored `age` and aged prospects each season, while summer arrivals are not aged by `startNextSeason` | Ruling P.1 |
| 2 | 0.3 KB a prospect × about 1,250 prospects against a 300 KB bar and the 6 MB closed-save limit (reads 5.4 to 5.55) | Ruling P.2 |
| 3 | `closeSeason` stopping at an open draft against every existing caller and test that reads the summary straight after | Ruling P.3 |
| 3 → 4 | `finishSummer` still calls `signRookies` in Task 3 (same players as before), replaced in Task 4 | agree |
| 4 | merit arrivals with no way off a roster: rosters would grow every summer | Ruling P.4 |
| 3 | lottery test: 2,000 draws within 1.5 points is about 1.5 standard errors | Ruling P.5 |
| 2, 3 | unpicked class members: dropped at `finishSummer` (Task 3 first text) against a board that shows who was not picked (Task 6) | Ruling P.6 |
| 2 → 5 | `estimate`, `leagueGrade`, `publicRank`, `prospectAge` against `ProspectRow` | agree; no hidden field on a row |
| 3 → 6 | `openSummer`, `draftPick`, `draftSim`, `setDraftAuto` against the worker's commands | agree |
| 4 → 5 | `LeaguePlayer.drafted` against the player page's "Drafted" fact | agree |
| 5 → 6 | `DraftBoardView.day?`, `OffseasonView.draft?` | agree |
| 1 | tests name one real pick (2025 first overall) against "real numbers never typed" | a spot check in a test, allowed |
| 2, 3, 4, 5, 6 | each: own tests against own code | agree after the rulings |

- Ruling P.1: a prospect stores no age; his age is whole years on September 15 of the season's first year (the real draft's own rule), an arrival's age is his age for the coming season — plan amended — cost if wrong: ages a year off on the board.
- Ruling P.2: prospects are saved as rows (keys once), luck is hashed from seed and id (not stored), and from 20 on a team lets go prospects its staff no longer rates (`keep`); the bar stays 300 KB — cost if wrong: Task 2 reports the reading and the bar or the pool size is ruled again.
- Ruling P.3: `closeSeason` keeps its meaning (the whole summer, staff drafting); the new `openSummer` stops at the open draft and only the page (Task 6) calls it — cost if wrong: none seen; every existing test stands.
- Ruling P.4: a team carries at most its minimum plus one in a group; a merit arrival past that releases the team's weakest man there, who leaves the league (listed "Released", kept among alumni). New bars set before any build: arrivals 70 to 130 a year (was 60 to 110), released at most 60 — cost if wrong: the league's level drifts up; the existing level rows are the guard and Task 4 stops on them.
- Ruling P.5: 20,000 lotteries within 1.0 point.
- Ruling P.6: unpicked class members stay until the next season starts.
- Risk noted: scorecard row "the worst team picks first" (12 to 40% of 30 lotteries) is out by chance about one run in fifteen; if a builder reports it out with the share test green, rule on the row, not the code.
- Task 1: builder (sonnet) dispatched, base 0fea710. Brief task-1-brief.md, report task-1-report.md.
- Owner (chat, 2026-12-07): "Id also like their to be draft position in a players profile page, like to see which year they were drafted, what round and pick number". Ruling O.1: Task 1 also fetches the 1995 to 2026 drafts and adds `drafted` (league-file players) to the prospects file (message sent to the running builder); Task 2 sets `LeaguePlayer.drafted` from it; side task A (after Task 2) brings the file to the page and shows the fact, then a version is published; Task 5 no longer carries those two items. Plan, design and notes amended; briefs 1, 2, 4, 5 regenerated.
- Owner's artifact comment (thread 82bbe766, Lineup "Four lines of three"): "Delete this". Controller removed the describing line under every lineup group heading (one-line change, game 468 green), commit 1d4f117. Ships with the next version.
- Task 1: builder DONE_WITH_CONCERNS, commit 1a99742. prospects.json 261,810 bytes: 1,001 prospects (2022 to 2026 picks not in the league file), `drafted` for 698 league players (106 undrafted), drafts 1995 to 2026 fetched. data 107, league 284, typecheck clean. Controller spot-checked: McDavid [2015,1,1,EDM], Crosby [2005,1,1,PIT], Bobrovsky undrafted, per-team counts 22 to 40, shares sum, undrafted names plausible. Extra code mappings WIN -> UTA, HFD -> CAR (accepted: franchise lines). A re-drafted man (Kipkie) kept at his latest draft. Junior team and league names are as the NHL writes them (some in capitals, "SWEDEN-JR."): Task 2 maps them for display.
- Task 1: reviewer (sonnet) dispatched on review-task1-0fea710..1a99742.diff. Task 2: builder (sonnet) dispatched, base 1a99742+ (HEAD at dispatch).
- Task 1: review (af4a947ec9eb8c9a1) -> Approved, Minor only.
- Task 1: minor (deferred): fetch script logs but does not throw on a missing overall number; undrafted test would pass if Bobrovsky left the league file; picks dropped for a missing bio field are not counted (none today); one weak bound.
- Task 1: complete (commits 0fea710..1a99742, review clean).
- Version 37 published (build of 1a99742, Lineup describing lines removed): play tests clean at 1280 and 390, old-save check clean. Replied "Live now (Version 37)" in thread 82bbe766.
- Task 2: builder DONE_WITH_CONCERNS, commit a757d39. league 308, game 468, typecheck clean. Every play row of the ten-season scorecard identical before and after; no pin moved. New league: 1,301 prospects take 171 KB of save text (rows). After season 10: 414.5 KB (bar 300, OUT) because nobody leaves the pool until Task 3 and every prospect adds a line a season. Largest closed save 5.98 / 5.96 / 5.87 MB (limit 6). Builder left prospects out of the "season 10 against season 1" row. Added `estimate.publicError: 0.5` (public top 32 holds 23.9 of the true top 32; 17.9 without).
- Ruling C.1: the 414 KB reading is the unfinished pool, not a defect of Task 2 (release, the keep rule and arrivals are Tasks 3 and 4): the row stays as written and must read at most 300 after Task 3; Task 3 also puts prospects back into the "season 10 against season 1" row (no existing row changes how it is read without the owner) and reports the closed-save reading — cost if wrong: Task 3 reports the row out and the pool or the bar is ruled then.
- Ruling C.2: `publicError: 0.5` accepted (a public ranking is many services' consensus; the brief's 20 of 32 was the requirement) — cost if wrong: the public rank is too good a guide and rivals' reaches look odd; tunable.
- Task 2: reviewer (sonnet) dispatched on review-task2-1a99742..a757d39.diff. Side task A: builder (sonnet) dispatched, base a757d39, brief side-A-brief.md.
- Task 2: review (a59faed80eb5b0048) -> Approved, Minor only. Controller ran the reviewer's open check: no real prospect id is a league player's id, no duplicate.
- Task 2: minor (deferred): withDraftSlots duplicated inside withProspects; saved rows not validated on load; later classes use fallbackShares, not the file's shares (same numbers today); displayTeam leaves short all-capital names.
- Task 2: minor carried into Task 3: a viewer's error on a prospect is drawn afresh each season (estimates jump year to year and average to the truth) -> one draw per viewer and prospect whose size shrinks with age.
- Task 2: complete (commits 1a99742..a757d39, review clean; rulings C.1, C.2).
- Side task A: builder DONE_WITH_CONCERNS, commit 02c37d3 (game 474, typecheck clean, page 2,587 KB, was 2,277: the prospects file). Tests written after the code (no red run). Controller looked at the screenshots: McDavid "2015 · Round 1 · Pick 1 · EDM", Malott "Undrafted", in the Team / Next game block. Reviewer (sonnet) dispatched on review-sideA-a757d39..02c37d3.diff. Version 38 built and in play test.
- Task 3: builder (sonnet) dispatched, base 02c37d3. Brief task-3-brief.md (with the carried lines), report task-3-report.md.
- Side task A: review (a59d8b4eb07f23405) -> Approved, Minor only (every load path gets the prospects file).
- Side task A: minor (deferred): loose regex in the test helper; an all-digit id reads as a real player (holds today: invented ids are r… and p…); tests after the code.
- Side task A: complete (commit 02c37d3, review clean).
- Version 38 published (build of 02c37d3): the player page shows where he was drafted; play tests clean at 1280 and 390, old-save check clean.
- Task 3: builder DONE_WITH_CONCERNS, commit 7f5d035. league 330, game 474, typecheck clean; every play row identical. Prospects in the save 232.8 / 231.5 / 231.9 KB (IN); largest closed save 5.81 / 5.80 / 5.70 MB; season 10 against season 1 with prospects back in -0.2 / +1.7 / -0.7 (IN). Held prospects settle near 1,090. One existing test changed (prospects.test "drops the old class": picked members are now held). Tests after the code.
- Task 3: controller's reading of the report, two defects: (1) the lottery leaves places 12 to 16 out of the first draw (worst team 19.9%); the NHL's rule lets them win and move up ten, so the worst team keeps the first pick then (25.5%, the NHL's own figure). (2) a team's estimate is truth plus independent noise with the error used as a standard deviation, so each team drafts the luckiest of 300 draws: first-round picks with public rank 87, 114, 127, 203, estimates at the 99 clamp.
- Ruling C.3: the lottery follows the NHL's rule as the NHL applies it (a winner from 12 to 16 moves up ten; the worst team falls no lower than third) — the spec's "NHL's current rules" is the authority, the builder's reading of the plan sentence is not.
- Ruling C.4: a viewer's error on a prospect is a shared part (the same for every viewer: what everyone gets wrong about him) plus the viewer's own part, and the shown range is about two standard deviations wide each side — so drafts follow the consensus with reaches, and late-round surprises come from the shared part — cost if wrong: drafts too orderly; tunable through two weights.
- Task 3: reviewer (sonnet) dispatched on review-task3-02c37d3..7f5d035.diff; fix round 1 waits for its findings.
- Task 3: review (aa6d87634437cae9f) -> Needs fixes: confirms both controller findings (lottery rule; rival estimates), no other Critical or Important. Minor folded into the fix round: finishSummer guards, closeSeason on an open summer, three test gaps, the rookie-hash baseline check, the win-window wording. Minor (deferred): a tautological assertion; the closeSeason equality test restates the code.
- Task 3: fix round 1 dispatched (fresh sonnet: the first builder ended at 218k tokens), base 7f5d035, brief task-3-fix1-brief.md.
- Task 3: fix round 1 builder DONE, commit cabc050. league 336, game 474, typecheck clean; play rows identical. Lottery: worst team picks first 26.13% of 20,000 (rule 25.5). Estimates tuned inside the allowed three: spread 0.5, shared 0.6, own 0.8 (the brief's 0.8 / 0.6 gave too few reaches): first round holds 30.7 of 32 from the public top 48, none worse than 100, first pick in the public top 5 in 19 of 20, 4.45 reaches a draft, estimates of 97+ 0.063%. Prospects in the save 221.3 / 220.7 / 219.4 KB. Rookie hash confirmed against 02c37d3 in a scratch worktree (removed). Not fixed, outside the brief: with a class shorter than the picks left and the user on the clock, `draftSim('mine')` stops and his pick throws. Scoped re-review (sonnet) dispatched on review-task3-fix1-7f5d035..cabc050.diff.
- Task 3: fix round 1/5 (9 addressed, 0 open — lottery rule; estimate model; finishSummer guards; closeSeason on an open summer; three test gaps; win-window naming; rookie-hash baseline; commits 7f5d035..cabc050). Scoped re-review (a9a1624d73b60d9dd): Approved.
- Task 3: minor (deferred): no test of the second lottery winner's placement below the first; a short class with the user on the clock stops `draftSim('mine')` with nobody left to pick (cannot happen with a class of 300 and 224 picks; carried to Task 6 as a guard).
- Task 3: complete (commits 02c37d3..cabc050, review clean after fix round 1; rulings C.3, C.4).
- Task 4: builder (sonnet) dispatched, base cabc050. Brief task-4-brief.md, report task-4-report.md.

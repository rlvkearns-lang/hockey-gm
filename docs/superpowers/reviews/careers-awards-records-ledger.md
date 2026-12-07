# SDD ledger — plan: docs/superpowers/plans/2026-12-07-careers-awards-records.md

Spec: docs/superpowers/specs/2026-12-07-careers-awards-records-design.md. Branch `season`. Builders and reviewers on sonnet; final review on opus (as ruling F.0 of the earlier plans). Never two builders at once. Publish a play-tested version after Tasks 3, 5 and 7.

## Pre-flight scan

| Tasks | Produces against consumes | Found |
|---|---|---|
| 1 → 2 | `SkaterLine`/`GoalieLine` indices (gp 2, g 3, a 4; goalie w 3, so 8) against `careerBase` [gp, g, a] / [gp, w, so] | agree |
| 1 → 3 | `careers.json` by NHL id against `careerRows(st, real, id)`; a real player's id is his NHL id as a string, a rookie has none | agree (rookie: no real rows) |
| 2 → 3 | `careers`, `alumni`, `OffseasonPlayer.career` against the seasons table, retired page, retired list | agree |
| 2 ↔ 4 | both edit `closeSeason`; lines are appended before retirements, awards worked out before growth and retirements | agree; order: awards, then lines, then the summer |
| 2 → 4 | scorecard size row already names `awards` (absent until Task 4) | agree (reads 0 until then) |
| 4 → 5 | `AwardYear` against the off-season and player views | agree |
| 4 | rookie rule read `gamesBefore`, which in a new league is the file's last two real seasons, not a career | Ruling P.1 |
| 2 | size bar 70 KB a season against an estimate of about 67 | Ruling P.2 |
| 5 → 7 | `PlayerView.awards` (save's) then the real ones added in Task 7 | agree |
| 6 → 7 | `RecordsFile` against `recordsView` | agree |
| 1, 6 | each: tests typed with a few real lines against "real numbers never typed into code" | the constraint allows spot checks in tests |
| 3, 5, 7 | each: own tests against own code | agree |

- Ruling P.1: a rookie is under 26 with 25 or fewer regular-season games before the season, read from `careerBase` when he has an entry, else `gamesBefore` — the plan text amended — cost if wrong: a few wrong Calder classes in an old save.
- Ruling P.2: the new size bar is 90 KB a season, not 70 (the estimate was 67: no margin) — a new bar of this plan, set before any build — cost if wrong: saves grow about 1 MB in ten seasons instead of 0.7.
- Task 1: builder (sonnet) dispatched, base 33e0152 (code) / 79255b4 (docs head). Brief task-1-brief.md, report task-1-report.md.
- Task 1: builder DONE_WITH_CONCERNS, commit 138f34d. careers.json 312,564 bytes, 773 of 804 players (31 have no NHL games), 8,323 lines, earliest 2003-04. Old goalie seasons: otl slot = otLosses + ties. No exports map in packages/data (json resolves by default). data 89, league 242, typecheck clean.
- Task 1: reviewer (sonnet) dispatched on review-33e0152..138f34d-code.diff. Task 2: builder (sonnet) dispatched, base 138f34d.
- Task 1: complete (commits 33e0152..138f34d, review clean; controller spot-checked careers.json: Crosby 2005, a goalie line, a traded season). Minor (deferred): the traded-player test passes on any comma; two overlapping finite checks; loose Row type; skater ice time is per-game time times games, rounded.
- Task 2: builder DONE_WITH_CONCERNS, commit c3552b1. league 263, game 395, typecheck clean. New size row 53.3 to 53.6 KB a season (bar 90, in); "season 10 against season 1" read without the new fields -0.7 to -3.2% (in); closed-season save now 5.38 to 5.49 MB (was about 5.0; already out). A league pin moved: growing.test.ts "growth off is the stage 1 season" [357097676, 3825421] -> [1819012139, 3825436] (a career milestone fired from zero in a growth-off season).
- Ruling C.1: the moved pin is a defect under the plan's constraint, not an accepted change: career milestones are written only when growth is on (growth off plays as stage 1 did) and the pin goes back to its old values — cost if wrong: none seen; growth-off seasons are a test mode.
- Task 2: reviewer (sonnet) dispatched on review-138f34d..c3552b1-code.diff.
- Task 2: review: spec compliant, 1 Important (the playoff-guard test is vacuous) plus ruling C.1 (pin). Task 2: minor (deferred): dead branch in retire's Map; `gone` misnamed in addCareers; goalie-or-skater branch reads the books; "counts from zero" test checks only the negative case.
- Task 2: fix round 1 dispatched (fresh sonnet: the first builder ended at 170k tokens), base c3552b1.
- Owner (2026-12-07): yes to the careers size reading (P.2, the Task 2 row change), closed-season save under 6 MB, three limits toward the real NHL (35+ share 4 to 11, top-50 age 27.4 to 30.4, most goals at most 85), and to merging season into main. Limits changed by the controller in seasons-scorecard.ts (commit above c3552b1).
- Task 2: fix round 1 builder DONE, commit 4eaa37f (playoff test bites: base [999, 499, 0]; careerNews returns early when growth is off; pin back to [357097676, 3825421]; new growth-off test). league 264, game 395, typecheck clean. Scoped re-review (sonnet) dispatched on review-fix-c3552b1..4eaa37f.diff. Task 3: builder (sonnet) dispatched, base HEAD.
- Task 2: fix round 1/5 (2 addressed, 0 open — vacuous playoff test; pin restored and milestones only with growth on; commits c3552b1..4eaa37f)
- Task 2: complete (commits 138f34d..4eaa37f, review clean after fix round 1; ruling C.1)
- Merge: `season` at 01fdeb1 merged into `main` (merge commit f2816e5, same tree as 01fdeb1) with the owner's yes of 2026-12-07. No squash, no force. Any later merge needs a new yes.
- Owner comment (thread 106a95da, 2026-12-07): Home panel headings link to Stats with the matching team and sort. Queued as a small side task after the Task 3 builder (same app); ships with the next version. Notes updated.
- Task 3: builder DONE_WITH_CONCERNS, commit 740837a. game 403, typecheck clean, page 2,150 KB (was 1,829). No pin moved. Controller looked at the veteran's page at 1280 and 390: real seasons, part-season, sim season, Career row (629 = real 545 + sim 84). Reviewer (sonnet) dispatched on review-01fdeb1..740837a-code.diff.
- Side tasks (owner's comments 106a95da, b4e94f71): one sonnet builder on side-1-brief.md (Home headings link to Stats) then side-2-brief.md (player page back link goes where he came from); report side-1-report.md.
- Task 3: complete (commits 01fdeb1..740837a, review clean). Task 3: minor (deferred): phase-switch helpers copied from roster.ts into player.ts; retired table sorts career points against last-season points in a mixed list; stale test name in fights-column.test.ts; stale header comment in player.ts; near-tautological traded-season assertion. Builder's choices accepted: the seasons table has no FGT column (real lines carry no fights); an alumnus' page hides age and overall; the part-season row has no team; a goalie's career G/A/P read 0 in the retired table.
- Side tasks: builder DONE_WITH_CONCERNS, commits 0e2934f (Home headings), c63bbcc (back link). game 410, typecheck clean. Side task 2 was not test-first (tests written after). Reviewer (sonnet) dispatched on review-side-740837a..c63bbcc.diff.
- Version 29 built from c63bbcc (2,150 KB; carries the careers file: Crosby's 2005 line found in the page); play test running.
- Task 4: builder (sonnet) dispatched, base c63bbcc.
- Side tasks: complete (commits 740837a..c63bbcc, review clean; the Lineup hover-card path checked by the reviewer: the back link reads "‹ Lineup"). Minor (deferred): the Lineup test opens the player by hash, not through the hover card; side 2's tests were written after the code; a middle-click on a Home heading opens Stats without the preset; a route with no title would show its raw word.
- Version 29 published (build of c63bbcc): two-season play test clean at 1280 and 390 (overflow 0, raw ids 0, errors []), old saves load; controller's browser check of the new parts at both widths (Home heading links set team and sort; back link reads Lineup / Roster; career table with Career row; no undefined or NaN). Replies posted in threads 106a95da and b4e94f71.
- Task 4: builder DONE_WITH_CONCERNS, commit 3ff0b75. league 277, game 410, typecheck clean. All eight award rows in on the starting weights (Hart 100%, goalie Hart 0%, Norris 100%, Vezina 93.3%, Calder 96.7%, Smythe 90%, Selke 100%, DefD 100%); size row 58 KB a season; only the dressed-overall row out (known). careers.test.ts "differs only in the new fields" now also strips `awards` (rookie classes differ with real bases: accepted). Reviewer (sonnet) dispatched on review-c63bbcc..3ff0b75-code.diff.
- Ruling C.2: the Calder's defenceman factor goes from 1.3 to 1.15 — in seed 1 defencemen won 7 of 9 Calders (real: forwards win about two in three) — to be applied with Task 4's fix round or the next league edit, scorecard re-read — cost if wrong: a tuning number.
- Side task 3 (owner's comment 98e4d002): category headings show their change in number and stars; builder (sonnet) dispatched on side-3-brief.md, base 3ff0b75.
- Task 4: review: spec compliant; 1 Important (the Calder's defenceman multiplier is written as a position swap and a ratio; reading to confirm). Controller's reading: raw points score × calder.defence for a defenceman, no Lindsay factor; with ruling C.2 the factor is 1.15. Task 4: minor (deferred): thin content tests for Norris, Vezina, Selke, Byng, defD, Lindsay and the teams; short teams returned silently; the Hart lean applies to goalies; no save round-trip test for awards.
- Task 4: fix round 1 waits for the side-3 builder (one builder at a time); it resumes the Task 4 builder (145k tokens used).
- Side task 3: builder DONE (commit 685eaea; category-trend.test.ts 7 passed; apps/game 417/417; typecheck, build clean; screenshots in side-3-evidence/). Review diff review-side3-3ff0b75..685eaea.diff.
- Side task 3: review (a9f10fab36cd15064) -> Needs fixes: 1 Important (old category number not grey: `.rgroup h2 .num` beats `.was`), 3 Minor. Saved side-3-review.md. Fix round 1 waits for the Task 4 builder to finish (one builder at a time).
- Side task 3: minor (deferred): rating() doc comment sits above starMark; groupNumber duplicates rating() markup; no DOM test for a fallen category.
- Task 4: fix round 1 dispatched (resumed builder a1bb52c026ed6c396): explicit Calder formula, calder.defence 1.3 -> 1.15 (Ruling C.2).
- Task 4: fix round 1 builder DONE (commit 21477ba: explicit `calderS`, calder.defence 1.15; awards tests 15/15, league 279/279, game 417/417, typecheck clean; scorecard: only known dressed-overall row out, eight award rows in, Calder 24-or-younger 96.7%; Calder winners over 30 seasons: 16 F, 12 D, 2 G). Scoped re-review dispatched (diff review-task4-fix1-3ff0b75..21477ba.diff).
- Side task 3: fix round 1 dispatched (resumed builder a03d859ab0661e4b4): grey old number + test that fails on today's code, fallen-category page test, doc comment back above rating().
- Task 4: fix round 1/5 (1 addressed, 0 open — Calder formula explicit, defence 1.15; commits 3ff0b75..21477ba). Scoped re-review (a9183f4fba9e74a9f): Fix verified.
- Task 4: minor (deferred): comments at awards.ts:20 and tuning.ts ~151 still describe the Calder as "a forward's Lindsay score, a defenceman's times defence"; say "points + goals x weight".
- Task 4: complete (commits 3ff0b75, 21477ba; review clean after fix round 1).
- Task 5: waits for the side-3 fix builder (one builder at a time).
- Side task 3: fix round 1 builder DONE (commit 1d52c03; category-trend red 1 failed/8 passed then green; apps/game 419/419; typecheck, build clean; screenshots retaken). Scoped re-review dispatched (a20938e0769aee58d; diff review-side3-fix1-685eaea..1d52c03.diff).
- Version 30 built at 1d52c03 (2,166 KB), smoke clean, play test running (playall30.out).
- Task 5: dispatched (builder sonnet, BASE 1d52c03). Rulings in dispatch: season label as the Seasons table; All-Star/All-Rookie labels "All-Star Team"/"All-Rookie Team"; Presidents' Trophy off-season page only; order newest first, AwardKey order, then All-Star, then All-Rookie; Awards section after the Seasons table.
- Side task 3: fix round 1/5 (1 addressed, 0 open — old category number grey; commits 685eaea..1d52c03). Scoped re-review (a20938e0769aee58d): Fix verified.
- Side task 3: minor (deferred): grey test is a text check of index.html rules (breaks loudly if reformatted; resolves index.html from process.cwd()); fallen-category test's mark check is skipped if Shooting loses no stars.
- Side task 3: complete (commits 685eaea, 1d52c03; review clean after fix round 1).
- Version 30 published (build of 1d52c03): play tests clean at 1280 and 390 (two seasons, no overflow, no raw ids, no errors), old-save check clean. Replied "Live now (Version 30)" in thread 98e4d002.
- Task 5: builder DONE_WITH_CONCERNS (commit c18855a; apps/game 40 files / 427 tests; typecheck, build clean; no pin moved; boot.test.ts off-season section order now starts with 'Awards'). Concerns are observations: added `winners` count per award (Jennings has several) and `position` on picks; Presidents' row not marked as the user's team; finalist line a few px left of the winner line. Controller looked at the four screenshots: reads right; finalist line offset ~15 px at 1280; All-Star lists lack air between them at 390. Review dispatched (diff review-task5-1d52c03..c18855a.diff).
- Task 6: dispatched (builder sonnet, BASE c18855a). Rulings in dispatch: season = first year; shared award one entry per winner; nhlId null only for awards; team text as the service gives it; regular season only, best 25, deterministic ties; stop at 2025-26; report size, flag if over 150 KB.
- Task 5: review (afe167d4be2a7709e) -> Needs fixes: 2 Important (no gap between stacked All-Star/All-Rookie lists at 390; finalist line misaligned with winner line), 6 Minor, 1 cannot-verify (the `mine` mark). Saved task-5-review.md. Fix round 1 waits for the Task 6 builder.
- Task 5: cannot-verify resolved by the controller: `.aw-man.mine` (index.html:627) uses var(--accent), the same colour as `table.data tr.mine` (221) and `.r.mine` (276). Not a gap.
- Task 6: builder DONE (commit f91dd0f; data 98/98, league 280/280, typecheck clean; records.json 93,883 bytes; 107 cups, 40 presidents, 827 award winners, no null nhlId). Review dispatched (diff review-task6-c18855a..f91dd0f-code.diff; reviewer also reads the built file).
- Task 5: fix round 1 dispatched (resumed builder aedddbb1641062ca4): 2 Important (list spacing at 390, finalist alignment) + minors (Jennings winners in one row, empty rule, real "club" check, Presidents' mine mark).
- Task 6: review (a4ff04e9dccaf3ebb) -> Approved, 5 Minor. Saved task-6-review.md.
- Ruling C.3: player-award team names stay as the service gives them (one current name per team id); the Records page (Task 7) strips a trailing " (YYYY)" from a team name when it shows it — the service gives only a team id per award row, so the name of that season is not on offer; a fan may see "Anaheim Ducks" for 1998 — cost if wrong: a later build step mapping (team id, season) to the old name.
- Task 6: minor (deferred): no test pins the shared-award pair or the post-2025 filter in buildRecords; `through`/LAST_SEASON literals; career PIM leader reads 3971 (service) against 3,966 elsewhere.
- Task 6: complete (commit f91dd0f, review clean).
- Task 7: waits for the Task 5 fix builder.
- Task 5: fix round 1 builder DONE_WITH_CONCERNS (commit ff191d4; apps/game 427/427; typecheck, build clean; concern: new assertions not seen red, they check the new shape). Controller looked at the retaken 1280 screenshot: names aligned, Jennings in one row, Presidents' row fine. Scoped re-review dispatched (adc0ef25c8910b9f2; diff review-task5-fix1-c18855a..ff191d4.diff).
- Version 31 built at ff191d4 (2,172.5 KB), smoke clean, play test running (playall31.out).
- Task 5: fix round 1/5 (7 addressed, 0 open — list spacing, finalist alignment, Jennings one row, empty rule, real "club" check, Presidents' mine mark, shared helper; commits c18855a..ff191d4). Scoped re-review (adc0ef25c8910b9f2): Fix verified.
- Task 5: complete (commits c18855a, ff191d4; review clean after fix round 1).
- Task 5: minor (deferred): `as never` casts in award-words.test.ts fixtures.
- Task 7: dispatched (builder sonnet, BASE ff191d4). Rulings in dispatch: season text "1985-86"; C.3 strip trailing " (YYYY)"; stat/tab/switch labels; picker = 12 awards in AwardKey order + Presidents' Trophy; ties: real before sim, earlier season, name; career total = real file lines + st.careers lines, once; sim rows in accent; old save shows real lists; real past awards on the player page below the save's.
- Version 31 published (build of ff191d4): play tests clean at 1280 and 390 (two seasons; off-season shows Awards, All-Star First/Second, All-Rookie; no overflow, no raw ids, no errors), old-save check clean.
- Task 7: builder DONE_WITH_CONCERNS (commits 0d1d97b, b163895; apps/game 42 files / 441 tests; typecheck clean; page 2,270 KB). Concerns: tests written after the code (mutation evidence: 6 of 11 red); rail.test.ts counts moved for the new nav entry (9->10, 8->9, 5->6) and "Records" left its forbidden-words list; top-25 man without a careers-file entry uses the records file's value plus sim lines. Controller looked at closed-records-season-1280, closed-champions-390, closed-awards-hart-1280: read right. Review dispatched (diff review-task7-ff191d4..b163895-code.diff).
- Task 7: review (af5c591a70de59b14) -> Approved, Minor only. Saved task-7-review.md.
- Task 7: cannot-verify resolved by the controller in a real browser on the build of b163895 (scratchpad new32.cjs, 1280 and 390): three tabs render (107 champions, 13 awards in the picker, six lists of ten on both switches), overflow 0 everywhere, a name in the lists opens the player page and its back link reads "‹ Records" -> #/records/records, McDavid's page lists his real awards, no "undefined"/"NaN"/"club", no page errors. Season in progress: lines are written only at close (accepted).
- Task 7: minor (deferred): top-25 man absent from the careers file untested; shared real award year order flips on reverse; module-level `last` in ui/records.ts leaks between tests; Presidents' columns branch; panels' column widths ragged; tests were written after the code (mutation evidence only).
- Task 7: complete (commits 0d1d97b, b163895; review clean).
- Version 32 built at b163895 (2,270 KB), smoke clean, play test running (playall32.out).
- Final whole-branch review dispatched (opus; diff review-final-33e0152..b163895-code.diff, 22 commits, base 33e0152 = end of the Deking plan).
- Version 32 published (build of b163895): play tests clean at 1280 and 390 (two seasons, no overflow, no raw ids, no errors), old-save check clean, Records page checked in a real browser (new32.cjs).
- Final review (a6a5b353ac092fd54, opus) -> ready with fixes: 2 Important (retired man's back link hardcoded Home; old save past season 1 gets a wrong Calder/All-Rookie class at its first close), 2 Minor, 1 deferred minor to fix (stale Calder comments). Saved final-review.md. One fix wave dispatched (fresh sonnet, FIX_BASE b163895).
- Final fix wave: fixer DONE_WITH_CONCERNS (commits 76a8a0c, c291384; league 282/282, game 445/445, typecheck and build clean; scorecard award rows unchanged, only the known dressed-overall row out; no pin moved). F1 retired back link reads app.from; F2 `withCareers` adds sim games recovered from gamesBefore for a save without careers; F3 id fallback (all digits); F4 comments; F5 check clean (107 retired men at 390: overflow 0). Concern: the fixer ran `git stash` once by mistake and popped it; controller checked: tree clean, the older engine-round-2 stash intact. Scoped re-review dispatched (diff review-finalfix-b163895..c291384.diff).
- Version 33 built at c291384 (2,271 KB), smoke clean, play test running (playall33.out).
- Final fix wave: scoped re-review (a7c265d294cc33411) -> Fix wave verified (F1-F4 fixed, F5 evidence holds, nothing weakened, no residual findings).
- Plan complete: Tasks 1-7 and side tasks 1-3 done; final review clean after one fix wave (commits 76a8a0c, c291384).
- Version 33 published (build of c291384): play tests clean at 1280 and 390, old-save check clean, Records check clean (new32.cjs).
- Owner's artifact comment (thread c95cd549, at the Home "Save %" board): "Add rookie scoring as well" -> side task 4 (brief side-4-brief.md): "Rookie scoring" board on Home, "Rookies" filter on Stats, `isRookie` exported from the league. Replied in thread. Builder dispatched (sonnet, BASE c291384).
- Owner's artifact comment (thread 98e4d002, second request): the category star change is drawn in the stars (green gained, red lost), no "▲ ½" mark -> side task 5 (brief side-5-brief.md). Replied in thread. Waits for the side-4 builder.
- Side task 4: builder DONE_WITH_CONCERNS (commit e1b702a; league 283, game 452, typecheck and build clean; no pin moved). Choices: off-season shows the class as it stood before the closed season; retired men left out; "#" with Rookies on is the place among rookies. Controller looked at home-1280.png: fifth board "Rookie scoring" reads right. Review dispatched (diff review-side4-c291384..e1b702a.diff).
- Version 34 built at e1b702a (2,273 KB), smoke clean, play test running (playall34.out).
- Side task 5: dispatched (builder sonnet, BASE e1b702a).
- Owner's artifact comment (thread 5597b0de, Stats page): "Add a way to sort by rookies as well" -> already covered by side task 4's "Rookies" checkbox; replied in thread.
- Side task 4: review (af90bba1e617fa588) -> Approved, Minor only: `isRookie` is the Calder's rule verbatim; in-season class equals the Calder's class; off-season correction exact on the careerBase path.
- Side task 4: minor (deferred): rookie-class.ts:137 gamesBefore fallback takes back regular games only (playoff games stay; only for a man with no careerBase entry); rookies who retire at the close drop from the off-season class; rookie-board.test.ts:335 `rows.length >= 0` is always true; the checkbox test leaves module-level `last` set; "#" with Rookies on is the place among rookies.
- Side task 4: complete (commit e1b702a, review clean).
- Version 34 published (build of e1b702a): play tests clean at 1280 and 390, old-save check clean. Replied "Live now (Version 34)" in threads c95cd549 and 5597b0de.
- Side task 5: builder DONE (commit 6e34c55; category tests red 8 failed/6 passed then green; game 457/457; typecheck and build clean). `stars()` takes an optional `change`; `starMark`/`.smark` removed. Controller looked at gained-close.png and lost-close.png: the gained half is green, the lost half red, in place. Review dispatched (diff review-side5-e1b702a..6e34c55.diff).
- Version 35 built at 6e34c55 (2,273 KB), smoke clean, play test running (playall35.out).
- Side task 5: review (a2f6fdc869b3262c6) -> Approved, Minor only: half-unit arithmetic right for every example and multi-star moves; `stars()` without a change unchanged; label right.
- Side task 5: minor (deferred): the "unchanged equals today" tests compare stars() with stars() (no literal pin); "½ stars" label at 0.5; the stars row has no hover title.
- Side task 5: complete (commit 6e34c55, review clean).
- Version 35 published (build of 6e34c55): play tests clean at 1280 and 390, old-save check clean. Replied "Live now (Version 35)" in thread 98e4d002.
- Owner's artifact comment (thread 114f50c3, Home "Goals" board): boards swipe between league and the user's team -> side task 6 (brief side-6-brief.md). Replied in thread. Builder dispatched (sonnet, BASE 6e34c55).
- Side task 6: builder DONE_WITH_CONCERNS, commit 1bebac7 (game 468, typecheck clean, page 2,277 KB). Controller looked at the 1280 and 390 screenshots: team pages, dots, arrows at 1280 only.
- Side task 6: review (a2e06e87442c1dda5) -> Approved, Minor only.
- Side task 6: minor (deferred): a dead replaceChildren line; scroll ignored up to 700 ms after an arrow click; dead __ls cleanup and a shared boardMemo in tests; no test of the team Save % fallback or an empty team rookie list; heading change not announced to screen readers.
- Side task 6: complete (commit 1bebac7, review clean).
- Version 36 published (build of 1bebac7): play tests clean at 1280 and 390, old-save check clean. Replied "Live now (Version 36)" in thread 114f50c3.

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

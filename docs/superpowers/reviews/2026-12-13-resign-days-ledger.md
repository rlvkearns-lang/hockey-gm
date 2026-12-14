# SDD ledger — plan: docs/superpowers/plans/2026-12-13-resign-days-and-talks.md

Owner's request of 2026-12-13 (re-signing over a few days, talking to them, visual boxes). Spec: docs/superpowers/specs/2026-12-13-resign-days-and-talks-design.md. Runs between Tasks 3 and 4 of the trades plan (ledger .superpowers/sdd/2026-12-08-trades/progress.md). Branch `season`.

## Pre-flight
- Spec 1 (days) ↔ Task 1: agree. Spec 2 (talks) ↔ Tasks 1, 2: agree; the plan drops the want "a short deal" (nothing would read it) and gives "term" two effects (a short deal counts twice; a clause is worth 1.5x). Ruling R.1: four wants — cost if wrong: young men who want a bridge deal are not modelled.
- Spec 3 (visual) ↔ Task 3: agree.
- Ruling R.2: contracts-stage tests that fail only because the window now has five steps, or that test the old three-refusals lock, may be edited minimally by the builder and listed (bars of my earlier plan) — cost if wrong: a behaviour the old test guarded goes unseen; the reviewer checks each edit.
- Ruling R.3: computer teams give no clauses on new deals in this plan (left to the trades stage) — cost if wrong: clauses thin out of the league over the seasons until then.

## Tasks
- Task 1: dispatched (BASE dfb1ff0, builder sonnet), beside the trades Task 3 reviewer.
- Task 1: built a152040 (DONE_WITH_CONCERNS: league 50 files / 731; page 78 / 774; typecheck clean; the one-step comparison exactly equal on seeds 3, 5, 8). Edited: three league test files (skipResign; loops 11 to 15), five market-gm tests rewritten (two for the three-refusals rule, three broken by design), worker.ts marketNext out of 'resign' calls skipResign until Task 2. Review dispatched (sonnet).
- Task 1 review (task-1-review.md): spec ❌ (a thinking offer to a restricted man holds its dollars twice in `gmStanding`), quality changes needed; no Critical; 1 Important; Minors: two rewritten tests weaker than their names, the day-3 save test could assert more, a cold man keeps a counter he will not honour, a thinking yes is dated the offer's day, a circular import (left), `clampMood` twice, `resignWorth` exported. Every existing-test edit judged within the allowance or forced by the brief; no bar moved. The close equals the one-step close by construction. `age + 1` in `mayClause` is right.
- Ruling R.4: a man who turns cold or breaks off has no counter (it is dropped) — a counter he will not honour reads as a bug.
- Ruling R.5: a thinking man's yes is dated the morning he answers (the offer's day + 1, at most the last day); the stream label keeps the offer's day.
- Task 1 fix round 1 waits for the trades Task 3 fix builder (never two builders at once).
- Task 1 fix round 1 sent to the builder (the double-held restricted man, R.4, R.5, test tightening, one clampMood, resignWorth unexported).
- Task 1 fix round 1: 2d7e3cc (league 50 files / 739; page 78 / 774; typecheck clean). Scoped re-review dispatched (review-task1-fix1.diff).
- Task 2: dispatched (BASE 2d7e3cc, builder sonnet), beside the Task 1 re-review.
- Task 1 fix round 1 re-review (task-1-fix1-review.md): all 5 addressed, no new Critical or Important; Minors left for the final review.
- Task 1: complete (commits dfb1ff0..2d7e3cc, review clean)
- Task 2: builder DONE_WITH_CONCERNS at 2fbe336 (page 79 files / 795; typecheck clean; build 3.19 MB). Concerns: view tests written after the code; offer form always visible; no browser layout check; Asks shows base ask with percent; band reads Summer over Re-signing · Day n of 5. Reviewer dispatched.
- Task 2 review (task-2-review.md): spec ✅ (layout at 1280 / 390 could not be judged from the diff), quality needs fixes: 0 Critical, 1 Important (sorting the expiring table with a Talk panel open drops the panel and leaves the offer form hidden), 4 Minor.
- Controller's play test of 2fbe336 (playall4, two seasons at 1280 and 390 plus the old save): no overflow, no raw ids, no errors, five days walk through. Screenshots: at 1280 the Offer button is cut off on rows that have the clause select; the wants chips stack one over the other.
- Ruling: R.6 the Asks cell shows the ask after the talks (base ask × ease) and the offer form is prefilled with it; the ▼/▲ percent stays as the mark; the reservation stays hidden — "$6.0M ▼ 3%" read as if 3% were still to come off — if wrong: one cell's figure.
- Ruling: R.7 the offer form stays in the row while the Talk panel is open (the panel is its own row; the brief's "opening one closes the other" is dropped) — less code, nothing hidden by a sort — if wrong: a busier row.
- Task 2: minor (deferred): views-resign tests were written after the view code (coverage sound).
- Task 2 fix round 1 sent to the builder: the Important, the two layout faults, R.6, R.7, the filler assertions.
- Task 2: fix round 1/5 (6 addressed, 0 open — sort keeps the Talk panel, form always shown (R.7), fits at 1280 (992 = 992), wants on one line, ask after talks (R.6), filler removed; commits 2fbe336..ef78fba). Re-review task-2-fix1-review.md: all addressed, no new Critical or Important. Page 79 files / 796; typecheck clean.
- Task 2: complete (commits 2d7e3cc..ef78fba, review clean)
- Task 3: dispatched (BASE ef78fba, builder sonnet).
- Scorecard after Tasks 1-2 (3 seeds x 10 seasons, market on): the market rows read as the contracts stage recorded them (arriving 68.5 / 71.4 / 68.5, rounds 4 to 7 5.8 / 6.7 / 4.2, changes of team 75.1 / 73.2 / 76.6, 20 best by day 2 15.4 / 15.1 / 15.5, mean years 2.90 / 2.91 / 2.91, lower-limit and payroll rows OUT as before, riding on the owner's E(i) answer). Output kept in the scratchpad (scorecard-resign.out).
- Task 3: builder DONE_WITH_CONCERNS at 41f8412 (page 80 files / 807; typecheck clean; builds). 1280: both tables 992 / 992, rows 46 px, one line of controls; 390: tables scroll in their own containers, page overflow 0. Concerns: FA table gained a Status column of UFA boxes; totals include dead money; the separate Dead money table folded into the Contracts table's foot; season heads keep full labels. Reviewer dispatched.
- Task 3 review (task-3-review.md): spec ✅, quality approved; 0 Critical, 0 Important, 5 Minor. The builder's four choices (FA Status column of boxes, totals with dead money, dead rows in the table's foot, full season heads) judged not defects.
- Task 3: minor (deferred): the total-row test partly checks its own stub; stale header comment in ui/contracts.ts; the 390 test checks CSS text not widths; the dead-money view drops `through`; a letter-spacing note.
- Controller's play test of 41f8412 (two seasons at 1280 and 390, old save): no overflow, no raw ids, no errors. Screenshot: the money input clips its last digit ("2.825" reads "2.82") → fix round 1 sent to the builder.
- Task 3 fix round 1: 6e44a37 (CSS only: money input 62px, spinners hidden, cell side padding 2px; browser: input 56 / 56 with "11.625", table 992 / 992 at 1280, rows 46 px). Scoped re-review dispatched (review-task3-fix1.diff).
- Final whole-plan review dispatched (opus; review-final.diff, dfb1ff0..6e44a37, packages and apps; trade fix 2a7598e and docs named out of scope).
- Task 3: fix round 1/5 (1 addressed, 0 open — money input shows six characters; commits 41f8412..6e44a37). Re-review task-3-fix1-review.md: addressed, no new Critical or Important.
- Task 3: complete (commits ef78fba..6e44a37, review clean)
- Final review (final-review.md, opus): ready after fixes; 0 Critical, 2 Important (the page's Held / Space ignore a thinking offer; a refused man's counter ignores the talks), 5 Minor. Deferred Minors triaged: none must be fixed.
- Ruling: R.8 "Last offer" cannot be said to a man who is thinking (refused with `He is thinking`, the button is off) — he has an offer in hand already — if wrong: one button.
- Final fix wave dispatched (one subagent, sonnet, BASE 6e44a37): the two Importants, R.8, the clause as a badge on a thinking or signed answer, the stale header comment, the unused CSS rule, the empty ternary in the total-row test.
- Final fix wave: 28c5e33 (league 50 files / 741, page 80 / 810, typecheck clean, builds, pins unedited). A gmHeld counts a thinking offer (trade cap reads it too); B askAfterTalks used by the counter and the Asks cell; C R.8; D clause badge on thinking / signed (ExpiringRow.signedClause); E tidies. One existing league test edited ("last offer: taken when close and open" now waits a day after the thinking no, per R.8). Scoped re-review dispatched.
- Final fix wave re-review (final-fix-review.md): A to E all addressed; trade cap holds thinking dollars once; the edited test not weakened; computer teams' signings untouched; no double count; no new Critical or Important.
- Plan complete: Tasks 1 to 3 and the final review (commits dfb1ff0..28c5e33). Workspace kept (owner's rule).

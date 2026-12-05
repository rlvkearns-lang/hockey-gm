# Attribute changes: rulings and what is carried forward

Branch `attributes-shots-handeye` (850058c..e543098). Whole-branch review: `attributes-final-review.md`. One fix wave (0e21a8d..e543098), re-reviewed: ready to build on.

## Rulings (Claude's calls, for the owner)

- **A1.1 / A2.1 / A3.1.** The red tests that appeared when the generated rosters changed were not tuned away and no bar was moved. They are listed in `packages/engine/test/KNOWN-RED.md` and re-read in the re-tune that opens the penalties round.
- **AF.1.** One fix wave after the final review: point-shot passes, one-timers and screened shots are now valued the way they are played (I1, I2, I3), plus small tidy-ups (M1, M2, M8, M10, M11, M7). The design's "else wrist" rule is replaced by "the kind of shot that would be taken".
- **AF.2.** The Tip valuation test written in Task 3 was rewritten in the fix wave, because it pinned the rule the review found wrong. It is a test this plan introduced.
- **AF.3.** The one puck jump in 600 games (a won poke check at the crease hands over a puck 1.24 m from the blade, bar 1.2 m) is not caused by this branch; it is carried as its own fix.

## State at e543098

- Scorecard, 300 games: 64 of 66 in band. Out: shot attempts per offensive-zone possession (known), puck jumps per game 0.003.
- Fast suite: 11 red of 815 (6 carried, 5 new). Slow suite last run at 0e21a8d: 17 red of 46; not run after the fix wave.

## Carried to the start of the penalties round (with the list in `contact-and-flow-rulings.md`)

Before real players are rated:
1. N1: the screened-shot lift does not skip a screener who is tied up or leaving, and counts one net-front man where play gives every attacker in range a try.
2. N2 / N3: run the new screener tip-chance cohort in `valuation-fit.ts` (and give it the tie, as the planner uses); the lift below average hand-eye is a straight-line guess from one measured point.
3. M9: generated goalies get durability about 20; fix before injuries read it.
4. Certainty tests: check on team pairs 7 to 12 at 850058c and at the head, to tell noise from a real shift.

At the re-tune:
5. Puck hand-over after a won poke check: put the puck on the winner's blade.
6. M3: `hardClearOutlook` does not skip men who are leaving or steered by a contest.
7. N4: say in the comment and design that the one-timer conversion is exact only at 10 m, unpressured.
8. M12: hand-eye moves the catch of a hard pass by at most about ±0.024, because passes arrive capped at 16 m/s. Owner to say if he wants more.
9. M6: the parked viewer's tests (8 red of 211) were never baselined.
10. M4, M5: two weak tests (exact float match; the four-badge cap).
11. Run the slow suite and give the puck-jump red its row in KNOWN-RED.md.

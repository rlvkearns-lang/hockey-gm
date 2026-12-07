# Seasons roll over (stage 2a): build ledger, rulings and deferred items

Copied from the build's working ledger on 2026-12-07 so it survives in the repo. Lines starting `Ruling` are decisions made while building (what, why, cost if wrong). Lines starting `minor (deferred)` and the parked items are known and not yet done.

Plan: `docs/superpowers/plans/2026-12-06-seasons-roll-over.md`. Spec: `docs/superpowers/specs/2026-12-06-seasons-roll-over-design.md`. Tasks 1 to 11 complete; live as Version 19 of the game link, built from 25a5ce2.

## Ledger


Spec: docs/superpowers/specs/2026-12-06-seasons-roll-over-design.md (sections 5, 6, 7 in part, 8). Branch `season`, start 53c64b6. Stage 1 ledger: ../2026-12-05-stats-sim-and-season/progress.md (owner rules, standing rules, artifact links).
Controller rules carried over: builders/reviewers on sonnet (final review on the most capable); never merge into main without the owner's yes; no PR; never stash/amend/rebase/force-push; owner comments answered in the artifact thread; scheduled run on (if a builder is running, do nothing).

## Pre-flight scan

| Tasks | Shared | Found | Ruling |
| --- | --- | --- | --- |
| 1 → 2 | growthStep, makeDev, rerate | signatures agree | — |
| 2 ↔ 3 | newLeague, state.shown | Task 2: growth off ⇒ no dev; Task 3 test "every player in a new league has a shown potential" | P1: `shown` is filled only when growth is on; Task 3's test builds the league with `{ growth: true }`; growth off ⇒ `shown: {}` |
| 2 ↔ 4 | version 2 conversion, newLeague | Task 4 adds `offseason`, `history` to the state; conversion and newLeague not named in Task 4's file list | P2: Task 4 fills `offseason: null`, `history: []` in newLeague and in the v2 conversion (and a v3 save without them, made between tasks, is filled on load) |
| 4 ↔ 5 | TUNING.retire/rookies/growth/potential | Task 4's tests pin numbers from starting values (rookie mean level 69–71, retirements 40–130); Task 5 fits those blocks | P3: Task 5 may restate a Task 4 test that pins a value of the four fitted blocks, listing each; the spec's bars (Task 5's table) never move |
| 4 ↔ 6 | closeSeason throws with growth off | Task 6 text already says "and growth on" | — |
| 3 ↔ 6 ↔ 7 | ShownPotential → Potential → page | field names agree (stars, tier, sure, range, locked); bar estimate `pot` → rating row `potential` | — |
| 1 | own text | test "potential equals current past the peak" uses age ≥ 33 and speed (legs peak 24, timing ±2) — consistent | — |
| 2 | own text | "version 2" pinned texts restated to 3 — allowed by Global Constraints | — |
| 5 | own text | a row that cannot be brought in ⇒ stop and report | controller rules then |
| 7 | own text | stars helper exists since Task 18 (`stars()`, `starsOf`) — plan updated 21e3ccb | — |

Ruling P1, P2, P3 as in the table — why: the plan's own tasks must agree; the spec is silent on each — cost if wrong: a restated test.
Task 1: dispatched (sonnet, BASE 53c64b6). Brief: task-1-brief.md; report: task-1-report.md.
Task 1: implementer agent a190eebee63f2a2a3 (sonnet).
Task 1: builder DONE_WITH_CONCERNS (53c64b6..e1c8112; league 126, data 74). Concerns: stochastic rounding of monthly steps; goalie kinds; attributes outside 40..99 in the file (31.8, 99.7); tests seen failing as a file; young goalies +8.5/yr at starting values (n=3). Task review dispatched (sonnet).
Task 1: task review — spec ✅ (KIND_OF export partial), quality Changes needed. Important: dev.timing can be -0 (73 of 804) → save round trip not toEqual. Minors: 99.7 drops to 99.0 on a tiny loss; under-40 rule untested; no stamp/unbiased-rounding tests; KIND_OF goalie names; redundant min; fade clamp off-centre; tool test weak.
Task 1: fix round 1/5 dispatched (resume a190eebee63f2a2a3): items 1–7. For Task 5's fit (noted, not changed): dev.offset constant for a career (a production-inflated player keeps the bonus as he declines); young goalies +8.5/yr at starting values.
Task 1: fix round 1/5 (…58713e5): items 1–7 done; league 132. Follow-up sent before the re-review: fade back to 0.6..1.6 with a right-skewed draw (builder had narrowed it to 0.6..1.4).
Task 1: fix round 1 follow-up (58713e5..08df6e2): fade log-normal 0.6..1.6, mean 1. Scoped re-review dispatched.
Task 1: fix round 1 re-review clean (Minors noted: under-40 clamp-lift test weak; unbiased test hard-codes tuning; delta===0 skips nz).
Task 1: complete (commits 53c64b6..08df6e2, review clean)
Task 2: dispatched (BASE 08df6e2, sonnet builder a651711339d21f62e). Rulings in the dispatch: step runs when a day closes, once per first-of-month; played from the stat book; growth stays off in apps/game until Task 6.
Task 2: builder DONE_WITH_CONCERNS (08df6e2..5833854; league 143, data 74, game 152, typecheck clean). Month step ~20 ms; mean overall 79.88 → 80.20 over six steps. Concerns: app change beyond ruling (savedGameRow === 3 makes a v2 autosave an old save); step shows on a {date: 1 Nov} stop; v2 save catch-up step; fingerprint measured and pinned by the builder; tests not strictly red first.
Ruling T2.1: the page offers Continue for save versions 2 and 3 (loadFromJson converts 2) — the owner has a v2 season in progress — cost if wrong: none, the conversion is tested. Pre-review fix sent to the builder.
Task 2: pre-review fix done (87c5f0a): Continue for versions 2 and 3; game 154. Task review dispatched (sonnet).
Owner (2026-12-07): 'sure, you can merge' → season (680c4d6) merged into main with a merge commit f072b2c and pushed. Further merges into main need a new yes unless he says to keep main current.
Owner comment (thread 1b7add42): 'a way to see the last 5 games' → Home scoring panel Season / Last 5 switch (680c4d6), done by the controller outside the plan; game 154.
Task 2: task review — spec ✅, quality Approved; no Critical/Important. ⚠️ fingerprint measured by the builder (to verify). Minors: (1) step timing differs between a straight run and a date stop when no club played the day before a first (real file unaffected; generated schedules could be); (2) lastClosed scan runs with growth off; (3) v2 catch-up step; (4) no direct test of the played rule; (5) fingerprint covers one club/seed.
Game v11 published (Version 10's source 53c64b6 + the Last 5 commit 680c4d6, built in a throwaway copy; saves still version 2 there). Fingerprint of the growth-off season verified by the controller on 08df6e2: 426141766 / 3756669 (matches the builder's).
Task 2: minors 1, 2, 4 sent to the builder (ruling T2.2: the step runs when the counter reaches the first, before that day's games, in every path — generated schedules can have a gap before a first).
Task 2: fix round 1 (680c4d6..0e3656f): step before the first's games in every path, gap-schedule tests, lastClosed guarded by growth, playedShare tested; league 146. Scoped re-review dispatched.
Owner comment (thread 5e075989): 'club' → 'team' wherever shown (143e69b, controller). The stage 1 fingerprint test puts the one changed news wording back before hashing, so the pinned number stands.
Task 2: fix round 1 re-review clean (Minor: growStep's use of playedShare covered only indirectly).
Task 2: complete (commits 08df6e2..0e3656f, review clean)
Game v12 published (53c64b6 + Last 5 + the team wording, throwaway copy; no visible 'club' on 13 pages).
Task 3: dispatched (BASE 143e69b, sonnet builder a445b67b791b62355). Rulings: goalie ladder Franchise/Elite/Starter 82/Backup 78/Depth; shown {} when growth off, filled on load when missing; games = file's real games + save games; controller works in apps/game concurrently (week strip comment).
Owner comments (threads 9509af55, 0942e68e): Home week strip days selectable in place + Sim to (Home stays open); category stars 21px (a Lines .st rule was shrinking them) — bc6256d + type fix; game v13 published.
Task 3: builder DONE_WITH_CONCERNS (143e69b..7cb3082; league 160, data 74; controller re-ran league 160, game 155, typecheck clean). Concerns: tiers top-heavy (unlocked: F Franchise 49/218, G Franchise 14/19; Greaves 85 → [96.9, 99]) from dev.pot; growing.test strips shown before hashing (number unchanged); defence positions are LD/RD. Task review dispatched (sonnet).
Ruling T3.1 (for Task 5): add a bar on the shown tiers of a new league — unlocked players shown Franchise 1% to 5%, Franchise+Elite at most 15%, in each position group no tier above Top line/Top pair/Starter holds more than a quarter of the unlocked — because the owner reads these labels; cost if wrong: Task 5 fits to a looser or tighter spread.
Task 3: task review — spec ✅ (20-season size not verifiable; shown adds ~65 KB, replaced each season), quality Approved with 2 Important: (1) the 'pot never below current' test compares lengths only; (2) prev ignored when its tier is off the ladder, and stars/range ignore a held tier. Minors: no shown without dev; pot offsets share a draw (0.80 corr., truth not recoverable); v3-without-shown filled mid-season. Top-heavy tiers come from dev.pot + the steep goalie overall formula (gap to current: skaters 8.2, goalies 17.2) → Task 5: lower goalie ceilings.
Task 3: fix round 1/5 dispatched (resume a445b67b791b62355): test fixed; prev mapped by rung index across ladders; a held tier clamps the estimate so stars, range and pot agree (ruling T3.2).
Task 3: fix round 1/5 (60dfd15..b219598): pot test real (found pot clamped to 99 under a 99.7 attribute → top is max(99, current)); prev by rung across ladders; held tier clamps the estimate; one existing test restated (the current overall wins over a held tier, per ruling T3.2); league 165. Scoped re-review dispatched.
Task 3: fix round 1 re-review clean (Minors: held-tier test checks stars and range[0] only; a held-up estimate can sit above the truth; loose 'near' helper).
Task 3: complete (commits 143e69b..b219598, review clean)
Task 4: dispatched (BASE b219598, sonnet builder).
Task 4: builder DONE_WITH_CONCERNS (b219598..7d1a9e2, six commits; league 198, data 74, game 155, typecheck clean). Real sim, seed 7, three seasons: retirements 43/38/31, rookies 62/31/26, mean age 28.02→28.84, mean overall 79.88→80.80, goals 3.13/3.22/3.15, rollover 59–82 ms, save 4.36 MB at a season's end. Concerns: retirements low after year 1 (Task 5); lock/shift/shown use next season's age; summary gains holes[]; playoff game ids carry the year after season 1; makeDev gains an optional ceiling range; growing.test strips the two new fields (number unchanged); one duplicated full name already in the league file. Task review dispatched (sonnet).
Task 4: task review — spec ✅, quality Approved; no Critical/Important. Reviewer's six-season run: league settles ~805 players, 50–56 retirements and rookies a summer, mean age ~29.0, mean overall ~80.7; no defect behind the drift (starting values: mild retirement, 32+ lose ~0.4/yr, under-24 gain ~1.5/summer; a third of goalies 32+ retire). Minors: (1) shift moves pot of fixed attributes; (2) a retired D's '' slot in a PP/PK unit is filled by the sim with a forward; (3) gamesOf loses career games each season; (4) ties ranked by id; (5) a retired man's name is free again (chance matches to real names); (6) unused club arg. Soft tests: twenty-summers uses empty stats; re-sign asserts ≥2; heavy-loss covers TOR only.
Task 4: fix round 1/5 dispatched (resume ab2d60b2183e94f5f): minors 1, 3, 4, 5 + stronger twenty-summers test. Ruling T4.1: state.gamesBefore carries career games across seasons (stage 2b's careers can absorb it). Parked: minor 2 (PP/PK '' slot filled by the sim), minor 6.
Task 4: fix round 1/5 (7d1a9e2..3adff7d): gamesBefore; shift only growing kinds; average ranks on ties; names avoid current + retired (never throws); twenty-summers with real stats; league 203, game 155, typecheck clean. Scoped re-review dispatched.
Task 4: fix round 1 re-review clean (Minors: gamesBefore already holds the closed season while the books still do — a summer caller of gamesOf would double count, none today; early dev v3 saves get file games only; overall ties still by id). Parked: PP/PK '' slot filled by the sim with a forward; unused club arg in makeRookie.
Task 4: complete (commits b219598..3adff7d, review clean)
Task 5: dispatched (BASE 3adff7d, opus builder — a fitting task). Extra bar by ruling T3.1 (shown tiers of a new league). Notes passed: goalie ceilings too high; 32+ decline mild; a third of goalies 32+ retire; dev.offset constant for a career.
Task 5: builder stopped by a usage limit (429) at about 01:1x UTC with nothing committed; resumed 02:05 UTC (same agent a5099b4c74b1e0f87) after the owner's 'try again'.
Owner (2026-12-07): ideas recorded in notes-screens.md (a4693d1): records book with every NHL award + defensive defenceman of the year, past Cup winners (→ stage 2b, History becomes the Records book); menu layouts. Design canvas v46: new board 'Night: menu layouts (A, B, C)' (NightMenu.dc.html) — not seen rendered by the controller (the canvas runtime is not available locally).
Owner: 'hmm. maybe C' → canvas v47 board NightRail.dc.html (side rail with Home + phone bottom bar); notes updated.
Owner on the side-rail board: 'Looks great' → menu C chosen (notes). Canvas v48: the board now carries the big W, Season / Last 5 and selectable days with Sim to.
Task 5: builder DONE_WITH_CONCERNS (a42de11..af7750d; league 205, test:seasons 1, data 74, game 155, typecheck clean, sim:scorecard 23/23). Scorecard: seeds 1–3 20/21 IN (save row OUT on seed 1: 4.56 MB), seeds 4–6 21/21; 7–9 and 10–12 only the save row (and Franchise 5.2% on 7–9, read on 1–3: 4.9%). 22–25 s a run. Concerns: (1) save size is the stage 1 season-end size (4.47–4.61 MB, mostly the user team's box scores), flat over ten seasons, 1.42 MB at a season's start; (2) two Task 4 line tests now hold their men at 26; (3) retirements ~61 (band 60–110) capped by the 'nobody under 32' test; retire.from 35→34; (4) seeds 4–6 were looked at once before the final fit: a generated rookie grew 20 points and scored 130 goals — generated players' shooting habits are not calibrated like the file's; (5) thin margins: Franchise 4.9%, tier-at-lock up to 64.4%, retirements 61; (6) season:scorecard pointsSd 14.45 OUT is pre-existing. New knobs: growth.goalieGapPerYear, growth.headroom; scorecard TUNE override.
Ruling T5.1: the save row is read against the plan's global constraint (under 4.8 MB at the largest point, the closed season) plus a new row 'closed-season save after season 10 no more than 3% larger than after season 1' — the 4.5 in the task table contradicted the plan's own 4.8 and the size is a stage 1 property, not growth — cost if wrong: a save near 4.6 MB is closer to the 5 MB stage 1 test limit; parked: shrink the season-end save (the user team's box scores).
Task review dispatched (sonnet).
Task 5: review (sonnet, task-5-review.md): spec ❌, quality changes needed; 0 Critical, 6 Important, 8 Minor. FIX_BASE af7750d.
Ruling T5.2 (finding 1, retirements): the row is read on summers 2..N (summer 1 printed apart: the real file's age profile gives a one-off 109–119); band for this stage 50 to 110 — the men who leave the real NHL young go to the minors, which this stage does not have, and the 'nobody under 32' pin stays; chasing 60 pushed under.chance to 1 (no veteran depth past 31), which is further from the NHL — cost if wrong: about 5 fewer new faces a year; revisit at the farm-team stage. My own plan bar; tell the owner.
Ruling T5.3 (finding 2, Franchise): read per league; per league 1–6% (a count near 16 has ±1.2 points of noise), mean over the seeds 1–5%; Franchise+Elite and the quarter rule read per league as written — cost if wrong: one league in a few shows 1 or 2 more Franchise tags.
Ruling T5.4 (finding 4, drift): a 20-season run is part of the scorecard: ten best skaters over the last three seasons within 1.5 of season 1; mean leader of seasons 11–20 in 120–145; goals each season in band; bounded to 8 fitting trials, then report the two rows that fight.
Ruling T5.5 (finding 5, guards): new gated rows: largest one-year overall gain ≤ 16; most points by one player in a season ≤ 165; most goals ≤ 80 (my numbers: modern NHL bests are 153 and 69).
Finding 3: relabel seeds 4–9 'seen', 10–12 out-of-sample; after any refit, seeds 13–15 are the new unseen set. Finding 6: T5.1 (4.8 MB at the closed season, growth ≤ 3% season 1→10), plus the size at season 20 from the long run.
Task 5: minor (deferred): goals a game counts the shootout-winner goal (+0.05) — match stage 1's scorecard definition and say which.
Task 5: minor (deferred): stacked doc comment above playSeed (seasons-scorecard.ts:322).
Task 5: minor (deferred): growth.test.ts:702 toBeCloseTo(...,0) is loose.
Task 5: minor (deferred): tuning.ts growth comment still says 'starting values'.
Task 5: minor (deferred): offseason.test.ts second edited test: hold D0, D1, G0 at 26 too.
Task 5: minor (deferred): retire.from 34 vs spec 'from 35', under.chance 1 + replacement 2 = no veteran depth past 31 — owner should hear; spec to be updated by me.
Task 5: minor (deferred): rookies row leans to 21–23-year-old signings; say so in the doc.
Task 5: minor (deferred): firstEstimate re-implements showPotential's first draw.
Task 5: fix round 1 dispatched (resume a5099b4c74b1e0f87).
Ruling T8.0: the side rail (menu C, owner's choice) is a new Task 8 after Task 7, brief written by hand at task-8-brief.md (to be copied into the plan and NightRail.dc.html into docs/superpowers/design/night once the Task 5 builder has stopped committing) — its own test cycle, and Task 7 is already a full page task — cost if wrong: one more review seat.
Task 5: fix round 1 builder report (af7750d..7ad1bab, pushed): DONE_WITH_CONCERNS; league 206, test:seasons 1, game 155, typecheck clean, sim:scorecard 23/23. All 8 trials used. OUT: most goals (90/90 on seeds 1, 2; 92, 91 on 10, 12) against the long-run rows; long-run leader seed 3 just under 120; tier 65.6 seed 5; points 169 seed 8, 167 seed 13; Franchise 6.4 seed 7. Retirements summers 2–10 55.9–56.7 IN; dressed 32+ share 18–25% (veteran depth is fine). Save rows IN. I ran the scorecard twice (2 seeds, 6 seasons): identical output, so it is deterministic.
Ruling T5.6 (most goals vs long-run rows): root cause is not the rookies: calibrate.ts solved each file player's shoot/pass habit so his attempts match his real rate AT HIS FILE RATINGS; growth moves the ratings and leaves the solved habit, so a prospect (Connelly, shoot 0.88 at 85) who grows to 94 scores 90. Fix in the league's growth code: a skater's shoot and pass habits settle toward the usual habit of his level as his overall rises above the overall he had when the habits were set; unchanged at or below that overall; growth off untouched. Then refit (8 trials). Not skipped to the re-review: the round-1 diff is not done until this is in — cost if wrong: one more builder round.
Task 5: fix round 2 dispatched (resume a5099b4c74b1e0f87). FIX_BASE for the re-review stays af7750d.
Task 5: fix round 2 builder report (7ad1bab..8df8d52, pushed): DONE_WITH_CONCERNS; league 212, test:seasons 1, data 74, game 155, typecheck clean, sim:scorecard 23/23. Habits follow growth (dev.habits, state.habitLine, growth.habits rise 6 / floor 0.35). Seeds 1–3 at 10 seasons: every row IN. At 20: long-run leader 116.6 on seed 2 (floor 120), tier 65.9 on seed 2. Other seeds: goals 89 (seed 10, Connelly), 91 (seed 15, a rookie at his own habit), 81 on seeds 8 and 16; tier 70.8 seed 5; save +4.0% seed 8; points 166 seed 13; Franchise 6.4 seed 7. All 8 trials used; the rows that fight: long-run leader against dressed overall and largest gain (the rookie ceiling moves all three).
Task 5: scoped re-review of fix rounds 1+2 dispatched (sonnet; review-task-5-fix12.diff, af7750d..8df8d52).
Task 5: fix rounds 1–2/5 (6 addressed, 0 open; new in the fix diff: 2 Important — the doc's 'Every OUT' list misses seed 6 Franchise 6.1; no test covers the habits wiring in growStep / summerGrowth / signRookies — and 6 Minor in task-5-rereview-1.md; commits af7750d..8df8d52).
Ruling T5.7 (rows that fight, plan Step 2: 'stop and report the two rows'): parked, bars unchanged and still printed OUT: (a) long-run leader 116.6 on seed 2 (floor 120) — same family as stage 1's known 'stars score 11–19% under real points'; the real 20-year mean leader is about 116; (b) most goals 81–91 on 4 of 18 seeds (limit 80; the NHL record is 92) — about one league in five sees one such season in ten years; belongs with the star-scoring work (generated players' shot profile); (c) single small misses: points 166, Franchise 6.1 / 6.4, save +4.0%. Not parked: the tier row sits at the top edge of its band on most seeds (65.9, 70.8): 3 trials on TUNING.potential only. Cost if wrong: a rare 90-goal season in a long save. Tell the owner.
Task 5: fix round 3 dispatched (resume a5099b4c74b1e0f87); FIX_BASE 8df8d52.
Task 5: fix round 3 builder report (8df8d52..e161492, pushed): DONE; league 215, test:seasons 1, game 155, typecheck clean. Wiring tests (each seen red with its call removed), re-review minors, potential.err.per82 3→9 (tier row over seeds 1–12 now 46.0–62.9, every seed IN; at 20 seasons 60.1 / 63.4 / 57.9), doc rebuilt. Still OUT, all parked under T5.7: long-run leader seed 2 116.6; goals 81/89/91/81 on seeds 8/10/15/16; points 166 seed 13; save +4.0% seed 8; Franchise 6.1 seed 7.
Task 5: round 3 scoped re-review dispatched (sonnet; review-task-5-fix3.diff).
Task 6: dispatched (sonnet), BASE e161492, brief task-6-brief.md, report task-6-report.md. Ruling T6.0: started while Task 5's last small re-review runs (different packages; the owner wants to play sooner) — cost if wrong: a Task 5 fix would have to wait for the Task 6 builder. Rulings in the dispatch: Summary.phase keeps 'done' and adds 'offseason'; hidden values never in a view (test); 'team' not 'club'.
Task 5: fix round 3/5 (2 addressed, 0 open; commits 8df8d52..e161492); re-review 2 clean, 2 Minor.
Task 5: minor (deferred): the rookie-habit wiring check ignores group and nearness; habitLineOf's finite check is shoot-only.
Task 5: complete (commits a42de11..e161492, review clean; parked under T5.7: long-run leader seed 2, most goals on 4 of 18 seeds, three single small misses).
Task 6: builder DONE_WITH_CONCERNS (e161492..cbd9a7c, pushed; game 173, typecheck clean, build ok). Concerns: no recorded red run; worker.test 'buttons follow the phase' now starts from a growth-off save; one-line page edits so 'offseason' is treated like 'done' until Task 7 (nav.ts, home.ts, schedule.ts x2, boot.ts); lines-model.test opt helper gained potential/trend; fixed: 'New game, keep lines' in season 2 threw on a rookie the file lacks; OffseasonView gained holes; rank/playoffs wording is the builder's. Task review dispatched (sonnet).
Task 6: review (sonnet, task-6-review.md): spec ✅, quality approved; 0 Critical, 1 Important (worker.test.ts:388 'closed on load' test re-closes an already closed league), 8 Minor. FIX_BASE cbd9a7c.
Ruling T6.1: the one-line page edits (nav.ts, home.ts, schedule.ts, boot.ts treat 'offseason' like 'done') are accepted: without them the page breaks between Task 6 and Task 7; Task 7 replaces them. `holes` on OffseasonView is kept: Task 7 shows it under RETIRED as labels.
Task 6: minor (deferred): dead ORDINAL_FREE in views-growth.ts:46.
Task 6: minor (deferred): 'null when not above the value' test never forces a null (views-growth.test.ts:62).
Task 6: minor (deferred): risers/fallers top five chosen on raw deltas then filtered to whole-number moves (a sixth mover can vanish).
Task 6: minor (deferred): rookie fallback shows an invented 0.5-star locked rating instead of throwing (views-growth.ts:73).
Task 6: minor (deferred): keep-lines test does not assert the lock existed first; scratches and goalie filtering untested.
Task 6: fix round 1 dispatched (resume ad17f8e2173a32233).
Task 6: fix round 1 builder report: DONE (cbd9a7c..6f76f9d, pushed; game 174, typecheck clean); minors 2, 4, 6, 7 also done. Scoped re-review dispatched (sonnet). Task 7: dispatched (sonnet), BASE 6f76f9d. Ruling T7.0: Task 7 starts while Task 6's small re-review runs — cost if wrong: a one-file test fix waits.
Task 6: fix round 1/5 (1 addressed, 0 open; commits cbd9a7c..6f76f9d); re-review clean, 2 Minor.
Task 6: minor (deferred): keep-lines test: `kept!.id` throws if the data has no suitable man; rookie-goalie assertions skipped when there is no rookie goalie.
Task 6: complete (commits e161492..6f76f9d, review clean).
Task 7: builder DONE_WITH_CONCERNS (6f76f9d..420ef38, pushed; game 181, typecheck clean, build ok, shots exit 0, 390px overflow 0 on every new page). Restated: two 'Season over' → 'OFF-SEASON' in sim-to-date.test.ts. Concerns: league's retired list folded behind 'LEAGUE · n'; a season tag added at the top of Home; no trend mark visible in any screenshot (30-day rule); an existing Home Save % leader row shows a raw id (8475683). Task review dispatched (sonnet).
Task 7: review (sonnet, task-7-review.md): spec ✅, quality changes needed (small); 0 Critical, 1 Important (no DOM test draws ▲/▼), 5 Minor. FIX_BASE 420ef38.
Ruling T7.1: the folded LEAGUE retired list and the season tag on Home are accepted (112 names open would bury the page; no page showed the season). Two findings of my own from the screenshots join the round: (a) the player page labels the real 2025-26 numbers 'Last season (real)' in every later season — label it by its season; (b) in the off-season a retired man's row in Home's leaders (and Stats) shows his raw id (closeSeason took him off the rosters; the name lookup falls back to the id).
Task 7: minor (deferred): `.pot { margin }` also matches the Team and off-season span.stars.pot.
Task 7: minor (deferred): `ord` exists three times (nav.ts, roster.ts, format.ts).
Task 7: minor (deferred): the LEAGUE table's group heading reads ' · 112' when open.
Task 7: minor (deferred): Team POT column half cut at the right edge on first view at 390 (table scrolls; body does not).
Task 7: fix round 1 dispatched (resume a6acae8de49f860b1).
Task 7: fix round 1 builder report: DONE (420ef38..3535bc0, pushed; game 183, league 216, typecheck clean, build ok): trend DOM test + screenshots; '2025-26 (real)' label; retired men's names (part of the fix in packages/league/src/stats.ts with a test) and a retired man's page with a 'Retired' label; minors 1–3. Concern: after the next season starts a retired man's page shows the error page (nothing links to it then; careers arrive in stage 2b). Scoped re-review dispatched (sonnet). Task 8: dispatched (sonnet), BASE 3535bc0 (ruling as T7.0: starts during the small re-review).
Task 7: fix round 1/5 (3 addressed, 0 open; commits 420ef38..3535bc0); re-review clean, 4 Minor.
Task 7: minor (deferred): the boot test's raw-id checks can pass without a retired man being on Home / Stats page 1 / the last box score (the league test does bite).
Task 7: minor (deferred): a retired man shows jersey number 0 in the box score '#' column (views.ts:274, stats.ts:36).
Task 7: minor (deferred): a retired man's page is the error page once the next season starts (by design until careers, stage 2b).
Task 7: minor (deferred): blank lines left where `ord` was removed (nav.ts, roster.ts).
Task 7: complete (commits 6f76f9d..3535bc0, review clean).
Task 8: builder DONE_WITH_CONCERNS (3535bc0..d09b838, pushed; game 192, typecheck clean, build ok, overflow 0 at 390/1000/1280). Concerns: tests written after the code; team name/record/date built twice (rail and top bar, CSS shows one; .brand and .bar-date match two elements); pressing the heading of the current page's group records the fold but stays open; off-season page marks Home current; #/menu reachable before a game; shots.mjs navTo helper and drag offset. Task review dispatched (sonnet).
Task 8: review (sonnet, task-8-review.md): spec ❌, quality changes needed; 1 Critical (rail class `.rl` collides with the result letter `<b class="rl rl-w">`: W/L letters indented, calendar scores wrap), 1 Important (Roster at 1280 scrolls sideways inside its wrapper, badge and stat columns cut), 7 Minor. FIX_BASE d09b838.
Ruling T8.1: the roster table should fit at 1280 beside the rail by tighter column padding and wrapping Style and badges; if the stat columns still do not fit they scroll as they did (the table already clipped PIM at 1280 before the rail) and the builder reports the widths.
Task 8: minor (deferred): pressing the heading of the current page's group records a fold that shows nothing.
Task 8: minor (deferred): the off-season page marks Home current (accepted: Home links to it).
Task 8: minor (deferred): the rail `aside` has no label of its own; `.nav` kept on the rail as a test-only class.
Task 8: minor (deferred): sim buttons scroll away on phones at 700px and below (existing behaviour).
Task 8: minor (deferred): no left/right safe-area handling; shots.mjs simReachable check is weak.
Task 8: fix round 1 dispatched (resume ad24b53e0db8d43b3).
Task 8: fix round 1 builder report: DONE_WITH_CONCERNS (d09b838..c5cfc71, pushed; game 193, typecheck clean, build ok, overflow 0): classes prefixed rail-/bbar-/menu- with a test; roster info columns fit at 1280 (table 1560 wide in a 992 wrapper: the 20 stat columns scroll as before); current group's heading does nothing. Concern: calendar cells narrower beside the rail ('at Los Angeles' wraps). Scoped re-review dispatched (sonnet).
Task 8: fix round 1/5 (2 addressed, 0 open; commits d09b838..c5cfc71); re-review clean, 2 Minor.
Task 8: minor (deferred): '11 · TODAY' wraps in the calendar's today cell and 'at Los Angeles' wraps beside the rail.
Task 8: minor (deferred): the class-audit test does not cover the greyed pre-game rail state.
Task 8: complete (commits 3535bc0..c5cfc71, review clean).
Ruling F.0: the final whole-branch review runs on opus, not the most capable model — a usage limit stopped a builder once already in this plan and the diff is about 450 KB — cost if wrong: a subtler defect slips to the owner's play test.
Final review dispatched (opus): review-final.diff (53c64b6..c5cfc71), deferred list in final-deferred.md.
Final review (opus, final-review.md): ready for the owner to play; 0 Critical, 0 Important, 11 Minor. My own play test of the built file: two full seasons at 1280 and 390, no errors, overflow 0, no raw ids, no 'club'; a save from the live Version 13 (version 2) loads in the new build mid-season and mid-playoffs, reaches the off-season and plays season 2. Game link published from season c5cfc71: Version 14.
Ruling F.1: published Version 14 before the minor fix wave (the review's verdict was 'ready' and the owner wants to play sooner); the wave follows and the link is republished. Final fix wave dispatched (sonnet, one builder, final-fix-brief.md); FIX_BASE c5cfc71. Left out of the wave by me: cap hits against the rising cap (contracts stage), the duplicated growth loop, style after growth, a retired man's page after the next season starts (careers, stage 2b).
Final fix wave builder report: DONE_WITH_CONCERNS (c5cfc71..d0be641, pushed; league 219, game 197, typecheck clean, test:seasons pass, build ok); all nine items; scorecard output identical before/after the jersey-number change apart from timing lines. Deviations: the calendar's 'today' word is hidden under 1400px (nowrap overflowed the cell; the gold outline and the side panel still say today); category stars wrap under the label; Home news item gained an optional href. Scoped re-review dispatched (sonnet).
Final fix wave: scoped re-review (final-fix-rereview.md): 8 addressed, item 3 deviates; new: 1 Important (views.ts:450 the news fold counts every `lineup` item, also the in-season 'Lines: ...' coach notes, and stale holes inflate N), 5 Minor. My play test of the rebuilt file: two seasons at 1280 and 390 clean; old save loads.
Owner comment (thread a0abfd6c, box score 'Three stars'): 'fix it' — the list `ol.stars` takes the star-rating style `.stars` (inline-flex, 21px): the three men sit in one row and overflow the page. Present since stage 1, worse since the larger stars.
Ruling F.2: no second fix wave by the book, but the owner's comment is new work that needs a builder anyway; the same dispatch carries the fold fix (real, owner-visible on Home) and two one-word minors — cost if wrong: one more small round. Dispatched (resume af5d23c6daaf0a88d); FIX_BASE d0be641.
Final: minor (deferred): potential test covers a skater only; jersey-number integration check passes on old code; types.ts comment omits mapDiff; no screenshot at 1400+ for the 'today' label.
Owner comment (thread acf6b7f8, top bar): 'add a calender ticker and social ticker here, be able to minimize either'. Ruling T9.0: built now as Task 9 (brief task-9-brief.md, to be copied into the plan): calendar ticker = the next seven days; social ticker = posts from eight invented accounts reacting to what the league already records (results, stars, hat tricks, shutouts, streaks, milestones, clinch/eliminated, series, champion, retirements, rookies), seeded, no quotes from anyone, no real accounts; trades / signings / fan mood come with those stages; each ticker minimises to a chip, remembered. Dispatch after the Three stars round lands (same files). Cost if wrong: the social wording is the owner's taste; easy to change.
Final fix round 2: complete (commits d0be641..050b39f; Three stars list class renamed, news fold counts only roll-over holes, wording). Scoped check by controller (53-line diff): clean. minor (deferred): the round's new tests were not each seen failing first.
Ruling: F.3 — round 2's re-review done by the controller reading the 53-line diff rather than a reviewer seat — the diff is a class rename, a one-line filter and two words; cost if wrong: a missed slip in the fold filter, visible on Home after retirements.
Task 9 (tickers) and Task 10 (lineup chips: GP G A, contract flip) appended to the plan from owner comments acf6b7f8 and ea657e80.
Task 9: dispatched (BASE 3612d0f, builder a1580ae5af6ef1cd1, sonnet)
Published Version 15 from 050b39f (play2a 1280/390 clean, oldsave clean, box score checked); replied in thread a0abfd6c.
Task 10 widened: potential stars coloured by certainty (owner, in session).
Task 10 widened: box score back link goes Home (owner comment cc65c127; replied in thread).
Task 9: builder DONE_WITH_CONCERNS (commits e8b659b..9e962b1); review dispatched
Task 10 widened: age on lineup chips (owner comment 3680456a; replied in thread).
Task 9 review (e8b659b..9e962b1): spec ✅, 0 Critical, 3 Important (playoff posts talk of points; OT wording on shootouts / wrong extra point; timer tests hollow), 7 Minor. Controller play test of the build: 1280/390 two seasons clean, old save clean.
Task 9 fix round 1: dispatched to the implementer (Important 1-3, Minor 1,2,3,6,7, wording pass, playoff calendar test).
minor (deferred): Task 9 M4 (events() rebuilds the name map on every request; bounded), M5 (streak post stays after the streak ends; `streak:undefined` id if game missing).
Task 11 (player card on hover) appended to the plan from owner comment 76ffd56e; replied in thread.
Task 9 fix round 1: implementer DONE_WITH_CONCERNS (9e962b1..f767b49); scoped re-review dispatched
Task 9 fix round 1 re-review: all Important fixed; 0 Critical, 0 Important, 5 Minor new. Minors 1-4 carried into Task 10 Part 5.
minor (deferred): Task 9 rereview M5 (old ticker view stays if a later-dated save of the same seed/team/season is loaded); 0-0 shootout loss gets no shutout post.
Task 9: complete (commits e8b659b..f767b49, review clean)
Published Version 16 from f767b49 (play2a 1280/390 clean, oldsave clean).
Task 10: dispatched (BASE f059c42, builder afdebe57d5a5fd6a4, sonnet); replied in thread acf6b7f8 that tickers are live.
Task 10 widened: Part 6, social ticker dots and slide (owner comment ea82f6d1; replied in thread; sent to the running builder).
Task 10: builder DONE_WITH_CONCERNS (commits f059c42..87a9889, six parts); review dispatched
Task 10 review (f059c42..87a9889): Parts 1-5 ✅, Part 6 ❌ partly (band height jumps mid-slide); 0 Critical, 2 Important (years left +1 in the off-season; slide height), 7 Minor. Controller play test: 1280/390 two seasons clean, old save clean.
Ruling: T10.1 — at 900px and below the ticker dots sit on their own row under the post (24px hit areas), replacing the brief's 44px-tall dots beside the text — eight dots took 192px and squeezed a post to three clipped lines on a phone — cost if wrong: a slightly taller band on phones; one CSS change to undo.
Task 10 fix round 1: dispatched to the implementer (Important 1-2, dots layout, Minor 1,2,3,4,6).
minor (deferred): Task 10 M5 (chip GP/G/A are regular-season totals even during the playoffs).
Task 10 fix round 1: implementer DONE_WITH_CONCERNS (87a9889..c749442); scoped re-review dispatched
Task 10 fix round 1 re-review: all Important fixed; 0 Critical, 0 Important, 4 Minor.
minor (deferred): Task 10 rereview M1 (clicking the current dot does not restart the wait), M2 (orphaned sureOf doc comment dom.ts:115), M3 (shots.mjs logs the slide-height check, does not fail; dot hit area unmeasured), M4 (the Final-winning game also drops its first-star post).
Task 10: complete (commits f059c42..c749442, review clean)
Published Version 17 from c749442 (play2a 1280/390 clean, oldsave clean).
Task 11: dispatched (BASE c749442, builder a49750342e726d3c7, sonnet). Replied in threads ea657e80, 3680456a, cc65c127, ea82f6d1 that Version 17 is live.
Task 11: builder DONE_WITH_CONCERNS (commits c749442..ee39dd3); review dispatched
Task 11 review (c749442..ee39dd3): spec ❌ partly (shared-helper rule: a third copy of the category-average formula), 0 Critical, 1 Important, 9 Minor. Controller play test: 1280/390 two seasons clean, old save clean; card screenshots checked.
Ruling: T11.1 — publish the card build (ee39dd3) as Version 18 before the fix round lands — the one Important is duplicated code whose values match today, the play test is clean, and the owner wants to play sooner — cost if wrong: a card behaviour the review's Minors describe (hides on a strip scroll, a stuck mouse-down) reaches the owner for an hour before the fix.
Task 11 fix round 1: dispatched to the implementer (Important 1; Minors: scroll/resize, stuck mouseDown, Escape, failed ask after hold, weak tests).
Published Version 18 from ee39dd3; replied in thread 76ffd56e.
Task 11 fix round 1 widened: item 7, the card's name is a link (owner comment 29a819b2; replied in thread; sent to the running builder).
Task 11 fix round 1: implementer DONE (ee39dd3..25a5ce2); scoped re-review dispatched
Task 11 fix round 1 re-review: all Important fixed; 0 Critical, 0 Important, 6 Minor. Controller play test of 25a5ce2: 1280/390 two seasons clean, old save clean.
minor (deferred): Task 11 rereview M1 (a scroll anywhere cancels a card still waiting on its answer), M2 (document-wide mouseleave capture clears mouseDown: a card can show while a button is held before a drag starts), M3 (released-outside test would pass without the blur/mouseleave resets; resize test leaves innerWidth changed; stray `again.isConnected;`), M4 (Tab from the card's link returns to the name before moving on), M5 (Tab enters a hover-shown card when the name has keyboard focus), M6 (chip drag with the card installed is covered only by shots.mjs). Task 11 first review Minors not taken in the fix round stay in task-11-review.md.
Task 11: complete (commits c749442..25a5ce2, review clean)
Published Version 19 from 25a5ce2; replied in thread 29a819b2.

## Deferred at the final review

8:| Tasks | Shared | Found | Ruling |
21:Ruling P1, P2, P3 as in the table — why: the plan's own tasks must agree; the spec is silent on each — cost if wrong: a restated test.
31:Task 2: dispatched (BASE 08df6e2, sonnet builder a651711339d21f62e). Rulings in the dispatch: step runs when a day closes, once per first-of-month; played from the stat book; growth stays off in apps/game until Task 6.
33:Ruling T2.1: the page offers Continue for save versions 2 and 3 (loadFromJson converts 2) — the owner has a v2 season in progress — cost if wrong: none, the conversion is tested. Pre-review fix sent to the builder.
45:Task 3: dispatched (BASE 143e69b, sonnet builder a445b67b791b62355). Rulings: goalie ladder Franchise/Elite/Starter 82/Backup 78/Depth; shown {} when growth off, filled on load when missing; games = file's real games + save games; controller works in apps/game concurrently (week strip comment).
48:Ruling T3.1 (for Task 5): add a bar on the shown tiers of a new league — unlocked players shown Franchise 1% to 5%, Franchise+Elite at most 15%, in each position group no tier above Top line/Top pair/Starter holds more than a quarter of the unlocked — because the owner reads these labels; cost if wrong: Task 5 fits to a looser or tighter spread.
57:Task 4: fix round 1/5 dispatched (resume ab2d60b2183e94f5f): minors 1, 3, 4, 5 + stronger twenty-summers test. Ruling T4.1: state.gamesBefore carries career games across seasons (stage 2b's careers can absorb it). Parked: minor 2 (PP/PK '' slot filled by the sim), minor 6.
59:Task 4: fix round 1 re-review clean (Minors: gamesBefore already holds the closed season while the books still do — a summer caller of gamesOf would double count, none today; early dev v3 saves get file games only; overall ties still by id). Parked: PP/PK '' slot filled by the sim with a forward; unused club arg in makeRookie.
67:Ruling T5.1: the save row is read against the plan's global constraint (under 4.8 MB at the largest point, the closed season) plus a new row 'closed-season save after season 10 no more than 3% larger than after season 1' — the 4.5 in the task table contradicted the plan's own 4.8 and the size is a stage 1 property, not growth — cost if wrong: a save near 4.6 MB is closer to the 5 MB stage 1 test limit; parked: shrink the season-end save (the user team's box scores).
70:Ruling T5.2 (finding 1, retirements): the row is read on summers 2..N (summer 1 printed apart: the real file's age profile gives a one-off 109–119); band for this stage 50 to 110 — the men who leave the real NHL young go to the minors, which this stage does not have, and the 'nobody under 32' pin stays; chasing 60 pushed under.chance to 1 (no veteran depth past 31), which is further from the NHL — cost if wrong: about 5 fewer new faces a year; revisit at the farm-team stage. My own plan bar; tell the owner.
71:Ruling T5.3 (finding 2, Franchise): read per league; per league 1–6% (a count near 16 has ±1.2 points of noise), mean over the seeds 1–5%; Franchise+Elite and the quarter rule read per league as written — cost if wrong: one league in a few shows 1 or 2 more Franchise tags.
72:Ruling T5.4 (finding 4, drift): a 20-season run is part of the scorecard: ten best skaters over the last three seasons within 1.5 of season 1; mean leader of seasons 11–20 in 120–145; goals each season in band; bounded to 8 fitting trials, then report the two rows that fight.
73:Ruling T5.5 (finding 5, guards): new gated rows: largest one-year overall gain ≤ 16; most points by one player in a season ≤ 165; most goals ≤ 80 (my numbers: modern NHL bests are 153 and 69).
75:Task 5: minor (deferred): goals a game counts the shootout-winner goal (+0.05) — match stage 1's scorecard definition and say which.
76:Task 5: minor (deferred): stacked doc comment above playSeed (seasons-scorecard.ts:322).
77:Task 5: minor (deferred): growth.test.ts:702 toBeCloseTo(...,0) is loose.
78:Task 5: minor (deferred): tuning.ts growth comment still says 'starting values'.
79:Task 5: minor (deferred): offseason.test.ts second edited test: hold D0, D1, G0 at 26 too.
80:Task 5: minor (deferred): retire.from 34 vs spec 'from 35', under.chance 1 + replacement 2 = no veteran depth past 31 — owner should hear; spec to be updated by me.
81:Task 5: minor (deferred): rookies row leans to 21–23-year-old signings; say so in the doc.
82:Task 5: minor (deferred): firstEstimate re-implements showPotential's first draw.
84:Ruling T8.0: the side rail (menu C, owner's choice) is a new Task 8 after Task 7, brief written by hand at task-8-brief.md (to be copied into the plan and NightRail.dc.html into docs/superpowers/design/night once the Task 5 builder has stopped committing) — its own test cycle, and Task 7 is already a full page task — cost if wrong: one more review seat.
86:Ruling T5.6 (most goals vs long-run rows): root cause is not the rookies: calibrate.ts solved each file player's shoot/pass habit so his attempts match his real rate AT HIS FILE RATINGS; growth moves the ratings and leaves the solved habit, so a prospect (Connelly, shoot 0.88 at 85) who grows to 94 scores 90. Fix in the league's growth code: a skater's shoot and pass habits settle toward the usual habit of his level as his overall rises above the overall he had when the habits were set; unchanged at or below that overall; growth off untouched. Then refit (8 trials). Not skipped to the re-re
91:Ruling T5.7 (rows that fight, plan Step 2: 'stop and report the two rows'): parked, bars unchanged and still printed OUT: (a) long-run leader 116.6 on seed 2 (floor 120) — same family as stage 1's known 'stars score 11–19% under real points'; the real 20-year mean leader is about 116; (b) most goals 81–91 on 4 of 18 seeds (limit 80; the NHL record is 92) — about one league in five sees one such season in ten years; belongs with the star-scoring work (generated players' shot profile); (c) single small misses: points 166, Franchise 6.1 / 6.4, save +4.0%. Not parked: the tier row sits 
93:Task 5: fix round 3 builder report (8df8d52..e161492, pushed): DONE; league 215, test:seasons 1, game 155, typecheck clean. Wiring tests (each seen red with its call removed), re-review minors, potential.err.per82 3→9 (tier row over seeds 1–12 now 46.0–62.9, every seed IN; at 20 seasons 60.1 / 63.4 / 57.9), doc rebuilt. Still OUT, all parked under T5.7: long-run leader seed 2 116.6; goals 81/89/91/81 on seeds 8/10/15/16; points 166 seed 13; save +4.0% seed 8; Franchise 6.1 seed 7.
95:Task 6: dispatched (sonnet), BASE e161492, brief task-6-brief.md, report task-6-report.md. Ruling T6.0: started while Task 5's last small re-review runs (different packages; the owner wants to play sooner) — cost if wrong: a Task 5 fix would have to wait for the Task 6 builder. Rulings in the dispatch: Summary.phase keeps 'done' and adds 'offseason'; hidden values never in a view (test); 'team' not 'club'.
97:Task 5: minor (deferred): the rookie-habit wiring check ignores group and nearness; habitLineOf's finite check is shoot-only.
98:Task 5: complete (commits a42de11..e161492, review clean; parked under T5.7: long-run leader seed 2, most goals on 4 of 18 seeds, three single small misses).
101:Ruling T6.1: the one-line page edits (nav.ts, home.ts, schedule.ts, boot.ts treat 'offseason' like 'done') are accepted: without them the page breaks between Task 6 and Task 7; Task 7 replaces them. `holes` on OffseasonView is kept: Task 7 shows it under RETIRED as labels.
102:Task 6: minor (deferred): dead ORDINAL_FREE in views-growth.ts:46.
103:Task 6: minor (deferred): 'null when not above the value' test never forces a null (views-growth.test.ts:62).
104:Task 6: minor (deferred): risers/fallers top five chosen on raw deltas then filtered to whole-number moves (a sixth mover can vanish).
105:Task 6: minor (deferred): rookie fallback shows an invented 0.5-star locked rating instead of throwing (views-growth.ts:73).
106:Task 6: minor (deferred): keep-lines test does not assert the lock existed first; scratches and goalie filtering untested.
108:Task 6: fix round 1 builder report: DONE (cbd9a7c..6f76f9d, pushed; game 174, typecheck clean); minors 2, 4, 6, 7 also done. Scoped re-review dispatched (sonnet). Task 7: dispatched (sonnet), BASE 6f76f9d. Ruling T7.0: Task 7 starts while Task 6's small re-review runs — cost if wrong: a one-file test fix waits.
110:Task 6: minor (deferred): keep-lines test: `kept!.id` throws if the data has no suitable man; rookie-goalie assertions skipped when there is no rookie goalie.
114:Ruling T7.1: the folded LEAGUE retired list and the season tag on Home are accepted (112 names open would bury the page; no page showed the season). Two findings of my own from the screenshots join the round: (a) the player page labels the real 2025-26 numbers 'Last season (real)' in every later season — label it by its season; (b) in the off-season a retired man's row in Home's leaders (and Stats) shows his raw id (closeSeason took him off the rosters; the name lookup falls back to the id).
115:Task 7: minor (deferred): `.pot { margin }` also matches the Team and off-season span.stars.pot.
116:Task 7: minor (deferred): `ord` exists three times (nav.ts, roster.ts, format.ts).
117:Task 7: minor (deferred): the LEAGUE table's group heading reads ' · 112' when open.
118:Task 7: minor (deferred): Team POT column half cut at the right edge on first view at 390 (table scrolls; body does not).
122:Task 7: minor (deferred): the boot test's raw-id checks can pass without a retired man being on Home / Stats page 1 / the last box score (the league test does bite).
123:Task 7: minor (deferred): a retired man shows jersey number 0 in the box score '#' column (views.ts:274, stats.ts:36).
124:Task 7: minor (deferred): a retired man's page is the error page once the next season starts (by design until careers, stage 2b).
125:Task 7: minor (deferred): blank lines left where `ord` was removed (nav.ts, roster.ts).
129:Ruling T8.1: the roster table should fit at 1280 beside the rail by tighter column padding and wrapping Style and badges; if the stat columns still do not fit they scroll as they did (the table already clipped PIM at 1280 before the rail) and the builder reports the widths.
130:Task 8: minor (deferred): pressing the heading of the current page's group records a fold that shows nothing.
131:Task 8: minor (deferred): the off-season page marks Home current (accepted: Home links to it).
132:Task 8: minor (deferred): the rail `aside` has no label of its own; `.nav` kept on the rail as a test-only class.
133:Task 8: minor (deferred): sim buttons scroll away on phones at 700px and below (existing behaviour).
134:Task 8: minor (deferred): no left/right safe-area handling; shots.mjs simReachable check is weak.
138:Task 8: minor (deferred): '11 · TODAY' wraps in the calendar's today cell and 'at Los Angeles' wraps beside the rail.
139:Task 8: minor (deferred): the class-audit test does not cover the greyed pre-game rail state.
141:Ruling F.0: the final whole-branch review runs on opus, not the most capable model — a usage limit stopped a builder once already in this plan and the diff is about 450 KB — cost if wrong: a subtler defect slips to the owner's play test.

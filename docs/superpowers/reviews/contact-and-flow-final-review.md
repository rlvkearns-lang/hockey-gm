# Final whole-branch review: engine-contact-and-flow (b7aac61..b884c8a)

Reviewer: final (broad) review, 2026-12-05. Read-only. Source read at HEAD: contact.ts, bodies.ts, check.ts, skating.ts, game.ts (state, restore, moveSkaters, liveTick), brain.ts, options.ts (keep, carry, hold, wrap, protect, shield, pick), engage-state.ts, turnovers.ts, faceoff.ts stopPlay, bench.ts, poke-check.ts finish, puck.ts / rink.ts net top and carry step, types.ts, index.ts, tuning.ts (body, contact, check, options), scripts/fit-valuation.ts, apps/debug draw.ts and events.ts, and the test diffs of every pre-existing test file.

What I ran:
- `npx vitest run test/purity.test.ts test/resume.test.ts test/interface.test.ts test/contact.test.ts test/check.test.ts test/body.test.ts`: 139 of 140 pass. The one red is the known spin test (R14.1). All 31 resume cases pass, including mid-contact, sustained contact, man down, grip half drained, puck just stripped, check being finished.
- `npm run typecheck`: clean (engine, debug, viewer).
- `npx vitest run test/perf.test.ts`: red on the wall clock (2,859 ms v 2,500); ratio 8.3 v baseline 8.58.
- A probe (`/tmp/claude-0/-home-user-hockey-gm/3ee2ba5d-ceac-5f4a-bbf8-ff6eedc912e9/scratchpad/spin-probe.ts`): two full games each on seeds 3 and 11, one of them with every stored `bodies[i].spin` clamped to ±8 after every step. No non-finite number in skaters or bodies in either game.

Not run: the slow suite, the scorecard, the whole fast suite. The 10 fast and 14 slow reds are taken from the ledger, not re-counted.

## Merge assessment

**Ready with fixes.** No Critical finding. Determinism, save/resume and the public surface hold up. The contact model is one draw per contact, nothing is picked, no timer forces an outcome, and `options.ts` takes its contact odds from the resolver's own functions.

Two small fixes should go in before the merge, because both make main a better base for the next round and neither changes play:

1. Clamp the stored spin after a tick's contacts (Important 1). It is play-identical, so R14.1's reason for deferring it does not hold. It takes the fast suite from 10 red to 9.
2. Let the perf ratio gate run when the wall clock fails (Important 2). Today the wall-clock assertion comes first and is red on every run, so the stable gate is never evaluated: main would carry no performance regression signal into a round whose next stage is season simulation.

Everything else can ride to the penalties round, with the order of work in "Triage" below. The carried reds are acceptable as a base only because they are listed; I recommend committing that list as one file next to the tests (see Minor 12) so the next round's builders compare against a file, not the ledger.

## Strengths

- One draw per `Contact`, stored in state (`u`, `p`), reused on re-meeting and by the sustained push and grip drain. Parity lives in one place (`winProb`, clamped), and the split is physics-centred (`shareOf`), so the amounts stay continuous.
- `survives` is an exact inversion of `shareOf` / `gripScale` (I re-derived both the `a` and `b` cases and the grip case; they are right), and `keepPiecesOf` calls `onsetOf`, the same function `resolveOnset` calls. Valuation and execution cannot drift on the onset.
- State discipline is good: `bodies`, `contacts`, `checks`, `strip` are in `initialState`, `stateWith`, `stopPlay`, the period end, `fillMissing`, `noNegativeZero`, and bench step-on/off. All module scratch I checked is derived and rebuilt per call (`indexes`, `heldAt`, `callOf`, `pieces`, `shieldHeld`).
- Deletions are clean: no trace of the hit contest, `ride` / `lean`, `openIceKeep`, the stagger cap or the `beaten` stage in `src` beyond the kept type members.
- The fits (`lands`, `closing`, `hold.pressure`) are fitted from play by a script and each has its own calibration check.

## Findings

### Critical

None.

### Important

**I1. Stored `bodies[i].spin` goes beyond its documented range, and the deferred fix is play-identical (R14.1 rests on a wrong premise).**
`packages/engine/src/contact.ts:353` (`apply`: `body.spin += x.turn`, no cap); read at `skating.ts:181-185`; test `test/interface.test.ts:168`.
- What: spin is capped only where `stepBody` uses it, so between a contact and the next step the stored value reaches 18 rad/s against the 8 the viewer contract states. The interface test is red.
- Why it matters: R14.1 deferred the fix because "a play change now would stale the 1,000-game scorecard". It is not a play change. `body.spin` is read in exactly one place (`stepBody`), which clamps before using it, so clamping the stored value after all of a tick's contacts gives the same next tick. The probe confirms it: with 220 (seed 3) and 215 (seed 11) clamps applied after each step, the event logs are identical and positions, velocities, facings, puck and rng state never differ. The golden hash covers positions and facings only (`test/golden.ts hashPositions`), so not even a re-pin is needed. Clamping inside `apply` is the variant that changes play; that is not the fix.
- Smallest fix: in `game.ts moveSkaters`, after `resolveBodies(...)` on a live tick, clamp each on-ice body's `spin` to ±`TUNING.body.spinMax`. Then drop the "clamp when drawing" advice from the viewer changes doc.

**I2. The perf ratio gate is masked by the wall-clock assertion, which is red on every run.**
`packages/engine/test/perf.test.ts:73-74`.
- What: `expect(Math.min(...ms)).toBeLessThan(2500)` comes before the ratio assertion. On this machine it fails every time (2,859 ms in my run; 2.72 to 2.81 s in the Task 13 report), so the ratio line is never evaluated.
- Why it matters: R13.1 accepts the red wall clock and leans on the ratio as the stable check. With the order as it is, a real slowdown would not turn anything red that is not red already. The ratio baseline also moved 7.1 to 8.58 with 25% tolerance, so the limit is now 10.7.
- Smallest fix: evaluate the ratio first (swap the two lines) or make the wall-clock line `expect.soft`. No bar moves.

**I3. `protect` keeps a hand-set pressure term measured on the battle this branch deleted.**
`packages/engine/src/options.ts:917`; `tuning.ts:497` (`protect: { base 0.97, loss 0.275, lossOut 0.4, lossPerPoint 0.0025 }`); `scripts/fit-valuation.ts:98-104`.
- What: carry's and wrap's flat pressure terms were refitted to nothing and hold's was refitted (0.12). Protect's was not put in the fit list. Its chance is `min(base - pressure * (loss - lossPerPoint * rating), keepThrough)`. `loss` 0.275 was set in round 2 from play in which a protect led into the open-ice battle; `lossOut` 0.4 was never measured at all (tuning.ts:481-482 says so).
- Why it matters: this is the one option still valued by a rule execution does not follow. Outside the zone a fully pressed average carrier's protect is capped near 0.75 whatever the contact model says. No ledger ruling covers it.
- Smallest fix: add a `protect` row to the fit list in `fit-valuation.ts` (the `carries` reads already hold protect decisions with `keep` and `lost`) and set or remove the term by the fit. It moves play, so it belongs at the start of the next round's re-tune, with `V.goal` and `pass.fit`.

**I4. Module caches keyed by `PlayerDef` identity assume a player never changes for the life of the process.**
`packages/engine/src/contact.ts:693-698` (`contactMoves`), `options.ts:382-386` (`intentMoves`); the same pattern existed before in `contests/loose-race.ts:61`.
- What: each caches `movementOf(def, 1)` in a module-level `WeakMap` and never checks it again. `game.ts run` builds its own Movements fresh per game.
- Why it matters: the next stage simulates seasons in one process. If it ever changes a player's attributes or weight on the same object between games, the resolver uses the new mass and speed while `keepThrough` and the option intents use the old ones. A season resumed from a save in a fresh process would then play differently from the same season simulated straight through. Nothing fails today.
- Smallest fix: state in `index.ts` and `validateSetup`'s doc that a `PlayerDef` passed to the engine must not be mutated afterwards (new object per change), or move the three caches into `run()` beside `bodies`. Do it before the season step.

**I5. Two carried reds are one finding: the score distribution has fat tails.**
`packages/engine/test/calibration.test.ts:149`; `tuning.ts:118-120` (`night.teamJumpSd`, `goalieSd`).
- What: 0-0 games read 18 per 1,000 after `hold.pressure` 0.12, against 7 expected at 2.46 goals a team (R13.8's own arithmetic), and the same 1,000 hold a 16-5 game. The ledger carries them as two marginal bars.
- Why it matters: both tails being heavy at once means game-to-game variance is too high, not that two bars sit near an edge. 18 against 7 is about four standard deviations. The owner's test is "a season looks like NHL numbers", and season tables are where this shows (too many shutouts and blowouts).
- Smallest fix (next round): add one scorecard row for the spread of team goals (share of team-games with 0 goals and with 7 or more, or the standard deviation), then fit the night terms to it. No bar to move now.

**I6. Eleven NHL reference numbers are still "from memory, unverified", and the owner's rule for every bar conflict is "closer to NHL numbers".**
`packages/engine/scripts/nhl-reference.ts`; header of `docs/superpowers/reviews/engine-scorecard-contact-and-flow.md`.
- What: the scorecard says so itself, including the goals and shots targets the whole re-tune aimed at.
- Why it matters: R13.8 already moved a pre-existing bar on that rule. The ledger records that the session now reaches `api.nhle.com`, so the reason they were unverified is gone.
- Smallest fix: verify the eleven as the first step of the next round, before its re-tune, and regenerate the scorecard header.

### Minor

1. `contact.ts:653` `pushedOn`, `:879` `keepLookOf`, `:900` `keepThrough` are called only by tests. Production cuts balance recovery through an inline copy of `pushedOn`'s rule (`game.ts:394-405`). Tests therefore cover a function the game does not call. Have `moveSkaters` call one shared helper, or delete `pushedOn`.
2. `options.ts:1226-1234` (`lastPick`, `lastLook`, `lookPool`) and the `keepLookInto` call in `keepTo` (`:517-521`) are instrumentation for the fit script, run on every option valuation. Next round: gate behind a module flag the script sets.
3. `game.ts:803-824` repeats `faceoff.ts stopPlay`'s resets by hand for the period end. The penalties round adds state; a field added to one list and not the other will not show in tests that never cross a period end mid-situation. Extract one `clearPlayState(state)`.
4. `contests/poke-check.ts:224`: `body.bal -= T.lungeBal` has no floor and no fall check; it relies on the next `stepBody`. Harmless today (the interface range test passes). Use `Math.max(balFloor, ...)` for symmetry with `apply`.
5. `check.ts:120-128`: the carrier himself can decide to finish a check on the man who just released the puck to him (an interception inside the release window); `steerHitter` then overrides the brain's target and sets `speedCap` 1. Same as the old hit contest's trigger, so not a regression. Next round: exclude `h.id === state.carrierId`.
6. `contact.ts:455-464`: a finished check that puts a man down emits both `contact` and `hit` with the same record (`recordOf` built twice), and `apps/debug/src/events.ts` lists both lines. Skip the `contact` event when a `hit` is emitted, or leave it unlisted in the debug list.
7. Hot-path allocation: `landingOf` (`contact.ts:50`) returns a new object twice per `rawContact`, including every `keepThrough` look. Write into the `RawContact`'s existing landings.
8. `check.ts:67` `onFeet` uses `state.skaters.indexOf(s)` and `skaterOf` scans linearly, every tick for every free skater. Use `skaterIndex`.
9. `game.ts:262-273` `noNegativeZero` walks all skaters, all bodies and every contact field each tick; the Task 13 profile puts it at 11 to 13% of engine time. Off-ice men do not move: restrict to on-ice skaters and contacts touched this tick. Bit-identical; a cheap first win for the speed job.
10. `test/measures.ts:1052` still tests `ct.kind === 'hit'` (no such contest starts), and `carrierSeatedShare` cannot fail at 2% (0.2% before the branch). R13.10 added `carrierEngagedShare <= 0.15`, which is the real bar; drop the seated row next round.
11. `test/play.test.ts:439` bars `cherryZoneShare` at 0.08 on seeds 1-8 while `test/calibration.test.ts:129` bars it at 0.085 on 1,000 games (R13.12). One measure, two bars.
12. The known-red set lives only in the ledger and `task-13-carries.md` (which predates R13.13 and R14.1). Commit one file, for example `packages/engine/test/KNOWN-RED.md`, listing each red test, its reading, its bar and its ruling.
13. `Landing.stickSide` is a boolean rebuilt into a sign by `sideSign` (`contact.ts:54`). At exactly sine 0 it reads "not stick side" for both shots; harmless because the turn is then 0. A signed `sin` field would be cleaner if the type is ever extended.
14. `skating.ts:83` and `faceoff.ts:145` allocate a new `jolt` object per body at every whistle and line change; set `x` and `y` instead.

## Checks against the six things asked

1. **Determinism and resume.** No `Math.random`, `Date` or bare transcendental in `src` (purity test green). Pair order is index order in `state.skaters`; avoidance and the down-men routing read positions of men already stepped this tick, which is order-dependent but fixed. `keepPiecesOf` swaps the carrier's and one opponent's velocity, facing and target in live state and restores them with no early exit between (contact.ts:761-764, 841-846); I found no path that leaves them swapped. Divisions I checked are guarded (`lasts` only when parting, `dl` at meeting equals the radii, `upRateNow` above 0 by the floors, `shieldOf` edge at most 0.5). Only I1 and I4 touch this heading.
2. **Seams.** I3 (protect). The poke's missed lunge, the check, the shield and the body press all end in the same resolver. `hit` credit, `strip` takeaway and `turnover` how are consistent between contact.ts, turnovers.ts and stats.
3. **Spec conformance.** Delivered differently, each with a ruling: the draw splits shares instead of scaling by `1 ± K * margin`; a man down takes no further balance loss, so "another knock sets him back" is not built; the cherry bar sits on the loiter share; the lowest puck-loss third is "0 to 0.03". Delivered differently without a ruling I could find: none beyond I3. The valued-keep check is not met in its low band (see Triage).
4. **Test integrity.** Pre-existing bars moved: knockdown share, engagements, the two A5 "engaged" tests, protect-engaged (all named in the spec); boards battle 2 s to 1.45 s (owner); 0-0 games 5 to 15 (R13.8). Removed with their mechanism: the Big Hitter degree assertion in `badges.test.ts` (the rating bonus is still exercised in check.test). I2 is the one test that cannot do its job.
5. **Performance.** Ratio 8.3 against 7.96 for the base on this machine class (R13.1's 1.109 is consistent with my run). Waste worth taking first: Minor 9, the avoidance pass (`meetTime` for 90 ordered pairs a tick, then again in `routeAroundMoving`), Minors 2, 7, 8.
6. **Merge safety.** Above.

## Triage of deferred minors and parked items

**Fix before merge**
- R14.1 spin clamp (I1), with the two-line edit to the viewer changes doc that follows from it.
- Perf assertion order (I2).
- Task 14 doc wording (the `beaten` and `ride` / `lean` members remain in the types; "about 1.4 s" is the bar, 1.38 s the measure; the unverified "goals 2.4 to 3.1, falls 20 to 28" line). It is the only document the parked viewer work will be picked up from; fix it in the same commit as the clamp note.
- Known-red file (Minor 12). Documentation only.

**Next round (penalties / special teams re-tune), in this order**
1. Verify the NHL reference numbers (I6).
2. The held refits, jointly, before any new tuning: `V.goal` x0.82 with `shotDistanceScale` (R13.11), `pass.fit`, protect's term (I3), and `shotQuality` valuing 0 behind the goal line (Task 13 minor). Special-teams shooting will be fitted on top of these.
3. The valued-keep low band (parked at Task 10): 61 to 84 cases in the sample against a minimum of 150, valued 0.22 against kept 0.57. It cannot reach 150 because carriers rarely choose an option valued under 0.5, which is the right behaviour. It needs a ruling, not tuning: either judge only bands that have 150 cases (the test's own title reads that way) or read the low band on seeds 1-128. The bias itself is the same pessimism as "pressured carries valued low" (Task 10 carry) and should be looked at with item 2.
4. Score spread (I5), with the 0-0 and freak-score reds.
5. Parity reds: style parity hit 0.767 v 0.75, and the undrawn push beyond about 20 points of strength (Task 7 ruling). Parity is the owner's central wish; these should not stay marginal for a second round.
6. All R13.9, R13.13, R13.14 watch-list reds (bursts, look interval, A3 pick cap and decisions, pressured-low shoot, certainty, tactics-defence presses, faceoff centres square, icing, tired legs): they are re-tune outputs.
7. Balance-test knife edge (`recoverCut` 0.36 passes, 0.38 fails; Task 7): re-rule the test or the mechanism while re-tuning falls.
8. Avoidance: its exclusions are untested, and a man who just released the puck may sidestep a checker before the hit decision (Task 13 minor). Hits are re-tuned next round anyway; write the test first.
9. Shield `edgeAt0` 0 (Task 6), poke take/loose split and agility in the swing bound (Task 11), `hold.pressure`-type N2 to N4 (Task 10), `neutralSeed` tolerance (Task 7).
10. Speed: `meetTime` twice, Minors 2, 7, 8, 9, and I4 before any multi-game process.
11. Unit test for the pickup-over-frame path in `game.ts` (Task 13 minor); it guards the one puck jump found in 1,000 games.
12. Minors 1, 3, 4, 5, 6, 10, 11 above.

**Drop**
- Task 1 minors on the open-ice battle measures (unflushed last open-ice episode, same-tick contest classification, `contactToBattleShare` 0.235 v 0.263): the battle no longer exists.
- Dead counters `standOpenBattleTicks` and `oi.toBattle`: already gone from `src` and `test`.
- `shieldHeld` scratch flag: checked; it is written and read inside one call.
- Task 6 "regather test hand-builds a contact", Task 8 "R3 floor rests on about 9 pucks" (superseded by R13.3), Task 11 "bal at 0 not yet down still loses lungeBal".
- Task 12's five debug-view minors (repeated "staggered", weak arrow test, pile-up hides numbers, untested fallback, no guard for a state without contacts): the debug view is a tool; `restoreGame` fills the missing lists.
- Task 13: `openIceBattles` band [0, 0.001]; calibration puck-loss `lo >= 0` (play.test holds `lo > 0`); `G_FLOOR` alias; puck on the netting without friction; scorecard row count (66 reference keys, 66 rows: nothing missing).
- Tasks 2 to 5 remaining minors not named above: none of those I could see from the ledger lines touches state, determinism or a bar.

## Rulings I disagree with

- **R14.1 (spin red carried because a clamp "changes play").** Wrong on the facts for the end-of-tick clamp: play, events and the golden hash are unchanged (I1). Fix now.
- **R13.1 (perf), in part.** Accepting 1.109 for avoidance is reasonable. Leaving the wall-clock clause red is not, because of where it sits in the test (I2). The ruling should have come with the reorder.
- **R13.8 (0-0 games 5 to 15 per 1,000).** The arithmetic for moving the bar is sound and 15 is generous (about three standard deviations above the 7 expected). My disagreement is with what followed: at 18 the red was filed as marginal. It is not marginal and it has a twin (I5).
- **R13.12 (cherryZoneShare 0.08 to 0.085).** "Noise at the edge" is a weak reason on the 1,000-game reading, and it leaves two bars for one measure (Minor 11). Small; I would have kept 0.08 and carried the red, as was done for every other knife-edge bar. Moot today because `hold.pressure` 0.12 took the reading under 0.08.
- **R13.11 (V.goal not set).** I agree with deferring, with one condition the ruling does not state: it must be the first step of the next re-tune (item 2 above), not folded in after penalties are tuned.

No disagreement with the Task 5 split rulings, the Task 8 `commit` removal, R13.3, R13.5, R13.6, R13.7, R13.13 or the owner-backed boards-battle bar.

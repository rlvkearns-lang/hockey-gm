# Penalties round: parked after Task 4

Parked on 2026-12-05 at the owner's decision to build the stats sim first (see the working agreement on the branch `season`). Branch `penalties-and-overtime`. Tasks 1 to 4 of `docs/superpowers/plans/2026-12-05-penalties-and-overtime.md` are built and reviewed: the game pool, the penalty box and strength, the empty net, and penalties called from real plays (about 3.25 power plays a team a game, untuned; power-play success about 10% and short-handed goals high until the shapes of Task 6 and the re-tune of Task 10). Tasks 5 to 10 are not started. Fast suite: 13 known reds of 896 (`packages/engine/test/KNOWN-RED.md`); the slow suite was last run after Task 1.

To resume: read the ledger below, then dispatch Task 5. The builders' rules and as-built notes follow the ledger.

## Ledger

```
# SDD ledger — plan: docs/superpowers/plans/2026-12-05-penalties-and-overtime.md
Spec: docs/superpowers/specs/2026-12-05-penalties-and-overtime-design.md. Branch penalties-and-overtime (off attributes-shots-handeye 69502ab + design + plan = 982369e).
Owner said "yes" to merging finished work into main (2026-12-05); the push to main was blocked by the permission classifier twice — NOT done; told the owner; do not work around.

## Pre-flight
| Tasks | Produces / consumes | Finding | Ruling |
|---|---|---|---|
| 3 / 9 | T3 test asserts goal.emptyNet; field listed under T9 | order | P1: T3 adds `emptyNet` to the goal event; T9 adds `strength` |
| 5 / 9 | T5 test "goal is not powerPlay"; strength field is T9 | order | P2: T5 asserts no box entry and even skater counts via strengthOf at the goal tick |
| 2 / 8 | sendToBox floor of three; OT adds a man instead | differs by period kind | P3: T8 owns the overtime variant; T2 builds regulation only |
| 8 / goldens | default regularSeason would change existing tied goldens | conflict with "plays as before" | P4: golden setups pass rules none explicitly from T8; one OT golden added |
| 7 / global | pull changes existing late-trailing games | allowed by "except where a task says" | P5: T7 re-pins |
| 1 | paths written as scripts/ and packages/engine/scripts | wording | P6: all script/test paths are under packages/engine |
| 2,4,5,6,7,8 | all touch bench.ts / strength.ts / types.ts | sequential, no conflict | none |
| each task self-check | tests agree with code named | clean except above | — |

Carried lists for Task 10: docs/superpowers/reviews/contact-and-flow-rulings.md (RF.1), attributes-rulings.md.
Task 1: dispatched (BASE 982369e, opus)
Task 1: implemented 982369e..335d86c (play-identical; scripts already ran on 4 threads so no speed gain: 46 games/min on 4 cores, 11.4 on one; speed wins ~1-2%; slow suite 54 min, 16 red of 46 same as base).
Task 1: review — spec ✅, quality Needs fixes: I-1 runGamesSync can hang if a worker dies. Fix round 1 sent to a0c926ceb82d53c32 (FIX_BASE 335d86c) with M-2, M-3, M-4, M-6, M-7.
Task 1: minor (deferred): pool lives in scripts/ and imports test code; the season package needs its own worker entry on src (M-1) — owned by the season plan.
Task 1: minor (deferred): eventHash/test (b) prove less than claimed (M-5).
Ruling T1.1: fit script's 16th-digit difference from seed-order summing accepted — cost if wrong: none.
Note for owner: real speed is 46 games/min on 4 cores (1.3 s a game effective), not 4x faster than before; a season of 1,312 games is about 28 min on this machine until the engine itself is profiled.
Task 1: fix round 1/5 (5 addressed, 0 open; commits 335d86c..38a0542)
Task 1: minor (deferred): pool stall path and async start-failure untested; async runGames hangs if a worker exits 0 without end.
Task 1: complete (commits 982369e..38a0542, review clean)
As-built for later tasks: any way back onto the ice other than bench.ts stepOn (the penalty box) must reset pos/vel/facing/bal/spin/jolt/grip to fresh +0 values, because noNegativeZero skips men off the ice. createGame/restoreGame call clearPlayerCaches. Pool: scripts/pool.ts runGames / runGamesSync, tasks measure|fit|hash.
Task 2: dispatched (BASE 38a0542, opus)
Task 2: implemented 38a0542..4374272. Review: spec ✅ (wantedOnIce takes GameSetup: accepted, Ruling T2.1 — it needs the lines; no cost). Quality Needs fixes: B1 side left a man short after release mid-change; B2 untested third-penalty start on a goal. Fix round 1 sent to aa2fa3b4193f82d83 (FIX_BASE 4374272) with minors 3,5,6,7,8.
Ruling T2.2: with a double minor and another minor running, a power-play goal releases the penalty with the least time remaining (NHL rule) — cost if wrong: a rare ordering difference.
Task 2: minor (deferred): special units always start from unit 0; with four D at 5-on-3 the same two D kill both units (Tasks 4/6 own); a PP unit can linger until the next allowed change after a release.
Task 2: fix round 1/5 (7 addressed, 3 open — A release mid-change when unit smaller than count (kill→5), B fitCount per-tick rebuild churn (2 v 3 for 8.5 s), C defence-only change deadlocks on slot labels; commits 4374272..1b14475)
Task 2: fix round 2 sent to aa2fa3b4193f82d83 (FIX_BASE 1b14475)
Task 2: fix round 2/5 (3 addressed, 0 open; commits 1b14475..9c3f9fb)
Task 2: complete (commits 38a0542..9c3f9fb, review clean)
Task 2: minor (deferred): hand-back to plain lines waits up to ~90 s after a penalty (mixed pairs; TOI credited to cur line meanwhile); fitList stops short if no substitute exists; 6 s short bound loose v 3.7 s seen; ordinary 5-on-5 changes leave a side short up to 3.5 s waiting for the bench door (pre-existing; look at in the season's profiling/polish).
Task 3: dispatched (BASE 9c3f9fb, opus)
Task 3: implemented 9c3f9fb..3a5a646. Review: spec ❌ / Needs fixes — Critical: extra man not always in slot X when short-handed, goalie cannot return (38–103 s); Important: test gaps. Fix round 1 sent to a9ea779fd78ce6463 (FIX_BASE 3a5a646) with minors 3 (faced-shot window), 4 (value 2–3 pts low), 5 (no shot from behind own goal line).
Task 3: minor (deferred to Task 7): icing cost of an empty-net miss; threat/defensive job values do not know own net is empty.
Task 3: fix round 1/5 (6 addressed, 0 open; commits 3a5a646..8c07ec8)
Task 3: complete (commits 9c3f9fb..8c07ec8, review clean)
Task 3: minor (deferred): slot swap gives the X man the swapped man's label (no effect seen).
Task 4: dispatched (BASE 8c07ec8, opus)
Task 4: implemented 8c07ec8..d40103e. 100 games: 3.25 PP/team, PP conversion ~10%, SH goals 0.24/game (high), boarding rare. Fast 21 red of 887 (11 carried + 10 new: 8 scenario tests, 2 certainty drift).
Ruling T4.1: scenario tests that force their own penalties or replay a seeded scene (bench.test x2, check.test glancing finish, strength.test x2, strength-changes x3) run with penalties.strictness 0, which keeps exactly the game they were written against; not a bar change. The two certainty readings (0.1574, 0.15038 v <0.15) are carried, not tuned. Told the owner. — cost if wrong: a mechanics test misses an interaction with real calls; the Watch games with real penalties cover that.
Task 4: review — spec ✅, engine sound; Needs fixes on tests/records: 3 strength-changes tests red because the new rules work (EN goal releases the man; kill may ice) → rewrite; stress test overruns RETURN_BOUND at strictness 0 (12.03 s) → trace; minors 3–8. Fix round 1 sent to ac5954b4c4ac26a76 (FIX_BASE d40103e). Ruling T4.1 narrowed to five tests, per test.
Task 4: note for Task 6/10: PP shots 1.41x even strength, PP in attacking zone 39% of PP time, PP shooting 5%; SH goals all from PP turnovers in the attacking zone; units play 5-on-5 jobs (shapes are Task 6).
Task 4: fix round 1/5 (7 addressed, 0 open; commits d40103e..2a6fc79)
Task 4: complete (commits 8c07ec8..2a6fc79, review clean)
Task 4: minor (deferred): RETURN_BOUND 12 s has no margin (extra man may keep the puck without limit); glassOut measured before the delay-of-game tightening; a console.log in the hard-clear test; note for Task 5: whistleFoul kills a shot already past the goalie even when the defending side fouled.
PARKED 2026-12-05 by the owner's decision (stats sim first). Tasks 5–10 not started. Committed copy of this ledger: docs/superpowers/reviews/penalties-round-parked.md.
```

## Builders' rules and as-built notes

# Rules for every implementer on this plan

- Repo /home/user/hockey-gm, branch `penalties-and-overtime`. Work in this checkout. All script and test paths in the briefs are under `packages/engine` unless they start with `docs/` or `apps/`.
- Do not dispatch subagents. Do not push (the controller pushes). No pull request. Never `git stash`, amend, rebase, squash or force-push.
- Deterministic engine: no Math.random, no Date in src; maths through dmath.ts; random draws from the game's stream; GameState plain JSON. `state.skaters` never changes length or order. Do not mutate a PlayerDef or Tactics object in place.
- Valuation matches execution.
- Never change an existing test bar, measure or tuning number to make a red test pass; never tune to chase a red. Already-red tests are listed in packages/engine/test/KNOWN-RED.md and are not yours to fix. If your change turns a listed red green or a green red, record it (reading and bar) in your report and in KNOWN-RED.md, marked new or now-green.
- Test-first: write the failing test, see it fail, implement, see it pass. Put the commands and their output in the report.
- Golden games: play-identical tasks must leave them untouched; other tasks re-pin with `npm -w packages/engine run golden:update` in a commit of its own after the behaviour commits.
- Commands: fast suite `npm -w packages/engine run test`; one file `npx vitest run test/<file>` inside packages/engine; `npm run typecheck`; `npm -w apps/debug run test`; perf `npx vitest run test/perf.test.ts` inside packages/engine (ratio gate must pass; the wall-clock clause is an accepted red on this machine). Long runs go in the background with a long limit. Do not run the slow suite unless your brief says so.
- Commit in small steps; end each commit message with the trailers your own session instructions give.
- Report: write the full report to the report file named in your dispatch; return only status (DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED), commits, a one-line test summary, concerns.

## As built so far
- Task 1: `noNegativeZero` (game.ts) skips men off the ice. Any way back onto the ice other than bench.ts `stepOn` (for example out of the penalty box) must reset pos, vel, facing, bal, spin, jolt and grip to fresh +0 values as `stepOn` and `onHisFeet` do. `createGame`/`restoreGame` call `clearPlayerCaches()` (src/caches.ts). Measurement games run through scripts/pool.ts (`runGames`, `runGamesSync`; tasks measure, fit, hash). Fast suite: 11 known reds of 819 (test/KNOWN-RED.md).
- Task 2: src/strength.ts (`strengthOf`, `situationOf`, `inBox`, `sendToBox`, `boxTick`, `releaseOnGoal` — least time remaining, `leaveBox`), src/units.ts (`unitsFor`), bench.ts `wantedOnIce(state, setup, side)` (takes the GameSetup). The bench has two paths: the old 5-on-5 code, untouched, for ordinary play, and a special path (`situationTick`, `deploymentFor`, `fitList`, `fitCount`, `continueList`, `relabel`, `fillUp`) used when a box is non-empty or a special deployment is in effect. Invariant, stated at `fitList`: a side's deployed list always holds exactly the `strengthOf` count, none boxed, no duplicates; every stored list goes through `fitList`; rebuilt only when the invariant breaks. `BenchState` has `special`, `deployed`, `onTick`, `offTick`. `REGULATION_SKATERS` and `MAX_RUNNING` are the seam for overtime. test/strength-changes.test.ts holds a per-tick `Watch` (no boxed man on, never over count, short at most 6 s, no bench off-and-on within 3 s, no change longer than 30 s): extend it rather than writing a new one.
- Task 3: `GoalieState.inNet`; `goalieOf(state, side)` (util.ts, re-exported by goalie.ts) returns null when he is out: read the goalie's body only through it. `pullGoalie` / `returnGoalie` in strength.ts; a pull waits for a shot he has already faced (`takeOut`, `facedAt`). With the goalie out exactly one listed man is in slot `X` (none with him in); `strengthOf` reports `{ skaters, goalie }`. The `goal` event has `emptyNet`. Empty-net shots: `emptyNetShot` serves both resolution and valuation. Left for Task 7: the icing cost of an empty-net miss; threat and defensive job values do not know their own net is empty. test/strength-changes.test.ts Watch bounds: goalie wanted back at most 12 s, man short with goalie out at most 8 s, exactly one X man.

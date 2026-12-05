# Penalties, Special Teams, Overtime and Shootout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every game ends with a winner, and its totals at all strengths read like the NHL: penalties out of real actions, power plays and kills, the pulled goalie, overtime and a shootout.

**Architecture:** Strength is derived from a penalty box list and a goalie-in-net flag in the plain-JSON `GameState`; the bench deploys "who should be on now" by situation; each situation has its own job list in the existing job system; penalties are a second outcome of actions the engine already resolves, valued the same way they are executed. Measurement tools run on worker threads first, because every later task measures with them.

**Tech Stack:** TypeScript, vitest, tsx, node `worker_threads`. Engine in `packages/engine` (deterministic: `dmath.ts`, `rng.ts`, no `Math.random`, no `Date`).

**Spec:** `docs/superpowers/specs/2026-12-05-penalties-and-overtime-design.md`

## Global Constraints

- Deterministic: same setup and seed give the same event log. New random draws use the game's stream (`rng.ts`). Maths through `dmath.ts`. `GameState` stays plain JSON.
- `state.skaters` never changes length or order. Do not mutate a `PlayerDef` or `Tactics` object in place.
- Valuation matches execution: whatever play does with a rating, a rule or a risk, the decision valuation judges the same way, by calling the same function where one exists.
- Builders never change an existing test bar, measure or tuning number to make a red test pass. Reds are recorded in `packages/engine/test/KNOWN-RED.md` (reading, bar, carried or new). Only Task 10 tunes.
- Every task that changes play re-pins the golden games in its own commit (`npm -w packages/engine run golden:update`), after the behaviour commits. Tasks marked play-identical must leave the goldens untouched.
- With `rules.overtime: 'none'` and no penalties possible (`TUNING.penalties.strictness = 0`), a game must play exactly as before this plan, except where a task says otherwise. Tests that need the old game use both.
- Existing 5-on-5 scorecard rows are measured on 5-on-5 time only from Task 9 on.
- Names: strengths are `even`, `powerPlay`, `shortHanded`; the extra-attacker slot is `X`; the setup field is `rules.overtime: 'regularSeason' | 'playoff' | 'none'`, default `regularSeason`.
- Commands: fast suite `npm -w packages/engine run test`; one file `npx vitest run test/<file>` inside `packages/engine`; `npm run typecheck`; `npm -w apps/debug run test`; perf `npx vitest run test/perf.test.ts` (ratio gate must pass; wall clock is an accepted red). The slow suite (`npm run test:calibration`) is run only in Tasks 1 and 10.
- Never `git stash`, amend, rebase, squash or force-push. No pull request.

## Review Focus

1. A penalty to a man whose line is due on: he must not step on, and his team must still ice a full legal unit (never below three skaters, never six without the goalie out).
2. A goal with a delayed penalty pending, and a power-play goal with two minors running: the right penalty is wiped or released, the other keeps its time.
3. The period ends with a man in the box or the goalie out: time carries over; the goalie is in net for the next faceoff unless the pull condition still holds.
4. A save/load of `GameState` in the middle of a power play, a delayed call, an empty net and a shootout resumes to the identical event log.
5. A team with a short bench (injuries later, validation minimums now: three forward lines, two pairs) with two men in the box still fills its units.

---

### Task 1: Many games at once, safe caches, cheap speed (play-identical)

**Files:**
- Create: `packages/engine/scripts/pool.ts`, `packages/engine/scripts/pool-worker.ts`, `packages/engine/test/pool.test.ts`
- Modify: `packages/engine/scripts/scorecard.ts`, `scripts/calibrate.ts`, `scripts/fit-valuation.ts`, `test/measures.ts` (only to split "play one game, return its measures" from "add them up"), `src/contact.ts`, `src/options.ts`, `src/contests/loose-race.ts`, `src/check.ts`, `src/util.ts` and the callers of `noNegativeZero`, `meetTime`, `landingOf`

**Interfaces:**
- Produces: `runGames<T>(jobs: { seed: number; args?: unknown }[], task: 'measure' | 'fit', opts?: { threads?: number }): Promise<T[]>` — results in job order, whatever order workers finish; `threads` defaults to the core count, `1` runs in-process.
- Produces: `clearPlayerCaches(): void` exported from `src/index.ts`; the caches keyed by `PlayerDef` (`contactMoves`, `intentMoves`, loose-race `moves`) become `WeakMap`s if they are not already, and anything keyed by a string id or held in a module-level `Map` is keyed by the object or cleared at `createGame`.

- [ ] **Step 1: Failing tests** in `pool.test.ts`: (a) `runGames` over seeds 1..8 with `threads: 4` deep-equals the same call with `threads: 1`; (b) two games in one process with *different* rosters that reuse the same player ids give the same event-log hashes as each played alone in a fresh process order (play A, B, then A again: A's hash equal both times).
- [ ] **Step 2:** Run; (a) fails for "not defined"; (b) passes or fails: record which. If (b) fails, that is finding I4 shown.
- [ ] **Step 3:** Build the pool and the cache fix; move the scorecard, calibrate and fit scripts onto `runGames`. Sums are added in seed order so printed numbers are bit-identical to before.
- [ ] **Step 4:** The four speed wins, one commit each, each with the goldens untouched: `noNegativeZero` applied to on-ice men only; `meetTime` computed once per pair per tick; `landingOf` without per-call allocations; the `indexOf` in `check.ts` replaced by the index cache.
- [ ] **Step 5:** Verify: fast suite red set equals `KNOWN-RED.md`; goldens unchanged (`golden.test.ts` green without a re-pin); `npm run scorecard -- --label speed-check --games 100` prints the same numbers as the same command at the base commit (run both; diff the tables; delete the scratch output); report games per minute before and after on four cores and the perf ratio.
- [ ] **Step 6:** Run the slow suite once on the pool to prove it (`npm run test:calibration`), and record the wall time before and after. Its red set must equal the slow table plus the expected puck-jump row; write that row.
- [ ] **Step 7:** Commit.

### Task 2: Strength, the box, and deployment by situation

**Files:**
- Create: `packages/engine/src/strength.ts`, `src/units.ts`, `test/strength.test.ts`, `test/units.test.ts`
- Modify: `src/types.ts`, `src/game.ts`, `src/bench.ts`, `src/faceoff.ts`, `src/jobs.ts`, `src/job-targets.ts`, `src/validate.ts`, `src/index.ts`, `src/tuning.ts`

**Interfaces:**
- Produces in `types.ts`: `Position` gains `'X'`; `BoxEntry = { skaterId: string; call: PenaltyCall; minutes: 2 | 4; startsAt: number | null; endsAt: number | null }` (seconds of live game clock; `null` while waiting behind another penalty); `GameState.box: Record<Side, BoxEntry[]>`; `Lines` gains optional `powerPlay?: string[][]`, `penaltyKill?: string[][]`, `overtime?: string[][]`; `PenaltyCall = 'tripping' | 'hooking' | 'slashing' | 'highSticking' | 'holding' | 'interference' | 'roughing' | 'boarding' | 'crossChecking' | 'delayOfGame'`.
- Produces in `strength.ts`: `strengthOf(state): Record<Side, { skaters: number; goalie: boolean }>`; `situationOf(state, side): 'even' | 'powerPlay' | 'shortHanded'` (by skater count only; equal counts are `even`); `inBox(state, skaterId): boolean`; `sendToBox(state, side, skaterId, call, minutes): void` (comes off at once, starts now or waits if two are already running); `boxTick(state): string[]` (ends penalties whose time is up, starts waiting ones, returns the ids released); `releaseOnGoal(state, scoredAgainst: Side): string | null` (oldest running minor of that side, only if it was short-handed).
- Produces in `units.ts`: `unitsFor(team: TeamDef): { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] }` — the setup's own lists if given and valid, else picked: power play two units of five (first: the best four forwards and best defenceman by a power-play rating; second: the next), kill two units of four (two forwards, two defencemen) by a kill rating, trios (two forwards and a defenceman) by overall. The rating formulas live in `TUNING.units`.
- Produces in `bench.ts`: `wantedOnIce(state, defs, side): { slot: Position; id: string }[]` — the single answer to "who should be on now"; never a man in the box; the count equals `strengthOf(state)[side].skaters`. The existing change mechanics move men towards it.

- [ ] **Step 1: Failing tests.** `strength.test.ts`: with one home man sent to the box, `strengthOf` is 4 v 5 and `situationOf` is `shortHanded` / `powerPlay`; a third concurrent penalty leaves 3 skaters and its entry has `startsAt === null`, then starts when the first ends; `releaseOnGoal` releases the oldest running minor and returns `null` at even strength; a 4-minute entry released on a goal in its first two minutes keeps exactly 2:00. `units.test.ts`: picked units have the right sizes, no goalie, no duplicates inside a unit; given lists are used verbatim. A game test: put a man in the box by `sendToBox` at a faceoff in a `'none'`-overtime game; for the next 120 s of live clock his side has exactly 4 skaters on the ice at every tick after the changes settle (allow the change itself), he is never on, then he steps on within 5 s of release and the side is back to 5. Save/load mid-penalty resumes to the same log.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement. Faceoff line-ups for four and three skaters (the missing winger's spot is left empty; with no centre the best faceoff rating on the ice takes the draw). Job lists with fewer men: the 5-on-5 lists with the last jobs dropped, as `assignTeamJobs` already allows (shapes come in Task 6). The released man leaves from the box door (`TUNING.box.door`, on his bench side at the red line) as a skater.
- [ ] **Step 4:** Tests pass; with no one ever sent to the box the goldens are untouched (this task is play-identical for existing games). Fast suite red set unchanged; typecheck; debug app tests.
- [ ] **Step 5:** Commit.

### Task 3: The empty net

**Files:**
- Modify: `src/types.ts`, `src/goalie.ts`, `src/shots.ts`, `src/actions.ts`, `src/options.ts`, `src/lanes.ts`, `src/rebounds.ts`, `src/passing.ts`, `src/job-targets.ts`, `src/referee.ts`, `src/game.ts`, `src/bench.ts`, `src/strength.ts`
- Test: `test/empty-net.test.ts`

**Interfaces:**
- Produces: `GoalieState.inNet: boolean`; `goalieOf(state, side): GoalieState | null` in `goalie.ts` (null when out) — every read listed in the design's map goes through it; `pullGoalie(state, side): void` and `returnGoalie(state, side): void` in `strength.ts` (the goalie skates to his bench; the extra man is wanted in slot `X` through `wantedOnIce`; `strengthOf` shows 6 skaters, no goalie).
- Produces: shot resolution with no goalie: a shot on line between the posts and under the bar scores unless a skater blocks it; `shotQuality`-side valuation returns that same chance (lane-blocked chance only).

- [ ] **Step 1: Failing tests:** with the away goalie pulled, a clean wrist shot from 20 m at the open net scores in at least 95 of 100 seeds and the `goal` event has `emptyNet: true`; a shot with a defender standing in the lane is blocked as often as the lane function says; the carrier's shoot option from his own half at an empty net is valued above the same shot at a goalie; the pulled side has 6 skaters after the change and one is in slot `X`; `returnGoalie` puts him back in the crease before the next faceoff; save/load with the net empty resumes identically.
- [ ] **Step 2–4:** Fail, implement, pass. No existing game pulls a goalie yet, so goldens are untouched.
- [ ] **Step 5:** Commit.

### Task 4: Penalties out of real actions

**Files:**
- Create: `src/penalties.ts`, `test/penalties.test.ts`
- Modify: `src/contests/poke-check.ts`, `src/contests/board-battle.ts`, `src/contests/net-front.ts`, `src/contact.ts`, `src/check.ts`, `src/referee.ts`, `src/game.ts`, `src/goalie.ts` (goal → `releaseOnGoal`), `src/faceoff.ts`, `src/options.ts`, `src/actions.ts`, `src/tuning.ts`, `src/types.ts`, `src/events.ts`

**Interfaces:**
- Consumes: `sendToBox`, `boxTick`, `releaseOnGoal`, `situationOf`.
- Produces: `TUNING.penalties = { strictness: number; base: Record<PenaltySource, number>; discipline: number; aggression: number; tired: number; beaten: number; poise: number; doubleMinorHighStick: number; cost: number }` with `PenaltySource = 'pokeBeaten' | 'pokeBehind' | 'stickLift' | 'hitBoards' | 'hitLate' | 'hitHigh' | 'pin' | 'netFront'`.
- Produces: `foulChance(source, offender: PlayerDef, ctx: { energy: number; beaten: number; ownNetThreat: number }): number` — the one function both play and valuation call; `callFor(source, rng): { call: PenaltyCall; minutes: 2 | 4 }`; `tryFoul(state, defs, source, offenderIdx, victimIdx): boolean` (draws; on a foul, records it for the referee).
- Produces: event `penalty: { offender, victim, call, minutes, source }` and `penaltyEnd: { skaterId, reason: 'served' | 'goal' }`.
- In this task every foul stops play at once (the delayed call is Task 5). Faceoff in the offender's end. Delay of game: a puck leaving the rink from the defensive zone, last touched by a defender, untouched on the way: always called.
- No icing for a short-handed team: `hybridIcing` does not start for it, and `hardClearValue` drops `ICING_LOSS` for it.
- Valuation: a check, hit or pin option subtracts `foulChance × TUNING.penalties.cost × (weight by score and time as `sitBack` already does)`.

- [ ] **Step 1: Failing tests:** `foulChance` falls as discipline rises and is 0 at `strictness` 0; a poke check resolved as `beaten` from behind fouls more often than a square one over 2,000 draws; a foul gives a `penalty` event, the offender in the box, play stopped, the faceoff in his end; a goal against the short-handed side emits `penaltyEnd` with reason `goal` and the man steps out; a short-handed hard clear down the ice gives no `icing` event; an over-the-glass clear from the defensive zone gives `delayOfGame`; with `strictness` 0 the goldens' play hashes are identical to before the task (assert against the committed hashes before any re-pin).
- [ ] **Step 2–4:** Fail, implement, pass. Set `strictness` and the bases by hand so 100 games give between 2 and 4 power plays a team (not a tune: a working start; Task 10 fits it). Report the 100-game numbers.
- [ ] **Step 5:** Re-pin the goldens in their own commit. Update `KNOWN-RED.md` to the new fast red set, carried or new, nothing chased.

### Task 5: The delayed penalty

**Files:**
- Modify: `src/penalties.ts`, `src/referee.ts`, `src/game.ts`, `src/bench.ts`, `src/types.ts`
- Test: `test/delayed-penalty.test.ts`

**Interfaces:**
- Produces: `GameState.delayedPenalty: { side: Side; offenderId: string; victimId: string; call: PenaltyCall; minutes: 2 | 4; source: PenaltySource } | null`. A second foul by the same side during the delay is queued in a list on the same field (`also: ...[]`).
- Rule: a foul by the side without the puck sets it and play goes on; the whistle comes when the offending side controls the puck (same test as the delayed-offside touch), at any other stoppage, or at a goal. A goal by the other side wipes one pending minor (the first). While pending, the non-offending goalie is pulled once his side controls the puck beyond its own blue line, and returns at the whistle.

- [ ] **Step 1: Failing tests:** a foul by the defending side with the attackers in control emits no stop for at least one tick, the attackers' goalie leaves, a sixth attacker steps on; the offending side touching the puck stops play and the `penalty` event follows; a goal during the delay means no box entry for a minor and the goal is not `powerPlay`; a foul by the side in control stops at once; save/load mid-delay resumes identically.
- [ ] **Step 2–5:** Fail, implement, pass, re-pin goldens in their own commit, commit.

### Task 6: Power-play and penalty-kill shapes

**Files:**
- Modify: `src/jobs.ts`, `src/job-targets.ts`, `src/team-play.ts`, `src/options.ts`, `src/tactics.ts`, `src/tuning.ts`, `src/bench.ts`
- Test: `test/special-teams.test.ts`

**Interfaces:**
- Consumes: `situationOf`, `unitsFor`, `wantedOnIce`.
- Produces: job lists by situation in `phaseJobs`: power play in the zone `ppPoint`, `ppHalfWallStrong`, `ppHalfWallWeak`, `ppBumper`, `ppNetFront` (1-3-1); kill of four `pkHighStrong`, `pkHighWeak`, `pkLowStrong`, `pkLowWeak` (box) and of three `pkHigh`, `pkLowStrong`, `pkLowWeak` (triangle); 6-on-5 adds `netFront2`. Targets in `job-targets.ts`. Tactics gain optional `penaltyKill?: 'passive' | 'pressure'` (default `passive`): under `pressure` the nearest high man pressures the puck on the half-wall and point.
- Bench: `wantedOnIce` sends the power-play unit and the kill unit by situation; units change on their own shift length (`TUNING.units.shiftSeconds`: power play 60, kill 40 **[my call]**).
- Valuation on the kill: the hard clear's value rises (no icing, time killed); on the power play, possession's value in the zone rises so the unit sets up rather than forcing a shot at once. Both are terms in `TUNING.specialTeams`, hand-set, fitted in Task 10.

- [ ] **Step 1: Failing tests:** in a scene with the puck held at the half-wall on a 5-on-4, after 3 s the five attackers stand within 2.5 m of their 1-3-1 spots and the four defenders form a box whose corners lie between the puck and the net; on 5-on-3 the kill is a triangle; over 60 short-handed minutes across seeds the killing side's clears outnumber its controlled exits; over 200 power plays the unit's shots per two minutes are at least 1.5 times the same teams' 5-on-5 rate; first power-play unit is on at the faceoff after a call.
- [ ] **Step 2–5:** Fail, implement, pass, re-pin goldens in their own commit, commit. Report power plays, power-play success and short-handed goals from 100 games.

### Task 7: Pulling the goalie late

**Files:**
- Modify: `src/bench.ts`, `src/strength.ts`, `src/options.ts`, `src/tuning.ts`
- Test: `test/pulled-goalie.test.ts`

**Interfaces:**
- Produces: `TUNING.pull = { downOne: 120, downTwo: 210, needZone: 'offensiveHalf' }` (seconds left in the third period or later; **[my call]** inside the design's ranges); `shouldPull(state, side): boolean`; the goalie returns on any goal, a lead change, or the period's end.
- Valuation: the leading side's long shot at the empty net is valued by its real chance (Task 3) minus the icing it risks when it misses.

- [ ] **Step 1: Failing tests:** trailing by one with 110 s left and the puck in the offensive half, the goalie is out within 10 s and the side has 6 skaters; trailing by three, never; a goal either way puts him back for the next faceoff; over 300 forced one-goal endings (start state: period 3, 150 s left, one-goal game) empty-net goals happen in 20 to 60% and the trailing side ties in 5 to 25% (new bars of this plan, wide on purpose; Task 10 narrows them against the NHL).
- [ ] **Step 2–5:** Fail, implement, pass, re-pin goldens in their own commit, commit.

### Task 8: Overtime, the shootout and the winner

**Files:**
- Create: `src/shootout.ts`, `test/overtime.test.ts`, `test/shootout.test.ts`
- Modify: `src/types.ts`, `src/game.ts`, `src/constants.ts`, `src/stats.ts`, `src/validate.ts`, `src/bench.ts`, `src/strength.ts`, `src/jobs.ts`, `test/game.test.ts` (the three-periods test passes `rules: { overtime: 'none' }`)

**Interfaces:**
- Produces: `GameSetup.rules?: { overtime: 'regularSeason' | 'playoff' | 'none' }` (default `regularSeason`); `Phase` gains `'shootout'`; `GameState.shootout: { round: number; attempts: { side: Side; shooterId: string; goal: boolean }[] } | null`.
- Regular season: one period of 300 s at 3-on-3 (trios from `unitsFor`), sudden death; a penalty adds a skater to the other side instead of removing one below three (4-on-3, then 5-on-3). Playoff: 1,200 s periods at 5-on-5 until a goal, with intermissions.
- Produces in `shootout.ts`: `shootoutRating(def: PlayerDef): number` (wristAccuracy, puckHandling, handEye, poise; weights in `TUNING.shootout`); `shootoutOrder(team, defs): string[]`; `attemptChance(shooter, goalie): number` centred on `TUNING.shootout.base` 0.32; `shootoutStep(state, defs): void` — one attempt per step, home shoots second, three rounds then one at a time, ends as soon as the result is decided. Event `shootoutAttempt: { shooter, goalie, goal, round }`.
- Produces: `GameResult.winner: Side | null`, `decidedIn: 'regulation' | 'overtime' | 'shootout' | null`, `gameWinningGoal: { scorer: string; period: number; clock: number } | null`; a shootout win adds 1 to the winner's score and to no player's goals.

- [ ] **Step 1: Failing tests:** 60 games under `regularSeason`: every result has a winner; games tied after three periods play a fourth of at most 300 s with 3 skaters a side at its faceoff; an overtime goal ends the game at that tick; scoreless overtimes go to `shootout` and end with unequal attempts' goals after equal attempts (or mid-round when decided inside the first three); under `playoff` no game has a `shootoutAttempt` and overtime sides have 5 skaters; under `none` results are as before this plan (goldens' hashes for a `'none'` game unchanged by this task); `attemptChance` rises with the shooter's rating and falls with the goalie's; save/load mid-shootout resumes identically.
- [ ] **Step 2–5:** Fail, implement, pass. The golden games are pinned under `'none'` and, added in this task, one game under `regularSeason` that reaches overtime (find a seed). Re-pin in its own commit. Commit.

### Task 9: The record, the measures and the reference numbers

**Files:**
- Modify: `src/stats.ts`, `src/types.ts`, `src/events.ts`, `src/game.ts` (time on ice by situation), `test/measures.ts`, `scripts/nhl-reference.ts`, `scripts/scorecard.ts`, `scripts/calibrate.ts`, `test/scorecard.test.ts`, `test/interface.test.ts`
- Create: `scripts/fetch-nhl-reference.mjs`, `test/record.test.ts`, `docs/superpowers/specs/penalties-changes-for-viewer.md`

**Interfaces:**
- Produces: `PlayerLine` gains `pim`, `ppGoals`, `ppAssists`, `shGoals`, `shAssists`, `gwg`, `toiEven`, `toiPp`, `toiSh`, `soAttempts`, `soGoals`; goalie line gains shots and saves by situation and `emptyNetSeconds`; `TeamLine` gains `ppOpportunities`, `ppGoals`, `timesShortHanded`, `ppGoalsAgainst`, `shGoals`, `enGoals`, `enGoalsAgainst`, `pim`. `goal` event gains `strength` and `emptyNet`. Plus/minus skips power-play goals.
- Produces: new `MeasureKey`s and scorecard rows: `powerPlaysPerTeam`, `ppPct`, `shGoalsPerTeam`, `enGoalsPerTeam`, `pimPerTeam`, `otShare`, `soShareOfOt`, `soSuccess`, `goalsAllStrengths`, `shotsAllStrengths`, `scoreSpread` (share of games with 7 or more goals by one side; finding I5) and `shutoutShare`. Existing rows are computed on 5-on-5 time and events only.
- `fetch-nhl-reference.mjs` reads the NHL stats service (hosts `api.nhle.com`, `api-web.nhle.com`, already allowed) for 2025-26 league totals and writes `data/nhl-reference-2025-26.json`; `nhl-reference.ts` takes every number it can from that file, each band's source marked `api` or `estimate`, and the eleven rows now marked "from memory" are settled one way or the other. Send no personal details and a generic client name.

- [ ] **Step 1: Failing tests** in `record.test.ts`: in a game with at least one power-play goal (find a seed), the scorer's `ppGoals` is 1, no on-ice man's plus/minus moved, team `ppGoals` and the opponent's `ppGoalsAgainst` agree, `toiEven + toiPp + toiSh` equals `toiSeconds` for every skater, team `pim` equals the sum of `penalty` minutes; `scorecard.test.ts` has the new rows.
- [ ] **Step 2–4:** Fail, implement, pass. Run the fetch; commit the JSON; where a reference band moves because the real number differs from the old band, list each one in the report (old band, API value, new band): the controller rules on them.
- [ ] **Step 5:** Write `penalties-changes-for-viewer.md` (new events, fields, slot `X`, phases) for the parked viewer. Commit.

### Task 10: The re-tune and close-out

**Files:**
- Modify: `src/tuning.ts`, `scripts/fit-valuation.ts`, `test/valuation-fit.ts`, tests named below, `test/KNOWN-RED.md`
- Create: `docs/superpowers/reviews/engine-scorecard-penalties.md`

Work in this order, measuring with the pool; write each step's before and after into the report.

- [ ] **Step 1: Carried fixes that are code, not numbers** (each test-first): the puck goes to the winner's blade after a won poke check (`maxPuckJump` under 1.2 m again); the screened-shot lift skips a tied-up or leaving screener as `tryTip` does (N1); `screenTipCohorts` takes the tie (N3); `hardClearOutlook` skips leaving and steered men (M3); generated goalies get a real durability (M9); `protect` joins `fit-valuation.ts` (I3 of contact and flow); `shotQuality` behind the goal line.
- [ ] **Step 2: Refits, jointly:** goal chance with the shot-distance scale (R13.11), the pass fit, protect's pressure term, the screened-shot cohort (N2), the `night` terms against `scoreSpread` and `shutoutShare` (I5). Run the fit on seeds 1–128 and again on 129–256; a term is taken only if both agree within its standard error.
- [ ] **Step 3: Special teams:** fit `penalties.strictness` and bases to the power-play target; `specialTeams` terms to power-play success and short-handed goals; `pull` numbers and `shootout.base` to their rows; overtime share is read, not tuned (it follows from the score spread).
- [ ] **Step 4: The certainty question:** run the certainty tests on team pairs 7–12 at commit 850058c and at the head; report whether the family's rise is noise.
- [ ] **Step 5: Parity:** read the style-parity and undrawn-push tests after the refit; report, do not chase beyond the fitted terms.
- [ ] **Step 6:** Scorecard on 1,000 games (`npm run scorecard -- --label penalties --games 1000`), the slow suite, the fast suite, perf, typecheck, debug app tests, browser golden. Rewrite `KNOWN-RED.md` to the final sets. For every pre-existing bar that conflicts with another or with the API reference, do not move it: list it with both readings and which is closer to the NHL number, for the controller and the owner.
- [ ] **Step 7:** Re-pin goldens in their own commit; commit the scorecard and the report's summary.

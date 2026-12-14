# Rookie seasons at the NHL's rate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A rookie who blows it out of the water turns up as often as in the NHL, and the usual top rookie scores what the NHL's does.

**Architecture:** No rule on points. A small share of the best kids of a class arrive closer to ready (a narrower gap between level and ceiling at 18), and the scorecard gains rows that hold the rookie numbers to the NHL's. One tuning task, measured with the multi-season scorecard.

**Tech Stack:** `packages/league` (`prospects.ts` `levelAt`, `tuning.ts`, `scripts/seasons-scorecard.ts`), vitest, tsx.

**Spec:** `docs/superpowers/specs/notes-league.md`, section "Rookie seasons at the NHL's rate" (the owner's words, the NHL's numbers, the bars).

## Global Constraints

- The bars, on an 82-game pace (a season here is 84 games: points x 82 / 84), pooled over the seeds and seasons 2 to 10 of each: the top-scoring rookie's mean 60 to 72; a season with a rookie at 70 or more in 15% to 45% of seasons; at 80 or more in 5% to 25%; rookies with 40 or more a season, mean 5 to 10. A rookie is the Calder's rookie (`TUNING.awards.calder`: under `maxAge`, `maxGames` or fewer before).
- No cap, floor or bonus on anything a rookie does in a game; only how ready a kid is when he arrives.
- Every existing row of `npm run seasons:scorecard -- 3 10` stays IN (the first overall pick's grade, the dressed players' overall, the ten best skaters, the scoring leader, the awards, the fights, the market, the save sizes). A row that goes OUT is a stop: report it, do not move its band.
- The owner has agreed that the pinned ten-season results move. Re-record exactly these, each in its own commit line of the report with the old and the new value: the two ten-season pins and the pinned `gameOf` hash in `packages/league/test/draft.test.ts` only if they fail, and any `PINS` table entry that fails for this reason alone. No other test's bar changes; a test that fails for another reason is a stop.
- `TUNING.scouting.gem` is not edited. Saves keep loading: a prospect's level is never stored for a man without rights, so nothing in a save changes shape.
- Deterministic: the new draw is a stream of the seed and the prospect's id, like the gap's.

## Review Focus

1. The draft's value: do the ready kids all go first overall and make the first pick a sure star (the first overall pick's grade row and the lottery rows stay IN, but also look: a top pick who is ready at 18 must still be able to stall).
2. Old saves mid-season: a prospect already in a save keeps the level he has (levels of men with rights are stored); only new classes get the new draw. Check a save made before this task loads and plays a season.
3. The scouts: a kid who is ready now should read that way (`readyNow` in the scouts' read already exists); check one such kid's report does not call him a project.
4. Real prospects (the real 2026 class in the data): the same rule applies to them at the first draw, or they are left as they are; say which and why.
5. Too many: a class with two or three ready kids in the same year happens some of the time in the NHL (2005-06, 2006-07, 2017-18); never in ten seasons would be wrong, every year would be wrong.

---

### Task 1: A few kids arrive nearly ready

**Files:**
- Modify: `packages/league/src/prospects.ts` (`levelAt`), `packages/league/src/tuning.ts` (`prospects.gap`), `packages/league/scripts/seasons-scorecard.ts` (four rows), `packages/league/test/prospects.test.ts`, `packages/league/test/draft.test.ts` (the pins only, as above)

**Interfaces:**
- Produces: `TUNING.prospects.gap.ready = { chance: number; ceil: number; gap: [number, number] }`: a prospect whose ceiling is at least `ceil` has `chance` of drawing his gap evenly from `gap` (overall points) in place of the usual draw. Start from `{ chance: 0.12, ceil: 88, gap: [3, 9] }` and fit `chance`, `ceil` and the range to the bars.

- [ ] **Step 1: Add the four rows to the scorecard first** (the top rookie's mean pace, the share of seasons with a 70, with an 80, rookies with 40 or more a season; bands as in Global Constraints; printed in the details: each season's top rookie with age, games and points). Run `npm run seasons:scorecard -- 3 10` at today's tuning and put the four readings in the report (they are expected OUT: the measured top-rookie mean is about 50).
- [ ] **Step 2: A unit test** in `prospects.test.ts`: over 20,000 drawn prospects with a ceiling of 92, the share with a level at 18 within 9 of the ceiling is within a third of `chance`; with a ceiling under `ceil`, none from the ready draw (the share matches the old rule's tail); the same seed and id give the same level.
- [ ] **Step 3: Implement the draw in `levelAt`** (its own stream label, so the usual gap draw of every other prospect is untouched).
- [ ] **Step 4: Fit.** Change only `ready` (and, if the usual top rookie is still short of 60 with the rare ones right, say so and stop: that is a second lever, the arrival of ordinary first-rounders, and it needs a ruling). Use the scorecard's `TUNE` merge to try values without editing the file. Stop when the four rows and every old row are IN on seeds 1 to 3; then check seeds 4 to 6 once without refitting and report them.
- [ ] **Step 5: The suite.** `cd packages/league && npx vitest run`. Re-record only the pins named in Global Constraints, with old and new values in the report. `cd apps/game && npx vitest run` and `npm run typecheck` pass.
- [ ] **Step 6: Commit.**

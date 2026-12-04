# Contact and Flow (engine) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play flows: contact between bodies is one continuous, physical model (balance, spin, wind, the last knock, one parity draw scaling the amounts), a carrier in contact keeps playing, seated battles remain only on the boards and at the net front, forwards cover from where the play is, the carrier's valuation sees contact as it will really go, and the scorecard holds every round-2A band with takeaways in band.

**Architecture:** Still one pure TypeScript package (`packages/engine`) stepping a plain-JSON `GameState`. Each skater gets a `BodyState` in `state.bodies` (parallel to `state.skaters`, as `state.plans` is); pairs touching are in `state.contacts`; a hitter's decision to finish a check is in `state.checks`. A new module `contact.ts` holds the model (landing, brace, the draw, the amounts, the push, the closed-form keep chance) and is called from the pair loop that `bodies.ts resolveBodies` already runs; `skating.ts` steps the body between contacts. The hit contest, the `ride` and `lean` engagements, the stagger list and the open-ice board battle are removed; the board battle, the net-front battle, the poke check, the loose race and the `boxOut` and `tieUp` engagements stay. The viewer is parked: nothing under `apps/viewer` is edited, and its tasks are in `2026-12-04-contact-and-flow-viewer.md`.

**Tech Stack:** TypeScript (strict), npm workspaces, Vitest, tsx. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-contact-and-flow-design.md`. Evidence and today's code with file:line: `docs/superpowers/specs/findings-contact-and-flow.md`. The owner's words: `docs/superpowers/specs/notes-engine-play.md`, last section.

## Global Constraints

- Determinism: all randomness comes from the game's `Rng`; all transcendental maths goes through `packages/engine/src/dmath.ts` (`dexp, dlog, dsin, dcos, datan, datan2, dtanh, dpow, hypot3`) and `hypot2` from `vec.ts`. No `Math.random`, `Date`, `performance`, `Math.sin/cos/atan2/exp/pow/hypot` or `**` under `packages/engine/src` (`test/purity.test.ts`). `Math.sqrt`, `Math.abs`, `Math.min`, `Math.max` are fine.
- Resumable: every new piece of state is plain JSON inside `GameState`, initialised in `initialState` (`game.ts`) and `stateWith` (`test/helpers.ts`), reset where a whistle or a line change must reset it (`faceoff.ts stopPlay`, `bench.ts`), and filled with its initial value by `restoreGame` when a snapshot lacks it. `test/resume.test.ts` stays green and gains the cases each task names. Module-level scratch is allowed only for derived values rebuilt from state.
- Parity: a contact's one draw is against `winProb` (`contests/core.ts`), clamped to `[0.1, 0.9]`; every other chance is clamped to `[0.03, 0.97]`. One draw per contact: no second draw for the puck, the fall or the degree, and no draw per tick.
- Nothing is scripted and no timer stops play or forces an outcome. A man is slow, down or up because of `bal`, `wind` and `spin`, never because a tick count ran out. `downT` is written only by `skating.ts` (as a reading of `bal`).
- Valuation matches execution: `options.ts` takes every chance about contact from `contact.ts` (the same functions the resolver uses). No term that lowers an option's value without a counterpart in execution.
- Public surface (`src/index.ts` and every type reachable from it) is additive only. No new required field on `SkaterState` or `GoalieState`; no value removed from `ContestKind`, `ContestStages`, `ContestOutcome`, `HitDegree`, `Engagement['kind']` or any event detail; `state.staggered` and `ContestData.boardBattle.openIce` stay in the types (unused). Every change to an existing field's or event's meaning is written in the task's commit message under a line `Meaning changes:` (Task 14 collects them).
- Nothing under `apps/viewer` is edited or run by hand. `npm run typecheck` (which includes the viewer) must pass after every task; a viewer typecheck failure is a defect of the task. Viewer test failures caused by changed play are listed in the task report and not fixed. `apps/debug` is edited where an engine change breaks its typecheck or tests, and in Task 12.
- Tunable numbers go in `packages/engine/src/tuning.ts` in the groups named here (`body`, `contact`, `check`). Before Task 13 set them once so the task's own tests pass; do not tune toward game totals.
- Performance: `test/perf.test.ts` stays green after every task (CPU ratio within tolerance of `PERF_RATIO_BASELINE` 7.1; best of five under 2.5 s). Do not remove simulation detail to go faster.
- Units: metres, seconds, radians, kilograms, kg m/s for impulse. Attack-relative: `rx = x * attackDir[side]` (toward the attacked net; own blue line at -7.62, red line at 0), `ly = y * attackDir[side]`. A contact's line `n` is the unit vector from its first man (`a`, first in `state.skaters`) to its second (`b`).
- Commands. After every task: `npm -w packages/engine run test`, `npm -w apps/debug run test`, `npm run typecheck`, `npm run test:browser` must pass. Also run `npm test` (adds the viewer's suite) and list its viewer failures. `npm run test:calibration` only where the task says.
- Golden re-pin: a task that changes play on purpose runs `npm -w packages/engine run golden:update`, then `npm run test:browser`, and commits `packages/engine/test/golden-expected.ts` with a line `Golden re-pinned: <reason>`. Tasks 1, 3 and 12 must not change play: the golden file stays untouched.
- Guard rails for every play-changing task before Task 13 (already in `test/play.test.ts`): seeds 1, 2, 3 complete; goals 1 to 5 a team on average; no `NaN`; the puck is never left alone 15 s (`test/robustness.test.ts`, slow suite, run it in Tasks 7, 9 and 13); determinism and resume green. Other existing guards a task moves are named in that task; any other guard that goes red is a defect.
- Commit after every task with the message given. Commit trailers are added by the controller's rules file.

## Review Focus

1. **More than one draw, or a pick hiding in the amounts.** A second `rng` call per contact (for the puck, the fall, the degree, a per-tick roll), or amounts snapped to a few values. Expect exactly one `rng.next()` per new `Contact` (Task 5's counting test), `degree` on the `hit` event derived from the amounts and read by nothing in the engine, and the bin guards of Task 8.
2. **A timer in disguise.** `downT` set to a constant, a stagger that ends by tick count, a check that "recovers" for a fixed time, a contact kept for its own sake. Expect `downT` written only in `skating.ts stepBody`, time down varying with how far balance fell and with a second knock (Task 4), and no `untilTick` in any new state.
3. **Valuation and execution drifting apart.** `options.ts` computing its own contact odds, or `openIceKeep` surviving under another name. Expect `options.ts` to import its keep chance from `contact.ts` only, and the slow-suite check of Task 10.
4. **State that does not survive a snapshot.** `bodies`, `contacts` or `checks` not restored, a contact's `u` re-drawn after a restore, scratch that carries meaning. Expect the four new resume cases (mid-contact, a man down, a check being finished, a grip half drained) to finish identically.
5. **Feedback loops.** Men falling in piles, spin fighting steering, a carrier nobody can dispossess, a carrier who stands because every option looks like a loss. Expect the pile-up guard, falls 4 to 20 a game before the re-tune, spin capped and decaying, and the 15 s no-touch guard unchanged.
6. **Surface drift.** A removed union member, a required field on `SkaterState`, a `hit` event without `result` and `degree`, a viewer typecheck error. Expect `npm run typecheck` green in every task and `test/interface.test.ts` extended, not loosened.

---

## File Structure

```
packages/engine/src/
  types.ts            MODIFY  BodyState, LegState, Landing, ContactAmounts, ContactRecord, Contact, Check; GameState.bodies/contacts/checks; event additions
  tuning.ts           MODIFY  groups body, contact, check; cover.abovePuck, cover.ownLine; shorter battle stages; removes nothing a test of another module reads until its task
  skating.ts          MODIFY  Movement gains recovery rates; stepSkater takes a BodyState; stepBody (spin, balance, wind, the fall and getting up, legs)
  contact.ts          CREATE  the model: landingOf, braceOf, contactChance, rawContact, scalesOf, resolveOnset, sustain, losePuck, contactLoad, survives, keepThrough
  bodies.ts           MODIFY  resolveBodies calls contact.ts for pairs newly touching and for pairs staying together
  check.ts            CREATE  the decision to finish a check and its steering (from contests/hit.ts)
  contests/hit.ts     DELETE  (Task 8; hitChance's weights move to TUNING.contact)
  contests/core.ts    MODIFY  registry without the hit contest
  contests/board-battle.ts  MODIFY  open-ice paths removed; shorter stages
  contests/net-front.ts, contests/poke-check.ts   MODIFY  shorter round; a missed lunge costs balance
  engagements.ts, engage-state.ts   MODIFY  only boxOut and tieUp start; tie readers also read contactLoad
  brain.ts            MODIFY  protect is a moving shield
  options.ts          MODIFY  every pressed option valued with keepThrough; openIceKeep gone
  job-targets.ts      MODIFY  limitCover; takeCarrier without the 0.7 m press
  turnovers.ts, stats.ts, faceoff.ts, bench.ts, game.ts, goalie.ts   MODIFY  wiring
packages/engine/test/
  measures.ts, measures.test.ts, play.test.ts   MODIFY  the flow, contact and cherry measures and their guards
  contact.test.ts     CREATE  the model on two men
  check.test.ts       CREATE  finishing a check
  body.test.ts        CREATE  the body between contacts
  valuation-fit.ts, valuation-calibration.test.ts, calibration.test.ts, scorecard.test.ts   MODIFY
  bodies.test.ts, engagements.test.ts, resume.test.ts, interface.test.ts, helpers.ts   MODIFY
  contests/hit.test.ts, contests/open-ice-battle.test.ts   DELETE (Tasks 8 and 9)
packages/engine/scripts/nhl-reference.ts, scorecard.ts   MODIFY  new rows
apps/debug/src/draw.ts, events.ts (+ tests)   MODIFY  Task 12
docs/superpowers/reviews/engine-scorecard-contact-baseline.md   CREATE (Task 1)
docs/superpowers/reviews/engine-scorecard-contact-and-flow.md   CREATE (Task 13)
docs/superpowers/specs/contact-and-flow-changes-for-viewer.md   CREATE (Task 14)
```

`test/helpers.ts` is not grown beyond `stateWith` and `duelStep`: new helpers go in the new test files.

---

### Task 1: Measures and the baseline

No engine behaviour changes; the golden file must not change.

**Files:**
- Modify: `packages/engine/test/measures.ts`, `packages/engine/test/measures.test.ts`, `packages/engine/test/play.test.ts`, `packages/engine/scripts/scorecard.ts` (prints the new measures under "Other measures")
- Create: `docs/superpowers/reviews/engine-scorecard-contact-baseline.md` (generated)

**Interfaces:**
- Consumes: `createObserver`, `PlayCounters`, `PlayMeasures`, `measuresOf`, `measureGames`, `countGames` (`test/measures.ts`); `GameState.contests`, `engagements`, `carrierPlan`, `plans`; `distToBoards`, `RINK` (`rink.ts`); `bodyRadius`.
- Produces (`test/measures.ts`), added to the existing types and `PLAY_COUNTER_KEYS`:

```ts
// PlayCounterKey gains:
  | 'carrierSeatedTicks' | 'carrierEngagedTicks' | 'puckInBattleTicks'
  | 'standBoardsTicks' | 'standOpenTicks' | 'standNetTicks' | 'standSpells1s' | 'standRideTicks' | 'standShieldAloneTicks' | 'standOpenBattleTicks'
  | 'openIceBattles' | 'boardBattlesOnCarrier' | 'boardBattleOnCarrierTicks'
  | 'oiEpisodes' | 'oiMoving' | 'oiThrough' | 'oiStopped' | 'oiToBattle'
  | 'falls' | 'fallsNearFall' | 'downTicks' | 'maxDownTicks'            // maxDownTicks is a MAX_KEYS member
  | 'hitsOnCarrier' | 'hitsOnCarrierLoose'
  | 'cherryHalfTicks' | 'cherryHalfBeyond' | 'cherryZoneTicks' | 'cherryZoneBeyond' | 'cherryLowTicks' | 'cherryLowBeyondLast' | 'cherrySpells2s';
// PlayMeasures gains:
  carrierSeatedShare: number; carrierEngagedShare: number; puckInBattleShare: number;
  standstillShare: number; standstillOpenIceShare: number; standstillBoardsShare: number; standstillNetFrontShare: number;
  standstillSpells1sPerGame: number; rideStandSecondsPerGame: number; shieldAloneStandSecondsPerGame: number; openBattleStandSecondsPerGame: number;
  openIceBattlesPerGame: number; boardBattleOnCarrierSeconds: number;
  carrierThroughContactShare: number; carrierStoppedInContactShare: number; contactToBattleShare: number;
  fallsPerGame: number; fallClusterShare: number; meanDownSeconds: number; maxDownSeconds: number;
  hitPuckLooseShare: number;
  cherryHalfShare: number; cherryZoneShare: number; cherryLowBeyondLastShare: number; cherrySpells2sPerGame: number;
```

  Definitions (the observer implements exactly these, on live ticks after `step()`; they are the findings' section 1 definitions):
  - `carrierSeatedTicks`: `state.carrierId` is a participant of a contest of kind `boardBattle` or `hit` and not in its `freeIds`. `carrierEngagedTicks`: he is a participant of any contest, or `a`/`b` of an engagement, or (from Task 5) of an entry of `state.contacts` touching this tick (`lastTick === state.tick`). `puckInBattleTicks`: `carrierEngagedTicks`, or nobody carries and a board battle has `data.holdsPuck`.
  - Standstill: the puck on the ice slower than 1 m/s, and either the carrier slower than 1 m/s, or nobody carrying and a board battle holding the puck with `roles.a` and `roles.b` both slower than 1 m/s. Place: `standBoardsTicks` when `distToBoards(puck.pos) <= 1.5`; else `standNetTicks` when the puck is within 6 m of a net centre and not more than 0.5 m behind that goal line; else `standOpenTicks`. A spell is a run of standstill ticks; `standSpells1s` counts spells of 30 ticks or more. Causes, counted on open-ice and net-front standstill ticks with a carrier: `standRideTicks` (he is in an engagement of kind `ride`; from Task 7: he is in a contact touching this tick), `standOpenBattleTicks` (he is in a board battle with `data.openIce`), `standShieldAloneTicks` (on any standstill tick: `carrierPlan.kind === 'protect'`, he is in no contest, engagement or contact, and no opponent on his feet is within 1.5 m).
  - `openIceBattles`: `contestStart` of kind `boardBattle` whose contest has `data.openIce`. `boardBattlesOnCarrier` / `boardBattleOnCarrierTicks`: board battles without `openIce` that began with a carrier among their participants, and their ticks from first to last in `state.contests`.
  - Open-ice contact episode: a run of 2 ticks or more in which the same carrier is more than 1.5 m from the boards, not in the net-front area above, and an opponent on his feet is within their two `bodyRadius` plus 0.3 m or the carrier is in a contest or engagement. `oiMoving`: his speed was 2 m/s or more as it began; of those `oiThrough` never under 2 m/s, `oiStopped` under 1 m/s at some tick; `oiToBattle`: a board battle with `openIce` took him during it.
  - `falls`: a skater's `downT` going from 0 to above 0. `fallsNearFall`: a fall within 30 ticks and 3 m of another skater's fall. `downTicks`: ticks with `downT > 0`; `maxDownTicks`: the longest one spell.
  - `hitsOnCarrier`: `hit` events whose `otherId` was the carrier on the tick before; `hitsOnCarrierLoose`: of those, a `turnover` with `how: 'hit'` on the same tick.
  - Cherry picking, per team, per tick: `cherryHalfTicks` when the other team's carrier has `rx > 0` measured toward the net he attacks (he is in our half); `cherryHalfBeyond` when also a forward of ours (slot `LW`, `C` or `RW`, on the ice, not `leaving`) has his own `rx > 0`. `cherryZoneTicks` / `cherryZoneBeyond`: the same with their carrier's `rx > 7.62`. `cherryLowTicks` / `cherryLowBeyondLast`: their carrier's `rx > 16.46`, and a forward of ours with `rx > 0` and above every opposing skater's `rx` in our frame. `cherrySpells2s`: runs of 60 ticks or more of one forward beyond the red line inside `cherryHalfTicks`.
  - Measures are the obvious ratios: shares over `liveTicks` (cherry shares over their own situation ticks), per-game counts over the number of games, `*Seconds` as ticks times `DT`, `carrierThroughContactShare = oiThrough / oiMoving`, `fallClusterShare = fallsNearFall / falls`, `hitPuckLooseShare = hitsOnCarrierLoose / hitsOnCarrier`.

- [ ] **Step 1: Write the failing tests** (`measures.test.ts` on hand-built states, `play.test.ts` on seeds 1-8)

```ts
// measures.test.ts
it('standstill is a slow puck with a slow carrier, placed by where the puck is', () => {
  const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
  carrierOf(st).vel = { x: 0.5, y: 0 }; st.puck.vel = { x: 0.5, y: 0 };
  feed(obs, st, 30); expect(obs.counters().standOpenTicks).toBe(30); expect(obs.counters().standSpells1s).toBe(1);
  carrierOf(st).vel = { x: 1.5, y: 0 }; feed(obs, st, 10); expect(obs.counters().standOpenTicks).toBe(30);
});
it('a puck within 1.5 m of the boards counts on the boards, not in open ice', () => { /* puckY = RINK.halfWidth - 1 */ expect(c.standBoardsTicks).toBe(10); expect(c.standOpenTicks).toBe(0); });
it('a forward beyond the red line while their carrier is in our half is counted, a defenceman is not', () => {
  /* away carrier at x = -5 attacking -x (home's half); home LW at x = +6, home LD at x = +6 */
  expect(c.cherryHalfTicks).toBe(60); expect(c.cherryHalfBeyond).toBe(60); expect(c.cherrySpells2s).toBe(1);
  /* move the LW to x = -2: */ expect(c2.cherryHalfBeyond).toBe(60);
});
it('a fall is downT leaving zero; two falls within 1 s and 3 m are a cluster', () => { expect(c.falls).toBe(2); expect(c.fallsNearFall).toBe(2); });
it('an open-ice contact the carrier never slows under 2 m/s in is skated through', () => { expect(c.oiMoving).toBe(1); expect(c.oiThrough).toBe(1); expect(c.oiStopped).toBe(0); });

// play.test.ts, new describe 'flow, contact and cherry picking: the baseline (Task 1)'; m8() and counters8() exist.
it('baseline: standstill is about 9% of live time, about half of it in open ice', () => {
  expect(m8().standstillShare).toBeGreaterThan(0.078); expect(m8().standstillShare).toBeLessThan(0.100);
  expect(m8().standstillOpenIceShare).toBeGreaterThan(0.039); expect(m8().standstillOpenIceShare).toBeLessThan(0.055);
}, 240_000);
it('baseline: 200 to 265 open-ice battles a game and 63% to 72% of open-ice contacts skated through', () => {
  expect(m8().openIceBattlesPerGame).toBeGreaterThan(200); expect(m8().openIceBattlesPerGame).toBeLessThan(265);
  expect(m8().carrierThroughContactShare).toBeGreaterThan(0.63); expect(m8().carrierThroughContactShare).toBeLessThan(0.72);
}, 240_000);
it('baseline: a forward is beyond the red line 27% to 34% of the time their carrier is in our half', () => {
  expect(m8().cherryHalfShare).toBeGreaterThan(0.27); expect(m8().cherryHalfShare).toBeLessThan(0.34);
  expect(m8().cherrySpells2sPerGame).toBeGreaterThan(85); expect(m8().cherrySpells2sPerGame).toBeLessThan(120);
}, 240_000);
it('baseline: 6 to 16 falls a game', () => { expect(m8().fallsPerGame).toBeGreaterThanOrEqual(6); expect(m8().fallsPerGame).toBeLessThanOrEqual(16); }, 240_000);
```

- [ ] **Step 2: Run `npm -w packages/engine run test`.** Expected: FAIL, `standOpenTicks` is not a counter.
- [ ] **Step 3: Implement** the counters and measures to the definitions. A baseline test that fails by a wide margin means a definition is wrong (the findings' tables give the expected values: standstill 9.0%, open ice 4.67%, boards 3.22%, net front 1.12%, 233 open-ice battles, through 67.5%, stopped 16.6%, cherry 30.4% / 21.0% / 4.6%, 102 spells): fix the observer, not the band.
- [ ] **Step 4: Run all checks.** Golden test unchanged and green.
- [ ] **Step 5: Record the baseline.** `npm run scorecard -- --label contact-baseline --games 300`; commit the file it writes.
- [ ] **Step 6: Commit** `test: flow, contact and cherry-picking measures, with today's values as the baseline`

---

### Task 2: Forwards cover from where the play is

**Files:**
- Modify: `packages/engine/src/job-targets.ts` (`cover`), `packages/engine/src/tuning.ts` (`cover`), `packages/engine/test/jobs.test.ts`, `packages/engine/test/play.test.ts`

**Interfaces:**
- Consumes: `cover`, `coverSpot`, `stickyMark`, `MARKING`, `Job`, `Want` (`job-targets.ts`); `RINK.blueLineX`; `state.attackDir`; the Task 1 cherry measures.
- Produces:

```ts
// tuning.ts, TUNING.cover gains:
  /** A covering forward's spot is no higher up the ice than: his own blue line less ownLine (own-zone jobs); the puck plus abovePuck, and the red line less redLine once the puck is in his half (backcheck jobs). m. */
  ownLine: 1, abovePuck: 4, redLine: 1,
// job-targets.ts
/** The forwards' covering jobs that are limited (not dGapWeak, a defenceman's). */
export const LIMITED_COVER: ReadonlySet<Job>; // backcheckA, backcheckB, wingStrong, wingWeak, dzCentre
/**
 * Limits a covering forward's spot `p` along the rink, in place: for wingStrong, wingWeak and dzCentre its rx is at most
 * -(RINK.blueLineX + TUNING.cover.ownLine); for backcheckA and backcheckB at most the puck's rx + TUNING.cover.abovePuck,
 * and at most -TUNING.cover.redLine while the puck's rx is below 0. Its y is unchanged. Returns true when it moved the spot.
 */
export function limitCover(state: GameState, s: SkaterState, job: Job, p: Vec2): boolean;
```
  `cover` calls `limitCover` after `coverSpot` and after the shadow spot, for jobs in `LIMITED_COVER`. `out.follow` stays `'man'` and `out.markId` the mark: he keeps his man and picks him up when the man arrives.

- [ ] **Step 1: Write the failing tests**

```ts
// jobs.test.ts; `wantOf(st, side, slot, job)` runs jobWant for that skater and returns { rx, ly, markId, follow } in his attack frame.
it('a winger covering a point man who is still in his own half stays a metre inside his own blue line', () => {
  const st = dzoneState('home');                       // away carrier deep in home's zone
  skater(st, 'away', 'LD').pos = at(st, 'home', +12, 5); // the point man, 12 m beyond home's red line
  const w = wantOf(st, 'home', 'LW', 'wingStrong');
  expect(w.rx).toBeLessThanOrEqual(-8.62 + 1e-9); expect(w.markId).toBe('away-LD'); expect(w.follow).toBe('man');
});
it('with the point man at the line the winger is on him as before (the limit does not bind)', () => {
  const st = dzoneState('home'); skater(st, 'away', 'LD').pos = at(st, 'home', -9, 5);
  const before = coverSpotOf(st, 'home', 'LW'); const w = wantOf(st, 'home', 'LW', 'wingStrong');
  expect(Math.hypot(w.rx - before.rx, w.ly - before.ly)).toBeLessThan(1e-9);
});
it('a backchecker whose man trails the play comes back to 4 m above the puck, never beyond the red line with the puck in his half', () => {
  const st = neutralDefenceState('home', -3);          // away carrier 3 m inside home's half
  skater(st, 'away', 'RW').pos = at(st, 'home', +10, -6); // the trailer
  const w = wantOf(st, 'home', 'C', 'backcheckA');
  expect(w.rx).toBeLessThanOrEqual(-1 + 1e-9); expect(w.markId).toBe('away-RW');
  const st2 = neutralDefenceState('home', -12); skater(st2, 'away', 'RW').pos = at(st2, 'home', +2, -6);
  expect(wantOf(st2, 'home', 'C', 'backcheckA').rx).toBeLessThanOrEqual(-8 + 1e-9);
});
it('a defenceman\'s gap job is not limited', () => { expect(LIMITED_COVER.has('dGapWeak')).toBe(false); });

// play.test.ts: replace the Task 1 cherry baseline test with
it('cherry picking: their carrier in our half, a forward is beyond the red line under 12% of the time (was 30.4%), in under 25 spells of 2 s a game (was 102); in our zone under 8% (was 21.0%); beyond their last man under 3%', () => {
  expect(m8().cherryHalfShare).toBeLessThan(0.12); expect(m8().cherrySpells2sPerGame).toBeLessThan(25);
  expect(m8().cherryZoneShare).toBeLessThan(0.08); expect(m8().cherryLowBeyondLastShare).toBeLessThan(0.03);
}, 240_000);
it('cherry picking: the points are still covered: defencemen take 6 to 20 attempts a team (seeds 1-8)', () => {
  expect(m8().defenceAttemptsPerTeam).toBeGreaterThanOrEqual(6); expect(m8().defenceAttemptsPerTeam).toBeLessThanOrEqual(20);
}, 240_000);
```

- [ ] **Step 2: Run.** Expected: FAIL (`limitCover` not found; cherry share 0.30).
- [ ] **Step 3: Implement** `limitCover` and the call in `cover`.
- [ ] **Step 4: Run all checks.** If a cherry bar is missed, report which jobs hold the forwards beyond the red line (the observer's job at those ticks) before changing anything else: `f1` and `stretch` are not covering jobs and are not to be limited here.
- [ ] **Step 5: Re-pin the golden file.** Reason: covering forwards no longer follow a man beyond the play.
- [ ] **Step 6: Commit** `fix: forwards cover their man from where the play is (no following him up the ice)`

---

### Task 3: Body state, contacts and checks in the game state

No play changes; the golden file must not change.

**Files:**
- Modify: `packages/engine/src/types.ts`, `packages/engine/src/skating.ts` (`initialBody` only), `packages/engine/src/game.ts` (`initialState`, `restoreGame`), `packages/engine/src/faceoff.ts` (`stopPlay`), `packages/engine/src/bench.ts` (a skater stepping on), `packages/engine/test/helpers.ts` (`stateWith`), `packages/engine/test/resume.test.ts`, `packages/engine/test/interface.test.ts`

**Interfaces:**
- Produces (`types.ts`):

```ts
/** What his legs are doing this tick (skating.ts): for a viewer's gait. */
export type LegState = 'push' | 'glide' | 'brake' | 'stumble' | 'down';
/** A skater's body between and in contacts. `state.bodies[i]` belongs to `state.skaters[i]`. */
export type BodyState = {
  /** Balance reserve: 1 set and square, 0 falling (it can go to TUNING.body.balFloor while he is down). */
  bal: number;
  /** Turning he did not choose (rad/s, + counter-clockwise). */
  spin: number;
  /** Breath, 0 to 1. */
  wind: number;
  /** The last knock: the velocity change his last contact gave him (m/s), fading. */
  jolt: Vec2;
  /** His hold on the puck while he carries it, 0 to 1; 1 when he picks it up. */
  grip: number;
  legs: LegState;
};
/** Where a contact landed on a man: weights in 0..1 from the angle between his facing and the direction to the other. */
export type Landing = { front: number; side: number; back: number; /** On the side his stick blade is on. */ stickSide: boolean };
/** What a contact did to one man, after the draw: velocity change (m/s), spin gained (rad/s), balance, wind and grip lost. */
export type ContactAmounts = { dvx: number; dvy: number; turn: number; bal: number; wind: number; grip: number };
/** A contact as an event carries it and a viewer draws it. `a` comes first in `state.skaters`; `n` is the unit vector from a to b. */
export type ContactRecord = {
  a: string; b: string;
  /** Who drove into whom (the man bringing TUNING.contact.driverShare of the closing speed or more), or null. */
  driver: string | null;
  /** The driver was finishing a check (state.checks). */
  check: boolean;
  n: Vec2; point: Vec2;
  /** Closing speed along n (m/s), the impulse (kg m/s), and the distance from the point to the boards (m). */
  closing: number; impulse: number; boards: number;
  /** p - u: above 0 the draw favoured `a`. */
  margin: number;
  landA: Landing; landB: Landing; amountsA: ContactAmounts; amountsB: ContactAmounts;
  fellA: boolean; fellB: boolean;
  /** The carrier among them lost the puck at this contact's onset. */
  puckLoose: boolean;
};
/** A pair of bodies touching (contact.ts). `u` is its one draw, against `p`, a's chance to come off better. */
export type Contact = ContactRecord & { sinceTick: number; lastTick: number; u: number; p: number; /** This tick's net push along n (N); above 0, a is driving b back. */ push: number };
/** A hitter who has decided to finish a check on `targetId` (check.ts). */
export type Check = { hitterId: string; targetId: string; sinceTick: number };
// GameState gains:
  bodies: BodyState[];
  contacts: Contact[];
  checks: Check[];
// GoalieState gains (optional):
  /** The tick his pose last changed. */
  poseSince?: number;
// EventDetails gains and changes (all additive):
  /** A contact worth marking (contact.ts): playerId the driver (else `a`), otherId the other man, pos its point. */
  contact: ContactRecord;
  hit: { result: 'landed' | 'absorbed' | 'bounced'; contestId: number; degree: HitDegree | null; /** The contact itself (absent in games recorded before it). */ contact?: ContactRecord };
export type TurnoverHow = 'poke' | 'pokeLoose' | 'hit' | 'battle' | 'battleLoose' | 'intercepted' | 'deflected' | 'contact';
  takeaway: { how: 'poke' | 'battle' | 'contact'; atTick: number };
```
- Produces (`skating.ts`): `export function initialBody(): BodyState` returning `{ bal: 1, spin: 0, wind: 1, jolt: { x: 0, y: 0 }, grip: 1, legs: 'glide' }`.
- `initialState`: `bodies` one `initialBody()` per skater, `contacts: []`, `checks: []`. `stopPlay`: `contacts = []`, `checks = []`, each body's `spin = 0`, `jolt = {0, 0}`, `grip = 1` (balance and wind carry over a whistle). A skater stepping on the ice (`bench.ts`): `bal = 1`, `spin = 0`, `jolt` zero, `grip = 1`; `wind` rises on the bench at `TUNING.body.wind.benchRate` (Task 4 adds it; here it is left as it is). `restoreGame`: a snapshot without `bodies`, `contacts` or `checks` gets their initial values; `bodies.length !== skaters.length` is rejected as a state that does not belong to the setup. `goalie.ts` writes `poseSince = state.tick` wherever it changes `pose`.

- [ ] **Step 1: Write the failing tests**

```ts
// interface.test.ts
it('every skater has a body, and contacts and checks start empty', () => {
  const g = createGame(gameSetup(3));
  expect(g.state.bodies.length).toBe(g.state.skaters.length);
  for (const b of g.state.bodies) expect(b).toEqual({ bal: 1, spin: 0, wind: 1, jolt: { x: 0, y: 0 }, grip: 1, legs: 'glide' });
  expect(g.state.contacts).toEqual([]); expect(g.state.checks).toEqual([]);
});
it('a goalie\'s pose change is stamped with its tick', () => { /* play seed 3 to the first save */ expect(goalie.poseSince).toBe(saveEvent.tick); });
// resume.test.ts
it('a snapshot from before bodies existed still restores, with fresh bodies', () => {
  const g = createGame(gameSetup(1)); for (let i = 0; i < 600; i++) g.step();
  const snap = JSON.parse(JSON.stringify(g.state)); delete snap.bodies; delete snap.contacts; delete snap.checks;
  const r = restoreGame(gameSetup(1), snap); expect(r.state.bodies.length).toBe(r.state.skaters.length); expect(r.state.contacts).toEqual([]);
});
it('a snapshot whose bodies do not match its skaters is rejected', () => { snap.bodies.pop(); expect(() => restoreGame(gameSetup(1), snap)).toThrow(); });
```

- [ ] **Step 2: Run.** Expected: FAIL (`bodies` undefined).
- [ ] **Step 3: Implement.** Types, initial values, resets, restore.
- [ ] **Step 4: Run all checks.** `npm run typecheck` green including the viewer and debug apps (a new event type and optional fields only). Golden unchanged.
- [ ] **Step 5: Commit** `feat: body state, contacts and checks in the game state (no play change)`

---

### Task 4: The body between contacts: balance, spin, wind, the fall and getting up

**Files:**
- Create: `packages/engine/test/body.test.ts`
- Modify: `packages/engine/src/skating.ts`, `packages/engine/src/tuning.ts` (`body`), `packages/engine/src/game.ts` (`moveSkaters`: no `downT` decrement, no stagger cap; passes the body), `packages/engine/src/bench.ts` (wind on the bench), `packages/engine/src/contests/hit.ts` (stopgap below), `packages/engine/test/helpers.ts` (`duelStep`), `packages/engine/test/skating.test.ts`, `packages/engine/test/contests/hit.test.ts`, `packages/engine/test/resume.test.ts`

**Interfaces:**
- Consumes: `BodyState`, `LegState` (Task 3); `stepSkater`, `Movement`, `movementOf`, `Drive`, `wrapAngle`; `dexp`.
- Produces:

```ts
// tuning.ts
body: {
  /** Above `steady` he has all his control; at 0 he has `minControl` of it (acceleration, braking, carve). He is up again at `upAt`. */
  steady: 0.6, upAt: 0.35, minControl: 0.25, balFloor: -1,
  /** Balance regained per second on his feet: base + perPoint * mean(balance, agility); times 1 - speedCost * (speed / top speed), 1 - turnCost * (turn load 0..1), 1 - joltCost while his jolt is over joltLive m/s. */
  recover: { base: 0.5, perPoint: 0.006, speedCost: 0.5, turnCost: 0.4, joltCost: 0.7, joltLive: 0.5 },
  /** Balance regained per second while down: (base + perPoint * mean(balance, agility)) * (energyFloor + (1 - energyFloor) * energy) * (windFloor + (1 - windFloor) * wind). */
  up: { base: 0.45, perPoint: 0.004, energyFloor: 0.7, windFloor: 0.7 },
  /** His jolt fades with this time constant (s); spin decays at spinGrip per second and is capped at spinMax (rad/s). */
  joltFade: 0.3, spinGrip: 6, spinMax: 8,
  /** Wind regained per second: base + perPoint * mean(stamina, fortitude); on the bench benchRate. Low wind: effort and acceleration times floor + (1 - floor) * wind. */
  wind: { base: 0.08, perPoint: 0.0012, benchRate: 0.5, floor: 0.6 },
},
// skating.ts
export type Movement = { /* as today, plus: */ steadyRate: number; upRate: number; windRate: number };   // movementOf fills them from the attributes
/** 1 at TUNING.body.steady or more of balance, falling in a straight line to TUNING.body.minControl at 0 and below. */
export function controlOf(body: BodyState): number;
/** Seconds until he is up at his present rate; 0 on his feet. */
export function downSecondsOf(s: SkaterState, body: BodyState, m: Movement): number;
/**
 * One tick of the body: spin turns his facing and decays (capped); the jolt fades; wind comes back; on his feet balance
 * comes back at m.steadyRate less the costs above, and at 0 or below he goes down; down, balance comes back at m.upRate
 * (energy and wind as above) and he is up when it reaches TUNING.body.upAt. Writes s.downT (downSecondsOf) and body.legs
 * ('down' while down, 'stumble' on his feet under TUNING.body.steady; else left for stepSkater).
 */
export function stepBody(s: SkaterState, body: BodyState, m: Movement, dt: number): void;
export function stepSkater(s: SkaterState, m: Movement, dt: number, drive?: Drive, body?: BodyState): void;
```
  With a `body`, `stepSkater` calls `stepBody` first; multiplies `m.accel`, `m.brake` and `m.carve` by `controlOf(body)` and the acceleration and `speedCap` by the wind factor for this tick; and writes `body.legs` when `stepBody` left it: `'push'` when he sped up along his blades this tick, `'brake'` when he slowed at `limitDecel` or with `drive.slow === 'stop'`, else `'glide'`. Without a `body` it behaves exactly as today (existing skating tests unchanged). `game.ts moveSkaters` passes `state.bodies[onIceIdx[i]]`, no longer decrements `downT`, and drops the `staggerCap` lines.
- Stopgap in `contests/hit.ts` (Task 8 deletes the file): a knockdown sets the target's `bal = -(0.2 + 0.8 * (1 - u / p))` in place of `downT`; a stagger sets `bal = Math.min(bal, 0.3)` in place of the `staggered` entry and the `staggerKeep` cut; a bounced hitter gets `bal = -0.1`. `state.staggered` is no longer written. `staggerCap` is removed. `test/contests/hit.test.ts`: the stagger and knockdown assertions read `bal` (`'a staggered man keeps his feet and loses a step'`: `downT` 0, `controlOf` under 1; `'a landed hit puts the target down and frees the puck'`: `downT > 0.3`).

- [ ] **Step 1: Write the failing tests** (`body.test.ts`)

```ts
const fresh = movementOf(def({}), 1);
const man = (o: Partial<BodyState> = {}): { s: SkaterState; b: BodyState } => ({ s: at(0, 0), b: { ...initialBody(), ...o } });
const run = (x: { s: SkaterState; b: BodyState }, seconds: number, m = fresh): void => { for (let t = 0; t < Math.round(seconds / DT); t++) stepSkater(x.s, m, DT, DEFAULT_DRIVE, x.b); };
it('balance comes back: from 0.3 standing still he is steady (0.6) inside 0.5 s and whole inside 1.2 s', () => {
  const x = man({ bal: 0.3 }); run(x, 0.5); expect(x.b.bal).toBeGreaterThanOrEqual(0.6); run(x, 0.7); expect(x.b.bal).toBe(1);
});
it('it comes back slower at speed and slower still while he is lurching', () => {
  const still = man({ bal: 0.3 }), fast = man({ bal: 0.3 }), jolted = man({ bal: 0.3, jolt: { x: 3, y: 0 } });
  fast.s.vel = { x: 8, y: 0 }; fast.s.target = { x: 200, y: 0 }; fast.s.speedCap = 1; still.s.speedCap = 0; jolted.s.speedCap = 0;
  run(still, 0.2); run(fast, 0.2); run(jolted, 0.2);
  expect(fast.b.bal).toBeLessThan(still.b.bal); expect(jolted.b.bal).toBeLessThan(still.b.bal);
});
it('a better balance rating regains it faster', () => { /* balance 90 against 40, both from 0.2, 0.3 s */ expect(hi.b.bal).toBeGreaterThan(lo.b.bal + 0.05); });
it('off balance he has less control: at balance 0.3 he gains under 70% of the speed a set man gains in 0.5 s', () => {
  const set = man(), off = man({ bal: 0.3 }); for (const x of [set, off]) { x.s.target = { x: 200, y: 0 }; x.s.speedCap = 1; }
  stepSkater(set.s, fresh, DT, DEFAULT_DRIVE, set.b); stepSkater(off.s, fresh, DT, DEFAULT_DRIVE, off.b);
  expect(len(off.s.vel)).toBeLessThan(len(set.s.vel) * 0.7); expect(controlOf({ ...initialBody(), bal: 0.6 })).toBe(1); expect(controlOf({ ...initialBody(), bal: 0 })).toBe(0.25);
});
it('a fall is balance running out, and getting up is balance coming back: no fixed time', () => {
  const a = man({ bal: -0.05 }), b = man({ bal: -0.9 }); stepSkater(a.s, fresh, DT, DEFAULT_DRIVE, a.b); stepSkater(b.s, fresh, DT, DEFAULT_DRIVE, b.b);
  expect(a.s.downT).toBeGreaterThan(0.3); expect(a.s.downT).toBeLessThan(0.8); expect(b.s.downT).toBeGreaterThan(1.3); expect(b.s.downT).toBeLessThan(2.5);
  expect(a.b.legs).toBe('down');
  const ticksDown = (x: { s: SkaterState; b: BodyState }): number => { let n = 0; while (x.s.downT > 0 && n < 300) { stepSkater(x.s, fresh, DT, DEFAULT_DRIVE, x.b); n++; } return n; };
  const ta = ticksDown(a), tb = ticksDown(b); expect(tb).toBeGreaterThan(ta * 2); expect(a.b.bal).toBeGreaterThanOrEqual(0.35); expect(a.b.legs).toBe('stumble');
});
it('a second knock while he is down sets him back', () => { const x = man({ bal: -0.2 }); run(x, 0.3); const before = x.s.downT; x.b.bal -= 0.4; stepSkater(x.s, fresh, DT, DEFAULT_DRIVE, x.b); expect(x.s.downT).toBeGreaterThan(before + 0.3); });
it('a tired, winded man is slower up', () => { /* energy 0.2, wind 0.2 against 1, 1, both from -0.3 */ expect(tiredTicks).toBeGreaterThan(freshTicks * 1.2); });
it('spin turns him and dies out: 4 rad/s turns him 0.3 to 0.9 rad and is under 0.2 rad/s after 0.6 s', () => {
  const x = man({ spin: 4 }); x.s.speedCap = 0; run(x, 0.6); expect(Math.abs(x.s.facing)).toBeGreaterThan(0.3); expect(Math.abs(x.s.facing)).toBeLessThan(0.9); expect(Math.abs(x.b.spin)).toBeLessThan(0.2);
});
it('spin is capped at 8 rad/s', () => { const x = man({ spin: 30 }); stepSkater(x.s, fresh, DT, DEFAULT_DRIVE, x.b); expect(x.b.spin).toBeLessThanOrEqual(8); });
it('winded, he cannot sprint: at wind 0.2 his speed after 3 s is under 75% of a fresh man\'s, and wind comes back', () => { expect(len(w.s.vel)).toBeLessThan(len(f.s.vel) * 0.75); expect(w.b.wind).toBeGreaterThan(0.2); });
it('his legs are named: pushing from rest, gliding at speed with no effort, braking to a stop', () => { expect(pushing.b.legs).toBe('push'); expect(gliding.b.legs).toBe('glide'); expect(braking.b.legs).toBe('brake'); });
it('never NaN: balance at the floor, spin at the cap, wind 0', () => { const x = man({ bal: -1, spin: 8, wind: 0 }); run(x, 1); expect(Number.isFinite(x.s.pos.x + x.s.facing + x.b.bal + x.s.downT)).toBe(true); });
// resume.test.ts: a new case in the parametrised list
{ name: 'while a man is down', at: (g) => g.state.skaters.some((k) => k.downT > 0) }
```

- [ ] **Step 2: Run.** Expected: FAIL (`stepSkater` takes no body).
- [ ] **Step 3: Implement** `stepBody`, the control and wind factors, the legs, `movementOf`'s rates, the wiring in `game.ts`, `bench.ts` and `duelStep`, and the stopgap in `contests/hit.ts`.
- [ ] **Step 4: Run all checks.** The Task 1 falls baseline test (6 to 16 a game) must still pass with the stopgap; if time down has shifted report the mean (`meanDownSeconds`) beside the old 0.6 to 1.4 s.
- [ ] **Step 5: Re-pin the golden file.** Reason: a fall and a stagger are balance, not timers.
- [ ] **Step 6: Commit** `feat: skaters have balance, spin and wind; a fall is balance running out and getting up is regaining it`

  Commit message carries `Meaning changes: SkaterState.downT is the seconds until he is up at his present rate (a reading of his balance), no longer a countdown set by a hit; GameState.staggered is no longer written.`

---

### Task 5: The contact at onset: landing, brace, one draw, the amounts

**Files:**
- Create: `packages/engine/src/contact.ts`, `packages/engine/test/contact.test.ts`
- Modify: `packages/engine/src/bodies.ts` (`resolveBodies`), `packages/engine/src/tuning.ts` (`contact`), `packages/engine/src/game.ts` (passes the context; drops contacts that have parted), `packages/engine/test/bodies.test.ts`, `packages/engine/test/measures.ts` (`carrierEngagedTicks` reads contacts), `packages/engine/test/resume.test.ts`, `packages/engine/test/play.test.ts`

**Interfaces:**
- Consumes: `BodyState`, `Landing`, `ContactAmounts`, `ContactRecord`, `Contact` (Task 3); `stepBody`, `controlOf`, `Movement` (Task 4); `winProb`, `effective` (`contests/core.ts`); `hasBadge`; `distToBoards`; `gameEvent`; `datan2`, `dcos`, `dsin`; `Rng`.
- Produces:

```ts
// tuning.ts
contact: {
  /** Amounts are scaled by 1 -/+ K * (p - u). */
  K: 0.6,
  /** A pair newly touching with at least this closing speed (m/s) gets an impulse; restitution of the bodies. */
  minClosing: 0.5, restitution: 0.15,
  /** The man bringing this share of the closing speed drove into the other. */
  driverShare: 0.65,
  /** The edge (rating points): attrScale * (rating difference) + momentum difference / momentumScale + bracePoints * (brace difference) + balPoints * (balance difference) + the teams' jump difference. */
  attrScale: 0.5, momentumScale: 50 * SPEED_SCALE, bracePoints: 8, balPoints: 8,
  checker: { bodyChecking: 0.5, strength: 0.3, balance: 0.2 } as SkaterWeights,   // a man finishing a check
  stander: { balance: 0.45, strength: 0.35, poise: 0.2 } as SkaterWeights,       // anyone else
  /** Brace: front * sawIt + clamp(bal) * set + (1 - turn load) * edges, and 1 for a man finishing a check. */
  brace: { sawIt: 0.4, set: 0.4, edges: 0.2 },
  /** His edges hold up to this share of the impulse on him, times his brace, times strength / 100. */
  hold: 0.5,
  /** Velocity change at most this (m/s). */
  knockMax: 10 * SPEED_SCALE,
  /** Spin: impulse * lever * (side weight) * (front weight + 0.5) / (mass * gyration^2); glancing adds glance * sliding speed / radius. */
  lever: 0.25, gyration: 0.3, glance: 0.15,
  /** Balance lost: (velocity change / vRef) * (front * zone.front + side * zone.side + back * zone.back) * (1 - braceCut * brace) * attr, attr from balAt0 (balance 0) to balAt100. */
  vRef: 6, zone: { front: 0.7, side: 1.15, back: 1.6 }, braceCut: 0.5, balAt0: 1.3, balAt100: 0.7,
  /** Wind lost: max(0, impulse * (front + back) - windFrom) / windScale * (1 - (strength + fortitude) / 400). */
  windFrom: 250, windScale: 900,
  /** Grip lost by a carrier: (velocity change / gripRef) * (stick side ? stickSide : 1) * (1 + |spin gained| / spinRef) * hands, hands from gripAt0 (puckHandling 0) to gripAt100. */
  gripRef: 3.5, stickSide: 1.4, spinRef: 4, gripAt0: 1.3, gripAt100: 0.7,
  /** A contact with at least this impulse (kg m/s), a fall or a loose puck emits a `contact` event. */
  recordImpulse: 150,
  /** A pair is no longer touching beyond their radii plus releaseGap (m); parted, the contact is kept keepSeconds so that meeting again is the same contact (same draw). */
  releaseGap: 0.25, keepSeconds: 0.5,
},
// contact.ts
export type ContactCtx = { state: GameState; defs: Map<string, PlayerDef>; rng: Rng; out: GameEvent[]; /** state.skaters index of each skater handed to resolveBodies. */ index: readonly number[] };
/** Where the other man (in direction (nx, ny) from `s`) lands on him. front = max(0, cos), back = max(0, -cos), side = |sin| of the angle from his facing; stickSide by his `shoots` and the sign of the sine. */
export function landingOf(s: SkaterState, shoots: 'L' | 'R', nx: number, ny: number): Landing;
/** 0..1: how set he is for it (TUNING.contact.brace); 1 when `checking`. */
export function braceOf(s: SkaterState, body: BodyState, m: Movement, land: Landing, checking: boolean): number;
/** a's chance to come off better: winProb of the edge above. `ca`, `cb`: each man's own speed toward the other (m/s, 0 or more). */
export function contactChance(a: PlayerDef, sa: SkaterState, ba: BodyState, braceA: number, checkingA: boolean, ma: Movement, ca: number,
  b: PlayerDef, sb: SkaterState, bb: BodyState, braceB: number, checkingB: boolean, mb: Movement, cb: number, jumpEdge: number): number;
/** The contact before the draw: its impulse and each man's amounts at scale 1. Pure: reads its arguments only, writes `out`. */
export type RawContact = { impulse: number; landA: Landing; landB: Landing; braceA: number; braceB: number; a: ContactAmounts; b: ContactAmounts };
export function rawContact(a: PlayerDef, sa: SkaterState, ba: BodyState, ma: Movement, checkingA: boolean, carrierA: boolean,
  b: PlayerDef, sb: SkaterState, bb: BodyState, mb: Movement, checkingB: boolean, carrierB: boolean, nx: number, ny: number, out?: RawContact): RawContact;
/** The scales the draw gives: a's amounts times 1 - K * (p - u), b's times 1 + K * (p - u). */
export function scalesOf(p: number, u: number): { a: number; b: number };
/**
 * A pair newly touching (skaters ia, ib of ctx.index order, a first in state.skaters; (nx, ny) from a to b; `closing` m/s).
 * Finds or makes their Contact (one rng.next() when made, none when the pair parted less than keepSeconds ago), applies the
 * scaled amounts to both men (velocity, spin, balance, wind, jolt; grip in Task 6), marks a fall, emits `contact` when it is
 * worth marking, and returns it. With closing under minClosing: the Contact is made (with its draw) and no amounts are applied.
 */
export function resolveOnset(ctx: ContactCtx, sa: SkaterState, sb: SkaterState, ma: Movement, mb: Movement, nx: number, ny: number, closing: number): Contact;
/** The Contact of this pair in state.contacts, or null. */
export function contactOf(state: GameState, a: string, b: string): Contact | null;
/** Drops contacts not touching for keepSeconds, and those with a man off the ice. Once per live tick, before bodies are resolved. */
export function pruneContacts(state: GameState): void;
// bodies.ts
export function resolveBodies(skaters: SkaterState[], move: (id: string) => Movement, moves?: readonly Movement[], engaged?: readonly EngagedPair[], engagedCount?: number, contact?: ContactCtx): { a: string; b: string; closing: number }[];
```
  In `resolveBodies`, for each overlapping pair of opponents or teammates on their feet, after the overlap is removed and when `contact` is given: if the pair has no Contact touching last tick (`lastTick < state.tick - 1`) it is an onset, `resolveOnset`; either way the Contact's `lastTick = state.tick`. Pairs that are both participants of one contest and both steered by it (not in `freeIds`) are skipped: a seated battle owns its men. A man who is down takes an onset (he can be knocked again) and gives none (his rating is the stander's, his brace 0). Without `contact`, `resolveBodies` behaves exactly as today. Engaged pairs are still held by `hold` in this task.
  The fall at onset: after the amounts, a man on his feet whose `bal <= 0` goes down at once (`stepBody`'s rule, called for him with `dt = 0`), and `fellA` / `fellB` say so.

- [ ] **Step 1: Write the failing tests** (`contact.test.ts`)

```ts
/** Two men alone on the ice: `a` at (-0.5, 0) moving (va, 0) facing +x; `b` at (0.5, 0) moving (vb, 0) with `facingB`. `seed` seeds the Rng. Returns the state, a ContactCtx and one() which runs moveless resolveBodies once. */
function pair(defA: PlayerDef, defB: PlayerDef, va: number, vb: number, facingB = Math.PI, seed = 1): Pair;
const even = def({}), big = def({ weightKg: 105, strength: 90, balance: 85 }), small = def({ weightKg: 78, strength: 50, balance: 55 });
it('where it lands: square on is all front, from behind all back, on the shoulder all side; stick side by his shot', () => {
  expect(landingOf(facing(0), 'L', 1, 0)).toEqual({ front: 1, side: 0, back: 0, stickSide: false });
  expect(landingOf(facing(0), 'L', -1, 0).back).toBeCloseTo(1, 9);
  const l = landingOf(facing(0), 'L', 0, 1); expect(l.side).toBeCloseTo(1, 9); expect(l.stickSide).toBe(true); expect(landingOf(facing(0), 'R', 0, 1).stickSide).toBe(false);
});
it('momentum is exchanged: two even men head-on at 5 m/s each both lose most of their speed toward each other, and what the pair loses went into the ice', () => {
  const p = pair(even, even, 5, -5); p.one();
  expect(p.a.vel.x).toBeLessThan(2); expect(p.b.vel.x).toBeGreaterThan(-2);
  const c = p.st.contacts[0]!; expect(c.impulse).toBeGreaterThan(400); expect(c.closing).toBeCloseTo(10, 6);
});
it('the heavier, stronger man is moved less: over 200 seeds the big man\'s mean velocity change is under 60% of the small man\'s', () => { expect(mean(dvBig) / mean(dvSmall)).toBeLessThan(0.6); });
it('one draw per contact, and none for a pair that stays together or meets again inside half a second', () => {
  const p = pair(even, even, 5, -5); const n0 = draws(p); p.one(); expect(draws(p) - n0).toBe(1);
  for (let i = 0; i < 10; i++) p.one(); expect(draws(p) - n0).toBe(1);
  apart(p, 1.0); p.tick(5); together(p); p.one(); expect(draws(p) - n0).toBe(1); expect(p.st.contacts.length).toBe(1);
  apart(p, 1.0); p.tick(20); pruneContacts(p.st); together(p); p.one(); expect(draws(p) - n0).toBe(2);
});
it('the amounts are continuous: 400 seeds of the same collision give over 300 different balance losses, spread over at least 0.25', () => {
  const lost = seeds(400).map((s) => { const p = pair(even, even, 6, 0, Math.PI, s); p.one(); return p.st.contacts[0]!.amountsB.bal; });
  expect(new Set(lost.map((v) => v.toFixed(6))).size).toBeGreaterThan(300); expect(Math.max(...lost) - Math.min(...lost)).toBeGreaterThan(0.25);
});
it('the draw scales every amount the same way: the man it favours takes 1 - K * margin of each, the other 1 + K * margin', () => {
  const p = pair(even, even, 6, 0, Math.PI, 7); const raw = rawOf(p); p.one(); const c = p.st.contacts[0]!; const k = scalesOf(c.p, c.u);
  expect(c.margin).toBeCloseTo(c.p - c.u, 12); expect(c.amountsB.bal).toBeCloseTo(raw.b.bal * k.b, 9); expect(c.amountsB.turn).toBeCloseTo(raw.b.turn * k.b, 9); expect(c.amountsA.bal).toBeCloseTo(raw.a.bal * k.a, 9);
  expect(scalesOf(0.5, 0.5)).toEqual({ a: 1, b: 1 }); expect(scalesOf(0.9, 0.1).a).toBeCloseTo(0.52, 9); expect(scalesOf(0.9, 0.1).b).toBeCloseTo(1.48, 9);
});
it('parity: the chance is clamped, and the stronger man still comes off worse at least one time in ten', () => {
  expect(chanceOf(pair(big, small, 9, 0))).toBeLessThanOrEqual(0.9); expect(chanceOf(pair(small, big, 0, -9))).toBeGreaterThanOrEqual(0.1);
  const worse = seeds(1000).filter((s) => { const p = pair(big, small, 6, 0, Math.PI, s); p.one(); const c = p.st.contacts[0]!; return c.amountsA.bal > c.amountsB.bal; }).length;
  expect(worse).toBeGreaterThanOrEqual(60); expect(worse).toBeLessThanOrEqual(400);
});
it('a hit on the shoulder turns him; dead centre on the chest does not', () => {
  const sh = pair(even, even, 6, 0, Math.PI / 2 + 0.6); sh.one(); const ch = pair(even, even, 6, 0, Math.PI); ch.one();
  expect(Math.abs(sh.st.contacts[0]!.amountsB.turn)).toBeGreaterThan(1.0); expect(Math.abs(ch.st.contacts[0]!.amountsB.turn)).toBeLessThan(0.1);
});
it('a hit in the back costs most balance, on the chest he saw least: back over shoulder over chest, back at least 1.8 times chest (raw amounts)', () => {
  const chest = rawOf(pair(even, even, 6, 0, Math.PI)).b.bal, shoulder = rawOf(pair(even, even, 6, 0, Math.PI / 2)).b.bal, back = rawOf(pair(even, even, 6, 0, 0)).b.bal;
  expect(back).toBeGreaterThan(shoulder); expect(shoulder).toBeGreaterThan(chest); expect(back).toBeGreaterThan(chest * 1.8);
});
it('balance and bracing matter: a man with balance 90 loses under 80% of what one with 40 loses; a man already off balance (0.3) is braced less than a set one', () => { /* raw amounts */ });
it('a heavy hit to the chest or back takes his wind; a light one takes none', () => { expect(rawOf(pair(big, small, 9, 0)).b.wind).toBeGreaterThan(0.15); expect(rawOf(pair(even, even, 3, 0)).b.wind).toBe(0); });
it('a fall is balance running out: a small man hit in the back at 9 m/s by a big one goes down in over 60% of seeds, an even man bumped at 3 m/s on the chest never', () => {
  expect(share(seeds(300), (s) => { const p = pair(big, small, 9, 0, 0, s); p.one(); return p.b.downT > 0; })).toBeGreaterThan(0.6);
  expect(share(seeds(300), (s) => { const p = pair(even, even, 3, 0, Math.PI, s); p.one(); return p.b.downT > 0; })).toBe(0);
});
it('the knock is kept for the viewer: his jolt is his velocity change, and fellB is true when he went down', () => { expect(p.st.bodies[ib]!.jolt.x).toBeCloseTo(c.amountsB.dvx, 9); expect(c.fellB).toBe(p.b.downT > 0); });
it('symmetry: mirrored across the x axis the amounts are the same with the turn\'s sign flipped; swapping the two men swaps their amounts', () => { /* same seed */ });
it('a contact worth marking emits one `contact` event with its line, point, impulse and distance to the boards; a brush under 150 kg m/s emits none', () => {
  const p = pair(even, even, 6, 0); p.one(); const e = p.ctx.out.filter((x) => x.type === 'contact'); expect(e.length).toBe(1);
  expect(e[0]!.detail.n).toEqual({ x: 1, y: 0 }); expect(e[0]!.detail.impulse).toBeGreaterThan(150); expect(e[0]!.detail.boards).toBeGreaterThan(10);
  const q = pair(even, even, 1, 0); q.one(); expect(q.ctx.out.filter((x) => x.type === 'contact').length).toBe(0);
});
it('two men steered by the same seated battle are left to it', () => { /* both in a boardBattle, not in freeIds */ expect(p.st.contacts.length).toBe(0); });
it('never NaN: coincident centres, zero closing speed, a man already down', () => { /* finite pos, vel, bal, spin for both */ });
// bodies.test.ts: 'without a contact context resolveBodies is as before: velocities untouched' (the existing three tests stay as written).
// resume.test.ts: new case { name: 'mid-contact', at: (g) => g.state.contacts.some((c) => c.lastTick === g.state.tick) }
// play.test.ts
it('contact: 4 to 20 falls a game and under 10% of them in a pile (seeds 1-8)', () => {
  expect(m8().fallsPerGame).toBeGreaterThanOrEqual(4); expect(m8().fallsPerGame).toBeLessThanOrEqual(20); expect(m8().fallClusterShare).toBeLessThan(0.10);
}, 240_000);
it('contact: no fall lasts under 0.4 s or over 2.5 s (seeds 1-8)', () => { /* observer: shortest and longest down spell */ }, 240_000);
```
  (The Task 1 falls baseline test is replaced by the first of these.)

- [ ] **Step 2: Run.** Expected: FAIL (`contact.ts` not found).
- [ ] **Step 3: Implement** `contact.ts` and the call in `resolveBodies`; `game.ts` builds one `ContactCtx` per tick (reused object) and calls `pruneContacts` before `moveSkaters`.
- [ ] **Step 4: Run all checks.** The old hit contest still runs beside it in this task (its target is steered from contact on, so the pair is skipped only if both are steered; the hitter and target are not both steered before `impact`): if a hit and an onset both act on one collision, the hit contest's own knock is removed now (its `knock` calls and velocity cuts; its balance stopgap stays) so the collision is counted once. Say so in the report.
- [ ] **Step 5: Re-pin the golden file.** Reason: bodies that run into each other exchange momentum, turn and lose balance.
- [ ] **Step 6: Commit** `feat: one contact model at onset: landing, brace, one parity draw scaling knock, turn, balance and wind`

---

### Task 6: The puck in contact

**Files:**
- Modify: `packages/engine/src/contact.ts`, `packages/engine/src/game.ts` (grip 1 at a pickup), `packages/engine/src/turnovers.ts` (`how: 'contact'`), `packages/engine/src/stats.ts`, `packages/engine/test/contact.test.ts`, `packages/engine/test/turnovers.test.ts`, `packages/engine/test/resume.test.ts`, `apps/debug/src/events.ts` (a line for a turnover and a takeaway with `how: 'contact'`)

**Interfaces:**
- Consumes: Task 5's `resolveOnset`, `RawContact`, `scalesOf`; `applyResult`'s loose-puck handling in `contests/core.ts` (read it: the puck's velocity, the carrier cleared, `pickupBlock`, `lastTouch`, `carrierPlan`); `watchTurnover`, `heldSeconds`.
- Produces:

```ts
// tuning.ts, TUNING.contact gains:
  /** A puck knocked off him leaves with looseCarry of his velocity after the contact, plus loosePush of his velocity change, plus his spin gained times looseLever (m) across his facing. */
  looseCarry: 0.6, loosePush: 0.5, looseLever: 0.8,
  /** A puck stripped in contact and picked up first by the stripper within stripSeconds is watched as his takeaway. */
  stripSeconds: 1,
// contact.ts
/**
 * The puck comes off carrier `c`: it is loose with `vel`, he is no longer the carrier and may not pick it up for the usual
 * block, and a `turnover` is emitted for `by` (the other man of the contact) with `how` ('hit' when `by` was finishing a
 * check, else 'contact'). Sets state.strip = { by, from, tick } for the takeaway watch.
 */
export function losePuck(ctx: ContactCtx, c: SkaterState, by: SkaterState, vel: Vec2, how: 'hit' | 'contact'): void;
// types.ts, GameState gains:
  /** The last puck stripped in contact: if `by` is the next to carry it within TUNING.contact.stripSeconds it is watched as his takeaway (turnovers.ts). Cleared at any pickup and at a whistle. */
  strip: { by: string; from: string; tick: number; held: number } | null;
```
  `resolveOnset` now applies the carrier's scaled `grip` amount to his body's `grip`; at `grip <= 0`, or when he falls, `losePuck` with the velocity above and the Contact's `puckLoose = true`. `game.ts` sets the new carrier's `grip = 1` at every pickup, and when the picker is `state.strip.by` within `stripSeconds` calls `watchTurnover(state, side, by, from, 'contact', { held })`. `turnoverWatch.how` and the `takeaway` event carry `'contact'`. No draw is added anywhere. `state.strip` is `null` in `initialState` and `stateWith`, cleared in `stopPlay`, and filled with `null` by `restoreGame` when a snapshot lacks it (as Task 3 does for the rest).

- [ ] **Step 1: Write the failing tests**

```ts
// contact.test.ts; pairWithPuck(defA, defB, va, vb, facingB, seed, carrier: 'a' | 'b')
it('the puck comes off when his grip runs out, and how often follows the contact: a light bump almost never, a heavy hit on his stick side most of the time, a fall always', () => {
  const lost = (va: number, facingB: number): number => share(seeds(400), (s) => { const p = pairWithPuck(even, even, va, 0, facingB, s, 'b'); p.one(); return p.st.carrierId === null; });
  expect(lost(2.5, Math.PI)).toBeLessThan(0.05);
  const mid = lost(6, Math.PI); expect(mid).toBeGreaterThan(0.15); expect(mid).toBeLessThan(0.75);
  expect(lost(9, Math.PI / 2 + 0.3)).toBeGreaterThan(mid);
  for (const s of seeds(200)) { const p = pairWithPuck(big, small, 9, 0, 0, s, 'b'); p.one(); if (p.b.downT > 0) expect(p.st.carrierId).toBeNull(); }
});
it('no second draw: a contact on a carrier makes one draw', () => { const p = pairWithPuck(even, even, 6, 0, Math.PI, 3, 'b'); const n0 = draws(p); p.one(); expect(draws(p) - n0).toBe(1); });
it('better hands keep it more: puckHandling 90 loses it under 80% as often as 40 (same collision, 600 seeds)', () => { expect(lostHi / lostLo).toBeLessThan(0.8); });
it('a kept puck costs grip, and grip is 1 again at his next pickup', () => { expect(p.st.bodies[ib]!.grip).toBeLessThan(1); expect(p.st.bodies[ib]!.grip).toBeGreaterThan(0); });
it('the loose puck goes where the contact sends it: along the line of the hit, with part of his speed, under 14 m/s', () => {
  const p = firstLost(pairWithPuck(even, even, 9, 0, Math.PI, undefined, 'b')); expect(p.st.puck.vel.x).toBeGreaterThan(0.5); expect(Math.hypot(p.st.puck.vel.x, p.st.puck.vel.y)).toBeLessThan(14);
});
it('it is a turnover for the other man: `contact`, or `hit` when he was finishing a check', () => { expect(turnovers(p)[0]!.detail.how).toBe('contact'); expect(turnovers(checked)[0]!.detail.how).toBe('hit'); });
// turnovers.test.ts
it('a puck stripped in contact and picked up first by the stripper inside 1 s is watched as his takeaway; picked up by anyone else, or later, it is not', () => {
  expect(st.turnoverWatch).toMatchObject({ kind: 'takeaway', how: 'contact', playerId: 'away-C', otherId: 'home-C' }); expect(other.turnoverWatch).toBeNull(); expect(late.turnoverWatch).toBeNull();
});
// resume.test.ts: new case { name: 'with a grip half drained', at: (g) => g.state.carrierId !== null && g.state.bodies[g.state.skaters.findIndex((k) => k.id === g.state.carrierId)]!.grip < 0.6 }
```

- [ ] **Step 2: Run.** Expected: FAIL (`losePuck` not found).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all checks.** The puck-jump guards (`no teleport`, seeds 1-16, both tactic sets) must stay at their bars: a puck knocked loose starts from where the blade was.
- [ ] **Step 5: Re-pin the golden file.** Reason: a contact can knock the puck off the carrier's blade.
- [ ] **Step 6: Commit** `feat: the puck comes off the blade when a contact runs the carrier's grip out`

---

### Task 7: Staying in contact: push, rolling off, the grip running down; no ride or lean

**Files:**
- Modify: `packages/engine/src/contact.ts` (`sustain`, `contactLoad`), `packages/engine/src/bodies.ts`, `packages/engine/src/engagements.ts` (`kindOf`, the start rule), `packages/engine/src/engage-state.ts`, the readers of `tieOf` for a carrier (`passing.ts`, `shots.ts`, `actions.ts`, `options.ts`: use `loadOf`), `packages/engine/src/game.ts` (no engagement speed factor for a man in no engagement; unchanged otherwise), `packages/engine/test/contact.test.ts`, `packages/engine/test/engagements.test.ts`, `packages/engine/test/bodies.test.ts`, `packages/engine/test/measures.ts`, `packages/engine/test/play.test.ts`

**Interfaces:**
- Consumes: `Contact`, `contactOf` (Task 5); `losePuck` (Task 6); `tieOf`, `engagementOf` (`engage-state.ts`); `EngagedPair`, `hold`.
- Produces:

```ts
// tuning.ts, TUNING.contact gains:
  /** Push (N): (base + perPoint * strength) * (0.5 + 0.5 * compete / 100) * clamp(bal, 0, 1) * lean, lean 0..1 how far the direction he wants to go points at the other man; `ref` is a full push. */
  push: { base: 300, perPoint: 6, ref: 600 },
  /** Out-pushed, he loses balDrain of balance per second at a net push of `ref`. Across the line they slide with this friction (share of the sliding speed lost per second at a push of `ref`). */
  balDrain: 0.25, friction: 0.25,
  /** A carrier under a push of `ref` loses gripDrain of grip per second (times stickSide on his stick side, times his hands factor, times his scale from the draw); free, he regains gripRecover per second. */
  gripDrain: 0.5, gripRecover: 1,
// contact.ts
/**
 * A pair still touching this tick (not an onset): each pushes along the line as above; the net force accelerates both
 * (force / their two masses); the man out-pushed loses balance; across the line the sliding speed is rubbed by `friction`;
 * a carrier among them loses grip as above and the puck comes off at 0 (losePuck, how 'contact'). Writes c.push. No draw.
 */
export function sustain(ctx: ContactCtx, c: Contact, sa: SkaterState, sb: SkaterState, ma: Movement, mb: Movement, nx: number, ny: number): void;
/** 0..1: how hard `id` is being pushed on now: the largest of his touching contacts' pushes against him over TUNING.contact.push.ref, clamped. */
export function contactLoad(state: GameState, id: string): number;
// engage-state.ts
/** How limited `id` is by another man: the larger of his tie (engagements) and his contactLoad. */
export function loadOf(state: GameState, id: string): number;
```
  `resolveBodies` calls `sustain` for a pair touching that had a Contact touching last tick, unless the pair is engaged (their `hold` stands) or both are steered by one contest. Each carrier's grip recovers by `gripRecover * DT` on a tick with no opponent's Contact touching him (`game.ts`, after bodies).
  `engagements.ts`: an engagement starts only when `kindOf` would be `boxOut` or `tieUp`; a pair with the carrier among them, or neither near a net nor marking, starts none (they are a contact). A running `boxOut` or `tieUp` whose man becomes the carrier ends with result `released`. `Engagement['kind']` keeps `'ride'` and `'lean'` in the type; neither is produced. Readers of a tie that mean "this man is being worked on" (pass reception, shot spread and value, tip, loose-puck reach) call `loadOf`.

- [ ] **Step 1: Write the failing tests**

```ts
// contact.test.ts; leaning(defA, defB, seconds, o?) puts the two in contact at rest, each with his target 5 m beyond the other, and steps game movement (stepSkater + resolveBodies) for `seconds`.
it('the stronger man drives the other back: after 1 s the pair has moved over 0.3 m his way, and the man out-pushed has lost balance', () => {
  const p = leaning(big, small, 1); expect(p.b.pos.x - 0.5).toBeGreaterThan(0.3); expect(p.st.bodies[p.ib]!.bal).toBeLessThan(0.95); expect(p.st.contacts[0]!.push).toBeGreaterThan(0);
});
it('even men hold each other: under 0.15 m either way in 1 s', () => { const p = leaning(even, even, 1); expect(Math.abs(p.b.pos.x - 0.5)).toBeLessThan(0.15); });
it('an off-balance man cannot push: at balance 0.2 the same man is driven back over twice as far', () => { expect(driven(0.2)).toBeGreaterThan(driven(1) * 2); });
it('no draws while they stay together', () => { const p = leaning(even, even, 0.1); const n0 = draws(p); p.run(2); expect(draws(p)).toBe(n0); });
it('he can roll off: a carrier steering across the line of contact is past the checker (1.5 m beyond him) within 1.5 s in over half of 200 seeds; with the old hold he never was', () => { expect(share(seeds(200), rolledOff)).toBeGreaterThan(0.5); });
it('a carrier skating at 7 m/s who is run into from the side at 3 m/s keeps going: his speed stays over 4.5 m/s in over 60% of 300 seeds', () => { expect(share(seeds(300), keptGoing)).toBeGreaterThan(0.6); });
it('the grip runs down under a push and comes back when he is free: 1 s of a full push on his stick side costs 0.4 to 0.9; 1 s free gives it back', () => {
  const p = leaningOnCarrier(even, even, 1, { stickSide: true }); const g = p.st.bodies[p.ib]!.grip; expect(1 - g).toBeGreaterThan(0.4); expect(1 - g).toBeLessThan(0.9); free(p, 1); expect(p.st.bodies[p.ib]!.grip).toBe(1);
});
it('a carrier leaned on long enough loses it: a weak-handed man under a strong man\'s push on his stick side for 3 s has lost the puck in over 90% of seeds, and it is a `contact` turnover', () => { /* nobody can shield forever */ });
it('how fast the grip runs down follows the contact\'s one draw: the favoured carrier loses it slower', () => { expect(drainAt(0.1)).toBeLessThan(drainAt(0.9)); /* u forced by seed search */ });
// engagements.test.ts (rewritten cases)
it('a carrier and the man on him are a contact, not an engagement', () => { expect(st.engagements.length).toBe(0); expect(st.contacts.length).toBe(1); });
it('two men off the puck away from a net with neither marking the other are a contact', () => { expect(st.engagements.length).toBe(0); });
it('a defender on the man he marks still ties him up, and near a net still boxes him out', () => { expect(kinds(st)).toEqual(['tieUp']); expect(kinds(net)).toEqual(['boxOut']); });
it('a boxed-out man who gets the puck is released', () => { expect(ended[0]!.detail.result).toBe('released'); });
it('a pass to a carrier-to-be under a full push is caught as rarely as by a man tied up 1.0 (loadOf)', () => { expect(loadOf(st, 'home-C')).toBeGreaterThan(0.9); });
// play.test.ts (existing guards restated; bars as given)
it('A5: battling is constant: some pair is engaged or in a sustained contact in over 30% of live time (seeds 1-8)', () => { /* engagedTicks counts a tick with an engagement or a Contact touching for 10 ticks or more */ }, 240_000);
it('A5: opponents in contact for over 0.3 s are engaged or in a recorded contact in over 80% of cases', () => {}, 240_000);
it('A5: 250 to 900 engagements a game (box-outs and tie-ups; was 250 to 1,650 with rides and leans)', () => {}, 240_000);
it('flow: a carrier in open-ice contact keeps skating: over 72% of contacts begun at 2 m/s or more never drop under 2 m/s (was 68%), under 10% stop (was 17%)', () => {
  expect(m8().carrierThroughContactShare).toBeGreaterThan(0.72); expect(m8().carrierStoppedInContactShare).toBeLessThan(0.10);
}, 240_000);
```
  (The last test replaces the Task 1 baseline's through-contact clause. If it cannot be met before the open-ice battle goes in Task 9, set it here at "not below the baseline" (over 0.63, under 0.20 stopped), say so in the report, and Task 9 sets the bar above.)

- [ ] **Step 2: Run.** Expected: FAIL (`sustain` not found; rides still start).
- [ ] **Step 3: Implement** `sustain`, `contactLoad`, `loadOf`, the engagement start rule, the readers.
- [ ] **Step 4: Run all checks, and `npm run test:calibration -- robustness`** (the 15 s no-touch guard, bar unchanged).
- [ ] **Step 5: Re-pin the golden file.** Reason: men in contact push, slide and wear the carrier's grip down; the ride and lean engagements are gone.
- [ ] **Step 6: Commit** `feat: sustained contact is push, friction and a draining grip; ride and lean engagements removed`

  Commit message carries `Meaning changes: no engagement has kind 'ride' or 'lean'; engagement events are box-outs and tie-ups only; a turnover and a takeaway may have how 'contact'.`

---

### Task 8: Hits are intent plus the contact

**Files:**
- Create: `packages/engine/src/check.ts`, `packages/engine/test/check.test.ts`
- Delete: `packages/engine/src/contests/hit.ts`, `packages/engine/test/contests/hit.test.ts`
- Modify: `packages/engine/src/contests/core.ts` (registry), `packages/engine/src/contact.ts` (the `hit` event; the drive), `packages/engine/src/game.ts` (`checkTick` in `liveTick`, after `brainTick`), `packages/engine/src/tuning.ts` (`check`; `hit` group removed), `packages/engine/src/stats.ts`, `packages/engine/test/helpers.ts` (`styleDuelsOf`: kind `contact`), `packages/engine/test/measures.ts`, `packages/engine/test/play.test.ts`, `packages/engine/test/interface.test.ts`, `packages/engine/test/resume.test.ts`, `apps/debug/src/events.ts` and its test (the hit line reads the same fields)

**Interfaces:**
- Consumes: `Check`, `state.checks` (Task 3); `resolveOnset` and its `checking` inputs (Task 5); `losePuck` (Task 6); `hitAttemptChance`'s rule and `steerHitter` (moved from `contests/hit.ts`); `setCooldown`, `onCooldown`.
- Produces:

```ts
// tuning.ts
check: {
  /** As TUNING.hit was: he thinks about it on a man with the puck (or rid of it under releaseWindowSeconds ago) within triggerRange m whom he closes on faster than minClosing, once per decideSeconds. */
  triggerRange: 1.8, minClosing: 7.2 * SPEED_SCALE, releaseWindowSeconds: 0.3, decideSeconds: 10,
  /** He aims this far (m) through the man. Finishing it he drives for driveSeconds after contact with driveForce times his push. */
  through: 1.5, driveSeconds: 0.2, driveForce: 1.5,
  /** A finished check whose impulse is at least this (kg m/s) is a hit. `degree` on its event: knockdown if the man fell, stagger from this balance lost, else bump. */
  hitImpulse: 220, staggerFrom: 0.35,
},
// check.ts
/** Chance a skater goes for a hit when one is on: tendencies.hit * aggression / 100, within [0.03, 0.97]. */
export function hitAttemptChance(d: PlayerDef): number;
/**
 * Once per live tick after the brain: drops checks that are over (contact made, the target no longer hittable, down or off
 * the ice, the hitter no longer closing on him, either in a contest that steers him); steers each remaining hitter through
 * his man at full effort, facing him; then lets each free skater on his feet, off his cooldown, decide (one draw against
 * hitAttemptChance, at most once per decideSeconds) on a hittable opponent in reach.
 */
export function checkTick(state: GameState, defs: Map<string, PlayerDef>, rng: Rng): void;
/** The check `id` is finishing, or null. */
export function checkOf(state: GameState, id: string): Check | null;
// contact.ts
/** The `hit` event's old fields from a contact's amounts: landed when the target lost more balance than the hitter, bounced when the hitter fell and the target did not, else absorbed; degree for a landed hit only. */
export function hitResultOf(c: ContactRecord, hitterIsA: boolean): { result: 'landed' | 'absorbed' | 'bounced'; degree: HitDegree | null };
```
  `resolveOnset`: a man with a check on the other man is `checking` (rating `TUNING.contact.checker`, plus the Big Hitter badge's rating; brace 1). When the driver was checking and the impulse is at least `hitImpulse`, a `hit` event is emitted: `side` and `playerId` the hitter, `otherId` the target, `pos` the point, `detail: { ...hitResultOf(...), contestId: -1, contact }`. The check ends at that onset; for `driveSeconds` after it the hitter's push in `sustain` is times `driveForce` (read from the Contact's `sinceTick` and `check`, no new state). `GameState.checks` is cleared at a whistle (Task 3). The hit contest leaves the registry; `ContestKind`, `ContestStages.hit`, `ContestRoles.hit`, `ContestData.hit` and `HitDegree` stay in `types.ts`.
  `styleDuelsOf` adds kind `contact`: for each `contact` event with impulse at least `hitImpulse`, the man who lost less balance beats the other. Measures gain: `'contactsMarked' | 'checksFinished' | 'comparable' | 'comparableStrongerWon' | 'balBin0' ... 'balBin9' | 'knockBin0' ... 'knockBin9' | 'carrierJ0' | 'carrierJ0Lost' | 'carrierJ1' | 'carrierJ1Lost' | 'carrierJ2' | 'carrierJ2Lost'` and `strongerWinsShare`, `balBinsFilled`, `balMaxBinShare`, `knockBinsFilled`, `knockMaxBinShare`, `puckLossByImpulse: [number, number, number]`:
  - bins: for every `hit` event, the target's `amounts.bal` in ten equal bins over 0 to 1 (1 and above in the last) and his speed knocked off line (`hypot(dvx, dvy)`) in ten bins over 0 to 5 m/s; `*BinsFilled` counts bins holding 2% or more, `*MaxBinShare` is the largest bin's share;
  - `comparable`: `contact` events with impulse at least `hitImpulse`, neither man down before it, both landings with `front >= 0.3`, neither bringing more than 0.75 of the closing speed, and the two men's `0.4 * strength + 0.35 * balance + 0.25 * (weightKg - 60)` differing by 8 or more; `comparableStrongerWon`: the higher of the two lost less balance;
  - `carrierJ0..2`: contacts on a carrier (any `Contact` begun with the carrier in it and closing at least `minClosing`), split into thirds by impulse at 150 and 300 kg m/s; `...Lost`: `puckLoose`.

- [ ] **Step 1: Write the failing tests**

```ts
// check.test.ts; runIn(defH, defT, closing, seed) puts a hitter 1.6 m from a carrier closing at `closing`, forces his decision (cooldown clear, hitAttemptChance stubbed by habits 1 and aggression 100 -> 0.97), and steps the game harness until the check is over.
it('nobody always or never goes for a hit', () => { expect(hitAttemptChance(def({ aggression: 100 }, { hit: 1 }))).toBe(0.97); expect(hitAttemptChance(def({ aggression: 0 }, { hit: 0 }))).toBe(0.03); });
it('a decided hitter drives through the man at full effort, and the man keeps playing: his plan and target are still his own', () => {
  const r = decided(even, even, 9); expect(r.st.checks).toEqual([{ hitterId: 'away-C', targetId: 'home-C', sinceTick: r.st.tick }]); expect(r.hitter.speedCap).toBe(1); expect(r.target.contestId).toBeNull(); expect(r.st.carrierPlan!.id).toBe('home-C');
});
it('no contest of kind hit ever starts', () => { const r = simulateGame(gameSetup(3)); expect(r.events.some((e) => e.type === 'contestStart' && e.detail.kind === 'hit')).toBe(false); });
it('a finished check is a hit: one `hit` event with the old fields filled from the amounts and the contact itself', () => {
  const r = runIn(big, small, 9, 4); const h = r.events.filter((e) => e.type === 'hit'); expect(h.length).toBe(1);
  expect(['landed', 'absorbed', 'bounced']).toContain(h[0]!.detail.result); expect(h[0]!.detail.contestId).toBe(-1); expect(h[0]!.detail.contact!.check).toBe(true); expect(h[0]!.detail.contact!.impulse).toBeGreaterThanOrEqual(220);
});
it('the old fields follow the amounts: landed when the target lost more balance; knockdown exactly when he fell; stagger from 0.35 of balance lost; else bump', () => {
  expect(hitResultOf(rec({ bBal: 0.5, aBal: 0.1, fellB: true }), true)).toEqual({ result: 'landed', degree: 'knockdown' });
  expect(hitResultOf(rec({ bBal: 0.4, aBal: 0.1 }), true)).toEqual({ result: 'landed', degree: 'stagger' });
  expect(hitResultOf(rec({ bBal: 0.2, aBal: 0.1 }), true)).toEqual({ result: 'landed', degree: 'bump' });
  expect(hitResultOf(rec({ bBal: 0.1, aBal: 0.3 }), true)).toEqual({ result: 'absorbed', degree: null });
  expect(hitResultOf(rec({ bBal: 0.1, aBal: 1.2, fellA: true }), true)).toEqual({ result: 'bounced', degree: null });
});
it('size and speed make hits land; the small man still wins some: big on small at 9 m/s lands 65% to 90%, small on big 10% to 45% (400 seeds each)', () => {});
it('a much heavier man who sees it coming is rarely put down: under 12% of 400; a small man hit from behind over 50%', () => {});
it('he gives the check up when the man gets rid of the puck and the window passes, or turns away so that he is no longer closing: no contact, no hit, no fixed wait', () => { expect(r.st.checks).toEqual([]); expect(r.events.some((e) => e.type === 'hit')).toBe(false); expect(r.hitter.speedCap).toBeLessThanOrEqual(1); });
it('a glancing finish under 220 kg m/s is a contact and no hit', () => {});
it('a hit that knocks the puck off him is the hitter\'s `hit` turnover', () => {});
it('enforcers hit more often than playmakers over a game', () => { const r = simulateGame(gameSetup(3)); expect(hitsPer60(r, 'Enforcer', 'Grinder')).toBeGreaterThan(hitsPer60(r, 'Playmaker', 'Sniper')); });
// resume.test.ts: new case { name: 'while a check is being finished', at: (g) => g.state.checks.length > 0 }
// play.test.ts
it('contact: outcomes are continuous, not three-valued: among hits, balance lost and speed knocked off line each fall in at least 7 of 10 bins with 2% or more, no bin over 35% (seeds 1-16)', () => {
  expect(m16().balBinsFilled).toBeGreaterThanOrEqual(7); expect(m16().balMaxBinShare).toBeLessThanOrEqual(0.35); expect(m16().knockBinsFilled).toBeGreaterThanOrEqual(7); expect(m16().knockMaxBinShare).toBeLessThanOrEqual(0.35);
}, 240_000);
it('contact: the puck is not decided by a pick: by thirds of impulse the share of carriers who lose it rises, the lowest at least 3%, the highest at most 90% (seeds 1-16)', () => {
  const [lo, mid, hi] = m16().puckLossByImpulse; expect(lo).toBeGreaterThanOrEqual(0.03); expect(mid).toBeGreaterThan(lo); expect(hi).toBeGreaterThan(mid); expect(hi).toBeLessThanOrEqual(0.90);
}, 240_000);
it('contact: the stronger man wins 60% to 75% of comparable contacts (seeds 1-16, at least 150 of them)', () => {
  expect(counters16().comparable).toBeGreaterThanOrEqual(150); expect(m16().strongerWinsShare).toBeGreaterThanOrEqual(0.60); expect(m16().strongerWinsShare).toBeLessThanOrEqual(0.75);
}, 240_000);
it('A5: 10% to 35% of landed hits put the man down (was 30% to 70% with degrees; seeds 1-16)', () => { expect(m16().knockdownShare).toBeGreaterThan(0.10); expect(m16().knockdownShare).toBeLessThan(0.35); }, 240_000);
it('guard rail: 12 to 35 hits a team a game before the re-tune (seeds 1-8)', () => {}, 240_000);
```

- [ ] **Step 2: Run.** Expected: FAIL (`check.ts` not found).
- [ ] **Step 3: Implement** `check.ts`, the `hit` event from the resolver, the registry, the measures; delete `contests/hit.ts` and its test; remove `TUNING.hit` and Task 4's stopgap.
- [ ] **Step 4: Run all checks.** `npm run typecheck`: the viewer still reads `ContestStateOf<'hit'>`, `HitDegree` and the `hit` event's `result`, `contestId` and `degree`; all are still there.
- [ ] **Step 5: Re-pin the golden file.** Reason: a hit is a finished check resolved by the contact model.
- [ ] **Step 6: Commit** `feat: a hit is a decision to finish a check plus the contact; the hit contest, its degrees and stages removed`

  Commit message carries `Meaning changes: hit.contestId is -1 (no contest); hit.result and hit.degree are read from the contact's amounts; no contestStart or contestEnd of kind hit; the hit event's pos is the point of contact.`

---

### Task 9: No battle in open ice; shielding is moving

**Files:**
- Delete: `packages/engine/test/contests/open-ice-battle.test.ts`
- Modify: `packages/engine/src/contests/board-battle.ts` (remove `openIceCarrier`, `onHim`, `openIceTrigger`, `openIceKeep` and every `openIce` branch of `start`, `protect`, `arrive`, `dig`, `finish`, `steer`), `packages/engine/src/tuning.ts` (`boardBattle.openIce` removed; `brain.shield`), `packages/engine/src/brain.ts` (`protect`), `packages/engine/src/job-targets.ts` (`takeCarrier`), `packages/engine/src/options.ts` (the `openIceKeep` call removed; Task 10 puts the honest value in), `packages/engine/test/brain.test.ts`, `packages/engine/test/contests/board-battle.test.ts`, `packages/engine/test/measures.ts` (`protectEngaged`), `packages/engine/test/play.test.ts`

**Interfaces:**
- Consumes: `contactOf`, `contactLoad` (Tasks 5, 7); `controlOf` (Task 4); `carryOffside`; `pressSpot`, `PRESS_GAP`, `CONTAIN_GAP`.
- Produces:

```ts
// tuning.ts, TUNING.brain: protectStep and protectSpeedCap are replaced by
  /** Shielding (brain.ts): he keeps moving at `speed` of top speed, heading `ahead` m away along the direction that turns his back to the nearest opponent and stays `offBoards` m off the boards; with nobody within `alone` m he carries on with it instead of standing. */
  shield: { speed: 0.75, ahead: 4, offBoards: 1.5, alone: 3 },
// brain.ts
/** Where a shielding carrier skates: `ahead` m along the direction 90 degrees off the line from the nearest opponent (the turn that keeps his blade on the far side of his body from that man), bent away from the boards, never over the blue line with a teammate in the zone nor across a goal line. */
export function shieldTarget(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, out: Vec2): Vec2;
```
  The brain's `protect` case: `s.target = shieldTarget(...)`, `s.speedCap = TUNING.brain.shield.speed`, `s.faceTarget = null`, the plan's drive `through: true`. `takeCarrier`: the `shielding` special case and its `TUNING.boardBattle.openIce.pressGap` go; a shielding carrier is pressed at `PRESS_GAP` like any deep carrier (`deep = crx < CONTAIN_ABOVE || shielding` stays). `options.ts`: `shieldingInBattle` stays (boards only). In `options.ts` the `protect` keep chance loses its `openIceKeep` clause in this task and gains its contact term in Task 10; `O.protect.idle` stays.

- [ ] **Step 1: Write the failing tests**

```ts
// contests/board-battle.test.ts
it('no battle away from the boards: a shielding carrier in centre ice with a man on his back starts no contest in 3 s', () => {
  const h = shieldingAt(0, 0); for (let i = 0; i < 90; i++) duelStep(h); expect(h.events.some((e) => e.type === 'contestStart' && e.detail.kind === 'boardBattle')).toBe(false);
});
it('along the boards the battle is as before', () => { const h = shieldingAt(0, RINK.halfWidth - 0.8); for (let i = 0; i < 30; i++) duelStep(h); expect(h.st.contests[0]!.kind).toBe('boardBattle'); expect(h.st.contests[0]!.data.openIce).toBeUndefined(); });
// brain.test.ts
it('shielding, he keeps his feet going: 1 s after choosing protect with a man 1 m behind him he is moving over 3 m/s', () => { expect(len(c.vel)).toBeGreaterThan(3); });
it('he turns his back to the man: the man is more than 90 degrees off his facing, and the puck is on the far side of his body from him', () => {});
it('shielding he never backs over the blue line with a teammate in the zone, nor across a goal line', () => {});
// play.test.ts
it('flow: no battle in open ice (was 233 a game)', () => { expect(counters8().openIceBattles).toBe(0); }, 240_000);
it('flow: open-ice standstill is under 1.6% of live time (was 4.67%), all standstill under 5.0% (was 9.0%), under 35 spells of 1 s or more a game (was 76)', () => {
  expect(m8().standstillOpenIceShare).toBeLessThan(0.016); expect(m8().standstillShare).toBeLessThan(0.050); expect(m8().standstillSpells1sPerGame).toBeLessThan(35);
}, 240_000);
it('flow: the net front does not pay for it: standstill there under 1.4% (was 1.12%)', () => { expect(m8().standstillNetFrontShare).toBeLessThan(0.014); }, 240_000);
it('flow: a carrier stands shielding with nobody on him under 20 s a game (was 80)', () => { expect(m8().shieldAloneStandSecondsPerGame).toBeLessThan(20); }, 240_000);
it('flow: the carrier is seated in a contest that steers him under 2% of live time (was about 5%)', () => { expect(m8().carrierSeatedShare).toBeLessThan(0.02); }, 240_000);
it('a protecting carrier is in a contact, a poke check or a battle within 3 s in at least 95% of cases (seeds 1-16)', () => {}, 240_000);
```
  (The all-standstill bar of 5.0% needs Task 11's shorter boards battle too: if it reads between 5.0% and 6.0% here with the open-ice bar met, leave that one clause at 6.0%, say so in the report, and Task 11 sets it to 5.0%.)

- [ ] **Step 2: Run.** Expected: FAIL (battles still start; standstill 4.7%).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all checks, and `npm run test:calibration -- robustness`.** The battle measures (`battleWinnerCameAwayShare` over 0.60, `battleToWinnerIsWinnerShare` over 0.85, no-winner under 14) are now boards battles only; bars unchanged.
- [ ] **Step 5: Re-pin the golden file.** Reason: no battle in open ice; a shielding carrier keeps moving.
- [ ] **Step 6: Commit** `feat: no seated battle in open ice; a shielding carrier keeps his feet moving`

  Commit message carries `Meaning changes: no board battle has data.openIce and no battle event has openIce; carrierPlan.kind 'protect' is a moving shield.`

---

### Task 10: The carrier's valuation sees contact as it will go

**Files:**
- Modify: `packages/engine/src/contact.ts` (`survives`, `keepThrough`), `packages/engine/src/options.ts`, `packages/engine/src/tuning.ts` (`options.contact`; refit values), `packages/engine/test/contact.test.ts`, `packages/engine/test/valuation-fit.ts`, `packages/engine/test/valuation-calibration.test.ts`, `packages/engine/scripts/fit-valuation.ts`, `packages/engine/test/brain.test.ts`

**Interfaces:**
- Consumes: `rawContact`, `contactChance`, `braceOf`, `landingOf` (Task 5); the grip amounts (Tasks 6, 7); `checkOf` (Task 8); `pressureOn`, `Situation`, `listOptions`, `valueOf` (`options.ts`); `attemptsOf`, `distanceFit` (`test/valuation-fit.ts`).
- Produces:

```ts
// contact.ts
/**
 * The chance that an amount `amount` (at scale 1) stays under `reserve` once the contact's draw has scaled it, for the man
 * who is `a` or not: u is uniform and his scale is 1 - K * (p - u) (a) or 1 + K * (p - u) (b), so
 *   a: clamp01((reserve / amount - 1 + K * p) / K);   b: 1 - clamp01((1 + K * p - reserve / amount) / K).
 * 1 when amount is 0. Not clamped to [0.03, 0.97]: callers clamp.
 */
export function survives(amount: number, reserve: number, p: number, isA: boolean): number;
/**
 * The chance (clamped to [0.03, 0.97]) that carrier `s` still has the puck `seconds` from now as the contact model will
 * play it: (1) through the onset about to land: the nearest opponent on his feet who will reach him within `seconds` at his
 * present closing speed (rawContact with the two as they are, checking if that man has a check on him): he keeps it when
 * both his grip and his balance survive, the smaller of the two `survives`; (2) through the push he is under: his grip
 * less TUNING.contact.gripDrain at his present contactLoad for `seconds` (his stick side and hands as in sustain, his
 * scale from that contact's draw), straight-line to 0. The product of the two. 0.97 with nobody on him or closing.
 */
export function keepThrough(state: GameState, defs: Map<string, PlayerDef>, s: SkaterState, seconds: number): number;
// tuning.ts, TUNING.options gains:
  /** How long each option leaves the puck on his blade in contact's reach (s). */
  contact: { protect: 1.0, carry: 0.6, pass: 0.2, shoot: 0.25 },
```
  `options.ts`: `protect`'s keep is `Math.min(keepAsToday, keepThrough(state, defs, s, O.contact.protect))`; each carry's chance is times `keepThrough(..., O.contact.carry)`; each pass's and the shot's chance of being released at all is times `keepThrough(..., O.contact.pass | shoot)`; `keepThrough` is computed once per horizon per decision (four calls, cached in a scratch for the tick). The flat pressure terms stay where they model something else (accuracy, the lane); where they stood in for losing the puck in contact they are refitted by `scripts/fit-valuation.ts`, which prints the realized share beside each.
- Produces (`test/valuation-fit.ts`):

```ts
/** Every carrier decision of `setup`'s game with a contact imminent (an opponent on his feet touching him, or within 2.5 m and closing at 2 m/s or more): what keepThrough(…, 1.0) gave and whether he still had the puck, or had let it go by his own pass, shot or dump, 1 s later (`released` cases are left out of the fit). */
export type ContactKeep = { valued: number; kept: boolean; released: boolean };
export function contactKeepsOf(setup: GameSetup): ContactKeep[];
/** Pressured low-to-high point passes: the valuation's completion chance at the decision and whether the point man took it. */
export function lowHighPassesOf(setup: GameSetup): { valued: number; completed: boolean }[];
```

- [ ] **Step 1: Write the failing tests**

```ts
// contact.test.ts
it('survives is the draw integrated: K 0.6', () => {
  expect(survives(1, 1, 0.5, true)).toBeCloseTo(0.5, 12); expect(survives(1, 1, 0.5, false)).toBeCloseTo(0.5, 12);
  expect(survives(0.5, 1, 0.5, true)).toBe(1); expect(survives(2, 1, 0.5, true)).toBe(0); expect(survives(0, 1, 0.5, true)).toBe(1);
  expect(survives(1, 1, 0.9, true)).toBeCloseTo(0.9, 12); expect(survives(1.25, 1, 0.5, true)).toBeCloseTo(1 / 6, 12);
});
it('survives is what the resolver does: for 2,000 seeds of one collision on a carrier the share who keep the puck is within 0.03 of min(survives(grip), survives(balance))', () => {});
it('keepThrough: 0.97 with nobody near; lower with a man closing fast than slow; lower on his stick side; lower already under a push; never under 0.03', () => {});
// brain.test.ts
it('a weak carrier with a big man closing at speed moves the puck or skates away from him more than he shields: protect is under 25% of his picks, and over 50% for a strong man with a small one leaning on him (300 seeds each)', () => {});
it('no option kind is certain because of contact: in those states no kind is picked over 97% of the time', () => {});
// valuation-calibration.test.ts
it('contact: the valued chance to keep the puck through contact is within 0.06, or two standard errors, of the share who kept it, in each band (valued under 0.5, 0.5 to 0.8, over 0.8) with 150 or more cases', () => {
  const ks = keeps().filter((k) => !k.released);
  for (const [lo, hi] of [[0, 0.5], [0.5, 0.8], [0.8, 1.01]] as const) {
    const b = ks.filter((k) => k.valued >= lo && k.valued < hi); expect(b.length, `${lo}-${hi}`).toBeGreaterThanOrEqual(150);
    const valued = mean(b.map((k) => k.valued)), kept = b.filter((k) => k.kept).length / b.length, se = Math.sqrt((kept * (1 - kept)) / b.length);
    expect(Math.abs(valued - kept), `${lo}-${hi}: valued ${valued.toFixed(3)}, kept ${kept.toFixed(3)} of ${b.length}`).toBeLessThanOrEqual(Math.max(0.06, 2 * se));
  }
}, LONG);
it('the pressured low-to-high pass: valued completion within 0.06 of realized (it was 0.544 against 0.706)', () => {}, LONG);
// the existing 'goal chance by distance' test must be green in every band, the 0-5 m band included (it was 0.094 valued against 0.061).
```

- [ ] **Step 2: Run** `npm -w packages/engine run test`. Expected: FAIL (`survives` not found).
- [ ] **Step 3: Implement** `survives`, `keepThrough`, the option terms, the two fit helpers; run `npx tsx packages/engine/scripts/fit-valuation.ts` and set the refitted values in `tuning.ts`.
- [ ] **Step 4: Run all checks, then `npm run test:calibration -- valuation-calibration`.** All its tests green. Report takeaways a team on seeds 1-16 (`summarise`) beside 14.1.
- [ ] **Step 5: Re-pin the golden file.** Reason: the carrier values every pressed option with the chance the contact model gives it.
- [ ] **Step 6: Commit** `feat: the carrier's valuation takes its contact odds from the contact model; pressured pass and close-shot values refitted`

---

### Task 11: Shorter seated battles; a missed lunge costs balance

**Files:**
- Modify: `packages/engine/src/contests/board-battle.ts` (stage constants into `TUNING.boardBattle.stages`), `packages/engine/src/contests/net-front.ts`, `packages/engine/src/contests/poke-check.ts`, `packages/engine/src/tuning.ts`, `packages/engine/test/contests/board-battle.test.ts`, `packages/engine/test/contests/net-front.test.ts`, `packages/engine/test/contests/poke-check.test.ts`, `packages/engine/test/play.test.ts`

**Interfaces:**
- Consumes: `state.bodies` (Task 3); `controlOf` (Task 4); the board battle's stages; `ContestStages.pokeCheck` (keeps `'beaten'` in the type).
- Produces:

```ts
// tuning.ts
boardBattle: { /* as today, plus: */ stages: { protect: 0.3, arrive: [0.2, 0.5], pin: [0.6, 1.2], digRound: [0.4, 0.5], digMin: 0.5, resolve: 0.15 } },   // were 0.5, [0.3, 0.8], [0.8, 1.6], [0.5, 0.62], 1, 0.3
netFront: { /* as today, plus: */ roundSeconds: 0.8, effectSeconds: 1.2 },   // the round was 1.2
poke: { /* as today, plus: */ lungeBal: 0.3 },
```
  `poke-check.ts`: a checker who is beaten loses `TUNING.poke.lungeBal` of balance (`state.bodies`), and the contest ends at once with outcome `beaten`; the `beaten` stage, its 0.7 s and its speed cap are not entered. Nothing else about the poke changes.

- [ ] **Step 1: Write the failing tests**

```ts
// contests/board-battle.test.ts
it('a stripped boards battle can be over in 1.2 s (0.3 + 0.2 + 0.5 + 0.15) and none lasts over 5 s', () => { expect(Math.min(...lengths)).toBeLessThanOrEqual(1.25); expect(Math.max(...lengths)).toBeLessThanOrEqual(5); });
it('the same men win it as before: the stronger man wins 55% to 75% of 400 even-start battles', () => {});
// contests/net-front.test.ts
it('a net-front round is 0.8 s', () => { expect(roundTicks).toBe(24); });
// contests/poke-check.test.ts
it('a checker who lunges and misses is off balance, not parked: no beaten stage is entered, he has lost 0.3 of balance, and 0.3 s later he has under 80% of the speed of one who did not lunge', () => {
  expect(stagesSeen).not.toContain('beaten'); expect(1 - body.bal).toBeCloseTo(0.3, 6); expect(ended.detail.result).toBe('beaten');
});
// play.test.ts
it('flow: a boards battle on a carrier lasts under 1.4 s on average (was 1.98), and boards standstill is under 2.5% of live time (was 3.22%)', () => {
  expect(m8().boardBattleOnCarrierSeconds).toBeLessThan(1.4); expect(m8().standstillBoardsShare).toBeLessThan(0.025);
}, 240_000);
// and the all-standstill clause of Task 9's test is 5.0% from here.
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all checks.** The battle guards (winner comes away over 0.60, to the winner himself over 0.85, no winner under 14 a game, battle count under 270) hold with bars unchanged.
- [ ] **Step 5: Re-pin the golden file.** Reason: shorter boards and net-front battles; a missed poke costs balance.
- [ ] **Step 6: Commit** `feat: shorter boards and net-front battles; a missed poke check costs the checker his balance, not 0.7 s`

  Commit message carries `Meaning changes: a poke check never enters the stage 'beaten' (its contestEnd result 'beaten' stays).`

---

### Task 12: The top-down view shows the contact

No engine change; the golden file must not change.

**Files:**
- Modify: `apps/debug/src/draw.ts`, `apps/debug/src/draw.test.ts`, `apps/debug/src/events.ts`, `apps/debug/src/events.test.ts`, `apps/debug/src/main.ts` (a "contact" toggle, on by default)

**Interfaces:**
- Consumes: `GameState.bodies`, `contacts`, `checks`; `ContactRecord`; the `contact` and `hit` events; `bodyRadius`.
- Produces:

```ts
// draw.ts
export type DrawOptions = { dark?: boolean; minRadiusPx?: number; /** Balance rings, knock arrows, contact lines and check lines (default true). */ contact?: boolean };
/** The arc of a skater's balance ring: the share of a full circle drawn, 0 when down, 1 when whole; and its colour key. */
export function balanceRing(bal: number): { share: number; tone: 'ok' | 'off' | 'down' };   // ok at 0.6 or more, off under it, down at 0 or less
/** A contact line's width in rink metres from its impulse: 0.08 at 0, 0.35 at 600 kg m/s and above. */
export function contactWidth(impulse: number): number;
// events.ts
/** A contact in plain words, for example "Carver ran into Ingram: Ingram spun, lost the puck" or "Carver and Ingram came together: Ingram put down, winded". */
export function contactWords(c: ContactRecord, name: (id: string) => string): string;
```
  Drawing, with `contact` on: round each on-ice skater a ring (`balanceRing`), a short arrow from his centre along his `jolt` (1 m per 4 m/s, none under 0.5 m/s), a small dot when `wind < 0.5`; for each entry of `state.contacts` touching this tick a line between the two men (`contactWidth`); for each entry of `state.checks` a dashed line from hitter to target. `contactWords` names, for each man in order of balance lost: "put down" (fell), "spun" (`|turn| >= 2`), "knocked off line" (velocity change 2 m/s or more), "staggered" (balance lost 0.35 or more), "winded" (wind lost 0.2 or more), "lost the puck" (`puckLoose`, the carrier); "ran into" when there is a driver, else "came together". The `contact` event is listed (`listed`) only when a man fell or the puck came loose; the `hit` line appends the words when the event carries its contact.

- [ ] **Step 1: Write the failing tests**

```ts
// draw.test.ts
it('the balance ring: whole and ok at 1, part and off at 0.3, none and down at 0', () => { expect(balanceRing(1)).toEqual({ share: 1, tone: 'ok' }); expect(balanceRing(0.3)).toEqual({ share: 0.3, tone: 'off' }); expect(balanceRing(-0.2)).toEqual({ share: 0, tone: 'down' }); });
it('a contact line is thicker for a harder contact', () => { expect(contactWidth(0)).toBeCloseTo(0.08, 9); expect(contactWidth(300)).toBeCloseTo(0.215, 9); expect(contactWidth(900)).toBeCloseTo(0.35, 9); });
it('draws a ring per on-ice skater, a line per touching contact and a dashed line per check; none with contact off', () => { expect(arcs(on)).toBe(arcs(off) + 10); expect(lines(on)).toBe(lines(off) + 2); });
// events.test.ts
it('reads a contact in plain words', () => {
  expect(contactWords(rec({ driver: 'a', fellB: true, bWind: 0.3 }), name)).toBe('Ray Carver ran into Theo Ingram: Theo Ingram put down, winded');
  expect(contactWords(rec({ driver: null, bTurn: 3, puckLoose: true }), name)).toBe('Ray Carver and Theo Ingram came together: Theo Ingram spun, lost the puck');
});
it('a hit with its contact reads the result and the words; without one it reads as before', () => { expect(describe(hitWithContact, defs, abbr)).toContain('hit Theo Ingram and staggered him: knocked off line'); expect(describe(oldHit, defs, abbr)).toContain('and put him down'); });
it('a contact is listed only when a man fell or the puck came loose', () => { expect(listed(brush)).toBe(false); expect(listed(fall)).toBe(true); });
```

- [ ] **Step 2: Run `npm -w apps/debug run test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all checks; `npm -w apps/debug run build`** builds. Look at seed 5 in `npm run debug`: note in the report three contacts by clock time that read well and any that look wrong (for Task 13).
- [ ] **Step 5: Commit** `feat(debug): balance rings, knock arrows, contact and check lines, and contacts in plain words`

---

### Task 13: Re-tune

**Files:**
- Modify: `packages/engine/src/tuning.ts`, `packages/engine/scripts/nhl-reference.ts`, `packages/engine/scripts/scorecard.ts`, `packages/engine/test/calibration.test.ts`, `packages/engine/test/scorecard.test.ts`, `packages/engine/test/play.test.ts` (guard rails become the bars), `packages/engine/test/perf.test.ts` (baseline)
- Create: `docs/superpowers/reviews/engine-scorecard-contact-and-flow.md` (generated)

**Interfaces:**
- Consumes: everything above; `runGames`, `summarise`, `styleParity`; `NHL_REFERENCE`, `Reference`.
- Produces: new `NHL_REFERENCE` rows, each `nhl: null`, `source: 'ours: <reasoning>'`, with these bands:

| key | band |
|---|---|
| `standstillShare` | 0 to 0.050 |
| `standstillOpenIceShare` | 0 to 0.016 |
| `standstillBoardsShare` | 0 to 0.025 |
| `standstillNetFrontShare` | 0 to 0.014 |
| `standstillSpells1sPerGame` | 0 to 35 |
| `openIceBattlesPerGame` | 0 to 0 (must be 0) |
| `carrierSeatedShare` | 0 to 0.020 |
| `boardBattleOnCarrierSeconds` | 0.6 to 1.4 |
| `shieldAloneStandSecondsPerGame` | 0 to 20 |
| `carrierThroughContactShare` | 0.72 to 1 |
| `carrierStoppedInContactShare` | 0 to 0.10 |
| `strongerWinsShare` | 0.60 to 0.75 |
| `balBinsFilled` | 7 to 10 |
| `balMaxBinShare` | 0 to 0.35 |
| `fallsPerGame` | 6 to 16 |
| `fallClusterShare` | 0 to 0.10 |
| `maxDownSeconds` | 0.4 to 2.5 |
| `cherryHalfShare` | 0 to 0.12 |
| `cherryZoneShare` | 0 to 0.08 |
| `cherrySpells2sPerGame` | 0 to 25 |
| `knockdownShare` (existing row) | 0.10 to 0.35 (was 0.30 to 0.70) |

  The takeaways row loses its `knownOut` mark and keeps its band 4.42 to 8.22. `attemptsPerOzonePossession` keeps its band 0.30 or more; its `knownOut` mark stays only if it is still out, with its owner renamed to the penalties round.

- [ ] **Step 1: Write the failing tests**

```ts
// calibration.test.ts (1,000 even games; 300 for the pooled style check)
it('flow: standstill, battles and the carrier in contact are inside their bands', () => {
  const p = summarise(even()).play;
  expect(p.standstillShare).toBeLessThanOrEqual(0.050); expect(p.standstillOpenIceShare).toBeLessThanOrEqual(0.016); expect(p.standstillBoardsShare).toBeLessThanOrEqual(0.025); expect(p.standstillNetFrontShare).toBeLessThanOrEqual(0.014);
  expect(p.standstillSpells1sPerGame).toBeLessThanOrEqual(35); expect(p.openIceBattlesPerGame).toBe(0); expect(p.carrierSeatedShare).toBeLessThanOrEqual(0.020);
  expect(p.boardBattleOnCarrierSeconds).toBeLessThanOrEqual(1.4); expect(p.shieldAloneStandSecondsPerGame).toBeLessThanOrEqual(20);
  expect(p.carrierThroughContactShare).toBeGreaterThanOrEqual(0.72); expect(p.carrierStoppedInContactShare).toBeLessThanOrEqual(0.10);
}, GAMES_TIMEOUT);
it('contact: continuous outcomes, the stronger man wins 60% to 75% of comparable contacts, 6 to 16 falls a game, no pile-ups, nobody down under 0.4 s or over 2.5 s', () => {
  const p = summarise(even()).play;
  expect(p.balBinsFilled).toBeGreaterThanOrEqual(7); expect(p.balMaxBinShare).toBeLessThanOrEqual(0.35); expect(p.knockBinsFilled).toBeGreaterThanOrEqual(7);
  expect(p.strongerWinsShare).toBeGreaterThanOrEqual(0.60); expect(p.strongerWinsShare).toBeLessThanOrEqual(0.75);
  expect(p.fallsPerGame).toBeGreaterThanOrEqual(6); expect(p.fallsPerGame).toBeLessThanOrEqual(16); expect(p.fallClusterShare).toBeLessThanOrEqual(0.10); expect(p.maxDownSeconds).toBeLessThanOrEqual(2.5);
  const [lo, mid, hi] = p.puckLossByImpulse; expect(lo).toBeGreaterThanOrEqual(0.03); expect(mid).toBeGreaterThan(lo); expect(hi).toBeGreaterThan(mid); expect(hi).toBeLessThanOrEqual(0.90);
}, GAMES_TIMEOUT);
it('cherry picking: a forward beyond the red line at most 12% of the time their carrier is in our half, 8% in our zone, at most 25 spells of 2 s a game', () => {
  const p = summarise(even()).play; expect(p.cherryHalfShare).toBeLessThanOrEqual(0.12); expect(p.cherryZoneShare).toBeLessThanOrEqual(0.08); expect(p.cherrySpells2sPerGame).toBeLessThanOrEqual(25);
}, GAMES_TIMEOUT);
// the existing style-parity test gains kind `contact` through styleDuelsOf (no code change here): no style over 0.75 against another on pairs with 150 or more.
// the existing takeaways test ('within 30% of 6.32') is unchanged and must now be green: 4.42 to 8.22.
// 'it looks like hockey: battles, hits and no teleports': its knockdownShare clause becomes 0.10 to 0.35.
// scorecard.test.ts
it('takeaways are no longer marked known out of band; any row still marked is owned by the penalties round', () => {
  expect(NHL_REFERENCE.find((r) => r.key === 'takeaways')!.knownOut).toBeUndefined();
  expect(NHL_REFERENCE.find((r) => r.key === 'takeaways')!.band.map((x) => +x.toFixed(2))).toEqual([4.42, 8.22]);
  for (const r of NHL_REFERENCE.filter((x) => x.knownOut !== undefined)) expect(r.knownOut).toContain('penalties round');
});
it('the contact and flow rows are on the scorecard with their bands', () => {
  for (const [k, lo, hi] of [['standstillOpenIceShare', 0, 0.016], ['strongerWinsShare', 0.60, 0.75], ['fallsPerGame', 6, 16], ['cherryHalfShare', 0, 0.12], ['knockdownShare', 0.10, 0.35]] as const)
    expect(NHL_REFERENCE.find((r) => r.key === k)!.band).toEqual([lo, hi]);
});
```

- [ ] **Step 2: Measure before tuning.** `npm run scorecard -- --label contact-pre-tune --games 300` (not committed); list every row out of band. Record the perf ratio (`npm -w packages/engine run test -- perf` prints it) and the same reading at the commit before Task 2 on the same machine in the same session: the ratio now must be at most 1.03 times that one. If it is over, profile (`npx tsx packages/engine/scripts/profile.ts`) and fix the cause before tuning; do not remove detail.
- [ ] **Step 3: Tune**, in this order, with `tuning.ts` only where tuning reaches: (1) the contact amounts and the hit threshold to hits 20 to 25 a team, falls 6 to 16, the stronger man's share and the bins; (2) grip drain and the valuation's horizons to takeaways 4.42 to 8.22 and giveaways 3.52 to 6.54 (the dial of Task 6, a strip picked up by the stripper, is already in; if takeaways are under band lengthen `stripSeconds` before touching anything else); (3) possession and shots: patience and the pressure terms to attempts 55 to 62, shots 28 to 31, goals 2.40 to 2.60, save percentage .915 to .920; (4) the standstill and cherry bars. Where tuning cannot reach a bar, a behaviour change is allowed as its own commit with its test first and is listed in the report. Do not move a bar.
- [ ] **Step 4: Run `npm -w packages/engine run test`** (fast suite green, every Task 1 to 11 guard at its stated bar), **then `npm run test:calibration`** (slow suite; about 40 minutes). Every test green, or named in the report with its value, its bar and what it needs. The round-2A reds parked for the penalties round (zone time 4.0, cycle low support, pressure chase behind the net, the tactics balance) may stay red only if they were red before Task 2 and are no worse; the puck-jump guard must be 0 in the 1,000 games or the jump is traced (which code path moved the puck, by tick and seed) and named.
- [ ] **Step 5: Regenerate the scorecard.** `npm run scorecard -- --label contact-and-flow --games 300`; every row in band or named (`knownOut` with its owner). Commit the file.
- [ ] **Step 6: Re-record the perf baseline.** Set `PERF_RATIO_BASELINE` to the median of four runs' ratios, with the date, the commit and the four readings in the comment.
- [ ] **Step 7: Re-pin the golden file.** Reason: re-tune after contact and flow.
- [ ] **Step 8: Commit** `tune: contact and flow re-tune; scorecard regenerated, takeaways in band, perf baseline re-recorded`

---

### Task 14: Close-out: what changed for the viewer, and a build that publishes nothing

No engine behaviour changes; the golden file must not change.

**Files:**
- Create: `docs/superpowers/specs/contact-and-flow-changes-for-viewer.md`
- Modify: `packages/engine/src/index.ts` (the header comment names the new state and events), `packages/engine/test/interface.test.ts`, `docs/superpowers/plans/2026-12-04-contact-and-flow-viewer.md` (only its "Engine facts" section, if any name or bar here ended differently)

**Interfaces:**
- Consumes: every `Meaning changes:` line of Tasks 4 to 11 (`git log --grep 'Meaning changes'`); the final types.
- Produces: the changes document, in the form of `engine-round-2a-changes-for-viewer.md`: (1) new state a viewer reads (`bodies`, `contacts`, `checks`, `poseSince`, each field with its range and what to draw from it); (2) new and changed events (`contact`; `hit` with `contact`, `contestId` -1; turnovers and takeaways with `how: 'contact'`); (3) what no longer happens (hit contests, `ride` and `lean` engagements, open-ice battles, the poke's `beaten` stage, `staggered`); (4) every meaning change, one line each with its commit; (5) the viewer tests expected red, by file, from the last `npm test`.

- [ ] **Step 1: Write the failing tests** (`interface.test.ts`, on the whole game of seed 3)

```ts
it('contacts are plain data a viewer can draw from: every touching contact names two on-ice skaters, a unit line, a point between them and finite amounts', () => {
  /* at every 30th tick */ expect(Math.abs(Math.hypot(c.n.x, c.n.y) - 1)).toBeLessThan(1e-9); expect(JSON.stringify(c)).not.toMatch(/null,null|NaN/); expect(JSON.parse(JSON.stringify(c))).toEqual(c);
});
it('every hit carries the old fields and its contact; no contest of kind hit, no engagement of kind ride or lean, no battle with openIce', () => {
  for (const e of hits) { expect(e.detail.contestId).toBe(-1); expect(e.detail.contact).toBeDefined(); expect(e.detail.result === 'landed').toBe(e.detail.degree !== null); }
  expect(events.some((e) => e.type === 'contestStart' && e.detail.kind === 'hit')).toBe(false);
  expect(events.some((e) => e.type === 'engagement' && (e.detail.kind === 'ride' || e.detail.kind === 'lean'))).toBe(false);
  expect(events.some((e) => e.type === 'battle' && e.detail.openIce === true)).toBe(false);
});
it('bodies stay in range all game: balance -1 to 1, wind 0 to 1, grip 0 to 1, spin within 8 rad/s, and downT is above 0 exactly when legs is down', () => {});
it('state.staggered is always empty', () => {});
```

- [ ] **Step 2: Run.** Expected: these pass or fail on real defects; a failure here is fixed in its own commit with the task that caused it named.
- [ ] **Step 3: Write the changes document** and the `index.ts` header.
- [ ] **Step 4: Final checks.** `npm -w packages/engine run test`, `npm -w apps/debug run test`, `npm run typecheck`, `npm run test:browser` green; `npm test` run and its viewer failures listed by file in the changes document; `npm -w apps/debug run build:single` builds the single-file top-down page into `apps/debug/dist-single`. Nothing is published, pushed to a host or merged: the controller publishes.
- [ ] **Step 5: Commit** `docs: contact and flow: what changed for the viewer; interface checks on bodies, contacts and hits`

---

## Self-review against the design

- **Coverage.** Design 1 (state, onset, one draw, amounts, sustained, body, carrier keeps playing, seated battles): Tasks 3, 4, 5, 6, 7, 8, 9, 11. Design 2 (standstill targets, valuation, takeaways): Tasks 1, 9, 10, 11, 13. Design 3 (cherry picking): Tasks 1, 2, 13. Design 4 (recorded; debug view now; the viewer's drawing): Tasks 3, 4 (`legs`), 5 (line and point), 12, 14; drawing in the parked viewer plan. Design 5 (guards and rows; guards that move): each task's play tests, Task 13's rows. Design 6 (what pays): Task 13 step 2 and the perf constraint. Design 7 (out of scope and seams): `ContactRecord.boards`, landing weights, `driver`, `check` (Task 3); nothing computed for penalties or injuries.
- **Type consistency.** `BodyState`, `Landing`, `ContactAmounts`, `ContactRecord`, `Contact`, `Check` are defined once (Task 3) and used with the same field names in Tasks 4 to 14 and the viewer plan. `stepSkater(s, m, dt, drive?, body?)` (Task 4) is what `game.ts` and the tests call. `resolveOnset` takes skaters and movements (Task 5); Tasks 6 and 8 extend its effects, not its signature. `survives` and `keepThrough` (Task 10) use `TUNING.contact.K` and `gripDrain` from Tasks 5 and 7. `loadOf` (Task 7) is the only new reader name for "being worked on". `state.strip` is added in Task 6 (it also needs `initialState`, `stopPlay`, `stateWith` and `restoreGame`, as Task 3 does for the rest).
- **Proportion.** The model is three tasks (onset, puck, sustained) because each has its own parity and resume risk; hits and the open-ice battle are separate because each deletes a module and moves different guards; cherry picking is one small task early so its effect is measured alone.

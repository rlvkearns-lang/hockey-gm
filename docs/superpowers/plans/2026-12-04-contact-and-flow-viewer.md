# Contact and Flow (viewer) Implementation Plan

> **PARKED.** The owner parked the 3D viewer on 2026-12-04 (`docs/superpowers/working-agreement.md`). Nothing here is built until he picks the viewer up again. It is kept short on purpose: when it is picked up, read `docs/superpowers/specs/contact-and-flow-changes-for-viewer.md` (written by the engine plan's Task 14) first, bring the "Engine facts" section below in line with it, and expand each task's steps to the full format before building.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The 3D viewer draws contact from what the engine records: every body leans, twists, stumbles, falls and gets up by the amounts of its own contact, so no two hits look the same, and the viewer still decides nothing.

**Architecture:** `apps/viewer` only. Playback re-steps the engine, so `state.bodies`, `state.contacts` and `state.checks` are there on every tick. The contact overlays (`overlays/contact.ts`) stop choosing a reaction from a hit contest's stage and degree and read the body state instead; `overlays/engage.ts` keeps box-outs and tie-ups and gains the sustained-contact lean; `overlays/battles.ts` loses its open-ice paths. No engine change.

**Tech Stack:** TypeScript (strict), three.js 0.170, Vite, Vitest (unit and picture configs). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-contact-and-flow-design.md`, section 4 ("Drawn"). Engine plan: `docs/superpowers/plans/2026-12-04-contact-and-flow.md`.

## Global Constraints

- The viewer decides nothing: every pose is a function of recorded state and events. No random numbers, no outcome chosen in the viewer, no timer that is not a blend.
- Nothing under `packages/engine` is edited. If the viewer needs a field the engine does not record, stop and report it; do not work it out per frame.
- Seeking gives the same picture as playing to the same tick (`scene-seek` tests): every new track is rebuilt from state at the tick, never from frame history alone.
- Commands after every task: `npm -w apps/viewer run test`, `npm -w apps/viewer run typecheck`, `npm run test:browser`; `npm -w apps/viewer run test:picture` where the task says. Picture hashes are re-pinned only in the task that names them, with the reason in the commit message.
- Frame cost: the viewer's existing frame-time test stays green.

## Engine facts (check against the changes document before building)

- `state.bodies[i]` for `state.skaters[i]`: `bal` (1 set, 0 falling, down to -1), `spin` (rad/s; applied turning is capped at 8, the stored value can read higher for a tick: clamp it), `wind` (0 to 1), `jolt` (m/s, fading over about 0.3 s), `grip` (0 to 1), `legs` (`'push' | 'glide' | 'brake' | 'stumble' | 'down'`). Steady at `bal` 0.6 or more; up again at 0.35.
- `state.contacts[]`: `a`, `b`, `n` (unit, a to b), `point`, `closing`, `impulse`, `boards`, `driver`, `check`, `margin`, `landA`/`landB` (`front`, `side`, `back`, `stickSide`), `amountsA`/`amountsB` (`dvx`, `dvy`, `turn`, `bal`, `wind`, `grip`), `fellA`/`fellB`, `puckLoose`, `sinceTick`, `lastTick`, `push`.
- `state.checks[]`: `hitterId`, `targetId`, `sinceTick`.
- Events: `contact` (the record); `hit` keeps `result`, `degree`, `contestId` (now -1) and carries `contact`.
- Gone from play: hit contests, `ride` and `lean` engagements, open-ice board battles, the poke check's `beaten` stage, `state.staggered` entries. `downT` is the seconds until he is up at his present rate.
- `GoalieState.poseSince`: the tick his pose last changed.

## Tasks

### Task V1: Compile and run on the new engine; list and re-pin what only pinned old play

**Files:** `apps/viewer/src/overlays/contact.ts`, `contact.test.ts`, `battles.ts`, `battles.test.ts`, `battles.picture.test.ts`, `engage.ts`, `engage.test.ts`, `src/test/contact-frames.ts`

- [ ] Remove the hit overlay's reading of `ContestStateOf<'hit'>` stages and the degree table (`DEGREE_KNOCK`, `degreeKnock`, `degreeHold`); a hit is found from the `hit` event and its `contact`. Until V2 a hit draws the existing knock scaled by `amounts.bal` (clamped 0 to 1).
- [ ] Remove the open-ice paths of `battles.ts` (`c.data.openIce`) and the `ride` and `lean` reading of `engage.ts`.
- [ ] Tests: `'a hit is read from its event and contact, not from a contest'`; `'no overlay reads a hit contest'` (grep-style test on the module's imports); the poke cases unchanged except `'a beaten checker is drawn off balance, not parked'`. Delete the open-ice battle cases. List every other red test by file; do not re-pin pictures here.
- [ ] Commit `refactor(viewer): read hits from the contact record; open-ice battle, ride and lean drawing removed`

### Task V2: The body drawn from the amounts

**Files:** `apps/viewer/src/overlays/contact.ts` (new overlay `bodyStateOverlay`, replacing `knockOverlay`), `contact.test.ts`, `pose-mix.ts` if a new channel is needed

- [ ] Produces: `export function leanOf(body: BodyState, facing: number): { pitch: number; roll: number }` (the jolt in his body frame, 0.06 rad per m/s, plus `(1 - bal) * 0.25` toward the side he is going; at most 0.6 rad), `export function twistOf(spin: number): number` (`spin * 0.08`, at most 0.6 rad, shoulders against hips), `export function armsOutOf(bal: number): number` (0 at 0.5 and above, 1 at 0), `export function bladeUpOf(bal: number): number` (0 at 0.25 and above, 1 at 0), `export function windedOf(wind: number): number` (0 at 0.6 and above, 1 at 0.2: waist bend up to 0.35 rad, stride rate times 0.8).
- [ ] Tests (exact): `leanOf({ jolt: (3, 0), bal: 1 }, 0).pitch` is `0.18`; `twistOf(4)` is `0.32`, `twistOf(30)` is `0.6`; `armsOutOf(0.25)` is `0.5`; `bladeUpOf(0.3)` is `0`; `windedOf(0.4)` is `0.5`; `'two hits with different amounts give different poses at the same tick offset'` (max joint difference over 0.05 rad); `'the pose at a tick is the same played or sought'`.
- [ ] Commit `feat(viewer): bodies lean, twist, throw their arms out and bend from balance, spin, the last knock and wind`

### Task V3: Stumbling, the fall and getting up from balance

**Files:** `apps/viewer/src/overlays/contact.ts` (`fallOverlay`, `FallTrack`), `gait.ts` (a `stumble` share), `contact.test.ts`, `gait.test.ts`, `scene-seek.test.ts`

- [ ] While `legs` is `'stumble'`: short uneven catch steps toward the side he is falling to, step rate `2 + 4 * (0.6 - bal) / 0.6` a second. The fall starts when `legs` becomes `'down'`: along the contact's `n`, onto his back (landing `front` largest), side or front (`back` largest). Getting up follows `bal`: flat under 0, one knee from `0.5 * upAt`, standing at `upAt` (0.35), wobble until 0.6. `fallPhase` reads `bal`, not a tick count; `GET_UP_TAIL_SECONDS` goes.
- [ ] Tests: `'he falls the way he was hit: from the front onto his back, from behind onto his front'`; `'getting up follows balance: at bal 0.175 he is on one knee, at 0.35 standing'`; `'a second knock while down puts him flat again'`; `'no fall pose lasts a fixed time: two falls of different depth differ by over 10 ticks'`; the fall seek test re-pinned.
- [ ] Commit `feat(viewer): stumbles, falls and getting up are drawn from balance and where the contact landed`

### Task V4: Sustained contact and the engagements that remain

**Files:** `apps/viewer/src/overlays/engage.ts`, `engage.test.ts`, `contact.ts` (`contactBodyPass`)

- [ ] For each entry of `state.contacts` touching this tick and older than 3 ticks: both men lean into each other by `|push| / 600` (at most 0.3 rad), the man out-pushed leans back by half of it and gives ground as the engine moves him; inside arms on each other. `contactBodyPass` keeps drawn bodies apart using the contact's `n` and `point` instead of a line worked out per frame. Box-outs and tie-ups as today. A check being finished (`state.checks`): the hitter's shoulder drops toward the target over the last 0.3 s before contact.
- [ ] Tests: `'two men in a sustained contact lean by the push, the stronger further forward'`; `'the body pass uses the recorded line: no per-frame line is computed'`; `'a hitter finishing a check drops his shoulder before contact, and not when the check is given up'`.
- [ ] Commit `feat(viewer): sustained contact drawn from the push; body spacing from the recorded line`

### Task V5: Recording: gait stepped once per engine tick; goalie pose start

**Files:** `apps/viewer/src/record-game.ts`, `playback.ts`, `gait.ts`, `overlays/goalie.ts`, their tests

- [ ] Step each skater's gait state once per engine tick while recording, using `legs` to pick between stride, glide and stop (the engine's branch, not a guess from acceleration), and keep it in the keyframes so that a seek restores it exactly. The goalie overlay takes its pose start from `poseSince`.
- [ ] Tests: `'gait state at tick N is the same played from 0 and restored from the nearest keyframe'` (exact equality); `'a braking skater is drawn stopping on the tick the engine brakes'`; `'a goalie pose starts on poseSince'`.
- [ ] Commit `feat(viewer): gait stepped per engine tick from the engine's leg state; goalie pose start from the engine`

### Task V6: Pictures, bounds, the blind test and a build

**Files:** `truth-5.picture.test.ts`, `truth-42.picture.test.ts`, `overlays/period.picture.test.ts`, `overlays/contact.picture.test.ts`, `overlays/battles.picture.test.ts`

- [ ] Re-pin the picture hashes for seeds 5 and 42 and the contact and battle pictures (reason: contact drawn from amounts). The whole-period bounds hold: no joint outside its limits, no body through the boards or the ice, no two drawn bodies overlapping by more than 0.1 m, on every tick of a period of seeds 5 and 42.
- [ ] Blind tests: from 12 board battles shown without the result, the winner is named right in 10; from 12 hits, which man came off worse is named right in 10.
- [ ] `npm -w apps/viewer run build` and `build:single` build. Nothing is published: the controller publishes.
- [ ] Commit `test(viewer): pictures re-pinned on the contact model; whole-period bounds and blind tests`

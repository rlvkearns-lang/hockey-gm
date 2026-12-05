# Attributes: wrist and slap shooting, hand-eye, durability, Tip badge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the two shooting ratings with wrist and slap accuracy and power, add hand-eye, rename injury proneness to durability, and add a Tip badge, with execution and valuation reading the same ratings.

**Architecture:** `SKATER_ATTRS` in `packages/engine/src/attributes.ts` is the single list; types derive from it. Two small readers, `accuracyFor(attrs, type)` and `powerFor(attrs, type)`, map a `ShotType` to its rating and are the only way shooting ratings are read. Hand-eye effects are factors neutral at 70.

**Tech Stack:** TypeScript, vitest; engine in `packages/engine` (deterministic; maths through `dmath.ts`).

**Spec:** `docs/superpowers/specs/2026-12-05-attributes-shots-handeye-design.md`

## Global Constraints

- The engine stays deterministic and resumable; no `Math.random`, no `Date`, state stays plain JSON.
- Valuation matches execution: an option is valued by the same function, with the same rating, that executes it.
- No existing test bar, measure or tuning value is changed, except where this plan names it. A test that names a removed attribute is edited to name its replacement and nothing else.
- No re-tune. Red tests are compared with `packages/engine/test/KNOWN-RED.md`; a test red that is not in that file is reported with its reading and bar, not tuned toward and not relaxed.
- Golden games are re-pinned (`npm -w packages/engine run golden:update`, then `npm run test:browser`) in their own commit whenever play or the attribute hash changes, with the reason in the commit message.
- Never `git stash`, amend, rebase or squash. Do not run `npm run test:calibration` unless the task says so.
- Commands after each task: `npm -w packages/engine run test`; `npx vitest run test/perf.test.ts` (inside `packages/engine`, on its own); `npm -w apps/debug run test`; `npm run typecheck`; `npm run test:browser`.

## Review Focus

- A setup that still carries `shootingAccuracy` (an old save or hand-written roster) must fail validation with a clear `bad-attribute` error naming the missing rating, not play with `undefined`.
- A player with wrist and slap ratings far apart (wrist 95, slap 40) must shoot visibly differently by kind: test both directions.
- Hand-eye at 1 and at 100 must keep every chance inside its clamp (no chance below 0.03 or above 0.97, no negative spread).
- A player holding both Net-Front Finisher and Tip stays inside the tip clamp.
- Valuation of a pass to a one-timer shooter must use his slap ratings; to a non-one-timer receiver, his wrist ratings.

---

### Task 1: The attribute list, the shooting split by kind, durability

**Files:**
- Modify: `packages/engine/src/attributes.ts`, `actions.ts`, `options.ts`, `tips.ts`, `tactics.ts`, `tuning.ts` (only `tactics.natural.pointShots`' key name), `badges.ts`, `player-types.ts`, `roster-gen.ts` (only if it names an attribute), `index.ts` (exports)
- Test: `packages/engine/test/attributes-split.test.ts` (new); edits to `helpers.ts`, `badges.test.ts`, `real-scale.test.ts`, `goalie.test.ts`, `tips.test.ts`, `styles.test.ts`, `roster-gen.test.ts`, `valuation-fit.ts`, `validate.test.ts`

**Interfaces:**
- Produces, in `attributes.ts`:
  - `SKATER_ATTRS` = `wristAccuracy, wristPower, slapAccuracy, slapPower, passing, vision, iq, poise, speed, acceleration, agility, balance, strength, fortitude, compete, stamina, puckHandling, handEye, stickChecking, bodyChecking, aggression, shotBlocking, faceoffs, discipline, defensivePositioning, fighting, durability` (27).
  - `accuracyFor(attrs: SkaterAttrs, type: ShotType): number` and `powerFor(attrs: SkaterAttrs, type: ShotType): number`: slap and oneTimer read the slap ratings; wrist, backhand and wraparound read the wrist ratings.
- `handEye` exists after this task but nothing reads it except the generator and validation (Task 2 adds the reads). In this task `tips.ts`' composite replaces its `shootingAccuracy` term with `wristAccuracy` so tips are unchanged for a player whose ratings are equal.

- [ ] **Step 1: Write the failing tests** (`attributes-split.test.ts`)

```ts
it('the list has 27 ratings, the four shooting ratings first, hand-eye after puck handling, durability last', () => {
  expect(SKATER_ATTRS.length).toBe(27);
  expect(SKATER_ATTRS.slice(0, 4)).toEqual(['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower']);
  expect(SKATER_ATTRS[SKATER_ATTRS.indexOf('puckHandling') + 1]).toBe('handEye');
  expect(SKATER_ATTRS[26]).toBe('durability');
  for (const gone of ['shootingAccuracy', 'shootingPower', 'injuryProneness']) expect(SKATER_ATTRS as readonly string[]).not.toContain(gone);
});
it('each shot kind reads its own rating', () => {
  const a = def({ wristAccuracy: 90, wristPower: 80, slapAccuracy: 50, slapPower: 95 }).attrs;
  expect([accuracyFor(a, 'wrist'), accuracyFor(a, 'backhand'), accuracyFor(a, 'slap'), accuracyFor(a, 'oneTimer')]).toEqual([90, 90, 50, 50]);
  expect([powerFor(a, 'wrist'), powerFor(a, 'backhand'), powerFor(a, 'slap'), powerFor(a, 'oneTimer')]).toEqual([80, 80, 95, 95]);
});
it('a slap shot is as fast as slap power makes it and a wrist shot as wrist power makes it', () => {
  const hi = def({ slapPower: 95, wristPower: 40 }), lo = def({ slapPower: 40, wristPower: 95 });
  expect(shotSpeedOf(hi, 'slap')).toBeGreaterThan(shotSpeedOf(lo, 'slap'));
  expect(shotSpeedOf(hi, 'oneTimer')).toBeGreaterThan(shotSpeedOf(lo, 'oneTimer'));
  expect(shotSpeedOf(hi, 'wrist')).toBeLessThan(shotSpeedOf(lo, 'wrist'));
  expect(shotSpeedOf(hi, 'backhand')).toBeLessThan(shotSpeedOf(lo, 'backhand'));
});
it('spread follows the accuracy of the kind taken', () => {
  const w = def({ wristAccuracy: 95, slapAccuracy: 40 });
  // same distance, pressure 0, not rushed: his wrist spread is tighter than an all-70 player's, his slap spread wider
  expect(shotSpread(w, D, 0, 'wrist')).toBeLessThan(shotSpread(def(), D, 0, 'wrist'));
  expect(shotSpread(w, D, 0, 'slap')).toBeGreaterThan(shotSpread(def(), D, 0, 'slap'));
});
it('with all four shooting ratings equal, every kind reads that number (the old single-rating behaviour)', () => {});
it('valuation uses the kind that would be taken: from the point unpressured (a slap shot) the slap-rated shooter values the shot higher than the wrist-rated one; from the slot the order reverses', () => {});
it('a pass that would be a one-timer is valued by the receiver\'s slap ratings, any other pass by his wrist ratings', () => {});
it('an old setup that still carries shootingAccuracy and lacks wristAccuracy fails validation with bad-attribute naming wristAccuracy', () => {});
it('Heavy Slapshot is earned at slap power 88, One-Timer at slap accuracy 85 with the shoot habit, Quick Release at wrist accuracy 88 with poise 75; none from the wrist or slap rating of the other kind', () => {});
it('a hard clear\'s speed rises with slap power and not with wrist power', () => {});
```
(Use the real signatures of `shotSpread`, `shotSpeedOf`, `hardClearPlan` and the options test helpers as they are in `actions.ts` and `options.test.ts`; `D` is any distance the existing spread tests use.)

- [ ] **Step 2: Run** `npx vitest run test/attributes-split.test.ts` — expected: fails to compile or fails on the missing names.
- [ ] **Step 3: Implement.** Change the list; add `accuracyFor` / `powerFor`; replace every read of the old ratings:
  - execution in `actions.ts` (`spreadOf`, `shotSpeedOf`, the aim reach and wild-miss reads in `executeShot`) reads by the `type` in scope; `hardClearPlan` reads `slapPower`;
  - valuation in `options.ts`: the `SHOOTING` composite becomes a function of the kind (weights 0.6 accuracy, 0.4 power, unchanged); the shooter's own shot uses the kind `shotTypeFor` returns for him now; the wrap shot keeps what it reads today mapped to wrist; the receiver's shot on a pass across uses slap ratings when `isOneTimerPass` holds for that pass, else wrist; the breakaway's end shot and `endKeep` use wrist; `shotAfter` takes the kind and uses that kind's speed formula and accuracy;
  - `tactics.ts` and `tuning.ts`: `pointShots` reads the defencemen's mean `slapPower` (rename the key, keep 74);
  - `badges.ts` rules as the tests state; `player-types.ts` biases as the spec's section 6 (hand-eye biases included);
  - `test/valuation-fit.ts`' copy of the composite follows the source.
- [ ] **Step 4: Update the tests that named the old ratings** to the replacement the code now reads at that point (wrist for wrist-shot tests, slap for slap and one-timer tests); `helpers.ts`' `sniper` gets wrist accuracy 90, wrist power 85, slap accuracy 85, slap power 85 and `playmaker` 62 / 60 / 62 / 60. No bar changes.
- [ ] **Step 5: Run the commands** in Global Constraints. Re-pin the golden games in their own commit (the attribute hash changed). Compare the red set with `KNOWN-RED.md` and report every difference with reading and bar.
- [ ] **Step 6: Commit** `feat: shooting split into wrist and slap accuracy and power, read by shot kind; hand-eye and durability join the list`

### Task 2: Hand-eye is read

**Files:**
- Modify: `packages/engine/src/tips.ts`, `passing.ts`, `actions.ts` (`spreadOf` for the one-timer; `tryKnockDown`), `tuning.ts` (new block `handEye`)
- Test: `packages/engine/test/hand-eye.test.ts` (new); `tips.test.ts` only where it named the old composite

**Interfaces:**
- Consumes: `handEye` in `SkaterAttrs` (Task 1).
- Produces: `TUNING.handEye = { tip: { handEye: 0.7, iq: 0.3 }, hardPass: 0.01, oneTimer: 0.004, air: 0.005, neutral: 70 }`; `handEyeFactor(rating: number, perPoint: number): number` in `attributes.ts` returning `1 + perPoint * (neutral - rating)` (above 1 for a poor rating; used as a multiplier on a penalty or a spread), and its mirror for a chance, `1 + perPoint * (rating - neutral)`.

- [ ] **Step 1: Write the failing tests**

```ts
it('at hand-eye 70 every reading equals today\'s: tip chance, receive chance at 12, 20 and 30 m/s, one-timer spread, knock-down chance', () => {});   // compare with values computed before the change and pinned in the test as numbers
it('tips: hand-eye 95 tips more often than hand-eye 45 with everything else equal; puck handling no longer moves the tip chance', () => {});
it('taking a pass: at 30 m/s hand-eye 100 loses 30% less to the pace than hand-eye 70, and hand-eye 40 loses 30% more', () => {
  const lossAt = (h: number) => receiveChance(def({ handEye: h, puckHandling: 70 }), 12, false, 0, NO_TIE) - receiveChance(def({ handEye: h, puckHandling: 70 }), 30, false, 0, NO_TIE) /* minus the per-point term's own shift */;
});
it('taking a pass: the per-point term reads the mean of puck handling and hand-eye (70/100 equals 100/70 equals 85/85 at 12 m/s)', () => {});
it('a one-timer from hand-eye 95 has a tighter spread than from hand-eye 45; a wrist shot\'s spread does not move with hand-eye', () => {});
it('knocking a clear out of the air is likelier at hand-eye 95 than at 45', () => {});
it('hand-eye 1 and 100 keep every chance within 0.03 to 0.97 and every spread above 0, with and without the Net-Front Finisher badge', () => {});
it('valuation follows: a pass at 30 m/s to a hand-eye 95 receiver is valued above the same pass to a hand-eye 45 receiver', () => {});
```

- [ ] **Step 2: Run** — expected: fail.
- [ ] **Step 3: Implement** the four reads exactly as the spec's section 3 and the tuning values above. `receiveChance`: `RECEIVE_PER_POINT * ((puckHandling + handEye) / 2 - 70)` and the pace penalty times `1 + hardPass * (70 - handEye)`.
- [ ] **Step 4: Run the commands**; re-pin golden in its own commit; compare the red set with `KNOWN-RED.md`.
- [ ] **Step 5: Commit** `feat: hand-eye is read by tips, taking a pass, one-timer contact and pucks in the air`

### Task 3: The Tip badge, the close-out and the sanity scorecard

**Files:**
- Modify: `packages/engine/src/types.ts` (`Badge`), `badges.ts`, `tuning.ts` (`badges.tipBadge: 0.08`), `tips.ts`, `options.ts` (the valuation mirror beside the Finisher's tip bonus), `index.ts` header if it lists badges
- Modify: `packages/engine/test/KNOWN-RED.md`, `docs/superpowers/specs/2026-11-22-game-engine-design.md` (the attribute list paragraph gets a dated note pointing at this design)
- Test: `packages/engine/test/badges.test.ts` (additions), `tips.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('Tip is earned at hand-eye 88 with the net-front habit at 0.5, not at 87 and not at habit 0.49', () => {});
it('Tip adds 0.08 to the tip chance; with Net-Front Finisher as well the chance is higher still and at most 0.97', () => {});
it('the catalogue has 20 badges and a player still carries at most four', () => {});
it('a setup naming the badge Tip validates; an unknown badge still fails with bad-badge', () => {});
it('valuation: where a net-front man\'s tip is valued, the Tip badge raises it by the same rule as the Finisher\'s tip bonus', () => {});
```

- [ ] **Step 2: Run** — fail. **Step 3: Implement.** **Step 4: Run the commands**; re-pin golden in its own commit.
- [ ] **Step 5: Sanity scorecard.** `npm run scorecard -- --label attributes --games 300`. Report goals, shots, attempts, save percentage, pass completion, tips or tip goals per game and rows in band, beside the saved `engine-scorecard-contact-and-flow.md` values. Commit the new scorecard file. No tuning.
- [ ] **Step 6: Slow suite once** (`npm run test:calibration`, about 40 minutes; run it in the background with a long limit) and update `KNOWN-RED.md` to the red set as it now is (fast and slow), marking each line "carried" or "new after the attribute changes" with reading and bar. No bar changes.
- [ ] **Step 7: Commit** `feat: the Tip badge; attribute changes closed out: scorecard on 300 games, known-red list brought up to date`

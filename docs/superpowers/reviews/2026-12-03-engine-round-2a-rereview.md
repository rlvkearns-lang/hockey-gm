# Scoped re-review: the final review's fix wave (2ad95c2..ad4ca99)

Branch `engine-round-2`, HEAD ad4ca99. Read-only, one pass. Inputs: `final-review.md`, `final-fix-report.md`, the diff
package, `reviewer-rules.md`, the plan's Global Constraints and Review Focus, the two docs, the ledger (`progress.md`).
No suite was re-run. Seven small probes were run in the scratchpad, against the HEAD engine, a scratch copy of it with
one change each, and a `git archive` of 2ad95c2. Each probe took about 10 to 40 s on seeds 1 to 4, 1 to 8 or 1 to 16 of
the test rosters. Their numbers are quoted where they decide a judgment.

## Verdict

**Ready to merge, with a short list of further fixes first.** Nothing here is Critical. Determinism, state, parity and
the public surface hold. The open-ice battle is a principled fix, and the stand-off nobody could break is gone.

Two things stand in the way of merging:

1. The fast suite is red. The plan requires it green after every task. Of the 4 red guards, 3 are measure or ratchet
   problems with a measured reason; the fourth is a thin guard.
2. Takeaways are at 14.6 a team, 2.2 times the NHL figure, and two zone-possession rows have fallen just out of band.
   These are a real change in how the game plays. Their root (carriers choose to shield too often) is not something a
   small change fixes: I measured three small variants and none moved it. It can be merged only as a ruled, recorded
   out-of-band row owned by Part B.

The short list is in section D.

## A. The fix wave's targets

### Item 1: a shielding carrier away from the boards: **partly fixed, principled**

What it does. `board-battle.ts:225-266`: the board battle (same `ContestKind`, `data.openIce`) can now start in open ice.
The conditions are:

- the carrier's plan is protect;
- he is standing with the puck (under 1.2 m/s);
- an opponent is in body contact with him (their radii plus 0.3 m) or engaged with him.

`job-targets.ts:856, 1023`: the presser plays 0.7 m off a shielding carrier. `options.ts:735`: protect's keep is capped at
`openIceKeep` (`board-battle.ts:276`).

The constraints:

- **Parity.** Every draw is `winProb` (protect roll `:458`, dig rounds), clamped to [0.1, 0.9]. The test file checks
  both ends: a 40-rated carrier against a 95 keeps it more than 0.05 of the time, and an 80 against a 65 keeps it less
  than 0.97.
- **Determinism.** The open-ice squirt draws its angle from the Rng and uses `dcos`/`dsin` (`:621`); `Math.PI` is a
  constant. The memo is per round of triggers, and triggers are drawn in the setup's order.
- **Resumability.** The only new state is `data.openIce`, inside the contest in `GameState`. `carrierPlan.until =
  undefined` (`:463`) is a field that is already optional. It disappears in JSON, and `decisionPoint` treats absent and
  undefined alike (`brain.ts:122`).
- **No timer or forced outcome.** The battle has no `trapped` whistle in open ice. After `digMaxRounds` the last rated
  round decides (`:545`). That is a cap on rounds settled by a draw, not a timer and not a fixed result.

The trigger is certain once the conditions hold; that is a contest starting, not an outcome. The robustness 15 s
stand-off is green.

Partly fixed, because the harm has moved rather than gone. The carrier is still on a protect plan for 832 s a game
(it was 1,096), and 140 s of that is still standing pressed. Each open-ice battle now ends with a strip about a quarter
of the time, which puts takeaways at 28.9 a game for both teams on seeds 1 to 8, and 14.6 a team on the scorecard.

**The report's claim** was: "the stand-off can only end in a dispossession because the patience valuation keeps the
carrier choosing to protect". It does not hold as written, but its conclusion does.

- **"Can only end in a dispossession" is false.** I followed every protect spell in open ice that came into contact
  (seeds 1 to 4, about 340 a game). He moved the puck or skated off in about half of them:

  | how the spell ended | per game |
  |---|---:|
  | pass | 114 |
  | dump | 16.5 |
  | shot | 4.5 |
  | switched to carry | 31.5 |
  | puck knocked loose (mostly in the battle's protect roll) | 151.5 |
  | poke | 16.5 |
  | hit | 3 |

- **"Because of the patience valuation" is only part of the cause.** I took about 250 protect decisions a game made in
  contact in open ice. Of these, 60% were in the attacking zone, where the patience floor holds `here` up. 40% were in
  the neutral or own zone, where the floor is 0 (`options.ts:388`).
- **A new valuation seam.** `openIceKeep` returns null while the carrier or the checker is on the battle's 1 s cooldown
  (`board-battle.ts:277, 283`). That is the moment right after every battle, when the carrier is made to look again
  (`:463`). So 56% of protect decisions made in contact are valued with the old keep of 0.87 to 0.97, not the battle's
  keep (about 0.74 for an even pair). This is valuation not matching execution (Minor 1).
- **The conclusion holds: a small change on the protect side does not fix it.** I tried three variants on a scratch
  copy (seeds 1 to 8, both teams):

  | variant | takeaways | protect time | standing pressed |
  |---|---:|---:|---:|
  | HEAD | 28.9 | 832.7 | 140.3 |
  | (a) cooldown checks removed from `openIceKeep` | 30.1 | 830.1 | 137.6 |
  | (b) keep squared: two battles in his hold, not one | 29.6 | 816.7 | 138.8 |
  | (c) keep read when the checker is within contact + 2 m (anticipating the presser) | 27.5 | 786.5 | 137.1 |

  All three are within noise of HEAD. Protect sits within about 0.65 pick temperatures of its alternatives. Its best pass
  is 0.013 below it, with a median of only one pass listed under full pressure. Under contact every option loses value
  alike, so cutting protect's keep alone does not move the pick.

**Is there a small principled change that lets a carrier in contact move the puck?** I found none that measurably moves
takeaways. The fixer's list of what he tried agrees: a spin-off, edges of +12 to +36, clean shares, cooldowns, a strip
going loose. The lever left is how a pressed puck is valued in general:

- the patience floor holding `here` up for a puck under contact in the attacking zone;
- passes from under pressure (few listed, low completion);
- a chip past the checker into space, which only exists as `dump` in the neutral zone.

That is the Part B patience and pressured-options work, not a fix-wave change. Letting the carrier decide inside the 0.5 s
protect stage (`brain.ts:214`) is small but unlikely to matter at that length.

### Item 2: the changes for the viewer and the type comments: **fixed, principled**

All seven gaps from the final review are closed, and ten further emitter checks were added. I spot-checked these and
they are right:

- `ContestOutcome` has no new value (it is identical to main's);
- `types.ts:450-457, 560-566` comments say "either team";
- `shot.releaseTick` is typed `number`, and all three emitters pass a number.

One nit: the doc says the engagement path is "an `engagement` of kind `ride`", but `onHim` accepts any engagement with
the carrier (`board-battle.ts:243`). Narrowing `releaseTick` is not additive to the letter, though it is harmless to
readers (Minor 6).

### Item 4: the pressured carrier never passes to the point: **fixed (rule removed), principled; check the price**

`options.ts:527`: the hard rule is gone, and the pass is priced by lane, pressure, receiver and vision. The test checks
a share (5 to 30% to an open point man, less when he is covered), not "never".

The cost shows in execution. I split point passes by the passer's pressure (seeds 1 to 16):

| | 2ad95c2 | HEAD |
|---|---:|---:|
| point passes, all | 967 | 1,129 |
| completed, all | 0.758 | 0.703 |
| point passes under pressure 0.7 or more | 693 | 834 |
| completed, under pressure 0.7 or more | 0.792 | 0.728 |

If the old passes completed as before, the new low-to-high passes complete about 0.41 of the time. Nobody has checked
that the valuation expects that (Minor 4).

### The puck jump: **partly fixed**

- **The block: principled.** `shots.ts:173` stops the puck at the blocker on the block tick, and a test covers it.
- **The poke-take lag: not fixed.** It was traced and correctly backed out (5c31928), because snapping the puck to the
  blade made a jump of its own.
- The 300-game scorecard reads 0 jumps, with a largest hand-over of 1.17 m. The 1,000-game check was not among the slow
  failures.
- The thin fast guard now reads 1.142 m: an interception on the release tick by a checker 1.14 m from the puck. That
  path was not traced. It may be the 0.7 m presser, who is not in `pendingPass.clear` (Minor 9).

### The tactics table: **done, information only**

It is not a fudge, and it states its standard errors. One presentation fault: "vs default" compares win shares while
ties move from 0.153 to 0.243. On points share (W + T/2) the gaps are:

| tactic | vs default as printed | on points share |
|---|---:|---:|
| rush | +0.190 | +0.145 |
| zoneEntry carry | +0.077 | +0.045 |
| pointShots | +0.120 | +0.112 |

(Minor 5.)

## B. New defects from the fix wave

**Critical:** none.

**Important:**

1. **Item 1's harm moved into the box score** (it is carried from item 1, not a new mistake). Takeaways are 14.60 a
   team against a band of 4.42 to 8.22 (NHL 6.5). Attempts per zone possession are 0.294 and zone time per possession
   4.00. Cause: protect is still picked about 570 times a game, and the new battle strips about a quarter of each. Fix
   it at the root (Part B valuation), not with the takeaway credit (an open-ice strip is a takeaway by the NHL's
   definition) and not with a bar.
2. **The merge gate is not met: 4 fast guards red.** Three of them are measure or ratchet problems with a measured
   reason (section C). They need the controller's ruling or a measure correction before merge.

**Minor:**

1. `openIceKeep` is blind during the 1 s battle cooldown (`board-battle.ts:277, 283`). That covers 56% of protect
   decisions made in contact. Removing the checks costs nothing (variant (a): no measurable effect) and makes the
   valuation match execution.
2. `openIceKeep` (`:296-298`) leaves out edges the battle uses (`:456-458`): chemistry, badges and Shutdown, the first
   man in, support. It is documented. It is acceptable while the valuation is not the lever, but it is a seam.
3. Doc §7 says "an engagement of kind ride"; `onHim` takes any engagement (`:243`).
4. The low-to-high pass completes about 0.41 by implication. Check its predicted completion (receive and cover chances,
   `options.ts`) against what it actually does.
5. The tactics table compares win shares while ties shift. Use points share or W minus L (`scripts/scorecard.ts`
   tactics section).
6. `shot.releaseTick: number | null` became `number` (`types.ts:565`). This narrows a public type. It is safe for
   readers, but not additive to the letter. It is documented.
7. Already there before the wave: `calibration.test.ts:114` still asserts "under 15 in 300", but the Task 14b ruling
   (`progress.md:179`) is "no game over 17 goals in the 1,000-game set". It was never applied.
8. Already there before the wave: the net-front hold measure (`measures.ts:731-737`) counts a spell that ends because the
   man receives a pass as a short hold. That is a failure counted for the job working.
9. The poke-take hand-over lag is still untraced, and the 1.142 m interception on the release tick is untraced.

## C. The red guards and out-of-band rows, one by one

Key: (i) a real regression to fix; (ii) the bar is now wrong for a measured reason; (iii) noise or a thin margin.

### Fast suite

**A3 point passes completed: 0.703 against 0.72. Mostly (ii), with a caveat.**

- The pass population changed: about 10 a game more come from pressured low carriers.
- The guard was written for "the short, open pass back to the point". Split the measure by the passer's pressure or
  situation, and keep 0.72 for the passes it was meant for.
- The caveat: my split shows completion fell inside the high-pressure group too (0.792 to 0.728). So run the split
  before ruling, and do Minor 4.

**A2 net-front man holds his job: 0.455 to 0.479 against 0.50. (ii), a measure defect, plus a small real drop.**

- On seeds 1 to 8, 863 of 2,168 spells end with him receiving the puck.
- With those excluded the share reads 0.546 at HEAD against 0.588 at 2ad95c2. That passes the 0.50 bar, but the real
  hold fell about 4 points (more short spells from more changes of possession).
- Fix the measure (Minor 8) and keep the bar at 0.50.

**A5 engagements a game: 1,750 against under 1,650. (ii).**

- The 1,650 ceiling was a ratchet about 6% over the measured 1,549 (Task 12 close-out), not a design value.
- Measured +151 a game:

  | engagement end | change a game |
  |---|---:|
  | ride taken over by a battle (contest) | +80 |
  | lean fought through | +65 |
  | box-out fought through | +30 |
  | ride released | −51 |

  This is the presser now playing on the body, and battles taking over rides.
- The evidence supports a ceiling near 1,900, stated with that reason, or counting a battle takeover as one engagement.
  The meaningful guard is the engaged share of live time.

**No teleport, thin guard: 1.142 against 1.12. (iii).**

- It is inside the plan's 1.2 m Review Focus bar. The 1.12 was a margin ratchet (Task 14b).
- It has done its job by flagging a 1.14 m snap on an interception on the release tick.
- Keep the 1.2 bar. Re-read the thin one only after tracing that path (Minor 9). Not merge-blocking.

### Slow suite

1. **Takeaways: 14.36 against at most 8.22. (i).** Real, and the headline. The bar is sound: within 30% of baseline,
   and the NHL figure is 6.5. Our credit is stricter than an NHL scorer's (the loser held it 2.5 s, the taker kept it
   2 s). Not a merge blocker only if it is ruled and recorded as a known out-of-band row with Part B as its owner.
2. **Point passes completed: 0.7165. (ii)**, as A3.
3. **Attempts per zone possession: 0.2954 against 0.30. (i), downstream of 1.** Battles in the attacking zone break
   possessions into more, shorter ones. Zone time per possession reads 4.00, at the edge. Do not move the bar; this
   follows the root fix.
4. **Freak score: a 15-goal game. (ii), a stale bar.** The controller already ruled "no game over 17 in 1,000" at Task
   14b (`progress.md:179`), and the test was never updated (`calibration.test.ts:114`). 15 passes the ruled bar. A
   maximum taken over a sample is a flaky guard design anyway.
5. **A cycle team in low support: 0.616 against 0.627. (iii).** The margin was 0.012 to 0.023 at Task 14b on the same
   pooled set, and it has flipped by 0.011. The cycle tactic's identity is weak; move this to the Part B tactics task.
6. **Pressure gives up more from the slot: 0.717 against 0.748. (ii).** The premise has been broken since 867e714
   (the collapse post man stops at the post; final review C(a)), and it was red at 14b. Reword it or move it to Part B
   tactics.
7. **A pressure team chases a carrier behind the net: 0.638 against 0.655 needed. (iii), leaning (i).**
   - The guard's first `expect` that fails tells us collapse is at about 0.32, above its own 0.3 cap. Collapse read
     0.313 at Task 13 as well.
   - This wave's own code does not plainly cause it: the shielding gap was already blind to tactics before (`deep` at
     PRESS_GAP).
   - Trace it in Part B tactics. Not merge-blocking.

**14b-era reds the report calls pre-existing.** Checked against `progress.md:177`:

- slot-to-point: confirmed red at 14b;
- freak score: confirmed red at 14b, and since ruled;
- robustness: red at 14b, now green.

The cycle-low-support and chase checks were green at 14b; they are new reds, both on thin margins.

### Scorecard rows out of band

| row | ours | judgment |
|---|---:|---|
| takeaways | 14.60 | (i) |
| point passes completed | 0.719 | (ii) |
| zone time per possession | 4.00 (edge) | (i), downstream, thin |
| attempts per zone possession | 0.294 | (i), downstream |

## D. Second fix pass, smallest principled change first

1. Apply the Task 14b freak-score ruling in `calibration.test.ts:114`: no game over 17 in the 1,000-game set. One line.
2. Remove the two `onCooldown` checks from `openIceKeep`, and correct "kind ride" in doc §7. Two lines and a word.
3. Net-front hold measure: leave out spells that end with him receiving or carrying the puck. Bar stays at 0.50; it
   reads 0.546.
4. Split point-pass completion by the passer's pressure or `low` mode, and guard 0.72 on the passes it was written for.
   Check the low-to-high pass's predicted completion against its realized ~0.41.
5. Engagements: either count a battle's takeover of an engagement once, or ask for a ruled ceiling of about 1,900 with
   the measured mechanism.
6. Tactics table: add a points-share (W + T/2) column for "vs default".
7. Trace the 1.142 m interception on the release tick (is the 0.7 m presser in `pendingPass.clear`?). Keep the 1.2 bar.
8. Controller ruling: record takeaways and the two zone-possession rows as known out-of-band, root-caused and owned by
   Part B. Do not move their bars.
9. Part B, the only lever left for 8: how a pressed puck is valued. The patience floor holding `here` up under contact,
   pass and chip options under pressure. Three protect-side variants measured flat.
10. Part B tactics task: the cycle low-support, slot-to-point and chase guards.

Merge once 1 to 5 are done (the fast suite green on honest measures) and 8 is ruled. If the owner wants every band met
before the viewer is rebuilt, the branch is not ready until 9 is done.

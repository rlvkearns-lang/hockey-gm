# Final whole-branch review: engine round 2 Part A (how players play)

Branch `engine-round-2`, main b12f513, HEAD 840a141 (6465cdd plus one working-agreement doc commit). Read-only review, one
pass. Sources read: the design (Part A, rules, success checks), the plan's constraints and review focus, the ledger
(every ruling and carry), the Task 14 and 14b reports, the scorecard, the changes-for-viewer document, and the source
(types, game, options, brain, the contests, engagements, tactics, faceoff, shots, goalie, passing, the caches and
module state of every file). Three small probes (scratchpad `final-r2a/probe*.ts`, seeds 1 to 6 of the test rosters,
about 30 s in all). No suite was re-run.

## Verdict

**Ready to merge: with fixes.** Nothing makes the branch unsafe to merge or to build on: no nondeterminism, no state
outside `GameState`, no hang or NaN path found, and the public surface is additive. One defect should be fixed in
the fix wave **before the viewer is rebuilt on this engine**, because it is the first thing the owner will see when he
watches: a carrier who shields the puck away from the boards cannot be dispossessed, and shielding has grown to almost
half of all puck-carrying time (Important 1). The rest can follow in the fix wave or wait for Part B.

## A. Merge blockers

None found.

- **Determinism.** No `Math` transcendental, `Math.random`, `Date` or `performance` outside `dmath.ts` (the `**`
  matches are all `/**` comments; `Math.sqrt`, `Math.round`, `Math.floor` are exact). Every Rng draw is in a fixed
  order: Map iteration is by insertion order of the setup's players, `Object.entries(G.saveSkill)` is string-keyed.
- **Module state.** Every module-level mutable is either scratch refilled before use (`passIds`, `pickW`, `optionScratch`,
  `jobs.ts` pools, `board-battle` `passScratch`), or a derived cache keyed by object identity and rebuilt for a restored
  state (`commit.ts:66` and `engagements.ts:149` index caches, `bench.ts:101`, `options.ts:308` tactics,
  `loose-race.ts:61` movements). Two need care in Part B but are correct today:
  - `job-targets.ts:182-205`: `caching`, `passCarrier`, `marks`, `passJobs` form a hidden mode switch between
    `beginMarks` and `endMarks`. Correct only because nothing else calls job-target functions inside a team-play pass
    and nothing throws in it. A Part B caller (penalty-kill jobs, delayed penalty) that calls `netFrontMark` from
    outside a pass while `caching` is stale would read the previous pass's marks.
  - `engagements.ts:144-145`: `engagedAt` and `stamp` are never reset; correct because a mark is compared with the
    current stamp only.
- **Resume.** `initialState`, `stopPlay` (`faceoff.ts:121`), `setupFaceoff` and the period end (`game.ts:690-712`)
  between them reset every new field that must not outlive a whistle. The period end itself leaves `hardClear`,
  `delayedOffside`, `icingWatch`, `lastPlayedAt` set, but `startPeriod` goes through `setupFaceoff`, which clears them
  before the next live tick. `GameOptions.lookTicks` is the only behaviour input outside `GameState` and is test-only
  (documented).
- **Hangs and NaN.** The only unbounded loop is `simulateGame`'s; faceoff setup has its 25 s safety drop; robustness
  checks 30 games for NaN.
- **Public surface.** `index.ts` only adds exports. `SkaterState`, `GoalieState`, `SavePose`, `ContestKind` keep their
  shape. Required fields were added to `GameState`, `PlayerLine` and `TeamLine` and new values to `GameEventType`,
  `pass.kind` and `ContestOutcome`: allowed by the plan, and the viewer and debug typecheck passes. A `GameState`
  snapshot saved by the main-branch engine cannot be restored by this one (`checkStateFits`, `game.ts:294`, does not
  check the new fields and the game would throw on `state.plans[i]`): only matters if anything stored such a snapshot.
  Minor.

## B. The owner's rules across the whole engine

**Parity clamps hold everywhere I looked.** Every contest draw goes through `winProb` (board battle 362, 410, 428;
net front 135; poke 164; races through `raceChances`; hits; engagements `engageChance`; faceoffs `drawChance`). Every
other chance is clamped to [0.03, 0.97]: `saveChance`, `slideStopChance`, `receiveChance` and `tiedChance`,
`blockChance`, `tipChance`, `stickInterceptChance`, `hitDegreeChances`, `bounceChance`, `beatenChance`,
`pokeAttemptChance`, `hitAttemptChance`, `saveOutcomeChances`, the wild-shot draw, the knock-down. `offLine >
SAVE_REACH ? 0` (`goalie.ts:600`) is physics (a puck beyond his reach), not a rule.

**The breach is in execution, not in a clamp**: a carrier shielding the puck away from the boards with defenders
around him keeps it with certainty, because no contest can start from where the defenders stand (Important 1). That is
"something that always wins".

**Patience is still the main declared dial, but it is no longer one number.** It is now `base`, `perShoot`,
`situation.{alone, setUp, rush, pointTraffic}`, `max`, and per-tactic factors (`tuning.ts:345, 409`), and it sits beside
four other terms that suppress options: `V.hold`/`moveOn`, `O.protect.idle`, `O.clearIdle`, and the kind cap. The floor
it sets (`options.ts:388-402`) means the carrier leaves shots of positive value untaken at the default tactics, which is
the root of the tactics imbalance (C(a)). It is declared and ratified; I would not call it hidden, but the scorecard
should say plainly that the default team under-shoots by design.

**Every hard rule, gate or special case that decides rather than shades** (all in force at HEAD):

| where | rule | read |
|---|---|---|
| `options.ts:524` | breakaway: passes only forward and to a better spot | ruled (owner named it); keep |
| `options.ts:525` | odd-man rush: no pass more than 1 m back | in the design; keep |
| `options.ts:526` | pressured down low: no pass to anyone at or above the dots, or above rx 15, or to a point man | **too hard**: removes the low-to-high play (to the point or the high slot) that is the standard answer to pressure low. The owner's complaint was the *blind* throw; lane cover, receive chance and pressure already price a blind one. Make it a shade (Important 4) |
| `options.ts:527` | behind the net: passes only out front | geometric; fine |
| `options.ts:433` | breakaway shot only inside 12 m; no shot from behind the net | fine (the wrap covers behind) |
| `options.ts:592-594` | no carry over the line with a mate in the zone (target clamped) | offside avoidance; a hard rule a real player sometimes breaks, but fine |
| `options.ts:519-523` | no pass to a man who would be offside | same |
| `options.ts:697, 707` | dump only in normal mode in the neutral zone; clear only in normal mode in his zone | fine |
| `options.ts:721` | hard clear only with pressure >= threshold, no safe outlet, settled, facing | a gate the 14b report says does the work the valuation cannot ("the gate, not the valuation, keeps the open man above the hard clear by 0.0066"); Minor, Part B |
| `options.ts:1104-1113` | kind cap: no kind gets more than maxShare of the draw in an ordinary state | a declared parity backstop that forces off-best picks; "rarely binds" (cap-binds 0.108 of decisions); keep, but it is a forcing term and belongs in the list of dials |
| `options.ts:363`, `brain.ts:247` | shielding in a board battle: only protect | the battle decides; fine |
| `tuning.ts` tactics entry `dump` factor 60 (x136 for a grinder line) | weight factor | shading in name, near-deciding in effect; certainty checks keep it under the cap |
| `commit.ts:124-127` | `chase`, `receive`, `f1` always sprint; `tagUp` all out | effort, not outcome; fine |
| `contests/net-front.ts` | one round decides a net-front battle | ratified parity fix; fine |
| `brain.ts:150-152` | a plan is re-drawn after `readSeconds` whatever he sees | a clock on re-reading, not on the outcome; fine |

No timer stops play or forces an outcome: the only stop-play timer is the board battle's dig-round limit
(`board-battle.ts:434`, `trapped`), which is the real "frozen along the boards" whistle; the 25 s faceoff drop is a
safety net.

**Valuation against execution.** Mostly aligned now (tied-up receiver, shot badges with a calibration check, screens on
one mechanism, rushed shot). Two seams remain: protect is valued as keep 0.87 to 0.97 per decision (`tuning.ts:310`)
against an execution in which a carrier away from the boards with the checker behind him cannot lose it at all; and the
traffic term is "a teammate with job netFront" (`options.ts:455-461`) while execution screens with any body of either
team (fitted, acceptable).

## C. The four parked items

### (a) Tactics balance

Cause, from the code: shooting more wins because the default carrier is held below the shooting he would value by
itself (the patience floor, `options.ts:388`; `patience.base 1.1`, `tuning.ts:345`), and the tactics that shoot more
pay nothing for it. The rush halves patience (`tuning.ts:409`, `patience.rush 0.5`) and shades the odd-man shot; point
shots shade the far shot up (`off.pointShot`, `options.ts:494`). Neither leaves fewer men back on the defensive side
nor gives up the zone on a block more than the default does, so the extra 15 to 20 attempts are free (+7 to +10 points).
The trap (passive) takes attempts away from the other team with a cheap gap change and no cost in possession (+9). The
dump is forced by a weight factor of 60 on teams whose players do not choose it well (-9). The slot-to-point comparison
stopped separating pressure from collapse after `867e714` made collapse's post man stop at the post (it now concedes the
slot to point ratio of pressure).

Must it be fixed before the viewer? **No.** The viewer needs teams to look different, and they do. It matters for the
GM game (generated teams get tactics from their rosters, so a roster that is "natural point shots" gets a free +8). It
needs design, not a number: each tactic's cost. **Wait for a tactics task in Part B**; state the current win-share table
on the scorecard so nobody reads the tactic list as balanced.

Smallest honest fix when it is done: give each tactic its real cost in the jobs, not in the valuation: a rush team's
`dJoin` share is its exposure (odd-man rushes against), a point-shot team's point men hold the line (fewer men back
low to win a blocked shot), the trap concedes the zone entry (it already does) and the possession time. Then the
patience factors can go back toward 1.

### (b) A shielding carrier nobody can dispossess

Cause, from the code. A defender whose job takes the carrier is sent goal-side of him at `PRESS_GAP` 1.2 m
(`job-targets.ts:67, 570`). The protecting carrier steps away from the nearest opponent and faces his travel
(`brain.ts:265-283`), so his back is to that defender and the puck is on his blade 0.9 m in front of him. From there:

- the poke needs the checker 0.9 to 1.6 m from the puck and in front of or beside the carrier
  (`contests/poke-check.ts:86` and `:92`, `frontCos -0.2`): the man behind is about 2.1 m from the puck, the man in
  front is inside 0.9 m of it ("on top of it");
- the hit needs closing speed above `minClosing` (`contests/hit.ts:76`): men in contact close at about 0;
- the board battle needs the puck within `triggerBoards` 1.2 m of the boards (`contests/board-battle.ts:199`);
- an engagement (`ride`) ties him up but has no path to the puck.

So in open ice the shielding carrier keeps the puck with certainty until he chooses to move it. The probe shows this
is not a rare corner: on seeds 1 to 6 the carrier's plan is `protect` for **1,100 s a game (46% of all carrying time)**,
**490 s a game under 1 m/s**, 680 s of it with an opponent within 1.5 m, 163 protect spells a game over 3 s and 36 a game
over 2 s with two or more opponents within 1.8 m (longest 14.6 s on these seeds; the robustness 15.03 s on seed 6 of its
set). By zone: 600 s offensive, 380 s defensive, 120 s neutral. Of about 400 protect spells a game only 27 end with the
other team on the puck.

Must it be fixed before the viewer? **Yes.** It is exactly what the owner complained about ("one player just getting
the puck and skating away", "players just bounce around each other") turned around: a man standing with the puck in
the slot or his own end while three opponents lean on him. No measure catches it: "standing still" is over all
skaters, and the carrier is one of ten.

Smallest honest fix: reuse the board battle. Let `puckBattleable` (`board-battle.ts:193-199`) also accept a carried puck
away from the boards when the carrier's plan is `protect` and an opponent is in body contact with him or engaged with
him (`ride`); the battle's `protect` stage, its rounds, winners, supporters and hand-overs already exist and are clamped.
Equivalent and smaller in code, larger in risk: a stick lift from behind (a poke from a man in contact behind the
carrier, at a lower edge). Then re-measure the protect share and the 15 s stand-off; expect protect's value to fall in
response to real losses, which is valuation matching execution. No timer.

### (c) One puck jump in 1,000 games

Not traced (the 14b report says it is not the net-frame race, fixed in `a0f44df`). Every hand-over path is bounded at
the source (`carryPuck` clamps the carried puck to `CARRY_STEP`; `tryPickup` takes a puck where it passed the blade,
`game.ts:568-573`; contests move the puck the tick they are won). One event in 1,000 games is invisible in a watched
game. **Can wait**; trace it in Part B by having the calibration worker record the game index and tick of the largest
jump (the measure already finds it, `measures.ts:820`). Do not move the bar.

### (d) Thin bands

The 66-rated team's wins (0.109 against 0.10, 1.3 se), rebound-and-tip goal share (0.186 against 0.18), the
rebound-chances guard (3.44 against 2.5 on 16 seeds; it was 6, then 4, then 3, then 2.5). These are honest
measurements at the edge of their bands, not defects. The rebound one matters to the owner ("not too many shot attempts,
like no rebounds"): 22 rebounds a game are left in front but only about 3 are shot at within 3 s. That is net-front
offence (who goes to the rebound), already carried to Part B. **Can wait.** Do not move these bars again; if Part B moves
play, re-read them on the 1,000-game set.

## D. Architecture

- **Unwieldy files.** `job-targets.ts` 1,130 lines, `options.ts` 1,116, `tuning.ts` 1,052, `game.ts` 787 (the `run`
  closure holds movement, puck carrying, pickups, the live tick and the phase machine). For Part B, split `options.ts`
  into valuation, choice (`chooseOption`, `weigh`, `readError`, `planBeaten`) and the hard clear (`hardClearOutlook`,
  icing value, about 130 lines); move pickups and `carryPuck` out of `game.ts` into a `puck-control.ts`. Not now.
- **Constants outside `tuning.ts`.** Most are geometry, but some are behaviour: `options.ts` `BREAKAWAY_SHOT 12`,
  `BREAKAWAY_ALONE 4`, `ODD_NEAR 8`, `LOW_PASS_MIN_RX 15`, `OUT_FRONT_MIN_RX 15`, `BEHIND_VISION 60`; `job-targets.ts`
  `PRESS_GAP 1.2` (also `TUNING.tactics.pressure.gap 1.2`: two numbers for one idea), `CONTAIN_GAP`, `LANE_TAKE_*`,
  `NET_FRONT_*`; 20 in `board-battle.ts`; `DOTS = 21.03` duplicated from the rink. Minor; move the behavioural ones in
  Part B.
- **Dead state and configuration.** `GameState.screenedUntilTick` (always 0), `CarrierPlan.pressed` (never written),
  `contests/net-front.ts:48` comment still says the battle sets `screenedUntilTick`. Kept for additivity; drop them at
  the viewer re-baseline, when the contract is revised anyway.
- **Stale comments that contradict behaviour.** `types.ts:251-256` and `:552-558` say an *attacker's* body screens;
  since Task 14 any skater does (`shots.ts:156`). `types.ts:556` keeps `shot.releaseTick: number | null` though it is
  never null.
- **Tests and guards.** `play.test.ts` has become a ledger: 30-odd guards carry "controller ruling" comments, many
  read on different seed sets. Guards whose bars were moved so often they no longer protect much:
  - second chances / rebound chances: 6 -> 4 -> 3 -> 2.5;
  - net-front inside position: 0.85 (design) -> 0.70 -> 0.68;
  - attempts in stick reach: 0.20 (target dropped) -> 0.35 -> 0.38;
  - pass completion: 0.72 -> 0.70 (and back up, then down);
  - top-speed share and sprint length: replaced by real-effort targets (good, but the old intent "players commit" now
    rests only on the retarget measure);
  - attempts guard 45 -> 42 to 75; gliding 0.30 -> 0.22; two open 0.50 -> 0.44; point passes completed 0.75 -> 0.72;
    attempts per zone possession 0.40 -> 0.30; engagements 1,650; mismatch goals read as a mean; freak score
    "under 15 in 300" -> "at most 17 in 1,000".
  Each move was reasoned and the values are stated on the scorecard, which is the right home for them. The fast
  guards now mostly say "has not got worse than the last ruling". Recommendation for Part B: freeze the fast guard set,
  keep each guard's bar at its design value or the scorecard band, and let the scorecard (not a moved bar) carry
  what is short.
- **Slow suite** at about 40 minutes (1,000-game pins) is run at milestones only (ruled); fine, but it means a fix wave
  cannot afford more than one full calibration run.
- **Duplicated mechanisms.** Resolved since Task 14 (one screen mechanism). Pressure exists twice (`pressureOn` for the
  carrier's valuation and the brain's `checker` with hysteresis); they agree in intent; fine.

## E. The changes-for-viewer document

Spot-checked against `types.ts` and the emitters: `tip`, `stop`, `engagement`, `outOfPlay` details; `release.shotType`;
`pass.kind/hand/hard`; `shot.cross/shotType/tippedFrom/screened/rebound/screen`; `save.kind/cross`; `goal` fields and the
null-releaseTick case; `hit.degree`; `battle.winnerSupportId/loserSupportId`; `contestEnd.puckTo/looseSpeed`; `BLADE`
(0.9 forward, 0.4 side); `teamPhase` delay 0.5 s; `lastSave` 3 s; the takeaway 2.5 s; the 25 s faceoff limit; the left
winger at +y attacking +x; `screened` meaning (the doc is right, `types.ts` comments are stale). All correct.

Gaps a viewer author would trip on:
1. `pendingPass.clear?` (new) is not listed.
2. Contest data changes are not listed: `ContestData.hit.degree`, `ContestData.netFront.inside`, and the new
   `ContestOutcome` values; `GameState.tiedUpUntil`, `reboundEdge`, `contestCooldowns` semantics if the viewer draws
   them.
3. The new `GameEventType` values break an exhaustive `Record<GameEventType, ...>` in viewer code; the doc says the
   viewer typecheck passes, so there is none today, but the doc should say so in one line.
4. The doc tells the viewer to read `screened` as "either team"; `types.ts` says "attacker". Fix the type comments.
5. `shot.releaseTick` is documented as never null, but the type still allows null: a viewer author will keep a dead
   branch.
6. The `shot`/`goal` up-to-4-ticks gap and "a post shot has both on one tick" are right, but the doc does not say that
   a shot already past the goalie can still end in a `save` of kind `held` when a whistle comes in those ticks
   (`goalie.ts:533`, `whistleFacedShot`; its comment says no current rule can whistle then, so it is latent), nor that
   one past him at the horn counts (`game.ts` period end, `scoreFacedShot`). A viewer must not commit to a goal
   animation on `shot` alone.
7. The protect behaviour (Important 1) is not in the doc; if it is fixed, a new board battle away from the boards will
   be a `boardBattle` contest in open ice; the viewer's battle overlay may assume a wall.

## F. What the owner would see that the measures do not catch

1. **The puck carrier standing with it.** Above, (b): 46% of carrying time shielding, 8 minutes a game under 1 m/s.
   The owner's first complaint was standing around; the measure that answers it averages over all ten skaters.
2. **Pressure low never goes to the point.** `options.ts:526`: below the dots under pressure the carrier never passes
   up to the point or the high slot. A hockey fan expects the low-to-high play (and the point shot through traffic he
   asked for comes from it). Defence attempts sit at the floor of their band (12.4 against 12 to 20).
3. **A rush team shoots 70 to 78 times a game.** No NHL team does; a fan watching a "rush" team will see shots from
   anywhere.
4. **End-zone faceoffs.** The defending boards-side defenceman lines up 3 m behind his own winger along the wall
   (`faceoff.ts:73`, `DEF_D_BACK`), in the corner rather than between the dot and the net; and the defending team leaves
   the slot side to one defenceman at the net front. Readable but not what a fan sees on TV. Minor.
5. Goalie, job targets and line-ups otherwise read right: centres square at the dot, wingers on the hash marks, the
   attacking D at the points, goalie square in the crease facing the dot, saves at his plane with held, steered and
   rebound outcomes.

## Findings by severity

**Critical:** none.

**Important (ranked):**
1. A shielding carrier away from the boards cannot be dispossessed, and shielding is 46% of carrying time:
   `contests/poke-check.ts:86,92`, `contests/hit.ts:76`, `contests/board-battle.ts:199`, `brain.ts:265-283`,
   `job-targets.ts:67,570`. Fix before the viewer: board battle for a protecting carrier in contact, anywhere.
2. Changes-for-viewer gaps and the stale type comments that contradict it (E 1 to 7): `types.ts:251-256, 552-558, 556`,
   doc sections 2 and 3. Cheap; needed by the viewer re-baseline.
3. Tactics balance (C(a)): point shots, trap and rush win +7 to +10 points against defaults, dump -9, with no cost;
   root `options.ts:388`, `tuning.ts:345,409`. Not for the viewer; a Part B tactics task, and say it on the scorecard now.
4. Pressured low, no pass to the point or the high slot: `options.ts:526`. Turn into a shade (keep the low-support and
   behind-the-net preference, let cover and receive chances price the blind throw).
5. Guards that no longer protect (D, list): freeze and move the short values to the scorecard; no more bar moves.

**Minor:** 12 (job-targets mark cache mode switch; engagements stamp; old-snapshot restore; constants outside tuning
and `PRESS_GAP` twice; dead `screenedUntilTick`/`pressed` and the net-front comment; `shot.releaseTick` type; hard-clear
gate doing the valuation's work; kind cap is a forcing term to list among the dials; dump factor 60 near-deciding;
untraced puck jump (c); thin bands (d); end-zone defensive faceoff line-up).

**If only three can be done:** Important 1 (the shielding carrier), Important 2 (the viewer document and type
comments), Important 4 (the low-to-high pass as a shade), each followed by the fast suite and one 300-game scorecard
read, the 1,000-game run once at the end.

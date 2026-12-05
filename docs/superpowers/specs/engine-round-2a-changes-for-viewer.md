# Engine round 2 Part A: what changed for the viewer

Written at the end of Part A (Task 14) for the viewer's re-baseline. It lists everything the engine now says that the
viewer used to guess, every event and state field that is new or means something else, and what the viewer must
change. Sources: the `Meaning changes:` lines of every commit on `engine-round-2` since `main`
(`git log main..engine-round-2 --grep "Meaning changes"`), the "Changes for the viewer" sections of the task reports
(Tasks 6 to 13b), and the diff of `packages/engine/src/types.ts` against `main`.

The engine's public surface is additive: nothing was removed from `src/index.ts`, no required field was added to
`SkaterState` or `GoalieState`, and `SavePose`, `ContestKind` and `ContestOutcome` have no new value. `GameEventType`
has four new values (`tip`, `stop`, `engagement`, `outOfPlay`): an exhaustive `Record<GameEventType, ...>` in viewer
code would need them (there is none today, which is why the typecheck passes). The viewer's typecheck passes against
this engine today. Its picture tests and sample-dependent numbers do not: play is different in every game.

Updated after the final review's fix wave (section 7: battles for the puck in open ice; the low-to-high pass).

## 1. Left and right: the viewer must flip its mapping

- The engine's convention (unchanged, now tested): a player's left is the side at `facing + PI/2` (counter-clockwise
  with +x right, +y up). Facing +x, his left is +y. The left winger lines up at +y when his team attacks +x.
- `PlayerDef.shoots: 'L'` means his stick blade is on his left. The carried puck is now on the blade: 0.9 m ahead of
  him and 0.4 m to his shooting side (`BLADE`, exported; it was 0.6 m straight ahead).
- `PlayerDef.catches?: 'L' | 'R'` (new, default `'L'`): a goalie's glove is on that side. A glove save is on the
  catching side; the `cross.side` of a save says where the puck met him (see section 2).
- The viewer draws engine `y` as world `+Z`, which mirrors left and right: a left shot's puck is drawn on the figure's
  right, and the glove on the wrong hand. The re-baseline flips the mapping (or negates y) and deletes the viewer's
  own `GOALIE_CATCHES` table: read `PlayerDef.catches` (and `shoots` for skaters) instead.

## 2. Events: new types and new or changed fields

New event types:

| type | detail | meaning |
|---|---|---|
| `tip` | `{ releaseTick, vel }` | an attacker in front deflected a shot; `playerId` the tipper, `otherId` the shooter; `vel` is the puck's new velocity |
| `stop` | `{ pose, kind, speed }` | the goalie stopped a puck that was not shot (a pass through his crease, a centring feed, a hard clear at his net); no shot on goal |
| `engagement` | `{ kind: 'boxOut' \| 'tieUp' \| 'ride' \| 'lean', seconds, result, a, b }` | a two-man battle for position ended (`result`: heldPosition, foughtThrough, spunOff, released, contest, whistle); only engagements that lasted 0.3 s or more emit it, so draw live pairs from `GameState.engagements`, not from the event |
| `outOfPlay` | `{ spot, where: 'glass' \| 'netting' \| 'bench' }` | the puck left the rink; play stops that tick; the faceoff is at `spot` (from where the puck was last played) |

Changed events:

- `release`: gains `shotType: 'wrist' | 'slap' | 'oneTimer' | 'backhand' | 'wraparound' | null` (null unless kind is
  `shot`). `kind` is still `'pass' | 'shot' | 'dump'`: a rim, a clear and a hard clear release as `dump` (a hard
  clear is lifted: `vel.z > 0`). Shot speeds are real: wrist and snap shots 70 to 90 mph by shooting power, slapshots
  84 to 104 (at most 107.8 mph with the Heavy Slapshot badge), one-timers near a slapshot, backhands three quarters
  of a wrist shot. A shot with a checker in stick reach leaves slower.
- `pass`: `kind` is `'pass' | 'dump' | 'rim' | 'clear'` (a clear was a `dump`; `dump` is now only a dump-in);
  `hand: 'forehand' | 'backhand' | 'behind' | null`; `distance` is to the pass's aim (the receiver's blade at
  arrival); optional `hard: true` on a `clear` that is fired off the glass or flipped down the ice.
- `shot`: emitted where the puck meets the goalie (his plane), not on the goal line, and only for a real shot
  (`releaseTick` is never null). Gains `cross: { side, height }` (where it crossed him: metres across from his centre,
  + to his left; metres up), `shotType`, `tippedFrom` (the shooter's id when it was tipped; `playerId` is then the
  tipper), `screened`, `rebound` (released within 3 s of a save on that net), and optional `screen` (0 to 1: the
  share of its flight his sight of it was blocked). `distance` is from the release (or tip) point to the net centre.
- `save`: gains `kind: 'held' | 'steered' | 'rebound'` and `cross`. A held save is followed by `freeze`; a steered
  puck goes to the corner; a rebound is left loose in front. The save's `pos` is at the goalie's plane.
- `goal`: follows its `shot` by up to 4 ticks (the puck travels from his plane to the line); a shot that beats him by
  a post has both on one tick. Gains `cross`, `shotType`, `tippedFrom`, `screened`, `rebound`. A `goal` with
  `releaseTick: null` is a puck that went in without a shot (no `shot` event before it).
- Do not commit to a goal animation on `shot` alone. In those up to 4 ticks a shot already past the goalie can still
  end as a `save` of kind `held` if a referee's whistle stops play first (`goalie.ts` whistleFacedShot: the whistle
  kills the play; latent, since no current rule can whistle in those ticks), and one past him when the period's horn
  sounds counts as a `goal` (`scoreFacedShot`). Every `shot` is followed by exactly one `save` or `goal`.
- `shot.releaseTick` is typed `number` now (it was `number | null` but never null: only a released shot has a `shot`
  event); `goal.releaseTick` stays `number | null` as above.
- `screened` (on `shot`, `save`'s shot, `goal`): since Task 14 it means the goalie's sight of the puck was blocked for
  half its flight or more, by a skater of either team (his own defencemen screen him too). It was "an attacker on
  the line at the save, or a net-front battle just won".
- `miss`, `post`: gain `tippedFrom`. A shot cut short by a whistle or the horn ends with a `miss`. Missed shots stay
  in play and ring round the boards.
- `block`: `pos` is at the blocker (the puck stops there). A block can come on the tick of its `release`, by the
  stick of a checker within 1.8 m of the shooter.
- `hit`: gains `degree: 'bump' | 'stagger' | 'knockdown' | null`. A landed hit no longer always knocks the man down
  (about a third do) nor always frees the puck. A staggered man keeps his feet and skates at a fraction of his speed
  for a moment (`GameState.staggered`).
- `battle`: gains `winnerSupportId` and `loserSupportId` (the supporters, named and on their side), and optional
  `openIce: true` on a battle away from the boards (section 7).
- `contestStart`: `participants` are the men in it when it starts; a board battle's supporting players join later
  (`roles.supportA` / `supportB` and `participants` of the contest in `GameState.contests` grow), with no event.
- `contestEnd`: `winnerId` of a board battle is the man who won it; new `puckTo` says who has, or is being passed,
  the puck; optional `looseSpeed` when the puck is knocked loose. A net-front battle is decided by one round. A
  loose-race `contestEnd` (`won`, `toWinner`) comes when the winner reaches the puck, up to 1 s after the draw. A poke
  check that takes or frees the puck never shows its `resolve` stage.
- `turnover`: `how` is one of `poke`, `pokeLoose`, `hit`, `battle`, `battleLoose`, `intercepted`, `deflected`.
  `deflected` with `otherId` the clearer can be a hard clear knocked down; a pass of any speed can be picked off
  (`intercepted` / `deflected`). A `turnover` is shown, not counted: the box score's `takeaway` / `giveaway` come later.
- `freeze` with cause `cover`: the goalie may skate out of his arc to a loose puck in his crease and cover it; after
  a cover he skates back to the middle of his crease while the cover pose still runs.
- `icing`: happens now (about 5 to 6 a game); men heading off for a change are not in the race.
- `faceoffSetup`: lasts as long as the line-up takes (measured up to about 11 s; safety limit 25 s). Line-ups: only
  the centres inside the circle, wingers on the hash marks 5.2 m to each side of the dot, at an end-zone draw the
  attacking defencemen at the points and a defending defenceman at the net front; everybody faces the right way; the
  goalie stands in the middle of his crease facing up ice or the dot.
- `takeaway`: credited only when the man who lost the puck had held it 2.5 s (was 1.5 s), and only once the taking
  side has kept it 2 s: the event comes then, with `atTick` the tick of the take and `pos` where it was (`giveaway`
  likewise). A hit that knocks the puck loose is a `turnover` but never a takeaway.
- `release`: a rim to a man releases as `dump` with `toId` set (and its `pass` event has `kind: 'rim'`, `otherId` the
  man and `distance` to him; a rim to an area has both null).
- `lineChange`: a change on the fly can start with the puck loose and going up ice.

Record (box score): `PlayerLine` and `TeamLine` gain `attempts`, `missedShots`, `shotsBlocked`.

## 3. State: new fields and what a viewer can draw from them

| field | what it is | what to draw |
|---|---|---|
| `plans: SkaterPlan[]` (one per skater, same index) | his job (`Job`), held target, `effort: 'glide' \| 'skate' \| 'sprint'`, `slow`, what he follows (`spot` / `puck` / `man`, `markId`) | stride or glide animation from `effort`; who he is covering; job labels in a debug overlay |
| `teamPhase` | each team's committed phase (follows the raw one after 0.5 s) | team shape labels |
| `carrierPlan` | what the carrier has decided (`kind`: carry, pass, shoot, dump, protect, rim, clear, hardClear; `lane`, `toId`, `to`) | wind-up before a pass or shot; head turned to `toId` |
| `engagements: Engagement[]` | the pairs battling for position now (`a`, `b`, `kind`, `inside`, ties) | two bodies leaning on each other instead of the old separation; box-outs at the net |
| `staggered` | men who lost a step to a hit, until which tick | a stumble |
| `lastSave` | the last save on a net (`kind`), for 3 s | rebound scramble state |
| `shotInFlight` additions | `shotType`, `tippedBy`, `rebound`, `screened`, `sight` (ticks watched / blocked), `faced`, `cross`, `beat` | the shot's look in flight; a goalie beaten (`beat`) before the goal |
| `pendingPass` additions | `aim` (where the pass is going), `bobbled`, `oneTimer`, `cover`, optional `clear` (the passer's checkers, who get no try at it on its first tick or ticks) | the receiver reaching to `aim`; a bobble; a one-timer wind-up |
| contest data (`GameState.contests[i].data`) additions | `hit.degree` (bump, stagger, knockdown once landed; null until then or otherwise), `netFront.inside` (the man who had inside position in an engagement the battle took over), `boardBattle.openIce` (section 7) | how hard the hit lands; who is on the inside at the net; a battle with no wall |
| `contestCooldowns` | as before, plus entries of kind `engage:<otherId>`: a man just loose from an engagement with `otherId` is not engaged with him again for 0.6 s | nothing (bookkeeping) |
| `tiedUpUntil`, `reboundEdge` | as on main (net-front battles; the round winner's edge in a race for a rebound) | a stick held; who is first to a rebound |
| `hardClear` | a hard clear on its way | a lifted puck off the glass |
| `lastPlayedAt` | the puck's place at its last touch | where an out-of-play faceoff will be |
| `oneTimerTaken` | a one-timer pass just taken | shoot without settling |
| `screenedUntilTick` | no longer written (always 0) | stop reading it |

`SkaterState.speedCap` means the share of his top speed he wants now (his effort), not a cap by job.

## 4. Existing fields that mean something else

- Speeds. Top skating speed is real: 19.9 mph (8.9 m/s) at a speed rating of 40, 22.2 mph at 70, 24.5 mph at 99. A
  skater on his feet is never above his top speed. His push fades as he nears it, so he is at half of it in 0.7 s and
  at 90% only after about 2 s of straight ice. In play he cruises: about 80% of live time under 75% of his top speed
  and under 1% at 90% or more; a "sprint" is hard skating at 80%, flat out only in a race for the puck, on a
  breakaway and getting back against one. Animation speeds tied to the old engine (everyone near top speed a quarter
  of the time) will look wrong: drive stride rate from the skater's actual speed and `plans[i].effort`.
- Skaters coast, ease or stop (`SlowMode`) and carve their turns: a turn at speed is an arc, not a pivot. They hold a
  job and a target for at least 0.4 s; defencemen back up facing the play.
- The carried puck is at the blade and moves at most 0.4 m a tick; no hand-over moves it more than 1.2 m (the
  largest measured is 1.18 m); a save leaves the puck where it met the goalie. The viewer's smoothing of puck jumps
  can go.
- `shot` / `save` / `goal` timing and place (section 2): saves are made at the goalie, the goal comes ticks later.
- Bodies in contact are no longer always pushed apart: engaged pairs are held at contact. Skaters cannot pass through
  a goalie.
- A hard puck into the boards comes off them slower; a puck out of play lies on the ice at the boards where it left
  for the 1.5 s stoppage.
- Task 14b: a shot's `release.detail.vel` is at most 48.2 m/s (107.8 mph) in three dimensions, lift included (it was
  along the ice). `styleOf`'s secondary style (and so the label) is anchored on the habits a player was built with and
  changes only past a margin: some generated players read a different or no secondary. Races for a puck lying inside a
  net frame run out instead of handing it over (no 1.5 m puck jump there).
- Pressured low, a carrier can now pass up to the point or the high slot (section 7); before the fix wave he never did.
- Generated rosters are different from before in every game (styles, badges, catching hand, tactics), so every
  sample-dependent number and picture hash changes.

## 5. Setup inputs that are new (all optional, with defaults)

- `Tactics`: `zoneEntry: 'carry' | 'dump' | 'mixed'` (default mixed), `offence: 'cycle' | 'pointShots' | 'rush'`
  (cycle), `defence: 'collapse' | 'pressure'` (collapse), `pinch: 'often' | 'sometimes' | 'rarely'` (sometimes);
  `forecheck` as before. `resolveTactics` (exported) fills in the defaults. `generateTeam` gives each team the
  tactics that suit its roster.
- `PlayerDef.style?: { primary, secondary }` (an override of the label), `badges?: Badge[]` (19 badges; *2026-12-05: now 20, with the Tip badge*),
  `catches?: 'L' | 'R'`, `tendencies.block?: number`. `validateSetup` now fails a roster with a missing or lower-case
  `shoots`.
- New exports: `resolveTactics`, `ResolvedTactics`, `STYLES`, `styleOf` (primary and secondary style and the label,
  e.g. "Two-Way Forward / Sniper"), `styleLabel`, `StyleDef`, `BADGES`, `BLADE`. New type `'Shutdown Forward'` among
  the player types.

## 6. Viewer guesses each of these replaces

| the viewer guessed | read instead |
|---|---|
| which hand the goalie catches with (`GOALIE_CATCHES`) | `PlayerDef.catches` |
| where on the goalie a save was made, and the save animation | `save.pose`, `save.cross` (side and height), `save.kind` |
| whether a save was held or left a rebound | `save.kind`, then `freeze` or a loose puck; `shot.rebound` for the second chance |
| the kind of shot (from speed) | `release.shotType`, `shot.shotType` |
| deflections in front | the `tip` event, `tippedFrom` |
| the kind of pass (from speed and direction) | `pass.kind`, `pass.hand`, `pass.hard`, `pendingPass.aim`, `pendingPass.oneTimer` |
| how hard a hit was (everyone fell) | `hit.degree`, `staggered` |
| who won a board battle and who has the puck | `contestEnd.winnerId` and `puckTo`, `battle.winnerSupportId` / `loserSupportId` |
| bodies jostling (from overlap) | `engagements`, the `engagement` event |
| where the puck is on the carrier | the blade (`BLADE`, `shoots`); the engine's puck position is already there |
| what a skater is doing | `plans[i].job`, `effort`, `markId`; `carrierPlan`; `teamPhase` |
| why play stopped | `outOfPlay` (new), `icing`, `offside`, `freeze` causes, `stop` |
| faceoff line-ups | the skaters' positions during `faceoffSetup` (they skate to their spots and face the dot) |
| player labels | `styleOf(def).label`, `def.badges` |

## 7. The final review's fix wave

- **Battles for the puck in open ice.** A carrier shielding the puck (`carrierPlan.kind` protect) anywhere on the ice,
  with an opponent in body contact with him or engaged with him (an `engagement` of any kind with him in it), can now be battled
  for it. It is a `boardBattle` contest (no new `ContestKind`) with `data.openIce: true`; its `battle` events carry
  `openIce: true`. Its stages: `protect` (0.5 s: he shields it while the other man leans on him; he keeps it, a
  `battle` event with `how: 'protect'`, or it is knocked into their feet between them), then `arrive`, then `dig`
  (stick rounds), then `resolve`. There is **no `pin` stage** and nobody is pinned (no wall to pin a man against), and
  no `trapped` whistle (with neither man winning two dig rounds in a row, the last round's winner takes it); a clean
  winner comes away from the loser (not off the boards), and a puck that squirts loose goes any way out of their feet.
  Supporting players join as along the boards (`winnerSupportId`, `loserSupportId`). A viewer's battle overlay must not
  assume a wall: read `data.openIce`. Expect about 240 open-ice battles a game (seeds 1-8), so a few hundred `battle` events (most `protect`).
  The defender who takes a shielding carrier now plays on his body rather than 1.2 m off him.
- **The low-to-high pass.** Pressured below the dots, the carrier may pass up to the point or the high slot (it was
  never offered): a poorer choice under pressure, so less often than unpressured, and less often still when the point
  man is covered.

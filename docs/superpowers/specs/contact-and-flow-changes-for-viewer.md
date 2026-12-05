# Contact and flow: what changed for the viewer

Written at the end of the contact-and-flow plan (Task 14), for the viewer when it is picked up again (it is parked: the
working agreement of 2026-12-04). It lists the state a viewer can now read, the events that are new or mean something
else, what no longer happens, and which viewer tests are red because play changed. Sources: the `Meaning changes:` lines
of the commits on `engine-contact-and-flow` (`git log --grep 'Meaning changes'`), the final `packages/engine/src/types.ts`,
and the Task 13 changes that carry no such line. Read it with `engine-round-2a-changes-for-viewer.md`, which still holds
for everything not named here.

The public surface is additive again: nothing left `src/index.ts`, no `GameEventType` or `ContestKind` value was added
beyond `contact`, and `ContestKind` still lists `hit`, `PokeStage` still lists `beaten` and the engagement kinds still list `ride` and
`lean` in the types (nothing produces them). The viewer's typecheck passes against this engine. Its tests that pinned old play do not (section 5). Every
sample-dependent number and picture hash in the viewer changes: play is different from the first contact of every game.

## 1. New state a viewer reads

`state.bodies[i]` belongs to `state.skaters[i]` (same index, always the same length). Each field, its range, and what to
draw from it:

| field | range | what to draw |
|---|---|---|
| `bodies[i].bal` | 1 (set and square) down to -1; steady at 0.6 or more, falling at 0 or below, up again at 0.35 | how upright he is: lean and arms out as it falls, the stagger when it is low but above 0, the fall at 0. A man down sits between 0 and -1 while he recovers |
| `bodies[i].spin` | rad/s, + counter-clockwise; applied turning is capped at 8 | the shoulders turning against the hips; his facing turns by it. The stored value holds that range: it is clamped to ±8 after each tick's contacts, so draw it as it reads |
| `bodies[i].wind` | 0 to 1 | breath: bent over and a slower stride when low |
| `bodies[i].jolt` | m/s, a velocity change, fading with a 0.3 s time constant | the last knock: lean along it, fading out |
| `bodies[i].grip` | 0 to 1 while he carries the puck; 1 when he picks it up, drains in contact, regathers when not touched | how loosely the puck sits on the blade; a puck at 0 comes off |
| `bodies[i].legs` | `'push' \| 'glide' \| 'brake' \| 'stumble' \| 'down'`, written every tick for men on the ice | the gait: stride, glide, skid, stumble, the man on the ice |
| `skaters[i].downT` | 0 or more | now a reading, not a timer: the seconds until he is up at his present rate. Above 0 exactly when `legs` is `down` |
| `contacts[]` | pairs of bodies touching, cleared at a whistle and a period's end | a contact is drawn while `lastTick` is the present tick |
| `checks[]` | `{ hitterId, targetId, sinceTick }` | a man who has decided to finish a check on another: a line between them, the hitter braced and driving |
| `goalies[i].poseSince` | the tick his pose last changed | to time a save pose |
| `strip` | `{ by, from, tick, held }` or null | bookkeeping for a takeaway watch; nothing to draw |

A `contacts[]` entry (`Contact`, which is the event's `ContactRecord` plus bookkeeping):

- `a`, `b`: skater ids (`a` is first in `state.skaters`); `n`: unit vector from a to b (length 1 to 1e-9); `point`: the
  point of contact between them; `boards`: metres from the point to the boards.
- `closing` (m/s along `n`), `impulse` (kg m/s), `margin` (p minus u: above 0 the draw favoured `a`), `driver` (who
  brought most of the closing speed, or null), `check` and `checker` (a check's pair met; `checker` is the man who was
  finishing it, whoever drove).
- `landA`, `landB`: where it landed on each man, `front`, `side`, `back` (0 to 1) and `stickSide`.
- `amountsA`, `amountsB`: what it did to each man after the draw: `dvx`, `dvy` (m/s), `turn` (rad/s), `bal`, `wind`, `grip`
  lost. Draw each man's reaction from his own amounts: no two hits look the same.
- `fellA`, `fellB`; `puckLoose` (the carrier lost the puck at its onset).
- `sinceTick`, `lastTick`, `u`, `p` (the one draw and its chance; bookkeeping), `push` (net push along `n` this tick, N;
  above 0, `a` is driving `b` back; 0 while they part), `pushA`, `pushB` (each man's push into the other, N).

All of it is plain JSON: a snapshot restored with `restoreGame` carries the same values, and no field is NaN or -0.

## 2. New and changed events

- `contact` (new): `detail` is the `ContactRecord`; `playerId` the driver (else `a`), `otherId` the other man, `pos` its
  point. Emitted only for a contact worth marking: a fall, a loose puck, or a man losing at least 0.3 balance, 4 rad/s of
  turn or 0.1 wind. Draw bodies from `state.contacts` and `state.bodies`; use the event to mark a moment.
- `hit`: still `result` (`landed`, `absorbed`, `bounced`) and `degree` (`bump`, `stagger`, `knockdown` for a landed hit,
  else null), now read from the contact's amounts. `contestId` is always -1. New `contact` (the record). `playerId` is
  the man finishing the check, whoever drove; `otherId` the man hit; `pos` is the point of contact, not the target's
  place. A hit is credited when a check's pair makes contact at an impulse of 220 or more. A missed hit has no event
  (as before).
- `turnover` and `takeaway`: `how` may be `'contact'` (the puck came off in a contact, or the carrier's grip ran out). A
  turnover from a contact with a man finishing a check, at hit strength, is `hit`; any other contact turnover is
  `contact`. A man who strips the puck and picks it up within 1 s of its coming loose has a `contact` takeaway watched.
- `engagement`: `kind` is `boxOut` or `tieUp` only. An engagement can end `released` when one of its men becomes the
  carrier.
- `contestStart` and `contestEnd` of kind `hit` no longer exist. `battle` events carry no `openIce`. A poke check's
  `contestEnd` result `beaten` stays.
- `outOfPlay` gains a case: a puck that comes down on the top of a net and comes to rest there is out of play, with
  `where: 'netting'` (the stoppage reason, drawn as a whistle with the puck on the net's top, not a goal).

## 3. What no longer happens

- Hit contests: no `contestStart` or `contestEnd` of kind `hit`, no `close`, `impact` or `recover` stage. A hit is a
  decision (`state.checks`) and a contact. No contest is started by a man finishing a check.
- `ride` and `lean` engagements: a pair pressed together now pushes and rubs (`push`, `pushA`, `pushB`) and wears the
  carrier's grip down. Only box-outs and tie-ups are engagements.
- Open-ice battles: no board battle starts away from the boards, so `data.openIce` and `battle.openIce` never appear.
  A carrier shields while skating (`carrierPlan.kind` `protect` is a moving shield) and the man pressing him plays his
  body.
- The poke check's `beaten` stage: a beaten checker loses a share of balance (a lunge) and the contest ends at once,
  with result `beaten`. The `beaten` stage remains a member of the types but is never entered; no 0.7 s of helplessness.
- `staggered`: `state.staggered` is always empty. A stagger is a low balance (`bodies[i].bal` below steady, `legs`
  `stumble`), not a timer. A stagger no longer cuts the target's speed to 0.6 or caps it.
- The hit's own knock (a push, a speed cut and a bounce reversal): the knock is the contact's `dvx`, `dvy`.

## 4. Changes that affect what a viewer draws, from Task 13 and after

- Avoidance: a man not going for another skates round him (`routeAroundMoving` in `bodies.ts`, for men moving or not,
  as `routeAroundDown` did for men down). Paths bend round other skaters without a contact; men no longer run into each
  other at 9 m/s off the puck.  A skater's heading can differ from his line to his target.
- Board battles on a carrier last under 1.4 s on average (the bar in `play.test.ts`; 1.38 s measured at the end of Task 13; a single battle still lasts at least 1.45 s, `board-battle.test.ts`). The owner accepted shorter battles: the stages are protect 0.3 s, arrive
  0.2 to 0.5 s, pin 0.6 to 1.2 s, dig rounds 0.4 to 0.5 s, resolve 0.15 s. Net-front rounds are 0.8 s with a 1.2 s effect.
- A puck that lands on a net's top netting lies there and the play stops with `outOfPlay` `where: 'netting'`; a puck
  coming down on a net never drops inside the frame.
- A carried puck goes round a net frame to its blade instead of sliding on one face of it, so it can pass round a post
  while the carrier is pressed behind the net.
- A carrier values the contact he sees coming (a fitted chance it lands, at about two thirds of the closing speed), so
  carriers turn away from a checker more and are knocked off the puck less when they see him.

## 5. Every meaning change, one line each with its commit

Short hashes are on `engine-contact-and-flow`; the subject is in `git show <hash>`.

- `eb836fd` (Task 3) New `bodies`, `contacts`, `checks`; optional `GoalieState.poseSince`; the `contact` event; `hit.detail.contact`; `how: 'contact'` on turnovers and takeaways (nothing produced them yet).
- `a3b8fb2` At a period's end, `contacts` and `checks` are emptied and each body's spin, jolt and grip reset (as at a whistle).
- `aa00e6f` (Task 4) `downT` is a reading of his balance, no longer a countdown; `state.staggered` is no longer written; a stagger is balance at most 0.3, with no speed cut or cap; `bodies[i].legs` is written every tick for men on the ice; a period's start gives every body its wind back.
- `ae3f628` (Task 5) Bodies that meet exchange momentum, turn and balance; `contact` events are emitted; a `hit` no longer changes either man's velocity itself (the contact does).
- `0317104`, `8c69146` The draw shifts each quantity's physical share rather than scaling both men; brushes and teammates under 6 m/s cost nothing but the knock; a man down loses no more balance and skaters steer round him; balance lost grows as the 1.5 power of the velocity change; a man hit from behind is braced less; the man who runs into a man down takes his own knock; `contact` events are recorded by their amounts.
- `0805076` (Task 6) A contact can knock the puck off the blade (grip runs out or he falls): `turnover` with how `contact` (or `hit`); `takeaway` may be `contact`; `contact` event `puckLoose` is set; `grip` drains in contact and is 1 at every pickup.
- `213281f`, `573db65` Grip lost depends on where the knock lands against the blade (the shield) and a registered checker is seen; a protecting carrier faces away from the man on him; `grip` also regathers between contacts; the stick-side and spin factors are gone from a contact's grip amount.
- `a36459d` (Task 7) No engagement of kind `ride` or `lean`; engagement events are box-outs and tie-ups only; `Contact.push` is written every touching tick (0 when not pushing); `Contact` gains `pushA`, `pushB`; an engagement may end `released`; men pressed together push, rub and wear the carrier's grip. A man's tie readers (shot spread and value, pass reception, tips, loose-puck reach) also read the push on him.
- `a12ce55` (Task 11) The poke check has no `beaten` stage (the result `beaten` stays); boards battles are shorter and net-front rounds 0.8 s.
- `987d859`, `169ff18`, `40684ce` (Task 8) `hit.contestId` is -1; `hit.result` and `degree` come from the contact; no `contestStart` or `contestEnd` of kind `hit`; the hit's `pos` is the point of contact; `hit.playerId` is the man finishing the check, whoever drove; `ContactRecord.check` means a check's pair met, and `checker` names him; a finished check delivers more balance loss and exposes the hitter; a contact turnover under hit strength is `contact`, not `hit`.
- `957652e`, `eb4fedb` (Task 9) No battle has `data.openIce` and no `battle` event has `openIce`; `carrierPlan.kind` `protect` is a moving shield, chosen only with an opponent within reach.
- `db84fff` A carried puck with a net frame between it and the blade goes round the frame's corner.
- `8feeb6f`, `b87ace0`, `856b6c6`, `ca105b0`, `7dfd071`, `250d41e`, `1e0f6bb` (Task 10) The carrier values each carry, the hold, the wrap and protect with the contact model's chance of keeping the puck (per option, with a fitted chance it lands, at a fitted closing speed); passes and shots carry no contact term; a pass's chance no longer falls with the passer's pressure; a pressured carry or wrap is valued by its base, its lane and the contact forecast only.
- Task 13 (`cd45f13`, `888ec6a`, `96fde7f`, `eff6e3e`) Men skate round each other; a puck on a net's top is out of play (`outOfPlay` `netting`); a puck whose path passed a blade over a net frame is taken where the tick left it; the re-tune of patience, shot accuracy, blocks, saves and getting up (final figures over 1,000 games: goals 2.47 a team, falls 11.8 a game).

## 6. Viewer tests expected red at this commit

From `npm -w apps/viewer run test` at `fc57530` plus the interface tests (8 failed of 211). Listed, not fixed: the viewer is parked.

- `src/operator.test.ts`: "camera operator > calm cameras > the broadcast camera itself: one fixed platform all period ..."
- `src/overlays/contact.test.ts`: "hits > a landed hit moves the target upper body away from the hitter at impact, and a downed target is on the ice then standing again when downT ends"
- `src/overlays/contact.test.ts`: "hits that show their weight and speed > the target is thrown further and goes down faster the more mass times speed the hit carries, and a lighter hitter recoils more"
- `src/overlays/faceoff-lineup.test.ts`: "faceoff line-up > seed 42: centres square to each other with blades by the dot ..."
- `src/overlays/faceoff-lineup.test.ts`: "faceoff line-up > seed 5: centres square to each other with blades by the dot ..."
- `src/overlays/goalie.test.ts`: "goalie saves > on a save the saving part is at the puck when it arrives"
- `src/puck-marker.test.ts`: "the puck marker and the held puck > in the scene: a thin ring on the ice under the puck ... the man who comes away with the puck from a battle has it under his blade, highlighted"
- `src/scene-seek.test.ts`: "seeking shows the moment as play would have > after a seek to a man who has been down a while, he is drawn down (hip low), not standing"

The two `contact.test.ts` failures and the `scene-seek` failure read `downT` and the hit contest; the faceoff failures
are the engine's known centres-within-10-degrees red (carried to the next round); the rest pinned old play. The picture
tests (`npm run test:picture`) were not run: every hash changes.

## 7. Known engine reds carried to the next round (not viewer tests)

Nine fast-suite engine tests are red at this commit by controller ruling: bench "tired legs are slower"; certainty-fast-jobs
forecheck passive; certainty-fast zoneEntry carry; options pressured-low shoot; play A1 bursts; play A3 pick cap; play A3
decisions; play icing seeds 1 to 16; faceoff centres within 10 degrees of square. The stored `spin` range check in `interface.test.ts` ("bodies stay in range all game") is green: the stored spin is clamped to ±8 after each tick's contacts (play-identical).

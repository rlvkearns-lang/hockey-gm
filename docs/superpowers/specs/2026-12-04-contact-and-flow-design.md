# Hockey GM sim: contact and flow design

Date: 2026-12-04
Status: written under the working agreement (`docs/superpowers/working-agreement.md`): building starts without waiting for approval and the owner reviews when he is back. The 3D viewer is parked (owner, 2026-12-04), so this round is built and watched in the engine, the numbers and the top-down debug view; the viewer part of this design is kept whole and waits in its own parked plan.

Lines marked **[my call]** are choices Claude made that the owner has not explicitly agreed to. Everything else came from the owner (`notes-engine-play.md`, last section) or is measured (`findings-contact-and-flow.md`, checked against the code at `771c052`).

## Intent

The owner watched the round-2 engine in 3D and said:

> "I think the players get into stick or puck battles a little too often with the player with the puck. the game comes to a standstill when they get into that animation. It should flow more freely, more physics. more body parts staggering in to each other, with not a engine that runs 'he was hit like x he needs hit animation 3 for that'. but a more physics based, one. something like if a player runs into the shoulder of a stronger player they might spin and loose the puck or get winded or whatever. there is a bit of cherry picking too."

Three things, then: play stops too often around the puck; contact is a pick from a short list instead of something physical; forwards hang up the ice. The numbers agree (seeds 1-8):

- The puck and the man with it are both nearly still 9.0% of live time, 324 s a game: 168 s in open ice, 116 s on the boards, 40 s at the net front. There are 233 open-ice battles a game on a carrier, each at least about 2.1 s when the puck is stripped, and 719 `ride` engagements that slow and hold him.
- A hit is one draw, then a pick of bump, stagger or knockdown with puck-loss chances 0.15, 0.5 and 1. Bodies that run into each other keep their speed; only engaged pairs exchange any momentum. Balance is an attribute, a fall is a timer, nothing is winded.
- With the other team's carrier in our half, one of our forwards is beyond the red line 30.4% of the time, in about 100 spells of 2 s or more a game, and in 89% of those his own target is beyond the red line.
- Box-score takeaways are 14.1 a team against a band of 4.42 to 8.22: the strips come from those battles.

## What this round delivers

1. One continuous contact model in the engine.
2. Flow: far less standstill, no battle that seats a carrier in open ice, and a carrier whose choices see contact as it will really go.
3. Forwards who cover from where the play is.
4. A recording of contact (amounts, line, point, balance) that a viewer can draw bodies from, and a top-down debug view that shows it now.
5. Guards and scorecard rows for all of it, and one re-tune.

## Rules that stay

- Deterministic: all randomness from the game's `Rng`, all transcendental maths through `dmath.ts` (`purity.test.ts`). Same seed, same game, in Node and the browser.
- All state is plain JSON inside `GameState` and a snapshot resumes exactly, including in the middle of a contact, a fall, a finished check and a drained grip (`resume.test.ts`).
- Parity: every contest chance goes through `winProb`, clamped to [0.1, 0.9]; every other chance is clamped to [0.03, 0.97]. Physics alone would let mass win every time; the draw keeps the stronger man from always winning.
- Nothing is scripted. No timer stops play or forces an outcome: a man is slow because he is off balance, down because his balance ran out, and up again because he has regained it.
- Valuation matches execution: whatever the carrier's valuation assumes about keeping the puck through contact is the same formula the contact uses, checked by measurement in the slow suite. No hidden term that suppresses shots or any other option.
- The public surface (`src/index.ts` and every type reachable from it) is additive. Old event fields are kept and filled from the new model, old types stay, and old state fields that go out of use stay in the shape, empty. The viewer and the debug app typecheck after every task.
- Performance: a game stays inside today's budget (`test/perf.test.ts`: CPU ratio against the reference workload within tolerance of its recorded baseline, best of five under 2.5 s).

## 1. One contact model

Replaces three things: the hit's degrees and stages (`contests/hit.ts`), the `ride` engagement's stop-and-hold with the `lean` engagement (`engagements.ts`, `bodies.ts hold`), and the open-ice board battle (`contests/board-battle.ts`, the `openIce` paths).

### State

Per skater, in a list beside the skaters, `state.bodies[i]` for `state.skaters[i]`, the way `state.plans[i]` is kept **[my call: the findings put four new fields on `SkaterState`; the standing rule since round 2 is no new required field there, because the viewer and debug app build typed skater literals]**:

| field | range | meaning |
|---|---|---|
| `bal` | 1 down to about -1 | balance reserve: 1 set and square, 0 falling |
| `spin` | rad/s, signed | turning he did not choose |
| `wind` | 0 to 1 | breath |
| `jolt` | {x, y} m/s | the last knock: the velocity change his last contact gave him, fading in about 0.3 s |
| `grip` | 0 to 1 | his hold on the puck while he carries it; 1 when he picks it up |
| `legs` | push, glide, brake, stumble, down | what his legs are doing this tick (for a viewer's gait) |

`state.contacts` lists the pairs of bodies touching now. Each holds the pair, the tick it began, the one draw `u` made when it began, the chance `p` it was drawn against, who drove into whom, the line and point of contact, the closing speed, the impulse, and the amounts each man took. `state.checks` lists hitters who have decided to finish a check and on whom.

### When two bodies meet

In the pair loop `bodies.ts resolveBodies` already runs. For a pair newly touching:

1. **Where it lands.** For each man, the angle between his facing and the direction to the other gives three continuous weights: front (chest), side (shoulder and hip), back; and whether it is on his stick side. No named zones.
2. **Brace**, 0 to 1 for each: he saw it (front weight), he has his balance (`bal`), he is not on one edge (how hard he is turning), and he meant it (he is finishing a check).
3. **One draw.** `p = winProb(edge)`: the edge is built as `hitChance` builds it today (the hitter's checking, strength and balance against the other man's balance, strength and poise; the momentum each brings; badges; the team's jump), plus brace and present balance. `u` is drawn once. The margin `p - u` scales every amount below: the man the draw favours takes each amount times `1 - K * margin`, the other times `1 + K * margin` **[my call: K about 0.6, so amounts run from about 0.4 to 1.6 of their physical size]**. Because `p` is clamped to [0.1, 0.9], the stronger man comes off worse at least one time in ten.
4. **Impulse.** `J = (1 + e) * closing * mA * mB / (mA + mB)` with real masses and a small restitution. It acts equally and oppositely on the two bodies: this is the momentum they exchange. What each man's edges hold of it (his brace and strength) goes into the ice, so a braced strong man is moved less than his mass alone says.
5. **Amounts**, each a continuous number, for each man:
   - **knocked off line**: his velocity changes along the line of contact;
   - **turned**: `spin` gained, most from a hit on the shoulder (side and front weights both large), none from dead centre; a glancing contact adds some from the sliding speed across the line;
   - **balance lost**: from his velocity change, most for a hit in the back, least for one on the chest he saw, less when braced, less for a high balance rating;
   - **wind lost**: from the impulse on chest or back above a threshold, cut by strength and fortitude;
   - **grip lost** (a carrier): from his velocity change, more on his stick side, more when spun.
6. **What follows is not picked.** A fall is `bal` at or below zero. A loose puck is `grip` at zero (and always when he falls). A stagger is a man with little balance: slow to accelerate and turn until it comes back. There is no second draw for the puck **[my call: the findings' sketch drew again for the puck and drew a threshold for sustained contact; one draw scaling every amount, grip included, is what the owner's "more physics" asks for and keeps one place where parity lives]**.

### While they stay together

No draw per tick. Each man pushes along the line of contact with a force from his strength and compete, times his balance, and only as far as he wants to go that way; the net force moves the pair. The man out-pushed loses a little balance each tick. Across the line they slide with light friction, so a man can roll off a check instead of being held (today's `hold` stops him sliding round). A carrier's `grip` runs down while an opponent pushes on him, faster on his stick side, at a rate scaled by the same one draw, and comes back when he is free. A pair that parts and meets again within half a second is the same contact with the same draw.

### The body between contacts (`skating.ts`)

- `spin` turns his facing and decays with his edges; his own steering works against it.
- `bal` comes back at a rate from his balance and agility: faster gliding, slower at speed, in a hard turn and while still lurching from a knock. Below a steadiness line **[my call: 0.6]** he accelerates, brakes and turns with a share of his usual strength; that is the stagger.
- At zero he goes down. Down, he slides to a stop and regains balance at his getting-up rate (balance, agility, energy, wind); he is up when it reaches the getting-up line **[my call: 0.35]**, and wobbly until it passes the steadiness line. `downT` stays in `SkaterState` for everything that reads it and becomes a reading, not a timer: the seconds until he is up at his present rate. Another knock while he is down or rising sets him back.
- `wind` comes back at a rate from stamina and fortitude; low wind caps his effort and his acceleration.
- `state.staggered` and its speed cap go out of use (the list stays, empty).

### A carrier in contact keeps playing

Nothing steers him. He skates through a check if his speed, mass and the draw let him; he is ridden off his line by a man out-pushing him; he spins off when the contact turns him and he keeps his feet; the puck comes off his blade when his grip runs out. His plan and his decisions go on through all of it.

- **Shielding (`protect`) becomes moving.** Today it is a near stop (speed cap 0.4, stepping 2 m off the nearest man). It becomes: keep the feet going, body between the man and the puck, at the speed his balance allows.
- **The checker finishes his check or uses his stick.** The defender who has the carrier no longer closes to 0.7 m to start a battle; he plays his gap, pokes (the poke check stays, 0.29 s, the carrier free) or finishes a check.
- **Hits are intent plus the contact.** The decision stays as it is (a man with the puck or just rid of it, within 1.8 m, closed on fast, one draw per hitter per 10 s against his habit and aggression). Having decided, he drives through the man, braced; the outcome is the contact above. A box-score hit is a finished check whose impulse passes a threshold. The `hit` event keeps `result`, `degree` and `contestId`, filled from the amounts (`degree`: knockdown if the man fell, stagger above a balance loss, else bump; `contestId` -1), and gains the contact itself.

### Seated battles, only where hockey has them

- **Pinned on the boards**: the board battle stays for a puck along the boards, shorter **[my call on the stage lengths]**: shielding 0.5 to 0.3 s, arriving 0.3-0.8 to 0.2-0.5 s, the least dig 1 to 0.5 s, the hand-over 0.3 to 0.15 s. Mean about 1.2 s (1.98 s today).
- **Net-front scrum**: the net-front battle's round goes from 1.2 s to 0.8 s **[my call]**. It never holds the puck.
- **Off the puck**: the `boxOut` and `tieUp` engagements stay (a defender tying up a stick, boxing a man out); they are the stick-and-position layer and keep their hold **[my call: the findings also keep them; the owner's complaint is the carrier, and "constantly tied up" was his earlier wish]**. Their bodies still meet through the same onset as everyone's.
- **The poke check's `beaten` stage** (0.7 s at half speed, a timer) becomes a balance cost to the checker who lunged and missed **[my call]**.

## 2. Flow

### What stops play today

Open-ice standstill (168 s a game) is three things in about equal parts: a carrier in a `ride` (52 s), a carrier shielding with nobody contesting him (42 s), and the open-ice battle (52 s). They are one loop: under pressure the valuation picks `protect`; the brain slows him to 0.4; the defender closes to 0.7 m; the battle starts; it cannot be shorter than its stages.

### Targets **[my call]**

| measure (seeds 1-8) | today | bar | why |
|---|---:|---:|---|
| standstill, open ice, share of live time | 4.67% | 1.6% or less | a cut of two thirds: the battle (52 s) goes entirely, and the ride and the shield stop being stops; what is left is a carrier pausing behind his net or at the point |
| standstill, boards | 3.22% | 2.5% or less | the battle's stages are about 40% shorter; a pin is still a pin |
| standstill, net front | 1.12% | 1.4% or less | not this round's target; it must not grow |
| standstill, all | 9.0% | 5.0% or less | the sum, with room |
| standstill spells of 1 s or more | 76 a game | 35 or less | the ones the eye catches |
| open-ice battles on a carrier | 233 a game | 0 | the kind no longer exists |
| carrier seated in a contest that steers him | about 5% | 2% or less | boards only |
| board battle on a carrier, mean length | 1.98 s | 1.4 s or less | |
| carrier standing (under 1 m/s) on `protect` with nobody within 1.5 m | 80 s a game | 20 s or less | the protect loop |
| carrier in open-ice contact at 2 m/s or more who never drops under 2 m/s | 68% | 72% or more | he keeps playing; not much higher, because real momentum now slows him |
| ... who stops (under 1 m/s) | 17% | 10% or less | |
| box-score takeaways | 14.1 a team | 4.42 to 8.22 | the existing band |

### The carrier's valuation sees contact honestly

This is the parked "how a pressed puck is valued" work. Today `protect` is valued with `openIceKeep` (the old battle's odds) and carries and passes under pressure with flat pressure terms. With the battle gone the valuation needs the new odds, or the carrier walks into contact he cannot win, or shields when he should move it.

- One function gives the amounts a contact would have before the draw (`rawContact`), and the resolver uses the same function. Because the draw is uniform and scales the amounts linearly, the chance that a carrier's grip survives a contact has a closed form: no sampling, a few flops.
- Each option of a pressed carrier (protect, each carry, each pass and the shot's release) is valued with his chance to still have the puck when it matters: through the contact about to land (the nearest opponent closing on him) and through the push he is already under (his grip, its drain, the time the option needs).
- The slow suite measures it: for carriers with a contact imminent, the valued keep chance against the share who kept it, in bands, within 0.06 or two standard errors.
- The two valuation checks parked at the end of round 2A are fitted in the same pass, because they are the same question: the pressured low-to-high pass (valued 0.544, realized 0.706) and the goal chance from 0 to 5 m (valued 0.094, realized 0.061).
- Takeaways should come into band from this and from the battle going. If they fall under it, a puck stripped in contact and picked up first by the man who stripped it counts as his takeaway **[my call: it is what an NHL scorer credits]**.

## 3. Cherry picking

Nobody is told to stay up. The covering forwards (`backcheckA`, `backcheckB`, `wingStrong`, `wingWeak`, `dzCentre`) follow a man wherever he is (`job-targets.ts cover`, `coverSpot`), and the man is often an opponent behind the play: a defenceman still in his own half, a trailer. Checked in the code: `coverSpot` puts the forward up to 5 m off the mark toward the puck with no limit on where that is, and `stickyMark` keeps the man.

The fix is the findings': a forward covers his man only from where the play is. After `coverSpot`, the spot is limited along the rink (in his own attack frame):

- own-zone jobs: no higher than a metre inside his own blue line. The winger meets his point man at the line and does not follow him up the ice;
- backcheck jobs: no higher than the puck plus a slack, and never beyond the red line once the puck is in his half **[my call: slack 4 m, not the findings' 8 m, and the red-line limit: with 8 m a backchecker's spot is still beyond the red line whenever the puck is within 8 m of it, which is the case being fixed]**.

He keeps the man as his mark and picks him up when the man arrives. The own-zone limit is the blue line, not the puck, so the box does not collapse and give up the points.

| measure (seeds 1-8) | today | bar |
|---|---:|---:|
| their carrier in our half: a forward of ours beyond the red line, share of that time | 30.4% | 12% or less |
| ... spells of 2 s or more | 102 a game | 25 or less |
| their carrier in our zone: a forward beyond the red line | 21.0% | 8% or less |
| their carrier below our circle tops: a forward beyond their last man | 4.6% | 3% or less |

It is not zero: a forward caught up ice at a turnover takes a second or two to get back, and that is hockey. Guarded on the other side: defencemen's attempts stay 12 to 20 a team (wingers who leave the points could give up more point shots), passes 600 to 900 a game, goals and attempts in band.

## 4. What the engine records, and how a viewer draws it

### Recorded

Playback re-steps the engine, so everything in `GameState` is there on every tick:

- `state.bodies[i]`: balance, spin, wind, the last knock, grip, and what his legs are doing;
- `state.contacts`: each pair touching, with its line (unit vector from the first man to the second), its point, closing speed, impulse, who drove, the draw's margin, each man's landing weights and amounts, and the push this tick;
- `state.checks`: who is finishing a check on whom;
- a `contact` event at the moment of a contact worth marking (impulse over a threshold, a fall, or a puck knocked loose) with the same record; the `hit` event carries it too.

Cheap extras the viewer asked for **[my call on which]**:

- **Gait**: `legs` (push, glide, brake, stumble, down) is written by `stepSkater` from branches it already takes. The viewer's own stride phase stays the viewer's; stepping it once per engine tick during recording is a viewer task.
- **Hit line**: the contact's line and point, above. The viewer no longer works a line out per frame.
- **Goalie pose start**: `GoalieState.poseSince` (optional), the tick his pose last changed.
- **Shot wind-ups are not in this round.** They change play (a lane can close between the choice and the release; blocks) and were carried to the penalties round with the block band.

### Drawn (parked with the viewer; design kept)

The viewer stops selecting a reaction and draws each body from the amounts, every frame:

- **lean**: the upper body tips along the last knock (`jolt`, in his body frame) and with lost balance (`1 - bal`);
- **twist**: shoulders against hips from `spin`;
- **stumble steps**: while `legs` is `stumble`, short uneven catch steps toward the side he is falling to, rate from how low `bal` is;
- **arms out**: both arms away from the body as `bal` drops under about 0.5, the stick hand letting the blade leave the ice under about 0.25;
- **winded**: slower, bent at the waist, while `wind` is low;
- **the fall**: when `bal` crosses zero he goes down along the contact's line, onto his back, side or front by where it landed; **getting up** follows `bal` rising to the getting-up line (one knee at about half of it), then the wobble until the steadiness line;
- **sustained contact**: two men lean into each other by the push; the one being out-pushed gives ground.

Because the amounts are continuous and differ with every contact, no two hits look the same. The viewer still decides nothing.

What goes: the degree table (`DEGREE_KNOCK`, `degreeKnock`, `degreeHold`), the hit overlay's reading of contest stages, the open-ice paths of `battles.ts`, the `ride` and `lean` reading of `engage.ts`.

Viewer tests to re-pin when it is picked up: `overlays/contact.test.ts` (hits and falls rewritten on the amounts; the poke cases stay), `overlays/engage.test.ts`, `overlays/battles.test.ts` and its picture test (no open-ice battle), the whole-period bounds, the picture hashes for seeds 5 and 42, the fall seek test, and the board-battle blind test (winner named right in 10 of 12).

### Shown now, in the debug view

The top-down view gets, per skater, a balance ring (full, draining, empty), a short arrow for the last knock, a mark for wind; per contact a line between the two with its thickness from the impulse; a fallen man as today; and the event list reads a contact in plain words ("spun", "knocked off the puck", "put down", "winded").

## 5. Guards and the scorecard

New rows (the scorecard, `scripts/nhl-reference.ts`, and guards in the fast or slow suite). The NHL publishes none of these; each is ours, with its reasoning in the row.

| row | bar |
|---|---|
| standstill share (all; open ice; boards; net front) | 5.0%; 1.6%; 2.5%; 1.4% or less |
| standstill spells of 1 s or more | 35 a game or less |
| open-ice battles | 0 |
| carrier seated in a steering contest | 2% of live time or less |
| carrier through open-ice contact (never under 2 m/s) | 72% or more; stopped 10% or less |
| contact outcomes are continuous | among finished checks, balance lost falls in at least 7 of 10 equal bins with 2% or more each and no bin over 35%; the same for speed knocked off line |
| the puck is not decided by a pick | by thirds of impulse on a carrier, the share who lose the puck rises from third to third, the lowest at least 3%, the highest at most 90% |
| the stronger man wins comparable contacts | 0.60 to 0.75 (comparable: both on their feet and braced, neither blindsided, impulse over the hit threshold; stronger: at least 8 points more of strength, balance and mass; wins: lost less balance) |
| style parity for contacts | no style over 0.75 against another (pairs with 150 or more), with the existing board, net-front and engagement checks |
| falls from contact | 6 to 16 a game, both teams (about 11 today); under 10% of falls within 1 s and 3 m of another (no pile-ups) |
| time down per fall | 0.4 to 2.5 s, every fall |
| cherry picking (their carrier in our half; in our zone; spells) | 12% or less; 8% or less; 25 a game or less |
| takeaways | 4.42 to 8.22 a team (existing band, now met) |
| valued keep through contact against realized | within 0.06 or two standard errors, in each band |

Every band on the round-2A scorecard must still hold: goals 2.40 to 2.60, shots 28 to 31, attempts 55 to 62, save percentage .915 to .920, hits 20 to 25 a team, blocks 8 to 12, giveaways 3.52 to 6.54, faceoffs 50 to 68, the 76 beating the 66 in 0.70 to 0.80, and the rest.

Existing guards that will move, each named in its task:

- "30% to 70% of landed hits put the man down" becomes 10% to 35% **[my call]**: with degrees gone a fall is balance running out, and most finished checks in hockey do not put a man down (about 11 falls in about 46 hits);
- "250 to 1,650 engagements a game" becomes 250 to 900 (`boxOut` and `tieUp` only; about 530 today);
- "some pair is engaged in over 30% of live time" and "opponents in contact for over 0.3 s are engaged in over 80% of cases" count a sustained contact as well as an engagement;
- "a protecting carrier is engaged within 3 s" counts a contact, a poke or a battle;
- the battle measures (winner comes away, no winner) are read on boards battles only, bars unchanged;
- the box-score takeaway check goes green and the scorecard's "known out of band" mark on takeaways is removed;
- `test/contests/hit.test.ts`, `test/engagements.test.ts`, `test/bodies.test.ts` are rewritten; `test/contests/open-ice-battle.test.ts` is deleted;
- the golden fingerprints are re-pinned by every task that changes play, and the perf baseline is re-recorded once at the end.

## 6. What pays for it

Removed: the open-ice trigger asked of every free skater every tick; the hit contest's trigger scan, its three stages and its two extra draws; the `ride` and `lean` draws and their `hold`; the stagger list's filter; `openIceKeep`'s scan in the valuation. Added: a few flops per skater per tick for the body, a contact onset a few times a second (a few dozen flops, one draw, two `datan2`), the push for pairs touching. `contestTick` is 16.3% of engine time today and `engagementTick` 3.1%; the resolver runs inside a pair loop that already exists.

Bar **[my call, from the findings]**: before the re-tune, five games' CPU ratio is at most 3% over the same run's reading of the commit before this round; the standing test (within tolerance of the recorded baseline, best of five under 2.5 s) stays green throughout; the baseline is re-recorded at the end.

## 7. Out of scope, and the seams left for it

- **Penalties.** Nothing is called. The contact record already holds what a referee would judge: where it landed (a hit in the back), how far from the boards (boarding), the driver's speed and run (charging), whether the man had the puck or how long since he let it go (interference, a late hit), and the impulse. The penalties round reads it.
- **Injuries and stingers.** Nothing is hurt. The same record is the mechanism the injury notes ask for (kind of contact, how hard, where on the body, how near the boards, whether he fell), and wind lost is the stinger's start.
- **Shot wind-ups, blocks to the NHL's 14.5, net-front offence, getting open**: carried to the penalties round as before.
- **Tactics balance and the two tactic reds** (cycle low support, pressure chase behind the net): not touched; they stay parked for the penalties round.
- **The one untraced puck jump** (one in 300 games): the guard stays at zero. Open-ice battle hand-overs go away with the battle; if a jump still shows in the re-tune's 1,000 games it is traced there and named.
- **The 3D viewer**: parked; its tasks are in `docs/superpowers/plans/2026-12-04-contact-and-flow-viewer.md`.
- **Scrums after whistles, fights, game temperature**: round 3.

## How it is built **[my call throughout]**

- On the branch `engine-contact-and-flow`, inside `packages/engine`, with `apps/debug` edited where its typecheck or tests need it and for the contact drawing. Nothing under `apps/viewer` is edited; its typecheck must pass; its tests that pin old play go red and are listed.
- Order: measures first (today's numbers as the baseline), then cherry picking (small and separate), then state, body, onset, the puck, sustained contact, hits, the open-ice battle and the shield, the valuation, the shorter seated battles, the debug view, one re-tune, and a close-out with the list of changes for the viewer.
- Tuning before the re-tune only so each task's own tests pass; totals are tuned once.

## Success checks

- The owner watches a game (top-down now, 3D later) and play does not stop around the puck in open ice; a man with the puck who is hit skates through, is knocked off line, spins off, loses it or goes down, and it differs every time.
- He does not see a forward gliding at the red line while his team defends.
- The scorecard holds every round-2A band, and takeaways are in band.
- The stronger man wins most contacts and not all.

## Risks

- **Everything moves at once.** Turnovers, possession, shots and hits all shift. One re-tune, the measures first, guard rails between.
- **Feedback loops.** Low balance makes a man slow, slow men get run into, men fall in piles; spin can fight steering. Damping, caps, and the pile-up and falls guards.
- **Parity.** Mass wins unless the draw scales the amounts; the comparable-contacts guard and the style check.
- **The carrier's mind.** If the valuation and the contact disagree he walks into contact or freezes; one shared function and the slow-suite check.
- **A carrier nobody can dispossess.** The slot case parked from round 2A (15 s shielding, surrounded): the push that drains his grip is the way to win that puck; the 15 s no-touch guard stays where it is.
- **The viewer falls behind.** Accepted: it is parked. The surface stays additive so it compiles; its tests are re-pinned when it is picked up.

## Left to the builder

The exact weights and constants of the landing, brace, impulse and amount formulas, the push forces and drain rates, recovery rates, the hit threshold, how the moving shield picks its direction, file layout inside the new module, and test tooling.

# Working notes: how the hockey should look (owner feedback on the engine)

Not a design yet. Lines marked **[my call]** are Claude's proposals the owner has not agreed to.

## After the first watchable game, top-down debug view (owner, 2026-11-23)

- "Looks pretty good so far."
- Wants more cycling of the puck in the offensive zone.
- Wants dump and chase, depending on the coach's style and the players' styles.
- Wants point shots and tips (deflections in front).

Proposed shape **[my call]**:

- Team tactics become a real input (the spec already reserves "coach tactics"): zone entry (carry in / dump and chase / mixed), offensive-zone style (cycle low / shoot from the point / rush), forecheck pressure. A coach has preferences; the players on the ice bend them (a line of grinders dumps and cycles, a skilled line carries in).
- Cycle: forwards hold the puck along the boards below the circles, pass low to high and back, and wait for a lane, rather than shooting at the first chance.
- Point shots: defencemen at the blue line shoot through traffic; forwards go to the net front for them.
- Tips: a net-front forward can deflect a point shot (hand-eye from existing attributes), which changes its path and is harder to save; screens already exist.
- Known from the build: defencemen rarely skate backwards facing the puck; to be fixed.

Order (owner agreed, 2026-11-23): the 3D viewer is built first, on the engine's current style of play. Tactics, cycling, dump and chase, point shots and tips go into the next round of engine work with penalties and power plays, and the totals are re-tuned once after that.

## Injuries that match what was seen (owner, 2026-11-23)

- The injury should fit the play: a player boarded head first likely has a concussion, not a broken toe; a player who falls awkwardly on his foot might have a knee injury.

Proposed shape **[my call, not yet agreed]** (belongs to stage 1 step 3, injuries):

- The engine decides the mechanism first, from facts it already has: what kind of contact (open-ice hit, hit into the boards, blocked shot, awkward fall, puck or stick to the face, fight), how hard (speed and weight), where on the body, and how far from the boards.
- The body part and kind of injury are drawn from what that mechanism can cause (boarding: head, neck, shoulder; blocked shot: foot, ankle, hand; awkward fall or knee-on-knee: knee, ankle; and so on), with durability (high is good: a durable player is hurt less often and less badly) and luck deciding whether and how bad.
- The injury event carries the mechanism and body part, so the viewer animates that exact thing (the head-first fall into the boards, the player hobbling off on one leg, the trainer coming out) and the replay shows it. The cosmetic layer shows what the engine decided, so what is seen always matches what happened.
- Severity is not known at once: "left the game, upper body" first, then a diagnosis later from the medical staff, which ties into the people layer (playing hurt, coming back too early).

## Pain without injury, and players learning from it (owner, 2026-11-23; owner unsure)

- A player blocks a shot, is not injured but it visibly hurt; afterwards he might hesitate to block the same kind of shot. The owner floated this and was not sure.

Proposed shape **[my call, not yet agreed]**:

- "Stingers": contact that hurts without injuring. Shown in the viewer (shaking a hand out, slow to get up, a grimace to the bench), no time missed.
- A short-lived hesitation afterwards, sized by personality: a high-fortitude, high-compete player shrugs it off and blocks the next one; a timid one shies away for the rest of the game or a few games. It fades.
- Kept small on purpose: it shades the odds of attempting a block or going into a corner, never removes them, and stays within the parity rule.
- Longer term, the same idea covers a player coming back from a real injury who is tentative at first (already implied by the injury note).
- Owner agreed to the stinger shape above, kept small (2026-11-23).

## Player types that combine (owner, 2026-11-23)

- The owner wants types to combine, as in his original examples. His example: a heavy hitter who is also an elite shooter is a "sniping power forward".
- Current engine list (starting point, owner has seen it): forwards Sniper, Playmaker, Power Forward, Two-Way Forward, Speedster, Grinder, Enforcer; defencemen Offensive, Defensive, Two-Way; one Goalie type. Sub-types are currently labels only.

Proposed shape **[my call, not yet agreed]**:

- Every skater has a primary style and an optional secondary style from the same list for his position group. He is named secondary-then-primary: "Sniping Power Forward", "Playmaking Speedster", "Two-Way Sniper", "Physical Offensive Defenceman". No secondary means a pure type.
- The primary is what he is first; the secondary is a real lean. His habits (shoot, pass, carry, dump, hit, forecheck, go to the net, join the rush) are a blend weighted toward the primary, roughly two thirds to one third, and a generated player's attributes are nudged by both.
- The label describes the player rather than dictating him: it is worked out from his attributes and habits. It can therefore change over a career (a speedster who loses a step becomes a playmaker; a young grinder who develops a shot becomes a sniping grinder), and real players get theirs from their ratings, with a manual override.
- The old sub-types become traits: small specific habits a player may have a few of (one-timer, net-front presence, agitator, shot blocker, penalty killer, breakaway threat, puck-mover, stay-at-home). Traits change particular decisions, not the overall blend.
- Goalies get their own styles (butterfly, hybrid, stand-up or athletic, positional) and traits (puck handler, rebound control, big-game) when goalie play is deepened.
- Belongs with engine round 2, where tactics and habits are being reworked anyway.

- Owner agreed (2026-11-23) to primary + secondary + traits. Add a shutdown forward type if it is different enough from two-way (Claude's call: yes, see below).
- Owner wants traits shown as badges on the player. His examples: shot blocker, heavy slapshot, one-timer, a speed one, "and more". He specifically wants an agitator badge that is independent of the enforcer type: a skilled player who gets under the other team's skin.

Proposed shape **[my call]**:

- New forward style, Shutdown Forward: defence first, sent out against the other team's best line, wins his matchup rather than the scoresheet. Different from Two-Way (good at both ends) and Grinder (energy and forecheck).
- Badges are traits the player has earned by being clearly good at one specific thing; most players have none to three, stars a few more. Each has a real, small effect in the engine and an icon on the card.
- Starting list. Shooting: Heavy Slapshot, One-Timer, Quick Release, Net-Front Finisher. Skating: Burner (straight-line speed), Elusive (edges and agility), Tireless. Puck: Playmaker's Vision, Stickhandler, Breakout Passer. Defending: Shot Blocker, Stick Checker, Big Hitter, Shutdown. Battles: Board Battler, Net-Front Presence, Faceoff Specialist. Mental: Clutch, Cool Head, Leader. Edge: Agitator, Fighter. Goalies: Puck Handler, Rebound Control, Glove Hand, Big-Game.
- Agitator: any type can have it. He provokes: opponents near him are more likely to take a retaliation penalty or lose focus, by their own discipline and poise; he draws penalties and sometimes takes one himself. Opposing players and fans dislike him, his own room and fans tend to love him (people layer). Needs penalties, so it arrives with engine round 2.
- Badges can be gained and lost over a career (a Burner slows down; a young player earns Shot Blocker), and a scout may see a badge coming in a prospect.
- Owner agreed to the Shutdown Forward, the badge list and the agitator shape above (2026-11-23).

## Moments, standing up for teammates, and games that heat up (owner, 2026-11-23)

- Special moments shown on the ice: a rookie's solo lap in warm-up before his first game; a rookie's first goal getting a big celebration with the whole team rushing to him.
- A rookie (or star) takes a hit, his team does not like it, and someone immediately drops the gloves.
- A game gets scrappier as it goes on.

Proposed shape **[my call]**:

- Moments: the engine marks milestones on its events (first game, first goal, hat trick, a milestone goal or point, a goalie's first win or a shutout, a last game). The viewer plays a matching celebration and the director gives it a replay; the result carries it to the league and people layers (a first goal is remembered by the player and fans).
- Game temperature: a number each game carries, starting from the rivalry and recent history between the teams, rising with big hits, hits on stars or rookies, scrums, a lopsided score late, agitators, and cheap shots, and cooling with time and with whistles going one team's way. Higher temperature means more hitting, more scrums after whistles, more retaliation penalties and more fights.
- Standing up for a teammate: after a heavy or questionable hit, teammates on the ice may respond, by their own personality (aggression, fighting, leadership, friendship with the man who was hit) and by who was hit (a rookie, a star, the goalie). The response ranges from a shove and a scrum to a fight. A team that never responds, or a player who does, is noticed by the room (people layer).
- All of this belongs with engine round 3 (scrums and fights), and uses penalties from round 2.
- Owner agreed to the moments, game temperature and standing-up-for-teammates shapes above (2026-11-23).

## Coaching during a game (owner, 2026-11-23)

- Optional. The default is automatic: the coach changes lines and pulls the goalie. The player can choose to step in: send out particular lines, and pull or switch the goalie whenever he likes.

Consequences and proposed shape **[my call]**:

- A game becomes seed + setup + a timed list of bench commands. With no commands it is exactly today's game. The engine gains a command input (next line out, line matching, pull or swap the goalie, later a timeout), applied at a given tick, in engine round 2 with tactics.
- The viewer currently plays the whole game ahead of time. With coaching it still does, until the player gives a command; then the game is re-run from that moment with the command added, which is fast and exact because the engine can resume from a snapshot. Replays and seeking keep working.
- Commands take effect the way they would on a real bench: at the next change or whistle, not instantly.
- It interacts with the line-up setting: under "coach decides", stepping in overrules the coach and he notices; under full manual control there is no cost.
- Friends league: a game between two human GMs is simmed once for both, so live coaching there needs both online together (the watch-party case) or is switched off; to settle when that stage is designed.

## Seen in 3D: players do not commit (Claude, 2026-11-23, for engine round 2)

- On a 3D body the engine's motion looks busy: a skater's style changes about every 0.8 s, "stops" only brake to a jog before he turns away, backward skating reaches 7 m/s, and sprints last under a second (about 5% of skating time) because players trim speed or turn almost as soon as they reach top speed. The engine re-decides where to go five times a second and brakes as hard as it accelerates.
- Proposed **[my call]**: in engine round 2, players commit to a direction and a speed for longer (re-decide less often unless something changes, coast and glide more, brake less hard, hold speed through the neutral zone on a rush), followed by the re-tune that round already needs. The owner judges how much it matters after watching a whole game in 3D.

- Correction from the viewer's final review (2026-11-23), checked against the engine source: only the puck carrier re-decides every 0.2 s. Every other skater is given a new target every tick (job assignment runs each live tick and targets are relative to the puck), team phase flips with no hysteresis, and there is no coasting: easing off is braking as hard as he can accelerate. Most jobs also cap speed at 0.8 to 0.9 of top speed, so those skaters can never sprint. Skaters are near top speed under 10% of the time, in runs of about 0.6 s.
- For engine round 2 **[my call]**: hold a job and its target for a while (hysteresis on team phase; re-issue a target only when it has moved enough or after a minimum time); do not ease off toward a moving target; turn by carving rather than shedding speed; separate gentle coasting from hard braking; review the role speed caps. Put the carried puck on the stick blade (forward and to the shooting side) and re-tune pokes, shot origins and net clipping. Read a goalie's catching hand from the player; add to save and goal events where the puck crossed (offset from the goalie and height) so the viewer can put the glove on the puck. All of this needs the re-tune that round already plans.
- Also for engine round 2 (seen by the viewer, 2026-11-23): winning a loose-puck race teleports the puck up to about 4 m to the winner in one tick; it should travel there.

## Owner's feedback after watching a full game in 3D (2026-11-24)

"Looks promising so far." He agrees with the engine habits already noted. His own observations:

- He cannot really tell a goal from a save.
- Faceoffs look a bit odd: players are not facing the right way.
- Some decisions are odd: a player on a breakaway passes back to the point.
- A lot of diagonal passes back to the point that the defenceman cannot collect, which then go offside (the puck leaves the zone).
- Not many shot attempts, and no rebounds.

What follows **[my call]**:

- Viewer (milestone 4, with a first step now): a goal must be unmistakable: the red goal light behind the net, the horn's visual equivalent (a flash on the score bug and the scoring team's name), the play holding for a beat, the celebration, then the replay. A save needs its own read: the puck visibly stopped, caught or kicked out.
- Viewer or engine: faceoff alignment. Centres square to each other over the dot, wingers lined up on the circle facing the dot, defencemen behind; check what the engine gives during faceoff setup and fix the facing where it is the engine's.
- Engine round 2, decisions with the puck: a player with a clear path to the net attacks it and shoots (a breakaway never passes backward); passes back to the point are chosen only when the defenceman can receive them inside the zone, are aimed to arrive on his stick with the right weight, and the defenceman moves to keep the puck in at the line; forwards under pressure down low cycle or shoot rather than throwing it blind to the point.
- Engine round 2, shot volume and rebounds: more shot attempts from scoring areas and from the point with traffic; saves that leave rebounds in front (by the goalie's rebound control and the shot), attackers who go to the net for them, and second and third chances. The step-1 calibration counted shots on goal at about 29 per team, but attempts, rebounds and sustained pressure are what make it look like hockey.
- These join the earlier engine round 2 list (players committing to a direction and speed, coasting, the puck on the blade, defencemen shooting, passes relative to facing, goalies' catching hand and facing after a save).

## Board battles: the winner rarely comes away with the puck (found by the viewer, 2026-11-24)

- The owner's first request for this project was to see how a puck battle is won "instead of one player just getting the puck and skating away". The viewer now shows pins, digs and supporters, and a blind reader can tell a pin from a scramble (11 of 12). It cannot reliably show who won (7 of 12), because of what the engine does with the puck.
- Measured on a full game (seed 5): 154 board battles; 74 decided by a pin, a stick, support or a scramble. Of those, 23 leave the puck loose and 51 give it to someone, and in 49 of the 51 that someone is the winner's supporting player, not the man who won the battle (the engine hands a won puck to the supporter whenever there is one). Another 26 to 29 battles a game end "released" with no winner, and 47 to 54 are the carrier simply shielding it.
- Also seen: both teams' supporters stand on the same spot 2 m straight out from the scrum; after some pinned wins the puck lies at the loser's feet; a stick winner stays on the boards; at the net front the defender is steered goal-side of the puck, so he is often beside or in front of the attacker.
- For engine round 2 **[my call]**, a headline item: the man who wins a board battle comes away with the puck most of the time; a supporter takes it mainly when the win is by support, with a visible pass or pick-up; fewer battles end with no winner; supporters stand on their own team's side of the scrum; net-front defenders play between the attacker and the net. Then re-run the viewer's blind test (target: winner right in 10 of 12).
- Also from the viewer's contact and save work: every landed hit puts the target down whatever the weights (a landed hit should sometimes only stagger a much heavier man); skaters can pass through their own goalie (no collision); the poke checker is often standing on the puck; a blocked shot turns back 1 to 2 m short of the blocker; after a frozen save or a goal the goalie turns to face the stopped puck behind him; left and right are mirrored between the engine's convention and the picture (goalies' glove side, skaters' shooting side).

- Owner after milestone 3 (2026-11-24): a few players stand around too much and puck-watch. For engine round 2: players away from the puck should have something to do: get open for a pass, cover a man, fill a lane, go to the net, change; not stand and face the puck.

- Owner (2026-11-24, after the calmer-camera page): nobody really goes into "Gretzky's office" (behind the net); players without the puck just stand around and do not try to get open; opposing players do the same and do not try to block passing lanes. For engine round 2 Part A: behind the net becomes a real place to play from (carry or cycle the puck there, set up, pass out front, wrap around); attackers without the puck move to get open; defenders without the puck put their body or stick in the passing lanes, not only on their man.

- Owner (2026-11-24): "in the NHL players are always battling for position or puck, constantly being tied up or pushed around; here sometimes players just bounce around each other." For engine round 2 Part A: contact between opponents is engagement, not a bounce: tie-ups, box-outs, leaning and shoving for position away from the puck as well as on it.

## Real-world scale (owner, 2026-11-24)

The owner asked whether real NHL measurements can go into the engine: the rink to real size, everything to scale, real skating speed (McDavid at about 24 mph), real puck speed on a slapshot.

- Already true: the engine is in metres, seconds and kilograms; the rink is a real 200 x 85 ft sheet with lines, dots, crease and net at real distances; players have real heights and weights.
- Not true yet (checked in tuning.ts): top skating speed runs 7.6 to 9.2 m/s (17 to 20.6 mph) against roughly 20 to 25 mph in the NHL; shot speed is 29 to 39 m/s (65 to 87 mph) for every shot type, against wrist shots of roughly 70 to 90 mph and slapshots of 90 to 100+ mph. NHL figures here are from memory and need checking.
- **[my call]** Re-tune A (Task 14) moves skating and shot speeds to real values (top speed by rating spanning about 20 to 24.5 mph; shot speed by shot type and shooting power), adds them to the NHL scorecard (top speed, bursts over 20 and 22 mph per game, shot speeds), and re-balances the totals.
- **[my call]** League stage: the real-roster importer sets each player's speed and shot power from the NHL's published tracking data (top speed, hardest shot) where available, so a real player's engine top speed equals his measured one. Needs the stats hosts reachable or the data supplied.

## Referees, challenges and special-teams control (owner, 2026-11-24)

- Referees: normal, fixed strictness (about the NHL's rate of power plays); no referee crews with different standards.
- Missed and bad calls: "absolutely". Refs sometimes miss an obvious one or make a soft call.
- Coach's challenge and video review: "yes absolutely, if possible".
- Power-play and penalty-kill units: the same three levels as line-ups (coach decides by default; the GM can ask; the GM can set them himself).
- Goalies: the same as line-ups. The default is that the coach chooses the rotation, who starts, and when to pull or swap a goalie.

Proposed shape **[my call]**:

- Missed and bad calls: every infraction the engine produces is real; the referee then sees it or not (a chance by how obvious it was, how far from the puck, and how many players screened it). A small share of calls are soft: contact that was not an infraction gets called. Missed and soft calls are marked in the event so the viewer's replay, the post-game and the media layer can use them ("the hook on the winning goal went uncalled"). Rates are tuned so they are noticed a few times a season per team, not every night, and they do not favour either team.
- Coach's challenge: for offside on a goal and goalie interference on a goal, as in the NHL (a failed challenge is a minor penalty for delay of game). The engine already knows the truth: whether the entry before the goal was really offside (a missed offside can now happen, within a small margin at the line) and whether a skater impeded the goalie. The coach challenges by his own judgement of how clear it was and how much the goal matters; under manual control the GM gets a short prompt with the replay. Video review of whether the puck crossed the line, high sticks and kicked-in goals is automatic.
- Goalie management: workload (a starter tires over a heavy schedule and back-to-backs), form streaks, the coach's choice of starter by form, opponent and rest, and pulling a goalie having a bad night; the GM's three levels apply.
- All of this belongs to engine round 2 Part B (penalties) except goalie workload over a schedule, which needs the league stage.

## After watching the round-2 engine in 3D (owner, 2026-12-04)

The owner's words: "I think the players get into stick or puck battles a little too often with the player with the puck. the game comes to a standstill when they get into that animation. It should flow more freely, more physics. more body parts staggering in to each other, with not a engine that runs 'he was hit like x he needs hit animation 3 for that'. but a more physics based, one. something like if a player runs into the shoulder of a stronger player they might spin and loose the puck or get winded or whatever. there is a bit of cherry picking too."

- Too many battles on the puck carrier, and play stops while they run. Matches the numbers: about 420 battles a game (230 in open ice), 1,640 engagements, takeaways at twice the NHL's.
- Contact should be physical and continuous, not a pick from a short list of outcomes (bump / stagger / knockdown) with a matching animation. What happens should follow from who ran into whom, how fast, where on the body, and how strong and balanced each is: a spin, a stumble, the puck coming loose, being winded.
- Cherry picking: players hanging up the ice instead of coming back.

Proposed shape **[my call, not yet agreed]**:

- Contact becomes one continuous model in the engine: each body has mass, velocity, a facing and a balance reserve; a collision is resolved from closing speed, angle, where it lands (shoulder, chest, hip, back, stick), and each man's strength and balance, and produces amounts (how far each is knocked off line, how much he turns, how much balance he loses, whether the puck stays on his blade, wind lost) rather than a named outcome. A fall is balance reaching zero. Still deterministic, still parity-clamped.
- A carrier in contact keeps playing: he can skate through a check, spin off it, or lose the puck off his blade; nobody stops to "have a battle" in open ice. The seated battle stays only where hockey has it (pinned on the boards, a scrum in front of the net), and is shorter.
- The viewer draws bodies from those amounts (lean, twist, stumble steps, arms out for balance) instead of choosing an animation, so no two hits look the same.
- Cherry picking: measure forwards staying beyond the other team's defence while their own team defends; forwards get a backcheck job with a man to pick up.
- Order **[my call]**: this goes before penalties and special teams, because it is what the owner sees first when he watches.

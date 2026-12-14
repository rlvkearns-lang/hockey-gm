# Working agreement with the owner

Agreed with the owner on 2026-11-23.

## Keep building, stop only at the risky points

- Work continues while the owner is away. Each stage's design is written from the notes in `docs/superpowers/specs/notes-*.md`, with Claude's own choices marked **[my call]**, and building starts without waiting for approval. The owner reads designs and looks at results when he is back; anything he dislikes is reworked.
- Stop and wait for the owner at:
  - the 3D skating test (one skater striding, gliding, stopping, turning and skating backwards on the real engine), before anything else in the 3D viewer is built on it;
  - anything that cannot be undone: merging into `main`, deleting branches or files that are not Claude's own scratch, publishing anything outside the owner's private links.
- Before making anything a person will see or deal with in the game, and again before handing it over, read `docs/superpowers/the-point.md` and the notes it comes from, and ask its question: how does this reflect the main point of the game, which is human, not scripted generic things or caricatures (the owner, 2026-12-14). Every design starts from it; every builder and reviewer is given it; a review that does not answer the question is not finished.
- Never create a pull request unless the owner asks.
- The owner has invited push-back: say so when an idea is expensive or conflicts with an earlier decision; ideas judged weak can be parked quietly in the notes.

## Order of work

Updated 2026-11-24 after the owner watched a full game in 3D and agreed this order.

1. Done: the engine's first step (merged to `main`), and viewer milestones 1 and 2 (skating test; the whole game on the ice).
2. Now: viewer milestone 3 (passes, shots, saves, hits, board battles), plus a task making goals unmistakable and faceoffs line up.
3. Next: engine round 2, led by how the players play: decisions with the puck (a breakaway attacks the net; passes to the point only when the defenceman can take them), shot volume and rebounds, committing to a direction and coasting, defencemen shooting, the puck on the blade, goalies' catching hand, tactics, cycling, dump and chase, point shots and tips; then penalties, power plays, pulled goalie; with one re-tune. See `docs/superpowers/specs/notes-engine-play.md`.
4. Then: viewer milestone 4 (auto director, replays, on-screen information, pre-game, intermission and post-game) and milestone 5 (player card).
5. Then: engine round 3 (injuries that match the play, stingers, overtime, shootout, scrums, fights, game temperature).
6. Then: league, GM job, people, friends league.

## Where things are recorded

- Owner decisions and proposals: `docs/superpowers/specs/notes-*.md`.
- Approved designs: `docs/superpowers/specs/`. Plans: `docs/superpowers/plans/`.
- Build progress for a running plan: the git-ignored ledger under `.superpowers/sdd/`, plus `git log`.
- A scheduled task wakes the build session every three hours to carry on.

## Auto-run paused (owner, 2026-11-25)

The owner asked to stop the automatic running: it was using his credits too quickly. The scheduled check-in "Keep building hockey-gm" is switched off (not deleted). Nothing is built or reviewed unless he asks in the conversation. When he does ask, do the one step he asks for, on the cheapest model that can do it well, and say roughly how large the next step is before starting anything long.

Where things stand: engine round 2 Part A is built on the branch `engine-round-2` (all tasks done, fast tests green, NHL scorecard 44 of 44 in band on 1,000 games). Not yet done: the final whole-branch review and its fixes, merging into `main`, and rebuilding the 3D watch page on the new engine. Open items parked for that review are in the build ledger and in `docs/superpowers/reviews/engine-scorecard-round-2a.md`.

Update (owner, 2026-12-03): "you can make the cost higher, I've got more credits." The scheduled auto-run stays off ("don't start auto run"), but work inside the conversation no longer needs to be minimal: use the model that does the job best, finish each step properly, and carry on from one step to the next while he is in the conversation. Still stop for anything irreversible (merging into `main`, deleting).

## 3D viewer parked (owner, 2026-12-04)

The owner asked to move on from the 3D viewer for now and work on the sim and the game itself; the viewer is picked up again later. Order from here **[my call, told to the owner]**: (1) contact and flow in the engine only (fewer standstills, physical contact, cherry picking), watched through the top-down view and the numbers; (2) penalties and special teams, overtime and shootout, because a league's standings and scoring need them; (3) the league; (4) the GM job; then people and the friends league. Viewer work waiting: drawing the new contact, milestones 4 and 5.

## Play sooner, with the real league (owner, 2026-12-05)

The owner: "I guess I want to play sooner. You don't have to work on the viewer if the simulation is good. Like if you take a few players and sim a season or two and it looks like NHL numbers, that's what I want." He also asked for a faster sim, the real NHL teams and players, their most recent contracts, trades and traded picks, an option to restart the season, an expansion-team start with an expansion draft, and some attribute changes. On test bars that disagree: "Whatever is closer to NHL numbers."

Order from here **[my call, told to the owner]**:

1. Finish the contact-and-flow round (re-tune, close-out, whole-branch review), then ask before merging into `main`.
2. Attributes: shooting split into wrist-shot accuracy and power and slap-shot accuracy and power (snap shots and backhands read the wrist ratings, one-timers the slap ratings); a new hand-eye attribute (taking hard passes, tips, one-timer contact, pucks in the air); injury proneness renamed durability, high is good; a Tip badge. Done before the real players are rated, so the ratings are made for the final list.
3. Penalties, power plays, overtime and shootout, kept lean, with the re-tune they need. That re-tune starts with the goal-chance refit held over from contact and flow (V.goal x0.82 and the shot-distance scale, which break the slot-patience unit bar), and looks at breakaway frequency, a backchecking answer to cherry picking, and pulling a goalie on a bad night.
4. A playable season: the 32 real clubs and rosters, ratings worked out from real stats (per-minute rates, ranked within position, small samples pulled to the average, checked by simulating and comparing stat lines), an overall from a position- and style-weighted mean; schedule, standings, playoffs, player and team stat lines; a scorecard against real NHL season numbers; run one team (lines, sim a day, a week, the rest of the season, box scores); a plain tables-and-text page with the top-down view for any one game; a new-game button that returns to the snapshot. Schedule and standings take 33 teams from the start. Games run side by side on all cores; then profile the engine.
5. The GM job: trades, the draft, contracts and the cap, on the real contracts and traded picks; the expansion start (a 33rd club the owner names; expansion draft on the Vegas and Seattle rules: each club protects 7 forwards, 3 defencemen and a goalie, or 8 skaters and a goalie; first- and second-year pros exempt; one player from each club; computer clubs choose their own lists).
6. People, then the friends league. The 3D viewer stays parked until he asks.

The real-league snapshot is taken: branch `nhl-data-snapshot`, `data/nhl/2026-12-05/` (NHL stats service for teams, rosters and stats of 2026-27 to date and all of 2025-26; capwages.com for contracts, cap figures, acquisitions and draft picks). The cloud environment `hockey-gm` allows those hosts. No logos are stored.

## Stats sim first (owner, 2026-12-05)

The owner asked: "Do you think you could just create the sim itself and not care about the viewer? ... instead of having the sim decide whether or not this guy scores, we just sim it based off his stats?" Claude recommended it; the owner: "Sure go ahead", and asked that the "real" sim can still be added later, even for games he does not watch.

Decided:
- The game's main simulator is a fast statistics-based one: each game is a run of events (shifts, shots, saves, penalties) drawn from the players' ratings, lines and tactics. No positions on the ice.
- Both simulators sit behind one interface (same setup in, same box score out), so the detailed engine can later play one game, the owner's games, or all of them.
- The detailed engine is parked on the branch `penalties-and-overtime` after its Task 4 (penalties called in real games). Tasks 5 to 10 of that plan, and the 3D viewer, wait until the owner asks. When it returns it needs a tuning pass so both simulators give the same stat lines.
- The scheduled run is on (owner, same day); work goes on while he is away.

Order from here **[my call, told to the owner]**: (1) the stats sim, tuned to NHL numbers; (2) the season with the 32 real clubs: ratings from real stats, schedule, standings, playoffs, stat lines, run any club (Vancouver by default), sim a day, a week or the rest, a plain tables page, new game; (3) the GM job: trades, draft, contracts and cap on the real data; the expansion start with the colour-in logo picker; (4) people, then the friends league. Work is on the branch `season` (off `main`, with the real-league snapshot merged in).

## Communication moves up (owner, 2026-12-14)

The owner: "maybe we should work on the communication section earlier than we thought originally, because trades and stuff build off of it". Earlier the same day: "i want this game to be like a storyline focused game, almost."; "these people we are talking to and watching play and managers and scouts are not planned, or scripted things".

Order from here **[my call, told to the owner]**:

1. Finish the scout's note (plan `2026-12-14-scout-note.md`) and publish it.
2. The trade engine's last two tasks (computer teams trade with each other and call the GM; the scorecard with trades on). No talk in them; they run while the Communication design is written.
3. Communication, first part: one place where people reach the GM (messages, a thread per person), what each person remembers of his dealings with the GM, and one way for a person to speak (the AI from what the game knows he knows and feels, built-in words first and when the AI is not there). First people on it: the scouts (the trip report, "this is the kid I was talking about", the must-draft push, a scout's record) and the other GMs (a lasting personality, a memory of the GM, a reason with a no, a counter).
4. The trade screens, built on it: finding a trade is talking to a GM, not filling in a form.
5. Players and agents on the same base (feelings, promises, check-ins, the re-signing talks moved onto it), then the rest of the people notes (word getting around, the team owner, the feed, the media, the coach), the farm team and injuries, the expansion start, the friends league.

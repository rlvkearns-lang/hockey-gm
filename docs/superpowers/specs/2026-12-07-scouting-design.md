# Scouting, part 2a: scouts, viewings, reports and the draft board (design)

Owner, 2026-12-07, after the draft went live: the next stage should make the Draft page look like the board on the design canvas ("Sounds good"). This design is that stage. Lines marked **[my call]** are Claude's choices. Sources: `notes-league.md` (ratings and scouting; prospect summaries and confidence), `notes-screens.md` (Draft; Team and staff), the canvas board `docs/superpowers/design/night/NightDraft.dc.html`.

## 1. What this stage is

- **Built here:** the GM's scouts as people; viewings (who has been watched, how often, by whom); what the GM knows about a prospect now depends on viewings; a written report per scouted class member (type, traits, likes, worries, character, sometimes one scout's own word); gems; a prospect's last games; the Draft page laid out like the canvas; a Staff page listing the scouts with an "Auto scouting" switch.
- **Not built here (part 2b or later stages):** hiring and firing scouts (needs money: the contracts stage); per-attribute current and potential bars; the option to show true ratings; the World Juniors; each scout's hit rate shown over the years; reports arriving in a Talk with the scout (the talks stage); fan posts reacting to picks (the socials stage); "Trade pick" (the trades stage).
- **Unchanged:** rival teams keep drafting from their own estimate plus need, as in part 1. Only the GM's team has scouts as people **[my call]**: rivals' staffs become people when the AI GM stage needs them.

## 2. A prospect's make-up (hidden truth)

Part 1 gave a prospect a level and a ceiling. A report has to be about something, and it has to be true of the player he becomes.

- Every prospect has a **make-up**, drawn once from his id (its own stream, never stored): his playing style (the styles the league already has: sniper, playmaker, two-way forward, power forward, grinder, offensive / two-way / defensive defenceman; a goalie has none), an optional second style, and the pattern of which attributes sit above and below his level.
- When he arrives in the NHL his attributes are built from that make-up, so what a scout wrote about him at 18 is what he is at 22 (as far as that scout was right).
- **Character** is read from draws the league already makes for him: how well he uses his summers (work), how early or late he develops (timing), whether he has a late bloom in him. No new hidden numbers **[my call]**. The same draws will seed his personality when talks arrive.
- Real prospects (the 2022 to 2026 picks in the pools) have a make-up too, because they also arrive, but nothing is written about them: see section 5.

## 3. Scouts

- The GM's team starts with **seven scouts** **[my call]**: one each for Western Canada, Ontario, Quebec and the Maritimes, the United States, Sweden and Finland, Russia and central Europe, and a head scout who goes anywhere. Invented names.
- A scout has: a region; **ability** (how fast his read sharpens with viewings); one **leaning** (for example loves size, loves skill, trusts numbers, distrusts small players, loves his own region's players) that tilts his read; and how **sure of himself** he is (some scouts show more confidence than their read deserves: the owner agreed to keep the confidently wrong scouts).
- Scouts are stored in the save (a few hundred bytes each). Their make-up is generated from the save's seed, so a new game with the same seed has the same staff.
- An old save gets a staff on load.

## 4. Viewings

- Each month of the season a scout makes a set number of viewings in his region (the head scout anywhere): about **14 a month** **[my call]**, so the staff makes roughly 650 viewings a season across a class of 300 and the team's own prospects.
- **Auto scouting** (on by default; a switch on the Staff page): each scout spreads his month over the best publicly ranked class members in his region, weighted to the top, with extra viewings for anyone the GM has starred, and a few for the team's own prospects.
- **Send a scout** (a button on a player): that player goes to the front of his region's scout's list for the coming month (at least three viewings). A sent player shows "Scout sent" until the month is played. With auto scouting off, scouts watch only sent and starred players.
- The save keeps, for the GM's team only, each watched prospect's viewings by scout (small numbers). Viewings of a class end when the class leaves the game; a drafted prospect keeps his.
- Nothing is watched in the off-season. A class is first watched in October, so on opening day the board is unscouted.

## 5. What the GM knows

- **Not scouted:** the board shows the public ranking, his facts and his stats, and nothing else: ceiling "?", potential "Unknown", an empty range, seen "—". The panel says "Not scouted" with "Send a scout".
- **Scouted:** the staff's estimate is a blend of the public view and each scout's own read, weighted by how much each has seen. A scout's read is the truth plus his error (smaller with more viewings and more ability, never under a floor set by the prospect's age) plus his leaning. More viewings pull the estimate toward the truth; a strong leaning can pull it away.
- The shown range is the staff's own idea of its error, which for a too-sure scout is narrower than the real error.
- **Confidence** (the range's colour and the "sure" word: low, medium, high) comes from viewings, the scouts' ability and the prospect's age, as the notes say.
- **Our rank** is the class ordered by the staff's estimate (scouted players only; unscouted players keep their public rank for ordering). **Consensus** is the public rank.
- **Gem:** a scouted player our staff ranks well ahead of the consensus (at least four places and at least a fifth of his public rank **[my call]**). Marked ◆. The panel's headline says which kind: boom or bust (low confidence), ready early (high level now), sleeper (high confidence), late bloomer. The opposite ("overrated") and "safe pick" are also said.
- **The report** (class members and the team's own invented prospects, once seen): type (his style, as the scout reads it); two or three traits; likes; worries; character (two words and a line); where the scout would take him. Built from findings: each finding is a reading of the make-up or of his facts and stats, with the scout's error, and is stored as data. Words come from templates in plain hockey language. The wording never changes an outcome.
- **Comp** (owner, 2026-12-07): a scouted player's report names one NHL player he is like, as "Comp: Bo Horvat". Not for everyone: only once he has been watched a few times. The comp is a player in the league now, or a past NHL player (owner, 2026-12-08: "can be past players"), with the same kind of game (position, the style the scout reads, size) at about the level the staff thinks the prospect can reach. It comes from the scout's read, so it can be wrong. **[my call]** It names the player and says nothing about him: a likeness, not a quote. A real prospect gets none, like the rest of the written report. Past players come from a small carried file (retired players with long careers: name, position, type and level worked out from their real numbers, size); it is not stored in a save. A past player's name is plain text; a current player's links to his page.
- **A scout's own word:** when a scout's read is far from the consensus or his finding on character is strong, the report carries one line in his voice in a box of its own, with his name; the player carries a small yellow marker in the list.
- **Real people:** a real prospect (a 2022 to 2026 pick) shows the staff's numbers (ceiling, potential, range, seen) and no written findings, traits, character or scout's word **[my call]**: the rule that real people appear only as facts stands. Every class member is invented, so the draft board is unaffected.
- Two scouts can disagree: the panel shows the scouts who saw him and, when their reads are far apart, both views.

## 6. A prospect's games

- The panel's "Games" view: his season line, his last seven games (date, opponent, goals, assists, shots, ice time; a goalie: shots against, goals against, save percentage), a dot on the games a scout of ours attended, and his league with its grade and his points a game.
- Game lines are generated from his id and the month, and add up to his season line. Shots, plus-minus and penalty minutes for the Stats view are generated the same way and not stored **[my call]**.
- Opponents are other teams of his league from the places table.

## 7. The screens

**Draft page** (the canvas board `NightDraft` is the target):
- Top strip: "Your picks" with every pick number the GM holds; on draft day the on-the-clock band from part 1 sits here.
- A switch "Scouting / Stats". Dropdowns: position; show (Everyone, Saved, Gems, Scouted, Scout's word).
- Scouting columns: rank, player (with ★ saved, ◆ gem, the yellow word marker), position, type, league, GP, P, ceiling (stars), potential (the role), range (a bar: the level now and the range of the ceiling, coloured by confidence), seen ("14×").
- Stats columns: rank, player, position, type, league, level (the league's grade), GP, G, A, P, S, +/−, PIM, P/GP.
- Choosing a row opens the panel beside the board (under it on a phone): headline (gem line, seen count, which scout), name, stars, type · position · age, size, shot, team; "Report / Games"; our rank and the consensus; the range and how sure; traits, likes, worries, character, the scout's word; "Send a scout"; on draft day with the GM on the clock, "Draft {name}".
- The ticker stays as it is (the canvas's social panel belongs to the socials stage).
- Part 1's league and Saved filters fold into these dropdowns; the league dropdown stays **[my call]**.

**Prospects page and prospect card:** the same columns and the same panel content for the team's own prospects (reports only for invented players).

**Staff page** (under TEAM, after Prospects): the scouts (name, region, viewings this season, players seen), and the "Auto scouting" switch. Nothing about coaches or medical staff yet: the page shows only what is built.

Standing rules hold: labels and numbers, no explaining sentences (a report's lines are the scout's findings, not explanations of the screen); "team", never "club"; invented names for scouts and class members; no quote in a real person's mouth.

## 8. The bars

| What | Bar |
|---|---|
| A report is true | Of scouted class members who arrive, the scout's stated type matches the player's primary or secondary style at least 70% of the time with 10 or more viewings |
| Viewings sharpen | Mean distance between the staff's estimate and the true ceiling at 0, 5 and 15 viewings: each smaller than the one before, and at 15 at most half of that at 0 |
| Scouts can be wrong | At least 5% of players with 10 or more viewings sit outside the shown range |
| Gems are real, mostly | Of gems, between 55 and 85% have a true ceiling above the public estimate |
| Gems are rare | 5 to 25 gems on a board at the end of a season with auto scouting |
| Viewings a season | 500 to 800 with auto scouting |
| The draft still looks right | Every bar of the draft design stays in (first round from the public top, arrivals, round rates, save size) |
| Scouting in the save | at most 40 KB; the closed save stays under 6 MB |
| Every row the ten-season scorecard has today | stays in |

- **[my call]** Building arrivals from the make-up changes which attributes a drafted player arrives with (not his level), so the multi-season pin with prospects is regenerated once in this stage and the scorecard refitted within the levers the draft stage already has. Three rows are thin today (rounds 4 to 7 at about 5.5 against 5; dressed overall +0.9 against 1.0; the closed save 5.90 MB against 6): the task that moves the pin must leave each no closer to its edge.
- Carried from the draft stage and done here, since the pin moves anyway: a team that wins a lottery draw without moving up counts as a lottery winner; a class member's league depends on his rank, so the top of a class comes from the strong leagues and a high-school player is not the public number one.

## 9. Old saves

- A save without scouts gets a staff and no viewings; its board is unscouted until the next month is played.
- A save in the middle of a draft carries on; the panel shows "Not scouted" for everyone.

## 10. What comes after

Part 2b: hiring scouts, per-attribute bars, the true-ratings option, the World Juniors, hit rates. Then contracts, cap and trades.

## 11. Addendum, 2026-12-08 (the owner's words after playing the first build; these win over sections 5 and 7 where they differ)

- **Earned knowledge.** The stars, the range and "now" are known from the first viewing. The rest of a report is earned: by ordinary viewings in steps (traits at 2, type, likes and worries at 3, a comp at 4, character at 5), or at once by a trip with a focus: the GM sends a scout to learn one thing (potential: more games and a narrower range; type; likes and worries; comp; character). The Staff page lists the trips and takes new ones; the prospect panel's Send button asks what to learn.
- **Reports fit the man.** Likes and worries are read from his own hidden ratings one by one, his size, his numbers and his character, so nothing contradicts his profile (no "imposing" on a small man), and an accurate scout's report shows in his NHL ratings and numbers once he arrives. A line is written only when it is strong enough: some men have no likes, some no worries.
- **Scouts sound like themselves.** Each scout has a voice; his wordings and his own word follow it and use the player's facts. Scouts and reported prospects are invented (a real prospect still gets numbers only).
- **Personality.** A man's character gains a personality (leader, quiet, loyal, ego, locker room, temper), fixed for good from the league's seed and his id; reports show it now, talks and morale will read it when they are built.
- **The board.** A comp column, both ranks (consensus and our staff's, sortable, neither moves during the draft), bigger stars coloured by sureness, no potential letter, a lottery page of its own, a draft clock (3:00 a pick, three time outs of 5:00), picks as a list that scrolls down, a hover card for prospects.
- **Styles.** A prospect's style goes with his talent, in the league file's own shares; an Enforcer is rare (none among the best, 2 and 4 in a hundred below).


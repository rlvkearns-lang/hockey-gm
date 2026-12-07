# The draft: design (2026-12-07)

From the owner's notes: "Full organisations: NHL rosters, AHL rosters, and junior prospects"; "A draft lottery like the NHL's"; "Draft day: by default the player makes every pick, with an option to hand off"; the Draft screen's columns, filters and saved star (screen notes); "Junior and European leagues are generated: prospects there get believable stat lines and develop". Lines marked **[my call]** are Claude's choices.

This stage is split in two **[my call]**, so the draft is playable sooner:

- **This design (part 1):** prospects exist, the lottery and the draft happen, drafted players grow and arrive in the NHL.
- **Next design (part 2), not built here:** scouts as people (hiring, regions, tendencies, hit rates), sending scouts to watch players, written reports, gems, per-attribute current and potential bars, the option to show true ratings, the World Juniors.

In part 1 the GM sees one estimate of each prospect, from "the staff". Part 2 turns the staff into people.

## 1. Prospects

A prospect is a player a team holds the rights to, or a draft-eligible player nobody holds yet. He is not on an NHL roster and plays no simulated games.

- He has: name, position, birth date, country and birthplace, height and weight, the league and team he plays for, who drafted him (year, round, pick), and a season line each year (games, goals, assists; goalies: games, save percentage).
- Underneath **[my call]**: a level now and a ceiling, both on the NHL overall scale, how early or late he develops, and a seed. His full NHL attributes are only made on the day he arrives, from the seed and his level. This keeps a save small (about 0.25 KB a prospect).
- **Real prospects at the start.** Every real player drafted from 2022 to 2026 who is not already in the league file starts as a prospect of the team that drafted him (from the NHL's public draft records: name, position, birth date, birthplace, height, weight, junior team and league, round and pick). About 900 players.
  - His level and ceiling come from where he was picked and his age, with luck that differs by save, as the notes allow ("ratings derived from draft position").
  - His seasons before the save are not shown (they would be invented). His draft facts are.
  - Limit: rights traded after the draft still sit with the drafting team. Arizona's picks belong to Utah.
- A new carried file, `packages/data/prospects.json` (about 250 KB), read only when a league is made.

## 2. The draft class

- Each season has a class of about 300 generated draft-eligible players, made when the season starts, so the board can be browsed all year.
- Mostly 18, some 19 and 20. Leagues, countries and positions in the real draft's proportions (measured from the real 2021 to 2025 drafts).
- "Generated players that make sense" (league notes): the country comes first, then a name that fits it, a birthplace in it, a league that fits it; height and weight drawn together and fitted to position.
- A season line that grows month by month, with a letter grade for how hard his league is (screen notes).
- True talent falls off with rank the way real drafts do, with luck on top: a first pick usually becomes a star, a late pick usually never plays, and a few late picks surprise.
- Players not picked leave the game, except the few who later sign as free agents to fill a roster hole.

## 3. What the staff sees

- Nobody sees a prospect's true level or ceiling. Each team has its own estimate of his ceiling: the truth plus an error that is larger for an 18-year-old and shrinks every year.
- The GM sees his staff's estimate as stars (the same stars potential uses on a player page), a range, and a confidence mark of one to five stars with colour (blue sure, red a guess) (league notes).
- A public ranking of the class (one more noisy estimate) orders the board by default.
- Rival teams pick from their own estimates plus need, so they reach and they miss.

## 4. The lottery and the order

- The NHL's current rules: the 16 teams that missed the playoffs; odds by finish (18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.5, 0.5, 0.5 percent); two draws, for the first and second picks; a team moves up at most ten places; no team wins more than twice in five years.
- Picks 17 to 32: playoff teams by how far they went, then by points. The champion picks last.
- Rounds 2 to 7: the same order without the lottery. Seven rounds, 224 picks. Picks cannot be traded yet (trades are a later stage).
- Shown as an event on the off-season page: the order is revealed from pick 16 up to pick 1.

## 5. Draft day

The summer now has steps: the season closes (awards, retirements, re-signings, as today), then the lottery, then the draft, then arrivals, then the next season starts.

- The Draft page turns into draft day: who is on the clock, the picks so far, the board of who is left.
- The GM makes each of his picks. "Sim to my pick" runs the picks before his. "Auto draft" hands his remaining picks to the staff (league notes: an option to hand off).
- Starting the next season with picks unmade hands them to the staff.
- News lines: the lottery winner, the first pick, each of the GM's picks.

## 6. Growing and arriving

- Each summer a prospect's level moves toward his ceiling, fastest from 18 to 21, with luck. Some never get there.
- Until the farm team stage, a North American prospect who is too old for junior shows "AHL" as his league, with a generated line **[my call]**. When the farm team is built, those become real games.
- **Arriving.** In the summer a prospect joins his team's NHL roster when he is good enough to dress for it, or when the team has a hole at his position and he is the best it has. This replaces today's invented rookies. He signs the entry deal rookies sign today.
  - It is automatic for every team for now, the GM's too **[my call]**: there is no farm team to send a player to yet. The farm stage gives the GM that choice.
  - A team with a hole and no prospect ready signs a free agent, as today.
- A team keeps at most one spare man a position group: when a prospect earns a place on merit, the team's weakest man there is released and leaves the league (no free agency yet) **[my call]**.
- A prospect who has not arrived by 23 (a goalie by 24) is let go. From 20 on, a team also lets go a prospect its staff no longer believes in (not signed), as real teams do.
- Every player's page shows where he was drafted: year, round and pick (owner, 2026-12-07). Real players from the NHL's draft records ("Undrafted" when he was not); players drafted inside the save from the save.

## 7. Screens

- **Draft** (in the menu under League): the class board. Columns: rank, name, position, age, league (with its grade), games and points, type, potential stars, range, confidence. Dropdown filters: position, league, saved. A star saves a player. Tapping a row opens his card.
- **Prospects** (in the menu under Team): the team's prospects, with league, this season's line, where he was picked, potential and confidence. Any team's list can be opened from its roster page.
- **Prospect card:** bio, draft facts, the estimate (stars, range, confidence), projected role in a few words, season lines.
- **Off-season page:** the lottery, a link into draft day, then "Draft class" (the GM's picks) and "New players" (arrivals).
- Standing rules hold: labels and numbers, no sentences; "team", never "club".

## 8. The bars (ten seasons, three seeds)

| What | Bar |
|---|---|
| Players arriving in the NHL a year | 70 to 130 |
| Players released a year | at most 60 |
| First-round picks with an NHL game within five years | 70 to 95% |
| Picks in rounds 2 and 3, the same | 18 to 45% **[my call]** |
| Picks in rounds 4 to 7, the same | 5 to 20% **[my call]** |
| First overall pick's overall at 22 | 80 or more, at least 7 times in 10 |
| The worst team picks first | 12 to 40% of lotteries |
| A team moves up more than ten places | never |
| Prospects in the save | at most 300 KB |
| Every row the ten-season scorecard has today | stays in (talent level, age mix, change by age, retirements, awards, save size) |

- **[my call]** The two lower-round bars were first written as 30 to 60% and 8 to 30%, the real NHL's share of picks who "played a game". That count includes short call-ups. The sim has no call-ups until the farm team stage: playing means holding a roster place. On that basis the bars are 18 to 45% and 5 to 20%. They go back toward the first figures when the farm team is built.
- A late pick can bloom: a few held prospects aged 19 to 22 gain a higher ceiling each summer, so a few late picks surprise.
- A roster group holds its minimum plus spare places (forwards 2, defence 1, goalies 0). A team over that in the summer releases its weakest man there; he is listed under "Released".

## 9. Old saves

- A save from before this version has no prospects. On load each team gets a generated pool sized like a real one **[my call]** (real names only in a new game, where the years line up), and the first class.
- A save loaded in the middle of an old summer carries on as before; its first draft is the next summer's.

## 10. Costs and risks

- The page file grows by about 250 KB.
- Arrivals now depend on who was drafted, so a league's talent over ten seasons is fitted again; the existing bars are the guard.
- Games of a new league's first season stay identical; from the first summer on, results differ from earlier versions, because different players arrive.
- Rival teams draft simply (their estimate plus need). The AI GM stage (value model, team direction) replaces that later.

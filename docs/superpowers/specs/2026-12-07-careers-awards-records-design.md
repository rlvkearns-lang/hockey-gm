# Careers, awards and the Records book: design (2026-12-07)

From the owner's notes: "Player achievements are tracked: milestones (a 500th point and the like) and awards (the Calder and so on)"; "A records book: every NHL award, year by year, plus one more award: defensive defenceman of the year"; "Past Stanley Cup winners can be looked up"; the retired list "sorted by points" (career points once careers are kept). Lines marked **[my call]** are Claude's choices.

Three parts, built in this order. Each ends in a version he can play.

## Part 1. Careers

### Real history (new data)

- For every player in the league file: each NHL season he played through 2025-26, regular season and playoffs. Skaters: team, GP, G, A, +/-, PIM, shots, ice time a game. Goalies: team, GP, W, L, OTL (ties in old seasons), shots against, goals against, shutouts, minutes.
- From the NHL's public stats reports (the same ones the build reads now), season by season back to the first season of the oldest man in the file.
- Kept in a new file the page carries (`packages/data/careers.json`, by NHL id), not in the league file and not in a save **[my call]**: saves stay small, and a save made before this version shows the history too.
- The real part-season of 2026-27 stays as the row it is today; the sim replays that season.

### Sim seasons

- When a season closes, every man who played gets one line for the regular season and one for the playoffs, kept in the save for good (retired men too).
- About 55 to 70 KB a season, with the retired list and the awards.
- A save from before this version keeps no lines for seasons it already finished (they were never stored). From its next close on it does.

### The player page

- One seasons table, oldest first: the real seasons, the sim's seasons, this season, and a Career row. A Regular season / Playoffs switch, as on the roster table.
- A retired man's page shows his whole table.

### The retired list

- Sorted by career points (goalies by wins), as the note says.

### Career milestones

- News when a man passes a career mark in a regular-season game **[marks are my call]**: goals, every 100; points 500, 1,000, 1,500, 2,000; games 500, 1,000, 1,500; goalie wins, every 100 from 200; shutouts 50 and 100.
- The season's own marks (20 goals, 50 points and so on) stay as they are.

## Part 2. Awards

Given when the season closes, from the season's numbers. Each has a winner and two finalists, as in the real NHL.

| Award | Who | On what |
|---|---|---|
| Art Ross | skater | most points (then goals, then fewer games) |
| Rocket Richard | skater | most goals |
| Hart | anyone | a vote: points and goals, a lean to playoff teams and to forwards; a goalie with a huge year can win |
| Ted Lindsay | anyone | the Hart's vote without the lean to playoff teams |
| Norris | defenceman | a vote that leans to points, with ice time and plus-minus |
| Vezina | goalie, 25+ games | goals saved against the league's save rate, and wins |
| Calder | rookie (under 26, 25 or fewer NHL games before the season) | the Hart's vote among rookies; goalies by the Vezina's |
| Selke | forward | takeaways, blocks, penalty-kill time, faceoffs, plus-minus, with the real vote's lean to good scorers |
| Lady Byng | skater, 60+ games, top 50 in points | points against penalty minutes |
| Conn Smythe | anyone in the playoffs | playoff points (goalies: the Vezina's measure), a strong lean to the champion |
| Jennings | goalies, 25+ games | the team with the fewest goals against |
| Presidents' Trophy | team | best record |
| Defensive Defenceman of the Year (the owner's new award) | defenceman | blocks, hits, takeaways, penalty-kill time, plus-minus; points do not count |

- Also **[my call]**: First and Second All-Star Teams (centre, two wingers, two defencemen, a goalie) and the All-Rookie Team (three forwards, two defencemen, a goalie).
- Not yet: Jack Adams and GM of the Year (no coaches or rival GMs in the game yet); Masterton, King Clancy and the Messier award (they are about the person; they wait for the people stage).
- "Voted with some of real voting's bias" (the league notes): the leans above are the bias. No random voter; the same season gives the same winners.
- Shown: an Awards block on the off-season page; a list on the player's page (his real past awards, then the save's).
- A retired man stays on file (name, position, last team, the season he left), so his page and the Records book can show him.
- Awards do not yet feed contracts or fans (those stages are not built).

### The bars (ten seasons, three seeds)

| What | Bar |
|---|---|
| Hart winner | a top-five scorer or a goalie, at least 8 times in 10 |
| A goalie wins the Hart | at most 2 times in 10 |
| Norris winner | a top-five scorer among defencemen, at least 7 times in 10 |
| Vezina winner | top five in save percentage (25+ games), at least 8 times in 10 |
| Calder winner | 24 or younger, at least 8 times in 10 |
| Conn Smythe winner | on the champion at least 8 times in 10, never off a finalist |
| Selke winner | a forward with 40+ points, at least 7 times in 10 |
| Defensive Defenceman | not also that season's Norris winner, at least 7 times in 10 |

## Part 3. The Records book

A new page, "Records", beside Standings and Stats.

- **Champions**: every Stanley Cup winner by year (real, from the NHL's public records), then the save's, with the finalist.
- **Awards**: pick an award; winners by year, the real ones first, then the save's (with finalists).
- **Records**: single season and career, for goals, assists, points, penalty minutes, goalie wins and shutouts. The real all-time top ten, with the save's players placed among them and marked in the accent colour when one gets on the list.
  - A man still playing counts once: his real totals plus his sim seasons.
- Real past data is a new file the page carries (`packages/data/records.json`).
- Later, with a long save: team records, a hall of fame, retired numbers (league notes).

## Save size

- The ten-season scorecard has two size rows. "After season 10 no more than 3% larger than after season 1" was written so nothing piles up by accident; careers and awards pile up on purpose. **[my call]** That row is read without the careers and awards books, and a new row holds them: at most 90 KB added a season.
- "Closed-season save under 4.8 MB" already reads about 5.0 (a known thin row). It is not moved here; with ten seasons of careers it will read about 5.5. Whether to raise it is the owner's call. Saves are kept in the browser's database, which has room.

## Costs and risks

- The page file grows by the two data files (an estimate: 300 to 400 KB on 1.8 MB).
- The award votes are formulas fitted to the bars; a season with an odd winner will happen, as in life.
- Old saves: no lines for seasons already finished, so a career total there misses those seasons.

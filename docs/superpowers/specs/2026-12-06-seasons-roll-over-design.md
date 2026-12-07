# Seasons roll over: growth, ageing, awards, milestones, alerts

Date: 2026-12-06. Stage 2 of the stats-based game (stage 1: `2026-12-05-stats-sim-and-season-design.md`).

Owner's words this stage answers: "if you take a few players and sim a season or two and it looks like nhl numbers,
thats what i want"; "make a way to have important notifications pop up, and a way to click them and bring you to the
screen where the notification is coming from"; "I also want to track player achievements, like maybe a player gets his
500th point or whatever, or a player wins the calder."

Everything not quoted from the owner or from the notes files is **[my call]**.

## What the player of the game gets

1. After the Cup is won, an off-season, then a new season, for as many years as he likes.
2. Players grow toward a potential and age past it, each attribute on its own curve, each player on his own timing.
3. Potential is shown (stars, tier, how sure we are, a range) and is not the hidden truth.
4. Awards at the end of each season; milestones as they happen; both kept on the player's page.
5. Important things pop up; a click opens the screen they belong to. An Inbox lists them all.
6. A History page: past champions, award winners, scoring leaders.

## Not in this stage

Trades, contracts and the cap, the entry draft with scouting, staff, the AHL, talks, socials, hand-off rules, injuries.
The canvas boards for those stay mock-ups; the game shows only what is built (standing rule). The change to the
28 named attributes is its own later stage; this stage works on the attributes the league file has now.

## 1. Careers and history

- The snapshot gains, for every player in the league file, his NHL career totals through 2025-26 (skaters: games,
  goals, assists, points; goalies: games, wins, shutouts) and the list of NHL awards he has won, from the NHL's public
  player page data. A fetch script writes them into the snapshot like the other fetch scripts; the build reads only
  the snapshot. If the totals for a player are missing, his career is the sum of the seasons the snapshot holds.
- The league file's player gains `career` (those totals) and `awards` (name and season).
- The season state gains:
  - `careers`: running totals per player (file career plus every game played in the save).
  - `history`: one entry per finished season: champion, finalist, award winners, the top ten scorers, each club's
    record, retirements, and one compact line per player who played.
- Bound: a save after 20 seasons stays under 4 MB as JSON (the browser's storage limit is about 5 MB). If per-player
  season lines cannot fit, keep them for the last 10 seasons and keep career totals for ever.

## 2. Awards

Given at the end of the regular season (Conn Smythe after the final):

| Award | For | Rule |
| --- | --- | --- |
| Art Ross | most points | ties: more goals, then fewer games |
| Rocket Richard | most goals | ties shared |
| Hart | most valuable | a vote score: points against the league's best, goalies by saves above average, a lift for a playoff club |
| Norris | best defenceman | points, ice time and plus-minus among defencemen |
| Vezina | best goalie | save % against the league over at least 25 starts, weighed with wins |
| Calder | best rookie | a rookie is under 26 on the season's first day with fewer than 26 career games before it |
| Conn Smythe | playoff MVP | playoff points (goalies: save % and wins), from a finalist |
| Presidents' Trophy | best record | the club |

Bars (20 simulated seasons): the Hart winner is a top-five scorer or a top-three goalie by save % in at least 85% of
seasons; the Norris winner is a top-five scoring defenceman in at least 80%; the Calder winner is a rookie in 100%.

## 3. Milestones

- Counted on career totals. Skaters: games (100, 250, 500, 750, 1,000, then every 250), goals (every 50 to 300, then
  every 100), assists and points (every 100; 1,000 and each 500 after are major). Goalies: wins (every 50), shutouts
  (25, 50, 75, 100). Firsts: first NHL game, goal, point, win, shutout. A hat trick is an event of its own.
- Each makes a news item of kind MILESTONE with the game it happened in. Major ones (500 goals, 1,000 points,
  1,000 games, 300 wins and up) are league news; the rest show for the user's own club.
- "Close" notices for the user's club: within 5 points of a points milestone, within 3 of a goals or wins milestone.
- A player's page lists his milestones and awards (real ones from before the save, then the save's own) and what is
  next, with a bar.

## 4. Alerts

- Pop-ups, bottom right, as on the canvas home: a kind in small caps, one line, a link line. A click opens the screen
  (a milestone opens the player; an award the off-season page; the end of the season the off-season page). The x
  closes one. At most three show; the rest wait in the Inbox.
- What pops up in this stage: the user's club's milestones and awards, league-major milestones, the Cup being won,
  the off-season being ready. A setting in the Inbox turns each kind on or off.
- ALERTS with a count in the top bar opens the Inbox (`#/inbox`): unread first, a filter for milestones and awards,
  each row a link to its screen. No hand-off switches yet (nothing is handed off in this stage).
- Simulating many days at once does not stop for pop-ups; they queue, newest first.

## 5. Potential, growth and ageing

From the notes (`notes-league.md`, Development and ageing; Per-attribute potential): every attribute has its own
curve; each player has his own timing; growth toward potential is earned; ratings move a little through the season;
what a player is now becomes known with NHL games, what he could become stays an estimate while he is young.

### Hidden truth, per player

- `potential`: a ceiling for each attribute.
- `timing`: early developer to late bloomer (his peak ages shift by up to two years either way).
- `fade`: ages gracefully to falls off a cliff.
- `drive`: how much of the gap he closes in a year.

For real players these are made when the league file is built, from age and current ratings, with the league seed:
past his peak age an attribute's potential is what he has now; younger, the gap is drawn wider and less sure the
younger he is. A few young players get one attribute with a much higher ceiling than the rest.

### Curves by kind of attribute

| Kind | Attributes | Grows to about | Fades from about |
| --- | --- | --- | --- |
| Skating and legs | speed, acceleration, agility, stamina | 23 to 25 | 29 |
| Shot and hands | wrist and slap accuracy and power, passing, puck handling, hand-eye | 25 to 27 | 31 |
| Body | strength, balance, body checking | 26 to 28 | 32 |
| Head and defence | vision, hockey sense, positioning, faceoffs, poise, stick checking, shot blocking, discipline | 28 to 30 | 34 |
| Goalie | every goalie attribute | 27 to 30 | 34 |
| Mostly fixed | aggression, fighting, compete, fortitude | set young | slow |
| Durability | durability | set young | falls from 30 |

### How a rating moves

- Seven steps a year: one on the first of each month from November to April (each a small share of the year's
  change) and one in the summer (the rest). So ratings move a little through the season.
- Growth in a step: toward potential, by a rate from his age against his timing, times his drive, times how much he
  played (a regular grows fully; a player who sat most nights grows less), times luck.
- Decline in a step: after the fade age for that kind, a loss that speeds up with age and with his `fade`.
- After a step: overall, badges and style are worked out again with the same rules the build uses. Stored to one
  decimal on the shown scale; the page rounds.
- The page shows one number with ▲ or ▼ when it moved in the last 30 days (standing rule: a rating moves only with
  performance, health and morale; growth and age are performance over time).

### What is shown

- Potential as stars (half to five), a tier (Franchise, Elite, Top line forward / Top pair defenceman / Starter,
  Top 6 / Top 4, Top 9 / Bottom pair / Backup, Depth), how sure (high, medium, low) and an overall range. The estimate
  is the truth plus an error that shrinks with age and NHL games; it is fixed for a season, so it does not flicker.
- Each attribute as a two-part bar: filled to what he is, outlined to the estimate of what he could be.
- Potential can move (owner, 2026-12-06): each summer, until it locks, a player's true ceiling shifts a little up or
  down with the year he had (points against what his ratings predict, how much he played, how much of the gap he
  closed, luck), and the shown tier follows. A tier moves at most one step a year.
- Potential locks and goes grey (owner: "maybe at 26 or 27"): at 26 for an early developer, 27 for everyone else.
  From then the tier and stars are drawn grey and read as what he is now, whether or not he got there; no outline on
  the attribute bars, no range, no certainty mark. His ratings still move with growth, form and age.
- Type and potential sit beside the player wherever he is listed with a rating: Team table, Lines chips, player page.

### Bars (10 seasons, several seeds, computer clubs only)

| Measure | Band |
| --- | --- |
| Goals a game, each season | 2.90 to 3.25 |
| Mean scoring leader | 120 to 145 points |
| Mean overall of dressed players, against season 1 | within 1.0 |
| Mean overall of the ten best skaters, against season 1 | within 1.5 |
| Mean age of dressed players | 26.5 to 28.5 |
| Share of dressed players 35 or older | 3% to 8% |
| Mean age of the 50 top scorers | 25 to 29 |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 |
| ages 23 to 26 | 0 to +1.5 |
| ages 27 to 30 | −0.5 to +0.5 |
| ages 31 to 34 | −1.5 to −0.3 |
| ages 35 and up | −3 to −1 |
| Rookies whose best season ends 8 or more overall away from the first estimate | 5% to 20% |
| Players whose shown tier at the lock differs from the tier shown at 20 | 35% to 65% |

## 6. The off-season

After the final, the game is in the off-season. One page (`#/offseason`) shows, in order:

1. The season: champion, finalist, awards, the user's club's line.
2. Retirements: a player may retire from 35 (more likely each year, less likely the better he still is), from 32 if
   he has fallen below a replacement player, always at 45. Aim: about 60 to 110 a year across the league.
3. Summer growth: the user's club's biggest risers and fallers.
4. New players: each club is filled back up to 14 forwards, 8 defencemen and 3 goalies with generated players aged
   19 to 23, the weakest club choosing first. Names come from a list of first and last names by country. Their level
   and potential are drawn so the bars in section 5 hold. (The entry draft with scouting replaces this later.)
5. A button: Start 2027-28.

Starting the next season: everyone is a year older; stat books reset; a new 84-game schedule is generated; the
user's lines are kept where the players are still there, and the coach fills holes (a news item says so); the season
label and dates move on a year.

## 7. Screens (night look, only what is built)

- Top bar: ALERTS with a count. Pop-ups bottom right.
- Inbox (`#/inbox`). Off-season (`#/offseason`). History (`#/history`, in the menu once a season is finished).
- Player: potential block, two-part bars, ▲/▼, Achievements (next, with bars; then the list), a career table by
  season (real seasons from the snapshot, then the save's).
- Team: a POT column of stars (grey once locked); ▲/▼ beside OVR.
- Lines: each chip shows the player's type and his potential stars (grey once locked).
- Home: milestone and award items in News; in the off-season the headline is the off-season page.
- No explaining sentences; labels and numbers.

## 8. Rules for the build

- Deterministic: everything random comes from the league seed through named streams; the same save and the same
  clicks give the same league.
- The season layer stays plain JSON; a save is `JSON.stringify` of it.
- Saves move to version 3. A version 2 save is converted when loaded (careers from the league file, hidden growth
  values made from the save's seed), with a test; the owner has a season in progress.
- The rollover takes under 2 seconds; a month's growth step under 100 ms.
- Stage 1's tests and both scorecards stay green; season 1 of a new game plays as it does now until the first
  growth step (November 1), and the scorecards run with growth off.
- Phone width works on every new page.

## 9. Decided while building (2026-12-07)

These were ruled on during the build; the numbers are in `docs/superpowers/reviews/seasons-scorecard.md`.

- Retirements are counted from the second summer on (the first summer retires about 110: the real league's oldest
  players all at once). The aim for this stage is 50 to 110 a year, and it reads about 56. Players who leave the real
  NHL young go to the minors, which this stage does not have; raise the aim back to 60 when the farm team exists.
  A player may retire from 34 (not 35).
- The save is largest right after a season ends (about 4.6 MB, mostly the user's team's box scores), not after many
  seasons: it does not grow from season to season. The limit is 4.8 MB there. Shrinking it is parked.
- Shooting and passing habits follow growth. Each real player's habits were fitted to his real numbers at his
  ratings in the league file; when he improves past that level his habits move toward the usual habits of players at
  his new level, so a prospect who becomes a star scores like a star and not far beyond. A generated rookie takes his
  habits from a league player near his potential.
- Extra bars: a 20-season run (the ten best skaters and the scoring leader must not fade), the largest one-year gain
  (at most 16), the most points (at most 165) and goals (at most 80) by one player in a season, and the shown-tier
  shares (Franchise 1 to 6% of a league's unlocked players).
- Known and parked (they print OUT in the scorecard): about one league in five sees one 81 to 91 goal season in ten
  years; on one seed in three the scoring leader over seasons 11 to 20 averages 117 (aim 120); single small misses
  on single seeds. These belong with the stage 1 item "stars score under their real points".

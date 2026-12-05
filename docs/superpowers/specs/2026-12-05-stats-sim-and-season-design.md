# The stats sim and the first playable season: design

Written 2026-12-05 from the owner's request ("instead of having the sim decide whether or not this guy scores, we just sim it based off his stats"), the working agreement's "Stats sim first" section, and `notes-league.md`. Choices that are mine are marked **[my call]**. The owner's bar: "if you take a few players and sim a season or two and it looks like NHL numbers, that's what I want", and "I want to play sooner".

## 1. Goal

The owner picks a real NHL club (Vancouver by default), sets lines, and sims a day, a week or the whole 2026-27 season in seconds, reading standings, box scores and stat lines that look like the NHL. One page, no install.

## 2. Parts

| Part | What it is |
|---|---|
| `packages/sim` | The stats sim: one game from two teams, their lines and tactics, and a seed. No positions on the ice. |
| `packages/league` | The season: schedule, standings, stat totals, the computer coach, playoffs, save and load. Plays games through a simulator it is handed. |
| `packages/data` | Turns the real-league snapshot (`data/nhl/2026-12-05/`) into the game's league file: clubs, players with ratings, schedule. |
| `apps/game` | The page: plain TypeScript and Vite like `apps/debug`, built to one HTML file. |

The detailed engine (`packages/engine`) is not changed. Players keep its `PlayerDef` (27 skater and 8 goalie ratings, styles, badges, tendencies), so both simulators read the same people.

**The doorway for the detailed engine later** **[owner asked]**: `packages/league` only knows `GameSimulator = (setup: SimSetup) => SimResult`. The stats sim is one; an adapter around the detailed engine will be another, chosen per game. Nothing else in the league or the page may depend on which one played.

## 3. The stats sim

**Shape [my call].** A game is played in short stretches of play (about 40 to 50 seconds, one shift). For each stretch the sim knows who is on the ice for both sides, the strength (5-on-5, 5-on-4, 4-on-4, 3-on-3, empty net) and the score, and draws what happens from rates built out of those players' ratings:

1. **Who is on.** Forward lines and defence pairs rotate by ice-time shares (first line and top pair most); power-play, penalty-kill and overtime units by situation; tired or penalised men are skipped. Coach-picked when the club gives none.
2. **Possession and shot attempts.** Each side's attack rating (passing, vision, puck handling, speed, offensive IQ of the five) against the other's defence rating (defensive positioning, stick checking, strength, compete) sets its share of the play and its shot-attempt rate. Faceoffs are drawn from the centres' faceoff ratings and tilt the next stretch.
3. **Each attempt.** A shooter is picked by position, shooting habit and line role; the attempt is blocked (defenders' shot blocking), missed (accuracy), or on goal. A shot's danger comes from the shooter's shot ratings and hand-eye, the passers' vision, and the defence; kinds (wrist, slap, one-timer, tip, rebound) are drawn with the fitting ratings, so the attribute split matters.
4. **Goal or save.** Danger against the goalie's ratings and fatigue. Assists go to on-ice mates by their passing and by who was drawn into the play; secondary assists at the NHL's rate.
5. **The rest of the box score.** Hits (body checking, aggression), giveaways and takeaways, blocks, time on ice, plus/minus, drawn per stretch.
6. **Penalties.** Drawn per stretch from discipline, aggression and the tempo; minors, a rare double minor; the offender sits, units come on, a power-play goal releases him. 4-on-4, 5-on-3 and stacking as in the rules.
7. **Late and after.** The trailing side pulls its goalie late; empty-net goals. Tied after sixty: five minutes of 3-on-3, then a shootout (shooters by a shootout rating). Playoff games play 5-on-5 periods until a goal.
8. **Tactics, form, home ice.** Tactics shift the rates in small, stated ways (aggressive forecheck: more takeaways and hits, more odd-man chances against); home ice a small edge; a per-game "night" factor for each club and goalie so results spread like the NHL's.

**Rules of the model.**
- Deterministic: the same setup and seed give the same game. Its own seeded random stream; no `Math.random`, no clock.
- Every rating in `SKATER_ATTRS` and `GOALIE_ATTRS` moves at least one outcome, in the direction its name says, except `fighting` and `durability` (no fights or injuries yet). A test proves each one.
- Badges add their stated bonus where it applies (Tip on tips, One-Timer on one-timers, and so on).
- Speed: a game in under 10 ms on this machine **[my call]**, so a season is seconds.
- Output: the box score for the season's records (goals and assists by strength, shots, hits, blocks, giveaways, takeaways, faceoffs, penalty minutes, plus/minus, time on ice by strength, goalie lines, power-play and penalty-kill numbers, the winner and how), and a short play-by-play: every goal and penalty with period, time, scorer, assists and strength.

**Tuned against the NHL.** League-average clubs must give the NHL's numbers; targets are read from the NHL stats service for 2025-26 (goals, shots, save percentage, power plays and success, short-handed and empty-net goals, overtime and shootout shares, hits, blocks, penalty minutes, faceoffs) and stored with their source. And a better club must win about as often as in the NHL: the spread of club points over a season is a target too.

## 4. Ratings from real stats

Agreed with the owner earlier: per-minute rates, ranked within position, small samples pulled towards average, checked by simulating. In `packages/data`:

- **Inputs:** 2026-27 to date and all of 2025-26, weighted by games (this season counts more per game) **[my call]**. Skaters are compared with others of their position group (forwards, defencemen).
- **Each rating from the stats that show it** (examples; the full table is the builder's, checked by the scorecard): wrist and slap accuracy and power from shooting percentage, goals per 60 and shot mix; passing and vision from assists per 60 (primary play share); puck handling from giveaways against ice time and possession share; speed and acceleration have no stat, so they come from style, age and size with noise held fixed by the player's id; hand-eye from tip and power-play net-front goals; stick checking from takeaways; body checking and aggression from hits; shot blocking from blocks; faceoffs from faceoff percentage and volume; discipline from penalties taken per 60; defensive positioning from short-handed ice time, on-ice shot share and defensive zone starts; stamina from ice time per game; durability from games played.
- **Goalies:** save percentage pulled hard towards the league average (a season of shots is a small sample), spread across the eight goalie ratings by workload and age.
- **No NHL games:** rated from draft position, age and position, below the regulars.
- **Style, badges, tendencies** come out of the ratings and stats with the engine's own functions (`styleOf`, `earnedBadges`), so a real sniper reads as a Sniper.
- **Overall [my call]:** a 1 to 99 number from a style- and position-weighted mean of the ratings, scaled so the league's best are in the high 90s and a replacement player is in the 60s. Goalies from their eight.
- **Editable:** ratings live in the league file; the save holds any the owner changes. (An editor screen is later.)
- **The check:** simulate the season many times with the real rosters and compare each regular's simulated points, goals and shots per game with his real pace; the scorecard reports the fit and the worst misses.

## 5. The season

- **Start [my call]:** opening night of 2026-27 with today's rosters, every club at zero games. (Starting from today's real standings and stats is a later option; the snapshot has what it needs.)
- **Schedule:** the real 2026-27 schedule from the NHL service if it can be fetched (the host is allowed); otherwise a generated 82-game schedule. The generator exists either way, because a 33rd club needs one. Schedule and standings take any number of clubs from the start.
- **Standings:** two points for a win, one for an overtime or shootout loss; the NHL's tie-breakers (regulation wins first); divisions, conferences, wild cards.
- **Playoffs:** sixteen clubs, the NHL bracket, best of seven, playoff overtime.
- **The computer coach** sets every club's lines, units, starting goalie (the backup starts the second game of back-to-backs and about one in five otherwise) and tactics (from the roster's nature). The owner's club is his to set: lines, pairs, units, goalie, tactics, scratches; or "let the coach do it".
- **Not in this version [my call]:** injuries, trades, call-ups, contracts, the draft, the AHL. Rosters are today's and stay put. These are the GM job, next.
- **Simming:** next game, a day, a week, to the end of the regular season, a playoff round, to the end. It runs off the page's main thread so the page never freezes, with a progress line.
- **Records kept:** every game's box score and goal summary; player and club season totals by strength; goalie totals; streaks and last ten.
- **Save:** autosave in the browser, plus save to a file and load from a file **[owner asked that saves can move]**. New game returns to the snapshot.

## 6. The page

Plain tables and text **[owner: "whatever you think"]**:

- **New game:** pick any of the 32 clubs, Vancouver picked by default. (Expansion start comes with the GM job.)
- **Home:** the club's next seven days; a news box (last night's results, streaks, milestones, the league's three stars); a standings strip for the division; league leaders; the club's top scorers; the sim buttons.
- **Roster and lines:** the roster with position, age, overall, style, badges and season line; lines, pairs, units and goalie set by picking players into slots; tactics.
- **Player:** ratings, this season's line, game log.
- **Standings; schedule and scores; box score** (with the goal and penalty summary); **stats** (skaters and goalies, sortable, filter by club and position); **playoff bracket**.
- Works at phone width; light and dark.

## 7. How we know it is good

A scorecard, run from the command line, for a hundred simulated seasons with the real rosters, against the real NHL:
- league rates (section 3's targets);
- the shape of a season: club points spread, the leader's points, how many 40- and 50-goal and 100-point seasons, the best save percentage and goals-against average, shutouts;
- per player: simulated against real pace for points, goals and shots.

Conflicts between targets follow the owner's rule: whatever is closer to NHL numbers.

## 8. Left to the builder

The formulas and their constants, the stat-to-rating table, file layout inside each package, the page's exact layout.

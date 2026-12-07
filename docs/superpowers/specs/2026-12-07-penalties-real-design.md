# Penalties like the real NHL: design (2026-12-07)

The owner: "i want the penalties to match the real nhl statistics of what penalty is called". And earlier: majors and fighting are wanted; a game gets scrappier as it goes on; a teammate drops the gloves after a bad hit (`notes-engine-play.md`). Lines marked **[my call]** are Claude's choices.

## What the game has today

Minors only. Ten call names with hand-set shares, a high stick a double minor one time in four, one kind of matched pair (a minor a side at full strength). No majors, fights, misconducts, ejections, bench minors, goalie penalties or penalty shots. Penalty minutes are 6.8 a team a game; the NHL's are 9.0.

## The real numbers

Source: the NHL's public play-by-play for all 1,312 games of 2025-26, tallied by `scripts/fetch-nhl-penalties.mjs` into `data/nhl-penalties-2025-26.json` (counts only; nobody is named).

- 9,692 penalties, 23,556 minutes: 3.69 calls and 8.98 minutes a team a game.
- Minors 8,490 (112 of them double minors for high-sticking, 13% of high sticks), bench minors 266, majors 632 (611 of them fighting), misconducts 232, game misconducts 33, match penalties 4, penalty shots 35.
- The commonest calls: tripping 17.6%, roughing 12.7%, hooking 11.4%, slashing 8.8%, holding 8.2%, interference 7.6%, high-sticking 7.4%, fighting 6.3%, cross-checking 4.4%, puck over the glass 2.7%, misconduct 2.1%, too many men 1.8%.
- Who: defencemen 38.5% of players' calls, forwards 61.5%; goalies 89 calls; the bench 267. Each call has its own split (goalie interference is 92% forwards; puck over the glass 55% defencemen).
- When: 31.3% in the first period, 36.5% in the second, 31.2% in the third, 0.9% in overtime. Roughing rises through a game (278, 470, 478); fights fall (134, 97, 74.5); 160 of 205 misconducts come in the third.
- Fights: 305.5, 0.233 a game, in 256 games (19.5%); 42 games had two or more. 287 players fought; the leaders 10, 10, 9, 9, 9; 165 fought once.
- Penalty minutes by player: the leaders 152, 140, 128, 117, 116; the tenth 107.
- 931 moments had more than one call: 198 plain fights, 180 roughing for roughing, then scrums of every shape, fights with an instigator (17 + 9), minors with a misconduct, majors with a game misconduct.

## The idea

The sim stops deciding "a minor, named by a share". It draws a whole **moment** as the NHL had it: the list of calls each side got at one whistle. The table of moments, with how often each happened in each period, is the data file. So the mix of calls, the pairs, the fights with an instigator and the late misconducts are real by construction, and next season's numbers are one script away.

Three families of moment:

- **Call**: one side is called (a minor, a double minor, a bench minor, a major with its game misconduct, a minor with a misconduct, a penalty shot).
- **Scrum**: both sides are called and nobody fights (roughing for roughing, and the rest).
- **Fight**: fighting majors on both sides, with whatever came with them (an instigator, extra roughing, the hit that started it).

### When a moment happens

- **Calls** keep today's clock: a side's rate by its men's discipline and aggression, the other side's attack, its forecheck. A factor by period (from the data) is added.
- **Scrums and fights** share a second clock, the rough clock: a base rate, times the game's **heat**, times a factor by period, times how rough the ten men on the ice are (aggression up, discipline down). When it fires, it is a fight with a chance that rises with the best fighter each side has on the ice; otherwise a scrum.
- **Heat** (the owner's "game temperature"): starts at 1, a little higher between division rivals and later in a playoff series; goes up after every scrum, fight and major; goes up in a third period with a gap of three goals or more (fitted to the data's third-period numbers by score gap); cools back with time. More heat means more scrums and fights, which is what makes some games have two or three.
- In the playoffs fights are rarer and scrums commoner; the factors come from the same script run on the playoff games.

### Who is called

- A call: the position group (forward, defenceman, goalie, bench) by that call's real split, then a man of that group on the ice by his penalty factor (as today).
- A scrum: on each side the roughest men on the ice (aggression, discipline), a different man for each call.
- A fight: on each side one man by his fighting rating, steeply (the rating is made from real fighting majors, so the enforcers fight). An instigator's extra minor and misconduct go to the same man.
- A misconduct or game misconduct at the same whistle goes to the man who got that side's first call.

### What each call does

- **Minor, double minor**: as today (the box, the power play, a goal ends a minor). Minors on both sides at one whistle cancel one for one; the men sit two minutes but the sides stay at strength. One minor a side at full strength is four on four, as today. What is left over is the power play.
- **Bench minor**: a forward from the ice serves it; the minutes go to the team, not a player.
- **Goalie's penalty**: a forward from the ice serves it; the minutes go to the goalie.
- **Fighting major**: both men sit five minutes; the sides stay at strength.
- **Any other major, a match penalty**: five minutes short-handed that a goal does not end. With a game misconduct or a match penalty the man is out of the game and a teammate serves.
- **Misconduct**: the man is off for ten minutes; no one is short. His minor, if he got one, is served as a minor.
- **Penalty shot**: the fouled side's shooter against the goalie, with the shootout's chances; no penalty time. A goal counts as a goal with no assists and no plus or minus.
- Minutes are booked as the NHL books them (2, 4, 5, 10).

"Standing up for a teammate" is in the data already: fights that come with a boarding, charging, elbowing, kneeing or head-check call at the same whistle. Those are marked as an answer for the hit, so the box score and the posts can say so. **[my call]** No winner of a fight is named: the NHL names none.

### Not in this stage

- The agitator badge (no such badge exists yet), injuries from hits and fights, suspensions, coach's challenges tied to a goal (an unsuccessful challenge is called as a bench minor at its real rate, at any whistle), delayed penalties and the extra attacker on them, how the room feels about a fight (people layer).

## What the owner sees

- The box score's Penalties list names every call as the NHL words it, with the minutes: "Fighting (major) 5:00", "Misconduct 10:00", "Too many men (bench), served by …", "Game misconduct", "Penalty shot: scored". Fights that answered a hit say so in a few words.
- Players' penalty minutes look real: enforcers past 100, leaders near 150.
- A Fights column (`FGT`) beside PIM on the Stats page and the roster tables **[my call]**, and in a player's season line.
- Posts on the social ticker about fights, ejections and penalty-shot goals (invented accounts, as always).

## The bars (new; no existing bar moves)

A team a game unless said; from 20,000 games between average teams and from seasons of the real league.

| What | Real | Band |
|---|---|---|
| Power plays (existing row) | 2.88 | as now |
| Minor minutes: all minutes less majors, misconducts, game misconducts, match (existing row) | 6.77 | as now |
| All penalty minutes | 8.98 | ±6% |
| Fights a game | 0.233 | ±10% |
| Games with a fight | 19.5% | ±2.5 points |
| Games with two or more fights | 3.2% | ±1.5 points |
| Fights by period | 44 / 32 / 24% | ±4 points each |
| Misconducts a game | 0.177 | ±15% |
| Bench minors a game | 0.203 | ±12% |
| Double minors a game | 0.085 | ±20% |
| Majors other than fighting, and match penalties, a 100 games | 1.9 | ±35% |
| Game misconducts a 100 games | 2.5 | ±35% |
| Penalty shots a 100 games | 2.7 | ±35% |
| Goalies' penalties a 100 games | 6.8 | ±35% |
| Each call with 1.5% or more of all calls | its share | ±12% of the share |
| Calls by period | 31.3 / 36.5 / 31.2% | ±1.5 points each |
| Defencemen's share of players' calls | 38.5% | ±2 points |
| A season of the real league: most fights by a player | 10 | 8 to 13 |
| Players with a fight | 287 | 230 to 340 |
| Players with five or more | 36 | 25 to 50 |
| Most penalty minutes | 152 | 120 to 185 |
| Tenth most | 107 | 90 to 125 |

Every row of the existing scorecards (the sim's 23 rows and the season's) stays in its band.

## Costs and risks

- The sim's tuning changes, so the league file is rebuilt (ratings that are solved through the sim can move a little); the report must show how much.
- Saves: box scores kept in an old save have the old penalty shape; the page reads both. Players' season totals gain a fights count that an old save lacks (read as 0).
- Rare calls (one or two a season) are in the table as they happened; they will show up about that often.

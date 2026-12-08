# The GM job, part 2: trades (design)

Written 2026-12-08 from the owner's notes (`notes-gm-job.md`, `notes-people.md`, `notes-screens.md`) and the screen he chose on the design canvas ("Night: trades", `docs/superpowers/design/night/NightTrade.dc.html`), under the working agreement: building starts without waiting; every choice marked **[my call]** is Claude's and can be reworked.

## What this stage is

Today a player changes teams only by the draft or free agency. Draft picks always belong to the team that finished there. Nothing happens at a trade deadline, and a team near the cap, or far under the floor, has no way out but buy-outs and waiting.

After this stage:

- Teams trade players, prospects and draft picks: in the season up to a trade deadline, at the draft, and through the summer. Computer teams trade with each other, and they call the GM with offers.
- Draft picks are things a team owns, three drafts ahead, starting from the real traded picks.
- Every asset has a value in one unit, by the team looking at it. A team's direction changes what "now" and "later" are worth to it, which is what makes trades happen: sellers want picks, contenders want help now.
- The GM has a Trades page: offers to him, a deal builder with both sides' assets and his staff's values, "what would it take" for a player he wants, "find a trade" for a player he would move, his trade block and the other teams', and what each team needs.
- Salary can be kept by the team trading a player away (up to half). A player with a no-trade or no-move clause must agree.
- The scorecard gains trade rows held against real NHL numbers.

- **Not built here (later):** rival GM personalities, trust and bluffing, "give the others a last call", talks with a GM, an agent or a player (the people stage: here an offer is assets and the answer is at once); three-team trades; conditions and protection on picks; offer sheets, arbitration; waivers and the farm team; the staff trading for the GM (an "Auto trades" switch); pro scouting (a rival's needs are shown exactly); the expansion start; trading a player's rights while his contract is ending.

## The owner's words this follows

- Finding trades (2026-11-23), "all five": a trade block; team needs; shop a player; ask for a player ("the other GM says what it would take, or that he is unavailable"); incoming offers, "more around the deadline and the draft".
- His worry: waiting a day or two for "shop a player" might be annoying; he floated a "find trade" button. So here the answers come at once **[my call]**.
- A rival who turns an offer down "gives a reason and sometimes a counter".
- The AI (accepted as the starting point): one value model under everything, each team with a direction; "quantity never beats quality"; a sanity check against the league's consensus value; roster and cap legality always enforced; "a GM notices if the same trick is tried twice"; rival GMs "competent but human".
- Trades screen (2026-12-06): "Trade blocks, player values, incoming offers", "salary retention", a "find a trade" helper, "ask a player to waive his no-trade for this team and this deal". Menu: Trade sits beside Home, Calendar and Lineup.
- He asked for the real "trades and traded picks" (2026-12-05).
- "Whatever is closer to nhl numbers" decides conflicts. Screens: labels and numbers, no explaining sentences; "team", never "club".

## 1. Draft picks are owned

`state.trade.picks`: one record for every pick of the next three drafts, seven rounds, 32 teams: `{ year, round, original, owner }`. `original` is the team whose finish places the pick; `owner` is who uses it.

- **Start**: from a new data file `packages/data/picks.json`, built from the real snapshot (each team's pick list on the snapshot date: who owns each team's pick in each round of 2027, 2028 and 2029). Conditions on real picks are dropped: the pick belongs to whoever holds it on the snapshot date **[my call]**.
- **At the draft**: the order is made as today from the standings and the lottery (by `original`), and each pick is then used by its `owner`. The Draft page and the lottery show the owner, with "from TOR" when it is not the original team.
- **After the draft**: that year's picks are dropped and a new third year is added, every pick owned by its original team.
- While a draft is open, its picks not yet used can still be traded (the pick's team changes on the spot).

## 2. What an asset is worth

One function: `assetValue(state, teamId, asset)`, in **points**, by the team looking. It never leaves the league package for another team; the page gets only the GM's own staff's values.

**A player.** For each season left on his contract (the current one counts by the share of games left):

- his worth that season, `q`: what the looking team would pay him a year (`teamPays`, section 1 of the contracts design: market price as a share of the cap, bent by the team's direction, with the team's own error of up to ±6%), moved along a plain age path for later seasons (rising to 25, level to 29, falling after) **[my call]**;
- his cost that season: his cap hit as a share of that season's upper limit (less any share another team has kept);
- the season's value = `0.6 × (q − replacement)`, never below zero, `+ (q − cost)`. The first part is what a good player is worth even at a fair price (there is no other way to get one); the second is the bargain or the burden of his contract. `replacement` is 1.6 times the league minimum.
- later seasons count less (×0.85 a year).

So a star on a fair deal is worth a great deal, a depth man about nothing, and an old man on a heavy deal less than nothing: taking him is a favour that costs the giver something.

**A pick.** A table of points by where it is expected to fall, from first overall down to the seventh round **[my call]**: 1st overall 160, 5th 85, 10th 62, 16th 50, 32nd 34, 48th 22, 80th 12, 144th 4.5, 208th 2. Where it is expected to fall comes from the original team: this season's pace (pulled toward the middle early in the season) for the coming draft, pulled half-way to the middle for each year further out. A pick a year away counts ×0.9.

**A prospect.** From the public read of him (the same public score the draft uses), ranked among every prospect a team holds, and turned into the pick he would be worth today; a team values its own prospects 10% higher **[my call, from the notes: "overvalues his own prospects"]**. The GM's page shows his own staff's read where they have one.

**Now and later.** Each team's direction (contending, bubble, retooling, rebuilding; worked out fresh on the day, not only once a summer) sets two weights **[my call]**:

| | this season | later seasons, picks, prospects |
|---|---|---|
| contending | ×2.0 | ×0.8 |
| bubble | ×1.3 | ×1.0 |
| retooling | ×0.8 | ×1.1 |
| rebuilding | ×0.5 | ×1.2 |

A contender pays for a rental; a rebuilder sells one. The points are scaled so a pick in the middle of the first round is 50 to a team on the bubble.

**What a team needs.** For each team, by position group against the league: top-six forwards, bottom-six forwards, top-four defence, third pair, starting goalie, backup goalie; a rebuilding team also needs picks. A need adds up to 15% to what the team gives for a player who fills it. Needs are shown on the Trades page as words ("Top-six forward"), exactly **[my call: pro scouting later makes them a read]**.

## 3. A trade

A trade is two teams and up to five assets a side: players under contract (not one whose contract is ending in this summer), prospects, picks; and for each player going out, the share of his salary the old team keeps: none, 25% or 50%.

It must leave both teams legal:

- **Cap**: in the season, each team's cap hit is within the upper limit after the trade. In the summer windows the next season's figures are used, with the same held-back room the contracts stage counts.
- **Roster**: no group over its limit (16 F, 9 D, 3 G). In the season, no group under the men needed to dress (12 F, 6 D, 2 G).
- **Kept salary**: a team carries at most three, and no contract is kept twice. The kept share counts against the old team's cap to the end of the contract and comes off the player's cap hit for his new team.
- **Clauses**: the real contracts carry them. A man with a full no-move or no-trade clause agrees only to a contender, or to a bubble team when his own is retooling or rebuilding. A man with a modified clause has a list of ten teams he will not go to (drawn once for the contract); the Trades page shows whether the other team is on it. New contracts signed in the game carry no clause (clauses on new deals come with negotiations) **[my call]**.
- **The window**: open from the first day of the season to the trade deadline (the first Friday of March: March 5 in 2026-27), closed until the day after the final, open again through the draft and the summer.
- **No straight back**: a player cannot go back to the team that traded him away in the same season **[my call: closes a loop a human could use]**.

When it goes through: the players move with their contracts; a traded player leaves his old team's lines (the coach fills a computer team's; the GM's own lines keep their holes, with a line in the news, as when a player retires) and joins his new team as an extra until placed; prospects and picks change owner; the trade is written to the news and to a list of the season's moves. His season's stats stay one row: it shows his new team, and the teams he played for earlier in the season are listed on his page.

## 4. Computer teams

**Saying yes.** A team accepts when, by its own values, what it gets is worth at least 5% more than what it gives, and:

- **quality before quantity**: of what it gets, the best asset counts whole, the second ×0.9, the third ×0.75, the rest ×0.5, and every body beyond the number it sends costs a roster spot;
- **a sanity check**: by the league's plain values (no direction, no error) it does not lose more than 20%;
- **not for sale**: its three most valuable players (a rebuilding team: its players of 24 or under among its five most valuable, and its two best prospects); a first-round pick it made this summer until the season starts;
- **memory**: a team that refused a deal refuses the same deal for the rest of the day, and a team will not trade away a player within 30 days of getting him.

**Saying no.** The answer is a reason in a word or two ("Not enough", "Not for sale", "No cap room", "No roster room", "He will not waive", "Window closed") and, when the gap is within a quarter, a counter: the smallest thing of the GM's it would add to say yes ("Add a 2028 3rd").

**Their own trades.** On each day the window is open, a seeded number of attempts, few early in the season, rising through the last ten days to the deadline, many on deadline day and at the draft, some through the summer **[my call; the rates are tuned to the scorecard]**. An attempt is one of:

- **a rental**: a team out of the race offers its best player of 27 or more on an ending contract; every contender or bubble team with room answers with the picks and prospects it values least that are enough; the seller takes the best answer by its own values, keeping salary when that is what makes it fit;
- **a hockey trade**: two teams whose needs fit each other swap players of like value, with a pick to even it;
- **a cap trade**: a team over next season's limit, or with no room to move, sends its worst contract with a pick to a team with space; a team under the lower limit counts taking salary as a gain.

Every attempt must pass both teams' "yes" and the rules of section 3.

**Calling the GM.** The same attempts can land on the GM's team. An offer to him waits in "Offers to you" for three days (to the end of the day on deadline day) and is a line in the news; he accepts or declines; unanswered, it lapses. A player on his trade block is twice as likely to draw one. When a season is closed without a human (the scorecard), his team trades as a computer team.

## 5. What the GM can do

On the Trades page, any day the window is open:

- **Build a deal**: pick a team; add players, prospects and picks on either side; choose the salary kept on each player going out. The page shows his staff's value of each asset and of each side, the cap space of both teams before and after, kept contracts used ("1 of 3"), and a clause that stands in the way. **Propose**: the answer is at once: done, or a reason and sometimes a counter he can take with one press.
- **Ask what it would take**: name a player on another team; the other GM answers with up to three packages from the GM's own assets he would say yes to, or "Not for sale".
- **Find a trade**: name one of his own players; every team's best offer for him is listed at once, best first (up to five), or that nobody has room.
- **Offers to you**: accept or decline.
- **Trade block**: put his own players on it or take them off; see every other team's block (the men it would move and what it wants: "A 1st", "A young D", "Anything").
- **Needs**: what the chosen team needs and what his own team needs.

The top bar shows the deadline and the days left while the window is open in the season.

## 6. Screens

Following the chosen board, showing only what is built:

- **Trades** (new, in the menu after Lineup; on a phone, in the bottom bar): three columns on a wide screen. Left: Offers to you, Your trade block, On other blocks (with a team filter). Middle: the deal (two boxes, "VANCOUVER GIVES" and the other team's, each asset with its value; kept salary; the clause box; cap lines), the balance ("YOU GIVE 62 · YOU GET 71 · +9 FOR YOU"), the buttons (Propose or Accept, Ask what it would take, Decline, Clear), the answer, and Find a trade. Right: what the other team needs, what you need, and the league's last ten trades. On a phone the columns stack: the deal first.
- **Draft and lottery**: a pick shows its owner, with "from TOR" when traded. A pick on the Draft page can be sent to the deal builder.
- **Player page**: his teams this season when more than one; "Trade" beside his name opens the deal builder with him in it.
- **Home news and the ticker**: trades as they happen; offers to the GM.
- **Contracts page**: kept salary beside dead money.
- Not shown, because not built: Talk, "Add a third team", "Give the others a last call", "Word around the league".

## 7. NHL numbers to hold (the scorecard, ten seasons, every seed)

New rows **[my call on every band; real figures are rounded from recent NHL seasons, which have about 90 to 110 trades a league year including minor-league ones this game does not have]**:

- trades a league year: 40 to 100;
- share of a season's trades made in the last 14 days before the deadline: 20% to 50%;
- first-round picks changing hands a year: 4 to 15;
- trades with salary kept, a year: 3 to 20;
- at the deadline, picks and prospects moving to teams in the bottom half of the standings: at least 65% of them;
- teams making no trade in a year: at most 8;
- the most players one team trades for in a year: at most 9;
- every trade legal when made (cap, roster, clauses, kept salary): 0 breaches;
- a champion with at least one player traded for that season: in 3 to 10 of ten seasons.

Existing rows keep their bars. The cap-floor rows that are out today (teams under the lower limit, lowest payroll) are expected to come in through cap trades; if they do not, that is reported, not tuned around.

## 8. Save and old saves

`state.trade` is new and optional: picks, offers to the GM, the trade block, the season's moves, kept salary, each team's refusals of the day. A league without it runs exactly as before (the pinned hashes stand). A new game has it. An old save gets it on load outside a summer, and after an old-style summer: picks from the data file for the drafts still ahead, each team its own for any year the file does not cover. Save version stays 3; the closed-season save stays under 6 MB.

## 9. Order of building **[my call]**

1. Owned picks: the data file, the state, the draft using owners, the yearly roll.
2. Values: players, picks, prospects, now and later, needs.
3. A trade: the rules, carrying it out (rosters, lines, stats row, kept salary, clauses), the record and the news.
4. Computer teams' yes and no, counters; the GM's commands (propose, ask, find, block, answer an offer).
5. Computer teams' own trades and their offers to the GM across the calendar; the deadline.
6. The scorecard rows and tuning.
7. The page's worker and views.
8. The screens.

# Working notes: the GM job (stage 3)

Not a design yet. Lines marked **[my call]** are Claude's proposals the owner has not agreed to. Related notes on rival GM personalities, no-move talks, cap dumps and the coach are in `notes-people.md`.

## Finding trades (owner, 2026-11-23)

The owner wants all five of these:

- Trade block: list players you would move and see who other teams have listed.
- Team needs: each rival's needs are visible, as accurately as your scouts and your relationship with that GM allow.
- Shop a player: your assistant GM calls around and comes back with real offers.
- Ask for a player: name a target and the other GM says what it would take, or that he is unavailable.
- Incoming offers: rival GMs call unprompted, more around the deadline and the draft.

The owner's worry: waiting a day or two for "shop a player" might be annoying. He floated a "find trade" button and wants to see how it feels in play before deciding.

Proposed shape **[my call]**: "shop a player" gives a first round of answers at once (the teams that are plainly interested and their opening offers), with better or late offers arriving over the following day or two as calls are returned. A setting makes all answers instant. To be tuned once it can be played.

## Rejections and playing teams off each other (owner, 2026-11-23)

- Owner agreed: a rival GM who turns an offer down gives a reason and sometimes a counter, depending on his personality and what he thinks of you.
- Owner asked whether real GMs take one team's offer back to another team ("the Leafs just offered this; he is going unless you beat it"). They do, and it is allowed.

Proposed shape **[my call]**:

- "Give them a last call": with an offer in hand, the GM can go back to any interested team and ask them to beat it. They may raise, hold, or walk away, by personality and how much they want the player.
- The GM can choose how much to reveal (that there is an offer, roughly what it is, which team), or bluff an offer that does not exist. A bluff that is called or found out costs trust with that GM, and word can get around.
- The team whose offer is being shopped may find out and pull it, or set a deadline ("I need an answer by tonight").
- Rival GMs do the same to the player: "I have another offer for him; can you do better?" may be true or not.

## Contract negotiations (owner, 2026-11-23)

- A real negotiation, not a single accept/reject: a back-and-forth with an agent who has his own personality and represents several players.
- Things to trade with: years, salary and how it is spread, signing bonuses, no-trade and no-move clauses (full or partial), promises (role, power-play time, not being sent down), and timing (sign early or risk free agency).
- What the player wants comes from his five feelings in the people layer.
- The assistant GM can handle routine deals under limits the GM sets **[my call, same hand-off rules as elsewhere]**.
- Wanted from the real NHL rules: offer sheets, arbitration, buyouts. (Burying contracts in the minors was offered and not picked up; leave out unless asked.)

Proposed shape for arbitration **[my call]**: eligible restricted free agents can file; both sides submit a number; most cases settle before the hearing; if it goes to a hearing the team argues against its own player, which he may hold against the GM by personality; the award is short-term, and above a threshold the team may walk away and lose him. Exact eligibility and thresholds to be checked against the current agreement when this stage is designed.

## Cap and roster rules (owner, 2026-11-23)

- Keep as close to NHL realism as possible: a salary cap that rises over time, a cap floor, and the real roster and contract rules.
- Signing bonuses and performance bonuses are not a focus for now (leave out of the first version; a contract is years, salary per year and clauses).

## How the AI teams work (Claude's proposed approach, 2026-11-23, not yet agreed)

- One value model underneath everything. Every AI GM can put a number on any asset (a player on his contract, a prospect, a draft pick, cap space) in the same unit. It comes from what he expects the player to produce over the contract (using his own team's scouting estimates, so teams disagree), age, the contract's cost against that production, and his team's needs, then bent by the GM's personality (overvalues his own prospects, loves size, trusts numbers or his eyes).
- Each team has a direction: contending, on the bubble, retooling, rebuilding. It is set from the standings, the roster's age, the cap picture, the prospect pool and the owner's patience, and reviewed at set points in the year. Direction changes how much the present is worth against the future.
- Every decision is that value model applied through that direction: trades offered and accepted, free-agent bids, draft picks (his own board plus need), re-signing or letting players walk, buyouts, waiver claims, call-ups. The human's offers are judged by the same model.
- Guard rails against exploits: a sanity check against league-wide consensus value so nobody is fleeced by a quirk; quantity never beats quality (three depth players do not equal a star); roster and cap legality always enforced; a GM notices if the same trick is tried twice.
- Fallible like people, not exploitable like a formula: mistakes come from imperfect information and personality (overpaying a veteran, falling for a hot streak), not from a loophole.
- Difficulty is how good the AI's information and patience are, not hidden bonuses.
- Tested by running the league with no human for 20 or more seasons and checking its health: every team cap-legal, dynasties rise and fall, bad teams recover through the draft, contracts and trade volumes look like the real league, no team hoards one position; plus scripted attempts at known exploits from other management games.
- Build order: the value model, then team direction, then each kind of decision, starting with re-signing and free agency, then the draft, then trades.
- Owner agreed (2026-11-23): rival GMs are competent but human by default (a sharp player builds a contender in a few seasons, not one), with a harder setting available. The approach above is accepted as the starting point.

## Free agency (owner agreed, 2026-11-23)

- A free agent weighs the whole picture using the five feelings, not just the highest offer: money (and term), role (line-up spot and promises), winning (contender or not), people (friends, former teammates, the coach, the GM's reputation among players), place (hometown, family, the city). Personality sets the weights (ring-chaser, hometown discount, mercenary).
- Opening day is a rush: top players sign within hours.
- His agent tells the GM roughly where he stands ("in the mix, but he wants a fifth year"; "leaning elsewhere").
- The GM can lose a player despite the best offer, and is told why.

## Design written (2026-12-08)



Part 1 of the GM job (contracts, re-signing, free agency, the cap, buy-outs) is designed in `2026-12-08-contracts-and-free-agency-design.md`. Left for later parts: trades and everything around them, offer sheets, arbitration, bonuses, clauses on new deals, waivers and the farm team, agents and negotiations as talks.

## Built (2026-12-08)

Part 1 is built on `season` and in the game from Version 58: Contracts page (expiring men, offers, qualifying, buy-outs), ten days of free agency, the cap as a rule. The ledger with every ruling is `docs/superpowers/reviews/2026-12-08-contracts-ledger.md`.

Open tuning choices for the owner (each moves scorecard rows both ways):
- Under-floor re-signing (a team under the lower limit re-signs more of its own men): brings "teams under the lower limit" and the league's payroll in; moves "Most goals by one player" (86 against 85) and "Contracts within 20% of the minimum" out. Not applied.
- Goalie prices set by hand from 86 overall up (real top goalies get 8 to 11% of the cap; the fit gives about 6%): brings "Fights, season 10" and "Payroll of the league" in; moves "Retired skaters aged 37 or younger with 50+ points" (6.3 on one seed against 6) and "Restricted men rated 88+ changing teams" out. Not applied.

Carried to the trades stage: a transactions log (an in-season signing stays on top of the news; a man pushed out by an arrival leaves the Signed list), the lowest payrolls (expected to come in once teams can trade), the age factor above 1.0 from 29 to 37.

## Design written: trades (2026-12-08)

Part 2 of the GM job (trades, owned draft picks, the trade deadline, kept salary, clauses, the Trades page) is designed in `2026-12-08-trades-design.md`. Left for later parts: GM personalities and trust, last calls and bluffs, talks, three-team trades, pick conditions, offer sheets, arbitration, waivers and the farm team, an "Auto trades" switch, pro scouting, the expansion start.

## Owner, 2026-12-13: re-signing over days, talking, visual boxes

"i would like the resign phase to be a few days. and we have the ability to talk to them. I also think i want more things to be visual, like maybe a red UFA box for when they are ufa or something like in the image i've sent." (The image: another hockey game's contract list, one column per season, a red UFA box in the season after a deal ends, coloured clause badges.)

Designed in `2026-12-13-resign-days-and-talks-design.md`, plan `plans/2026-12-13-resign-days-and-talks.md`. **[my calls]** five days; wants (money, term, winning, staying) and a mood; four things to say and a clause as a sweetener; "thinking" answers the next morning; no promises yet (nothing reads them); no sentences in a real player's mouth.

## The owner on young stars (2026-12-15)

Version 66 made every player of 23 or under rated 88+ a flat "Not for sale" on other teams. He asked: "What do you mean players under 23 are not for sale? Like no player under 23 will ever be traded". Told it was only the eleven young stars and offered a price in place of the flat no, he said: "Yes make them cost a fortune."

**[my call]** The price is one and a half times what the man is worth to his team. Computer teams still do not offer their young stars or trade them among themselves. Each team's three best men are still a flat "Not for sale" (asked of him separately).

## Clauses (2027-01-02)

The owner, asked what was next: "Contract clauses? More cohesion?", then "Start contract clauses". While it was being built: "and make sure things dont move around too much if i open a header or something".

Built: a partial list of 5 to 20 teams beside the full no-trade and no-move; any of them for the whole deal or its first seasons; a man short on money asks for the clause that would settle it, and a smaller one can still do it; other teams hand theirs out about as often as the real contracts do.

His list is his own. Men who want to win keep off losing teams, settled men block the teams that would come for them, most name a rival or two, and the rest is their own business. He hands it in once a season. Asked to waive, he may name teams he would go to, and he means it. He minds more when this GM gave him the clause, and he brings it up in the next contract talk.

**[my calls]** A full no-trade is worth about 5% of his price and a no-move about 7%, up to twice that for a man it means a lot to; only a full one for the whole deal buys a year. Nobody gets one for a season before he is 27. A real contract's partial list is ten teams, as the file does not say. The GM sees his own men's lists on the player page; for other teams he sees whether the team in the deal is on it.

Left for later: lists a man rewrites when he is asked, agents, bonuses.

## Nothing jumps (2027-01-02)

Measured on every page by pressing each section, header and toggle and comparing where things stood. Fixed: the name and team columns on Stats and Standings when the other stats open, and the short message after an action, which took a line at the top of the page and now floats. The clause controls hold their room before they are used.

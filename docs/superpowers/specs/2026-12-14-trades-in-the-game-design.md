# Trades in the game: the Trades page and the other GMs

Written 2026-12-14 from `2026-12-08-trades-design.md` (sections 5 and 6), `2026-12-14-communication-design.md` (sections 1 and 3), `notes-gm-job.md` ("Finding trades"), `notes-screens.md` ("Trades") and `the-point.md`. Lines marked **[my call]** are Claude's; the owner can overrule any of them.

The trade engine is built and held to NHL numbers (trades plan, Tasks 1 to 6). This design puts it in the game. It replaces Tasks 7 and 8 of the trades plan, which were written before Talk existed.

## The idea

A trade is a talk between two GMs. An offer is a call from a man with a name. A no is his no, in his words. The Trades page is where you build the deal; the thread with that GM is where it was said, and it stays there.

## 1. The other GMs are people

- One GM for each of the other 31 teams: a name and a light way of talking (how much he says; dry, even or warm). Invented, made from the league's seed, the same in every load of a save. **[my call]** Nothing is stored for him: he is worked out from the seed and his team.
- He has a thread on the Talk page like a scout: "GM, Toronto Maple Leafs".
- His leanings (picks, young players, proven men), his memory of you and "let me think" come in the next part. So do "What else would you do?", the assistant GM as a person, and handing offers to him.

## 2. What is said

- **He calls.** An offer to you arrives as a message in his thread: the trade as a card (what each side gives), one or two sentences on why he is calling, and three things you can do: Accept, Decline, Work on it (opens the deal in the Trades page). The same offer is listed under "Offers to you" on the Trades page and is a line in the Home news. It waits three days, as now, then lapses; the card then reads as lapsed.
- **You propose.** The deal you built goes into his thread as a card. His answer is the next message: a yes, or a no in his words for the reason the trade engine found (not enough, not for sale, no cap room, no roster room, the player will not waive, not today, nothing in it for his team), with his counter as a card when he has one ("Add it" puts it in the deal). The Trades page shows the same answer under the deal.
- **You ask.** "What would it take?" for one of his players: he answers with up to three packages as cards, or that the man is not for sale. "Who are you moving?": he names the men on his block and what he wants back.
- A deal the rules forbid (the cap, a roster limit, the window) is never sent: the page says which rule, in the rule's words, and Propose is off. That is the league's rule, not his answer.
- **Find a trade** stays a button on the Trades page that lists every team's best offer for one of your players at once (the owner's worry: waiting for it may be annoying). **[my call]** When the assistant GM is a person, he will be the one who called around.

## 3. How he speaks

- One way to speak, as for the scouts: the game decides what is true (his team's direction, what it needs, the deal, his answer and the reason), then the words.
- A built-in line, put together from short pieces of talk, shows at once. The AI's line replaces it when it arrives and is kept in the save. No switch.
- The AI is given only what he would know: who he is, his team's direction and needs in plain words, the pieces of the deal by name, what he decided and why, and what was said earlier in the thread. It adds nothing about a player that is not there and no numbers.
- The words are a GM on the phone: short, about the deal. He does not describe himself. No line uses "always" or "never" to make a character of him. He says "team".

## 4. The Trades page

As section 6 of the trades design, with these changes:

- The other team's box is headed by the team and its GM's name; a link opens his thread.
- "The answer" under the deal is his message (his words, and a mark for yes or no), not a status word.
- "Ask what it would take" and "Who are you moving?" write to his thread and show his answer on the page.
- Values shown are your own staff's. Nothing of the other team's inner numbers is sent to the page.

Also from that section: the deadline and days left in the top bar while the window is open in the season; a traded pick reads "from TOR" on the Draft and lottery pages; "Trade" beside a player's name opens the deal with him in it; his teams this season on his page when more than one; kept salary beside dead money on Contracts; trades and offers in the Home news.

## 5. Keeping tabs

- An offer has a clock (three days). An unread dot on Talk, a count on the Talk link and a line in the Home news tell you it is there. If you sim past it, it lapses. **[my call]** Stopping a long sim on the morning an offer arrives comes with the hand-off to the assistant GM, in the next part, so that the stop and the way to turn it off arrive together.

## 6. Saves

- A new game has trades on.
- An old save gets trades on load (the engine's `enableTrades`), after the market is switched on. Its Talk threads are kept; GM threads start empty.
- A message keeps the names of the pieces as they were when it was said, so a thread still reads right after a player has moved on or retired.

## 7. Not in this part

GM memory and trust; leanings; "let me think"; "What else would you do?"; the assistant GM as a person and the hand-off; stopping a sim for an offer; three-team trades; asking a player to waive; talking to agents; fan posts and breaking news about a trade; typing your own words.

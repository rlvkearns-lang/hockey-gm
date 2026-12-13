# Re-signing over days, contract talks, a visual contracts table

Owner, 2026-12-13, with a picture of another hockey game's contract list: "i would like the resign phase to be a few days. and we have the ability to talk to them. I also think i want more things to be visual, like maybe a red UFA box for when they are ufa or something like in the image i've sent."

This changes part 1 of the GM job (`2026-12-08-contracts-and-free-agency-design.md`). Everything stays behind the `market` switch. Lines marked **[my call]** are Claude's.

## 1. The re-signing window lasts five days

- The window opens when the draft ends, as today, on **day 1 of 5** **[my call: five; the real gap between the draft and July 1]**. "Next day" moves it on; after day 5 the window closes exactly as today (the men not kept go to the pool, free agency opens on its day 1).
- Computer teams re-sign their men across the days: each team has its own day (seeded), and on that day it signs the men it keeps. Who is kept, on what terms, and who reaches the pool are the same as today; only the day differs. Men it lets go stay on its list until the window closes.
- Each signing of the day is in the summer's signed list with its day, so the page can show "Day 2: …".
- The GM's staff (auto contracts) decide on the last day, as today.
- An old save that is inside the window reads as day 1.

## 2. Talking to an expiring man

A talk is with one of the GM's own expiring men, inside the re-signing window. It is the first piece of the Talks screen (notes-screens "Talks"); promises are not in it yet because nothing reads a promise yet (the game shows only what is built).

**What he wants.** Every man has two wants out of: money, term (a long deal), a short deal, winning, staying. They come from who he is (his personality: loyal, ego, team; his age; whether his team is contending) and are fixed for the summer. Hidden until he is asked. **[my call]**

**His mood**: cold, cool, open, warm, keen (starts open; a loyal man starts warm, a high-ego man cool). Shown as one word with a colour.

**One talk a day with each man**, and one offer a day to each man. What can be said (each once a summer per man) **[my calls]**:

| Said | What happens |
|---|---|
| Ask what matters | His two wants and the years he prefers are shown from then on. |
| Sell the direction | He wants winning: a contending team warms him and his ask drops 4%; a rebuilding team cools him. Otherwise nothing. |
| Ask him to stay for less | He wants staying: his ask drops 6% and he warms. He wants money: he cools and will not talk the next day. Otherwise his ask drops 2%. |
| Offer security | A no-trade clause on the new deal is worth 3% of his ask, a no-move clause 5% (only for a man who will be 27 or older in the deal's first season, as in the NHL). Chosen on the offer form, not said. The clause is real: the trade rules read it. |
| Last offer | On his standing offer: a man who is open or warmer accepts when it is within 4% of what he would take; otherwise he breaks off and will not talk again until free agency. |

**Answers to an offer.** Yes when its worth reaches what he would take (his ask after the talks, times the reservation already in tuning). **Thinking** when it is within 7% of that: he answers the next morning, yes or no by a seeded draw that his mood weights (keen 85%, warm 70%, open 45%, cool 20%, cold 0). Otherwise no, with his counter as today. A no to an offer under 85% of his ask cools him one step. A cold man will not talk until free agency. (The old rule "three refusals" goes.)

Nothing a real player "says" is written as a quote: the talk shows labels (his wants, his mood, his ask and how it moved), never sentences in his mouth.

Computer teams do not talk; their decisions are unchanged. Clauses on computer teams' new deals are left to the trades stage.

## 3. A visual contracts table

- **Boxes, not words**, for a deal's end and its clause: a red **UFA** box, an amber **RFA** box; clause badges **NMC** (red), **NTC** (amber), **M-NTC** / **M-NMC** (green). The same boxes wherever these appear: Contracts, Free agents, the player page's contract line.
- The Contracts table gets **one column per season** for the next five seasons. A man's cap hit sits under each season his deal covers; the season after his deal ends holds his UFA or RFA box; later seasons are empty. A total row sums each season. Dead and kept money has its own rows under the players.
- Columns before the seasons: position, name, potential (stars, coloured as on the player page), overall, age, clause.
- The expiring list keeps its offer controls and gains: the day ("Day 2 of 5"), his mood, his wants (or "?"), a Talk control, the clause choice on the offer form, and "Thinking" as an answer.
- On a phone the season columns scroll sideways inside the table; the page itself never scrolls sideways.
- No explaining sentences; labels and numbers.

Going forward **[owner]**: prefer a visual mark (a coloured box, a badge, an icon) over a word for any status. Added to notes-screens.

## 4. Numbers that must not move

- The ten-season scorecard's market rows read the same as before this change (the same men kept, signed and let go): checked by a test that compares a summer played day by day with the one-step closing, and by one scorecard run.
- Save version stays 3; the new fields are optional; a save round-trips byte-exact.
- Stream labels start with `market:`.

## 5. Build order

1. League: the five days, wants, mood, talks, thinking, the clause on a re-signing.
2. Page: the day, Next day, the talk control, mood and wants, the clause choice, the day's signings.
3. Page: the season columns and the boxes on Contracts, Free agents and the player page.

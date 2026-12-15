# Trades in the game: left for later

From the ledger (`2026-12-14-trades-in-the-game-ledger.md`). The earlier list for the trade engine (`2026-12-08-trades-deferred.md`) still stands.

## The page

- A man who is both not for sale and has a clause reads three lines on his row.
- A rule's words do not say whose team they are about.
- The Home news line of an offer that is gone still links to Trades.
- No count of waiting offers on the Trades link in the menu.
- "from TOR" and "held by" are words; logo chips would read faster.
- A gone offer is told by matching the refusal's words (`isGone`); a refusal code would be safer.
- `app.status("Not shown: …")` wording.
- In the playoffs the Week's bar can pin at full while games remain.
- A man the GM just gave away reads "Not for sale" where the league says "Cannot go straight back"; held prospects are not marked.
- The draft-picks test no longer pins where the "from" mark sits.
- The page's own copy of `listOf` (views-trade.ts) repeats the league's.

## Prices

- A first is part of only 14 to 21% of deadline sales of men rated 87+ (returns lean to young men and prospects).
- One 90+ rental went for one prospect in sixty seasons (Tage Thompson, seed 5).
- A star rental was flipped twice in 35 days.
- Thin edges: firsts a year 4.0 on seed 5; firsts for a man under 82 at 0.9 on seed 5.
- A man of 24 rated 83 on a mid contract with term goes cheap (Peterka and a prospect for a goalie rental; Byfield for Ristolainen and a 5th): right by the ratings, odd to a fan who knows the names.
- Find a trade for a star with term can bring five pieces (Hronek: a prospect, three firsts and a second).
- Re-signing gave Fantilli (82) $13.8M: a market oddity, not a trade one.
- Top goalie prices (open question for the owner).

## Scorecard and tests

- "Pieces a side" counts an empty side as 0 (reads about 1.43 for about 1.5).
- The low-first row counts a first given for future considerations.
- Summer trades are read on the closed state (a man gone reads as 0).
- Thin samples in the "fewer pieces" pin; the same-day offer lapse has no test of its own; console.log in two tests; the 0.7 bound on shared GM lines is loose.

## Words

- GMs share lines on banks of two or three: the wording pass, and more lines per bank.
- The real AI voice has only been tried against a stand-in.

## Not built yet (the design's later parts)

- GM memory and trust, leanings, "let me think", "What else would you do?".
- The assistant GM as a person, and the hand-off.
- Longer sims (End of season) stopping for an offer.
- The league reacting to a trade: posters, breaking news.
- A Trades board on the design canvas.

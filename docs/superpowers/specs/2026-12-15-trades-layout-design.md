# Trades page, layout A (design)

2026-12-15. Written from `notes-screens.md` ("Trades page, second look") and the chosen board
`docs/superpowers/design/night/NightTradeA.dc.html`. Calls of mine are marked **[my call]**.

## Why

The owner on the first Trades page (Version 66): "The trades page is a bit of a mess", "Theres just a but too much
stuff going on". He picked board A and changed one thing: "i like A, but insterad of the side thing coming up, move it
to a totally different screen, where you can see a full page of team players, with trade value etc."

The bar for this page: one thing on screen at a time. Nothing the page can do today is lost; it is put where it
belongs. No rule of trading changes; this is the page only.

## The page in one look

`Trades` has four tabs and one extra screen:

| Address | Screen |
|---|---|
| `#/trades`, `#/trades/<TEAM>`, `#/trades/offer/<id>` | **Deal** (as today: plain, a team, a deal loaded from an offer) |
| `#/trades/offers` | **Offers** |
| `#/trades/blocks` | **Blocks** |
| `#/trades/league` | **League** |
| `#/trades/add/mine`, `#/trades/add/theirs`, `#/trades/add/block` | **Add**: a full page of one team's players |

The tabs are links, so Back (and the two-finger swipe) walks through them like any other page. The head of every tab:
"Trades" and, on the right, the window in small blue capitals: `DEADLINE MAR 5 · 108 DAYS`, or `WINDOW CLOSED`.
The Offers tab carries its count (`Offers 3`); no count when there are none.

## Deal

A centred column, at most 860 px wide. Top to bottom:

1. **Two team cards**, side by side on a laptop, stacked on a phone (mine first).
   - Head: logo, team name, then one line of facts in small capitals: cap space, direction, record
     (`$2.1M · BUBBLE · 8-9-2`). The board also shows a contract count (41/50); the game has no contract limit, so it
     is left out.
   - The other team's name is the team picker (the name with a small chevron; a plain `<select>` drawn to look like
     the name), with two small arrow buttons beside it for the previous and next team. With no team chosen the card
     reads "Choose a team" and has no "+ Add".
   - One row for each piece of the deal: the name (a link to the player, as now), an `NTC` / `NMC` badge if he has
     one, a second line (position · overall · cap hit → last season), the value on the right, the `$` mark when his
     contract is a burden, and × to remove.
   - One button under the rows: `+ Add`. It goes to the Add screen for that side.
2. **One balance bar**: what you give (big number, left), what you get (right), the difference between them in words
   of the board (`+9 FOR YOU`, or the signed number), one bar under them.
3. **The rule in the way**, when there is one (`Window closed`, a cap problem, `He will not waive`), in the rule's own
   words, with the clause line that causes it.
4. **More** (closed by default; a quiet link at the right under the bar). Inside: salary kept for each player of the
   deal (None / 25% / 50%) and "Kept contracts 1 of 3"; cap space before → after for both teams; clause lines that do
   not block; what each team needs. **[my call]** These are the things he looks at once in a while, so they wait
   behind one click; the game remembers whether More is open for the visit.
5. **The other GM**: his initials in a circle (a link to his thread in Talk) and his line, when he has said one about
   this deal: his answer to a proposal or question, or the line of the offer the deal was loaded from. No line is
   invented before he has spoken; then only his initials and name show. His yes or no is the drawn mark beside the
   line, as now.
6. **Buttons**: `Propose` (or `Accept` while a loaded offer is unchanged), `What would it take?` (when the deal is
   only one of his players), `Who are you moving?` (**[my call]** while his side of the deal is empty),
   `Decline` (a loaded offer). `Clear` is a quiet link, shown when the deal has a piece.
7. **What came back**: his counter with "Add it", his packages as cards with "Load", the men he is moving as rows.
   As now.

## Add: a full page of the team's players

`+ Add` on a card opens this screen; it replaces the list that used to drop open under the card.

- Top: `‹ Deal` (back to the deal), then logo, team name and the same line of facts. On the right the one button of
  the page: `Add 2` (the number ticked; off at 0). On a phone it is pinned to the bottom.
- Chips to narrow the list: All, LW, C, RW, LD, RD, G, Prospects, Picks.
- A table, one row per player, sorted by trade value, highest first. Pressing a column head sorts by it (again to
  turn it round).

| Column | What |
|---|---|
| tick | adds him to what will be added; a row already in the deal is ticked and greyed |
| Player | name (a link to his page); a green dot when the other team wants him; an amber dot when he is on a block; `NTC` / `NMC` badge; a small lock and grey row when he cannot be added, with the rule's own words as the lock's label (`Not for sale`, `His contract is ending`) |
| Trade value | a bar and the number |
| Pos, Age, Ovr | |
| Pot | potential as stars, coloured as on the player page (red low, yellow medium, green high, grey locked in) |
| Cap hit, Until | |
| GP, P | this season (W for a goalie's P column is not shown: a dash) |

- Under the players: a `PROSPECTS` group (name, value, position, age, potential, the team he plays for) and a
  `PICKS` group (the pick, whose it was, value). The board's "top-10 protected" is not in the game and is left out.
- On a phone a row is two lines: tick, name with dots and badges, the value on the right; under it position, age,
  overall, potential stars, cap hit.
- `Add n` puts the ticked pieces in the deal and returns to the Deal. Back without pressing it adds nothing.
- The green dot **[my call]**: he fits something the other team needs, by the test the league already uses when it
  weighs a deal. It shows on my players (the other team's wants) only; if the league has no such test for a man, no
  dot is drawn.
- `#/trades/add/block` is the same screen over my own players, for my trade block: the button reads `Add 2 to block`
  and returns to Blocks.
- Opened with no team chosen (`add/theirs`), the screen sends him to the Deal.

## Offers

One card per offer, newest first: the team, the GM's name, the days left as the drawn mark, the deal in two short
lists (gives / gets), his line. Buttons: `Accept`, `Work on it` (loads it into the Deal), `Decline` (quiet). An
offer that has gone shows its lapsed mark and no buttons. No offers: the tab is there and reads "No offers".

## Blocks

- **Your block**: the men on it (name link, line, × to take him off) and `+ Add` (the Add screen over my players).
- **Find a trade**: the player to shop, `Find`, and each team's best offer as a card with "Load". **[my call]** It
  lives here because it is the same act as putting a man on the block: asking who wants him.
- **Other blocks**: the filter by team and the rows; pressing a row loads the man into the Deal.

## League

"Around the league": the last ten trades with their dates, as now.

## What stays the same

- The deal is kept while he looks at a player, a tab or the Add screen, and comes back; a new game or a load drops it.
  The address rules for the kept deal stay (plain address, its team's address, its offer's address); the new
  addresses (`offers`, `blocks`, `league`, `add/…`) never start a fresh deal.
- Names are links everywhere; rows that act keep the cover-button pattern.
- The AI is asked for the GMs' lines as now; built-in words stay until it answers.
- Every word says "team". No sentences on the page except a person's words and a rule's own words.
- No horizontal scroll at 390 or 1280; the Add table may scroll sideways inside its own box on a narrow laptop.
- The look is the Night look (colours and type in `docs/superpowers/design/night/README.md`).

## Data the page needs that it does not have

- `TradeTeam.record` ("8-9-2").
- On a player's `AssetRow`: `pos`, `age`, `ovr`, potential stars with their colour, `capHit`, `until`, `gp`, `p`,
  `clause` (`NTC` / `NMC`), `onBlock`, `wanted` (my players, when another team is chosen). Prospects: `pos`, `age`,
  potential, team. All of it exists in the league already; this only carries it to the page.

## Not in this version

Three-team trades ("Add a team"), pick protections, typing your own words to the GM, the GM's memory of past deals.

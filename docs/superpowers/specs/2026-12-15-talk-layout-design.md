# Talk page, layout A ("Messages"): design

The owner chose board A of the three Talk drafts (`docs/superpowers/design/night/NightTalkA.dc.html`). This is how the
real game's Talk page takes that layout. The board shows the finished game; the game shows only what is built: today
the people who talk are scouts and other GMs. Lines marked **[my call]** are mine, not his.

Read with: `docs/superpowers/the-point.md`, `docs/superpowers/specs/notes-screens.md` (standing rules).

## What changes for him

- Talk reads like a messages app: a list of conversations, and the open one as bubbles, his on the left, the GM's on
  the right, the day between.
- On a laptop the list and the open talk sit side by side. On a phone it is one at a time: the list, then the talk
  with a back mark in its head.
- A dot says unread. An accent bar on the left edge of a row says he is waiting on you (a letter you can still answer,
  an offer still open).
- The things you can say are rows under his line, not small buttons.

## Addresses (unchanged)

`#/talk` the list. `#/talk/<who>` one talk. Nothing else is added.

## The frame

- Wide (over 900 px): two columns in the page. Left: the people column, 290 px, stays in view while the talk scrolls
  (sticky, its own scroll when it is taller than the screen). Right: the open talk; its words run in a column capped at
  640 px.
- At `#/talk` on a wide screen the newest conversation is open in the right column, and is read, as in a messages app
  on a laptop **[my call]**. The address stays `#/talk`.
- Narrow (900 px and under): `#/talk` shows only the list and opens nothing; `#/talk/<who>` shows only the talk.
- No right-hand person panel yet ("What we know", promises, how he takes things are not built).

## The people column

- Title "Talk".
- Filter chips: All, Scouts, GMs. A chip is there only when that kind has a conversation; with one kind only there are
  no chips. The choice is kept while the game is open (not in the address). A filter hides rows; it does not close the
  open talk.
- Rows, newest first. Each row: a round chip with his initials (two letters, first and last name); his name (one line,
  cut with an ellipsis); his role in small mono capitals ("SCOUT · WHL", "GM · CGY"); the day of his last line at the
  right in mono; the start of the last line in serif, one line, cut with an ellipsis ("You: …" when the GM spoke last,
  as now).
- Unread: a blue dot (#7ec4f0) under the day, with the count as its accessible name ("3 unread"). No number is drawn.
- Waiting on you: a 3 px accent bar (#e8b84a) down the row's left edge.
- The open conversation's row has the raised ground (#1f2226) on a wide screen.
- No conversations: "No messages", as now.

## The open talk

- Head: on a narrow screen a back mark `‹` (a link; where it goes is the page's back rule from the trail, "Talk" by
  default); his chip; his name as the heading; under it his role in mono capitals (a scout: his region's job as now; a
  GM: "GM · Calgary Flames"). A GM's name is a link to Trades with his team (`#/trades/<TEAM>`).
- The day between: when a line's day differs from the line before it, a centred mono line with the day ("NOV 17",
  "Off-season", "Draft 2027": the words the view already gives).
- His line: a bubble on the left, ground #1f2226, 14 px corners, serif 17 px, at most 78% of the column.
  The GM's line: a bubble on the right, ground #3a3322, sans 15 px.
- A yes or no on a GM's answer stays as the small mark at the start of his bubble.
- The man a scout's line is about: his name as a link under the bubble in mono (opens his page, with the hover card as
  elsewhere); plain text when he can no longer be opened.
- Trade cards (an offer, packages, a counter) sit in the flow under the bubble at the column's full width, with the
  buttons they have now (Accept, Work on it, Decline; Load). The rule's words after a refused Accept stay beside the
  card.
- "Who are you moving": the men as rows under the bubble (name, what he wants for him as a badge), as now.
- The things to say: under the line they answer, as full-width rows (each a button: the words at the left, 15 px, a
  1 px line between rows), not chips. A row is pressed once; a refusal's few words show under the rows. After the
  answer the rows go and the talk is drawn again, as now.
- While a line is being written the bubble holds the writing mark (three dots); the words take its place through the
  same path as now.
- The talk opens at its newest line, as now.

## What the views must give

- List rows: `kind: 'scout' | 'gm'`; `waiting: boolean` (he has a line the GM can still answer: a scout's letter with
  choices not yet picked, or an offer that is still open); `role: string` for the row ("SCOUT · WHL", "GM · CGY").
- A thread: `kind`, and for a GM `team` (the three letters).
- Nothing else changes in the worker; no new command.

## Not in this version

The person panel; promises; players, the coach, the assistant GM, agents and the owner as people to talk to; typing
your own words; the report card of several kids in one line (a scout's line is about one man today).

# Every team on the draft clock: left for later

Published as game Version 65 (commit 43ac3da). Nothing here stops play.

## The draft page
- A click on a draft button in the tenth of a second while a pick by the clock is being made is dropped with no sign.
- After a pace change a team's planned time out can flip on or off on screen (the shown clock jumps; the pick itself is on time).
- A last pick that lands in the few milliseconds of a page redraw does not go on to Re-signing by itself (the top bar's step still does).
- A `gone` line names the city in words while the picks list shows badges.
- At 390 wide the band's lines push the picks list down to about four rows.
- At Quick the AI is still asked for a "still there" line that leaves the page in seconds (it is kept in Talk).

## The scouts' words
- The `still` bank has six lines (a bank test fixes the count); more plain lines wanted: "Nobody's taken {last}. I would.", "I haven't moved off {last}.", "It's {last} for me again.", "{last} is right there for us."
- A "three more before us" count can reach a later AI prompt through the scout's earlier words.
- `hard|And there goes {last}. I did say it.` was kept by my call (D.10); one line to remove if the owner finds it sour.
- Lowercase-initial names and a capital after a sentence break in the waiting lines are not specially handled.

## Tests
- The whole 224-pick draft by the ticker is tested for two rounds only (the full one ran past 55 s); the two-round test takes about 20 s and could flake on a slow machine.
- The fresh-`gone` band test plants hand-built lines.
- `pickWait`: no upper bound test on a long wait without a time out; `TEAMS = 32` is written as a number.

## Code
- `syncFromWorker` does not check `epoch`; a late sync during a second load can briefly show a bar clock (picks stay blocked).
- `waitingOf` assumes overall = index + 1.
- `unpicked` in `views-talk.ts` copies the class list once per gone man asked about (cached).

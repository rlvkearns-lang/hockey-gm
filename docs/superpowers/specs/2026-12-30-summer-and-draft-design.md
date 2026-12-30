# Summer and draft day

Owner, 2026-12-30: "Start summer and draft". Model for how it plays: HLM's lottery and draft screens. Look: the new front office (raised cards, teal, the rail).

## The summer has dates

One function (`summerDays` in `packages/league/src/season-day.ts`) gives every step a day; `calendarDate` says which one today is. The trade and medical clock (`seasonDay`) is unchanged.

| Step | Day |
|---|---|
| Lottery | 16 days before the draft, at least 2 days after the final |
| Combine | 11 days before the draft, after the lottery |
| Draft, round 1 | the last Friday on or before June 24 |
| Draft, rounds 2 to 7 | the day after |
| Re-signing, days 1 to 5 | June 26 to 30 |
| Free agency, days 1 to 10 | July 1 to 10 |

A late final pushes the steps after it; nothing goes backwards. The Calendar lists the dates and opens on the month it is.

## Lottery

The sixteen teams with their odds before anything is drawn. One button runs the whole show, slow for the top five; another skips to the end.

## Combine

Between the lottery and the draft. Once the season is over interviews are there, not on the lottery or the draft page. Leaving it is a choice: "Start draft".

## Draft

- Clock on top: who, which pick, the time, the next teams.
- One main button: "Sim to my pick". "Next pick" beside it. Pace and auto draft are put away.
- The board starts high on the page. Beside it: the picks (newest on top, trades between them) or the man he opened.
- His pick: time out, and trade the pick. Any pick not made yet can be pressed: his own finds offers; another team's says what it would take.

## Trades on the floor

`packages/league/src/draft-floor.ts`, before each pick, from its own stream per pick, so one pick at a time and all at once end the same.

- A team far down the board moves up when the man it would take now is much better in its own eyes than what will be left at its own pick, and the team on the clock wants somebody else.
- A team with the pick buys a player with it.
- Teams call the GM about his pick when he is on the clock, and now and then a team on the clock calls to move back. The offer is gone when the pick is made.
- Every price goes through the same `answer` the GM's own deals go through on the selling side.
- About 15 to 25 trades a draft, a few of them in round 1.

## Not in this stage

Interview wording, salary retention amounts, the Talk page.

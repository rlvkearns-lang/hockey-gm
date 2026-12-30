# The trades stage (2026-12-30)

Owner: "Start trades". What he has said about them: "why can i only choose to retain 50 or 25 percent? why are the buttons so small and terrible"; "i dont want a drop down menu ... an arrow key to swap to
different teams, as well as having the dropdown option"; "a way to add multiple players or picks and do a find trade, then maybe a popup ... would like the team rank and record somewhere"; "Theres just a bit too
much stuff going on"; "no cohesiveness". Yardstick: how Hockey Legacy Manager lays a trade out (a card a team, big rows, an Add button across the card, square arrows on the other team's card).

## League

- **Salary kept**: any whole percent up to 50 (`Asset.keep` is a number). A computer team that needs help with the cap asks for what it needs, rounded up to 5, and 50 only when that is not enough.
- **Find a trade at his price**: a share he sets on his own man is part of the question, so every offer that comes back is one the other team has said yes to. Unset: they ask for it only when the cap needs it.
- **GMs call.** Measured first: a season brought one to three offers. Other teams now call him on their own (`trade-calls.ts`): now and then in the autumn, more over the last three weeks, most on deadline day, more
  when he has men on his block. Half open low and can be talked up; a team that was turned down may come back with a better one. They also call to sell a man he could use. The computer teams' own trades are untouched
  (their own stream), and the scorecard's leagues (every team run by its staff) get no calls.
- **A clause means a talk.** His own man with a no-move or no-trade clause (or a team on a modified list) has to be asked before the deal can go in. He answers in his own thread. What he makes of it: where the
  team is going, where his own is going, his age, how loyal he is, whether he has been asked before. The answer stands for the season. A man who was asked and is still here remembers it when his contract is up.
  The other team's men are asked by their own GM, as before.

## Screens

Tabs, one line on a phone: Deal · Offers · Find · Block · History.

- **Deal**: a card for each team (logo, name, record and place, cap room now and after). Each piece is a big row: rating, name, position, age, term and cap hit, value, clause mark, ×. A man's row carries his own
  "Keep" control: − and + (5 at a time) with the share and the dollars, and a slider when opened for any percent. Add is a button across the card. The other team's card has two square arrows and its name opens the team list
  (all 31, with record and place). No folded extras: what each team needs is a line on its card.
- **Offers**: cards that read what comes and what goes, with Accept, Work on it and Decline on the card.
- **Find**: arrows and the team list instead of a drop-down (his own team first), the player table, and a bar that stays at the bottom with what is picked. The offers open over it, one at a time.
- **Block**: his men, and everybody's, with arrows for the team and the column heads (or the sort button on a phone) instead of drop-downs.
- **History**: every trade kept, both sides with logos.
- Every button is at least 44px.

## Later

Three-team trades, conditions on picks, offer sheets, waivers, GMs with memories of the last deal.

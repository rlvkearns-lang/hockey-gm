# Penalties, special teams, overtime and shootout: design

Written 2026-12-05 from the owner's notes (`notes-engine-play.md`, lines 149-160), Part B of `2026-11-24-engine-round-2-design.md`, and the working agreement's "Play sooner" section. The owner asked for this round to be kept lean: a league's standings and scoring need penalties, power plays, overtime and a shootout, so those are built; the rest waits. Choices that are mine are marked **[my call]**.

## 1. Goal

A game ends with a winner, in regulation, overtime or a shootout, and its totals read like the NHL at all strengths: about 3 power plays a team, about one in five converted, a few empty-net goals, rare short-handed goals. The 5-on-5 play built so far holds.

## 2. What is in, and what waits

In:
- Minor penalties that come out of real actions, a rare double minor, delay of game for the puck over the glass.
- The delayed penalty with the extra attacker.
- The penalty box and the clock: 5-on-4, 4-on-4, 5-on-3, 4-on-3, 3-on-3; release on a power-play goal.
- Power-play and penalty-kill units and shapes; no icing for the short-handed team.
- The pulled goalie late in a game, and empty-net goals.
- Overtime: 3-on-3 for five minutes in the regular season, full 5-on-5 periods in the playoffs. Shootout.
- The record: penalty minutes, power-play and short-handed numbers, time on ice by situation, the winner and how.
- The measurement tools run on all four cores, and one re-tune.

Waits **[my call]**: majors, misconducts, fights, scrums, penalty shots, too many men, goalie penalties, the coach's challenge, the agitator badge and Cool Head, bench commands from the GM, referee crews, game temperature. A shootout played out on the ice (it is computed for now, see section 9). Injuries.

## 3. Rules of the game given to the engine

`GameSetup` gains `rules?: { overtime: 'regularSeason' | 'playoff' | 'none' }`. Default `regularSeason` **[my call]**: every caller wants a winner. `none` keeps today's behaviour (a tie stands) for tests that need exactly three periods. The existing test that asserts exactly three periods is not a calibration bar; it is changed to pass `none`.

## 4. Penalties

A penalty is never a dice roll on a timer. It is a second outcome of an action the engine already resolves **[owner, round-2 design]**:

| Action going wrong | Calls |
|---|---|
| Poke or stick check that misses (`beaten`) or reaches from behind | tripping, hooking, slashing |
| Stick lift or stick check on the hands, a tired reach | hooking, slashing, high-sticking (rare double minor) |
| Hit near the boards on a man facing them | boarding |
| Hit on a man who has not had the puck inside the release window | interference |
| Hit landed high, or a second shove after the puck is gone | roughing |
| Pin or tie-up in a board battle or at the net front | holding, cross-checking, interference |
| A hard clear or pass that leaves the rink from the defensive zone untouched | delay of game (always called) |

Each row has a base chance in `TUNING.penalties`. The chance is scaled by the offender's `discipline` (the main term; this is the first use of the rating), `aggression` for the hit rows, his tiredness, and how beaten he was (a man chasing from behind fouls more). `poise` scales fouls taken under threat near his own net. The referee's strictness is one fixed number **[owner]**, fitted so a team gets about the NHL's power plays a game.

Valuation matches execution: a check, a hit or a clear that carries a penalty risk is valued with that risk times the cost of a penalty (the expected goals against over a kill, one tuned number), so undisciplined men still foul more but everyone fouls less when the game is close and late.

The event `penalty` carries the offender, the call, the minutes, the man fouled and the action it came from. Draws use the game's own random stream, so games stay deterministic.

## 5. Delayed penalty

On a foul by the team without the puck, play goes on. `state.delayedPenalty` holds the call. The whistle comes when the offending team controls the puck (the existing touch logic that ends a delayed offside is the model), on any other stoppage, or on a goal. While it is pending the other goalie goes to the bench for an extra attacker when his team has safe control past its own blue line. A goal by the team with the advantage wipes out a pending minor. A foul by the team with the puck stops play at once.

## 6. The box and the clock

- A penalised skater stays in `state.skaters` (the array never changes shape) with `onIce = false` and a box entry: `state.box[side]` is a list of `{ skaterId, call, minutes, startsAt, endsAt }` on the game clock (live seconds, so it stops with the whistle).
- A team is never below three skaters. A third concurrent penalty waits its turn: it starts when the first ends, and a substitute plays meanwhile.
- A minor ends early when the other team scores while it holds a man advantage; the oldest running minor of the short-handed team is the one released. A double minor is two minors in a row.
- Minors to both sides that overlap give 4-on-4 for the overlap **[my call]**: no "coincident, stay at five" rule, because without roughing pairs and fights nearly all overlaps in this round are real 4-on-4s.
- Faceoff after a call: in the offender's end.
- When his time ends he steps out of the box door at the red-line side of his own bench and joins the play as a skater with no job until the next assignment tick; if his team has the puck and he is behind the play, the breakaway pass to him is there to be made.
- Strength is derived, never stored: `strengthOf(state)` returns skaters and goalie for each side, and the situation for a side is one of `even`, `powerPlay`, `shortHanded`, `emptyNetFor`, `emptyNetAgainst`.

## 7. Skater counts other than five

The engine today assumes three forwards, two defencemen and a goalie on each side. This round removes that assumption in one place each:

- **Bench.** Deployment becomes "who should be on now", worked out from the situation: at 5-on-5 the forward line and the pair as today; on a power play or a kill the special-teams unit; at 3-on-3 a trio; with the goalie out, the line plus the extra attacker. A man in the box is never sent on; his place on his line is taken by the next man of his kind by ice-time share. Slots stay the five position names; a unit of four leaves one slot empty, a sixth man takes the slot `X` (extra) **[my call]**.
- **Units.** `TeamDef.lines` gains optional `powerPlay: string[][]` (two units of five) and `penaltyKill: string[][]` (two units of four); `overtime: string[][]` (trios). When absent the coach picks them: power play by offensive ratings (four forwards and a defenceman on the first unit), kill by defensive ratings and stamina, trios by overall. The three levels of control (coach, GM asks, GM sets) belong to the GM job; the setup field is the hook for it.
- **Jobs.** Each situation has its own job list: the power play's 1-3-1 in the zone (point, two half-walls, bumper, net front), the kill's box of four and triangle of three with one man pressuring by tactic, 3-on-3 man-to-man with a high man, 6-on-5 with a second net-front man. Entries, breakouts and the forecheck use the 5-on-5 lists with the last jobs dropped (the assignment already copes with fewer men). These are jobs in the existing sense, valued and chosen, not scripts.
- **Faceoffs.** Line-up spots are given for four and three skaters, and a winger takes the draw when the centre is in the box.
- **No goalie.** `state.goalies[side]` gains `inNet: boolean`. Every read of the goalie's position goes through one helper that answers "no goalie" when he is out; shot valuation and shot resolution treat an empty net as a save chance of zero inside the posts, blocked only by skaters.
- **Icing.** The short-handed team may ice the puck. The valuation of the hard clear drops the icing cost for it.

## 8. The pulled goalie late in a game

Trailing by one with about 1:30 to 2:30 left, or by two with about 3:00 to 4:00 left, the goalie comes off when his team has the puck in the offensive half **[my call: one fixed coach, in the middle of the NHL's habits; boldness by coach comes with the people layer]**. He goes back in after a goal either way, or if the lead changes. He skates to the bench and the extra man steps on as a line change does. Players on the leading team value a long shot at the empty net by its real chance and by the icing it risks.

## 9. Overtime and the shootout

- **Regular season.** A tie after three periods gets one five-minute period of 3-on-3, first goal wins. Penalties in overtime add a man to the other side (4-on-3, 5-on-3) rather than removing one below three.
- **Playoffs.** Twenty-minute periods at 5-on-5 until a goal.
- **Shootout** **[my call: computed, not skated]**. Three shooters a side, then one at a time until one side is ahead after equal attempts. The coach orders shooters by a shootout rating made from wrist accuracy, puck handling, hand-eye and poise. Each attempt is one draw: the shooter's rating against the goalie's, centred on the NHL's success rate (about one in three). Each attempt is an event with shooter, goalie and result, so the box score and a later viewer can show it. Skating it on the ice is parked with the viewer.
- `GameResult` gains `winner`, `decidedIn: 'regulation' | 'overtime' | 'shootout'`, and the game-winning goal. A shootout win adds one goal to the winner's score, as the NHL records it, and the deciding attempt is not a goal in any player's line.

## 10. The record

- Player line: penalty minutes, power-play goals and assists, short-handed goals and assists, game-winning goal, time on ice split into even, power play and short-handed, shootout attempts and goals.
- Goalie line: shots and saves by situation, empty-net time.
- Team line: power plays and goals on them, times short-handed and goals against, short-handed goals, empty-net goals for and against, penalty minutes.
- Events: `penalty`, `penaltyEnd`, `goaliePulled`, `goalieBack`, `shootoutAttempt`; `goal` gains `strength` (even, powerPlay, shortHanded) and `emptyNet`; `periodEnd` carries the period kind.
- Plus/minus ignores power-play goals for, as the NHL does.

## 11. Targets

To be read against the NHL's current season through the stats service before anything is tuned (the eleven reference numbers marked "from memory" in `scripts/nhl-reference.ts` are checked the same way first). Working targets, a team a game **[my call]**:

- power plays about 2.8 to 3.1; power-play success 19 to 23%; short-handed goals about 0.02 to 0.04;
- goals at all strengths about 3.0 to 3.2, shots 28 to 31; 5-on-5 rows hold their present bands;
- empty-net goals about 0.10 to 0.16 a team a game;
- games reaching overtime 20 to 25%; of those, about a third reach the shootout; shootout success 30 to 35%;
- penalty minutes a team about 7 to 9 (minors only, so lower than the NHL's figure with majors and misconducts; the band says so).

## 12. Tools and the re-tune

- **Many games at once.** The scorecard, the calibration measures and the fit script play their games on worker threads, one per core, and add the results in seed order, so the numbers are identical to a single-thread run. The per-player caches keyed by object identity (`contactMoves`, `intentMoves`, the loose-race moves) are made safe for many games and many rosters in one process (finding I4 of the contact-and-flow review). This is built first, because every later step measures with it.
- **Cheap speed.** The four known wins from the contact-and-flow review (`noNegativeZero` on on-ice men only, `meetTime` once, `landingOf` allocations, the `indexOf` in `check.ts`), each proved play-identical by the golden games.
- **The re-tune**, once, after everything above is in. It opens with the list in `docs/superpowers/reviews/contact-and-flow-rulings.md` (RF.1) and `attributes-rulings.md`: the reference numbers checked; the held refits (goal chance with the shot-distance scale, the pass fit, the protect term, shot quality behind the goal line); the score spread; the parity reds; the screened-shot cohort; the puck hand-over after a poke check; the certainty tests on fresh team pairs. Then the special-teams numbers of section 11. The owner's rule decides conflicts between bars: whatever is closer to NHL numbers, and he is told which bar moved.
- **Scorecard.** New rows for section 11; the existing 5-on-5 rows are measured on 5-on-5 time only, so adding penalties does not move them by definition.

## 13. What the next stage needs from this

The season needs: a winner for every game and how it was decided (standings points), player lines with special-teams numbers, many games in one process on four cores, and units the coach picks without being told. All four are in this round.

## 14. Left to the builder

Chances by action, the box door's exact place, shapes' exact spots, the pull-time numbers inside the ranges, the shootout formula's weights, file layout, test tooling.

# Deking, the 28th attribute: design (2026-12-07)

The owner's attribute list (`notes-screens.md`): "deking (new: beating a man one-on-one)". The list has 28 skater attributes; the game has 27. Lines marked **[my call]** are Claude's choices.

Also in this stage, a parked item from the penalties work: a rookie's fighting rating is drawn like any other attribute, so over the seasons the league may run out of enforcers.

## The rating, from real numbers

No stat is called "dekes". Five real numbers each say something about beating a man one-on-one **[my call]**:

| Evidence | Weight | Why |
|---|---|---|
| How often he is sent out in a shootout: career shootout shots over the career shootout games his team played | .30 | The coach picks his best one-on-one men |
| Career shootout scoring rate, pulled hard toward the league's rate (few shots) | .15 | Beating the goalie alone |
| Backhand, wraparound, between-the-legs and lacrosse-style shots on net per 60 | .25 | The shots a deke ends in |
| Penalties drawn per 60 | .20 | A man who is beaten hooks and holds |
| Share of his shot attempts that are not blocked | .10 | Getting the shot past the first man |

- The shootout numbers are a new file from the NHL's public stats (`skater/shootout`: this season's and career counts). The other three are in the files the build already reads.
- The three per-60 parts are made like the other stat ratings: blended, pulled to the replacement-level prior, ranked within forwards or defencemen, the same curve.
- The two shootout parts are on one scale for forwards and defencemen together (revised 2026-12-07 after the first build: ranked within defencemen, a defenceman with one shootout goal topped his group). How often he is sent out is ranked among all skaters. The scoring rate is not ranked (half the league ties at the league's rate, so one shot moved a man 20 points): it is pulled toward the league's rate with 40 shots of evidence and read on a straight line, the prior at the league's rate, 4 rating points for each point of rate above or below.
- A man with no shootout history sits at the prior for the rate part and at the bottom of the tie for how often he is sent out.

## What it does in a game

- **Shootouts and penalty shots**: the shooter's composite becomes deking .40, wrist accuracy .30, hand-eye .15, poise .15 (deking takes puck handling's place and more). The best dekers go first and score more.
- **Getting the shot through**: a good deker's attempts are blocked less often.
- **A better look**: a small factor on the goal chance of his wrist shots (quick release and wrist kinds).
- **Open ice**: in the team's attack composite and the 3-on-3 overtime composite, deking takes part of puck handling's weight (the total stays the same).
- Sizes are fitted so every row of the sim's scorecard and the season's stays in its band, and a line of 90 dekers against a line of 50 shows a clear, modest edge.

## Everywhere else

- **Overall and the category ratings**: wherever puck handling carries weight, deking takes 0.3 of it **[my call]**; totals stay the same.
- **Growth**: deking grows and ages with the hands group (passing, puck handling, the shots).
- **Rookies**: drawn like the other hands ratings.
- **The player page**: "Deking" beside "Puck handling", with the same stars, arrows and old-number display as every attribute.
- **Old saves**: a save from before has no deking; each man gets his puck handling rating as his deking when the save loads **[my call]**. The save version does not change.
- Goalies: their skater attributes are made by the goalie rule as today, deking among them; nothing reads it.
- The detailed engine (`packages/engine`, parked) gets the attribute in its list and nothing else; it reads it nowhere yet.

## Rookies' fighting

- Measure first: ten seasons, then read the fights rows (players with a fight, players with five or more, fights a game) in season 10.
- If they have drifted out of the penalties design's ranges: a rookie's fighting rating is drawn from the real league's own spread of fighting ratings for his group (forwards or defencemen) **[my call]**, so a few rookies are enforcers and most are not.
- The three rows join the ten-season scorecard either way.

## The bars

No existing bar moves. New:

| What | Bar |
|---|---|
| Deking ratings in the league file | median 66 to 70 among forwards; the top man 95 or more; a known shootout specialist (most career shootout goals among active players) in the top 20 |
| Shootout: a team of 90 dekers against 50 | wins 52 to 62% of shootouts |
| Blocked share of attempts: 90 dekers against 50 | lower by 5 to 15% |
| Every row of `sim:scorecard`, `sim:penalties`, `season:scorecard` | in band, as now |
| Season 10 of ten: players with a fight / with five or more / fights a game | 230 to 340 / 25 to 50 / 0.233 ±15% (mean of the seeds) |

## Costs and risks

- The league file is rebuilt twice (the new rating changes overalls; the sim effects change the solved ratings). Pinned fingerprints are regenerated each time, with old and new values in the report.
- Scoring moves a little between players (dekers gain); the build's solver then re-fits each man to his real scoring, so the season's leaders stay real.

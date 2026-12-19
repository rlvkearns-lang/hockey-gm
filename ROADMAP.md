# Hockey GM roadmap

The goal is a franchise you can follow for years with friends. A scout's call on a teenager should mean something when that player reaches the NHL. A GM who turned down a deal in November might call back in March because his team fell out of the race. The league should give those stories a reason to happen.

Read [The point](docs/superpowers/the-point.md) for Ryan's words and [AGENTS.md](AGENTS.md) for working rules. This is a map of the work. The [decision notes](docs/superpowers/specs/) hold the detail. Items marked “my call” in those notes are proposals.

## Where we are

Baseline on 19 December 2026, `season` at `96702f3`. The single-player season loop is playable. **Trades are the next gameplay priority.** The redesign can proceed in parallel. The old [working agreement](docs/superpowers/working-agreement.md) records the original sequence, including the early viewer work.

| Where to look | What is there |
| --- | --- |
| [Season](https://github.com/rlvkearns-lang/hockey-gm/tree/season) | Games, lines, tactics, standings, playoffs, season rollover, records, scouting, draft, contracts, free agency, trades and conversations. Depth varies by system. |
| [Trade screen PR #1](https://github.com/rlvkearns-lang/hockey-gm/pull/1) | Trade panels and cap bars. Check overlap with PR #2 before integrating. |
| [Redesign PR #2](https://github.com/rlvkearns-lang/hockey-gm/pull/2) | Team colours, Home, Lineup, calendar, standings, profiles, recorded transactions, trade panels, Settings, light and dark themes. Also includes summer height and weight changes at `2134535`. Keep those changes when integrating. |
| [Redesign checklist](https://github.com/rlvkearns-lang/hockey-gm/blob/codex/team-redesign/docs/redesign.md) | Screen-by-screen checks, including phone layouts. The preview can be ahead of a save played on season. |

## Next playable milestone · Trades

[GM decisions](docs/superpowers/specs/notes-gm-job.md) · [Offer generation](packages/league/src/trade-day.ts) · [Valuation and responses](packages/league/src/trade-ai.ts) · [Trade screen](apps/game/src/ui/trades.ts)

Today Find Trade takes one player. A rival can offer several assets for him. Player swaps can include a pick. A team selling a rental can ask for a package. The AI can use 25% or 50% retention to fit the cap. Those paths leave gaps when shopping a package or responding to a surprise offer.

Work through these in order. Each row gives a play check for the change.

| Work | What to try before calling it done |
| --- | --- |
| 1. Incoming offers | Put two rentals on a seller's block. A contender with two genuine needs can ask for both in one offer. Check both rosters, cap, clauses and pick ownership. Compare several seasons so smaller deals stay common. |
| 2. Prospect information | Open an expiring offer with an unseen prospect. See a rough potential estimate, confidence, age, position, size, league and stats immediately. A better report can narrow the range. Keep hidden ceilings private. |
| 3. Find Trade packages | Shop players and picks together. Each return must match the exact package. Change one asset, refresh offers, then accept one and verify ownership after reload. Keep single-player searches working. |
| 4. Retention in Find Trade | Choose retention per eligible contract. Compare 0%, 25% and 50% on an $8M hit. At 25% the seller carries $2M and the buyer $6M. Show remaining slots, enforce limits and carry the agreed amounts through expiry. Test a cap-tight buyer and a team with no slots. |
| 5. Negotiation and timing | Try the same ask with a contender and a rebuilding team. Check whether the counter addresses a need, how previous refusals matter and what changes near the deadline. Avoid extra pieces added only to make deals bigger. |
| 6. Trade Block and Find Trade screens | Replace player dropdowns with sortable rows, value bars, logos, portraits, position, age, rating, estimated potential, production, salary and term. Filter, compare offers, inspect a profile and return with selections intact. Check both themes on phone and desktop. |

**Split of work.** Gameplay owns rules, data, AI, saves and working controls on branches from `season`. The background redesign owns presentation on `codex/team-redesign`. It can build rows and comparison views now. As gameplay lands in `season`, bring it into the redesign, revisit affected screens and record the integrated commit in its checklist. Leave pending gameplay PRs to their authors. Both tracks target `season` by pull request.

## Beyond trades

This is a suggested order for review. Each row distinguishes the starting point from the remaining work. Revisit the order after playing the trade milestone.

| Area | Current footing | Next evidence of progress |
| --- | --- | --- |
| [Scouting and draft](docs/superpowers/specs/notes-league.md) | Staff, trips, reports, estimates, lottery and draft exist. | Follow one draft class through several seasons. Compare scouts' old calls with outcomes. Check late picks, busts, draft-day deals and movement up or down the board. |
| [Development and careers](packages/league/src/growth.ts) | Development, rookies, retirement and career records exist. Physical growth is in PR #2. | Trace players from junior to retirement. Check breakout years, declines, changing size, injury recovery and age at NHL arrival. Preserve measurements and career totals after reload. |
| [Contracts and free agency](docs/superpowers/specs/2026-12-08-contracts-and-free-agency-design.md) | Re-signing talks, bids, buyouts and cap checks exist. | Review young-star demands, player preferences and movement clauses. Cover outstanding RFA rules, offer sheets and arbitration. Follow obligations across summers. |
| [Running an organization](docs/superpowers/specs/notes-gm-job.md) | NHL lines, tactics, coaching and prospect pools exist. | Build toward full NHL and AHL rosters, earned farm stats, call-ups, special teams and delegation. Check that decisions about ice time have consequences. |
| [People and history](docs/superpowers/specs/notes-people.md) | Conversations, scouting voices, awards and records exist. Profile history is broader in PR #2. | Follow relationships, leadership, morale, rivalries, ownership and reputation across seasons. Check facts against events. A change of team alone cannot establish a trade or signing. |
| [On-ice play](docs/superpowers/specs/notes-engine-play.md) and [3D](docs/superpowers/specs/notes-3d-viewer.md) | The season uses packages/sim. The older viewer and parked engine are separate. | Establish how a watched game and a simulated game share events. Verify shots, saves, contact, injuries, overtime, score and box score against the same game before polishing cameras and replays. |
| [League with friends](docs/superpowers/specs/notes-friends-league.md) | The playable build is single-player. Shared play has decision notes. | Run a league with two human GMs. Test commissioner and scheduled advances, absent GMs, trade approval settings, watching games and recovery after a disconnect. |

## How to judge progress

- **At each PR** run the [repository checks](AGENTS.md#checks-before-a-pull-request), report failures and keep existing assertions intact. Exercise the changed flow in a real save, including reload. Record the branch or PR beside work still outside season.
- **Across seasons** compare several seeds with real NHL seasons. Record the reference years, sample size and differences in scoring, goalie results, trades, salaries, roster ages, draft outcomes and retirements. Account for schedule length. Investigate outliers before tuning.
- **Before a long franchise release** run a proposed 30–50 season check. Track cap and roster legality, missing or duplicated players, record continuity, save size, load time and simulation speed. Reopen an older save and continue through another draft.
- **With friends** play through a deadline, playoffs, draft and free agency. Ask what decisions mattered and which people each GM remembers. Use that feedback to set the next priorities.

When a change lands, update the relevant row with what can now be played, the evidence and the next gap. Keep [implementation plans](docs/superpowers/plans/) and [reviews](docs/superpowers/reviews/) linked from the relevant work rather than duplicating them here.

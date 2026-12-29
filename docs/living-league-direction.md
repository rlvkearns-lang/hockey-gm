# Living League

Give the GM a reason to stop. Let him investigate, delegate or keep simming. Quick sim must stay quick.

## Director

The director owns the whole playable career and has final say on acceptance. A worker can finish an assignment. Only the director can close a feature. This is the standing order for foreground and scheduled work. Earlier redesign checklists and handoffs are historical evidence. They cannot narrow this role to interface work.

1. Check active runs, local changes, branch heads, worktrees and open PRs before writing. Use the shared checkout on `codex/team-redesign` based on `season`. Claim `.git/living-league-director.lock` atomically with mkdir, leave an owner note and release after the checkpoint. If occupied, do read-only work. Verify an abandoned run ended before recovering its lock. Preserve local commits even when ahead of the remote. No merge, push, publication or live saves without Ryan’s approval.
2. Read AGENTS, The Point, the people, GM job, league and screens notes, this map, the redesign log and open PRs. Walk the relevant code before assigning work. Ask what decision a GM faces, how his information could be wrong, who would know, who might disagree, what the decision costs, what survives and when someone might act on it. Trace both taking and skipping the opportunity. Specify where existing people, events and save data fit.
3. Agree on identity, time, evidence, access and side effects first. Give each worker a separate set of files, a test and a named consumer. One integration owner controls shared types, commands, checks and commits. Reassign free workers immediately where safe. Gameplay, the league and backward-compatible saves are in scope. Only fix layout for a demonstrated break. Do not import overlapping PRs.
4. Play the combined result on a disposable career. Follow one decision for weeks, through the draft, summer, rollover and reload. Check every affected screen and speaker against the same facts. Replay from before the choice and skip it. Include a mistaken or inconclusive read, an old save, automation and quick sim. Test cancellation, stale commands and missing evidence. Verify private knowledge cannot become a public post, prompt or rival advantage. Words are specific to speaker, subject and time. Use existing voices when available. Never let a model decide a fact or block advance. Respect real players.
5. Return contradictions, generic responses and dead ends to their owners. Prioritize repeated deferrals, then what a GM will notice most. Update the map, evidence and queue below after each change. Record the owner, dependency, next action and deferral count for anything blocked. Two passes put an item at the front. Run the AGENTS checks on the final tree. Record failures honestly, keep working where possible and leave one local checkpoint. Report only effects, a witnessed story and remaining dead ends.

## Game map

Each row names the source of truth, its consumers and the gap to investigate. Read-only records can be useful endpoints. A screen is not evidence of a consequence.

| Feature | What goes in | What changes or reads it | Where it stops |
|---|---|---|---|
| New game, team choice, settings, menu | Roster files, seed, team, local preferences | Schedule, staff, theme, portraits, draft pace, navigation | No employment or expansion arc |
| Saves, import, export and autosave | League state and career files | Resume one career, rebuild views | Browser settings and timers are separate |
| Home, calendar, alerts, advance | Schedule, scores, phase, new letters and offers | Matchup, sim stops, inbox links, leaders | No general assistant handling rules |
| Team, opponents, lineup and tactics | Contracts, availability, units, locks and coach | Dressed roster, usage, special teams, promises, shared 5-on-5 minutes, attempts and goals by phase | No coach discussions. Old games without shifts cannot show pair results |
| Games and box scores | Coach plan, ratings, events, penalties, fights | Standings, player logs, team rates, news, development | No event-based injury and recovery loop |
| Standings and playoffs | Results, tiebreaks and series | Seeding, elimination, Cup and lottery | No persistent rivalries |
| Stats, profiles, previews, development | Game logs, form, career splits, growth, contracts | Rankings, valuation, role decisions, alumni | Recent changes lack a long-term training or mentorship story |
| Records, awards, milestones, retirements | Results, career totals and history | Profiles, news and summer recap | Playoff-only seasons now survive. No post-career jobs |
| Prospects, board, watch list | Generated class, real records, junior games, stars | Regional viewing, reports, draft choices and rights | No farm-team assignments |
| Staff, trips, reports and letters | Focus, scout capacity, prior viewings, estimates | Confidence, comparisons, Talks, board, draft calls and staff track record | Only the returning scout answers. A scout without enough evidence can decline to judge |
| Interviews | Fictional class, actual junior games, makeup and GM questions | Private dated notes, optional scout checks, draft calls, later NHL role conversations | Some early role answers repeat. No interview with a real player |
| Lottery, draft, pick trading, clock and delegation | Finish, lottery, pick owners, rankings and letters | Rights, staff calls, public reactions, entry deals | Full order is separate in PR 6 |
| Talks and voice | Private messages, choices, memories, known facts | Return trips, replies, trade actions, changing standing | Playing-time promises use actual appearances. No mentorship or trade protection promises |
| Trade block, needs, Find and Compare | Direction, contracts, picks, valuations, scouting | Offers, cap projections and editable packages | Fixed retention search and reverse packages overlap PRs 4 and 5 |
| Proposals, incoming calls, deadline, history | Legal assets, cap, clauses and rival decisions | Transfers, retained salary, team splits, GM messages and news | No negotiation over waiving a clause |
| Contracts, qualifying, buyouts, re-signing | Expiry, rights, demands, mood and cap | Offers, counters, salary obligations, market access | Role promises affect opening re-signing mood. Prior terms in Talks await PR 8 coordination |
| Free agency | Available players, bids, needs and cap | Signings, rosters, market news and history | No lasting role commitments |
| News and social ticker | Public games, picks, board ranks and transactions | Dated predictions by speaker and later checks against regular-season totals | Only a few draft takes persist. No rumour sources |
| Offseason and rollover | Awards, picks, market, player growth, retirements | Recap, arrivals, new schedule, careers, scout records | Ordinary news resets. A missing playoff debut can be recovered only while that summer still has the boxes |

## Decisions and evidence

- **Draft interviews** had multiple handoffs. Board during the season, Home during the playoffs and lottery before or after the reveal. Opening the live draft closes questions even on a manual clock. The GM can probe a read on a particular game. A prospect may sound convincing for the wrong reason. Private Talk records keep the date, question, reply, team, player and class through reload and promotion. Keep up to two full classes' worth of records. Only previously supplied phrasings can be chosen by a voice. The simulation never waits on one.
- **The second opinion costs scout time.** The GM can send the subject alone to the regional scout or ask someone with existing viewings when trips close. The scout has his own observations. A change of assignment cancels the request. A substantive read from the lead can enter the same draft decisions, staff call history and standing as a letter. A thin answer carries no forecast. Skipping the meeting leaves ordinary scouting available. No ratings are awarded.
- **The public side** uses only announced picks of fictional players, the public board and completed regular seasons. A few accounts may revisit their own original predictions after one or three years. A missing prediction, private conversation or playoff sample cannot supply a take.
- **Roles** had multiple handoffs. The GM can offer a struggling young skater he interviewed six appearances in the next ten regular games from his profile notes. The coach remains free to sit him. Actual game sheets update Lineup and private Talks. Keeping or breaking the promise affects his opening mood when negotiating an extension. A trade closes it, a quiet player can say nothing, and skipping creates no obligation.
- **Line combinations** had multiple handoffs. Only complete forward trios and defence pairs actually on the ice at 5-on-5 count. Lineup shows combinations with at least ten minutes together, by phase, including alternatives still on the team. No invented chemistry rating. **Playoff debuts** had six or more handoffs. Archive the two competitions independently for skaters and goalies. Regular milestones stay separate.

### Director replay

Run `node --import tsx apps/game/scripts/check-living-league.ts` from the root on a throwaway league. In seed 7 Vancouver, Čermák discussed gap control on December 14. Žák's January 1 assessment differed from Dawson's. Seven staff viewings versus five when skipped, with identical standings. The Islanders took him first. At 17 NHL games his original words and the dated staff call still matched after reload. A public prediction of 30 points came back as 19 in 84 at the next draft. No private words surfaced. As the Islanders, we interviewed Joel Lindgren and took him at 36. He dressed for none of our first 17 games. Leaving it alone created no obligation. With a six-game promise and the coach still choosing, he sat all ten and asked what happened after Buffalo. Locking him on the fourth line instead gave him ten appearances. His first re-signing window opened Cool in the first promise career and Warm in the second. No change to the player's ratings came from the conversation.

## Ordered work for the next run

Treat 2+ as repeated handoffs. Check current PRs and live ownership again. No approval is implied for integration, merging or publication. Work through the first independent task while a dependency is open.

| Owner and priority | Handoffs | Dependency and next move |
|---|---|---|
| Director and trade worker · retained offers | 2+ | PRs 1 and 2 overlap. PR 5 combines earlier redesign with PR 4. Compare the same retained contract and negative-value asset in Shop, Acquire, Compare and acceptance. Resolve a single pricing path without duplicating or merging those branches. |
| People worker · negotiations | 2+ | PR 8 owns persistent terms. The current opening mood was verified at expiry. Compare the original offer and later response against the proposed thread design. Preserve one private person identity and one record of terms. |
| Scout worker · individual voices | 2+ | Before junior games there is less evidence. Compare ten players per position at opening, winter and lottery. Replace repeated secondary reads with specific hockey decisions or let a player have little to add. |
| Lineup worker · coach and mentorship | 2+ | Shared minutes are now measured. Check roster changes and role outcomes with coach decisions. A strong pair's results alone do not establish mentorship. |
| Simulation worker · availability | 1 | Use the [injury notes](superpowers/specs/notes-engine-play.md#injuries-that-match-what-was-seen-owner-2026-11-23). Tie a real play to availability, medical news, replacements and a fair exception for missed promised games. |
| Director · other open work | 1 | PR 3 is planning, PR 6 owns full draft order and PR 7 owns player search. Compare routes after changes. Keep public rumour sources separate from private knowledge. |

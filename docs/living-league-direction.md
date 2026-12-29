# Living League

Give the GM a reason to stop. Let him investigate, delegate or keep simming. Quick sim must stay quick.

## Director

The director owns the whole playable career and has final say on acceptance. A worker can finish an assignment. Only the director can close a feature. This is the standing order for foreground and scheduled work. Earlier redesign checklists and handoffs are historical evidence. They cannot narrow this role to interface work.

1. Check active runs, local changes, branch heads, worktrees and open PRs before writing. Use the shared checkout on `codex/team-redesign` based on `season`. Claim `.git/living-league-director.lock` atomically with mkdir, leave an owner note and release after the checkpoint. If occupied, do read-only work. Verify an abandoned run ended before recovering its lock. Preserve local commits even when ahead of the remote. Pull fast-forward only before editing. Ryan authorized a push to codex/team-redesign at the end of every writing run. Never force, merge, publish or touch live saves. If Git transport fails, verify the GitHub head against the tracking ref, use the connector on the verified base and compare the resulting tree and branch tip. Stop on divergence and preserve local work.
2. Read AGENTS, The Point, the people, GM job, league and screens notes, this map, the redesign log and open PRs. Walk the relevant code before assigning work. Ask what decision a GM faces, how his information could be wrong, who would know, who might disagree, what the decision costs, what survives and when someone might act on it. Trace both taking and skipping the opportunity. Specify where existing people, events and save data fit.
3. Agree on identity, time, evidence, access and side effects first. Give each worker a separate set of files, a test and a named consumer. One integration owner controls shared types, commands, checks and commits. Reassign free workers immediately where safe. Gameplay, the league and backward-compatible saves are in scope. Only fix layout for a demonstrated break. Do not import overlapping PRs.
4. Play the combined result on a disposable career. Follow one decision for weeks, through the draft, summer, rollover and reload. Check every affected screen and speaker against the same facts. Replay from before the choice and skip it. Include a mistaken or inconclusive read, an old save, automation and quick sim. Test cancellation, stale commands and missing evidence. Verify private knowledge cannot become a public post, prompt or rival advantage. Words are specific to speaker, subject and time. Use existing voices when available. Never let a model decide a fact or block advance. Respect real players.
5. Return contradictions, generic responses and dead ends to their owners. Prioritize repeated deferrals, then what a GM will notice most. Update the map, evidence and queue below after each change. Record the owner, dependency, next action and deferral count for anything blocked. Two passes put an item at the front. Run the AGENTS checks on the final tree. Record failures honestly, keep working where possible and commit and push even if the suite is unfinished. Say so in the commit message and verify the remote ID. Report only effects, a witnessed story and remaining dead ends.

## Game map

Each row names the source of truth, its consumers and the gap to investigate. Read-only records can be useful endpoints. A screen is not evidence of a consequence.

| Feature | What goes in | What changes or reads it | Where it stops |
|---|---|---|---|
| New game, team choice, settings, menu | Roster files, seed, team, local preferences | Schedule, staff, theme, portraits, draft pace, navigation | No employment or expansion arc |
| Saves, import, export and autosave | League state and career files | Resume one career, rebuild views | Browser settings and timers are separate |
| Home, calendar, alerts, advance | Schedule, scores, phase, new letters and offers | Matchup, sim stops, inbox links, leaders | No general assistant handling rules |
| Team, opponents, lineup and tactics | Contracts, availability, units, locks and coach | Dressed roster, usage, special teams, promises, shared 5-on-5 minutes, attempts and goals by phase | One-game requests for reserves with open promises. A rookie can ask to stay with a veteran after a sustained run. No mentoring or staff turnover. Old games without shifts cannot show pair results |
| Games and box scores | Coach plan, ratings, events, penalties, fights, observed blocks | Standings, player logs, team rates, news, development and coach assessment of an actual late stop | Postgame medical findings. No mid-shift exits or board coordinates |
| Injuries and cover | Credited hits, shots blocked, saves, durability and time | Box, private report, healthy lineup, recalled players, role clock, trade price, needs and contract term | Recalls keep their identity if an arrival needs their number. Emergency one-season minimum deals are cap exempt. No full farm league, LTIR or playing hurt |
| Standings and playoffs | Results, tiebreaks and series | Seeding, elimination, Cup and lottery | No persistent rivalries |
| Stats, profiles, previews, development | Game logs, form, career splits, growth, contracts | Rankings, valuation, role decisions, alumni | Recent changes lack a long-term training or mentorship story |
| Records, awards, milestones, retirements | Results, career totals and history | Profiles, news and summer recap | Playoff-only seasons now survive. No post-career jobs |
| Prospects, board, watch list | Generated class, real records, junior games, stars | Regional viewing, reports, draft choices and rights | No farm-team assignments |
| Staff, trips, reports and letters | Focus, scout capacity, prior viewings, estimates | Confidence, comparisons, Talks, board, draft calls and staff track record | Only the returning scout answers. A scout without enough evidence can decline to judge |
| Interviews | Fictional class, actual junior games, makeup and GM questions | Private dated notes, optional scout checks, draft calls, later NHL role conversations | All six responses checked against saved meetings. Goalies discuss their own view of the forecheck and reset. Short phrases can recur. No interview with a real player |
| Lottery, draft, pick trading, clock and delegation | Finish, lottery, pick owners, rankings and letters | Rights, staff calls, public reactions, entry deals | Full order is separate in PR 6 |
| Talks and voice | Private messages, choices, memories, known facts | Return trips, replies, trade actions, changing standing | Coach trust moves after a trial or a real overrule. No mentorship or trade protection promises |
| Trade block, needs, Find and Compare | Direction, healthy depth, contracts, picks, valuations, scouting | Offers, cap projections and editable packages | Find leads with compensation when both teams agree. Acquire compares one or two picks against the seller’s price for a bundle. Fixed outgoing bids overlap PRs 4 and 5 |
| Proposals, incoming calls, deadline, history | Legal assets, cap, clauses and rival decisions | Transfers, retained salary, team splits, GM messages and news | No negotiation over waiving a clause |
| Contracts, qualifying, buyouts, re-signing | Expiry, rights, demands, absences, mood and cap | Offers, counters, salary obligations, market access | Auto and staff respect refusals and qualifying rights. Prior terms in Talks await PR 8 coordination |
| Free agency | Available players, bids, needs and cap | Signings, rosters, market news and history | No lasting role commitments |
| News and social ticker | Public games, picks, board ranks and transactions | Dated predictions by speaker and later checks against regular-season totals | Only a few draft takes persist. No rumour sources |
| Offseason and rollover | Awards, picks, market, player growth, retirements | Recap, arrivals, new schedule, careers, scout records | Ordinary news resets. A missing playoff debut can be recovered only while that summer still has the boxes |

## Decisions and evidence

- **Draft interviews** had multiple handoffs. Board during the season, Home during the playoffs and lottery before or after the reveal. Opening the live draft closes questions even on a manual clock. The GM can probe a read on a particular game. A prospect may sound convincing for the wrong reason. Private Talk records keep the date, question, reply, team, player and class through reload and promotion. Keep up to two full classes' worth of records. Only previously supplied phrasings can be chosen by a voice. The simulation never waits on one.
- **The second opinion costs scout time.** The GM can send the subject alone to the regional scout or ask someone with existing viewings when trips close. The scout has his own observations. A change of assignment cancels the request. A substantive read from the lead can enter the same draft decisions, staff call history and standing as a letter. A thin answer carries no forecast. Skipping the meeting leaves ordinary scouting available. No ratings are awarded.
- **The public side** uses only announced picks of fictional players, the public board and completed regular seasons. A few accounts may revisit their own original predictions after one or three years. A missing prediction, private conversation or playoff sample cannot supply a take.
- **Roles** had multiple handoffs. The GM can offer a struggling young skater he interviewed six appearances in the next ten regular games from his profile notes. The coach remains free to sit him. Actual game sheets update Lineup and private Talks. Keeping or breaking the promise affects his opening mood when negotiating an extension. A trade closes it, a quiet player can say nothing, and skipping creates no obligation.
- **Line combinations** had multiple handoffs. Only complete forward trios and defence pairs actually on the ice at 5-on-5 count. Lineup shows combinations with at least ten minutes together, by phase, including alternatives still on the team. No invented chemistry rating. **Playoff debuts** had six or more handoffs. Archive the two competitions independently for skaters and goalies. Regular milestones stay separate.

- **Whose lineup is it?** The GM can ask the head coach to give a young reserve one night. The player never hears the coach's words, and the coach never receives the original interview or promise. The coach weighs the incumbent, position, loyalty, trust and that exact unit's last five games. He needs ten recorded minutes before using the run of play. He can say no. Only one accepted trial per game. It expires with that fixture. Scratches, a trade, a protected slot or a personal unit can prevent it. The GM can take the lines back. Coach delegates the groups, Shared keeps individual instructions, Manual takes the displayed units without changing goalie rotation. Existing orders in an older save imply Shared.
- **What he remembers.** In Shared, replacing the player he explicitly defended costs trust only if the reserve actually plays in the disputed spot. No cost for an undone edit, a departed incumbent, an automatic fill or Manual. On an accepted trial a goal, assist, costly giveaways or a late block can change the next close call. Only an observed block with both players on the sheet, the shot credited and the score close qualifies. No callback for a quiet game. The player's separate six-in-ten commitment counts actual appearances whoever made the decision.
- **What cap space buys.** The selling team can accept the full contract going out for no return. This depends on its valuation and the actual cap, clause and roster checks. Asking that team to cover a share changes the price. Find, Ask, Compare, the builder, the saved card, GM facts and acceptance use the same share. Adding a pick keeps that instruction. A package the seller will not take cannot stand in for one it would. Going the other direction, editing an outgoing quote still creates only a draft.
- **Walking away.** The user's staff cannot sign a negotiated extension past a closed door by advancing on Auto. A qualified restricted player can still receive his qualifying deal. A player with unrestricted rights can walk. The staff does not disclose why talks broke down.

### Director replay

Run `node --import tsx apps/game/scripts/check-living-league.ts` from the root on a throwaway league. In seed 7 Vancouver, Čermák discussed gap control on December 14. Žák's January 1 assessment differed from Dawson's. Seven staff viewings versus five when skipped, with identical standings. The Islanders took him first. At 17 NHL games his original words and the dated staff call still matched after reload. A public prediction of 30 points came back as 19 in 84 at the next draft. No private words surfaced. As the Islanders, we interviewed Joel Lindgren and took him at 36. He dressed for none of our first 17 games. Leaving it alone created no obligation. With a six-game promise and the coach still choosing, he sat all ten and asked what happened after Buffalo. Locking him on the fourth line instead gave him ten appearances. His first re-signing window opened Cool in the first promise career and Warm in the second. No change to the player's ratings came from the conversation.

A third branch on November 10 took the coach's advice. The Islanders' fourth line had 28 attempts for and 45 against at five-on-five in five games. The coach sat Andre Lee against Philadelphia. Lindgren played just under eight minutes and gave the puck away twice. After reload the coach remembered the two giveaways. Leaving it there gave Lindgren one appearance in ten, which still broke the promise. The player never quoted the coach. Waiting one game before asking instead gave Lindgren an assist against Seattle and the coach backed the decision. A separate controlled test changed one outing from an assist to three giveaways. After reload the same coach agreed to try a second reserve only in the assist branch.

The block observer recorded 42,141 blocked attempts by 603 players in 1,427 games through the Cup in the seed 7 Islanders career. All counts matched the boxes. The full save was byte-identical with and without observation. The observer alone causes no absences. Real blocks reached the observer during alternate Lindgren trials. The rare late block response has controlled test coverage only.

In San Jose, seed 3, Anaheim would part with Frank Vatrano for future considerations at full cost. At half his salary it wanted assets. His terms survived adding and removing Anaheim's seventh, opening Compare and loading a choice. Tested signing at 0%, 25% and 50% against both cap totals. A separate contract replay followed nine paths through summer. A broken promise led to a one-year $5.525M qualifying deal instead of the three years at $5.2M in the skipped branch. An unrestricted refusal went to market with either Auto or staff.

## Replay the two Islanders decisions

Use the bundled league, NY Islanders, seed 7, default staff, injuries off. The reproducible command from the root is `node --import tsx apps/game/scripts/check-living-league.ts`. It also checks a separate Vancouver career first.

1. Sim to December 14, 2026. On Draft, interview Stanislav Čermák and then Joel Lindgren. Ask the first available question of each. Sim through the Cup. Reveal the lottery, enter the draft, sim to your pick and take Čermák first. Auto-draft the rest (Lindgren goes 36th), turn on Auto contracts, sim summer, save and reload. Start the next season.
2. Advance to November 10, 2027 and save before offering anything. In Lindgren’s profile Notes promise six of the next ten. Sim to December 10 without changing lines. He sits ten and objects after Buffalo. Reload November 10, promise again and lock him at fourth-line right wing. He plays ten. Auto-draft and auto-sign through the next two summers, then finish 2029–30 and the draft to compare his mood at renewal. Skipping the offer changes neither standing nor results.
3. Reload November 10, leave control with the coach, promise the games and ask the coach through Joel’s Talks thread. Sim one game and reload. The coach gave him Andre Lee’s spot but saw two giveaways against Philadelphia. Leave the lines alone and the one appearance is still short. Reload the November save again and play Philadelphia **before** promising or asking. Ask for Seattle instead. He sets up a goal and the same coach backs the decision.

## Director's injury plan before implementation

A GM needs to decide whether to wait for clearance, change his lineup or spend on cover. The coach has to dress a legal team even if the GM ignores it. Check that a return restores the original job where possible. A medical absence is neither a healthy scratch nor a broken promise.

- Sim and director own play evidence, time, saved availability and calibration. Follow the actual blocker, checked skater or goalie on a save with a separate seeded stream. The stats sim has no board coordinates. Do not invent a collision location or an early exit. Determine the complaint from that play and let medical staff narrow the initial report later.
- Roster worker owns available players, temporary recalls, the coach and promise clock. Use existing healthy reserves first, keep the injured contract in place, fill only the shortfall and return cover on clearance. All teams share the same path. Trade worker owns roster and value checks and what a team can afford. A temporary player is not a saleable asset.
- Screen worker owns the team sheet, Lines, player status and game evidence. Use the same saved IDs as the sim. Other teams get only public information. Director owns new-game settings, rollover, old saves, combined career and paired full-season checks. Measure actual regular-season games missed, never days or playoff games. Compare with the same seeds and unchanged sim tuning.

## Director review, December 29

### Interviews and trade prices

The room checks the GM's recorded replies before offering the voice a choice. The examples are specific to the question and player. Existing transcripts stay as heard. In Vancouver seed 7, asking all six questions of each of 300 generated players at opening produced 1,800 distinct full replies. A separate test covering ten at each position at opening, November 2 and March 30 heard 360 distinct replies on each date. Short clauses can still recur. A stale or exhausted option must not replace an earlier answer.

On the opening day of seed 3, San Jose was the human buyer. Anaheim was **selling** Frank Vatrano, $4,571,189 in each of two seasons through 2027–28. At full price the Ducks gained room from $618,394 to $5,189,583 and rated the asset at −13.09. San Jose had $23,511,249 available but valued the deal at −11.54. The original preview asked only what the seller would accept. San Jose's AI rejected it even with a quarter retained. At half the hit the Sharks valued him positively, but Anaheim wanted something back.

Acquire → ANA → Vatrano → Find now leads with his full contract **and** Anaheim's 2027 sixth and 2029 third. Compare keeps the seller's minimum available as a voluntary overpayment. From the other end, offer the full deal as Anaheim and the Sharks ask for a 2029 second. They are asking for a price, not certifying Anaheim's willingness to pay it. In a reverse check Anaheim turned down all 24 Sharks skaters or goalies offered one at a time for nothing.

### Injury evidence and limits

Run `node --import tsx apps/game/scripts/check-injuries.ts 3 14 7`. Matched 2026–27 seasons, 32 teams, 84 games each, identical staff and bundled league per seed. Count the NHL roster's actual unavailable regular-season games after the incident, including after a trade. Exclude playoffs, days off and returned emergency replacements. Goals are on-ice goals. Below, rates are for both teams combined except the missed column.

| Seed | Games lost | Lost per team game | Goals off → on | Shots off → on |
|---|---:|---:|---:|---:|
| 3 | 8,335 | 3.101 | 6.198 → 6.217 | 54.868 → 54.773 |
| 14 | 8,609 | 3.203 | 6.081 → 6.042 | 55.341 → 55.036 |
| 7 | 8,518 | 3.169 | 6.179 → 6.173 | 54.920 → 54.786 |

Mean 3.158 per side, about 265 per team, versus [Oilersnation's four NHL seasons](https://oilersnation.com/news/nhl-injuries-2026-27-schedule-man-games-lost-edmonton-oilers) at 3.03 (2.56–3.49), about 255 over 84. All teams start healthy here. First calibration run was low at 2.52. Changed only per-contact injury risk. The game RNG and scoring tuning are unchanged. All 8,064 games dressed 18 skaters per side. Each of the 32 teams lost games in each season. All 32 used emergency replacements in seed 7.

Across the pairs, goals 6.153 → 6.144, shots 55.043 → 54.865, saves .895 → .894, power play 21.45% → 22.20%, PIM 18.44 → 18.96, blocks 29.36 → 29.84 and hits 41.49 → 43.18. The largest drift was hits (+4.1%). Recalls had 2.2–2.5% of skater ice time and only about 1.5% of hits. A shift in minutes among existing players warrants a longer sample. The observer itself reproduced identical boxes when lineups stayed the same. Quick sim ran without stops. Mean season wall times were 17.08 → 17.70 seconds, then 12.75 → 14.58 in a second run under varying test load. Do not claim a precise speed difference from shared-worker timings.

Run `node --import tsx apps/game/scripts/check-medical-career.ts`. In a simulated Islanders career, seed 7, injuries on, the fifth game (Oct 10 vs Tampa Bay) recorded a second-period hit by Scott Sabourin on Calum Ritchie. The box said upper body. After reload and another game, the team saw bruised ribs through Nov 5, Caden Maxwell on emergency recall, and Ritchie's contract unchanged. He missed nine games before returning to the lineup. The original box never acquired a diagnosis. The career went through the Cup, draft, summer, reload and 17 games of 2027–28. These are game outcomes only.

A separate controlled Boston test made a goalie worth a sixth after four team games missed. The same offer was declined after only one missed game and on clearance. Opponents see only a region and games missed. An injury can reduce expected production without discounting salary. Twenty missed games can shorten an AI offer. Qualifying rights remain. A medical absence extends the rookie's ten-game window or excuses it when no dates remain.

### First failures and reruns

- Original league run 1,118/1,120. Rollover exceeded two seconds and took 1.69 s alone, consistent with load. Monthly growth took 113.55 ms and also failed alone. Removing repeated conversions and reusing weights brought it to 90.2 ms with identical saves for seeds 7 and 14.
- Late Trades navigation timed out. Talk Back opened the wrong prospect. The second-season Back redirect failed in the subsequent broad game run. Isolated reruns passed without navigation edits. Timing is plausible, unproved. A Trades worker exited without a known cause. Its 96 cases passed in three groups. A promoted prospect link was missing during integration. The completed identity lookup and routing passed the focused test.
- Coach fixtures accessed skaters on a possibly trimmed result. Narrowing to a full box fixed that type error. Another run saw coach tests ahead of the control and memory types. The replay reused two local names. Renaming them fixed startup. The earlier script also needed to assert that the public recap existed. The later full league checkpoint had 1,142 passes, with the game suite unfinished.
- In this pass, the roster test read an optional scratches list without a guard. The new contract marker import preceded its export. Both are corrected. A test fixture needed to prepare the actual recall pool after voluntary scratches stopped creating recalls. An early runner used incompatible worker limits, and another started before its dependency existed. The phone check first stopped at an opponent's injury. Replaying to the exact game verified Ritchie's profile and Lines at 390 px. No test threshold was changed.
- The new broad run caught two failures in trade-ai. The injury module imported the calendar through the trade module, creating a circular import. The solver bypassed the injected roster refusals in those tests. Extracting the unchanged calendar into season-day made both cases pass in isolation. The complete suites were still running at the checkpoint.

## December 29 · Director review after 4579439

The branch and the tracking ref matched draft PR 2 at `4579439a12d484231e863b771db0b080458b024c`. The common season base was `96702f394e03742a76804fa4d8af4aed20ffa531`. Native pull failed TLS verification. Used GitHub for the branch check. Reviewed all eight open PRs. No new integration, merge or publication. The separate local comparison worktree changes dashboard CSS only.

### What the GM can decide

- **Interview.** The seed 7 goalie group exposed skater answers late in the interview order. Griffin was talking about a shift and Jackson about the next line. Goalie alternatives stay with the view from the net, the rim, a reset after a goal and what the defence sees. No saved answer was rewritten. The same private scout check on Čermák still took Žák away from other work. Five viewings instead of seven, a different read from Dawson and a draft call that survived the summer. Skipping the check preserved capacity. No public access to that conversation.
- **Buy or walk away.** San Jose seed 3, Find, Anaheim, Frank Vatrano at 50% plus Anaheim’s 2027 seventh. San Jose can keep its 2029 first by sending its 2028 second and 2029 third. The Sharks’ displayed outgoing totals were 41 versus 36, for only 8 coming back. The first is still available. Both clear Anaheim’s price and the league rules. Neither is a recommendation to pay. Taking the full contract still permits no payment. Asking for Anaheim’s 2027 first and second together exposed a second gap. No single payment covered it, but the 2028 and 2029 firsts did. The search is bounded to one or two picks. It sends no message and moves nothing until the GM acts.
- **Revisit.** Loading an offer, clicking in the builder and checking a player used to lose the other quotes. Reopening Find now restores the comparison, position and salary split without another call. An edit, clear, lost draft or changed league summary invalidates it.
- **Cover.** In the controlled Vancouver test a temporary goalie and an incoming Luneau both wore 67. The reserve now takes an unused number and keeps his identity on reload. Clearance ends the recall. In the separate Islanders replay Ritchie missed nine games, returned, and the career ran through the draft, summer, reload and 17 games of the next season.

- **Keep a pair together.** In the November Islanders replay, letting Joel Lindgren sit provoked a private challenge about the broken promise. Locking him at fourth-line RW gave him 5,012 five-on-five seconds with Pierre Engvall across the ten games. He asked to stay with Engvall. Replaying on the first line named Mathew Barzal instead (7,766 seconds). The initial pass missed Engvall because the growth sample had just one game. The completed career book had 380. Use only that book. No evidence means no named partner.
- **Limit.** A kept promise, a willing rookie who played the last game, and an available current veteran with 200 prior regular NHL games can surface that request. Require at least 600 recorded seconds over three or more distinct games spanning a week. Count the same two forwards even if the third changes. Silence, ignoring the request or a missing archive adds no new penalty. The veteran has made no commitment. There is no development bonus.

### Injury review

Run `node --import tsx apps/game/scripts/check-injuries.ts 17 27 37 47 57 67 77 87 22 32 42 52`. Twelve pairs, 32,256 regular games, 18 skaters per side, every team with missed games in every enabled season. Mean loss was 265.58 games per team or 3.162 per team game against the NHL reference of 3.03 above. No scoring or injury probabilities changed.

| Per game unless marked | Off | On |
|---|---:|---:|
| Goals | 6.137 | 6.145 |
| Shots | 54.99 | 54.78 |
| Hits | 41.25 | 42.84 |
| Blocks | 29.50 | 29.96 |
| PIM | 18.33 | 18.85 |
| Power play, mean season % | 21.63 | 22.50 |

In the four even-seed pairs, group hits and PP goals reconciled to every season total. Opening skaters went from 40.33 to 36.63 hits a game. Opening spares moved from 1.01 to 5.72 and emergency players contributed 0.62. The spares accounted for 1.7% then 9.2% of skater time. They hit more often per minute than the opening group. They also went from 26 to 156 shorthanded seconds per game across both teams, but took just 22 power-play seconds. More depth penalty killing is a lead to investigate, not proof of the conversion change. The first eight pairs had warm median wall times of 6.17 seconds off and 7.87 on after dropping the first pair. Odd seeds ran on first. Avoid drawing a precise speed conclusion until alternating both orders without other jobs.

### Verification and handoff

- Installed from cache, ran workspace typecheck and built a single HTML file with 804 local portraits. Chromium offline verified the retained pair, comparison and builder at 320, 390 and 1440 px, including profile and return via Find. At 390 px the injury report and Lines agreed. The portrait check passed. The final career-book correction only affects private role messages.
- Focused league run passed 83 of 87 while the partner source changed during the run. Four partner assertions saw no veteran. In a fresh process the six partner and four promise tests all passed. The trade suite included the original two refusal regressions. No test limits changed.
- The first app run passed 26 of 28. The San Jose test rig used original pick ownership and offered a 2027 second that was unavailable in the game. Corrected the new fixture to load actual traded picks. All 34 related Find, return and retention cases passed. The draft clock passed all ten. A simulated drag showed a player card during the loaded run. All ten hold tests passed on their own. No established cause or input code change.
- Final broad suites launched with two workers each. Check `/tmp/d38league-all`, `/tmp/d38game-all` and their .status files in this checkout. A missing exit code is inconclusive. Recheck before acceptance.

## Ordered work for the next run

Treat 2+ as repeated handoffs. Check current PRs and live ownership again. The branch push grants no permission to merge or publish. Work through the first independent task while a dependency is open.

| Owner and priority | Handoffs | Dependency and next move |
|---|---|---|
| Director and simulation worker · injury exits | 1 | Separate the contact from actual departure. Hits may be emitted after attempts in the same stretch. Replace skaters at the next unit selection, including special teams, OT and shootout. Goalies need backup deployment, separate starts, decision and shutout credit first. Compare depth penalty killing and alternating timings. |
| Director and trade worker · outgoing fixed offers | 2+ | PRs 1 and 2 overlap. PR 5 combines earlier redesign with PR 4. Check Shop with the same fixed splits after reconciliation. Avoid accepting a draft or duplicating their solver. Acquire now handles a two-pick fallback. Keep this separate from outgoing bids. |
| People worker · negotiations | 2+ | PR 8 owns persistent terms. Keep one player identity and one record of terms. Map its about.name and the existing prospect.name on the same private player thread before any authorized integration. Recheck delegation at expiry. |
| Lineup worker · mentorship | 2+ | Actual shared minutes now inform a private request. Next, let the GM ask the named veteran privately, with a real decline or skip, no implied consent and a recheck on injury or departure. Only later observed work can justify any development claim. |
| Director · other open work | 2 | PR 3 is planning, PR 6 owns full draft order and PR 7 owns player search. Compare routes after changes. Keep public rumour sources separate from private knowledge. |

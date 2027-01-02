# Notes for the league design (stage 2)

Working notes from conversation with the owner on 2026-11-23, to be folded into the stage 2 design document. Lines marked [my call] are Claude's choices.

## Day one of a new franchise
- Current real NHL season.
- Full organisations: NHL rosters, AHL rosters, and junior prospects.

## Which leagues are played
- Owner chose: NHL and AHL games are both played with the full engine (the farm team plays real games, can be watched, and call-up stats are earned). Junior and European leagues are generated: prospects there get believable stat lines and develop, seen through scouting reports whose quality depends on the scouts.
- Known cost: every game uses the full engine (about 1.5 to 2 s each), so adding the AHL roughly doubles sim time per season. Games run side by side on all processor cores.

## Open
- Where real data comes from (rosters, ratings derived from real statistics, contracts, draft picks, prospects): being researched.

## Data source research (2026-11-23, mostly second-hand: the session's network blocked every host except github.com, so no live endpoint or terms page was checked)
- Rosters, bio, per-season stats, game logs, each team's prospect list, draft results and rankings: the NHL's own unofficial, undocumented web API (api-web.nhle.com, api.nhle.com/stats). Community endpoint reference: github.com/Zmalski/NHL-API-Reference (MIT, fetched and read). No key. Terms unclear; treat as personal use, cache locally, fetch slowly.
- Bulk statistics for deriving ratings: MoneyPuck downloadable CSVs (skaters, goalies, lines, shot-level from 2007), free for non-commercial use with credit (per search snippet). Hits, blocks, faceoffs, takeaways, zone starts would come from NHL play-by-play (unconfirmed).
- AHL: HockeyTech feeds behind theahl.com (undocumented JSON with a public client key); roster and stat views unconfirmed.
- Junior and European prospects: weakest area. Elite Prospects' API is paid and its terms reportedly exclude consumer use. CHL probably HockeyTech (unconfirmed). Nothing found for NCAA or European leagues.
- Contracts, clauses, retained salary: no confirmed free bulk source since CapFriendly closed in 2024. PuckPedia appears to have a keyed developer API (pricing and terms unconfirmed); CapWages and Spotrac show the data on their sites.
- Future draft pick ownership: no source found beyond those sites' pages.
- Community practice: fan-made roster files (ZenGM Hockey on Reddit, FHM mods on the OOTP forums). FHM itself is NHL-licensed.
- Gaps and fallbacks: contracts and pick ownership entered by hand, imported from a community file, or via a paid key; junior/European prospects' ratings derived from draft position and rankings with generated stat lines; the draft-eligible class generated.
- To do before designing the importer: re-run this research with the hosts allowed so endpoints and terms are verified first-hand.

## Ratings and scouting (owner, 2026-11-23)
- The GM sees his staff's estimate of a player's ratings, not the truth: sharper for players watched a lot, vaguer for a junior seen twice; better scouts narrow it faster and are wrong less often. An option turns this off to show true ratings.
- Written scouting reports: the GM sends scouts to watch a prospect and they come back with a report in a scout's voice. Owner's example: "He's got a good motor, but lacks some size, he should continue to grow... but his compete level is next to none, we need to get this guy..."
- [my call] A report is built from structured findings (what the scout saw, how sure he is, his recommendation), coloured by that scout's own tendencies and blind spots. The findings drive the game; the wording never changes an outcome.

## Written text: reports, agents, GMs, rumours (owner chose C, 2026-11-23)
- Templates always work (offline, free). If the owner adds an AI key, an AI model writes the text from the same structured findings, and can carry real back-and-forth conversations with agents and rival GMs. Needs internet and has a small running cost. The game stays fully playable without it.
- Each scout is a person with tendencies and blind spots; two scouts can disagree about the same player.

## Moving through a season and delegation (2026-11-23)
- Owner: some things should be passed to assistant GMs. Example: a fourth-line grinder picked up as a free agent who is upset about his ice time. The owner wants to be aware of it but hand it off.
- [my call, proposed to owner] An inbox with three levels: must decide (stops the sim), yours if you want it (the assistant GM handles it after a short wait unless the owner steps in), and for information. Delegation rules the owner sets (for example: complaints from depth players, AHL lineups, waiver claims, contracts under a set value). The assistant acts and leaves a one-line note of what he did and how it went. Assistant GMs are hired staff with their own ability and personality, so a good one settles things and a poor one can make them worse. Sim controls: next day, next game, next event, to a date; always stops for must-decide items, and the owner can tune what counts.

## Team looks, expansion and relocation (owner, 2026-11-23)

- Team look: generated crests by default (the owner has no design skills and does not want to supply art). The optional logo pack stays possible **[my call]**.
- A custom expansion team can be designed by the player (name, city, colours, crest and jerseys picked from generated options).
- Expansion is a switch. When on, it unfolds as a story: rumours that a city (for example Houston) wants a team, then breaking news, then a generated team joins.
- Teams can relocate.
- The player can start his own expansion team right at the start of a game.

Proposed shape **[my call, not yet agreed]**:

- Expansion as events over time: rumours on the social feed, a league vote, an announcement a season ahead, an expansion draft with protected lists, then the new team's first season. Divisions and schedule adjust.
- Relocation the same way: a struggling market (attendance, arena, owner) leads to rumours, then a move with a new name and look; fans and players react (a player who bought a house there).
- Starting as an expansion GM: design the team, hire staff, go through the expansion draft and entry draft, with patient owner expectations for the first years.
- Designing a look is choosing, not drawing: pick colours, pick a crest from several generated from the name and city, pick a jersey pattern.
- Expansion drafts (owner, 2026-11-23): the player's team submits a protected list and can lose a player, like the real thing. The assistant GM can handle it if the player chooses to hand it off.

## In-depth and underlying stats (owner, 2026-11-23)

- The owner wants the option to see in-depth, underlying stats.

Proposed shape **[my call, not yet agreed]**:

- The engine plays every shift, so these are measured, not invented: shot attempts for and against while a player is on the ice (Corsi, Fenwick), expected goals from where and how each shot was taken, scoring-chance counts, on-ice shooting and save percentage (luck), zone starts, zone entries and exits, quality of teammates and opponents, with-or-without-you between linemates, per-60 rates, and by game situation.
- Engine-only extras real leagues do not have: battles won by kind, races won, passes completed under pressure.
- Shot maps and heat maps per player, line and team; game-by-game rolling charts.
- For goalies: goals saved above expected, by shot location and type, rebound control.
- Basic view by default; an "advanced" switch reveals the rest. Scouts and the assistant GM can cite these in reports.
- Requires the engine to record a position on every event (being added in the current fix round) and the league stage to store per-game on-ice data.
- Owner agreed (2026-11-23): rival GMs use these numbers to differing degrees as part of their personality ("analytics" types versus "old school"), so undervalued players can be found before others notice.

## Saves (owner, 2026-11-23)

- The owner is not sure where saves should live, and asked whether save files can be transferred and loaded. Yes.
- Proposed **[my call]**: solo play uses a save file the player can keep, copy between machines and load; the game also autosaves in the browser between explicit saves. The online, log-in-anywhere version arrives with the friends league (it needs a server anyway), and a solo save can be uploaded to it.

## Predicted stats (owner, 2026-11-23)

- The owner wants predicted stats, and thinks it would be too annoying if they depended on having a good scout.
- Proposed **[my call]**: a projected stat line is always available for every player, with no scout needed. For established players it rests on their record, so it is solid for everyone. For prospects and players with little track record it rests on what is known, so it comes with a range and a confidence mark rather than being hidden.

## Prospect summaries and confidence (owner, 2026-11-23)

- Each prospect gets a short headline summary from scouting, for example "High ceiling, flashy player" or "projects as a top-line centre", with more detail available when he has been scouted a lot.
- A confidence mark, as stars or colours, for how sure the scouts are: full stars / blue means he has been scouted heavily and "we know what and who he is"; two stars / red means "we think he could be this good, but we don't know".
- The owner wants confidence shown for the pick overall, for his ceiling, and for his play style.

Proposed shape **[my call]**:

- Prospect card, top to bottom: headline (projected role + a few words on style), projected ceiling and likely outcome each with its own confidence, play style with its own confidence, projected stat line with a range, then the full written report(s) if any.
- Confidence comes from how much he has been watched (games seen, by how many scouts, how recently), how good those scouts are, and how settled he is (an 18-year-old is less certain than a 22-year-old however much he is watched).
- Both stars and colour together, so it reads at a glance and works for colour-blind players; more scouting visibly fills stars in.
- Scouts can be confidently wrong: a weaker scout shows high confidence too easily. Over time the player sees each scout's hit rate.

- Owner agreed (2026-11-23): keep the confidently wrong scouts.

## Per-attribute potential (a friend of the owner, via screenshot of OOTP, 2026-11-23)

- The friend's point: one of the best things in OOTP is seeing where a prospect's growth can come from. Each rating shows current and potential side by side (for example Control 20 / 45, Cutter 35 / 80, as two-part bars), so you can see "this guy will never have good command and we know it". In hockey games you only get an overall potential and have to guess what a centre's faceoffs or skating might grow to.

Proposed shape **[my call, not yet agreed]**:

- Every attribute has a current value and a potential, each as scouted estimates, shown as a two-part bar: filled to current, outlined to potential.
- Potential differs by attribute in a believable way: skating and size-based things are largely set young; hockey sense, faceoffs, defensive positioning and strength grow later; some players have one tool with a huge ceiling and others that are capped.
- The same confidence marks apply per attribute (a potential nobody has watched much is a wide guess).
- Development then has something to aim at: the coach and development staff can focus a player on an attribute with room to grow; ice time, linemates, league level and personality (work ethic) decide how much of the gap closes; some potential is never reached, and late bloomers exist.
- The prospect headline ("high ceiling, flashy") is derived from this picture rather than written separately.
- Development focus (owner, 2026-11-23): either way. The GM can set a focus per player, or leave it to the development staff, who choose by default. Same hand-off rules as everything else.

## After a playing career (owner, 2026-11-23)

- A retiring player either leaves for good or, if he chooses, stays in the game (scout, coach, assistant GM, agent **[roles are my call]**), keeping his personality and his history with the GM.
- Numbers are retired for all-time greats.

Proposed shape **[my call]**:

- Whether he stays, and as what, comes from his personality (a student of the game coaches; a well-connected talker becomes an agent; some want nothing more to do with hockey).
- The GM decides whose number to retire, with fans and the owner having expectations about the obvious ones; snubbing a legend or honouring a marginal player is noticed. A retired number is unavailable from then on, with a banner in the arena.
- Record books, award history and a hall of fame per team and league keep the long save's history.

## Draft gems (owner, 2026-11-23)

- A "gem" feature: in the draft, a scout flags a player he thinks is a steal in a later round, or who will develop early, and similar.

Proposed shape **[my call, not yet agreed]**:

- Scouts "pound the table" for a few players each: a short tag plus a line in his own voice. Tags: steal or sleeper (better than where he is ranked), ready early, late bloomer (needs patience), boom or bust, safe pick, and warnings (overrated, character or injury concern).
- Each scout only gets a handful per draft, so a flag means something.
- Underneath, prospects really do differ in hidden ways: how fast they develop, how sure their ceiling is, how they respond to coaching. A good scout's flag usually points at something real; a weaker scout's flags are noisier, and he can be confidently wrong.
- Flags depend on what the scout actually watched (his region and how many viewings), so sending scouts to the right places finds gems others miss.
- After a few years the GM sees each scout's record: gems that hit, busts he called, and misses. That becomes a reason to keep, promote or replace a scout.
- Rival teams have scouts too: a player your scout loves may go earlier than his ranking because someone else's scout loved him as well.

- Draft day (owner, 2026-11-23): by default the player makes every pick, with an option to hand off (for example the late rounds to the scouting staff).

## Generated players that make sense (owner, 2026-11-23)

- The owner dislikes generated players in EA's games whose details do not fit together: appearance, hair, birthplace and name all drawn independently.

Proposed shape **[my call]**:

- A generated player is built in order, each step depending on the last: where he is from (weighted by where hockey players really come from), then his family background (most players share their country's majority background; a realistic share have a different or mixed heritage, as real rosters do), then his name from pools that fit that country and background, then his appearance (skin tone, hair colour and texture, eye colour) from what fits that background.
- Age-dependent details follow age, not chance: grey hair and a receding hairline only on older players, beards filling in with age.
- Mixed and immigrant backgrounds stay possible and are handled deliberately (for example a Canadian-born player with a Nigerian surname), rather than by random mismatch.
- Height and weight are drawn together and fit position; birthplace fits the leagues he came through (a Swedish junior from a Swedish town).
- Owner agreed (2026-11-23), and stressed: players born in a country should reflect that country's real mix of backgrounds (Canadian-born players should not all be white).

## Draft lottery and rivalries (owner, 2026-11-23)

- A draft lottery like the NHL's.
- Rivalries between teams that grow over time.

Proposed shape **[my call]**:

- Lottery: non-playoff teams weighted by finish, shown as an event with the reveal, and the real limits on how far a team can jump. Rules as a setting so they can follow the current NHL format.
- Rivalry is a number between each pair of teams that rises with playoff series, close and nasty games, big hits and fights, lopsided trades and offer sheets between them, and geography; it fades slowly without fuel. A rivalry game starts hotter (see game temperature in `notes-engine-play.md`), draws more fan and media attention, and matters more to players' and fans' feelings. Rivalries also form between individual players.
- Owner agreed to the lottery and rivalry shapes above (2026-11-23).

## The farm team (owner agreed, 2026-11-23)

- Call-ups and send-downs between the NHL and AHL, with waivers in (a veteran sent down can be claimed by another team).
- The AHL coach runs the AHL team; the GM can make requests ("play the kid on the top line"), as with the NHL coach.
- Development depends on where a player plays: big AHL minutes can beat sitting in the NHL press box; too good for the level and he stalls, over his head and he loses confidence.
- AHL games can be watched in 3D like any other, or followed through results and staff reports.
- The assistant GM can manage the farm team entirely, bringing only call-up recommendations and injury replacements; handed off by default **[my call]**.
- Prospects' feelings apply: stuck in the minors too long he gets frustrated; called up and scratched every night he may ask to go back down.

## Ways to start a new game (owner agreed, 2026-11-23)

- Take over a real team; start an expansion team (both from earlier notes).
- Fantasy draft: every player goes into one pool and all teams draft from scratch. Likely the best start for the friends league.
- Fictional league: made-up teams, cities and players. Also the fallback if real roster data proves hard to get.
- Unemployed GM: start with no team and wait for an offer; pairs with owner mode.
- Not included: historical seasons (each needs its own roster data).

## Tournaments, events and awards (owner agreed, 2026-11-23)

- Core to the league stage: end-of-season awards (voted with some of real voting's bias; they feed contract demands, fan opinion and the hall of fame) and the World Juniors (the scouting showcase; prospects play for their countries; a strong tournament moves a draft-eligible player's stock; the GM's own prospects can be watched in 3D).
- Lighter additions afterwards: Olympics and other international play (stars leave, come back tired, hurt or riding high; players care about selection), prospect tournaments and development camp.
- All-Star weekend: the owner does not care about it. Leave it out, or at most a line in the news **[my call]**.
- Tournaments are simulated with the generated-player system rather than as full leagues **[my call]**.

## Development and ageing (owner, 2026-11-23)

- Surprises (late-round stars, top-pick busts) at about the real NHL rate.
- True ability can be known, but it must be earned: nobody is merely "estimating" that an established superstar is a franchise player.

Proposed shape **[my call]**, the first block presented to the owner without objection:

- Every attribute has its own curve: skating and athletic ability peak early and fade first; shot and puck skills peak mid-twenties and hold; hockey sense, positioning, faceoffs and poise grow into the late twenties and decline last.
- Each player has his own timing (early developer, late bloomer, ages gracefully, falls off a cliff), which scouts can only estimate.
- Growth toward potential is earned each year from ice time and role at a level that challenges him, staff quality, work ethic, linemates, health and luck. Serious injuries can lower a ceiling; a bad fit can stall a prospect.
- Ratings move a little through the season rather than in one summer jump; staff report who is progressing and who has stalled.
- Certainty is earned by evidence. What a player is now becomes certain with NHL games played: after a few full seasons his current ratings are simply known, to every team. What he could still become stays an estimate while he is young and narrows as he ages, reaching "known" once there is nothing left to grow into. A proven star is shown as proven; an 18-year-old never is. Time in the GM's own organisation speeds this up for his own players.

## Season calendar (2026-11-23)

Proposed and not objected to **[my call]**: the game moves a day at a time; advance by a day, to the next game, or to a chosen date, stopping for anything on the GM's "must see" list. The year's events: training camp and pre-season, opening night, trade deadline, playoffs, lottery, draft, free agency opening, arbitration hearings, development camp, a quiet late summer. The off-season moves in smaller steps with more stops.

Owner on training camp and pre-season: much of it can be handled by the assistant GM, with a report afterwards. The GM can leave instructions beforehand in plain terms (for example "give this prospect some NHL minutes, and send him down unless he truly surprises"), and the report says what happened and why (who made the team, who was sent to the AHL or back to junior or college, who surprised, who disappointed).

Proposed shape **[my call]**: camp exists as a short phase that can be played in full (watch pre-season games, make the cuts) or handed off. Handed off, the GM sets a few standing instructions per player or leaves it to the assistant GM's judgement, and gets one camp report with decisions he can overrule before opening night.

## Owner's answers, 2026-12-05

- Penalties design: minors only for now is fine; majors and fights are added later. The shootout worked out from ratings makes sense. One fixed referee strictness for now.
- Hand-eye on hard passes: he is not sure; "whatever is closer to NHL". **[my call]** It stays small unless real numbers at the re-tune say otherwise.
- Playing a team: he is a Canucks fan, but wants to be able to play any team. **[my call]** The new-game screen lists all 32 clubs (and the expansion start), with Vancouver picked by default.
- Home screen: he was not sure; suggested the next week, a notification box, a stats box, "whatever you think". **[my call]** Home page: the coming week's games for his club, a news and notifications box (injuries, results, streaks, later trade offers), a standings strip and a league-leaders box, his club's top scorers; from it, the roster and lines, the full standings, stats tables, box scores, and the sim buttons.
- Expansion team: a few colours to choose from; "maybe even a logo editor with colourable shapes would be nice". **[my call]** First version: a name, a city, a three-letter code and a pick from a set of colour pairs. The logo editor (a few shapes, each colourable) is a later nice-to-have with the expansion start, not before the first playable season.
- Logo editor, clarified by the owner (2026-12-05): not abstract shapes. A set of ready-made blank logos (a bear, a rocket and the like), each drawn in a few regions, and he picks the colours that fill the regions. **[my call]** The logos are our own original drawings (simple vector art, about a dozen to start: animals, objects, a few letter marks), each with two to four colour regions; no real club's logo is copied.

## Test limits (owner, 2026-12-07)

- "toward the nhl is best. do what you gotta do": when a test limit sits away from the real NHL number, move it toward the real number.
- Moved that day in the ten-season scorecard **[the new values are my call]**: share of dressed players 35 or older, 3 to 8% became 4 to 11% (real 9.6%); mean age of the 50 top scorers, 25 to 29 became 27.4 to 30.4 (real 28.9); most goals in a season, at most 80 became at most 85 (a runaway guard); closed-season save, under 4.8 MB became under 6 MB (owner: "yep").
- Careers make a save grow on purpose (about 53 KB a season); the "nothing grows" size test is read without the careers data, with a separate limit of 90 KB a season (owner: "sure").

## Scouts' words, second look (owner, 2026-12-14, after version 60)

The owner's words:

- "I think i just wanted only SOME players to have a scouts word, maybe the ones that the scouts think wont hit could be a BUST, like the opposite of a gem."
- "your thinking way to... boxy ish. Like i want humans that talk like humans. not like a.i. trying to prove that what it says fits the scouts personality. like the old timey guys lines try to prove hes an old timey person. its all to categorical. i just want real humans."
- "Our rank is 30, conses is 18, but the scouts says how in love with him he is. It doesnt need to be cut and dry, but i just want maybe reasons here and there for why hes below or above."
- "i dont want cut and dry categories of humans, maybe some traits for scouts, like one might value size too much, or undersell his attitude or something."
- "i want this game to be like a storyline focused game, almost."

What follows from it **[my call]**:

- A scout's word is rare again: only for a man a scout feels strongly about (a gem, a bust, a man our staff has clearly higher or lower than the lists). Everyone else has chips and numbers, no paragraph. This is the "pound the table for a few players each" idea above.
- BUST is the mirror of a gem: the lists have him high, our scout does not believe it. A red box, like the gem mark (the engine already has this as `overrated`).
- The word gives the reason for the gap, and never praises a man we have lower (or runs down a man we have higher) beyond a short "yes, but".
- No voice categories: the eleven voices and their labels go. One way of talking, like people talk. Scouts differ by a trait or two (trusts size too much, hard on small players, falls for skill, trusts the numbers, soft on his own region, shrugs off attitude, hard on attitude), by how sure they sound and by how much they say.
- Owner, same day: "i dont want scouts to PROVE what they are. 'i always like a big defensemen, so weigh that,' no human talks like that." So a scout never names or explains his own trait. It shows only in who he ranks high and what he chooses to talk about (the size man keeps coming back to frame and reach); the GM works it out over time.
- Story first: a scout's calls are remembered (the gems and busts he called, and how they turned out), so over seasons each scout becomes a person with a record. The record itself is later work; the words must be written so it can hang off them.
- Owner, same day, on my first redo design: "your thinking way to black and white here. get rid of NEVERS or ALWAYS. a scout who likes size can say, 'hes big, mean, and tough'. but I dont want the same scout saying 'I am someone who values size, so take this with a grain of salt...'. and for another player he could just hint at what he likes, 'hes not done growing, but good things ahead'. and not 'he is still growing, and I value size.'" Then: "can you re look at the plan we made a while back. and my visions for this game please."
- Re-read (2026-12-14). What the older notes already say, and what I had drifted from:
  - His first example of a report ("Ratings and scouting" above): "He's got a good motor, but lacks some size, he should continue to grow... but his compete level is next to none, we need to get this guy..." One run of talk: good and bad mixed, a hint of what the scout likes, a push at the end. That is the model, not sentences sorted into slots.
  - "Each scout is a person with tendencies and blind spots; two scouts can disagree about the same player." Tendencies are weights on what he notices and how he leans, not rules and not labels.
  - "Draft gems": scouts pound the table for a few players each, so it means something; over the years each scout has a record.
  - The people notes: things are read through people, in rough words, not as categories or plain numbers; stories are chains that come out of what people feel and do, not scripts.
  - So: no hard gates ("only", "never", "always") in how scouts talk or who they talk about. Likelihoods. A scout mostly speaks up about the men he feels strongly about and sometimes about others; a note mostly leans the way his ranking leans and often, not every time, gives the reason.
- Owner, same day: "they also dont ALWAYS have to prove that they value a certain thing or not, a guy who values size can also just say 'good kid, captain of his team'." So a tendency is light: most notes do not show it at all; it shows over many notes.
- Owner, same day, after five sample notes ("those are fine"): "they need to match him though, like if a scout says his hands are next to none, his puckhandling stat shouldnt be 13/100 or whatever. obviously they can get it wrong, but it just needs to be human. we can focus on this on the Communication section. like a scout could come back after a few weeks with a scouting report, and he can gush about a kid, and then later during the draft, it can say something like 'this is the kid i was talking about' or if he REALLY likes him and wont stop talking and pounding about how we need him, it could be like 'it is an absolute msut we draft him'. you know? like a storyline builds."
- What follows **[my call]**: two pieces. Now (plan `2026-12-14-scout-note.md`): the voices go, a note for some men, built only from what the staff has found in him (so it matches his chips, and his ratings once he is ours, unless the scout misread him), strong words kept for strong findings in men the staff rates high, a BUST box, and each note carries how strongly the scout feels (`must`, `for`, `fine`, `against`, `bust`). Then, in the Communication stage: the note arrives as a message when the scout is back from a trip; the game remembers what he said about whom; on draft day he speaks up again when his man is on the board ("this is the kid I was talking about"), harder each time for a `must`; and after the draft, over the seasons, his calls become his record.
- Owner, same day: "ai voices should not be a switch either. it should automattically be on. thats the main point of this game, is that these people we are talking to and watching play and managers and scouts are not planned, or scripted things". This replaces "templates always, AI optional" (choice C of 2026-11-23) as the default: the AI speaks for people whenever it can; the game supplies what the person knows and feels (the facts stay the game's, so words match the player); built-in words are what shows first and what stays when the AI is not there (the host asks each viewer once for permission; a viewer can say no; it can be busy). **[my call]** This is the rule for the whole Communication stage too: scouts, players, agents, other GMs.
- Owner, 2026-12-15, playing Version 66: "theres a second before the real words load where it has a placeholder or something, and then after a second or so it switches to the ai voice". (This is also the first sign the AI voice works for him in the real game.) **[my call]** Nobody's words change in front of him: while a person's line is being written the page shows a small "writing" mark (three dots), then the words. The built-in words show only when the AI cannot answer (not there, refused, failed, or nothing after 15 seconds), and then they stay.
- Owner, 2026-12-15, same sitting: "im getting a lot of the same stuff when it comes too the scouts words. a lot of \"that december night in x\" \"and i'm only x about it\"". The cause **[my reading]**: every note is asked for with the same list in the same order (each night watched with its weekday and month, how sure he is, a colleague), and each note is asked for alone, so the AI builds the same sentence every time. The fix **[my call]**: (1) a note is handed only part of what the scout has, drawn by likelihoods and different from note to note (a night some of the time, and its month only now and then; how sure he is some of the time); (2) the scout is shown the last few things he said to the GM about other kids and told not to start the same way or reuse their phrases; (3) the line that lists what he "can bring up" goes.
- Owner, same day, on the Character chips: "also wtf does an \"early\" character mean." It meant his timing: he develops ahead of his age (and finishes growing sooner); "Late" the other way. **[my call]** The chips read "Early developer" and "Slow to develop" from the next version; a one-word chip that needs explaining is the wrong chip.
- Owner, same day, on version 60's AI voice: "like, right now the ai voice just says what i already know. his name, his height, and then it just lists his strengths and weaknessess" ... "thats not what i want". The cause **[my reading]**: the note was given exactly what the card shows and told to use only that, and the new plan's prompt had the same fault. The fix: a note is his opinion and what he saw (a real watched game with what the kid did, how often he has seen him, what he would do with the pick, what he thinks he becomes, how sure, who disagrees), and he is told the GM has the card open and not to read it back. Plan `2026-12-14-scout-note.md` Tasks 2 and 3.
- Owner, shown the difference with an invented kid ("I was in Kelowna the night he had two and ran their top line ragged. The feet worry me less every time I go back. Lists have him in the second. I wouldn't wait that long."): "Thats more like it." This is the model for a note: a night he watched, what changed for him, where the lists have him, what he would do.
- Owner, minutes later: "like, your still thinking too black and white. the scout doesnt ALWAYS need to say something I don't know, but it shouldnt just repeat back to me what his strengths and weakness are plainly. If his stregnths say \"hands\" the scout can say something like \"the hands on this kid are like nothing ive ever seen...\" and something yada yada, like it donest need to try to find something else to talk about if there is a glaring strength that is his feature that gets him to the top of the draft rankings." Claude repeated it back: the fault is the plain list, not the subject; a scout can dwell on the strength the card shows, with feeling; a glaring strength is what he talks about; new information is welcome, not required. The plan's Tasks 2 and 3 and `the-point.md` were softened to match (a `standout`, "none of that is required").

## History: past drafts and trophies (owner, 2026-12-14; for later)

- "more records or history, we can see every draft since the sim started, with maybe the top 3 or 5 or so players picked, we can click on that draft and see the entire draft history, and how that player is doing, overall, stats, etc."
- "also, I want the actual photos of the trophies, not names. Like if a player won the conn smyth twice, we can see the conn smyth trophy under his profile with a x2 or something, maybe with each year."
- **[my call]** Past drafts: a list of every draft since the game began (year, the first three to five picks); a draft opens to all seven rounds with each man's team, where he is now, his overall and his career line; a name opens his page. It also carries each scout's call on him once the Communication stage keeps a scout's record.
- Trophies: a picture, not a name, on the player's page, with ×2 and the years under it (the standing rule: a mark before a word). Claude said real photographs belong to whoever took them; the owner: "just look up \"stanley cup\" and use one". **[my call]** Freely licensed photographs from Wikimedia Commons, each credited in the game (a Credits line) and in `docs/superpowers/assets/trophies/CREDITS.md`. The owner approved the two Wikimedia hosts for this environment. The Stanley Cup picture is saved; the other trophies are found and listed there, to be fetched when the screen is built.

## Rookie seasons at the NHL's rate (owner, 2026-12-14)

- "in its current version, are there rookies who are outstanding in their rookie season, like celebrini was almost a ppg in his rookie season, but a lot of the calder winners get around 40 or so points, i just want to know if there is a cutoff rule, or if its just rare"
- Claude's answer: no cutoff rule, but it does not happen. Two leagues, ten seasons each (seeds 1 and 2): the sixteen skater Calder winners had 33 to 61 points in 84 games (mean about 50); the best was 24-37-61 by an 18-year-old first pick. Cause: at 18 a prospect's level is his ceiling less about 17 (never less than 8), so even a franchise kid arrives a second-line player.
- Owner: "i just want the rarity to be like the nhls. like it doesnt happen often when a rookie blows it out of the water. the same rate of the nhls". Taken as his yes to the change and to re-recording the pinned ten-season results it moves.
- The NHL's own numbers (stats API, rookies, regular season, 2005-06 to 2024-25, twenty seasons, points on an 82-game pace):
  - the top-scoring rookie: mean 67.5, median 63.5; 60 or more in 15 of 20 seasons, 70 or more in 6, 80 or more in 3, 100 or more in 1 (Ovechkin 106);
  - best points a game by a rookie with half a season played: 0.8 or more in 15 of 20, 0.9 or more in 7, 1.0 or more in 4;
  - rookies a season with 40 or more: 7.2; 60 or more: 1.55; 70 or more: 0.4; 80 or more: 0.2.
- **[my call]** The bars for the game (points on an 82-game pace, pooled over seeds and seasons 2 to 10): the top rookie's mean 60 to 72; a season with a 70-point rookie 15% to 45% of the time; with an 80-point rookie 5% to 25%; rookies with 40 or more a season 5 to 10. Done by letting a few top kids arrive closer to ready (a narrower gap to the ceiling at 18 for a small share of the best of a class), not by a rule on points. Plan `2026-12-14-rookie-seasons.md`.

### Rookies: when they arrive (added 2026-12-14, after the first fit)

The first fit (a few kids ready at 18, nothing else) could not reach the NHL's numbers: the best setting needed about four ready kids a class, and rookies with 40 or more points stayed at 3 to 4 a season against the NHL's 7. The cause is the arrival rule: a prospect arrives as soon as he is within 4 of his team's weakest dressed man, so nearly every first-rounder arrives at 18 as a fourth-liner and uses up his rookie season there.

The NHL, 2005-06 to 2024-25 (its stats service, skater summary with the rookie flag joined to the bios for birth dates; age on September 15 of the season):

- rookies who play half a season or more (41+ games): 46.8 a season. By age: 18: 6% (2.95 a season), 19: 12%, 20: 14%, 21: 17%, 22: 20%, 23: 15%, 24: 9%, 25: 7%. So 68% are 21 or older.
- rookies with 40 or more points: about 7 a season. By age: 18: 17%, 19: 21%, 20: 22%, 21 and older: 40%.
- the season's top-scoring rookie was 18 in 7 seasons of 20, 19 in 5, 20 in 3, 21 or older in 5.

**[my call]** Kids arrive when they can hold a job, and the younger they are the better they must be to arrive: an 18-year-old has to be clearly better than the bottom of the roster, a 21-year-old only has to match it. A team short of bodies still fills from its prospects as before. The rare kid who is ready at 18 stays rare (about one a class or fewer).

**Correction, same day.** The cause given above was wrong. Measured on three seeds, the sim's rookie ages were already the NHL's: 2.93 eighteen-year-olds a season play half a season or more (the NHL: 2.95) and 65% of half-season rookies are 21 or older (the NHL: 68%). Making the young wait longer changed nothing that could be measured, so the arrival rule stays as it was. What the sim lacks is depth: rookies with 40 or more points are 1 to 3 a season against the NHL's 7, because a prospect mostly arrives to fill a hole at the bottom of a roster. That needs somewhere for prospects to ripen and a real call-up decision, which is the farm team (later work). **[my call]** For now: the rare kid who is ready at 18 (about one a class), held to the NHL's rate of 70-point and 80-point rookie seasons; the 40-point count is printed beside the NHL's number and not forced.

## Odd trade on Find a trade (owner, 2026-12-15)

Comment on Find a trade, on Edmonton's offer for Filip Hronek (Evan Bouchard): "this is an odd trade".

Cause: a team builds its offer from any man of its own who fills no need and is not one of its three keepers. A star on a big contract is worth little to his own team by the value sums, so he goes in as a cheap piece. Same thing found at the start: Tampa Bay paying for Demko, or for a back-up, with Vasilevskiy; Dallas paying for Oleksiak with Harley; New Jersey paying for Linus Karlsson with Hischier.

**[my call]** A team does not pay for a man with a man rated higher than him. One exception: a rebuilding team may pay with a man of 28 or more who is older than the man it gets (a veteran for a younger man). The GM can still offer for anyone himself. The deeper cause (stars on big contracts valued too low by their own teams) stays with the price task.

## The year's biggest trades and signings (owner, 2026-12-15)

"at the end of the season add a summary of biggest trades and signings"

**[my call]** When the season ends, the Off-season page shows the five biggest trades and the five biggest signings of the year, whole league. The year runs from the summer before the season to its final: trades made during the season, signings of the summer before it and any made during it. A trade's size is the bigger side by what the teams made of it; a signing's size is its total money. Rows are marks and names (date, team logos, who went where; name, team, "7 YR · $9.5M", a UFA or RE-SIGNED badge). His own team's rows carry the accent bar. The lists are kept with the season in the save, so a later history page can show every year.

## A scout pushing a man far too early (owner, 2026-12-15)

"theres still some things off, like if i have the 4th overall pick, my scout is telling me to take someone whose ranked 14, like unless hes the next mcdavid at 14 or something, that shouldnt make sense"

Cause: at his pick each scout puts forward his strongest man; a man the scout "must have" had no limit on how early.

**[my call]** A scout tells him to take a man only where the pick is a sensible place for him by the public list (a few spots of leeway at the top, more later in the draft; double for a man the staff's reads mark as a gem). When it is early for a man he must have, he says that instead, once: he would wait for the team's next pick, or move down and take him there. The AI line is told the same.

Also seen while checking another comment (the same day): computer teams mostly pick within 5 to 7 spots of the public list in round one, but one test draft had the 103rd-ranked man go 31st. Deferred: rein in how far a computer team reaches early in the draft.

## A GM refusing his own offer (owner, 2026-12-15)

Owner: "theres a bug where a gm will try to offer say a 5th and a cap dump for nothing, but if i edit the trade and try to counter or make the same trade he wont have it".

What happens. A team at its cap limit offers a man it wants rid of and a pick for nothing. That offer is made by what the two are worth to that team (together nothing or less). Pressing Accept makes the trade with no second look. But a deal the owner sends, the same one included, goes through the team's full answer, which also looks at the league's plain view of the pieces. The plain view does not see that team's cap squeeze, so it sees a pick given away for nothing and says "Not enough", and then asks the owner to add a prospect.

Seen in replays (18 seasons, six teams with cap room): 34 of 60 offers were refused when sent straight back, every one a man and a pick for nothing.

What it should be.

- The same deal as an offer he has on the table is a yes. It is his offer.
- A team at its cap limit judges a man it wants rid of by what he costs that team, in an offer and in an answer alike. So asking for a slightly better pick is weighed the same way the offer was, and he says yes up to what the man costs him.
- **[my call]** The plain view still guards everything else: a team not at its limit, and anything it gives that it values above nothing.

## Asking a scout, and hearing the same thing back (owner, 2026-12-15)

Owner: "if you ask a scout when ddrafting, he'll just say the same thing that hes already said, maybe this can be fixed in the talks phase".

What happens. Asking a scout about a man (`askScoutAbout`) gives his note again with one more finding. When he has no more findings it is the note he already wrote. The AI is handed his earlier lines with "you may call back to what you said before", which pulls it to the same words.

What it should be **[my call]**, built with the Talk rebuild.

- An answer is an answer to the question, not his letter again. A sentence he has already said about the man is not said again. The AI gets his earlier lines as things he has said and should not repeat.
- At the draft the question is "here?". He answers for this pick: take him here, or it is early (the range from "A scout pushing a man far too early"), whether he thinks the man lasts to our next pick, and who he would take ahead of him among the men still there, by name.
- Away from the draft he says what he has not said yet: one more finding, the colleague who sees him differently, how sure he is and what that rests on, what he would want to see next.
- With nothing new he says so in a few words and leaves it there.

### Still off (owner, 2026-12-18)

Owner: "Its still off. Scouts are saying "hold off on x here..." like, obviously. If we have the 5th overall pick why are you talking about a 3rd rounder? Its like your trying to prove that you hear me. And are trying to prove that you "understand " what i want in this game".

What went wrong. The fix gave every scout a line for every "must" man who is out of range, however far out. At pick 5 a third-rounder got "hold off on him here". Nobody at a real draft table says that: the kid is not part of the conversation at 5. The line was there to show the fix, not because a person would say it.

What it should be **[my call]**:
- At a pick, a scout talks about men who belong at that pick. A man far down the list is not mentioned at all; he comes up when the draft gets near him.
- "It's early for him" is said only about a man just past the pick, where moving down a few spots to get him is a real option (pick 5 and a man the lists have around 10 or 12). Not about anyone further down.
- When a complaint is fixed, the fix is mostly the problem going away, not a person saying something about it.

Owner, same day: "Scouts should also talk about the players around the pick. If we are picking 3rd, scouts should be talking about the players around the pick. Like, maybe disappointment that the player we wanted was taken, but then we take the other one or something."

What that means for the build **[my call]**:
- The talk at his pick is about the few men the room is really choosing between at that spot. Scouts give their view of them, from what each has seen; they can disagree, and some say nothing.
- While picks go before his, what scouts say follows the board: men near our pick coming off it are noticed by whoever cared about them, the way that person would. Nothing is built as a "disappointment" line or bank; the AI gets the facts (who went, who is left near our pick, what this scout thought of each) and writes what a person says. The plain built-in words stay plain.
- A man far down the list is not mentioned until the draft gets near him. The early lines from Task 15 come out.

## Settings, comps and trade value (2026-12-31)

- Owner: "and settings should be more in depth, should be able to change a few things. injury occurance, carrer ending injury occurance, draft class quality etc". `rules.ts`: injuries, career-ending injuries, draft classes, growth, aging, trades between other teams, the cap. Changeable in a running league; a draft class changes from the next one made, the cap from the next summer. **[my call]** Normal has one to three careers ended a season.
- "also player comps should be a little less niche". A comparison weighs how well known the man is (points, awards of a career, years) against how well he fits. Unknown past players fell from about one in four to one in fourteen.
- "also wondering about trade value, like what effects it, ive got a player here thats on a great deal, and is practially a g/pg, and a not as high trade value". This season's scoring now counts in what teams pay (`trade-form.ts`), and the Contract tab shows what makes up his value.

## Looking at another team's prospect (2027-01-02)

Owner: "When getting offered a trade for an unsigned player or unscouted guy, theres no way to scout him or see what hes worth".

- A scout can be sent to see a prospect another team holds: from the offer, the deal, the Inbox card or the man's own page (`scout-look.ts`). The class and our own men keep the monthly trips.
- [my call] Two days there and back in the season, worth three games of watching. In the summer he goes through the tape the same day, worth two. One look at a time a scout: his region's scout goes, or the head scout.
- [my call] An offer that would run out first waits until the day after he is back, and never past the deadline. Its GM is asked for the time.
- He says what he saw and whether he would want the man. Of a real prospect he gives numbers only, no verdict.
- [my call] The man's worth stays the market's. Our stars beside it show whether the market has him wrong.
- Worth is shown on the Inbox card and the prospect's page as well. "?" is a man nobody of ours has seen.

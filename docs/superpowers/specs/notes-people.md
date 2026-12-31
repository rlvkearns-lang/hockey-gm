# Notes for the people layer design (stage 4)

Working notes from conversation with the owner, to be folded into the stage 4 design document. Lines marked [my call] are Claude's proposals.

## From the original request
Relationships that get better and worse rather than a static good/bad. A player can sour on the club after not getting the contract he wanted. A player may want to stay because he just bought a house or his daughters just started school. A player who wants a change asks for a trade, and may refuse to play if he really wants out. A fan favourite may take less money to stay. Also: agents, rival GMs, slumps and hot streaks, mental health, player-to-player relationships, team drama, social networks, rumours, favoured cities and coaches, fan reaction.

## What moves a player's feeling about the club (owner, 2026-11-23)
Whether he grew up in the team's town, whether his friends are on the team, ice time, pay.

## Proposed model [my call]
- A player's feeling about the club is several separate things, not one bar: his role and ice time against what he expects; money and how negotiations went; winning, against where he is in his career; people (friends and linemates on the team, the coach, trust in the GM); place (hometown, family settled, a city he likes or dislikes).
- Personality sets how much each one weighs for him.
- Things that happen are remembered and fade at different speeds; a broken promise fades slowly.
- The GM can make promises (ice time, bringing in help, not trading him); keeping or breaking them matters.
- He lets the club know by stages: quiet, then to the coach, then his agent calls, then a private trade request, then public, then refusing to play.
- It reaches the ice through the engine's form and morale inputs, which already exist.

## How the GM learns what a player feels (owner, 2026-11-23)

- Feelings are read through people (coach, assistant GM, agent, the player himself), not shown as plain numbers. Same off switch as the estimated ratings: a setting that shows everything plainly.
- The owner does not want to talk to each player every time. Checking in must be something that can run by itself.
- Each player has a card that records what has been learned, so nothing needs asking twice.

Proposed shape **[my call, not yet agreed]**:

- Automatic check-ins: the coach and assistant GM make the rounds on a schedule, and report what they hear. How much they catch depends on their ability and on how open the player is. This uses the same delegation rules as the inbox.
- The card ("what we know") lists each thing learned, who it came from, when, and how sure it is. Old items are marked as out of date rather than removed.
- The GM is only told when something on a card changes or is serious. Talking to a player in person stays available and gets more than a second-hand report does, but is never required.

## Word getting around (owner, 2026-11-23)

- What the GM does to one player can reach others. Whether it does depends on the situation and on the player's personality.

Proposed shape **[my call, not yet agreed]**:

- The player decides whether to talk: a private, loyal type keeps it to himself; a vocal or bitter one tells the room; some go to the press.
- The situation decides how far it travels: a quiet broken promise may stay between two people; a public contract fight or a trade request is known by everyone.
- It spreads along friendships first (close friends, linemates, then the room, then players on other teams through former teammates and shared agents), weaker and later at each step.
- Listeners weigh it by who is telling it: a respected veteran is believed, a known complainer is not.
- It works both ways: kept promises and fair treatment get around too, and build a reputation that helps with free agents.

## Rival GMs (owner, 2026-11-23)

- Each rival GM has a lasting personality and remembers his dealings with the owner's GM.

Proposed shape **[my call, not yet agreed]**:

- Personality: how he values things (his own prospects, picks, veterans, size, skill), how much risk he takes, habits (never trades in his division, always wants the last word), and how patient his owner lets him be.
- Memory: fair deals build trust and get calls returned; being fleeced, or having an offer leaked, makes him wary or shuts the door for a while. Memories fade.
- Word gets around between GMs the same way it does between players.
- GMs can be fired and hired, taking their personality and their memory of the owner to a new team.

## The team owner above the GM (owner of the project, 2026-11-23)

- There is an owner mode that can be turned on or off. On: a team owner sets expectations, controls the budget, and can fire the GM. Off: the GM cannot be fired and plays on.

Proposed shape **[my call, not yet agreed]**:

- Team owners have personalities too (patient or impatient, spender or tight, meddler or hands-off) and can sell the team, bringing in a new owner with new expectations.
- Expectations are stated up front each season and reviewed at set points; job security is visible as a rough reading, not a number.
- Being fired is not the end: other teams can offer the GM a job, depending on his reputation.

## Social feed and rumours (owner, 2026-11-23; not the highest priority)

- A social-media style feed (like Twitter). Media personalities post rumours that may or may not be true, for example an insider saying a player wants out of his team.
- The GM can follow a rumour up: go to the player or his agent and find out whether it is true.

Proposed shape **[my call, not yet agreed]**:

- Insiders are people with a track record: some are well sourced and usually right, some guess, some are fed stories by agents or rival GMs who want something (an agent floating a trade rumour to push a contract).
- True rumours come from the same place as everything else in the people layer: a real feeling leaking out along the "word gets around" paths. False ones are invented or planted.
- What the GM learns from following up goes on the player's "what we know" card, and the insider's hit rate becomes visible over time.
- The GM's own dealings can leak too, and rumours about his players affect them (a player reading that he is on the block).
- The feed also carries fan reaction and ordinary news, and uses the same text approach as the rest (templates always, optional AI key).

- Owner agreed with the proposed shape above (2026-11-23), and added: the GM can leak information himself, or plant a story, to try to get something moving.

Proposed shape for the GM's own leaks **[my call, not yet agreed]**:

- The GM picks an insider and what to say (true or false): a player is available, another team is interested, contract talks are going well or badly.
- It can work: a rival GM calls, an agent softens, a market for a player appears.
- It can backfire: the player it is about finds out and is hurt or angry; the insider or the other party works out who planted it; repeated plants cost the GM trust with insiders, agents, rival GMs and his own room.
- The chance of being traced depends on the insider, on how many people could have known, and on whether the story turns out false.

## Reputation summary (owner, 2026-11-23)

- The owner asked for a table or tab summarising how the GM is viewed by the public, by fans, and by others.

Proposed shape **[my call, not yet agreed]**:

- One "Reputation" page with a row per audience: fans, media, the team owner (when owner mode is on), the GM's own players, players around the league (matters for free agents), agents, and rival GMs.
- Each row gives a rough reading in words (for example "trusted", "wary", "hostile"), the direction it is moving, and the two or three things that most shaped it lately ("kept his promise to Keane", "traded a fan favourite", "caught planting a story").
- Rows open to more detail: rival GMs one by one, agents one by one.
- Readings are impressions gathered the same way as player feelings, not exact numbers, with the same off switch for plain numbers.

## More ideas from the owner (2026-11-23)

The owner has invited Claude to push back on ideas or quietly park them.

- **Pay comparisons.** Teammates see what others sign for and may think they are worth that too.
- **Leaders and a natural captain.** A way to find out who the leaders in the room are. A captain should emerge naturally: someone who loves his team, teammates and city, or a traded-in veteran who was a leader elsewhere and becomes one at once.
- **"A Larkin situation", major drama, storylines.** Claude's reading **[my call, to confirm]**: a captain publicly criticising management (for example after a quiet trade deadline). More generally, multi-step stories that build over weeks.
- **Alerts** when a major trade or signing happens around the league.
- **No-move clauses.** A player with a full no-move can agree to a list of teams he would go to. When a team wants a player with a no-move, the GM has to sit down with him; by personality some take offence at being asked, some understand but refuse, some understand and waive.
- **Negative value and cap dumps.** Bad contracts that cost assets to move.

Proposed shape **[my call, not yet agreed]**:

- Pay comparisons feed the existing "money" feeling: a player compares himself with teammates and league peers of similar role and production, weighted by ego. A new signing can unsettle the room or reset a pending negotiation. Agents use comparables openly in talks.
- Leadership is a hidden standing each player has in a room, built from personality (cares about others, vocal or by example), tenure, performance, respect earned elsewhere (carried at reduced strength on a trade), and how he treats teammates. The coach and assistant GM report who the room follows; the "what we know" card shows it. The GM (or coach) names the captain; picking against the room's choice has a cost, picking the natural leader has a benefit. Leaders amplify word getting around, for or against the GM.
- Storylines are not scripted plots. They are chains the people layer produces by itself (a feeling escalates, leaks, the feed picks it up, the room takes sides), surfaced to the GM as one running story with a headline and a timeline rather than scattered messages. A captain calling out management is the top rung of the existing escalation ladder for a respected leader unhappy about "winning".
- Alerts use the inbox's three levels; league-wide major moves are "breaking news" on the feed with an optional pop-up.
- No-move handling: asking is itself an event with a memory. The outcome depends on personality, his five feelings, the destination (contender, hometown, friends there) and how the GM asks (honestly, with a reason, or by pressure). A list of acceptable teams can be negotiated into the contract or offered by the player later. Asking and being refused leaves a mark; asking through the agent first is the softer route.
- Contracts have a value that can be negative. Rival GMs price cap space; moving a bad deal costs a sweetener (pick, prospect) or retained salary, and teams with space and a patient owner act as takers. Belongs to stage 3 (GM job).

- Correction from the owner (2026-11-23): "a Larkin situation" means a captain asking for a trade. Also "a Hellebuyck situation": a star the fans might turn on.

Proposed shape **[my call, not yet agreed]**:

- A captain's trade request is the heaviest version of a trade request: it shakes the room (teammates wonder whether to stay), the fans and the owner, and leaks fast. How the GM handles it (quietly, honouring it, refusing, stripping the captaincy) is remembered by everyone.
- Fans have their own feeling toward each notable player, separate from the player's feelings: built from performance against expectation and pay, playoff results, loyalty shown, and what he says publicly. A star can be loved in the regular season and turned on after playoff failures. Fan mood reaches the player (boos at home, pressure) and by personality he shrugs, presses, or wants out.

## Talking to the media (owner, 2026-11-23)

- Owner agreed to the captain-trade-request and fan-mood shapes above.
- Owner asked whether the GM should have a media presence and be able to answer questions.

Proposed shape **[my call, not yet agreed]**, with a caution:

- Caution: routine press conferences in management games become a repetitive chore that players click through. So no scheduled pressers after every game.
- The media comes to the GM only when something is happening: a storyline, a big trade or signing, a rumour about one of his players, the deadline, a losing streak, the end of the season.
- Each time there are a few real choices (back the player, stay neutral, criticise, deny, confirm, no comment), and what is said is remembered by the player, the room, fans, the owner and rival GMs. A public promise counts as a promise.
- The GM can also go to the media unprompted (announce a direction, defend a player), which is the public version of the private leak.
- Handing it off: "no comment" by default, or the assistant GM / a PR person speaks for him under the delegation rules, with their own skill at it.
- Owner agreed to the media shape above (2026-11-23), and added: the media should ask tough, specific questions drawn from what is actually happening, for example "why has X had reduced ice time over the past few days?"

Proposed shape **[my call]**: questions are generated from real recent facts the game already tracks (a drop in a player's ice time, a healthy scratch, a slump, a quiet deadline, a rumour, a broken promise, a contract stalemate). Sharper reporters notice more and ask harder. The honest answer, a cover story and "no comment" each have consequences: the player hears what was said about him, and a cover story can be caught out later.

## The GM and the coach (owner, 2026-11-23)

- The GM cannot control what players or coaches say in post-game media scrums.
- In general the GM can talk to the coach and ask for things: hide how bad an injury is, not explain why the star is getting fewer minutes, play the rookie more.
- Line-ups are normally the coach's job, but the owner wants a way to set them himself.

Proposed shape **[my call, not yet agreed]**:

- Requests, not orders: the coach has his own personality and views. He may agree, agree grudgingly, ignore it, or push back; a coach who trusts the GM does more of what is asked. Asking a lot, or asking for things he thinks hurt the team, wears on the relationship, and a proud coach may say so publicly.
- Requests can backfire in the open: a hidden injury that comes out, a reporter noticing the rookie's sudden minutes and asking who decided it.
- Line-ups, a setting with three levels: coach decides (default; the GM makes requests such as "more minutes for the rookie"); GM sets them but the coach has feelings about it (overruling him often costs trust, and players know who benched them); full manual control with no relationship cost, for players who just want to set lines.
- The coach's choices come from his style and what he values (veterans over kids, defence first, rides his top line), which is why hiring the right coach matters.
- Owner agreed (2026-11-23): the three-level line-up setting, and coach requests as described above.

## Communication moves up (owner, 2026-12-14)

- Owner: "maybe we should work on the communication section earlier than we thought originally, because trades and stuff build off of it". With, the same day (in `notes-league.md`): the game is "storyline focused"; people "are not planned, or scripted things"; the AI speaks for people by default, no switch; people talk like humans and do not prove what they are; weights, not nevers and always.
- **[my call]** The order is in `working-agreement.md` ("Communication moves up"). The first part is the base every later talk stands on (messages, memory, one way to speak), with the scouts and the other GMs as its first people; the trade screens are built after it. The "templates always, optional AI key" line in the feed section above is replaced by the AI-by-default rule.

## Same page check (owner, 2026-12-14)

The owner asked Claude to say back what he wants the game to look and feel like. Claude's summary (people, not menus; not scripted; talk like humans; stories build by themselves; nothing black and white; marks over words) drew no objection. Two open points got answers:

- "yes. i want to talk to real players." So inside the game real players speak for themselves. This replaces "no sentences in a real player's mouth" (the re-signing talks' call of 2026-12-13). **[my call]** Their talk stays about hockey and the team; life away from the rink stays general, no invented details about real families. Mock-ups on the design canvas keep invented names (`notes-screens.md`).
- "picking a few things is fine for now." Typing your own words is later.
- "But i don't think i really want it to be a fast paced sim game, like maybe an option to absolve everything to ur agm, but i want it to be like, almost a grind or a thing you need to keep tabs on". So: day by day is the game; things have clocks and not keeping tabs has consequences; some things are only learned by asking; the assistant GM can take any part or all of it. This is about how it plays, not the build order ("play sooner" still stands for that).

## Alive, not static (owner, 2026-12-14)

- "yes. this game should feel alive almost. not static, people on socials reacting to a team picking someone, or there should be breaking news about a pick or something being traded". (The "yes" was to a Gem / Bust column, green gems and bigger stars.)
- **[my call]** The social feed moves up from "not the highest priority" (2026-11-23): reactions to draft picks and trades, and breaking news for both, are in Communication part one (design section 4). Rumours, leaks and insiders' track records stay for after.
- Owner, same day: "yep. there also should be lots of people on socials, with some familiar faces, or loudmouths, or \"homers\". like a social poster could have the name \"canucklehead28\" or something like that, and he could say something like \"people hating on x even though he was the right call at that pick\" or \" x has 8 more points than y, just saying\" during the season, and it all needs to make sense, they have memory too, they have personalities, \"everyone hated me for liking the canucks taking x at 4, i bet their not laughing now...\" or something like that, you know? i want history, depth." **[my call]** Posters are people on the same base (leanings, memory of their own takes and of where the crowd stood, takes that come due); everything posted stands on a fact the game has. In the Communication design, section 4.
- Owner, same day: "yes, exactly, and they dont always need to talk about the same team, like canucklehead could say something like \"florida just put x on waivers, we could use someone with some grit...\" etc etc". **[my call]** A fan posts about other teams' news some of the time, read through what his own team needs (the team needs the game already works out for trades).

## The talks, built (2026-12-30)

- Owner: "Start the talks." Design in `2026-12-30-talks-stage-design.md`.
- **[my call]** What a man feels is worked out each time from what is true and is never a number on a screen. The GM knows what he has been told, by the man, the coach or the assistant, with who said it and when; it goes when it is no longer so.
- **[my call]** A few men come in over a month at most, days apart, the same man not again for weeks. An unanswered one waits ten days, then remembers it, unless the assistant looks after them (the switch on New talk, on by default).
- **[my call]** Feelings move how a man plays by at most one rating point.
- **[my call]** A promise is settled by what happens. Breaking one on a trade or on help is heard about by the men who care about that.
- **[my call]** The coach may say no. The GM can insist; it costs a little with the coach. What he agrees to lasts ten games.
- **[my call]** Scouts say each thing once. When there is nothing left they say so, once.
- Later: typing his own words, home town (no data yet), agents, the press, rumours, the captain, three-way talks, owner mode.

## The talks, second pass (2026-12-31)

- Owner: "yeah, its a lot better, still some room to grow, like maybe osme more options or personality, and maybe a way to see the promises more clearly, also i should be able to do re-signings anytime not just in the summer". **[my call]** Any time follows the NHL's own rule: a man in the last year of his deal can sign his next one all season; a man with more years left cannot.
- "there should be a screen so i can see an overview of like relationships and maybe ppls views and promises". People has three tabs: the team, the staff, the promises. Marks, never a number for a feeling.
- "i also think i should have some options to respond to trade offers from other gms", "there should be a way to make the trade again after it has lasped, like not force it". A lapsed offer can be put back on the trade screen from the talk; the other GM answers it fresh.
- "also should be able to ask what the player wants when talking. just more in depth overall, like if wants more ice time, do they want pp time? higher line? what do they want for their contract?" `people-wants.ts`: what he wants comes from where he plays today and what he is like. **[my call]** Asking a second and third thing does not use up the talk. Four new promises: the power play, the penalty kill, a higher line, more starts. Kept when he has had it in six of ten games (starts: four of ten, and one more than before). The coach can be told, and does it for ten games; units the GM set himself are left alone.
- "should be able to see where and who player is when talking to him, like \"RW\" \"line 3\"". Under his name: position, line or pair, power play and penalty kill unit, or Injured / Scratched / Starter / Backup.
- "and should have more \"loud\" notifications, like if a player talks to me, if an injury happens, a blockbuster trade alert around the league, etc". `loud.ts`: one big card at a time. **[my call]** Loud: a career over; his own man out a week or more; a man at his door; a trade of a man rated 86 or more (goalie 90) between two others; another team's 90 out six weeks or more; his men's career marks; his playoff place. About one advance in two over a season. All / my team / off is a setting of the device.

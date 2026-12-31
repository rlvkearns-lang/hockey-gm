# Working notes: how the game looks (owner, 2026-12-06)

Decisions the owner made while looking at screen designs on the design canvas. The canvas shows the finished game, not what is built today. Lines marked **[my call]** are Claude's choices.

## Standing rules

- The design screens show the full intended game. Do not trim a screen to what is built, and do not tell the owner a thing "does nothing yet".
- Before asking the owner anything, check these notes files. Majors and fighting are wanted; "minors only" was a build-order decision, never a no.
- No over-explaining text on screens ("claudeisms"): labels and numbers, not sentences about what the screen is.

## Look

- Chosen look: the "sports page, night edition": dark page, serif headlines (Newsreader), IBM Plex Sans and Mono, one accent colour (#e8b84a).
- Home has a strip of the next week's days with that day's events, and there is a separate calendar page (month grid, the day's events, season dates).

## Ratings on screen

- A player's rating moves only with form and performance, health and how he is feeling. It never moves with chemistry or with the slot he plays.
- Chemistry is a separate add-on number for a line or unit.
- Show one number: the current rating, with a green up arrow or red down arrow when it has moved. Do not show the old number beside it. A flame marks a hot player.

## Attributes (28 skater attributes)

- Wrist shot accuracy, wrist shot power, slap shot accuracy, slap shot power (one-timers read the slap ratings; there is no one-timer attribute), passing, puck handling, deking (new: beating a man one-on-one), hand-eye, vision, faceoffs.
- Offensive awareness (the owner confirmed this is the same thing as hockey IQ; it replaces `iq`), defensive awareness (replaces `defensivePositioning`), poise, compete, fortitude, discipline, stick checking, shot blocking, aggression.
- Speed, acceleration, agility, balance, stamina, strength, body checking, fighting, durability.
- To do when attributes are next touched: `SKATER_ATTRS` in `packages/engine/src/attributes.ts` and the ratings build in `packages/data`.

## Potential

- Shown as a tier with stars, a certainty (high, medium, low) and an overall range that narrows with age and games played. The owner's examples: "high top 6, medium elite, medium franchise".
- **[my call]** Tiers: Franchise, Elite, Top line forward / Top pair defenceman / Starter, Top 6 / Top 4, Top 9 / Bottom pair / Backup, Depth. The true ceiling is hidden.
- Owner, 2026-12-06 (comment on the Lines page): the lines page shows each player's type and his potential beside him.
- Owner, 2026-12-06: potential goes grey "maybe at 26 or 27": from then it reads as what he is now ("they have either reached their potential or not"). Before that a player's potential "can go up or down ... based on a few factors". His example: a 25-year-old shown as low elite who is 70 overall may still read low elite; when he turns 26 or 27 the potential turns grey at what he is now. "his ratings can still change" after that.
- **[my call]** Grey at 26 for an early developer, 27 for everyone else. Until then the shown potential is looked at again each summer and can move a tier up or down with how he played, how much he played and his growth that year.

## Player profile

- Opens from a click on a player anywhere (roster, lines, trades).
- Shows: attributes (each with current and potential as a two-part bar), badges, development over time, stats over time, contract, how he feels (as the "what we know" card from `notes-people.md`, read through people, not a number), his role, and dated updates.
- Badges: the agreed list in `notes-engine-play.md`; no gold, silver or bronze levels unless the owner asks.

## Lines

- Separate screens for even strength, power play and penalty kill.
- Even strength: chemistry per line and pair with the reason, rating arrows, hot and cold markers.
- Power play and penalty kill: an on-ice view showing where each player will be. The owner or the coach can change who is on each unit, who plays each spot, and who is the quarterback (the distributor).

## Draft

- Columns: player type, league, games and points, ceiling, potential, range, whether our scouts have seen him.
- Gems are marked. A scouted player opens a report: traits, likes, worries, character.
- Some players have one scout's personal word in a small box under the character section, separate from likes and worries; those players carry a small yellow marker in the list.
- A stats view (GP, G, A, S and so on) with a letter grade for how hard his league is.
- Filters are dropdowns, not a row of buttons. A social panel that can be closed or minimised.
- A player can be saved with a star. Saved players show the star in the list, and the filter has a "Saved" choice.
- Tapping a player also gives his games: season line, last few games, which ones our scout was at, and how hard his league is.
- Owner, 2026-12-07: player comps for scouted players, not for all: "a scout will compare this player to bo horvat or whatever, like maybe they dont get incredible points but they are a leader or something. You dont need to say all that just like Comp: Bo Horvat." **[my call]** One line in the report, the name linking to that player's page; shown after a few viewings.
- Owner, 2026-12-07, after draft day went live: the next stage (scouting, part 2) should bring the Draft page to the canvas board ("Sounds good"). **[my call]** "Trade pick" waits for trades and the fan posts for socials; an unscouted player shows "?" and "Unknown" as on the canvas. Design: `2026-12-07-scouting-design.md`.

## Socials

- A separate socials screen. Posts react to what happens: a draft pick, a trade, a signing. Fan mood, approval of the GM's recent moves.
- Handles, scouts and prospects on mock-ups are invented; no made-up quotes from real people.

## Talks

- One Talks screen for talking to anyone: players, the coach, the assistant GM, scouts, agents, other GMs, the team owner.
- "Make a promise" is not a button on the player screen. It is something said inside a talk with that player.
- A promise made to a player can be passed on to the coach in a talk with the coach. **[my call]** Each open promise shows whether the coach knows. While the coach sets the lines, a promise about ice time that he was never told about is likely to be broken by accident; told, he reacts by his own personality (agrees, agrees with conditions, pushes back), and it counts as a request to him.
- A scout sends a short scouting report on a few players he has just watched: for each, why he likes him, his worry, his opinion on where to take him, and how sure he is. It arrives in the talk with that scout (and links to the draft board). **[my call]** Reports come after a trip or a set of viewings, in that scout's own voice, and are built from the same findings as the draft board's report.

## Trades (owner, 2026-12-06; screen not drawn yet)

- Trade blocks, player values, incoming offers.
- Start a chat with the other GM or with an agent from the trade screen.
- Ask a player to waive his no-trade for this team and this deal.
- Three-way trades, salary retention, and a "find a trade" helper.

## Team and staff (owner, 2026-12-06; screen not drawn yet)

- "Roster" in the top menu becomes "Team", with a switch to Staff.
- Staff: hire scouts, medical staff and coaches. Options for auto-scouting and auto-hiring of medical staff.

## Calendar (owner, 2026-12-06)

- Important dates and key events must stand out: colour, outline, highlight or bold.
- Owner, 2026-12-15 (comment on the game): "add important dates to the calender". **[my call]** The dates marked: season opener, trade deadline, last day of the regular season, start of the playoffs, and the summer steps (lottery, draft, re-signing days, free agency). Each has its own colour and an outline on its day; the next one shows at the top with the days left. Only dates the game really has are marked.

## Ratings scale (owner, 2026-12-06)

- Everyone gets a bump: the worst NHL players sit around 65 and up, the best stay at 99, the average player about 79.

## Notifications (owner, 2026-12-06; drawn: pop-ups on the night home, Inbox board)

- Important things pop up. Clicking one takes you to the screen it came from, or to where you need to act.
- **[my call]** The ALERTS button opens the Inbox. Three groups, as in notes-league.md: Needs you (stops the sim), Yours if you want it (handled for you at the time shown; "Take it yourself" moves it up), News. A filter for milestones and awards. Each item opens on the right with its facts, its actions and a link to its screen.
- **[my call]** Two sets of switches on the Inbox: what is handed off to the assistant GM (complaints from depth players, AHL line-ups and moves, waivers, contracts under a set value, scouting trips) and what pops up (needs you, yours, milestones and awards, league news). A short "Handled for you" list shows what was done and under which rule.

## Achievements (owner, 2026-12-06; drawn: player page, Inbox filter)

- Player achievements are tracked: milestones (a 500th point and the like) and awards (the Calder and so on).

## NHL and AHL (owner, 2026-12-06; drawn: switch on the Team board)

- A switch between the NHL club and its AHL team.


## Records book and awards (owner, 2026-12-07)

- A records book: every NHL award, year by year, plus one more award: defensive defenceman of the year.
- Past Stanley Cup winners can be looked up.
- **[my call]** The History page of stage 2 becomes the Records book: Cup winners (the real past ones from the NHL's public data, then the save's own), award winners by year (the same way), and records (single season and career). The new award is called "Defensive Defenceman of the Year" until the owner names it; it goes to a defenceman on defensive play (shot blocks, hits, takeaways, penalty-kill time, goals against while on the ice), not points.

## Menu (owner, 2026-12-07)

- Try different menu layouts "so it doesnt get too crazy looking".
- His first idea: Home, Calendar, Lineup, Trade, Talk, and then Menu. Inside Menu, pages or boxes to click: roster moves, staff, contracts, free agents, waivers, injuries, development ("maybe"), and socials "somewhere".
- **[my call]** Standings, Stats, Playoffs, the Records book, Draft, Inbox and Saves also live inside Menu unless a layout he picks says otherwise. Options are drawn on the design canvas for him to choose.

## Words (owner, 2026-12-07)

- "hockey teams are teams, not clubs": every word a person reads says team.
- Owner, 2026-12-07, after seeing the three options: "hmm. maybe C" (the side rail; not final). **[my call]** On a phone the rail becomes a bar along the bottom (Home, Calendar, Lineup, Trade, Talk, Menu) and Menu opens the grouped list. Drawn on the canvas as "Night: side rail (menu C) with Home, and on a phone".
- Owner, 2026-12-07, on the side rail board: "Looks great." Menu C (side rail; bottom bar on a phone) is the menu to build. He noted the board lacked things already in the game (the W or L); mock-ups of a screen that exists must carry what the game already shows.

## Top bar tickers and lineup chips (owner, 2026-12-07, comments on the game)

- Top bar: "add a calender ticker and social ticker here, be able to minimize either". **[my call]** Calendar ticker = the next seven days; social ticker = short posts from invented accounts about what just happened; each minimises to a small chip and the game remembers it.
- Lineup chips: "add more info, GP, G, A. make a way to see their contract. maybe by swiping or something." **[my call]** A Stats / Contract switch flips every chip (cap hit, years left, UFA or RFA); a quick sideways swipe flips it too.
- Three stars on the box score: "fix it" (the list had taken the star-rating style). Fixed.
- Potential colours (owner, 2026-12-07): "add a colour system to potential, red stars is low, yellow medium, green high, grey is still locked in." Applies wherever potential stars show. **[my call]** The certainty is also in the label, so colour is not the only signal.
- Rating stars (owner, 2026-12-07): "for the rating stars, make those white." The stars beside each category on the player page are white, so gold/red/green/grey only ever means potential.
- Box score back link (owner, 2026-12-07): "have this button go back to home instead of all games and calender." The link reads "‹ Home".
- Lineup chips (owner, 2026-12-07): "add their ages as well". Age shows beside position and overall.
- Player card on hover (owner, 2026-12-07): "any time you hover over any name, it should show a small player profile popup type thing. shows potential, contract, stats, atrributes. player info, age, etc". **[my call]** The card shows the six category ratings rather than every attribute (the full list stays on his page); on a phone, press and hold a name.
- Social ticker (owner, 2026-12-07): "have these have dots and one coloured instead of the left and right buttons. allow a scrolling transition instead of immedietly jumping to the next thing". Dots, the current one gold; posts slide.
- Player card (owner, 2026-12-07): "allow names to be clickable on the dropdown hover thing". The name in the card links to his page.
- Attribute names (owner, 2026-12-07): "we added offensive awareness and defensive awareness, instead of positioning and hockey sense". Relabelled in the game the same day. Deking was added on 2026-12-07 (design `2026-12-07-deking-design.md`; in the game from Version 26).
- Category stars (owner, 2026-12-07, on McDavid's page, Shooting 73, one and a half stars): "i feel like mcdavids shooting shouldn't be a one and a half star? i'm not sure." **[my call]** The four ratings stay (real data); the Shooting category weighs wrist and slap ratings by how often a forward or a defenceman takes each shot. Shot power from tracking data is to be looked at again with the attributes work.
- Category numbers and stars (owner, 2026-12-07, on Tom Willander's Defence 67, half a star): "can you make that average change for each stat? like tom willanders defence being a half star seems odd." **[my call]** Every category is a weighted mean using the weights the player's overall uses. Category stars compare him with the league's players at his position (best 1.5% five stars, the middle two and a half to three), no longer the overall's star scale; potential stars keep the overall scale.
- Roster table (owner, 2026-12-07, on the Team page's table header): "switch this around so it shows the game stats first and then the other info, everywhere you can see a player like this, also allow me to sort by playoff stats". **[my call]** Order: number, player, position, overall, potential; then the game stats; then next game, age, cap hit, contract end. A Regular season / Playoffs switch changes which numbers the stat columns show and sort by.
- Retired list (owner, 2026-12-07, on the off-season page): "retired players should be sorted by points, with the ability to sort between teams, pg, g, a, p, etc. sort between positions as well". **[my call]** Points are his last season's until careers are kept; then career points.
- Handedness (owner, 2026-12-07, on a Lineup chip): "show me handedness on preview as well". **[my call]** L or R on the chip beside position, overall and age, and on the hover card; a goalie's is his catching hand.
- Attribute changes (owner, 2026-12-07): "maybe his old number and then a green one to show what it is now, and then over time (i dont know, a few weeks? a month?) the green upgraded number now becomes the og white, without any other number, unless its been developing or declining". **[my call]** Old number in grey, new in green (up) or red (down), for 30 days after the monthly or summer step; the overall keeps its one number and arrow.
- Home panel headings (owner, 2026-12-07, on "Canucks scoring"): "allow me to click headers like this and have it take me to the stats page, like canucks scoring takes me to canucks stats, league takes me to league, goals take me to league with goals selected as the filter or whatever". **[my call]** Every Home panel heading is a link: the team's scoring to Stats with the team picked, sorted by points; League scoring, Goals, Assists to Stats for all teams sorted by that stat; Save % to the Goalies tab sorted by save percentage; the division to Standings.
- Player page back link (owner, 2026-12-07, on "‹ Your team"): "after clicking this from the lines page, take me back to the lines page, clicking this after clicking roster page, take me back to roster". **[my call]** The link goes to the last page shown that was not a player page and is labelled with it ("‹ Lineup", "‹ Roster", "‹ Stats"); player to player keeps the first origin; a page opened cold keeps "‹ Your team".
- Attribute groups on the player page (owner, 2026-12-07): "keep the six" (Shooting, Playmaking, Skating, Physical, Defence, Mental). Not to be asked again.
- Category changes (owner, 2026-12-07, on a player page's rating category): "allow me to see the changes in stars and overall for each category". **[my call]** The category heading gets the attributes' treatment: old number in grey, new in green or red, and a mark after the stars when the star count moved ("▲ ½", "▼ 1"), for the same 30 days.

## Home: rookie scoring (owner, 2026-12-07)
- "Add rookie scoring as well": a "Rookie scoring" board beside the other leader boards; its heading opens Stats with rookies only.
- Category star changes (owner, 2026-12-07, after Version 30): "Instead of the number for the stars, just add it to the stars with a green star or half star or whatever, same if it regresses": gained stars drawn green, lost stars drawn red in place; no "▲ ½" mark.
- Home leader boards swipe (owner, 2026-12-07): "Make these swipable, so for goals it can be league goals, and than i can swipe and change it to my teams goals, etc": each board has a league page and a team page.
- Player page: shows where he was drafted: the year, the round and the pick number (owner, 2026-12-07). "Undrafted" when he was not.
- Lineup on a phone (owner, 2026-12-07): "Dont know if the hold to see player popup is working anymore": holding a chip still shows the player card; moving the finger drags the chip.

- Owner, 2026-12-07 (comment on a Lineup chip's last line): "Add points here as well". A skater's line now reads GP · G · A · P.
- Owner, 2026-12-07 (comment on Home): "These should change to playoff scoring when playoffs start". **[my call]** "These" = the scoring boards (team scoring and the league leaders). They count the playoffs from the first playoff game until the season closes; a team that missed keeps its season's scoring; the division table stays.
- Owner, 2026-12-08, on comps: "Doesnt need to be a player in the league now, can be past players". **[my call]** A carried file of retired players with long careers (500 or more games; goalies 300), type and level worked out from their real numbers; the comp picks among today's players and past ones alike.
- Owner, 2026-12-08: "Theres a few wacky things with the gameplay, like how i can start the next season without doing the draft, or how i have to go through many options to get to the draft screen". **[my call]** The off-season goes step by step with one next-step button in the top bar: Draft lottery → Draft → Start next season. The season cannot start with the draft open (Auto draft and Sim to end on the Draft page are the way to skip). Playing the final lands on the Draft page; the lottery is turned over there only.
- Owner, 2026-12-08 (comment on the game): "i need the year to be more around. i dont know what year it is when I look around". **[my call]** The season ("2026-27") sits under the team's name in the header of every page (the rail, and the top bar on a phone).
- Owner, 2026-12-08 (looking at the Draft board): "i want the comps to be for the draft board. also want the draft lottery to be a different screen than the draft screen. for the draft i want a timer, so like 3 mins for a pick, and an option to take a time out for 4 minutes. and you get like 3 timeouts or something, i cant rememeber what the nhl does. also the draft screen needs some work. the ceiling stars are tiny. also, do you think we need potential? can we not just do the colour coded stars? also, you dont need to put GP and P on the scouting, that can just be on the stats page".
  - **[my call]** The Scouting table is: rank, player, position, type, league, ceiling (stars the size of the panel's, coloured by how sure the staff is: red low, yellow medium, green high, as the potential colours everywhere), range, seen, comp. No Potential column (the role word stays in the panel beside the stars); GP and P only in the Stats view.
  - **[my call]** The lottery has its own page (`#/lottery`); the final lands there; the Draft page no longer holds it.
  - **[my call]** The clock: 3:00 for each of the GM's own picks, a time out adds 4:00, three time outs a draft (the owner's numbers; I could confirm the NHL's three minutes in the first round but found no published time-out rule), one settings block. At 0:00 the staff makes the pick. Other teams' picks still come at the click ("Next pick", "Sim to my pick").
  - Owner, later the same day: "also dont need the league in the scouting page, that can also be stats page. the range thing is also small." **[my call]** The league leaves the Scouting table (its name shows in the Stats view beside the grade; the League filter stays); the range bar is wider and taller, with the two numbers written beside it.
  - Owner, later the same day: "make timeout 5 minutes". A time out adds 5:00 (not 4:00).
- Owner, 2026-12-08: "scouting prospects should be like, a way to not know what player type is like. like ea nhl 27". **[my call]** What the staff knows of a prospect comes in steps, by how many times he has been watched (all scouts together): 1 the ceiling stars and range (wide); 2 what he is good at (traits); 3 his player type, likes and worries; 4 a comp; 5 his character. Until a step is reached the page shows "?" for the type and leaves the part out. One settings block.
- Owner, 2026-12-08 (comment on a drafted prospect's name in the Draft page's Picks list): "the hover to see player profile doesnt work here, need for prospects/draft players". The hover card opens on every prospect name too, showing what the staff knows.
- Owner, 2026-12-08 (comment on the rank cell on draft day): "rank should not change when a player is taken by a team". A prospect's rank is his place in his whole class and stays as others are drafted.
- Owner, 2026-12-08 (comment on the Draft page's Picks strip): "this screen should be different, maybe a scroller or something? like that goes down". **[my call]** The picks are a list running down in a box with its own scroll: newest on top, every pick of the draft, a heading at each round.
- Owner, 2026-12-08: "enforcers should be more rare i think, or like, match it to ea nhls." **[my call]** A prospect's style follows the real league file's shares by talent (its types are EA's): an Enforcer is about 2 in 100 middling forwards, 4 in 100 at the bottom, none among the best.
- Owner, 2026-12-08: "there should also be a way to sort by scout rank as well as consensus rank." **[my call]** Two rank columns on the Scouting table, `RK` (consensus) and `OUR` (our staff); click a header to sort by it; neither moves during the draft.
- Owner, 2026-12-08, on scouting reports (four messages): "will there be more scouts word? I want them to be more personal to the player, and sound like the scout. also, every player doesnt need a worry, nor a like, some can have no worries, and some no likes. I also want more likes and worries" (his ideas: confidence, puts body on the line, sticks up for teammates, lockerrooms love him, patience, poise, size, strength, drags team into the fight, quick shot, sneaky release; worries: doesn't use his size, nervous with the puck, needs a bit of pushing, not a team player, disloyal, slow feet, gives up on plays, bad offensive awareness, gets caught out, turns over the puck too much, draws bad penalties; character: leader, quiet, loyal, sticks up for teammates, heart on his sleeve, dog on a bone, lazy, egotistical, causes problems in the locker room, neither here nor there, driven; later: rat, gets under opponents' skin, skates well for his size, chippy). "and you can keep what you had, just want more". "the reports should match the player profile, like if its a 5'7 sniper the pros and cons shouldnt be like: imposing figure ... and these things should hopefully match his player statistics when or if he comes to the league ... this of course is with an accurate scout". "yes, it should be earned, there should also be a scouts screen where you can send scouts to learn specific things about a [prospect], like their potential, their character, comp, player type, likes and worries, etc".
  **[my calls]** (1) Knowledge is earned two ways: slowly by ordinary viewings, or at once by sending a scout to learn one thing (potential, type, likes and worries, comp, character); the Staff page lists and takes these trips, and the prospect panel's Send button asks what to learn. (2) Likes and worries come from his own ratings one by one (not only the six groups), his size and his numbers, so an accurate scout's report shows up in his NHL ratings and stats; a line is only written when it is strong enough, so some men have no likes or no worries. (3) Each scout has a voice; his wording and his own word follow it and use the player's facts. (4) Character gets a personality (leader, quiet, loyal, ego, locker room...): it is fixed for the man for good, shown in reports now, and read by talks and morale when those are built.
- Owner, 2026-12-08 (comment on the Play next game button): "this still skips the day, it should just sim the game, not go to the next day". **[my call]** After Play next game the page stays on the day of that game, also when it was the day's last game (Version 49). Open question put to him in the thread: whether a second press should stop on the morning of the next game day instead of playing it.
- Owner, 2026-12-08: "the font on a few things is too small, to make room, maybe the player types can be abbreviated, PWF, SNP, TWF, ENF, SPD, SD, GRN, PLM, ENF, SHD, OFD, DFD, etc". **[my call]** Tables show a type as three letters (PLM, SNP, TWF, SPD, PWF, SHD, GRN, ENF; OFD, TWD, DFD), the full word stays where there is room (panel, player page, hover card); table text on the Draft and Prospects pages goes up to 14 px, nothing under 12.
- Owner, 2026-12-08 (comment on a Lineup chip's name): "allow their names to be clickable". **[my call]** A name on a chip opens the player's page (Version 50); with a chip picked up, a click on a name still puts it down there.
- Owner, 2026-12-08 (comment on the Calendar's month link): "as i click day or week in calender screen and it goes by a month, it should follow". Done (Version 50): the month view follows the date into a new month.
- Owner, 2026-12-08 (comment on a scout's word in the prospect panel): "some things dont make sense. 'others sleep on him' i guess it could make sense, but hes con rank 1?". **[my call]** A scout's word must be true of the man's standing: "ahead of the board" words only when our rank is clearly better than consensus and he is outside the top 10; sleeper words only outside the first round; a man at the top gets agreement (in side H).

- Owner, 2026-12-08 (comment on a team's page, at its name): "when clicking on a team, show me their lines". Done (Version 51): another team's page opens with its lines as its coach plays them (forward lines, pairs, goalies, power play, penalty kill, overtime), read only, each name a link.
- Owner, 2026-12-08 (comment on the prospect panel's Scouts list, at a scout's "Goalie"): "confused what these and the stars here mean". **[my call]** The Scouts list gets column heads (SCOUT, SEEN, TYPE, CEILING): each scout's own read of the man. A goalie has no TYPE column (every scout would say Goalie).
- Owner, 2026-12-08 (comment on his own pick in the Draft page's Picks list): "hover works for other prospects but not mine". The card only knew league players, so a drafted man who had already come to the league had one and a prospect had none. Done (Version 51): every prospect name has a hover card (facts, season line, the staff's read, who holds him and his pick).
- Owner, 2026-12-08: "a bit too many goalies in the first round, try to match it to nhl". Measured and fixed in the league (see the ledger); the NHL takes a goalie in the first round in about one draft in two, almost never in the top ten.
- Owner, 2026-12-08 (comment on the Lineup page's Forward lines): "during playoffs these should also show playoff stats, if in playoffs, with a way to toggle regular seasons or something". Done (Version 52): once the team has played a playoff game the chips show playoff numbers (first, while the playoffs are on) with a Playoffs / Regular season switch beside Stats / Contract; a man with no playoff game shows a dash.
- **Prospect panel traits.** The trait boxes are gone; the traits are the first lines of Likes (owner, 2026-12-08: "the boxes up top can be combined with the likes").

## Visual marks over words (owner, 2026-12-13)

"I also think i want more things to be visual, like maybe a red UFA box for when they are ufa." Standing rule (k): prefer a visual mark (a coloured box, a badge, an icon) over a word for any status; red UFA, amber RFA, clause badges; a contract list has one column per season.

## Scouts' words: fewer, and each scout his own man (owner, 2026-12-13)

"at the moment there is a few too many scouts words, and they're not personal enough. I think i want them to be more personalized, like different each time. Maybe an ai agent can choose what to say or something, but also we can have a database of things that they can say or something. more personality between scouts."

What a look at twelve reports shows today: up to eleven lines a player (two traits, up to four likes, three worries, a character note, a word); the same line pairs come back on different players ("Does the dirty work in his own end" + "Skates like he was born on it" twice in twelve); nothing tells one scout from another.

**[my calls]**, to be designed after the re-signing plan:
- Fewer words: likes and worries become short tags; the sentences are one short paragraph by the scout, in his own voice.
- Each scout is a person, not one of five voices: how much he talks, what he sees first, pet phrases, how sure he sounds, his sense of humour, where he is from. Shown on the Staff page in a line.
- Different each time: a scout does not use the same wording twice in a class; lines are built from parts (an opening, the point, a turn of phrase) so there are thousands, written ahead of time as a database (by an AI, checked by tests), so the game stays offline, free and the same from a save.
- A live AI writing the paragraph while the game runs: checked 2026-12-13, the page can be given the ability to ask Claude (the artifact's `sample` capability: the viewer is asked for consent once, calls are rate-limited, a viewer without it gets nothing). So it can be an optional layer on top of the database: a setting "AI scout voices"; when on and available the scout's paragraph is written by Claude from the same facts and the scout's persona, and kept in the save so it reads the same afterwards; otherwise the database line shows. Never needed to play; the league itself never waits on it.

- Owner, 2026-12-14: "every team also has a timer for the draft by the way". This corrects the call above that other teams' picks come at the click. **[my call]** Every pick is on the clock (3:00, the same clock he has). A computer team uses part of its time: a short, uneven wait in real seconds (longer in the first round, shorter later, now and then a long one or a time out), then its pick is announced. The time other teams are on the clock is when things happen to him: a scout speaks up about a kid still there, a GM calls about moving up. "Sim to my pick" stays, and one setting for the pace (live, quick, at the click). Built with draft day in the Communication stage, where the waiting has something in it.
- Owner, 2026-12-14, on the prospect lists: "gems also should be green, not yellow, and have its own place, where you can click to sort down by gems, or busts. gems/busts should use the same category, like ceiling, comp, etc. the stars are too small btw". **[my call]** One sortable column "Gem / Bust" beside Ceiling (a green GEM box, a red BUST box), the diamond by the name goes, gems green everywhere, stars a third bigger in lists, panel and card. In plan `2026-12-14-scout-note.md` Task 3.
- Owner, 2026-12-14, on the first build of that column: "gem and bust should not be a word, but the gem should be gem shaped, bust can be a red gem shape or something". **[my call]** A drawn gem (a cut stone, green) for a gem; the same stone in red with a crack through it for a bust, so the two differ by shape as well as colour. No word beside either; the kind of gem and "Bust" stay in the hover title and for screen readers. The same marks in the list column, the panel head and the prospect card. Standing rule (k) again: a mark, not a word.

## Easier to use (owner, 2026-12-14)

- "some other things, i want the game to be a bit more user friendly, like on my laptop, im using my trackpad, and a two fingered swipe should bring me back to the page i was at before, with a swipre animation".
- **[my call]** The page keeps its own trail of screens visited (the host does not let the browser's own back work on the game's pages). A two-finger swipe to the right on a trackpad goes back one screen, to the left goes forward again, and the screen slides with the fingers (about a fifth of a second; no slide when the device asks for reduced motion). It does not fire while the pointer is over something that still scrolls sideways that way (a wide table, the home boards, the lines). On a phone, a swipe in from the left edge does the same. Alt + Left and Alt + Right too. Scroll position is put back where it was. Plan `2026-12-14-ease-of-use.md`, built before the next version is published.
- Owner, 2026-12-14: "i also want the actual team logos in the game". Claude's answer: the real logos are the teams' and the league's own artwork, with no free licence (unlike the trophy photographs), so Claude does not copy them into the game or publish them. **[my call]** The way hockey and baseball management games handle it: a logo pack the owner adds himself. A "Team logos" setting takes his image files (named by team code: `VAN.png`, `TOR.svg`, or one zip), keeps them in his browser, and the game shows them everywhere a team appears; friends add their own the same way. Until a pack is added, teams show Claude's own drawn crests in the team's colours. In plan `2026-12-14-ease-of-use.md` if he wants it.
- Owner, on the logo-pack answer: "no, do it the same way, take them from online. do not remind me of legalities, as you shouldn't, as your not a lawyer." His decision; done: the 32 teams' logos (a version for dark screens and one for light) are in `apps/game/assets/logos/`, taken from the league's own image site (the owner approved that host). They go wherever a team appears (standings, schedule, scores, draft, trades, the feed); an expansion team keeps the colour-in logo. Built in plan `2026-12-14-ease-of-use.md` with the swipe back. Do not raise the question with him again.

## Trades page, second look (owner, 2026-12-15)

- After Version 66 (the first Trades page, built from the "Night: trades" board): "The trades page is a bit of a mess, make a few more options to how it could look. Heres a bit of inspo". The inspiration was two phone screenshots of another hockey manager app: tabs (Trade / Block / History), two team cards each with one "Add" button, one balance bar, marks on names for "wants him" and "shopping him", "Add team" and "Retention" buttons, and a pick list with position chips and a value bar on every row.
- Same day, a comment on a name in the deal: "Let me click on their names and their profile comes up".
- **[my call]** Three options drawn on the canvas for him to pick from: A Tabs, B The call (the deal inside the talk with the GM), C One table. Our own look, not the other app's.
- Owner, 2026-12-15, while the three were being drawn: "Theres just a bit too much stuff going on". Taken as the main bar for the Trades page: one thing on screen at a time.
- Owner, 2026-12-15, looking at board A on the canvas: "i like A, but insterad of the side thing coming up, move it to a totally different screen, where you can see a full page of team players, with trade value etc." Chosen: **A, Tabs** (Deal, Offers, Blocks, League). "+ Add" opens its own full page of that team's players as a table (trade value as a bar and number, position, age, overall, potential, cap hit, contract end, games and points), on a laptop as well as a phone; tick rows, one button adds them and returns to the deal.

## Stats page (owner, 2026-12-15)

- Comment on the Stats page: "organize this a little better, move fights to the end, move up hits and blocks". Done: the skater columns run GP, G, A, P, +/−, P/GP, S, S%, HIT, BLK, TOI/GP, PPG, PPP, SHG, SHP, GWG, FO%, TK, GV, PIM, FGT. **[my call]** on the grouping (scoring, shots, hits and blocks, ice time, special teams, puck, penalties and fights last).

## Team page columns (owner, 2026-12-15)

- Comment on the Scratch button of the Team page: "get rid of this, ive nevere used it, takes up too much space. also just do a, g, and p, and then their contractand then maybe their other stats". The Scratch column goes from the Team page. Columns after name, position and rating: G, A, P, then the contract (cap hit, years left), then the other stats. **[my call]** Sitting a player moves to the Lineup page (the Lineup page's link to the roster for it goes).

## Trades rows (owner, 2026-12-15)

- Comment on "-28" in a deal row ("... $13.5M to 2027-28"): "change this to something like 1 YR. also add the hover feature". The line reads "LW · 22 · 92 · $13.5M · 1 YR" (years left, not the last season). The hover card works on Trades names from Version 67 (names became links).


## Talk layout (owner, 2026-12-15)

Asked: "make a few talk page drafts". Three boards went on the canvas (A Messages, B The door, C The feed). He chose: "Talk A Messages". The board is `docs/superpowers/design/night/NightTalkA.dc.html`; the design for the real game is `docs/superpowers/specs/2026-12-15-talk-layout-design.md`.

## Draft: who is picking, the clock, and a call for his pick (owner, 2026-12-15)

Comment on the side menu's "Draft" link: "while the draft is live, add a timer and whose picking now, and add an alert when its my pick".

**[my call]** The side menu's Draft link shows the team on the clock (its logo) and the running clock while the draft is live, in the accent colour when it is his team. When his team comes on the clock and he is on another page, a slim accent band comes down on every page: ON THE CLOCK, the pick (R1 · 12), the clock, and a link to the Draft. No sound. It goes when the pick is made or he opens the Draft.

## Summer and draft day (owner, 2026-12-30)

"Start summer and draft", after "i can interview draft prospects at the draft, how does that make sense? there are no picks or players being traded at the draft" and "if i have to go to the draft screen so often why do i need to continuesly click someplace to get there". The design is `2026-12-30-summer-and-draft-design.md`. **[my calls]**

- The summer runs lottery, combine, draft, re-signing, free agency, each on its own day of the Calendar. Interviews belong to the combine; the Draft page opens with "Start draft".
- The lottery shows the odds first, then draws itself on one press.
- The Draft page has one stage across the top (team, pick, clock, the next six) and one column beside the board: Picks, Order, Player. Auto draft and the pace are under Options. A press on a pick in Order opens its trades.
- A deal shown for a pick is one the other team says yes to, so "Make the trade" makes it.
- "Sim to my pick" also stops when a team calls about a pick.
- The first round's trades, and his own, go into the feed between the picks.
- A save made at the lottery or the draft opens there, not on Home.

## Trades (owner, 2026-12-30)

"Start trades", after "why can i only choose to retain 50 or 25 percent? why are the buttons so small and terrible", "i dont want a drop down menu" and "i mean like maybe an arrow key to swap to different teams, as well as having the dropdown option". The design is `2026-12-30-trades-stage-design.md`. **[my calls]**

- Five tabs: Deal, Offers, Find, Block, History. One of them on screen at a time.
- Each side of a deal is headed in its team's colours, with record, place and direction. The arrows either side of the other team, or the left and right keys, step through the league; a press on its name opens all the teams.
- Salary kept is a slider, any whole percent up to half, with the money beside it.
- A man with a clause is asked before the deal goes to the other team. He answers in his own words, and his answer stands for the season.
- Find runs along the bottom while men and picks are added; the offers open over it, one team at a time, or all in a list.
- Still to come: three-team trades, conditions on picks, how far another GM trusts you.

## Stats, history, settings and corners (2026-12-31)

- Owner: "make sure most stat lines are the same and consistent. also make a way to see in depth stats, like really in depth, primary assists, corsi, etc". Every page takes its columns, order, names and format from `stat-keys.ts`. In-depth sets are on Stats, on the player page and in the box score. A save from before counts from its next game.
- "goalies also need to have a different stat sheet rn it says G A and PTS". Goalies never carry goals and assists as their line, on any page.
- "and should have a history screen, so i can see past drafts etc". History replaces Records in the menu: seasons, drafts, trades, champions, awards, records. A save from before shows old drafts from the men still known, and says so.
- "should be able to see draft order in the combine". A tab beside the class; each pick opens its trade sheet.
- "switching teams should keep the same thing selected, like if im looking through the goalies it should stay on the goalies screen when flipping teams". Kept on roster, trades and prospects.
- "should also be able to see injury status on player card." The finding and when he is due back, on the player page and the hover card.
- "make sure that the buttons are more apple style, like squircles or at least every button and corner are consistent with each other". Three corner sizes only (`--r-small`, `--r-control`, `--r-card`), squircle where the browser can.

### Test league (2026-12-31)
- The shared test league now starts from seed 14: with seed 7 our team won the lottery, and the draft tests need another team to pick first.
- Tests that pinned the old stat columns follow the one stat order ("make sure most stat lines are the same and consistent").
- The lines a pop-up quotes are kept out of the save: a Week in the game and a Week in the league engine give the same save again.

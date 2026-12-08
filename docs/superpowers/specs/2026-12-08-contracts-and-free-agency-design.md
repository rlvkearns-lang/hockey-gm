# The GM job, part 1: contracts, re-signing, free agency and the cap (design)

Written 2026-12-08 from the owner's notes (`notes-gm-job.md`, `notes-people.md`, `notes-league.md`, `notes-screens.md`) under the working agreement: building starts without waiting; every choice marked **[my call]** is Claude's and can be reworked.

## What this stage is

Today every player whose contract ends is re-signed by his own team automatically, on a pay scale that reads only his overall and does not rise with the cap. Nobody ever changes teams except by the draft. The cap is shown and never checked.

After this stage:

- A contract that ends is a decision. The GM re-signs the player, or lets him go to the market. Computer teams decide the same way.
- Unsigned players form a free-agent pool. Free agency opens after the draft and runs for ten days; teams bid, players choose, and the GM is told why he lost a man.
- Pay follows a value model fitted to the real contracts in the league file, as a share of the cap, so pay rises as the cap rises.
- The cap is a rule: no signing may put a team over it, and no team starts a season over the upper limit.
- The GM can buy a contract out. The staff can run all of it for him (a switch, like Auto draft).

- **Not built here (later parts of the GM job):** trades, the trade block, shopping a player, rival GM personalities; offer sheets and arbitration; signing and performance bonuses; clauses on new deals (they only matter once there are trades); retained salary; waivers and the farm team (a later stage: there is no 23-man limit until then); agents as people, promises, the five feelings and negotiations as talks (the people stage: here an offer is numbers and the answer is at once); in-season extensions; a cap that counts by the day (a cap hit counts whole).

## The owner's words this follows

- "Keep as close to NHL realism as possible: a salary cap that rises over time, a cap floor, and the real roster and contract rules." Bonuses are "not a focus for now".
- Free agency (agreed 2026-11-23): a free agent weighs the whole picture, not just the highest offer; opening day is a rush; his agent says roughly where the GM stands; the GM can lose a player despite the best offer, and is told why.
- The AI (accepted as the starting point): one value model under everything; each team has a direction (contending, on the bubble, retooling, rebuilding); build order "the value model, then team direction, then each kind of decision, starting with re-signing and free agency, then the draft, then trades". Rival GMs are competent but human.
- "Some things should be passed to assistant GMs." Wanted from the real rules: offer sheets, arbitration, buyouts (buyouts are here; the other two are later).
- "Whatever is closer to nhl numbers" decides conflicts. Screens: labels and numbers, no explaining sentences; "team", never "club".

## 1. What a player is worth

One function prices any player for a given season: `marketShare(player, state)`, his fair yearly cap hit as a share of the upper limit. It is fitted to the 804 real contracts in `packages/data/league.json` (a builder's script; the fitted table is stored in tuning, the script is kept for refitting).

Inputs **[my call]**: overall (the main driver), position group (F, D, G), age, and for a man not yet locked his shown potential (a young man is paid partly for what he may become). Real anchors from the file, ages 25 to 31, as a share of the cap: overall 72–76: 1.2%; 76–79: 2.6%; 79–82: 3.8%; 82–85: 5.5%; 85–88: 7.0%; 88–91: 8.0%; 91–94: 8.7%; 94 and up: 12%. The league minimum is 0.85% of the cap, rounded to $25,000 (29% of real contracts sit at or near the minimum). The highest real cap hit is 17.3% of the cap; a new deal may not exceed 20% (the real rule).

- `marketHit` = `marketShare` × the upper limit of the season the deal starts in, rounded to $25,000.
- A restricted free agent (his contract ends "RFA") is paid less: the fit has a separate curve for the real RFA-expiry deals of men 24 and younger.
- **A switch in the state, `market`** **[my call]**: a league made with it on plays by this design; a league without it keeps today's automatic re-signing on the old pay scale `resignHit(overall)`, untouched. Every new game on the page has it on, and the page turns it on for an older save at the next point outside a summer. This keeps every existing test and pinned hash as it is (they make leagues without the switch) while the scorecard, the page and the new tests run with it on.

**What he asks** (`ask`): years and a cap hit.

- Years he prefers **[my call]**: from his age and quality. 35 or older: 1. 32 to 34: 1 or 2. A top man (market share 6% or more) aged 24 to 30: 6 or 7. Otherwise 2 to 4, longer for better and younger. A seeded draw per player and summer picks inside the range.
- Most years allowed: 7 with his own team, 6 with another (the 2026 agreement). At least 1.
- His cap hit ask = `marketHit` × a personal factor (seeded per player and summer, 0.94 to 1.10, centred 1.0).
- What an offer is worth to him: its cap hit, less 4% for each year it is away from the years he prefers.

**Team direction** (`directionOf(team, state)`): contending, bubble, retooling, rebuilding **[my call]**: from last season's points rank, the roster's mean age weighted by overall, and the prospect pool's strength. Reviewed once a summer, when the summer opens. It changes what a computer team will pay: a contender pays up to 8% over market for a man 28 or older and nothing over for a man under 24; a rebuilder the reverse; the other two pay market.

## 2. The summer, in order

Today: season ends → awards, growth, retirements, contracts roll → lottery → draft → rookies and arrivals → ready. New, with the added steps in bold:

1. The summer opens as today (awards, growth, retirements). Contracts roll a year. **A man with no year left is not re-signed: he is marked expiring, still on his team.** Team directions are set.
2. Lottery and draft, as today.
3. **Re-signing window.** Each team decides on its expiring men (section 3). A man not re-signed, and any man bought out (section 6), goes to the pool.
4. **Free agency**, ten days (section 4).
5. Rookies and arrivals fill what holes remain, as today (prospects first, then generated men), and the surplus is released as today.
6. Caps are settled (section 5). The summer is ready when every team is legal.

`closeSeason` still runs the whole summer with no human, and stays deterministic: the staff decide for the user's team by the computer teams' rules. Every draw uses a seeded stream of its own with a new label.

## 3. Re-signing

For the GM, a **Contracts** page lists his expiring men: name, age, position, overall, last cap hit, status (UFA or RFA), and what the man asks (years, cap hit).

- **Offer**: years (1 to 7) and a cap hit. The answer is at once **[my call: talks with agents come with the people stage]**:
  - **Signs** when the offer's worth to him is at least his reservation: 97% of his ask's worth for a UFA, 92% for an RFA (he has nowhere else to go).
  - Otherwise he **counters** with his ask (moved to the offered years when he will accept that length), and says in three words or fewer what is short: "More money", "Longer term", "Shorter term".
  - After three refused offers in one summer he **will not talk** until free agency, where the GM may bid like anyone else.
- **Let go**: he goes to the pool when the window closes. The GM can also do nothing: the same.
- **An RFA** the team wants to keep cannot leave: the team qualifies him (free; on by default) and he stays the team's. If he is not signed by the end of free agency he signs for one year at his market cap hit, the stand-in for arbitration, so waiting never makes him cheaper **[my call: no hold-outs, no offer sheets, no arbitration hearing in this part]**. The GM may decline to qualify: then he is a UFA in the pool. Whether a new deal ends RFA or UFA is set when it is signed: RFA when he will be under 27 when it ends.
- **Auto**: a switch "Auto contracts" (like Auto draft). On: the staff re-sign and bid for the user's team by the computer rules.

**Computer teams** re-sign a man when all three hold: his ask is no more than what the team would pay (market, bent by direction, section 1); the team keeps room under the cap for a legal roster (each open roster spot counted at the minimum); and he is among the men the team needs at his position (a team keeps its best 13 F, 7 D, 2 G by its own valuing, and its RFAs with shown potential above their overall). They sign him at his ask. Otherwise he goes to the pool. Computer teams are "competent but human": each team's valuing of a man carries a seeded error of up to ±6% (its own scouting of pro players), so teams disagree.

## 4. Free agency

**The pool** (`state.freeAgents`): full player records with no team, each with his ask and the day he entered. A man in the pool ages with the league and his ratings stand still while he is unsigned; everything the league keeps about him (career, potential, growth) is kept, so he carries on from the day he signs.

**Ten days.** Day 1 is the rush. Each day:

1. Each computer team with a need and cap room makes at most two new offers: to the free agents it values most above their ask at the positions where it is short or can improve its top 12 F / 6 D / 2 G. An offer is the man's ask in years and cap hit, bent by direction, never over what the team would pay.
2. The GM may make, change or withdraw offers (a Free agents page). An offer stands until answered or withdrawn. Standing offers count against the GM's cap room.
3. Each free agent with offers decides, best men first (so a signing uses cap room before lesser men choose):
   - Each offer has a worth: its cap hit with the years rule of section 1, times a fit factor. Fit **[my call, the notes' "whole picture" without the people layer]**: role (would he be in the top 6 F / top 4 D / the starter there: up to +6%), winning (the team's direction: contending +4%, rebuilding −4%, reversed for a man under 24), and his old team (+3%). A seeded personal draw per man and team (±5%) stands in for place and people.
   - On day 1 a man signs the best offer if it is at least 97% of his ask's worth. Each later day his bar drops by 3% (to 70% by day 10), and from day 4 his cap ask drops 3% a day toward market × 0.85, never under the minimum.
   - A man with offers who does not sign yet tells each bidder where it stands: "Leading", "In the mix", "Leaning elsewhere".
4. When he signs elsewhere, the GM's offer gets one reason, the largest gap between the two offers: "More money", "Longer term", "Bigger role", "A contender", "Stayed home", or "Close call" when no part explains it.

**After day 10**: computer teams short of a legal roster sign the best men left at the minimum for one year. Men still unsigned stay in the pool through the season; anyone can sign one on any day of the season for one year at his ask (a signing needs cap room and a roster spot). A man still unsigned when the next summer opens leaves the league (to `alumni`, "unsigned"). A man the summer's arrivals push off a roster goes to the pool instead of leaving the league.

**The rush in numbers** (bars in section 8): most of the best free agents sign on day 1 or 2; depth men sign later and cheaper.

## 5. The cap as a rule

- **Upper limit**: a signing (re-sign, free agent) is refused when the team's cap hits plus dead money plus its standing offers would pass the upper limit of the season the deal starts in. Computer teams never do it.
- **Start of season**: the GM cannot start the next season over the upper limit, or with fewer than 12 F, 6 D, 2 G signed. The Contracts page says what is wrong in a line of labels ("Over the cap by $1.2M"). The way out: buy-outs, or not re-signing.
- **Lower limit**: a computer team under the floor after day 10 overpays free agents (up to 15% over ask, one-year deals) until it is over it or the pool has nobody useful. The GM under the floor is told and not blocked **[my call: the real league fines; with no owner or money yet there is nothing to take]**.
- **Limits rise** as today (5% a year, lower 74% of upper). Because pay is a share of the cap, payrolls keep pace.
- **Dead money** (`team.deadMoney`: who, how much, through which season) is added to the team's cap. Today's `dead` from the real file is dropped after the first summer, as now.
- **Roster size**: unchanged for now (at least 14 F, 8 D, 3 G after the summer; at most two forwards and one defenceman over that): the 23-man limit comes with waivers and the farm team.

## 6. Buy-outs

In the summer, from the day the re-signing window opens until the next season starts, the GM may buy out any contract: the man goes to the pool; the team carries dead money for twice the remaining years, each year one third of the remaining cap hit (a man under 26: one sixth) **[my call: the real rule's shape, on cap hit instead of salary because bonuses are not built]**. Computer teams buy out a man only to get under the upper limit, choosing the worst value for money. A bought-out man cannot re-sign with that team for a year.

## 7. Screens

The real game shows only what is built; the design canvas gets boards for the finished look (a later task: "Night: contracts", "Night: free agents").

- **Contracts** (`#/contracts`, in TEAM after Roster). Top band: cap hit, dead money, space, upper limit, and the count of signed F / D / G. Table of the team's contracts: player, age, position, overall, then a column a season for the next five seasons with the cap hit in the seasons the deal covers, then status at the end (UFA, RFA). A foot row sums each season. In the summer, above it: **Expiring** (the list of section 3 with Offer and Let go on each row, the man's ask, his last answer) and **Dead money** when there is any. A "Buy out" action sits in a row's menu, summer only, with the cost shown before it is confirmed. Switch: Auto contracts.
- **Free agents** (`#/free-agents`, in LEAGUE). The pool as a table: player (hover card and link as everywhere), age, position, type, overall, potential stars, last team, asks (years, cap hit), offers (how many teams), and the GM's own offer with where it stands. Filters: position, "Fits my cap". A row opens the offer form (years, cap hit; what it does to his cap space). During free agency a band shows the day ("Day 3 of 10") with "Next day" and "Sim to the end". In the season the page stays, with "Sign" on a row.
- **Off-season page**: the steps of the summer as a short row of labels with the current one lit (Lottery · Draft · Re-signing · Free agency · Ready), and new lists: Signed (who joined the team, years, cap hit), Left (who went, to which team, years, cap hit). "Start next season" as today, greyed with the reason label when the team is not legal.
- **News and the ticker**: a line for a signing of note (top 30 of the pool by market value, and every signing by the GM's team): "Signs with VAN · 4 years · $6.5M".
- **Player page**: a free agent's page says "Free agent" where the team is, and his ask.
- Hover cards, roster and line-up chips keep working for men in the pool (a link to a free agent must never show a raw id).

## 8. NHL numbers to hold (the scorecard, ten seasons, every seed)

New rows **[bars are my call, from the real file where it has the number]**:

- Every team, every season start: cap hit plus dead money at or under the upper limit; at least 12 F, 6 D, 2 G signed. No exceptions.
- Teams under the lower limit at a season start: at most 2 a season.
- Mean payroll as a share of the upper limit: 88% to 98% (real file: 93.9%). The lowest team no lower than 74%.
- The highest cap hit in the league: 13% to 20% of the cap (real: 17.3%).
- Share of contracts at or within 20% of the minimum: 22% to 38% (real: 29%).
- Median cap share of men rated 82 to 85, ages 25 to 31: 4.5% to 6.5% (real: 5.5%).
- Players who change teams through free agency a summer: 40 to 130 **[my call; to be checked against the real acquisitions data if the snapshot has it]**.
- Of the 20 best free agents by market value each summer, at least 14 sign on day 1 or 2.
- New deals: mean length 2.0 to 3.4 years; no deal over 7 years; at most 6 years with a new team.
- Men who leave the league unsigned a year, rated 80 or better and aged 32 or younger: at most 3.

Rows that already exist must stay IN (goals a game, the scoring leader, the talent rows, retirements, parity, roster size at most 28, the save under 6 MB).

## 9. Save and old saves

- New state, all optional: `market` (the switch, with the summer's step, the free-agency day, the GM's standing offers and their answers, the Auto contracts setting, team directions), `freeAgents`, `deadMoney` on a team, an `expiring` mark on a player. A save without `market` loads and plays the old way until the page turns the switch on (outside a summer); a save made in the middle of an old-style summer finishes that summer the old way.
- Save version stays 3. The pool is about 100 men at about 1.5 KB each.
- The first summer of a new game uses the real contracts: about 315 real deals end after 2026-27, so the first free agency is the real 2027 class.

## 10. Order of building **[my call]**

1. The value model and the fit script; ask; direction. No behaviour change yet.
2. The summer's new steps for computer teams and the staff (expiring, re-signing, pool, ten days, leftovers, cap rule, floor), `closeSeason` still automatic; the scorecard rows; tuning to the bars.
3. The GM's commands in the league package: offer, let go, qualify, buy out, bid, withdraw, next day, auto; the start-of-season gate.
4. The page: Contracts, Free agents, the off-season steps, news lines, free-agent player pages; the play test.
5. In-season signing from the pool.
6. Canvas boards for the two new screens.

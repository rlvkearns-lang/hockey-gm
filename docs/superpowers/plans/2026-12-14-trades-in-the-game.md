# Trades in the game Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The GM can trade in the game: a Trades page to build deals, and the other 31 GMs as people who call with offers and answer in their own words in Talk.

**Architecture:** The trade engine (`packages/league/src/trade*.ts`) is built and stays as it is. A new league file `trade-talk.ts` makes each other team's GM a person worked out from the seed and writes every offer, proposal, question and answer into his Talk thread as a message with a trade card; `gm-bits.ts` holds his built-in lines. The page's worker calls those functions, new views feed a Trades screen and trade cards in Talk, and the existing AI voice writes a GM's line over the built-in one.

**Tech Stack:** TypeScript strict, ESM, vitest; `packages/league` (engine), `apps/game` (worker, views, DOM screens, Playwright with the pre-installed Chromium for looks).

**Spec:** `docs/superpowers/specs/2026-12-14-trades-in-the-game-design.md`, on top of `docs/superpowers/specs/2026-12-08-trades-design.md` (sections 5 and 6) and `docs/superpowers/specs/2026-12-14-communication-design.md` (sections 1 and 3). Read `docs/superpowers/the-point.md` before writing or reviewing anything a person reads.

## Global Constraints

- Every word a person reads says "team", never "club" (identifiers in code stay).
- No explaining text on screens: labels and numbers. The only sentences are a person's words (a GM's message) and a rule's own words when a deal is forbidden.
- A GM's words: short, a GM on the phone, about the deal. He does not describe himself. No line uses "always" or "never" to make a character of him. Nothing is said about a player that the game did not give (no invented traits, numbers, injuries, family).
- Prefer a mark (a coloured box, a badge, an icon) over a word for a status. Team logos through the existing `logos.ts`.
- Values on the page are the GM's own staff's (`assetValue(st, st.userClub, …)`, rounded). No hidden number leaves the worker: the JSON of any trade view or reply holds none of the keys `dev`, `ceil`, `level`, `teamPays`, `ability`, and none of the other team's values.
- Same save, same GMs, same built-in words: nothing here draws from `Math.random` or the clock.
- Save version stays 3. New fields are optional; an old save loads, gets trades through `enableTrades`, and keeps its threads. A closed save stays under 6 MB.
- The pins in `packages/league/test/draft.test.ts` and `test/build-style.test.ts` pass unedited. `TUNING.scouting.gem` is not edited. `TUNING.trade` is not edited (it is tuned to the scorecard).
- Existing tests are not edited, except where a task names the edit.
- Screens work at 1280 and at 390 wide with no sideways scroll of the page.

## Review Focus

- An offer whose player has since been traded, retired or bought out: Accept from the thread or the page is refused in the rule's words, the card reads as gone, nothing throws. (Task 1 and Task 3 tests.)
- An old save (no trades, no GM threads) opened in the new build: loads, has trades, Talk still lists the scouts' threads. (Task 2 test.)
- A thread read years later: every card still names its pieces though the men have moved on. (Task 1 test.)
- The window is closed (after the deadline, or between the summer's windows): Propose is off with "Window closed"; asking still gets an answer; an offer cannot be accepted. (Task 2 and Task 3 tests.)
- The AI is not there: the built-in line stays and nothing waits on it. Accept pressed twice: the second press does nothing. (Task 3 tests.)

---

### Task 1: The other GMs speak (league)

**Files:**
- Create: `packages/league/src/trade-talk.ts`, `packages/league/src/gm-bits.ts`, `packages/league/test/trade-talk.test.ts`
- Modify: `packages/league/src/talk.ts` (types, `talkFromSaved` keeps the new fields), `packages/league/src/trade-day.ts` (an offer to the GM is also said), `packages/league/src/tuning.ts` (`TUNING.talk.gm`), `packages/league/src/index.ts`

**Interfaces:**
- Consumes: `proposeTrade`, `answerOffer`, `whatItTakes`, `blockOf`, `assetText`, `directionIn`, `needsOf`, `tradeOpen`, `say`, `threadOf` (all exist).
- Produces:

```ts
// talk.ts
export type MsgKind = /* the existing kinds */ | 'offer' | 'proposal' | 'answer' | 'ask' | 'packages' | 'moving';
/** A trade as it was when said: `gives` and `gets` are `assetText` lines of `deal.gives` / `deal.gets`; `offer` the id in `trade.offers` when it is an offer to the GM. */
export type TradeCard = { deal: Deal; gives: string[]; gets: string[]; offer?: number };
// Message gains, all optional:
//   cards?: TradeCard[]                      one for an offer, a proposal or a counter; up to three for packages
//   about?: { id: string; name: string }     the player asked about
//   yes?: boolean; reason?: string           what the engine decided (an 'answer' or 'packages' message)
//   men?: { id: string; name: string; wants: string }[]   a 'moving' message

// trade-talk.ts
export type Gm = { id: PersonId; team: string; name: string; talk: { words: 1 | 2 | 3; tone: 'dry' | 'even' | 'warm' } };
export const gmId = (team: string): PersonId => `gm:${team}`;
export function gmOf(st: LeagueState, team: string): Gm;              // any team but the GM's own (throws for his)
export function gmFrom(st: LeagueState, who: PersonId): Gm | null;    // null when `who` is not a GM's id
export function offerSaid(st: LeagueState, offer: TradeOffer): LeagueState;                       // an 'offer' message from gmId(offer.from)
export function proposeTalk(st: LeagueState, deal: Deal): { state: LeagueState; answer: Answer };  // wraps proposeTrade
export function answerOfferTalk(st: LeagueState, offerId: number, accept: boolean): LeagueState;   // wraps answerOffer
export function askTalk(st: LeagueState, playerId: string): { state: LeagueState; packages: Deal[] | string };   // wraps whatItTakes (`Deal[] | string`: 'Not for sale', or the GM's own rule's words)
export function movingTalk(st: LeagueState, team: string): LeagueState;                             // "Who are you moving?"
export function cardState(st: LeagueState, m: Message): 'open' | 'done' | 'declined' | 'lapsed' | null;   // of an 'offer' message; null for the rest
```

**Rules:**
- `gmOf`: the name is drawn from the invented-name pools in `names.ts` with a stream seeded by the league's seed and the team id (`gm:<team>`), no two GMs sharing a name; `words` and `tone` from the same stream. Nothing is stored in the save.
- `offerSaid`: text from `gm-bits.ts`; `cards: [card of the offer with `offer: id`]`; `choices`: `accept` "Accept", `decline` "Decline", `work` "Work on it". `tradeDay` calls it for each offer it makes to the GM (never with `staff`). An offer made before this task (an old save's) has no message; `cardState` and the views must not need one.
- `proposeTalk`: when `proposeTrade` refuses for a rule (`cannotTrade`'s words, "Window closed") nothing is said and the answer is returned as it is. Otherwise: a `'proposal'` message from `'me'` with the card (text `''`), then his `'answer'` message with `yes`, `reason` (absent on a yes) and, when the answer has a counter, a card of the deal with the counter added to what the GM gives. "Not today" is his answer and is said once a day to a thread: a second "Not today" the same day adds no message.
- `answerOfferTalk`: sets `picked` (`accept` / `decline`) on the offer's message when there is one; on accept, after the trade is made, he says a short `'answer'` line with `yes: true`. If `answerOffer` throws (stale offer, the window, a rule), the throw passes through and nothing is said or picked.
- `askTalk`: a `'ask'` message from `'me'` with `about`, then a `'packages'` message: `cards` (up to three) and `yes: true`, or `yes: false, reason: 'Not for sale'`. When the man himself is barred (`He will not waive`, `His contract is ending`, `Cannot go straight back`), the other GM says that true reason in his words (`reason` holds the string). When `whatItTakes` returns any other words (the GM's own roster room, cap or dressing numbers are what fails), nothing is said and the words are returned for the page to show.
- GM threads have their own cap (`TUNING.talk.gm.cap`), apart from the scouts'. "Who are you moving?" names at most `TUNING.talk.gm.moving` men.
- Offers are read through the engine's `offersNow(st)` (not past `until`), never `trade.offers` directly. A trade record's `step` ('season' | 'draft' | 'resign' | 'fa' | 'close') says when a summer trade was made; the engine invents no summer dates.
- `cannotTrade` can answer `He played tonight` (a man who has played today cannot join a team still to play today): it is a rule's refusal like the others, and the same deal is fine the next morning.
- `movingTalk`: a `'ask'` message from `'me'` (no `about`), then a `'moving'` message with `men` from `blockOf` (names as said that day) and his line; with an empty block he says so.
- `cardState`: `done` when `picked === 'accept'`, `declined` when `picked === 'decline'`, `open` while the offer id is in `trade.offers`, else `lapsed`.
- `gm-bits.ts`: banks of short lines keyed by what is said (an offer when his team is selling, buying, swapping, moving salary; a yes; each `Refusal`; a counter; packages; not for sale; moving; nothing to move) and by tone, with `{last}` (a player's last name), `{pick}` ("a second") and `{team}` slots only where the game knows them. At least four lines a key and tone. A line is not repeated in a thread while another of its key has not been said there. `words` picks how many pieces he strings together (one to three). The lines obey the Global Constraints on a GM's words; read `the-point.md` first and the scouts' bank `scout-bits.ts` for the form, not the content.
- `TUNING.talk.gm = { names: <the country shares used for the draw> }` and anything else a number decides; no loose numbers.
- `talkFromSaved` keeps the new fields as saved.

- [ ] **Step 1: Write the failing tests** in `test/trade-talk.test.ts`, by name: `31 GMs: a name each, none shared, the same on a second call and in a loaded save`; `the GM's own team has no GM`; `an offer to the GM is said: his thread, the card, three choices, unread`; `a staffed season says nothing`; `a proposal and its answer are two messages; a yes makes the trade; a no carries the reason; a counter is a card with one more piece`; `a deal the rules forbid is not said`; `"Not today" is said once a day`; `accept: the trade is made, the card reads done, he answers; decline: declined; three days on: lapsed`; `a stale offer: accept throws in the rule's words, nothing picked, nothing said`; `asking: packages as cards, or not for sale`; `who are you moving: his block's men and what he wants; an empty block has its own line`; `a card keeps its lines after the man is traded on and retires` (trade him away, then drop him from the league in the state: the message's `gives` / `gets` still name him); `no bank line says club, always or never; every key and tone has four lines; no line leaves a slot unfilled` (render every line with sample values and scan for `{`); `the same seed gives the same words`; `a saved and loaded league keeps cards, about, yes, reason, men`.
- [ ] **Step 2: Run them and see them fail** (`cd packages/league && npx vitest run test/trade-talk.test.ts`).
- [ ] **Step 3: Write `gm-bits.ts`, `trade-talk.ts`, the types, the `tradeDay` hook, the exports.**
- [ ] **Step 4: Run** the new file, then the whole league suite (`cd packages/league && npx vitest run`) and `npm run typecheck` from the root. If an existing test fails only because an offer now also adds a Talk message (a count of messages, an unread number), stop and report it with file and line.
- [ ] **Step 5: Commit** (`League: the other GMs speak (offers, answers, questions in Talk)`).

### Task 2: The page's worker and views

**Files:**
- Create: `apps/game/src/views-trade.ts`, `apps/game/src/views-trade.test.ts`, `apps/game/src/worker-trade.test.ts`
- Modify: `apps/game/src/protocol.ts`, `worker.ts`, `client.ts`, `views.ts` (the summary: the window and the deadline; news), `views-talk.ts` (GM threads, cards, the GM prompt), `ai-voice.ts` (`promptForGm`), `views-market.ts` (kept salary beside dead money), `views-draft.ts` (a pick's `from`), `views-club.ts` / the player view (teams this season)

**Interfaces:**
- Consumes: Task 1's exports; the league's `cannotTrade`, `assetValue`, `bestOffers`, `setBlock`, `blockOf`, `needsOf`, `directionIn`, `deadlineDay`, `tradeOpen`, `enableTrades`, `capNext`.
- Produces (protocol):

```ts
export type AssetRow = { asset: Asset; text: string; sub: string; value: number; blocked?: string };   // value: by the GM's staff, a whole number; sub: "RW · 30 · 83 · $6.0M to 2031-32" / "Own" / "From TOR"; blocked: 'Not for sale' | 'His contract is ending' | …
export type TradeTeam = { id: string; name: string; gm: { id: string; name: string } | null; direction: string; needs: string[]; capSpace: number; players: AssetRow[]; prospects: AssetRow[]; picks: AssetRow[]; block: { id: string; name: string; line: string; wants: string }[] };
export type CardView = { gives: string[]; gets: string[]; deal: Deal; offer?: number; state: 'open' | 'done' | 'declined' | 'lapsed' | null };   // lines as said; `gives` is what the message's sender side gives
export type OfferRow = { id: number; from: string; fromName: string; gm: string; card: CardView; until: string; said: SaidLine | null };
export type SaidLine = { id: number; who: string; text: string; ask: { k: string; prompt: string } | null };   // a GM's message: the built-in or kept AI words; `ask` when the AI has not written it yet
export type TradesView = {
  open: boolean; deadline: string | null; daysLeft: number | null;        // deadline: "Mar 5" in the season while open
  mine: TradeTeam; other: TradeTeam | null; teams: { id: string; name: string }[];
  offers: OfferRow[]; myBlock: string[]; blocks: { team: string; id: string; name: string; line: string; wants: string }[];
  recent: { date: string; text: string }[];                                // the league's last ten trades
  kept: { used: number; max: 3 };
};
export type DealCheck = {
  give: number; get: number;                                               // sums by the GM's staff
  problem: string | null;                                                  // `cannotTrade`'s words, or "Window closed"
  cap: { mine: [before: number, after: number]; other: [before: number, after: number] };
  clause: { name: string; text: string }[];                                // "No-trade list · Calgary is on it" / "No-move · will not waive"
};
// requests: get { kind: 'trades'; with: string | null }, get { kind: 'dealCheck'; deal: Deal },
// { type: 'proposeTrade'; deal }, { type: 'whatItTakes'; player }, { type: 'whoMoving'; team }, { type: 'findTrade'; player },
// { type: 'answerOffer'; offer; accept } (the offer's id goes in `offer`: a request's own `id` is the envelope's), { type: 'tradeBlock'; player; on }
// each command replies TradeReply { summary; trades: TradesView; said?: SaidLine; yes?: boolean; counter?: AssetRow; packages?: CardView[]; found?: { team: string; teamName: string; card: CardView }[]; refused?: string }
// TalkThreadView rows gain: cards?: CardView[]; and a row of kind 'offer' with state 'open' carries its three choices.
```

**Rules:**
- Need words: F1 "Top-six forward", F2 "Bottom-six forward", D1 "Top-four defenceman", D2 "Third-pair defenceman", G1 "Starting goalie", G2 "Backup goalie", picks "Picks". Direction words: "Contending", "On the bubble", "Retooling", "Rebuilding".
- `proposeTrade` goes through `proposeTalk`, `answerOffer` through `answerOfferTalk`, `whatItTakes` through `askTalk`, `whoMoving` through `movingTalk`; `findTrade` is `bestOffers` and writes no thread. A plain `Error` from the league becomes `refused` (its words), anything else is rethrown, as the market commands do.
- `said` in a reply is his new message, for the page to show under the deal and to ask the AI about.
- Talk: a `gm:` thread lists as his name with the job "GM, <team name>"; the list and the unread count need no other change. `promptOf` handles a GM's message (`offer`, `answer`, `packages`, `moving`) through `promptForGm`.
- `promptForGm(f)` in `ai-voice.ts`: given his name, his team, the direction and need words, the team he is talking to, the card lines, what he decided (`yes`, the reason in plain words, the counter), and up to the last six lines of the thread. It asks for one or two sentences as he would say them on the phone, tells the AI to add nothing about a player that is not given and no numbers, to say "team", and not to describe himself. The existing ask / keep path (`askScout`, `keepAi`) carries it; nothing new is stored.
- `Summary` gains `trade: { open: boolean; deadline: string | null; daysLeft: number | null; offers: number } | null` (null for a league without trades). News: stored `'trade'` items rank with a weight between a milestone and a result; an offer to the GM links to `#/trades`.
- A new game has trades on (`newLeague` with `trades: true` and the bundled picks file); an old save gets `enableTrades` on load where `enableMarket` is applied, after it.
- A draft pick's row carries `from` ("from TOR"); the Contracts view lists kept salary entries marked as kept; the player view lists his teams this season when more than one.

- [ ] **Step 1: Write the failing tests**, by name. `views-trade.test.ts`: `the view lists my assets with values and the other team's with my values of them`; `the other team carries its GM's name`; `no hidden number leaves` (the JSON of `trades`, `dealCheck` and every reply); `dealCheck gives the sums, the cap before and after and the rule's words`; `window closed: dealCheck says so`; `a GM's thread lists by name and job; its rows carry cards and an open offer's choices`; `the GM prompt holds the deal's lines and the reason, no values, no "club"`; `a traded pick reads "from"`; `kept salary shows on the Contracts view`; `the summary carries the deadline and the days left, and null without trades`. `worker-trade.test.ts`: `propose through the worker: yes changes both rosters, the view and his thread; no gives his line and the counter`; `whatItTakes, whoMoving and findTrade through the worker`; `an offer is listed, accepted, gone; a stale one is refused in words`; `the block round trip`; `a new game has trades; an old save gets them on load and keeps its scouts' threads`.
- [ ] **Step 2: Run and see them fail. Step 3: Write the views, the protocol, the worker. Step 4: page suite (`cd apps/game && npx vitest run`), typecheck. If tests that existed before this plan fail only because a new game now has trades on (a roster changed by a computer trade, a Talk count, a news line), stop and report them with file and line; do not edit them.**
- [ ] **Step 5: Commit** (`Page: trade views, commands and the GMs' threads`).

### Task 3: The Trades screen and the cards in Talk

**Files:**
- Create: `apps/game/src/ui/trades.ts`, `apps/game/src/ui/trades.test.ts`, `apps/game/src/ui/trade-card.ts`
- Modify: `apps/game/src/ui/talk.ts` (cards and their buttons), `apps/game/src/ui/nav.ts` (Trades after Lineup, group null; the phone's bottom bar: Home, Calendar, Lineup, Trades, Menu), `apps/game/src/boot.ts` (route `trades`, the top bar's deadline while the window is open in the season: "Deadline Mar 5 · 12 days"), `apps/game/index.html` (CSS), `apps/game/src/ui/draft.ts` and the lottery (a pick's "from TOR"), the player page ("Trade" beside his name for a tradable man; his teams this season), `apps/game/src/ui/contracts.ts` (kept salary)

**Rules (the look is `docs/superpowers/design/night/NightTrade.dc.html` and `NightTalk.dc.html`, showing only what is built):**
- `trade-card.ts`: one card used by Talk and the Trades page: two columns headed by each team's logo and short name, a line per piece, a state mark for an offer (open: the days left; done; declined; lapsed), and its buttons when open.
- Wide (over 1100px): three columns. Left: OFFERS TO YOU · n (a card each with the GM's name and his line; pressing one loads it into the deal), YOUR TRADE BLOCK (rows with a remove; "+ Add" opens his players), ON OTHER BLOCKS (a team filter; a row loads that team with the man on its side). Middle: a team picker; the other team's box headed by the team, its GM's name and a link to his thread; two boxes ("VANCOUVER GIVES" · value, "<TEAM> GIVES" · value), each asset a row with its value and a remove, a kept-salary picker (None / 25% / 50%) on each of his players going out, the clause box when one stands in the way (label and the rule's words), "+ Add a player, prospect or pick" (a list of that side's assets with values; a blocked one greyed with its word), the cap lines of both teams (before → after) and kept contracts used ("1 of 3"); the balance band: YOU GIVE n · YOU GET n · "+9 FOR YOU" (or "−4") with the bar; the buttons: Propose (or Accept for a loaded offer), What would it take? (when exactly one of their players is in the deal and nothing else), Who are you moving? (a team is chosen), Decline (a loaded offer), Clear; his answer: a yes or no mark and his line (the AI's when it arrives), a counter with "Add it", packages as cards with "Load"; FIND A TRADE: a picker of his players and the list of offers (team, card, "Load"). Right: WHAT <TEAM> NEEDS (words, and the direction), WHAT YOU NEED, AROUND THE LEAGUE (the last ten trades).
- Narrow: one column in the order deal, offers to you, find a trade, blocks, needs, around the league.
- Talk: a message with cards draws them under his words; an open offer shows Accept, Decline, Work on it ("Work on it" goes to `#/trades` with the offer loaded); a card of packages or a counter shows "Load" (goes to `#/trades` with it loaded). After Accept or Decline the thread repaints with the card's new state.
- A GM's line on either page is asked of the AI once (the Talk path), and the built-in line stays when the AI is absent, refuses or fails.
- AROUND THE LEAGUE shows a season trade with its date and a summer trade with its step's word ("Draft", "Re-signing", "Free agency", "Summer"). A no the other GM did not say (a rule's words, a second "Not today") comes back as `refused` and is shown as the rule's words, with no speaker.
- The Trades view costs about 66 ms: ask for it on entering the page and after a command, never on a timer.
- Every change of the deal asks `dealCheck` and repaints the numbers; Propose is off while `problem` is not null (the words are shown) or the window is closed ("Window closed"). A button that sends a command is off until its reply arrives.
- `data-act` hooks: `team`, `add-mine`, `add-theirs`, `remove`, `keep`, `propose`, `accept`, `decline`, `ask`, `moving`, `clear`, `take-counter`, `find`, `load`, `block-add`, `block-remove`, `offer-open`, `gm-thread`.
- Keyboard: every row that acts on a click is a button or has `tabindex="0"` with Enter and Space; lists are `ul` / `li` or tables.
- Tests that existed before this plan and fail only because the nav has one more entry (lists, counts, the bottom bar's tabs) may have those lists and counts extended in place; nothing else in them changes. List each edit in the report.

- [ ] **Step 1: Write the failing tests** (`ui/trades.test.ts`, with the page rig the market screens use), by name: `the page lists offers, blocks, needs and recent trades`; `the other team's box names its GM and links to his thread`; `building a deal: add mine, add theirs, the sums and the balance follow`; `kept salary changes the cap line`; `a clause shows its box and blocks Propose`; `Propose: a yes repaints both sides and shows his line; a no shows his line; a counter's "Add it" adds the asset`; `What would it take lists packages and Load fills the deal`; `Who are you moving shows his men`; `Find a trade lists offers best first`; `an offer card loads, Accept makes it, Decline drops it`; `Accept pressed twice sends one command`; `a stale offer: the refusal's words show and the card reads lapsed`; `the block: add and remove`; `window closed: no Propose, the words show`; `Talk: an offer's card with three buttons; Accept from the thread makes the trade and the card reads done; Work on it opens Trades with it loaded`; `without the AI the built-in line stays`; `keyboard: a block row and an offer card open with Enter`; `no "club" in the page's text; no raw ids`; `the nav has Trades after Lineup and the bottom bar has it`.
- [ ] **Step 2: Run and see them fail. Step 3: Write the card, the page, the Talk changes, the CSS and the small changes. Step 4: page suite, typecheck, `npm -w apps/game run build:single`; open the built file at 1280 and 390 (Playwright, pre-installed Chromium): the Trades page with a deal built, with an offer loaded, after a refusal, and a GM's thread with an offer card: no overflow, no console errors; save screenshots in the scratchpad and name them in the report.**
- [ ] **Step 5: Commit** (`Page: the Trades screen and trade cards in Talk`).

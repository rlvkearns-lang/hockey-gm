# Re-signing over days, contract talks, a visual contracts table — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The re-signing window runs five days, the GM can talk to his expiring men (wants, mood, a few things to say, a clause as a sweetener, "thinking" answers), and the contract screens show boxes and badges instead of words.

**Architecture:** All league rules live in `packages/league` behind the existing `market` switch: `advanceMarket` plays one re-signing day at a time, a new `resign-talk.ts` holds wants, mood and what can be said, `offerResign` gains "thinking" and a clause. Computer teams' decisions are the functions that exist today, called on each team's own day and again at the close, so the same men are kept and let go. The page reads view-models only.

**Tech Stack:** TypeScript (strict, ESM), vitest. Packages `packages/league` and `apps/game`.

**Spec:** `docs/superpowers/specs/2026-12-13-resign-days-and-talks-design.md` (the authority where this plan is silent).

## Global Constraints

- Everything is behind `st.market`; a league without it is untouched. No pinned hash moves (the no-prospects ten-season pin, the with-prospects pin, the pinned `gameOf` hash). No existing numeric bar or tuning value changes. `TUNING.scouting.gem` is never edited.
- The same summer: who each computer team keeps, on what terms, and who reaches the pool are exactly what the one-step closing gives today. Only `Signing.day` and the order of the `signed` list may differ.
- Existing tests are not edited, with one allowed exception: a test that fails only because the window now takes five steps to close may replace its single `advanceMarket` out of `'resign'` by the new `skipResign`; and a test of the old "three refusals" rule may be rewritten to the new rule. Each such edit is listed in the report. No numeric bar is touched.
- Deterministic: no `Math.random`, no `Date`. New stream labels start with `market:`. Save version stays 3; new fields are optional; a save round-trips byte-exact; an old save inside the window loads as day 1.
- Hidden: a man's personality never leaves `packages/league`; his wants reach a view only after "Ask what matters" was said to him; another team's `teamPays` stays hidden as today.
- Words: "team", never "club", in anything a person reads. Screens carry labels, numbers and boxes, no explaining sentences, and never a sentence in a player's mouth. No raw ids as text. Nothing overflows at 1280 or 390 (a wide table scrolls inside its own container). No browser dialogs, no `<form>` submits, no `innerHTML`, no outside requests. Night look, existing colour tokens. The page shows only what is built.
- States are immutable: build a new state object, never edit one in place (values are cached per state object).
- Never run `git stash`, amend, rebase, squash or force-push. Leave nothing running. Do not dispatch subagents. Commit by path; `git add`, `git commit`, `git push -q origin season` as three separate plain commands. If a permission check blocks something, do not work around it and do not ask the controller to do it: stop and report.

## Review Focus

- A save made on day 3 with a man "thinking": read back and advanced, he answers the same as in one run. Test in Task 1.
- A "thinking" offer and the cap: its dollars are held like a standing offer, so the GM cannot spend the same room twice; a thinking man who says yes when the deal no longer fits is a no, not a crash or a breach. Test in Task 1.
- The last day: thinking men answer before the window closes; a man who breaks off still goes to the pool (or stays as a kept restricted man) exactly as an unsigned man does today. Test in Task 1.
- Spamming: a second talk or a second offer to the same man on one day, the same thing said twice in a summer, "Last offer" with no offer made: each refused in plain words. Test in Task 1.
- A phone: five season columns on a 390-wide screen scroll inside the table; the page does not. Test in Task 3.

---

### Task 1: The five days and the talk (league)

**Files:**
- Create: `packages/league/src/resign-talk.ts`, `packages/league/test/resign-days.test.ts`, `packages/league/test/resign-talk.test.ts`
- Modify: `packages/league/src/types.ts`, `tuning.ts` (`TUNING.market.resign`), `market.ts` (`advanceMarket`, `openResign`, the close, `signTo`'s optional clause, `gmStanding`), `market-gm.ts` (`offerResign`), `save.ts` (an old save in the window reads day 1), `index.ts`

**Interfaces (produces):**

```ts
// types.ts
export type Want = 'money' | 'term' | 'winning' | 'staying';
export type Mood = -2 | -1 | 0 | 1 | 2;                      // cold, cool, open, warm, keen
export type Said = 'wants' | 'direction' | 'stay' | 'last';
export type GivenClause = 'NTC' | 'NMC';
export type ResignTalk = {
  player: string; refused: number; counter?: Terms; short?: 'money' | 'longer' | 'shorter';
  mood?: Mood;            // absent = his starting mood
  said?: Said[];          // what was said this summer
  talked?: number;        // the re-signing day of the last talk
  offered?: number;       // the re-signing day of the last offer
  ease?: number;          // factor on his ask from the talks (absent = 1)
  last?: { terms: Terms; clause?: GivenClause };      // his last offer from the GM
  thinking?: { terms: Terms; clause?: GivenClause };  // an offer he answers next morning
  off?: number;           // a day he will not talk
  broke?: true;           // he will not talk until free agency
};
// MarketState.day: the open day, 1 to `resign.days` while 'resign', 1 to 10 while 'fa', else 0.
// resign-talk.ts
export function wantsOf(st: LeagueState, p: LeaguePlayer): [Want, Want];
export function moodOf(st: LeagueState, playerId: string): Mood;
export function needOf(st: LeagueState, p: LeaguePlayer, clause?: GivenClause): number;   // the worth he says yes to today
export function mayClause(st: LeagueState, p: LeaguePlayer): boolean;                     // 27 or older in the deal's first season
export function talkResign(st: LeagueState, playerId: string, say: Said): LeagueState;
export function teamResignDay(st: LeagueState, clubId: string): number;                   // 1..days
// market-gm.ts
export function offerResign(st: LeagueState, playerId: string, terms: Terms, clause?: GivenClause): LeagueState;
// market.ts
export function skipResign(st: LeagueState, opts?: { staff?: boolean }): LeagueState;     // advance until the window has closed
export function signTo(st, clubId, playerId, terms, kind, clause?: GivenClause): LeagueState;
```

**Rules:**
- `TUNING.market.resign = { days: 5, think: 0.07, thinkYes: [0, 0.2, 0.45, 0.7, 0.85] /* by mood −2..2 */, low: 0.85, direction: 0.04, stay: 0.06, stayPlain: 0.02, last: 0.04, clause: { NTC: 0.03, NMC: 0.05 }, clauseAge: 27, termClause: 1.5 }`.
- **Days.** `openResign` sets day 1. `advanceMarket` in `'resign'`: first every thinking man of the GM answers (below); then, when `day < days`, each computer team whose `teamResignDay` is today signs the men it keeps (today's closing logic for that one team, signings only; men it lets go stay on its list) and the day moves on; when `day === days` the window closes as today for every team (teams that already acted keep nothing more and lose the same men) and free agency opens on day 1. `teamResignDay`: `1 + floor(streamOf(st.seed, clubId, 'market:resignday:' + st.season)() × days)`. The user's team never acts on a day; with `auto` or `staff` it acts at the close as today. A re-signing's `Signing.day` is the day it happened.
- **Wants.** With `P = personalityOf(st.seed, p.id)`, his age `a`, and `n(k)` = `(streamOf(st.seed, p.id, 'market:wants:' + k)() − 0.5)`: money `P.ego + 0.3 + n`, staying `P.loyal + (a ≥ 30 ? 0.3 : 0) + n`, winning `0.5 × P.team + (a ≥ 30 ? 0.8 : a ≥ 27 ? 0.2 : −0.3) + n`, term `(a ≥ 26 && a ≤ 31 ? 0.7 : 0) + n`. The two highest, highest first; ties by the order money, term, winning, staying.
- **Mood.** Starts 0; `P.loyal > 0.8` +1; `P.ego > 0.8` −1. Kept in the talk once it moves; always clamped to −2..2.
- **`needOf`** = `reservation (rfa or ufa) × ask.capHit × ease × (1 − clause share)`, the clause share times `termClause` when he wants term. For a man who wants term, `worth` counts each year short of his preferred years twice.
- **`offerResign`** in `'resign'`: errors, first that applies: today's (`Not in the summer`, `Not your player`, `Not expiring`); `He will not talk until free agency` (`broke`, or mood −2); `He will not talk today` (`off` is today); `Already offered today`; `He is thinking` ; `No clause for him` (a clause asked and `mayClause` false); the `cannotSign` text. Then: worth ≥ need → he signs (with the clause); worth ≥ `(1 − think) × need` → `thinking`; else a no with today's counter and `short`, `refused + 1`, and mood −1 when worth < `low × need`. Every offer sets `last` and `offered`. In `'fa'` (kept restricted men) it works as today: no day limit, no thinking, no `broke`; the clause is allowed.
- **Thinking answers** at the next `advanceMarket`: yes when `streamOf(st.seed, p.id, 'market:think:' + st.season + ':' + day)() < thinkYes[mood + 2]` and `cannotSign` still allows it; else a no as above (no mood change). A thinking offer's cap hit counts in `gmStanding` like a standing offer to a free agent (not against himself).
- **`talkResign`** (only in `'resign'`): errors, first that applies: `Not in the re-signing window`, `Not your player`, `Not expiring`, `He will not talk until free agency`, `He will not talk today`, `Already talked today`, `Already said`, and for `'last'` `No offer made`. Effects: `wants` → nothing but the record. `direction` → he wants winning and the team is contending (`directionOf` fresh): ease × `(1 − direction)`, mood +1; wants winning and the team is rebuilding: mood −1; else nothing. `stay` → wants staying: ease × `(1 − stay)`, mood +1; wants money (and not staying): mood −1 and `off` = tomorrow; else ease × `(1 − stayPlain)`. `last` → mood ≥ 0 and `worth(last) ≥ (1 − last) × need` (and `cannotSign` allows): he signs at `last`; else `broke`.
- The old "three refusals" lock goes.

- [ ] **Step 1: Write the failing tests**, by name. `resign-days.test.ts`: `the window is five days and then free agency opens`; `every computer team signs on its own day and the days are spread` (at least 3 different days used); `the same men are kept, on the same terms, and the same men reach the pool as a one-step closing` (three seeds; compare the set of `{id, to, years, capHit}` of kind 'resign'/'qualify' and the pool's ids against a state closed in one step by calling the close directly on day 1 — export a test-only helper from `market.ts`, not from the index); `the staff act on the last day`; `an old save in the window is day 1`; `a save on day 3 with a man thinking gives the same answer`; `skipResign closes the window`; `marketSim still finishes the summer`. `resign-talk.test.ts`: `wants are two different things, steady, and differ between men`; `a loyal man starts warm, a big ego cool`; `one talk and one offer a day` (and both free again the next day); `nothing is said twice`; `asking what matters changes nothing but the record`; `selling a contender to a man who wants to win lowers what he takes` (hand-set direction through the records or a stub of the team's players; assert `needOf` × 0.96 and mood +1) and `a rebuilding team cools him`; `asking a man who wants to stay` (need × 0.94, warm), `asking a man who wants money` (cool, no talk tomorrow, talk again the day after); `a near offer makes him think and he answers next morning` (find by seed one yes and one no; the yes is on the roster with the terms, the no has a counter); `a thinking offer holds its cap room` (a second man's offer that fits only without it is refused with the cap text); `a thinking yes that no longer fits is a no`; `a low offer cools him and a cold man will not talk until free agency`; `last offer: taken when close and open, broken off otherwise` (then `offerResign` throws `He will not talk until free agency`, and in 'fa' a kept restricted man can be offered again); `a clause is worth 3% or 5%, more to a man who wants term, and is on the signed deal for every season` (`contract.clause` and each `years[].clause`); `no clause for a man under 27`; `a man who wants term counts a short deal twice`; `thinking men answer before the window closes on the last day`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run both files, the league suite, `npm run typecheck`** (the page must still compile: make the smallest page change needed and say so).
- [ ] **Step 5: Commit** (`Market: re-signing over five days, wants, mood and talks`).

### Task 2: The days and the talk on the Contracts page

**Files:**
- Modify: `apps/game/src/protocol.ts`, `worker.ts`, `client.ts`, `views-market.ts`, `ui/contracts.ts`, `ui/market.ts` (the offer form's clause choice), `apps/game/index.html` (CSS), `ui/market-rig.ts` if the rig needs it
- Test: `apps/game/src/views-market.test.ts` (or the file that tests `contractsView` today), `apps/game/src/ui/contracts.test.ts`, `ui/market-walk.test.ts`

**Interfaces:**
- Consumes (Task 1): `talkResign`, `offerResign(…, clause?)`, `wantsOf`, `moodOf`, `needOf`, `mayClause`, `TUNING.market.resign.days`, `MarketState.day`, `ResignTalk`.
- Produces:

```ts
// protocol.ts
export type MoodWord = 'Cold' | 'Cool' | 'Open' | 'Warm' | 'Keen';
// ExpiringRow gains:
//   mood: MoodWord; wants: string[] | null  (null until asked: 'Money' | 'Term' | 'Winning' | 'Staying'); prefer: number | null (years, with the wants)
//   askMove: number            (whole percent his ask moved through talks: −6, 0)
//   thinking: { years: number; capHit: number; clause: 'NTC' | 'NMC' | null } | null
//   canOffer: boolean; canTalk: boolean; closed: 'today' | 'fa' | null   (will not talk today / until free agency)
//   say: { key: Said; label: string; on: boolean }[]   labels: 'What matters', 'Our direction', 'Stay for less', 'Last offer'
//   clauses: ('NTC' | 'NMC')[]  ([] when none may be offered)
// ContractsView gains: day: number; days: number; signedLeague: { day: number; name: string; team: string; years: number; capHit: number }[]  (other teams' re-signings of this window, newest day first, at most 30)
// Request gains { type: 'talkResign'; player: string; say: Said }; offerResign gains clause?: 'NTC' | 'NMC'. Both reply MarketReply.
// client.ts: talkResign(player, say), offerResign(player, terms, clause?)
```

**Rules:**
- The band reads "Re-signing · Day 2 of 5" while the window is open. The step button is "Next day" (`data-act="resign-next"`) on days 1 to 4 and "Open free agency" (`data-act="open-fa"`) on day 5; both call `marketNext`. The page moves to `#/free-agents` only when free agency has opened, as today.
- An expiring row shows: his mood as one coloured word (cold and cool in the low colour, open plain, warm and keen in the high colour), his wants as chips or "?" before he is asked, the ask with a ▼ and the percent when talks moved it, his answer ("Thinking" with the terms; the counter as today; "Will not talk today"; "Will not talk"), a Talk control and the offer control.
- Talk opens in the row like the offer form: one button per thing in `say` (`data-act="say-wants"`, `say-direction`, `say-stay`, `say-last`), disabled when `on` is false. No sentences.
- The offer form gains a clause choice (None / NTC / NMC, only the ones in `clauses`); "Space after" is unchanged.
- A refusal from the league (`refused` in the reply) shows where refusals show today.
- Under the expiring list: one list "Signed around the league" of `signedLeague` (day, name, team, years, cap hit), hidden when empty.

- [ ] **Step 1: Write the failing tests**, by name: `the view carries the day, mood, and no wants until asked` (and the JSON of the view holds none of `ego`, `loyal`, `personality`); `wants and preferred years appear after asking`; `talk through the worker: the reply carries the new mood and ask` ; `a second talk the same day is refused in words`; `an offer with a clause signs him with the clause`; `a thinking row shows the terms and cannot be offered again today`; `the step button is Next day until the last day, then Open free agency`; `the talk control lists what can be said and greys what was said`; `the clause choice is absent for a young man`; `a summer by clicks still reaches free agency` (the market walk: press `resign-next` until `open-fa` shows); `nothing overflows` stays as the existing checks have it.
- [ ] **Step 2: Run and see them fail. Step 3: Implement. Step 4: Run the page suite (`cd apps/game && npx vitest run`), `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5: Commit** (`Contracts page: the re-signing days and the talk`).

### Task 3: Boxes and season columns

**Files:**
- Create: `apps/game/src/ui/badges.ts`, `apps/game/src/ui/badges.test.ts`
- Modify: `apps/game/src/protocol.ts`, `views-market.ts`, `ui/contracts.ts`, `ui/free-agents.ts`, the player page's contract line (`views.ts` / `ui/player.ts`, wherever it is built), `apps/game/index.html` (CSS)

**Interfaces (produces):**

```ts
// ui/badges.ts
export function endBadge(kind: 'UFA' | 'RFA'): HTMLElement;                        // class "bx bx-ufa" (red) / "bx bx-rfa" (amber); the text is the three letters
export function clauseBadge(clause: 'NMC' | 'NTC' | 'M-NTC' | 'M-NMC' | null): HTMLElement | null;   // "bx bx-nmc" red, "bx bx-ntc" amber, "bx bx-mod" green
// ContractRow gains: clause (this season's, else the deal's) and potential { stars: number; tone: 'low' | 'mid' | 'high' | 'locked' } as the player page shows it
// ContractsView gains: seasons: string[] short labels ("27-28") if not already there; dead: { name: string; kept: boolean; hits: (number | null)[] }[]
```

**Rules:**
- The Contracts table: POS, NAME, POT (stars in the potential colours), OVR, AGE, CLAUSE (badge or empty), then one column per season in `seasons` (five). A cell holds the cap hit as "$7.25M"; the first season after his deal ends holds his `endBadge`; later cells are empty. Dead-money rows follow the players (name, "Buy-out" or "Kept" as a small plain label in the POS cell, the hits). The last row is the total of each season. The table sits in its own sideways-scrolling container; POS and NAME stay readable at 390.
- The expiring list and the free-agent table show `endBadge` where they show "UFA" / "RFA" as a word today; a free agent in the pool is UFA. The player page's contract line ends with the `endBadge` and, when he has one, the `clauseBadge`.
- Colours come from the existing tokens (the low / medium / high potential colours); boxes are small, bold, letter-spaced, with a 3px radius. No legend sentence.

- [ ] **Step 1: Write the failing tests**, by name: `a UFA box is red and an RFA box amber` (classes); `clause badges by kind, none for no clause`; `a row has a cell per season, the box in the season after the deal ends, and nothing after` ; `the total row sums each season with dead money in it`; `dead money and kept salary rows are labelled`; `the free-agent table and the expiring list use the boxes`; `the player page's contract line ends with the boxes`; `the season columns scroll inside the table at 390` (the container has `overflow-x: auto` and the page's own scroll width equals its client width in the existing overflow check's style).
- [ ] **Step 2: Run and see them fail. Step 3: Implement. Step 4: Run the page suite, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5: Commit** (`Contracts: season columns and boxes for UFA, RFA and clauses`).

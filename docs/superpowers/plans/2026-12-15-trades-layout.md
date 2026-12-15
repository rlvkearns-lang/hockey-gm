# Trades page, layout A: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Trades page as four tabs (Deal, Offers, Blocks, League) with "+ Add" opening its own full page of a team's players.

**Architecture:** Page only. The worker's trade commands and rules do not change; the Trades view carries a few more facts per player. The tabs and the Add screen are addresses under `#/trades`, each drawn by `tradesPage`; the deal lives in the in-memory draft (`trade-draft.ts`) so it survives a look at another tab, the Add screen or a player.

**Tech Stack:** TypeScript (strict), the page's own `h()` DOM helper, vitest with happy-dom for page tests, Playwright (installed) for a look at 390 and 1280.

**Spec:** `docs/superpowers/specs/2026-12-15-trades-layout-design.md`. Board: `docs/superpowers/design/night/NightTradeA.dc.html`. Read both, and `docs/superpowers/the-point.md`, before any task.

## Global Constraints

- Every word a person reads says "team", never "club". Identifiers in code stay.
- No sentences on the page except a person's words and a rule's own words: labels and numbers.
- A status is a drawn mark (dot, badge, lock, star), not a word, wherever the spec says so; each mark has an `aria-label`.
- The real game shows only what is built: no "Add a team", no pick protections, no contract count.
- No horizontal page scroll at 390 or 1280.
- The Night look: colours and type from `docs/superpowers/design/night/README.md`; potential stars use `potStars` from `apps/game/src/ui/dom.ts`.
- Names of players and prospects are links (`playerLink` / `a.plink`); a row that acts keeps the cover-button pattern of `pressRow`.
- `data-act` hooks that keep their meaning keep their name: `propose`, `accept`, `decline`, `ask`, `moving`, `clear`, `remove`, `keep`, `team`, `take-counter`, `offer-open`, `block-remove`, `find`, `load`, `gm-thread`. `add-mine`, `add-theirs` and `block-add` stay on the "+ Add" buttons (they now open the Add screen).
- No trade rule, value or AI behaviour changes. `packages/league` is touched only if Task 1 needs an export that is missing.
- Tests in `apps/game/src/ui/trades.test.ts` that describe the old layout (which column a section sits in, the list that drops open under a card) may be rewritten for the new layout; the behaviour each one pins (what a button does, what is sent to the worker, what is kept) stays pinned. List every rewritten or removed test in the report with one line of why. No other existing test's bar changes; if one goes red, stop and report.
- No `git stash`, amend, rebase, squash or force-push. Do not push. Leave nothing running.

## Review Focus

- The deal, his last answer and the found offers are still there after a visit to another tab, the Add screen or a player page, at every address the draft answers to; a new game or a load drops them.
- Back from the Add screen without pressing "Add n" adds nothing; Back after pressing it does not add twice and does not reopen the Add screen with stale ticks.
- A late worker reply (deal check, team pick) for a screen he has left changes nothing on the screen he is on, and rewrites no address.
- A row that cannot be added (lock) cannot be ticked by mouse, keyboard or "select all" tricks; a piece already in the deal is not added twice.
- `#/trades/add/theirs` with no team chosen, `#/trades/offer/<gone id>`, and `#/trades/<not a team>` land on a working Deal, not an empty or broken screen.

---

### Task 1: The facts the page needs

**Files:**
- Modify: `apps/game/src/protocol.ts` (types `AssetRow`, `TradeTeam`)
- Modify: `apps/game/src/views-trade.ts` (`assetRow`, `teamAssets`, `tradeTeam`)
- Test: `apps/game/src/views-trade.test.ts`

**Interfaces — Produces:**

```ts
/** A player's facts for the Add table. `wanted`: set on the GM's own players when another team is shown and he would dress in a slot that team needs (`fills`). */
export type RowMan = { pos: string; age: number; ovr: number; potential: { stars: number; locked: boolean; sure: Sure } | null; capHit: number; until: string; gp: number; p: number | null; clause?: 'NTC' | 'NMC'; onBlock?: true; wanted?: true };
export type RowProspect = { pos: string; age: number; potential: { stars: number; locked: boolean; sure: Sure } | null; team: string };
export type AssetRow = { asset: Asset; text: string; sub: string; value: number; blocked?: string; over?: true; man?: RowMan; prospect?: RowProspect };
export type TradeTeam = { /* as now, plus */ record: string };
```

`Sure` is the type `potStars` takes (`apps/game/src/ui/dom.ts`); move or re-export it so `protocol.ts` can name it without importing the DOM file. `potential` is built the same way the Contracts and Free agents views build theirs (same function, same rounding); `until` reads as it does on the Contracts page ("2032"); `p` is null for a goalie; `gp` and `p` are this season's regular-season numbers. `record` is "8-9-2" as the standings write it.

- [ ] **Step 1: failing tests** in `views-trade.test.ts`:
  - `tradesView(st, other)`: every row of `mine.players` and `other.players` has `man` with `pos`, `age`, `ovr`, `capHit`, `until`, `gp`; rows of `prospects` have `prospect`; rows of `picks` have neither.
  - a player with a no-trade clause has `man.clause === 'NTC'`; one without has no `clause` key.
  - a player on his team's block has `man.onBlock === true` (my block for mine, their block for theirs).
  - with `other` set, a player of mine for whom `fills(st, other, p)` is true has `man.wanted === true`, one for whom it is false has no `wanted` key; with no other team no row has `wanted`; no row of the other team has `wanted`.
  - `mine.record` and `other.record` equal the standings' W-L-OTL for those teams.
  - a card's rows (`cardView`) and a counter's row still carry `text`, `sub`, `value` as before (no test of `man` there; it may be present).
- [ ] **Step 2:** run `cd apps/game && npx vitest run src/views-trade.test.ts`; the new tests fail.
- [ ] **Step 3:** implement in `views-trade.ts`. `assetRow` gains the facts; `teamAssets` takes the other team's id (or null) to set `wanted`.
- [ ] **Step 4:** the file's tests pass; `npm run typecheck` (root) is clean.
- [ ] **Step 5:** commit: "Page: the Trades view carries each player's facts".

### Task 2: Tabs

**Files:**
- Modify: `apps/game/src/ui/trades.ts` (the shell, the addresses, the tab bar)
- Create: `apps/game/src/ui/trades-tabs.ts` (Offers, Blocks and League drawn from the page's state)
- Modify: `apps/game/src/trade-draft.ts` (the draft also keeps the last answer and the found offers)
- Modify: `apps/game/index.html` (CSS)
- Test: `apps/game/src/ui/trades.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `type TradeTab = 'deal' | 'offers' | 'blocks' | 'league'`; `tabOf(args: string[]): TradeTab` (`offers`, `blocks`, `league` by `args[0]`; everything else, `add` included for now, is `deal`); the tab bar `nav.tr-tabs` with four `a[data-tab]` (the current one has `aria-current="page"`); `dealHref(draft): string` = the address the draft answers to (`#/trades/offer/<origin>`, `#/trades/<team>` or `#/trades`), used by the Deal tab's link and by every "back to the deal" link. `TradeDraft` gains `ans` and `found` (typed in `trade-draft.ts`; `trades.ts` imports the types from there).

What moves where (spec sections "Offers", "Blocks", "League"): Offers tab = today's "Offers to you" as cards with `Accept`, `Work on it` (`data-act="offer-open"`, goes to `#/trades/offer/<id>`) and `Decline`; Blocks tab = "Your trade block", "Find a trade", "On other blocks" (a block row or a found card's "Load" loads the deal and goes to the Deal); League tab = "Around the league". The Deal tab keeps today's middle column as it is (Task 3 redraws it) plus the two "needs" panels under it for now. The head shows the window (`DEADLINE MAR 5 · 108 DAYS` / `WINDOW CLOSED`) on every tab. The three-column grid goes.

Address rules: only the Deal tab writes the address (`replaceAddress`) and the draft; the other tabs read the draft only to build the Deal link. A command run from Offers (Accept, Decline) or Blocks (block add/remove, Find) redraws that tab; `Accept` of an offer drops a draft that came from that offer.

- [ ] **Step 1: failing tests:** `tabOf` for each address; the tab bar marks the current tab and the Offers tab shows its count; each section is found only on its tab; "Work on it" lands on `#/trades/offer/<id>` with the offer loaded; a block row on Blocks lands on the Deal with the man loaded; a deal built on the Deal tab is still there after `#/trades/offers` → Deal link (pieces, loaded offer, his last answer); the draft's address is not rewritten while Offers, Blocks or League is on screen (a late deal check from the Deal tab included); Accept on the Offers tab sends `answerOffer(id, true)` and the card goes.
- [ ] **Step 2:** run the file; new tests fail.
- [ ] **Step 3:** implement. Keep `tradesPage` the one entry; give the sections what they need as an object (state and commands) rather than moving the closures apart by hand-copying.
- [ ] **Step 4:** `cd apps/game && npx vitest run src/ui/trades.test.ts src/boot.test.ts src/trail.test.ts src/client.test.ts`; typecheck; build (`npm -w apps/game run build:single`) and look at all four tabs at 390 and 1280 in a browser.
- [ ] **Step 5:** commit: "Page: Trades in four tabs".

### Task 3: The Deal

**Files:**
- Create: `apps/game/src/ui/trades-deal.ts` (the Deal tab's drawing)
- Modify: `apps/game/src/ui/trades.ts`, `apps/game/index.html`
- Test: `apps/game/src/ui/trades.test.ts`

**Interfaces:**
- Consumes: `TradeTeam.record`, `AssetRow.man.clause` (Task 1); the page state object and `dealHref` (Task 2).
- Produces: the Deal as the spec's section "Deal" numbers it, in that order, inside `div.tr-deal` (max-width 860 px, centred): `div.tr-card.mine` and `div.tr-card.theirs` (head with logo, name, `span.tr-facts`; rows `li.tr-asset[data-key]`; one `button.tr-add` with `data-act="add-mine"` / `"add-theirs"`); the team picker is the `select[data-act="team"]` in the other card's head with `button[data-act="team-prev"]` and `[data-act="team-next"]` (they step through `v.teams` in its order and wrap); `div.tr-balance` (one bar; `data-give`, `data-get`, `data-diff` stay); `p.tr-problem[data-problem]` with the blocking clause line; `button[data-act="more"]` with `aria-expanded` and `div.tr-more` (kept-salary selects `select[data-act="keep"]`, `[data-kept]`, cap lines, non-blocking clause lines, both teams' needs); `div.tr-gmline` (initials link `a[data-act="gm-thread"]`, his line with its mark); the buttons; the answer box.

Until Task 4, "+ Add" still opens today's list under the card.

- [ ] **Step 1: failing tests:** facts line reads cap space · direction · record for both cards; the NTC badge shows on a row whose man has the clause; prev / next change the team exactly as picking it in the select does (my side stays, theirs goes, the offer link goes) and wrap at the ends; More is closed at first, opens, and is still open after a redraw; the kept-salary select lives inside More and changing it re-checks the deal; a blocking clause shows outside More and a non-blocking one inside; `Who are you moving?` shows only while his side is empty; `Clear` shows only when the deal has a piece; with no team chosen the other card reads "Choose a team" and has no "+ Add"; the GM's line area shows the offer's line for a loaded offer, his answer after a proposal, and no line (name only) before he has spoken.
- [ ] **Step 2:** run; fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** the four test files of Task 2 pass; typecheck; build and look at the Deal at 390 and 1280: empty, with a team, with pieces on both sides, with More open, after a proposal.
- [ ] **Step 5:** commit: "Page: the Deal as two cards and one bar".

### Task 4: The Add screen

**Files:**
- Create: `apps/game/src/ui/trades-add.ts`
- Modify: `apps/game/src/ui/trades.ts` (addresses `#/trades/add/mine|theirs|block`; the lists under the cards and under "Your trade block" go), `apps/game/index.html`
- Test: `apps/game/src/ui/trades-add.test.ts`, `apps/game/src/ui/trades.test.ts`

**Interfaces:**
- Consumes: `AssetRow.man`, `AssetRow.prospect` (Task 1); the draft and `dealHref` (Task 2); the cards' "+ Add" buttons (Task 3).
- Produces: `addScreen(root, opts)` with `opts = { mode: 'mine' | 'theirs' | 'block'; team: TradeTeam; taken: Set<string> /* keys already in the deal or on the block */; backHref: string; onAdd(rows: AssetRow[]): void }`. DOM: `a.tr-back` (reads "Deal" or "Blocks"), `button[data-act="add-go"]` ("Add 2" / "Add 2 to block"; disabled at 0), chips `button[data-chip]` (All, LW, C, RW, LD, RD, G, Prospects, Picks) with `aria-pressed`, `table.tr-addtable` (use `sortableTable` from `apps/game/src/ui/table.ts`, as Contracts and Free agents do; default sort trade value, high first), each row `tr[data-key]` with `input[type=checkbox][data-act="tick"]`; group heads `PROSPECTS`, `PICKS`.

Behaviour (spec section "Add"): the columns and marks as the spec's table; a row with `blocked` shows the lock with the rule's words as its label, is grey and has a disabled tick; a row whose key is in `taken` is ticked, grey and disabled; the green dot is `man.wanted`, the amber dot `man.onBlock`, each with an `aria-label` ("Wanted", "On the block"); `Add n` calls `onAdd` with the ticked rows in table order, and the page then goes to `backHref` with the pieces in the deal (mode `block`: one `tradeBlock(id, true)` per man, then Blocks). The page reaches the Add screen with `app.go`, and returns with the address replaced, so Back from the Deal does not land on the Add screen again. On a phone a row is two lines and "Add n" is pinned to the bottom. `add/theirs` with no team chosen goes to the Deal.

- [ ] **Step 1: failing tests** (`trades-add.test.ts`): rows sorted by value; a chip narrows the rows and Prospects / Picks show only their group; pressing a column head sorts and pressing again reverses; ticking two rows makes the button read "Add 2" and enabled; a blocked row's tick is disabled and its lock's label is the rule's words; a taken row is ticked and disabled and is not passed to `onAdd`; dots and badge appear from `wanted`, `onBlock`, `clause`; potential stars carry the tone; a goalie's P cell is a dash; names are links to the player. In `trades.test.ts`: "+ Add" on my card goes to `#/trades/add/mine`; after ticking two and pressing "Add 2" the address is the deal's and both pieces are in "gives" with their values; Back from the Add screen with ticks and no press leaves the deal as it was; `add/block` sends `tradeBlock` for each ticked man and lands on Blocks; `add/theirs` with no team lands on the Deal; the kept deal survives Deal → Add → player page → Back → Back.
- [ ] **Step 2:** run; fail.
- [ ] **Step 3:** implement; remove `adding`, `blockOpen` and the `.tr-pick` lists and their CSS.
- [ ] **Step 4:** `cd apps/game && npx vitest run` (the whole page suite, about 5 minutes; `growing.test.ts` "a month step under 100 ms" and `boot.test.ts` "Start 2027-28 on the Draft page" are known to flake on a busy machine: re-run them alone before calling them red); typecheck; build and look at the Add screen at 390 and 1280 for my team, another team and the block.
- [ ] **Step 5:** commit: "Page: Add is its own screen".

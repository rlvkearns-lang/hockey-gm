# Talk Page Layout A ("Messages") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Talk page reads like a messages app: a people list with marks, the open talk as bubbles, side by side on a laptop and one at a time on a phone.

**Architecture:** The worker's Talk views gain three small facts (kind, waiting, role). The page (`apps/game/src/ui/talk.ts`) is split into a people column and the open talk, drawn into one frame; CSS decides what a narrow screen shows. No new worker command, no change to the league.

**Tech Stack:** TypeScript, the page's own `h()` DOM helper, vitest + jsdom, CSS in `apps/game/index.html`.

**Spec:** `docs/superpowers/specs/2026-12-15-talk-layout-design.md`. Board: `docs/superpowers/design/night/NightTalkA.dc.html`. Read `docs/superpowers/the-point.md` and the standing rules at the top of `docs/superpowers/specs/notes-screens.md` before making anything a person sees.

## Global Constraints

- The game shows only what is built: scouts and GMs. No person panel, no promises, no "Type your own".
- No sentences on screen except a person's words and a rule's words. Labels and marks only. The word is "team".
- A status is a mark, not a word: unread = blue dot `#7ec4f0`; waiting on you = 3 px accent bar `#e8b84a` on the row's left edge.
- Colours and type are the page's variables (`--raised` #1f2226, `--line`, `--muted`, `--accent`, `--serif` Newsreader, `--sans`, `--mono`). The GM's bubble ground is `#3a3322`.
- Wide is over 900 px (`@media (min-width: 901px)`); narrow is 900 px and under.
- These hooks keep their names (tests and my check scripts use them): `a.talk-row[data-who]`, `.talk-last`, `.thread`, `.thread-head h1`, `.tl[data-msg]`, `.tl-them`, `.tl-me`, `.tl-text`, `.tl-choices button[data-key]`, `.tl-status`, `.tl-cards`, `.tl-men`, `.tl-man`, `p.back a`.
- `askLines`, `writing`, `wordsOf`, the clocks in `ai-voice.ts` and the `put` path are not changed. The writing mark sits inside `.tl-text` as now.
- The trail and back rules (`trail.ts`, `boot.ts`, the thread's back link from the task before this plan) are not changed.
- Nothing may overflow at 390 px. Names and last lines are cut with an ellipsis.
- Existing tests change only where they pin the old look (a count drawn as a number, buttons with class `tb` for choices); each change is listed in the report with one line of why. No other bar moves.

## Review Focus

- A thread whose address names nobody (`#/talk/nobody`): the frame draws the people column and an empty talk, no throw.
- Two letters of one scout both still answerable: each keeps its own rows under its own bubble; pressing one leaves the other.
- A filter is on (GMs) and the open talk is a scout's: the talk stays open; his row is hidden; no row is marked open.
- A wide screen at `#/talk`: the newest conversation is drawn and read once; a redraw (answering a letter) does not read or open another one.
- A 28-letter name and a 200-letter last line at 390 px: one line each, ellipsis, the day and the dot still in view.

---

### Task 1: The facts the list and the thread need

**Files:**
- Modify: `apps/game/src/protocol.ts` (`TalkListView`, `TalkThreadView`)
- Modify: `apps/game/src/views-talk.ts` (`talkListView`, `talkThreadView`)
- Test: `apps/game/src/views-talk.test.ts` (create; build states the way `apps/game/src/worker-trade.test.ts` and `apps/game/src/ui/talk.test.ts` do)

**Interfaces:**
- Produces:
  - `TalkListView.threads[]` gains `kind: 'scout' | 'gm'`, `waiting: boolean`, `role: string`.
  - `TalkThreadView` gains `kind: 'scout' | 'gm'` and `team?: string` (a GM's three letters).
  - `role`: a scout `SCOUT · <place>` with place by region: west `WEST`, ontario `ONT`, quebec `QUE`, usa `USA`, nordic `SWE/FIN`, east `EAST`; the head scout (`any`) is `HEAD SCOUT`; a GM `GM · <three letters>`; an unknown id `''`.
  - `waiting`: true when the thread holds a line the GM can still answer: a line whose view `choices` is not empty and `picked` is null, or an offer card whose state is `open` and not `shut`. It must agree with what `talkThreadView` gives for the same state (compute it from the same functions, not a second rule).
  - `job` stays as it is (the thread head's long words).

- [ ] **Step 1: Write the failing tests** in `views-talk.test.ts`:
  - a new game stepped until a scout has written a letter with choices: his row has `kind: 'scout'`, `waiting: true`, `role` starting `SCOUT · ` (or `HEAD SCOUT`); after `talkAnswer` on that line with its first choice, `waiting` is false unless another of his lines is still answerable (assert against `talkThreadView`: `waiting === lines.some(open)`).
  - a state with an open offer from a GM (use the helper the trade tests use to get one): his row has `kind: 'gm'`, `role: 'GM · ' + team`, `waiting: true`; after the offer is declined, `waiting: false`. His thread has `kind: 'gm'` and `team`.
  - for every row of a mid-season state: `waiting` equals the rule computed from that row's `talkThreadView`.
- [ ] **Step 2: Run** `cd apps/game && npx vitest run src/views-talk.test.ts`. Expected: FAIL (fields missing).
- [ ] **Step 3: Implement** the fields. The thread view already builds each line's `choices` and card states; factor what `waiting` needs out of it so both views use one function.
- [ ] **Step 4: Run** the new file, `src/worker-trade.test.ts`, `src/ui/talk.test.ts`, and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `Page: Talk views say who is waiting on the GM`.

### Task 2: The frame and the people column

**Files:**
- Create: `apps/game/src/ui/talk-people.ts`
- Modify: `apps/game/src/ui/talk.ts` (`talkPage`, `listPage`), `apps/game/index.html` (CSS)
- Test: `apps/game/src/ui/talk-people.test.ts` (create); `apps/game/src/ui/talk.test.ts` where it pins the old list

**Interfaces:**
- Consumes: Task 1's fields.
- Produces:
  - `peopleColumn(app: App, v: TalkListView, open: string | null): HTMLElement` in `talk-people.ts`: `<aside class="talk-people">` with `<h1>Talk</h1>`, the chips `<div class="talk-filter">` (`button[data-kind="all"|"scout"|"gm"]`, `aria-pressed`), and `<ul class="talk-list">`.
  - A row: `<a class="talk-row" data-who href="#/talk/<who>">` with classes `unread`, `waiting`, `open` as they apply; inside: `span.talk-chip` (initials: first letter of the first and of the last word of the name, capitals), `span.talk-name`, `span.talk-role` (the `role`), `span.talk-date`, `span.talk-dot` only when unread (`role="img"`, `aria-label="<n> unread"`), `span.talk-last`.
  - `initials(name: string): string` exported from `talk-people.ts`.
  - The filter is module state `let kind: 'all' | 'scout' | 'gm'`, with `export const forgetFilter = (): void` for tests. Chips are drawn only when both kinds have a row. A press redraws the list only (the open talk is not redrawn).
  - The frame, drawn by `talkPage` for both addresses: `<div class="talk-page [has-talk]">` holding the people column and `<section class="talk-open">`. `has-talk` is set when the address names someone. `threadPage(app, pane, who)` draws into the section (Task 3 restyles it; in this task it draws as it does today).
  - Wide screen at `#/talk`: `const wide = (): boolean => typeof matchMedia === 'function' && matchMedia('(min-width: 901px)').matches`; when wide and there is at least one row, the first row's talk is drawn in the section (and read, as opening it does), its row gets `open`; the address is not changed. When not wide the section stays empty.
  - CSS: wide: `.talk-page { display: grid; grid-template-columns: 290px minmax(0, 1fr); gap: 0 32px; }`, `.talk-people { position: sticky; top: <the page's top bar offset used by other sticky asides>; align-self: start; max-height: calc(100vh - that offset); overflow-y: auto; }`. Narrow: `.talk-page { display: block; }`, `.talk-page.has-talk .talk-people { display: none; }`, `.talk-page:not(.has-talk) .talk-open { display: none; }`. Row: grid with the chip (36 px round, `--raised` ground, mono 12 px) at the left, name and role on one line (role mono 10 px capitals, `--muted`), the day at the right (mono 11 px), the last line under them in serif 15 px `--muted` (`.unread .talk-last` in `--text`), one line each with `overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0`. `.talk-row.waiting { box-shadow: inset 3px 0 0 var(--accent); }`. `.talk-row.open { background: var(--raised); }` (wide only). `.talk-dot { width: 8px; height: 8px; border-radius: 50%; background: #7ec4f0; }`. Chips styled as the page's other filter chips.

- [ ] **Step 1: Write the failing tests** in `talk-people.test.ts` (jsdom, a fake `app.client.get`, the style of `talk.test.ts`):
  - `initials('Pavel Hruby') === 'PH'`, `initials('Jean-Luc St. Pierre') === 'JP'`, `initials('Cher') === 'C'`.
  - a list of one scout (unread 2, waiting) and one GM (read): two rows; the scout's row has `.unread`, `.waiting`, a `.talk-dot` with `aria-label` `2 unread` and no digit as text; the GM's row has none of them and `.talk-role` text `GM · CGY`.
  - chips: with both kinds three buttons; press `gm`: only the GM's row is in the list, `aria-pressed="true"` on it; a list of scouts only: no `.talk-filter`.
  - the frame: at `#/talk/<who>` the root holds `.talk-page.has-talk` with both `.talk-people` and `.talk-open .thread`; the open row has `.open`; at `#/talk/nobody` no throw, `.talk-open` has no `.tl`.
  - wide: with `matchMedia` stubbed to match, `#/talk` draws the first row's thread, calls `talkRead` once with his id, and the address is still `#/talk`; with no `matchMedia` the section is empty and `talkRead` is not called.
  - a filter of `gm` while a scout's talk is open: `.talk-open .thread` is still there, no row has `.open`.
- [ ] **Step 2: Run** `cd apps/game && npx vitest run src/ui/talk-people.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `talk-people.ts`, the frame in `talk.ts`, the CSS.
- [ ] **Step 4: Run** `npx vitest run src/ui/talk-people.test.ts src/ui/talk.test.ts src/ui/talk-back.test.ts src/ui/talk-trail.test.ts src/ui/talk-wave.test.ts src/ui/voice-wait.test.ts src/boot.test.ts` and `npm run typecheck`. Update only tests that pin the old list (the unread count as text; the list being the root's only child); list them in the report.
- [ ] **Step 5: Look at it.** `npm -w apps/game run build:single`, open `apps/game/dist-single/index.html` with Playwright at 1280x900 and 390x844 on a game stepped to December (a save from `apps/game` tests or a new game stepped with the page's own buttons), screenshot `#/talk` and one thread at both widths, look at the pictures, fix what is wrong (overflow, a cut day, a hidden dot).
- [ ] **Step 6: Commit** `Page: Talk is a people column and the open talk`.

### Task 3: The open talk as bubbles

**Files:**
- Modify: `apps/game/src/ui/talk.ts` (`threadPage`), `apps/game/index.html` (CSS)
- Test: `apps/game/src/ui/talk-thread.test.ts` (create); `apps/game/src/ui/talk.test.ts` where it pins the old thread

**Interfaces:**
- Consumes: `TalkThreadView.kind`, `team`; `initials` from `talk-people.ts`.
- Produces (inside `.talk-open`):
  - Head `<div class="thread-head">`: `p.back` with the back link (as today; shown on narrow screens, and on wide screens only when it does not point at `#/talk`: class `to-talk` on the `p` when it does, hidden by CSS when wide), `span.talk-chip`, `h1` (a GM: `<a href="#/trades/<TEAM>">name</a>`; a scout: text), `div.thread-job` (mono capitals).
  - Day lines: before a `.tl` whose `date` differs from the line before it (and before the first), `<div class="tl-day">` with the date in capitals. The old `.tl-date` inside each line goes.
  - A line: `.tl.tl-them|.tl-me[data-msg]` holding `.tl-said` (the bubble: the yes/no mark, then `.tl-text`), then `a.plink.tl-man` or `span.tl-man` under it, then `.tl-cards`, `.tl-men`, `.tl-choices`.
  - The things to say: `.tl-choices` is a list of full-width `button.tl-say[data-key]` (not `.tb`), then `.tl-status`. Behaviour as today (disabled while answering, a refusal's words in `.tl-status`).
  - CSS: `.thread { max-width: 640px; gap: 10px; }`; `.tl-said { max-width: 78%; padding: 10px 14px; border-radius: 14px; }`; `.tl-them .tl-said { background: var(--raised); font: 400 17px/1.45 var(--serif); }`; `.tl-me { align-items: flex-end; }`, `.tl-me .tl-said { background: #3a3322; font: 400 15px/1.45 var(--sans); }`; `.tl-day { align-self: center; margin: 14px 0 4px; font: 500 11px/1 var(--mono); letter-spacing: .08em; color: var(--muted); }`; `.tl-man { font: 500 11px/1.4 var(--mono); }`; `.tl-cards`, `.tl-men`, `.tl-choices` at the column's full width; `.tl-say { display: block; width: 100%; text-align: left; padding: 12px 14px; background: none; border: 0; border-top: 1px solid var(--line); color: var(--text); font: 500 15px/1.3 var(--sans); }`, the last one also `border-bottom`, `:hover` `var(--hover)`, `:disabled` 0.5 opacity; the writing mark keeps its own style inside the bubble.

- [ ] **Step 1: Write the failing tests** in `talk-thread.test.ts`:
  - three lines dated `Nov 1`, `Nov 1`, `Nov 17`: two `.tl-day` (`NOV 1`, `NOV 17`), in the right places; no `.tl-date`.
  - a scout's letter with two choices: `.tl-choices` holds two `button.tl-say` with the labels; pressing one calls `talkAnswer(id, key)` once, the button is disabled while it waits; a refusal's words land in `.tl-status` and the rows stay.
  - two answerable letters in one thread: each `.tl` has its own rows; after answering the first (the fake view then gives it `picked`), the second still has its rows.
  - a GM's thread: `h1 a` has `href` `#/trades/CGY`; `.thread-job` is the job; a scout's `h1` has no link.
  - the head's chip has the initials.
  - a line with `ai` and a host that never answers: `.tl-text` holds `.voice-wait` inside the bubble; when the answer comes the words replace it (reuse the fake host of `voice-wait.test.ts`).
  - the back link: at `#/talk/<who>` opened from the list the `p.back` has class `to-talk`; opened from a prospect page (the setup `talk-back.test.ts` uses) it does not.
- [ ] **Step 2: Run** `cd apps/game && npx vitest run src/ui/talk-thread.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the whole page suite once (`cd apps/game && npx vitest run`), `npm run typecheck`. Update only tests that pin the old thread look (`.tb` choices, `.tl-date`); list them in the report.
- [ ] **Step 5: Look at it** as in Task 2 Step 5: a scout's thread with a letter to answer, a GM's thread with an offer card, at 1280x900 and 390x844; also the writing mark in a bubble (a fake host that never answers is enough). Fix what is wrong.
- [ ] **Step 6: Commit** `Page: the open talk is bubbles, days and rows to say`.

---

### Task 4: asking a scout gets an answer, not his letter again (added 2026-12-15)

**Spec:** the section "Asking a scout, and hearing the same thing back" in `docs/superpowers/specs/notes-league.md` (the owner's words and the four rules).

**Files:**
- Modify: `packages/league/src/scout-letters.ts` (`askScoutAbout`), `packages/league/src/scout-bits.ts` (new banks), `packages/league/src/scout-draft.ts` (export the in-range helper from Task 15 of the trades plan), `apps/game/src/ai-voice.ts` (the prompt for a `reply`), `apps/game/src/views-talk.ts` / `views-prospects.ts` (facts for the prompt).
- Test: `packages/league/test/scout-letters.test.ts`, `apps/game/src/ai-voice.test.ts`.

**Interfaces:**
- Consumes: the in-range test of the draft (`rangeOf` in `scout-draft.ts`), `earlier(st, scout, prospect)` in `scout-letters.ts`.
- Produces: `Message.here?: 'take' | 'early' | 'wait'` on a `reply` given while the draft is open; `Message.ahead?: { id: string; name: string }` (the man he would take first).

**Steps (each with its failing test first):**
- [ ] A `reply` never holds a sentence the same scout already said about the same man (compare sentence by sentence, lower case). When nothing is left, the text is one line of a new bank `BITS.asked.nothing` (at least 10 lines, no numbers).
- [ ] While a draft is open and the GM's team has a pick still to make: the reply leads with a line of new banks `BITS.asked.here.take` / `.early` / `.wait` (at least 10 lines each; `wait` only when a later pick of the GM's has the man in range), and, when the scout's own best man still on the board is another man, a line of `BITS.asked.here.ahead` with `{other}` his last name.
- [ ] The AI prompt for a `reply`: the earlier lines come under "You have already told him this. Do not say it again:", and the draft facts above are given as plain facts (take here / early / wait for the next pick; the man he would take first).
- [ ] 'Already asked' stays as it is.
- [ ] Commit: `League: asked about a man, a scout answers the question`, then `Page: the AI answers the question asked`.

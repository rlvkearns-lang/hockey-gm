# Every team on the draft clock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every pick of the draft is on a clock: a computer team takes part of its three minutes before its pick is announced, and while the GM waits his scouts tell him who is still there and who just went.

**Architecture:** The league gives a pure, seeded answer to "how long does this team take with this pick" and writes two new kinds of scout line (a kid still there as his pick comes near; a kid gone just before it). The page owns real time: one ticker, already running for the GM's own clock, now also counts a computer team's wait and then asks the worker for that one pick. One setting for the pace. Nothing here changes who is picked.

**Tech Stack:** TypeScript strict, ESM, vitest; `packages/league` (rules), `apps/game` (worker, views, pages).

**Spec:** `docs/superpowers/specs/2026-12-14-communication-design.md`, section 2, the bullet "Every team is on the clock", and "The pace" in section 1 ("A kid your scout wanted goes two picks before yours"). The owner, 2026-12-14: "every team also has a timer for the draft by the way". Notes: `docs/superpowers/specs/notes-screens.md` lines 162 to 205. Read `docs/superpowers/the-point.md` first.

## Global Constraints

- The owner's bar: `docs/superpowers/the-point.md`. People, not menus. Likely, not always. Nobody says a thing the game does not know.
- League code draws nothing from the clock or `Math.random`; every draw is `streamOf(seed, id, label)` or a hash of named parts. Real time (`Date.now`, timers) lives only in page code.
- Who is picked does not change: the same save drafts the same players at any pace. `packages/league/test/draft.test.ts` is not edited and its pins pass. A league without talk plays byte for byte as before.
- No save version change. The pace setting is the page's (`localStorage`), not the save's.
- The GM's own clock keeps its numbers: 3:00 a pick, a time out adds 5:00, three time outs a draft (`DRAFT_CLOCK` in `apps/game/src/draft-clock.ts`).
- Every word a person reads says "team", never "club". No sentence on a screen that explains the screen: labels, marks, numbers; the only sentences are a person's.
- A status is a mark before it is a word. Screens may scroll; nothing scrolls sideways at 390 wide.
- The AI's text only ever through Task 4's existing asking path (`askLines`), set with `textContent`.
- Scouts speak only when the GM is making his own picks (auto draft off), as ruled in the Talk plan (T.14).

## Review Focus

1. The GM leaves the Draft page (or the tab) while a computer team is on the clock: picks keep coming at their pace on any page, never two requests at once, and the top bar shows the draft is moving.
2. A reload in the middle of a wait: the draft is where it was, the wait for the team on the clock starts again, nothing is picked twice.
3. "Sim to my pick" or "Next pick" pressed during a wait: the wait is dropped at once and no late timer fires a second pick.
4. The GM's pick comes up while he is on another page: his own 3:00 starts as it does today and the staff pick at 0:00.
5. Pace "At the click": exactly today's behaviour, no timer, no wait.

## File map

- `packages/league/src/draft-wait.ts` (new): how long a computer team takes with a pick.
- `packages/league/src/scout-draft.ts`, `scout-bits.ts`, `talk.ts`, `tuning.ts`, `draft.ts`, `index.ts`: the two new lines while he waits.
- `apps/game/src/draft-clock.ts`, `ui/draft-clock.ts`, `ui/draft.ts`, `views-draft.ts`, `protocol.ts`, `worker.ts`, `ui/talk.ts`, `views-talk.ts`, `index.html`: every team's clock, the pace, the band while he waits.

---

### Task 1: How long a team takes (league)

**Files:**
- Create: `packages/league/src/draft-wait.ts`, `packages/league/test/draft-wait.test.ts`
- Modify: `packages/league/src/tuning.ts`, `packages/league/src/index.ts`

**Interfaces:**
- Produces: `pickWait(seed: number, year: number, overall: number, round: number): { seconds: number; timeout: boolean }` and `TUNING.draftClock`.

```ts
// tuning.ts
draftClock: {
  /** Real seconds a computer team waits before its pick, by round: [low, high], drawn evenly. */
  wait: { first: [10, 28], early: [5, 14], late: [3, 8] },   // round 1; rounds 2 and 3; rounds 4 to 7
  /** Now and then a long one: the wait times `factor`, never over `max`. */
  long: { chance: 0.08, factor: 2.5, max: 70 },
  /** A team's time out: only in the first `rounds` rounds; adds `extra` seconds to the wait. */
  timeout: { chance: 0.03, rounds: 2, extra: 20 },
  /** Pace "Quick": every wait times this, never under `quickMin` seconds. */
  quick: 0.25, quickMin: 1,
},
```

- [ ] **Step 1: Tests first** (`draft-wait.test.ts`): the same four arguments give the same answer; over picks 1 to 224 of ten seeds every wait is a whole number inside its round's band unless long or a time out, and never over `long.max + timeout.extra`; round 1's mean is above rounds 2 and 3's, which is above the late rounds'; between 4% and 13% are long; a time out never comes after round `timeout.rounds` and comes in 1% to 6% of the picks of those rounds; the mean live draft (224 picks) takes between 20 and 40 minutes.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Implement `pickWait`** with one stream, `streamOf(seed, `${year}|${overall}`, 'draft:wait')`, three draws in a fixed order (the wait, long, time out). Export it and nothing else new from the index.
- [ ] **Step 4: `cd packages/league && npx vitest run` passes; `npm run typecheck` clean.**
- [ ] **Step 5: Commit.**

### Task 2: The scouts while he waits (league)

**Files:**
- Modify: `packages/league/src/scout-draft.ts`, `scout-bits.ts`, `talk.ts` (the two kinds), `tuning.ts`, `draft.ts` (one call), tests in `packages/league/test/scout-draft.test.ts` or a new `scout-wait.test.ts`

**Interfaces:**
- Consumes: `afterPick`, `draftVoices`, `wroteOf`, `lineOf`, the `k` stamp, `say` (Talk plan).
- Produces: message kinds `'near'` and `'gone'` (added to `Message['kind']`); `TUNING.talk.draft.wait = { near: 3, says: { must: 0.8, for: 0.3 }, gone: { must: 0.85, for: 0.35 }, perPick: 1 }`; no new export beyond the kinds.

**Rules:**
- Both lines are written inside `afterPick` for a pick made by another team, only in a league with talk, only with auto draft off, only while the GM still has a pick to make in this draft.
- **Gone.** The man just taken is one a scout was `must` or `for` on (his last letter with a feeling; thin lines do not count). For a `must` man: at any point before the GM's next pick. For a `for` man: only when the GM's next pick is within `wait.near` picks. He says so when his draw is under `gone.must` / `gone.for` times his talk factor (at most 1). Bank `gone`: lines of loss said plainly, in his voice, naming the kid and, in some, the team that took him ("There goes {last}.", "{team} got {last}. That one hurts.", "Well. {last}'s gone."). Nothing that blames the GM: he had no pick.
- **Near.** After another team's pick, when the GM's next pick is 1 to `wait.near` picks away and a man a scout is `must` or `for` on is still on the board (a `for` man only within `draft.reach` places of the top of our board among the men left): he says it when his draw is under `says.must` / `says.for` times his talk factor. Bank `near`, with a slot for how many picks are left before the GM's as a word ("one", "two", "three"): "{last}'s still there. {n} more." Once a man a scout per GM pick (the `k` stamp holds the GM's pick's overall).
- At most `wait.perPick` new line after any one pick by another team, the strongest feeling first, `gone` before `near`.
- A `near` line said for a man counts as one of the earlier times he has been brought up, so the on-the-clock voice that follows (`draftVoices`) fades by `draft.again` as it already does and never repeats the same sentence (the bank's no-line-twice rule covers the whole draft).
- Each line stores `k` so the AI can be asked while that draft is open, and the prospect's id and name, like a `draft` line.
- Memory: a `gone` line on a `must` man adds nothing to his standing with the GM (the GM passed on nobody).

- [ ] **Step 1: Tests first**: a planted must man taken by another team two picks before the GM's gives one `gone` line from that scout and none from the others; a `for` man taken ten picks before the GM's gives none; a must man still there with the GM three picks away gives a `near` line with "three", none at four away; never two new lines after one pick; no line with auto on, in a league without talk, or after the GM's last pick; over six seeds with the GM picking, between 0.5 and 4 such lines a draft on average and no bank sentence twice in one draft; `draft.test.ts` pins pass unedited; picks with talk equal picks without.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Build it.** Streams `talk:gone` and `talk:near`, keyed by scout and pick.
- [ ] **Step 4: League suite and typecheck pass. Print two drafts (seeds 5 and 9) with the GM picking and put every scout line of each, in order, in the report.**
- [ ] **Step 5: Commit.**

### Task 3: Every team's clock and the pace (page)

**Files:**
- Modify: `apps/game/src/draft-clock.ts` (pace, the rival clock's memory), `ui/draft-clock.ts` (the ticker), `ui/draft.ts` (band, pace control), `views-draft.ts`, `protocol.ts`, `worker.ts`, `index.html`; tests beside them

**Interfaces:**
- Consumes: `pickWait` (Task 1); `draftSim(.., 'next')` through the existing `draftSim` request.
- Produces: `DraftDayView.wait: { seconds: number; timeout: boolean } | null` (for the pick on the clock when it is another team's, else null); in `draft-clock.ts`: `type Pace = 'live' | 'quick' | 'click'`, `pace(): Pace`, `setPace(p: Pace): void` (`localStorage` key `hgm-draft-pace`, default `'live'`), `waitSeconds(wait: { seconds: number; timeout: boolean }, p: Pace): number | null` (null for `'click'`).

**Rules:**
- With pace Live or Quick, auto draft off, the draft open and begun (the GM has opened the Draft page since the lottery, as his own clock already requires before pick 1): a computer team on the clock gets a running clock in the band, counting down from 3:00 in real seconds. When `waitSeconds` have passed the page sends the one-pick request, the pick shows as it does today, and the next team comes on the clock. A team that takes a time out shows a small "Time out" mark beside its clock and its clock gains 5:00 at that moment (after a third of its wait).
- One ticker (the existing one). One request at a time (`firing`). The wait belongs to a pick (`year`, `overall`); a reply that moves the draft on drops it. "Next pick" and "Sim to my pick" drop it at once.
- It runs on every page. The top bar's Draft step link, while another team is on the clock, shows the team's code and its clock (" · COL 2:41"); for the GM's own pick it shows what it shows today.
- A hidden tab: the wait is measured against the wall clock, so on coming back the picks that were due are made one at a time, each drawn, without a burst of requests in one tick (at most one request a tick).
- The pace control: three small buttons in the band, "Live", "Quick", "At the click", the chosen one marked. "At the click" is today's behaviour exactly: no clock for other teams, no timer.
- The GM's pick: unchanged (3:00, time outs, the staff at 0:00).
- "Sim to end" and auto draft: unchanged, no waits.

- [ ] **Step 1: Tests first** (fake timers, the existing clock tests' pattern): `waitSeconds` for the three paces; a rival on the clock makes one request after its wait and not before; no request while one is in flight; "Next pick" during a wait makes exactly one pick; pace "At the click" makes no request by itself; the GM's pick starts his own clock and no rival timer; a time out shows the mark and adds 300 seconds to the shown clock; after a hidden stretch of ten waits the picks are made one a tick; a reload (module state reset) starts the wait again and picks nothing twice; the bar shows the team and clock; a new game or a load clears a running wait; no `club` word.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Build it.**
- [ ] **Step 4: `cd apps/game && npx vitest run` (whole suite), `npm run typecheck`, `npm -w apps/game run build:single` pass. Screenshots at 1280 and 390: another team on the clock (band and bar), a team in a time out, the pace control.**
- [ ] **Step 5: Commit.**

### Task 4: The band while he waits (page)

**Files:**
- Modify: `apps/game/src/views-draft.ts`, `ui/draft.ts`, `views-talk.ts`, `ui/talk.ts`, `ai-voice.ts`, `protocol.ts`; tests beside them

**Interfaces:**
- Consumes: the `'near'` and `'gone'` lines (Task 2); `askLines`, `putWords`, `talkHeard` (Talk plan).
- Produces: `DraftDayView.waiting: DraftDayView['voices']` (the `near` and `gone` lines made since the GM's last pick, newest first, at most 3).

**Rules:**
- While another team is on the clock the band shows the waiting lines where the GM's voices go on his own pick: the scout's name small, his words, the kid's name the link inside the words (`putWords`). Nothing is drawn when nobody has spoken. When the GM comes on the clock the on-the-clock voices take the band and the waiting lines leave it.
- A line painted in the band is heard (`talkHeard`), as a voice is.
- In Talk these lines read like `draft` lines ("Draft {year}" in place of a date). The AI is asked for them with the draft frame; for a `gone` line the frame's second sentence is `A player you wanted has just been taken by another team.` and for a `near` line `Your team picks soon and a player you want is still there.`
- A `gone` line's kid can no longer be drafted: his name still opens his panel.

- [ ] **Step 1: Tests first**: the view carries only lines made since the GM's last pick; the band draws them while a rival is on the clock and swaps to the voices on his pick; a painted line is sent as heard once; the prompts carry the two sentences; Talk shows "Draft {year}" for both kinds; no `club` word.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Build it.**
- [ ] **Step 4: Both suites, typecheck and the single-file build pass. Screenshots at 1280 and 390 of the band with a `gone` line and with a `near` line (plant them in a save if a played draft gives none).**
- [ ] **Step 5: Commit.**

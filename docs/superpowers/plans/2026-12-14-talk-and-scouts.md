# Talk, memory and the scouts' storyline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People reach the GM, both sides remember, and later things call back: a Talk page with a thread per person, and the scouts as the first people on it (a letter after a trip, a second letter when he has seen more, a voice at the draft, a memory of what the GM did, a record of his calls).

**Architecture:** The league package keeps one small optional part of the save, `talk` (messages, each person's memory, each scout's calls), written only by pure functions that return a new state. A message stores its built-in words when it is made; the AI's words are stored on the message when they arrive. The page gets a Talk page, an unread number, and one way to ask the AI for any message. Nothing here changes a ranking, a pick by a computer team or a simulated result.

**Tech Stack:** TypeScript strict, ESM, vitest; `packages/league` (rules and save), `apps/game` (worker, views, pages).

**Spec:** `docs/superpowers/specs/2026-12-14-communication-design.md`, sections 1 and 2 (the base without the pace hand-off; the scouts without the draft clock for other teams). Read `docs/superpowers/the-point.md` first.

This is the first of four plans for the design. Not in this plan: every team on the draft clock; the other GMs and the hand-off to the assistant GM (they need the trade engine's offers); the league reacts (posters, breaking news).

## Global Constraints

- The owner's bar: `docs/superpowers/the-point.md`. People, not menus. Human, not a caricature. A person reacting, not a card read back. Likely, not always. True to the game: nobody says a thing the game does not know.
- League code draws nothing from the clock or `Math.random`; every draw is `streamOf(seed, id, label)` or a hash of named parts. The same save gives the same messages.
- `talk` is an optional field. A league made without `{ talk: true }` has none and plays byte for byte as before. `packages/league/test/draft.test.ts` is not edited and its pins pass.
- No save version change. An old save with scouts gets an empty `talk` on loading.
- Every word a person reads says "team", never "club". No sentence on a screen that explains the screen: labels, marks, numbers; the only sentences are a person's.
- The AI's text is cleaned with the league's `clean`, capped at `SAID_MAX`, and only ever set with `textContent`.
- Rankings, boards, computer teams' picks and `TUNING.scouting.gem` do not change.
- A status is a mark before it is a word (a dot for unread, a box for a call that came good or went bad).

## Review Focus

1. An old save (version 60 or 61, no `talk`): loads, Talk shows no threads, the next month step writes the first letters, nothing throws.
2. A kid a scout wrote about is drafted, traded as rights, or leaves the class: his earlier letters still read (the name is stored on the message), links to a man who is gone are plain text, no letter is written about a picked man.
3. A long save: after three seasons `talk` stays under its size bar and the oldest messages have been dropped without breaking a thread or a count.
4. The AI answers late, for a message whose thread is no longer open, or after the kid's facts moved: the text lands on its own message only; a message whose facts have moved is not asked.
5. A month in which nobody has anything worth writing: no letter is made up to fill it.

## File map

- `packages/league/src/talk.ts` (new): the `talk` state, messages, memory, reading and marking.
- `packages/league/src/scout-letters.ts` (new): a scout's letter after a month, the second letter, asking a scout, answering a letter.
- `packages/league/src/scout-draft.ts` (new): the draft-day voice, what he remembers of the pick, his calls.
- `packages/league/src/scout-bits.ts`: small new banks (`again`, `asked`, `draft`, `after`).
- `packages/league/src/{types,tuning,save,season,draft,index}.ts`: the field, the numbers, loading, the two hooks, exports.
- `apps/game/src/{protocol,client,worker}.ts`, `views-talk.ts` (new), `ui/talk.ts` (new), `ui/nav.ts`, `boot.ts`, `ai-voice.ts`, `ui/prospect-panel.ts`, `ui/draft.ts`, `ui/staff.ts`, `views-staff.ts`, `index.html`.

---

### Task 1: The talk state, messages and memory (league)

**Files:**
- Create: `packages/league/src/talk.ts`, `packages/league/test/talk.test.ts`
- Modify: `packages/league/src/types.ts`, `tuning.ts`, `save.ts`, `index.ts`, and `newLeague`'s options where `market` is read

**Interfaces (produces):**

```ts
export type PersonId = string;                       // 'scout1' … 'scout7' in this plan
export type MsgKind = 'trip' | 'again' | 'asked' | 'reply' | 'draft' | 'after' | 'me';
export type Choice = { key: string; label: string };
export type Message = {
  id: number; date: string;                          // the calendar date it was sent, ISO
  who: PersonId; from: 'them' | 'me'; kind: MsgKind;
  prospect?: { id: string; name: string };           // the name is kept so the line reads after he is gone
  feeling?: Feeling;                                 // how he felt when he wrote it
  text: string;                                      // the built-in words, fixed when made
  k?: string;                                        // the key of the facts it was written from (a scout's: `saidKey`)
  ai?: string;                                       // the AI's words once given
  choices?: Choice[]; picked?: string;               // what the GM may answer; what he did
  read?: true;
};
export type MemoKind = 'heard' | 'sentBack' | 'tookHis' | 'passedHis' | 'tookHisBust' | 'asked';
export type Memo = { date: string; what: MemoKind; about?: string; weight: number };
export type Call = { scout: PersonId; prospect: string; name: string; feeling: Feeling; date: string; pick: { year: number; round: number; overall: number; team: string } };
export type TalkState = { next: number; messages: Message[]; memory: Record<PersonId, Memo[]>; calls: Call[] };

export function emptyTalk(): TalkState
export function withTalk(st: LeagueState): LeagueState                    // adds an empty `talk` when the league has scouts and no `talk`
export function say(st: LeagueState, m: Omit<Message, 'id' | 'date'>): LeagueState      // date = today's; drops the oldest past the cap
export function threadOf(st: LeagueState, who: PersonId): Message[]       // oldest first
export function threads(st: LeagueState): { who: PersonId; last: Message; unread: number }[]   // newest thread first
export function unreadCount(st: LeagueState): number
export function markRead(st: LeagueState, who: PersonId): LeagueState
export function keepAi(st: LeagueState, id: number, k: string, text: string): LeagueState   // cleaned; only when the message exists, has that `k` and no `ai`
export function remember(st: LeagueState, who: PersonId, memo: Omit<Memo, 'date'>): LeagueState
export function standingWith(st: LeagueState, who: PersonId): number      // the sum of his memos' weights, each faded by its age; about -1 … 1
export function earlier(st: LeagueState, who: PersonId, prospectId: string): Message[]   // his messages about that man, oldest first
export function todayOf(st: LeagueState): string                          // the calendar date of `st.day` (in the summer: the summer's date)
```

`LeagueState.talk?: TalkState`. `newLeague(..., { talk: true })` makes it (needs prospects and scouts). `TUNING.talk = { cap: 400, memos: 40, calls: 400, fade: { halfDays: 240 }, weights: { heard: 0.1, sentBack: 0.15, tookHis: 0.5, passedHis: -0.3, tookHisBust: -0.4, asked: 0.05 } }`.

- [ ] **Step 1: Tests first** (`talk.test.ts`): `say` gives ids 1, 2, 3 and today's date; the cap drops the oldest and `threads` still counts right; `threads` is newest thread first with the right unread numbers; `markRead` clears one person only; `keepAi` stores cleaned text once, refuses another `k`, an unknown id and a second text; `standingWith` is 0 with no memos, about `0.5` the day after `tookHis`, about half of it `halfDays` later, and a person keeps at most `memos` memos (the oldest go); `withTalk` adds an empty state to a league with scouts and leaves one without scouts alone; a league made without `{ talk: true }` has no `talk` and its JSON equals one made before this task (same seed); a save with `talk` round-trips through `saveToJson` / `loadFromJson`; a damaged `talk` (messages not an array) throws `damaged save: talk`.
- [ ] **Step 2: Run them; they fail for want of `talk.ts`.**
- [ ] **Step 3: Write `talk.ts`, the type, the tuning, `withTalk` in the load chain (after `withScouts`), the `talk` option, the exports.**
- [ ] **Step 4: `cd packages/league && npx vitest run test/talk.test.ts test/draft.test.ts test/real.test.ts` all pass; `draft.test.ts` unedited.**
- [ ] **Step 5: Commit.**

### Task 2: A scout writes after a trip, and writes again (league)

**Files:**
- Create: `packages/league/src/scout-letters.ts`, `packages/league/test/scout-letters.test.ts`
- Modify: `packages/league/src/scout-bits.ts` (banks `again`, `asked`), `season.ts` (`growStep`, after `scoutMonth`), `tuning.ts`, `index.ts`

**Interfaces:**
- Consumes: `say`, `earlier`, `remember`, `standingWith` (Task 1); `report`, `noteInput`, `note`, `saidKey`, `personasOf`, `sendScout`, `tripScout` (existing).
- Produces:

```ts
/** After a month step: the letters the scouts write. `before` is the viewings table as it stood before `scoutMonth` ran. */
export function scoutLetters(st: LeagueState, before: Record<string, number[]> | undefined): LeagueState
/** The GM asks the scout who knows a man best what he makes of him. Throws 'Nobody has seen him' / 'Already asked today'. */
export function askScoutAbout(st: LeagueState, prospectId: string): LeagueState
/** The GM answers a letter: 'again' sends that scout back (as `sendScout` does) or 'noted'. Throws 'No such message' / 'Already answered'. */
export function answerLetter(st: LeagueState, messageId: number, key: 'again' | 'noted'): LeagueState
```

**Rules:**
- Who may be written about: a man of the coming class who is not picked, whom this scout watched this month (his own column of `viewings` rose against `before`), and for whom he is the report's lead scout with enough views for a word.
- A scout writes about at most two men a month, usually one, some months none. Each candidate gets a score = `feel[feeling]` x `talkFactor[persona.talk]` x `(1 + listen x standingWith)` x (2 if the GM sent him to see this man) x (`repeat` if he has written about him before and nothing moved). He writes about the top one when a draw from `streamOf(seed, `${season}:${month}:${scout.id}`, 'talk:letter')` is under its score (capped at 1), and about the second with the same draw x `second`. A man the GM sent him to see is always reported on when he has seen the games (`kind: 'trip'`, even when he has little to say: then the words are a short "not much to tell you" from the `asked` bank's `thin` lines).
- `TUNING.talk.letter = { feel: { must: 0.9, bust: 0.6, for: 0.45, against: 0.3, fine: 0.12 }, talkFactor: [0.75, 1, 1.3], listen: 0.3, repeat: 0.15, second: 0.35 }`.
- The words of a first letter (`kind: 'trip'`): the scout's note for that man (the same function the panel uses, so the two never disagree), built with the man's `speaks` gate lifted. `feeling`, `k = saidKey(report)`, `prospect { id, name }`, `choices: [{ key: 'again', label: 'See him again' }, { key: 'noted', label: 'Noted' }]` (no `again` when a trip to him is already waiting).
- It builds (`kind: 'again'`): he has written about this man before and since then his feeling moved, or his sureness rose, or he has seen him at least three more times. The words open with one `again` piece by what moved (`surer`, `cooler`, `same`: "Saw him twice more.", "I'm past liking him.", "I've cooled on him some.") and then the note. A scout does not write `again` about a man twice in a row with nothing moved (that is what `repeat` is for).
- Asked (`askScoutAbout`): a `me` message ("What do you make of {last}?") then his `reply`: the note with one more finding than his talk allows and the colleague line when there is one; a man he has seen fewer than `minViews` times gets a `thin` line ("Only seen him the once. Ask me again after I've been back."). One ask a man a day. Memo `asked`.
- Answering: `again` calls `sendScout` for that man (potential focus left as it is), adds a short `me` message ("Go back and see him.") and memo `sentBack`; `noted` adds memo `heard`. Either sets `picked`.
- No letter about a picked man, a real prospect with no report, or a man out of the class.

- [ ] **Step 1: Tests first** (`scout-letters.test.ts`, a league with `{ talk: true }`, real file, two seeds, simulated to February with `simUntil`): every letter's `text` equals what `note()` gives for that man and scout on that day (for `again`, after its opening piece); over the season each scout writes between 2 and 14 letters and at least one scout wrote none in some month; `must` men seen that month are written about in at least 70% of cases and `fine` men in under 25%; no scout wrote about more than two men in one month; a man the GM sent a scout to see gets a `trip` letter the month the games are seen; an `again` letter exists only where feeling, sureness or three more views moved, and its first sentence is from the `again` bank; no letter's man is picked; `askScoutAbout` gives a `me` and a `reply`, refuses a second ask the same day and a man nobody has seen; `answerLetter('again')` puts the man in `sent` and a second answer throws; the same seed gives the same letters; a league without `talk` is unchanged by `growStep` (JSON equal to before this task).
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Write the banks (twelve `again` pieces: four each for surer, cooler, same; eight `thin` lines; each a thing a person says, read against the rules in the scout-note plan's piece rules), `scout-letters.ts`, the call in `growStep`, the tuning.**
- [ ] **Step 4: `npx vitest run test/scout-letters.test.ts test/talk.test.ts test/trip.test.ts test/draft.test.ts` pass. Print one scout's whole thread from November to April into the report and read it from the top: it should read as one man's season with a few kids, not as a list.**
- [ ] **Step 5: Commit.**

### Task 3: The draft: he speaks up, he remembers, his calls are kept (league)

**Files:**
- Create: `packages/league/src/scout-draft.ts`, `packages/league/test/scout-draft.test.ts`
- Modify: `packages/league/src/scout-bits.ts` (banks `draft`, `after`), `draft.ts` (two calls), `tuning.ts`, `index.ts`

**Interfaces:**
- Consumes: Task 1 and 2; `onClock`, `draftPick`, `draftSim` (existing).
- Produces:

```ts
/** When the GM's team comes on the clock: up to two scouts speak (messages of kind 'draft'); once per pick. Called at the end of `draftSim` and `draftPick` when the GM is next. */
export function draftVoices(st: LeagueState): LeagueState
/** After any pick: memory and calls. `pick` is the one just made. Called from the draft's `take`. */
export function afterPick(st: LeagueState, pick: DraftPick): LeagueState
/** One scout's calls with what each man is now. */
export function callsOf(st: LeagueState, scout: PersonId): { call: Call; now: { team: string | null; gp: number; pts: number; overall: number | null } | null; mark: 'good' | 'bad' | null }[]
```

**Rules:**
- A scout has a man "of his" when he has written about him (`trip`, `again` or `reply`) and his last feeling about him is `must` or `for`. A man he "called a bust" is one whose last letter's feeling is `bust`.
- `draftVoices`, GM on the clock: candidates are (a) each scout's own men still on the board, strongest first: `must` before `for`, then by how many letters he wrote about him; (b) a warning: the best man left on the public lists is one a scout called a bust. One voice a pick as a rule; a second when a draw (`streamOf(seed, `${year}:${overall}`, 'talk:draft')`) is under `TUNING.talk.draft.second` (0.25) and there is one. A `for` man speaks only when he is within `reach` (12) places of the top of our own board among men left; a `must` man always.
- Words (bank `draft`, with `{last}`): `kid` for a `for` man ("This is the kid I was talking about." / "{last}'s still there. That's my guy from the winter."), `must` for a `must` man with two or more letters ("We have to take {last}. I'm not going to stop saying it."), `must1` for a `must` man with one, `warn` for the bust ("{last} is going to be the name everybody wants here. I wouldn't."). Eight lines each for `kid` and `must`, six each for `must1` and `warn`. The message carries `prospect`, `feeling` and `k = `draft|${year}|${overall}|${prospectId}``.
- `afterPick`: the GM took a scout's own man: memo `tookHis` for that scout; some of the time (0.5 x his talk factor) an `after` message from the `took` lines ("Good. You won't be sorry."). The GM picked and a scout's `must` man was on the board: memo `passedHis`; some of the time (0.35, more for an `attitude: 'hard'` scout) an `after` message from `passed` ("Thought we had {last} there. Your call."). The GM took a man a scout called a bust: memo `tookHisBust`, no message. Any team's pick of a man a scout wrote about: a `Call` is kept (his last feeling, the date of that letter, the pick).
- Small effects only where Task 2 already reads `standingWith`. Nothing here moves a ranking or a board.
- `callsOf`: `now` from the league's own numbers (NHL games and points to date, overall if he is on a roster; null when he is gone). `mark`: only three or more seasons after the pick, `good` when a `must` / `for` man has played `games` (120) NHL games or a `bust` / `against` man has played fewer than `few` (20); `bad` the other way round; else null. `TUNING.talk.calls = { after: 3, games: 120, few: 20 }`.

- [ ] **Step 1: Tests first**: with letters planted by hand for a `must` man and a `for` man, the GM on the clock with both on the board gets the `must` voice first and at most two messages; calling `draftVoices` twice for the same pick adds nothing; a `for` man far down our board stays silent; the warning comes only when the best public man left was called a bust; after the GM takes the `must` man the scout's standing is up and a `Call` exists with the pick; after he passes, the standing is down; a computer team's pick of a written-about man makes a `Call` and no memo; over a whole draft run with `draftSim(st, 'end')` on two seeds nothing throws, no message names a picked man as available, and the pins in `draft.test.ts` pass unedited (the draft's picks equal those of a league without `talk`, same seed); `callsOf` gives `mark: null` before three seasons and the right mark for a planted old call.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Write the banks, `scout-draft.ts`, the two calls in `draft.ts` (guarded by `st.talk !== undefined`), the tuning.**
- [ ] **Step 4: The league's whole suite passes (`cd packages/league && npx vitest run`).**
- [ ] **Step 5: Commit.**

### Task 4: The Talk page, the unread number, and the AI for any message (page)

**Files:**
- Create: `apps/game/src/views-talk.ts`, `apps/game/src/ui/talk.ts`, tests beside them
- Modify: `protocol.ts`, `client.ts`, `worker.ts` (`new` passes `talk: true`), `ui/nav.ts` (the number), `boot.ts` (routes `talk`, titles), `ai-voice.ts` (`promptForMessage`), `ui/prospect-panel.ts` and `views-prospects.ts` (the panel shows his latest letter; an Ask button), `index.html`

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces (protocol): requests `talkRead { who }`, `talkAnswer { id, key }`, `talkAsk { prospect }`, `talkAi { id, k, text }`; views `talkList: TalkListView`, `talkThread { who }: TalkThreadView`; `Summary.unread: number`.

```ts
export type TalkListView = { threads: { who: string; name: string; job: string; last: string; date: string; unread: number }[] };
export type TalkLine = { id: number; date: string; mine: boolean; text: string; prospect: { id: string | null; name: string } | null;   // id null when he can no longer be opened
  choices: Choice[]; picked: string | null; ai: { k: string; prompt: string } | null };   // `ai` only while the AI may still be asked for it
export type TalkThreadView = { who: string; name: string; job: string; lines: TalkLine[] };
```

**Rules:**
- Menu: `Talk` in the TEAM group, with the unread number in a small filled circle beside it when it is not 0 (rail, Menu page, and a dot on the bottom bar's Menu tab). Nothing when 0.
- `#/talk`: the threads, newest first: the person's name, his job ("Scout, Quebec"), the start of his last line, its date, a dot and the count when unread. `#/talk/<who>`: his lines oldest first, each with its date; the GM's own lines on the right. Opening a thread marks it read. The page opens at the newest line.
- A line's prospect name is a link that opens his panel when he can still be opened, plain text when not.
- Choices are short buttons under the line they answer; once picked the buttons go and the GM's own line shows.
- The AI: `text` shown is `ai ?? text`. For a line from a person with no `ai`, whose facts key still matches today's (a scout's letter: `saidKey` of today's report equals the message's `k`; a draft line: always, during that draft), the view carries `ai: { k, prompt }` and the page asks once (the newest three such lines of an opened thread, newest first), with the same guards as the panel (`flying`, `failed`, the page-session refusal shared with the panel). The answer is stored with `talkAi` and set with `textContent` on that line only.
- `promptForMessage`: the scout prompt as the panel builds it, plus, when he has written about this man before, a block `What you told him before:` with up to three earlier lines, each as `{In November|In early February|…}: {the words shown}` (month words from the date; no digits), and the sentence `You may call back to what you said before if it comes naturally.` For an `again` letter the head gains `You have seen him again since you last spoke.` For a `draft` line the frame is `You are a hockey scout at your team's draft table, and your team is on the clock.` with `One or two short sentences, under 160 characters.` and the same rules about adding nothing.
- The panel: when the lead scout's latest letter about the man has today's key, the note box shows that letter's words (`ai ?? text`) and an AI answer from the panel is stored on that message; otherwise as now. A button `Ask {scout's last name}` in the panel's scouting part when anyone has seen the man: it sends `talkAsk` and opens the thread.
- An old save: `load` runs `withTalk`; Talk shows "No messages" as an empty list (no sentence beyond those two words).

- [ ] **Step 1: Tests first** (jsdom, the existing page-test pattern): the views (thread order, unread, a gone prospect's `id: null`, `ai` present only for a matching key and absent once stored); the page (list, thread, mark read on open, choices post `talkAnswer` and disappear, a prospect link, the AI asked once for the newest three with a stand-in host and never without one, the answer set as text with markup stripped, a refusal stopping every later ask in the session); the number in the menu (absent at 0); the panel showing the latest letter and storing the AI's answer on it; `promptForMessage` holding the earlier lines with month words and no date digits; no `club` word on either page.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Build it. Air over density: one line of talk per block, the date small above it, 16 px side gutter at 390.**
- [ ] **Step 4: `cd apps/game && npx vitest run`, `npm run typecheck`, `npm -w apps/game run build:single` pass. Screenshots at 1280 and 390 of the list and a thread with a `trip`, an `again` and an answered letter; no sideways scroll.**
- [ ] **Step 5: Commit.**

### Task 5: The draft band and a scout's record (page)

**Files:**
- Modify: `apps/game/src/ui/draft.ts`, `views-draft.ts`, `ui/staff.ts`, `views-staff.ts`, `protocol.ts`, `worker.ts`, `index.html`; tests beside them

**Interfaces:**
- Consumes: `draftVoices`, `callsOf` (Task 3), the AI asking of Task 4.
- Produces: `DraftDayView.voices: { id: number; who: string; name: string; text: string; prospect: { id: string; name: string }; ai: { k: string; prompt: string } | null }[]` (the messages for the pick now on the clock, strongest first); `StaffScoutView.calls: { name: string; feeling: Feeling; pick: string; now: string | null; mark: 'good' | 'bad' | null }[]`.

**Rules:**
- The worker calls `draftVoices` whenever a draft reply leaves the GM on the clock.
- The draft page: between the clock band and the picks, one line per voice: the scout's name small, his words, the kid's name as a link that opens his panel (the Draft button there is the way to take him). Nothing is drawn when nobody speaks. The AI is asked for each line as in Task 4.
- The Staff page: a scout's row opens to his calls, newest first: the kid, a mark for how he felt (the gem mark for `must` / `for`, the bust mark for `bust`, nothing for the rest), where he went ("2027 R1 #14 TOR"), what he is now ("212 GP, 131 PTS, 81" or "Not in the league"), and a green or red box only when the call has a mark. No score for the scout, no sentence.
- A scout with no calls opens to nothing (the row does not open).

- [ ] **Step 1: Tests first**: the view carries the voices for the current pick only; the band draws one line a voice and none when empty; the link opens the panel; the AI is asked once a line; the Staff row opens to the calls in order with marks only where set; no `club` word.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Build it.**
- [ ] **Step 4: Both suites, typecheck and the single-file build pass. Screenshots at 1280 and 390: the draft page on the GM's pick with a voice in the band; a scout's opened record (use a save simulated four seasons so a mark shows).**
- [ ] **Step 5: Commit.**

# Scouts' Words Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A scouting report becomes a few tags and one short paragraph written in the voice of the scout who saw the man most, with eleven distinct voices and a bank of about 2,900 parts, and an optional live AI voice.

**Architecture:** The league package gains a persona per scout (from his id and the seed, nothing saved), a bank of parts per voice (data files), and a paragraph engine that assembles one to three sentences from the facts `report()` already works out. `Report` gains new fields beside the old ones; the page switches to them; then the old one-line bank is removed. The AI voice is a page-side layer that asks Claude through the artifact's `sample` capability and stores the answer in the league state.

**Tech Stack:** TypeScript strict, ESM, vitest. `packages/league` (engine, banks), `apps/game` (page, worker). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-13-scout-voices-design.md`

## Global Constraints

- What a scout knows, his read, ranks, gems and the staff's draft choices do not change: only wording and layout. The pinned hashes (no-prospects ten-season pin, with-prospects ten-season pin, the pinned `gameOf` hash) must not move. Save version stays 3.
- `TUNING.scouting.gem` is read, never edited. A scout's `ability`, `leaning` and `sure` numbers never leave `packages/league`.
- `known` (`knownOf`) and the reveal steps stay exactly as they are (traits at 2, type / likes / worries at 3, comp at 4, character at 5).
- Words a person reads say "team", never "club". No real person's name anywhere in a bank; the only name a paragraph may carry is the `{comp}` slot.
- A paragraph is a pure function of the state: the same every time it is opened and the same from a save. No `Math.random`, no dates.
- Screens: labels and numbers only; the scout's paragraph is the one piece of prose on the report. A status is a coloured chip, not a sentence.
- Builders never change an existing test's numeric bar and never tune to chase a red. Tests of the old wording are rewritten only in Task 5, where this plan says so.
- No `git stash`, amend, rebase, squash or force-push. Commit with three separate plain commands: `git add <paths>`, `git commit -m "..."`, `git push -q origin season`.

## Review Focus

1. A goalie: no `{points}` slot, goalie tags only (Reflexes, Positioning, Glove, Poise); his paragraph must never carry a skater's clause or an unfilled `{`. Test in Task 1.
2. A man with nothing known yet (one viewing): `strengths` and `concerns` empty, `said` null, nothing thrown. Test in Task 1.
3. A pool emptied by conditions (a size-leaning scout on a short man, a `tall` clause on a 5'9" man): the engine falls through to parts said of anyone and never throws. Test in Task 1.
4. An old save: personas and paragraphs appear with no change to the save; a save made before this plan loads and reports. Test in Task 1 (round trip) and Task 4 (page).
5. The AI voice refused, missing or failing: the database paragraph shows, the setting turns itself off on a refusal, an answer with markup is shown as plain text. Tests in Task 6.

## File map

- Create `packages/league/src/voices/bank.ts`: voice ids and labels, tag ids and labels, the `Bank` type, the part parser, `BANKS`, `bankOf`.
- Create `packages/league/src/voices/plain.ts` (Task 1) and one file for each other voice (Tasks 2 and 3): `blunt.ts`, `old-school.ts`, `numbers.ts`, `warm.ts`, `dry.ts`, `storyteller.ts`, `teacher.ts`, `salesman.ts`, `skeptic.ts`, `formal.ts`.
- Create `packages/league/src/scout-voice.ts`: `personasOf`, `standingOf`, `tagsOf`, `paragraph`.
- Modify `packages/league/src/report.ts` (new `Report` fields), `packages/league/src/index.ts` (exports), `packages/league/src/types.ts` and `save.ts` (Task 6 only).
- Modify `apps/game/src/ui/prospect-panel.ts`, `ui/staff.ts`, `views-staff.ts`, `views-prospects.ts`, `protocol.ts`, the stylesheet that holds `.pp-` rules (Task 4); `apps/game/src/ai-voice.ts` new, `worker.ts`, `client.ts` (Task 6).
- Tests: `packages/league/test/scout-voice.test.ts`, `packages/league/test/voice-bank.test.ts`, page tests beside the files they cover.

---

### Task 1: Personas, tags, the bank format, the plain voice and the paragraph engine

**Files:**
- Create: `packages/league/src/voices/bank.ts`, `packages/league/src/voices/plain.ts`, `packages/league/src/scout-voice.ts`
- Modify: `packages/league/src/report.ts`, `packages/league/src/index.ts`
- Test: `packages/league/test/voice-bank.test.ts`, `packages/league/test/scout-voice.test.ts`

**Interfaces:**
- Consumes: `findingsOf`, `chooseWritten`, `knownOf`, `slotsOf`, `staffView`, `staffRead` (report.ts); `ENTRY` (report-findings.ts); `SUBJECT`, `fits`, `Cond`, `Body` (report-words.ts); `hashString` (util.ts); `Scout`, `Leaning`, `Prospect` (types.ts); `TUNING.scouting.gem` (read only), `TUNING.scouting.sure`, `TUNING.scouting.findings.word.minViews`.
- Produces (later tasks rely on these exact names):

```ts
// voices/bank.ts
export type VoiceId = 'plain' | 'blunt' | 'oldSchool' | 'numbers' | 'warm' | 'dry' | 'storyteller' | 'teacher' | 'salesman' | 'skeptic' | 'formal';
export const VOICE_IDS: readonly VoiceId[];            // in the order above
export const VOICE_LABEL: Record<VoiceId, string>;     // Plain, Blunt, Old school, By the numbers, Warm, Dry, Storyteller, Teacher, Salesman, Skeptic, Formal
export type StrengthTag = 'shot' | 'hands' | 'skating' | 'physical' | 'defence' | 'mind' | 'fitness' | 'size' | 'age' | 'league' | 'numbers' | 'reflex' | 'position' | 'glove' | 'poise';
export type ConcernTag = 'shot' | 'hands' | 'skating' | 'physical' | 'defence' | 'mind' | 'fitness' | 'small' | 'thin' | 'age' | 'league' | 'numbers' | 'reflex' | 'position' | 'glove' | 'poise' | 'attitude';
export const STRENGTH_LABEL: Record<StrengthTag, string>;
// Shot, Hands, Skating, Strength, Defence, Hockey sense, Motor, Size, Young, Strong league, Production, Reflexes, Positioning, Glove, Poise
export const CONCERN_LABEL: Record<ConcernTag, string>;
// Shot, Hands, Skating, Strength, Defence, Decisions, Stamina, Size, Weight, Older, Weak league, Production, Reflexes, Positioning, Glove, Nerves, Attitude
export type Standing = 'top' | 'up' | 'sleeper' | 'down' | 'agree';
export type LeanKey = 'size' | 'skill' | 'numbers' | 'small' | 'home';
export type Tone = 'hedge' | 'even' | 'sure';
/** A voice's parts as written: each string is `text` or `prefix|text` (see "The part prefix"). */
export type Bank = {
  open: readonly string[];                                 // 12 leads, each ends with ':' or ','
  turn: readonly string[];                                 // 8 leads, each ends with ':' or ','
  strength: Record<StrengthTag, readonly string[]>;        // 6 each
  worry: Record<ConcernTag, readonly string[]>;            // 5 each
  verdict: Record<Standing, readonly string[]>;            // 8 each
  comp: readonly string[];                                 // 6, each holds {comp}
  lean: Record<LeanKey, readonly string[]>;                // 3 each
  signoff: readonly string[];                              // 6
};
export type Part = { text: string; need: Cond[]; tone: 'hedge' | 'sure' | null; keys: string[] };
export function parsePart(raw: string): Part;
export const BANKS: Partial<Record<VoiceId, Bank>>;        // Task 1 registers `plain` only
export const bankOf: (voice: VoiceId) => Bank;             // the voice's bank, the plain one while a voice has none
export const GUIDE: Record<VoiceId, string>;               // one sentence on how each voice talks (text below)
export const SLOTS: readonly string[];                     // ['last', 'height', 'team', 'league', 'points', 'games', 'comp']

// scout-voice.ts
export type Persona = { voice: VoiceId; talk: 1 | 2 | 3; tone: Tone; comps: boolean; pet: { open: [number, number]; signoff: number } };
export function personasOf(seed: number, scouts: readonly Scout[]): Map<string, Persona>;
export function standingOf(ourRank: number, consensus: number): Standing;
export function tagsOf(findings: readonly Finding[], written: { likes: string[]; worries: string[] }, known: Report['known']): { strengths: { tag: StrengthTag; key: string }[]; concerns: { tag: ConcernTag; key: string }[] };
export type SaidInput = {
  scoutId: string; persona: Persona; prospectId: string; body: Body;
  strength: { tag: StrengthTag; key: string } | null; concern: { tag: ConcernTag; key: string } | null;
  standing: Standing | null; lean: LeanKey | null; slots: Record<string, string>;
};
export function pieces(input: SaidInput): { first: string | null; worry: string | null; last: string | null };
export function paragraph(input: SaidInput): string | null;
export function join(lead: string, clause: string): string;
export function pickPart<T>(pool: readonly T[], place: number, offset: number): T;

// report.ts: Report gains (the old fields stay until Task 5)
strengths: { tag: StrengthTag; label: string }[];      // at most 3
concerns: { tag: ConcernTag; label: string }[];        // at most 2
standing: Standing | null;                             // null until the lead scout has seen him `findings.word.minViews` times
said: { by: string; voice: VoiceId; text: string } | null;
```

**The part prefix.** `prefix|text`: tokens separated by one space. A token that is a `Cond` (`tall`, `tallest`, `short`, `light`, `heavy`, `F`, `D`, `C`, `W`, `G`, `S`) is a body condition; `hedge` or `sure` is the tone (said only by a scout of that tone; no tone token: said by anyone); any other token is a finding key (`quickRelease`, `+shot`, `big` …) and the part is said only when the man's tag came from that key. `open`, `turn`, `verdict`, `comp`, `lean` and `signoff` parts never carry a finding key.

**Tags from findings** (`tagsOf`):
- Strengths: his traits (kind `trait`, strongest first, at most 3, only when `known.traits`), tag = the trait key without its sign (`+shot` → `shot`); then `written.likes` in order (only when `known.likes`), tag = the entry's `group`, except group `fact` (`big` → `size`, `young` → `age`, `strongLeague` → `league`, `producer` → `numbers`) and group `character` (no tag). No tag twice (the first key wins). At most 3.
- Concerns: `written.worries` in order (only when `known.worries`), tag = the entry's `group`, except `fact` (`small` → `small`, `thin` → `thin`, `old` → `age`, `weakLeague` → `league`, `light` → `numbers`) and `character` (→ `attitude`). No tag twice. At most 2. A worry whose tag is already one of his strength tags is skipped (a tag never shows on both sides).

**Personas** (`personasOf`, pure, the same for a seed and a staff every time):
- Voice: walk the scouts in array order. A scout whose leaning is `numbers` takes `numbers` when it is free. While a numbers-leaning scout later in the walk has not been reached, the scouts before him pass over `numbers`. Otherwise he takes the first free voice of his own order: `VOICE_IDS` sorted by `hashString(\`voice|${seed}|${scout.id}|${v}\`)`. No two scouts share a voice (up to eleven scouts; past eleven the walk starts over).
- `talk`: `hashString(\`talk|${seed}|${scout.id}\`) % 4` → 0: 1, 1 or 2: 2, 3: 3.
- `tone`: with `M = TUNING.scouting.sure`: `scout.sure <= M.mean - M.sd / 2` → `sure`; `scout.sure >= M.mean + M.sd / 2` → `hedge`; else `even`.
- `comps`: `hashString(\`comps|${seed}|${scout.id}\`) % 2 === 0`.
- `pet.open`: `a = hashString(\`pet|${seed}|${scout.id}\`) % 12`, `b = (a + 1 + hashString(\`pet2|${seed}|${scout.id}\`) % 11) % 12`; `pet.signoff = hashString(\`sign|${seed}|${scout.id}\`) % 6`.

**Standing** (`standingOf`), with `G = TUNING.scouting.gem`, `c = consensus`, `gap = Math.max(G.min, c * G.share)`: `ourRank <= c - gap && c >= 33` → `sleeper`; `ourRank <= c - gap && c > 10` → `up`; `ourRank >= c + gap` → `down`; `c <= 10 && ourRank <= 10` → `top`; else `agree`.

**The paragraph** (`pieces`, then `paragraph`):
- A part is eligible when its conditions fit the body, its tone is null or the persona's, its keys are empty or hold the tag's key, and every `{slot}` in it has a value in `slots`.
- Choosing: `place` = the number after the dash in a generated prospect's id (`p2027-14` → 14; any other id: `hashString(id)`). `pickPart(pool, place, offset)` returns `pool[(place + offset) % pool.length]`; `offset = hashString(\`${scoutId}|${kind}\`)` where `kind` is `open`, `turn`, `strength:<tag>`, `worry:<tag>`, `verdict:<standing>`, `comp`, `lean:<key>`. For `open` the pool is the eligible openings followed by his two pet openings again when they are eligible (so they come round twice).
- `join(lead, clause)`: `lead + ' ' + clause` with the clause's first letter lower-cased unless the clause starts with `I `, `I'` or `{`.
- `first`: when `lean` is set, a lean part is eligible and `hashString(\`${scoutId}|${prospectId}|lean\`) % 2 === 0`: that lean part. Else when `strength` is set and a clause is eligible: `join(opening, clause)`. Else null.
- `worry`: when `concern` is set and a clause is eligible: the clause (the turn is added in `paragraph`). Else null.
- `last`: null when `standing` is null. `up`, `sleeper`, `down`: a verdict of that standing. Else, when `persona.comps` and `slots.comp` is set and a comp part is eligible: that part. Else, when `standing === 'agree'` and `hashString(\`${scoutId}|${prospectId}|signoff\`) % 2 === 0`: `bank.signoff[persona.pet.signoff]`. Else a verdict of that standing.
- `paragraph`: the order of choice is `[last, first, worry]` when the standing is `up`, `sleeper` or `down`, else `[first, worry, last]`; keep the first `persona.talk` that are not null; print them in the order first, worry, last, joined by one space. The worry is printed as `join(turn, worry)` when `first` is printed too, else bare. Every slot is filled. Null when nothing is kept.

**`report()`:** `by` stays the scout with the most viewings. `lean` is `by.scout.leaning` when it is not `none`, `Math.abs(by.tilt) >= 1` and `by.views >= TUNING.scouting.findings.word.minViews`, else null. `standing` is `standingOf(view.ourRank, view.consensus)` when `by.views >= TUNING.scouting.findings.word.minViews`, else null (a man seen once has no paragraph). `slots` as `slotsOf` gives them (the comp only when known). `strengths[0]` and `concerns[0]` are the paragraph's strength and concern.

**`GUIDE`** (exact text; the content tasks write to it):
- plain: "Says what he saw in short everyday words, no colour."
- blunt: "Short, hard sentences. No softening, no hedging words, sometimes rude."
- oldSchool: "A hockey lifer: toughness, the corners, the room, how it was done before. Distrusts flash."
- numbers: "Talks in rates, counts and samples. Dry about anything he cannot measure."
- warm: "Fond of the kids he sees. Kind first, honest second, always finds the good."
- dry: "Understated and wry. Says less than he means, one eyebrow raised."
- storyteller: "Sets a small scene from the rink before he gets to the point."
- teacher: "Explains what a kid must learn, as steps. Patient, talks about habits."
- salesman: "Sells every player he likes. Big words, sure of himself, always closing."
- skeptic: "Starts from doubt. Has been burned before and says so."
- formal: "Careful, complete sentences. Measured, a little stiff, never slang."

- [ ] **Step 1: Write the bank tests** in `packages/league/test/voice-bank.test.ts`, run for every voice in `BANKS` (`describe.each(Object.keys(BANKS))`):
  - counts are exact: `open` 12, `turn` 8, every strength tag 6, every concern tag 5, every standing 8, `comp` 6, every lean key 3, `signoff` 6;
  - every text is 8 to 90 characters; no text appears twice in a voice (compared lower-cased);
  - every `open` and `turn` text ends with `:` or `,`; every other text ends with `.`, `!` or `?`;
  - no text matches `/\bclubs?\b/i`;
  - every `{…}` is one of `SLOTS`; every `comp` part holds `{comp}` and no other part does;
  - outside slots, a capital letter appears only at the start of the text, after `. `, `! ` or `? `, or in the words `I`, `I'm`, `I'd`, `I'll`, `I've` (this is the no-real-names bar);
  - no part outside `verdict` matches `/\b(round|pick|picks|rank|ranked|board|slot|draft|drafted)\b/i`; no `down` verdict matches `/\b(steal|sleeper)\b/i`;
  - a text matching `/\b(might|maybe|perhaps|probably|could be|not sure|I think|I guess)\b/i` has the tone `hedge`;
  - prefixes: `open`, `turn`, `verdict`, `comp`, `lean`, `signoff` carry no finding key; a strength or worry part's keys are all keys that map to its tag (the mapping of "Tags from findings"; a trait key `+g` maps to strength `g`);
  - said of anyone: every strength tag and every concern tag has at least 3 parts with no prefix and no slot; `open` at least 8 with no prefix and no slot; every `turn` has no prefix; every standing at least 4 with no prefix and no slot; `comp` at least 3 with no prefix; `signoff` all with no prefix and no slot;
  - a goalie tag (`reflex`, `position`, `glove`, `poise`) carries no skater condition (`F`, `D`, `C`, `W`, `S`) and a skater tag no `G`.

- [ ] **Step 2: Run them, expect FAIL** (`cd packages/league && npx vitest run test/voice-bank.test.ts`): no `voices/bank`.

- [ ] **Step 3: Write `voices/bank.ts` and `voices/plain.ts`.** The plain voice is complete: 262 parts written to its `GUIDE` line and to these rules for every bank:
  - a strength or worry clause is a full sentence about the man. Per tag, the clauses with no finding key (at least three) speak of the tag's whole area in words true of ANY finding under it (the `poise` tag also covers a goalie playing the puck, `position` also rebounds, `physical` also durability and an edge, `mind` also compete and discipline); every other clause carries exactly one finding key and may be specific (`heavyShot|…` may speak of power). Spend the keyed clauses on the findings that differ most;
  - no turn's key word appears in a worry clause ("The question mark:" in front of "… is a question mark.");
  - only a verdict speaks of where he would be taken, and it is true of its standing: `top` both boards have him in the top ten; `up` our staff has him clearly ahead of the board; `sleeper` clearly ahead and outside the first round; `down` clearly behind; `agree` about where the board has him;
  - a lean part is the scout's taste showing (`size`: carries `tall`; `small`: carries `short` and is a doubt about small men; `skill`, `numbers`, `home`: "I know his rink / his people");
  - invented people only; no player, coach or team is named.

- [ ] **Step 4: Run the bank tests, expect PASS.**

- [ ] **Step 5: Write the engine tests** in `packages/league/test/scout-voice.test.ts` (use the fixtures `report.test.ts` uses: the 2027 class and its helper that gives one scout `n` viewings of a man):
  - `personasOf`: for seeds 1 to 30 with the game's seven scouts, seven different voices; a `numbers`-leaning scout has the voice `numbers`; two calls are deeply equal; across the 30 seeds each `talk` (1, 2, 3) and each tone occurs;
  - `standingOf` with `G` read from tuning: `(3, 5)` → `top`; a rank exactly `gap` better than a consensus of 20 → `up`, of 60 → `sleeper`; exactly `gap` worse → `down`; `(40, 41)` → `agree`;
  - `join('My one worry:', 'His feet are slow.')` is `'My one worry: his feet are slow.'`; `join('I will say this,', "I'd take him.")` keeps the `I`; a clause starting with `{last}` is not changed;
  - `pickPart`: over `pool.length` consecutive places with one offset every part is returned once;
  - `tagsOf`: a trait `+shot` and a like `quickRelease` give one `shot` tag; a `character` like gives none; `thin` gives the concern `thin`; nothing known gives two empty lists; never more than 3 and 2;
  - `pieces` / `paragraph` with hand-built inputs: `talk` 1 and standing `agree` prints only `first`; `talk` 1 and standing `down` prints only the verdict; `talk` 2 prints first and worry with a turn between; a worry printed without a first has no turn (it starts with a capital and no lead of `bank.turn` starts it); `talk` 3 prints three;
  - tone: a `sure` persona's paragraph over every man of the class never matches the hedge pattern of Step 1;
  - Review Focus 1: a goalie of the class at 5 viewings: his tags are goalie tags, `said.text` holds no `{`;
  - Review Focus 2: at 1 viewing `strengths` and `concerns` are `[]`, `standing` and `said` are null;
  - Review Focus 3: `pieces` for a 5'9" man with `lean: 'size'` returns a `first` that is not a lean part and does not throw; with `strength` and `concern` null and `standing` null it returns three nulls;
  - the class: every man viewed 5 times by one scout: `said` is not null, its text has no `{`, no `club`, `strengths.length <= 3`, `concerns.length <= 2`; for a persona with `talk >= 2` at least 90% of the paragraphs are different from each other;
  - steady: `report(st, p)` called twice gives the same `said`; the same after a save round trip (the save and load helpers the other league tests use);
  - Review Focus 4: the old fields (`traits`, `likes`, `worries`, `word`, `character.note`) are still filled exactly as before for the two men of `earned.test.ts`'s `PINS` (that test still passes unedited).

- [ ] **Step 6: Run, expect FAIL.**

- [ ] **Step 7: Write `scout-voice.ts` and the `report.ts` changes; export the new names from `index.ts`.**

- [ ] **Step 8: Run both new test files, then the whole league suite and the root typecheck.** `cd packages/league && npx vitest run` (about 3 minutes; the three pins must pass unedited) and `npm run typecheck` from the root. Expected: all green except the known `growing.test.ts` timing test on a busy machine.

- [ ] **Step 9: Commit** (`Scouts: personas, tags, the plain voice and the paragraph engine`).

---

### Task 2: Five more voices (blunt, old school, by the numbers, warm, dry)

**Files:**
- Create: `packages/league/src/voices/blunt.ts`, `old-school.ts`, `numbers.ts`, `warm.ts`, `dry.ts`
- Modify: `packages/league/src/voices/bank.ts` (register them in `BANKS`), `packages/league/test/voice-bank.test.ts`

**Interfaces:**
- Consumes: `Bank`, `BANKS`, `GUIDE`, the bank tests and the writing rules of Task 1 (Step 3).
- Produces: `BANKS.blunt`, `BANKS.oldSchool`, `BANKS.numbers`, `BANKS.warm`, `BANKS.dry`, each a complete `Bank` (262 parts).

- [ ] **Step 1: Add to `voice-bank.test.ts`:** no text appears in two voices (compared lower-cased, across every bank in `BANKS`); and for every voice but plain, fewer than 25% of its distinct five-word runs (over all its parts, lower-cased) also occur in the plain bank (a voice is not the plain bank lightly edited).
- [ ] **Step 2: Run, expect FAIL** (the five banks do not exist).
- [ ] **Step 3: Write the five banks**, one file each, every part written fresh to the voice's `GUIDE` line. Read a whole bank aloud as that man before moving on: two parts that could be swapped with another voice's are rewritten. The same rules as Task 1 Step 3.
- [ ] **Step 4: Run `test/voice-bank.test.ts` and `test/scout-voice.test.ts`, expect PASS; then `npm run typecheck`.**
- [ ] **Step 5: Commit** (`Scouts: the blunt, old school, numbers, warm and dry voices`).

---

### Task 3: The last five voices (storyteller, teacher, salesman, skeptic, formal)

**Files:**
- Create: `packages/league/src/voices/storyteller.ts`, `teacher.ts`, `salesman.ts`, `skeptic.ts`, `formal.ts`
- Modify: `packages/league/src/voices/bank.ts`, `packages/league/test/voice-bank.test.ts`

**Interfaces:**
- Consumes: as Task 2.
- Produces: `BANKS` complete for all eleven voices.

- [ ] **Step 1: Add to `voice-bank.test.ts`:** `Object.keys(BANKS).sort()` equals `[...VOICE_IDS].sort()`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Write the five banks** as in Task 2 Step 3. A storyteller's openings set a scene in under 90 characters and still end with `:` or `,`.
- [ ] **Step 4: Run both voice test files and the whole league suite (the pins), then `npm run typecheck`. Expect PASS.**
- [ ] **Step 5: Commit** (`Scouts: the storyteller, teacher, salesman, skeptic and formal voices`).

---

### Task 4: The page: the report's new layout and the Staff page labels

**Files:**
- Modify: `apps/game/src/ui/prospect-panel.ts`, `apps/game/src/ui/staff.ts`, `apps/game/src/views-staff.ts`, `apps/game/src/views-prospects.ts`, `apps/game/src/protocol.ts`, the stylesheet with the `.pp-` rules
- Test: `apps/game/src/ui/prospect-panel.test.ts`, `apps/game/src/ui/prospect-known.test.ts`, `apps/game/src/ui/staff.test.ts`, `apps/game/src/views-prospect-panel.test.ts`

**Interfaces:**
- Consumes: `Report.strengths`, `Report.concerns`, `Report.standing`, `Report.said`, `personasOf`, `VOICE_LABEL` (Task 1).
- Produces: `StaffPageView.scouts[n]` gains `voice: string` (the label) and `talk: 'Few words' | 'Talker' | null`; `ProspectRow.word` now means `report.said !== null` and `report.standing` is `up`, `sleeper` or `down` (the scout's take differs from the board).

The report part of the panel, top to bottom: the three numbers (unchanged); Comp (unchanged); **Strengths**: one chip per tag (`span.chip.chip-up`), `?` while neither traits nor likes are known, a dash when known and none; **Concerns**: chips `span.chip.chip-down`, `?` while worries are not known, a dash when none; **Character**: his words as chips (`span.chip`), no note line; the take: `div.pp-word` holding `div.pp-quote` (the paragraph, set with `textContent`) and `div.pp-by` reading `NAME · VOICE LABEL` in capitals; Scouts (unchanged). The chips use the colours the page already uses for high and low (the potential colours); a chip is a rounded box with 4px by 8px padding and they wrap. Likes, Worries and the character note are no longer drawn.

The Staff page: under each scout's name a line of small labels: his voice label, then `Few words` or `Talker` when he is one.

- [ ] **Step 1: Rewrite the page tests to the new layout:** a panel at 5 viewings shows at most 3 `.chip-up`, at most 2 `.chip-down`, character chips, one `.pp-quote` whose text is `report.said.text`, a `.pp-by` ending with the voice label in capitals, and no `.pp-note`; at 1 viewing Strengths and Concerns show `?` and there is no `.pp-word`; a paragraph holding `<b>` (a hand-built view) is shown as text, not markup; the Staff page shows seven voice labels, all different; a scout with `talk: null` shows no second label; `ProspectRow.word` is false for a man whose standing is `agree`.
- [ ] **Step 2: Run, expect FAIL** (`cd apps/game && npx vitest run src/ui/prospect-panel.test.ts src/ui/prospect-known.test.ts src/ui/staff.test.ts src/views-prospect-panel.test.ts`).
- [ ] **Step 3: Make the changes.**
- [ ] **Step 4: Run the four files, then the whole page suite and `npm run typecheck`. Expect PASS.**
- [ ] **Step 5: Commit** (`Scouts: tags and the scout's paragraph on the report, voices on the Staff page`).

---

### Task 5: Retire the old one-line bank

**Files:**
- Modify: `packages/league/src/report.ts`, `packages/league/src/report-words.ts`, `packages/league/src/report-findings.ts`, `packages/league/src/index.ts`
- Test: `packages/league/test/findings.test.ts`, `packages/league/test/report.test.ts`, `packages/league/test/earned.test.ts`, any page test that still reads an old field

**Interfaces:**
- Consumes: everything above.
- Produces: `Report` without `traits`, `likes`, `worries`, `word`; `character` is `{ words: string[] } | null`. `report-words.ts` keeps only what is still read: `Cond`, `Body`, `fits`, `CHARACTER_WORDS`, `SUBJECT`, `CLASH`. Gone: `Voice`, `VOICES`, `Wording`, `parseWording`, `RAW`, `WORDINGS`, `LINES`, `WORD`, `pickLine`, `wordingFor`, `voiceOf`, `TEMPLATES`, `OCCASION_OF`, `CHAR_OCCASION`, and in `report.ts` `templateFor` and `wordOf`. `writtenOf` and `findingsOf` stay.

- [ ] **Step 1: Rewrite the tests that read the old wording** (these are wording bars of the scouting plan; nothing numeric moves): in `earned.test.ts` the `PINS` comparison of traits becomes a comparison of `strengths` tags (`+shot` → `shot`; the pinned sentences map to their key as today, then to the tag) and the likes / worries / word checks compare tags or are dropped where they only pinned a sentence; in `findings.test.ts` and `report.test.ts` every test of `WORDINGS`, `LINES`, `TEMPLATES`, `WORD`, `wordingFor`, `voiceOf` or `Report.word` is removed or rewritten against `tagsOf`, `strengths`, `concerns` and `said`; tests of `findingsOf`, `writtenOf`, misreading, comps, `known` and the catalogue stay as they are. List every removed test by name in the report.
- [ ] **Step 2: Remove the old fields and the old bank.**
- [ ] **Step 3: Run the whole league suite, the whole page suite and `npm run typecheck`. Expect PASS, the three pins unedited.**
- [ ] **Step 4: Commit** (`Scouts: the old one-line bank is gone`).

---

### Task 6: The optional AI voice

**Files:**
- Create: `apps/game/src/ai-voice.ts`, `apps/game/src/ai-voice.test.ts`, `packages/league/src/said.ts`, `packages/league/test/said.test.ts`
- Modify: `packages/league/src/types.ts`, `packages/league/src/save.ts`, `packages/league/src/scouting.ts` (`dropGone`), `packages/league/src/index.ts`, `apps/game/src/protocol.ts`, `apps/game/src/worker.ts`, `apps/game/src/client.ts`, `apps/game/src/views-staff.ts`, the view that builds `ProspectPanelView`, `apps/game/src/ui/staff.ts`, `apps/game/src/ui/prospect-panel.ts`

**Interfaces:**
- Consumes: `Report.said`, `Report.strengths`, `Report.concerns`, `Report.standing`, `personasOf`, `GUIDE`, `VOICE_LABEL`.
- Produces:

```ts
// packages/league: types.ts
/** The AI voice: whether it is on, and what it wrote, by prospect id; `k` is the state of knowledge the text was written for. */
LeagueState.voice?: { ai?: true; said?: Record<string, { k: string; text: string }> };
// said.ts
export const SAID_MAX = 400;
export function setAiVoices(st: LeagueState, on: boolean): LeagueState;
export function saidKey(rep: Report): string;       // by | voice | strength tags | concern tags | standing | comp name | character words, joined with ';'
export function keepSaid(st: LeagueState, prospectId: string, k: string, text: string): LeagueState;
export function saidFor(st: LeagueState, prospectId: string, k: string): string | null;
// apps/game: protocol.ts
Request: { type: 'aiVoices'; on: boolean } | { type: 'saidAi'; id: string; k: string; text: string }
ProspectPanelView.ai: { k: string; text: string | null; prompt: string } | null;   // null: the setting is off or there is no paragraph
StaffPageView.aiVoices: boolean;
// apps/game: ai-voice.ts
export type Sample = (input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex' }) => Promise<{ text: string; truncated: boolean }>;
export async function sampleOf(): Promise<Sample | null>;      // window.claude?.use('sample'), null when there is none or it throws
export function promptFor(facts: { name: string; position: string; height: string; team: string; league: string; type: string | null; strengths: string[]; concerns: string[]; character: string[]; comp: string | null; standing: Standing | null; voice: VoiceId; talk: 1 | 2 | 3; tone: Tone }): string;
export function clean(text: string): string;                    // one line, trimmed, at most SAID_MAX characters, cut at a sentence end when there is one
export async function askScout(sample: Sample, prompt: string): Promise<{ text: string } | { refused: true } | null>;
```

Rules:
- `keepSaid` stores `clean`-ed text (it applies the same one-line and `SAID_MAX` rule itself), returns the state unchanged for an unknown prospect, an empty text or when the setting is off; it returns a new state object (states are never edited in place). `setAiVoices(st, false)` keeps what was written. `dropGone` drops the entries of men who are gone. `saidFor` returns the text only when the stored `k` equals `k`.
- A state without `voice` plays, hashes and saves exactly as before; `voice` is an optional field of the save (version stays 3).
- `promptFor` (exact frame; the facts are filled in as lines): "You are a hockey scout writing one short note to your general manager about a draft prospect. Voice: {GUIDE line}. Write {talk} sentence(s), under 300 characters, plain text only, no quotation marks, no lists. {tone line} Use only the facts below. Do not invent numbers. Name no real person except the comparison given. Say team, never club." then the fact lines (`Prospect:`, `Position:`, `Plays for:`, `Type:`, `Strengths:`, `Concerns:`, `Character:`, `Reminds him of:`, `Where he stands:`). The tone line: `hedge` "You are careful and hedge."; `sure` "You are certain and never hedge."; `even` nothing. The standing line: `top` "top of the class on every list"; `up` "our staff has him clearly higher than the public lists"; `sleeper` "a late name the public lists are missing"; `down` "our staff has him clearly lower than the public lists"; `agree` "about where the public lists have him"; null: the line is left out. A fact that is not known is left out.
- `askScout` calls `sample(prompt, { modelTier: 'quick' })`: an answer → `{ text: clean(answer) }` (an empty one → null); a rejection whose `code` is `not_granted` → `{ refused: true }`; any other rejection → null. It never throws.
- The Staff page: a switch labelled `AI voices` beside Auto scouting. Turning it on calls `sampleOf()`: null → the switch stays off and shows the label `Not available`; else the worker gets `aiVoices` on.
- The panel: it always draws the database paragraph first. When `v.ai !== null` and `v.ai.text !== null` it draws that text instead (with `textContent`). When `v.ai.text === null` and no request for this prospect and `k` is in flight, it calls `sampleOf()` then `askScout`: an answer → the worker gets `saidAi`, and the paragraph on screen is replaced if the panel still shows that man; `refused` → the worker gets `aiVoices` off; null → nothing changes. One request at a time per prospect and `k`; never on a list, only on an open panel.

- [ ] **Step 1: Write the league tests** (`said.test.ts`): `keepSaid` then `saidFor` with the same `k` returns the cleaned text, with another `k` null; with the setting off nothing is stored; an unknown prospect returns the same state object; a 2,000-character text with line breaks is stored as one line of at most 400; `dropGone` removes a gone man's entry; a save round trip keeps `voice`; a save without `voice` loads with none; two leagues from one seed, one with `voice.said` filled, give the same result after a month of play apart from `voice` itself.
- [ ] **Step 2: Write the page tests** (`ai-voice.test.ts` and the panel / staff tests): `promptFor` holds the `GUIDE` line, every fact given, no `undefined`, no line for a missing fact, and the word "club" only in "never club"; `clean` cuts at a sentence end; `askScout` with a fake that resolves, one that rejects `{ code: 'not_granted' }` and one that rejects `{ code: 'rate_limited' }` gives the three results; Review Focus 5: with a fake sample that answers `<b>Big</b> kid.` the panel shows that text literally and the worker stored it; with a fake that refuses the panel keeps the database paragraph and the next Staff view has `aiVoices: false`; with no `window.claude` the Staff switch shows `Not available` and stays off; with the setting off `v.ai` is null and no request is made; a second open of the same man makes no second request.
- [ ] **Step 3: Run, expect FAIL.**
- [ ] **Step 4: Write `said.ts`, the worker requests, `ai-voice.ts`, the switch and the panel change.**
- [ ] **Step 5: Run the new tests, both whole suites and `npm run typecheck`. Expect PASS, the three pins unedited.**
- [ ] **Step 6: Commit** (`Scouts: the optional AI voice`).

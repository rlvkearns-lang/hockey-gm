# A Scout's Note Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The eleven scout voices go; some scouted men (the ones a scout feels something about) get a short note that sounds like a person talking, built from short pieces of talk about what the staff has found in him; a bust gets a red box.

**Architecture:** In `packages/league`, the voice banks are replaced by one bank of short pieces keyed by finding (`scout-bits.ts`) and a small assembler (`scout-note.ts`) that decides whether the lead scout speaks about a man, picks two to four findings by weight (his tendency, the finding's strength, which way he leans on the man) and joins their pieces the way speech does, sometimes with a push at the end. `Report.said` carries the note and how strongly he feels. The page drops the voice labels, shows the note when there is one, and marks busts.

**Tech Stack:** TypeScript strict, ESM, vitest. `packages/league`, `apps/game`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-14-scout-word-design.md` (and the owner's words in `docs/superpowers/specs/notes-league.md`, "Scouts' words, second look").

## Global Constraints

- What a scout knows, his reads, ranks, gems and the staff's draft choices do not change: only who gets a note, its wording, and marks on screen. The three pinned hashes in `packages/league/test/draft.test.ts` must pass unedited. Save version stays 3. `TUNING.scouting.gem` is read, never edited. A scout's `ability`, `leaning` and `sure` numbers never leave `packages/league`.
- `known` (`knownOf`) and the reveal steps stay as they are. The chips (`strengths`, `concerns`, `character`) stay as they are.
- A note is a pure function of the state: the same every time it is opened and from a save. No `Math.random`, no dates.
- A note says only things the staff has found in the man (the findings the report already knows): every piece in it belongs to a finding the report knows. Strong words (a `top` piece) only for a strong finding in a man the staff rates high.
- Weights, not rules: a tendency, a lean or a feeling makes something more or less likely. Tests of these are written as shares over a class ("at least 85%", "more often than"), never as "every" or "none", except for truth, grammar and safety.
- A scout does not describe or explain himself in any piece. Words a person reads say "team", not "club". No real person's name.
- Screens: labels and numbers only; a status is a coloured box, not a sentence. The note is the one piece of prose on the report.
- Builders never change an existing test's numeric bar and never tune to chase a red. Tests of the voices (`voice-bank.test.ts`, `scout-voice.test.ts`, the voice and talk cases of the page tests, the AI prompt cases) are replaced where this plan says so.
- No `git stash`, amend, rebase, squash or force-push. Commit with three separate plain commands: `git add <paths>`, `git commit -m "..."`, `git push -q origin season`.

## Review Focus

1. A goalie: only goalie findings' pieces, never a skater's piece or an unfilled `{`. Test in Task 1.
2. A man the staff knows little about (two viewings: traits only): a note, if he gets one, is made of trait pieces alone and reads as whole speech. Test in Task 1.
3. A man whose findings are all on one side (nothing bad known, or nothing good): the note is built from that side and nothing throws. Test in Task 1.
4. An old save (one made at version 60 with `voice.said` filled): loads, shows notes, and a stored AI text written for the old key is not shown. Test in Task 1 (league) and Task 3 (page).
5. Joining: no doubled punctuation, no lower-case sentence start, no sentence of three or more joined pieces, at most 260 characters. Test in Task 1 over whole classes.

## File map

- Create `packages/league/src/scout-tags.ts` (the tag ids and labels, `Standing`, `Tone`, `Part`, `parsePart`, moved from `voices/bank.ts`), `packages/league/src/scout-bits.ts` (the bank), `packages/league/src/scout-note.ts` (personas, tags, feeling, who speaks, the note; replaces `scout-voice.ts`).
- Delete `packages/league/src/voices/` (twelve files), `packages/league/src/scout-voice.ts`, `packages/league/test/voice-bank.test.ts`, `packages/league/test/scout-voice.test.ts`.
- Modify `packages/league/src/report.ts`, `said.ts`, `tuning.ts`, `index.ts`; tests `scout-bits.test.ts`, `scout-note.test.ts` (new), `said.test.ts`, and any league test that reads `said.voice`.
- Page (Task 3): `apps/game/src/protocol.ts`, `views-prospects.ts`, `views-staff.ts`, `ai-voice.ts`, `ui/prospect-panel.ts`, `ui/prospects.ts`, `ui/staff.ts`, `apps/game/index.html` (the `.pp-`, `.m-` and box rules), and their tests.

---

### Task 1: The bank of pieces, who speaks, and the note (league)

**Files:** as in the file map (league part).

**Interfaces:**
- Consumes: `findingsOf`, `writtenOf`, `knownOf`, `tagsOf` (moved unchanged), `standingOf` (moved unchanged), `staffView` (`gem`, `flag`, `ourRank`, `consensus`, `range`), `ENTRY` / `CATALOGUE` (`report-findings.ts`), `fits`, `hashString`.
- Produces:

```ts
// scout-tags.ts
export type Part = { text: string; need: Cond[]; tone: 'hedge' | 'sure' | null; top: boolean };   // prefix tokens: a body condition, `hedge` | `sure`, `top`
export function parsePart(raw: string): Part;                                                      // an unknown token throws
// scout-bits.ts
export type Feeling = 'must' | 'for' | 'fine' | 'against' | 'bust';
export type Bits = {
  plus: Record<string, readonly string[]>;     // by finding key said as a good thing: every trait key, every like, every good character finding
  minus: Record<string, readonly string[]>;    // by finding key said as a bad thing: every worry, every bad character finding
  lead: Record<'must' | 'for' | 'against' | 'bust', readonly string[]>;   // a first sentence about the gap, some of the time
  push: Record<Feeling, readonly string[]>;    // a last sentence about the pick, some of the time
};
export const BITS: Bits;
// scout-note.ts
export type Persona = { talk: 1 | 2 | 3; tone: Tone; attitude: 'hard' | 'soft' | 'none' };
export function personasOf(seed: number, scouts: readonly Scout[]): Map<string, Persona>;
export function isBust(v: { flag: 'overrated' | 'safe' | null; consensus: number }): boolean;      // overrated and consensus <= TUNING.scouting.note.bustBoard
export function feelingOf(standing: Standing | null, v: { gem: string | null; flag: 'overrated' | 'safe' | null; ourRank: number; consensus: number }): Feeling;
export function speaks(seed: number, scoutId: string, prospectId: string, feeling: Feeling, standing: Standing | null, views: number, persona: Persona): boolean;
export type NoteInput = { seed: number; scout: Scout; persona: Persona; prospectId: string; body: Body; feeling: Feeling; high: boolean;
  found: { key: string; side: 'plus' | 'minus'; strength: number }[]; slots: Record<string, string> };
export function piecesOf(input: NoteInput): { key: string; side: 'plus' | 'minus'; text: string }[];   // the chosen pieces, in the order said
export function note(input: NoteInput): string | null;
// report.ts
Report.said: { by: string; text: string; feeling: Feeling } | null;
Report.bust: boolean;
// index.ts: export `isBust`, `personasOf`, `type Persona`, `type Feeling`, `type Standing`, `type Tone`, `SAID_MAX`, `clean`, the said.ts functions; `VOICE_LABEL`, `GUIDE`, `VoiceId` are gone.
```

**Rules:**
- `TUNING.scouting.note = { bustBoard: 64, must: 1.6, speak: { must: 0.95, bust: 0.95, for: 0.8, against: 0.8, top: 0.3, fine: 0.06, perView: 0.03, fineMax: 0.3, talk: [0.8, 1, 1.25] }, lean: 0.6, attitude: { hard: 1.6, soft: 0.5 }, jitter: 0.25, other: 0.7, lead: 0.4, push: { must: 0.9, bust: 0.9, for: 0.6, against: 0.6, fine: 0.3 }, topCeil: 82, topStrength: 2 }` (`topStrength` is in units of `TUNING.scouting.findings.show`).
- `personasOf`: `talk` and `tone` exactly as today; `attitude` from `hashString('attitude|seed|id') % 4`: 0 hard, 1 soft, else none. Nothing else (no voice, comps, pet).
- `feelingOf`: `bust` when `isBust`; `against` for standing `down`; `must` when he is a gem and `ourRank <= consensus - must × gap` (`gap` as in `standingOf`); `for` for `up`, `sleeper` or any other gem; else `fine`.
- `speaks`: nothing before the lead scout has seen him `findings.word.minViews` times. Then a chance: `speak[feeling]` (for `fine`: `speak.top` when standing is `top`, else `fine + perView × (views − minViews)` capped at `fineMax`), times `speak.talk[talk − 1]`, capped at 1; he speaks when `unit(hashString('speaks|seed|scout|prospect')) <` that chance.
- `found` (built in `report.ts`): the findings the report knows now, each once: his known traits (plus), known likes (plus), known worries (minus), known character findings (plus or minus by the finding). A finding with no entry on its side in `BITS` is left out.
- `piecesOf`: weight of a finding = its strength × (1 ± `jitter` by `hashString(scout|prospect|key)`) × (1 + `lean` when the finding is what the scout's leaning reaches for: `size`: the size and strength findings; `skill`: hands, shot, skating; `numbers`: production and league facts; `small`: the small and thin worries) × (`attitude.hard` or `.soft` for a character finding on the minus side). The side he argues: plus for `must` and `for`, minus for `against` and `bust`, the heavier side for `fine`. He says `talk + 1` pieces: the heaviest of the argued side, and, with chance `other` when there is one, one from the other side (never more from the other side than from his own). For each finding one piece from its list: eligible by body and tone, a `top` piece only when `strength >= topStrength × show` and `high` (the staff's range tops out at `topCeil` or more); walk the eligible list by the prospect's place plus a scout offset, as `pickPart` does today.
- `note`: the other side's piece first, the argued side last; with chance `lead` (never for `fine`) a `lead` sentence in front; with chance `push[feeling]` a `push` sentence at the end. Joins: pieces of one side by `, ` or ` and `; a turn to the other side by `, but `, or a new sentence, or a new sentence ending `, though.`; at most two pieces a sentence. A piece is written lower-case with no end mark and is capitalised when it starts a sentence (`I`, `I'd`, a slot and a word in capitals stay). Slots as today plus `{board}` and `{ours}`; a piece or sentence whose slot has no value is not eligible. At most 260 characters: drop the push, then the lead, then the lightest piece until it fits. Null when no piece is eligible.
- `report()`: `said` only when `speaks`; `said.by` the lead scout's name; `bust` from `isBust(view)`. `standing` stays on the report.
- `said.ts` `saidKey`: `by | feeling | strength tags | concern tags | character words` (no voice, no comp), so a text stored under an old key is never shown.

**The pieces (binding on the writer; the owner's own words and samples are in the implementer rules):**
- `plus` and `minus`: at least 4 pieces a finding, at least 2 of them with no prefix and no slot; a `top` piece where a finding can be outstanding. `lead`: at least 8 each. `push`: at least 12 each.
- Every piece is true of its finding whatever else is true of the man (open `report-findings.ts` and read what each finding tests). No figure unless a slot fills it.
- Talk: short, contractions, a clause he might drop the subject from ("good motor", "lacks some size", "should keep growing", "hands are fine, nothing special", "quit on a couple of backchecks the night I was there"). At most 70 characters a piece, 90 a lead or push.
- Hedge words (might, maybe, probably, I think, I guess, not sure, seems, likely) only in `hedge` parts.

- [ ] **Step 1: Write `scout-bits.test.ts`** (the gate): every key a finding can make (walk `CATALOGUE`, the trait keys, the character findings `findingsOf` can return) has its list on the right side with the counts above; every part parses; lengths; slots are known ones; hedge words only under `hedge`; no "club"; no piece matches the self-talk pattern `/\bI('ve| have)? always\b|\bmy (kind|type) of\b|\bin my (day|years)\b|\bold[- ]school\b|\bcall me\b|\bI'?m a (guy|man|scout)\b|\bI (value|prefer|tend to)\b|\bgrain of salt\b|\bweigh that\b/i`; a body word (big, tall, small, short, light, heavy and the like, with the idiom list of today's gate) only with its condition or under a size, small or thin finding; no text twice in the bank; goalie findings' pieces name nothing a skater does.
- [ ] **Step 2: Write `scout-note.test.ts`**: personas pure and from the seed; `feelingOf` and `isBust` on hand-built views (a 30 against 18 is `bust`; a 230 against 180 is `against`, not `bust`); `speaks` false under `minViews`; over the 2027 class of two seeds with each scout alone at 2, 3 and 5 viewings: between 5% and 35% of the men a scout could speak of get a note, at least 85% of `must` and `bust` men do; every note's pieces belong to findings the report knows; no `top` piece on a man whose range tops out under 82; with an exact scout every piece's finding is true of the man; Review Focus 1, 2, 3, 5; in at least 85% of `against` and `bust` notes the minus pieces are at least as many as the plus pieces and the last piece is a minus one (the same for `for` and `must` with plus); a size-leaning scout's notes use a size or strength piece more often than a scout with no leaning does on the same men, and in under 70% of his notes; a talker's notes are longer on average than a man of few words'; a scout's notes over a class use at least 40 different pieces; the same state gives the same note twice; a save round trip gives the same notes; an old save with `voice.said` under the old key loads and `saidFor` with the new key returns null.
- [ ] **Step 3: Run, expect FAIL.**
- [ ] **Step 4: Write `scout-tags.ts`, `scout-bits.ts`, `scout-note.ts`; change `report.ts`, `said.ts`, `tuning.ts`, `index.ts`; delete `voices/`, `scout-voice.ts` and their two tests; fix every league test that read `said.voice` or a persona's voice.**
- [ ] **Step 5: Run the new tests, the whole league suite and `npm run typecheck` (the page will not compile until Task 3: report the page's type errors, do not fix them here). Pins unedited.**
- [ ] **Step 6: Print 300 notes (a throwaway script outside the repo), read 80, quote 30 in the report with the man's chips beside each.**
- [ ] **Step 7: Commit** (`Scouts: a note is a person talking (pieces by finding, who speaks, busts); the eleven voices are gone`).

### Task 2: What he saw and what he thinks (league)

The owner, looking at version 60 (2026-12-14): "right now the ai voice just says what i already know. his name, his height, and then it just lists his strengths and weaknessess ... thats not what i want". The cause: the note was handed exactly what the card shows and told to use only that. The owner again, the same day: "your still thinking too black and white. the scout doesnt ALWAYS need to say something I don't know, but it shouldnt just repeat back to me what his strengths and weakness are plainly. If his stregnths say \"hands\" the scout can say something like \"the hands on this kid are like nothing ive ever seen...\" ... it donest need to try to find something else to talk about if there is a glaring strength that is his feature". So the fault is the plain list, not the subject. A note is a scout reacting to a kid: he can dwell on the very strength the card shows, with feeling, when it is what makes the player; and he has more to reach for when it fits (a night he was in the building, what he would do, how sure he is, a colleague who disagrees). None of it is required in any one note. This task gives the note that material and marks a standout; Task 3 hands it to the AI.

**Files:** `packages/league/src/report.ts`, `scout-note.ts`, `scout-bits.ts`, `report-words.ts`, `tuning.ts`, `said.ts`, `types.ts`, `index.ts`; tests `packages/league/test/scout-note.test.ts`, `scout-bits.test.ts`, `report.test.ts`, `said.test.ts`, and any test that spells the two character words below.

**Interfaces:**
- Consumes (Task 1): `note`, `piecesOf`, `BITS`, `Feeling`, `Report.said`, `Report.bust`, `saidKey`; and `lastGames` (`games.ts`), `Report.views`, the staff read's `sure`.
- Produces:

```ts
// report.ts
export type Saw = { date: string; opponent: string; away: boolean; did: string };
Report.facts: {
  decides: string[];   // the side he argues (plus for must / for / fine, minus for against / bust): the first plain piece (no prefix, no slot) of each known finding, in piecesOf's order for this scout, at most 3; the first is the one thing
  other: string[];     // the other side, same rule, at most 2
  saw: Saw[];          // at most 2 games the staff watched this season (lastGames(st, p, 40) with `seen`): his best night first for must / for, his worst first for against / bust, his best then his worst for fine
  seen: number;        // times the lead scout has watched him
  season: string | null;   // "41 games, 22 goals, 30 assists"; a goalie "28 games, .914"; null before he has played
  becomes: string | null;  // his type in the words the card uses, when known
  comp: string | null;     // the comparison's name, when known
  sure: 'low' | 'medium' | 'high';
  colleague: { name: string; side: 'higher' | 'lower' } | null;   // the other staff scout with at least findings.word.minViews viewings whose stars for him differ most from the lead scout's, when they differ at all
  standout: string | null;   // the label of his one finding that is outstanding (the `top` test of Task 1: strength and ceiling), the strongest when there are two; null for most men
  rounds: { ours: number; board: number };   // the draft round each rank falls in: min(7, ceil(rank / 32))
} | null;                // null exactly when `said` is null
// said.ts
export function keepSaid(st, prospectId, k, text): LeagueState;   // no setting any more: it keeps whenever the prospect exists and the text is not empty
// `setAiVoices` and `LeagueState.voice.ai` go (an old save's `voice.ai` is ignored)
// scout-bits.ts
BITS.saw: { good: string[]; bad: string[] };   // one spoken sentence about a watched game, slots {did} and {opp} only
```

**Rules:**
- `did` (a skater): goals and assists in words ("two goals and an assist", "a goal", "three assists", "no points"), then " on N shots" when he had a shot; a goalie: "31 saves on 33 shots". "Best" and "worst" by points, then goals, then shots (a goalie: by save share).
- A man with a `standout`: the built-in note leads with that finding's `top` piece and gives it room (it is not traded for a `saw` sentence, and one other piece at most follows it before the push).
- Fewer things, said with more weight (the Task 1 notes read as the chips in a row when a talker says four of them: "Finds loose ones in the crease, reads the play well. Gets it off before the goalie's set, in the right spot in his own end."): a note names at most two findings for talk 1 and 2 and three for talk 3, a `saw` sentence counting as one; `piecesOf` keeps the heaviest. A note with no lead and no push (a `fine` note) is never more than two findings. Tests: the count over the classes; no note is four findings long.
- `saidKey` also carries the two `saw` dates, so a new watched game asks the AI again.
- The built-in note: with chance `TUNING.scouting.note.saw` (0.5; seeded by scout and prospect) and a watched game to tell, one `BITS.saw` sentence (good for must / for / fine, bad for against / bust) joins the note in place of its weakest piece, before the push. `BITS.saw`: at least 10 each way, each a whole sentence a scout would say out loud about one night ("{did} against {opp} the night I was there."), at most 90 characters filled; no piece claims more than the line shows. The note still passes every Task 1 bar (length, joins, no slot left).
- Character words (`report-words.ts`): `CHARACTER_WORDS.timing.up` reads `Early developer` and `CHARACTER_WORDS.timing.down` reads `Slow to develop` (the owner: "wtf does an \"early\" character mean"); nothing else about the finding changes; tests that spell the old words follow the new ones.

- [ ] **Step 1: Write the failing tests.** `facts` is null with no note; `decides` and `other` hold only known findings on the right sides, in `piecesOf`'s order, every entry a `BITS` piece with no slot; `saw` holds only games `lastGames` marks `seen`, in the order the feeling asks for, and `did` matches the game's line (a hand-checked skater night and a goalie night); `colleague` on a hand-built staff of two; `rounds` for ranks 1, 32, 33 and 250; `saidKey` changes when a new game is watched; `keepSaid` keeps with no setting; an old save with `voice.ai` loads; over the 2027 class of two seeds: between 30% and 70% of notes of men with a watched game carry a `saw` sentence, every note stays under 260 characters with no `{`, and no `saw` sentence names an opponent or a line that is not in his games; the `BITS.saw` gate (counts, slots, lengths, no "club").
- [ ] **Step 2: Run, expect FAIL. Step 3: Write it. Step 4: The whole league suite, `npm run typecheck` (the page's own errors from Task 1 are expected and listed in the report), pins unedited.**
- [ ] **Step 5: In the report, quote 20 built-in notes that carry a `saw` sentence and the `facts` of five men, and answer the question in `docs/superpowers/the-point.md`.**
- [ ] **Step 6: Commit** (`Scouts: what he saw and what he thinks (facts for the note, a night he watched, clearer character words)`).

### Task 3: The page, and the AI writes the note by default

The owner (2026-12-14): "ai voices should not be a switch either. it should automattically be on. thats the main point of this game, is that these people we are talking to and watching play and managers and scouts are not planned, or scripted things". So the AI writes every note when it can; the built-in note is what shows first and what stays when the AI is not there. And the note tells him something the card does not (Task 2).

**Files:** as in the file map (page part).

**Interfaces:**
- Consumes: `Report.said { by, text, feeling }`, `Report.bust`, `Report.facts` (Task 2), `saidKey`, `keepSaid`, `saidFor`.
- Produces:

```ts
ProspectRow.bust: boolean;  ProspectRow.word: boolean;             // word: the man has a note
ProspectPanelView.ai: { k: string; text: string | null; prompt: string } | null;   // null only when the man has no note
// the staff view loses `voice`, `talk` and `aiVoices`; the requests lose `aiVoices`
promptFor(f: { last: string; goalie: boolean; facts: NonNullable<Report['facts']>; character: string[]; ours: number; board: number; feeling: Feeling; talk: 1 | 2 | 3; tone: Tone }): string;
```

**Rules:**
- No switch anywhere: the AI voices switch and its "Not available" label go from the Staff page. The Staff rows lose the voice and talk labels.
- Panel: the note box only when `rep.said !== null`; it shows the stored AI text when there is one for today's key, else the built-in note at once. Then, when there is no stored text, no request for this man and key is in flight, none failed this session, and the viewer has not refused this session: `sampleOf()` then `askScout` with `modelTier: 'default'`; an answer is stored (`saidAi`) and replaces the text on screen if the panel still shows that man; a refusal (`not_granted`) is remembered for the page session only (nothing is written to the save, nothing is shown); any other failure changes nothing. Never from a list, only from an open panel. The text is set with `textContent`.
- Signed with the scout's name in capitals, nothing after it. A red box `BUST` (`span.box.box-bust`) beside the name when `rep.bust`; the headline word `OVERRATED` goes.
- Lists (Draft and Prospects), the owner 2026-12-14: "gems also should be green, not yellow, and have its own place, where you can click to sort down by gems, or busts. gems/busts should use the same category, like ceiling, comp, etc." One column `Gem / Bust` (key `call`, class `c-call`) in the scouting columns, after `Ceiling`: a green box `GEM` (`span.box.box-gem`, its title the kind: Boom or bust, Ready early, Sleeper, Late bloomer) or a red box `BUST` (`span.box.box-bust`), a faint dash otherwise. Its header sorts like any column: the first click puts gems on top (the furthest above the lists first), the second puts busts on top (the furthest below first); men with neither stay under both. The `◆` beside the name goes. The mark for a man with a note is `“` with title and aria-label `A scout’s word`; Show reads Everyone, Saved, Gems, Busts, Scouted, Scout’s word (ids `all`, `saved`, `gems`, `busts`, `scouted`, `word`). `ProspectRow.call: number | null` carries the sort value (spots above the lists for a gem, the negative for a bust, null for neither).
- Gems are green everywhere (`var(--win)`): the box, the panel's gem headline (`.pp-head.gem`), the Staff page's gem count. Nothing about a gem is yellow.
- "the stars are too small btw" (the owner): the ceiling stars are 18px in the lists (14px today), 24px in the panel's head (18px today), 16px in the panel's scout rows (14px today) and 18px on the prospect card (15px today). The lists still fit at 390 with no sideways scroll of the page (the table scrolls in its own box).
- `promptFor` (exact frame, one paragraph): "You are a hockey scout on the phone with your general manager about a draft prospect. He has the player's card open: he can already see the name, size, position, team and the list of strengths and concerns, so do not read them back to him. Talk to him the way you would about a kid you have watched and have a feeling about. {Two | Three | Four, for talk 1 | 2 | 3} short sentences at most, under 300 characters, plain text, no quotation marks, no lists. Talk about what stays with you; you do not have to cover everything, and you do not have to use every note below. {standout line} {lean line} If it comes naturally you can bring up a night you watched him, what you would do with the pick, how sure you are, or a colleague who sees him differently; none of that is required. Do not talk about yourself or how you scout. {tone line} Everything you say about him must come from your notes below: add nothing that is not there, invent no numbers and no games. Call him {last} or he. Name no other real person except the comparison. Say team, not club."
  Then "Your notes:" and one line each, a line left out when it has nothing: `What stands out above everything:` `standout`; `What decides it for you:` the `decides` entries joined by `; `; `On the other side:` `other`; `Nights you watched him:` each `saw` as `{date}, {at | against} {opponent}: {did}` joined by `; `; `Times you have seen him:`; `His season:`; `What you think he becomes:` `becomes`; `Reminds you of:` `comp`; `Character:`; `Your list:` ours and `round N`; `Public lists:` board and `round N`; `How sure you are:` `sure`; `A colleague:` `{name} has him {higher | lower} than you do`.
  Standout line, only when `standout` is not null: "One thing about him is special and it is why he is where he is: dwell on it, in your own words, the way you would if you had seen it yourself." Otherwise nothing.
  Lean lines: `must` "You want your team to draft him and you would not wait: say so."; `for` "You have him higher than the public lists and would take him ahead of where they have him."; `fine` "You have him about where the public lists do."; `against` "You have him lower than the public lists and would let another team take him there."; `bust` "The public lists have him high and you do not believe it: you would not spend that pick on him." Tone lines as today.
- CSS: `.box-bust` red like the UFA box, `.box-gem` green the same way; the list mark back to the serif quote.

- [ ] **Step 1: Rewrite the page tests.** A panel with and without a note; with a stand-in `sample` the AI text replaces the built-in note and is stored, with no switch pressed; a second open asks nothing; a refusal leaves the built-in note, writes nothing and stops asking for the session; no `window.claude` shows the built-in note and asks nothing; an answer with markup is shown as plain text; the BUST box in the panel; the `Gem / Bust` column in both lists (a green GEM box with its kind as title, a red BUST box, the two sort orders, no `◆` by a name); the star sizes; the Show list and the Busts filter; the Staff page has no switch and no labels, and the exact key list of the staff view; `promptFor`: each lean line, the frame's "do not read them back", the standout line only for a man with a standout, no `undefined`, no line for an empty part, the name appears once (the "Call him" line) and the height and team not at all, a watched game's line as given, "club" only in "not club"; an old save opened on the page shows no stale AI text; the character chips read the new words. **Step 2: Run, expect FAIL. Step 3: Change the page. Step 4: Both whole suites, `npm run typecheck`, pins unedited.**
- [ ] **Step 5: Build the single file, open the Draft page, a panel with a note, a panel of a bust and the Staff page at 1280 and 390; no sideways scroll; screenshots named in the report. Answer the question in `docs/superpowers/the-point.md` in the report.**
- [ ] **Step 6: Commit** (`Scouts page: the AI writes the note when it can and says what the card does not, a note for some, BUST, no voice labels, no switch`).

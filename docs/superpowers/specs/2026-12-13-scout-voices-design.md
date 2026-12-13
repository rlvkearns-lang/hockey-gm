# Scouts' words: fewer, personal, different each time

Owner, 2026-12-13: "at the moment there is a few too many scouts words, and they're not personal enough. I think i want them to be more personalized, like different each time. Maybe an ai agent can choose what to say or something, but also we can have a database of things that they can say or something. more personality between scouts."

What is wrong today (twelve reports printed from the game): a player gets up to eleven lines (two traits, up to four likes, three worries, a character note, the scout's word). Each voice has exactly one wording per finding, so one scout says the same line about every player with that strength; the same pairs came back twice in twelve. There are five voices for seven scouts and nothing on screen says who a scout is.

Lines marked **[my call]** are Claude's.

## 1. Fewer words

A report becomes **[my call]**:
- **Strengths**: up to three short tags (one or two words: "Shot", "Hockey sense", "Motor", "Size"). **Concerns**: up to two tags. Coloured chips, strengths in the high colour, concerns in the low colour.
- **Character**: his words as chips, as today (no note sentence).
- **The scout's take**: one short paragraph in the scout's own voice, one to three sentences. It is the only prose on the report. It covers, as far as he knows them yet: the first thing he sees, the main strength, the main worry, and where he would take him or who he reminds him of.
- Type, stars, range, comp, and the list of who saw him stay as they are.

What is known is still earned by viewings exactly as today (traits at 2, type / likes / worries at 3, comp at 4, character at 5): tags appear as they are learned and the paragraph grows a sentence at a time. What was already written does not change wording when more is learned.

## 2. Each scout is a person

- Every scout has a **persona**, fixed for good, made from his id and the game's seed (nothing new in the save; old saves get personas at once):
  - a **voice**, one of eleven: plain, blunt, old school, by the numbers, warm (today's five) and dry, storyteller, teacher, salesman, skeptic, formal **[my call]**. No two scouts on one staff share a voice.
  - how much he **talks**: a man of few words (one sentence), ordinary (two), a talker (three).
  - **pet phrases**: two openings and a sign-off that are his alone on that staff.
  - how **sure** he sounds, from the `sure` he already has (a hedger says "might", a sure one never does).
  - whether he **reaches for a comparison** when he knows one.
- What he over-rates (his leaning) stays hidden, as today: the GM learns it by reading him.
- The Staff page shows two labels under his name: the voice ("Dry", "Old school", "By the numbers" …) and "Few words" / "Talker" when he is one.

## 3. Different each time: the database

- The paragraph is assembled from **parts**: an opening, a strength clause, a turn ("but", "My one worry:"), a worry clause, a verdict or a comparison. Each voice has its own bank of every part.
- Size **[my call]**: per voice 12 openings, 6 clauses for each of 15 strengths, 5 for each of 17 worries, 8 verdicts for each of 5 standings (top of the class, ahead of the board, a sleeper, behind the board, agrees), 8 turns, 6 comparisons, 3 lines for each of 5 leanings, 6 sign-offs: 262 parts a voice, about 2,900 in all, each under 90 characters. Thousands of paragraphs a voice.
- **Spread out** **[my call]**: a scout walks each bank in the class's fixed order (the part is chosen by the player's fixed place in the class, offset by the scout), so every part gets equal use and neighbours in the class never get the same one. A player's paragraph is the same every time it is opened and the same from a save; it changes only when what the scout knows changes.
- When the staff's rank is clearly off the board's (ahead, a sleeper, or behind), the scout always says so, whatever else he leaves out.
- A part that names a body, a position or a role is only said of a man it is true of (as today's conditions).
- The bank is **written ahead of time by an AI** and lives in the code as data; tests check every voice has every part, lengths, no duplicates, no real names, no "club", and that slots are filled.
- The old one-line-per-finding bank is retired.

## 4. An optional live AI voice

Checked: the page can be given the ability to ask Claude while it is open (the artifact's `sample` capability; the viewer is asked for consent once; a viewer without it gets nothing).

- A setting, **"AI scout voices"**, off until turned on **[my call]**. Turning it on asks for the consent.
- When on and available: opening a prospect's report asks Claude to write the scout's paragraph from the same facts (tags, type, numbers, comp, where the staff rank him) and the scout's persona, one to three sentences. The answer is kept in the save for that player and that state of knowledge, so it reads the same afterwards and is asked for once.
- While it is being written, and whenever it is off, fails or is refused, the database paragraph shows. The league never waits on it and plays the same with or without it.
- The answer is treated as plain text, capped in length. The request tells it: invented people only, no quotes from or claims about real people beyond the comparison already given.
- Friends opening the shared game each get their own consent; without it they see the database voices.

## 5. What must not move

- What a scout knows, his read, ranks, gems and the staff's draft choices are untouched: only wording and layout change. The with-prospects ten-season pin does not move.
- Tests that pin today's report sentences are rewritten to the new shape (they are bars of the scouting plan, about wording).
- `TUNING.scouting.gem` is never edited. Hidden numbers stay hidden.

## 6. Build order

1. League: personas, tags, the paragraph engine and the no-repeat rule, with the plain voice complete.
2. Content: the banks for all eleven voices, with the bank tests.
3. Page: the report's new layout and the Staff page labels.
4. The optional AI voice: the setting, the request, the saved answer, the fallback.

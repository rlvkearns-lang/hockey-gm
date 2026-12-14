# Deferred minors for the final fix wave (Talk plan)

Collected by the controller from the task reviews. The final reviewer judges which matter; the fix wave takes those plus the final review's own findings.

## League (letters, Task 2)
1. A tie in viewings gives "{other} has seen more of him".
2. A sent man seen 9+ times by a scout who is not the lead gets no reply.
3. An ask at 9+ games with no note says "eight times".
4. "plays" / "player" count as one word family in the family check (false friend).
5. `clause()` lacks "there's" / "the"; `bare()` drops the "but" turn for "he's a hot head".
6. "Send me back" is said while a trip is already waiting.
7. "I've gone from liking him to wanting him." presumes he liked him.
8. Two `console.log` lines in tests.
9. Weakest rewrites of bank pieces: "he's lazy, plain and simple", the "a lot" trio, "he can really fly".

## League (draft, Task 3)
10. `passedHis` dedupe reads memos, which are capped at 40.
11. `must[4]` "You know where I am on {last}. I'd take him here." sits beside `must[1]` "It's {last}. You know where I stand on him.": the same sentence twice in one bank.
12. `after.took[6]` "Good, I think we did all right there." names no one.
13. `still[1]` "We already passed on {last}. I wouldn't do it again." scolds in a tone a soft scout would not use.
14. `lineOf`'s `near` is his last line of any date, not the one just before.
15. The family check is untested on `still` / `must` lines.

## Page (Talk, Task 4)
16. T.18 gap: "newer" should be judged only among lines that carry choices; today an unanswered letter loses its buttons after a plain reply or a draft line about the same man and can no longer be answered.
17. No test that thin lines stay out of the "What you told him before" block.
18. A page test imports `thinLine` from the league source by relative path; export it from the league index.
19. `rep(v)` in `prospect-panel.ts` shadows a local `rep`; rename.
20. Opening a thread autosaves even with nothing unread.
21. Stored lines drop out of the "newest three", so each visit asks the AI for three more, older lines.
22. `askLines` keeps asking after the GM has left the thread.
23. `new` passes `talk: true` always (works only because the worker always has growth and a class).
24. A team name printed "HOLY Angels" in a letter (casing from the data).

## Page (draft band and record, Task 5)
25. The Staff page's count label "GEMS" is a word; the owner's rule is a drawn gem, never the word.
26. No sign that a name in the band opens a panel.

## Rookie plan leftovers (same wave)
27. A comment should say real prospects get the ready draw too.
28. A test's "thin tail" comment is stale.
29. Scorecard `readyKids` detail filter.
30. The findings test repeats the ready condition.

## For my own look before publishing (not for the builder)
- The Ask jump from a prospect's panel to the thread, then Back, on the built page.
- An old save (v63) loads, Talk shows "No messages", a month step writes the first letters.

## Added after Task 5's fix re-review
31. `heard` in `ui/draft.ts` is made per page visit: ids already read are re-sent and autosaved on every visit to the draft page.
32. `putWords` matches a last name with a case-sensitive `indexOf` and no word boundary: "Lind" links inside "Lindgren".

## Left after the final fix wave (for the next wording pass)
- One letter can say "X's the best part of his game" twice ("Shot's the best part of his game. Skating's the best part of his game.").
- A bust letter that opens with top praise and gives three words of reason.
- Second letters share a skeleton ("Saw him three more times." then one finding); "Still where I was on him." from three scouts.
- 45 of 84 first letters end on an "I'd ..." sentence.
- A cooler letter draws the soft half of the pushes even when he is moving from against to bust.
- `spokenTeam` leaves ERIE, OWEN Sound, Saint JOHN, OMSK Jr., BARS Kazan, Sault STE. Marie in capitals.
- "a goal and four assists on two shots"; "I'd have him ahead of 20".
- A man sent to a scout who is not his lead can get no `again` letter that month.
- `said` on a call is not capped on load; with every cap full the talk part is about 625 KB (closed save about 3.9 MB of 6).

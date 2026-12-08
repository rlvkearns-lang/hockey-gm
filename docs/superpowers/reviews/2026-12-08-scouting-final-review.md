# Final whole-stage review (opus; base 606f57a, head 5b49b0b) — saved by the controller from the reviewer's hand-back

Verdict: ready after fixes. No Critical.

Clean: engine/sim/debug/viewer and old data JSON unchanged (only comps.json new, held in a worker variable); no Math.random/Date in the league; every scouting stream has a new label, none collide; save growth capped (`dropGone` prunes viewings, seenIn, learned, sent, sentFor; game logs never stored); old saves load (`withScouts`, all new fields optional; a resumed draft recounts goalies from picks); no hidden field in any view; real prospects guarded everywhere; staff pick at 0:00 = the same `choose` as auto draft; one `goalieSqueeze` for all boards and picks; no "club" in text.

Important
1. report-words.ts:733-737 comp templates: the warm voice ("I loved watching {comp}", "{comp} was a joy to watch", "and that is a good thing", "I like that type") states an opinion about a real player; the oldSchool voice ("His name was {comp}", "{comp} played it the same way", "plays like {comp} did") is past tense for men still playing. Fix: plain, tense-neutral likenesses.
2. scouting.ts `staffView` → `boardOf(st, p.year)`: after `startNextSeason` removes a class's unpicked men, a held prospect's panel shows OUR RANK / CONSENSUS, "◆ SLEEPER · N SPOTS HIGHER" / "OVERRATED" and the row's ◆ against the few drafted men left of his class. Fix (page): in `rowOf` and `prospectPanelView`, ourRank, consensus, gem and the gem/flag headline are null when `p.club !== null && p.year !== classYear(st)`.

Minor
- The user's staff pick takes no `goalieEase` off a goalie while our board takes 3 (can wait; changing it moves the with-prospects pin).
- report.ts `characterOf`: "work" reads the next three seasons from `st.season`, so a held prospect's work words can change each summer.
- CLASH lacks lovedInRoom / sticksUp against ego / disloyal.
- `setClockRepaint` never cleared on leaving the Draft page (harmless).

Triage of the deferred list — fix now: the comp opinion (Important 1); Side F #5 star colours as tokens; the clash pairs. Can wait: test hygiene items; page polish items; the scorecard edge rows (owner told); S.13 closed save 5.96 of 6 MB (the next stage that adds save data must slim it first).

Not verified: no tests or scorecard run; report-words.ts read only at {comp} and CLASH; no pre-stage save replayed (traced in code); board speed with ~300 rows not measured; size of the character drift.

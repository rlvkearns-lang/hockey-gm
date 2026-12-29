# Living League

Give the GM a reason to stop. A scout saw something that changes the draft decision. Another GM put a real offer on the table. Let the GM decide whether to investigate, delegate or keep simming. Quick sim must stay quick.

Read [The point](superpowers/the-point.md) and the notes on [people](superpowers/specs/notes-people.md), [screens](superpowers/specs/notes-screens.md) and [the GM job](superpowers/specs/notes-gm-job.md) before assigning work.

## Director handoff

On each redesign run, check this list against the working branch and take the first unfinished task that can proceed. Record a blocker beside a dependent task and continue with the next independent one. Assign separate files and tests to each worker. The integration owner handles shared types, routing, worker messages and styles. Review the diff and record checks and remaining gaps in the [redesign checklist](redesign.md). As each worker finishes, give them the next independent item immediately. A commit is a checkpoint within a run. Keep going until the approved queue is complete, only dependencies remain, or a run limit requires a handoff.

### Redesign queue

These tasks can run in parallel. Paths start at `apps/game/src/`. Each owner adds focused tests alongside their files.

- [x] **1 · Prospect panel** — In `ui/prospect-panel.ts`, offer the existing scout question from Interview when `ask` and `onAsk` are available. Keep the interview private. Verify one explicit click opens the correct scout’s thread, a refusal stays visible and returning preserves the session transcript.
- [x] **2 · Talks** — In `ui/talk.ts`, let the GM jump to an earlier message about the same prospect in the same thread. Match a non-null prospect ID. Check repeated names, missing history and keyboard focus. Revisiting a message must not send another question.
- [x] **3 · Staff** — In `views-staff.ts` and `ui/staff.ts`, show the scout’s letter date beside the saved words and actual pick. Link only to a known prospect or player. Coordinate optional fields on `StaffCall` in `protocol.ts` with integration first. Check older calls without quotes, goalie wins and unavailable players.
- [x] **4 · League coverage** — In `social.ts`, follow an actual trade from public news to one reaction. Verify team and asset details against the recorded deal. Skip ambiguous matches. Check duplicate events and ensure private scouting and interview details stay out.

## What the code supports

- **Scouting and Talks.** In `packages/league/src/`, `scout-letters.ts` compares prior observations in `movedSince` and records the GM’s choice in `answerLetter`. In the game, `views-prospects.ts` uses `talkOf` to match the lead’s letter to current findings. Ask goes to the scout with the most viewings. These can be different people.
- **Draft history.** In `scout-draft.ts`, `afterPick` saves qualifying scout letters against actual selections, including automatic picks. A draft-table comment alone is insufficient. `callsOf` combines career and current regular-season totals. Staff shows the pick and career results. For saved quotes, `callView` also passes the letter date and a profile link when available.
- **Public coverage.** `socialPosts` rebuilds posts from current events. `draftLines` covers revealed lottery moves, first-round picks and the GM’s later selections. Trade coverage matches the full public announcement to a unique completed deal. Offers, unmatched news and ambiguous records stay out. A trade can miss the ticker when all wordings exceed 120 characters or the other-team quota is full. In `offseason.ts`, `startNextSeason` retains Talk history but resets the draft, results and news.

## Draft interviews

Interviews are optional for fictional members of the current class. Open them from the Draft board during the season, Home during the playoffs, or the lottery screen before or after the reveal. Revealing the lottery leaves time for questions. Opening the live draft ends interviews even if the clock is manual. The board marks players you met and their answers remain readable for available prospects during that session. Saves do not retain the transcript.

Questions can cite public games. Replies and follow-ups are authored, with no effect on scouting or player development. A later gameplay pass can revisit what someone said in Talks when there is new evidence. Keep private interview answers out of public coverage unless someone actually makes them public.

## Separate gameplay dependencies

- **Scouts and interviews.** `sendScout` queues the prospect. `tripScout` assigns by region or head scout. Check who actually returned before attributing a follow-up. Ground conflicting opinions in each scout’s viewings. Durable interviews need dated exchanges, participant IDs, access rules and save support.
- **Public history.** For prospect hype and draft retrospectives, retain dated public takes by speaker, player and event. Revisit them only when real outcomes warrant it. A private scout call cannot establish what a fan predicted.
- **Relationships.** Track mentorship and specific promises across seasons. Check commitments against actual usage and let the outcome affect later decisions and conversations.

**Future injury work** belongs to the simulation team. The [play notes](superpowers/specs/notes-engine-play.md#injuries-that-match-what-was-seen-owner-2026-11-23) call for injuries that fit the play. Medical updates, availability and lineup decisions need the same underlying event.

For gameplay work, compare acting and advancing past the same decision in test fixtures. Verify reload, rollover and older saves. Keep facts under league control, voices individual and quick sim independent of text generation.

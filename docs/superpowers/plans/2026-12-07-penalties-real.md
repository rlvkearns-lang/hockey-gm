# Penalties Like the Real NHL: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The stats sim calls every kind of penalty the NHL calls, at the NHL's real rates: majors, fights, misconducts, ejections, bench minors, goalie penalties and penalty shots, with penalty minutes and fights per player that look like a real season.

**Architecture:** The season's real penalties are tallied by a script into a data file of "moments" (the calls each side got at one whistle, with counts by period). `packages/sim` loads the table, draws whole moments from it, picks the men, and applies each call through one engine (box, men off the ice without a manpower effect, ejections, minutes). A second clock (the rough clock) with a per-game heat number drives scrums and fights. The league and the game then show what the sim reports.

**Tech Stack:** TypeScript strict, ESM, vitest, tsx; no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-07-penalties-real-design.md`

## Global Constraints

- Work on the branch `season`. `packages/engine`, `apps/debug` and `apps/viewer` are not touched.
- Deterministic: the seeded generator only; no `Math.random`, no `Date` in sim or league logic. State and results are plain JSON.
- Tuning constants live in `TUNING` of the package (`packages/sim/src/tuning.ts`). Real numbers live in the data file and are read through `packages/sim/src/penalty-data.ts`, never copied into code by hand.
- No existing numeric bar moves. Builders never tune to chase a red in a bar this plan does not name: stop and report.
- The existing reference rows `powerPlays` and `penaltyMinutes` (minor minutes: all minutes less majors, misconducts, game misconducts and match penalties) keep their bands and their meaning.
- Every word a person reads says "team", never "club". Screens carry labels and numbers, no sentences.
- Quoted people in social posts are invented accounts; no real person is quoted.
- A save made before this plan still loads and plays (box scores with the old penalty shape, season totals without a fights count).
- The data file names nobody. Requests to the NHL's hosts send the generic client name `hockey-sim-reference` and nothing personal.

## Review Focus

- A moment the table holds once or twice a season (five roughing minors a side, a head coach's game misconduct, a goalie's fighting major): the engine applies it without throwing, with fewer men than calls on the ice, with no forward on the ice to serve, in 3-on-3 overtime.
- A man ejected early: his line still ices a legal unit for the rest of the game, the shootout skips him, the game's ice-time and plus-minus checks (`checkResult`) still hold.
- Both sides down to three skaters when more calls come: the box's "at most two serving, a third waits" rule holds with majors in it, and nobody serves twice at once.
- Overtime: a major or a misconduct carried into 3-on-3 and into the shootout; a penalty shot in sudden death ending the game.
- An old save's box score (no `kind`, `minutes` 2 or 4) drawn by the new page; a new save's totals read by the Stats page when `fights` is missing on old rows.

---

### Task 1: The moment table, the wider result types and the engine that applies calls (nothing new is called yet)

**Files:**
- Already committed by the controller: `scripts/fetch-nhl-penalties.mjs`, `data/nhl-penalties-2025-26.json`, `data/nhl-penalties-2025-26-playoffs.json`
- Create: `packages/sim/src/penalty-data.ts`, `packages/sim/test/penalty-data.test.ts`, `packages/sim/test/penalty-engine.test.ts`
- Modify: `packages/sim/src/types.ts`, `packages/sim/src/penalties.ts`, `packages/sim/src/game.ts`, `packages/sim/src/index.ts`, existing sim tests only where a type widened

**Interfaces:**
- Consumes: the data file: `groups: { [signature]: { n, p: [n1, n2, n3, nOT] } }` where a signature is each side's calls joined with `+` and the sides joined with ` vs `, a call written `descKey:TYPEminutes` (`roughing:MIN2`); `byTypePos: { ["descKey|TYPE|minutes"]: { F?, D?, G?, bench? } }`; `fights`, `players`, `third`, `byPeriod`, `games`.
- Produces (`penalty-data.ts`):

```ts
export type CallType = 'MIN' | 'BEN' | 'MAJ' | 'MIS' | 'GAM' | 'MAT' | 'PS';
export type CallItem = { key: string; type: CallType; minutes: number; label: string; bench: boolean };
export type Moment = { family: 'call' | 'scrum' | 'fight'; a: CallItem[]; b: CallItem[]; n: number; byPeriod: [number, number, number, number]; answer: boolean };
export const MOMENTS: { call: Moment[]; scrum: Moment[]; fight: Moment[] };
/** Shares (sum 1) of who commits a call, by `key|TYPE|minutes`. */
export const CALL_SPLIT: Record<string, { F: number; D: number; G: number }>;
/** The real numbers the bars are measured against (see the design's table), computed from the file. */
export const PENALTY_FACTS: { games: number; penalties: number; pim: number; fights: number; gamesWithFight: number; gamesWithTwoFights: number; /* … one field per bar */ };
export const PLAYOFF_FACTS: { games: number; fights: number; scrums: number } ;
export function callLabel(key: string, type: CallType, minutes: number): string;
```

- Produces (`types.ts`): `PenaltyKind = 'minor' | 'double' | 'bench' | 'major' | 'fight' | 'misconduct' | 'game' | 'match' | 'shot'`; `PenaltySummary = { period; clock; side; player: string /* '' for the bench */; call: string; minutes: number; kind?: PenaltyKind; servedBy?: string; ejected?: true; answer?: true; coincidental?: true }`; `SimSkaterLine.fights: number`; `SimGoalieLine.pim: number`; `SimTeamLine.benchPim: number`; `GoalSummary.penaltyShot?: true`.
- Produces (`penalties.ts`): `Box` gains `out: { who: number; left: number }[]` (men off the ice with no manpower effect; `left` may be `Infinity` for an ejection; counted in `count`); `Penalty` gains `major?: true` (a goal never ends it). And:

```ts
/** who: skater index; -1 the bench; -2 the goalie. servedBy: skater index of the man who sits for it, or -1 when `who` sits himself. */
export type Assigned = { t: TeamState; box: Box; item: CallItem; who: number; servedBy: number };
export function applyCalls(calls: Assigned[], h: { t: TeamState; box: Box }, a: { t: TeamState; box: Box }, period: number, clock: number, out: PenaltySummary[], opts?: { answer?: boolean }): void;
```

**Rules of `applyCalls`** (the design's "What each call does", exactly):
- Minutes go to the man (`pim`), to the goalie's line, or for a bench item to `totals.benchPim`; `totals.pim` gets all of them.
- Minors (a double minor counts as two) on both sides at one whistle cancel one for one: a cancelled minor puts its man in `out` for its minutes. Exception, as today: exactly one minor a side, both boxes empty, is a coincidental pair served in `serving` (four on four), flagged `coincidental`.
- An uncancelled minor serves as today and counts one power-play opportunity for the other side (a double minor two).
- A fighting major: `out` for 300 s; `fights` + 1.
- Any other `MAJ` and a `MAT`: 300 s in `serving` with `major: true`, one power-play opportunity, unless the other side got one at the same whistle (then both go to `out`). With a `GAM` or `MAT` on the same man: he is ejected (`out`, `Infinity`) and `servedBy` sits.
- `MIS`: `out` for 600 s more than any minor he serves. `GAM` alone: ejected.
- `PS`: a summary only (`kind: 'shot'`, 0 minutes); the shot is taken by the caller (Task 3).
- The summary's `kind` follows the item; `call` is the item's label; `servedBy` is the sitter's id when it is not the offender.

`tick` runs `out` as well as `serving`; `release` skips `major` penalties; manpower still counts `serving` only.

- [ ] **Step 1: Loader tests** (`penalty-data.test.ts`): the calls in `MOMENTS` add up to the file's `penalties`; the fighting majors in `MOMENTS.fight` add up to twice `fights.total`; every moment with calls on one side only is `call`, with fighting on both sides `fight`, otherwise `scrum`; `byPeriod` sums to `n` for each; every item has one of the seven types and a label that is not its raw key; `CALL_SPLIT` shares sum to 1; `answer` is true exactly for fight moments with a boarding, charging, elbowing, kneeing, clipping, checking-from-behind or illegal-check-to-head call or a non-fighting major; `PENALTY_FACTS` equals the design's table to the digits given there (fights a game 0.233, games with a fight 19.5%, and so on).
- [ ] **Step 2: Engine tests** (`penalty-engine.test.ts`, hand-made `Assigned` lists on a prepared game; the cases of the rules above one by one, plus the Review Focus cases that the engine alone decides): a lone minor; a minor a side at full strength (4-on-4, coincidental); two minors against one (one cancels, one power play, the cancelled man back after 120 s without a manpower change); a double minor; a bench minor (team minutes, no skater's, the server sits); a goalie's minor (goalie's `pim`, a forward sits); fighting majors (5-on-5, both back after 300 s, `fights` 1 each); a boarding major with a game misconduct (300 s short-handed, a power-play goal does not end it, the man never returns, the sitter returns); a minor with a misconduct (short 120 s, the man back after 720 s); a lone misconduct; five roughing minors a side with five skaters on (no throw; as many men as are on the ice are used); for every case `totals.pim` equals the skaters' plus the goalie's plus `benchPim`.
- [ ] **Step 3: Run both files; see them fail.**
- [ ] **Step 4: Implement** the loader, the types and the engine; re-express today's `callPenalty` through `applyCalls` so that **today's games do not change**: `packages/sim/test/scale.test.ts`'s fingerprint passes unchanged, and so does every existing sim test (update the "keeps penalty minutes equal" test to the new sum of skaters, goalie and bench; that is the same rule with two more terms that are zero today).
- [ ] **Step 5:** `npm -w packages/sim run test`, `npm -w packages/data run test`, `npm -w packages/league run test`, `npm run typecheck`. Commit and push.

### Task 2: Calls and scrums come from the real table

**Files:**
- Modify: `packages/sim/src/play.ts` (the whistle), `packages/sim/src/penalties.ts` (drawing and picking), `packages/sim/src/game.ts`, `packages/sim/src/ratings.ts` (`roughF`), `packages/sim/src/tuning.ts`, `packages/sim/scripts/scorecard.ts`, `packages/sim/test/special.test.ts`, `packages/sim/test/scale.test.ts` (fingerprint), `packages/data/league.json` (rebuilt)
- Create: `packages/sim/test/penalty-mix.test.ts`, `packages/sim/scripts/penalty-scorecard.ts` (root script `sim:penalties`)

**Interfaces:**
- Consumes: Task 1's `MOMENTS`, `CALL_SPLIT`, `PENALTY_FACTS`, `applyCalls`, `Assigned`.
- Produces: `GameState.whistle: null | { kind: 'call'; on: TeamState } | { kind: 'rough' }` (replaces `penaltyOn`); `export function whistle(g, c: { H; A }, period, clock, out): void` in penalties.ts, called by the game loop when a stretch ends on a whistle; `SkaterRates.roughF`; `TUNING.penalties` loses `calls`, `doubleMinor` and `coincidental` and gains `rough: { perSecond, aggression, discipline }`, `overtime` (the factor on both clocks in regular-season overtime) and `group: { D }` (a factor on a defenceman's weight inside a pick, if the defencemen's share needs it); `npm run sim:penalties` prints every bar of the design's table with real, band, sim, and in or out.

**What to build:**
- The call clock is today's `penaltyRate` times the period's factor (the table's calls in that period over the mean of the three regulation periods; overtime: `TUNING.penalties.overtime`; playoff overtime periods use the third period's).
- When it fires on a side: draw a `call` moment by its count in that period; for each item pick the man: his group by `CALL_SPLIT`, then by `penF` among that group on the ice (no man of the group on the ice: any man on the ice; group G: the goalie); a second player item goes to a different man, except `MIS`, `GAM` and `MAT`, which go to the man of that side's first item; a bench or goalie item is served by a forward on the ice picked evenly (no forward: any man).
- The rough clock: `rough.perSecond` times the period's factor for scrums times the mean of `roughF` over the men on the ice of both sides. When it fires: draw a `scrum` moment by its count in that period; which of its two sides is home is a coin flip; each side's men by `roughF`, a different man for each player item while there are men.
- `roughF = up(aggression, rough.aggression) * down(discipline, rough.discipline)`.
- Fit `perSecond`, `rough.perSecond` and, only if needed, `group.D`. Nothing else in TUNING changes.

- [ ] **Step 1: Tests** (`penalty-mix.test.ts`, 20,000 games between the average teams the scorecard uses; each asserts the band from `PENALTY_FACTS` and the design's table): power plays and minor minutes (existing rows, read through `referenceRow`); each call with 1.5% or more of all calls other than fighting, instigator and misconducts; calls by period; defencemen's share; bench minors; double minors; goalies' penalties; majors other than fighting with match penalties. And: a team of all-30 discipline is called more than one of all-90 (existing test stays); a team of all-90 aggression is in more scrums than one of all-30.
- [ ] **Step 2: Run; see them fail. Step 3: Implement and fit.**
- [ ] **Step 4:** Regenerate the fingerprint in `scale.test.ts` (say so in the report). `npm run data:build`, then report how many players' overall changed and the largest change. `npm run sim:scorecard` (all 23 rows in band), `npm run season:scorecard`, `npm run data:sanity`: paste the before and after lines into the report. Any existing row out of band: stop and report.
- [ ] **Step 5:** `npm -w packages/sim run test`, `npm -w packages/data run test`, `npm -w packages/league run test`, `npm -w apps/game run test`, `npm run typecheck`. Commit and push.

### Task 3: Fights, heat, penalty shots, and the league's counts

**Files:**
- Modify: `packages/sim/src/types.ts` (`SimSetup.heat?: number`), `packages/sim/src/play.ts`, `packages/sim/src/penalties.ts`, `packages/sim/src/game.ts`, `packages/sim/src/overtime.ts` (export the shooter's chance), `packages/sim/src/ratings.ts` (`fightF`), `packages/sim/src/tuning.ts`, `packages/sim/scripts/penalty-scorecard.ts`, `packages/sim/test/penalty-mix.test.ts`, `packages/sim/test/scale.test.ts`, `packages/league/src/types.ts` and `stats.ts` (`fights` in skater sums and totals, optional when read), `packages/league/src/season.ts` (`heat` passed to the sim), `packages/data/league.json`
- Create: `packages/sim/test/fights.test.ts`, `packages/league/scripts/penalty-leaders.ts` (root script `season:penalties`)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: `GameState.heat: number`; `TUNING.heat = { rival, series, scrum, fight, major, halfLife, blowout, max }`; `TUNING.fights = { chance, slope, playoff: { fights, scrums } }`; `SkaterRates.fightF`; `export function shotChance(t: TeamState, i: number, opp: TeamState): number` in overtime.ts (the shootout's formula, used by both); `SkaterSums.fights`, `SkaterTotal.fights`; `npm run season:penalties` plays seasons of the real league and prints the players' bars.

**What to build:**
- Heat starts at `1 + (setup.heat ?? 0)`. After a scrum it rises by `heat.scrum`, after a fight by `heat.fight`, after a major other than fighting or a match penalty by `heat.major`; it decays toward its start with `heat.halfLife` seconds; in a third period (and later) with a gap of three goals or more it is multiplied by `heat.blowout`; it never passes `heat.max`. The rough clock's rate is multiplied by heat.
- When the rough clock fires it is a fight with chance `fights.chance × f(period) × w(home) × w(away)`, capped at 1, where `f` is the table's fights in that period over its scrums in that period (scaled so the three periods average 1) and `w(side)` is the largest `fightF` on the ice of that side over the league's reference value; otherwise a scrum. In a playoff game the fight chance is multiplied by `fights.playoff.fights` and the rough clock by `fights.playoff.scrums`; both come from `PLAYOFF_FACTS` against `PENALTY_FACTS` (rate a game), written into TUNING with the two real rates in the comment.
- A fight: draw a `fight` moment by its count in that period; on each side the fighting major goes to a man picked by `fightF`; `instigator` items go to the same man; other items to other men by `roughF`. The summary of each call of an `answer` moment carries `answer: true`.
- `fightF = exp(fights.slope × (fighting − 50))` (steep: the enforcers fight).
- A penalty shot: the fouled side's shooter is picked among its men on the ice by the weight the sim uses to pick a shooter; he scores with `shotChance`; a goal is a `GoalSummary` with `penaltyShot: true`, no assists, strength `even`, counted in the score, the scorer's goals and shots, the goalie's shots against and goals against, and nobody's plus-minus; a miss or save counts a shot and a save when on goal (**[my call]** every penalty shot that does not score is a save). In sudden death a goal ends the game.
- The league passes `heat`: `TUNING.heat.rival` when the two teams share a division, plus `TUNING.heat.series` for each game already played in a playoff series between them. `heat.blowout` is fitted to the data file's `third` numbers (rough calls a second at a gap of three or more over the rate at a gap of 0 or 1); say in the report what the data gives.
- Fit `fights.chance`, `fights.slope`, the heat numbers and, only if a Task 2 bar moved out, the two rates of Task 2.

- [ ] **Step 1: Tests** (`fights.test.ts` and additions to `penalty-mix.test.ts`; 20,000 games): fights a game; games with a fight; games with two or more; fights by period; misconducts a game; game misconducts; penalty shots; all penalty minutes; every Task 2 bar still in band. A team with a fighting-95 man on each line fights more than a team of all-40; a game given `heat: 0.5` has more scrums and fights than the same seeds at 0; a penalty-shot goal has no assists and changes nobody's plus-minus; an ejected man has no ice time after his ejection and `checkResult` passes for 2,000 games; a playoff game has fewer fights than a regular one over 5,000 seeds.
- [ ] **Step 2: Run; see them fail. Step 3: Implement and fit.**
- [ ] **Step 4:** `npm run season:penalties` over ten seasons of the real league (mean of the ten): most fights by a player, players with a fight, players with five or more, most penalty minutes, the tenth most: each inside the design's range. Paste the table and the top ten names with fights and minutes for one season into the report.
- [ ] **Step 5:** Regenerate the fingerprint; `npm run data:build` and report the overall changes; `npm run sim:scorecard`, `npm run sim:penalties`, `npm run season:scorecard`, `npm run data:sanity`, the `packages/league` `test:seasons` run: paste the lines. Any existing row out of band: stop and report.
- [ ] **Step 6:** All package tests, `npm run typecheck`. Commit and push.

### Task 4: The game shows it

**Files:**
- Modify: `apps/game/src/protocol.ts`, `apps/game/src/views.ts`, `apps/game/src/views-club.ts`, `apps/game/src/views-stats.ts`, `apps/game/src/ui/box-score.ts`, `apps/game/src/ui/stats.ts`, `apps/game/src/ui/roster.ts`, `apps/game/src/ui/player.ts`, `apps/game/src/social.ts`, the stylesheet, and their tests

**Interfaces:**
- Consumes: `PenaltySummary` (Task 1), `SkaterTotal.fights` (Task 3), `GoalSummary.penaltyShot`.

**What to build:**
- Box score, Penalties: each call on a line as now, worded `Fighting (major)`, `Boarding (major)`, `Misconduct`, `Game misconduct`, `Match penalty`, `Too many men (bench)`, a double minor `High-sticking (double minor)`, with the minutes as `2:00`, `4:00`, `5:00`, `10:00`; `served by <name>` after a call someone else sat for; `ejected` after a call that put a man out of the game; a penalty shot as `Penalty shot (<call>)` followed by `scored` or `saved`; an answer fight carries `answered the hit`. A penalty from an old save (no `kind`) reads as it does today.
- Box score, scoring summary: a penalty-shot goal is tagged `PS` where a power-play goal is tagged `PP`.
- A `FGT` column (title "Fights") after PIM on the Stats page's skater table, the roster's skater table and the player page's season line and game log; sortable where the table sorts; an old save's rows without the number read 0.
- Social ticker: new post kinds for a fight in the user's team's game, a game with two or more fights, an ejection, a penalty-shot goal, and a player passing 100 penalty minutes; at least four wordings each, invented accounts only, the existing rules for playoff games kept.

- [ ] **Step 1: Tests:** each wording above from a hand-made result; an old-shape penalty renders as before; the `FGT` column's numbers equal the totals; posts appear for a result with a fight and never quote a real person's name as the speaker.
- [ ] **Step 2: Run; see them fail. Step 3: Implement.**
- [ ] **Step 4:** `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`. Screenshots into `apps/game/shots-game/` at 1280 and 390: a box score with a fight and a misconduct, the Stats page sorted by `FGT`, the ticker showing a fight post. Look at them.
- [ ] **Step 5: Commit and push.**

# Stats Sim and First Playable Season Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner picks a real NHL club, sets lines, and sims the 2026-27 season in seconds on one page, with standings, box scores and stat lines that look like the NHL.

**Architecture:** A statistics-based game simulator (`packages/sim`) draws each game's events from player ratings, lines and tactics. A season layer (`packages/league`) plays games through a `GameSimulator` function it is handed, so the detailed engine can be plugged in later. A data package (`packages/data`) turns the real-league snapshot into rated players and a schedule. A plain TypeScript page (`apps/game`) runs it in a Web Worker and builds to one HTML file.

**Tech Stack:** TypeScript (strict, ESM, npm workspaces), vitest, tsx, Vite + vite-plugin-singlefile. Types for players and teams come from `@hockey/engine` (type imports only; no engine code runs in the stats sim).

**Spec:** `docs/superpowers/specs/2026-12-05-stats-sim-and-season-design.md`

## Global Constraints

- Deterministic: the same setup and seed give the same result, bit for bit. Each package uses a seeded generator (`createRng(seed)` in `packages/sim/src/rng.ts`); no `Math.random`, no `Date` inside `packages/sim` or `packages/league` logic (the page may stamp a save with the time).
- `packages/league` and `apps/game` never import `packages/sim` or `packages/engine` logic directly for playing a game: they call the `GameSimulator` they are given. Only the worker's entry file wires the stats sim in.
- Players are the engine's `PlayerDef`; ratings are 1 to 100; do not add rating names.
- All state is plain JSON (a save is `JSON.stringify` of the league state).
- Any number of clubs: nothing may assume 32 (schedule, standings, playoffs seeding take the club list).
- Speed: `simulateQuick` under 10 ms a game on this machine (mean over 1,000 games); a full regular season under 20 s single-threaded.
- NHL targets are read from the NHL stats service and stored in `data/nhl-reference-2025-26.json` with their source; a number not available from the service is marked `estimate`. When requesting outside services send no personal details and a generic client name.
- The owner's rule for conflicting targets: whatever is closer to NHL numbers; the report names each one.
- Tuning constants live in one object per package (`TUNING` in `packages/sim/src/tuning.ts`), never scattered literals.
- Test-first. Commands: `npm -w packages/sim run test`, `npm -w packages/league run test`, `npm -w packages/data run test`, `npm -w apps/game run test`, `npm run typecheck` (add the new workspaces to it). Never `git stash`, amend, rebase, squash or force-push. No pull request.
- Work on the branch `season`. `packages/engine`, `apps/debug` and `apps/viewer` are not modified.
- No real club logos or other artwork are stored or drawn; clubs show as name, three-letter code and a colour.

## Review Focus

1. A club with a short or odd roster (11 forwards, 5 defencemen, one goalie, or a player listed at a position the lines do not use): the coach must still ice a legal line-up, and the game must not crash.
2. The owner's saved lines naming a player who is scratched or missing: fall back to the coach for that slot and say so.
3. A save made mid-season, loaded, and simmed on, gives exactly the same games as simming straight through.
4. Simming "to the end" from any point (mid-day, mid-playoff series, after the final) never double-plays or skips a game and stops cleanly when there is nothing left.
5. A player traded between clubs in the real data (two team codes in his stat row, name spelled differently in the cap file): he appears once, on his current club.

---

### Task 1: The stats sim at even strength

**Files:**
- Create: `packages/sim/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`, `src/types.ts`, `src/rng.ts`, `src/tuning.ts`, `src/ratings.ts`, `src/deploy.ts`, `src/play.ts`, `src/game.ts`, `test/helpers.ts`, `test/game.test.ts`, `test/attributes.test.ts`, `test/speed.test.ts`
- Modify: root `package.json` (workspace scripts, typecheck)

**Interfaces (produces):**
```ts
import type { TeamDef, PlayerDef, Side } from '@hockey/engine'
export type Strength = 'even' | 'powerPlay' | 'shortHanded'
export type SimTeam = TeamDef & { units?: { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] }; scratches?: string[] }
export type SimSetup = { home: SimTeam; away: SimTeam; seed: number; kind: 'regular' | 'playoff' }
export type SimSkaterLine = { id: string; side: Side; goals: number; assists: number; shots: number; attempts: number; hits: number; blocks: number; giveaways: number; takeaways: number; faceoffsWon: number; faceoffsLost: number; plusMinus: number; pim: number; ppGoals: number; ppAssists: number; shGoals: number; shAssists: number; gwg: number; toi: number; toiPp: number; toiSh: number; soAttempts: number; soGoals: number }
export type SimGoalieLine = { id: string; side: Side; shotsAgainst: number; saves: number; goalsAgainst: number; toi: number; decision: 'W' | 'L' | 'OTL' | null; shutout: boolean }
export type SimTeamLine = { goals: number; shots: number; attempts: number; hits: number; blocks: number; giveaways: number; takeaways: number; faceoffsWon: number; pim: number; ppOpportunities: number; ppGoals: number; shGoals: number; enGoals: number }
export type GoalSummary = { period: number; clock: number; side: Side; scorer: string; assists: string[]; strength: Strength; emptyNet: boolean; kind: 'wrist' | 'slap' | 'oneTimer' | 'tip' | 'rebound' | 'backhand' }
export type PenaltySummary = { period: number; clock: number; side: Side; player: string; call: string; minutes: 2 | 4 }
export type SimResult = { score: Record<Side, number>; winner: Side; decidedIn: 'regulation' | 'overtime' | 'shootout'; periods: number; team: Record<Side, SimTeamLine>; skaters: SimSkaterLine[]; goalies: SimGoalieLine[]; goals: GoalSummary[]; penalties: PenaltySummary[]; shootout: { side: Side; shooter: string; goal: boolean }[]; stars: string[]; seed: number }
export type GameSimulator = (setup: SimSetup) => SimResult
export function simulateQuick(setup: SimSetup): SimResult
export function createRng(seed: number): { next(): number; int(n: number): number; pick<T>(items: T[], weights: number[]): T; poisson(mean: number): number }
```
In this task penalties, special teams, the empty net, overtime and the shootout are not played: every game is sixty minutes at 5-on-5 and a tie is broken by one extra drawn goal (`decidedIn: 'overtime'`), replaced in Task 2. `test/helpers.ts` exports `averageTeam(seed, name, abbr, overall = 70)` using the engine's `generateTeam`, and `withAttr(team, playerId, attr, value)` returning a new team.

- [ ] **Step 1: Failing tests.** `game.test.ts`: same setup and seed → deep-equal results; different seeds differ; every skater line belongs to a dressed player, team totals equal the sum of player lines (goals, shots, hits, blocks), every goal has a scorer on the scoring side and 0 to 2 distinct assists who are not the scorer, `plusMinus` sums to zero across both sides, each side's skater `toi` sums to 5 × 3,600 s within 1%, goalie `saves + goalsAgainst === shotsAgainst`. Over 500 games between `averageTeam`s: goals a team 2.6 to 3.4, shots 27 to 32, the first line's forwards average more ice time than the fourth's, home wins 50 to 58%. `attributes.test.ts`: for each skater rating except `fighting` and `durability`, and each goalie rating, raising it from 50 to 95 on one player (all else equal) moves a named outcome in the right direction over 2,000 games (a table in the test: rating → outcome, e.g. `wristAccuracy` → his goals per shot up; `passing` → his assists up; `faceoffs` → his faceoff share up; `discipline` is asserted in Task 2: mark it `todo`). `speed.test.ts`: mean time per game under 10 ms over 1,000 games.
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement: `ratings.ts` (composites for a five-man unit's attack and defence, a goalie's stopping), `deploy.ts` (who is on for each stretch: lines by ice-time share `TUNING.shares`, the coach's lines if a club's are unusable), `play.ts` (one stretch: faceoff, possession share, attempts, each attempt's fate, the box-score draws), `game.ts` (the sixty minutes, the result, the three stars).
- [ ] **Step 4:** Tests pass; typecheck.
- [ ] **Step 5:** Commit.

### Task 2: Penalties, special teams, the empty net, overtime, the shootout

**Files:**
- Create: `packages/sim/src/penalties.ts`, `src/units.ts`, `src/overtime.ts`, `test/special.test.ts`, `test/overtime.test.ts`
- Modify: `src/deploy.ts`, `src/play.ts`, `src/game.ts`, `src/tuning.ts`, `test/attributes.test.ts`

**Interfaces:**
- Produces: `coachUnits(team: SimTeam): { powerPlay: string[][]; penaltyKill: string[][]; overtime: string[][] }` (two power-play units of five, two kill units of four, three trios; the club's own if given and usable). The box: at most two men a side serving at once, a third waits; a minor ends on a power-play goal (least time remaining first); 4-on-4, 5-on-3, 4-on-3. Calls: tripping, hooking, slashing, holding, interference, high-sticking (one in four a double minor), roughing, boarding, cross-checking, delay of game. The trailing side pulls its goalie with about 2:00 left down one and about 3:30 down two (`TUNING.pull`). Regular season: five minutes of 3-on-3, then a shootout (three rounds, then sudden death; a shootout win adds one to the winner's score and to no player's goals). Playoff: twenty-minute 5-on-5 periods until a goal.

- [ ] **Step 1: Failing tests.** `special.test.ts`: over 2,000 games between average teams: power plays a team 2.4 to 3.6; power-play success 15 to 26%; short-handed goals a team under 0.08; empty-net goals a team 0.05 to 0.25; `pim` equals the sum of the penalties' minutes; no skater has `toiPp` or `toiSh` without the matching team time; a power-play goal is `strength: 'powerPlay'` and moves no plus/minus; a team of all-30 discipline takes more penalties than one of all-90. `overtime.test.ts`: every regular game has a winner; 18 to 28% of games go past regulation and of those 25 to 45% reach the shootout; no playoff game has a shootout; a shootout winner's score is exactly one more; the loser's goalie gets `OTL`. The `discipline` row in `attributes.test.ts` is live.
- [ ] **Step 2–4:** Fail, implement, pass. Remove Task 1's stand-in tie-break.
- [ ] **Step 5:** Commit.

### Task 3: NHL reference numbers and the sim's scorecard

**Files:**
- Create: `scripts/fetch-nhl-reference.mjs`, `data/nhl-reference-2025-26.json`, `packages/sim/scripts/scorecard.ts`, `packages/sim/src/reference.ts`, `packages/sim/test/scorecard.test.ts`, `docs/superpowers/reviews/stats-sim-scorecard.md`
- Modify: `packages/sim/src/tuning.ts`, root `package.json` (`"sim:scorecard"`)

**Interfaces:**
- Produces: `data/nhl-reference-2025-26.json`: `{ season, fetched, rows: { key, value, low, high, source: 'api' | 'estimate', note }[] }` for, a team a game unless said: goals, shots, shot attempts, save percentage, power plays, power-play percentage, short-handed goals, empty-net goals, penalty minutes (minors only: say how it was derived), hits, blocks, giveaways, takeaways, faceoff wins (50%), share of games past regulation, share of those reaching a shootout, shootout success, home win share, shutouts a team a season, and the standard deviation of club points over a season. `reference.ts` exports them typed. `scorecard.ts` plays N games (default 5,000) between rosters from `averageTeam` with overalls spread like the NHL's clubs and prints each row: reading, band, in or out.
- The fetch script uses `api.nhle.com/stats/rest` and `api-web.nhle.com` (allowed hosts). Also fetch and store the real 2026-27 schedule as `data/nhl/2026-12-05/schedule.json` (`{ games: { id, date, home, away }[] }`, regular season) if the service provides it; if it cannot be fetched, write nothing and say so in the report (Task 5 generates one).

- [ ] **Step 1:** Write and run the fetch; commit the JSON. List in the report every row that had to be an estimate.
- [ ] **Step 2: Failing test** `scorecard.test.ts`: on 2,000 games every `api` row's reading is inside its band (bands: the reference value ± 6% for rates, ± 1.5 points for percentages).
- [ ] **Step 3:** Tune `TUNING` until it passes; change no test from Tasks 1–2 except to replace a wide band with the reference band, listing each in the report.
- [ ] **Step 4:** Write `stats-sim-scorecard.md` from a 20,000-game run. Commit.

### Task 4: Ratings from real stats, the overall, the league file

**Files:**
- Create: `packages/data/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`, `src/load.ts`, `src/rates.ts`, `src/skater-ratings.ts`, `src/goalie-ratings.ts`, `src/overall.ts`, `src/build.ts`, `scripts/build-league.ts`, `test/*.test.ts`; output `packages/data/league.json` (committed)
- Modify: root `package.json` (`"data:build"`)

**Interfaces:**
- Produces: `overall(def: PlayerDef): number` (1–99; style- and position-weighted). `LeagueFile = { season: string; snapshot: string; clubs: ClubFile[]; schedule: { id: string; date: string; home: string; away: string }[] | null }`, `ClubFile = { id: string /* tricode */; name: string; conference: string; division: string; colour: string; players: (PlayerDef & { nhlId: number; age: number; overall: number; real: { gp: number; goals: number; assists: number; shots: number; toi: number } | null })[] }`. `buildLeague(dataDir: string): LeagueFile`. Player `id` is `String(nhlId)`.
- Rules: per-60 rates within position group (forwards, defencemen); this season and last blended by games with this season's games weighted 1.5; each rate pulled towards the group mean by `n / (n + k)` with `k` per stat in `TUNING`; rates mapped to 1–100 by rank within the group (a fixed curve: median 68, 90th percentile about 85, best about 97); ratings with no stat (speed, acceleration, agility, balance, strength) from height, weight, age and style with noise seeded by `nhlId`; goalies from save percentage pulled towards the league mean with `k` about 1,500 shots; players with no NHL games rated from draft overall and age (clearly below regulars); `style` and `badges` through the engine's `styleOf` / `earnedBadges`; tendencies from the style blend adjusted by real shot and hit rates; `colour` from the cap file's `primary_color`.
- A player with two team codes in his stat row belongs to the club whose roster file lists him.

- [ ] **Step 1: Failing tests:** every roster-file player appears exactly once, on that club; every rating is an integer 1–100 and every `overall` 1–99; the top ten skaters by `overall` include at least seven of the top fifteen real point-per-game regulars; the mean `overall` of each club's twelve most-used forwards lies between 62 and 82; goalies' overalls rank-correlate with real save percentage (≥ 0.5 among goalies with 20+ games); a player with 5 games and 5 goals is not rated above a 40-goal regular in `wristAccuracy`; the build is deterministic (two runs deep-equal); every club has at least 12 forwards, 6 defencemen, 2 goalies or the build lists the shortfall.
- [ ] **Step 2–4:** Fail, implement, pass; run `npm run data:build`; commit `league.json` (report its size; target under 1.5 MB).
- [ ] **Step 5:** Commit.

### Task 5: The season

**Files:**
- Create: `packages/league/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`, `src/types.ts`, `src/coach.ts`, `src/schedule.ts`, `src/standings.ts`, `src/stats.ts`, `src/season.ts`, `src/playoffs.ts`, `src/save.ts`, `test/*.test.ts`

**Interfaces:**
```ts
import type { GameSimulator, SimResult, SimTeam } from '@hockey/sim'   // types only
export type LeagueState = { version: 1; season: string; seed: number; userClub: string; day: number; clubs: ClubState[]; schedule: GameSlot[]; results: Record<string, GameRecord>; playoffs: PlayoffState | null; phase: 'regular' | 'playoffs' | 'done'; news: NewsItem[] }
export type ClubState = { id: string; name: string; conference: string; division: string; colour: string; players: LeaguePlayer[]; lines: SimTeam['lines'] | null /* null = coach decides */; units: SimTeam['units'] | null; tactics: SimTeam['tactics'] | null; goalie: string | null; scratches: string[] }
export type GameSlot = { id: string; day: number; date: string; home: string; away: string; round?: number; series?: string }
export type GameRecord = { id: string; result: SimResult }   // kept in full for the user's club and the last 7 days; older games keep score, goals and stars only
export function newLeague(file: LeagueFile, userClub: string, seed: number): LeagueState
export function coachSetup(club: ClubState, ctx: { backToBack: boolean; gameSeed: number }): SimTeam   // legal line-up from whoever is available
export function generateSchedule(clubs: { id: string; conference: string; division: string }[], seed: number, games = 82): GameSlot[]
export function standings(state: LeagueState): StandingRow[]        // points, ROW tie-breakers, division and wild-card places
export function simDay(state: LeagueState, sim: GameSimulator): LeagueState
export function simUntil(state: LeagueState, sim: GameSimulator, stop: 'nextUserGame' | 'day' | 'week' | 'seasonEnd' | 'roundEnd' | 'end', onProgress?: (done: number, total: number) => void): LeagueState
export function skaterTotals(state: LeagueState, opts?: { club?: string; playoffs?: boolean }): SkaterTotal[]
export function goalieTotals(state: LeagueState, opts?: { club?: string; playoffs?: boolean }): GoalieTotal[]
export function saveToJson(state: LeagueState): string; export function loadFromJson(text: string): LeagueState
```
- Each game's seed is derived from the league seed and the game id, so results do not depend on the order games are played in or on how the sim was chunked.
- Season totals are kept as running sums in the state (not recomputed from old box scores).
- `generateSchedule` works for any club count ≥ 2 and gives every club exactly `games` games, half at home (± 1), no club twice on a day.
- Playoffs: top three of each division plus two wild cards a conference, NHL bracket, best of seven with 2-2-1-1-1 home ice, `kind: 'playoff'`; for club counts or structures where that is impossible, the top sixteen by points.
- The coach: lines by `overall` within position (a forward out of position rather than an empty slot), units via the sim's `coachUnits`, starter by `overall` with the backup on the second day of back-to-backs and one start in five otherwise.

- [ ] **Step 1: Failing tests** (with a fake `GameSimulator` where useful, the real one for whole seasons): every club plays 82; standings points equal 2×W + OTL; a full season with the real league file finishes with a champion and `phase: 'done'`; save → load → continue equals straight-through (deep-equal state); `simUntil` in chunks of days equals one `seasonEnd` call; 33 clubs get a legal schedule; the Review Focus cases 1, 2 and 4; a full regular season runs under 20 s.
- [ ] **Step 2–5:** Fail, implement, pass, commit.

### Task 6: The real-league scorecard

**Files:**
- Create: `packages/league/scripts/season-scorecard.ts`, `docs/superpowers/reviews/season-scorecard.md`, `packages/league/test/season-shape.test.ts`
- Modify: `packages/data/src/*` and `packages/sim/src/tuning.ts` (tuning only), root `package.json` (`"season:scorecard"`)

Plays N seasons (default 100, on worker threads) with the real league file and reports: the Task 3 league rows; club points: standard deviation, best and worst club; the scoring leader's points, counts of 100-point, 50-goal and 40-goal seasons, the best save percentage (30+ games), shutouts; per regular (40+ real games last season): simulated against real per-game goals, assists, points and shots: correlation and the twenty worst misses; each real club's mean simulated points beside its real points pace.

- [ ] **Step 1: Failing test** `season-shape.test.ts` on 20 seasons: league rows inside the Task 3 bands; club-points standard deviation within 20% of the reference; scoring leader 100 to 150 points; correlation of simulated and real points per game among regulars ≥ 0.80, goals ≥ 0.70.
- [ ] **Step 2:** Tune the stat-to-rating table and the sim's spread terms until it passes. Do not special-case named players or clubs.
- [ ] **Step 3:** Write the scorecard document from 100 seasons, with the worst misses listed honestly. Rebuild and commit `league.json`. Commit.

### Task 7: The page — shell, new game, home, standings, schedule, box score

**Files:**
- Create: `apps/game/package.json`, `tsconfig.json`, `vite.config.ts`, `vite.single.config.ts`, `index.html`, `src/main.ts`, `src/worker.ts`, `src/client.ts`, `src/store.ts`, `src/ui/*.ts` (`dom.ts`, `table.ts`, `nav.ts`, `new-game.ts`, `home.ts`, `standings.ts`, `schedule.ts`, `box-score.ts`), `src/format.ts`, `src/*.test.ts`

**Interfaces:**
- `worker.ts` is the only file importing `simulateQuick`; it holds the `LeagueState`, answers messages (`new`, `load`, `sim`, `setClub`, `get`) and posts progress and a trimmed view-model, so the main thread never holds the simulator.
- `store.ts`: autosave after each sim to IndexedDB (fall back to none if blocked; wrap every access in try/catch), `exportSave()` (downloads a `.json`), `importSave(file)`.
- `table.ts`: `sortableTable(columns, rows)` used by every table.
- Pages per the design's section 6: New game (32 clubs grouped by division, Vancouver preselected), Home (next seven days, news box, division standings strip, league leaders, club top scorers, sim buttons: next game, day, week, to end of season, next round, to end), Standings (division, wild card, league views), Schedule and scores (by day; the club's own), Box score (scoring summary by period, penalties, skater and goalie tables, three stars).
- Phone width works (16 px gutters, tables scroll inside their own container); light and dark from CSS variables with `prefers-color-scheme`.

- [ ] **Step 1: Failing tests** (vitest with jsdom for `format.ts`, `table.ts`, view-model builders; the worker's message handler tested as a plain function): new game → sim a week → the home view-model lists the club's results and next games; standings view rows match `standings()`; a box score view-model's totals match the `SimResult`.
- [ ] **Step 2–4:** Implement; `npm -w apps/game run build:single` produces one HTML file; open it in the pre-installed Chromium with a short Playwright script (new game, sim to end of season, open standings and a box score; no console errors; take screenshots at 1280 and 390 wide into the scratch report folder).
- [ ] **Step 5:** Commit.

### Task 8: The page — roster and lines, player, stats, playoffs, saves

**Files:**
- Create: `apps/game/src/ui/roster.ts`, `lines.ts`, `tactics.ts`, `player.ts`, `stats.ts`, `playoffs.ts`, `saves.ts`, tests
- Modify: `apps/game/src/worker.ts`, `client.ts`, `nav.ts`, `home.ts`

- Roster: position, age, overall, style, badges, season line; sortable. Lines: forwards, pairs, power-play and kill units, overtime trios and the starting goalie set by choosing a player for each slot (a select per slot is enough), with "let the coach decide" for all or per group, and validation messages in plain words (a player in two slots of one unit, a scratched player in a line). Tactics: the engine's tactic choices. Player page: ratings grouped (shooting, playmaking, skating, physical, defence, mental), season line, game log. Stats: skaters and goalies, regular season or playoffs, filter by club and position, minimum games for rate stats. Playoffs: the bracket with series scores. Saves: new game, save to file, load from file, and the autosave's state.
- The user's club choices are sent to the worker and used from the next game on; a save keeps them.

- [ ] **Step 1: Failing tests:** setting a line through the worker changes who plays (the chosen first-line centre gets first-line ice time over the next 20 games); an invalid line is refused with a message and the old one kept; the stats view sorts and filters; export → import → continue equals straight-through.
- [ ] **Step 2–4:** Implement; Playwright pass as in Task 7 including a full season plus playoffs and a line change; screenshots.
- [ ] **Step 5:** Commit.

### Task 9: Close-out

- [ ] Run everything: all four packages' tests, typecheck, both scorecards (20,000 games; 100 seasons), the single-file build, the Playwright walk-through at both widths.
- [ ] Measure and report: ms a game, seconds a season in node and in the browser page, the built file's size.
- [ ] Write `docs/superpowers/reviews/first-season-close-out.md`: the numbers against the NHL, what is known to be off, and the list of things left for the GM-job stage.
- [ ] Commit. (The controller publishes the built page to the owner's private link.)

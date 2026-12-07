# Careers, Awards and the Records Book: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every player has a career (his real NHL seasons, then the save's), the season ends with awards, and a Records page shows Cup winners, award winners and records, real and from the save.

**Architecture:** Real history is two new static files built by `packages/data` from the NHL's public reports (`careers.json`, `records.json`); the page carries them, saves do not. `packages/league` keeps one line a man a season in the save (`careers`), keeps retired men on file (`alumni`), gives awards when a season closes (`awards`) and writes career milestones as news. `apps/game` draws the seasons table, the awards and the Records page.

**Tech Stack:** TypeScript strict, ESM, vitest, tsx; no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-07-careers-awards-records-design.md`

## Global Constraints

- Work on the branch `season`. `packages/engine`, `packages/sim`, `apps/debug` and `apps/viewer` do not change. `packages/data/league.json` does not change (no `data:build` in this plan).
- Deterministic: the seeded generator only; no `Math.random`, no `Date` in league logic. State is plain JSON. Games must stay bit-identical: nothing in this plan changes a game's result, so the sim's fingerprint and the league's pins do not move (one that moves is a defect: stop and report). A seed pin in `apps/game` tests may be regenerated only where a new career-milestone news line changes what that test reads; the report gives old and new values.
- Tuning constants live in the package's `TUNING`. Real numbers come from the data files, never typed into code by hand (tests may spot-check a few known real lines against the files).
- No existing numeric bar moves, with one change this plan names (Task 2): the row "Closed-season save after season 10 against season 1" is read without the fields `careers`, `alumni`, `careerBase` and `awards`. Builders never tune to chase a red in a bar this plan does not name: stop and report.
- The save version stays 3. `careers`, `alumni`, `careerBase` and `awards` are optional fields: a save without them loads, plays, closes a season and saves again.
- Every word a person reads says "team", never "club". Screens carry labels and numbers, no sentences. Screens may scroll.
- Real people appear only as facts from the NHL's public data (names, teams, numbers, awards). No invented quotes.
- Requests to the NHL's hosts (`api.nhle.com`, `records.nhl.com`) send the generic client name `hockey-sim-reference` and nothing personal.

## Review Focus

- A save made before this plan, mid-season and in the off-season: loads; a player's page shows his real seasons; closing the season adds his first sim line; nothing throws for the missing fields.
- A rookie the game made (no NHL id in the careers file) and a man with no playoff games: the tables show what there is, a Career row of what there is, never NaN or "undefined".
- A real man traded during a real season (the report's team reads like "EDM,LAK"): one row, both teams shown.
- A goalie everywhere a skater is assumed: seasons table, career totals, milestones, awards, records.
- A retired man after the next season has started: his page opens from the Records page and from old award lists.

---

### Task 1: The real careers file

**Files:**
- Create: `scripts/fetch-nhl-history.mjs`, `data/nhl/2026-12-05/history/skaters.json`, `data/nhl/2026-12-05/history/goalies.json`, `packages/data/src/careers.ts`, `packages/data/scripts/build-careers.ts`, `packages/data/careers.json`, `packages/data/test/careers.test.ts`
- Modify: `packages/data/package.json` (export `./careers.json`, script), root `package.json` (`data:careers`), `packages/data/src/index.ts`, `packages/league/src/types.ts` (the shared types below), `packages/league/test/types.test.ts`, `data/nhl/2026-12-05/README` or fetch log (say what was read and when)

**Interfaces:**
- Produces (in `packages/league/src/types.ts`, restated in `packages/data` the way `LeagueFile` is):

```ts
/** One season of a skater: [first year of the season (2005 for 2005-06), team or teams ("EDM" or "EDM,LAK"), gp, g, a, plus-minus, pim, shots, ice time in seconds]. */
export type SkaterLine = [number, string, number, number, number, number, number, number, number];
/** One season of a goalie: [first year, team or teams, gp, w, l, otl (ties in old seasons), shots against, goals against, shutouts, ice time in seconds]. */
export type GoalieLine = [number, string, number, number, number, number, number, number, number, number];
/** A man's seasons, oldest first: `r` regular season, `p` playoffs. */
export type CareerBook = { r: (SkaterLine | GoalieLine)[]; p: (SkaterLine | GoalieLine)[] };
/** The real careers of the league file's players through `through` ("2025-26"), by NHL id. */
export type CareersFile = { through: string; players: Record<string, CareerBook> };
```

- `buildCareers(dataDir: string): CareersFile` in `packages/data/src/careers.ts`; `npm run data:careers` writes `packages/data/careers.json`.

**What to build:**
- The fetch script reads `skater/summary` and `goalie/summary` (not aggregated, one row a player a season) for game types 2 and 3, every season up to and including 2025-26 (`seasonId<=20252026`), for the players of `packages/data/league.json` only (filter by `playerId in (...)` in batches, or read whole seasons and keep the league's players; either way the rows read must be unique and as many as the service's `total` for each request series, as the existing fetch script checks). It writes the kept rows with the fields the lines need, one file for skaters and one for goalies, each row marked with its game type.
- A plus-minus, shots or ice time the report does not give for an old season is 0.
- `careers.json` holds only players of the league file who have at least one line.

- [ ] **Step 1: Tests** (`careers.test.ts`): the committed `careers.json` equals a fresh `buildCareers`; every line's first year is at most 2025; lines are oldest first with no season twice; for every skater of the league file whose `realSeasons` has a 2025-26 line, the careers file's 2025-26 regular line has the same gp, goals and assists; Sidney Crosby's first regular line is 2005, "PIT", 81 games, 39 goals, 63 assists; Alex Ovechkin's is 2005, "WSH", 81, 52, 54; a goalie of the file has ten-number lines; a man traded in a real season has a team with a comma; no line holds NaN or null.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Fetch, build, commit the data and the file.
- [ ] **Step 4:** `npm -w packages/data run test`, `npm -w packages/league run test`, `npm run typecheck`. Report the file's size, the number of players and lines, the earliest season. Commit and push.

### Task 2: Careers in the save, retired men on file, career milestones

**Files:**
- Create: `packages/league/src/careers.ts`, `packages/league/test/careers.test.ts`
- Modify: `packages/league/src/types.ts`, `season.ts` (`newLeague`, `newsForGame`), `offseason.ts` (`closeSeason`, `retire`), `save.ts`, `tuning.ts`, `index.ts`, `packages/league/scripts/seasons-scorecard.ts`

**Interfaces:**
- Consumes: Task 1's types and `careers.json` (tests import it from `@hockey/data/careers.json`).
- Produces:

```ts
// types.ts
export type Alumnus = { name: string; position: string; nhlId: number; club: string; /** The last season he played ("2031-32"). */ last: string };
// LeagueState gains (all optional; absent reads as empty):
//   careers?: Record<string, CareerBook>      sim seasons only, by player id
//   alumni?: Record<string, Alumnus>          every man who retired in this save
//   careerBase?: Record<string, number[]>     regular-season sums before the current season: skater [gp, g, a], goalie [gp, w, so]
// OffseasonPlayer gains: career?: { gp: number; g: number; a: number; p: number; w?: number }   (regular season, real plus sim, the season just played included)

// careers.ts
export function seasonLines(st: LeagueState): Record<string, CareerBook>;            // the current books as one line each (r and p), only men with gp > 0
export function careerBaseFrom(clubs: { players: LeaguePlayer[] }[], real: CareersFile | undefined, sim: Record<string, CareerBook> | undefined): Record<string, number[]>;
export function withCareers(state: LeagueState, real?: CareersFile): LeagueState;    // fills a missing careerBase (real lines plus any sim lines); leaves present fields alone
// season.ts
export function newLeague(file: LeagueFile, userClub: string, seed: number, opts?: { growth?: boolean; careers?: CareersFile }): LeagueState;
// save.ts
export function loadFromJson(text: string, file?: LeagueFile, careers?: CareersFile): LeagueState;   // calls withCareers
```

- `TUNING.careerMarks = { goalsEvery: 100, points: [500, 1000, 1500, 2000], games: [500, 1000, 1500], winsFrom: 200, winsEvery: 100, shutouts: [50, 100] }`.

**What to build:**
- A sim line's team is the book's team id; its first year is the season label's first year. Ice time in seconds, as the books hold it.
- `closeSeason`, before anyone retires: append `seasonLines(st)` to `st.careers`; add the season's regular sums to `careerBase` (a rookie signed this summer starts at zeros). `retire`: each retired man goes into `alumni` and his `OffseasonPlayer.career` is his `careerBase` after that addition.
- `careers` and `alumni` are kept for good; `careerBase` keeps only men on a roster.
- Milestones in `newsForGame`, regular season only, kind `'milestone'`, when his career total (base plus the season's book) passes a mark in that game. Words: "{name} scores his 500th goal", "{name} reaches 1,000 points", "{name} plays his 1,000th game", "{name} wins his 300th game", "{name} earns his 50th shutout". A man with no base counts from zero.
- Scorecard: the row "Closed-season save after season 10 against season 1 (%)" is measured on the save with `careers`, `alumni`, `careerBase` and `awards` removed. A new row "Careers and awards a season (KB)", bar at most 90: the size of those four fields after season 10 minus after season 1, over 9.

- [ ] **Step 1: Tests:** after a closed season every man with a game has one `r` line equal to `skaterTotals` / `goalieTotals` for him (gp, g, a, plus-minus, pim, shots; a goalie's w, l, otl, shots against, goals against, shutouts) and a `p` line only if he played in the playoffs; two seasons give two lines, oldest first; a retired man is in `alumni` with his lines kept and his `career` equal to real plus sim; `careerBase` of a new league equals the sums of the careers file's regular lines (McDavid's games, goals and assists against the file); a save with none of the new fields loads, closes a season and has them; a skater at 499 goals who scores gets the news once and not again next game; a goalie's 300th win; the playoffs raise no career milestone; same seed, same state (deep equal) with and without the careers file except the three new fields and the milestone news.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Implement.
- [ ] **Step 4:** `npm -w packages/league run test`, `npm -w apps/game run test`, `npm run typecheck`, `npm run seasons:scorecard` (paste the table; rows known to be thin before this plan: closed-season save under 4.8 MB, top-50 scorers' mean age, most goals, dressed overall against season 1 on one seed; any other row from in to out: stop and report). Commit and push.

### Task 3: The page shows careers

**Files:**
- Create: `apps/game/src/careers-file.ts`, `apps/game/src/career-rows.ts`, `apps/game/src/career-rows.test.ts`
- Modify: `apps/game/src/protocol.ts`, `views-club.ts` (`playerView`, `retiredView`, `retiredOf`), `views.ts` (the off-season view's retired rows), `worker.ts`, `client.ts`, `boot.ts` (hand the careers file where the league file is handed), `ui/player.ts`, `ui/offseason.ts`, the tests of those files, styles where the page keeps them

**Interfaces:**
- Consumes: Task 2's state fields and functions; `@hockey/data/careers.json`.
- Produces:

```ts
// protocol.ts
export type CareerRow = { label: string; team: string; kind: 'real' | 'part' | 'sim' | 'now' | 'total'; cells: string[] };
// PlayerView gains: career: { regular: CareerRow[]; playoffs: CareerRow[]; columns: string[] }
// career-rows.ts
export function careerRows(st: LeagueState, real: CareersFile | undefined, id: string): PlayerView['career'];
```

**What to build:**
- Rows, oldest first: his real lines (label "2005-06"), the real part-season the league file holds for the save's first season (today's label, "2026-27 (real, to Dec 5)", kind `part`, regular season only, not counted in the total), the save's lines, "This season" from the current books (kind `now`; left out while the season is closed), then "Career" (kind `total`: real plus sim plus this season).
- Columns: skaters Season, Team, GP, G, A, P, +/-, PIM, S, TOI/GP; goalies Season, Team, GP, W, L, OTL, SV%, GAA, SO. Real team abbreviations as the file has them; the save's teams by their id.
- The seasons section of the player page becomes this table with the Regular season / Playoffs switch the roster table uses. `realRows` and its old table go.
- A retired man (in `alumni`, or in this summer's list): his page shows name, position, last team and the same table. Opening the page of an id that is nowhere still throws.
- The off-season's retired table shows career GP, G, A, P (a goalie's W), sorted by career points; a save whose summer was worked out before this (no `career`) falls back to the last season, as now.
- The single-file build carries the careers file. Report the built page's size before and after.

- [ ] **Step 1: Tests:** `careerRows` for a veteran skater (first row his first real season, a Career row whose GP is the sum), a goalie, a game-made rookie in his second season (no real rows), a man with no playoffs (the playoffs table holds only what there is), a traded real season ("EDM,LAK" in Team), an old save without `careers`; the retired list's order by career points; the page test: the table has the switch and a Career row, no "undefined" or "NaN" text.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Implement.
- [ ] **Step 4:** `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`. Screenshots at 1280 and 390 of a veteran's page (both switch positions), a goalie's page and the off-season's retired list into the task's evidence folder. Commit and push.

### Task 4: Awards when the season closes

**Files:**
- Create: `packages/league/src/awards.ts`, `packages/league/test/awards.test.ts`
- Modify: `packages/league/src/types.ts`, `offseason.ts` (`closeSeason`), `tuning.ts`, `index.ts`, `packages/league/scripts/seasons-scorecard.ts`

**Interfaces:**
- Produces:

```ts
export type AwardKey = 'artRoss' | 'richard' | 'hart' | 'lindsay' | 'norris' | 'vezina' | 'calder' | 'selke' | 'byng' | 'smythe' | 'jennings' | 'defD';
/** `line`: a skater's "52-71-123" (goals-assists-points), a goalie's "41 W, .921". */
export type AwardPick = { id: string; name: string; club: string; position: string; line: string };
export type AwardYear = {
  season: string;
  /** Winner first, then up to two finalists. Jennings: the winning team's goalies with 25+ games, no finalists. */
  awards: Record<AwardKey, AwardPick[]>;
  /** Team id of the best regular-season record. */
  presidents: string;
  /** Centre, left wing, right wing, two defencemen, goalie, in that order. */
  allStar: { first: AwardPick[]; second: AwardPick[] };
  /** Three forwards, two defencemen, a goalie. */
  allRookie: AwardPick[];
};
export function seasonAwards(st: LeagueState): AwardYear;   // pure; needs phase 'done' and a champion
// LeagueState gains awards?: AwardYear[] (oldest first); OffseasonSummary gains awards?: AwardYear
```

**What to build** (every weight in `TUNING.awards`, starting values in brackets; `GSAA` = shots against × (his save rate − the league's save rate); a rookie is under 26 with 25 or fewer regular-season games before the season: `careerBase`'s games when he has an entry, else `gamesBefore`):
- Art Ross: most points, then goals, then fewer games. Richard: most goals, then fewer games.
- Lindsay score of a skater: points + [0.25] × goals, a defenceman's × [1.1]. Of a goalie with 25+ games: [2.2] × GSAA + [0.8] × wins.
- Hart: the Lindsay score × (1 + [0.10]) when his team made the playoffs.
- Norris, defencemen: points + [0.25] × goals + [1.5] × (minutes a game − 20) + [0.25] × plus-minus.
- Vezina, goalies with 25+ games: GSAA + [0.5] × wins.
- Calder, rookies: a forward's Lindsay score; a defenceman's × [1.3]; a goalie's (25+ games) Vezina score × [1.5].
- Selke, forwards with 60+ games: [1] × takeaways + [0.5] × blocks + [0.15] × penalty-kill minutes + [2] × (faceoff % − 50) × faceoffs taken / 1000 + [0.5] × plus-minus + [0.4] × points.
- Lady Byng, the top 50 in points with 60+ games: points − [2] × penalty minutes.
- Conn Smythe, players of the two finalists only: a skater's playoff points + [0.25] × goals, a goalie's playoff GSAA + [0.5] × wins times [1.5]; the champion's players × [1.3].
- Jennings: the team with the fewest goals against (then more wins).
- Defensive Defenceman, defencemen with 60+ games: [1] × blocks + [0.4] × hits + [1] × takeaways + [0.3] × penalty-kill minutes + [0.5] × plus-minus.
- All-Star teams: by Lindsay score at C, LW and RW, by Norris score for defencemen, by Vezina score in goal; the first team takes the best, the second the next. All-Rookie: the same scores among rookies.
- Ties everywhere end on the lower player id. An award with nobody eligible is an empty list.
- `closeSeason` works the awards out before growth and retirements, appends to `st.awards` and puts the year on the summary.
- Scorecard rows over every season of every seed (the design's table): Hart winner a top-five scorer or a goalie, at least 80%; a goalie wins the Hart, at most 20%; Norris winner a top-five scorer among defencemen, at least 70%; Vezina winner top five in save percentage (25+ games), at least 80%; Calder winner 24 or younger, at least 80%; Conn Smythe winner on the champion, at least 80%; Selke winner has 40+ points, at least 70%; Defensive Defenceman is not the Norris winner, at least 70%. Fit only `TUNING.awards` to bring them in.

- [ ] **Step 1: Tests:** on a hand-made finished state (small books): Art Ross ties broken by goals then games; the Hart's playoff lean flips two close men; a goalie with a huge GSAA wins the Hart; a 27-year-old first-year man is not a rookie, nor is a man with 26 games before; Conn Smythe never leaves the finalists; Jennings lists two goalies when both have 25 games; an empty class gives an empty list; `seasonAwards` twice gives the same year; a played season from seed 1 closes with every list filled and each all-star team in position order; a save without `awards` closes and gets its first year.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Implement and fit.
- [ ] **Step 4:** `npm -w packages/league run test`, `npm -w apps/game run test`, `npm run typecheck`, `npm run seasons:scorecard` (paste the table and the list of every season's Hart, Norris, Vezina and Calder winners with their lines for one seed). Commit and push.

### Task 5: The page shows awards

**Files:**
- Modify: `apps/game/src/protocol.ts`, `views.ts` (off-season view), `views-club.ts` (player view), `ui/offseason.ts`, `ui/player.ts`, their tests, styles
- Create: `apps/game/src/award-words.ts` (+ test)

**Interfaces:**
- Consumes: Task 4's `AwardYear`.
- Produces: `awardLabel(key: AwardKey): string` ("Hart Trophy", "Art Ross Trophy", "Rocket Richard Trophy", "Ted Lindsay Award", "Norris Trophy", "Vezina Trophy", "Calder Trophy", "Selke Trophy", "Lady Byng Trophy", "Conn Smythe Trophy", "Jennings Trophy", "Defensive Defenceman of the Year"); `OffseasonView.awards: { label: string; picks: { id: string; name: string; team: string; line: string; mine: boolean }[] }[]` plus `presidents`, `allStar`, `allRookie`; `PlayerView.awards: { season: string; label: string; place: 'winner' | 'finalist' | 'first team' | 'second team' | 'all-rookie' }[]`.

**What to build:**
- Off-season page: an "Awards" section after the champion: one row an award (award, winner, team, line), finalists on a second, quieter line; Presidents' Trophy; the two All-Star teams and the All-Rookie team as compact lists. Names link to player pages; the user's team's men marked as elsewhere.
- Player page: an "Awards" section, newest first, shown only when he has any (this task: the save's awards; real past ones come in Task 7).

- [ ] **Step 1: Tests:** the view's rows for a closed season; a man with a win and an all-star place lists both; an old save's off-season (summary without `awards`) shows no Awards section and does not throw; no "club" in any label.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Implement.
- [ ] **Step 4:** `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`; screenshots at 1280 and 390 of the off-season's Awards section and a winner's page. Commit and push.

### Task 6: The real records file

**Files:**
- Create: `scripts/fetch-nhl-records.mjs`, `data/nhl/2026-12-05/records/` (the raw replies kept small: the fields used), `packages/data/src/records.ts`, `packages/data/scripts/build-records.ts`, `packages/data/records.json`, `packages/data/test/records.test.ts`
- Modify: `packages/data/package.json`, root `package.json` (`data:records`), `packages/data/src/index.ts`, `packages/league/src/types.ts` (the type), `packages/league/test/types.test.ts`

**Interfaces:**
- Produces:

```ts
export type RecordStat = 'goals' | 'assists' | 'points' | 'pim' | 'wins' | 'shutouts';
/** A real mark: the man, his NHL id, the value; `season` (first year) and `team` for a single season. */
export type RealMark = { name: string; nhlId: number; value: number; season?: number; team?: string };
export type RecordsFile = {
  through: string;                                                   // "2025-26"
  cups: { season: number; team: string }[];                          // first year of the season, the champion's full name, oldest first
  awards: Record<string, { season: number; name: string; nhlId: number | null; team: string }[]>;   // by AwardKey (not 'defD'), winners only, oldest first
  presidents: { season: number; team: string }[];
  season: Record<RecordStat, RealMark[]>;                            // the best 25 single seasons, best first
  career: Record<RecordStat, RealMark[]>;                            // the best 25 careers through `through`, best first
};
```

**What to build:**
- Cups and award winners from `records.nhl.com/site/api/award-details` (status WINNER) for the trophies this game gives (the ids are in `/site/api/trophy`: Stanley Cup 1, Lady Byng 3, Calder 4, Conn Smythe 7, Hart 8, Jennings 9, Norris 11, Ted Lindsay 13, Presidents' 14, Richard 15, Art Ross 16, Selke 17, Vezina 18). Team names for player awards from the reply's team id through the same service's team or franchise list.
- Single seasons and careers from `api.nhle.com/stats/rest/en/skater/summary` and `goalie/summary` sorted by the stat, best first, 25 rows, regular season, seasons up to 2025-26 (careers with `isAggregate=true`).
- A season with no winner (2004-05) has no entry.

- [ ] **Step 1: Tests:** the committed file equals a fresh build; the cups hold 2023 "Florida Panthers" and no 2004; the most points in a season is Wayne Gretzky, 215, season 1985, "EDM"; the most career goals' top value is at least 894; the Hart's 2022 winner is Connor McDavid with his NHL id; every list is sorted (cups and awards oldest first, marks best first); no null name.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Fetch, build, commit.
- [ ] **Step 4:** `npm -w packages/data run test`, `npm -w packages/league run test`, `npm run typecheck`. Report the file's size. Commit and push.

### Task 7: The Records page

**Files:**
- Create: `apps/game/src/records-file.ts`, `apps/game/src/views-records.ts` (+ test), `apps/game/src/ui/records.ts`
- Modify: `apps/game/src/protocol.ts`, `worker.ts`, `client.ts`, `boot.ts`, `ui/nav.ts` (route `records`, label "Records", group LEAGUE, after Stats), `ui/app.ts` (the route), `views-club.ts` (a real man's past awards on his page), styles

**Interfaces:**
- Consumes: `RecordsFile`, `CareersFile`, `st.history`, `st.awards`, `st.careers`, `st.alumni`.
- Produces:

```ts
export type RecordsView = {
  champions: { season: string; team: string; finalist: string | null; sim: boolean }[];                       // newest first
  awards: { key: string; label: string; years: { season: string; winner: string; id: string | null; team: string; finalists: string[]; sim: boolean }[] }[];   // years newest first
  season: { stat: string; label: string; rows: { rank: number; name: string; id: string | null; value: number; season: string; team: string; sim: boolean }[] }[];
  career: { stat: string; label: string; rows: { rank: number; name: string; id: string | null; value: number; sim: boolean }[] }[];
};
export function recordsView(st: LeagueState, records: RecordsFile, careers: CareersFile | undefined): RecordsView;
```

**What to build:**
- Three tabs: Champions, Awards (a picker of the award, then its years), Records (Single season / Career, six lists of ten).
- Single season: the file's marks and every line of `st.careers` (never the season in progress), best ten. Career: the file's marks, except that a man who is in this save (a roster or `alumni`, matched by NHL id) counts once with his real lines plus his sim lines; every other man of the save is a candidate too; best ten. `sim: true` (drawn in the accent colour) for a single season played in the save and for a career that holds a sim season.
- `id` is set, and the name links to the player page, when the man is on a roster or in `alumni`.
- The save's Cup years show the finalist; real years do not. The award years of the save show finalists. "Defensive Defenceman of the Year" has only the save's years.
- Player page: a real man's past awards from the records file (by NHL id) join his Awards section, below the save's.

- [ ] **Step 1: Tests** (`views-records.test.ts`): a new save: champions start with the newest real year, the points record is Gretzky's 215 and nothing is `sim`; after a closed season the champion is on top with its finalist and `sim`; a made-up sim line of 220 points tops the single-season list in the accent; a real veteran with sim seasons appears once in the career list with the larger total; an old save without the new fields gives the real lists only; McDavid's page lists his real Hart years.
- [ ] **Step 2:** Run; see them fail. **Step 3:** Implement.
- [ ] **Step 4:** `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`; screenshots at 1280 and 390 of each tab. Report the built page's size. Commit and push.

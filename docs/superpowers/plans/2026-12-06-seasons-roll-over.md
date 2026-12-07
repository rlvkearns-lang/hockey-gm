# Seasons Roll Over Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After the Cup is won the owner gets an off-season and a new season, for as many years as he likes, with players who grow toward a shown potential, age past it and retire, and rookies who replace them.

**Architecture:** Everything lives in the season layer (`packages/league`) as pure functions over the plain-JSON state: hidden growth values per player (`state.dev`), a growth step run on the first of each month and in the summer, a `closeSeason` that writes the off-season summary, and a `startNextSeason` that rolls the state over. The worker calls them; the page only draws view-models. Ratings are re-read after every step with the build's own overall formula (`packages/data/src/overall.ts`, made importable without the build's file code).

**Tech Stack:** TypeScript (strict, ESM, npm workspaces), vitest, tsx, Vite + vite-plugin-singlefile, Playwright (pre-installed Chromium) for screenshots.

**Spec:** `docs/superpowers/specs/2026-12-06-seasons-roll-over-design.md`, sections 5, 6, 7 (the parts named in Task 7), 8. Sections 1 to 4 (careers, awards, milestones, alerts, the History page) are the next plan; this plan only writes the `history` entry they will read.

## Global Constraints

- Deterministic: everything random comes from the save's seed through named streams (`rng(hashString(name) ^ seed ...)` in `packages/league/src/util.ts`); the same save and the same clicks give the same league. No `Math.random`, no `Date` in `packages/league`.
- The season state stays plain JSON; a save is `JSON.stringify` of it.
- Saves move to version 3. A version 2 save is converted when loaded (hidden growth values made from the save's seed), with a test: the owner has a season in progress.
- Stage 1's tests and both scorecards stay green. `newLeague(file, club, seed)` without options plays exactly as today (growth off); the worker's `new` passes `{ growth: true }`. A test that pins the text "version 2" may be restated to 3 and is listed in the report; no numeric bar moves.
- The rollover takes under 2 seconds; a month's growth step under 100 ms (both on this machine, real league file).
- A save after 20 seasons is under 4.8 MB as JSON (the existing real-season test's limit is 5 MB; saves are kept in IndexedDB).
- Ratings are stored to one decimal on the shown scale; the page rounds (`wholeRating`). The 27 skater and 8 goalie attributes the league file has now; no new rating names.
- A rating moves only with performance, health and morale (growth and age are performance over time); the page shows one number with ▲ or ▼.
- No explaining sentences on screens: labels and numbers. Phone width (390px) works on every new page with no sideways scroll of the page body.
- The game shows only what is built: no awards, milestones, alerts, History page, trades or contract talks in this plan, and no placeholder for them.
- Plain TS + DOM on the page: `h()` builder, never innerHTML, hash routes, the worker owns the state. No new dependency.
- Tuning constants for this stage live in `TUNING.growth`, `TUNING.potential`, `TUNING.retire`, `TUNING.rookies` in `packages/league/src/tuning.ts`. The values in this plan are starting values; Task 5 fits them to the bars. The bars themselves never move.
- Generated players have invented names from lists of common first and last names; never a real player's full name on purpose, and nothing quoted from a real person.
- Test-first. Commands: `npm -w packages/league run test`, `npm -w packages/data run test`, `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`. Never `git stash`, amend, rebase, squash or force-push. No pull request. Branch `season`. `packages/engine`, `packages/sim`, `apps/debug`, `apps/viewer` are not modified.

## Review Focus

1. A version 2 save loaded mid-season, mid-playoffs and after the final: it converts, plays on, and reaches the off-season; loading it twice gives the same hidden values.
2. The owner's lines, units, locks, starting goalie and scratches naming a man who retired: the next season starts, the coach fills the hole, a news line names him.
3. A club left short by retirements (no goalie, nine forwards): it is filled before the next season and can ice a legal line-up on day 0.
4. Saving in the off-season, loading, and starting the next season gives exactly the league that starting it straight away gives.
5. A player aged 18 or 41, a goalie, and a generated rookie each going through twenty summers: ratings stay within 40 to 99, nothing is NaN, and the potential shown never sits below what he is.

## File Structure

- `packages/data/src/overall.ts`: gains `overallRaw` (unrounded). Stays free of `node:fs`.
- `packages/league/src/growth.ts`: kinds of attribute, hidden values, one growth step, re-rating a player.
- `packages/league/src/potential.ts`: the shown estimate (stars, tier, how sure, range, locked) and the summer shift.
- `packages/league/src/rookies.ts`, `names.ts`: generated players.
- `packages/league/src/offseason.ts`: `closeSeason`, `startNextSeason`, retirements, contracts moving on a year, the history entry.
- `packages/league/src/season.ts`: calls the monthly step when a day closes.
- `packages/league/src/save.ts`: version 3 and the version 2 conversion.
- `packages/league/scripts/seasons-scorecard.ts`: the multi-season bars.
- `apps/game/src/views-growth.ts`: off-season, potential and trend view-models. `apps/game/src/ui/offseason.ts`: the page.

---

### Task 1: Hidden growth values and the growth step

**Files:**
- Modify: `packages/data/src/overall.ts`, `packages/league/package.json` (`@hockey/data` becomes a dependency), `packages/league/src/tuning.ts`, `packages/league/src/types.ts`
- Create: `packages/league/src/growth.ts`, `packages/league/test/growth.test.ts`

**Interfaces (produces):**
```ts
// packages/data/src/overall.ts
/** `overall` before rounding and clamping (tuned scale). `overall(def, p) === clampOverall(overallRaw(def, p))`. */
export function overallRaw(def: PlayerDef, production?: number): number;

// packages/league/src/types.ts
/** Hidden. `pot`: a ceiling per attribute on the shown scale, one decimal, in SKATER_ATTRS order (GOALIE_ATTRS for a goalie). */
export type Dev = {
  pot: number[];
  /** Years his peak ages shift: -2 (early) to +2 (late). */
  timing: number;
  /** 0.6 (ages gracefully) to 1.6 (falls off a cliff). */
  fade: number;
  /** 0.5 to 1.5: how much of the gap he closes in a year. */
  drive: number;
  /** Shown overall minus the formula's value at the start (his production share and rounding), kept through growth. */
  offset: number;
};

// packages/league/src/growth.ts
export type Kind = 'legs' | 'hands' | 'body' | 'head' | 'goalie' | 'fixed' | 'durability';
export const KIND_OF: Record<string, Kind>;            // every SKATER_ATTRS and GOALIE_ATTRS key
export function makeDev(p: LeaguePlayer, seed: number): Dev;
/** One step: `share` of a year's change (Task 2: 0.08 a month, 0.52 in the summer). `played`: 0 to 1. */
export function growthStep(p: LeaguePlayer, dev: Dev, share: number, played: number, seed: number, stamp: string): LeaguePlayer;
/** Overall (shown scale, one decimal) and badges from his attributes; style and habits stay. */
export function rerate(p: LeaguePlayer, dev: Dev): LeaguePlayer;
```

Kinds (spec section 5): legs = speed, acceleration, agility, stamina; hands = wristAccuracy, wristPower, slapAccuracy, slapPower, passing, puckHandling, handEye; body = strength, balance, bodyChecking; head = vision, iq, defensivePositioning, faceoffs, poise, stickChecking, shotBlocking, discipline; fixed = aggression, fighting, compete, fortitude; durability = durability; goalie = every goalie attribute.

`TUNING.growth` starting values: `peak` (age growth ends) legs 24, hands 26, body 27, head 29, goalie 28.5; `fadeFrom` legs 29, hands 31, body 32, head 34, goalie 34, fixed 33, durability 30; `close` (share of the gap to potential closed in a year) 0.34 at five or more years before `peak`, falling in a straight line to 0.10 at `peak`, 0 after; `lose` (shown points a year after `fadeFrom`) 0.55, times `1 + 0.22 * yearsPast`, times `fade`; fixed kinds lose 0.1 a year; `luck` a factor 0.6 to 1.4; `gapPerYear` 1.5 shown points of potential above current per year left before `peak`, times a per-player ceiling factor 0.3 to 2.2, times per-attribute noise 0.6 to 1.4; `tool`: 15% of skaters under 23 get one legs/hands/head attribute with 8 to 14 more. Effective age = age − timing. Everything clamps to 40..99.

- [ ] **Step 1: `overallRaw`.** Test in `packages/data/test/production.test.ts`: for every player of a small fixture, `overall(def, x)` equals `Math.max(1, Math.min(99, Math.round(overallRaw(def, x))))`. Implement by splitting `overall`. Run `npm -w packages/data run test`.
- [ ] **Step 2: Failing tests in `growth.test.ts`** (real league file through `leagueFile()` in `test/helpers.ts`):

```ts
it('makeDev is the same for the same seed and differs by seed', () => {
  expect(makeDev(p, 7)).toEqual(makeDev(p, 7));
  expect(makeDev(p, 7)).not.toEqual(makeDev(p, 8));
});
it('potential is never below what he is, and equals it past the peak of that kind', () => {
  for (const p of all) { const d = makeDev(p, 7); attrsOf(p).forEach((v, i) => expect(d.pot[i]).toBeGreaterThanOrEqual(v)); }
  const old = all.find((p) => p.age >= 33 && p.position !== 'G')!;
  expect(makeDev(old, 7).pot[IDX.speed]).toBe(old.attrs.speed);
});
it('rerate of an unchanged player returns his overall', () => {
  for (const p of all) expect(rerate(p, makeDev(p, 7)).overall).toBe(p.overall);
});
it('a 20-year-old regular gains over a full year of steps; a 36-year-old loses', () => {
  expect(yearOf(young).overall).toBeGreaterThan(young.overall);
  expect(yearOf(vet).overall).toBeLessThan(vet.overall);
});
it('a player who sat grows less than one who played', () => {
  expect(yearOf(young, 0).overall).toBeLessThan(yearOf(young, 1).overall);
});
it('twenty years of steps keep every rating in 40..99 and finite', () => { /* ages 18, 41, a goalie */ });
it('legs fade before head: at 33 speed has fallen and hockey sense has not', () => {});
it('a step never lifts an attribute above its potential', () => {});
```
`yearOf(p, played = 1)` applies seven steps with shares `[0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.52]`.
- [ ] **Step 3: Run, see them fail** (`npm -w packages/league run test -- growth`).
- [ ] **Step 4: Implement `growth.ts`.** Import the formula as `@hockey/data/src/overall` (never the package index, which pulls in `node:fs`). `rerate`: overall = `mapLevel(overallRaw(tunedDef))` + `dev.offset`, one decimal, clamped 40..99 (`mapLevel` from `@hockey/sim`; `tunedDef` maps each attribute back with the inverse of `RATING_MAP`); badges from `earnedBadges` (`@hockey/engine/src/badges`). `makeDev` sets `offset` so `rerate` of the untouched player is exact. A goalie's `pot` is over `GOALIE_ATTRS`; his skater attributes do not move.
- [ ] **Step 5: Run league and data tests, typecheck. Commit.**

### Task 2: Growth through the season

**Files:**
- Modify: `packages/league/src/types.ts`, `season.ts`, `save.ts`, `index.ts`; tests that pin "version 2" (list them)
- Create: `packages/league/test/growing.test.ts`

**Interfaces:**
- Consumes: `makeDev`, `growthStep`, `rerate`.
- Produces:
```ts
// LeagueState
version: 3;
/** Growth, ageing and the off-season are on (off: the season plays as stage 1 did). */
growth: boolean;
/** Hidden values by player id (empty when growth is off). */
dev: Record<string, Dev>;
/** Overalls before the latest growth step and the day it ran: the page's ▲/▼. */
trend: { day: number; overall: Record<string, number> } | null;

export function newLeague(file: LeagueFile, userClub: string, seed: number, opts?: { growth?: boolean }): LeagueState;
/** The steps due between two days: one for each first of the month from November to April passed. */
export function monthSteps(start: string, fromDay: number, toDay: number): number;
```

- [ ] **Step 1: Failing tests** in `growing.test.ts` (fake simulator from `test/helpers.ts`):
```ts
it('newLeague without options has growth off and no dev', () => { expect(s.growth).toBe(false); expect(s.dev).toEqual({}); });
it('with growth off a season is the season stage 1 plays', () => { /* fingerprint equals the one season.test.ts pins */ });
it('monthSteps counts the firsts of November to April', () => {
  expect(monthSteps('2026-09-29', 0, 32)).toBe(0);     // 29 Sep to 31 Oct
  expect(monthSteps('2026-09-29', 32, 34)).toBe(1);    // passes 1 Nov
  expect(monthSteps('2026-09-29', 0, 250)).toBe(6);
});
it('ratings are unchanged until 1 November, then a step runs once', () => {});
it('six steps have run by the end of the regular season; trend holds the overalls before the last one', () => {});
it('a split season (save, load, play on) equals a straight one with growth on', () => {});
it('a version 2 save converts: growth on, dev for every player, same dev on a second load', () => {});
it('a version 2 save from mid-season, mid-playoffs and after the final each convert and play on', () => {});
it('a version 1 save is still refused', () => {});
it('a month step on the real file takes under 100 ms', () => {});
```
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement.** In the code that closes a day in `season.ts`, when `state.growth` and `monthSteps(...) > 0`: run `growthStep` with share 0.08 for every player (`played` = games dressed so far over his club's games, 1 at 60% or more, straight line below, floor 0.3), then `rerate`; write `trend`. Stream stamp: season + month, so a reload repeats it. `loadFromJson`: version 3 as is; version 2 gains `growth: true`, `dev` from `makeDev(p, seed)` for every player, `trend: null`, then becomes version 3; version 1 refused as now.
- [ ] **Step 4: Run all league tests; restate "version 2" texts; typecheck. Commit.**

### Task 3: Potential as shown

**Files:**
- Create: `packages/league/src/potential.ts`, `packages/league/test/potential.test.ts`
- Modify: `packages/league/src/types.ts`, `tuning.ts`, `index.ts`, `season.ts` (`newLeague` fills `shown`), `save.ts` (conversion fills it)

**Interfaces (produces):**
```ts
export type Tier = 'Franchise' | 'Elite' | 'Top line' | 'Top pair' | 'Starter' | 'Top 6' | 'Top 4' | 'Top 9' | 'Bottom pair' | 'Backup' | 'Depth';
/** What the page shows, fixed for a season. `stars` 0.5 to 5 in halves; `range` shown overalls; `locked`: grey, reads as what he is now. */
export type ShownPotential = { stars: number; tier: Tier; sure: 'high' | 'medium' | 'low' | null; range: [number, number] | null; locked: boolean; pot: number[] | null };
// LeagueState
shown: Record<string, ShownPotential>;

export function lockAge(dev: Dev): number;                       // 26 when timing <= -1, else 27
export function potentialOverall(p: LeaguePlayer, dev: Dev): number;   // rerate with attributes at dev.pot
export function tierOf(position: string, overall: number): Tier;
export function starsOf(overall: number): number;
/** The estimate for this season: truth plus an error that shrinks with age and NHL games; `prev` holds the tier within one step. */
export function showPotential(p: LeaguePlayer, dev: Dev, games: number, seed: number, season: string, prev?: ShownPotential): ShownPotential;
```
`TUNING.potential` starting values: tier floors on shown overall: Franchise 94, Elite 90, Top line / Top pair / Starter 86, Top 6 / Top 4 82, Top 9 / Bottom pair / Backup 78, Depth below; stars = 0.5 at 66 or less, 5 at 96 or more, straight line between, rounded to a half (the same scale as the page's `starsOf` in `apps/game/src/format.ts`, which the player page already uses for category stars); error (shown overall points, one standard deviation) 6 at 18 with no games, falling 0.6 a year of age and 0.5 per 82 games, floor 1; sure: high under 2, medium under 4, else low; range = estimate ± 1.5 errors, never below his overall, top 99. `pot` in the result is the per-attribute estimate (truth plus the same error scaled per attribute, never below current) for the two-part bars; null when locked.

- [ ] **Step 1: Failing tests:**
```ts
it('locks at 26 for an early developer and 27 otherwise', () => {
  expect(lockAge({ ...d, timing: -1.5 })).toBe(26); expect(lockAge({ ...d, timing: 0 })).toBe(27);
});
it('a locked player shows the tier of what he is, no range, no certainty, no bar estimate', () => {
  const s = showPotential(p28, d, 400, 7, '2026-27');
  expect(s).toMatchObject({ locked: true, tier: tierOf(p28.position, p28.overall), range: null, sure: null, pot: null });
});
it('the estimate is the same all season and can differ the next', () => {});
it('an 18-year-old with no games is low certainty with a wide range; a 25-year-old with 400 games is high', () => {});
it('the shown range never starts below his overall and never ends above 99', () => {});
it('with prev given, the tier moves at most one step', () => {});
it('tier names follow position: a defenceman is Top pair / Top 4 / Bottom pair, a goalie Starter / Backup', () => {});
it('every player in a new league has a shown potential', () => {});
```
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: Run, pass, typecheck. Commit.**

### Task 4: The off-season and the next season

**Files:**
- Create: `packages/league/src/offseason.ts`, `rookies.ts`, `names.ts`, `packages/league/test/offseason.test.ts`, `rookies.test.ts`
- Modify: `packages/league/src/types.ts`, `tuning.ts`, `index.ts`, `potential.ts` (the summer shift)

**Interfaces:**
- Consumes: `growthStep`, `rerate`, `makeDev`, `showPotential`, `generateSchedule`, `leagueOrder`, `skaterTotals`, `goalieTotals`.
- Produces:
```ts
export type Mover = { id: string; name: string; from: number; to: number };
export type OffseasonSummary = {
  season: string; next: string;
  champion: string; finalist: string;
  retired: { id: string; name: string; club: string; age: number; position: string; overall: number }[];
  risers: Mover[]; fallers: Mover[];                       // the user's club, five each, by summer change in overall
  rookies: { id: string; name: string; club: string; age: number; position: string; overall: number }[];
  resigned: { id: string; name: string; club: string; years: number; capHit: number }[];
};
export type HistoryEntry = {
  season: string; champion: string; finalist: string;
  clubs: { id: string; w: number; l: number; otl: number; pts: number }[];
  scorers: { id: string; name: string; club: string; gp: number; g: number; a: number; p: number }[];   // top ten
  retired: string[];                                                                                    // names
};
// LeagueState
offseason: OffseasonSummary | null;
history: HistoryEntry[];

/** After the final (phase 'done', offseason null): the history entry, summer growth, potential shift, retirements, contracts, rookies. Idempotent once `offseason` is set. */
export function closeSeason(state: LeagueState): LeagueState;
/** From a closed season: everyone a year older, books and results cleared, a new 84-game schedule, the label and dates a year on. */
export function startNextSeason(state: LeagueState): LeagueState;
export function makeRookie(rnd: () => number, club: string, position: Position, level: number, id: string, season: string): LeaguePlayer;
```

Rules (spec section 6 plus the owner's rule on potential):
- Summer growth: one `growthStep` with share 0.52, `played` from the whole season, then `rerate`; `trend` holds the overalls before it.
- Potential shift (owner, 2026-12-06: potential "can go up or down ... based on a few factors"), for every player younger than his lock age: `d` = his rank among his position group by points a game (goalies: save %) minus his rank by overall, as a share of the group (−1 to 1), 0 with fewer than 20 games; every `pot[i]` moves by `2.5 * d + noise(±0.8)` shown points, never below the attribute. Then `shown` is made again with `prev`, so a tier moves at most one step. A player at or past his lock age gets `pot` = his attributes and a locked `shown`.
- Retirements (`TUNING.retire`): at 45 always; from 35 with chance `0.12 + 0.10 * (age − 35) − 0.02 * (overall − 78)` clamped 0.02 to 0.9; from 32 with chance 0.5 when his overall is under the replacement level (the 12th-best spare forward, 6th-best spare defenceman or 2nd-best spare goalie in the league). A retired player leaves `clubs[].players`, `dev`, `shown`, and every line, unit, lock, goalie choice and scratch list.
- Contracts: every contract drops its first year; its cap hit and clause become the next year's. A player with no year left is re-signed by his club (nobody changes clubs until the contracts stage): years 1 at 33 or older, 2 at 28 to 32, 3 below; cap hit from `TUNING.resign` by overall (under 76: $900K; then a straight line to $13.5M at 95, rounded to $25K); expiry UFA at 27 or older, else RFA; no clause. Club `cap.hit` is the sum of its players' cap hits, `dead` 0, `space` = upper limit − hit. `capLimits.upper` rises 5% a year, rounded to $500K; `lower` is 74% of it.
- Rookies (`TUNING.rookies`): clubs in reverse order of last season's standings each take one in turn until every club has 14 forwards, 8 defencemen and 3 goalies. Age 19 to 23. Level (shown overall) drawn around 70 (standard deviation 3.5, floor 64, top 82), one in 25 gets +6. Position needed first (C, LW, RW, LD, RD, G by what the club is short of). Style from `stylesFor(position)`, attributes around the level with the style's bias as `packages/engine/src/roster-gen.ts` does it, habits from `blendHabits`, badges from `earnedBadges`, overall from `rerate` with offset 0. Id `r<first year of the new season>-<n>`, `nhlId` 0, `real` null, number free on his club, contract three years at $975K, expiry RFA. His `dev` is made with `makeDev`, with a ceiling factor drawn wider (0.6 to 2.6).
- Names (`names.ts`): about 60 first and 120 last names for each of Canada, USA, Sweden, Finland, Czechia, Russia, and 25 of each for Slovakia, Germany, Switzerland; country shares 42, 28, 9, 7, 5, 5, 2, 1, 1. No two players in the league with the same full name.
- `startNextSeason`: `age + 1`; `season` "2027-28" from "2026-27"; `start` = 7 October of the new first year; `schedule` = `generateSchedule(clubs, mix32(seed ^ year), 84, { start })` with ids prefixed by the year (`2027-G0001`), so no game seed repeats across seasons; `results` `{}`, `records` empty, both stat books empty, `playoffs` null, `phase` 'regular', `day` 0, `offseason` null, `trend` null; news cleared except one `lineup` item per hole the coach must fill on the user's club ("Line 2 C: <name> retired"); `shown` kept (made at `closeSeason`).
- `closeSeason` throws unless `phase === 'done'`; `startNextSeason` throws unless `offseason !== null`. With `growth` off both throw ("growth is off").

- [ ] **Step 1: Failing tests** (`offseason.test.ts`; a season played with the fake simulator, growth on):
```ts
it('closeSeason needs the final to be over', () => { expect(() => closeSeason(mid)).toThrow(); });
it('closeSeason twice is closeSeason once', () => { expect(closeSeason(closeSeason(done))).toEqual(closeSeason(done)); });
it('writes the history entry: champion, finalist, a line per club, ten scorers', () => {});
it('retires everyone aged 45 and nobody under 32; league-wide 40 to 130', () => {});
it('a retired man is in no roster, line, unit, lock, goalie choice or scratch list', () => {});
it('every club ends with at least 14 forwards, 8 defencemen and 3 goalies', () => {});
it('a club whose goalies all retired, or left with nine forwards, is filled and dresses a legal line-up on day 0', () => {});
it('rookies are 19 to 23, unique ids and names, with dev, shown potential and a contract', () => {});
it('contracts moved a year: through stays, the first year is next season; nobody is without a contract', () => {});
it('club cap is the sum of cap hits; the upper limit rose 5%', () => {});
it('startNextSeason: ages +1, 84 games a club, empty books and records, season label and start a year on', () => {
  expect(next.season).toBe('2027-28'); expect(next.start).toBe('2027-10-07'); expect(next.day).toBe(0); expect(next.phase).toBe('regular');
});
it('game ids of the new season do not repeat the old ones', () => {});
it('the owner’s lines keep the men still there; a hole gets a news line naming the man', () => {});
it('save in the off-season, load, start: equals starting straight away', () => {});
it('three seasons in a row run without a throw and every club can dress 12 F, 6 D, 2 G on day 0', () => {});
it('a player past his lock age has a locked shown potential; a 20-year-old’s tier moved at most one step', () => {});
it('twenty summers for an 18-year-old, a 41-year-old, a goalie and a rookie: ratings 40..99, finite, the shown range never below his overall', () => {});
it('closeSeason and startNextSeason together take under 2 s on the real file', () => {});
```
`rookies.test.ts`: a rookie's attributes are within 40..99; his overall is within 3 of the level asked; 2,000 rookies have mean level 69 to 71; names come from the lists; the same stream gives the same rookie.
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: Run league tests, typecheck. Commit.**

### Task 5: The multi-season bars

**Files:**
- Create: `packages/league/scripts/seasons-scorecard.ts`, `packages/league/test/seasons-shape.test.ts`, `docs/superpowers/reviews/seasons-scorecard.md` (the numbers)
- Modify: root `package.json` (`"seasons:scorecard": "tsx packages/league/scripts/seasons-scorecard.ts"`), `packages/league/src/tuning.ts` (fitted values), `packages/league/package.json` (`test:seasons`)

`npm run seasons:scorecard -- [seeds=3] [seasons=10] [workers=4]`: real league file, real stats sim, computer clubs only (the user club is the first club and is left to the coach), growth on; each season: regular season, playoffs, `closeSeason`, `startNextSeason`. Prints a row per measure with its band and IN or OUT, and exits 1 if any is OUT.

Bars (spec section 5; they do not move):

| Measure | Band |
| --- | --- |
| Goals a game, each season | 2.90 to 3.25 |
| Mean scoring leader | 120 to 145 points |
| Mean overall of dressed players, against season 1 | within 1.0 |
| Mean overall of the ten best skaters, against season 1 | within 1.5 |
| Mean age of dressed players | 26.5 to 28.5 |
| Share of dressed players 35 or older | 3% to 8% |
| Mean age of the 50 top scorers | 25 to 29 |
| Mean yearly change in overall, ages 19 to 22 | +1.5 to +4 |
| ages 23 to 26 | 0 to +1.5 |
| ages 27 to 30 | −0.5 to +0.5 |
| ages 31 to 34 | −1.5 to −0.3 |
| ages 35 and up | −3 to −1 |
| Rookies whose best season ends 8 or more overall away from the first estimate | 5% to 20% |
| Players whose shown tier at the lock differs from the tier shown at 20 | 35% to 65% |
| Retirements a year | 60 to 110 |
| Save after season 10, as JSON | under 4.5 MB |

- [ ] **Step 1: Write the script and run it once; record every row in the report.**
- [ ] **Step 2: Fit `TUNING.growth`, `potential`, `retire`, `rookies` until every row is IN on seeds 1 to 3.** Change only those four blocks. If a row cannot be brought in without moving another out, stop and report the two rows and the values tried; do not change a band, the sim, or stage 1's tuning.
- [ ] **Step 3: Run seeds 4 to 6 unfitted and record them (fresh seeds must also be IN; one row OUT by under 10% of its band's width on one seed is reported, not fitted).**
- [ ] **Step 4: `seasons-shape.test.ts`** (run by `npm -w packages/league run test:seasons`, not by the default test run): three seasons on seed 1 through the real sim; goals a game in band each season; mean dressed overall within 1.0 of season 1; every club has a legal line-up each day 0.
- [ ] **Step 5: `npm run season:scorecard -- 20` and `npm run sim:scorecard` still pass (growth off). Commit with the report.**

### Task 6: The worker, the save and the view-models

**Files:**
- Modify: `apps/game/src/protocol.ts`, `worker.ts`, `views.ts`, `views-club.ts`, `store.ts` (`savedGameRow` offers Continue for versions 2 and 3), `client.ts`
- Create: `apps/game/src/views-growth.ts`, `apps/game/src/views-growth.test.ts`; extend `worker.test.ts`

**Interfaces:**
- Consumes: `closeSeason`, `startNextSeason`, `ShownPotential`, `OffseasonSummary`, `state.trend`.
- Produces:
```ts
// protocol.ts
export type Potential = { stars: number; tier: string; sure: 'high' | 'medium' | 'low' | null; range: [number, number] | null; locked: boolean };
export type Trend = 'up' | 'down' | null;     // his whole-number overall changed in the latest step, within 30 days
// Request gains
| { type: 'nextSeason' }
// ViewRequest gains
| { kind: 'offseason' }
// Summary gains
phase: 'regular' | 'playoffs' | 'offseason';  nextSeason: string | null;
// RosterRow, LineOption and PlayerView gain
potential: Potential | null;  trend: Trend;
// each rating row of PlayerView gains
potential: number | null;       // whole number, the outline of the two-part bar; null when locked or not above the value
export type OffseasonView = {
  season: string; next: string; champion: ClubTag; finalist: ClubTag; club: { record: string; rank: string; playoffs: string };
  retired: { id: string; name: string; club: string; age: number; position: string; overall: number; mine: boolean }[];
  risers: { id: string; name: string; from: number; to: number }[]; fallers: { id: string; name: string; from: number; to: number }[];
  rookies: { id: string; name: string; age: number; position: string; overall: number; potential: Potential }[];   // the user's club
  resigned: { id: string; name: string; years: number; capHit: number }[];                                          // the user's club
};
```
The worker: `new` passes `{ growth: true }`; after any `sim` or `load` that leaves `phase === 'done'` with `offseason === null` and `growth` on, it runs `closeSeason`; `sim` in the off-season is refused ("off-season"); `nextSeason` runs `startNextSeason` and replies with the summary. Potential and trend are null for every row when the save has growth off.

- [ ] **Step 1: Failing tests:** the worker closes the season after the final and reports phase 'offseason'; `sim` is refused then; `nextSeason` gives season "2027-28", day 0; the off-season view lists only the user's rookies and re-signings and marks his retired men; a roster row of a 20-year-old has potential with a range, of a 30-year-old a locked one; trend is 'up' only when the whole-number overall rose in the latest step and that step is within 30 days; a rating row's potential is null when not above the value; a version 2 save loads, plays to the final and reaches the off-season; "New game, keep lines" still works in season 2.
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: `npm -w apps/game test`, typecheck. Commit.**

### Task 7: The page

**Files:**
- Create: `apps/game/src/ui/offseason.ts`
- Modify: `apps/game/src/boot.ts` (route `#/offseason`), `ui/nav.ts`, `ui/home.ts`, `ui/player.ts`, `ui/roster.ts`, `ui/lines.ts`, `apps/game/index.html`, `apps/game/scripts/shots.mjs`, `boot.test.ts`

Read first: `docs/superpowers/design/night/NightPlayer.dc.html` (potential block, two-part bars) and `NightTeam.dc.html` (POT column), `docs/superpowers/specs/notes-screens.md` (Potential; standing rules).

- Top bar in the off-season: the sim buttons are replaced by one filled button "Start 2027-28" (sends `nextSeason`, then goes Home) and the status reads "OFF-SEASON". Menu and every page stay usable.
- `#/offseason` (opened automatically once when the final ends, and Home's headline links to it): in this order: the season (champion over finalist as a serif headline; the user's club's record, rank and playoff line); RETIRED (the user's men first, then the league's, name, club, age, position, overall); RISERS and FALLERS (name, from → to, ▲/▼ in green/red); NEW PLAYERS (name, age, position, overall, stars); RE-SIGNED (name, years, cap hit as `$2.5M`); the "Start 2027-28" button again. Names link to the player page.
- Player page: a POTENTIAL block under the overall: stars, the tier, "HIGH / MEDIUM / LOW" and the range `82–88`; when locked the stars and tier are grey (#6f7276) and there is no certainty or range. Each attribute bar is two-part: filled to the value (text colour), outlined (1px #55585c) to the potential when there is one. ▲ (#8fd6a0) or ▼ (#f08a7a) beside the big overall when `trend` is set.
- Team table: a POT column of stars after OVR (grey when locked), sortable by stars; ▲/▼ beside OVR. At 900px and below OVR and POT do not stick (only Player does, as now).
- Lines chips: the stars at the right end of the type line (grey when locked).
- Stars are drawn with the existing `stars()` helper (the one the player page's category headings use); a locked potential passes a grey colour.
- With growth off (an old habit of tests) none of this is drawn.

- [ ] **Step 1: DOM tests** in `boot.test.ts`: after the final the page is on `#/offseason` and shows the champion; the top bar has "Start 2027-28" and no "Day" button; pressing it shows season "2027-28" on Home with a 0-0-0 record; the player page of a locked player has `.pot.locked` and no range; a Team row has a `.pot` cell with an `aria-label` ending in "stars".
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: Tests, typecheck, `npm -w apps/game run build:single`.**
- [ ] **Step 5: Extend `shots.mjs`:** play to the final, screenshot off-season (1280 and 390), start the next season, screenshot Home, Team, a young player and a locked player (1280 and 390), then sim to the end of season 2 and screenshot the off-season again. Look at every screenshot; fix overlap, text off the edge, sentences where labels belong. Report the sideways overflow at 390 for each new page (must be 0).
- [ ] **Step 6: Commit.**

### Task 8: The side rail menu (menu C)

The owner chose this menu (notes: `docs/superpowers/specs/notes-screens.md`, "Menu"). The drawing is `docs/superpowers/design/night/NightRail.dc.html`: read it first for sizes, spacing and colours. The drawing shows the finished game; **the real game shows only the pages that exist**: no Trade, Talk, Staff, Contracts, Free agents, Waivers, Draft, Injuries, Development, Socials, Inbox or Records book entry, and no placeholder for them.

**Files:**
- Modify: `apps/game/src/ui/nav.ts`, `apps/game/src/boot.ts` (the shell around `main`; route `#/menu`), `apps/game/index.html` (CSS), `apps/game/scripts/shots.mjs`, `apps/game/src/boot.test.ts`
- Create: `apps/game/src/ui/menu.ts` (the phone's Menu page)

**The menu's contents** (one list, exported from `nav.ts`, used by the rail, the bottom bar and the Menu page):

| Where | Label | Route |
| --- | --- | --- |
| top | Home | `#/home` |
| top | Calendar | `#/schedule` |
| top | Lineup | `#/lines` |
| group TEAM | Roster | `#/roster` |
| group TEAM | Tactics | `#/tactics` |
| group LEAGUE | Standings | `#/standings` |
| group LEAGUE | Stats | `#/stats` |
| group LEAGUE | Playoffs | `#/playoffs` |
| group MORE | Saves | `#/saves` |

**Wide screens (901px and up):**
- A rail 224px wide at the left, full height, fixed while the page scrolls (its own scroll if it is taller than the window), 1px line (#2c2f33) at its right. At its top the team's short name (Newsreader 700, 22px) linking Home, the record and points under it, then the place and date line (the texts the top bar shows now; keep the classes `brand`, `brand-name`, `brand-rec`, `bar-date`).
- Then the three top links, then each group: a heading button (10px, letter-spaced, upper case, #6f7276, `aria-expanded`, a `–` or `+` at the right) and its links under it. A group folds when its heading is pressed. The group that holds the current page is always open. Which groups are folded is remembered in `localStorage` (key `hockey-gm.rail`), every read and write inside try/catch; with nothing stored, all groups are open.
- The current page's link: text #ece7da, a 3px gold (#e8b84a) line at its left, background #1b1e22, `aria-current="page"`. Other links #a39f92.
- The page sits to the right of the rail. Above it a slim bar holds only the sim buttons (right-aligned; same buttons, classes and `data-stop` as now; in the off-season the one "Start 2027-28" button from Task 7 and the "OFF-SEASON" status), the status text and the progress bar. It stays sticky at the top.
- Before a game exists (`s === null`): the rail shows "Hockey GM", "No game yet", and every entry but Saves is greyed (`aria-disabled="true"`, not a link), as the menu does now.

**Narrow screens (900px and down):**
- No rail. The top bar keeps the team's name, record, place/date and the sim buttons (as now, without the row of page links).
- A bar fixed at the bottom of the window: Home, Calendar, Lineup, Menu, four equal parts, 56px tall plus `env(safe-area-inset-bottom)`, background #15171a, 1px line at its top; the current one gold. `main` gets bottom padding so nothing hides behind it. "Menu" is current on `#/menu` and on any page that is not one of the other three.
- `#/menu`: a page listing the groups (TEAM, LEAGUE, MORE) as headings with their links as rows (at least 44px tall, a 1px line between rows). On wide screens `#/menu` shows the same page (reachable only by typing the address); the rail has no "Menu" entry.

**Rules:** labels only, no sentences. "Team", never "club", in any text a person reads. `h()` builder, never innerHTML. No new dependency. Keyboard: every entry is a link or a button, focus is visible, the rail is `nav` with `aria-label="Pages"`, the bottom bar `nav` with `aria-label="Main"`.

- [ ] **Step 1: DOM tests** in `boot.test.ts` (jsdom has no layout: test the structure, not the widths): the rail has the nine entries in the table's order with the right `href`s and no entry for a page that does not exist; on `#/standings` the Standings link has `aria-current="page"` and the LEAGUE heading has `aria-expanded="true"`; pressing the TEAM heading hides Roster and Tactics and sets `aria-expanded="false"`, pressing it again shows them; with `localStorage` throwing, the rail still draws with every group open; the bottom bar has exactly Home, Calendar, Lineup, Menu; `#/menu` lists the three groups and its links work; before a game every entry but Saves is `aria-disabled`; the sim buttons still carry `data-stop` and still play (the existing sim tests pass unchanged).
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.** An existing test that finds the page links through `.topbar .nav` may be pointed at the rail's `nav`; list each such change in the report. No other test changes.
- [ ] **Step 5: `shots.mjs`:** screenshot Home, Roster, Lineup, Standings and a player page at 1280 and at 390, and `#/menu` at 390. Look at every screenshot: nothing under the rail or the bottom bar, no text off the edge, the page body does not scroll sideways at 390 (report the overflow for each: must be 0), the sim buttons reachable on both. At 1280 the page's content must not be narrower than it needs: tables that were full width keep their columns readable.
- [ ] **Step 6: Commit.**

---

### Task 9: Two tickers in the top bar (calendar and social)

The owner asked for this on the game (comment on the bar that holds "Play next game / Day / Week / End of season"): "add a calendar ticker and social ticker here, be able to minimize either". They sit in the top bar, on every page, at every width.

**Files:**
- Create: `apps/game/src/ui/tickers.ts`, `apps/game/src/social.ts` (the posts), `apps/game/src/social.test.ts`, `apps/game/src/tickers.test.ts`
- Modify: `apps/game/src/protocol.ts` (a view `{ kind: 'tickers' }` → `TickersView`), `worker.ts`, `client.ts`, `views.ts`, `ui/nav.ts`, `boot.ts`, `apps/game/index.html`, `apps/game/scripts/shots.mjs`

**Interfaces (produce exactly these):**
```ts
// protocol.ts
export type TickerDay = { date: string; label: string;            // "THU 8"
  today: boolean; game: { id: string; opp: string; home: boolean; played: boolean; result?: string } | null };  // opp = team abbreviation; result like "W 4-2" when played
export type SocialPost = { id: string; handle: string; text: string; date: string; mine: boolean };  // mine: about the user's team
export type TickersView = { days: TickerDay[]; posts: SocialPost[] };   // days: today and the next six; posts: newest first, at most 20
// ViewRequest gains
| { kind: 'tickers' }
```

**The calendar ticker**
- One row of seven compact items: today and the next six days. An item: the day label ("THU 8", "TODAY" in gold for today), then "at CAR" / "vs CAR", or a dim "—" when the team does not play. Home games in bold. An item with a game links to that day on the Calendar (`#/schedule/<date>`).
- In the playoffs it shows the user's team's series games the same way; when the team is out or the season is over, and in the off-season, it shows the single label "OFF-SEASON" or the round being played ("ROUND 2"), no days.
- Scrolls sideways inside itself if it does not fit; never widens the page.

**The social ticker**
- One thin band (background #0e1012) under the bar's main row: one post at a time: the handle in gold (#e8b84a, mono), the text after it. It moves to the next post every 8 seconds; hovering or focusing it pauses it; two small buttons step back and forward ("‹" "›", with `aria-label` "Previous post" / "Next post"). With `prefers-reduced-motion: reduce` it does not move by itself. No sliding animation is needed: swap the text.
- Posts are made in `social.ts` by a pure function `socialPosts(state, limit): SocialPost[]` from what the league already records (the news list and game records): a result of the user's team (win, loss, overtime, a blowout either way), the game's first star, a hat trick, a shutout, a winning or losing streak of 3 or more, a milestone, clinching or being eliminated, a playoff series won or lost, the champion, and in the off-season each retirement of the user's team and each of its new players. League-wide posts (not about the user's team) are allowed for hat tricks, shutouts and the champion, at most one in three.
- Voices: 8 invented accounts, each with a handle and a temperament that picks its wording: `@BlueLineBanter` (analyst, dry), `@SinBinSally` (fan, loud), `@FourthLineGrind` (fan, loves depth players), `@PuckOverGlass` (pessimist), `@RinkRatRadio` (radio host), `@CreaseCrasher` (goalie fan), `@NeutralZoneNed` (stats), `@LateChangeLou` (optimist). No real person, outlet or account is named or imitated as a poster. A post states what happened in the sim and reacts to it; it may name players and teams (they are facts of the save), but it never puts words in a player's, coach's or any real person's mouth: no quotation marks around anything a person "said".
- At least 4 wordings per event kind and temperament where the account speaks about that kind (not every account speaks about every kind); which account and which wording is chosen from a seeded stream (`hashString('social:' + item id) ^ state.seed`), so the same save shows the same posts. No `Math.random`, no `Date`. Posts are short: at most 120 characters. "team", never "club". No hashtags, no emoji.
- A post about a game links nowhere in this task (plain text).
- Before any game is played: the band shows nothing and takes no height.

**Minimise**
- Each ticker has its own small button at its right end ("–", `aria-label` "Hide calendar ticker" / "Hide social ticker", `aria-expanded`). Hidden, a ticker leaves only a small chip in the bar's main row ("CALENDAR +" / "SOCIAL +", a button with `aria-label` "Show calendar ticker" / "Show social ticker") that brings it back. Which are hidden is remembered in `localStorage` (key `hockey-gm.tickers`), every read and write inside try/catch; with nothing stored both show.
- Wide screens (901px and up, beside the rail): main row = calendar ticker at the left, the sim buttons at the right; the social band under it; the bar stays sticky. Narrow screens: the top bar keeps the name, record and sim buttons; the calendar ticker is a row under them, the social band under that; both scroll away with the bar as it does now below 700px.
- Before a game exists neither ticker nor chip shows.

**Rules:** `h()` builder, never innerHTML. No new dependency. The worker owns the state: the page asks for `{ kind: 'tickers' }` after every summary change (new game, load, sim, scratch, start of a season), on both the worker path and the page-fallback path in `client.ts`. Existing classes that tests use (`.topbar`, `.sim button[data-stop]`, `.status`, `.bar-date`, `.brand`) stay. The page must work in a sandboxed iframe with storage blocked. Timers are cleared when the page is torn down (the `stop()` that `boot` returns) so tests do not leak.

- [ ] **Step 1: Tests first.** `social.test.ts`: the same state gives the same posts; after a played week there is a post about each of the user's games; every handle is one of the eight; no post is longer than 120 characters; no post contains a quotation mark, "club", "#" or an emoji; a hat trick and a shutout in the news each produce a post that names the player; the off-season gives a post for each of the user's retired men. `tickers.test.ts` (DOM, as `rail.test.ts` does): the bar shows seven days after a new game with today marked; a day with a game links to `#/schedule/<date>`; pressing "–" on the calendar ticker leaves a "CALENDAR +" chip and pressing the chip brings it back; the same for social; with `localStorage` throwing both still draw; the social band steps with "›" and "‹"; nothing shows before a game; in the off-season the calendar ticker reads "OFF-SEASON".
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5: `shots.mjs`:** Home, a box score and the Roster at 1280, 1000 and 390 with both tickers showing, with each minimised, and with both minimised; the off-season Home at 1280 and 390. Look at every screenshot: nothing overlaps, the sim buttons stay reachable, no sideways scroll of the page body (report the overflow for each: must be 0), the social text is readable and not cut mid-word without an ellipsis. Read 20 posts from a played month and put them in the report as they appear.
- [ ] **Step 6: Commit.**

---

### Task 10: Lineup chips show GP, G, A and flip to the contract; potential stars coloured by certainty

The owner asked, on the Lineup page (Forward lines): "add more info, GP, G, A. make a way to see their contract. maybe by swiping or something."

**Files:**
- Modify: `apps/game/src/protocol.ts` (`LineOption`), `apps/game/src/views-club.ts` (`option`), `apps/game/src/ui/lines.ts`, `apps/game/index.html` (CSS), `apps/game/scripts/shots.mjs`
- Create: `apps/game/src/ui/swipe.ts` (the pure gesture test), `apps/game/src/ui/swipe.test.ts`
- Test: the existing lines DOM tests (find them with `grep -l "linesPage\|#/lines" apps/game/src/*.test.ts apps/game/src/ui/*.test.ts`) and `views-club` tests

**Interfaces:**

```ts
// protocol.ts: LineOption gains
gp: number; g: number; a: number;          // this season, regular season or playoffs as the Stats page counts now; 0 before a game
wins: number; svPct: string;               // goalies: wins, save % as ".917" ('' before a shot faced); skaters 0 and ''
contract: { capHit: number; yearsLeft: number; expiry: 'UFA' | 'RFA' } | null;   // yearsLeft counts this season as 1; null when the player has no contract
// swipe.ts
export type Touch = { x: number; y: number; t: number };
/** 'left' | 'right' for a quick sideways flick, null for anything else (a tap, a scroll, a hold, a drag). */
export function swipeOf(start: Touch, end: Touch): 'left' | 'right' | null;
```

`swipeOf` is a swipe when: at least 60px sideways, the sideways move at least twice the up/down move, and under 400 ms from start to end.

**What the page shows:**

- Chip, Stats side (the default). First row as now: name, then `C 79`. Under it the type and the stars as now. A new last row in mono 11px grey (#a39f92): `12 GP · 4 G · 7 A` for a skater; `9 GP · 6 W · .917` for a goalie (no save % part before a shot faced). The `· 11 pts` part leaves the first row (G and A carry it) and a goalie's record leaves the first row too.
- Chip, Contract side: the same first row and type row; the last row reads `$7.5M · 3 yrs · UFA` (cap hit through the existing money formatter in `format.ts`; `1 yr`, not `1 yrs`); `—` when there is no contract.
- A switch at the top of the page, right of the page head: two buttons `Stats` and `Contract` in one group (`role="group"`, `aria-label="Chip shows"`, the chosen one `aria-pressed="true"`, gold text #e8b84a). It flips every chip on the page at once, trays included. Use the look of the Home scoring panel's Season / Last 5 switch.
- Swipe: a quick sideways flick anywhere on the lines area (`swipeOf` not null) flips the side, left or right alike. It must never fire during or after a chip drag or a hold: a touch that started a drag, or lasted past the hold time (`HOLD_MS`), is not a swipe. A flick must not also count as a click on a chip (no pick-up).
- The side is remembered in `localStorage` key `hockey-gm.chips` (`'stats'` or `'contract'`), every read and write inside try/catch; nothing stored means Stats.
- The chip's `aria-label` names what is on screen: `…: Elias Pettersson, C 79, 12 GP, 4 G, 7 A` or `…, $11.6M, 6 yrs, UFA`.
- Compact trays (`.tray-compact`) keep hiding the type row; they show the new last row.

**Rules:** labels and numbers only, no sentences. "Team", never "club". `h()` builder, never innerHTML. No new dependency. Dragging, click-to-move, locks and the coach switches work exactly as before (their tests pass unchanged; a test that reads the old `· N pts` text may be restated to the new row: list each in the report).

- [ ] **Step 1: Tests.** `swipe.test.ts`: 80px right in 200 ms → 'right'; 80px left → 'left'; 40px → null; 80px sideways with 60px down → null; 80px in 600 ms → null. View test: a skater's option carries his season GP, G, A equal to the Stats page's totals for him after some games; a goalie's wins and save %; `contract.yearsLeft` 1 for a man whose contract ends this season; null contract → null. DOM tests: the chip's last row reads `N GP · N G · N A`; pressing `Contract` changes a chip's last row to start with `$` and sets `aria-pressed`; the choice survives a redraw and is read back from `localStorage`; with `localStorage` throwing the page still draws on Stats; a simulated flick (touchstart/touchend 80px apart, 150 ms) flips the side and picks nothing up; a touch held past `HOLD_MS` does not flip.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5: `shots.mjs`:** after a week of games screenshot the Lineup page on each side at 1280 and 390. Look at every screenshot: no chip text cut off or overlapping, chips no wider than before, the switch reachable, sideways overflow 0 at 390 (report the number for each).
- [ ] **Step 6: Commit and push.**

**Part 2: potential stars are coloured by how sure the estimate is** (owner, 2026-12-07: "add a colour system to potential, red stars is low, yellow medium, green high, grey is still locked in.")

- Everywhere potential stars are drawn (the player page's POTENTIAL block, the Roster's POT column, the Lineup chips and trays, the off-season's NEW PLAYERS, and any other caller of `potStars` in `ui/dom.ts`): LOW red `#f08a7a`, MEDIUM yellow `#e8b84a`, HIGH green `#8fd6a0`, locked grey `#6f7276` (as now). The empty part of the stars keeps its present colour.
- `potStars` takes the certainty (`'high' | 'medium' | 'low' | null`, null = locked) instead of only `locked`, and sets a class `pot-high` / `pot-medium` / `pot-low` / `locked` (keep `locked`: tests and CSS use it). Every view that feeds it must carry `sure` (`Potential` already has it; add it where a row only carried stars and locked).
- Colour is never the only signal: the stars' `aria-label` and `title` end with the certainty, `4 stars, medium` (locked: `4 stars, locked`). On the player page the word HIGH / MEDIUM / LOW beside the tier takes the same colour.
- The rating stars beside the category headings on the player page (Shooting, Playmaking, …) are NOT potential: they become white (the text colour `#ece7da`, owner 2026-12-07: "for the rating stars, make those white"); their empty part keeps its present colour.
- Tests: a DOM test for each of the four states on the player page (class and label); a Roster row and a Lineup chip whose `.pot` carries the class matching the view's `sure`; the category stars carry none of the four classes and are drawn in `#ece7da`. An existing test that reads an `aria-label` ending in "stars" may be restated to the new label: list each in the report.
- Screenshots: the Roster and a young player's page at 1280 and 390; look for all four colours on the Roster (say in the report which you saw).

**Part 3: the box score's back link goes Home** (owner comment cc65c127, 2026-12-07: "have this button go back to home instead of all games and calender.")

- `apps/game/src/ui/box-score.ts`: the link at the top of a box score (`p.back`, now `‹ All scores, Wed Nov 25` to `#/schedule/<date>`) becomes `‹ Home` to `#/home`. Nothing else on the page changes.
- Test: a DOM test that the box score's `.back a` has `href="#/home"` and the text `‹ Home`. An existing test that reads the old text or href may be restated: list each in the report.

**Part 4: the chip shows the player's age** (owner comment 3680456a, 2026-12-07, on a Lineup chip: "add their ages as well")

- `LineOption` gains `age: number`. On both sides of the switch the chip's first row reads the name, then `LW 74 · 24y` (position, overall, age). The age is also in the `aria-label` as `age 24`. Trays included.
- Tests: the view's option carries the player's age; a chip's first row ends with `· <age>y`.
- Check in the screenshots that the first row still fits at 390 and in the narrowest chip (a long name shortens with an ellipsis; the numbers never wrap or cut).

---

### Task 11: A player card on hover, everywhere a player's name shows

The owner asked (comment 76ffd56e, on a name in Home's scoring panel): "any time you hover over any name, it should show a small player profile popup type thing. shows potential, contract, stats, atrributes. player info, age, etc"

**Files:**
- Create: `apps/game/src/ui/player-card.ts` (the card and its show/hide rules), `apps/game/src/ui/player-card.test.ts`
- Modify: `apps/game/src/protocol.ts`, `apps/game/src/worker.ts`, `apps/game/src/client.ts`, `apps/game/src/views-club.ts` (or `views.ts`, beside the player view), `apps/game/src/boot.ts` (one set of listeners on the document, installed once), `apps/game/index.html` (CSS, classes prefixed `pc-`), `apps/game/scripts/shots.mjs`

**Interfaces:**

```ts
// protocol.ts
export type PlayerCard = {
  id: string; name: string; number: number; position: string; age: number; club: string; overall: number; trend: Trend;
  retired: boolean;
  potential: Potential | null;                                             // as the player page has it (stars, tier, sure, range, locked)
  contract: { capHit: number; yearsLeft: number; expiry: 'UFA' | 'RFA' } | null;   // the same shape Task 10 gave LineOption
  /** This season: a skater's or a goalie's line, null before he has played. */
  season: { gp: number; g: number; a: number; p: number } | { gp: number; w: number; svPct: string; gaa: string } | null;
  /** The category ratings the player page heads its groups with, in the page's order: [label, whole rating]. */
  categories: [string, number][];
};
// ViewRequest gains | { kind: 'playerCard'; id: string }
```

Build `PlayerCard` from the same sources the player page uses (do not copy logic: share the helpers; the contract shape and the potential must equal what the player page and the Lineup chip show for the same man).

**What it shows** (a card about 280px wide, background #1b1e22, 1px line #55585c, no sentences):

1. Name (Newsreader 700, 18px), then one grey line: team chip, `C · 24y · #40`, and at the right the overall (large) with ▲/▼ when the trend is set.
2. POTENTIAL: the stars in the certainty colours from Task 10 (`potStars`), the tier, and HIGH / MEDIUM / LOW with the range; locked: grey stars and tier only.
3. CONTRACT: `$7.5M · 3 yrs · UFA`, or `—`.
4. THIS SEASON: `12 GP · 4 G · 7 A · 11 P`; a goalie `9 GP · 6 W · .917 · 2.41`; `—` before a game.
5. The categories, one row each: label, a thin bar, the number.
A retired man's card shows his name and `Retired` only.

**How it behaves:**

- It appears for every player link (`a.plink`, made by `playerLink` in `ui/dom.ts`) on every page, and for a Lineup chip that holds a player (`.chip[data-player]`), found by one delegated listener on the document (not one listener per link).
- Mouse: shows after the pointer rests on the name for 350 ms; hides when the pointer leaves both the name and the card (a 150 ms grace so the pointer can travel onto the card); never shows while a mouse button is down, while a Lineup chip is picked up or being dragged, or while the top bar is busy simulating.
- Keyboard: shows when the link has keyboard focus (`:focus-visible`), hides on blur and on Escape (Escape does not also put down a picked chip in the same press; if a chip is picked, Escape keeps its existing meaning and the card is already hidden).
- Touch: a press held 500 ms on a player link shows the card and that press does not follow the link; a tap follows the link as now; a touch anywhere else hides the card. A Lineup chip does not show the card on touch (hold already means drag there).
- Clicking the name still opens his page, and hides the card. A route change, a sim, or a redraw of the page hides the card.
- Placed beside the name: below it by default, above when there is no room below, shifted left so it never leaves the window; at 390px wide it is at most the window's width less 16px each side. It never causes the page to scroll sideways. `role="tooltip"`; the link gets `aria-describedby` while the card is up.
- Data: asked for through the client (`{ kind: 'playerCard', id }`) when the card is about to show; a small spinner is not needed (show the card when the answer comes; drop the answer if the pointer has left or another name is now hovered). Cache answers by id; clear the cache whenever the summary changes (after any sim, lineup change, new game or load).
- One card at a time; one element reused; all timers cleared when it hides.

**Rules:** labels and numbers only. "Team", never "club". `h()` builder, never innerHTML. No new dependency. Colours: text #ece7da, grey #a39f92, faint #6f7276, gold #e8b84a, up #8fd6a0, down #f08a7a.

- [ ] **Step 1: Tests** (`player-card.test.ts`, jsdom with fake timers, a league at a fixed seed): the view's card for a skater equals the player page's potential and the Lineup option's contract for the same man, and its season line equals the Stats totals; a goalie's card has W and SV%; a retired man's card is `retired: true`. DOM: hovering a `.plink` for 350 ms shows one `.pc-card` with his name, and not before 350 ms; leaving hides it after the grace; moving from the name onto the card keeps it; a second name replaces the first (still one card); keyboard focus shows it and Escape hides it; a mouse button held down shows nothing; a picked Lineup chip shows nothing; a 500 ms touch hold shows it and the following click is swallowed, a short tap is not; a route change hides it; after the summary changes the next hover asks the client again (cache cleared); after hide `vi.getTimerCount()` is 0; a stale answer (pointer already gone) draws nothing.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.** Existing tests pass unchanged.
- [ ] **Step 5: `shots.mjs`:** at 1280 hover a name on Home (scoring panel), in the Stats table (a row near the bottom of the window, so the card flips above), in a box score, on the Roster, and on a Lineup chip; at 390 press and hold a name on Home and on Stats. Screenshot each with the card up. Look at every screenshot: the card fully inside the window, nothing cut, readable; report the sideways overflow with the card up at 390 (must be 0).
- [ ] **Step 6: Commit and push.**

**Part 5: two leftovers from the tickers review** (`apps/game/src/social.ts`, `apps/game/src/ui/tickers.ts`; details in `.superpowers/sdd/2026-12-06-seasons-roll-over/task-9-rereview-1.md`, Minors 1 to 4)

- A playoff post about the game that ended a series must not say the series goes on ("Round {r} goes on", "far from over", "can answer in the next one" and the like): tell the event whether the game ended the series and give those games their own wordings (the winner moves on, the loser is out). Test over a playoff run at a fixed seed: no series-ending game's post matches /goes on|far from over|next one/i.
- The saves wordings read clearly: "{sv} saves" for the whole game, never worded as if made only in overtime or "at the back end".
- The social band pauses when a keyboard user tabs into it from outside, even after earlier mouse use; and a hover does not stick after the band is hidden under the pointer or after a touch tap. Tests for both.

**Part 6: the social ticker steps with dots and slides** (owner comment ea82f6d1, 2026-12-07, on the social band: "have these have dots and one coloured instead of the left and right buttons. allow a scrolling transition instead of immedietly jumping to the next thing")

- `apps/game/src/ui/tickers.ts`, CSS in `apps/game/index.html`: the ‹ and › buttons are removed. In their place a row of dots, one per post in the band (cap the band at 8 posts so the row stays short): each a `<button>` 8px round (the hit area at least 24px wide, 44px tall at 900px and below), faint (#55585c), the current one gold (#e8b84a) with `aria-current="true"`; `aria-label` "Post 3 of 8". The row is a `role="group"` with `aria-label="Social posts"`. Clicking a dot goes to that post. The minimise button stays.
- The change from one post to the next slides: the old post moves out to the left and the new one comes in from the right over 350 ms (going back to an earlier dot slides the other way); the band's height does not jump while it slides (at 390px a post is up to two lines: size the band to the taller of the two during the move). With `prefers-reduced-motion: reduce` there is no slide (an instant change, as now) and still no automatic stepping.
- The 8-second step, pause on hover and keyboard focus, and everything else stay as they are. Left and right arrow keys, when a dot has focus, move to the previous and next post.
- Tests (fake timers): the band has one dot per post and at most 8; exactly one has `aria-current`; clicking the third dot shows the third post and moves `aria-current`; after 8 s the next dot is current; no element with the old ‹ / › labels remains; with reduced motion no slide class is applied; `stop()` still leaves `vi.getTimerCount()` at 0 mid-slide. Existing ticker tests that pressed ‹ or › are restated to use the dots: list each in the report.
- Screenshots: Home at 1280 and 390 with the band open; look that the dots sit at the right, beside the minimise button, and nothing overlaps the post text.

---

### Task 12: The Shooting category counts each shot by how much the player uses it

The owner looked at Connor McDavid's page (wrist shot accuracy 92, wrist shot power 69, slap shot accuracy 63, slap shot power 67) and saw SHOOTING 73 with one and a half stars: "i feel like mcdavids shooting shouldn't be a one and a half star". The four ratings are from real data and stay as they are. What is wrong is the category number: a flat mean gives the two slap-shot ratings half the weight, and a forward takes few slap shots.

**Files:**
- Modify: `apps/game/src/views-club.ts` (`groupAverage`, the one category-average helper; `ratingGroups`), its tests (`apps/game/src/ui/player-card.test.ts` and whichever test covers the player page's category numbers)

**What changes:**

- The Shooting category of a skater is a weighted mean of its four ratings. The weights come from the sim's own numbers, not new constants: import `TUNING` from `@hockey/sim`.
  - Share of his shots that read the wrist ratings and the slap ratings, from `TUNING.kinds.forward` / `TUNING.kinds.defence` (the kinds in order: wrist, backhand, slap, one-timer, tip): wrist-type = wrist + backhand; slap-type = slap + one-timer; tips left out; the two shares scaled to sum to 1. (Forward: 0.70 and 0.16 → about 0.81 and 0.19. Defence: 0.48 and 0.49 → about 0.49 and 0.51.)
  - Inside each type, accuracy against power by the goal model's slopes `TUNING.goal.accuracy` and `TUNING.goal.power` (0.007 and 0.005 → about 0.58 and 0.42).
  - So Shooting = wrist share × (0.58 × wrist accuracy + 0.42 × wrist power) + slap share × (0.58 × slap accuracy + 0.42 × slap power), from the ratings as stored (one decimal), then rounded to a whole number the way the other categories are.
  - A forward is LW, C or RW; a defenceman LD or RD.
- Every other category, and a goalie's, stays a plain mean.
- The category's stars, the number beside them, and the hover card's Shooting row all come from this one helper (they already share it: keep it so).
- Nothing in `packages/` changes: no rating, no overall, no sim number. This is how the page sums four ratings up.

- [ ] **Step 1: Tests** (a league at a fixed seed): for a forward and for a defenceman, the page's Shooting number equals the formula above worked out in the test from the player's four stored ratings and the sim's TUNING (write the arithmetic out in the test; do not call the helper); the forward's number is nearer his wrist ratings than a plain mean is, when his wrist ratings are above his slap ratings; the other five categories still equal the plain mean; the hover card's Shooting equals the page's; a goalie's categories are unchanged.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** In the report give the Shooting number before and after for: Connor McDavid, Leon Draisaitl, Auston Matthews, Alex Ovechkin (if in the file), Cale Makar, Evan Bouchard, and the league's top ten forwards by goals last season (name, the four ratings, old number, new number, stars).
- [ ] **Step 6: Commit and push.**

---

(The Task 12 above is replaced by this revision.)

### Task 12 (revised): Category numbers weigh each rating by what it counts for; category stars compare him with his position

The owner looked at two pages. Connor McDavid: SHOOTING 73, one and a half stars ("i feel like mcdavids shooting shouldn't be a one and a half star"). Tom Willander, a defenceman rated 76: DEFENCE 67, half a star ("can you make that average change for each stat? like tom willanders defence being a half star seems odd"). The single ratings are from real data and stay as they are. Two things are wrong with how the page sums them up:

1. A category's number is a flat mean, so a rating that matters little for the player (a forward's slap shot, anyone's fighting) counts as much as one that matters a lot.
2. The category stars use the scale made for overalls (79 is two and a half stars). Single ratings sit lower than overalls (a player rated 76 overall has ratings around 70), so nearly everyone's categories read as one star.

This replaces the first version of this task (the Shooting-only rule from the sim's shot kinds): one rule for every category now.

**Files:**
- Modify: `apps/game/src/views-club.ts` (`groupAverage`, `ratingGroups`, the player view and the card), `apps/game/src/protocol.ts` if the group's shape needs a field, `apps/game/src/ui/player.ts` and `apps/game/src/ui/player-card.ts` only if they work a star count out themselves, and their tests
- Read, do not change: `packages/data/src/overall.ts` (`overallWeights(def)`), `apps/game/src/ui/dom.ts` (`stars()`, `starsOf`)

**Part 1: the category number.**

- A skater's category number is the weighted mean of the category's ratings (as stored, one decimal), with each rating's weight taken from his overall: `overallWeights(def)` from `@hockey/data` (his position group's weights, a centre's faceoffs, and his styles' bias: the same weights `overall()` reads). A rating in the category that has no weight there, or a weight under 0.1, counts 0.1 (so fighting, durability, aggression and the like still count a little, never nothing).
- The result is rounded to a whole number the way categories are now.
- A goalie's categories use the goalie weights in `overall.ts` in the same way (export what is needed from `packages/data/src/overall.ts`: a small export is allowed there, no change to any number or to `overall()`'s results; `packages/data`'s tests must pass unchanged and `packages/data/league.json` must still equal a fresh build).
- One helper does this for the player page's number, the stars and the hover card.

**Part 2: the category stars.**

- A category's stars no longer come from `starsOf(number)`. They come from where the player's category number stands among the league's players of his position group (forwards LW/C/RW together, defencemen LD/RD together, goalies together), counting every player on the 32 teams' rosters in the current state.
- `share` = the share of his group whose number in that category is higher than his (0 for the best). Stars by `share`: under 0.015 → 5; under 0.05 → 4.5; under 0.12 → 4; under 0.25 → 3.5; under 0.40 → 3; under 0.60 → 2.5; under 0.78 → 2; under 0.90 → 1.5; under 0.97 → 1; else 0.5. Put the table in one constant.
- The stars' `aria-label` and `title` read `3.5 stars` as now. The stars stay white. Potential stars are untouched (still `starsOf` of the estimate, in the certainty colours).
- The league-wide numbers are worked out once per state, not once per player or per hover: build the per-group sorted lists the first time a view needs them and keep them until the state changes (the worker replaces its state object on every change: key the cache on the state object, a `WeakMap` is fine). A hover card must not walk every player's ratings each time.
- A retired man has no categories (as now).

**Rules:** labels and numbers only. Nothing in the sim or the league changes: no rating, no overall, no potential. `packages/engine` is not touched.

- [ ] **Step 1: Tests** (a league at a fixed seed; write the arithmetic out in the test, do not call the helper): for a forward, a centre, a defenceman and a goalie, each category number equals the weighted mean from his stored ratings and his `overallWeights` with the 0.1 floor; a forward whose wrist ratings are above his slap ratings has a Shooting number above the plain mean; the best forward in the league at Playmaking has five stars there and the median defenceman at Defence has two and a half or three; the star count for a given `share` follows the table at each edge (0.0149 and 0.015, 0.0499 and 0.05, and so on); the hover card's numbers equal the page's; the category stars carry no potential colour class; asking for two players' pages in the same state builds the league-wide lists once (spy on the builder).
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm -w packages/data run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** In the report, a table for: Connor McDavid, Leon Draisaitl, Auston Matthews, Nathan MacKinnon, Cale Makar, Quinn Hughes, Tom Willander, Jaccob Slavin, a fourth-line forward and a third-pair defenceman of your choice, and one starting goalie: each category's old number and stars, new number and stars. And for each position group, how many players hold each star count in each category (to show the spread is sensible).
- [ ] **Step 6:** Screenshots of McDavid's and Willander's pages at 1280 and 390 and one hover card; look at them. **Step 7: Commit and push.**

---

### Task 13: Roster tables show the game stats first, and can show and sort by playoff stats

The owner, on the Team page's table header (`# Player Pos OVR POT Next game Age CAP …`): "switch this around so it shows the game stats first and then the other info, everywhere you can see a player like this, also allow me to sort by playoff stats".

**Files:**
- Modify: `apps/game/src/ui/roster.ts`, `apps/game/src/protocol.ts` (`RosterRow`, `RosterView`), `apps/game/src/views-club.ts` (the roster view), the stylesheet the roster table uses, and their tests
- Read: `apps/game/src/ui/table.ts` (`sortableTable`), `apps/game/src/views-stats.ts` (how `skaterTotals(st, { playoffs })` and `goalieTotals` are read), `apps/game/src/ui/stats.ts` (its Regular season / Playoffs control)

**Part 1: column order** (own team and every other team's roster page; it is one view).

- Skaters: the dress control (when shown), `#`, Player, Pos, OVR, POT; then every game-stat column in the order they have now (GP, G, A, P, +/−, PIM, S, S%, HIT, BLK, TK, GV, FO%, PPG, PPP, SHG, GWG, TOI/GP, PP/GP, SH/GP); then Next game, Age, CAP, UNTIL, Style, Badges.
- Goalies: the dress control, `#`, Player, Pos, OVR, POT; then GP, GS, W, L, OT, SA, SV, SV%, GAA, SO; then Next game, Age, CAP, UNTIL.
- The thin divider (`sep`) sits before the first stat column and before Next game.
- The sticky columns stay as they are (at 900px and below only the name sticks).
- Look for any other table in the game that lists players with info columns before their game stats (search the uses of `sortableTable` and any hand-built player table). Give each the same order: identity and rating, game stats, then the rest. Name in the report each table you looked at and what you did.

**Part 2: playoff stats.**

- `RosterRow` gains `playoffs`: the same stat fields the row has for the regular season (skater and goalie ones), from the playoff totals of the current season; `null` for a man with no playoff game. `RosterView` gains `hasPlayoffs: boolean`: true when any row has playoff numbers.
- When `hasPlayoffs` is true the page shows one switch above the tables: `Regular season` | `Playoffs` (the same two labels the Stats page uses; a two-button segmented control, 44px touch targets, `aria-pressed`). Otherwise no switch.
- With Playoffs chosen, every stat column of both tables shows and sorts by the playoff numbers (a man with none shows blanks and sorts last in either direction). The other columns do not change. The sort column and direction are kept when the switch flips.
- The choice is remembered for the visit in `localStorage` under `hockey-gm.rosterPhase` (try/catch, as the other remembered choices do); when the page has no playoff numbers it shows the regular season whatever was remembered.
- The default sort of each table stays what it is now.

**Rules:** labels and numbers only, no sentences. Every word a person reads says "team", never "club". Nothing in `packages/` changes unless a total the view needs is not exported (then export it; no number changes).

- [ ] **Step 1: Tests.** The skater header order and the goalie header order are exactly the lists above (with and without POT, with and without the dress control). A state in the playoffs: `hasPlayoffs` is true, a row's `playoffs` numbers equal `skaterTotals(st, { playoffs: true })` for that man, a man without a playoff game has `null`. A state in October: `hasPlayoffs` false and the page has no switch. Clicking Playoffs changes the GP, G, A, P cells to the playoff numbers; sorting by P then orders by playoff points with the blank rows last; clicking Regular season restores the numbers and keeps the sort column. A remembered `Playoffs` with no playoff numbers shows the regular season.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** Screenshots into `apps/game/shots-game/`: the Team page at 1280 and 390 in the regular season, and in the playoffs with the switch on Playoffs (sim a season to get there). Look at them: nothing overlaps, the name stays readable while the table scrolls sideways at 390.
- [ ] **Step 6: Commit and push.**

---

### Task 14: The real NHL numbers on a player's page are shown season by season

A player's page shows a row labelled `2025-26 (real)`. The numbers in it are the sum of two real seasons (2025-26, and 2026-27 up to the day the data was taken), so the row reads wrong: Tom Willander shows 97 games played, Alex Killorn 112. 441 players show more than 82. The sum (`real`) is right for what uses it (ratings, the coach, career games) and must stay; the page needs each season on its own row.

**Files:**
- Modify: `packages/data/src/build.ts` (the player's real lines), `packages/data/league.json` (rebuilt: `npm run data:build`), the league's player type where `real` is typed (`packages/league/src/types.ts` or where `LeaguePlayer` lives), `apps/game/src/protocol.ts`, `apps/game/src/views-club.ts`, `apps/game/src/ui/player.ts`, `apps/game/src/ui/player-card.ts` if it shows real numbers, and their tests

**What to build.**

- In the data build each player gains `realSeasons`: one entry for each real season he has numbers in, oldest first, each `{ season: string, gp, goals, assists, shots, toi, shotsAgainst?, saves? }` with the same meaning and units as `real` (`season` as `"2025-26"`). `real` itself does not change, and `real` equals the field-by-field sum of `realSeasons` for every player (test this over the whole league file). A man with no real numbers has `realSeasons: []` and `real: null` as now.
- The league file also gains `snapshot`-aware labelling data only if it is not already there: the file already carries `season` (the season in progress when the data was taken) and `snapshot` (the date). Do not add a second copy.
- Nothing else in the build changes: every rating, overall, potential and contract in `league.json` is the same as before (test: load the committed file from git `HEAD` before your change and compare every player with `realSeasons` removed).
- The player page's Season table shows one row for each real season, oldest first, in place of the single real row: a finished season is labelled `2025-26 (real)`; the season in progress when the data was taken is labelled `2026-27 (real, to Dec 5)` (the month and day of the league file's `snapshot` date, formatted the way the page formats dates elsewhere, without the weekday). The cells are the same as the real row has now, for skaters and for goalies.
- A save made before this change has players without `realSeasons`. For them the page shows the single summed row as now, labelled with both seasons: `2025-27 (real)`. No save conversion.
- If the hover card or any other place shows the real numbers under a single-season label, apply the same rule there. Name in the report each place you checked.

**Rules:** labels and numbers only, no sentences. Every word a person reads says "team". `packages/sim` and `packages/engine` are not touched. No number in the sim or the league changes: `npm -w packages/data run test`, `npm -w packages/league run test` and `npm -w apps/game run test` pass with no bar moved.

- [ ] **Step 1: Tests** as named above, plus: Willander's page (new game) has two real rows whose GP add up to his `real.gp`, neither over 84; a goalie's rows carry SA, SV and SV% for each season; a state whose players lack `realSeasons` shows one row labelled `2025-27 (real)`.
- [ ] **Step 2: Run, see them fail. Step 3: Implement and rebuild `league.json`. Step 4: the three test commands above, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** Report the size of `league.json` before and after. Screenshot one skater's and one goalie's page at 1280 and 390 into `apps/game/shots-game/` and look at them.
- [ ] **Step 6: Commit and push.**

---

### Task 15: The Retired list shows each man's last season and sorts by points

The owner, on the off-season page's Retired heading: "retired players should be sorted by points, with the ability to sort between teams, pg, g, a, p, etc. sort between positions as well".

Today the list has Player, Team, Age, Pos and OVR and is in the order the league retired them.

**Files:**
- Modify: `packages/league/src/types.ts` (`OffseasonPlayer`), `packages/league/src/offseason.ts` (`retire`), `apps/game/src/protocol.ts` (`OffseasonView['retired']`), the view that builds it (`apps/game/src/views.ts` or where `retired` is filled), `apps/game/src/ui/offseason.ts` (`retiredTable`, `retiredBlock`), and their tests

**What to build.**

- When a man retires, the league records his last regular season on his `OffseasonPlayer` entry: `last: { gp, g, a, p }` for a skater, `last: { gp, g: 0, a: 0, p: 0, w, svPct }` for a goalie (`svPct` 0..1, 0 with no shot faced), read from the season's totals the way `skaterTotals` / `goalieTotals` count them. A man who did not play has zeros. The field is optional in the type: a save whose summer was worked out before this change has none.
- Nothing else about retirement changes: who retires, the holes, the history entry and every seeded draw are the same (test: the same seed retires the same men in the same order as before).
- The Retired table's columns: Player, Team, Pos, Age, OVR, GP, G, A, P (P in the strong style the other tables use for points). Each heading sorts on a click, as `sortableTable` already does.
- The first order is by P, highest first; ties by G, then by name. Your team's table and the league's table both.
- A row without `last` (an old save) shows blanks in the four stat cells and sorts after the rows that have numbers.
- The layout stays: your team's men first and open, the league's behind the heading that opens.

**Rules:** labels and numbers only, no sentences. Every word a person reads says "team". `packages/sim`, `packages/engine` and `packages/data` are not touched. No existing bar moves.

- [ ] **Step 1: Tests.** After a simulated season at a fixed seed: every retired entry has `last`, and for three of them (a forward, a defenceman, a goalie) it equals that man's line in the season's totals taken just before the summer; the retired ids and their order equal those of the same seed before the change (keep the expected list in the test as taken from `HEAD` before your change); the table's headers are exactly the list above; the first row of the league table has the most points; clicking Team sorts by team, clicking Pos sorts by position; a list whose rows lack `last` renders with blank stat cells and no error.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w packages/league run test`, `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** Screenshot the off-season page with the league's list open at 1280 and 390 into `apps/game/shots-game/`; look at them (no sideways scroll of the page at 390).
- [ ] **Step 6: Commit and push.**

---

### Task 16: Handedness on the lineup chips and on the hover card

The owner, on a Lineup chip: "show me handedness on preview as well".

**Files:**
- Modify: `apps/game/src/protocol.ts` (`LineOption`, `PlayerCard`), `apps/game/src/views-club.ts` (where each is filled), `apps/game/src/ui/lines.ts` (the chip), `apps/game/src/ui/player-card.ts` (the card), the stylesheet if needed, and their tests

**What to build.**

- `LineOption` and `PlayerCard` each gain `shoots: 'L' | 'R'` (the player's `shoots`, as `RosterRow.shoots` already carries it; for a goalie it is his catching hand).
- Lineup chip, first row: today `LW 76 · 26y`. It becomes `LW 76 · L · 26y` (position, overall, hand, age), in both the Stats and the Contract face. The hand has `title` and `aria-label` "Shoots left" / "Shoots right" (a goalie: "Catches left" / "Catches right"). The chip's own `aria-label` gains the same words.
- Hover card: the line that gives his position and age gains the hand in the same short form, with the same title. A retired man's card is unchanged.
- The chip must not grow wider or wrap at 390px: check the longest name on the Lineup page at 390 and 1280.

**Rules:** labels and numbers only, no sentences. Every word a person reads says "team".

- [ ] **Step 1: Tests.** A chip for a left-shooting winger reads `LW`, his overall, `L` and his age in that order and has the title "Shoots left"; a goalie's chip has "Catches left" or "Catches right" by his `shoots`; the card for the same skater shows the hand; the view-model's `shoots` equals the league player's for every chip on the user's Lineup page.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** Screenshot the Lineup page at 1280 and 390 and one hover card into `apps/game/shots-game/`; look at them.
- [ ] **Step 6: Commit and push.**

---

### Task 17: An attribute that just changed shows its old number and the new one in colour, for 30 days

The owner, on a player's page: "is there something planned for showing what changed in the attributes? like maybe his old number and then a green one to show what it is now, and then over time (i dont know, a few weeks? a month?) the green upgraded number now becomes the og white, without any other number, unless its been developing or declining".

Today the overall shows a green ▲ or red ▼ for 30 days after the latest growth step changed its whole number (`trendOf` in `apps/game/src/views-growth.ts`, `st.trend = { day, overall }`, `TREND_DAYS`). The single attributes show nothing.

**Files:**
- Modify: `packages/league/src/types.ts` (the `trend` field), `packages/league/src/season.ts` and `packages/league/src/offseason.ts` (where `st.trend` is written at a growth step), the save conversion if `trend` is checked there, `apps/game/src/protocol.ts` (the rating row), `apps/game/src/views-growth.ts`, `apps/game/src/views-club.ts`, `apps/game/src/ui/player.ts`, the stylesheet, and their tests

**What to build.**

- At each growth step (monthly and summer) the league also keeps every player's attributes as they were just before the step: `st.trend.attrs: Record<string, number[]>` (player id to his ratings, one decimal, in `SKATER_ATTRS` order, `GOALIE_ATTRS` for a goalie). The field is optional when read: a save made before this has none and shows nothing until its next step. Nothing else in the step changes: the same seed gives the same players as before (test against the committed behaviour: a season's final overalls for ten named players are unchanged).
- The player page's attribute row gains `was: number | null`: the whole-number rating before the latest step, when that step is within `TREND_DAYS` and the whole number now differs; otherwise null.
- A row with `was` shows the old number in the faint grey (#6f7276), then the new number in green (#8fd6a0) when it went up or red (#f08a7a) when it went down: `69 72` reading left to right, old then new, the new one where the number sits today. A row without `was` is as today: one white number.
- For people who do not see colour: the new number's `title` and `aria-label` read `72, up from 69` or `66, down from 69`.
- The bar under the row is unchanged (it shows the current rating and the potential outline).
- Category headings (the number and stars) do not change in this task.
- After 30 days with no new change the row is back to one white number; if a later step changes it again the old number is the one from just before that later step.
- Saves grow: report the size of a mid-season save before and after (the play test's old-save check prints `saveChars`).

**Rules:** labels and numbers only, no sentences on the page. `packages/sim`, `packages/engine`, `packages/data` are not touched. No existing bar moves.

- [ ] **Step 1: Tests.** After one month of a season at a fixed seed: `st.trend.attrs` holds every player; for a player whose attribute's whole number rose, his page row has `was` equal to the old whole number and the row is drawn old-grey then new-green with the label `<new>, up from <old>`; one that fell is red with `down from`; one whose whole number did not change has `was: null` and a single number; 31 days after the step with no new step every row has `was: null`; a state whose `trend` has no `attrs` (an old save) renders the page with single numbers and no error; a goalie's rows work the same.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: `npm -w packages/league run test`, `npm -w apps/game run test`, `npm run typecheck`, `npm -w apps/game run build:single`.**
- [ ] **Step 5:** Screenshot a young player's page a few days after a monthly step, at 1280 and 390, into `apps/game/shots-game/`; look at it: the two numbers do not crowd the label at 390.
- [ ] **Step 6: Commit and push.**

---

### Task 18: Players who are still good do not retire

Found by the controller on the off-season page, now that the Retired list is sorted by points: in one summer Brock Nelson retired at 35 after 71 points, Brad Marchand at 38 after 64, Matt Duchene at 35 after 62, Steven Stamkos at 36 after 59, Zach Hyman at 34 after 53. Real players that good keep playing. The rule (`retires` in `packages/league/src/offseason.ts`, `TUNING.retire` in `packages/league/src/tuning.ts`) gives a man of 35 rated 85 a 45% chance to retire: from 34, `base + perYear × (age − from) − perOverall × (overall − centre)`.

**Files:**
- Modify: `packages/league/src/tuning.ts` (`retire`), `packages/league/src/offseason.ts` (`retires`, only if the shape must change), `packages/league/scripts/seasons-scorecard.ts` (two new rows), `docs/superpowers/reviews/seasons-scorecard.md` (regenerated by the script if it writes it), and the league tests that pin retirement
- Read: `docs/superpowers/specs/2026-12-06-seasons-roll-over-design.md` section 9 (why the retirement count's band is 50 to 110)

**What to build.**

- Change the rule so that how good a man still is counts much more than his age until he is old: a man rated well above the middle of the league rarely retires before 38; a man near or under replacement level retires as now. Keep `always` (45) and the `under` rule. You may change the numbers of `TUNING.retire`, and the formula if numbers alone cannot do it (keep it one short formula; say in the report what it is and why).
- Two new rows in the seasons scorecard (`npm run seasons:scorecard`), measured over summers 2 to 10 of every seed it runs:
  - "Retired men with 50 or more points in their last season (% of retired skaters)": band 0 to 2.
  - "Yearly retirement rate of skaters rated 84 or more aged 34 to 37 (%)": band 0 to 8.
- Every existing row of the seasons scorecard stays in its band, with no band changed: in particular retirements a year (50 to 110), the share of dressed players 35 or older (3 to 8), the mean age of dressed players, the mean overall of dressed players and of the ten best against season 1, the yearly changes by age. If you cannot get the new rows and the old rows in band together, stop and report what you tried and the numbers: do not move a band.
- Print in the report, before and after: both new rows, retirements a year, share 35 or older, mean age, and the first summer's retired count; and for one seed the ten retired men with the most points in summers 1 and 2 (name, age, overall, points).

**Rules:** deterministic, seeded draws only (the draw stream `retire:<season>` stays; only the chance changes). `packages/sim`, `packages/engine`, `packages/data` and `apps/game` are not touched, except game tests that pinned who retires at a seed (update the expected names and say so). No sentences on screens.

- [ ] **Step 1: Tests** (league): at a fixed seed over three summers no retired skater had 50 or more points in his last season; a man of 36 rated 88 has a chance under 0.05 and a man of 36 rated 74 a chance over 0.5 (call the chance through a small exported helper `retireChance(p, level)` that `retires` uses); a man of 45 always retires; a man of 33 under replacement level retires as before.
- [ ] **Step 2: Run, see them fail. Step 3: Implement and fit with `npm run seasons:scorecard`.**
- [ ] **Step 4:** `npm -w packages/league run test`, the `test:seasons` run of `packages/league`, `npm -w apps/game run test`, `npm run typecheck`.
- [ ] **Step 5: Commit and push.**

# The GM job, part 1: contracts, re-signing, free agency and the cap — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A contract that ends becomes a decision: teams re-sign or let go, unsigned men form a free-agent pool that teams bid on for ten days, pay follows a value model fitted to the real contracts as a share of the cap, and the cap is a rule.

**Architecture:** Everything is behind a switch in the state, `market`. A league without it keeps today's automatic re-signing untouched, so every existing test and pinned hash stays as it is. With it on, the summer gains two steps after the draft (re-signing, free agency) driven by one function, `advanceMarket`, which computer teams and the user's staff go through alike; `closeSeason` stays fully automatic and deterministic. The value model lives in `value.ts`, the summer's market in `market.ts`, the GM's commands in `market-gm.ts`. The page reads views built in `apps/game/src/views-market.ts` and sends commands through the worker.

**Tech Stack:** TypeScript (strict, ESM), vitest, tsx. Packages `packages/league` and `apps/game`.

**Spec:** `docs/superpowers/specs/2026-12-08-contracts-and-free-agency-design.md` (read the section your task names; it is the authority where this plan is silent).

## Global Constraints

- The switch: `LeagueState.market` is absent in every league made without `opts.market`. With it absent nothing changes: `openSummer`, `closeSeason`, `startNextSeason`, `rollContracts`, `resignHit`, `settleCaps`, `signNew` behave byte for byte as today. Existing tests are not edited; no existing numeric bar, tuning value or pinned hash changes (the no-prospects ten-season pin `d8d80bc6…f4eef9`, the with-prospects pin `6493543b…c0068b`, the `gameOf` hash).
- `packages/engine`, `packages/sim`, `apps/debug`, `apps/viewer` and the existing `packages/data/*.json` do not change. The sim never reads contracts.
- Deterministic: no `Math.random`, no `Date` in league or view logic. Every draw this plan adds uses `streamOf(st.seed, <id>, <label>)` with a new label that starts with `market:`; nothing draws from a stream the league already reads. The same save and the same commands give the same summer.
- Money is whole dollars. A cap hit on a new deal is a multiple of `TUNING.market.round` (25,000), at least `minimumHit(upper)`, at most `maxShare` (0.20) of the upper limit. New deals are flat (`flatContract`), no clause.
- Years on a new deal: 1 to 7 with his own team (the team he was last on), 1 to 6 with another.
- A new deal ends "RFA" when `player.age + years < 27` (his age when signing, before the summer's birthday), else "UFA".
- The cap rule: no signing may put a team's cap (cap hits of men signed for the season the deal starts in, plus dead money for that season, plus for the user his standing offers) over that season's upper limit. In the summer that limit is `nextUpper(st)` (the limit `settleCaps` will set). Computer teams also keep `reserve` room: each roster spot short of 14 F / 8 D / 3 G counted at the rookie cap hit.
- Roster room: no signing when the team already has 16 F, 9 D or 3 G signed at that position group (the minimums plus `TUNING.prospects.arrive.over`).
- Everything the league keeps by player id for a rostered man (`dev`, `shown`, `gamesBefore`, `careers`, `careerBase`, `trend`) is kept for a man in `freeAgents`.
- Save version stays 3. `market`, `freeAgents`, `deadMoney`, `expiring` are optional; a save without them loads and plays the old way. A save with them round-trips byte-exact through `saveToJson` / `loadFromJson`.
- Nobody outside `packages/league` reads hidden fields (`dev`, a prospect's `level`/`ceil`, a scout's `ability`). Value uses the overall and the shown potential (`state.shown`), never `dev.pot`.
- Tuning for this stage lives in `TUNING.market`. Builders never change an existing bar and never tune to chase a red in a bar their brief does not name: stop and report.
- Every word a person reads says "team", never "club" (identifiers stay). Screens carry labels and numbers, no explaining sentences. A link or name of a free agent must never show a raw id. Night look, existing colour tokens.
- The page shows only what is built.
- Never run `git stash`, amend, rebase, squash or force-push. Leave nothing running. Do not dispatch subagents. Commit by path, push with `git push -q origin season`.

## Review Focus

- A man in the pool who signs in the season and then plays: monthly growth, his career line and the next summer must not throw or lose his history. Test in Task 4.
- A team with no cap room and holes after free agency: the summer must still end with a legal roster (rookies fill) and no team over the limit. Test in Task 3.
- A save made in the middle of the re-signing window or on day 4 of free agency, read back, then finished: the same summer as one run. Tests in Tasks 2 and 3.
- The user doing nothing at all (Auto off): the summer still completes; his unsigned UFAs walk, his qualified RFAs sign at market, his roster is filled, and if he is over the cap the season does not start and the reason is named. Tests in Task 4.
- An offer for exactly the ask, one dollar under the reservation, 8 years, 0 dollars, a player id that is not his, a man who already signed: each gets the stated answer or a refusal in plain words, never a crash or a silent change. Tests in Task 4.

---

### Task 1: The value model

**Files:**
- Create: `packages/league/src/value.ts`, `packages/league/scripts/fit-market.ts`
- Modify: `packages/league/src/tuning.ts` (add `market`), `packages/league/src/types.ts` (add `Terms`, `Direction`), `packages/league/src/index.ts` (exports), `package.json` at the root (script `market:fit`)
- Test: `packages/league/test/value.test.ts`

**Interfaces:**
- Consumes: `LeaguePlayer`, `LeagueState`, `Contract` (types.ts); `streamOf`, `gauss` (growth.ts); `state.shown[id]: ShownPotential` (`{ range: [low, high] | null, locked, … }`; "shown potential" as a number in this plan is the middle of `range` when he is not `locked` and `range` is not null, else his overall); `standings(st)` (standings.ts); the position group is `'G'` for G, `'D'` for LD/RD, else `'F'` (several files hold a private `groupOf`; write one in `value.ts` and export it).
- Produces:

```ts
export type Terms = { years: number; capHit: number };
export type Direction = 'contending' | 'bubble' | 'retooling' | 'rebuilding';
/** The league minimum cap hit for an upper limit: `minShare` of it, rounded to `round`. */
export function minimumHit(upper: number): number;
/** His fair yearly cap hit as a share of the upper limit (minShare..maxShare). `rfa`: priced as a restricted free agent. */
export function marketShare(p: LeaguePlayer, st: LeagueState, rfa?: boolean): number;
/** `marketShare` in dollars for an upper limit: rounded to `round`, never under the minimum. */
export function marketHit(p: LeaguePlayer, st: LeagueState, upper: number, rfa?: boolean): number;
/** The years he prefers this summer (seeded: `market:years:<season>`). */
export function preferredYears(p: LeaguePlayer, st: LeagueState): number;
/** What he asks this summer: his preferred years and market hit times his personal factor (seeded: `market:ask:<season>`). */
export function askOf(p: LeaguePlayer, st: LeagueState, upper: number, rfa?: boolean): Terms;
/** What an offer is worth to him a year: its cap hit less `yearCost` for each year away from `prefer`. */
export function worth(terms: Terms, prefer: number): number;
/** The team's direction from last season's points rank, the roster's overall-weighted mean age and its prospect pool. */
export function directionOf(st: LeagueState, clubId: string): Direction;
/** The most a team would pay him a year: market, bent by `direction`, with the team's own error (seeded: `market:view:<season>:<clubId>`). */
export function teamPays(st: LeagueState, clubId: string, direction: Direction, p: LeaguePlayer, upper: number, rfa?: boolean): number;
```

**Decisions:**
- `TUNING.market` (values the fit does not set):
  `minShare 0.0085, maxShare 0.20, round 25_000, potential 0.35, askSpread [0.94, 1.10], yearCost 0.04, maxYears { own: 7, other: 6 }, teamError 0.06, direction { contendRank 10, bubbleRank 18, youngAge 27.5, bend 0.08, old 28, young 24 }`.
- The fit (`npm run market:fit`, prints the tables to paste into tuning): from `packages/data/league.json`, each player's `contract.capHit / capLimits.upper`. `curve`: for each group F, D, G a list of `[overall, share]` knots (6 to 9 knots) through the medians of men aged 25 to 31 with expiry UFA, forced not to fall as overall rises; `age`: `[age, factor]` knots from the median ratio real share / curve share by age (18 to 40, smoothed, 1.0 at 27); every age of 26 or less has factor 1.0 (the fit uses men of 25 and older). `rfa` is not fitted: it is a factor by overall, `[[76, 0.70], [80, 0.90], [84, 0.95]]` (measured: real men aged 22 to 25 past an entry deal are paid 0.69 of the curve at overall 76 to 80 and about 1.0 above 80). Straight lines between knots, flat past the ends. Commit the fitted tables in `TUNING.market.curve` and `.age`. Knots may be as many as the fit needs.
- `marketShare`: the curve read at `overall + potential × max(0, shown potential − overall)` for a man whose shown potential is not locked, at `overall` otherwise; times the age factor, or for `rfa` times the rfa factor at his overall and no age factor; clamped to `[minShare, maxShare]`.
- `preferredYears`: age 35 or older: 1. 32 to 34: 1 or 2. Market share 0.06 or more and age 24 to 30: 6 or 7. Otherwise 2 to 4: the draw leans longer for a higher share and a younger man. Never over `maxYears.own`.
- `directionOf`: rank by last season's points (`standings`): rank ≤ 10 contending; ≤ 18 bubble; below that rebuilding when the overall-weighted mean age is under `youngAge` or the team's prospects (held, by the league's own public estimate) rank in the top half, else retooling. A league with no prospects uses age alone.
- `teamPays`: `marketHit × (1 + bend)` when the team is contending and the man is aged `old` or more, or the team is rebuilding and the man is aged `young` or less; `marketHit` otherwise; then `× (1 + e)`, `e` uniform in `±teamError` from the team's stream for that player.

- [ ] **Step 1: Write the failing tests** (`value.test.ts`), on `newLeague(leagueFile(), 'VAN', 3, { growth: true })` and the real file:
  - `the minimum is 0.85% of the cap in steps of 25,000`: `minimumHit(104_000_000) === 875_000` (0.0085 × 104M = 884,000 → rounds to 875,000); `minimumHit(120_000_000) === 1_025_000`.
  - `the model sits on the real medians`: for each band of overall 72–76, 76–79, 79–82, 82–85, 85–88, 88–91, 91–94 (ages 25 to 31, all positions), the median of `marketShare` over the men in the band is within 25% of the median of their real shares.
  - `the league's payroll comes out right`: leaving out entry deals (men aged 24 or younger whose real cap share is 0.0097 or less), the sum of `marketHit(p, st, upper, p.contract.expiry === 'RFA' && p.age <= 24)` is 0.88 to 1.12 times the sum of the real cap hits.
  - `young men past their entry deal are priced like the real ones`: men aged 22 to 25 with a real cap share above 0.0097: the sum of `marketHit(p, st, upper, true)` is 0.80 to 1.15 times the sum of their real cap hits.
  - `a restricted man never costs more than the same man unrestricted, and a good one never the minimum`.
  - `nobody is priced outside the limits`: every share in `[0.0085, 0.20]`; every `marketHit` a multiple of 25,000.
  - `better never costs less`: for a fixed man, raising his overall in steps of 1 from 60 to 99 never lowers `marketShare`.
  - `a young man with shown potential above his overall is priced above the same man locked`.
  - `asks are steady and spread`: `askOf` twice gives the same; over all players the ratio ask / market hit lies in `[0.94, 1.10]` with a mean in 0.99 to 1.03; years in 1 to 7; a man of 36 asks 1 year; no man asks for more than 7.
  - `worth falls 4% a year away from the years he prefers`: `worth({ years: 3, capHit: 1_000_000 }, 5) === 920_000`; equal years: the cap hit.
  - `directions cover the league`: after one `fakeSim()` season, the 10 teams with most points are contending, and at least one team each is bubble and either retooling or rebuilding.
  - `teams disagree, within 6% and the bend`: for one free-agent-like man, `teamPays` over the 32 teams has at least 20 different values, each within `marketHit × [0.94 × 1, 1.06 × 1.08]`.
- [ ] **Step 2: Run them and see them fail**: `cd packages/league && npx vitest run test/value.test.ts`.
- [ ] **Step 3: Write `fit-market.ts`, run it, paste the tables into `TUNING.market`; write `value.ts`.**
- [ ] **Step 4: Run the new tests, then the whole league suite and `npm run typecheck`** (league: 40 files plus yours; page untouched).
- [ ] **Step 5: Commit** (`value.ts`, `fit-market.ts`, `tuning.ts`, `types.ts`, `index.ts`, root `package.json`, the test). Put the printed tables and the eight band medians (real against model) in the report.

---

### Task 2: The switch, expiring contracts, re-signing by computer teams, the pool, the cap rule

Spec sections 2, 3 (computer teams), 5, 9.

**Files:**
- Create: `packages/league/src/market.ts`
- Modify: `packages/league/src/types.ts`, `packages/league/src/season.ts` (`newLeague` option), `packages/league/src/offseason.ts` (hooks, only on the `market` path), `packages/league/src/scouting.ts` or wherever per-id records are pruned (keep pool men), `packages/league/src/index.ts`, `packages/league/src/tuning.ts` (`TUNING.market.keep`, `.reserve`)
- Test: `packages/league/test/market-resign.test.ts`

**Interfaces:**
- Consumes: Task 1's functions; `flatContract(first, years, capHit, expiry)`, `nextSeasonLabel` (labels.ts); `without()` and `signNew` (offseason.ts); `TUNING.rookies.minimum`, `TUNING.rookies.contract`, `TUNING.prospects.arrive.over`, `TUNING.capLimits`.
- Produces:

```ts
// types.ts
export type FreeAgent = { player: LeaguePlayer; from: string | null; ask: Terms; day: number; barred?: string };
export type Signing = { id: string; name: string; position: string; from: string | null; to: string; years: number; capHit: number; day: number; kind: 'resign' | 'fa' | 'qualify' | 'fill' };
export type DeadMoney = { id: string; name: string; hit: number; through: string };
export type MarketBid = { player: string; club: string; terms: Terms };
export type MarketState = {
  /** 'season': outside the summer's market (also the summer before the draft ends). 'resign', 'fa': the two windows. 'done': the summer is finished. */
  step: 'season' | 'resign' | 'fa' | 'done';
  /** The free-agency day that is open (1 to 10) while `step` is 'fa'; 0 otherwise. */
  day: number;
  /** Auto contracts: the staff act for the user's team. */
  auto: boolean;
  directions: Record<string, Direction>;
  /** Computer teams' standing offers to free agents. */
  bids: MarketBid[];
  /** This summer's signings, whole league. Emptied when the next season starts. */
  signed: Signing[];
};
// LeaguePlayer gains `expiring?: true`; ClubState gains `deadMoney?: DeadMoney[]`; LeagueState gains `market?: MarketState; freeAgents?: FreeAgent[]`; Alumnus.left gains 'unsigned'.
// newLeague opts gain `market?: boolean` (needs growth; throws 'the market needs growth on' otherwise). A new market state: { step: 'season', day: 0, auto: false, directions: {}, bids: [], signed: [] }.

// market.ts
/** The upper limit `settleCaps` will set for next season. */
export function nextUpper(st: LeagueState): number;
/** A team's cap for the season a summer deal starts in: hits of men signed for it (expiring men not counted) plus dead money for it. */
export function capNext(st: LeagueState, clubId: string): number;
/** Why this team cannot sign this man on these terms, in plain words, or null: 'Over the cap', 'No roster spot', 'Years must be 1 to 7' / '1 to 6', 'Under the minimum', 'Over the maximum'. `standing`: dollars of standing offers to count too. */
export function cannotSign(st: LeagueState, clubId: string, p: LeaguePlayer, terms: Terms, own: boolean, standing?: number): string | null;
/** Puts a man on a team on a new flat deal for next season (or this season when `st.market.step` is 'season'), records the signing, takes him out of the pool or clears his `expiring` mark. */
export function signTo(st: LeagueState, clubId: string, playerId: string, terms: Terms, kind: Signing['kind']): LeagueState;
/** The draft is over (or there is none): the re-signing window opens. */
export function openResign(st: LeagueState): LeagueState;
/** One step of the summer's market. In this task: 'resign' → computer teams (and the user's staff when `auto` or `staff`) decide on their expiring men, the rest go to the pool, then the summer completes ('done'). Task 3 puts free agency between. */
export function advanceMarket(st: LeagueState, opts?: { staff?: boolean }): LeagueState;
/** `advanceMarket` until the summer is done. */
export function marketSim(st: LeagueState, opts?: { staff?: boolean }): LeagueState;
```

**Decisions:**
- With `market` on, `openSummer`: before anything, every man still in `freeAgents` leaves the league (`alumni`, `left: 'unsigned'`; his per-id records are dropped like a retired man's) and `deadMoney` entries whose `through` is before next season are dropped. `rollContracts`' market path: a man with a year left rolls as today; a man with none keeps his contract as it was and gets `expiring: true`; nobody is re-signed; `summary.resigned` stays empty until the window. `market.directions` is filled for every team. Then lottery and draft as today.
- Where the draft's end (or a league with no draft) calls `completeSummer` today, the market path calls `openResign` instead: `step: 'resign'`. The draft's own `done` flag is set by `completeSummer` as today, so the page's "draft" step ends when all picks are made: do not rely on `draft.done` for the market path; `market.step` is the truth.
- Closing the window (`advanceMarket` at 'resign'), teams in standings order (worst first), each team its expiring men best first:
  - a computer team re-signs a man at his ask (`askOf(p, st, nextUpper, rfa)` with `rfa = contract.expiry === 'RFA'`) when: ask ≤ `teamPays`; `cannotSign` is null with the team's reserve kept (`TUNING.market.reserve`: each spot short of 14 F / 8 D / 3 G among signed men at `max(TUNING.rookies.contract.capHit, minimumHit)`); and he is one of the team's best `keep` (`{ F: 13, D: 7, G: 2 }`) at his group by `teamPays` among signed and expiring men, or an RFA whose shown potential is above his overall.
  - the user's team: the same rule when `market.auto` or `opts.staff`; otherwise nobody is re-signed here (Task 4 adds his own offers and qualifying).
  - every expiring man not re-signed leaves his team (use `without()` so the user's lines get holes and `summary.holes` their lines) and joins `freeAgents` with `from` his team, his ask (priced as a UFA), `day: 0`.
  - `summary.resigned` lists the re-signings as today's shape.
- After the window, in this task, `completeSummer` runs on the market path with these changes: a rookie's or arrival's cap hit is `max(TUNING.rookies.contract.capHit, minimumHit(nextUpper))`; a man the arrivals push out goes to `freeAgents` (`day: 11`, ask priced as a UFA) and is still listed in `summary.released`; `settleCaps` sets each team's `cap.dead` to its dead money for the new season and `hit`/`space` accordingly (expiring marks are all gone by then); then `step: 'done'`.
- `closeSeason` on the market path: `openSummer`, the draft by the staff as today, then `marketSim(st, { staff: true })`. `startNextSeason` on the market path: a market not done is finished the same way; pool men age a year; `market` becomes `{ ...market, step: 'season', day: 0, bids: [], signed: [] }`.
- Per-id records: wherever records are pruned to "men in the league", a man in `freeAgents` counts as in the league.

- [ ] **Step 1: Write the failing tests** (`market-resign.test.ts`; `mk = (seed) => newLeague(leagueFile(), 'VAN', seed, { growth: true, market: true, prospects: … as the draft tests load them })`, seasons played with `fakeSim()`):
  - `a league without the switch is untouched`: after `closeSeason` of a league made without `market`: `market` and `freeAgents` are undefined, no player has `expiring`, every man whose contract ended is still on his team with a new deal, and `alumni` holds nobody with `left: 'unsigned'`.
  - `the market needs growth`: `newLeague(file, 'VAN', 3, { market: true })` throws `/needs growth/`.
  - `expiring men are marked, not re-signed`: after `openSummer`, every man whose contract ended has `expiring: true` and his old contract; nobody else has the mark; `summary.resigned` is empty; `market.directions` has 32 entries.
  - `the window opens when the draft ends`: after the draft's last pick `market.step === 'resign'` and `draft.done` is not yet true.
  - `computer teams keep who they should`: after `advanceMarket(st, { staff: true })`: no player has `expiring`; every re-signed man's deal starts next season, has 1 to 7 years, a cap hit that is his ask, and the RFA/UFA label by the age rule; every man in `freeAgents` has `from` set and no team; nobody is both on a roster and in the pool; ids unique.
  - `no team is over the limit and every roster is legal after the summer`: after `closeSeason`: for all 32 teams `cap.hit + cap.dead <= capLimits.upper`, `cap.space === upper − hit − dead`, at least 14 F, 8 D, 3 G.
  - `the summer is the same in one run and through a save`: `closeSeason(st)` equals (by `saveToJson`) opening the summer, running the draft, saving and loading at `step: 'resign'`, then `marketSim(…, { staff: true })`.
  - `three summers hold`: three seasons with `closeSeason` / `startNextSeason`: no throw; each summer the pool was emptied to `alumni` with `left: 'unsigned'` at the next `openSummer`; a pool man is a year older after `startNextSeason`; `market.signed` is empty at each season start.
  - `a pool man keeps his records`: a man who went to the pool still has `dev`, `shown` and career entries after `closeSeason` and after `startNextSeason`.
  - `rookies cost at least the minimum`: with the upper limit raised to 130M in the test state, a generated rookie's cap hit is `minimumHit(nextUpper)`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Keep every change in `offseason.ts` behind `if (st.market !== undefined)`.
- [ ] **Step 4: Run the new tests, the whole league suite (41 files plus yours), the page suite (`cd apps/game && npx vitest run`, 72 files / 705) and `npm run typecheck`.**
- [ ] **Step 5: Commit.** In the report: how many men went to the pool and how many were re-signed in the first summer of seed 3, and the highest and lowest team payroll as a share of the limit.

---

### Task 3: Free agency: ten days

Spec section 4, and section 5's lower limit.

**Files:**
- Modify: `packages/league/src/market.ts`, `packages/league/src/tuning.ts` (`TUNING.market.fa`, `.floorOver`), `packages/league/src/types.ts` (`MarketState.offers`, `GmOffer`)
- Test: `packages/league/test/market-fa.test.ts`

**Interfaces:**
- Consumes: Task 2's `signTo`, `cannotSign`, `capNext`, `nextUpper`, `advanceMarket`, `marketSim`.
- Produces:

```ts
export type OfferStand = 'leading' | 'mix' | 'behind';
export type LostReason = 'money' | 'longer' | 'shorter' | 'role' | 'contender' | 'home' | 'close';
/** The GM's offer to a free agent and where it stands; `lost` once the man signed elsewhere. Kept until the next season starts. */
export type GmOffer = { player: string; name: string; terms: Terms; stand?: OfferStand; lost?: { to: string; terms: Terms; reason: LostReason } };
// MarketState gains `offers: GmOffer[]` (empty in a new market state).
/** How much better a team is for a free agent than a plain offer: 1 plus role, winning, old team and his personal draw for that team (seeded: `market:fit:<season>:<clubId>`). */
export function fitOf(st: LeagueState, clubId: string, fa: FreeAgent): number;
/** The cap hit he asks today: his ask, falling from day `askDropFrom` on. */
export function askToday(st: LeagueState, fa: FreeAgent): number;
```

- `advanceMarket` now: 'resign' → window closes as in Task 2 but instead of completing the summer: `step: 'fa'`, `day: 1`. 'fa' → the open day is played (below), then `day + 1`; after day 10 the leftovers are settled and the summer completes as in Task 2 (`step: 'done'`).

**Decisions** (`TUNING.market.fa`: `days 10, offersPerDay 2, bar 0.97, barDrop 0.03, askDropFrom 4, askDrop 0.03, askFloor 0.85, eager 0.5, eagerMax 0.08, fit { role 0.06, contend 0.04, home 0.03, personal 0.05 }, stand 0.05, close 0.02`; `floorOver 0.15`):
- A day, in order:
  1. Bids that can no longer be honoured (`cannotSign` not null) are dropped.
  2. Computer teams, in an order drawn for the day (`market:order:<season>:<day>`), each make up to `offersPerDay` new bids. A team wants a free agent when: it is short at his group (fewer signed than 14 F / 8 D / 3 G) or he would be among its top 12 F / 6 D / 2 G by overall and it has roster room; `teamPays ≥ askToday`; `cannotSign` is null with the reserve kept and its own standing bids counted; he is not `barred` from it. It bids on the ones with the largest `teamPays − askToday`, at most one new bid a position group a day. The bid: the man's preferred years (at most 6; 7 for his old team) at `min(teamPays, askToday × (1 + min(eagerMax, eager × (teamPays / askToday − 1))))`, rounded to 25,000.
  3. Free agents with at least one offer (bids and the GM's offer in `market.offers`) decide, in order of market hit, highest first. Worth of an offer = `worth(terms, preferred years) × fitOf(team)`. His bar today = `askToday × (bar − barDrop × (day − 1))`. He signs the best offer when its worth is at least the bar (`signTo`, kind 'fa'); ties go to the higher cap hit, then the team id. After a signing, that team's other bids and offers that no longer fit are dropped (a dropped GM offer is not "lost": it is removed).
  4. The GM's offers: for a man who has not signed, `stand` is 'leading' when his offer is the best, 'mix' when within `stand` (5%) of the best or when it is the only one, else 'behind'. For a man who signed elsewhere, `lost` is set with the reason: compare the winner with the GM's offer part by part (cap hit ratio, years factor, role, winning, home, in that order of the fit's parts) and name the part with the largest gap in the winner's favour; 'longer' or 'shorter' for the years part by which way the winner's years lie; 'close' when no gap is over `close` (2%).
- `fitOf`: role: he would be in the team's top 6 F / top 4 D / the starter by overall: `+role`. Winning: the team is contending `+contend`, rebuilding `−contend`; the signs swap for a man of 23 or younger. Home: the team is `fa.from`: `+home`. Personal: uniform in `±personal`.
- `askToday`: `ask.capHit` through day 3; from day 4 it falls `askDrop` a day (of the original) down to `max(minimumHit, marketHit × askFloor)`; rounded to 25,000.
- After day 10, in standings order (worst first): a computer team under the lower limit signs the best men left that fit, one year at up to `askToday × (1 + floorOver)`, while it is under the floor and men rated at or above its weakest dressed man remain; a computer team short of 12 F / 6 D / 2 G signs the best men left at his group for one year at the minimum (kind 'fill'). Then every qualified RFA still unsigned (Task 4 lets the GM unqualify; here every team's expiring RFA not re-signed at the window who is "kept" by rule, and for the user every expiring RFA, counts as qualified and stays on his team with `expiring` through free agency instead of going to the pool) signs with his team for one year at `marketHit(…, rfa = true)` (kind 'qualify'). A computer team that is over the limit at this point buys out its worst value (highest `capHit / teamPays`) until it is under: the man goes to the pool (`barred` from that team), the team gets dead money: twice the remaining years, each year one third (one sixth for a man under 26) of the cap hit, rounded to 25,000.
- Adjust Task 2's window: an expiring RFA is not sent to the pool when the team keeps his rights: a computer team keeps the rights of an RFA it tried and could not afford now (rule: `teamPays ≥ 0.85 × ask`), else he goes to the pool as a UFA; the user's RFAs are all kept unless unqualified (Task 4).

- [ ] **Step 1: Write the failing tests** (`market-fa.test.ts`), on a league with `market: true` after one `fakeSim()` season, draft run by the staff:
  - `free agency runs ten days and ends the summer`: from `step: 'resign'`, eleven `advanceMarket(st, { staff: true })` calls reach 'done' (`day` goes 1…10 while 'fa'); a twelfth returns the same state.
  - `the best men go early`: of the 20 free agents with the highest market hit at day 1, at least 12 are signed after day 2 (`market.signed` with `day ≤ 2`).
  - `nobody breaks the rules`: after the summer, every 'fa' signing has 1 to 6 years (7 only when `to === from`), a cap hit that is a multiple of 25,000 between the minimum and 20% of the limit; all 32 teams are at or under the upper limit and have at least 14 F, 8 D, 3 G; no team has more than 16 F, 9 D, 3 G before the arrivals step.
  - `asks fall from day 4`: for a man still in the pool, `askToday` is his ask on days 1 to 3, lower each day after, never under `max(minimum, 0.85 × market)`.
  - `fit is steady and bounded`: `fitOf` twice gives the same; over all teams and 30 free agents it lies in `[1 − 0.09, 1 + 0.18]`; a man's old team gets at least `+0.03` over the same team without it (compare with `from` changed).
  - `a save on day 4 finishes the same`: `marketSim` in one run equals (by `saveToJson`) advancing to `day: 4`, saving, loading, and `marketSim`.
  - `no team stays short while a man it could sign is left`: after day 10's settling and before rookies, for every computer team and each group it is short at (under 12 F / 6 D / 2 G signed) no pool man of that group remains whom it could sign for one year at the minimum (the league has fewer men than spots every summer, so rookies fill what is left); after the summer every team has at least 14 F / 8 D / 3 G and is at or under the limit. `floors are chased`: at most 2 teams are under `capLimits.lower`.
  - `a kept RFA signs for one year at market`: every 'qualify' signing has `years === 1` and the RFA market hit.
  - `a team over the limit buys out`: in a state edited so that a computer team's cap is 5M over `nextUpper` when free agency ends, after the summer that team is at or under the limit, has a `deadMoney` entry with `hit` one third (or one sixth) of the man's cap hit and `through` twice his remaining years on, and the man is in the pool with `barred`.
  - `the GM's offer stands or loses with a reason` (write `market.offers` directly in the test state): an offer far above every bid is 'leading' and he signs with the user on the day his bar is met; an offer of the minimum to a top man gets `lost` with reason 'money' once he signs elsewhere; an offer that would put the user over the cap after another signing is dropped, not lost.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the new tests, `market-resign.test.ts` (adjust nothing in it except what this task's "Adjust Task 2's window" rule changes: say which assertions in the report), the whole league suite, the page suite and `npm run typecheck`.**
- [ ] **Step 5: Commit.** In the report, for the first summer of seed 3: signings by day, how many men changed teams, mean years, the largest deal, how many were left in the pool.

---

### Task 4: The GM's commands

Spec sections 3, 4 (the GM's part), 5 (start of season), 6.

**Files:**
- Create: `packages/league/src/market-gm.ts`
- Modify: `packages/league/src/market.ts` (the user's team in the window and at the end), `packages/league/src/offseason.ts` (`startNextSeason` gate, market path), `packages/league/src/types.ts` (`MarketState.talks`, `.unqualified`), `packages/league/src/index.ts`
- Test: `packages/league/test/market-gm.test.ts`

**Interfaces:**
- Produces (each returns a new state; each throws `Error` with a short plain-words message when refused, and changes nothing then):

```ts
/** A re-signing talk with one of the GM's expiring men this summer. `counter` and `short` are his last answer. */
export type ResignTalk = { player: string; refused: number; counter?: Terms; short?: 'money' | 'longer' | 'shorter' };
// MarketState gains `talks: ResignTalk[]` and `unqualified: string[]` (both empty in a new market state; emptied when the next season starts).
/** An offer to one of the GM's expiring men (steps 'resign' and 'fa'). He signs, or the talk records his counter. Refusals: 'Not your player', 'Not expiring', 'He will not talk until free agency' (after three refused offers, during 'resign'), and `cannotSign`'s words. */
export function offerResign(st: LeagueState, playerId: string, terms: Terms): LeagueState;
/** Keeps or gives up the rights to one of the GM's expiring RFAs (step 'resign' only). */
export function setQualify(st: LeagueState, playerId: string, on: boolean): LeagueState;
/** Buys out one of the GM's contracts (steps 'resign', 'fa', 'done'). Refusals: 'Not your player', 'He has no contract to buy out' (an expiring man), 'Not in the summer'. */
export function buyOut(st: LeagueState, playerId: string): LeagueState;
/** What a buy-out would cost: the dead money a season and through which season. */
export function buyOutCost(st: LeagueState, playerId: string): { hit: number; through: string; seasons: number };
/** Places or replaces the GM's offer to a free agent (step 'fa'). Refusals: 'Free agency is not open', 'Not a free agent', 'He cannot sign with the team that bought him out', and `cannotSign`'s words (his other standing offers counted). */
export function bid(st: LeagueState, playerId: string, terms: Terms): LeagueState;
export function withdrawBid(st: LeagueState, playerId: string): LeagueState;
export function setAutoContracts(st: LeagueState, on: boolean): LeagueState;
/** Signs a free agent at once for one year at today's ask (steps 'season' and 'done'). */
export function signFreeAgent(st: LeagueState, playerId: string): LeagueState;
/** Why the GM's team cannot start the season, as short labels ('Over the cap by $1.2M', 'Short 1 goalie'); empty when it can. */
export function marketProblems(st: LeagueState): string[];
/** Turns the switch on for a league without it, outside a summer (`offseason === null`); any other state is returned as it is. */
export function enableMarket(st: LeagueState): LeagueState;
```

**Decisions:**
- `offerResign`: `prefer = preferredYears`, `ask = askOf(…, rfa by his contract's expiry)`. He signs when `worth(terms, prefer) ≥ reserve × ask.capHit` with `TUNING.market.reservation { ufa: 0.97, rfa: 0.92 }`. Otherwise `refused + 1` and a counter: his ask's cap hit at his preferred years, or at the offered years when they are within 1 of his preferred (then the cap hit is raised so that its worth equals his ask's); `short`: 'money' when the offered years were his preferred or within 1, else 'longer' / 'shorter' by which way his preferred years lie. During 'fa' the GM may still `offerResign` an expiring RFA he kept (no three-refusal limit then); a UFA he let reach the pool is bid on like anyone (`bid`, and his team counts as "own" for the 7 years and the home fit).
- The window's close for the user's team: with `auto` (or `staff`) the computer rule decides for every expiring man the GM has not signed; without it his unsigned UFAs go to the pool and his RFAs stay his unless in `unqualified` (then pool, as UFAs).
- During 'fa' with `auto` (or `staff`) the user's team bids by the computer rule (its bids live in `market.offers`, so the GM sees them).
- `buyOut`: the man goes to the pool with `barred`, his ask priced as a UFA, `day` the current day; dead money as in Task 3; `without()` for the lines.
- `signFreeAgent`: one year at `askToday`; at step 'season' the deal is for the current season and is checked against the current upper limit and the team's current cap (which it then updates); at 'done' it is for next season. Refusals as `cannotSign`.
- `startNextSeason` on the market path: when `marketProblems` is not empty it throws `Error('The team cannot start the season: ' + problems.join('; '))`. When the market is not done it is finished first: with `{ staff: true }` only if `market.auto`, else by `marketSim` without the staff.
- `marketProblems`: over the upper limit (`'Over the cap by $' + millions to one decimal + 'M'`); fewer than 12 F / 6 D / 2 G signed (`'Short 2 forwards'`, `'Short 1 defenceman'`, `'Short 1 goalie'`). Only meaningful at 'done'; before that it reports the same checks on the roster as it stands.
- `enableMarket`: adds a new market state (auto off).

- [ ] **Step 1: Write the failing tests** (`market-gm.test.ts`):
  - `an offer at the ask signs him` / `one dollar step under the reservation is countered` (offer `25_000` less than the lowest signing cap hit at his preferred years: `refused` becomes 1, `counter` is his ask, `short` is 'money') / `the fourth offer is refused with "will not talk"` / `a long offer to an old man is countered 'shorter'`.
  - `bad offers are refused and change nothing`: 8 years; 0 dollars; a cap hit over 20% of the limit; a player of another team; a man who is not expiring; an offer that would put the team over the limit: each throws its message and the state is unchanged (`saveToJson` equal).
  - `doing nothing`: Auto off, eleven `advanceMarket` calls: the user's UFAs are in the pool or signed elsewhere, his RFAs signed 'qualify' for one year, his roster has at least 14 F / 8 D / 3 G, `marketProblems` is empty or names the cap, and `startNextSeason` either works or throws `/cannot start the season: Over the cap/`.
  - `unqualifying frees him`: `setQualify(st, id, false)` then the window closes: he is in the pool with no rights; `setQualify` at step 'fa' throws.
  - `Auto on is the staff`: with `setAutoContracts(st, true)`, `marketSim(st)` equals `marketSim(st, { staff: true })` with auto off except for the `auto` flag.
  - `a bid stands, shows where it stands, and can be withdrawn`; `two bids that together pass the cap: the second is refused 'Over the cap'`; `a bid on a man bought out by the user is refused`.
  - `a buy-out`: the man is in the pool `barred`, the team has dead money of one third of his cap hit (one sixth under 26) through twice his remaining years, `buyOutCost` said so beforehand, the cap after the summer counts it; buying out an expiring man throws; in the season it throws 'Not in the summer'.
  - `signing in the season`: a pool man signed in October is on the roster with a one-year deal for the current season; the team's `cap.hit` rose by it; a month of `simUntil` with `fakeSim()` and the next `closeSeason` do not throw; his `dev` and career entries are still there; he is expiring that summer.
  - `the gate`: a state edited to put the user 3.4M over the limit at 'done': `marketProblems` is `['Over the cap by $3.4M']` and `startNextSeason` throws; after a buy-out that clears it, it starts.
  - `turning the switch on`: `enableMarket` of an old-style league in the regular season adds the market; inside an old-style summer it returns the same state; a league with it on is returned as it is; the next summer of the enabled league runs the new way.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the new tests, the whole league suite, the page suite and `npm run typecheck`.**
- [ ] **Step 5: Commit.**

---

### Task 5: The scorecard with the market on, and tuning to the bars

Spec section 8.

**Files:**
- Modify: `packages/league/scripts/seasons-scorecard.ts` (the league is made with `market: true`; new rows), `packages/league/src/tuning.ts` (`TUNING.market` only)
- Test: none new (the scorecard is the test); the league suite must stay green.

**Decisions:**
- New rows, each read every season of every seed unless said:
  - "Teams over the upper limit at a season start": 0.
  - "Teams short of 12 F / 6 D / 2 G signed at a season start": 0.
  - "Teams under the lower limit at a season start, most in a season": at most 2.
  - "Mean payroll, share of the upper limit": 0.88 to 0.98; and "Lowest payroll": at least 0.74.
  - "Highest cap hit, share of the limit": 0.13 to 0.20.
  - "Contracts within 20% of the minimum, share": 0.22 to 0.38.
  - "Median cap share, overall 82 to 85, ages 25 to 31": 0.045 to 0.065.
  - "Players changing teams by free agency a summer": 40 to 130.
  - "Of the 20 best free agents, signed by day 2": at least 14 (the mean over summers).
  - "New deals, mean years": 2.0 to 3.4; "Longest new deal": at most 7.
  - "Unsigned men leaving, rated 80+ and 32 or younger, a year": at most 3.
- Every row that exists today must stay IN, except the edge rows the ledger already rules on (S.16, S.23, S.26, S.31 in `docs/superpowers/reviews/2026-12-08-scouting-ledger.md`): list every row that changes state against a run of the commit before this task.
- Tune only `TUNING.market` values, and only to bring the new rows and any existing row this stage moved back IN. Each change: one line in the report with the before and after of the rows it moved. If a row cannot be brought IN without touching a key outside `TUNING.market`, stop and report.

- [ ] **Step 1: Run `npm run seasons:scorecard` on the commit before your changes with the league made the old way; save the output** (the baseline; about 1.5 minutes).
- [ ] **Step 2: Add `market: true` and the rows; run; save the output.**
- [ ] **Step 3: Tune within `TUNING.market`; rerun until the rows are IN or you must stop.**
- [ ] **Step 4: Run the whole league suite and `npm run typecheck`.** A test of Tasks 1 to 4 that a tuning change breaks: stop and report (do not edit the test).
- [ ] **Step 5: Commit.** The report holds the final scorecard output in full and the table of rows that moved.

---

### Task 6: The page's worker and views

Spec section 7 (the data behind it).

**Files:**
- Create: `apps/game/src/views-market.ts`, `apps/game/src/views-market.test.ts`, `apps/game/src/worker-market.test.ts`
- Modify: `apps/game/src/protocol.ts`, `apps/game/src/worker.ts`, `apps/game/src/client.ts` (or where the client's methods live), `apps/game/src/views.ts` (`summerStep`, the summary), `apps/game/src/views-growth.ts` (`offseasonView`), the player and hover-card views (a free agent), the news view (signings)

**Interfaces:**
- Consumes: Task 4's commands and types, `askToday`, `marketHit`, `capNext`, `nextUpper`, `marketProblems`, `buyOutCost`.
- Produces (protocol.ts):

```ts
// Summary.summer becomes 'lottery' | 'draft' | 'resign' | 'fa' | 'ready' | null. Summary gains `market: boolean`.
export type ContractRow = { id: string; name: string; age: number; position: string; overall: number; hits: (number | null)[]; expiry: 'UFA' | 'RFA'; expiring: boolean };
export type ExpiringRow = { id: string; name: string; age: number; position: string; overall: number; lastHit: number; status: 'UFA' | 'RFA'; ask: Terms; qualified: boolean | null; refused: number; counter: Terms | null; short: 'money' | 'longer' | 'shorter' | null; talks: boolean; signed: Terms | null };
export type ContractsView = {
  seasons: string[];                 // the next five season labels (the season a summer deal starts in first)
  rows: ContractRow[]; totals: number[];
  cap: { hit: number; dead: number; space: number; upper: number; lower: number; offers: number };
  counts: { F: number; D: number; G: number };
  dead: DeadMoney[];
  step: 'season' | 'resign' | 'fa' | 'done';
  expiring: ExpiringRow[];           // empty outside the summer
  auto: boolean; problems: string[];
  canBuyOut: boolean;
};
export type FreeAgentRow = { id: string; name: string; age: number; position: string; type: string | null; overall: number; potential: /* as ProspectRow/RosterRow carry shown potential */ unknown; from: string | null; ask: Terms; offers: number; mine: { terms: Terms; stand: OfferStand | null } | null; lost: { to: string; terms: Terms; reason: LostReason } | null; fits: boolean; barred: boolean };
export type FreeAgentsView = { step: 'season' | 'resign' | 'fa' | 'done'; day: number; days: number; rows: FreeAgentRow[]; cap: ContractsView['cap']; auto: boolean; canBid: boolean; canSign: boolean };
// OffseasonView gains `signed: { id; name; position; from: string | null; years; capHit }[]` (joined the user's team), `left: { id; name; position; to: string | null; years: number | null; capHit: number | null }[]` (left it; `to` null while unsigned), `steps: { key: 'lottery' | 'draft' | 'resign' | 'fa' | 'ready'; label: string; on: boolean; done: boolean }[]`, `problems: string[]`.
// ViewRequest gains { kind: 'contracts' } and { kind: 'freeAgents' }. Requests gain:
//   { type: 'offerResign'; player: string; terms: Terms } | { type: 'qualify'; player: string; on: boolean } | { type: 'buyOut'; player: string }
//   | { type: 'bid'; player: string; terms: Terms } | { type: 'withdrawBid'; player: string } | { type: 'autoContracts'; on: boolean }
//   | { type: 'marketNext' } | { type: 'marketSim' } | { type: 'signFreeAgent'; player: string }
// Each replies { summary, contracts: ContractsView, freeAgents: FreeAgentsView, refused?: string } (a thrown refusal's words go in `refused`, the state unchanged).
```

**Decisions:**
- A new game on the page is made with `market: true`. A loaded save without the switch gets `enableMarket` at once when outside a summer, and otherwise when its old-style summer has been closed and the next season started (in the `nextSeason` handler).
- `summerStep`: the market steps come after the draft: 'resign' while `market.step === 'resign'`, 'fa' while 'fa', 'ready' at 'done'. A league without the switch: as today.
- `nextSeason`: with the market on it needs `market.step === 'done'` and no `marketProblems`; the refusal's words are `problems.join(' · ')`.
- `marketNext` is `advanceMarket(st)`; `marketSim` is `marketSim(st)` (the staff only when Auto is on).
- The `buyOut` request's cost is shown before: `ContractRow` does not carry it; the view request `{ kind: 'buyOutCost'; player }` returns `{ hit, through, seasons }`.
- Labels a person reads: stands 'Leading', 'In the mix', 'Leaning elsewhere'; lost reasons 'More money', 'Longer term', 'Shorter term', 'Bigger role', 'A contender', 'Stayed home', 'Close call'; counters 'More money', 'Longer term', 'Shorter term'. They live in one map in `views-market.ts` (`STAND_WORD`, `LOST_WORD`, `SHORT_WORD`) for the UI to use.
- News: a signing by the user's team, or of a man among the 30 highest market hits of the pool at day 1, makes a news line `'<name> signs with <TEAM> · <n> years · $<x>M'` (one year: '1 year'), kind 'signing', with `club` and `player` set; computer signings of lesser men make none.
- A free agent's player view: where the team is, `team: null` and `freeAgent: { ask: Terms; from: string | null }`; the hover-card view likewise; the roster's and the lines' option lists never include him.

- [ ] **Step 1: Write the failing tests**: views (`views-market.test.ts`): the contracts view's totals equal the sums of its rows by season and its cap equals `capNext`/the limits; an expiring man is in `expiring` with his ask and not in the totals; the free agents view lists every pool man once with a name (no raw id anywhere: no string in the view matches `/^\d{7}$|^r\d{4}-/` outside `id` fields); `fits` is false exactly when `cannotSign` says 'Over the cap' for his ask; the off-season view's `steps` light the right step at each of the five steps; `signed` and `left` are the user's team's. Worker (`worker-market.test.ts`): a new game has `summary.market === true`; an old save gets it on load in the season and not inside a summer; the whole summer by requests (lottery, draft by the staff, `offerResign` one man at his ask, `marketNext` × 11 with one `bid` on day 1, `nextSeason`) ends in the next season with that man re-signed; each refusal comes back in `refused` with the state unchanged; `nextSeason` while over the cap is refused with the label.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the page suite (72 files plus yours), the league suite, `npm run typecheck`.** An existing page test that fails because a new game now has the market on: stop and report it (do not edit it).
- [ ] **Step 5: Commit.**

---

### Task 7: The page's screens

Spec section 7.

**Files:**
- Create: `apps/game/src/ui/contracts.ts`, `apps/game/src/ui/free-agents.ts`, tests beside them
- Modify: `apps/game/src/boot.ts` (routes `#/contracts`, `#/free-agents`), `apps/game/src/ui/nav.ts` (Contracts in TEAM after Roster; Free agents in LEAGUE after Draft; the top bar's summer button), `apps/game/src/ui/offseason.ts` (the steps row, Signed, Left, the reason label on "Start next season"), `apps/game/src/ui/player.ts` and the hover card (a free agent), `apps/game/index.html` (CSS)

**Decisions:**
- **Contracts page**: the band (Cap hit, Dead money, Space, Upper limit; signed F / D / G) in the look of the Draft page's clock band. In the summer, first the **Expiring** table: player (link, hover card), age, pos, overall, last cap hit, status, Asks (`4 yrs · $6.5M`), an offer form in the row (years select 1 to 7, cap hit number input in $M steps of 0.025, "Offer"), his answer as a label (the counter as `4 yrs · $6.9M` and the short word; "Signed" with the terms; "Will not talk" after three), and for an RFA a "Qualify" switch. Then the contracts table: player, age, pos, overall, five season columns of cap hits, status; a foot row of totals; a row menu with "Buy out" in the summer that shows the cost (`$1.5M a season through 2031-32`) with "Confirm" and "Cancel" in the page (no browser dialogs). Then **Dead money** when there is any. The "Auto contracts" switch like the Draft page's Auto draft. When `problems` is not empty they show as labels in the warning colour under the band.
- **Free agents page**: a band during free agency (`Day 3 of 10`, "Next day", "Sim to the end", Auto contracts, cap space with standing offers counted); the table: player, age, pos, type in three letters (`typeAbbr`), overall, potential stars (as the roster shows them), From, Asks, Offers (a count), Mine (the terms and the stand word, or the lost line `VAN · 4 yrs · $6.5M · More money`); filters: position, "Fits my cap"; a row opens the offer form beside the table at 1280 and under the row at 390 (years 1 to 6, 7 for the user's own man; cap hit; "Offer", "Withdraw"; the space it leaves). In the season and at 'done' the row has "Sign" (one year at the ask) instead.
- **Flow**: when the draft's last pick is made the page goes to `#/contracts`; the top bar's summer button reads "Re-signing" then "Free agency · Day n" then "Start next season"; closing the window is a primary button "Open free agency" on the Contracts page (it is `marketNext`). "Next day" on day 10 ends free agency and goes to `#/offseason`.
- Nothing overflows at 1280 or 390; tables scroll inside their own box where they must; no text under 12px; no explaining sentences.

- [ ] **Step 1: Write the failing tests** (DOM tests in the style of `ui/draft-clock-first.test.ts` and `ui/prospect-board.test.ts`): the Contracts page renders the band numbers, an expiring row with its ask, and "Offer" sends `offerResign` with the row's years and dollars; a counter is shown after a refusal; "Buy out" shows the cost and only "Confirm" sends `buyOut`; the Free agents page lists the pool, "Fits my cap" hides men whose `fits` is false, the offer form sends `bid`, a lost offer shows its line; the off-season page shows five steps with the current one lit and the problems label when not legal; the nav has both entries; no rendered text contains "club".
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the page suite, `npm run typecheck`, and `npm -w apps/game run build:single`; open the built page in the pre-installed Chromium (Playwright, widths 1280 and 390) and play one summer by clicking: screenshots of the Contracts page in the window, the Free agents page on day 1 and day 5, and the off-season page at the end go in the report's folder; report any overflow (`document.documentElement.scrollWidth − clientWidth` must be 0 on every page).**
- [ ] **Step 5: Commit.**

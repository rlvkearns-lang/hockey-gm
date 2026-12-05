/**
 * The engine's public surface: what a viewer, the debug view or a later stage builds on. Everything else under src is
 * internal and may change without notice (tests import modules directly).
 *
 * - Play: createGame (step it, read `state` between steps, drain its events), simulateGame (a whole game at once),
 *   restoreGame (carry on from a snapshot of `state`), clearPlayerCaches (forget the engine's derived per-player caches:
 *   createGame and restoreGame call it; a caller who changes a PlayerDef or Tactics in place between games is covered by
 *   it, but should pass new objects instead).
 * - Input: validateSetup (throws a SetupError naming the problem), generateTeam (fictional test rosters with tactics that
 *   suit them), resolveTactics (a team's tactics with their defaults filled in), PLAYER_TYPES.
 * - Players (Task 12): STYLES (each style's habits and bias), styleOf (a skater's primary and secondary style and his
 *   label, worked out unless set by hand), styleLabel, BADGES (the badges a player may have).
 * - Contact and flow (Task 14): `state.bodies` (balance, spin, wind, jolt, grip and legs of each skater, same index as
 *   `state.skaters`), `state.contacts` (pairs touching: a unit line, a point, amounts per man), `state.checks` (a man finishing
 *   a check), `GoalieState.poseSince`; events `contact` (new), `hit` (with its `contact`, `contestId` -1), turnovers and
 *   takeaways with how `contact`, `outOfPlay` where `netting` for a puck at rest on a net's top. Gone: hit contests, `ride`
 *   and `lean` engagements, open-ice battles, the poke's `beaten` stage, `state.staggered` (always empty). See
 *   docs/superpowers/specs/contact-and-flow-changes-for-viewer.md.
 * - Data: the types (GameSetup in; GameState, GameEvent and GameResult out), rink geometry, the clock constants.
 */
export { createGame, restoreGame, simulateGame, type Game } from './game';
export { clearPlayerCaches } from './caches';
export { SetupError, validateSetup, type SetupProblem } from './validate';
export { generateTeam } from './roster-gen';
export { resolveTactics, type ResolvedTactics } from './tactics';
export { PLAYER_TYPES, type PlayerTypeDef } from './player-types';
export { STYLES, styleLabel, styleOf, type StyleDef } from './styles';
export { BADGES } from './badges';
export { accuracyFor, GOALIE_ATTRS, powerFor, SKATER_ATTRS, type GoalieAttrs, type SkaterAttrs } from './attributes';
export * from './types';
export type { Vec2 } from './vec';
export type { Puck } from './puck';
export type { RngState } from './rng';
export { FACEOFF_DOTS, RINK, zoneOf, type Zone } from './rink';
export { BENCH_DOORS, wantedOnIce } from './bench';
export { BOX_DOORS, inBox, situationOf, strengthOf } from './strength';
export { unitsFor } from './units';
export { bodyRadius } from './skating';
export { BLADE } from './blade';
export { BRAIN_INTERVAL_TICKS, DT, PERIODS, PERIOD_SECONDS } from './constants';

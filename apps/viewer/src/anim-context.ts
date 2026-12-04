import type { ContestState, GameState, GoalieState, RINK, Side, SkaterState } from '@hockey/engine';
import type { BodyDims } from './body';
import type { GaitState, Motion } from './gait';
import type { GoalieGait, GoalieRaw } from './goalie-pose';
import type { RawPose, Vec3 } from './pose-mix';
import type { Timeline } from './timeline';

/**
 * What the animator and its overlays work with (pure, types and small helpers only; animator.ts re-exports all of it):
 * a figure's sample for the frame, the frame's context, skaters' and goalies' animation state, the overlay contracts
 * and the pairwise body pass.
 * Overlays (overlays/*.ts) import from here, so they and animator.ts do not import each other.
 */

type Vec2 = { x: number; y: number };

/**
 * One skater as the engine has him for this frame, blended between the frame's two ticks (engine coordinates: x, y
 * on the ice; facing in engine radians). `accelAlong` (m/s^2, change of speed) and `turnRate` (rad/s, rising facing)
 * are over the frame's tick, 0 when only one tick is drawn. `state` is his engine state at the later tick drawn (the
 * earlier one across an engine cut, or when the engine takes him off the ice at the later one). `dims` is his body.
 */
export type SkaterSample = {
  id: string; side: Side; right: boolean; dims: BodyDims;
  onIce: boolean;
  pos: Vec2; vel: Vec2; facing: number;
  accelAlong: number; turnRate: number;
  down: boolean; carrying: boolean;
  state: Readonly<SkaterState>;
};
/**
 * A goalie for this frame: his place and facing blended between the ticks, and his engine state at the later one.
 * `catches` is the hand his figure catches with in the game's coordinates (rig.ts drawnCatches: the mirror of his
 * PlayerDef.catches, so that on screen the glove is on his catching hand).
 */
export type GoalieSample = { id: string; side: Side; dims: BodyDims; catches: 'L' | 'R'; pos: Vec2; facing: number; state: Readonly<GoalieState> };

/**
 * What every pose can read about the frame, built once per frame by the scene (no allocation per figure).
 * `tick` and `alpha` are the frame's display time (tick rounded down, and how far toward the next); `time` is that in
 * game seconds. `state` is the engine state drawn as the frame's later tick. `skaters` and `goalies` hold this frame's
 * samples by id (a skater off the ice has `onIce` false). `puck.engine` is the engine's puck blended between the ticks
 * (world: x, z on the ice, y its height); `puck.drawn` where the puck was drawn on the previous frame (the puck is
 * stepped after the poses, from the blades they put it on). `contests` are the engine's contests under way.
 * `defends` is the x sign of the net each team defends (home defends -x while it attacks toward +x).
 */
export type AnimContext = {
  tick: number; alpha: number; time: number;
  state: Readonly<GameState>;
  skaters: ReadonlyMap<string, SkaterSample>;
  goalies: ReadonlyMap<string, GoalieSample>;
  puck: { engine: Vec3; drawn: Vec3; carrierId: string | null };
  contests: readonly ContestState[];
  timeline: Timeline;
  rink: typeof RINK;
  defends: Record<Side, 1 | -1>;
};

/**
 * An overlay: an action or a stance layered over the skating base. `step` (optional) advances its own state for one
 * skater (`slot` is undefined when he starts afresh: a reset, a seek, an engine cut, stepping on); it is kept in
 * SkaterAnim.slots[id]. `weight` says how much of it shows (0..1; ease it in and out); `apply` returns the raw pose
 * with it fully on (the animator mixes by the weight). `offset` (optional) is where it wants his body drawn relative to
 * the engine position (world metres, x and z), at full weight. `turn` (optional; radians, added to the engine facing,
 * as the goalie figure's `turn`) turns his whole drawn figure; it is NOT weighted (the overlay eases it itself) and is
 * read whatever the weight. It exists for one ruled exception, faceoff setups (dead play): in live play every turn is
 * exactly 0.
 *
 * `apply` is not always a pure read: the limiters of contact and the battles (overlays/contact.ts, battles.ts) write
 * slot state from it, and a weight may read what the previous frame's apply wrote (`lim.lag`). That holds because the
 * scene poses every on-ice figure exactly once per frame, including every frame of a seek's pre-roll (seekScene). Never
 * pose a figure twice at different times in one frame, and never skip posing in the pre-roll as an optimisation.
 */
export type Overlay<S = unknown> = {
  id: string;
  step?(slot: S | undefined, sample: SkaterSample, ctx: AnimContext, dt: number): S;
  weight(anim: SkaterAnim, sample: SkaterSample, ctx: AnimContext): number;
  apply(raw: RawPose, anim: SkaterAnim, sample: SkaterSample, ctx: AnimContext, dims: BodyDims): RawPose;
  offset?(anim: SkaterAnim, sample: SkaterSample, ctx: AnimContext): { x: number; z: number };
  turn?(anim: SkaterAnim, sample: SkaterSample, ctx: AnimContext): number;
};

/**
 * A skater's animation state: his gait, whether he had the puck at the last step, each overlay's own state by its id,
 * and `fresh`: the next step starts everything afresh (his gait in the style his motion shows, every overlay slot
 * empty).
 */
export type SkaterAnim = { gait: GaitState; fresh: boolean; carrying: boolean; slots: Readonly<Record<string, unknown>> };
// (Not a snapshot: several overlays (the stick, contact, battle and goalie reach slots) mutate their slot objects in
// place from step and apply, so a SkaterAnim cannot be kept and resumed later. To show an earlier moment again (a
// replay), go through seekScene, which rebuilds every slot by its pre-roll.)

/** An overlay's state for this skater (undefined before its first step, or after he starts afresh). */
export const slotOf = <S>(anim: SkaterAnim, id: string): S | undefined => anim.slots[id] as S | undefined;

/**
 * His motion in his own frame from a sample, mirrored for a right shot (a skater `right` is posed as a right shot in
 * the game's coordinates: rig.ts drawnRightShot) (motion in, pose out): velocity along and
 * across his facing, the change of speed and the turn over the frame's tick.
 */
export function motionOfSample(s: SkaterSample): Motion {
  const f = s.facing;
  const vx = s.vel.x, vy = s.vel.y, c = Math.cos(f), n = Math.sin(f), m = s.right ? -1 : 1;
  return {
    speed: Math.hypot(vx, vy),
    forward: vx * c + vy * n,
    lateral: m * (-vx * n + vy * c),
    accelAlong: s.accelAlong,
    turnRate: m * s.turnRate,
    facing: m * f,
    down: s.down,
  };
}

/**
 * A point on the ice (engine x, y) in his body frame as a pose sees it (x forward, z to his right; mirrored for a
 * right shot), from his engine place and facing at the later tick (`at: 'tick'`, as the faceoff crouch reads the dot)
 * or his blended place and facing (`at: 'frame'`, the default); `turn` for a figure drawn turned (Overlay.turn).
 */
export function toBodyFrame(s: SkaterSample, p: Vec2, at: 'frame' | 'tick' = 'frame', turn = 0): Vec3 {
  const o = at === 'tick' ? s.state.pos : s.pos, f = (at === 'tick' ? s.state.facing : s.facing) + turn;
  const dx = p.x - o.x, dy = p.y - o.y, c = Math.cos(f), n = Math.sin(f);
  return { x: dx * c + dy * n, y: 0, z: (s.right ? -1 : 1) * (-dx * n + dy * c) };
}

// ---------------------------------------------------------------------------------------------------------------
// Goalies

/**
 * A goalie's animation state: his gait, each goalie overlay's own state by its id (plain data, rebuilt by the
 * pre-roll as the skaters' are), and `fresh`: the next step starts it all afresh.
 */
export type GoalieAnim = { gait: GoalieGait; fresh: boolean; slots: Readonly<Record<string, unknown>> };

/**
 * A goalie overlay: the same contract as a skater's over the goalie's raw pose (goalie-pose.ts GoalieRaw, in the
 * left-catching frame: x forward, z to his right, glove on his left). `apply` may move the glove, the blocker, the
 * stick heel and blade, each leg's ankle (where the pad goes) and knee hint, and the pelvis and torso, before the limbs
 * are solved; to blend toward a key pose the engine is not showing, return goalieKeyRaw(pose, dims, side) (or a mix
 * of it, mixGoalieRaw). A goalie overlay has no offset of its own; the body pass (BodyPass, contact.ts) may still
 * draw a goalie up to 0.35 m from his engine place in live play, to keep a skater from being drawn inside him.
 */
export type GoalieOverlay<S = unknown> = {
  id: string;
  step?(slot: S | undefined, sample: GoalieSample, ctx: AnimContext, dt: number): S;
  weight(anim: GoalieAnim, sample: GoalieSample, ctx: AnimContext): number;
  apply(raw: GoalieRaw, anim: GoalieAnim, sample: GoalieSample, ctx: AnimContext, dims: BodyDims): GoalieRaw;
};

/** A goalie overlay's state for this goalie (undefined before its first step, or after he starts afresh). */
export const goalieSlotOf = <S>(anim: GoalieAnim, id: string): S | undefined => anim.slots[id] as S | undefined;

// ---------------------------------------------------------------------------------------------------------------
// The pairwise body pass

/**
 * Every figure's drawn body for this frame, between the pose pass and the draw (scene.ts): where the engine has him
 * (`pos`, engine x, y), whether he is drawn (`onIce`), and `offset`, the world x, z offset his overlays asked for,
 * which a body pass may change before he is drawn there. `eased` is the pass's own state for him (kept across frames,
 * zeroed when the scene is reset). One object per figure, made once: a pass must not allocate per frame.
 */
export type DrawnBody = {
  readonly id: string; readonly kind: 'skater' | 'goalie'; readonly side: Side;
  /** Filled by the scene each frame (a pass reads them): drawn, engine place and facing (blended). */
  onIce: boolean; readonly pos: Vec2; facing: number;
  offset: { x: number; z: number };
  eased: { x: number; z: number };
};
/** A pass over all the drawn bodies of a frame (`dt` game seconds): adjusts their offsets in place. */
export type BodyPass = (bodies: readonly DrawnBody[], ctx: AnimContext, dt: number) => void;


import type { Vec2 } from './vec';
import { boardsNormal as boardsNormal_, glassAt as glassAt_, RINK as RINK_, resolveBoards as resolveBoards_ } from './rink';
import { hypot2 as hypot2_ } from './vec';
import { dexp as dexp_, hypot3 as hypot3_ } from './dmath';
import { GRAVITY as GRAVITY_, PUCK_RADIUS as PUCK_RADIUS_ } from './util';
import { TUNING } from './tuning';
// Local bindings of the imports used in hot paths (a call through an imported binding costs more under the test runner).
const RINK = RINK_;
const resolveBoards = resolveBoards_;
const boardsNormal = boardsNormal_;
const glassAt = glassAt_;
const hypot2 = hypot2_;
const dexp = dexp_;
const hypot3 = hypot3_;
const GRAVITY = GRAVITY_;
const PUCK_RADIUS = PUCK_RADIUS_;

export type Puck = { pos: Vec2; z: number; vel: Vec2; vz: number };

export type PuckEvent =
  | { kind: 'boards' }
  | { kind: 'post'; end: 1 | -1 }
  | { kind: 'onNet'; end: 1 | -1; y: number; z: number; speed: number; /** Its velocity on the ice as it reached the line (m/s). */ vx?: number; vy?: number }
  | { kind: 'overNet'; end: 1 | -1 }
  /** It met the boards higher than the glass (or the boards, at a bench) there: out of play (rink.ts glassAt). */
  | { kind: 'outOfPlay'; where: 'glass' | 'netting' | 'bench' };

/** Per second, on speed, while the puck slides on the ice (its speed falls as exp(-ICE_DECAY * t)). */
export const ICE_DECAY = 0.38;
/**
 * The boards give back BOARDS_RESTITUTION of the speed into them at BOARDS_SOFT (m/s) or less, falling linearly to
 * BOARDS_HARD_RESTITUTION at BOARDS_HARD or more (a hard puck dies into them and rides round: Task 7). A real hit (BOARDS_SKIM
 * m/s or more into them) keeps BOARDS_ALONG of the speed along them; a puck riding round them keeps all of it.
 */
const BOARDS_RESTITUTION = TUNING.boards.restitution;
const BOARDS_HARD_RESTITUTION = TUNING.boards.hardRestitution;
const BOARDS_SOFT = TUNING.boards.soft;
const BOARDS_HARD = TUNING.boards.hard;
const BOARDS_ALONG = TUNING.boards.along;
const BOARDS_SKIM = TUNING.boards.skim;
const boardsN = { x: 0, y: 0 };

/** Keeps the puck inside the boards (rink.ts resolveBoards); on a hit, its bounce by the speed into them. Whether it hit. */
function puckBoards(puck: Puck): boolean {
  const vx = puck.vel.x, vy = puck.vel.y;
  if (!resolveBoards(puck.pos, puck.vel, PUCK_RADIUS, 1)) return false;
  const n = boardsNormal(puck.pos, boardsN);
  const vn = vx * n.x + vy * n.y;
  if (vn <= 0) return true;
  const e = vn <= BOARDS_SOFT ? BOARDS_RESTITUTION : vn >= BOARDS_HARD ? BOARDS_HARD_RESTITUTION
    : BOARDS_RESTITUTION + ((BOARDS_HARD_RESTITUTION - BOARDS_RESTITUTION) * (vn - BOARDS_SOFT)) / (BOARDS_HARD - BOARDS_SOFT);
  const along = vn >= BOARDS_SKIM ? BOARDS_ALONG : 1;
  const tx = vx - vn * n.x, ty = vy - vn * n.y;
  puck.vel.x = tx * along - e * vn * n.x;
  puck.vel.y = ty * along - e * vn * n.y;
  return true;
}
const NET_RESTITUTION = 0.3;
const POST_RESTITUTION = 0.6;
const POST_RADIUS = 0.03;
/** On the netting on top of a net: a bounce slower than TOP_SETTLE (m/s) settles it there; it slides off at TOP_SLIDE (m/s) or more. */
const TOP_SETTLE = 0.5;
const TOP_SLIDE = 1;
/** Whether `p` is over the top of a net frame (between the goal line and the back bar, inside the posts). */
function onNetTop(p: Vec2): boolean {
  const ax = Math.abs(p.x);
  return ax > RINK.goalLineX && ax < RINK.goalLineX + RINK.netDepth && Math.abs(p.y) < RINK.netHalfWidth;
}
/** A post contact is a `post` (it rings) when the puck's speed into the post is at least this share of its speed. */
const POST_RING = 0.25;
/** Maximum travel per sub-step; below the puck+post contact distance so nothing tunnels. */
const MAX_SUBSTEP = 0.04;
const ENDS: readonly (1 | -1)[] = [1, -1];
const SIGNS: readonly (1 | -1)[] = [1, -1];

const backX = RINK.goalLineX + RINK.netDepth;
/** Bounding box (per end, in x * end and |y|) of every post and netting contact; 0.01 m spare. */
const NET_REACH = PUCK_RADIUS + POST_RADIUS + 0.01;
const NET_NEAR_X = RINK.goalLineX - NET_REACH;
const NET_FAR_X = backX + NET_REACH;
const NET_HALF_REACH = RINK.netHalfWidth + NET_REACH;

/** Push the puck out of a segment (a === b for a point) and reflect. Returns the pre-contact approach speed, or -1 for no contact. */
function collideSegment(p: Puck, ax: number, ay: number, bx: number, by: number, r: number, e: number): number {
  const abx = bx - ax, aby = by - ay;
  const l2 = abx * abx + aby * aby;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.pos.x - ax) * abx + (p.pos.y - ay) * aby) / l2));
  const qx = ax + abx * t, qy = ay + aby * t;
  const dx = p.pos.x - qx, dy = p.pos.y - qy;
  // Clearly out of reach (margin far above rounding): same outcome as the exact test, without the square root.
  if (dx * dx + dy * dy > r * r * (1 + 1e-9)) return -1;
  const d = hypot2(dx, dy);
  if (d >= r) return -1;
  // Degenerate (centre exactly on the segment): push toward the rink centre line.
  const nx = d > 0 ? dx / d : 0, ny = d > 0 ? dy / d : (p.pos.y >= 0 ? 1 : -1);
  p.pos.x = qx + nx * r;
  p.pos.y = qy + ny * r;
  const vn = p.vel.x * nx + p.vel.y * ny;
  if (vn >= 0) return 0;
  p.vel.x -= (1 + e) * vn * nx;
  p.vel.y -= (1 + e) * vn * ny;
  return -vn;
}

export function stepPuck(puck: Puck, dt: number): PuckEvent[] {
  const events: PuckEvent[] = [];
  const speed = hypot2(puck.vel.x, puck.vel.y);
  const n = Math.max(1, Math.ceil((speed * dt) / MAX_SUBSTEP));
  const h = dt / n;
  const friction = dexp(-ICE_DECAY * h);
  let boardsHit = false;

  for (let i = 0; i < n; i++) {
    const px = puck.pos.x, py = puck.pos.y, pz = puck.z;

    if (puck.z === 0 && puck.vz === 0) {
      puck.vel.x *= friction;
      puck.vel.y *= friction;
    } else {
      puck.vz -= GRAVITY * h;
      puck.z += puck.vz * h;
      if (puck.z <= 0) { puck.z = 0; puck.vz = 0; }
    }
    puck.pos.x += puck.vel.x * h;
    puck.pos.y += puck.vel.y * h;

    // The netting on top of a net (Task 13 fix round, defect A): a puck coming down onto it lands on it, as on the
    // other net surfaces (NET_RESTITUTION); it never comes to be inside the frame from above. Once it no longer bounces
    // it lies on the netting: with speed along it (TOP_SLIDE m/s or more) it slides off; slower, it stays there and is
    // out of play (the rules stop play for a puck on top of the net).
    if (pz >= RINK.netHeight && puck.z < RINK.netHeight && onNetTop(puck.pos)) {
      puck.z = RINK.netHeight;
      puck.vz = puck.vz < 0 ? -puck.vz * NET_RESTITUTION : puck.vz;
      if (puck.vz < TOP_SETTLE) {
        puck.vz = 0;
        if (hypot2(puck.vel.x, puck.vel.y) < TOP_SLIDE) {
          puck.vel.x = 0;
          puck.vel.y = 0;
          events.push({ kind: 'outOfPlay', where: 'netting' });
          return events;
        }
      }
    }

    // Nets: posts and netting only stop a puck below the crossbar.
    if (puck.z < RINK.netHeight) {
      for (const end of ENDS) {
        // Nothing of this net within reach: every collideSegment below would return -1 untouched.
        if (puck.pos.x * end < NET_NEAR_X || puck.pos.x * end > NET_FAR_X || Math.abs(puck.pos.y) > NET_HALF_REACH) continue;
        const gx = end * RINK.goalLineX, bx = end * backX;
        for (const sy of SIGNS) {
          const sp = hypot2(puck.vel.x, puck.vel.y);
          // A clean ring off the post is a `post`; a graze only nudges the puck on its way (in, or wide).
          if (collideSegment(puck, gx, sy * RINK.netHalfWidth, gx, sy * RINK.netHalfWidth, PUCK_RADIUS + POST_RADIUS, POST_RESTITUTION) > POST_RING * sp) {
            events.push({ kind: 'post', end });
          }
          collideSegment(puck, gx, sy * RINK.netHalfWidth, bx, sy * RINK.netHalfWidth, PUCK_RADIUS, NET_RESTITUTION);
        }
        collideSegment(puck, bx, -RINK.netHalfWidth, bx, RINK.netHalfWidth, PUCK_RADIUS, NET_RESTITUTION);
      }
    }

    // A lifted puck that reaches the boards (or the glass above them) keeps its height and falls: it stays in the rink,
    // unless it meets them above the glass (above the boards, at a bench): then it is out of play and stops there.
    if (puckBoards(puck)) {
      boardsHit = true;
      if (puck.z > 0) {
        const g = glassAt(puck.pos);
        if (puck.z > g.top) {
          puck.vel.x = 0;
          puck.vel.y = 0;
          puck.vz = 0;
          events.unshift({ kind: 'boards' });
          events.push({ kind: 'outOfPlay', where: g.where });
          return events;
        }
      }
    }

    // Goal-line crossing from the front, between the posts.
    for (const end of ENDS) {
      const gx = end * RINK.goalLineX;
      if (px * end >= RINK.goalLineX || puck.pos.x * end < RINK.goalLineX) continue;
      const t = (gx - px) / (puck.pos.x - px);
      const y = py + (puck.pos.y - py) * t;
      if (Math.abs(y) >= RINK.netHalfWidth) continue;
      const z = pz + (puck.z - pz) * t;
      if (z < RINK.netHeight) {
        const sp = hypot3(puck.vel.x, puck.vel.y, puck.vz), vx = puck.vel.x, vy = puck.vel.y;
        puck.pos.x = gx;
        puck.pos.y = y;
        puck.z = z;
        puck.vel.x = 0;
        puck.vel.y = 0;
        puck.vz = 0;
        if (boardsHit) events.unshift({ kind: 'boards' });
        events.push({ kind: 'onNet', end, y, z, speed: sp, vx, vy });
        return events;
      }
      events.push({ kind: 'overNet', end });
    }
  }
  if (boardsHit) events.unshift({ kind: 'boards' });
  return events;
}

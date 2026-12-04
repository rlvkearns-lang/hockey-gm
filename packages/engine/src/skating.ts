import { hasBadge } from './badges';
import { resolveBoards as resolveBoards_ } from './rink';
import { SPEED_SCALE, TUNING as TUNING_ } from './tuning';
import { hypot2 as hypot2_ } from './vec';
import type { BodyState, PlayerDef, SkaterState, SlowMode } from './types';
import { datan2 as datan2_, dcos as dcos_, dexp as dexp_, dsin as dsin_ } from './dmath';
// Local bindings of the imports used in hot paths (a call through an imported binding costs more under the test runner).
const resolveBoards = resolveBoards_;
const TUNING = TUNING_;
const hypot2 = hypot2_;
const datan2 = datan2_;
const dcos = dcos_;
const dexp = dexp_;
const dsin = dsin_;

export type Movement = {
  topSpeed: number;
  accel: number;
  turnRate: number;
  backwardFactor: number;
  mass: number;
  radius: number;
  /** Hard-stop deceleration and the largest sideways acceleration his edges hold in a turn (m/s^2). */
  brake: number;
  carve: number;
  /**
   * Contact and flow (Task 4): balance regained per second on his feet before its costs (TUNING.body.recover), and while
   * down before energy and wind (TUNING.body.up); wind regained per second on the ice (TUNING.body.wind).
   */
  steadyRate: number;
  upRate: number;
  windRate: number;
};

/**
 * How he slows when he is going faster than he wants, and whether he means to stop at his target or skate through it.
 * `squareWithin` (m): within this far of his target, with a spot to face, he squares up to it whatever his travel
 * (a man settling into his faceoff spot shuffles in facing the way he will stand).
 */
export type Drive = { slow: SlowMode; through: boolean; squareWithin?: number };
export const DEFAULT_DRIVE: Drive = { slow: 'coast', through: false };

const S = TUNING.skating;
const B = TUNING.body;
/** He means to come to rest this far (m) short of his target, so that braking onto it does not overshoot. */
const ARRIVE_SHORT = 0.3;
/**
 * Inside the last stretch he still closes on his target at this rate (m/s per m of distance left), so a target he is
 * held to (a corner on his route round the net) is reached, not stopped ARRIVE_SHORT short of for good.
 */
const ARRIVE_CREEP = 2;
/** Below this speed (m/s) his turn is no longer limited by how hard his edges hold (he turns at turnRate). Task 13b: times SPEED_SCALE. */
const CARVE_MIN_SPEED = 1.5 * SPEED_SCALE;
/** The smallest sine of the angle to his target used for the turn-reach limit (avoids dividing by zero dead ahead). */
const MIN_REACH_SIN = 0.05;
/** Sideways velocity shed per second (skate edges). */
const EDGE_GRIP = 6;
/** Speed lost per second while down. */
const DOWN_FRICTION = 2;
/**
 * Squaring up: with a spot to face (faceTarget) and somewhere to go, he keeps his body to that spot once his travel is
 * more than SQUARE_ENTER off it, and goes back to facing his travel only when it is less than SQUARE_EXIT off
 * (hysteresis, so he does not flip between the two). Squared up, travel more than BACKWARD_FROM off his facing is
 * backward skating; less is crossovers (sideways, or forward at an angle).
 */
const SQUARE_ENTER = (65 * Math.PI) / 180;
const SQUARE_EXIT = (45 * Math.PI) / 180;
const BACKWARD_FROM = (120 * Math.PI) / 180;
/** Squared up, his top speed sideways is this share of his forward top speed, and his sideways acceleration this share of his accel. */
const LATERAL_SPEED = 0.8;
const LATERAL_ACCEL = 0.75;

/** A fresh body: set and square, rested, no knock, a full grip, gliding. */
export function initialBody(): BodyState {
  return { bal: 1, spin: 0, wind: 1, jolt: { x: 0, y: 0 }, grip: 1, legs: 'glide' };
}

/**
 * He is on his feet, set and square, with no knock or spin and a full grip (a man off the ice, or stepping on from the
 * bench): balance 1, so downT, its reading, is 0. His wind is left as it is.
 */
export function onHisFeet(s: SkaterState, body: BodyState): void {
  body.bal = 1; body.spin = 0; body.jolt = { x: 0, y: 0 }; body.grip = 1; body.legs = 'glide';
  s.downT = 0;
}

/** Body radius (m) of a skater of this weight. */
export const bodyRadius = (weightKg: number): number => 0.38 + (weightKg - 85) * 0.002;

export function movementOf(def: PlayerDef, energy: number): Movement {
  const a = def.attrs;
  const tired = energy >= 0.5 ? 1 : 0.85 + 0.15 * (Math.max(0, energy) / 0.5);
  return {
    // Task 12: a Burner's top speed and an Elusive man's carve (TUNING.badges).
    topSpeed: (S.topSpeed.base + a.speed * S.topSpeed.perPoint) * tired * (hasBadge(def, 'Burner') ? TUNING.badges.burnerSpeed : 1),
    accel: (S.accel.base + a.acceleration * S.accel.perPoint) * tired,
    turnRate: 2.2 + a.agility * 0.03,
    backwardFactor: S.backward.base + a.agility * S.backward.perPoint,
    mass: def.weightKg + 9,
    radius: bodyRadius(def.weightKg),
    brake: S.brake.base + a.agility * S.brake.perPoint,
    carve: (S.carve.base + a.agility * S.carve.perPoint) * (hasBadge(def, 'Elusive') ? TUNING.badges.elusiveCarve : 1),
    steadyRate: B.recover.base + B.recover.perPoint * (a.balance + a.agility) / 2,
    upRate: B.up.base + B.up.perPoint * (a.balance + a.agility) / 2,
    windRate: B.wind.base + B.wind.perPoint * (a.stamina + a.fortitude) / 2,
  };
}

const TWO_PI = 2 * Math.PI;
/** Wrap an angle to (-PI, PI] by whole turns (no trigonometry: this runs for every skater every tick). */
export function wrapAngle(a: number): number {
  if (a > -Math.PI && a <= Math.PI) return a;
  const w = a - TWO_PI * Math.round(a / TWO_PI);
  return w <= -Math.PI ? w + TWO_PI : w > Math.PI ? w - TWO_PI : w;
}
/** Cheap wrap to about [-PI, PI]; within ~1e-15 of wrapAngle, so only used where that cannot change an outcome. */
const roughWrap = (a: number): number => a - TWO_PI * Math.round(a / TWO_PI);
/** Margin far above roughWrap's error, so a comparison outside it decides the same way as with wrapAngle. */
const SAFE = 1e-9;

/** Clamp wrapAngle(a) to [-max, max]. Skips the exact wrap when it is clearly beyond the clamp (same result). */
function clampedTurn(a: number, max: number): number {
  const w = roughWrap(a);
  const aw = Math.abs(w);
  if (aw > max + SAFE && aw < Math.PI - SAFE) return w > 0 ? max : -max;
  return Math.max(-max, Math.min(max, wrapAngle(a)));
}

let gripDt = NaN, gripFactor = 1;

/** 1 at TUNING.body.steady or more of balance, falling in a straight line to TUNING.body.minControl at 0 and below. */
export function controlOf(body: BodyState): number {
  const b = body.bal;
  if (b >= B.steady) return 1;
  if (b <= 0) return B.minControl;
  return B.minControl + ((1 - B.minControl) * b) / B.steady;
}

/** Balance he regains per second while down: his getting-up rate times his energy and his wind (TUNING.body.up). */
function upRateNow(s: SkaterState, body: BodyState, m: Movement): number {
  const e = Math.max(0, Math.min(1, s.energy)), w = Math.max(0, Math.min(1, body.wind));
  return m.upRate * (B.up.energyFloor + (1 - B.up.energyFloor) * e) * (B.up.windFloor + (1 - B.up.windFloor) * w);
}

/** Seconds until he is up at his present rate; 0 on his feet. */
export function downSecondsOf(s: SkaterState, body: BodyState, m: Movement): number {
  if (body.legs !== 'down') return 0;
  return Math.max(0, (B.upAt - body.bal) / upRateNow(s, body, m));
}

/**
 * How hard the turn his path asks of him loads his edges, 0..1: the sideways acceleration that carries him on a circle
 * from his travel through his target (speed^2 * 2 sin(off) / distance, as the reach limit in stepSkater), over his carve.
 */
export function turnLoad(s: SkaterState, m: Movement, speed: number): number {
  if (speed < CARVE_MIN_SPEED) return 0;
  const dx = s.target.x - s.pos.x, dy = s.target.y - s.pos.y;
  const dist = hypot2(dx, dy);
  if (dist <= 0.05) return 0;
  const dot = s.vel.x * dx + s.vel.y * dy;
  const sinOff = dot <= 0 ? 1 : Math.abs(s.vel.x * dy - s.vel.y * dx) / (speed * dist);
  return Math.min(1, (speed * speed * 2 * sinOff) / (dist * m.carve));
}

let bodyDt = NaN, spinKeep = 1, joltKeep = 1;

/**
 * One tick of the body: spin turns his facing and decays (capped); the jolt fades; wind comes back; on his feet balance
 * comes back at m.steadyRate less the costs above (cut by `pushed`, the net push against him over push.ref: Task 7 fix round 1), and at 0 or below he goes down; down, balance comes back at m.upRate
 * (energy and wind as above) and he is up when it reaches TUNING.body.upAt. Writes s.downT (downSecondsOf) and body.legs
 * ('down' while down, 'stumble' on his feet under TUNING.body.steady; else left for stepSkater).
 */
export function stepBody(s: SkaterState, body: BodyState, m: Movement, dt: number, pushed = 0): void {
  // A set, rested, unknocked man on his feet: nothing to do (the common case).
  if (body.bal >= 1 && body.spin === 0 && body.wind >= 1 && body.jolt.x === 0 && body.jolt.y === 0 && body.legs !== 'down') {
    if (body.legs === 'stumble') body.legs = 'glide';
    if (s.downT !== 0) s.downT = 0;
    return;
  }
  if (dt !== bodyDt) { bodyDt = dt; spinKeep = dexp(-B.spinGrip * dt); joltKeep = dexp(-dt / B.joltFade); }
  if (body.spin !== 0) {
    const w = Math.max(-B.spinMax, Math.min(B.spinMax, body.spin));
    s.facing = wrapAngle(s.facing + w * dt);
    const left = w * spinKeep;
    body.spin = Math.abs(left) < 1e-3 ? 0 : left;
  }
  const jolt = body.jolt;
  const joltNow = jolt.x === 0 && jolt.y === 0 ? 0 : hypot2(jolt.x, jolt.y);
  if (joltNow !== 0) {
    if (joltNow * joltKeep < 1e-3) { jolt.x = 0; jolt.y = 0; } else { jolt.x *= joltKeep; jolt.y *= joltKeep; }
  }
  if (body.wind < 1) body.wind = Math.min(1, Math.max(0, body.wind) + m.windRate * dt);
  if (body.bal < B.balFloor) body.bal = B.balFloor;
  if (body.legs !== 'down' && body.bal <= 0) body.legs = 'down';
  if (body.legs === 'down') {
    body.bal = Math.min(1, body.bal + upRateNow(s, body, m) * dt);
    if (body.bal >= B.upAt) body.legs = body.bal < B.steady ? 'stumble' : 'glide';
  } else {
    // Out-pushed in a sustained contact (Task 7 fix round 1, `pushed`: contact.ts pushedOn) his recovery is cut in
    // proportion to the net push against him: full at none, none at TUNING.contact.recoverCut.
    const keep = pushed > 0 ? Math.max(0, 1 - pushed / TUNING.contact.recoverCut) : 1;
    if (body.bal < 1 && keep > 0) {
      const speed = hypot2(s.vel.x, s.vel.y);
      let rate = m.steadyRate * (1 - B.recover.speedCost * Math.min(1, speed / m.topSpeed)) * (1 - B.recover.turnCost * turnLoad(s, m, speed));
      if (joltNow > B.recover.joltLive) rate *= 1 - B.recover.joltCost;
      body.bal = Math.min(1, body.bal + rate * keep * dt);
    }
    if (body.bal < B.steady) body.legs = 'stumble';
    else if (body.legs === 'stumble') body.legs = 'glide';
  }
  s.downT = downSecondsOf(s, body, m);
}

/** The new speed along one axis: toward `want` at `up` (m/s per tick) when speeding up or reversing, at `down` when slowing. */
function approach(cur: number, want: number, up: number, down: number): number {
  if (cur > 0 && want >= 0 && want < cur) return Math.max(want, cur - down);
  if (cur < 0 && want <= 0 && want > cur) return Math.min(want, cur + down);
  return cur + Math.max(-up, Math.min(up, want - cur));
}

/**
 * One tick of his skating. With a `body` (contact and flow, Task 4) the body steps first (stepBody); off balance his
 * acceleration, braking and carve are times controlOf(body), and short of wind his effort and acceleration are times
 * TUNING.body.wind.floor + (1 - floor) * wind; body.legs then says what his legs did, unless stepBody named it.
 * Without a body he skates as he always did. `pushed`: passed to stepBody (Task 7 fix round 1).
 */
export function stepSkater(s: SkaterState, m: Movement, dt: number, drive: Drive = DEFAULT_DRIVE, body?: BodyState, pushed = 0): void {
  let control = 1, windK = 1;
  if (body !== undefined) {
    stepBody(s, body, m, dt, pushed);
    control = controlOf(body);
    if (body.wind < 1) windK = B.wind.floor + (1 - B.wind.floor) * Math.max(0, body.wind);
  }
  const mAccel = m.accel * control * windK, mBrake = m.brake * control, mCarve = m.carve * control;
  /** 1: he sped up along his blades; -1: he slowed hard (a limit, or told to stop); 0: he glided. */
  let effort = 0;
  if (s.downT > 0) {
    const f = Math.max(0, 1 - DOWN_FRICTION * dt);
    s.vel.x *= f;
    s.vel.y *= f;
  } else {
    const dx = s.target.x - s.pos.x, dy = s.target.y - s.pos.y;
    const dist = hypot2(dx, dy);
    const speed = hypot2(s.vel.x, s.vel.y);
    const hasGoal = dist > 0.05;
    const travel = hasGoal ? datan2(dy, dx) : s.facing;

    // Squared up (backward or crossover) or not, with hysteresis on the angle between travel and the spot to face.
    let squared = false;
    let wantFacing = travel;
    if (s.faceTarget) {
      const fx = s.faceTarget.x - s.pos.x, fy = s.faceTarget.y - s.pos.y;
      if (fx !== 0 || fy !== 0) {
        const toFace = datan2(fy, fx);
        if (!hasGoal) { wantFacing = toFace; squared = s.mode !== 'forward'; }
        else if (drive.squareWithin !== undefined && dist < drive.squareWithin) { wantFacing = toFace; squared = true; }
        else {
          const off = Math.abs(wrapAngle(toFace - travel));
          squared = off > (s.mode === 'forward' ? SQUARE_ENTER : SQUARE_EXIT);
          if (squared) wantFacing = toFace;
        }
      }
    }

    // Turn. Going forward his edges hold at most m.carve sideways, so at speed he carves a circle of radius
    // speed^2 / carve; squared up he pivots his upper body and hips freely, since his travel no longer follows his facing.
    const ox = dcos(s.facing), oy = dsin(s.facing);
    const maxTurn = (squared ? m.turnRate : Math.min(m.turnRate, mCarve / Math.max(speed, CARVE_MIN_SPEED))) * dt;
    const turn = clampedTurn(wantFacing - s.facing, maxTurn);
    s.facing = wrapAngle(s.facing + turn);
    const fx = dcos(s.facing), fy = dsin(s.facing);

    if (!squared) {
      // Carving: the speed he carries along his blades turns with them, less a little per radian turned.
      const carried = Math.max(0, s.vel.x * ox + s.vel.y * oy);
      const kept = carried * dexp(-S.carveLoss * Math.abs(turn));
      s.vel.x += fx * kept - ox * carried;
      s.vel.y += fy * kept - oy * carried;
    }

    const along = s.vel.x * fx + s.vel.y * fy;
    const latX = s.vel.x - fx * along, latY = s.vel.y - fy * along;
    // Task 14 (real effort): his push falls off as he nears his top speed (the force-velocity curve of a skating
    // stride): all of m.accel from rest, 1 - accelFade of it at his top speed. Quick off the mark, seconds to the top.
    const step = mAccel * dt * Math.max(0, 1 - (S.accelFade * speed) / m.topSpeed);
    const cap = Math.max(0, Math.min(1, s.speedCap)) * windK;
    if (dt !== gripDt) { gripDt = dt; gripFactor = dexp(-EDGE_GRIP * dt); }
    const grip = gripFactor;
    // Arrival: the fastest speed from which he can still stop ARRIVE_SHORT short of his target.
    const arrival = drive.through ? Infinity
      : Math.max(Math.sqrt(2 * (drive.slow === 'stop' ? mBrake : S.easeDecel) * Math.max(0, dist - ARRIVE_SHORT)), ARRIVE_CREEP * dist);
    // Slowing: for a limit (arrival, turn reach) he brakes lightly, or hard when stopping; otherwise as his drive says.
    const limitDecel = (drive.slow === 'stop' ? mBrake : S.easeDecel) * dt;
    const freeDecel = (drive.slow === 'stop' ? mBrake : drive.slow === 'ease' ? S.easeDecel : S.glideDecel) * dt;

    if (!squared) {
      s.mode = 'forward';
      const free = m.topSpeed * cap;
      let limit = arrival;
      if (hasGoal) {
        // Reach: the fastest speed whose turning circle (tangent to his blades) passes through the target.
        const offLine = Math.abs(wrapAngle(travel - s.facing));
        const off = Math.min(offLine, Math.PI / 2);
        // Told to stop, he does not carve a wide circle round to a target behind him: he stops and turns (a hockey
        // stop; it is what keeps a skater held at the blue line, or heading off, from sweeping a 15-20 m arc).
        const reach = drive.slow === 'stop' && offLine > Math.PI / 2 ? 0
          : Math.sqrt((mCarve * dist) / (2 * Math.max(MIN_REACH_SIN, dsin(off))));
        if (reach < limit) limit = reach;
      }
      const want = Math.min(free, limit);
      const newAlong = approach(along, want, step, limit < free ? limitDecel : freeDecel);
      effort = legsOf(along, newAlong, limit < free || drive.slow === 'stop');
      s.vel.x = fx * newAlong + latX * grip;
      s.vel.y = fy * newAlong + latY * grip;
    } else {
      // Squared up: he pushes toward the goal in any direction, fastest forward, then sideways, slowest backward (an
      // ellipse of top speeds), and sideways only as fast as crossovers allow.
      const ux = hasGoal ? dx / dist : 0, uy = hasGoal ? dy / dist : 0;
      const a = ux * fx + uy * fy, l = uy * fx - ux * fy;
      const limA = a >= 0 ? m.topSpeed : m.topSpeed * m.backwardFactor, limL = m.topSpeed * LATERAL_SPEED;
      const ellipse = hasGoal ? 1 / Math.sqrt((a / limA) * (a / limA) + (l / limL) * (l / limL)) : 0;
      const free = ellipse * cap;
      const want = Math.min(free, arrival);
      const wantAlong = a * want, wantLat = l * want;
      const newAlong = approach(along, wantAlong, step, arrival < free ? limitDecel : freeDecel);
      const lat = latY * fx - latX * fy; // signed, + to his left
      const latStep = step * LATERAL_ACCEL;
      const pushed = lat + Math.max(-latStep, Math.min(latStep, wantLat - lat));
      const slid = wantLat + (lat - wantLat) * grip; // his edges shed whatever he does not want
      const newLat = Math.abs(slid - wantLat) < Math.abs(pushed - wantLat) ? slid : pushed;
      effort = legsOf(along, newAlong, arrival < free || drive.slow === 'stop');
      if (effort !== 1 && newLat === pushed && Math.abs(newLat) > Math.abs(lat) + 1e-9) effort = 1;
      s.vel.x = fx * newAlong - fy * newLat;
      s.vel.y = fy * newAlong + fx * newLat;
      s.mode = hasGoal && Math.abs(wrapAngle(travel - s.facing)) > BACKWARD_FROM ? 'backward' : 'crossover';
    }
    // Task 14: on his feet nothing holds him above his own top speed. What a shove or a slide across his blades adds
    // beyond it his edges shed at his braking rate (it was added on top: up to 1.27 times his top speed).
    const now = hypot2(s.vel.x, s.vel.y);
    if (now > m.topSpeed) {
      const k = Math.max(m.topSpeed, now - mBrake * dt) / now;
      s.vel.x *= k;
      s.vel.y *= k;
    }
  }

  if (body !== undefined && body.legs !== 'down' && body.legs !== 'stumble') body.legs = effort > 0 ? 'push' : effort < 0 ? 'brake' : 'glide';

  s.pos.x += s.vel.x * dt;
  s.pos.y += s.vel.y * dt;
  resolveBoards(s.pos, s.vel, m.radius, 0);
}

/** 1 when he sped up along his blades, -1 when he slowed at a limit or told to stop (`hard`), else 0. */
function legsOf(along: number, newAlong: number, hard: boolean): number {
  const was = Math.abs(along), now = Math.abs(newAlong);
  if (now > was + 1e-9) return 1;
  if (now < was - 1e-9 && hard) return -1;
  return 0;
}

import { hasBadge } from '../badges';
import { DT } from '../constants';
import { RINK, zoneOf } from '../rink';
import { movementOf } from '../skating';
import { planOf } from '../commit';
import { netFrontSpot } from '../job-targets';
import { TUNING } from '../tuning';
import type { ContestStateOf, GameState, SkaterState } from '../types';
import { dist, hypot2, segDistXY, type Vec2 } from '../vec';
import { datan2, dcos, dsin } from '../dmath';
import { wrapAngle } from '../skating';
import { engagementOf } from '../engage-state';
import { tryFoul } from '../penalties';
import {
  carrierNow, carrierOf, contestEvent, contestRating, enterStage, isFree, onCooldown, setCooldown, skaterById, STAGE_EPS, winProb,
  type Contest, type ContestCtx,
} from './core';

const KIND = 'netFront';
const T = TUNING.netFront;
/** One round every ROUND_SECONDS; what a round wins (the screen, or the tie-up) lasts EFFECT_SECONDS (TUNING.netFront; Task 11: the round was 1.2 s). */
const ROUND_SECONDS = TUNING.netFront.roundSeconds;
const EFFECT_SECONDS = TUNING.netFront.effectSeconds;
/** The attacker who won the last round is first to a rebound (+10 in a loose-puck race) for this long (s). */
const REBOUND_EDGE_SECONDS = 2;
/** A tied-up attacker is moved this far (m) out from the net. */
const PUSH_OUT = 1.5;
/** A free attacker this far (m) from his net-front spot has left it: the battle is over. */
const LEAVE_RANGE = 2.5;
/** How hard each skates (fraction of top speed): the defender leaning on him, the attacker being moved out. */
const DEFENDER_SPEED_CAP = 0.7;
const PUSHED_SPEED_CAP = 0.5;
/** Forwards' slots (the extra attacker, X, is one: penalties round). */
const FORWARDS = ['LW', 'C', 'RW', 'X'];
/** A round is drawn only with the defender within BETWEEN (m) of the segment from the attacker to the net centre (Task 9). */
const BETWEEN = 0.8;
/** Further round the attacker than ORBIT (rad) from that line, the defender works round him a step at a time, ORBIT_OUT (m) wider. */
const ORBIT = Math.PI / 3;
const ORBIT_OUT = 0.25;

const spotScratch: Vec2 = { x: 0, y: 0 };

/** Centre of the net `s` attacks. */
const netOf = (state: GameState, s: SkaterState): Vec2 => ({ x: state.attackDir[s.side] * RINK.goalLineX, y: 0 });

/**
 * Net-front battle. Participants: the attacking forward (in `freeIds` except while tied up: he keeps playing, can take a
 * pass and pick up a rebound), then the defender, whom it steers goal-side of him, leaning on him. Stages: `jostle`
 * (at least ROUND_SECONDS, 0.8 s: Task 11, it was 1.2 s; until he is between his man and the net), then one round
 * decides the next stage, and it is the only round: `free` (the attacker held his ground: he is first to a rebound;
 * no timer flag screens the goalie, Task 14) or `tied` (the defender moved him 1.5 m out and tied up his stick: no pass
 * to him or rebound for him for EFFECT_SECONDS, 1.2 s, `tiedUpUntil`). Either way the battle ends once that stage has
 * run EFFECT_SECONDS. `leader`: the last round's winner.
 * A round: winProb of strength .4, balance .3, compete .3 against the same, plus mass difference / 4. It ends with
 * no puck change when the attacking side loses the puck, the puck is loose or leaves the zone, the attacker gets the
 * puck, or he skates away from the net front; after at least one round, a `battle` event (detail `netFront`) credits
 * the last round's winner.
 */
export const netFrontContest: Contest<'netFront'> = {
  kind: KIND,

  gate(ctx) {
    const carrier = carrierNow(ctx);
    return carrier !== null && zoneOf(ctx.state.puck.pos.x, ctx.state.attackDir[carrier.side]) === 'O';
  },

  trigger(ctx, s) {
    const state = ctx.state;
    const carrier = carrierNow(ctx);
    if (!carrier || carrier.side !== s.side || carrier === s || s.slot === null || !FORWARDS.includes(s.slot)) return null;
    if (zoneOf(state.puck.pos.x, state.attackDir[s.side]) !== 'O' || onCooldown(state, s.id, KIND)) return null;
    // Only the man whose job is the net front, there (within spotRange of his target).
    if (planOf(state, s.id).job !== 'netFront' || dist(s.pos, s.target) > T.spotRange) return null;
    let o: SkaterState | null = null, od = T.triggerRange;
    for (const t of state.skaters) {
      if (t.side === s.side || !isFree(t) || onCooldown(state, t.id, KIND)) continue;
      const d = dist(t.pos, s.pos);
      if (d <= od) { od = d; o = t; }
    }
    return o ? [s.id, o.id] : null;
  },

  start(ctx, participants) {
    const state = ctx.state;
    const att = skaterById(state, participants[0]!);
    const c: ContestStateOf<'netFront'> = {
      id: -1, kind: KIND, stage: 'jostle', stageT: 0, participants: participants.slice(), leader: null,
      spot: { x: att.pos.x, y: att.pos.y }, freeIds: [att.id], roles: { attacker: att.id, defender: participants[1]! },
      data: { rounds: 0, outX: 0, outY: 0, inside: insideOf(state, att.id, participants[1]!) },
    };
    steer(c, ctx);
    return c;
  },

  update(c, ctx) {
    const state = ctx.state;
    const att = skaterById(state, c.roles.attacker), def = skaterById(state, c.roles.defender);
    const carrier = carrierOf(state);
    const over = carrier === att || (carrier !== null && carrier.side !== att.side)
      || (carrier === null && state.pendingPass === null)
      || zoneOf(state.puck.pos.x, state.attackDir[att.side]) !== 'O'
      || (c.stage !== 'tied' && dist(att.pos, netFrontSpot(state, att.side, spotScratch)) > LEAVE_RANGE)
      // (Task 12 close-out: one round decides a battle: it is over once what the round won, the screen or the tie-up, has
      // run its EFFECT_SECONDS; the two may start another after the cooldown. Before, a battle ran on until the puck
      // moved, and an attacker's win (screen, rebound edge) was what usually moved it, while a tied-up attacker kept
      // drawing rounds until he won one: forwards were credited with 0.74 of net-front battles against defencemen with
      // rounds near even (mean rating edge +1), and some style pairs over 0.8.)
      || ((c.stage === 'free' || c.stage === 'tied') && c.stageT >= EFFECT_SECONDS - STAGE_EPS);
    if (over) {
      setCooldown(state, att.id, KIND, T.cooldownSeconds);
      setCooldown(state, def.id, KIND, T.cooldownSeconds);
      if (c.leader !== null) {
        // Whoever won the last round won the battle for the net front.
        const w = c.leader === att.id ? att : def, l = w === att ? def : att;
        ctx.emit(contestEvent(state, { type: 'battle', side: w.side, playerId: w.id, otherId: l.id, pos: c.spot, detail: { how: 'netFront', contestId: c.id, winnerSupportId: null, loserSupportId: null } }));
      }
      return { winnerId: c.leader, puck: 'unchanged', outcome: c.leader === null ? 'noRound' : c.leader === att.id ? 'attacker' : 'defender' };
    }
    // A round is drawn once he is between his man and the net (until then it waits). One round decides it: once it is
    // drawn the battle is over when what it won has run (Task 11: the round, 0.8 s, now comes sooner than that ends).
    if (c.stage === 'jostle' && c.stageT >= ROUND_SECONDS - STAGE_EPS && between(state, att, def)) round(c, ctx, att, def);
    c.spot.x = att.pos.x;
    c.spot.y = att.pos.y;
    steer(c, ctx);
    return null;
  },
};

function round(c: ContestStateOf<'netFront'>, ctx: ContestCtx, att: SkaterState, def: SkaterState): void {
  const state = ctx.state;
  const ma = movementOf(ctx.defs.get(att.id)!, 1).mass, md = movementOf(ctx.defs.get(def.id)!, 1).mass;
  // Out of an engagement between them (Task 10): the man who had inside position has TUNING.engage.insideEdge in the first round.
  const inside = c.data.rounds === 0 ? c.data.inside ?? null : null;
  // (Task 12: a Net-Front Presence's body rating is TUNING.badges.netFrontBody higher.)
  const nfp = (id: string): number => (hasBadge(ctx.defs.get(id)!, 'Net-Front Presence') ? TUNING.badges.netFrontBody : 0);
  const edge = contestRating(ctx, c, att.id, T.body) + nfp(att.id) - contestRating(ctx, c, def.id, T.body) - nfp(def.id) + (ma - md) / T.massPerPoint
    + (inside === att.id ? TUNING.engage.insideEdge : inside === def.id ? -TUNING.engage.insideEdge : 0);
  const effectTick = state.tick + Math.round(EFFECT_SECONDS / DT);
  c.data.rounds++;
  const attWon = ctx.rng.next() < winProb(edge);
  // Penalties round, Task 4: the defender leaning on him may cross-check, slash or hold him up, the more likely when
  // he loses the round (penalties.ts tryFoul; the referee calls it later this tick).
  tryFoul(state, ctx.defs, ctx.rng, 'netFront', state.skaters.indexOf(def), state.skaters.indexOf(att), attWon ? 1 : 0);
  if (attWon) {
    // (Task 14: no timer flag screens the goalie; the attacker who held his ground screens him by standing in his sight line: shots.ts watchSight.)
    state.reboundEdge = { id: att.id, untilTick: state.tick + Math.round(REBOUND_EDGE_SECONDS / DT) };
    c.leader = att.id;
    if (!c.freeIds.includes(att.id)) c.freeIds.push(att.id);
    enterStage(c, 'free');
    return;
  }
  let tied = false;
  for (const t of state.tiedUpUntil) if (t.id === att.id) { t.tick = effectTick; tied = true; }
  if (!tied) state.tiedUpUntil.push({ id: att.id, tick: effectTick });
  if (state.reboundEdge?.id === att.id) state.reboundEdge = null;
  const net = netOf(state, att);
  const dx = att.pos.x - net.x, dy = att.pos.y - net.y;
  const d = hypot2(dx, dy) || 1;
  c.data.outX = att.pos.x + (dx / d) * PUSH_OUT;
  c.data.outY = att.pos.y + (dy / d) * PUSH_OUT;
  c.leader = def.id;
  c.freeIds.length = 0; // he goes where he is pushed
  enterStage(c, 'tied');
}

/** Who had inside position in an engagement between `a` and `b` (Task 10), or null. */
function insideOf(state: GameState, a: string, b: string): string | null {
  const e = engagementOf(state, a);
  return e !== null && (e.a === b || e.b === b) ? e.inside : null;
}

/** The defender is within BETWEEN of the segment from the attacker to the centre of the net. */
function between(state: GameState, att: SkaterState, def: SkaterState): boolean {
  const net = netOf(state, att);
  return segDistXY(def.pos.x, def.pos.y, att.pos.x, att.pos.y, net.x, net.y) <= BETWEEN;
}

/**
 * The defender plays between the attacker and the net, leaning on him: his target is on the segment from the attacker to
 * the net centre, the sum of their radii from the attacker (Task 9: from beside or in front of him, he works round him
 * first, at most ORBIT a step); he faces the attacker. A tied-up attacker is moved out.
 */
function steer(c: ContestStateOf<'netFront'>, ctx: ContestCtx): void {
  const state = ctx.state;
  const att = skaterById(state, c.roles.attacker), def = skaterById(state, c.roles.defender);
  const net = netOf(state, att);
  const gap = movementOf(ctx.defs.get(att.id)!, 1).radius + movementOf(ctx.defs.get(def.id)!, 1).radius;
  const toNet = datan2(net.y - att.pos.y, net.x - att.pos.x), now = datan2(def.pos.y - att.pos.y, def.pos.x - att.pos.x);
  const off = wrapAngle(toNet - now);
  const a = Math.abs(off) <= ORBIT ? toNet : now + Math.sign(off) * ORBIT;
  const r = Math.abs(off) <= ORBIT ? gap : gap + ORBIT_OUT;
  def.target.x = att.pos.x + dcos(a) * r;
  def.target.y = att.pos.y + dsin(a) * r;
  if (def.faceTarget) { def.faceTarget.x = att.pos.x; def.faceTarget.y = att.pos.y; } else def.faceTarget = { x: att.pos.x, y: att.pos.y };
  def.speedCap = DEFENDER_SPEED_CAP;
  if (c.stage === 'tied') {
    att.target.x = c.data.outX;
    att.target.y = c.data.outY;
    const p = state.puck.pos;
    if (att.faceTarget) { att.faceTarget.x = p.x; att.faceTarget.y = p.y; } else att.faceTarget = { x: p.x, y: p.y };
    att.speedCap = PUSHED_SPEED_CAP;
  }
}

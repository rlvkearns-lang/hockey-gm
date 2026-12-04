import { describe, expect, it } from 'vitest';
import { DT, RINK, type GameEvent, type GameEventOf } from '@hockey/engine';
import { initialGoalieAnim, poseGoalie, stepGoalieAnim, type AnimContext, type GoalieSample } from '../animator';
import { isCut, probeOf } from '../cuts';
import type { GoalieFigurePose } from '../goalie-pose';
import { createCursor, lerpAngle } from '../playback';
import { recorded, testSetup } from '../test/game';
import { buildTimeline, type Timeline } from '../timeline';
import { reachSlotOf } from './goalie';
import { drawnCatches } from '../rig';
import { fitGoalie, goalieKeyRaw } from '../goalie-pose';
import { seekScene } from '../scene';
import { d3, game, goalieDims, nearestPart, pathAt, play, pocketFace, PUCK_HALF, releaseOf, saves, stanceHands, world, type View } from '../test/goalie-saves';

/**
 * Saves that reach the puck, through the real scene and recorded games (seeds 5 and 42). The puck's path on a shot is
 * the engine's own: from where the `release` event let it go (at display time R - 1, the last moment he had it) along
 * the release velocity, falling under gravity, which matches the engine's puck at every tick of the flight (the shot
 * is in the air the whole way; checked below). Moments are display times (ticks, fractional).
 */

/** A goal this soon (ticks) after its release is in before the goalie could move (the round-2 engine has such goals). */
const QUICK = 3;
/** Where the engine's goal crosses his plane (`cross`, m) inside his drawn body: within this of his middle, this low. */
const THROUGH = { side: 0.3, height: 0.9 };

describe('goalie saves', () => {
  it('the shot path used here is the engine\'s puck at every tick of the flight', () => {
    const g = game(5);
    for (const s of saves(5).slice(0, 6)) {
      for (let k = s.rel.tick; k < s.save.tick; k++) {
        g.pb.seek(k); const st = g.pb.frame().prev, p = pathAt(s.rel, k);
        expect(Math.hypot(st.puck.pos.x - p.x, st.puck.pos.y - p.z, st.puck.z - p.y)).toBeLessThan(5e-3);
      }
    }
  });

  it('on a save the saving part is at the puck when it arrives', () => {
    // First 15 saves from shots of each seed: the part the save names (glove hand, blocker hand, nearest pad, body for
    // a butterfly) comes within 0.25 m (0.4 m for a butterfly body save) of the engine's puck on its path, at a moment
    // before the save's tick; and the drawn puck is at the part then, within the same distance.
    for (const seed of [5, 42]) {
      const list = saves(seed);
      expect(list.length).toBe(15);
      for (const s of list) {
        const lim = s.save.detail.pose === 'butterfly' ? 0.4 : 0.25;
        expect(s.dist, `seed ${seed} ${s.save.detail.pose} save at ${s.save.tick}`).toBeLessThan(lim);
        expect(s.arrival).toBeLessThanOrEqual(s.save.tick);
        expect(s.arrival).toBeGreaterThan(s.save.tick - 2.5);
        expect(s.puckGap, `seed ${seed} drawn puck at ${s.save.tick}`).toBeLessThan(lim);
      }
    }
  });

  it('the goalie starts moving toward the shot before it arrives, and is back in his stance 1.5 s after a save with no rebound shot', () => {
    let before = 0, after = 0;
    for (const seed of [5, 42]) {
      const g = game(seed);
      for (const s of saves(seed)) {
        const id = s.save.playerId!, dims = goalieDims(g.setup, id);
        const hands = (t: number): number => {
          seekScene(g.pb, g.sc, t);
          const v = g.sc.figure(id)!.goaliePose!, st = stanceHands(dims, v.catches);
          return Math.max(d3(v.glove, st.glove), d3(v.blocker, st.blocker));
        };
        expect(hands(s.arrival - 4), `seed ${seed} save at ${s.save.tick}: 4 ticks before`).toBeGreaterThan(0.08);
        before++;
        // Back in the stance: a save with no freeze, and no shot, save or cover after it within those 1.5 s.
        const end = s.arrival + 45;
        // (He gets set for the next shot from 0.3 s before its release: one released within that of the end is busy too.)
        const busy = s.freeze || [g.tl.next('release', s.save.tick, end + 10 - s.save.tick), g.tl.next('save', s.save.tick, end - s.save.tick, id), g.tl.next('freeze', s.save.tick, end - s.save.tick, id)].some((x) => x && (x.type !== 'release' || x.detail.kind === 'shot'));
        if (busy) continue;
        expect(hands(end), `seed ${seed} save at ${s.save.tick}: 1.5 s after`).toBeLessThan(0.03);
        after++;
      }
    }
    expect(before).toBe(30);
    expect(after).toBeGreaterThan(6);
  });

  it('on a goal the goalie reaches and is beaten: his nearest part to the crossing point is over 0.2 m away', () => {
    let quick = 0, thru = 0;
    // Every goal of both seeds with a release: at the moment the puck on its path crosses his plane (the upright plane
    // through his centre, square to the way he faces), no part of him (hands, pads, thighs, torso, stick paddle) is
    // within 0.2 m of it; and he did move to it (a hand or a pad moved from his stance).
    let n = 0;
    for (const seed of [5, 42]) {
      const g = game(seed);
      for (const goal of g.tl.goals) {
        const rel = releaseOf(g.tl, goal.detail.releaseTick, goal.playerId!);
        if (!rel) continue;
        // (A shot in from under QUICK ticks away, a rebound jammed in or a poke off the goal line, is in before anyone
        // could move: those are left out and counted.)
        if (goal.tick - rel.tick < QUICK) { quick++; continue; }
        // (Nor can he be clear of a goal the engine puts through where his body is drawn: crossing his plane within
        // THROUGH.side of his middle and under THROUGH.height. Those are counted, and checked to be beaten by a hand or
        // a pad going the wrong way: nothing within 0.1 m.)
        const cross = (goal.detail as { cross?: { side: number; height: number } }).cross;
        const through = !!cross && Math.abs(cross.side) < THROUGH.side && cross.height < THROUGH.height;
        const id = goal.otherId!, dims = goalieDims(g.setup, id);
        let near = Infinity, best = Infinity, reach = 0;
        play(g, rel.tick - 1, goal.tick, 240, (t) => {
          const v = g.sc.figure(id) as unknown as View, p = pathAt(rel, t);
          const fwd = Math.abs((p.x - v.position.x) * Math.cos(v.facing) + (p.z - v.position.z) * Math.sin(v.facing));
          if (fwd < best) { best = fwd; near = nearestPart(v, p); }
          const st = fitGoalie(goalieKeyRaw('stance', dims, 1), dims, v.goaliePose.catches), gp = v.goaliePose;
          reach = Math.max(reach, d3(gp.glove, st.glove), d3(gp.blocker, st.blocker), d3(gp.legs[0].ankle, st.legs[0].ankle), d3(gp.legs[1].ankle, st.legs[1].ankle));
        });
        expect(best, `seed ${seed} goal at ${goal.tick}: the path crosses his plane`).toBeLessThan(0.1);
        expect(near, `seed ${seed} goal at ${goal.tick}`).toBeGreaterThan(through ? 0.1 : 0.2);
        if (through) thru++;
        expect(reach, `seed ${seed} goal at ${goal.tick}: he reached`).toBeGreaterThan(0.1);
        n++;
      }
    }
    expect(n).toBeGreaterThan(6);
    expect(quick).toBeLessThan(n / 2);
    expect(thru).toBeLessThan(n / 2);
  });

  // Beyond the brief's list.
  it('a frozen glove save holds the puck in the glove until the faceoff setup, and a covered puck under him', () => {
    let glove = 0, cover = 0;
    for (const seed of [5, 42]) {
      const g = game(seed);
      for (const s of saves(seed)) {
        if (!s.freeze) continue;
        const id = s.save.playerId!;
        for (const dt of [10, 30, 43]) {
          seekScene(g.pb, g.sc, s.save.tick + dt);
          const v = g.sc.figure(id) as unknown as View, p = g.sc.puckWorld();
          const gw = world(v, v.goaliePose.glove);
          // In the glove: at the open face of its pocket as the rig draws it (the puck's middle within 6 cm of the middle
          // of the pocket's face, and on its open side).
          if (s.save.detail.pose === 'glove') {
            const pk = pocketFace(g, id), mid = { x: p.x, y: p.y + PUCK_HALF, z: p.z };
            const off = { x: mid.x - pk.at.x, y: mid.y - pk.at.y, z: mid.z - pk.at.z };
            expect(d3(mid, pk.at), `seed ${seed} glove hold ${s.save.tick}+${dt}`).toBeLessThan(0.06);
            expect(off.x * pk.out.x + off.y * pk.out.y + off.z * pk.out.z).toBeGreaterThan(-0.005);
            glove++;
          }
          else if (dt === 30) { expect(Math.hypot(p.x - gw.x, p.z - gw.z), `seed ${seed} cover ${s.save.tick}`).toBeLessThan(0.15); expect(p.y).toBeLessThan(0.05); cover++; }
        }
      }
    }
    expect(glove).toBeGreaterThan(5); expect(cover).toBeGreaterThan(1);
  });

  it('in play he is drawn at the engine facing exactly; in the dead play after a held save or a goal he keeps facing the shot', () => {
    // Live play (both ticks drawn live): no turn on either goalie, so the drawn facing is the engine's.
    const g5 = game(5);
    let live = 0;
    play(g5, 3000, 3600, 30, () => {
      const f = g5.pb.frame();
      if (f.prev.phase !== 'live' || f.next.phase !== 'live') return;
      for (const side of ['home', 'away'] as const) expect(g5.sc.figure(f.next.goalies[side].id)!.goaliePose!.turn).toBeUndefined();
      live++;
    });
    expect(live).toBeGreaterThan(400);
    // Dead play: a second after a held save or a goal, he faces where the shot came from (the engine turns him to the
    // puck resting on the goal line behind him).
    let held = 0, turned = 0;
    for (const seed of [5, 42]) {
      const g = game(seed);
      const ends = [...saves(seed).filter((s) => s.freeze).map((s) => ({ tick: s.save.tick, id: s.save.playerId!, rel: s.rel })),
        ...g.tl.goals.flatMap((e) => { const rel = releaseOf(g.tl, e.detail.releaseTick, e.playerId!); return rel ? [{ tick: e.tick, id: e.otherId!, rel }] : []; })];
      for (const e of ends) {
        seekScene(g.pb, g.sc, e.tick + 30);
        if (g.pb.frame().next.phase !== 'stopped') continue;
        const v = g.sc.figure(e.id)!, drawn = v.facing + (v.goaliePose!.turn ?? 0);
        const want = Math.atan2(e.rel.pos.y - v.position.z, e.rel.pos.x - v.position.x);
        const off = (a: number) => Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
        expect(off(drawn), `seed ${seed} ${e.tick}`).toBeLessThan(0.05);
        if (off(v.facing) > 1) turned++;
        held++;
      }
    }
    expect(held).toBeGreaterThan(8);
    // (The round-2 engine already turns him most of the way itself: two of these were more than 1 rad off.)
    expect(turned).toBeGreaterThan(1);
  });


  it('no tell on a goal: his reach is the one he would make for a save at the same place until a tick before the puck gets there', () => {
    // Every goal with a release, both seeds: the goalie animated through the overlays at 60 Hz from 1.5 s before the
    // release, with the game's timeline and with that goal replaced by a save at the same place with the part his reach
    // went for; from the start of the reach to one tick before the contact (the save's arrival) the two poses are the same.
    let goals = 0, frames = 0;
    for (const seed of [5, 42]) {
      const rec = recorded(seed), tl = buildTimeline(rec.events);
      for (const goal of tl.goals) {
        const rel = releaseOf(tl, goal.detail.releaseTick, goal.playerId!);
        if (!rel) continue;
        // (A goal in under QUICK ticks has no reach to compare: see above.)
        if (goal.tick - rel.tick < QUICK) continue;
        const id = goal.otherId!, from = rel.tick - 46, to = goal.tick;
        const a = goalieRun(seed, tl, id, from, to);
        const part = a.find((f) => f.end === goal.tick && f.locked)?.part;
        expect(part, `seed ${seed} goal ${goal.tick}: the reach locked a part`).toBeDefined();
        // (At the place the engine would put the save: where the shot crossed his plane, its `shot` event's.)
        const shot = tl.last('shot', goal.tick, 4, id, 'other');
        const save = { ...goal, type: 'save', playerId: id, otherId: goal.playerId, pos: shot?.pos ?? goal.pos, detail: { pose: part } } as unknown as GameEvent;
        const b = goalieRun(seed, buildTimeline(rec.events.map((e) => (e === goal ? save : e))), id, from, to);
        const arrival = b.find((f) => f.end === goal.tick && f.locked)!.tc;
        let reaching = false;
        for (let i = 0; i < a.length && a[i]!.t <= arrival - 1; i++) {
          if (a[i]!.reach > 0) reaching = true;
          expect(a[i]!.pose, `seed ${seed} goal ${goal.tick} at ${a[i]!.t} (contact ${arrival.toFixed(2)})`).toEqual(b[i]!.pose);
          frames++;
        }
        expect(reaching, `seed ${seed} goal ${goal.tick}: compared into the reach`).toBe(true);
        goals++;
      }
    }
    expect(goals).toBeGreaterThan(6);
    expect(frames).toBeGreaterThan(goals * 60);
  });
});


/**
 * Goalie `id` animated through the goalie overlays at 60 Hz from display time `from` (afresh) to `to` (sampled as the
 * scene samples him), with timeline `tl`: each frame his pose and what his reach is reacting to.
 */
function goalieRun(seed: number, tl: Timeline, id: string, from: number, to: number): { t: number; pose: GoalieFigurePose; end: number; part: string; tc: number; locked: boolean; reach: number }[] {
  const setup = testSetup(seed), pb = createCursor(setup, recorded(seed));
  const def = [...setup.home.players, ...setup.away.players].find((p) => p.id === id)!;
  pb.seek(from);
  const st0 = pb.frame().prev, side = st0.goalies.home.id === id ? 'home' : 'away';
  const s: GoalieSample = { id, side, dims: goalieDims(setup, def.id), catches: drawnCatches(def.catches), pos: { x: 0, y: 0 }, facing: 0, state: st0.goalies[side] };
  const ctx: AnimContext = {
    tick: 0, alpha: 0, time: 0, state: st0, skaters: new Map(), goalies: new Map([[id, s]]),
    puck: { engine: { x: 0, y: 0, z: 0 }, drawn: { x: 0, y: 0, z: 0 }, carrierId: null }, contests: [], timeline: tl, rink: RINK, defends: { home: -1, away: 1 },
  };
  let anim = initialGoalieAnim();
  const out: { t: number; pose: GoalieFigurePose; end: number; part: string; tc: number; locked: boolean; reach: number }[] = [];
  for (let t = from; t <= to + 1e-9; t += 0.5) {
    pb.seek(t);
    const f = pb.frame(), prev = f.prev, next = isCut(probeOf(prev), f.next) ? prev : f.next, a = f.alpha;
    ctx.tick = f.tick; ctx.alpha = a; ctx.time = (f.tick + a) * DT; ctx.state = next; ctx.contests = next.contests;
    ctx.puck.engine.x = prev.puck.pos.x + (next.puck.pos.x - prev.puck.pos.x) * a; ctx.puck.engine.z = prev.puck.pos.y + (next.puck.pos.y - prev.puck.pos.y) * a;
    ctx.puck.engine.y = Math.max(0, prev.puck.z + (next.puck.z - prev.puck.z) * a);
    ctx.puck.drawn = { ...ctx.puck.engine }; ctx.puck.carrierId = next.carrierId;
    const p = prev.goalies[side], n = next.goalies[side];
    s.pos.x = p.pos.x + (n.pos.x - p.pos.x) * a; s.pos.y = p.pos.y + (n.pos.y - p.pos.y) * a; s.facing = lerpAngle(p.facing, n.facing, a); s.state = n;
    anim = stepGoalieAnim(anim, s, ctx, t === from ? 0 : 1 / 60);
    const pose = structuredClone(poseGoalie(anim, s, ctx, s.dims));
    const cur = reachSlotOf(anim)?.cur;
    out.push({ t, pose, end: cur?.end ?? -1, part: cur?.part ?? '', tc: cur?.tc ?? 0, locked: !!cur && t >= cur.tc, reach: cur?.reach ?? 0 });
  }
  return out;
}

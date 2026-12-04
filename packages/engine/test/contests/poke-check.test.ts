import { describe, it, expect } from 'vitest';
import { DT } from '../../src/constants';
import { TUNING } from '../../src/tuning';
import { beatenChance, pokeAttemptChance, pokeCheckContest } from '../../src/contests/poke-check';
import { createRng } from '../../src/rng';
import { defs, place, skater, stateWith } from '../helpers';
import { def, pokeOutcomes, pokeOutOfReach, pokeReleased, runPoke, share, startPoke, stepsUntilDone } from '../helpers';
import { contestTick, startContest } from '../../src/contests/core';
import { duel, duelStep } from '../helpers';
import { bladePos } from '../../src/blade';
import { inNetFrame, RINK } from '../../src/rink';
import type { GameEvent } from '../../src/types';
import { movementOf, stepSkater } from '../../src/skating';
import { driveOf } from '../../src/team-play';
import { resolveBodies } from '../../src/bodies';
import type { ContactCtx } from '../../src/contact';
import { stepPuck } from '../../src/puck';

/**
 * Task 11 (carried no-teleport defect): a poke check by away C (shoots L) at `checker`, facing `facing`, on the still
 * home C carrying the puck at `puck`, its stick out long enough to poke (0.2 s): the result of the one tick it is
 * decided on (seed `seed`), and where his blade was then.
 */
function pokeDecided(seed: number, checker: { x: number; y: number }, facing: number, puck: { x: number; y: number }, carrier: { x: number; y: number }): { result: string | null; blade: { x: number; y: number } } {
  const h = duel(def(), def(), 1.5, 0, 70_000 + seed);
  const st = h.st;
  const cr = st.skaters.find((k) => k.id === 'home-C')!, ck = st.skaters.find((k) => k.id === 'away-C')!;
  cr.pos = { ...carrier }; cr.target = { ...carrier }; cr.vel = { x: 0, y: 0 }; cr.facing = Math.atan2(puck.y - carrier.y, puck.x - carrier.x);
  ck.pos = { ...checker }; ck.target = { ...checker }; ck.vel = { x: 0, y: 0 }; ck.facing = facing;
  st.puck.pos = { ...puck }; st.puck.vel = { x: 0, y: 0 };
  const c = startContest(st, h.ds, h.rng, pokeCheckContest, ['away-C', 'home-C'], h.events);
  c.stageT = 0.2;
  const blade = bladePos(ck.pos, ck.facing, 'L', { x: 0, y: 0 });
  st.tick++;
  const out: GameEvent[] = [];
  contestTick(st, h.ds, h.rng, DT, out);
  const end = out.find((e) => e.type === 'contestEnd');
  return { result: end?.type === 'contestEnd' ? end.detail.result : null, blade };
}

/**
 * A poke check (seed `seed`) by away C standing 0.4 to 1.6 m in front of the puck (on the still home C carrier's stick at
 * (0, 0)), a little to one side or the other: how it ended, and how far he was from the puck when the stick went in.
 */
function pokeSeeded(seed: number): { result: string; checkerToPuck: number } {
  const h = duel(def(), def(), 0.4 + (seed % 13) * 0.1, 0, 60_000 + seed);
  const ck = h.st.skaters.find((k) => k.id === 'away-C')!;
  ck.pos.y = ((seed % 5) - 2) * 0.3; ck.target = { ...ck.pos };
  const c = startContest(h.st, h.ds, h.rng, pokeCheckContest, ['away-C', 'home-C'], h.events);
  let at = NaN;
  for (let i = 0; i < 90 && h.st.contests.includes(c); i++) {
    // The poke is decided at the start of a tick (the contests run before anyone moves): where he is then.
    const was = c.stage, d = Math.hypot(ck.pos.x - h.st.puck.pos.x, ck.pos.y - h.st.puck.pos.y);
    duelStep(h);
    // Task 9 review: a won poke ends on the tick it is won; a failed one goes on to resolve.
    if (was === 'reach' && (c.stage !== 'reach' || !h.st.contests.includes(c))) at = d;
  }
  const end = h.events.find((e) => e.type === 'contestEnd');
  return { result: end?.type === 'contestEnd' ? end.detail.result : 'running', checkerToPuck: at };
}

/** The rest of a duelStep after the contests: the skaters move and meet, and the puck rides the carrier's stick or slides. */
function moveDuel(h: ReturnType<typeof duel>): void {
  const s = h.st, on = s.skaters.filter((k) => k.onIce);
  for (const k of on) { const i = s.skaters.indexOf(k); stepSkater(k, h.moves.get(k.id)!, DT, driveOf(s, k, i), s.bodies[i]); }
  resolveBodies(on, (id) => h.moves.get(id)!);
  const c = on.find((k) => k.id === s.carrierId);
  if (c) { s.puck.pos = { x: c.pos.x + Math.cos(c.facing) * 0.6, y: c.pos.y + Math.sin(c.facing) * 0.6 }; s.puck.vel = { x: c.vel.x, y: c.vel.y }; }
  else stepPuck(s.puck, DT);
}

/**
 * Task 11 fix round 2: away C (balance `bal`, standing, his back to him) run into from behind at `speed` m/s by home C,
 * through the real contact resolver (bodies.ts resolveBodies with a contact context) at a neutral draw (the convention of
 * contact.test.ts: the contact's draw u at its p, from a seed found for that p). His balance after the knock.
 */
function knockedFromBehind(bal: number, speed: number): number {
  const once = (seed: number): { bal: number; p: number } => {
    const st = stateWith({ carrier: null, puckX: 0 });
    for (const s of st.skaters) { s.onIce = false; s.pos = { x: -20, y: 20 }; }
    const ia = st.skaters.findIndex((s) => s.id === 'home-C'), ib = st.skaters.findIndex((s) => s.id === 'away-C');
    const a = st.skaters[ia]!, b = st.skaters[ib]!;
    a.onIce = true; b.onIce = true;
    a.pos = { x: -0.35, y: 0 }; a.vel = { x: speed, y: 0 }; a.facing = 0; a.target = { x: 5, y: 0 };
    b.pos = { x: 0.35, y: 0 }; b.vel = { x: 0, y: 0 }; b.facing = 0; b.target = { x: 0.35, y: 0 };
    st.bodies[ib]!.bal = bal;
    const da = { ...def(), id: a.id }, db = { ...def(), id: b.id };
    const ma = movementOf(da, 1), mb = movementOf(db, 1);
    st.tick = 100;
    const ctx: ContactCtx = { state: st, defs: new Map([[a.id, da], [b.id, db]]), rng: createRng(seed), out: [], index: [ia, ib] };
    resolveBodies([a, b], (id) => (id === a.id ? ma : mb), [ma, mb], undefined, 0, ctx);
    const k = st.contacts[0]!;
    return { bal: st.bodies[ib]!.bal, p: k.p };
  };
  const p = once(1).p;
  let seed = 1;
  while (Math.abs(createRng(seed).next() - p) >= 0.005) seed++;
  return once(seed).bal;
}

/**
 * Task 11: the first poke check (seeds from 1) by a weak stick on a strong carrier that leaves the checker beaten: the
 * stages it went through, its contestEnd, the checker's balance just after it, and his balance 0.3 s later skating for a
 * spot 10 m off, beside the same man from the same tick with his balance as it was before the lunge (a twin who did not lunge).
 */
function lungeMissed(down = false): { stagesSeen: string[]; ended: GameEvent; bal: number; before: number; balLater: number; twinBalLater: number } {
  for (let seed = 1; seed <= 2000; seed++) {
    const h = duel(def({ stickChecking: 40 }), def({ puckHandling: 95, poise: 90 }), 1.5, 0, 50_000 + seed);
    const c = startContest(h.st, h.ds, h.rng, pokeCheckContest, ['away-C', 'home-C'], h.events);
    const i = h.st.skaters.findIndex((k) => k.id === 'away-C');
    const stagesSeen: string[] = [c.stage];
    // (`down`: he is down, deep enough to stay down through it, when the stick goes out.)
    if (down) { h.st.bodies[i]!.legs = 'down'; h.st.bodies[i]!.bal = -0.9; }
    let before = h.st.bodies[i]!.bal;
    let bal = NaN;
    for (let k = 0; k < 60 && h.st.contests.includes(c); k++) {
      before = h.st.bodies[i]!.bal;
      // (duelStep, read between the contests and the moves: his balance as the contest leaves it.)
      h.st.tick++;
      contestTick(h.st, h.ds, h.rng, DT, h.events);
      bal = h.st.bodies[i]!.bal;
      moveDuel(h);
      stagesSeen.push(c.stage);
    }
    const ended = h.events.find((e) => e.type === 'contestEnd');
    if (ended?.type !== 'contestEnd' || ended.detail.result !== 'beaten') continue;
    const twin = { ...h, st: structuredClone(h.st), rng: createRng(1), events: [] as GameEvent[] };
    h.rng = createRng(1);
    twin.st.bodies[i]!.bal = before;
    for (const x of [h, twin]) { const ck = x.st.skaters[i]!; ck.target = { x: ck.pos.x + 10, y: ck.pos.y }; ck.speedCap = 1; ck.faceTarget = null; }
    for (let k = 0; k < 9; k++) { duelStep(h); duelStep(twin); }
    return { stagesSeen, ended, bal, before, balLater: h.st.bodies[i]!.bal, twinBalLater: twin.st.bodies[i]!.bal };
  }
  throw new Error('no beaten checker in 2000 poke checks');
}

describe('poke checks', () => {
  // Task 9 review, Important 2: the puck goes where the poke is won, on that tick; it no longer travels on with the carrier
  // for the 0.1 s the result shows (which raked about 44% of won takes loose). A skating carrier, half of won pokes are takes.
  it('a won poke takes the puck where it is won: about half the wins on a skating carrier are clean takes', () => {
    let takes = 0, won = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const h = duel(def(), def(), 1.4, 0, 90_000 + seed);
      const cr = h.st.skaters.find((k) => k.id === 'home-C')!, ck = h.st.skaters.find((k) => k.id === 'away-C')!;
      cr.vel = { x: 0, y: 8 }; cr.target = { x: 0, y: 25 }; cr.facing = Math.PI / 2;
      ck.pos = { x: 1.0, y: 0.9 }; ck.target = { ...ck.pos }; ck.facing = Math.PI;
      const c = startContest(h.st, h.ds, h.rng, pokeCheckContest, ['away-C', 'home-C'], h.events);
      for (let i = 0; i < 60 && h.st.contests.includes(c); i++) duelStep(h);
      const t = h.events.find((e) => e.type === 'turnover');
      if (t === undefined) continue;
      won++;
      if (t.type === 'turnover' && t.detail.how === 'poke') { takes++; expect(h.st.carrierId).toBe('away-C'); }
    }
    expect(won).toBeGreaterThan(60); expect(takes / won).toBeGreaterThan(0.4); expect(takes / won).toBeLessThan(0.6);
  });
  it('the better stick wins more poke checks, not all', () => {
    const p = share(2000, () => runPoke(def({ stickChecking: 92, defensivePositioning: 85 }), def({ puckHandling: 60 })));
    const q = share(2000, () => runPoke(def({ stickChecking: 55 }), def({ puckHandling: 92, poise: 88 })));
    expect(p).toBeGreaterThan(q + 0.15); expect(p).toBeLessThan(0.9); expect(q).toBeGreaterThan(0.1);
  });
  it('a failed poke does not always leave the checker beaten, even when he was the big favourite', () => {
    const o = pokeOutcomes(def({ stickChecking: 99, defensivePositioning: 99, iq: 99 }), def({ puckHandling: 30, poise: 30, balance: 30 }), 1500);
    expect(o.kept + o.beaten).toBeGreaterThan(50);
    expect(o.beaten / (o.kept + o.beaten)).toBeLessThan(0.3);
    expect(beatenChance(0.95)).toBeGreaterThanOrEqual(0.03); expect(beatenChance(0.05)).toBeLessThanOrEqual(0.97);
  });
  it('a defender in range does not always poke: better stick checkers go for it more, never always or never', () => {
    expect(pokeAttemptChance(def({ stickChecking: 90 }))).toBeGreaterThan(pokeAttemptChance(def({ stickChecking: 50 })));
    expect(pokeAttemptChance(def({ stickChecking: 100 }))).toBeLessThan(0.97); expect(pokeAttemptChance(def({ stickChecking: 1 }))).toBeGreaterThanOrEqual(0.03);
  });
  it('the checker reaches from a stick length: at the poke he is 0.9 to 1.9 m from the puck', () => {
    let poked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = pokeSeeded(seed);
      if (p.result === 'outOfReach' || p.result === 'released') continue;
      poked++;
      expect(p.checkerToPuck).toBeGreaterThanOrEqual(0.9); expect(p.checkerToPuck).toBeLessThanOrEqual(1.9 + 1e-9);
    }
    expect(poked).toBeGreaterThan(150);
  });
  // Task 11 (carried from Task 10: seed 7, a take moved the puck 1.399 m). A take is judged on where the puck has to go:
  // round a net frame between it and his blade (as a carried puck goes, rink.ts carryStep), not through it.
  it('a take never hands the puck through a net frame: with his blade over the frame it is raked loose instead', () => {
    const g = RINK.goalLineX;
    let won = 0, takes = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = pokeDecided(seed, { x: g + 0.42, y: 1.36 }, -1.97, { x: g - 0.27, y: -0.39 }, { x: g - 1.19, y: -0.04 });
      // His blade is over the frame, under 1.2 m from the puck in a straight line.
      expect(inNetFrame(r.blade, 0)).toBe(true); expect(Math.hypot(r.blade.x - (g - 0.27), r.blade.y + 0.39)).toBeLessThan(1.1);
      if (r.result === 'take' || r.result === 'loose') won++;
      if (r.result === 'take') takes++;
    }
    expect(won).toBeGreaterThan(20); expect(takes).toBe(0);
  });
  // Task 11: the puck reaches his blade at the end of the tick, after he has moved and turned (game.ts carryPuck after the
  // skaters move): from 1.1 m his blade may swing past the 1.2 m a hand-over may move it. Close in, takes go on.
  it('a take is judged on his blade at the end of the tick: from 1.1 m the puck is raked loose, from 0.5 m he takes it about half the time', () => {
    let far = 0, farTakes = 0, near = 0, nearTakes = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const a = pokeDecided(seed, { x: 1.6, y: 0 }, 1.98, { x: 0, y: 0 }, { x: -0.6, y: 0 });
      expect(Math.hypot(a.blade.x, a.blade.y)).toBeCloseTo(1.1, 2);
      if (a.result === 'take' || a.result === 'loose') far++;
      if (a.result === 'take') farTakes++;
      const b = pokeDecided(seed, { x: 1.2, y: 0 }, Math.PI, { x: 0, y: 0 }, { x: -0.6, y: 0 });
      if (b.result === 'take' || b.result === 'loose') near++;
      if (b.result === 'take') nearTakes++;
    }
    expect(far).toBeGreaterThan(20); expect(farTakes).toBe(0);
    expect(near).toBeGreaterThan(20); expect(nearTakes / near).toBeGreaterThan(0.35); expect(nearTakes / near).toBeLessThan(0.65);
  });
  // Contact and flow, Task 11: a missed lunge costs the checker his balance (TUNING.poke.lungeBal), not 0.7 s at half speed.
  // (Fix round 1 ruling: lungeBal is the smallest, in steps of 0.05, that slows him through his control: 0.8.)
  // Fix round 2 (controller ruling, reversing round 1): lungeBal is the spec's 0.3, and the test asserts what the body
  // model gives: from full balance 0.7 is still above body.steady, so he is not slowed at once; he is off balance (a
  // twin who did not lunge has more 0.3 s on), and a knock that leaves the twin on his edges takes the lunger off them.
  it('a checker who lunges and misses is off balance, not parked: no beaten stage is entered, he has lost TUNING.poke.lungeBal of balance, 0.3 s later he has less balance than a twin who did not lunge, and a knock the twin stays steady through leaves him below steady', () => {
    const { stagesSeen, ended, bal, balLater, twinBalLater } = lungeMissed();
    expect(stagesSeen).not.toContain('beaten'); expect(1 - bal).toBeCloseTo(TUNING.poke.lungeBal, 6); expect(ended.type === 'contestEnd' && ended.detail.result).toBe('beaten');
    expect(balLater).toBeLessThan(twinBalLater);
    // Run into from behind at 4 m/s (a neutral draw): the twin at full balance stays at or above steady; the lunger does not.
    expect(knockedFromBehind(1, 4)).toBeGreaterThanOrEqual(TUNING.body.steady);
    expect(knockedFromBehind(1 - TUNING.poke.lungeBal, 4)).toBeLessThan(TUNING.body.steady);
  });
  // Review fix round 1, Minor 4: the contact model's rule, a man down loses no more balance, holds for a missed lunge.
  it('a checker who is already down when his poke is beaten loses no balance for it', () => {
    const r = lungeMissed(true);
    expect(r.ended.type === 'contestEnd' && r.ended.detail.result).toBe('beaten'); expect(r.bal).toBe(r.before);
  });
  it('a poke check takes time and is visible in state', () => { const c = startPoke(); expect(c.stage).toBe('reach'); expect(stepsUntilDone(c)).toBeGreaterThanOrEqual(Math.floor(0.25 / DT)); });
  it('releasing the puck before the stick gets there ends it with no result', () => {
    const r = pokeReleased();
    expect(r.contests).toBe(0); expect(r.takeaways).toBe(0); expect(r.contestIds).toBe(0);
  });
  it('a checker out of stick reach when the reach ends gets no result, and nothing is decided', () => {
    const r = pokeOutOfReach();
    expect(r.c.stage).toBe('reach'); expect(r.c.leader).toBeNull();
    // Nothing happens but the contest's own start and end (its end says the stick could not get there).
    expect(r.events.filter((e) => e.type !== 'contestStart' && e.type !== 'contestEnd')).toEqual([]);
    expect(r.events.find((e) => e.type === 'contestEnd')).toMatchObject({ detail: { kind: 'pokeCheck', result: 'outOfReach', winnerId: null } });
    expect(r.carrierId).toBe('home-C'); expect(r.contestIds).toBe(0);
  });
  it('a poke measures to the puck on the blade, not to the carrier: in reach of the puck, out of reach of his body, he can poke (Task 6)', () => {
    let pokes = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const st = stateWith({ carrier: 'home', puckX: 0 });                          // carrier at (-0.6, 0), the puck at (0, 0)
      for (const o of st.skaters) if (o.side === 'away') place(st, `away:${o.slot}` as never, -20, o.pos.y);
      place(st, 'away:C', 1.5, 0);                                                    // 1.5 m from the puck, 2.1 m from the carrier
      const ctx = { state: st, defs, rng: createRng(seed), emit: () => {}, chemistry: [], memo: new Map<string, unknown>() };
      if (pokeCheckContest.trigger(ctx, skater(st, 'away', 'C')) !== null) pokes++;
    }
    expect(pokes).toBeGreaterThan(0);
  });
});

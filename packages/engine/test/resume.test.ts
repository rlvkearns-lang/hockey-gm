import { describe, it, expect } from 'vitest';
import { createGame, restoreGame, simulateGame, type Game } from '../src/game';
import type { Contact, ContactAmounts, GameEvent, GameResult, GameState, Landing } from '../src/types';
import { gameSetup } from './helpers';

const GAME_TIMEOUT = 60_000;
const setup = (seed = 11) => gameSetup(seed);

/** Steps `g` until `pred` holds after a step (at or after tick `from`); fails if the game ends first. */
function stepUntil(g: Game, from: number, pred: (s: GameState) => boolean): number {
  while (!g.done) {
    g.step();
    if (g.state.tick >= from && pred(g.state)) return g.state.tick;
  }
  throw new Error('game ended before the condition held');
}

/** A snapshot as a viewer or server would keep it: plain JSON, nothing shared with the running game. */
const snapshot = (g: Game): { state: GameState; events: GameEvent[] } =>
  JSON.parse(JSON.stringify({ state: g.state, events: g.result().events })) as { state: GameState; events: GameEvent[] };

function finish(g: Game): GameResult {
  while (!g.done) g.step();
  return g.result();
}

describe('resuming a game from a snapshot', () => {
  const straights = new Map<number, GameResult>();
  const straightOf = (seed: number): GameResult => { let r = straights.get(seed); if (!r) { r = simulateGame(setup(seed)); straights.set(seed, r); } return r; };
  // [name, condition, from tick, seed (default 11)]. Task 10: after engagements, seed 11 has no tipped shot and no shot
  // past the goalie after tick 10,000, so those two cases are read on seed 12.
  const cases: [string, (s: GameState) => boolean, number, number?][] = [
    ['the first tick', () => true, 0],
    ['mid-contest (a contest past its first stage)', (s) => s.contests.some((c) => c.stageT > 0.2 && c.stage !== 'close' && c.stage !== 'reach' && c.stage !== 'race'), 9_000],
    ['mid-board-battle', (s) => s.contests.some((c) => c.kind === 'boardBattle' && c.stage === 'dig'), 30_000],
    ['mid-line-change', (s) => s.bench.home.forwards.changing || s.bench.away.defence.changing, 40_000],
    ['with a shot in flight', (s) => s.shotInFlight !== null, 60_000],
    // Task 8: mid-flight past the goalie (a goal on its way in), with a rebound loose in front, mid-tip.
    // (Task 13b: after its changes seed 12 has no shot past the goalie after tick 10,000; seed 11 does, at 30,391.)
    // (Attribute changes, Task 2: with hand-eye read seed 11 has none after tick 10,000; seed 1 does, at 26,745.)
    ['with a shot past the goalie on its way in', (s) => s.shotInFlight !== null && s.shotInFlight.faced, 10_000, 1],
    ['with a rebound loose in front', (s) => s.lastSave !== null && s.lastSave.kind === 'rebound' && s.carrierId === null, 10_000],
    // (Task 7 fix round 1: seed 12 has no tipped shot any more; seed 1 has one at tick 39,085.)
    // (Attribute changes, Task 2 fix round 1: seed 1 has no tipped shot now; seed 11 has one at tick 28,127.)
    ['with a tipped shot in flight', (s) => s.shotInFlight !== null && s.shotInFlight.tippedBy !== null, 0, 11],
    // Task 8 fix round 2: mid-hold of a carrier's plan (a decision point not yet reached).
    ['mid-hold of a carrier\'s plan', (s) => s.carrierPlan !== null && s.carrierPlan.until !== undefined && s.carrierPlan.until - s.tick > 10 && s.tick - s.carrierPlan.tick > 3, 10_000],
    // Task 8b: mid-cooldown of the pressure trigger, the checker still on him.
    ['mid-cooldown of a carrier\'s pressure trigger', (s) => s.carrierPlan !== null && s.carrierPlan.checker != null && s.carrierPlan.pressUntil !== undefined && s.carrierPlan.pressUntil - s.tick > 5 && s.tick - s.carrierPlan.tick > 3, 10_000],
    // Task 7 review, Minor 4: a one-timer pass just taken.
    ['just after a one-timer pass was taken', (s) => s.oneTimerTaken !== null && s.tick - s.oneTimerTaken.tick <= 1, 10_000],
    ['while play is stopped', (s) => s.phase === 'stopped', 70_000],
    ['in the third period, a turnover being watched', (s) => s.period === 3 && s.turnoverWatch !== null, 80_000],
    ['mid-hold (a spot target issued under 0.2 s ago)', (s) => s.plans.some((p, i) => s.skaters[i]!.onIce && p.follow === 'spot' && s.tick - p.targetTick > 0 && s.tick - p.targetTick < 6), 20_000],
    // Task 10: mid-engagement, inside position taken, a draw or more in.
    ['mid-engagement', (s) => s.engagements.some((e) => s.tick - e.sinceTick > 15 && e.inside !== null), 25_000],
    ['with a phase change pending', (s) => s.teamPhase.home.pending !== null || s.teamPhase.away.pending !== null, 50_000],
    // Task 13b: a hard clear on its way, an opponent already passed by (his try is spent).
    ['with a hard clear on its way', (s) => s.hardClear !== null && s.hardClear.tried.length > 0, 20_000],
    // Contact and flow, Task 4: a man down (downT is a reading of his balance), and one staggered on his feet.
    ['while a man is down', (s) => s.skaters.some((k) => k.downT > 0), 0],
    ['while a man is staggered (on his feet, short of balance)', (s) => s.bodies.some((b, i) => s.skaters[i]!.onIce && b.legs === 'stumble' && b.bal > 0.1), 0],
    ['mid-contact', (s) => s.contacts.some((c) => c.lastTick === s.tick), 0],
    // Task 7: mid sustained contact, one man out-pushed (his balance not coming back) for over 10 ticks.
    ['mid sustained contact, a man out-pushed', (s) => s.contacts.some((c) => c.lastTick === s.tick && c.push !== 0 && s.tick - c.sinceTick > 10), 0],
    // Task 6: a carrier whose grip a contact has cut, and a puck just stripped in contact (its takeaway watch open).
    ['with a grip half drained', (s) => s.carrierId !== null && s.bodies[s.skaters.findIndex((k) => k.id === s.carrierId)]!.grip < 0.6, 0],
    ['with a puck just stripped in contact', (s) => s.strip !== null && s.carrierId === null, 0],
    // Task 8: a hitter finishing his check (state.checks), the contact not yet made.
    ['while a check is being finished', (s) => s.checks.length > 0, 0],
    ['mid-possession (a carrier plan with a seed, decided 1 to 4 ticks ago)', (s) => s.carrierPlan !== null && s.carrierPlan.seed !== undefined && s.tick - s.carrierPlan.tick >= 1 && s.tick - s.carrierPlan.tick <= 4, 30_000],
  ];
  for (const [name, when, from, seed = 11] of cases) {
    it(`restored ${name}, it plays out exactly as the straight run`, () => {
      const g = createGame(setup(seed));
      const straight = straightOf(seed);
      const k = stepUntil(g, from, when);
      const snap = snapshot(g);
      const resumed = restoreGame(setup(seed), snap.state, snap.events);
      expect(resumed.state.tick).toBe(k);
      expect(resumed.drainEvents()).toEqual([]); // events before the snapshot are not handed out again
      expect(finish(resumed)).toEqual(straight);
      expect(finish(g)).toEqual(straight); // the original, which the snapshot shares nothing with, is unaffected
    }, GAME_TIMEOUT);
  }
  it('the snapshot holds everything: the random stream and time on ice are in the state', () => {
    const g = createGame(setup());
    stepUntil(g, 5_000, () => true);
    expect(g.state.rng).toHaveLength(4);
    expect(g.state.skaters.every((s) => Number.isInteger(s.toiTicks))).toBe(true);
    expect(g.state.skaters.some((s) => s.toiTicks > 0)).toBe(true);
  }, GAME_TIMEOUT);
  it('a restored game rejects a state that does not belong to its setup', () => {
    const g = createGame(setup());
    g.step();
    const snap = snapshot(g);
    expect(() => restoreGame(gameSetup(12), snap.state, snap.events)).toThrow(/state/);
  });
  // Contact and flow, Task 3: bodies, contacts and checks.
  it('a snapshot from before bodies existed still restores, with fresh bodies', () => {
    const g = createGame(gameSetup(1));
    for (let i = 0; i < 600; i++) g.step();
    const snap = snapshot(g);
    const st = snap.state as Partial<GameState>;
    delete st.bodies; delete st.contacts; delete st.checks; delete st.strip;
    const r = restoreGame(gameSetup(1), snap.state, snap.events);
    expect(r.state.bodies.length).toBe(r.state.skaters.length);
    for (const b of r.state.bodies) expect(b).toEqual({ bal: 1, spin: 0, wind: 1, jolt: { x: 0, y: 0 }, grip: 1, legs: 'glide' });
    expect(r.state.contacts).toEqual([]);
    expect(r.state.checks).toEqual([]);
    expect(r.state.strip).toBeNull();
  });
  it('a snapshot whose contacts have no pushes (from before Task 7) restores them as 0', () => {
    const g = createGame(gameSetup(1));
    let k = 0;
    while (!g.state.contacts.some((c) => c.lastTick === g.state.tick) && k++ < 20_000) g.step();
    const snap = snapshot(g);
    expect(snap.state.contacts.length).toBeGreaterThan(0);
    for (const c of snap.state.contacts) { delete (c as Partial<Contact>).pushA; delete (c as Partial<Contact>).pushB; }
    const r = restoreGame(gameSetup(1), snap.state, snap.events);
    for (const c of r.state.contacts) { expect(c.pushA).toBe(0); expect(c.pushB).toBe(0); }
  });
  it('a snapshot whose bodies do not match its skaters is rejected', () => {
    const g = createGame(gameSetup(1));
    for (let i = 0; i < 600; i++) g.step();
    const snap = snapshot(g);
    snap.state.bodies.pop();
    expect(() => restoreGame(gameSetup(1), snap.state, snap.events)).toThrow(/bodies/);
  });
  // Task 3 review, Important: -0 in the body and contact state would not survive JSON, so a restored game would differ.
  it('a step leaves no -0 in bodies or contacts (JSON would turn it into +0)', () => {
    const g = createGame(gameSetup(1));
    for (let i = 0; i < 300; i++) g.step();
    const st = g.state;
    const b = st.bodies[0]!;
    b.spin = -0; b.jolt = { x: -0, y: -0 }; b.bal = -0; b.wind = 1; b.grip = 1;
    const am = (): ContactAmounts => ({ dvx: -0, dvy: -0, turn: -0, bal: -0, wind: -0, grip: -0 });
    const land = (): Landing => ({ front: -0, side: -0, back: -0, stickSide: false });
    const c: Contact = {
      a: st.skaters[0]!.id, b: st.skaters[6]!.id, driver: null, check: false, checker: null, n: { x: -0, y: -0 }, point: { x: -0, y: -0 },
      closing: -0, impulse: -0, boards: -0, margin: -0, landA: land(), landB: land(), amountsA: am(), amountsB: am(),
      fellA: false, fellB: false, puckLoose: false, sinceTick: st.tick, lastTick: st.tick, u: 0.5, p: 0.5, push: -0, pushA: -0, pushB: -0,
    };
    st.contacts.push(c);
    g.step();
    const negZero: string[] = [];
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'number') { if (Object.is(v, -0)) negZero.push(path); return; }
      if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    walk(g.state.bodies, 'bodies');
    walk(g.state.contacts, 'contacts');
    expect(negZero).toEqual([]);
  });
});

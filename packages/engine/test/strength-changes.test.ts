/**
 * Strength while men change (Task 2 fix round 1): a release or a penalty that lands while a change is under way, the
 * box over a real period end, a forced-penalty stress run, and the box rules the review asked to pin.
 */
import { describe, it, expect } from 'vitest';
import { wantedOnIce } from '../src/bench';
import { dropPuck } from '../src/faceoff';
import { createRng } from '../src/rng';
import { createGame, type Game } from '../src/game';
import { generateTeam } from '../src/roster-gen';
import { inBox, releaseOnGoal, sendToBox, skatersOf } from '../src/strength';
import { unitsFor } from '../src/units';
import type { GameSetup, GameState, PlayerDef, Side } from '../src/types';
import { def, gameSetup, stateWith } from './helpers';

const GAME_TIMEOUT = 60_000;
const SIDES = ['home', 'away'] as const;
const DT = 1 / 30;
const liveSeconds = (s: GameState): number => (s.period - 1) * 1200 + (1200 - s.clock);
const runClock = (s: GameState, seconds: number): void => { s.clock -= seconds; };
const onIceOf = (s: GameState, side: Side): string[] => s.skaters.filter((k) => k.onIce && k.side === side).map((k) => k.id);

/**
 * The longest a side may play live with fewer men on the ice than strengthOf gives it (s): a change sends its men off
 * first and the men coming on step on as each one is off, so a side is a man short only while the next man waits for a
 * clear door. Forced-penalty games of seeds 1-6 (two periods each) showed at most 2.7 s; before the fix it was 15 s.
 */
const SHORT_BOUND = 4;

/** Per-tick checks: no man in the box on the ice, no side over its count, no side under it for longer than SHORT_BOUND live. */
class Watch {
  short: Record<Side, number> = { home: 0, away: 0 };
  maxShort = 0;
  ticks = 0;
  check(s: GameState): void {
    this.ticks++;
    for (const side of SIDES) {
      const on = s.skaters.filter((k) => k.onIce && k.side === side);
      const n = skatersOf(s, side);
      for (const k of on) expect(inBox(s, k.id), `${k.id} on the ice from the box`).toBe(false);
      expect(on.length, `${side} over its count at ${s.period} ${s.clock.toFixed(2)}`).toBeLessThanOrEqual(n);
      expect(s.onIce[side].length).toBe(on.length);
      if (s.phase === 'live' && on.length < n) this.short[side] += DT;
      else if (s.phase === 'live') this.short[side] = 0;
      this.maxShort = Math.max(this.maxShort, this.short[side]);
      expect(this.short[side], `${side} a man short at ${s.period} ${s.clock.toFixed(2)}`).toBeLessThanOrEqual(SHORT_BOUND);
    }
  }
}

/** Steps `g` until `until` holds or `limit` ticks pass; checks every tick. Returns whether `until` held. */
function stepUntil(g: Game, w: Watch, until: (s: GameState) => boolean, limit: number): boolean {
  for (let i = 0; i < limit && !g.done; i++) {
    g.step();
    w.check(g.state);
    if (until(g.state)) return true;
  }
  return false;
}

/**
 * A game of `seed` with a penalty forced at every third faceoff (home and away in turn, a 4-minute one at every
 * seventh; never a fourth man in a side's box), checked every tick, until `stop`. With `wanted`, wantedOnIce is
 * checked to have each side's count every tick too.
 */
function forcedGame(seed: number, stop: (s: GameState) => boolean, wanted = false): { g: Game; w: Watch; pens: number; released: number } {
  const setup = gameSetup(seed);
  const g = createGame(setup);
  const s = g.state;
  const w = new Watch();
  let prev = s.phase, fo = 0, pens = 0, released = 0;
  while (!g.done && !stop(s)) {
    const before = s.box.home.length + s.box.away.length;
    g.step();
    if (s.box.home.length + s.box.away.length < before) released++;
    if (s.phase === 'faceoffSetup' && prev !== 'faceoffSetup' && ++fo % 3 === 0) {
      const side: Side = fo % 2 ? 'home' : 'away';
      const on = s.skaters.filter((k) => k.onIce && k.side === side);
      if (on.length > 0 && s.box[side].length < 3) { sendToBox(s, side, on[fo % on.length]!.id, 'tripping', fo % 7 === 0 ? 4 : 2); pens++; }
    }
    prev = s.phase;
    w.check(s);
    if (wanted) for (const side of SIDES) expect(wantedOnIce(s, setup, side).length).toBe(skatersOf(s, side));
  }
  return { g, w, pens, released };
}

describe('strength while men change', () => {
  it('a man released while a change towards the old, smaller deployment is under way stays on: his side has its 5', () => {
    // The review's case (seed 3, a penalty forced at every third faceoff): at 950.33 of the first period HBR-17's time
    // ends while a home forward change towards the 4-on-4 deployment is under way and home may not start another.
    const { g, w } = forcedGame(3, (st) => st.period === 1 && st.clock <= 950.4);
    const s = g.state;
    expect(inBox(s, 'HBR-17')).toBe(true);
    expect(s.bench.home.forwards.changing || s.bench.home.special.changing).toBe(true);
    expect(stepUntil(g, w, (st) => !inBox(st, 'HBR-17'), 30)).toBe(true);
    expect(skatersOf(s, 'home')).toBe(5);
    // 20 s of live clock on: home is never short for longer than SHORT_BOUND (it was for 15 s), never over.
    const until = liveSeconds(s) + 20;
    stepUntil(g, w, (st) => liveSeconds(st) >= until, 30 * 200);
    expect(w.maxShort).toBeLessThanOrEqual(SHORT_BOUND);
  }, GAME_TIMEOUT);

  for (const boxed of SIDES) {
    it(`a penalty to ${boxed} called at a stoppage while home's change is still under way and home may not change: nobody over, the change settles at the count`, () => {
      const setup = gameSetup(3);
      const g = createGame(setup);
      const s = g.state;
      const w = new Watch();
      // A stoppage during which home is in the middle of a change.
      const found = stepUntil(g, w, (st) => st.phase !== 'live' && st.bench.home.forwards.changing, 30 * 1200);
      expect(found).toBe(true);
      // (Both sides may be changing: the man may be on his way off.)
      const man = onIceOf(s, boxed)[0]!;
      sendToBox(s, boxed, man, 'holding', 2);
      s.noChange = 'home';
      expect(stepUntil(g, w, (st) => st.phase === 'live', 30 * 60)).toBe(true);
      // At the drop each side has exactly its count (the draw waits for changes: linedUp).
      expect(onIceOf(s, 'home').length).toBe(skatersOf(s, 'home'));
      expect(onIceOf(s, 'away').length).toBe(skatersOf(s, 'away'));
      const until = liveSeconds(s) + 20;
      stepUntil(g, w, (st) => liveSeconds(st) >= until, 30 * 200);
    }, GAME_TIMEOUT);
  }

  it('stress: penalties forced at every third faceoff (4-minute ones too), two periods of two seeds, checked every tick', () => {
    for (const seed of [3, 6]) {
      const { pens, released, w } = forcedGame(seed, (st) => st.period > 2, true);
      console.log(`stress seed ${seed}: ${pens} penalties, ${released} ended, longest a man short ${w.maxShort.toFixed(2)} s`);
      expect(pens).toBeGreaterThanOrEqual(8);
      expect(released).toBeGreaterThan(5);
    }
  }, 4 * GAME_TIMEOUT);

  it('a man in the box over a real period end: his time carries over and he comes out in the next period', () => {
    const setup = gameSetup(3);
    const g = createGame(setup);
    const s = g.state;
    const w = new Watch();
    // The first stoppage in the last 50 s of the first period.
    expect(stepUntil(g, w, (st) => st.period === 1 && st.clock < 50 && st.phase !== 'live', 30 * 2400)).toBe(true);
    const man = onIceOf(s, 'home')[0]!;
    const at = liveSeconds(s);
    sendToBox(s, 'home', man, 'tripping', 2);
    expect(s.box.home[0]!.endsAt).toBe(at + 120);
    expect(stepUntil(g, w, (st) => st.period === 2, 30 * 600)).toBe(true);
    expect(inBox(s, man)).toBe(true);
    expect(skatersOf(s, 'home')).toBe(4);
    expect(stepUntil(g, w, (st) => !inBox(st, man), 30 * 600)).toBe(true);
    expect(s.period).toBe(2);
    expect(liveSeconds(s)).toBeCloseTo(at + 120, 1);
    expect(liveSeconds(s) - 1200).toBeGreaterThan(70 - 1e-6);
  }, GAME_TIMEOUT);

  it('three skaters a side line up and the puck drops', () => {
    const setup = gameSetup(3);
    const g = createGame(setup);
    const s = g.state;
    for (const side of SIDES) {
      const [a, b] = onIceOf(s, side);
      sendToBox(s, side, a!, 'hooking', 2);
      sendToBox(s, side, b!, 'hooking', 2);
    }
    const w = new Watch();
    expect(stepUntil(g, w, (st) => st.phase === 'live', 30 * 60)).toBe(true);
    for (const side of SIDES) expect(onIceOf(s, side).length).toBe(3);
    const fo = g.result().events.filter((e) => e.type === 'faceoff');
    expect(fo.length).toBe(1);
    expect(fo[0]!.playerId).not.toBeNull();
  }, GAME_TIMEOUT);
});

describe('the draw with no centre on the ice', () => {
  it('dropPuck names the best faceoff man on the ice as the side\'s taker, win or lose', () => {
    let wins = 0, losses = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const st = stateWith({ carrier: null, puckX: 0 });
      const defs = new Map<string, PlayerDef>(st.skaters.map((k) => [k.id, def({ id: k.id, position: k.slot!, faceoffs: k.id === 'home-RD' ? 90 : 60 })]));
      const c = st.skaters.find((k) => k.id === 'home-C')!;
      c.onIce = false;
      c.slot = null;
      st.onIce.home = st.onIce.home.filter((id) => id !== 'home-C');
      const e = dropPuck(st, defs, createRng(seed));
      if (e.side === 'home') { expect(e.playerId).toBe('home-RD'); expect(e.otherId).toBe('away-C'); wins++; }
      else { expect(e.otherId).toBe('home-RD'); expect(e.playerId).toBe('away-C'); losses++; }
    }
    expect(wins).toBeGreaterThan(0);
    expect(losses).toBeGreaterThan(0);
  });
});

describe('the box rules the review pinned', () => {
  it('the waiting third penalty starts when a goal ends the first one early', () => {
    const g = createGame(gameSetup(3));
    const s = g.state;
    const home = onIceOf(s, 'home');
    sendToBox(s, 'home', home[0]!, 'tripping', 2);
    runClock(s, 10);
    sendToBox(s, 'home', home[1]!, 'holding', 2);
    runClock(s, 10);
    sendToBox(s, 'home', home[2]!, 'roughing', 2);
    runClock(s, 30);
    expect(releaseOnGoal(s, 'home')).toBe(home[0]);
    const third = s.box.home.find((e) => e.skaterId === home[2])!;
    expect(third.startsAt).toBe(50);
    expect(third.endsAt).toBe(170);
    expect(skatersOf(s, 'home')).toBe(3);
  });

  it('a goal ends the penalty that would expire first (least time left), not the first called', () => {
    // A double minor at 0 and another at 10. At 125 the first is in its second half (ends 240); the second's first half
    // ends at 130. The goal wipes the second's first half (it becomes 2:00 from now), not the first man's penalty.
    const g = createGame(gameSetup(3));
    const s = g.state;
    const home = onIceOf(s, 'home');
    sendToBox(s, 'home', home[0]!, 'highSticking', 4);
    runClock(s, 10);
    sendToBox(s, 'home', home[1]!, 'highSticking', 4);
    runClock(s, 115);
    expect(releaseOnGoal(s, 'home')).toBeNull();
    const a = s.box.home.find((e) => e.skaterId === home[0])!, b = s.box.home.find((e) => e.skaterId === home[1])!;
    expect(a.endsAt).toBe(240);
    expect(b.minutes).toBe(2);
    expect(b.endsAt).toBe(245);
    // Next goal at 130: the first man's penalty (ends 240) has less left than the second's (245): he comes out.
    runClock(s, 5);
    expect(releaseOnGoal(s, 'home')).toBe(home[0]);
    expect(inBox(s, home[1]!)).toBe(true);
  });

  it('a wiped first half does not make a double minor the last to go: with a minor running, the least time left goes first', () => {
    // Double minor A at 0, minor B at 50 (ends 170). Goal at 60: A's first half (ends 120) goes first: A now ends 180.
    // Goal at 100: B (170) before A (180).
    const g = createGame(gameSetup(3));
    const s = g.state;
    const home = onIceOf(s, 'home');
    sendToBox(s, 'home', home[0]!, 'highSticking', 4);
    runClock(s, 50);
    sendToBox(s, 'home', home[1]!, 'tripping', 2);
    runClock(s, 10);
    expect(releaseOnGoal(s, 'home')).toBeNull();
    expect(s.box.home.find((e) => e.skaterId === home[0])!.endsAt).toBe(180);
    runClock(s, 40);
    expect(releaseOnGoal(s, 'home')).toBe(home[1]);
  });

  it('with every free defenceman gone, a forward takes a defenceman\'s place: the lists still have the count (validation-minimum roster)', () => {
    const t = generateTeam(1, 'Harbour City', 'HBR');
    const min = { ...t, lines: { ...t.lines, forwards: t.lines.forwards.slice(0, 3), defence: t.lines.defence.slice(0, 2) } };
    const setup: GameSetup = { ...gameSetup(3), home: min };
    const g = createGame(setup);
    const s = g.state;
    const ds = min.lines.defence.flat();
    sendToBox(s, 'home', ds[0]!, 'hooking', 2);
    sendToBox(s, 'home', ds[1]!, 'hooking', 2);
    sendToBox(s, 'home', ds[2]!, 'hooking', 2);
    sendToBox(s, 'home', ds[3]!, 'hooking', 2);
    // Two running, two waiting: every defenceman is in the box.
    expect(skatersOf(s, 'home')).toBe(3);
    const want = wantedOnIce(s, setup, 'home');
    expect(want.length).toBe(3);
    expect(want.some((e) => inBox(s, e.id))).toBe(false);
    const w = new Watch();
    expect(stepUntil(g, w, (st) => st.phase === 'live', 30 * 60)).toBe(true);
    expect(onIceOf(s, 'home').length).toBe(3);
    // And with two defencemen in the box at 4-on-4 a pair is still found (the other pair).
    const g2 = createGame(setup);
    const s2 = g2.state;
    sendToBox(s2, 'home', ds[0]!, 'hooking', 2);
    sendToBox(s2, 'away', onIceOf(s2, 'away')[0]!, 'hooking', 2);
    runClock(s2, 1);
    sendToBox(s2, 'home', ds[1]!, 'hooking', 2);
    sendToBox(s2, 'away', onIceOf(s2, 'away')[0]!, 'hooking', 2);
    const want2 = wantedOnIce(s2, setup, 'home');
    expect(want2.length).toBe(3);
    expect(want2.filter((e) => ds.includes(e.id)).length).toBeGreaterThanOrEqual(1);
  });

  it('5-on-3: the power play sends its first unit whole and the kill is its first unit\'s best-placed forward and both defencemen', () => {
    const setup = gameSetup(3);
    const s = createGame(setup).state;
    const pp = unitsFor(setup.away).powerPlay[0]!;
    const pk = unitsFor(setup.home).penaltyKill[0]!;
    // Two home men not on the first kill unit go to the box.
    const out = setup.home.lines.forwards.flat().filter((id) => !pk.includes(id)).slice(0, 2);
    sendToBox(s, 'home', out[0]!, 'hooking', 2);
    sendToBox(s, 'home', out[1]!, 'tripping', 2);
    const away = wantedOnIce(s, setup, 'away');
    expect(away.map((e) => e.id).sort()).toEqual([...pp].sort());
    expect(away.map((e) => e.slot).sort()).toEqual(['C', 'LD', 'LW', 'RD', 'RW']);
    const home = wantedOnIce(s, setup, 'home');
    // The kill unit is two forwards then two defencemen: the second forward is left out.
    expect(home.map((e) => e.id).sort()).toEqual([pk[0]!, pk[2]!, pk[3]!].sort());
    expect(home.find((e) => e.id === pk[0])!.slot).toBe('C');
  });
});


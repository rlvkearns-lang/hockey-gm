import { describe, it, expect, vi, afterEach } from 'vitest';
import { wantedOnIce } from '../src/bench';
import { drawChance } from '../src/faceoff';
import { createGame, restoreGame, type Game } from '../src/game';
import { boxTick, inBox, releaseOnGoal, sendToBox, situationOf, strengthOf } from '../src/strength';
import type { GameEvent, GameState, PlayerDef, Side } from '../src/types';
import { def, gameSetup, stateWith } from './helpers';

// TUNING is frozen; this gives the tests a mutable penalties block, so a scene test can run without penalties (T4.1).
vi.mock('../src/tuning', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/tuning')>();
  return { ...m, TUNING: { ...m.TUNING, penalties: { ...m.TUNING.penalties } } };
});
import { TUNING } from '../src/tuning';
const PEN = TUNING.penalties as { strictness: number };
const STRICT = TUNING.penalties.strictness;
afterEach(() => { PEN.strictness = STRICT; });

const GAME_TIMEOUT = 60_000;
/** Live game seconds since the opening faceoff (the box clock). */
const liveSeconds = (s: GameState): number => (s.period - 1) * 1200 + (1200 - s.clock);
/** Runs the box clock on by `seconds` of live time (as play would, without playing). */
const runClock = (s: GameState, seconds: number): void => { s.clock -= seconds; };
const onIceOf = (s: GameState, side: Side): string[] => s.skaters.filter((k) => k.onIce && k.side === side).map((k) => k.id);
/** A new game at its opening faceoff and the ids of its home skaters on the ice. */
function opening(seed = 3): { g: Game; home: string[] } {
  const g = createGame(gameSetup(seed));
  return { g, home: onIceOf(g.state, 'home') };
}

describe('strength and the box', () => {
  it('a home man in the box: 4 v 5, home short-handed, away on the power play; he is off the ice at once', () => {
    const { g, home } = opening();
    const s = g.state;
    expect(strengthOf(s)).toEqual({ home: { skaters: 5, goalie: true }, away: { skaters: 5, goalie: true } });
    expect(situationOf(s, 'home')).toBe('even');
    sendToBox(s, 'home', home[0]!, 'tripping', 2);
    expect(strengthOf(s)).toEqual({ home: { skaters: 4, goalie: true }, away: { skaters: 5, goalie: true } });
    expect(situationOf(s, 'home')).toBe('shortHanded');
    expect(situationOf(s, 'away')).toBe('powerPlay');
    expect(inBox(s, home[0]!)).toBe(true);
    expect(inBox(s, home[1]!)).toBe(false);
    const him = s.skaters.find((k) => k.id === home[0])!;
    expect(him.onIce).toBe(false);
    expect(him.slot).toBeNull();
    expect(s.onIce.home).not.toContain(home[0]);
    expect(s.box.home).toEqual([{ skaterId: home[0], call: 'tripping', minutes: 2, startsAt: 0, endsAt: 120 }]);
  });

  it('one man each side is 4-on-4, even', () => {
    const { g, home } = opening();
    const s = g.state;
    sendToBox(s, 'home', home[0]!, 'hooking', 2);
    sendToBox(s, 'away', onIceOf(s, 'away')[0]!, 'slashing', 2);
    expect(strengthOf(s).home.skaters).toBe(4);
    expect(strengthOf(s).away.skaters).toBe(4);
    expect(situationOf(s, 'home')).toBe('even');
    expect(situationOf(s, 'away')).toBe('even');
  });

  it('a third concurrent penalty leaves 3 skaters and waits (startsAt null), then starts when the first ends', () => {
    const { g, home } = opening();
    const s = g.state;
    sendToBox(s, 'home', home[0]!, 'tripping', 2);
    runClock(s, 10);
    sendToBox(s, 'home', home[1]!, 'holding', 2);
    runClock(s, 10);
    sendToBox(s, 'home', home[2]!, 'roughing', 2);
    expect(strengthOf(s).home.skaters).toBe(3);
    const third = s.box.home[2]!;
    expect(third.skaterId).toBe(home[2]);
    expect(third.startsAt).toBeNull();
    expect(third.endsAt).toBeNull();
    // Nobody is out before the first one's time is up.
    runClock(s, 99);
    expect(boxTick(s)).toEqual([]);
    expect(s.box.home[2]!.startsAt).toBeNull();
    runClock(s, 1.5);
    expect(boxTick(s)).toEqual([home[0]]);
    expect(inBox(s, home[0]!)).toBe(false);
    const started = s.box.home.find((e) => e.skaterId === home[2])!;
    expect(started.startsAt).toBe(120);
    expect(started.endsAt).toBe(240);
    expect(strengthOf(s).home.skaters).toBe(3);
  });

  it('releaseOnGoal releases the oldest running minor of the short-handed side, and nobody at even strength', () => {
    const { g, home } = opening();
    const s = g.state;
    expect(releaseOnGoal(s, 'home')).toBeNull();
    sendToBox(s, 'home', home[0]!, 'tripping', 2);
    runClock(s, 5);
    sendToBox(s, 'home', home[1]!, 'hooking', 2);
    // Scored against the side with the man advantage: nobody comes out.
    expect(releaseOnGoal(s, 'away')).toBeNull();
    expect(releaseOnGoal(s, 'home')).toBe(home[0]);
    expect(inBox(s, home[0]!)).toBe(false);
    expect(inBox(s, home[1]!)).toBe(true);
    // 4-on-4: a goal releases nobody.
    sendToBox(s, 'away', onIceOf(s, 'away')[0]!, 'slashing', 2);
    expect(releaseOnGoal(s, 'home')).toBeNull();
    expect(inBox(s, home[1]!)).toBe(true);
  });

  it('a 4-minute entry released on a goal in its first two minutes keeps exactly 2:00; in its last two, it ends', () => {
    const { g, home } = opening();
    const s = g.state;
    sendToBox(s, 'home', home[0]!, 'highSticking', 4);
    expect(s.box.home[0]!.endsAt).toBe(240);
    runClock(s, 30);
    expect(releaseOnGoal(s, 'home')).toBeNull();
    const e = s.box.home[0]!;
    expect(e.endsAt! - liveSeconds(s)).toBe(120);
    runClock(s, 60);
    // Now in the second minor: the next goal against releases him.
    expect(releaseOnGoal(s, 'home')).toBe(home[0]);
    expect(s.box.home).toEqual([]);
  });

  it('the box clock carries over the end of a period', () => {
    const { g, home } = opening();
    const s = g.state;
    runClock(s, 1150);
    sendToBox(s, 'home', home[0]!, 'tripping', 2);
    s.period = 2;
    s.clock = 1200 - 69;
    expect(boxTick(s)).toEqual([]);
    s.clock -= 1.5;
    expect(boxTick(s)).toEqual([home[0]]);
  });

  it('with no centre on the ice the best faceoff rating on the ice takes the draw', () => {
    const st = stateWith({ carrier: null, puckX: 0 });
    const defs = new Map<string, PlayerDef>(st.skaters.map((k) => [k.id, def({ id: k.id, position: k.slot!, faceoffs: k.id === 'home-LW' ? 95 : 70 })]));
    const even = drawChance(st, defs);
    const c = st.skaters.find((k) => k.id === 'home-C')!;
    c.onIce = false;
    c.slot = null;
    st.onIce.home = st.onIce.home.filter((id) => id !== 'home-C');
    // The 95 winger takes it: better than the 70 centre did (a fixed 50 would have been worse).
    expect(drawChance(st, defs)).toBeGreaterThan(even);
  });
});

describe('who should be on now (wantedOnIce)', () => {
  const slots = (s: GameState, setup: ReturnType<typeof gameSetup>, side: Side): string[] => wantedOnIce(s, setup, side).map((w) => w.slot).sort();
  it('5-on-5: the current line and pair as before', () => {
    const setup = gameSetup(3);
    const s = createGame(setup).state;
    const [lw, c, rw] = setup.home.lines.forwards[0]!, [ld, rd] = setup.home.lines.defence[0]!;
    expect(wantedOnIce(s, setup, 'home')).toEqual([{ slot: 'LW', id: lw }, { slot: 'C', id: c }, { slot: 'RW', id: rw }, { slot: 'LD', id: ld }, { slot: 'RD', id: rd }]);
  });
  it('4-on-4: two forwards (a centre among them) and a pair; a defenceman in the box is replaced by another', () => {
    const setup = gameSetup(3);
    const s = createGame(setup).state;
    const homeD = setup.home.lines.defence[0]![0];
    sendToBox(s, 'home', homeD, 'hooking', 2);
    sendToBox(s, 'away', setup.away.lines.forwards[0]![1], 'hooking', 2);
    expect(slots(s, setup, 'home')).toEqual(['C', 'LD', 'LW', 'RD']);
    // Away's centre is in the box: his slot is the one left empty and the left wing takes the draw in the centre's slot.
    expect(slots(s, setup, 'away')).toEqual(['C', 'LD', 'RD', 'RW']);
    expect(wantedOnIce(s, setup, 'away').find((w) => w.slot === 'C')!.id).toBe(setup.away.lines.forwards[0]![0]);
    const home = wantedOnIce(s, setup, 'home');
    expect(home.some((w) => w.id === homeD)).toBe(false);
    const ds = new Set(setup.home.lines.defence.flat());
    expect(home.filter((w) => ds.has(w.id)).length).toBe(2);
  });
  it('5-on-3: the kill is a forward and two defencemen, the power play five', () => {
    const setup = gameSetup(3);
    const s = createGame(setup).state;
    sendToBox(s, 'home', setup.home.lines.forwards[0]![0], 'hooking', 2);
    sendToBox(s, 'home', setup.home.lines.forwards[0]![1], 'tripping', 2);
    expect(slots(s, setup, 'home')).toEqual(['C', 'LD', 'RD']);
    expect(slots(s, setup, 'away')).toEqual(['C', 'LD', 'LW', 'RD', 'RW']);
    // The kill: one forward (in the centre's slot) and two defencemen; nobody from the box. (strength-changes.test.ts
    // checks the men are the first units'.)
    const home = wantedOnIce(s, setup, 'home');
    const ds = new Set(setup.home.lines.defence.flat());
    expect(home.filter((w) => ds.has(w.id)).map((w) => w.slot).sort()).toEqual(['LD', 'RD']);
    expect(home.some((w) => inBox(s, w.id))).toBe(false);
  });
  it('3-on-3: a trio of two forwards and a defenceman', () => {
    const setup = gameSetup(3);
    const s = createGame(setup).state;
    for (const side of ['home', 'away'] as const) {
      sendToBox(s, side, setup[side].lines.forwards[3]![0], 'hooking', 2);
      sendToBox(s, side, setup[side].lines.forwards[3]![1], 'hooking', 2);
    }
    expect(slots(s, setup, 'home')).toEqual(['C', 'LD', 'LW']);
    expect(slots(s, setup, 'away')).toEqual(['C', 'LD', 'LW']);
  });
});

/** A game with a home man (the first on the ice) sent to the box at the opening faceoff. */
function penaltyGame(seed = 3): { g: Game; boxed: string; setup: ReturnType<typeof gameSetup> } {
  const setup = gameSetup(seed);
  const g = createGame(setup);
  const boxed = onIceOf(g.state, 'home')[0]!;
  sendToBox(g.state, 'home', boxed, 'tripping', 2);
  return { g, boxed, setup };
}

const changing = (s: GameState, side: Side): boolean => {
  const b = s.bench[side];
  return b.forwards.changing || b.defence.changing || b.special.changing;
};

describe('a game with a man in the box', () => {
  it('his side has 4 skaters for the 120 s of live clock, he is never on, then he steps on within 5 s and the side is back to 5', () => {
    // It forces its own penalty: a real one on top would change the scene it was written against (T4.1).
    PEN.strictness = 0;
    const { g, boxed, setup } = penaltyGame();
    const s = g.state;
    let checked = 0;
    for (;;) {
      g.step();
      // (The tick that runs the clock to 2:00 lets him out: it is the release, checked below.)
      if (liveSeconds(s) >= 120 - 1e-6) break;
      expect(s.skaters.find((k) => k.id === boxed)!.onIce).toBe(false);
      for (const side of ['home', 'away'] as const) {
        const want = wantedOnIce(s, setup, side);
        expect(want.length).toBe(strengthOf(s)[side].skaters);
        expect(want.some((w) => inBox(s, w.id))).toBe(false);
      }
      const n = onIceOf(s, 'home').length;
      expect(n).toBeLessThanOrEqual(4);
      expect(onIceOf(s, 'away').length).toBeLessThanOrEqual(5);
      if (s.phase === 'live' && !changing(s, 'home')) { expect(n).toBe(4); checked++; }
    }
    expect(checked).toBeGreaterThan(3000);
    const released = liveSeconds(s);
    let back = -1;
    for (;;) {
      if (s.skaters.find((k) => k.id === boxed)!.onIce && onIceOf(s, 'home').length === 5) { back = liveSeconds(s); break; }
      if (liveSeconds(s) >= released + 5) break;
      g.step();
    }
    expect(back).toBeGreaterThanOrEqual(0);
    expect(s.box.home).toEqual([]);
  }, GAME_TIMEOUT);

  it('the side short-handed lines up four for the draw after the call, with a centre', () => {
    const { g } = penaltyGame();
    const s = g.state;
    while (s.phase !== 'live') g.step();
    const home = s.skaters.filter((k) => k.onIce && k.side === 'home');
    expect(home.length).toBe(4);
    expect(home.some((k) => k.slot === 'C')).toBe(true);
    expect(s.skaters.filter((k) => k.onIce && k.side === 'away').length).toBe(5);
  }, GAME_TIMEOUT);

  it('save and load mid-penalty resumes to the same log', () => {
    // It forces its own penalty: a real one on top would change the scene it was written against (T4.1).
    PEN.strictness = 0;
    const straight = penaltyGame();
    while (!straight.g.done) straight.g.step();
    const all = straight.g.result().events;
    const half = penaltyGame();
    while (liveSeconds(half.g.state) < 60) half.g.step();
    expect(half.g.state.box.home.length).toBe(1);
    const snap = JSON.parse(JSON.stringify({ state: half.g.state, events: half.g.result().events })) as { state: GameState; events: GameEvent[] };
    const resumed = restoreGame(half.setup, snap.state, snap.events);
    while (!resumed.done) resumed.step();
    expect(JSON.stringify(resumed.result().events)).toBe(JSON.stringify(all));
  }, 2 * GAME_TIMEOUT);
});

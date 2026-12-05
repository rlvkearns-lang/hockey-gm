/**
 * Penalties out of real actions (penalties round, Task 4): foulChance, the foul and its call, the box released by a
 * goal, no icing short-handed, delay of game, and the referee who calls nothing at strictness 0.
 *
 * TUNING is frozen; this file mocks the tuning module so that TUNING.penalties is a plain copy its tests may change
 * (every other value is the real one). Each test that changes it puts it back.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';

vi.mock('../src/tuning', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/tuning')>();
  return { ...m, TUNING: { ...m.TUNING, penalties: { ...m.TUNING.penalties } } };
});

import { TUNING } from '../src/tuning';
import { createGame } from '../src/game';
import { BEHIND_SQUARE, reachedFromBehind } from '../src/contests/poke-check';
import { recordTouch } from '../src/actions';
import { callFor, foulChance, tryFoul } from '../src/penalties';
import { callFoul, puckOutOfPlay } from '../src/referee';
import { createRng } from '../src/rng';
import { FACEOFF_DOTS } from '../src/rink';
import { inBox, pullGoalie, sendToBox, situationOf } from '../src/strength';
import { scoreFacedShot } from '../src/goalie';
import { hardClearOutlook, listOptions } from '../src/options';
import type { GameEvent, GameState, PenaltyCall, Side } from '../src/types';
import { goldenRun, GOLDEN_SEEDS, type Golden } from './golden';
import { def, defs, gameSetup, icingAfter, letGo, live, place, skater, stateWith } from './helpers';

const PEN = TUNING.penalties as { strictness: number };
const STRICT = TUNING.penalties.strictness;
afterEach(() => { PEN.strictness = STRICT; });

const ctx0 = { energy: 1, beaten: 0, ownNetThreat: 0 };
type Slot = Parameters<typeof skater>[2];
const box2 = (st: GameState, side: Side, slot: Slot): void => sendToBox(st, side, skater(st, side, slot).id, 'tripping', 2);

describe('foulChance', () => {
  it('falls as discipline rises, for every source', () => {
    for (const source of ['pokeBeaten', 'pokeBehind', 'stickLift', 'hitBoards', 'hitLate', 'hitHigh', 'pin', 'netFront'] as const) {
      const at = (discipline: number): number => foulChance(source, def({ discipline }), ctx0);
      expect(at(30)).toBeGreaterThan(at(50));
      expect(at(50)).toBeGreaterThan(at(70));
      expect(at(70)).toBeGreaterThan(at(90));
      expect(at(90)).toBeGreaterThan(0);
    }
  });

  it('is 0 at strictness 0, for every man and every moment', () => {
    PEN.strictness = 0;
    for (const source of ['pokeBeaten', 'hitBoards', 'pin'] as const) {
      expect(foulChance(source, def({ discipline: 10, aggression: 99 }), { energy: 0.2, beaten: 1, ownNetThreat: 1 })).toBe(0);
    }
  });

  it('rises with aggression on a hit, not on a poke; with tiredness, with being beaten, and near his own net for a man short of poise', () => {
    expect(foulChance('hitBoards', def({ aggression: 90 }), ctx0)).toBeGreaterThan(foulChance('hitBoards', def({ aggression: 50 }), ctx0));
    expect(foulChance('pokeBeaten', def({ aggression: 90 }), ctx0)).toBe(foulChance('pokeBeaten', def({ aggression: 50 }), ctx0));
    const d = def({});
    expect(foulChance('pin', d, { ...ctx0, energy: 0.5 })).toBeGreaterThan(foulChance('pin', d, ctx0));
    expect(foulChance('pin', d, { ...ctx0, beaten: 1 })).toBeGreaterThan(foulChance('pin', d, ctx0));
    expect(foulChance('pin', def({ poise: 40 }), { ...ctx0, ownNetThreat: 1 })).toBeGreaterThan(foulChance('pin', def({ poise: 90 }), { ...ctx0, ownNetThreat: 1 }));
  });

  it('callFor gives only the calls a source carries, a high stick sometimes as a double minor', () => {
    const rng = createRng(5);
    const seen = new Map<PenaltyCall, number>();
    let fours = 0;
    for (let i = 0; i < 4000; i++) {
      const c = callFor('stickLift', rng);
      seen.set(c.call, (seen.get(c.call) ?? 0) + 1);
      if (c.minutes === 4) { expect(c.call).toBe('highSticking'); fours++; }
    }
    expect([...seen.keys()].sort()).toEqual(['highSticking', 'hooking', 'slashing']);
    expect(fours).toBeGreaterThan(0);
    expect(fours).toBeLessThan(seen.get('highSticking')!);
    for (let i = 0; i < 200; i++) expect(callFor('hitBoards', rng)).toEqual({ call: 'boarding', minutes: 2 });
  });
});

describe('a poke check that misses', () => {
  it('a poke check resolved as beaten from behind fouls more often than a square one (2,000 draws each)', () => {
    const st = live({ carrier: 'home:RW', carrierX: 0 });
    const carrier = skater(st, 'home', 'RW'), checker = skater(st, 'away', 'C');
    const ci = st.skaters.indexOf(checker), ki = st.skaters.indexOf(carrier);
    const fouls = (x: number): number => {
      place(st, 'away:C', x, carrier.pos.y);
      const behind = reachedFromBehind(checker, carrier);
      const rng = createRng(11);
      let n = 0;
      for (let i = 0; i < 2000; i++) {
        st.foul = null;
        if (tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, behind)) n++;
      }
      return n;
    };
    // The carrier faces +x: a checker at +x 1.4 m is square in front of him, at -x 1.4 m straight behind.
    place(st, 'away:C', carrier.pos.x - 1.4, carrier.pos.y);
    expect(reachedFromBehind(checker, carrier)).toBeGreaterThan(BEHIND_SQUARE);
    const behind = fouls(carrier.pos.x - 1.4), square = fouls(carrier.pos.x + 1.4);
    console.log(`pokeBeaten fouls in 2,000: from behind ${behind}, square ${square}`);
    expect(square).toBeGreaterThan(0);
    expect(behind).toBeGreaterThan(square * 1.5);
  });

  it('nothing is drawn at strictness 0 (the random stream is untouched), nor during a stoppage', () => {
    const st = live({ carrier: 'home:RW', carrierX: 0 });
    const ci = st.skaters.indexOf(skater(st, 'away', 'C')), ki = st.skaters.indexOf(skater(st, 'home', 'RW'));
    PEN.strictness = 0;
    const rng = createRng(3), ref = createRng(3);
    for (let i = 0; i < 50; i++) expect(tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, 1)).toBe(false);
    expect(rng.next()).toBe(ref.next());
    PEN.strictness = STRICT;
    st.phase = 'stopped';
    for (let i = 0; i < 50; i++) expect(tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, 1)).toBe(false);
    expect(rng.next()).toBe(ref.next());
  });

  it('tryFoul draws nothing and records nothing: a second foul in the tick, on a teammate, or by or on a man off the ice', () => {
    const st = live({ carrier: 'home:RW', carrierX: 0 });
    const idx = (side: Side, slot: Slot): number => st.skaters.indexOf(skater(st, side, slot));
    const ci = idx('away', 'C'), ki = idx('home', 'RW');
    const rng = createRng(3), ref = createRng(3);
    const untouched = (): void => { expect(rng.next()).toBe(ref.next()); };
    // A foul already seen this tick: no second one (one call per tick, the first stands).
    const first = { side: 'away' as Side, offender: 'x', victim: null, call: 'hooking' as PenaltyCall, minutes: 2 as const, source: 'pin' as const, pos: { x: 0, y: 0 } };
    st.foul = first;
    for (let i = 0; i < 50; i++) expect(tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, 1)).toBe(false);
    expect(st.foul).toBe(first);
    untouched();
    st.foul = null;
    // On a teammate.
    for (let i = 0; i < 50; i++) expect(tryFoul(st, defs, rng, 'pokeBeaten', idx('home', 'C'), ki, 1)).toBe(false);
    expect(st.foul).toBeNull();
    untouched();
    // By a man off the ice, and on a man off the ice.
    st.skaters[ci]!.onIce = false;
    for (let i = 0; i < 50; i++) expect(tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, 1)).toBe(false);
    st.skaters[ci]!.onIce = true;
    st.skaters[ki]!.onIce = false;
    for (let i = 0; i < 50; i++) expect(tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, 1)).toBe(false);
    expect(st.foul).toBeNull();
    untouched();
    // The same pair on the ice, nothing seen yet: it draws (and over 50 tries, fouls).
    st.skaters[ki]!.onIce = true;
    let fouled = false;
    for (let i = 0; i < 50 && !fouled; i++) { fouled = tryFoul(st, defs, rng, 'pokeBeaten', ci, ki, 1); }
    expect(fouled).toBe(true);
    const seen = (s2: GameState): GameState['foul'] => s2.foul; // (tryFoul set it: past the narrowing above)
    expect(seen(st)?.offender).toBe(st.skaters[ci]!.id);
  });
});

/** Steps `g` until an event of `type` comes out (at most `limit` ticks); returns it and the events of that step. */
function stepToEvent(g: ReturnType<typeof createGame>, type: GameEvent['type'], limit: number): { e: GameEvent | null; step: GameEvent[] } {
  for (let i = 0; i < limit && !g.done; i++) {
    g.step();
    const step = g.drainEvents();
    const e = step.find((x) => x.type === type);
    if (e) return { e, step };
  }
  return { e: null, step: [] };
}

describe('a foul in play', () => {
  it('gives a penalty event, the offender in the box, play stopped, the faceoff in his end', () => {
    const g = createGame(gameSetup(4));
    const s = g.state;
    const { e, step } = stepToEvent(g, 'penalty', 30 * 60 * 40);
    expect(e).not.toBeNull();
    const p = e as Extract<GameEvent, { type: 'penalty' }>;
    console.log(`first penalty, seed 4: ${p.detail.call} (${p.detail.source}) at ${p.period} ${p.clock.toFixed(1)}`);
    const side = p.side as Side;
    expect(p.playerId).toBe(p.detail.offender);
    expect(p.otherId).toBe(p.detail.victim);
    expect(inBox(s, p.detail.offender)).toBe(true);
    expect(s.skaters.find((k) => k.id === p.detail.offender)!.onIce).toBe(false);
    expect(s.phase).toBe('stopped');
    expect(situationOf(s, side)).toBe('shortHanded');
    // The faceoff at an end-zone dot in the offender's end.
    expect(FACEOFF_DOTS.end.some((d) => d.x === s.faceoffSpot.x && d.y === s.faceoffSpot.y)).toBe(true);
    expect(s.faceoffSpot.x * s.attackDir[side]).toBeLessThan(0);
    // Nothing else of the play goes on after the whistle in that step.
    expect(step.filter((x) => x.type === 'goal').length).toBe(0);
  }, 60_000);

  it('the referee calls a recorded foul at once: callFoul', () => {
    const st = live({ carrier: 'home:C', carrierX: 10 });
    const off = skater(st, 'away', 'LD');
    st.foul = { side: 'away', offender: off.id, victim: 'home-C', call: 'hooking', minutes: 2, source: 'pokeBehind', pos: { x: 10, y: 3 } };
    const e = callFoul(st)!;
    expect(e.type).toBe('penalty');
    expect(e.detail).toEqual({ offender: off.id, victim: 'home-C', call: 'hooking', minutes: 2, source: 'pokeBehind' });
    expect(st.foul).toBeNull();
    expect(st.phase).toBe('stopped');
    expect(inBox(st, off.id)).toBe(true);
    // Away defends +x (it attacks -x): the dot at +x on the side nearest y 3.
    expect(st.faceoffSpot.x).toBeGreaterThan(0);
    expect(st.faceoffSpot.y).toBeGreaterThan(0);
    expect(callFoul(st)).toBeNull();
  });

  it('a goal against the short-handed side emits penaltyEnd with reason goal and the man steps out', () => {
    // Home is kept a man short (a man sent to the box at every faceoff while its box is empty) until away scores with
    // the man advantage.
    const g = createGame(gameSetup(3));
    const s = g.state;
    PEN.strictness = 0; // only the forced penalties
    let prev = s.phase;
    for (let i = 0; i < 30 * 60 * 60 && !g.done; i++) {
      if (s.phase === 'faceoffSetup' && prev !== 'faceoffSetup' && s.box.home.length === 0) {
        sendToBox(s, 'home', s.onIce.home[0]!, 'tripping', 2);
      }
      prev = s.phase;
      const before = s.score.away;
      const boxed = s.box.home.map((b) => b.skaterId);
      const short = situationOf(s, 'home') === 'shortHanded';
      g.step();
      const ev = g.drainEvents();
      if (s.score.away === before || !short) continue;
      const end = ev.find((x) => x.type === 'penaltyEnd');
      expect(end).toBeDefined();
      const pe = end as Extract<GameEvent, { type: 'penaltyEnd' }>;
      expect(pe.detail.reason).toBe('goal');
      expect(boxed).toContain(pe.detail.skaterId);
      expect(inBox(s, pe.detail.skaterId)).toBe(false);
      expect(s.skaters.find((k) => k.id === pe.detail.skaterId)!.onIce).toBe(true);
      expect(situationOf(s, 'home')).toBe('even');
      return;
    }
    expect.fail('away never scored with the man advantage');
  }, 60_000);

  it('a penalty served emits penaltyEnd with reason served and he steps out of the box', () => {
    const g = createGame(gameSetup(5));
    const s = g.state;
    PEN.strictness = 0;
    const man = s.onIce.away[1]!;
    sendToBox(s, 'away', man, 'holding', 2);
    const { e } = stepToEvent(g, 'penaltyEnd', 30 * 60 * 10);
    expect(e).not.toBeNull();
    expect((e as Extract<GameEvent, { type: 'penaltyEnd' }>).detail).toEqual({ skaterId: man, reason: 'served' });
    expect(inBox(s, man)).toBe(false);
  }, 60_000);
});

describe('the box on a goal (goalie.ts scoreGoal)', () => {
  /** `side` scores now: a shot past the goalie (or into the empty net) put in as the engine does (scoreFacedShot). */
  const goalBy = (st: GameState, side: Side): GameEvent[] => {
    const out: GameEvent[] = [];
    st.shotInFlight = {
      shooterId: skater(st, side, 'C').id, side, from: { x: 0, y: 0 }, fromDist: 7, tick: st.tick, blockTried: [], shotType: 'wrist',
      tippedBy: null, tipTried: [], rebound: false, screened: false, faced: true, cross: { side: 0, height: 0 },
    };
    scoreFacedShot(st, out);
    expect(out.some((e) => e.type === 'goal')).toBe(true);
    return out;
  };
  const ends = (out: GameEvent[]): GameEvent[] => out.filter((e) => e.type === 'penaltyEnd');
  const fresh = (): GameState => live({ carrier: 'home:C', carrierX: 0 });
  const box = (st: GameState, side: Side, slot: Slot): string => { const id = skater(st, side, slot).id; sendToBox(st, side, id, 'tripping', 2); return id; };

  it('a goal against the short-handed side lets his man out (penaltyEnd goal)', () => {
    const st = fresh();
    const man = box(st, 'home', 'LW');
    const e = ends(goalBy(st, 'away'));
    expect(e.length).toBe(1);
    expect(e[0]!.detail).toEqual({ skaterId: man, reason: 'goal' });
    expect(inBox(st, man)).toBe(false);
  });

  it('no release on a short-handed goal: the side a man short scores, its man stays in', () => {
    const st = fresh();
    const man = box(st, 'home', 'LW');
    expect(ends(goalBy(st, 'home'))).toEqual([]);
    expect(inBox(st, man)).toBe(true);
  });

  it('no release at 4-on-4', () => {
    const st = fresh();
    const h = box(st, 'home', 'LW'), a = box(st, 'away', 'RW');
    expect(ends(goalBy(st, 'away'))).toEqual([]);
    expect(inBox(st, h) && inBox(st, a)).toBe(true);
  });

  it('no release on an empty-net goal against a side short only because its goalie is out', () => {
    // Home's goalie pulled, nobody in its box: the empty-net goal against it lets nobody out.
    let st = fresh();
    pullGoalie(st, 'home');
    expect(st.goalies.home.inNet).toBe(false);
    const out = goalBy(st, 'away');
    expect((out.find((e) => e.type === 'goal') as Extract<GameEvent, { type: 'goal' }>).detail.emptyNet).toBe(true);
    expect(ends(out)).toEqual([]);
    // Away a man short, home's goalie pulled for the extra man (6 on 4): away scores into the empty net short-handed;
    // its man stays in.
    st = fresh();
    const a = box(st, 'away', 'RW');
    pullGoalie(st, 'home');
    expect(ends(goalBy(st, 'away'))).toEqual([]);
    expect(inBox(st, a)).toBe(true);
    // Home a man short by the box and its goalie pulled too (5 skaters on each side): it is short-handed by the box, so the
    // empty-net goal against it lets its man out.
    st = fresh();
    const h = box(st, 'home', 'LW');
    pullGoalie(st, 'home');
    expect(ends(goalBy(st, 'away')).map((e) => e.detail)).toEqual([{ skaterId: h, reason: 'goal' }]);
  });
});

describe('short-handed and over the glass', () => {
  it('the hard clear is valued with no icing loss short-handed (the same clear at even strength risks one)', () => {
    PEN.strictness = 0; // no delay-of-game cost in either: only the icing term differs
    // Home LD pinned deep in his own corner with nobody open (hard-clear.test pinned(), a metre nearer the boards, so it
    // goes off the glass to the far end and may be iced).
    const st = stateWith({ carrier: 'home', puckX: -24, puckY: 10, carrierSlot: 'LD' });
    place(st, 'home:LD', -24, 10.6);
    place(st, 'away:C', -23.2, 11.6);
    place(st, 'home:RD', -24, -6); place(st, 'away:LW', -23, -5.6);
    place(st, 'home:C', -18, 2); place(st, 'away:RW', -17.2, 1.6);
    place(st, 'home:LW', -12, 11); place(st, 'away:LD', -11, 10.6);
    place(st, 'home:RW', -12, -10); place(st, 'away:RD', -11, -9.6);
    for (const k of st.skaters) if (k.side === 'home') k.energy = 0.85;
    const c = st.skaters.find((k) => k.id === st.carrierId)!;
    c.facing = 0;
    st.touches = { side: c.side, ids: [c.id], ticks: [st.tick - 60] };
    const me = defs.get(c.id)!;
    const value = (): number => listOptions(st, me, defs, []).find((o) => o.kind === 'hardClear')!.value;
    const ice = hardClearOutlook(st, c, me, defs).ice;
    const even = value();
    expect(ice).toBeGreaterThan(0.1);
    // Home's right defenceman, deep in his own end and no part of the race to the far end, goes to the box.
    box2(st, 'home', 'RD');
    expect(situationOf(st, 'home')).toBe('shortHanded');
    expect(hardClearOutlook(st, c, me, defs).ice).toBe(ice);
    const short = value();
    console.log(`hard clear value: even ${even.toFixed(4)}, short-handed ${short.toFixed(4)} (icing chance ${ice.toFixed(3)})`);
    expect(short).toBeGreaterThan(even);
  });

  /** Home's left defenceman clears it from x down the ice wide of the net (as shotFrom), with `before` done first. */
  const clearFrom = (x: number, before: (st: GameState) => void): GameState => {
    const st = live({ carrier: 'home:LD', carrierX: x });
    before(st);
    const p = st.puck.pos, tx = 27.13, ty = 6, l = Math.hypot(tx - p.x, ty - p.y);
    letGo(st, st.carrierId!, ((tx - p.x) / l) * 25, ((ty - p.y) / l) * 25, 0);
    return st;
  };
  const boxLW = (st: GameState): void => sendToBox(st, 'home', skater(st, 'home', 'LW').id, 'hooking', 2);

  it('a short-handed clear down the ice gives no icing event (the same clear at even strength does)', () => {
    expect(icingAfter(clearFrom(-5, () => {}))?.type).toBe('icing');
    const st = clearFrom(-5, boxLW);
    expect(situationOf(st, 'home')).toBe('shortHanded');
    expect(icingAfter(st)).toBeNull();
  });

  it('icing is judged by the strength at the clear: a minor that ends while the clear is in flight gives no icing', () => {
    const st = clearFrom(-5, boxLW);
    expect(st.icingWatch?.shortHanded).toBe(true);
    st.box.home.length = 0; // his minor is over before the puck reaches the far goal line
    expect(situationOf(st, 'home')).toBe('even');
    expect(icingAfter(st)).toBeNull();
  });

  it('a clear made at even strength is icing even if the side is short-handed when it crosses the line', () => {
    const st = clearFrom(-5, () => {});
    expect(st.icingWatch?.shortHanded).toBe(false);
    boxLW(st);
    expect(icingAfter(st)?.type).toBe('icing');
  });

  const overTheGlass = (x: number): GameState => {
    // Home's left defenceman (home defends -x) lets it go hard over the side glass from x.
    const st = live({ carrier: 'home:LD', carrierX: x });
    letGo(st, st.carrierId!, 0, 30, 12);
    return st;
  };

  it('an over-the-glass clear from the defensive zone gives delayOfGame: the man to the box, the faceoff in his end', () => {
    const st = overTheGlass(-20);
    const out = puckOutOfPlay(st, 'glass');
    expect(out.type).toBe('outOfPlay');
    expect(st.foul).not.toBeNull();
    const e = callFoul(st)!;
    expect(e.detail.call).toBe('delayOfGame');
    expect(e.detail.source).toBe('delayOfGame');
    expect(e.detail.victim).toBeNull();
    expect(e.side).toBe('home');
    expect(inBox(st, e.detail.offender)).toBe(true);
    expect(st.phase).toBe('stopped');
    expect(st.faceoffSpot.x).toBeLessThan(0);
  });

  it('no delay of game for a puck blocked or deflected on its way out: only one untouched from his own stick', () => {
    // An away shot from home's end, blocked at a home defenceman's stick as it leaves the blade (actions.ts: the puck
    // stays where it was let go, so where it was last played is in home's zone and home touched it last).
    let st = live({ carrier: 'away:C', carrierX: -20 });
    letGo(st, st.carrierId!, -10, 25, 10);
    const ld = skater(st, 'home', 'LD');
    st.lastTouch = { id: ld.id, side: 'home' };
    recordTouch(st, ld.id, 'home');
    puckOutOfPlay(st, 'glass');
    expect(st.foul).toBeNull();
    // Home's clear from its own end, deflected over the glass off a teammate's stick in that end.
    st = overTheGlass(-20);
    const lw = skater(st, 'home', 'LW');
    st.tick += 2;
    st.puck.pos = { x: -18, y: 8 };
    st.lastTouch = { id: lw.id, side: 'home' };
    recordTouch(st, lw.id, 'home');
    puckOutOfPlay(st, 'glass');
    expect(st.foul).toBeNull();
    // A body block of a home clear by a home man (it came off him): not from his stick either.
    st = overTheGlass(-20);
    st.tick += 1;
    const rd = skater(st, 'home', 'RD');
    st.lastTouch = { id: rd.id, side: 'home' };
    recordTouch(st, rd.id, 'home');
    puckOutOfPlay(st, 'glass');
    expect(st.foul).toBeNull();
  });

  it('no delay of game from the neutral zone, into the netting, or at strictness 0', () => {
    let st = overTheGlass(-5);
    puckOutOfPlay(st, 'glass');
    expect(st.foul).toBeNull();
    st = overTheGlass(-20);
    puckOutOfPlay(st, 'netting');
    expect(st.foul).toBeNull();
    PEN.strictness = 0;
    st = overTheGlass(-20);
    puckOutOfPlay(st, 'glass');
    expect(st.foul).toBeNull();
  });
});

/** The golden games' fingerprints committed before Task 4 (test/golden-expected.ts at 8c07ec8). */
const BEFORE_TASK_4: Record<number, Omit<Golden, 'roster'>> = {
  7: {
    ticks: ['1:76f794624cb4c58f', '10:fb4f0123010eb64c', '100:4c65595ba9dbb8c2', '1000:07660d07c6dd934c', '10000:551cd1211a00e5ee', '50000:1ec7eb8a93ffc02a', '100000:a54a9e01143148ee'],
    final: '4bbbf20b95a760a8', score: '4-4', events: 6509,
  },
  42: {
    ticks: ['1:9e7e4d9f66bc8f0e', '10:fb8b7268104d2f22', '100:1899fb48e633cdc4', '1000:4de53630c744d4c0', '10000:d678065830994938', '50000:a8c5dc8565b4d6df', '100000:a5b16882f2b147be'],
    final: 'bb8401428f213acb', score: '3-5', events: 6269,
  },
  123456: {
    ticks: ['1:7b9fd6b12cd1202f', '10:db78872a8d8b013c', '100:32f7f3c2c36b4a89', '1000:9afcac64d962e0a6', '10000:677b9bfd90b1db6c', '50000:7cc9f8d638561c18', '100000:d1e69188d87872ce'],
    final: 'c97ac11b461f8298', score: '3-4', events: 6571,
  },
};

describe('the referee who calls nothing', () => {
  for (const seed of GOLDEN_SEEDS) {
    it(`strictness 0: golden game ${seed} plays exactly as before Task 4 (positions every tick, score, events)`, () => {
      PEN.strictness = 0;
      const { roster: _r, ...got } = goldenRun(seed);
      expect(got).toEqual(BEFORE_TASK_4[seed]);
    }, 60_000);
  }
});

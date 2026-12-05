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
import { callFor, foulChance, tryFoul } from '../src/penalties';
import { callFoul, puckOutOfPlay } from '../src/referee';
import { createRng } from '../src/rng';
import { FACEOFF_DOTS } from '../src/rink';
import { inBox, sendToBox, situationOf } from '../src/strength';
import type { GameEvent, GameState, PenaltyCall, Side } from '../src/types';
import { goldenRun, GOLDEN_SEEDS, type Golden } from './golden';
import { def, defs, gameSetup, icingAfter, letGo, live, place, shotFrom, skater } from './helpers';

const PEN = TUNING.penalties as { strictness: number };
const STRICT = TUNING.penalties.strictness;
afterEach(() => { PEN.strictness = STRICT; });

const ctx0 = { energy: 1, beaten: 0, ownNetThreat: 0 };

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

describe('short-handed and over the glass', () => {
  it('a short-handed clear down the ice gives no icing event (the same clear at even strength does)', () => {
    expect(icingAfter(shotFrom(-5))?.type).toBe('icing');
    const st = shotFrom(-5);
    sendToBox(st, 'home', skater(st, 'home', 'LW').id, 'hooking', 2);
    expect(situationOf(st, 'home')).toBe('shortHanded');
    expect(icingAfter(st)).toBeNull();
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

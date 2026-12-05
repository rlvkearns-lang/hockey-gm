/**
 * The empty net (penalties round, Task 3; design section 7, "No goalie"): a goalie pulled for a sixth skater and put
 * back (strength.ts pullGoalie, returnGoalie), shots at an empty net (actions.ts executeShot, goalie.ts resolveOnNet)
 * and their value (options.ts, from shots.ts emptyNetShot: the function execution's spread and blocks come from).
 */
import { describe, it, expect } from 'vitest';
import { executeShot, shotTypeFor } from '../src/actions';
import { deploymentFor } from '../src/bench';
import { createGame, restoreGame, type Game } from '../src/game';
import { goalieOf, goalieTick } from '../src/goalie';
import { listOptions, readSituation, type Option } from '../src/options';
import { createRng } from '../src/rng';
import { blockChance, emptyNetShot, laneBlockChance, moveLoosePuck, trackShot } from '../src/shots';
import { facedAt, pullGoalie, returnGoalie, situationOf, strengthOf } from '../src/strength';
import { unitRating } from '../src/units';
import { RINK } from '../src/rink';
import type { GameEvent, GameState, PlayerDef, ShotType } from '../src/types';
import { def, defs, g, gameSetup, skater, stateWith } from './helpers';

const GAME_TIMEOUT = 60_000;
const GOAL = RINK.goalLineX;
const DT = 1 / 30;

/** Only these skaters stay on the ice (by side and slot, e.g. 'home:C'). */
function only(st: GameState, keep: string[]): void {
  for (const s of st.skaters) if (!keep.includes(`${s.side}:${s.slot}`)) s.onIce = false;
  st.onIce.home = st.skaters.filter((s) => s.onIce && s.side === 'home').map((s) => s.id);
  st.onIce.away = st.skaters.filter((s) => s.onIce && s.side === 'away').map((s) => s.id);
}

/** The puck's moves (tips, blocks, the goalie, the step, the net) until the shot has ended and play stopped or 3 s passed. */
function playShot(st: GameState, ds: Map<string, PlayerDef>, seed: number, type: ShotType = 'wrist', every?: (st: GameState) => void): GameEvent[] {
  const rng = createRng(seed);
  const out: GameEvent[] = [];
  executeShot(st, st.carrierId!, ds, rng, out, type);
  const prev = { x: 0, y: 0 };
  for (let t = 0; t < 150 && st.phase === 'live'; t++) {
    every?.(st);
    st.tick++;
    const { puckEvents, onNet } = moveLoosePuck(st, ds, rng, out, prev);
    if (!onNet) trackShot(st, puckEvents, out, ds, rng);
    if (st.shotInFlight === null && !onNet && out.some((e) => e.type === 'miss' || e.type === 'block' || e.type === 'post')) break;
  }
  return out;
}

/** The home C carrying at (x, y), alone on the ice (with `keep`), the away goalie pulled. */
function emptyNetState(x: number, y: number, keep: string[] = []): GameState {
  const st = stateWith({ carrier: 'home', puckX: x, puckY: y, carrierSlot: 'C' });
  only(st, ['home:C', ...keep]);
  const c = skater(st, 'home', 'C');
  c.pos = { x: x - 0.6, y };
  st.puck.pos = { x, y };
  pullGoalie(st, 'away');
  return st;
}

describe('a shot at an empty net', () => {
  it('a clean wrist shot from 20 m at the open net scores in at least 95 of 100 seeds, its goal marked emptyNet', () => {
    let goals = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const st = emptyNetState(GOAL - 20, 0);
      const ev = playShot(st, defs, seed);
      const goal = ev.find((e) => e.type === 'goal');
      if (goal === undefined || goal.type !== 'goal') continue;
      goals++;
      expect(goal.detail.emptyNet).toBe(true);
      // Nobody in the net: no goalie is charged with it, nor faced the shot.
      expect(goal.otherId).toBeNull();
      const shot = ev.find((e) => e.type === 'shot');
      expect(shot?.otherId).toBeNull();
      expect(ev.some((e) => e.type === 'save')).toBe(false);
    }
    console.log(`empty net from 20 m: ${goals} of 100`);
    expect(goals).toBeGreaterThanOrEqual(95);
  });

  it('a goal against a goalie in his net is marked emptyNet false', () => {
    const withGoalie = new Map(defs);
    withGoalie.set('away-G', { ...def({ id: 'away-G', position: 'G' }), goalie: g(40) });
    for (let seed = 1; seed <= 60; seed++) {
      const st = stateWith({ carrier: 'home', puckX: GOAL - 8, puckY: 1, carrierSlot: 'C' });
      only(st, ['home:C']);
      const goal = playShot(st, withGoalie, seed).find((e) => e.type === 'goal');
      if (goal !== undefined && goal.type === 'goal') { expect(goal.detail.emptyNet).toBe(false); expect(goal.otherId).toBe('away-G'); return; }
    }
    expect.fail('no goal in 60 seeds');
  });

  it('a defender standing in the lane blocks it as often as the lane function says (laneBlockChance, one try each)', () => {
    // The away LD stands 4 m in front of the shooter on his line to the net centre (clear of him by more than
    // TUNING.block.clearOfShooter, so his body gets its try in flight).
    const n = 600;
    let blocks = 0, expected = 0;
    const blocker = { ...def({ shotBlocking: 70 }), id: 'away-LD', position: 'LD' as const };
    const ds = new Map(defs);
    ds.set(blocker.id, blocker);
    for (let seed = 1; seed <= n; seed++) {
      const st = emptyNetState(GOAL - 20, 0, ['away:LD']);
      skater(st, 'away', 'LD').pos = { x: GOAL - 16, y: 0 };
      const c = skater(st, 'home', 'C');
      const look = emptyNetShot(st, c, ds.get(c.id)!, ds, 'wrist');
      if (seed === 1) {
        expected = look.block;
        // One standing defender on the line: his block chance, times the chance the shot's line passes his body.
        expect(look.block).toBeGreaterThan(0.9 * blockChance(blocker));
        expect(look.block).toBeLessThanOrEqual(blockChance(blocker) + 1e-12);
        expect(laneBlockChance(st, 'home', st.puck.pos, { x: GOAL, y: 0 }, look.sigma, ds, c.pos)).toBe(look.block);
      }
      if (playShot(st, ds, seed).some((e) => e.type === 'block')) blocks++;
    }
    const share = blocks / n;
    console.log(`lane block: ${share.toFixed(3)} of ${n}, the lane function ${expected.toFixed(3)}`);
    // Three standard errors of a share of 600.
    expect(Math.abs(share - expected)).toBeLessThan(3 * Math.sqrt((expected * (1 - expected)) / n));
  });

  it('the carrier\'s shot from his own half is valued above the same shot at a goalie, at the chance shot resolution plays', () => {
    // Home C with the puck at his own side of the red line; the away skaters along the far boards, out of his lane.
    const make = (pulled: boolean): GameState => {
      const st = stateWith({ carrier: 'home', puckX: -6, puckY: 3, carrierSlot: 'C' });
      let k = 0;
      for (const o of st.skaters) if (o.side === 'away') o.pos = { x: -2 + 6 * k++, y: -13 };
      if (pulled) pullGoalie(st, 'away');
      return st;
    };
    const at = (pulled: boolean): Extract<Option, { kind: 'shoot' }> | undefined => {
      const out: Option[] = [];
      listOptions(make(pulled), defs.get('home-C')!, defs, out);
      return out.find((o): o is Extract<Option, { kind: 'shoot' }> => o.kind === 'shoot');
    };
    const empty = at(true), guarded = at(false);
    expect(empty).toBeDefined();
    expect(empty!.value).toBeGreaterThan(guarded?.value ?? -Infinity);
    // The valuation's chance is execution's (shots.ts emptyNetShot, for the kind of shot he would take), not an estimate.
    const st = make(true);
    const c = skater(st, 'home', 'C');
    const me = defs.get(c.id)!;
    const kind = shotTypeFor(st, c, me.shoots, Math.hypot(GOAL - st.puck.pos.x, st.puck.pos.y), readSituation(st, c).pressure);
    const look = emptyNetShot(st, c, me, defs, kind);
    expect(empty!.chance).toBeCloseTo(look.chance, 12);
    expect(look.chance).toBeGreaterThan(0.5);
    console.log(`own half at an empty net: ${kind}, chance ${look.chance.toFixed(3)}, value ${empty!.value.toFixed(3)} (at a goalie: ${guarded === undefined ? 'no shot option' : guarded.value.toFixed(3)})`);
  });

  it('valued as it plays (fix round 1): the valued chance of a clean long shot is within 1 point of the share that scores (4,000 seeds each: wrist from 55 m, slap from 50 m)', () => {
    for (const [d, type] of [[55, 'wrist'], [50, 'slap']] as const) {
      const n = 4000;
      let goals = 0, chance = 0;
      for (let seed = 1; seed <= n; seed++) {
        const st = emptyNetState(GOAL - d, 0);
        if (seed === 1) { const c = skater(st, 'home', 'C'); chance = emptyNetShot(st, c, defs.get(c.id)!, defs, type).chance; }
        if (playShot(st, defs, seed, type).some((e) => e.type === 'goal')) goals++;
      }
      console.log(`${type} from ${d} m at an empty net: valued ${chance.toFixed(4)}, scored ${(goals / n).toFixed(4)}`);
      expect(Math.abs(goals / n - chance)).toBeLessThan(0.01);
    }
  });

  it('no shot at an empty net from behind his own goal line (fix round 1); from in front of it there is one', () => {
    const at = (x: number): Option[] => {
      const st = stateWith({ carrier: 'home', puckX: x, puckY: 2, carrierSlot: 'C' });
      for (const o of st.skaters) if (o.side === 'away') o.pos = { x: 10, y: -13 };
      pullGoalie(st, 'away');
      const out: Option[] = [];
      listOptions(st, defs.get('home-C')!, defs, out);
      return out;
    };
    expect(at(-GOAL - 1.5).some((o) => o.kind === 'shoot')).toBe(false);
    expect(at(-GOAL + 3).some((o) => o.kind === 'shoot')).toBe(true);
  });

  it('a goalie pulled while a shot he has faced is on its way in stays in for it (fix round 1): its goal is his, not an empty-net goal, and he goes out after it', () => {
    const withGoalie = new Map(defs);
    withGoalie.set('away-G', { ...def({ id: 'away-G', position: 'G' }), goalie: g(40) });
    withGoalie.set('home-G', { ...def({ id: 'home-G', position: 'G' }), goalie: g(40) });
    // (From 12 m a shot that beats him at his plane is still short of the line at the end of its tick about once in 20.)
    for (let seed = 1; seed <= 200; seed++) {
      const st = stateWith({ carrier: 'home', puckX: GOAL - 12, puckY: 1, carrierSlot: 'C' });
      only(st, ['home:C']);
      let pulledInWindow = false;
      const ev = playShot(st, withGoalie, seed, 'wrist', (x) => {
        if (!pulledInWindow && facedAt(x, 'away')) { pullGoalie(x, 'away'); pulledInWindow = true; expect(x.goalies.away.inNet).toBe(true); }
      });
      if (!pulledInWindow) continue;
      const goal = ev.find((e) => e.type === 'goal');
      expect(goal).toBeDefined();
      if (goal === undefined || goal.type !== 'goal') return;
      expect(goal.detail.emptyNet).toBe(false);
      expect(goal.otherId).toBe('away-G');
      expect(st.bench.away.goaliePulled).toBe(true);
      goalieTick(st, withGoalie, DT);
      expect(st.goalies.away.inNet).toBe(false);
      return;
    }
    expect.fail('no faced shot in 200 seeds');
  });
});

/** Steps `g` until `until` holds or `limit` ticks pass. */
function stepUntil(g: Game, until: (s: GameState) => boolean, limit: number): boolean {
  for (let i = 0; i < limit && !g.done; i++) { g.step(); if (until(g.state)) return true; }
  return false;
}
const onIceOf = (s: GameState, side: 'home' | 'away'): string[] => s.skaters.filter((k) => k.onIce && k.side === side).map((k) => k.id);

describe('the pulled goalie in a game', () => {
  it('pulled live: he skates to his bench, the sixth skater steps on in slot X (the best power-play forward off the line), and it is not a power play', () => {
    const setup = gameSetup(3);
    const g = createGame(setup);
    const s = g.state;
    expect(stepUntil(g, (st) => st.phase === 'live' && st.tick > 600, 30 * 600)).toBe(true);
    const line = onIceOf(s, 'away');
    pullGoalie(s, 'away');
    expect(goalieOf(s, 'away')).toBeNull();
    expect(strengthOf(s).away).toEqual({ skaters: 6, goalie: false });
    expect(situationOf(s, 'away')).toBe('even');
    expect(deploymentFor(s, 'away')).toBe('lines');
    expect(stepUntil(g, (st) => onIceOf(st, 'away').length === 6, 30 * 30)).toBe(true);
    const x = s.skaters.find((k) => k.side === 'away' && k.onIce && k.slot === 'X')!;
    expect(x).toBeDefined();
    // The goalie was at his bench door when the extra man stepped on.
    const door = { x: 7, y: -12.2 };
    expect(Math.hypot(s.goalies.away.pos.x - door.x, s.goalies.away.pos.y - door.y)).toBeLessThan(1.5 + 0.3);
    // The extra man: the best forward by the power-play rating who was not on the line on the ice.
    const byId = new Map(setup.away.players.map((p) => [p.id, p]));
    const best = setup.away.lines.forwards.flat().filter((id) => !line.includes(id))
      .sort((a, b) => unitRating(byId.get(b)!, 'powerPlay') - unitRating(byId.get(a)!, 'powerPlay'))[0];
    expect(x.id).toBe(best);
  }, GAME_TIMEOUT);

  it('returnGoalie: the extra man comes off, and the goalie is back in his crease before the next faceoff', () => {
    const g = createGame(gameSetup(3));
    const s = g.state;
    expect(stepUntil(g, (st) => st.phase === 'live' && st.tick > 600, 30 * 600)).toBe(true);
    pullGoalie(s, 'away');
    expect(stepUntil(g, (st) => onIceOf(st, 'away').length === 6, 30 * 30)).toBe(true);
    returnGoalie(s, 'away');
    let drop: GameEvent | undefined;
    const seen = g.result().events.length;
    expect(stepUntil(g, () => { drop = g.result().events.slice(seen).find((e) => e.type === 'faceoff'); return drop !== undefined; }, 30 * 600)).toBe(true);
    expect(goalieOf(s, 'away')).not.toBeNull();
    expect(strengthOf(s).away).toEqual({ skaters: 5, goalie: true });
    expect(onIceOf(s, 'away').length).toBe(5);
    expect(s.skaters.some((k) => k.onIce && k.slot === 'X')).toBe(false);
    const crease = { x: -s.attackDir.away * (GOAL - 0.9), y: 0 };
    expect(Math.hypot(s.goalies.away.pos.x - crease.x, s.goalies.away.pos.y - crease.y)).toBeLessThan(1);
  }, GAME_TIMEOUT);

  it('a game saved with the net empty resumes identically', () => {
    const setup = gameSetup(5);
    const g = createGame(setup);
    expect(stepUntil(g, (st) => st.phase === 'live' && st.tick > 900, 30 * 600)).toBe(true);
    pullGoalie(g.state, 'home');
    expect(stepUntil(g, (st) => st.goalies.home.inNet === false && onIceOf(st, 'home').length === 5 && st.tick % 7 === 0, 30 * 10)).toBe(true);
    const snap = JSON.parse(JSON.stringify({ state: g.state, events: g.result().events })) as { state: GameState; events: GameEvent[] };
    const r = restoreGame(setup, snap.state, snap.events);
    for (let i = 0; i < 30 * 90 && !g.done; i++) { g.step(); r.step(); }
    expect(JSON.stringify(r.state)).toBe(JSON.stringify(g.state));
    expect(JSON.stringify(r.result().events)).toBe(JSON.stringify(g.result().events));
    void DT;
  }, GAME_TIMEOUT);
});

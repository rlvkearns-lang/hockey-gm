import { describe, it, expect } from 'vitest';
import * as engine from '../src/index';
import { createGame } from '../src/game';
import { TUNING } from '../src/tuning';
import { RINK } from '../src/rink';
import type { Contact, ContestKind, ContestStages, GameEvent, GameResult, GameState } from '../src/types';
import { gameSetup, stateWith } from './helpers';
import { stopPlay } from '../src/faceoff';

const GAME_TIMEOUT = 30_000;

const STAGES: { [K in ContestKind]: ContestStages[K][] } = {
  hit: ['close', 'impact', 'recover'],
  pokeCheck: ['reach', 'resolve', 'beaten'],
  boardBattle: ['protect', 'arrive', 'pin', 'dig', 'resolve'],
  netFront: ['jostle', 'free', 'tied'],
  looseRace: ['race', 'resolve'],
};

/** One whole game, with the state after every step handed to `onState`. */
function play(seed: number, onState?: (s: GameState) => void): GameResult {
  const g = createGame(gameSetup(seed));
  while (!g.done) { g.step(); onState?.(g.state); }
  return g.result();
}

describe('the interface a viewer builds on', () => {
  it('exports a deliberate surface: the game functions, setup checks, rosters, types\' runtime parts, geometry, constants', () => {
    expect(Object.keys(engine).sort()).toEqual([
      'BADGES', 'BENCH_DOORS', 'BLADE', 'BOX_DOORS', 'BRAIN_INTERVAL_TICKS', 'DT', 'FACEOFF_DOTS', 'GOALIE_ATTRS', 'PERIODS', 'PERIOD_SECONDS', 'PLAYER_TYPES', 'RINK',
      'SKATER_ATTRS', 'STYLES', 'SetupError', 'accuracyFor', 'bodyRadius', 'clearPlayerCaches', 'createGame', 'generateTeam', 'inBox', 'powerFor', 'resolveTactics', 'restoreGame', 'simulateGame',
      'situationOf', 'strengthOf', 'styleLabel', 'styleOf', 'unitsFor', 'validateSetup', 'wantedOnIce', 'zoneOf',
    ]);
    // (Penalties round, Task 2: strength and the box, the special-teams units and who should be on now are read by a
    // viewer and the GM layer: BOX_DOORS, inBox, situationOf, strengthOf, unitsFor, wantedOnIce.)
    // (Final review M11: the shooting ratings of a kind of shot, for the tables page and the ratings import.)
    expect(engine.accuracyFor(engine.SKATER_ATTRS.reduce((a, k) => ({ ...a, [k]: 50 }), {} as engine.SkaterAttrs), 'slap')).toBe(50);
  });
  it('the tuning table is internal and frozen all the way down', () => {
    expect(Object.isFrozen(TUNING)).toBe(true);
    expect(Object.isFrozen(TUNING.goalie.save)).toBe(true);
    expect(Object.isFrozen(TUNING.shot.aimY)).toBe(true);
    expect(() => { (TUNING.brain as { maxShare: number }).maxShare = 1; }).toThrow();
  });
  // Contact and flow, Task 3: the body, contact and check state.
  it('every skater has a body, and contacts and checks start empty', () => {
    const g = createGame(gameSetup(3));
    expect(g.state.bodies.length).toBe(g.state.skaters.length);
    for (const b of g.state.bodies) expect(b).toEqual({ bal: 1, spin: 0, wind: 1, jolt: { x: 0, y: 0 }, grip: 1, legs: 'glide' });
    expect(g.state.contacts).toEqual([]);
    expect(g.state.checks).toEqual([]);
  });
  it('a whistle clears contacts and checks and the knock, spin and grip; balance and wind carry over', () => {
    const st = stateWith({ carrier: 'home', puckX: 5 });
    const a = st.skaters[0]!.id, b = st.skaters[5]!.id;
    st.checks.push({ hitterId: b, targetId: a, sinceTick: 0 });
    st.bodies[0] = { bal: 0.4, spin: 1.2, wind: 0.6, jolt: { x: 0.5, y: -0.2 }, grip: 0.3, legs: 'stumble' };
    stopPlay(st, { x: 0, y: 0 });
    expect(st.contacts).toEqual([]);
    expect(st.checks).toEqual([]);
    expect(st.bodies[0]).toEqual({ bal: 0.4, spin: 0, wind: 0.6, jolt: { x: 0, y: 0 }, grip: 1, legs: 'stumble' });
  });
  // Task 3 review: a period's end does not go through stopPlay, so it clears contacts, checks and the knock itself.
  it('a period\'s end clears contacts and checks and the knock, spin and grip', () => {
    const g = createGame(gameSetup(3));
    while (!(g.state.phase === 'live' && g.state.period === 1 && g.state.clock <= 0.05)) g.step();
    const st = g.state;
    const a = st.skaters[0]!.id, b = st.skaters[5]!.id;
    st.checks.push({ hitterId: b, targetId: a, sinceTick: st.tick });
    const am = { dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 }, land = { front: 1, side: 0, back: 0, stickSide: false };
    st.contacts.push({
      a, b, driver: null, check: false, checker: null, n: { x: 1, y: 0 }, point: { x: 0, y: 0 }, closing: 1, impulse: 1, boards: 5, margin: 0,
      landA: land, landB: land, amountsA: am, amountsB: am, fellA: false, fellB: false, puckLoose: false,
      sinceTick: st.tick, lastTick: st.tick, u: 0.5, p: 0.5, push: 0, pushA: 0, pushB: 0,
    });
    st.bodies[0]!.spin = 1.2; st.bodies[0]!.jolt = { x: 0.5, y: -0.2 }; st.bodies[0]!.grip = 0.3;
    while (g.state.phase === 'live') g.step();
    expect(g.state.phase).toBe('intermission');
    expect(g.state.contacts).toEqual([]);
    expect(g.state.checks).toEqual([]);
    expect(g.state.bodies[0]!.spin).toBe(0);
    expect(g.state.bodies[0]!.jolt).toEqual({ x: 0, y: 0 });
    expect(g.state.bodies[0]!.grip).toBe(1);
  }, GAME_TIMEOUT);
  it('a goalie\'s pose change is stamped with its tick', () => {
    const g = createGame(gameSetup(3));
    let save: GameEvent | undefined;
    while (!g.done && save === undefined) { g.step(); save = g.drainEvents().find((e) => e.type === 'save'); }
    expect(save).toBeDefined();
    const goalie = g.state.goalies[save!.side!];
    expect(goalie.id).toBe(save!.playerId);
    expect(goalie.poseSince).toBe(save!.tick);
  }, GAME_TIMEOUT);

  describe('a whole game (seed 3)', () => {
    const seen = { contests: 0, kinds: new Set<string>(), bad: [] as string[], contacts: [] as Contact[], touching: 0, bodyBad: [] as string[], staggered: 0, bodiesSeen: 0 };
    let r: GameResult | null = null;
    const result = (): GameResult => {
      r ??= play(3, (s) => {
        // Contact and flow, Task 14: what a viewer reads from the new state, sampled as it goes.
        if (s.staggered.length > 0) seen.staggered++;
        if (s.tick % 30 === 0) {
          for (const c of s.contacts) {
            if (c.lastTick === s.tick) { seen.touching++; seen.contacts.push(JSON.parse(JSON.stringify(c)) as Contact); }
          }
        }
        s.skaters.forEach((k, i) => {
          if (!k.onIce) return;
          const b = s.bodies[i]!;
          seen.bodiesSeen++;
          const bad = (m: string): void => { if (seen.bodyBad.length < 5) seen.bodyBad.push(`${m} at tick ${s.tick} (${k.id}: bal ${b.bal}, wind ${b.wind}, grip ${b.grip}, spin ${b.spin}, downT ${k.downT}, legs ${b.legs})`); };
          if (!(b.bal >= -1 && b.bal <= 1)) bad('bal out of -1..1');
          if (!(b.wind >= 0 && b.wind <= 1)) bad('wind out of 0..1');
          if (!(b.grip >= 0 && b.grip <= 1)) bad('grip out of 0..1');
          if (!(Math.abs(b.spin) <= TUNING.body.spinMax + 1e-9)) bad('spin beyond spinMax');
          if ((k.downT > 0) !== (b.legs === 'down')) bad('downT and legs disagree');
        });
        for (const c of s.contests) {
          seen.contests++;
          seen.kinds.add(`${c.kind}:${c.stage}`);
          if (!(STAGES[c.kind] as string[]).includes(c.stage)) seen.bad.push(`${c.kind} in stage ${c.stage}`);
          for (const id of Object.values(c.roles)) if (id !== null && !s.skaters.some((k) => k.id === id)) seen.bad.push(`${c.kind} role ${String(id)}`);
        }
      });
      return r;
    };
    it('contests carry a kind and a stage from their own lists, and named roles that are skaters', () => {
      result();
      expect(seen.bad.slice(0, 5)).toEqual([]);
      expect(seen.contests).toBeGreaterThan(1000);
      // (Task 8: the hit is no contest; its kind and stages stay in the types, unused.)
      for (const k of Object.keys(STAGES)) expect([...seen.kinds].some((x) => x.startsWith(`${k}:`))).toBe(k !== 'hit');
    }, GAME_TIMEOUT);
    it('every hit carries its old fields, filled from the contact it was: result, degree for a landed hit only, contestId -1, and the contact, its checker the hitter whoever drove (Task 8, fix round 1)', () => {
      const hits = result().events.filter((e): e is GameEvent & { type: 'hit' } => e.type === 'hit');
      expect(hits.length).toBeGreaterThan(10);
      for (const e of hits) {
        expect(['landed', 'absorbed', 'bounced']).toContain(e.detail.result);
        expect(e.detail.degree === null).toBe(e.detail.result !== 'landed');
        expect(e.detail.contestId).toBe(-1);
        const c = e.detail.contact!;
        expect(c.check).toBe(true); expect(c.checker).toBe(e.playerId); expect([c.a, c.b].sort()).toEqual([e.playerId, e.otherId].sort());
        expect(c.impulse).toBeGreaterThanOrEqual(TUNING.check.hitImpulse); expect(e.pos).toEqual(c.point);
      }
    }, GAME_TIMEOUT);
    // Contact and flow, Task 14.
    it('contacts are plain data a viewer can draw from: every touching contact names two on-ice skaters, a unit line, a point between them and finite amounts', () => {
      result();
      expect(seen.touching).toBeGreaterThan(50);
      const ids = new Set(createGame(gameSetup(3)).state.skaters.map((k) => k.id));
      for (const c of seen.contacts) {
        expect(ids.has(c.a) && ids.has(c.b) && c.a !== c.b).toBe(true);
        expect(Math.abs(Math.hypot(c.n.x, c.n.y) - 1)).toBeLessThan(1e-9);
        expect(Number.isFinite(c.point.x) && Number.isFinite(c.point.y)).toBe(true);
        for (const v of [c.closing, c.impulse, c.boards, c.margin, c.push, c.pushA, c.pushB, ...Object.values(c.amountsA), ...Object.values(c.amountsB)]) expect(Number.isFinite(v)).toBe(true);
        expect(JSON.stringify(c)).not.toMatch(/null,null|NaN/);
        expect(JSON.parse(JSON.stringify(c))).toEqual(c);
      }
    }, GAME_TIMEOUT);
    it('every hit carries the old fields and its contact; no contest of kind hit, no engagement of kind ride or lean, no battle with openIce', () => {
      const events = result().events;
      const hits = events.filter((e): e is GameEvent & { type: 'hit' } => e.type === 'hit');
      expect(hits.length).toBeGreaterThan(10);
      for (const e of hits) { expect(e.detail.contestId).toBe(-1); expect(e.detail.contact).toBeDefined(); expect(e.detail.result === 'landed').toBe(e.detail.degree !== null); }
      expect(events.some((e) => e.type === 'contestStart' && e.detail.kind === 'hit')).toBe(false);
      expect(events.some((e) => e.type === 'engagement' && (e.detail.kind === 'ride' || e.detail.kind === 'lean'))).toBe(false);
      expect(events.some((e) => e.type === 'battle' && e.detail.openIce === true)).toBe(false);
    }, GAME_TIMEOUT);
    it('bodies stay in range all game: balance -1 to 1, wind 0 to 1, grip 0 to 1, spin within 8 rad/s, and downT is above 0 exactly when legs is down', () => {
      result();
      expect(seen.bodiesSeen).toBeGreaterThan(100_000);
      expect(seen.bodyBad).toEqual([]);
    }, GAME_TIMEOUT);
    it('state.staggered is always empty', () => {
      result();
      expect(seen.staggered).toBe(0);
    }, GAME_TIMEOUT);
    it('every event has a structured detail and a position on (or just off) the ice', () => {
      const bad = result().events.filter((e) => typeof e.detail !== 'object' || e.detail === null
        || !(Math.abs(e.pos.x) <= RINK.halfLength + 0.5 && Math.abs(e.pos.y) <= RINK.halfWidth + 0.5));
      expect(bad.slice(0, 3)).toEqual([]);
    }, GAME_TIMEOUT);
    it('every contest that starts ends exactly once, later, with a result', () => {
      const starts = new Map<number, GameEvent>(), ends = new Map<number, GameEvent[]>();
      for (const e of result().events) {
        if (e.type === 'contestStart') starts.set(e.detail.contestId, e);
        if (e.type === 'contestEnd') ends.set(e.detail.contestId, [...(ends.get(e.detail.contestId) ?? []), e]);
      }
      expect(starts.size).toBeGreaterThan(500);
      const bad: string[] = [];
      for (const [id, s] of starts) {
        const es = ends.get(id) ?? [];
        if (es.length !== 1 || es[0]!.tick < s.tick || es[0]!.type !== 'contestEnd' || s.type !== 'contestStart' || es[0]!.detail.kind !== s.detail.kind) bad.push(`contest ${id}: ${es.length} ends`);
      }
      for (const id of ends.keys()) if (!starts.has(id)) bad.push(`contest ${id} ended without starting`);
      expect(bad.slice(0, 5)).toEqual([]);
      const results = new Set([...ends.values()].map((es) => (es[0]!.type === 'contestEnd' ? es[0]!.detail.result : '')));
      for (const want of ['take', 'kept', 'won', 'whistle']) expect(results.has(want as never)).toBe(true);
      expect(results.has('landed')).toBe(false);
    }, GAME_TIMEOUT);
    it('every pass, dump and shot has its release event, and shot outcomes point back to it', () => {
      const events = result().events;
      const releases = new Map<string, GameEvent>();
      for (const e of events) if (e.type === 'release') releases.set(`${e.tick}:${e.playerId}`, e);
      const bad: string[] = [];
      for (const e of events) {
        if (e.type === 'pass' && releases.get(`${e.tick}:${e.playerId}`)?.type !== 'release') bad.push(`pass at ${e.tick}`);
        if (e.type === 'miss' || e.type === 'post' || e.type === 'block' || e.type === 'tip' || ((e.type === 'shot' || e.type === 'goal') && e.detail.releaseTick !== null)) {
          const shooter = e.type === 'block' || e.type === 'tip' ? e.otherId : e.detail.tippedFrom ?? e.playerId;
          const rel = releases.get(`${e.detail.releaseTick}:${shooter}`);
          if (rel?.type !== 'release' || rel.detail.kind !== 'shot') bad.push(`${e.type} at ${e.tick} has no shot release`);
        }
      }
      expect(bad.slice(0, 5)).toEqual([]);
      expect(events.filter((e) => e.type === 'release' && e.detail.kind === 'shot').length).toBeGreaterThan(40);
    }, GAME_TIMEOUT);
    // Task 7 (additive): a shot's release names its type; the box score keeps attempts.
    it('a shot release carries one of the shot types, any other release null; team and player lines carry attempts', () => {
      const r = result();
      const types = ['wrist', 'slap', 'oneTimer', 'backhand', 'wraparound'];
      for (const e of r.events) if (e.type === 'release') expect(e.detail.kind === 'shot' ? types.includes(e.detail.shotType ?? '') : e.detail.shotType === null).toBe(true);
      for (const t of [r.team.home, r.team.away]) expect(t.attempts).toBe(t.shots + t.missedShots + t.shotsBlocked);
      for (const p of r.players) expect(p.attempts).toBe(p.shots + p.missedShots + p.shotsBlocked);
    }, GAME_TIMEOUT);
    // Task 8 (additive): where a shot met the goalie, what the save did, tips.
    it('shots, saves and goals say where the puck met the goalie; a save says what it did with it; a tip names its shooter', () => {
      const r = result();
      const kinds = new Set<string>();
      for (const e of r.events) {
        if (e.type === 'shot' || e.type === 'goal' || e.type === 'save') { expect(Number.isFinite(e.detail.cross.side)).toBe(true); expect(e.detail.cross.height).toBeGreaterThanOrEqual(0); }
        if (e.type === 'save') kinds.add(e.detail.kind);
        if (e.type === 'shot' || e.type === 'goal') { expect(typeof e.detail.screened).toBe('boolean'); expect(typeof e.detail.rebound).toBe('boolean'); }
        if (e.type === 'tip') expect(e.otherId).not.toBe(e.playerId);
      }
      for (const k of ['held', 'steered', 'rebound']) expect(kinds.has(k)).toBe(true);
    }, GAME_TIMEOUT);
  });
});

import { describe, it, expect } from 'vitest';
import { createObserver, measuresOf, type Observer } from './measures';
import { NHL_REFERENCE } from '../scripts/nhl-reference';
import { defs, skater, stateWith, tactics } from './helpers';
import { RINK } from '../src/rink';
import type { Job, SkaterState } from '../src/types';
import type { GameEvent, GameEventOf, GameEventType, GameSetup, GameState, EventDetails, PlayerDef, TeamDef } from '../src/types';

/** A setup holding the ten skaters stateWith puts on the ice (their defs from helpers' `defs`). */
function gameSetupOf(st: GameState): GameSetup {
  const team = (side: 'home' | 'away'): TeamDef => ({
    id: side, name: side, abbr: side, tactics: tactics[side],
    players: st.skaters.filter((s) => s.side === side).map((s) => defs.get(s.id)!) as PlayerDef[],
    lines: { forwards: [], defence: [], goalie: `${side}-G` },
  });
  return { home: team('home'), away: team('away'), seed: 1, chemistry: [] };
}

/** An event of `type` on the state's current tick. */
function ev<T extends GameEventType>(st: GameState, type: T, o: { side: 'home' | 'away' | null; playerId: string | null; otherId?: string | null; detail: EventDetails[T] }): GameEvent {
  const e: GameEventOf<T> = {
    type, tick: st.tick, period: st.period, clock: st.clock, side: o.side, playerId: o.playerId, otherId: o.otherId ?? null,
    assistIds: [], pos: { x: st.puck.pos.x, y: st.puck.pos.y }, detail: o.detail,
  };
  return e as GameEvent;
}

/** Ticks the observer `n` times on `st` (st.tick++ before each); `events` arrive on the first of them. */
function feed(obs: Observer, st: GameState, n: number, events: GameEvent[] = []): void {
  for (let i = 0; i < n; i++) {
    st.tick++;
    for (const e of events) e.tick = st.tick;
    obs.tick(st, i === 0 ? events : []);
  }
}

const runOf = (obs: Observer): { counters: ReturnType<Observer['counters']>; maxPuckJump: number } => ({ counters: obs.counters(), maxPuckJump: obs.maxPuckJump() });

describe('play measures: definitions', () => {
  it('standing still is under 0.5 m/s for a skater who is not the carrier, down, leaving or steered', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    skater(st, 'away', 'LD').vel = { x: 0.4, y: 0 }; skater(st, 'away', 'RD').vel = { x: 0.6, y: 0 }; skater(st, 'away', 'C').downT = 1;
    for (const s of st.skaters) if (s.side === 'home' || s.slot === 'LW' || s.slot === 'RW') s.onIce = false;
    feed(obs, st, 30); const c = obs.counters();
    expect(c.skaterTicks).toBe(60); expect(c.stationaryTicks).toBe(30);
  });

  it('a skater steered by a contest is not counted; one free in it is', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'home' || s.slot !== 'LD' && s.slot !== 'RD') s.onIce = false;
    skater(st, 'away', 'LD').contestId = 7; skater(st, 'away', 'RD').contestId = 7;
    st.contests = [{ id: 7, kind: 'netFront', stage: 'jostle', stageT: 0, participants: ['away-LD', 'away-RD'], leader: null, spot: { x: 0, y: 0 }, freeIds: ['away-RD'], roles: { attacker: 'away-LD', defender: 'away-RD' }, data: { rounds: 0, outX: 0, outY: 0 } }];
    feed(obs, st, 10);
    expect(obs.counters().skaterTicks).toBe(10);
  });

  it('a pass is completed only when its intended receiver is the next carrier', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    st.carrierId = null;
    feed(obs, st, 1, [ev(st, 'pass', { side: 'home', playerId: 'home-RW', otherId: 'home-C', detail: { kind: 'pass', distance: 5, hand: 'forehand' } })]);
    feed(obs, st, 3);
    st.carrierId = 'home-LW';
    feed(obs, st, 1);
    const run = runOf(obs);
    expect(run.counters.passes).toBe(1);
    expect(measuresOf([run]).passCompletion).toBe(0);
    // and the same pass taken by home-C is completed
    st.carrierId = null;
    feed(obs, st, 1, [ev(st, 'pass', { side: 'home', playerId: 'home-LW', otherId: 'home-C', detail: { kind: 'pass', distance: 5, hand: 'forehand' } })]);
    st.carrierId = 'home-C';
    feed(obs, st, 1);
    expect(obs.counters().passesCompleted).toBe(1);
  });

  it('a point pass that slides out over the blue line is not kept', () => {
    const st = stateWith({ carrier: 'home', puckX: 20, carrierSlot: 'C' }); const obs = createObserver(gameSetupOf(st));
    st.carrierId = null;
    feed(obs, st, 1, [ev(st, 'pass', { side: 'home', playerId: 'home-C', otherId: 'home-LD', detail: { kind: 'pass', distance: 6, hand: 'forehand' } })]);
    for (let k = 1; k <= 10; k++) { st.puck.pos.x = 20 - 1.3 * k; feed(obs, st, 1); }
    st.carrierId = 'home-LD';
    feed(obs, st, 1);
    const c = obs.counters();
    expect(c.pointPasses).toBe(1); expect(c.pointPassesKept).toBe(0); expect(c.pointPassesCompleted).toBe(0);
    expect(c.passesCompleted).toBe(1);
  });

  it('a point pass held inside the line until the defenceman takes it is kept', () => {
    const st = stateWith({ carrier: 'home', puckX: 20, carrierSlot: 'C' }); const obs = createObserver(gameSetupOf(st));
    st.carrierId = null;
    feed(obs, st, 1, [ev(st, 'pass', { side: 'home', playerId: 'home-C', otherId: 'home-LD', detail: { kind: 'pass', distance: 6, hand: 'forehand' } })]);
    for (let k = 1; k <= 10; k++) { st.puck.pos.x = 20 - 0.5 * k; feed(obs, st, 1); }
    st.carrierId = 'home-LD';
    feed(obs, st, 1);
    const c = obs.counters();
    expect(c.pointPasses).toBe(1); expect(c.pointPassesKept).toBe(1); expect(c.pointPassesCompleted).toBe(1);
  });

  // Owner-approved 2026-12-03 (final re-review C, A3): point-pass completion split by the passer's pressure where he
  // decided it (his situation at the end of the tick before the pass).
  it('a point pass is split by the passer\'s pressure: unpressured (under 0.5) or the pressured low-to-high pass', () => {
    const pointPass = (puckX: number, checker: boolean): ReturnType<Observer['counters']> => {
      const st = stateWith({ carrier: 'home', puckX, carrierSlot: 'C' }); const obs = createObserver(gameSetupOf(st));
      const c = skater(st, 'home', 'C'); c.pos = { x: puckX, y: 2 }; st.puck.pos = { x: puckX, y: 2, z: 0 } as typeof st.puck.pos;
      for (const s of st.skaters) if (s.side === 'away') { s.pos = { x: -20, y: 0 }; s.onIce = s.slot === 'LD'; }
      if (checker) skater(st, 'away', 'LD').pos = { x: puckX + 0.8, y: 2.5 };
      skater(st, 'home', 'LD').pos = { x: 19, y: 10 };
      feed(obs, st, 1);
      st.carrierId = null;
      feed(obs, st, 1, [ev(st, 'pass', { side: 'home', playerId: 'home-C', otherId: 'home-LD', detail: { kind: 'pass', distance: 6, hand: 'forehand' } })]);
      st.carrierId = 'home-LD';
      feed(obs, st, 1);
      return obs.counters();
    };
    const open = pointPass(24, false);
    expect(open.pointPasses).toBe(1); expect(open.pointPassesOpen).toBe(1); expect(open.pointPassesOpenCompleted).toBe(1); expect(open.pointPassesLow).toBe(0);
    const low = pointPass(24, true);
    expect(low.pointPasses).toBe(1); expect(low.pointPassesLow).toBe(1); expect(low.pointPassesLowCompleted).toBe(1); expect(low.pointPassesOpen).toBe(0);
  });

  it('a rebound chance is an attempt within 3 s of a save with no stoppage and no defending carrier between', () => {
    const shot = (st: GameState): GameEvent => ev(st, 'release', { side: 'home', playerId: 'home-C', detail: { kind: 'shot', toId: null, vel: { x: 30, y: 0, z: 0 }, shotType: 'wrist' } });
    const save = (st: GameState): GameEvent => ev(st, 'save', { side: 'away', playerId: 'away-G', otherId: 'home-RW', detail: { pose: 'pad', kind: 'rebound', cross: { side: -0.4, height: 0.1 } } });
    const st = stateWith({ carrier: 'home', puckX: 20 }); const obs = createObserver(gameSetupOf(st));
    st.carrierId = null;
    feed(obs, st, 30, [save(st)]);
    feed(obs, st, 1, [shot(st)]);
    let c = obs.counters();
    expect(c.saves).toBe(1); expect(c.attempts).toBe(1); expect(c.reboundChances).toBe(1);
    // a defending carrier in between: no rebound chance
    feed(obs, st, 1, [save(st)]);
    st.carrierId = 'away-LD'; feed(obs, st, 1); st.carrierId = null;
    feed(obs, st, 1, [shot(st)]);
    // more than 3 s later: none
    feed(obs, st, 1, [save(st)]); feed(obs, st, 95);
    feed(obs, st, 1, [shot(st)]);
    // a stoppage in between: none
    feed(obs, st, 1, [save(st)]); st.phase = 'stopped'; feed(obs, st, 1); st.phase = 'live';
    feed(obs, st, 1, [shot(st)]);
    c = obs.counters();
    expect(c.attempts).toBe(4); expect(c.reboundChances).toBe(1);
  });

  it('a puck that moves 3 m in a tick at 6 m/s is a jump of about 2.8 m', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    st.puck.vel = { x: 6, y: 0 };
    feed(obs, st, 1);
    st.puck.pos.x += 3;
    feed(obs, st, 1);
    expect(obs.maxPuckJump()).toBeGreaterThan(2.7); expect(obs.maxPuckJump()).toBeLessThan(2.9);
    expect(obs.counters().puckJumpTicks).toBe(1);
  });

  // Task 9: the teleport check (Review Focus 4).
  it('a loose puck at rest that moves 0.1 m in a tick is a jump; one moving at its speed is not', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    feed(obs, st, 1);
    st.puck.pos.x += 0.1;
    feed(obs, st, 1);
    expect(obs.counters().puckJumpTicks).toBe(1);
    st.puck.vel = { x: 6, y: 0 }; st.puck.pos.x += 0.2;
    feed(obs, st, 1);
    expect(obs.counters().puckJumpTicks).toBe(1);
  });
  it('a carried puck may swing with his blade (0.2 m beyond his travel a tick), no more', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const c = skater(st, 'home', 'RW'); c.vel = { x: 3, y: 0 };  // 0.1 m a tick
    feed(obs, st, 1);
    c.pos.x += 0.1; st.puck.pos.y += 0.25;                    // the puck 0.27 m: within 0.3 (and 0.05 of slack)
    feed(obs, st, 1);
    expect(obs.counters().puckJumpTicks).toBe(0);
    c.pos.x += 0.1; st.puck.pos.y += 0.45;                    // 0.46 m against 0.35: a jump
    feed(obs, st, 1);
    expect(obs.counters().puckJumpTicks).toBe(1);
  });
  it('a hand-over is a jump when the new carrier\'s blade is more than 1.2 m from the puck', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const c = skater(st, 'home', 'C'); c.facing = 0;
    // His blade (0.9 m ahead, 0.4 m to the side) 1.0 m from the puck: a pickup.
    c.pos = { x: -1.9, y: st.puck.pos.y + (defs.get(c.id)!.shoots === 'L' ? -0.4 : 0.4) };
    feed(obs, st, 1);
    st.carrierId = c.id;
    feed(obs, st, 1);
    expect(obs.counters().puckJumpTicks).toBe(0);
    expect(obs.maxPuckJump()).toBeGreaterThan(0.9); expect(obs.maxPuckJump()).toBeLessThan(1.1);
    st.carrierId = null; feed(obs, st, 1);
    c.pos.x -= 1;                                            // now 2 m away
    st.carrierId = c.id;
    feed(obs, st, 1);
    expect(obs.counters().puckJumpTicks).toBe(1); expect(obs.maxPuckJump()).toBeGreaterThan(1.9);
  });

  it('two opponents in contact for 10 ticks in a row count once', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.slot !== 'C') s.onIce = false;
    skater(st, 'home', 'C').pos = { x: 0, y: 0 }; skater(st, 'away', 'C').pos = { x: 0.9, y: 0 };
    feed(obs, st, 9);
    expect(obs.counters().contactOver03).toBe(0);
    feed(obs, st, 20);
    expect(obs.counters().contactOver03).toBe(1);
  });

  it('a battle winner comes away when he is the next carrier within 1.5 s; toWinner checks the man who won it', () => {
    const st = stateWith({ carrier: null, puckX: 20 }); const obs = createObserver(gameSetupOf(st));
    const battle = ev(st, 'battle', { side: 'home', playerId: 'home-LW', otherId: 'away-RD', detail: { how: 'pinned', contestId: 3, winnerSupportId: null, loserSupportId: null } });
    const end = ev(st, 'contestEnd', { side: null, playerId: 'home-C', detail: { contestId: 3, kind: 'boardBattle', result: 'pinned', winnerId: 'home-C', puck: 'toWinner', puckTo: 'home-C' } });
    st.carrierId = 'home-C';
    feed(obs, st, 1, [battle, end]);
    let c = obs.counters();
    expect(c.battlesDecided).toBe(1); expect(c.battleWinnerCameAway).toBe(0);
    expect(c.battleToWinner).toBe(1); expect(c.battleToWinnerIsWinner).toBe(0);
    st.carrierId = null;
    feed(obs, st, 1, [ev(st, 'battle', { side: 'home', playerId: 'home-LW', otherId: 'away-RD', detail: { how: 'stick', contestId: 4, winnerSupportId: null, loserSupportId: null } })]);
    feed(obs, st, 20); st.carrierId = 'home-LW'; feed(obs, st, 1);
    feed(obs, st, 1, [ev(st, 'contestEnd', { side: null, playerId: null, detail: { contestId: 5, kind: 'boardBattle', result: 'lostTouch', winnerId: null, puck: 'unchanged', puckTo: null } })]);
    c = obs.counters();
    expect(c.battlesDecided).toBe(2); expect(c.battleWinnerCameAway).toBe(1); expect(c.battlesNoWinner).toBe(1);
  });

  it('every measure is finite on an empty run', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    // (Task 8: puckLossByImpulse is three shares.)
    for (const v of Object.values(measuresOf([runOf(obs)])).flat()) expect(Number.isFinite(v)).toBe(true);
  });

  it('reference rows name a source, and unverified numbers say so', () => {
    for (const r of NHL_REFERENCE) { expect(r.source.length).toBeGreaterThan(3); if (r.nhl !== null) expect(r.season).not.toBeNull(); expect(r.band[0]).toBeLessThan(r.band[1]); }
    for (const k of ['goals', 'shots', 'attempts', 'savePct', 'hits', 'blocks', 'takeaways', 'giveaways', 'faceoffsTotal', 'favouriteWinShare', 'stationaryShare', 'pointPassKeptShare', 'battleWinnerCameAwayShare'])
      expect(NHL_REFERENCE.some((r) => r.key === k)).toBe(true);
  });
});

/** The carrier stateWith put on the ice. */
const carrierOf = (st: GameState): SkaterState => st.skaters.find((s) => s.id === st.carrierId)!;

describe('flow, contact and cherry-picking measures: definitions (contact and flow, Task 1)', () => {
  it('standstill is a slow puck with a slow carrier, placed by where the puck is', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    carrierOf(st).vel = { x: 0.5, y: 0 }; st.puck.vel = { x: 0.5, y: 0 };
    feed(obs, st, 30); expect(obs.counters().standOpenTicks).toBe(30); expect(obs.counters().standSpells1s).toBe(1);
    carrierOf(st).vel = { x: 1.5, y: 0 }; feed(obs, st, 10); expect(obs.counters().standOpenTicks).toBe(30);
    expect(obs.counters().standBoardsTicks).toBe(0); expect(obs.counters().standNetTicks).toBe(0);
  });

  it('a puck within 1.5 m of the boards counts on the boards, not in open ice', () => {
    const st = stateWith({ carrier: 'home', puckX: 0, puckY: RINK.halfWidth - 1 }); const obs = createObserver(gameSetupOf(st));
    feed(obs, st, 10); const c = obs.counters();
    expect(c.standBoardsTicks).toBe(10); expect(c.standOpenTicks).toBe(0); expect(c.standSpells1s).toBe(0);
  });

  it('a slow puck near a net counts at the net front; a lone shielding carrier is counted as shielding alone', () => {
    const st = stateWith({ carrier: 'home', puckX: 24 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: 0 };
    st.carrierPlan = { id: st.carrierId!, kind: 'protect', lane: null, toId: null, to: null, tick: 0 };
    feed(obs, st, 5); const c = obs.counters();
    expect(c.standNetTicks).toBe(5); expect(c.standOpenTicks).toBe(0); expect(c.standShieldAloneTicks).toBe(5);
    // an opponent on his feet within 1.5 m: not alone
    skater(st, 'away', 'C').pos = { x: carrierOf(st).pos.x + 1.2, y: carrierOf(st).pos.y };
    feed(obs, st, 5); expect(obs.counters().standShieldAloneTicks).toBe(5);
  });

  it('a forward beyond the red line while their carrier is in our half is counted, a defenceman is not', () => {
    const run = (lwX: number): ReturnType<Observer['counters']> => {
      // the away carrier at x = -5 attacks -x: he is in home's half
      const st = stateWith({ carrier: 'away', puckX: -5 }); const obs = createObserver(gameSetupOf(st));
      carrierOf(st).pos = { x: -5, y: 0 };
      skater(st, 'home', 'C').pos = { x: -10, y: 0 }; skater(st, 'home', 'RW').pos = { x: -10, y: -5 };
      skater(st, 'home', 'LW').pos = { x: lwX, y: 5 }; skater(st, 'home', 'LD').pos = { x: 6, y: 3 };
      feed(obs, st, 60);
      return obs.counters();
    };
    const c = run(6);
    expect(c.cherryHalfTicks).toBe(60); expect(c.cherryHalfBeyond).toBe(60); expect(c.cherrySpells2s).toBe(1);
    expect(c.cherryZoneTicks).toBe(0); expect(c.cherryLowTicks).toBe(0);
    const c2 = run(-2);
    expect(c2.cherryHalfTicks).toBe(60); expect(c2.cherryHalfBeyond).toBe(0); expect(c2.cherrySpells2s).toBe(0);
  });

  it('loitering (Task 2 fix round 1): a forward beyond the red line standing counts; one skating back at 3 m/s or on f1 does not (both still count in the half share)', () => {
    const run = (vx: number, job: Job | null): ReturnType<Observer['counters']> => {
      // the away carrier at x = -5 attacks -x: he is in home's half; home's LW is beyond home's red line (x 6)
      const st = stateWith({ carrier: 'away', puckX: -5 }); const obs = createObserver(gameSetupOf(st));
      carrierOf(st).pos = { x: -5, y: 0 };
      skater(st, 'home', 'C').pos = { x: -10, y: 0 }; skater(st, 'home', 'RW').pos = { x: -10, y: -5 };
      const lw = skater(st, 'home', 'LW'); lw.pos = { x: 6, y: 5 }; lw.vel = { x: vx, y: 0 };
      if (job !== null) st.plans[st.skaters.indexOf(lw)]!.job = job;
      feed(obs, st, 10);
      return obs.counters();
    };
    const standing = run(0, null);
    expect(standing.cherryHalfBeyond).toBe(10); expect(standing.cherryHalfLoiter).toBe(10);
    const drifting = run(-1.5, 'backcheckA');                 // coming back, but under 2 m/s
    expect(drifting.cherryHalfLoiter).toBe(10);
    const back = run(-3, 'backcheckA');                       // home's own end is -x: skating back at 3 m/s
    expect(back.cherryHalfBeyond).toBe(10); expect(back.cherryHalfLoiter).toBe(0);
    const f1 = run(0, 'f1');                                  // chasing the carrier
    expect(f1.cherryHalfBeyond).toBe(10); expect(f1.cherryHalfLoiter).toBe(0);
    expect(measuresOf([{ counters: standing, maxPuckJump: 0 }]).cherryLoiterShare).toBe(1);
  });

  it('a forward beyond their last man while their carrier is below our circle tops is counted as low and beyond the last man', () => {
    const st = stateWith({ carrier: 'away', puckX: -20 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -15, y: s.pos.y };
    carrierOf(st).pos = { x: -20, y: 0 };
    for (const s of st.skaters) if (s.side === 'home') s.pos = { x: -18, y: s.pos.y };
    skater(st, 'home', 'LW').pos = { x: 4, y: 5 };
    feed(obs, st, 10); let c = obs.counters();
    expect(c.cherryLowTicks).toBe(10); expect(c.cherryLowBeyondLast).toBe(10);
    expect(c.cherryZoneTicks).toBe(10); expect(c.cherryZoneBeyond).toBe(10); expect(c.cherryHalfTicks).toBe(10);
    // an away man deeper than him: beyond the red line, not beyond the last man
    skater(st, 'away', 'LD').pos = { x: 8, y: 0 };
    feed(obs, st, 10); c = obs.counters();
    expect(c.cherryLowTicks).toBe(20); expect(c.cherryLowBeyondLast).toBe(10); expect(c.cherryHalfBeyond).toBe(20);
  });

  it('a fall is downT leaving zero; two falls within 1 s and 3 m are a cluster', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const a = skater(st, 'away', 'LD'), b = skater(st, 'away', 'RD'), h = skater(st, 'home', 'C');
    a.pos = { x: 5, y: 0 }; b.pos = { x: 7, y: 0 }; h.pos = { x: -15, y: 0 };
    feed(obs, st, 1);
    a.downT = 1; feed(obs, st, 5);
    b.downT = 1; feed(obs, st, 10);
    a.downT = 0; b.downT = 0; feed(obs, st, 1);
    let c = obs.counters();
    expect(c.falls).toBe(2); expect(c.fallsNearFall).toBe(2);
    expect(c.downTicks).toBe(15 + 10); expect(c.maxDownTicks).toBe(15);
    // a fall far away, later: no cluster
    h.downT = 1; feed(obs, st, 3); c = obs.counters();
    expect(c.falls).toBe(3); expect(c.fallsNearFall).toBe(2);
  });

  it('an open-ice contact the carrier never slows under 2 m/s in is skated through', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
    const k = carrierOf(st); k.pos = { x: 0, y: 0 }; k.vel = { x: 4, y: 0 };
    const o = skater(st, 'away', 'C'); o.pos = { x: 0.9, y: 0 };
    feed(obs, st, 5);
    o.pos = { x: -20, y: 0 }; feed(obs, st, 1);
    let c = obs.counters();
    expect(c.oiEpisodes).toBe(1); expect(c.oiMoving).toBe(1); expect(c.oiThrough).toBe(1); expect(c.oiStopped).toBe(0); expect(c.oiToBattle).toBe(0);
    // a second one in which he stops
    o.pos = { x: 0.9, y: 0 }; feed(obs, st, 2); k.vel = { x: 0.5, y: 0 }; feed(obs, st, 2);
    o.pos = { x: -20, y: 0 }; feed(obs, st, 1);
    c = obs.counters();
    expect(c.oiEpisodes).toBe(2); expect(c.oiMoving).toBe(2); expect(c.oiThrough).toBe(1); expect(c.oiStopped).toBe(1);
    // one tick in contact is no episode
    o.pos = { x: 0.9, y: 0 }; feed(obs, st, 1); o.pos = { x: -20, y: 0 }; feed(obs, st, 1);
    expect(obs.counters().oiEpisodes).toBe(2);
  });

  it('a carrier seated in a board battle is engaged and seated; an open-ice battle is counted when it starts', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const k = carrierOf(st), o = skater(st, 'away', 'C');
    k.contestId = 4; o.contestId = 4;
    st.contests = [{ id: 4, kind: 'boardBattle', stage: 'protect', stageT: 0, participants: [k.id, o.id], leader: null, spot: { x: 0, y: 0 }, freeIds: [],
      roles: { a: k.id, b: o.id, carrier: k.id, stripped: null, first: null, pinned: null, digLast: null, supportA: null, supportB: null, winner: null },
      data: { holdsPuck: false, slide: 0, held: 0, firstSet: false, balance: 0, nextAt: 0, digRounds: 0, clean: false, openIce: true } }];
    feed(obs, st, 4, [ev(st, 'contestStart', { side: null, playerId: null, detail: { contestId: 4, kind: 'boardBattle', participants: [k.id, o.id] } })]);
    const c = obs.counters();
    expect(c.carrierSeatedTicks).toBe(4); expect(c.carrierEngagedTicks).toBe(4); expect(c.puckInBattleTicks).toBe(4);
    expect(c.openIceBattles).toBe(1); expect(c.boardBattlesOnCarrier).toBe(0);
  });

  it('a hit on the man who carried the puck the tick before counts, and whether it knocked the puck loose', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const k = st.carrierId!;
    feed(obs, st, 1);
    st.carrierId = null;
    feed(obs, st, 1, [
      ev(st, 'hit', { side: 'away', playerId: 'away-C', otherId: k, detail: { result: 'landed', contestId: 1, degree: 'knockdown' } }),
      ev(st, 'turnover', { side: 'away', playerId: 'away-C', otherId: k, detail: { how: 'hit' } }),
    ]);
    feed(obs, st, 1, [ev(st, 'hit', { side: 'away', playerId: 'away-LW', otherId: 'home-LD', detail: { result: 'landed', contestId: 2, degree: 'bump' } })]);
    const c = obs.counters();
    expect(c.hitsOnCarrier).toBe(1); expect(c.hitsOnCarrierLoose).toBe(1);
  });

  // Contact and flow, Task 8.
  it('hits fill the balance and knock bins from the man hit\'s amounts; a comparable contact is judged by who lost less balance; contacts begun on a carrier are counted by impulse third', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const k = st.carrierId!, o = 'away-C';
    const am = (bal: number, dvx: number) => ({ dvx, dvy: 0, turn: 0, bal, wind: 0, grip: 0 }), front = { front: 1, side: 0, back: 0, stickSide: false };
    const rec = (impulse: number, balK: number, balO: number) => ({
      a: k, b: o, driver: o, check: true, checker: o, n: { x: 1, y: 0 }, point: { x: 0, y: 0 }, closing: 6, impulse, boards: 10, margin: 0,
      landA: front, landB: front, amountsA: am(balK, -2.2), amountsB: am(balO, 1), fellA: false, fellB: false, puckLoose: false,
    });
    // Both men still, so each brought half the closing speed (their velocity now less the knock).
    for (const s of st.skaters) s.vel = { x: 0, y: 0 };
    st.skaters.find((x) => x.id === k)!.vel = { x: -2.2, y: 0 }; skater(st, 'away', 'C').vel = { x: 1, y: 0 };
    feed(obs, st, 1, [ev(st, 'hit', { side: 'away', playerId: o, otherId: k, detail: { result: 'landed', contestId: -1, degree: 'stagger', contact: rec(400, 0.45, 0.1) } }), ev(st, 'contact', { side: 'away', playerId: o, otherId: k, detail: rec(400, 0.45, 0.1) })]);
    let c = obs.counters();
    expect(c.hits).toBe(1); expect(c.balBin4).toBe(1); expect(c.knockBin4).toBe(1); expect(c.contactsMarked).toBe(1); expect(c.checksFinished).toBe(1);
    // The two are even (helpers' defs): not comparable.
    expect(c.comparable).toBe(0);
    // A contact begun on the carrier at 320 kg m/s that knocked the puck off him is in the top third, lost.
    st.contacts.push({ ...rec(320, 0.2, 0.1), puckLoose: true, sinceTick: st.tick + 1, lastTick: st.tick + 1, u: 0.5, p: 0.5, push: 0, pushA: 0, pushB: 0 });
    feed(obs, st, 1);
    c = obs.counters();
    expect(c.carrierJ2).toBe(1); expect(c.carrierJ2Lost).toBe(1); expect(c.carrierJ0 + c.carrierJ1).toBe(0);
    feed(obs, st, 1);
    expect(obs.counters().carrierJ2).toBe(1);
    const m = measuresOf([runOf(obs)]);
    expect(m.balBinsFilled).toBe(1); expect(m.balMaxBinShare).toBe(1); expect(m.puckLossByImpulse).toEqual([0, 0, 1]);
  });

  // Task 1 review Minors, fixed in Task 5 (its measures become bars).
  it('an open-ice episode still running when the observation ends is counted (counters() flushes it without ending it)', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
    const k = carrierOf(st); k.pos = { x: 0, y: 0 }; k.vel = { x: 4, y: 0 };
    const o = skater(st, 'away', 'C'); o.pos = { x: 0.9, y: 0 };
    feed(obs, st, 5);
    let c = obs.counters();
    expect(c.oiEpisodes).toBe(1); expect(c.oiMoving).toBe(1); expect(c.oiThrough).toBe(1);
    // it goes on: still one episode, counted once, when it ends at a stoppage
    feed(obs, st, 3); st.phase = 'stopped'; feed(obs, st, 1);
    c = obs.counters();
    expect(c.oiEpisodes).toBe(1); expect(c.oiThrough).toBe(1);
  });

  it('a board battle begun and ended on the same tick is classed by where it began (open ice or the boards)', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const k = st.carrierId!;
    st.puck.pos = { x: 0, y: 0 };
    feed(obs, st, 1, [ev(st, 'contestStart', { side: null, playerId: null, detail: { contestId: 7, kind: 'boardBattle', participants: [k, 'away-C'] } })]);
    expect(obs.counters().openIceBattles).toBe(1); expect(obs.counters().boardBattlesOnCarrier).toBe(0);
    // (Task 9 fix round 1: classed by where the puck was when the contests ran, the end of the tick before.)
    st.puck.pos = { x: 0, y: RINK.halfWidth - 0.5 }; feed(obs, st, 1);
    feed(obs, st, 1, [ev(st, 'contestStart', { side: null, playerId: null, detail: { contestId: 8, kind: 'boardBattle', participants: [k, 'away-C'] } })]);
    expect(obs.counters().openIceBattles).toBe(1); expect(obs.counters().boardBattlesOnCarrier).toBe(1);
  });

  it('a hit knocked the puck loose only when the turnover is that hit\'s (same hitter and man hit)', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const k = st.carrierId!;
    feed(obs, st, 1);
    st.carrierId = null;
    feed(obs, st, 1, [
      ev(st, 'hit', { side: 'away', playerId: 'away-C', otherId: k, detail: { result: 'landed', contestId: 1, degree: 'bump' } }),
      ev(st, 'hit', { side: 'away', playerId: 'away-LW', otherId: k, detail: { result: 'landed', contestId: 2, degree: 'knockdown' } }),
      ev(st, 'turnover', { side: 'away', playerId: 'away-LW', otherId: k, detail: { how: 'hit' } }),
    ]);
    const c = obs.counters();
    expect(c.hitsOnCarrier).toBe(2); expect(c.hitsOnCarrierLoose).toBe(1);
  });

  it('the shortest and longest fall count every tick down from a live fall to his feet, a stoppage too; one ended off the ice is not counted (Task 5)', () => {
    const st = stateWith({ carrier: null, puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    const a = skater(st, 'away', 'LD'), b = skater(st, 'home', 'C'), d = skater(st, 'home', 'LW');
    feed(obs, st, 1);
    a.downT = 1; feed(obs, st, 6); a.downT = 0; feed(obs, st, 1);
    b.downT = 1; feed(obs, st, 10); st.phase = 'stopped'; feed(obs, st, 5); b.downT = 0; feed(obs, st, 1); st.phase = 'live';
    d.downT = 1; feed(obs, st, 2); d.onIce = false; feed(obs, st, 1);
    const c = obs.counters();
    expect(c.minFallTicks).toBe(6); expect(c.maxFallTicks).toBe(15);
    const m = measuresOf([runOf(obs), { counters: { ...c, minFallTicks: 0, maxFallTicks: 0 }, maxPuckJump: 0 }]);
    expect(m.minFallSeconds).toBeCloseTo(6 / 30, 9); expect(m.maxFallSeconds).toBeCloseTo(15 / 30, 9);
  });

  it('a carrier touching an opponent in state.contacts this tick is engaged; a contact that parted earlier is not', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
    const k = st.carrierId!;
    const zero = { dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 }, land = { front: 1, side: 0, back: 0, stickSide: false };
    st.contacts = [{ a: k, b: 'away-C', driver: null, check: false, checker: null, n: { x: 1, y: 0 }, point: { x: 0, y: 0 }, closing: 2, impulse: 300, boards: 10, margin: 0,
      landA: land, landB: land, amountsA: { ...zero, bal: 0.05 }, amountsB: { ...zero }, fellA: false, fellB: false, puckLoose: false,
      sinceTick: 0, lastTick: 0, u: 0.5, p: 0.5, push: 0, pushA: 0, pushB: 0 }];
    for (let i = 0; i < 3; i++) { st.contacts[0]!.lastTick = st.tick + 1; feed(obs, st, 1); }
    feed(obs, st, 2);   // lastTick now behind
    const c = obs.counters();
    expect(c.carrierEngagedTicks).toBe(3); expect(c.puckInBattleTicks).toBe(3);
  });

  // Fix round 2 (controller ruling 4): a carrier touching a teammate, or a brush (no amounts for either man), is not engaged.
  it('a carrier touching a teammate, or brushing an opponent (no balance, turn, wind or grip for either), is not engaged', () => {
    const st = stateWith({ carrier: 'home', puckX: 0 }); const obs = createObserver(gameSetupOf(st));
    for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -20, y: s.pos.y };
    const k = st.carrierId!, mate = st.skaters.find((s) => s.side === 'home' && s.id !== k && !s.id.includes('G'))!.id;
    const zero = { dvx: 0, dvy: 0, turn: 0, bal: 0, wind: 0, grip: 0 }, land = { front: 1, side: 0, back: 0, stickSide: false };
    const contact = (b: string, amountsA: typeof zero) => ({ a: k, b, driver: null, check: false, checker: null, n: { x: 1, y: 0 }, point: { x: 0, y: 0 }, closing: 2, impulse: 300, boards: 10, margin: 0,
      landA: land, landB: land, amountsA, amountsB: { ...zero, dvx: 1 }, fellA: false, fellB: false, puckLoose: false,
      sinceTick: 0, lastTick: 0, u: 0.5, p: 0.5, push: 0, pushA: 0, pushB: 0 });
    st.contacts = [contact(mate, { ...zero, bal: 0.2 }), contact('away-C', { ...zero, dvx: -1 })];
    for (let i = 0; i < 3; i++) { for (const c of st.contacts) c.lastTick = st.tick + 1; feed(obs, st, 1); }
    expect(obs.counters().carrierEngagedTicks).toBe(0);
  });
});

import { describe, it, expect } from 'vitest';
import { createGame, simulateGame } from '../src/game';
import { gameSetup, sum } from './helpers';
import { countGames, measureGames, observeGame, pairCertainty } from './measures';
import type { GameSetup, TeamDef } from '../src/types';
import type { GameEvent, GameResult, GameState } from '../src/types';
import type { PlayCounters, PlayMeasures } from './measures';

/** `s` with both teams on the default tactics (the optional fields absent, a balanced forecheck): Task 11. */
const plain = (t: TeamDef): TeamDef => ({ ...t, tactics: { forecheck: 'balanced', shiftSeconds: t.tactics.shiftSeconds } });
const defaultTactics = (s: GameSetup): GameSetup => ({ ...s, home: plain(s.home), away: plain(s.away) });

/** Whole-game behaviour on seeds 1, 2, 3 (each played once per file): the guard rails every task keeps, and each task's numbers. */
function lazy<T>(f: () => T): () => T { let v: { x: T } | null = null; return () => (v ??= { x: f() }).x; }

/** Each game's result and its final state (createGame stepped to the end, as simulateGame does). */
const played = lazy((): { result: GameResult; state: GameState }[] => [1, 2, 3].map((seed) => {
  const g = createGame(gameSetup(seed));
  while (!g.done) g.step();
  return { result: g.result(), state: g.state };
}));
const games = (): GameResult[] => played().map((p) => p.result);

/** Paths (like `events[12].pos.x`) of every number in `v` that is not finite (NaN or +-Infinity). */
function nonFinite(v: unknown, path = '$', out: string[] = []): string[] {
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(path); }
  else if (Array.isArray(v)) v.forEach((x, i) => nonFinite(x, `${path}[${i}]`, out));
  else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) nonFinite(x, `${path}.${k}`, out);
  return out;
}
const m = lazy((): PlayMeasures => measureGames([1, 2, 3]));
/** The three games' counters added up. */
const counters = lazy((): PlayCounters => countGames([1, 2, 3]));
/** Seeds 1-16 pooled, for the measures one game moves too much for three (or eight) seeds to read (Task 8). */
const m16 = lazy((): PlayMeasures => measureGames(Array.from({ length: 16 }, (_, i) => i + 1)));
/**
 * Seeds 1-8 pooled (Task 8b close-out, controller ruling): the guards that three seeds move by 10 to 20% between two tunings
 * a rounding apart are read on eight (the games are the ones m16 plays; each seed is played once per process).
 */
const SEEDS8 = [1, 2, 3, 4, 5, 6, 7, 8];
const m8 = lazy((): PlayMeasures => measureGames(SEEDS8));
const counters8 = lazy((): PlayCounters => countGames(SEEDS8));
/** Seeds 1-16 pooled, the counters (Task 9 close-out rulings). */
const SEEDS16 = Array.from({ length: 16 }, (_, i) => i + 1);
const counters16 = lazy((): PlayCounters => countGames(SEEDS16));

describe('guard rails', () => {
  it('three games complete with 1 to 5 goals a team on average and no NaN or Infinity anywhere in the result or final state', () => {
    const goals = games().reduce((a, r) => a + r.score.home + r.score.away, 0) / 6;
    expect(goals).toBeGreaterThanOrEqual(1); expect(goals).toBeLessThanOrEqual(5);
    for (const p of played()) { expect(nonFinite(p.result)).toEqual([]); expect(nonFinite(p.state)).toEqual([]); }
  }, 60_000);
  it('the no-NaN check finds NaN and Infinity wherever they are', () => {
    expect(nonFinite({ score: { home: 1, away: 2 }, events: [{ pos: { x: 1, y: 2 }, detail: { speed: 3 } }] })).toEqual([]);
    expect(nonFinite({ events: [{ pos: { x: NaN, y: 0 } }] })).toEqual(['$.events[0].pos.x']);
    expect(nonFinite({ players: [{ toi: 1 }, { toi: Infinity }], detail: { v: -Infinity } })).toEqual(['$.players[1].toi', '$.detail.v']);
  });
  it('every measure is a finite number, shares within 0 to 1', () => {
    // (Task 8: puckLossByImpulse is three shares.)
    for (const [k, v0] of Object.entries(m())) for (const v of Array.isArray(v0) ? v0 : [v0]) { expect(Number.isFinite(v), k).toBe(true); if (k.endsWith('Share') || k === 'passCompletion' || k === 'pointPassCompletion' || k === 'puckLossByImpulse') { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } }
  }, 60_000);
  it('the observer sees live play: skater ticks, passes and attempts in every game set', () => {
    const c = counters();
    expect(c.liveTicks).toBeGreaterThan(3 * 50_000); expect(c.skaterTicks).toBeGreaterThan(c.liveTicks); expect(c.passes).toBeGreaterThan(0); expect(c.attempts).toBeGreaterThan(0);
  }, 60_000);
});

describe('A1: commitment (Task 3)', () => {
  it('A1: targets are held: under 10% of spot ticks see the target move (was 39%)', () => { expect(m().retargetShare).toBeLessThan(0.10); }, 60_000);
  // Task 14 (controller ruling, addendum headline 3; NHL tracking wins over the earlier bars "top speed share over 0.17"
  // and "sprint run over 1.1 s", which were set to make skaters commit before real speeds existed). Real effort: a
  // skater spends most live time gliding or cruising (under 75% of his own top speed), skates hard for a part of it, and
  // is at 90% or more of his top speed only in bursts that add up to a small share. NHL EDGE (2023-24, league-average
  // team, as quoted by a web search of edge.nhl.com team pages): 1,690.7 bursts over 20 mph and 77.3 over 22 mph a
  // season, so about 41 and 2 a game for both teams; the fastest skater of a team's season 23.6 mph.
  // Task 14b (controller ruling, section 3): 0.22 or more (was 0.30). It reads 0.24: with real effort a skater pushes
  // for longer toward his top speed, and the measure that matters is the cruise share below (0.79 under 75% of top speed).
  // A stride-and-glide cycle needs a skating-model change, not a number.
  it('A1: gliding at least 22% (was 25%; 0.30 until Task 14b)', () => { expect(m().glideShare).toBeGreaterThanOrEqual(0.22); }, 240_000);
  // Task 14b: these numbers ratified by the controller (section 3).
  it('A1: real effort: most time under 75% of top speed, under 3% at 90% or more; bursts over 20 mph 20 to 200 a game, over 22 mph under 10; the fastest skater of a game 22 to 24.5 mph', () => {
    const x = m8();
    expect(x.cruiseShare).toBeGreaterThan(0.6); expect(x.cruiseShare).toBeLessThan(0.9);
    expect(x.topSpeedShare).toBeLessThan(0.03); expect(x.topSpeedShare).toBeGreaterThan(0);
    expect(x.bursts20PerGame).toBeGreaterThanOrEqual(20); expect(x.bursts20PerGame).toBeLessThanOrEqual(200);
    expect(x.bursts22PerGame).toBeLessThan(10);
    expect(x.fastestSkaterMph).toBeGreaterThanOrEqual(22); expect(x.fastestSkaterMph).toBeLessThanOrEqual(24.5);
    expect(x.fastestSkaterMphMax).toBeLessThanOrEqual(25.3); // nobody on his feet above the fastest top speed there is (a 99 Burner: 25.2 mph)
  }, 240_000);
  it('A1: skaters never overlap a goalie, and a race win never moves the puck to the winner', () => { expect(counters().goalieOverlapTicks).toBe(0); expect(counters().raceJumpTicks).toBe(0); }, 60_000);
  it('A1: players hold up at the blue line: under 10 offsides a game on seeds 1, 2, 3 and 8 (12 to 18 after Task 2, 7.75 after Task 5)', () => {
    const offsides = (r: GameResult): number => r.events.filter((e) => e.type === 'offside').length;
    const total = games().reduce((a, r) => a + offsides(r), 0) + offsides(simulateGame(gameSetup(8)));
    // Task 6 tightened this from 12 (point passes aimed inside the line); see task-5-report.md and task-6-report.md
    expect(total / 4).toBeLessThan(10);
  }, 60_000);
});

describe('A2: every player has a job (Task 4)', () => {
  it('A2: no two skaters of a team ever hold the same job', () => { expect(counters().duplicateJobTicks).toBe(0); }, 60_000);
  it('A2: standing still is under 9% of a skater\'s live time (was 17.5%)', () => { expect(m().stationaryShare).toBeLessThan(0.09); }, 60_000);
  // Task 12 close-out ruling 2: pooled over seeds 1-8 (seeds 1-3 read 0.499 after Task 12 changed the test rosters); bar unchanged.
  // Task 14b (controller ruling, section 3): 0.44 or more (was 0.50). It reads 0.46: men getting open now skate at 0.68
  // to 0.8 of their top speed, as do their checkers (real effort, Task 14); the get-open jobs are later work.
  it('A2: at least two attackers are open in at least 44% of offensive-zone time (was 40%; 0.50 until Task 14b)', () => { expect(m8().twoOpenShare).toBeGreaterThanOrEqual(0.44); }, 240_000);
  // Pooled over seeds 1-8 (Task 4 review, Important 2): one game's share varies by about 0.017, so three seeds left no margin.
  // Task 8: pooled over seeds 1-16, shared with the point-pass test.
  it('A2: the most dangerous option is shadowed in 60% to 90% of it (was 76%), seeds 1-16 pooled', () => {
    const share = m16().dangerShadowedShare;
    expect(share).toBeGreaterThan(0.60); expect(share).toBeLessThan(0.90);
  }, 240_000);
  // Task 10 close-out ruling 3: over 70%, pooled over seeds 1-8 (the design wanted 85%; forcing body contact at the net
  // front cut attempts to 41 and goals to 1.1 a team). Task 14 tunes the balance between box-outs and offence.
  it('A2: the net-front defender has inside position (nearer the net than his man, within 1.6 m of him) over 68% of the time he has one (seeds 1-8; controller ruling after Task 10: 0.6995 measured, closing to contact choked the offence; Task 14 tunes)', () => { const c = counters8(); expect(c.netFrontDefenderInside / c.netFrontDefenderTicks).toBeGreaterThan(0.68); }, 240_000);
  // Close-out: pooled over seeds 1-8 (it read 0.030 to 0.033 on three seeds); the bar is unchanged.
  it('A2: the side with the puck skates forward: under 3% of its time backward (seeds 1-8)', () => { expect(m8().backwardShareWithPuck).toBeLessThan(0.03); }, 240_000);
  // Task 4 review, Important 1 (0.564 before the fix, 0.657 after it). The coordinator asked for 0.75; with the carrier's
  // own decisions (Task 5) it reads about 0.61: see task-5-report.md.
  // Task 10: with engagements (a checker riding the carrier is held on him) it reads 0.803 on seeds 1-3 (0.761 before); the
  // bar is set just under that. The design wanted 0.75.
  it('A2: someone has the carrier: a defender within 3 m of a carrier in the zone he attacks on over 78% of its ticks', () => { expect(m().carrierPressedShare).toBeGreaterThan(0.78); }, 60_000);
});

describe('A3: decisions with the puck (Task 5)', () => {
  it('A3: no breakaway pass backward in three games', () => { expect(counters().breakawayBackPasses).toBe(0); }, 60_000);
  // Task 6 review, Important 1: measured BEFORE the kind cap (after it, it was 0 by construction).
  it('A3: the pick stays a draw: under 15% of decision points in normal play have one kind of option above 97% before the cap, and the cap binds on under 15%', () => {
    // Close-out: the cap pooled over seeds 1-8; the bar is unchanged.
    const c = counters8(); expect(c.normalDecisionPoints).toBeGreaterThan(1000);
    expect(c.normalCapBinds / c.normalDecisionPoints).toBeLessThan(0.15);
    // Task 12 close-out ruling 1: certainty is read over six generated team pairs (two games each), the mean under 0.15
    // and no pair over 0.17. The test teams alone read 0.156 after Task 12's rosters (0.141 before), while ten other
    // pairs read 0.132 to 0.142 (0.147 before): it was one pair of rosters, not the change. At the close-out: mean 0.138,
    // pairs 0.128 to 0.148.
    const pairs = pairCertainty();
    expect(pairs.reduce((x, y) => x + y, 0) / pairs.length).toBeLessThan(0.15); expect(Math.max(...pairs)).toBeLessThan(0.17);
  }, 240_000);
  // Close-out: pooled over seeds 1-8; the bar is unchanged.
  // Task 9 close-out ruling 2: pooled over seeds 1-16, under 0.37. Task 9 changed the composition of the decisions: with
  // fewer pucks changing hands (poke takes 35 -> 12 a game, hits that free the puck 41 -> 23) there are fewer "gained the
  // puck" decisions, which never count as flips (flips per other decision only 0.515 -> 0.531). Task 14 revisits.
  it('A3: the carrier keeps his mind: under 37% of his decisions change what he is doing (seeds 1-16)', () => { expect(counters16().carrierFlips / counters16().carrierDecisions).toBeLessThan(0.37); }, 240_000);
  // Task 14b (section 4; a sample change for the controller to ratify, bars unchanged): read on seeds 1-16. On seeds 1-3
  // passes out front read 1.67 (se 0.25 over those three games: red by 1.3 se); on seeds 1-16 3.0 (se 0.39), possessions
  // 18.3 (se 1.2), wraparounds 1.56 (se 0.27).
  it('A2/A3: behind the net is used: at least 8 possessions there, 2 passes out front and 0.3 wraparounds a game (seeds 1-16)', () => {
    expect(m16().behindNetPossessionsPerGame).toBeGreaterThanOrEqual(8); expect(m16().passesOutFrontPerGame).toBeGreaterThanOrEqual(2); expect(m16().wrapAttemptsPerGame).toBeGreaterThanOrEqual(0.3);
  }, 240_000);
});

describe('A3: passes that can be received, the puck on the blade (Task 6)', () => {
  it('A3: the carried puck is on the shooting side in over 99% of carrying ticks', () => { expect(counters().carryWrongSide / counters().carryTicks).toBeLessThan(0.01); }, 60_000);
  // Task 8: pooled over seeds 1-16. About 30 point passes a game: on three seeds completion moved by 0.11 with a change
  // that does not touch passing (0.80 to 0.69 on seeds 1-3, 0.77 to 0.73 on 1-8, 0.75 to 0.78 on 9-16).
  // Task 14b (controller ruling, section 3): completed 0.72 or more (was 0.75). It reads 0.72 to 0.74: point men are
  // covered tighter for the speed of a pass since Task 14's real effort; passes were not re-tuned (a passing pass is later work).
  // Measure change, owner-approved 2026-12-03 (final re-review C, A3): completion is split by the passer's pressure where
  // he decided it (measures.ts pointPassOpenCompletion / pointPassLowCompletion). The 0.72 bar is for the pass it was
  // written for, the point pass by an unpressured passer (pressure under 0.5). The pressured low-to-high pass (a pressured
  // carrier below the dots; possible since final-review fix 4) is measured apart with a sanity band from measurement.
  // Measured at d7645d5 on seeds 1-16: all point passes 0.717 (816 of 1,138); unpressured 0.737 (73 of 99, se 0.044:
  // thin); pressured low-to-high 0.706 (298 of 422, se 0.022), band 0.63 to 0.78 (three standard errors, rounded out).
  // (The re-review's "about 0.41" was inferred from totals; measured directly it is 0.706. The valuation predicts 0.544
  // for these passes: final-fix3-report.md.)
  it('A3: point passes stay in: over 90% kept (was 48%), at least 72% of the unpressured passer\'s completed and the pressured low-to-high pass 0.63 to 0.78, seeds 1-16 pooled', () => {
    const p = m16(); expect(p.pointPassKeptShare).toBeGreaterThan(0.90);
    expect(p.pointPassesOpenPerGame * 16).toBeGreaterThan(60); expect(p.pointPassOpenCompletion).toBeGreaterThanOrEqual(0.72);
    expect(p.pointPassesLowPerGame * 16).toBeGreaterThan(200); expect(p.pointPassLowCompletion).toBeGreaterThanOrEqual(0.63); expect(p.pointPassLowCompletion).toBeLessThanOrEqual(0.78);
  }, 240_000);
  // Task 7 review, Important 1 (controller ruling): with slow passes no longer immune to interception, completion is to
  // be 0.72 to 0.85 (it read 0.745 on seeds 1-8 and 1-16); pooled over seeds 1-16.
  // After Task 9 the band was lowered to 0.70 by ruling (pokes took the puck off fewer carriers). The Task 9 review fix (a
  // won poke takes the puck where it is won) brought it back to 0.723, so the bar is 0.72 again.
  // Task 10 close-out ruling 1: a tied-up receiver catches less (about 0.42 of his passes are completed), and the carrier's
  // valuation now sees it as execution does; completion still reads 0.701 pooled over seeds 1-16, so the bar is the
  // earlier ruled 0.70.
  it('A3: passes are completed 70% to 85% of the time (was 86.5%), seeds 1-16 pooled', () => { expect(m16().passCompletion).toBeGreaterThan(0.70); expect(m16().passCompletion).toBeLessThan(0.85); }, 240_000);
  // Task 14b (section 4; sample change for ratification, bar unchanged): seeds 1-16 (620 on seeds 1-3, se 16: 1.3 se
  // inside the bar; 642 on seeds 1-16, se 5).
  it('A3: 600 to 900 passes a game (seeds 1-16)', () => { expect(counters16().passes / 16).toBeGreaterThan(600); expect(counters16().passes / 16).toBeLessThan(900); }, 240_000);
  // A pickup: a loose puck or a pass taken (tryPickup) or a pass picked off; the move beyond the puck's own travel that
  // tick. Contest hand-overs (races, battles) have their own measures.
  // Task 6 review, Minor 8: the carried puck's step limit keeps it to about 0.4 m (it read 1.18 before that limit).
  // Close-out: read on seeds 1-8 (the largest of eight games); the bar is unchanged.
  it('A3: a pickup moves the puck at most 0.6 m beyond its own travel (seeds 1-8)', () => { expect(counters8().pickupSnapMax).toBeLessThanOrEqual(0.6); }, 240_000);
  // Task 8 review, Minor 3: the 0.4 m carry step (game.test.ts, seeds 1-3) holds on seeds 1-16 too, a frame push included.
  it('A3: a continuously carried puck never moves more than its 0.4 m step, seeds 1-16', () => { expect(countGames(Array.from({ length: 16 }, (_, i) => i + 1)).carryStepMax).toBeLessThanOrEqual(0.4 + 1e-9); }, 240_000);
  // Task 8 review, Minor 1: no save is made beyond the goalie's reach.
  it('A4: every save is made within the goalie\'s reach: the crossing is at most 1.6 m from his centre', () => {
    for (const r of games()) for (const e of r.events) if (e.type === 'save') expect(Math.abs(e.detail.cross.side)).toBeLessThanOrEqual(1.6 + 1e-9);
  }, 60_000);
  // At 1763a70, 1 to 3 goals a game came from a pass, rim or clear that slid in with no shot (1.6 a game over seeds 1-8;
  // 0.375 after the Task 5 review fixes, 0 or 1 in eight games after Task 6).
  // Close-out ruling 6: the two in seeds 1-8 were traced (a lead pass aimed into the goal mouth, a pass from in front to a
  // man behind the goal line, blind passes across his own crease: passing.ts planPass now refuses them); the guard is
  // pooled over seeds 1-16 with at most 2.
  it('A3: a pass almost never slides into the net: at most two goals in seeds 1-16 from a pass, rim, dump or clear with no shot', () => {
    expect(countGames(Array.from({ length: 16 }, (_, i) => i + 1)).passGoals).toBeLessThanOrEqual(2);
  }, 240_000);
});

describe('A4: attempts (Task 7)', () => {
  // Task 7 review, Important 3: checked event by event (the record's own sums cannot disagree with each other).
  it('A4: every shot release has exactly one outcome (block, miss, post or shot), every shot one save or goal, and the record\'s attempts are the shot releases', () => {
    for (const r of games()) {
      const outcomes = new Map<string, string[]>(), releases: GameEvent[] = [];
      for (const e of r.events) {
        if (e.type === 'release' && e.detail.kind === 'shot') { releases.push(e); outcomes.set(`${e.tick}:${e.playerId}`, []); }
        if (e.type === 'block' || e.type === 'miss' || e.type === 'post' || (e.type === 'shot' && e.detail.releaseTick !== null)) {
          // After a tip the outcome is the tipper's, and tippedFrom names the shooter whose release it was.
          const shooter = e.type === 'block' ? e.otherId : e.detail.tippedFrom ?? e.playerId;
          const k = `${e.detail.releaseTick}:${shooter}`;
          expect(outcomes.has(k), `${e.type} at ${e.tick} has no shot release`).toBe(true);
          outcomes.get(k)!.push(e.type);
        }
        // A puck that goes in without a shot is a goal with releaseTick null, and nothing else.
        if (e.type === 'shot') expect(e.detail.releaseTick).not.toBeNull();
      }
      for (const [k, o] of outcomes) expect(o.length, `release ${k}: ${o.join(',')}`).toBe(1);
      // Each shot on goal: exactly one save or goal, before the next shot.
      let open: GameEvent | null = null;
      for (const e of r.events) {
        if (e.type === 'shot') { expect(open).toBeNull(); open = e; }
        else if (e.type === 'save' || (e.type === 'goal' && e.detail.releaseTick !== null)) { expect(open).not.toBeNull(); expect(e.tick - open!.tick).toBeLessThanOrEqual(4); open = null; }
      }
      expect(open).toBeNull();
      for (const side of ['home', 'away'] as const) {
        const rel = releases.filter((e) => e.side === side);
        expect(r.team[side].attempts).toBe(rel.length);
        expect(r.team[side].shots).toBe(r.events.filter((e) => e.type === 'shot' && e.side === side).length);
      }
      // A player's attempts: the outcomes credited to him (a tipped shot is the tipper's; a block is the shooter's).
      const credited = (id: string): number => r.events.filter((e) => ((e.type === 'shot' || e.type === 'miss' || e.type === 'post') && e.playerId === id) || (e.type === 'block' && e.otherId === id)).length;
      for (const p of r.players) expect(p.attempts, p.id).toBe(credited(p.id));
    }
  }, 60_000);
  // Task 14b (section 4; sample change for ratification, bar unchanged): seeds 1-16 (7.8 on seeds 1-3 with se 1.3; 7.8 on
  // seeds 1-16 with se 0.47).
  it('A4: defencemen shoot: at least 6 attempts a team a game from the defence (was 2; seeds 1-16)', () => { expect(m16().defenceAttemptsPerTeam).toBeGreaterThanOrEqual(6); }, 240_000);
  it('A4: attempts are 42 to 75 a team a game and shots on goal 22 to 40 (guard rail, not the target)', () => {
    // Task 10 close-out ruling 6: attempts are read pooled over seeds 1-8 (51.0 on seeds 1-3 against 45).
    // Task 12 close-out ruling 2: the floor is 42 until Task 14 (Task 12's styles changed the test rosters: 46.6 -> 44.7
    // on seeds 1-8 with the same play).
    expect(m8().attemptsPerTeam).toBeGreaterThan(42); expect(m8().attemptsPerTeam).toBeLessThan(75);
    const sog = sum(games().map((r) => r.team.home.shots + r.team.away.shots)) / 6; expect(sog).toBeGreaterThan(22); expect(sog).toBeLessThan(40);
  }, 240_000);
  // Task 8: backhands were 31% of attempts after Task 7 (a shooter facing across the ice or away from the net shot off the
  // backhand); roughly a tenth is realistic.
  // Task 9: pooled over seeds 1-16 (one game reads 1.9% to 11.6% by itself; seeds 1-3 read 4.5% after Task 9, 6.4% on
  // seeds 1-16); the bars are unchanged.
  it('A4: backhands are 5% to 20% of attempts (seeds 1-16)', () => {
    const c = countGames(Array.from({ length: 16 }, (_, i) => i + 1)), bh = c.attemptsBackhand / c.attempts;
    expect(bh).toBeGreaterThan(0.05); expect(bh).toBeLessThan(0.20);
  }, 240_000);
  it('A4: every release of a shot names its type', () => { for (const r of games()) for (const e of r.events) if (e.type === 'release') expect(e.detail.shotType === null).toBe(e.detail.kind !== 'shot'); }, 60_000);
});

describe('A4: saves, rebounds and tips (Task 8)', () => {
  it('A4: every shot on goal is followed by exactly one save or goal by the same goalie within 4 ticks, and no save comes without its shot', () => {
    for (const r of games()) {
      let open: GameEvent | null = null;
      for (const e of r.events) {
        if (e.type === 'shot') { expect(open).toBeNull(); open = e; }
        else if (e.type === 'save' || (e.type === 'goal' && e.detail.releaseTick !== null)) {
          expect(open).not.toBeNull(); expect(e.tick - open!.tick).toBeLessThanOrEqual(4);
          expect(e.type === 'save' ? e.playerId : e.otherId).toBe(open!.otherId);
          open = null;
        }
      }
      expect(open).toBeNull();
    }
  }, 60_000);
  it('A4: rebounds exist: 15% to 50% of saves leave one, and there are at least 2.5 second chances a game (was 2.3)', () => {
    const saves = games().flatMap((r) => r.events.filter((e) => e.type === 'save'));
    const rb = saves.filter((e) => e.type === 'save' && e.detail.kind === 'rebound').length / saves.length;
    // Close-out: second chances are pooled over seeds 1-8 (3.7 to 6.7 on three seeds by the roll); the bar is unchanged.
    // Task 9 close-out ruling 3: pooled over seeds 1-16, at least 4. On 16 seeds it was under 6 at every recent commit (5.31
    // before the Task 8b review fix, 5.5 after it, about 4.5 after Task 9); Task 14 tunes rebounds to the design's target
    // (about a fifth to a quarter of goals from rebounds and tips together).
    // Task 11 close-out ruling 1: at least 3 (3.25 at the close-out). Collapse defenders holding the front of the net and
    // point men no longer chasing every loose puck are correct hockey and cost second chances; Task 14 tunes rebounds
    // and second chances to the design's target.
    // Task 14b (controller ruling, section 3): at least 2.5 here (3 to 8 on the scorecard's 300 games). Rebounds exist
    // (0.37 of saves) but few attackers reach them: the design's 8 to 20 needs more net-front offence (the shooter and the
    // weak-side man crashing the net), carried to Part B.
    expect(rb).toBeGreaterThan(0.15); expect(rb).toBeLessThan(0.50); expect(m16().reboundChancesPerGame).toBeGreaterThanOrEqual(2.5);
  }, 240_000);
  it('A4: tips happen: at least 2 a game, some on goal', () => {
    // Task 9 review fix: read pooled over seeds 1-16 (seeds 1-3 read 1.33 after it, 3.0 before, while seeds 1-16 went 2.94
    // -> 3.25: one game reads 1 to 8); the bar is unchanged.
    const tips = counters16().tips / 16;
    expect(tips).toBeGreaterThanOrEqual(2);
    expect(games().some((r) => r.events.some((e) => e.type === 'shot' && e.detail.tippedFrom !== null))).toBe(true);
  }, 60_000);
  it('A4: the puck never moves further in a tick than its speed allows at a save or a tip', () => {
    expect(counters().saveJumpTicks).toBe(0);
  }, 60_000);
});

// 'A3: decisions at decision points' (48 games) is in look-interval.test.ts, in the calibration (slow) suite (Task 13b).

describe('A2/A4: the net front (Task 8 fix round 2)', () => {
  // Close-out ruling 4: pooled over seeds 1-8, and 45% for now (it reads 48 to 49%: a quarter of the spells end with a pass
  // to the net-front man). Task 10 (engagements at the net) restores the 50% bar.
  // Task 10: restored to 50% (an attacker boxed out fights for the spot).
  // Measure change, owner-approved 2026-12-03 (final re-review C, A2): a spell that ends because he receives a pass (one is
  // on its way to him, or he has taken one made to him during the spell) is the net-front job done, not the spot lost, so
  // it is left out. Bar unchanged at 0.50. Measured at d7645d5 on seeds 1-8: 2,160 spells, 800 end on a pass; 0.489 with
  // them, 0.548 without.
  it('A2: the net-front man holds his job: at least 50% of his spells in the zone last 2.5 s or more (spells ended by a pass to him left out), seeds 1-8', () => {
    const c = counters8(); const n = c.netFrontHolds - c.netFrontPassEnds, long = c.netFrontHoldsLong - c.netFrontPassEndsLong;
    expect(n).toBeGreaterThan(100); expect(long / n).toBeGreaterThanOrEqual(0.50);
  }, 240_000);
  // Task 14b (controller ruling, section 3): read on seeds 1-16, at least 0.30 (was 0.40 on seeds 1-3). Three games hold
  // 30 to 40 such saves, a noise of about 0.08; with the honest V.traffic (Task 14) point men also shoot without the screen.
  it('A4: an attacker is within 4 m of the net on at least 30% of saves of shots from 11 m or more (seeds 1-16)', () => {
    const c = counters16(); expect(c.pointShotSaves).toBeGreaterThan(150); expect(c.pointShotSavesNear / c.pointShotSaves).toBeGreaterThanOrEqual(0.30);
  }, 240_000);
});

describe('A3/A4: shot volume and decision rate (Task 8b)', () => {
  it('A3: the carrier decides at most 3,200 times a game (was 5,300; 6,700 on a clock)', () => { expect(counters().carrierDecisions / 3).toBeLessThanOrEqual(3200); }, 60_000);
  // Close-out ruling 1: under 35% for now, pooled over seeds 1-8. 47% of the decisions made in the zone are made with a
  // checker within 1.8 m, and a poor option still takes 3 to 7% of a draw, so the share of attempts follows the share of
  // decisions. Task 10 (engagements: a tied-up man cannot get a shot off) must bring it under 20%.
  // Task 10 close-out ruling 4: the 20% target is dropped. Two thirds of these shots have the checker 1.0 to 1.8 m away
  // with no body contact (no engagement): the rushed-shot rule (Task 8b) covers that case. It reads 0.31 after Task 10.
  it('A4: a pressured shot is a poor shot: under 38% of attempts are let go with a checker in stick reach (was 49%)', () => {
    // Task 9 close-out ruling 5: pooled over seeds 1-16 (0.349 on seeds 1-8 and 0.302 on 9-16 after Task 9).
    // Task 14b (controller ruling, section 3): under 0.38 (was 0.35). It reads 0.33 to 0.36 from one tuning pass to the
    // next on seeds 1-16: the bar was at the noise.
    const c = counters16(); expect(c.attempts).toBeGreaterThan(100); expect(c.attemptsInReach / c.attempts).toBeLessThan(0.38);
  }, 240_000);
  // Close-out ruling 2: the far shots of normal play that count are the UNSCREENED ones (no teammate at the net or in the
  // goalie's sight line: measures.ts attemptsNormalFarBare); the screened ones are what "long shots wait for traffic"
  // asks for and are reported beside them (task-8b-report.md). Pooled over seeds 1-8.
  // Task 14b (controller ruling, section 3): read on seeds 1-16, pressure down low in close under 30 a game (was 25 on
  // seeds 1-8). Patience 1.1 (Task 14, the declared dial) lets more pressured shots go from in close; it read 26.9.
  it('A4: no source floods the net: odd-man rushes from 11 m or more and unscreened shots from 11 m or more in normal play are each under 25 attempts a game, pressure down low in close under 30 (were 42, 45 and 97; seeds 1-16)', () => {
    const c = counters16(), n = SEEDS16.length;
    expect(c.attemptsOddManFar / n).toBeLessThan(25); expect(c.attemptsLowClose / n).toBeLessThan(30); expect(c.attemptsNormalFarBare / n).toBeLessThan(25);
    // The sources are reported whole: every attempt has one.
    expect(c.attemptsOddManFar + c.attemptsOddManClose + c.attemptsLowClose + c.attemptsLowFar + c.attemptsNormalFar + c.attemptsNormalClose + c.attemptsBreakaway + c.attemptsOther).toBe(c.attempts);
  }, 240_000);
});

describe('icing and the hard clear (Task 13b)', () => {
  // Task 13 close-out: icing was called 1.63 times a game (an NHL game has about 7 or 8): nothing fired the puck down the
  // ice. With the hard clear (options.ts, actions.ts executeHardClear) it reads between 4 and 12 a game.
  it('icing is called 4 to 12 times a game, and defenders clear it hard (seeds 1-16)', () => {
    const c = counters16(), n = SEEDS16.length;
    expect(c.icings / n).toBeGreaterThanOrEqual(4); expect(c.icings / n).toBeLessThanOrEqual(12);
    expect(c.hardClears / n).toBeGreaterThan(5);
  }, 240_000);
  // Task 13 review, Minor 4: the line-up's safety limit (25 s) is never what drops the puck.
  it('no faceoff setup runs to the safety limit (seeds 1-16)', () => { expect(counters16().faceoffs).toBeGreaterThan(500); expect(counters16().faceoffCapped).toBe(0); }, 240_000);
});

describe('A5: battling for position (Task 10)', () => {
  // Close-out ruling 6: the engaged share and the count are read pooled over seeds 1-8 (thin on three seeds); bars unchanged.
  // Task 7: a sustained contact (opponents touching for 10 ticks or more) counts as well as an engagement (measures.ts).
  it('A5: battling is constant: some pair is engaged or in a sustained contact in over 30% of live time (seeds 1-8)', () => { expect(counters8().engagedTicks / counters8().liveTicks).toBeGreaterThan(0.30); }, 240_000);
  // Close-out ruling 5: contacts where one man is already engaged with someone else or in a staged contest are left out
  // (measures.ts): he cannot take this engagement.
  // Task 7: or in a recorded contact (state.contacts) touching on that tick.
  it('A5: opponents in contact for over 0.3 s are engaged or in a recorded contact in over 80% of cases', () => {
    const c = counters(); expect(c.contactOver03Free).toBeGreaterThan(500); expect(c.contactOver03Engaged / c.contactOver03Free).toBeGreaterThan(0.80);
  }, 60_000);
  // Measure change, owner-approved 2026-12-03 (final re-review C, A5): a board or net-front battle that takes over an
  // engagement, after which the same pair is engaged again on the tick the battle ends or the next, is one fight and is
  // counted once (measures.ts engagementCount). Ceiling unchanged at 1,650. Measured at d7645d5 on seeds 1-8: 1,735.9 a
  // game counted as before, 91.4 of them resumed after a battle, 1,644.5 counted once (seeds 1,603 to 1,682). Thin: if an
  // honest change moves it over, the owner-approved fallback is a ceiling of 1,900 with the measurement stated here.
  // Task 7: box-outs and tie-ups only (the ride and the lean are contacts now); 1,688 a game before, with them.
  it('A5: 250 to 900 engagements a game (box-outs and tie-ups; was 250 to 1,650 with rides and leans), a battle\'s takeover counted once (seeds 1-8)', () => { const n = counters8().engagements / SEEDS8.length; expect(n).toBeGreaterThan(250); expect(n).toBeLessThan(900); }, 240_000);
});

describe('A5: battles the winner wins (Task 9)', () => {
  // Task 14b (section 4; sample change for ratification, bar unchanged): seeds 1-16 (0.658 on seeds 1-3 with se 0.042;
  // 0.684 on seeds 1-16 with se 0.015).
  it('A5: the battle winner comes away with it in over 60% of decided battles (was 23%; seeds 1-16)', () => { expect(m16().battleWinnerCameAwayShare).toBeGreaterThan(0.60); }, 240_000);
  it('A5: when a battle gives the puck to someone, it is the winner in over 85% (was 4%)', () => { expect(m().battleToWinnerIsWinnerShare).toBeGreaterThan(0.85); }, 60_000);
  it('A5: fewer battles end with nobody winning: under 14 a game (was 36)', () => { expect(m().battlesNoWinnerPerGame).toBeLessThan(14); }, 60_000);
  // Task 14b (controller ruling, section 3): read on seeds 1-16. Contact and flow, Task 8: with degrees gone a fall is
  // balance running out, and most finished checks do not put a man down (the design's call: 10% to 35%).
  it('A5: 10% to 35% of landed hits put the man down (was 30% to 70% with degrees; seeds 1-16)', () => { expect(m16().knockdownShare).toBeGreaterThan(0.10); expect(m16().knockdownShare).toBeLessThan(0.35); }, 240_000);
  // Review Focus 4 for the whole game, on seeds 1-16 (controller): measures.ts puckJumpTicks counts live ticks on which the
  // puck moves further than its speed allows (0.05 m of slack; a carried puck may swing with the blade, 0.2 m a tick
  // beyond his travel), or goes to a new carrier's blade from more than 1.2 m.
  // Task 9 close-out ruling 4: a defender who has the carrier closes on him when he shields the puck (job-targets.ts
  // takeCarrier); a 15 s stand-off along the boards with a winger shadowing at 2.5 m broke the robustness file.
  // Contact and flow, Task 9: engaged is now a contact with an opponent, a poke check or a battle (measures.ts).
  it('a protecting carrier is in a contact, a poke check or a battle within 3 s in at least 95% of cases (seeds 1-16)', () => {
    const c = counters16(); expect(c.protectSpells).toBeGreaterThan(500); expect(c.protectEngaged / c.protectSpells).toBeGreaterThanOrEqual(0.95);
  }, 240_000);
  it('no teleport: on a live tick the puck never moves further than its speed allows, 1.2 m when it changes hands (seeds 1-16)', () => {
    expect(countGames(Array.from({ length: 16 }, (_, i) => i + 1)).puckJumpTicks).toBe(0); expect(m16().maxPuckJump).toBeLessThanOrEqual(1.2);
    // Task 14 (thin guard; the 1.12 m bar ratified by the controller, Task 14b): with margin under the 1.2 m bar. Hand-overs are capped at 1.0 m (board battles, pucks in the feet) and a puck
    // his blade reached on its way is taken where it passed the blade; the largest read is 1.08 m on seeds 1-32.
    expect(m16().maxPuckJump).toBeLessThanOrEqual(1.12);
  }, 240_000);
  // Task 11 close-out ruling 6: the same on both teams playing the default tactics (the natural ones are the set above).
  // Three jump ticks there were pucks knocked loose by a poke that bounced off a post the same tick: the measure now
  // takes the loose speed from the contestEnd event (detail.looseSpeed).
  it('no teleport with both teams on the default tactics (seeds 1-16)', () => {
    const games16 = Array.from({ length: 16 }, (_, i) => observeGame(defaultTactics(gameSetup(i + 1))));
    expect(games16.reduce((a, g) => a + g.counters.puckJumpTicks, 0)).toBe(0);
    expect(Math.max(...games16.map((g) => g.maxPuckJump))).toBeLessThanOrEqual(1.2);
  }, 600_000);
});

describe('flow, contact and cherry picking: the baseline (Task 1)', () => {
  // Today's values (findings-contact-and-flow.md section 1, seeds 1-8), pinned before the contact model changes them.
  // Task 7 fix round 1 (controller ruling): the two baseline pins became one-sided, "not worse than the baseline".
  // Task 9 replaced the two one-sided baseline pins (standstill at most 10% / 5.5% in open ice; at most 265 open-ice
  // battles a game) with the bars of the flow tests below.
  // Task 7 set the stopped clause at under 20% until the open-ice battle went; Task 9 sets the plan's bar (at most 10%).
  it('flow: a carrier in open-ice contact keeps skating: over 72% of contacts begun at 2 m/s or more never drop under 2 m/s (was 68%), at most 10% stop (was 20.4% before Task 7)', () => {
    expect(m8().carrierThroughContactShare).toBeGreaterThan(0.72); expect(m8().carrierStoppedInContactShare).toBeLessThanOrEqual(0.10);
  }, 240_000);
  it('flow: no battle in open ice (was 233 a game)', () => { expect(counters8().openIceBattles).toBe(0); }, 240_000);
  it('flow: open-ice standstill is under 1.6% of live time (was 4.67%), all standstill under 5.0% (was 9.0%), under 35 spells of 1 s or more a game (was 76)', () => {
    expect(m8().standstillOpenIceShare).toBeLessThan(0.016); expect(m8().standstillShare).toBeLessThan(0.050); expect(m8().standstillSpells1sPerGame).toBeLessThan(35);
  }, 240_000);
  // Contact and flow, Task 11: the boards battle's stages are shorter (TUNING.boardBattle.stages). (At 1e0f6bb, before
  // them: 1.87 s and 1.49% on seeds 1-8.)
  it('flow: a boards battle on a carrier lasts under 1.4 s on average (was 1.98), and boards standstill is under 2.5% of live time (was 3.22%)', () => {
    expect(m8().boardBattleOnCarrierSeconds).toBeLessThan(1.4); expect(m8().standstillBoardsShare).toBeLessThan(0.025);
  }, 240_000);
  it('flow: the net front does not pay for it: standstill there under 1.4% (was 1.12%)', () => { expect(m8().standstillNetFrontShare).toBeLessThan(0.014); }, 240_000);
  it('flow: a carrier stands shielding with nobody on him under 20 s a game (was 80)', () => { expect(m8().shieldAloneStandSecondsPerGame).toBeLessThan(20); }, 240_000);
  it('flow: the carrier is seated in a contest that steers him under 2% of live time (was about 5%)', () => { expect(m8().carrierSeatedShare).toBeLessThan(0.02); }, 240_000);
  // Task 2 (forwards cover from where the play is) replaced the cherry baseline (27% to 34%, 85 to 120 spells) with its bar.
  // Fix round 1 (controller ruling): the 12% bar is on loitering (a forward beyond the red line not skating back at 2 m/s
  // or more and not on f1); the raw half share, which counts the trip back too, is information with a ceiling (17.4% at
  // Task 2, was 30.3%).
  it('cherry picking: their carrier in our half, a forward loiters beyond the red line under 12% of the time, in under 25 spells of 2 s a game (was 102); in our zone under 8% (was 21.0%); beyond their last man under 3%', () => {
    expect(m8().cherryLoiterShare).toBeLessThan(0.12); expect(m8().cherrySpells2sPerGame).toBeLessThan(25);
    expect(m8().cherryZoneShare).toBeLessThan(0.08); expect(m8().cherryLowBeyondLastShare).toBeLessThan(0.03);
  }, 240_000);
  it('cherry picking (information): any forward beyond the red line, the trip back included, under 19% of the time their carrier is in our half (17.4% at Task 2; was 30.3%)', () => {
    expect(m8().cherryHalfShare).toBeLessThan(0.19);
  }, 240_000);
  it('cherry picking: the points are still covered: defencemen take 6 to 20 attempts a team (seeds 1-8)', () => {
    expect(m8().defenceAttemptsPerTeam).toBeGreaterThanOrEqual(6); expect(m8().defenceAttemptsPerTeam).toBeLessThanOrEqual(20);
  }, 240_000);
  // Task 5 replaced the falls baseline (6 to 16 a game) with the contact model's own bars; Task 13 (the plan: the guard
  // rails become the bars) sets the re-tune's 6 to 16 (was 4 to 20 before the re-tune).
  it('contact: 6 to 16 falls a game and under 10% of them in a pile (seeds 1-8)', () => {
    expect(m8().fallsPerGame).toBeGreaterThanOrEqual(6); expect(m8().fallsPerGame).toBeLessThanOrEqual(16); expect(m8().fallClusterShare).toBeLessThan(0.10);
  }, 240_000);
  it('contact: no fall lasts under 0.4 s or over 2.5 s (seeds 1-8)', () => {
    expect(m8().minFallSeconds).toBeGreaterThanOrEqual(0.4); expect(m8().maxFallSeconds).toBeLessThanOrEqual(2.5);
  }, 240_000);
});

describe('contact: hits are intent plus the contact (Task 8)', () => {
  it('contact: outcomes are continuous, not three-valued: among hits, balance lost and speed knocked off line each fall in at least 7 of 10 bins with 2% or more, no bin over 35% (seeds 1-16)', () => {
    expect(m16().balBinsFilled).toBeGreaterThanOrEqual(7); expect(m16().balMaxBinShare).toBeLessThanOrEqual(0.35);
    expect(m16().knockBinsFilled).toBeGreaterThanOrEqual(7); expect(m16().knockMaxBinShare).toBeLessThanOrEqual(0.35);
  }, 240_000);
  it('contact: the puck is not decided by a pick: by thirds of impulse the share of carriers who lose it rises, the lowest above 0 (floor ruled by the controller: above zero), the highest at most 90% (seeds 1-16)', () => {
    const [lo, mid, hi] = m16().puckLossByImpulse;
    expect(lo).toBeGreaterThan(0); expect(mid).toBeGreaterThan(lo); expect(hi).toBeGreaterThan(mid); expect(hi).toBeLessThanOrEqual(0.90);
  }, 240_000);
  it('contact: the stronger man wins 60% to 75% of comparable contacts (seeds 1-16, at least 150 of them)', () => {
    expect(counters16().comparable).toBeGreaterThanOrEqual(150); expect(m16().strongerWinsShare).toBeGreaterThanOrEqual(0.60); expect(m16().strongerWinsShare).toBeLessThanOrEqual(0.75);
  }, 240_000);
  // Task 13 (the plan: the guard rails become the bars): 20 to 25 hits a team a game, the re-tune's band (was the guard rail 12 to 35 before the re-tune).
  it('contact: 20 to 25 hits a team a game (seeds 1-8)', () => {
    const n = counters8().hits / (2 * SEEDS8.length); expect(n).toBeGreaterThanOrEqual(20); expect(n).toBeLessThanOrEqual(25);
  }, 240_000);
});

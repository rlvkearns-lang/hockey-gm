import { describe, it, expect } from 'vitest';
import { setTeamPhase } from '../src/commit';
import { DT } from '../src/constants';
import { goalieTick } from '../src/goalie';
import { coverSpot, jobWant, LIMITED_COVER, limitCover, openSpot, pointMen } from '../src/job-targets';
import type { Want } from '../src/commit';
import { RINK } from '../src/rink';
import { TUNING } from '../src/tuning';
import { assignTeamJobs, jobsFor } from '../src/jobs';
import { jobAnchor } from '../src/job-targets';
import { laneOpen } from '../src/lanes';
import { assignJobs as assignAll } from '../src/team-play';
import type { GameState, Job, PlayerDef, Side } from '../src/types';
import type { Vec2 } from '../src/vec';
import { segDistXY } from '../src/vec';
import { def, defs, g, place, skater, stateWith, tactics } from './helpers';

const assignJobs = assignAll;
const goalieDefs: Map<string, PlayerDef> = new Map([
  ['home-G', def({ id: 'home-G', position: 'G', goalie: g(70) })],
  ['away-G', def({ id: 'away-G', position: 'G', goalie: g(70) })],
]);
const jobsOf = (st: GameState, side: Side): Job[] => st.skaters.flatMap((s, i) => (s.onIce && s.side === side ? [st.plans[i]!.job] : []));

describe('every player has a job', () => {
  it.each([['home', 22], ['home', 2], ['home', -20], ['away', 22], ['away', 2], ['away', -20]] as const)('carrier %s at x %s: five different jobs a side', (side, x) => {
    const st = stateWith({ carrier: side, puckX: x }); setTeamPhase(st); assignJobs(st, defs, tactics);
    for (const sd of ['home', 'away'] as const) { const js = jobsOf(st, sd); expect(new Set(js).size).toBe(5); for (const j of js) expect(['press', 'shape']).not.toContain(j); }
  });
  it('in the offensive zone: net front, low support, high forward and two points', () => {
    const st = stateWith({ carrier: 'home', puckX: 22, puckY: 9, carrierSlot: 'LD' }); setTeamPhase(st); assignJobs(st, defs, tactics);
    expect(jobsOf(st, 'home').sort()).toEqual(['carrier', 'highForward', 'lowSupport', 'netFront', 'pointWeak'].sort());
  });
  it('the offence orders the offensive-zone jobs: a cycle team puts its low support first, a point-shot or rush team the net-front man (Task 11 brief, review fix; the net-front man is still handed out first, Task 8b)', () => {
    const st = stateWith({ carrier: 'home', puckX: 22, puckY: 9, carrierSlot: 'LD' }); setTeamPhase(st);
    const t = (offence: 'cycle' | 'pointShots' | 'rush') => ({ ...tactics.home, offence });
    expect(jobsFor(st, 'home', t('cycle'))[0]).toBe('lowSupport'); expect(jobsFor(st, 'home', tactics.home)[0]).toBe('lowSupport');
    expect(jobsFor(st, 'home', t('pointShots'))[0]).toBe('netFront'); expect(jobsFor(st, 'home', t('rush'))[0]).toBe('netFront');
    // A forward carrying it deep (who takes one forward's job himself): a cycle team still puts low support first.
    const deep = stateWith({ carrier: 'home', puckX: 25, puckY: 2, carrierSlot: 'LW' }); setTeamPhase(deep);
    expect(jobsFor(deep, 'home', t('cycle'))[0]).toBe('lowSupport'); expect(jobsFor(deep, 'home', t('pointShots'))[0]).not.toBe('lowSupport');
  });
  it('in his own zone each man covers a man or a lane: wingers on the points, a defenceman at the net', () => {
    const st = stateWith({ carrier: 'home', puckX: 22, puckY: 9 }); setTeamPhase(st); assignJobs(st, defs, tactics);
    expect(jobsOf(st, 'away').sort()).toEqual(['dCorner', 'dNet', 'dzCentre', 'wingStrong', 'wingWeak'].sort());
    const w = st.plans[st.skaters.findIndex((s) => s.id === 'away-LW')]!; expect(w.markId === 'home-LD' || w.markId === 'home-RD').toBe(true);
  });
  it('the net-front defender stands between his man and the net', () => {
    const st = stateWith({ carrier: 'home', puckX: 12, puckY: 9, carrierSlot: 'LD' }); place(st, 'home:C', 24.5, 0.8); setTeamPhase(st); assignJobs(st, defs, tactics);
    const i = st.plans.findIndex((p, k) => p.job === 'dNet' && st.skaters[k]!.side === 'away'); const t = st.skaters[i]!.target;
    expect(segDistXY(t.x, t.y, 24.5, 0.8, 27.13, 0)).toBeLessThan(0.3); expect(t.x).toBeGreaterThan(24.5);
  });
  it('the first forechecker goes at the puck, the third stays high', () => {
    const st = stateWith({ carrier: 'away', puckX: 22 }); setTeamPhase(st); assignJobs(st, defs, tactics);
    const tx = (job: Job): number => st.skaters[st.plans.findIndex((p, k) => p.job === job && st.skaters[k]!.side === 'home')]!.target.x;
    expect(tx('f1')).toBeGreaterThan(tx('f3') + 5);
  });
  it('a man holding a job keeps it when another is 2 m nearer its spot, and loses it at 4 m', () => {
    // Home forechecks (away carries deep in its own zone, the puck in the middle): the strong-side line spot is (7, 7).
    const jobsWith = (rdY: number): (Job | null)[] => {
      const st = stateWith({ carrier: 'away', puckX: 22 }); setTeamPhase(st);
      const ld = st.skaters.findIndex((s) => s.id === 'home-LD'), rd = st.skaters.findIndex((s) => s.id === 'home-RD');
      st.plans[ld]!.job = 'dLineStrong'; st.plans[rd]!.job = 'dLineWeak';
      place(st, 'home:LD', 7, 2); place(st, 'home:RD', 7, rdY);                                    // LD 5 m from the spot
      const out = assignTeamJobs(st, 'home', defs, tactics.home);
      return [out[ld]!, out[rd]!];
    };
    expect(jobsWith(4)).toEqual(['dLineStrong', 'dLineWeak']);                                      // RD 3 m from it: 2 m nearer
    expect(jobsWith(6)).toEqual(['dLineWeak', 'dLineStrong']);                                      // RD 1 m from it: 4 m nearer
  });
  it('a man keeps his job inside its hold, then hands it on', () => {
    const st = stateWith({ carrier: 'away', puckX: 22 }); setTeamPhase(st); assignJobs(st, defs, tactics);
    const ld = st.skaters.findIndex((s) => s.id === 'home-LD'), rd = st.skaters.findIndex((s) => s.id === 'home-RD');
    const strong = st.plans[ld]!.job === 'dLineStrong' ? ld : rd, other = strong === ld ? rd : ld;
    st.plans[strong]!.targetTick = st.tick;                                                          // just issued
    st.skaters[strong]!.pos = { x: 7, y: -6 }; st.skaters[other]!.pos = { x: 7, y: 7 };
    st.tick += 2; assignJobs(st, defs, tactics);
    expect(st.plans[strong]!.job).toBe('dLineStrong'); expect(st.plans[other]!.job).not.toBe('dLineStrong');
    st.tick += 11; let handed = -1;                                                                  // 0.43 s since it was issued
    for (let t = 0; t < 6 && handed < 0; t++) { st.tick++; assignJobs(st, defs, tactics); if (st.plans[other]!.job === 'dLineStrong') handed = st.tick; }
    expect(handed).toBeGreaterThan(0); expect(st.plans[other]!.reason).toBe('newJob'); expect(st.plans[other]!.targetTick).toBe(handed);
    expect(st.plans[strong]!.job).toBe('dLineWeak');
  });
  it('getting open is active: a covered man moves to a spot the carrier can reach', () => {
    const st = stateWith({ carrier: 'home', puckX: 22, puckY: 9 }); const out = { x: 0, y: 0 };
    const hf = skater(st, 'home', 'C'); place(st, 'home:C', 16, 2); place(st, 'away:C', 18.5, 5);        // a defender on the lane
    expect(laneOpen(st, 'home', st.puck.pos, hf.pos)).toBe(false);
    openSpot(st, hf, { x: 16, y: 2 }, 3, out);
    expect(laneOpen(st, 'home', st.puck.pos, out)).toBe(true); expect(Math.hypot(out.x - 16, out.y - 2)).toBeGreaterThan(1.5);
  });
  it('taking a lane away: a covering winger shades into the lane to his point man, stick in it', () => {
    const st = stateWith({ carrier: 'home', puckX: 24, puckY: 9 }); const out = { x: 0, y: 0 }; const mark = skater(st, 'home', 'LD'); place(st, 'home:LD', 9.1, 8.5);
    coverSpot(st, skater(st, 'away', 'RW'), mark, 3, out);
    expect(segDistXY(out.x, out.y, st.puck.pos.x, st.puck.pos.y, 9.1, 8.5)).toBeLessThan(1.2);            // within a stick of the lane
  });
  it('behind the net is a place: the office is filled when the puck is on the half wall and nobody is back there', () => {
    const st = stateWith({ carrier: 'home', puckX: 18, puckY: 11 }); setTeamPhase(st); assignJobs(st, defs, tactics);
    const i = st.plans.findIndex((p, k) => p.job === 'office' && st.skaters[k]!.side === 'home'); expect(i).toBeGreaterThanOrEqual(0); expect(st.skaters[i]!.target.x).toBeGreaterThan(27.5);
  });
  it('the goalie follows a carrier behind his net post to post', () => {
    const st = stateWith({ carrier: 'home', puckX: 28.6, puckY: 2 }); const gl = st.goalies.away;
    for (let t = 0; t < 30; t++) goalieTick(st, goalieDefs, DT);
    expect(gl.pos.y).toBeGreaterThan(0.6);
    st.puck.pos.y = -2; let ticks = 0; while (gl.pos.y > -0.6 && ticks < 90) { goalieTick(st, goalieDefs, DT); ticks++; }
    expect(ticks).toBeGreaterThan(6); expect(ticks).toBeLessThan(45);                                     // 0.2 to 1.5 s: he has to move
  });

  it.each([
    ['a forward high in the zone', 'C', 14, 9],
    ['a point man', 'LD', 9.5, 8],
    ['a forward low on the wall', 'LW', 24.5, 9],
    ['a forward in the slot', 'RW', 18, -1],
  ] as const)('in his own zone exactly one defender has the carrier (%s): his target within 3 m and goal-side of him', (_, slot, x, y) => {
    const st = stateWith({ carrier: 'home', puckX: x, puckY: y, carrierSlot: slot }); setTeamPhase(st); assignJobs(st, defs, tactics);
    const c = skater(st, 'home', slot);
    const on = st.skaters.filter((s, i) => s.side === 'away' && st.plans[i]!.follow === 'man' && st.plans[i]!.markId === c.id && Math.hypot(s.target.x - c.pos.x, s.target.y - c.pos.y) <= 3);
    expect(on.length).toBe(1);
    const t = on[0]!.target;
    expect(Math.hypot(t.x - 27.13, t.y)).toBeLessThan(Math.hypot(c.pos.x - 27.13, c.pos.y));
  });

  describe('the lane taker', () => {
    /** Home RW carries at (17.4, 10) in the away zone; home C in the slot at (24, -2) is his most dangerous teammate. */
    const lanePlay = (): GameState => { const st = stateWith({ carrier: 'home', puckX: 18, puckY: 10 }); place(st, 'home:C', 24, -2); setTeamPhase(st); return st; };
    /** Away skaters standing on the carrier-to-C lane, between 35% and 85% of the way along it, with their jobs. */
    const onLane = (st: GameState): { id: string; job: Job }[] => {
      const c = skater(st, 'home', 'RW'), m = skater(st, 'home', 'C');
      const dx = m.pos.x - c.pos.x, dy = m.pos.y - c.pos.y, l2 = dx * dx + dy * dy;
      return st.skaters.flatMap((s, i) => {
        if (s.side !== 'away') return [];
        const t = ((s.target.x - c.pos.x) * dx + (s.target.y - c.pos.y) * dy) / l2;
        return segDistXY(s.target.x, s.target.y, c.pos.x, c.pos.y, m.pos.x, m.pos.y) < 0.05 && t >= 0.35 - 1e-9 && t <= 0.85 + 1e-9 ? [{ id: s.id, job: st.plans[i]!.job }] : [];
      });
    };
    it('exactly one defender takes the lane to the most dangerous man, between 35% and 85% of the way along it; never the man on the carrier or at the net', () => {
      const st = lanePlay(); assignJobs(st, defs, tactics);
      const on = onLane(st);
      expect(on.length).toBe(1);
      expect(['f1', 'dCorner', 'dNet']).not.toContain(on[0]!.job);
      const c = skater(st, 'home', 'RW');
      const taker = st.skaters.find((s) => s.id === on[0]!.id)!;
      const i = st.skaters.indexOf(taker);
      expect(st.plans[i]!.markId).not.toBe(c.id);
    });
    it('nobody takes it from more than 12 m away', () => {
      const st = lanePlay();
      for (const s of st.skaters) if (s.side === 'away') s.pos = { x: -10, y: s.pos.y };
      assignJobs(st, defs, tactics);
      expect(onLane(st)).toEqual([]);
    });
    it('he hands the lane on when another defender is nearer it', () => {
      const st = lanePlay(); assignJobs(st, defs, tactics);
      const first = onLane(st)[0]!.id;
      // Another lane-taking defender (not the first, not the man on the carrier, not at the net) steps onto the lane.
      const other = st.skaters.find((s, i) => s.side === 'away' && s.id !== first && ['dzCentre', 'wingStrong', 'wingWeak'].includes(st.plans[i]!.job) && st.plans[i]!.markId !== 'home-RW')!;
      other.pos = { x: 21, y: 4.4 };
      for (let k = 0; k < 15; k++) { st.tick++; assignJobs(st, defs, tactics); }
      const on = onLane(st);
      expect(on.map((o) => o.id)).toEqual([other.id]);
    });
  });
});

describe('forwards cover from where the play is (contact and flow, Task 2)', () => {
  type SkaterSlot = 'C' | 'LW' | 'RW' | 'LD' | 'RD';
  /** (rx, ly) in `side`'s attack frame as rink coordinates. */
  const at = (st: GameState, side: Side, rx: number, ly: number): Vec2 => ({ x: rx * st.attackDir[side], y: ly * st.attackDir[side] });
  /** Puts `who`'s `slot` at (rx, ly) in `side`'s frame. */
  const put = (st: GameState, side: Side, who: Side, slot: SkaterSlot, rx: number, ly: number): void => {
    const s = skater(st, who, slot); s.pos = at(st, side, rx, ly); s.target = { ...s.pos };
  };
  /** The other side's carrier deep in `side`'s zone (rx -22, ly 4), its defencemen at their points. */
  const dzoneState = (side: Side): GameState => {
    const o: Side = side === 'home' ? 'away' : 'home';
    const st = stateWith({ carrier: o, puckX: -22 * (side === 'home' ? 1 : -1), puckY: 4 * (side === 'home' ? 1 : -1), carrierSlot: 'C' });
    put(st, side, o, 'LD', -9, 5); put(st, side, o, 'RD', -9, -5);
    return st;
  };
  /** The other side's carrier at rx `crx` (ly 0) in `side`'s frame, its others up the ice: defencemen at rx 20 (RD the widest on the weak side), LW at 14. */
  const neutralDefenceState = (side: Side, crx: number): GameState => {
    const o: Side = side === 'home' ? 'away' : 'home';
    const st = stateWith({ carrier: o, puckX: crx * (side === 'home' ? 1 : -1), carrierSlot: 'C' });
    put(st, side, o, 'LD', 20, 8); put(st, side, o, 'RD', 20, -8); put(st, side, o, 'LW', 14, 6); put(st, side, o, 'RW', 14, -3);
    return st;
  };
  /** jobWant for that skater, in his attack frame. */
  const wantOf = (st: GameState, side: Side, slot: SkaterSlot, job: Job): { rx: number; ly: number; markId: string | null; follow: string } => {
    const s = skater(st, side, slot), dir = st.attackDir[side];
    const out: Want = { job, pos: { x: 0, y: 0 }, face: null, follow: 'spot', markId: null, effort: 'skate', slow: 'coast', through: false };
    jobWant(st, s, job, defs, tactics[side], out);
    return { rx: out.pos.x * dir, ly: out.pos.y * dir, markId: out.markId, follow: out.follow };
  };
  /** The winger's cover spot on his (strong) point man without any limit (coverSpot with coverGap's gap). */
  const coverSpotOf = (st: GameState, side: Side, slot: SkaterSlot): { rx: number; ly: number } => {
    const s = skater(st, side, slot), dir = st.attackDir[side], mark = pointMen(st, side)[0]!;
    const C = TUNING.cover, d = Math.hypot(mark.pos.x + dir * RINK.goalLineX, mark.pos.y);
    const gap = Math.min(C.gapFar, Math.max(C.gapNear, C.gapNear + (d - C.gapFrom) * C.gapPerMetre));
    const p = coverSpot(st, s, mark, gap, { x: 0, y: 0 });
    return { rx: p.x * dir, ly: p.y * dir };
  };

  it('a winger covering a point man who is still in his own half stays a metre inside his own blue line', () => {
    const st = dzoneState('home');                       // away carrier deep in home's zone
    skater(st, 'away', 'LD').pos = at(st, 'home', +12, 5); // the point man, 12 m beyond home's red line
    const w = wantOf(st, 'home', 'LW', 'wingStrong');
    expect(w.rx).toBeLessThanOrEqual(-8.62 + 1e-9); expect(w.markId).toBe('away-LD'); expect(w.follow).toBe('man');
  });
  it('with the point man at the line the winger is on him as before (the limit does not bind)', () => {
    const st = dzoneState('home'); skater(st, 'away', 'LD').pos = at(st, 'home', -9, 5);
    const before = coverSpotOf(st, 'home', 'LW'); const w = wantOf(st, 'home', 'LW', 'wingStrong');
    expect(Math.hypot(w.rx - before.rx, w.ly - before.ly)).toBeLessThan(1e-9);
  });
  it('a backchecker whose man trails the play comes back to 4 m above the puck, never beyond the red line with the puck in his half', () => {
    const st = neutralDefenceState('home', -3);          // away carrier 3 m inside home's half
    skater(st, 'away', 'RW').pos = at(st, 'home', +10, -6); // the trailer
    const w = wantOf(st, 'home', 'C', 'backcheckA');
    expect(w.rx).toBeLessThanOrEqual(-1 + 1e-9); expect(w.markId).toBe('away-RW');
    const st2 = neutralDefenceState('home', -12); skater(st2, 'away', 'RW').pos = at(st2, 'home', +2, -6);
    expect(wantOf(st2, 'home', 'C', 'backcheckA').rx).toBeLessThanOrEqual(-8 + 1e-9);
  });
  it('a defenceman\'s gap job is not limited', () => { expect(LIMITED_COVER.has('dGapWeak')).toBe(false); });
  it('the same limits for the away side (attacking -x); with the puck past centre a backchecker is only kept 4 m above it; limitCover says when it moved the spot', () => {
    const st = dzoneState('away'); skater(st, 'home', 'LD').pos = at(st, 'away', +12, 5);
    const w = wantOf(st, 'away', 'LW', 'wingStrong');
    expect(w.rx).toBeLessThanOrEqual(-8.62 + 1e-9); expect(w.markId).toBe('home-LD');
    const st2 = neutralDefenceState('home', 2); skater(st2, 'away', 'RW').pos = at(st2, 'home', +13, -6); // puck 2 m past centre
    const b = wantOf(st2, 'home', 'C', 'backcheckA');
    expect(b.markId).toBe('away-RW'); expect(b.rx).toBeCloseTo(6, 9);
    const s = skater(st2, 'home', 'C');
    const high = at(st2, 'home', 12, 0), low = at(st2, 'home', 3, 0);
    expect(limitCover(st2, s, 'backcheckA', high)).toBe(true); expect(high.x).toBeCloseTo(6, 9); expect(high.y).toBe(0);
    expect(limitCover(st2, s, 'backcheckA', low)).toBe(false); expect(low.x).toBe(3);
    expect(limitCover(st2, s, 'dGapWeak', at(st2, 'home', 12, 0))).toBe(false);
  });
});

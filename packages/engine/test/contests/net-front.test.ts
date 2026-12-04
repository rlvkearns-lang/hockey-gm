import { describe, it, expect } from 'vitest';
import { attackerId, canReceive, harnessStep, isScreened, netFrontEnded, netFrontStart, netFrontWonByAttacker, netFrontWonByDefender, netFrontRounds, even } from '../helpers';
import { RINK } from '../../src/rink';

/**
 * Of `n` net-front battles (seeded) whose defender starts 0.9 m from the attacker, anywhere from straight goal-side to
 * 110 degrees off it either way: over each battle's ticks after its first half second (at most 4 s), the share with the
 * defender within 0.6 m of the segment from the attacker to the centre of the net.
 */
function netFrontBetweenShare(n: number): number {
  let ticks = 0, between = 0;
  for (let seed = 1; seed <= n; seed++) {
    const off = ((seed % 23) / 22 * 2 - 1) * (110 * Math.PI / 180);
    const { h, c } = netFrontStart(even, even, {
      seed: 80_000 + seed,
      place: (st, spot) => {
        const net = { x: RINK.goalLineX, y: 0 }, a = Math.atan2(net.y - spot.y, net.x - spot.x) + off;
        const d = st.skaters.find((k) => k.id === 'away-LD')!;
        d.pos = { x: spot.x + Math.cos(a) * 0.9, y: spot.y + Math.sin(a) * 0.9 }; d.target = { ...d.pos };
      },
    });
    const st = h.st;
    const att = st.skaters.find((k) => k.id === 'home-C')!, def = st.skaters.find((k) => k.id === 'away-LD')!;
    for (let i = 0; i < 120 && st.contests.includes(c); i++) {
      harnessStep(h);
      if (i < 15 || !st.contests.includes(c)) continue;
      ticks++;
      const ax = att.pos.x, ay = att.pos.y, bx = RINK.goalLineX - ax, by = -ay, l2 = bx * bx + by * by;
      const t = Math.max(0, Math.min(1, ((def.pos.x - ax) * bx + (def.pos.y - ay) * by) / l2));
      if (Math.hypot(def.pos.x - (ax + t * bx), def.pos.y - (ay + t * by)) <= 0.6) between++;
    }
  }
  return between / ticks;
}

describe('net-front battles', () => {
  // Task 14 (Task 13b review, Important 1): the winner screens the goalie by standing in his sight line (shots.ts
  // watchSight, test/screens.test.ts), not through a timer flag; what the round gives him is the first step to a rebound.
  it('a net-front winner holds his ground: first to a rebound, and no timer flag screens the goalie', () => { const st = netFrontWonByAttacker(); expect(isScreened(st)).toBe(false); expect(st.reboundEdge?.id).toBe(attackerId); });
  it('a tied-up forward cannot take a pass', () => { const st = netFrontWonByDefender(); expect(canReceive(st, attackerId)).toBe(false); });

  it('a forward who holds his ground can take a pass', () => { const st = netFrontWonByAttacker(); expect(canReceive(st, attackerId)).toBe(true); });
  // Task 12 close-out (style parity): one round decides a battle; it is over once what the round won has run its 1.2 s,
  // and the two may start another at once (a battle used to run on round after round until the puck moved).
  it('jostles 1.2 s, one round decides it, the stage and leader follow the round, and it is over 1.2 s later', () => {
    const r = netFrontRounds(6);
    expect(r.stages[0]).toBe('jostle');
    expect(r.roundTimes.length).toBe(1);
    for (const x of r.rounds) expect(x.stage).toBe(x.leader === attackerId ? 'free' : 'tied');
    expect(r.endTime! - r.roundTimes[0]!).toBeCloseTo(1.2, 1);
  });
  it('the defender pushes a tied-up forward out about 1.5 m', () => {
    const r = netFrontRounds(6);
    const tied = r.rounds.find((x) => x.stage === 'tied');
    expect(tied).toBeDefined();
    expect(tied!.attackerTarget).toBeGreaterThan(1.4);
    expect(tied!.attackerTarget).toBeLessThan(1.6);
  });
  it('the defender plays between the attacker and the net: within 0.6 m of that line for 85% of the battle after its first half second', () => { expect(netFrontBetweenShare(60)).toBeGreaterThan(0.85); });
  it('a net-front battle that has had a round credits its last winner with a battle', () => {
    const r = netFrontEnded(3);
    expect(r.leader).not.toBeNull();
    expect(r.battles).toHaveLength(1);
    expect(r.battles[0]).toMatchObject({ playerId: r.leader, detail: { how: 'netFront' } });
  });
  // Contact and flow, Task 11: the round comes after 0.8 s of jostling (TUNING.netFront.roundSeconds; it was 1.2 s).
  // (Last in the file: the harness's seeds run on from one battle to the next.)
  it('a net-front round is 0.8 s', () => {
    const { h, c } = netFrontStart();
    let roundTicks = 0;
    for (; roundTicks < 120 && c.data.rounds === 0 && h.st.contests.includes(c); roundTicks++) harnessStep(h);
    expect(roundTicks).toBe(24);
  });
});

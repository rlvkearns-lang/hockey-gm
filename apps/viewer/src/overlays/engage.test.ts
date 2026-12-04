import { describe, expect, it } from 'vitest';
import { DT, type Engagement } from '@hockey/engine';
import { OVERLAYS } from '../animator';
import { bodyDims } from '../body';
import { shoulderJoint } from '../pose-mix';
import { createGameScene, seekScene, type GameScene } from '../scene';
import { sharedPlayback } from '../test/game';
import { drawnRightShot } from '../rig';
import { engageOverlay, ENGAGE_GAP } from './engage';

/**
 * Engagements (two opponents leaning on each other, tying each other up: the engine's state.engagements), through the
 * real scene and seed 5: the pair is drawn leaning into each other and nearer together than with no engagement overlay.
 */
describe('engagements', () => {
  it('two engaged men lean into each other and are drawn in contact', () => {
    const { setup, pb } = sharedPlayback(5);
    const defs = new Map([...setup.home.players, ...setup.away.players].map((d) => [d.id, d]));
    const withE = createGameScene(setup, { events: pb.events });
    const without = createGameScene(setup, { events: pb.events, animation: { skaters: OVERLAYS.filter((o) => o !== engageOverlay) } });
    /** His upper body (shoulders' middle) along the line to the other man, from his drawn place (m). */
    const leanOf = (sc: GameScene, id: string, other: { x: number; z: number }): number => {
      const f = sc.figure(id)!, p = f.pose!, d = defs.get(id)!, dims = bodyDims(d.heightCm, d.weightKg);
      const a = shoulderJoint(p, 0, dims), b = shoulderJoint(p, 1, dims), mx = (a.x + b.x) / 2, mz0 = (a.z + b.z) / 2;
      const mz = drawnRightShot(d.shoots) ? -mz0 : mz0, c = Math.cos(f.facing), n = Math.sin(f.facing);
      const wx = mx * c - mz * n, wz = mx * n + mz * c;
      const ox = other.x - f.position.x, oz = other.z - f.position.z, l = Math.hypot(ox, oz) || 1;
      return (wx * ox + wz * oz) / l;
    };
    // Moments 0.6 s into an engagement of at least that long, with neither man in a contest or carrying: the first 15.
    const seen = new Set<string>();
    let checked = 0, leaning = 0, nearer = 0;
    for (let t = 900; t < 39000 && checked < 15; t += 15) {
      pb.seek(t);
      const st = pb.frame().prev;
      const e = st.engagements.find((x: Engagement) => (t - x.sinceTick) * DT >= 0.6 && !seen.has(`${x.a}|${x.b}|${x.sinceTick}`)
        && x.a !== st.carrierId && x.b !== st.carrierId && !st.contests.some((c) => c.participants.includes(x.a) || c.participants.includes(x.b)));
      if (!e || st.phase !== 'live') continue;
      seen.add(`${e.a}|${e.b}|${e.sinceTick}`);
      seekScene(pb, withE, t); seekScene(pb, without, t);
      for (const [me, him] of [[e.a, e.b], [e.b, e.a]] as const) {
        const lw = leanOf(withE, me, withE.figure(him)!.position), lo = leanOf(without, me, without.figure(him)!.position);
        if (lw - lo > 0.05) leaning++;
      }
      const dW = withE.figure(e.a)!.position.distanceTo(withE.figure(e.b)!.position), dO = without.figure(e.a)!.position.distanceTo(without.figure(e.b)!.position);
      if (dO > ENGAGE_GAP + 0.1) { expect(dW, `${t} ${e.a} ${e.b}`).toBeLessThan(dO - 0.05); nearer++; }
      checked++;
    }
    expect(checked).toBe(15);
    // Both men of nearly every pair lean in (a man turned right away from the other cannot), and every pair apart is drawn nearer.
    expect(leaning).toBeGreaterThanOrEqual(24);
    expect(nearer).toBeGreaterThan(3);
    withE.dispose(); without.dispose();
  });
});

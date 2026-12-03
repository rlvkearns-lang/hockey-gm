import { describe, expect, it } from 'vitest';
import { createGameScene, seekScene } from '../scene';
import { sharedPlayback } from '../test/game';
import { drawnRightShot } from '../rig';

/** Tips through the real scene: the tipper's blade is at the puck where the engine has the tip. */
describe('tips', () => {
  it('a tipper has his blade at the tip as the puck comes by', () => {
    let n = 0;
    for (const seed of [5, 42]) {
      const { setup, pb } = sharedPlayback(seed);
      const defs = new Map([...setup.home.players, ...setup.away.players].map((d) => [d.id, d]));
      const sc = createGameScene(setup, { events: pb.events });
      for (const e of pb.events.filter((x) => x.type === 'tip').slice(0, 10)) {
        seekScene(pb, sc, e.tick - 1);
        const f = sc.figure(e.playerId!)!, p = f.pose!, bz = drawnRightShot(defs.get(e.playerId!)!.shoots) ? -p.blade.z : p.blade.z;
        const c = Math.cos(f.facing), s = Math.sin(f.facing);
        const bx = f.position.x + p.blade.x * c - bz * s, by = f.position.z + p.blade.x * s + bz * c;
        const far = Math.hypot(e.pos.x - f.position.x, e.pos.y - f.position.z);
        // (Within his reach: a tip further out than a stick reaches is drawn with the blade out toward it.)
        if (far < 1.5) expect(Math.hypot(bx - e.pos.x, by - e.pos.y), `seed ${seed} tip at ${e.tick}`).toBeLessThan(0.4);
        n++;
      }
      sc.dispose();
    }
    expect(n).toBeGreaterThan(5);
  });
});

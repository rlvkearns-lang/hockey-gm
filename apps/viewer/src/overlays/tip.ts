import { DT } from '@hockey/engine';
import { toBodyFrame, type AnimContext, type Overlay, type SkaterSample } from '../anim-context';
import { bladeAt, type RawPose } from '../pose-mix';

/**
 * Tips (pure: no three.js, no DOM): a skater who tips a shot (the engine's `tip` event: playerId the tipper, at its
 * place) has his blade out at the puck as it comes by: up over TIP_IN ticks before the tip, held a moment, then back
 * over TIP_OUT, the blade at the height the shot is at there (on the shot's own path from its release). His skating is
 * left alone. A function of the display time and the timeline only, so a seek shows what play shows.
 */

/** Ticks the blade takes to go out to the tip, how long it stays after, and how long it takes back. */
const TIP_IN = 8, TIP_HOLD = 2, TIP_OUT = 8;
/** The furthest (m, from under his pelvis) the blade reaches for a tip. */
const TIP_REACH = 1.6;
const GRAVITY = 9.81;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number): number => { const u = clamp01(t); return u * u * (3 - 2 * u); };

/** His tip showing at display time now, if any (the event, and its amount 0..1). */
function tipOf(s: SkaterSample, ctx: AnimContext) {
  const now = ctx.tick + ctx.alpha;
  const e = ctx.timeline.next('tip', Math.floor(now) - TIP_HOLD - TIP_OUT - 1, TIP_IN + TIP_HOLD + TIP_OUT + 2, s.id);
  if (!e) return null;
  const T = e.tick - 1; // the last moment before the tip's tick: the puck is at its place then
  const k = smooth((now - (T - TIP_IN)) / TIP_IN) * (1 - smooth((now - T - TIP_HOLD) / TIP_OUT));
  return k > 1e-4 ? { e, k } : null;
}

export const tipOverlay: Overlay = {
  id: 'tip',
  weight(_anim, sample, ctx) {
    if (!sample.onIce) return 0;
    return tipOf(sample, ctx)?.k ?? 0;
  },
  apply(raw: RawPose, _anim, sample, ctx) {
    const t = tipOf(sample, ctx);
    if (!t) return raw;
    const { e } = t;
    // The shot's height at the tip, on its own path from the release.
    const rel = e.otherId ? ctx.timeline.last('release', e.detail.releaseTick, 0, e.otherId) : undefined;
    const tau = Math.max(0, (e.tick - e.detail.releaseTick) * DT);
    const y = rel ? Math.max(0, Math.min(1.2, rel.detail.vel.z * tau - (GRAVITY / 2) * tau * tau)) : 0;
    const p = toBodyFrame(sample, e.pos), d = Math.hypot(p.x, p.z);
    const q = d > TIP_REACH ? TIP_REACH / d : 1;
    return bladeAt({ ...raw, twoHands: 1 }, { x: p.x * q, y, z: p.z * q });
  },
};

/** Task 15: a retired man carries his last regular season; who retires does not change. */
import { beforeAll, describe, expect, it } from 'vitest';
import { closeSeason, goalieTotals, newLeague, simUntil, skaterTotals, type LeagueState } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

// Seed 7, TOR, growth on, played to the end. Regenerated in Task 18 (the retirement rule changed; first pinned at 27a90d0). Regenerated in penalties-real Task 3 (PP.6: the rebuilt league file after fights, heat and penalty shots; the list has 107 men, was 105). Regenerated in the deking plan Task 1 (the league file was rebuilt with the 28th attribute, deking, and the tool a young man may get is now drawn from one more hands attribute): the list has 114 men, was 107. Regenerated again in the deking plan Task 1 fix round 1 (deking on one scale, soK 50): the list has 107 men, was 114.
const BEFORE = ["8473986","8478366","8476316","8476374","8475842","8479941","8475722","8475235","8476873","8476921","8473533","8475790","8475660","8474150","8476458","8477810","8476822","8476882","8474013","8475172","8476455","8475768","8470613","8476967","8476312","8476422","8473994","8476278","8474102","8474574","8479193","8477429","8475279","8477406","8475883","8474189","8477903","8475462","8475179","8474593","8475287","8476872","8470621","8476879","8474563","8475208","8476441","8476341","8475311","8476399","8475220","8473422","8475752","8474567","8476874","8476479","8476474","8475455","8474596","8477021","8476539","8480950","8475231","8476419","8476292","8475151","8475170","8477018","8476429","8473575","8476914","8476393","8478569","8471724","8477845","8476457","8475831","8476624","8477527","8475764","8476412","8476878","8476826","8481624","8477149","8474151","8476927","8476925","8475171","8477541","8479442","8475690","8475683","8475314","8477070","8480084","8477220","8475848","8474568","8475343","8475188","8480113","8476392","8476480","8475799","8476331","8479292"];

let done: LeagueState, closed: LeagueState;
beforeAll(() => {
  done = simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), fakeSim(), 'end');
  closed = closeSeason(done);
}, 120000);

describe('retired men and their last season', () => {
  it('the same men retire in the same order as before', () => {
    expect(closed.offseason!.retired.map((r) => r.id)).toEqual(BEFORE);
  });

  it('every entry has last; a skater\'s equals his line in the books, a goalie\'s his goalie line', () => {
    const r = closed.offseason!.retired;
    expect(r.every((x) => x.last !== undefined)).toBe(true);
    const sk = new Map(skaterTotals(closed).map((t) => [t.id, t])), gl = new Map(goalieTotals(closed).map((t) => [t.id, t]));
    let nSk = 0, nD = 0, nG = 0;
    for (const x of r) {
      if (x.position === 'G') {
        const t = gl.get(x.id);
        expect(x.last).toEqual(t === undefined ? { gp: 0, g: 0, a: 0, p: 0, w: 0, svPct: 0 } : { gp: t.gp, g: 0, a: 0, p: 0, w: t.w, svPct: t.savePct });
        if (t !== undefined) nG++;
      } else {
        const t = sk.get(x.id);
        expect(x.last).toEqual(t === undefined ? { gp: 0, g: 0, a: 0, p: 0 } : { gp: t.gp, g: t.g, a: t.a, p: t.p });
        if (t !== undefined) x.position === 'LD' || x.position === 'RD' ? nD++ : nSk++;
      }
    }
    expect(nSk).toBeGreaterThan(0); expect(nD).toBeGreaterThan(0); expect(nG).toBeGreaterThan(0);
  });
});

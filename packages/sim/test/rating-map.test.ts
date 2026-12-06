/**
 * Task 12: the shown rating scale is the tuned one moved by RATING_MAP (new = 99 - 0.7 * (99 - old)). The sim must read a
 * mapped rating exactly as it read the old one.
 */
import { describe, expect, it } from 'vitest';
import { RATING_MAP, TUNING, mapDiff, mapLevel, unmapLevel } from '../src/index';
import { composite, goalieRates, perPoint, skaterRates, up, down } from '../src/ratings';
import { averageTeam } from './helpers';

/** The model as tuned: slope * (r - 70), with ratingScale 1, on the old scale. */
const oldUp = (r: number, slope: number) => Math.max(TUNING.minFactor, 1 + slope * (r - 70));
const oldDown = (r: number, slope: number) => Math.max(TUNING.minFactor, 1 - slope * (r - 70));

describe('the rating map', () => {
  it('is 99 - 0.7 * (99 - old), keeps 99 and has an inverse', () => {
    expect(RATING_MAP).toEqual({ anchor: 99, factor: 0.7 });
    expect(mapLevel(99)).toBeCloseTo(99, 12);
    expect(mapLevel(97)).toBeCloseTo(97.6, 12);
    expect(mapLevel(85)).toBeCloseTo(89.2, 12);
    expect(mapLevel(70)).toBeCloseTo(78.7, 12);
    expect(mapLevel(51)).toBeCloseTo(65.4, 12);
    expect(mapDiff(10)).toBeCloseTo(7, 12);
    for (const r of [1, 30, 55, 68, 90, 99]) expect(unmapLevel(mapLevel(r))).toBeCloseTo(r, 10);
    expect(TUNING.neutral).toBeCloseTo(78.7, 12);
  });

  it('up and down of a mapped rating equal the old factor, for every slope the model has', () => {
    for (const r of [20, 43, 51, 60, 68, 70, 77, 85, 92, 97, 99]) {
      for (const s of [0.002, 0.0045, 0.006, 0.012, 0.024]) {
        expect(up(mapLevel(r), s)).toBeCloseTo(oldUp(r, s), 12);
        expect(down(mapLevel(r), s)).toBeCloseTo(oldDown(r, s), 12);
      }
    }
  });

  it('a slope on a difference of composites goes through perPoint: the difference shrinks by the factor, the slope grows', () => {
    expect(perPoint()).toBeCloseTo(1 / 0.7, 12);
    const d = 6;
    expect(TUNING.possession.perPoint * perPoint() * mapDiff(d)).toBeCloseTo(TUNING.possession.perPoint * d, 12);
    expect(TUNING.faceoff.perPoint * perPoint() * mapDiff(d)).toBeCloseTo(TUNING.faceoff.perPoint * d, 12);
  });

  it('a skater with every rating mapped has the old composites (as levels mapped) and the same factors', () => {
    const club = averageTeam(7, 'Map', 'MAP', 74);
    const p = club.players.find((x) => x.position === 'C')!;
    const a = skaterRates(p);
    const r = (k: string) => unmapLevel((p.attrs as Record<string, number>)[k]!);
    const has = (b: string) => p.badges?.includes(b as never) ?? false;
    // Composites in rating points: the old composite of his old ratings, as a level on the new scale (badges add a size).
    expect(a.attack).toBeCloseTo(mapLevel(composite(r, TUNING.attack)) + (has('Breakout Passer') ? TUNING.badges.breakoutPasser : 0), 9);
    expect(a.defence).toBeCloseTo(mapLevel(composite(r, TUNING.defence)) + (has('Shutdown') ? TUNING.badges.shutdown : 0), 9);
    expect(a.faceoff).toBeCloseTo(mapLevel(r('faceoffs') + TUNING.faceoff.strengthWeight * (r('strength') - 70)), 9);
    expect(a.clear).toBeCloseTo(mapLevel(composite(r, TUNING.clear)), 9);
    expect(a.rush).toBeCloseTo(mapLevel(composite(r, TUNING.rush)), 9);
    expect(a.so).toBeCloseTo(mapLevel(composite(r, TUNING.shootout.rating)), 9);
    // His shooter weight is the old formula on his old ratings.
    const S = TUNING.shooter;
    const talent = (r('wristAccuracy') + r('wristPower') + r('slapAccuracy') + r('slapPower')) / 4;
    const want = S.forward * (TUNING.habitBase.shoot + p.tendencies.shoot!) * oldUp(r('speed'), S.speed) * oldUp(r('iq'), S.iq) * oldUp(r('acceleration'), S.acceleration) * oldUp(talent, S.talent);
    expect(a.shootW).toBeCloseTo(want * (has('Burner') ? TUNING.badges.burnerShooter : 1), 9);
  });

  it('a goalie with every rating mapped has the old goal factors; a skater in net is the old 20', () => {
    const club = averageTeam(8, 'Map', 'MAP', 74);
    const g = club.players.find((x) => x.position === 'G')!;
    const all = (r: number) => oldDown(r, TUNING.goalie.reflexes) * oldDown(r, TUNING.goalie.positioning) * oldDown(r, TUNING.goalie.poise);
    const flat = { ...g, goalie: Object.fromEntries(Object.keys(g.goalie!).map((k) => [k, mapLevel(83)])) } as typeof g;
    const rates = goalieRates(flat);
    expect(rates.kindF[0]).toBeCloseTo(all(83), 12);
    expect(rates.kindF[3]).toBeCloseTo(all(83) * oldDown(83, TUNING.goalie.lateral), 12);
    expect(TUNING.goalie.standIn).toBeCloseTo(mapLevel(20), 12);
    expect(TUNING.formPoints).toBeCloseTo(mapDiff(4), 12);
    expect(composite((k) => ({ a: 80, b: 90 })[k as 'a' | 'b'], { a: 1, b: 1 })).toBe(85);
  });
});

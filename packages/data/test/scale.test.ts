/** Task 12: the engine's rules (badges, styles) are read on the scale the model was tuned on, so raising the scale changes none. */
import { describe, expect, it } from 'vitest';
import { generateTeam, styleOf, type PlayerDef } from '@hockey/engine';
import { earnedBadges } from '@hockey/engine/src/badges';
import { mapLevel, unmapLevel } from '@hockey/sim';
import { badgesOf, onTunedScale } from '../src/scale';
import { readStyle } from '../src/skater-ratings';

const club = generateTeam(5, 'Scale', 'SCL', 76);
const move = <T extends Record<string, number>>(r: T): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, mapLevel(v)])) as T;
const shown = club.players.map((p) => ({ ...p, attrs: move(p.attrs), goalie: p.goalie === null ? null : move(p.goalie) }));

describe('the engine rules on the raised scale', () => {
  it('earns a badge at the rounded threshold: Heavy Slapshot (slapPower 88 on the tuned scale) from round(mapLevel(88)) = 91 up', () => {
    const man = club.players.find((p) => p.position === 'C')!;
    const at = (r: number) => badgesOf({ ...man, attrs: { ...move(man.attrs), slapPower: r }, tendencies: man.tendencies });
    expect(Math.round(mapLevel(88))).toBe(91);
    expect(at(90)).not.toContain('Heavy Slapshot');
    expect(at(91)).toContain('Heavy Slapshot');
    // Every old whole rating that earned it still does when it is rounded on the new scale, and the ones two down still do
    // not (87 and 88 share the whole rating 91: the new grid is coarser).
    for (let old = 80; old <= 99; old++) {
      const shownR = Math.round(mapLevel(old));
      if (old >= 88) expect(at(shownR), `old ${old} shown ${shownR}`).toContain('Heavy Slapshot');
      if (old <= 86) expect(at(shownR), `old ${old} shown ${shownR}`).not.toContain('Heavy Slapshot');
    }
  });
  it('reads a man as the same style, on either scale', () => {
    for (const p of club.players.filter((x) => x.position !== 'G')) {
      const m = shown.find((x) => x.id === p.id)!;
      const old = styleOf({ ...p, type: '', style: undefined } as PlayerDef)!;
      const now = readStyle(m.position, m.attrs, m.tendencies as never);
      expect({ primary: now.primary, secondary: now.secondary }).toEqual({ primary: old.primary, secondary: old.secondary });
    }
  });
  it('puts a rating back on the tuned scale exactly', () => {
    const def = onTunedScale(shown[0]!);
    for (const [k, v] of Object.entries(def.attrs)) expect(v).toBeCloseTo(unmapLevel((shown[0]!.attrs as Record<string, number>)[k]!), 12);
  });
});

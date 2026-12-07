/**
 * A prospect's make-up: his playing style and the pattern of his attributes (which are his best), drawn once from his id and the seed
 * (stream `prospect:makeup`), never stored. A scout's report at 18 reads it and the player who arrives at 22 is built from it
 * (`makeRookie`), so the report is true of him whichever season he arrives in.
 */
import { GOALIE_ATTRS, SKATER_ATTRS, type Position, type Style } from '@hockey/engine';
import { groupOf, stylesFor, stylesOf } from '@hockey/engine/src/styles';
import { TUNING as ENGINE } from '@hockey/engine/src/tuning';
import { gauss, streamOf } from './growth';

export type Makeup = { primary: Style | null; secondary: Style | null; noise: number[]; gNoise: number[] };

/** The make-up draws in their order: primary style, second style (a skater), the skater noises, the goalie noises. A goalie has no style. */
export function drawMakeup(rnd: () => number, position: Position): Makeup {
  let primary: Style | null = null, secondary: Style | null = null;
  if (position !== 'G') {
    const styles = stylesFor(position);
    primary = styles[Math.floor(rnd() * styles.length)]!;
    const others = stylesOf(groupOf(position)!).filter((k) => k !== primary);
    secondary = rnd() < ENGINE.styles.secondaryChance ? others[Math.floor(rnd() * others.length)]! : null;
  }
  const noise = SKATER_ATTRS.map(() => 7 * gauss(rnd));
  const gNoise = GOALIE_ATTRS.map(() => 6 * gauss(rnd));
  return { primary, secondary, noise, gNoise };
}

/** His make-up, from his id and the seed. Pure. */
export function makeupOf(p: { id: string; position: string }, seed: number): Makeup {
  return drawMakeup(streamOf(seed, p.id, 'prospect:makeup'), p.position as Position);
}

const NAMES: Record<Style, string> = {
  Sniper: 'Sniper',
  Playmaker: 'Playmaker',
  'Power Forward': 'Power forward',
  'Two-Way Forward': 'Two-way forward',
  'Shutdown Forward': 'Shutdown forward',
  Speedster: 'Speedster',
  Grinder: 'Grinder',
  Enforcer: 'Enforcer',
  'Offensive Defenceman': 'Offensive defenceman',
  'Defensive Defenceman': 'Defensive defenceman',
  'Two-Way Defenceman': 'Two-way defenceman',
};

/** The word a person reads for a style. */
export const styleName = (style: Style): string => NAMES[style];

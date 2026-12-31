/**
 * A prospect's make-up: his playing style and the pattern of his attributes (which are his best), drawn once from his id and the seed
 * (stream `prospect:makeup`), never stored. A scout's report at 18 reads it and the player who arrives at 22 is built from it
 * (`makeRookie`), so the report is true of him whichever season he arrives in.
 */
import { GOALIE_ATTRS, SKATER_ATTRS, type Position, type Style } from '@hockey/engine';
import { STYLES, groupOf, stylesFor, stylesOf } from '@hockey/engine/src/styles';
import { TUNING as ENGINE } from '@hockey/engine/src/tuning';
import { gauss, streamOf } from './growth';
import { TUNING } from './tuning';

export type Makeup = { primary: Style | null; secondary: Style | null; noise: number[]; gNoise: number[] };

/** The fixed order of styles, skilled first (the order `TUNING.prospects.styles` weights are in). */
const ORDER: Record<'F' | 'D', Style[]> = {
  F: ['Playmaker', 'Sniper', 'Two-Way Forward', 'Speedster', 'Power Forward', 'Shutdown Forward', 'Grinder', 'Enforcer'],
  D: ['Offensive Defenceman', 'Two-Way Defenceman', 'Defensive Defenceman'],
};

/** The weights of the styles `styles` (a subset of the group's fixed order) at ceiling `ceil`: a straight line between the table's rows, flat outside. */
function weightsAt(group: 'F' | 'D', styles: Style[], ceil: number): number[] {
  const [hi, mid, lo] = TUNING.prospects.styles[group];
  const order = ORDER[group];
  const [a, b, t] = ceil >= mid.at ? [mid, hi, Math.min(1, (ceil - mid.at) / (hi.at - mid.at))] : [lo, mid, Math.max(0, (ceil - lo.at) / (mid.at - lo.at))];
  return styles.map((s) => { const i = order.indexOf(s); return a.w[i]! + (b.w[i]! - a.w[i]!) * t; });
}

/** The style where the running sum of `w` passes `u` (a uniform draw, 0 to 1); weights of zero are never picked. */
function pick(styles: Style[], w: number[], u: number): Style {
  const total = w.reduce((s, x) => s + x, 0);
  let run = 0, last = styles.length - 1;
  for (let i = 0; i < styles.length; i++) {
    if (w[i]! <= 0) continue;
    last = i; run += w[i]!;
    if (u * total < run) return styles[i]!;
  }
  return styles[last]!;
}

/**
 * The make-up draws in their order: primary style, second style (a skater), the skater noises, the goalie noises. A goalie has no style.
 * With his true ceiling `ceil` the styles are weighted by it (`TUNING.prospects.styles`); the same uniform draws are used, so no other draw moves.
 * Without one the draw is even among the styles of his position.
 */
export function drawMakeup(rnd: () => number, position: Position, ceil?: number): Makeup {
  let primary: Style | null = null, secondary: Style | null = null;
  if (position !== 'G') {
    const group = groupOf(position)!, allowed = stylesFor(position), styles = ceil === undefined ? allowed : ORDER[group].filter((k) => allowed.includes(k));
    const u1 = rnd();
    if (ceil === undefined) primary = styles[Math.floor(u1 * styles.length)]!;
    else primary = pick(styles, weightsAt(group, styles, ceil), u1);
    const others = ceil === undefined ? stylesOf(group).filter((k) => k !== primary) : ORDER[group].filter((k) => k !== primary);
    const has = rnd() < ENGINE.styles.secondaryChance;
    if (has) {
      const u2 = rnd();
      if (ceil === undefined) secondary = others[Math.floor(u2 * others.length)]!;
      else secondary = pick(others, weightsAt(group, others, ceil), u2);
    }
  }
  const noise = SKATER_ATTRS.map(() => 7 * gauss(rnd));
  const gNoise = GOALIE_ATTRS.map(() => 6 * gauss(rnd));
  return { primary, secondary, noise, gNoise };
}

/** His make-up, from his id, the seed and his true ceiling. Pure. */
export function makeupOf(p: { id: string; position: string; ceil?: number }, seed: number): Makeup {
  return drawMakeup(streamOf(seed, p.id, 'prospect:makeup'), p.position as Position, p.ceil);
}

/**
 * Each rating's points above or below his level in his make-up: the style's bias (the secondary style's at `secondaryBias`) and his own noise for a skater; his
 * noise for a goalie. This is the sum a group's value averages (`groupValues`) and the arrival adds to his level, so a finding read from it is true of the player he
 * becomes. `fighting` is not in it (it is drawn at arrival).
 */
export function attrValues(p: { id: string; position: string; ceil?: number }, seed: number): Record<string, number> {
  const m = makeupOf(p, seed), out: Record<string, number> = {};
  if (m.primary === null) {
    GOALIE_ATTRS.forEach((k, i) => { out[k] = m.gNoise[i]!; });
    return out;
  }
  const bias: Record<string, number> = {};
  for (const [k, v] of Object.entries(STYLES[m.primary].attrBias)) bias[k] = (bias[k] ?? 0) + (v as number);
  if (m.secondary !== null) for (const [k, v] of Object.entries(STYLES[m.secondary].attrBias)) bias[k] = (bias[k] ?? 0) + ENGINE.styles.secondaryBias * (v as number);
  SKATER_ATTRS.forEach((k, i) => { if (k !== 'fighting') out[k] = (bias[k] ?? 0) + m.noise[i]!; });
  return out;
}

/** What kind of man he is off the ice: six standard-normal draws (high is more of each). */
export type Personality = { lead: number; loyal: number; ego: number; team: number; temper: number; quiet: number };

/**
 * His personality, from his id and the seed on a stream of its own (no season in the label: he is the same man for good). Hidden like the make-up; the
 * scout's report reads it, and talks and morale may later.
 */
export function personalityOf(seed: number, id: string): Personality {
  const r = streamOf(seed, id, 'personality');
  return { lead: gauss(r), loyal: gauss(r), ego: gauss(r), team: gauss(r), temper: gauss(r), quiet: gauss(r) };
}

/** How he talks, on a stream of its own: `wry` jokes his way through it, `worry` has it on his mind before you ask. Heard in his words and nowhere else. */
export type Manner = { wry: number; worry: number };
export function mannerOf(seed: number, id: string): Manner {
  const r = streamOf(seed, id, 'manner');
  return { wry: gauss(r), worry: gauss(r) };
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

/**
 * A rookie: a young player of a given level (shown overall), built the way the engine's roster generator builds one (a
 * style, attributes around the level with the style's bias, habits blended from the styles, badges earned) and then moved
 * so his overall (`rerate`, offset 0) is the level asked.
 */
import { GOALIE_ATTRS, SKATER_ATTRS, type Position, type Style } from '@hockey/engine';
import { PLAYER_TYPES } from '@hockey/engine/src/player-types';
import { STYLES, blendHabits, groupOf, stylesFor, stylesOf } from '@hockey/engine/src/styles';
import { TUNING as ENGINE } from '@hockey/engine/src/tuning';
import FIGHTING from './fighting-table.json';
import { flatContract } from './labels';
import { gauss, rerate } from './growth';
import { potentialOverall } from './potential';
import { drawName } from './names';
import { TUNING } from './tuning';
import type { Dev, LeaguePlayer } from './types';

const R = TUNING.rookies;
const round1 = (x: number): number => Math.round(x * 10) / 10;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** The level (shown overall) of one rookie: around the mean, floored and capped, one in `bonusOneIn` a few points better. */
export function rookieLevel(rnd: () => number): number {
  const L = R.level;
  const base = clamp(L.mean + L.sd * gauss(rnd), L.floor, L.top);
  return round1(rnd() * L.bonusOneIn < 1 ? base + L.bonus : base);
}

const GOALIE_NUMBERS = [30, 31, 35, 1, 29, 33, 34, 39, 40, 41, 70];

/** The nothing-hidden dev `rerate` needs (offset 0 means the overall is the formula's). */
const NO_DEV: Dev = { pot: [], timing: 0, fade: 1, drive: 1, offset: 0 };

/**
 * A rookie of `position` whose overall is within 1 of `level` (clamped inside 40..99 attribute by attribute, so a level at
 * the edge may differ more). `taken`: full names already in the league (his is not one). The jersey number is a
 * placeholder (the caller gives him one free on his club).
 */
export function makeRookie(rnd: () => number, club: string, position: Position, level: number, id: string, season: string, taken?: ReadonlySet<string>): LeaguePlayer {
  void club;
  const isG = position === 'G';
  const age = R.age.min + Math.floor(rnd() * (R.age.max - R.age.min + 1));
  const name = drawName(rnd, R.countries, taken);
  let primary: Style | null = null, secondary: Style | null = null;
  if (!isG) {
    const styles = stylesFor(position);
    primary = styles[Math.floor(rnd() * styles.length)]!;
    const others = stylesOf(groupOf(position)!).filter((k) => k !== primary);
    secondary = rnd() < ENGINE.styles.secondaryChance ? others[Math.floor(rnd() * others.length)]! : null;
  }
  const typeKey = primary === null ? 'Goalie' : STYLES[primary].typeKey;
  const def = PLAYER_TYPES[typeKey]!;
  const bias: Record<string, number> = {};
  if (primary !== null) {
    for (const [k, v] of Object.entries(STYLES[primary].attrBias)) bias[k] = (bias[k] ?? 0) + (v as number);
    if (secondary !== null) for (const [k, v] of Object.entries(STYLES[secondary].attrBias)) bias[k] = (bias[k] ?? 0) + ENGINE.styles.secondaryBias * (v as number);
  }
  const dekingBias = isG ? 0 : R.dekingBias[groupOf(position) === 'D' ? 'D' : 'F'];
  const noise = SKATER_ATTRS.map(() => 7 * gauss(rnd));
  const gNoise = GOALIE_ATTRS.map(() => 6 * gauss(rnd));
  const lowNoise = SKATER_ATTRS.map(() => 3 * gauss(rnd));
  const [h0, h1] = def.build.heightCm, [w0, w1] = def.build.weightKg;
  const shoots: 'L' | 'R' = position === 'LW' || position === 'LD' ? (rnd() < 0.8 ? 'L' : 'R') : position === 'G' ? 'L' : rnd() < 0.8 ? 'R' : 'L';
  const base: LeaguePlayer = {
    id, name, number: 2 + Math.floor(rnd() * 97), position, shoots,
    heightCm: Math.round(h0 + rnd() * (h1 - h0)), weightKg: Math.round(w0 + rnd() * (w1 - w0)),
    type: typeKey, subType: null,
    ...(primary === null ? {} : { style: { primary, secondary } }),
    ...(isG ? { catches: rnd() < 0.88 ? ('L' as const) : ('R' as const) } : {}),
    attrs: {} as LeaguePlayer['attrs'], goalie: null,
    tendencies: primary === null ? { ...def.tendencies } : blendHabits(primary, secondary),
    form: 0, morale: 0, fatigue: 0,
    nhlId: 0, age, overall: level, real: null,
    contract: flatContract(season, R.contract.years, R.contract.capHit, 'RFA'),
  };
  const make = (shift: number): LeaguePlayer => {
    const attrs = Object.fromEntries(SKATER_ATTRS.map((k, i) => [k, round1(clamp(isG ? 44 + lowNoise[i]! : shift + (bias[k] ?? 0) + (k === 'deking' ? dekingBias : 0) + noise[i]!, 40, 99))])) as LeaguePlayer['attrs'];
    const goalie = isG ? (Object.fromEntries(GOALIE_ATTRS.map((k, i) => [k, round1(clamp(shift + gNoise[i]!, 40, 99))])) as LeaguePlayer['goalie']) : null;
    return rerate({ ...base, attrs, goalie }, NO_DEV);
  };
  // Move every attribute by one shift until the overall is the level: bisection (the overall never falls as the shift
  // rises; a goalie's climbs steeply near the top, so stepping by the miss would overshoot).
  let best = make(level), lo = level - 40, hi = level + 40;
  for (let i = 0; i < 24 && Math.abs(best.overall - level) > 0.3; i++) {
    const mid = (lo + hi) / 2, p = make(mid);
    if (Math.abs(p.overall - level) < Math.abs(best.overall - level)) best = p;
    if (p.overall < level) lo = mid; else hi = mid;
  }
  return best;
}

/**
 * A free jersey number for a man in `position`, drawn with `rnd` (a stream of its own, so no other draw moves): skaters
 * 2 to 98 leaning to 10 to 98 (a number under 10 one time in ten), goalies 1 and 29 to 98; never one in `used`, never a
 * goalie's usual number on a skater. Falls back to the lowest free number when the drawn range is full.
 */
export function drawNumber(rnd: () => number, position: string, used: ReadonlySet<number>): number {
  const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const skater = (a: number): number[] => range(a, 98).filter((k) => !GOALIE_NUMBERS.includes(k) && !used.has(k));
  let pool: number[];
  if (position === 'G') pool = [1, ...range(29, 98)].filter((k) => !used.has(k));
  else {
    const low = skater(2).filter((k) => k < 10), high = skater(10);
    pool = high.length > 0 && (low.length === 0 || rnd() >= 0.1) ? high : low;
  }
  if (pool.length === 0) pool = range(1, 99).filter((k) => !used.has(k));
  return pool[Math.floor(rnd() * pool.length)]!;
}

/**
 * His shooting habits (`shoot`, `pass`) taken from one of the `habits.near` skaters of his group (forwards or
 * defencemen) in `pool` whose overall is nearest his potential overall (ties by id), picked by `rnd`. A generated man's
 * style habits are not fitted to the league the way the file's are (a sniper style shoots far more than the file's best
 * forwards do), so a rookie who grows into a star scores like the league's men of that level. A goalie is unchanged.
 */
export function takeHabits(p: LeaguePlayer, dev: Dev, pool: readonly LeaguePlayer[], rnd: () => number): LeaguePlayer {
  if (p.position === 'G') return p;
  const g = groupOf(p.position);
  const pot = potentialOverall(p, dev);
  const near = pool.filter((q) => q.position !== 'G' && groupOf(q.position) === g)
    .sort((a, b) => Math.abs(a.overall - pot) - Math.abs(b.overall - pot) || (a.id < b.id ? -1 : 1))
    .slice(0, R.habits.near);
  if (near.length === 0) return p;
  // Leave out the outer quarters by shoot habit, so no rookie copies the league's rarest sniper or passer.
  const bySh = [...near].sort((a, b) => a.tendencies.shoot - b.tendencies.shoot || (a.id < b.id ? -1 : 1));
  const cut = Math.floor(bySh.length * R.habits.outer);
  const mid = bySh.slice(cut, bySh.length - cut);
  const donor = mid[Math.floor(rnd() * mid.length)]!;
  return { ...p, tendencies: { ...p.tendencies, shoot: donor.tendencies.shoot, pass: donor.tendencies.pass } };
}

/**
 * His fighting rating drawn from the league file's own ratings of his group (forwards or defencemen; `fighting-table.json`,
 * sorted, checked against packages/data/league.json by test/rookie-fighting.test.ts): `rnd`'s one uniform draw picks a
 * quantile (a straight line between neighbours, one decimal). An Enforcer (primary style) takes it from the top
 * `TUNING.rookies.enforcerShare` of the table, everyone else from below that, so the group's whole spread is the table's
 * and the fighters are the Enforcers. Fighting does not grow, only fades (0.1 a year after 33), and a generated man's
 * attribute noise would otherwise spread it far wider than the league's, so the sim's enforcers would multiply as rookies
 * replace the retired. The table is fixed, so it does not drift as old enforcers retire. A goalie is unchanged.
 *
 * To regenerate the table after `npm run data:build` moves any fighting rating: `npx tsx packages/league/scripts/fighting-table.ts`
 * (it rewrites the file from packages/data/league.json; test/rookie-fighting.test.ts then passes again).
 */
export function takeFighting(p: LeaguePlayer, rnd: () => number): LeaguePlayer {
  if (p.position === 'G') return p;
  const g = groupOf(p.position) === 'D' ? 'D' : 'F';
  const sorted = FIGHTING[g], share = R.enforcerShare[g];
  const u = p.style?.primary === 'Enforcer' ? 1 - share * rnd() : (1 - share) * rnd();
  const x = u * (sorted.length - 1), i = Math.floor(x);
  const v = sorted[i]! + (x - i) * (sorted[Math.min(i + 1, sorted.length - 1)]! - sorted[i]!);
  return { ...p, attrs: { ...p.attrs, fighting: round1(v) } };
}

/**
 * Hidden growth values and one growth step (pure functions). Each player gets a `Dev` (potential per attribute, timing,
 * fade, drive); `growthStep` moves his attributes a share of a year toward potential before his peak and away from it
 * after `fadeFrom`; `rerate` works his overall and badges from the attributes. All numbers are in TUNING.growth.
 */
import { GOALIE_ATTRS, SKATER_ATTRS, type PlayerDef } from '@hockey/engine';
import { earnedBadges } from '@hockey/engine/src/badges';
import { mapLevel, tuned } from '@hockey/sim';
import { overallRaw } from '@hockey/data/src/overall';
import { TUNING } from './tuning';
import { hashString, mix32, rng } from './util';
import type { Dev, HabitFit, HabitLine, LeaguePlayer } from './types';

export type Kind = 'legs' | 'hands' | 'body' | 'head' | 'goalie' | 'fixed' | 'durability';

const group = (kind: Kind, keys: string[]): [string, Kind][] => keys.map((k) => [k, kind]);
/** The kind of each of the 28 skater attributes (a goalie's own ratings are in GOALIE_KIND). */
export const KIND_OF: Record<string, Kind> = Object.fromEntries([
  ...group('legs', ['speed', 'acceleration', 'agility', 'stamina']),
  ...group('hands', ['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower', 'passing', 'puckHandling', 'deking', 'handEye']),
  ...group('body', ['strength', 'balance', 'bodyChecking']),
  ...group('head', ['vision', 'iq', 'defensivePositioning', 'faceoffs', 'poise', 'stickChecking', 'shotBlocking', 'discipline']),
  ...group('fixed', ['aggression', 'fighting', 'compete', 'fortitude']),
  ...group('durability', ['durability']),
]);
/** The kind of each of the 8 goalie ratings: all 'goalie' (his `puckHandling` and `poise` are not the skater's kinds). */
export const GOALIE_KIND: Record<string, Kind> = Object.fromEntries(group('goalie', [...GOALIE_ATTRS]));

const G = TUNING.growth;
const KINDS_WITH_PEAK = ['legs', 'hands', 'body', 'head', 'goalie'] as const;
const hasPeak = (k: Kind): k is (typeof KINDS_WITH_PEAK)[number] => k in G.peak;
const round1 = (x: number): number => Math.round(x * 10) / 10;
/** Never -0 (a save writes 0, so a reloaded -0 would not equal the original). */
const nz = (x: number): number => x + 0;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

const isG = (p: LeaguePlayer): boolean => p.position === 'G' && p.goalie !== null;
const keysOf = (p: LeaguePlayer): readonly string[] => (isG(p) ? GOALIE_ATTRS : SKATER_ATTRS);
const valuesOf = (p: LeaguePlayer): number[] => (isG(p) ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]));
/** His ratings as they stand: SKATER_ATTRS order (GOALIE_ATTRS for a goalie). */
export const attrsBefore = (p: LeaguePlayer): number[] => valuesOf(p);
const kindOf = (p: LeaguePlayer, key: string): Kind => (isG(p) ? GOALIE_KIND[key]! : KIND_OF[key]!);

/** The stream for a player: from the seed, his id and a label. */
export const streamOf = (seed: number, id: string, label: string) => rng(mix32(seed) ^ hashString(`${label}:${id}`));
const uniform = (r: () => number, lo: number, hi: number): number => lo + (hi - lo) * r();
export function gauss(r: () => number): number {
  const u = Math.max(r(), 1e-12), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** The player with his ratings moved back to the tuned scale the formulas were fitted on. */
function tunedDef(p: LeaguePlayer): PlayerDef {
  const attrs = { ...p.attrs };
  for (const k of SKATER_ATTRS) attrs[k] = tuned(attrs[k]);
  const goalie = p.goalie && { ...p.goalie };
  if (goalie) for (const k of GOALIE_ATTRS) goalie[k] = tuned(goalie[k]);
  return { ...p, attrs, goalie };
}
const shownOverall = (def: PlayerDef): number => mapLevel(overallRaw(def));

function build(p: LeaguePlayer, seed: number, ceilingRange: { min: number; max: number } = G.ceiling): { dev: Dev; tool: { key: string; gain: number } | null } {
  const r = streamOf(seed, p.id, 'dev');
  const timing = nz(clamp(Math.round(gauss(r) * G.timing.sd * 2) / 2, -G.timing.limit, G.timing.limit));
  // Right-skewed (log-normal with mean 1), redrawn from the same stream while outside the range.
  let fade = 0;
  for (let tries = 0; tries < 100; tries++) {
    fade = Math.exp(G.fade.sd * gauss(r) - (G.fade.sd * G.fade.sd) / 2);
    if (fade >= G.fade.min && fade <= G.fade.max) break;
  }
  fade = nz(clamp(fade, G.fade.min, G.fade.max));
  const drive = nz(clamp(1 + gauss(r) * G.drive.sd, G.drive.min, G.drive.max));
  const ceiling = uniform(r, ceilingRange.min, ceilingRange.max);
  const keys = keysOf(p), values = valuesOf(p);
  const age = p.age - timing;
  // A tool: one legs, hands or head attribute (skaters under the age only) with a lot more room.
  const toolRoll = r(), toolPick = r(), toolGain = uniform(r, G.tool.min, G.tool.max);
  const toolKeys = keys.filter((k) => ['legs', 'hands', 'head'].includes(kindOf(p, k)));
  const toolKey = !isG(p) && p.age < G.tool.under && toolRoll < G.tool.share ? toolKeys[Math.floor(toolPick * toolKeys.length)] : undefined;
  const pot = keys.map((k, i) => {
    const v = values[i]!;
    const noise = uniform(r, G.noise.min, G.noise.max);
    const kind = kindOf(p, k);
    if (!hasPeak(kind)) return nz(v);
    const years = Math.max(0, G.peak[kind] - age);
    // Less room near the top: the gap shrinks in a line once the attribute is within `headroom` of the ceiling (0: never).
    const room = G.headroom > 0 ? Math.min(1, Math.max(0, G.ceil - v) / G.headroom) : 1;
    const gap = years * (kind === 'goalie' ? G.goalieGapPerYear : G.gapPerYear) * ceiling * noise * room + (k === toolKey ? toolGain : 0);
    return nz(Math.max(v, Math.min(G.ceil, round1(v + gap))));
  });
  const dev: Dev = { pot, timing, fade, drive, offset: nz(p.overall - shownOverall(tunedDef(p))) };
  if (!isG(p)) dev.habits = ownHabits(p, p.overall);
  return { dev, tool: toolKey === undefined ? null : { key: toolKey, gain: toolGain } };
}

/** His hidden values; `ceilingRange` (default the league's) is where his ceiling factor is drawn (rookies draw wider). */
export const makeDev = (p: LeaguePlayer, seed: number, ceilingRange?: { min: number; max: number }): Dev => build(p, seed, ceilingRange).dev;
/** The attribute that got a tool (extra potential) and the extra amount before the cap, or null. */
export const toolOf = (p: LeaguePlayer, seed: number): { key: string; gain: number } | null => build(p, seed).tool;

/** How fast this league's young come on and its old slow down (rules.ts). */
export type Speed = { up: number; down: number };

/** One step: `share` of a year's change. `played`: 0 to 1. His attributes only; the caller runs `rerate`. */
export function growthStep(p: LeaguePlayer, dev: Dev, share: number, played: number, seed: number, stamp: string, speed: Speed = { up: 1, down: 1 }): LeaguePlayer {
  const r = streamOf(seed, p.id, `step:${stamp}`);
  const luck = uniform(r, G.luck.min, G.luck.max);
  const playedFactor = G.playedFloor + (1 - G.playedFloor) * clamp(played, 0, 1);
  const age = p.age - dev.timing;
  // Walk the canonical order once. Still draw for unchanged attributes.
  const goalie = isG(p), keys = keysOf(p);
  const ratings: Record<string, number> = goalie ? p.goalie! : p.attrs;
  const kinds = goalie ? GOALIE_KIND : KIND_OF;
  const next: Record<string, number> = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!, v = ratings[k]!, kind = kinds[k]!;
    let delta = 0;
    if (hasPeak(kind) && age < G.peak[kind]) {
      const t = Math.min(1, (G.peak[kind] - age) / G.close.farYears);
      const close = G.close.near + (G.close.far - G.close.near) * t;
      delta += close * Math.max(0, (dev.pot[i] ?? v) - v) * dev.drive * luck * playedFactor * share * speed.up;
    }
    const from = G.fadeFrom[kind];
    if (age >= from) {
      delta -= (kind === 'fixed' ? G.lose.fixed : G.lose.base * (1 + G.lose.perYear * (age - from)) * dev.fade) * share * speed.down;
    }
    // Stored to one decimal: round at random (from this step's own stream) so a small step is not lost, on average.
    const u = r();
    if (delta === 0) { next[k] = v; continue; }
    const out = Math.floor((v + delta) * 10 + u) / 10;
    const hi = hasPeak(kind) && delta > 0 ? Math.max(v, Math.min(G.ceil, dev.pot[i] ?? v)) : Math.max(G.ceil, v);
    next[k] = nz(round1(clamp(out, Math.min(G.floor, v), hi)));
  }
  if (goalie) return { ...p, goalie: next as LeaguePlayer['goalie'] };
  return { ...p, attrs: next as LeaguePlayer['attrs'] };
}

/** Overall (shown scale, one decimal) and badges from his attributes; style and habits stay. */
export function rerate(p: LeaguePlayer, dev: Dev): LeaguePlayer {
  // Ratings and badges read the same converted attributes for every player each month.
  const def = tunedDef(p);
  const overall = round1(clamp(shownOverall(def) + dev.offset, G.floor, G.ceil));
  return { ...p, overall: nz(overall), badges: earnedBadges(def) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Habits follow growth: a skater's shoot and pass habits were set for the ratings he had then (the file's were solved so
// his attempts match his real rate at his file ratings). Above that overall they move toward the usual habit of his level.

const habitGroup = (p: { position: string }): 'F' | 'D' => (p.position === 'LD' || p.position === 'RD' ? 'D' : 'F');
/** His habits now, remembered at overall `at`. */
export const ownHabits = (p: LeaguePlayer, at: number): NonNullable<Dev['habits']> => ({ at, shoot: p.tendencies.shoot, pass: p.tendencies.pass });

function fit(xs: number[], ys: number[]): HabitFit {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i]! - mx) * (ys[i]! - my); sxx += (xs[i]! - mx) ** 2; }
  return { at: mx, mean: my, slope: sxx > 0 ? sxy / sxx : 0, min: Math.min(...ys), max: Math.max(...ys) };
}

/** The usual shoot and pass habit on overall, a straight line per group (forwards, defencemen), from these skaters. */
export function habitLineOf(players: readonly LeaguePlayer[]): HabitLine {
  const of = (g: 'F' | 'D') => {
    const xs = players.filter((p) => p.position !== 'G' && habitGroup(p) === g);
    const ov = xs.map((p) => p.overall);
    return { shoot: fit(ov, xs.map((p) => p.tendencies.shoot)), pass: fit(ov, xs.map((p) => p.tendencies.pass)) };
  };
  // A group with no men (a tiny test league) takes the other group's fit, or flat habits of 0.5 when there are none.
  const flat: HabitFit = { at: 0, mean: 0.5, slope: 0, min: 0, max: 1 };
  const F = of('F'), D = of('D');
  const ok = (x: { shoot: HabitFit }) => Number.isFinite(x.shoot.mean);
  const none = { shoot: flat, pass: flat };
  return { F: ok(F) ? F : ok(D) ? D : none, D: ok(D) ? D : ok(F) ? F : none };
}

/** The usual habit for a man of this group at this overall. */
export function usualHabit(line: HabitLine, g: 'F' | 'D', k: 'shoot' | 'pass', overall: number): number {
  const f = line[g][k];
  return clamp(f.mean + f.slope * (overall - f.at), f.min, f.max);
}

/**
 * His shoot and pass habits for his overall now: his own at or below the remembered overall; above it, moved from his own
 * toward the usual habit for his level by (rise / `rise`, at most 1) times (1 - `floor`). No random draw. His habits
 * are always worked from `dev.habits`, never from his tendencies now: code that changes a man's habits by hand must also
 * change `dev.habits`, or the next step puts them back.
 */
export function habitsAt(p: LeaguePlayer, dev: Dev, line: HabitLine): LeaguePlayer {
  const h = dev.habits;
  if (h === undefined || p.position === 'G') return p;
  const rise = p.overall - h.at;
  if (rise <= 0) {
    if (p.tendencies.shoot === h.shoot && p.tendencies.pass === h.pass) return p;
    return { ...p, tendencies: { ...p.tendencies, shoot: h.shoot, pass: h.pass } };
  }
  const w = Math.min(1, rise / G.habits.rise) * (1 - G.habits.floor);
  const g = habitGroup(p);
  const move = (own: number, k: 'shoot' | 'pass') => nz(own + (usualHabit(line, g, k, p.overall) - own) * w);
  return { ...p, tendencies: { ...p.tendencies, shoot: move(h.shoot, 'shoot'), pass: move(h.pass, 'pass') } };
}

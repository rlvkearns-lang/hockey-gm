/**
 * What a scouted prospect's report says: the type as the scout who saw him most reads it, two or three traits, likes, worries, a character line, where he would
 * take him, a comp (an NHL player he is like, of today or the past) and sometimes the scout's own word. Everything is built from findings, each a reading of the make-up
 * (`makeup.ts`), his facts and his character draws (the streams `growProspects` reads), with the scout's error: a finding is misread with a chance that falls with the
 * scout's viewings and ability (`TUNING.scouting.misread`), and the draw is fixed for the scout and the prospect. The wording comes from `report-words.ts`.
 * A real prospect (`isRealProspect`) and an unscouted one have no report. Nothing here is stored.
 */
import { GOALIE_ATTRS, SKATER_ATTRS, type Style } from '@hockey/engine';
import { STYLES, stylesFor } from '@hockey/engine/src/styles';
import { TUNING as ENGINE } from '@hockey/engine/src/tuning';
import { gauss, streamOf } from './growth';
import { firstYear, nextSeasonLabel } from './labels';
import { makeupOf, styleName } from './makeup';
import { gradeOfLeague } from './places';
import { starsOf } from './potential';
import { isRealProspect, prospectAge } from './prospects';
import { staffView, type ScoutRead, type StaffRead, staffRead } from './scouting';
import { CHARACTER_WORDS, LINES, WORD, pickLine } from './report-words';
import { TUNING } from './tuning';
import type { ClubState, LeagueState, Prospect } from './types';
import { dayNumber, hashString } from './util';

const S = TUNING.scouting;
const F = S.findings;
const C = S.comp;
const LINE = TUNING.prospects.line;

/** A past player of the comps file (restated from `@hockey/data`'s `CompPlayer`, as the league file is: name, position group, style key, level, height in inches, weight in pounds, first year of his last season). */
export type CompPlayer = [name: string, group: 'C' | 'W' | 'D' | 'G', type: string | null, level: number, height: number, weight: number, last: number];
export type Finding = { key: string; kind: 'like' | 'worry' | 'trait' | 'character'; strength: number };
export type Report = {
  by: string;
  /** null, empty or null while that part is not known yet (see `known`). */
  type: string | null; traits: string[]; likes: string[]; worries: string[];
  character: { words: [string, string]; note: string } | null; take: number; comp: { id: string | null; name: string } | null;
  word: { by: string; text: string } | null; views: { scout: string; type: string | null; stars: number; seen: number }[];
  /** Which parts the staff knows (by viewings or a trip), so a page can tell "not known yet" from "known, and nothing to say". */
  known: { type: boolean; traits: boolean; likes: boolean; worries: boolean; comp: boolean; character: boolean };
};

/** Which parts of a report are known: the steps `TUNING.scouting.reveal` by all viewings together, or the letters a trip learned (`g`: traits, likes and worries). */
export function knownOf(st: LeagueState, p: Prospect): Report['known'] {
  const seen = sum(st.viewings?.[p.id]), letters = st.learned?.[p.id] ?? '', R = S.reveal;
  const game = letters.includes('g');
  return {
    type: seen >= R.type || letters.includes('t'), traits: seen >= R.traits || game, likes: seen >= R.likes || game, worries: seen >= R.worries || game,
    comp: seen >= R.comp || letters.includes('c'), character: seen >= R.character || letters.includes('h'),
  };
}
const sum = (v: readonly number[] | undefined): number => (v ?? []).reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------------------------------------------------
// Misreading

/** The chance one of a scout's readings is wrong after `views` viewings. */
export const misreadChance = (ability: number, views: number): number => Math.max(S.misread.floor, S.misread.base / (1 + (ability * views) / S.misread.k));
/** A fixed draw in [0, 1) for the scout, the prospect and a tag. */
const unit = (scoutId: string, prospectId: string, tag: string): number => (hashString(`${scoutId}|${prospectId}|${tag}`) % 100000) / 100000;

/** The style a scout reads: the true primary style, wrong with `misreadChance` (then the secondary, or a neighbouring style). A goalie has none. */
export function typeRead(st: LeagueState, p: Prospect, read: ScoutRead): Style | null {
  const m = makeupOf(p, st.seed);
  if (m.primary === null) return null;
  if (unit(read.scout.id, p.id, 'type') >= misreadChance(read.scout.ability, read.views)) return m.primary;
  if (m.secondary !== null && unit(read.scout.id, p.id, 'type2') < 0.5) return m.secondary;
  const near = stylesFor(p.position as never).filter((k) => k !== m.primary && k !== m.secondary);
  return near.length === 0 ? m.primary : near[Math.floor(unit(read.scout.id, p.id, 'type3') * near.length)]!;
}
const typeWord = (style: Style | null): string => (style === null ? 'Goalie' : styleName(style));

// ---------------------------------------------------------------------------------------------------------------------
// Findings

const SKATER_GROUPS: Record<string, readonly string[]> = {
  shot: ['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower'],
  hands: ['passing', 'vision', 'puckHandling', 'handEye', 'deking'],
  skating: ['speed', 'acceleration', 'agility', 'balance'],
  physical: ['strength', 'fortitude', 'bodyChecking', 'aggression', 'durability'],
  defence: ['stickChecking', 'shotBlocking', 'defensivePositioning', 'faceoffs'],
  mind: ['iq', 'poise', 'compete', 'discipline'],
};
const GOALIE_GROUPS: Record<string, readonly string[]> = {
  reflex: ['reflexes', 'lateral'], position: ['positioning', 'reboundControl'], glove: ['glove', 'blocker'], poise: ['puckHandling', 'poise'],
};

/** The make-up's groups of attributes with how far each sits above (or below) his level, in points: the style's bias and the draw. */
export function groupValues(p: Prospect, seed: number): [string, number][] {
  const m = makeupOf(p, seed);
  if (m.primary === null) {
    return Object.entries(GOALIE_GROUPS).map(([g, keys]) => [g, keys.reduce((s, k) => s + m.gNoise[GOALIE_ATTRS.indexOf(k as never)]!, 0) / keys.length] as [string, number]);
  }
  const bias: Record<string, number> = {};
  for (const [k, v] of Object.entries(STYLES[m.primary].attrBias)) bias[k] = (bias[k] ?? 0) + (v as number);
  if (m.secondary !== null) for (const [k, v] of Object.entries(STYLES[m.secondary].attrBias)) bias[k] = (bias[k] ?? 0) + ENGINE.styles.secondaryBias * (v as number);
  return Object.entries(SKATER_GROUPS).map(([g, keys]) => [g, keys.reduce((s, k) => s + (bias[k] ?? 0) + m.noise[SKATER_ATTRS.indexOf(k as never)]!, 0) / keys.length] as [string, number]);
}

/** His character draws (the ones the growth steps read): how well he uses his summers (a draw), his timing (a draw, early when high), whether a late bloom is in him. */
export function characterOf(st: LeagueState, p: Prospect): { work: number; timing: number; bloom: boolean } {
  const s1 = st.season, s2 = nextSeasonLabel(s1), s3 = nextSeasonLabel(s2);
  const z = (s: string): number => gauss(streamOf(st.seed, p.id, `prospect-grow:${s}`));
  const work = (z(s1) + z(s2) + z(s3)) / Math.sqrt(3);
  const timing = gauss(streamOf(st.seed, p.id, 'prospect-grow:timing'));
  const age = prospectAge(p, s2);
  const bloom = age >= 19 && age <= 22 && streamOf(st.seed, p.id, `prospect-grow:bloom:${s1}`)() < TUNING.prospects.grow.bloom.chance;
  return { work, timing, bloom };
}

/** Years above 18 on September 15 of his draft year. */
const classAge = (p: Prospect): number => (dayNumber(`${p.year}-09-15`) - dayNumber(p.born)) / 365.25 - 18;

/**
 * The findings of the scout who saw him most (`by`): a trait for each of his two best groups of attributes, likes (his next group and the facts that favour him),
 * worries (his weakest group and the facts against) and character. Each is misread with `misreadChance` (a group is swapped for another, a fact is missed, a character
 * finding turned round).
 */
export function findingsOf(st: LeagueState, p: Prospect, by: ScoutRead): Finding[] {
  const m = misreadChance(by.scout.ability, by.views);
  const u = (tag: string): number => unit(by.scout.id, p.id, tag);
  const out: Finding[] = [];
  const groups = groupValues(p, st.seed).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  // What he reads: the groups in true order, and for each of the four slots a misreading swaps its group with another's (so no group is read twice).
  const shown = groups.map(([g]) => g), lastSlot = groups.length - 1;
  for (const i of [0, 1, 2, lastSlot]) {
    if (u(`m:${i}`) >= m) continue;
    const others = shown.map((_, k) => k).filter((k) => k !== i);
    const j = others[Math.floor(u(`g:${i}`) * others.length)]!;
    [shown[i], shown[j]] = [shown[j]!, shown[i]!];
  }
  groups.forEach(([, v], i) => {
    if (i < 2) out.push({ key: `+${shown[i]}`, kind: 'trait', strength: v });
    else if (i === 2) out.push({ key: `+${shown[i]}`, kind: 'like', strength: v });
    else if (i === lastSlot) out.push({ key: `-${shown[i]}`, kind: 'worry', strength: -v });
  });
  const fact = (key: string, kind: 'like' | 'worry', strength: number): void => { if (u(`m:${key}`) >= m) out.push({ key, kind, strength }); };
  const extra = p.position === 'G' ? F.goalie : 0;
  if (p.height >= F.big + extra) fact('big', 'like', 1 + p.height - F.big - extra);
  if (p.height <= F.small + extra) fact('small', 'worry', 1 + F.small + extra - p.height);
  const age = classAge(p);
  if (age <= F.young) fact('young', 'like', 1 + (F.young - age) * 8);
  if (age >= F.old) fact('old', 'worry', 1 + (age - F.old) * 4);
  const grade = gradeOfLeague(p.league);
  if (grade === 'A') fact('strongLeague', 'like', 2);
  if (grade === 'D') fact('weakLeague', 'worry', 2);
  const last = p.lines[p.lines.length - 1];
  if (last !== undefined && last[0] === firstYear(st.season) && last[2] >= F.minGames) {
    if (p.position === 'G') {
      const bench = LINE.sv.at60 + LINE.sv[grade] + 0; // the save percentage of a level-60 goalie in his league (thousandths)
      if (last[3] >= bench + F.sv) fact('producer', 'like', 1 + (last[3] - bench - F.sv) / 4);
      else if (last[3] <= bench - F.sv) fact('light', 'worry', 1 + (bench - F.sv - last[3]) / 4);
    } else {
      const over = ((last[3] + last[4]) / last[2]) / (LINE.ppg[grade] * (p.position === 'LD' || p.position === 'RD' ? LINE.defence : 1)) - 1;
      if (over >= F.numbers) fact('producer', 'like', 1 + (over - F.numbers) * 4);
      else if (over <= -F.numbers) fact('light', 'worry', 1 + (-F.numbers - over) * 4);
    }
  }
  const ch = characterOf(st, p);
  const flip = u('m:character') < m;
  const work = flip ? -ch.work : ch.work, timing = flip ? -ch.timing : ch.timing;
  if (Math.abs(work) >= F.early) out.push({ key: work > 0 ? 'work+' : 'work-', kind: 'character', strength: Math.abs(work) });
  if (Math.abs(timing) >= F.early) out.push({ key: timing > 0 ? 'early' : 'late', kind: 'character', strength: Math.abs(timing) });
  if (ch.bloom && !flip) out.push({ key: 'bloom', kind: 'character', strength: 2 });
  return out;
}

/** The best `n` findings of a kind as lines (no key twice, the strongest first). */
function linesOf(list: readonly Finding[], kinds: readonly Finding['kind'][], n: number, used: Set<string>, scoutId: string, prospectId: string): string[] {
  const out: string[] = [];
  for (const f of list.filter((x) => kinds.includes(x.kind)).sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1))) {
    if (out.length >= n) break;
    if (used.has(f.key)) continue;
    used.add(f.key);
    out.push(pickLine(LINES[f.key]!, scoutId, prospectId, f.key));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The comp

type Cand = { id: string | null; name: string; group: 'C' | 'W' | 'D' | 'G'; primary: string | null; secondary: string | null; overall: number; height: number; weight: number };
const groupOfPosition = (position: string): Cand['group'] => (position === 'C' ? 'C' : position === 'LW' || position === 'RW' ? 'W' : position === 'G' ? 'G' : 'D');

/** Styles that play alike (a partial match when no candidate has the stated style). */
const KIN: Record<Style, readonly Style[]> = {
  Sniper: ['Playmaker', 'Speedster'], Playmaker: ['Sniper', 'Speedster'], Speedster: ['Sniper', 'Playmaker', 'Two-Way Forward'],
  'Power Forward': ['Grinder', 'Enforcer', 'Sniper'], 'Two-Way Forward': ['Shutdown Forward', 'Playmaker', 'Speedster'], 'Shutdown Forward': ['Two-Way Forward', 'Grinder'],
  Grinder: ['Shutdown Forward', 'Power Forward', 'Enforcer'], Enforcer: ['Grinder', 'Power Forward'],
  'Offensive Defenceman': ['Two-Way Defenceman'], 'Two-Way Defenceman': ['Offensive Defenceman', 'Defensive Defenceman'], 'Defensive Defenceman': ['Two-Way Defenceman'],
};

const candCache = new WeakMap<ClubState[], Map<readonly CompPlayer[] | null, Cand[]>>();
/** Every player the comp can be: the league's players aged `comp.minAge` or more, and the past players of the file when it is given (never matched by name). */
export function candidates(st: LeagueState, past: readonly CompPlayer[] | undefined): Cand[] {
  let byPast = candCache.get(st.clubs);
  if (byPast === undefined) { byPast = new Map(); candCache.set(st.clubs, byPast); }
  const key = past ?? null;
  const hit = byPast.get(key);
  if (hit !== undefined) return hit;
  const out: Cand[] = [];
  for (const c of st.clubs) for (const q of c.players) {
    if (q.age < C.minAge) continue;
    out.push({ id: q.id, name: q.name, group: groupOfPosition(q.position), primary: q.style?.primary ?? null, secondary: q.style?.secondary ?? null, overall: q.overall, height: q.heightCm / 2.54, weight: q.weightKg * 2.20462 });
  }
  for (const [name, group, type, level, height, weight] of past ?? []) out.push({ id: null, name, group, primary: type, secondary: null, overall: level, height, weight });
  byPast.set(key, out);
  return out;
}

/** The candidates for a comp, best first: by the type the scout stated, then closeness of overall, height and weight, with a small draw of its own for each prospect and candidate. */
function rankCandidates(st: LeagueState, p: Prospect, stated: Style | null, ceil: number, past?: readonly CompPlayer[]): Cand[] {
  const group = groupOfPosition(p.position), target = Math.round(ceil / 2) * 2;
  const scored: { c: Cand; score: number }[] = [];
  for (const c of candidates(st, past)) {
    if (c.group !== group || Math.abs(c.overall - target) > C.band) continue;
    const type = stated === null ? 0 : c.primary === stated ? C.typeWeight : c.secondary === stated ? C.secondWeight : c.primary !== null && KIN[stated].includes(c.primary as Style) ? C.kinWeight : 0;
    scored.push({ c, score: type - (Math.abs(c.overall - target) / C.band + Math.abs(c.height - p.height) / C.hInch + Math.abs(c.weight - p.weight) / C.wPounds) + C.jitter * unit(p.id, c.id ?? `past:${c.name}`, 'comp') });
  }
  return scored.sort((a, b) => b.score - a.score || (a.c.name < b.c.name ? -1 : a.c.name > b.c.name ? 1 : (a.c.id ?? '') < (b.c.id ?? '') ? -1 : 1)).map((x) => x.c);
}
const candKey = (c: Cand): string => c.id ?? `past:${c.name}`;
const asComp = (c: Cand): { id: string | null; name: string } => ({ id: c.id, name: c.name });

/**
 * The comp: one of the `comp.among` best candidates, chosen by the prospect's own draw (a stream of its own), so it changes only when the stated type or the rounded estimate does.
 * `taken`: how many class members each candidate is already the comp of; a candidate at `comp.cap` is passed over for the next of the list (so one star is never everyone's comp).
 */
export function compOf(st: LeagueState, p: Prospect, stated: Style | null, ceil: number, known: boolean, past?: readonly CompPlayer[], taken?: ReadonlyMap<string, number>): Report['comp'] {
  if (!known) return null;
  const ranked = rankCandidates(st, p, stated, ceil, past);
  if (ranked.length === 0) return null;
  const n = Math.min(ranked.length, C.among), start = Math.floor(streamOf(st.seed, p.id, 'scouting:comp')() * n);
  for (let k = 0; k < ranked.length; k++) {
    const c = ranked[k < n ? (start + k) % n : k]!;
    if ((taken?.get(candKey(c)) ?? 0) < C.cap) return asComp(c);
  }
  return null;
}

const compCache = new WeakMap<Prospect[], { viewings: LeagueState['viewings']; learned: LeagueState['learned']; scouts: LeagueState['scouts']; clubs: ClubState[]; season: string; seed: number; years: Map<readonly CompPlayer[] | null, Map<number, Map<string, Report['comp']>>> }>();

/**
 * The comps of a class (a draft year) that has any: each invented member whose comp is known (`reveal.comp` viewings or a trip), in id order, takes the first free candidate from his own list (a candidate is the
 * comp of at most `comp.cap` members). A member's comp depends on his own reading and on the members before him in id order only when a candidate is full.
 */
function classComps(st: LeagueState, year: number, past?: readonly CompPlayer[]): Map<string, Report['comp']> {
  const list = st.prospects ?? [];
  let hit = compCache.get(list);
  if (hit === undefined || hit.viewings !== st.viewings || hit.learned !== st.learned || hit.scouts !== st.scouts || hit.clubs !== st.clubs || hit.season !== st.season || hit.seed !== st.seed) {
    hit = { viewings: st.viewings, learned: st.learned, scouts: st.scouts, clubs: st.clubs, season: st.season, seed: st.seed, years: new Map() };
    compCache.set(list, hit);
  }
  let byYear = hit.years.get(past ?? null);
  if (byYear === undefined) { byYear = new Map(); hit.years.set(past ?? null, byYear); }
  const got = byYear.get(year);
  if (got !== undefined) return got;
  const taken = new Map<string, number>(), out = new Map<string, Report['comp']>();
  for (const q of list.filter((x) => x.year === year && !isRealProspect(x)).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const read = staffRead(st, q);
    if (read === null || !knownOf(st, q).comp) continue;
    const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
    const comp = compOf(st, q, typeRead(st, q, by), read.ceil, true, past, taken);
    if (comp !== null) { out.set(q.id, comp); const k = comp.id ?? `past:${comp.name}`; taken.set(k, (taken.get(k) ?? 0) + 1); }
  }
  byYear.set(year, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The report

function wordOf(st: LeagueState, p: Prospect, by: ScoutRead, read: StaffRead, findings: readonly Finding[]): Report['word'] {
  const W = F.word;
  if (by.views >= W.minViews && Math.abs(by.ceil - read.pub) >= W.far) {
    const key = Math.abs(by.tilt) >= 1 ? by.scout.leaning : by.ceil > read.pub ? 'up' : 'down';
    return { by: by.scout.name, text: pickLine(WORD[key === 'none' ? 'up' : key]!, by.scout.id, p.id, `word:${key}`) };
  }
  const strong = findings.filter((f) => f.kind === 'character' && f.strength >= F.strong).sort((a, b) => b.strength - a.strength)[0];
  return strong === undefined ? null : { by: by.scout.name, text: pickLine(WORD[strong.key]!, by.scout.id, p.id, `word:${strong.key}`) };
}

/**
 * The report on a prospect for the user's team: null when no scout has seen him or he is a real prospect (numbers only, never a written finding). `past`: the past players
 * of `@hockey/data`'s comps file (never put into a state); without it a comp is a player of the league now.
 */
export function report(st: LeagueState, p: Prospect, past?: readonly CompPlayer[]): Report | null {
  if (isRealProspect(p)) return null;
  const view = staffView(st, p);
  if (!view.scouted) return null;
  const read = staffRead(st, p)!;
  const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
  const findings = findingsOf(st, p, by);
  const used = new Set<string>();
  const id = by.scout.id;
  const traits = linesOf(findings, ['trait'], 3, used, id, p.id);
  const likes = linesOf(findings, ['like'], 2, used, id, p.id);
  const worries = linesOf(findings, ['worry'], 2, used, id, p.id);
  const ch = findings.filter((f) => f.kind === 'character').sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1));
  const work = ch.find((f) => f.key.startsWith('work')), timing = ch.find((f) => f.key === 'early' || f.key === 'late'), bloom = ch.find((f) => f.key === 'bloom');
  const W = CHARACTER_WORDS;
  const words: [string, string] = [
    work === undefined ? W.work.mid : work.key === 'work+' ? W.work.up : W.work.down,
    bloom !== undefined ? W.bloom : timing === undefined ? W.timing.mid : timing.key === 'early' ? W.timing.up : W.timing.down,
  ];
  const top = ch[0];
  const note = pickLine(LINES[top === undefined ? 'even' : top.key]!, id, p.id, top === undefined ? 'even' : top.key);
  const stated = typeRead(st, p, by);
  const list = st.prospects ?? [];
  const known = knownOf(st, p);
  return {
    by: by.scout.name, type: known.type ? typeWord(stated) : null, traits: known.traits ? traits : [], likes: known.likes ? likes : [], worries: known.worries ? worries : [],
    character: known.character ? { words, note } : null, take: view.ourRank,
    comp: !known.comp ? null : list.includes(p) ? classComps(st, p.year, past).get(p.id) ?? null : compOf(st, p, stated, read.ceil, true, past), word: wordOf(st, p, by, read, findings),
    views: read.reads.map((r) => ({ scout: r.scout.name, type: known.type ? typeWord(typeRead(st, p, r)) : null, stars: starsOf(r.ceil), seen: r.views })),
    known,
  };
}

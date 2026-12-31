/**
 * What a scouted prospect's report says: the type as the scout who saw him most reads it, tags (at most three strengths, two concerns), a character line, where he would take him, a comp
 * (an NHL player he is like, of today or the past) and, for some men, the lead scout's note with the facts he draws on (`Facts`: what he argues, the nights the staff watched, his doubts). Everything is built from findings, each a reading of the make-up (`makeup.ts`: his ratings' points
 * above or below his level, so a finding is true of the player he becomes), his facts, his personality and his character draws (the streams `growProspects` reads), with the scout's error:
 * a finding is misread with a chance that falls with the scout's viewings and ability (`TUNING.scouting.misread`), and the draw is fixed for the scout and the prospect. The catalogue of
 * likes and worries is `report-findings.ts`; the tags and the scout's note are `scout-note.ts` (the pieces of talk are `scout-bits.ts`). A real prospect (`isRealProspect`) and an unscouted
 * one have no report. Nothing here is stored.
 */
import type { Style } from '@hockey/engine';
import { stylesFor } from '@hockey/engine/src/styles';
import { gauss, streamOf } from './growth';
import { firstYear, nextSeasonLabel } from './labels';
import { attrValues, makeupOf, personalityOf, styleName } from './makeup';
import { starsOf } from './potential';
import { isReady, isRealProspect, prospectAge } from './prospects';
import { staffView, type ScoutRead, type StaffRead, staffRead } from './scouting';
import { CATALOGUE, ENTRY, profileOf } from './report-findings';
import { CHARACTER_WORDS, CLASH, SUBJECT, type Body } from './report-words';
import { feelingOf, isBust, note, orderOf, personasOf, speaks, standingOf, standoutOf, tagsOf, type Night, type NoteInput, type Persona } from './scout-note';
import { lastGames, type GameLine } from './games';
import { BITS, type Feeling } from './scout-bits';
import { TUNING } from './tuning';
import type { ClubState, LeagueState, Prospect, Scout } from './types';
import { hashString } from './util';
import { toldOf } from './talk';
import { spokenTeam } from './places';
import { CONCERN_LABEL, STRENGTH_LABEL, type ConcernTag, type Standing, type StrengthTag } from './scout-tags';

const S = TUNING.scouting;
const F = S.findings;
const C = S.comp;

/** A past player of the comps file (restated from `@hockey/data`'s `CompPlayer`, as the league file is: name, position group, style key, level, height in inches, weight in pounds, first year of his last season, how well known he is, 0 to 100). */
export type CompPlayer = [name: string, group: 'C' | 'W' | 'D' | 'G', type: string | null, level: number, height: number, weight: number, last: number, fame?: number];
export type Finding = { key: string; kind: 'like' | 'worry' | 'trait' | 'character'; strength: number };
export type Report = {
  by: string;
  /** null, empty or null while that part is not known yet (see `known`). */
  type: string | null;
  character: { words: string[] } | null; take: number; comp: { id: string | null; name: string } | null;
  views: { scout: string; type: string | null; stars: number; seen: number }[];
  /** Which parts the staff knows (by viewings or a trip), so a page can tell "not known yet" from "known, and nothing to say". */
  known: { type: boolean; traits: boolean; likes: boolean; worries: boolean; comp: boolean; character: boolean };
  /** The tags (at most 3 strengths, 2 concerns) of the scout who saw him most; empty while too little is known. */
  strengths: { tag: StrengthTag; label: string }[];
  concerns: { tag: ConcernTag; label: string }[];
  /** Where our staff has him against the board; null until the lead scout has seen him `findings.word.minViews` times. */
  standing: Standing | null;
  /** The lead scout's note, for the men he speaks up about (`scout-note.ts`), with how he feels about him; null for most men, and for every man already picked. */
  said: { by: string; text: string; feeling: Feeling } | null;
  /** The lists have him high and our staff does not believe it (`isBust`); false once he is picked. */
  bust: boolean;
  /** What the lead scout has to draw on when he speaks (the page hands it to the AI); null exactly when `said` is null. */
  facts: Facts | null;
};

/** A game the staff watched: when, against whom, away or at home, and his line in words (`didOf`). */
export type Saw = { date: string; opponent: string; away: boolean; did: string };
/**
 * What the lead scout knows and thinks of a man he speaks about. `decides`: the side he argues (good things for must / for / fine, bad for against / bust), the first plain piece of each
 * known finding in the order he reaches for them, at most 3 (the first is the one thing); `other`: the other side, at most 2. `saw`: at most 2 games the staff watched this season (his best
 * night first for a man he likes, his worst for one he does not, best then worst for a man he is fine with). `seen`: his own viewings. `season`: this season's line in words. `becomes`, `comp`:
 * the card's type and comp when known. `sure`: the staff read's. `colleague`: the other scout who differs most from him in stars. `standout`: the label of his one outstanding strength.
 * `rounds`: the round our rank and the board's fall in.
 */
export type Facts = {
  decides: string[]; other: string[]; saw: Saw[]; seen: number; season: string | null; becomes: string | null; comp: string | null; sure: 'low' | 'medium' | 'high';
  colleague: { name: string; side: 'higher' | 'lower' } | null; standout: string | null; rounds: { ours: number; board: number };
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

/** The make-up's groups of attributes with how far each sits above (or below) his level, in points: the mean of its ratings' `attrValues` (the style's bias and the draw). */
export function groupValues(p: Prospect, seed: number): [string, number][] {
  const a = attrValues(p, seed), groups = p.position === 'G' ? GOALIE_GROUPS : SKATER_GROUPS;
  return Object.entries(groups).map(([g, keys]) => [g, keys.reduce((s, k) => s + a[k]!, 0) / keys.length] as [string, number]);
}

/** His character draws (the ones the growth steps read): how well he uses his summers (a draw), his timing (a draw, early when high), whether a late bloom is in him. */
export function characterOf(st: LeagueState, p: Prospect): { work: number; timing: number; bloom: boolean } {
  const s1 = st.season, s2 = nextSeasonLabel(s1), s3 = nextSeasonLabel(s2);
  // His work is his next three growth steps as the league will draw them (the state's season on): the word is true of what happens next, so it can change from summer to summer.
  const z = (s: string): number => gauss(streamOf(st.seed, p.id, `prospect-grow:${s}`));
  const work = (z(s1) + z(s2) + z(s3)) / Math.sqrt(3);
  const timing = gauss(streamOf(st.seed, p.id, 'prospect-grow:timing'));
  const age = prospectAge(p, s2);
  const bloom = age >= 19 && age <= 22 && streamOf(st.seed, p.id, `prospect-grow:bloom:${s1}`)() < TUNING.prospects.grow.bloom.chance;
  return { work, timing, bloom };
}

/** The personality axes a character finding reads: [axis, key when high, key when low (none: not written)]. */
const AXES: [keyof ReturnType<typeof personalityOf>, string, string | null][] = [
  ['lead', 'lead', null], ['loyal', 'loyal', 'disloyal'], ['ego', 'ego', 'humble'], ['team', 'room', 'trouble'], ['temper', 'heart', 'keel'], ['quiet', 'quiet', 'vocal'],
];

/**
 * The findings of the scout who saw him most (`by`): a trait for each of his two best groups of attributes, the catalogue's likes and worries that are true of him (`report-findings.ts`,
 * strength `show` or more) and character. Each is misread with `misreadChance` (a group is swapped for another, a fact is missed, a like or a worry is missed or another of its kind
 * that is not true of him is written in its place, a character finding turned round). `exact`: no misreading (a test's scout who cannot be wrong).
 */
export function findingsOf(st: LeagueState, p: Prospect, by: ScoutRead, exact = false): Finding[] {
  const m = exact ? 0 : misreadChance(by.scout.ability, by.views);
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
  groups.forEach(([, v], i) => { if (i < 2) out.push({ key: `+${shown[i]}`, kind: 'trait', strength: v }); });
  const pr = profileOf(st, p);
  const strengths = new Map(CATALOGUE.filter((e) => e.can(pr)).map((e) => [e.key, e.test(pr)] as const));
  const have = new Set<string>();
  for (const e of CATALOGUE) {
    const strength = strengths.get(e.key) ?? 0;
    if (strength < F.show) continue;
    if (u(`m:${e.key}`) >= m) { out.push({ key: e.key, kind: e.kind, strength }); have.add(e.key); continue; }
    if (!e.sub || u(`x:${e.key}`) < 0.5) continue;                               // missed
    const pool = CATALOGUE.filter((c) => c.sub && c.kind === e.kind && strengths.has(c.key) && strengths.get(c.key)! < F.show / 2);
    if (pool.length === 0) continue;
    const c = pool[Math.floor(u(`s:${e.key}`) * pool.length)]!;                  // written in its place
    if (have.has(c.key) || out.some((f) => f.key === c.key)) continue;
    out.push({ key: c.key, kind: e.kind, strength });
  }
  const ch = characterOf(st, p), per = personalityOf(st.seed, p.id);
  const flip = u('m:character') < m, sign = flip ? -1 : 1;
  const work = sign * ch.work, timing = sign * ch.timing;
  if (work <= -F.lazy) out.push({ key: 'lazy', kind: 'character', strength: -work });
  else if (Math.abs(work) >= F.early) out.push({ key: work > 0 ? 'work+' : 'work-', kind: 'character', strength: Math.abs(work) });
  // A kid the ready draw made nearly ready at 18 is not called slow to develop, whatever his timing draw says.
  if (Math.abs(timing) >= F.early && !(timing < 0 && isReady(st.seed, p.id, p.ceil, p.position))) out.push({ key: timing > 0 ? 'early' : 'late', kind: 'character', strength: Math.abs(timing) });
  if (ch.bloom && !flip) out.push({ key: 'bloom', kind: 'character', strength: 2 });
  for (const [axis, hi, lo] of AXES) {
    const z = sign * per[axis];
    if (z >= F.personality) out.push({ key: hi, kind: 'character', strength: z });
    else if (lo !== null && z <= -F.personality) out.push({ key: lo, kind: 'character', strength: -z });
  }
  const compete = pr.attr.compete;
  if (!flip && compete !== undefined && compete >= F.dog) out.push({ key: 'dog', kind: 'character', strength: F.personality + (compete - F.dog) / 7 });
  return withoutClashes(out);
}

/** Findings that cannot sit in one report (`CLASH`): of each pair found, the weaker is dropped (the first of the two on a tie). */
function withoutClashes(list: Finding[]): Finding[] {
  let out = list;
  for (const [a, b] of CLASH) {
    const fa = out.find((f) => f.key === a && f.kind !== 'trait'), fb = out.find((f) => f.key === b && f.kind !== 'trait');
    if (fa !== undefined && fb !== undefined) out = out.filter((f) => f !== (fa.strength >= fb.strength ? fb : fa));
  }
  return out;
}

/**
 * Which likes (at most 4) and worries (at most 3) are written, as catalogue keys, strongest first: a report never contradicts itself (no like and worry that read one rating; no worry from a
 * group that is one of his shown traits; at most one like from such a group; at most one line of a kind from any group but `character` (a fact: one of each subject), whose findings (a man's temper, his team sense, his ego) are unrelated to each other).
 */
export function writtenOf(st: LeagueState, p: Prospect, by: ScoutRead, exact = false): { likes: string[]; worries: string[] } {
  return chooseWritten(findingsOf(st, p, by, exact));
}
function chooseWritten(findings: readonly Finding[]): { likes: string[]; worries: string[] } {
  const traitGroups = new Set(findings.filter((f) => f.kind === 'trait').map((f) => f.key.slice(1)));
  const out = { like: [] as string[], worry: [] as string[] }, caps = { like: 4, worry: 3 };
  const reads = { like: new Set<string>(), worry: new Set<string>() }, groups = { like: new Set<string>(), worry: new Set<string>() };
  let traitLikes = 0;
  for (const f of findings.filter((x) => x.kind === 'like' || x.kind === 'worry').sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1))) {
    const kind = f.kind as 'like' | 'worry', other = kind === 'like' ? 'worry' : 'like', e = ENTRY[f.key]!;
    if (out[kind].length >= caps[kind]) continue;
    if (kind === 'worry' && traitGroups.has(e.group)) continue;
    if (kind === 'like' && traitGroups.has(e.group) && traitLikes >= 1) continue;
    const slot = e.group === 'fact' ? `fact:${SUBJECT[f.key]}` : e.group;     // one fact of each subject (size, age, league, numbers), none twice
    if (e.group !== 'character' && groups[kind].has(slot)) continue;
    if (e.reads.some((r) => reads[other].has(r))) continue;
    out[kind].push(f.key);
    e.reads.forEach((r) => reads[kind].add(r));
    groups[kind].add(slot);
    if (kind === 'like' && traitGroups.has(e.group)) traitLikes++;
  }
  return { likes: out.like, worries: out.worry };
}

const WORD_OF_KEY: Record<string, string> = {
  'work+': CHARACTER_WORDS.work.up, 'work-': CHARACTER_WORDS.work.down, lazy: CHARACTER_WORDS.work.lazy, early: CHARACTER_WORDS.timing.up, late: CHARACTER_WORDS.timing.down, bloom: CHARACTER_WORDS.bloom,
  ...CHARACTER_WORDS.person,
};
/** The words of a character (up to four, strongest first; a late bloom replaces the timing word; nothing standing out is one word) and the key of the strongest. */
function characterWords(findings: readonly Finding[]): { words: string[]; top: string; keys: string[] } {
  const list = findings.filter((f) => f.kind === 'character').sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1));
  const bloom = list.some((f) => f.key === 'bloom');
  const shown = list.filter((f) => !(bloom && (f.key === 'early' || f.key === 'late'))).slice(0, 4);
  return shown.length === 0 ? { words: [CHARACTER_WORDS.none], top: 'even', keys: [] } : { words: shown.map((f) => WORD_OF_KEY[f.key]!), top: shown[0]!.key, keys: shown.map((f) => f.key) };
}

// ---------------------------------------------------------------------------------------------------------------------
// The comp

type Cand = { id: string | null; name: string; group: 'C' | 'W' | 'D' | 'G'; primary: string | null; secondary: string | null; overall: number; height: number; weight: number; /** How well known he is to a fan, 0 to 1. */ fame: number };
const groupOfPosition = (position: string): Cand['group'] => (position === 'C' ? 'C' : position === 'LW' || position === 'RW' ? 'W' : position === 'G' ? 'G' : 'D');

/** Styles that play alike (a partial match when no candidate has the stated style). */
const KIN: Record<Style, readonly Style[]> = {
  Sniper: ['Playmaker', 'Speedster'], Playmaker: ['Sniper', 'Speedster'], Speedster: ['Sniper', 'Playmaker', 'Two-Way Forward'],
  'Power Forward': ['Grinder', 'Enforcer', 'Sniper'], 'Two-Way Forward': ['Shutdown Forward', 'Playmaker', 'Speedster'], 'Shutdown Forward': ['Two-Way Forward', 'Grinder'],
  Grinder: ['Shutdown Forward', 'Power Forward', 'Enforcer'], Enforcer: ['Grinder', 'Power Forward'],
  'Offensive Defenceman': ['Two-Way Defenceman'], 'Two-Way Defenceman': ['Offensive Defenceman', 'Defensive Defenceman'], 'Defensive Defenceman': ['Two-Way Defenceman'],
};

/** How well known a man of the league is, 0 to 1: how good he is now, or what he has done over a career, whichever says more; anybody who plays now is somewhat known. */
function fameOf(st: LeagueState, q: LeagueState['clubs'][number]['players'][number]): number {
  const [gp = 0, a = 0, b = 0] = st.careerBase?.[q.id] ?? [], K = C.fame, group = groupOfPosition(q.position);
  const done = group === 'G' ? a / K.wins : Math.max((a + b) / (group === 'D' ? K.pointsD : K.points), group === 'D' ? 0 : a / K.goals, (gp - K.service[0]) / K.service[1]);
  return Math.max(K.now, Math.min(1, Math.max((q.overall - K.overall[0]) / K.overall[1], done)));
}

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
    out.push({ id: q.id, name: q.name, group: groupOfPosition(q.position), primary: q.style?.primary ?? null, secondary: q.style?.secondary ?? null, overall: q.overall, height: q.heightCm / 2.54, weight: q.weightKg * 2.20462, fame: fameOf(st, q) });
  }
  for (const [name, group, type, level, height, weight, , fame = 0] of past ?? []) out.push({ id: null, name, group, primary: type, secondary: null, overall: level, height, weight, fame: fame / 100 });
  byPast.set(key, out);
  return out;
}

/** The candidates for a comp, best first: by the type the scout stated and by how well known he is (a comp is a name the listener can picture), then closeness of overall, height and weight, with a small draw of its own for each prospect and candidate. */
function rankCandidates(st: LeagueState, p: Prospect, stated: Style | null, ceil: number, past?: readonly CompPlayer[]): Cand[] {
  const group = groupOfPosition(p.position), target = Math.round(ceil / 2) * 2;
  const scored: { c: Cand; score: number }[] = [];
  for (const c of candidates(st, past)) {
    if (c.group !== group || Math.abs(c.overall - target) > C.band) continue;
    const type = stated === null ? 0 : c.primary === stated ? C.typeWeight : c.secondary === stated ? C.secondWeight : c.primary !== null && KIN[stated].includes(c.primary as Style) ? C.kinWeight : 0;
    scored.push({ c, score: type + C.fameWeight * Math.min(C.fameEnough, c.fame) - (Math.abs(c.overall - target) / C.band + Math.abs(c.height - p.height) / C.hInch + Math.abs(c.weight - p.weight) / C.wPounds) + C.jitter * unit(p.id, c.id ?? `past:${c.name}`, 'comp') });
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

/** His height as a person writes it: 5'7". */
const feet = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;

/** The slots a scout's paragraph can fill for this man: only the ones that exist (a goalie or a man with no line this season has no points). */
function slotsOf(st: LeagueState, p: Prospect, comp: Report['comp']): Record<string, string> {
  const slots: Record<string, string> = { last: p.name.slice(p.name.indexOf(' ') + 1), height: feet(p.height), team: spokenTeam(p.team), league: p.league };
  const line = p.lines[p.lines.length - 1];
  if (p.position !== 'G' && line !== undefined && line[0] === firstYear(st.season) && line[2] > 0) { slots.points = String(line[3] + line[4]); slots.games = String(line[2]); }
  if (comp !== null) slots.comp = comp.name;
  return slots;
}

const EMPTY_SCOUTS: readonly Scout[] = [];
const personaCache = new WeakMap<readonly Scout[], { seed: number; map: Map<string, Persona> }>();
/** The persona of a scout of the staff: worked out once for a staff (the array object) and a seed, never stored in a state. */
function personaOf(st: LeagueState, scout: Scout): Persona {
  const scouts = st.scouts ?? EMPTY_SCOUTS;
  let hit = personaCache.get(scouts);
  if (hit === undefined || hit.seed !== st.seed) { hit = { seed: st.seed, map: personasOf(st.seed, scouts) }; personaCache.set(scouts, hit); }
  // A scout who is not on the staff (not reachable from a real state) gets the persona he would have as the only scout.
  return hit.map.get(scout.id) ?? personasOf(st.seed, [scout]).get(scout.id)!;
}

/**
 * The report on a prospect for the user's team: null when no scout has seen him or he is a real prospect (numbers only, never a written finding). `past`: the past players
 * of `@hockey/data`'s comps file (never put into a state); without it a comp is a player of the league now.
 */
export function report(st: LeagueState, p: Prospect, past?: readonly CompPlayer[]): Report | null {
  return reportOf(st, p, past, false);
}

/**
 * The report as `report` makes it, with the speaking gate lifted: the lead scout's note and its facts whenever he has seen the man enough (`word.minViews`) and has something to say, as a letter
 * is written. A pure read for a page that puts a letter in other words; nothing here is stored and no ranking uses it.
 */
export function letterReport(st: LeagueState, p: Prospect, past?: readonly CompPlayer[]): Report | null {
  return reportOf(st, p, past, true);
}

function reportOf(st: LeagueState, p: Prospect, past: readonly CompPlayer[] | undefined, lift: boolean): Report | null {
  if (isRealProspect(p)) return null;
  const view = staffView(st, p);
  if (!view.scouted) return null;
  const read = staffRead(st, p)!;
  const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
  const findings = findingsOf(st, p, by);
  const id = by.scout.id, body: Body = { height: p.height, weight: p.weight, position: p.position };
  const written = chooseWritten(findings);
  const { words } = characterWords(findings);
  const stated = typeRead(st, p, by);
  const list = st.prospects ?? [];
  const known = knownOf(st, p);
  const comp = !known.comp ? null : list.includes(p) ? classComps(st, p.year, past).get(p.id) ?? null : compOf(st, p, stated, read.ceil, true, past);
  const tags = tagsOf(findings, written, known), persona = personaOf(st, by.scout);
  // Nothing is said of a man the lead scout has seen too few times.
  const standing = by.views >= F.word.minViews ? standingOf(view.ourRank, view.consensus) : null;
  const feeling = feelingOf(standing, view);
  let said: Report['said'] = null, facts: Facts | null = null;
  // A man already picked has no note: the scout was arguing a pick that has been made (what is said of him after the draft belongs to the people who deal with him then).
  const picked = p.club !== null;
  if (!picked && (lift ? by.views >= F.word.minViews : speaks(st.seed, id, p.id, feeling, standing, by.views, persona))) {
    const saw = sawOf(st, p, feeling);
    const input: NoteInput = {
      seed: st.seed, scout: by.scout, persona, prospectId: p.id, body, feeling, standing, high: view.range[1] >= S.note.topCeil,
      found: foundOf(findings, written, known), slots: { ...slotsOf(st, p, known.comp ? comp : null), board: String(view.consensus), ours: String(view.ourRank) }, night: nightOf(saw[0], p),
      ...toldFor(st, id, p.id),
    };
    const text = note(input);
    if (text !== null) {
      said = { by: by.scout.name, text, feeling };
      facts = factsOf(st, p, input, saw, { read, by, view, type: known.type ? typeWord(stated) : null, comp });
    }
  }
  return {
    by: by.scout.name, type: known.type ? typeWord(stated) : null,
    character: known.character ? { words } : null, take: view.ourRank, comp,
    views: read.reads.map((r) => ({ scout: r.scout.name, type: known.type ? typeWord(typeRead(st, p, r)) : null, stars: starsOf(r.ceil), seen: r.views })),
    known,
    strengths: tags.strengths.map((x) => ({ tag: x.tag, label: STRENGTH_LABEL[x.tag] })), concerns: tags.concerns.map((x) => ({ tag: x.tag, label: CONCERN_LABEL[x.tag] })),
    standing, said, bust: !picked && isBust(view), facts,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The facts of a note

const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const inWords = (n: number): string => (n < 10 ? WORD[n]! : String(n));
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** His line in a game as a person says it: "two goals and an assist on five shots", "no points"; a goalie "31 saves on 33 shots". */
export function didOf(g: GameLine, goalie: boolean): string {
  if (goalie) return `${g.sa - g.ga} saves on ${g.sa} shots`;
  const goals = g.g === 0 ? null : g.g === 1 ? 'a goal' : `${inWords(g.g)} goals`;
  const assists = g.a === 0 ? null : g.a === 1 ? 'an assist' : `${inWords(g.a)} assists`;
  const line = goals !== null && assists !== null ? `${goals} and ${assists}` : goals ?? assists ?? 'no points';
  return g.s > 0 ? `${line} on ${inWords(g.s)} shot${g.s === 1 ? '' : 's'}` : line;
}

/** Which of two games was the better night: by points, then goals, then shots; a goalie by his share of saves. Positive when `a` is better. */
function better(a: GameLine, b: GameLine, goalie: boolean): number {
  if (goalie) return (a.sa === 0 ? 0 : (a.sa - a.ga) / a.sa) - (b.sa === 0 ? 0 : (b.sa - b.ga) / b.sa);
  return a.g + a.a - (b.g + b.a) || a.g - b.g || a.s - b.s;
}

/** The games the staff watched this season that the lead scout would tell of: his best night first for a man he likes, his worst for one he does not, best then worst for a man he is fine with. */
function sawOf(st: LeagueState, p: Prospect, feeling: Feeling): GameLine[] {
  const seen = lastGames(st, p, 40).filter((g) => g.seen), goalie = p.position === 'G';
  if (seen.length === 0) return [];
  const best = [...seen].sort((a, b) => better(b, a, goalie)), worst = [...seen].sort((a, b) => better(a, b, goalie));
  if (feeling === 'must' || feeling === 'for') return best.slice(0, 2);
  if (feeling === 'against' || feeling === 'bust') return worst.slice(0, 2);
  const low = worst.find((g) => g !== best[0]);
  return low === undefined ? [best[0]!] : [best[0]!, low];
}

/** A game as a note can tell it: a skater's night with a point is good, one without is bad; a goalie's at .920 or better is good, under .900 bad. */
function nightOf(g: GameLine | undefined, p: Prospect): Night | null {
  if (g === undefined) return null;
  const goalie = p.position === 'G', share = g.sa === 0 ? 0 : (g.sa - g.ga) / g.sa;
  return { did: didOf(g, goalie), opponent: spokenTeam(g.opponent), good: goalie ? share >= 0.92 : g.g + g.a > 0, bad: goalie ? share < 0.9 : g.g + g.a === 0, big: goalie ? share >= 0.92 : g.g + g.a >= 2 };
}

/** The draft round a rank falls in (32 a round), at most the seventh. */
export const roundOf = (rank: number): number => Math.min(7, Math.ceil(rank / 32));

/** The other scout with at least `findings.word.minViews` viewings whose stars for the man differ most from the lead scout's (the first on a tie); null when none differs. */
export function colleagueOf(reads: readonly ScoutRead[], by: ScoutRead): Facts['colleague'] {
  const mine = starsOf(by.ceil);
  let best: { r: ScoutRead; d: number } | null = null;
  for (const r of reads) {
    if (r === by || r.scout.id === by.scout.id || r.views < F.word.minViews) continue;
    const d = starsOf(r.ceil) - mine;
    if (d !== 0 && (best === null || Math.abs(d) > Math.abs(best.d))) best = { r, d };
  }
  return best === null ? null : { name: best.r.scout.name, side: best.d > 0 ? 'higher' : 'lower' };
}

/** This season's line in words ("41 games, 22 goals, 30 assists"; a goalie "28 games, .914"); null before he has played. */
function seasonOf(st: LeagueState, p: Prospect): string | null {
  const line = p.lines[p.lines.length - 1];
  if (line === undefined || line[0] !== firstYear(st.season) || line[2] <= 0) return null;
  if (p.position === 'G') return `${plural(line[2], 'game')}, ${line[3] >= 1000 ? '1.000' : `.${String(line[3]).padStart(3, '0')}`}`;
  return `${plural(line[2], 'game')}, ${plural(line[3], 'goal')}, ${plural(line[4], 'assist')}`;
}

const FACT_TAG: Record<string, StrengthTag> = { big: 'size', young: 'age', strongLeague: 'league', producer: 'numbers' };
/** The label of a good finding, in the words of the card's chips (a character finding by its character word). */
function labelOf(key: string): string {
  if (key.startsWith('+')) return STRENGTH_LABEL[key.slice(1) as StrengthTag];
  const e = ENTRY[key];
  if (e === undefined || e.group === 'character') return WORD_OF_KEY[key] ?? key;
  return STRENGTH_LABEL[(e.group === 'fact' ? FACT_TAG[key] : e.group) as StrengthTag] ?? key;
}

/** The first piece of a finding said of anyone (no prefix, no slot). */
const plainPiece = (side: 'plus' | 'minus', key: string): string | undefined => BITS[side][key]?.find((r) => !r.includes('|') && !r.includes('{'));

function factsOf(st: LeagueState, p: Prospect, input: NoteInput, saw: GameLine[], o: { read: StaffRead; by: ScoutRead; view: ReturnType<typeof staffView> & { scouted: true }; type: string | null; comp: Report['comp'] }): Facts {
  const order = orderOf(input), side = input.feeling === 'must' || input.feeling === 'for' || input.feeling === 'fine' ? 'plus' : 'minus', other = side === 'plus' ? 'minus' : 'plus';
  const pieces = (sd: 'plus' | 'minus', n: number): string[] => order[sd].map((k) => plainPiece(sd, k)).filter((t): t is string => t !== undefined).slice(0, n);
  const stand = standoutOf(input), goalie = p.position === 'G';
  return {
    decides: pieces(side, 3), other: pieces(other, 2),
    saw: saw.map((g) => ({ date: g.date, opponent: g.opponent, away: g.away, did: didOf(g, goalie) })),
    seen: o.by.views, season: seasonOf(st, p), becomes: o.type, comp: o.comp?.name ?? null, sure: o.read.sure,
    colleague: colleagueOf(o.read.reads, o.by), standout: stand === null ? null : labelOf(stand),
    rounds: { ours: roundOf(o.view.ourRank), board: roundOf(o.view.consensus) },
  };
}

/**
 * The findings a note may speak of: those the report knows now, each once, on the side the bank says it with: his known traits (plus, put on a like's units by `note.traitScale`), his
 * written likes (plus) and worries (minus), and his shown character findings (the side by the finding; a work, timing or personality draw counted in the units of a like, `show` at the
 * line where it becomes a word). Only the note's weighing and its standout line read these strengths; the card's tags are made from the findings themselves.
 */
export function foundOf(findings: readonly Finding[], written: { likes: string[]; worries: string[] }, known: Report['known']): NoteInput['found'] {
  const out: NoteInput['found'] = [];
  const by = new Map(findings.map((f) => [f.key, f] as const));
  const add = (key: string, side: 'plus' | 'minus', strength: number): void => {
    if (BITS[side][key] === undefined || out.some((x) => x.key === key)) return;
    out.push({ key, side, strength });
  };
  if (known.traits) for (const f of findings) if (f.kind === 'trait') add(f.key, 'plus', f.strength * S.note.traitScale);
  if (known.likes) for (const k of written.likes) add(k, 'plus', by.get(k)?.strength ?? F.show);
  if (known.worries) for (const k of written.worries) add(k, 'minus', by.get(k)?.strength ?? F.show);
  if (known.character) {
    for (const k of characterWords(findings).keys) {
      const f = by.get(k)!, strength = (F.show * f.strength) / F.personality;
      add(k, BITS.plus[k] !== undefined ? 'plus' : 'minus', strength);
    }
  }
  return out;
}

/** What the lead scout said lately (`toldOf`), as a note's input carries it: absent in a league without talk, so its notes are as they always were. */
const toldFor = (st: LeagueState, scoutId: string, prospectId: string): { told?: string[] } => (st.talk === undefined ? {} : { told: toldOf(st, scoutId, prospectId) });

/**
 * The staff's lead on a man and how he feels about him: the scout with the most viewings (the first on a tie) and the feeling his note would carry, exactly `noteInput`'s scout and
 * feeling without building the note. Null for a real prospect, a man nobody has seen, or one the lead has seen fewer than `findings.word.minViews` games (Task 17 fix round 1: the
 * draft table hears from a scout about a man he has seen as well as one he has written about).
 */
export function leadOf(st: LeagueState, p: Prospect): { scout: Scout; feeling: Feeling } | null {
  if (isRealProspect(p)) return null;
  const view = staffView(st, p);
  if (!view.scouted) return null;
  const by = staffRead(st, p)!.reads.reduce((best, r) => (r.views > best.views ? r : best));
  if (by.views < F.word.minViews) return null;
  return { scout: by.scout, feeling: feelingOf(standingOf(view.ourRank, view.consensus), view) };
}

/** The input of the lead scout's note on a man, whether or not he speaks (null while he has seen him too few times, or no report). For tests and tools. */
export function noteInput(st: LeagueState, p: Prospect, past?: readonly CompPlayer[]): NoteInput | null {
  if (isRealProspect(p)) return null;
  const view = staffView(st, p);
  if (!view.scouted) return null;
  const read = staffRead(st, p)!;
  const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
  if (by.views < F.word.minViews) return null;
  const findings = findingsOf(st, p, by), written = chooseWritten(findings), known = knownOf(st, p);
  const list = st.prospects ?? [];
  const comp = !known.comp ? null : list.includes(p) ? classComps(st, p.year, past).get(p.id) ?? null : compOf(st, p, typeRead(st, p, by), read.ceil, true, past);
  const standing = standingOf(view.ourRank, view.consensus), feeling = feelingOf(standing, view);
  return {
    seed: st.seed, scout: by.scout, persona: personaOf(st, by.scout), prospectId: p.id, body: { height: p.height, weight: p.weight, position: p.position },
    feeling, standing, high: view.range[1] >= S.note.topCeil,
    found: foundOf(findings, written, known), slots: { ...slotsOf(st, p, comp), board: String(view.consensus), ours: String(view.ourRank) }, night: nightOf(sawOf(st, p, feeling)[0], p),
    ...toldFor(st, by.scout.id, p.id),
  };
}

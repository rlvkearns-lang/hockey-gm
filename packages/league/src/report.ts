/**
 * What a scouted prospect's report says: the type as the scout who saw him most reads it, two traits, up to four likes and three worries (some men have none), a character line,
 * where he would take him, a comp (an NHL player he is like, of today or the past) and often the scout's own word. Everything is built from findings, each a reading of the make-up
 * (`makeup.ts`: his ratings' points above or below his level, so a finding is true of the player he becomes), his facts, his personality and his character draws (the streams
 * `growProspects` reads), with the scout's error: a finding is misread with a chance that falls with the scout's viewings and ability (`TUNING.scouting.misread`), and the draw is
 * fixed for the scout and the prospect. The catalogue of likes and worries is `report-findings.ts`; the wording (in the scout's voice, fitted to the man) comes from `report-words.ts`.
 * A real prospect (`isRealProspect`) and an unscouted one have no report. Nothing here is stored.
 */
import type { Style } from '@hockey/engine';
import { stylesFor } from '@hockey/engine/src/styles';
import { gauss, streamOf } from './growth';
import { firstYear, nextSeasonLabel } from './labels';
import { attrValues, makeupOf, personalityOf, styleName } from './makeup';
import { starsOf } from './potential';
import { isRealProspect, prospectAge } from './prospects';
import { staffView, type ScoutRead, type StaffRead, staffRead } from './scouting';
import { CATALOGUE, ENTRY, profileOf } from './report-findings';
import { CHARACTER_WORDS, CHAR_OCCASION, CLASH, OCCASION_OF, SUBJECT, TEMPLATES, WORD, fits, parseWording, voiceOf, wordingFor, type Body, type Voice } from './report-words';
import { paragraph, personasOf, standingOf, tagsOf, type Persona } from './scout-voice';
import { TUNING } from './tuning';
import type { ClubState, LeagueState, Prospect, Scout } from './types';
import { hashString } from './util';
import { CONCERN_LABEL, STRENGTH_LABEL, type ConcernTag, type Standing, type StrengthTag, type VoiceId } from './voices/bank';

const S = TUNING.scouting;
const F = S.findings;
const C = S.comp;

/** A past player of the comps file (restated from `@hockey/data`'s `CompPlayer`, as the league file is: name, position group, style key, level, height in inches, weight in pounds, first year of his last season). */
export type CompPlayer = [name: string, group: 'C' | 'W' | 'D' | 'G', type: string | null, level: number, height: number, weight: number, last: number];
export type Finding = { key: string; kind: 'like' | 'worry' | 'trait' | 'character'; strength: number };
export type Report = {
  by: string;
  /** null, empty or null while that part is not known yet (see `known`). */
  type: string | null; traits: string[]; likes: string[]; worries: string[];
  character: { words: string[]; note: string } | null; take: number; comp: { id: string | null; name: string } | null;
  word: { by: string; text: string } | null; views: { scout: string; type: string | null; stars: number; seen: number }[];
  /** Which parts the staff knows (by viewings or a trip), so a page can tell "not known yet" from "known, and nothing to say". */
  known: { type: boolean; traits: boolean; likes: boolean; worries: boolean; comp: boolean; character: boolean };
  /**
   * The tags (at most 3 strengths, 2 concerns) and the paragraph of the scout who saw him most, in his voice (`scout-voice.ts`); empty or null while too little is known. Always filled by `report()`;
   * optional in the type only until the page (Task 4) builds them too (`apps/game`'s panel test writes a `Report` by hand).
   */
  strengths?: { tag: StrengthTag; label: string }[];
  concerns?: { tag: ConcernTag; label: string }[];
  /** Where our staff has him against the board; null until the lead scout has seen him `findings.word.minViews` times. */
  standing?: Standing | null;
  said?: { by: string; voice: VoiceId; text: string } | null;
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
  if (Math.abs(timing) >= F.early) out.push({ key: timing > 0 ? 'early' : 'late', kind: 'character', strength: Math.abs(timing) });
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
/** The words of a character (up to four, strongest first; a late bloom replaces the timing word; nothing standing out is one word) and the key of the strongest, for the note. */
function characterWords(findings: readonly Finding[]): { words: string[]; top: string; keys: string[] } {
  const list = findings.filter((f) => f.kind === 'character').sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1));
  const bloom = list.some((f) => f.key === 'bloom');
  const shown = list.filter((f) => !(bloom && (f.key === 'early' || f.key === 'late'))).slice(0, 4);
  return shown.length === 0 ? { words: [CHARACTER_WORDS.none], top: 'even', keys: [] } : { words: shown.map((f) => WORD_OF_KEY[f.key]!), top: shown[0]!.key, keys: shown.map((f) => f.key) };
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

/** His height as a person writes it: 5'7". */
const feet = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;

/** The slots a template can use for this man: only the ones that exist (a goalie or a man with no line this season has no points). */
function slotsOf(st: LeagueState, p: Prospect, comp: Report['comp']): Record<string, string> {
  const slots: Record<string, string> = { last: p.name.slice(p.name.indexOf(' ') + 1), height: feet(p.height), team: p.team, league: p.league };
  const line = p.lines[p.lines.length - 1];
  if (p.position !== 'G' && line !== undefined && line[0] === firstYear(st.season) && line[2] > 0) { slots.points = String(line[3] + line[4]); slots.games = String(line[2]); }
  if (comp !== null) slots.comp = comp.name;
  return slots;
}

/** A template of the occasion in the scout's voice (the plain voice when he has none for it) that fits the man and whose slots are all known; fixed by the scout, the prospect and the occasion. */
function templateFor(occasion: string, voice: Voice, body: Body, slots: Record<string, string>, scoutId: string, prospectId: string): string | null {
  const book = TEMPLATES[occasion];
  if (book === undefined) return null;
  for (const v of voice === 'plain' ? [voice] : [voice, 'plain' as Voice]) {
    const eligible: string[] = [];
    for (const raw of book[v] ?? []) {
      const w = parseWording(raw);
      if (!fits(w.need, body)) continue;
      let ok = true;
      const text = w.text.replace(/\{(\w+)\}/g, (_, k: string) => { const x = slots[k]; if (x === undefined) ok = false; return x ?? ''; });
      if (ok && text.length <= 120) eligible.push(text);
    }
    if (eligible.length > 0) return eligible[hashString(`${scoutId}|${prospectId}|word:${occasion}`) % eligible.length]!;
  }
  return null;
}

/**
 * The scout's own word, written in his voice about this man. When his read is far from the public's (and he has seen enough) it is always written, about his leaning or the direction of the
 * read; otherwise on `word.share` of the men for whom he has something known to say: his leaning, the strongest like or worry, a strong character finding, a gem, a comp.
 */
function wordOf(st: LeagueState, p: Prospect, by: ScoutRead, read: StaffRead, findings: readonly Finding[], written: { likes: string[]; worries: string[] }, known: Report['known'], comp: Report['comp'], view: { ourRank: number; consensus: number; gem: unknown }): Report['word'] {
  const W = F.word, voice = voiceOf(by.scout), body: Body = { height: p.height, weight: p.weight, position: p.position }, slots = slotsOf(st, p, known.comp ? comp : null);
  const say = (occasion: string): Report['word'] => { const text = templateFor(occasion, voice, body, slots, by.scout.id, p.id); return text === null ? null : { by: by.scout.name, text }; };
  /** The scout's one-liner of a kind (`WORD`), only of those that fit the man's body. */
  const oneLiner = (kind: string, tag: string): Report['word'] => {
    const fit = (WORD[kind] ?? []).map(parseWording).filter((w) => fits(w.need, body));
    return fit.length === 0 ? null : { by: by.scout.name, text: fit[hashString(`${by.scout.id}|${p.id}|word:${tag}`) % fit.length]!.text };
  };
  // Standing: what a word may say about where he is ranked is true of the two boards (ours and the consensus), by the same distance the gem rule uses.
  const c = view.consensus, G = TUNING.scouting.gem, gap = Math.max(G.min, c * G.share);
  const clearUp = view.ourRank <= c - gap, clearDown = view.ourRank >= c + gap;
  const agree = (): string => (c <= 10 && view.ourRank <= 10 ? 'read:top' : 'read:agree');
  const standing = (dir: 'up' | 'down'): string => dir === 'up'
    ? (clearUp && c > 10 ? (c >= 33 && hashString(`${by.scout.id}|${p.id}|word:sleeper`) % 2 === 0 ? 'gem' : 'read:up') : agree())
    : (clearDown ? 'read:down' : agree());
  const fallback = (occasion: string): string => ({ 'read:up': 'up', 'read:down': 'down', gem: 'sleeper', 'read:top': 'top', 'read:agree': 'agree' } as Record<string, string>)[occasion]!;
  if (by.views >= W.minViews && Math.abs(by.ceil - read.pub) >= W.far) {
    const dir = by.ceil > read.pub ? 'up' : 'down', key = Math.abs(by.tilt) >= 1 ? by.scout.leaning : dir, k = key === 'none' ? 'up' : key;
    // His leaning first; when nothing of it fits the man (a size scout on a short man), the direction of his read.
    const tries: [string, string][] = k === 'up' || k === 'down' ? [[standing(k), '']] : [[`lean:${k}`, k], [standing(dir), '']];
    for (const [occasion, one] of tries) {
      const word = say(occasion) ?? oneLiner(one === '' ? fallback(occasion) : one, occasion);
      if (word !== null) return word;
    }
    return null;
  }
  const options: string[] = [];
  if (Math.abs(by.tilt) >= 1 && by.scout.leaning !== 'none') options.push(`lean:${by.scout.leaning}`);
  const told = (keys: string[], kind: 'like' | 'worry'): void => { for (const k of keys) { const o = OCCASION_OF[k]; if (o !== undefined && o.startsWith(kind)) { options.push(o); return; } } };
  if (known.likes) told(written.likes, 'like');
  if (known.worries) told(written.worries, 'worry');
  if (known.character) {
    // A word of his character is built on a finding the report shows, and never praises a man whose report shows him in a bad light (Trouble in the room, Egotistical, Looks out for himself, Lazy, Casual).
    const shown = characterWords(findings).keys, bad = shown.some((k) => k === 'trouble' || k === 'ego' || k === 'disloyal' || k === 'lazy' || k === 'work-');
    const strong = findings.filter((f) => f.kind === 'character' && f.strength >= F.strong && shown.includes(f.key) && CHAR_OCCASION[f.key] !== undefined && !(bad && (f.key === 'lead' || f.key === 'work+')))
      .sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1))[0];
    if (strong !== undefined) options.push(CHAR_OCCASION[strong.key]!);
  }
  if (view.gem !== null) options.push(c >= 33 ? 'gem' : c > 10 ? 'read:up' : 'read:top');
  if (known.comp && comp !== null && unit(by.scout.id, p.id, 'word:comp') < 0.5) options.push('comp');       // a comp is the word of half the men who have one: more would be nothing else
  if (options.length === 0 || unit(by.scout.id, p.id, 'word') >= W.share) return null;
  const order = hashString(`${by.scout.id}|${p.id}|word:pick`) % options.length;
  for (let i = 0; i < options.length; i++) { const word = say(options[(order + i) % options.length]!); if (word !== null) return word; }
  return null;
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
  if (isRealProspect(p)) return null;
  const view = staffView(st, p);
  if (!view.scouted) return null;
  const read = staffRead(st, p)!;
  const by = read.reads.reduce((best, r) => (r.views > best.views ? r : best));
  const findings = findingsOf(st, p, by);
  const id = by.scout.id, voice = voiceOf(by.scout), body: Body = { height: p.height, weight: p.weight, position: p.position };
  const line = (key: string): string => wordingFor(key, voice, body, id, p.id);
  const traits = findings.filter((f) => f.kind === 'trait').sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1)).slice(0, 3).map((f) => line(f.key));
  const written = chooseWritten(findings);
  const likes = written.likes.map(line), worries = written.worries.map(line);
  const { words, top } = characterWords(findings);
  const note = line(top);
  const stated = typeRead(st, p, by);
  const list = st.prospects ?? [];
  const known = knownOf(st, p);
  const comp = !known.comp ? null : list.includes(p) ? classComps(st, p.year, past).get(p.id) ?? null : compOf(st, p, stated, read.ceil, true, past);
  const tags = tagsOf(findings, written, known), persona = personaOf(st, by.scout);
  const standing = by.views >= F.word.minViews ? standingOf(view.ourRank, view.consensus) : null;
  // Nothing is said of a man the lead scout has seen too few times (his leaning included).
  const lean = by.views >= F.word.minViews && by.scout.leaning !== 'none' && Math.abs(by.tilt) >= 1 ? by.scout.leaning : null;
  const text = paragraph({
    scoutId: id, persona, prospectId: p.id, body, strength: tags.strengths[0] ?? null, concern: tags.concerns[0] ?? null, standing, lean, slots: slotsOf(st, p, known.comp ? comp : null),
  });
  return {
    by: by.scout.name, type: known.type ? typeWord(stated) : null, traits: known.traits ? traits : [], likes: known.likes ? likes : [], worries: known.worries ? worries : [],
    character: known.character ? { words, note } : null, take: view.ourRank,
    comp, word: wordOf(st, p, by, read, findings, written, known, comp, view),
    views: read.reads.map((r) => ({ scout: r.scout.name, type: known.type ? typeWord(typeRead(st, p, r)) : null, stars: starsOf(r.ceil), seen: r.views })),
    known,
    strengths: tags.strengths.map((x) => ({ tag: x.tag, label: STRENGTH_LABEL[x.tag] })), concerns: tags.concerns.map((x) => ({ tag: x.tag, label: CONCERN_LABEL[x.tag] })),
    standing, said: text === null ? null : { by: by.scout.name, voice: persona.voice, text },
  };
}

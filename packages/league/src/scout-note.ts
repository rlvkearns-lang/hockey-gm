/**
 * A scout's note: a few short pieces of talk about what the staff has found in a man, joined the way speech joins them. A scout is a person with tendencies (`Persona`: how much he says,
 * how sure he sounds, how hard he is on a man's attitude) and his leaning (what he reaches for first); these are weights, never rules. He speaks up mostly about the men he feels
 * something about (`feelingOf`, `speaks`): a gem, a bust, a man he has far from the lists. Everything is a pure function of the state: a persona comes from the scout's id and the league
 * seed (nothing is saved), and every choice is fixed by hashes of the seed, the scout, the prospect and the finding, so a note reads the same every time it is opened and after a save.
 * The bank of pieces is `scout-bits.ts`; `report.ts` builds the input.
 */
import { ENTRY } from './report-findings';
import { fits, type Body } from './report-words';
import type { Finding, Report } from './report';
import { BITS, type Feeling } from './scout-bits';
import { parsePart, type ConcernTag, type Part, type Standing, type StrengthTag, type Tone } from './scout-tags';
import { TUNING } from './tuning';
import type { Scout } from './types';
import { hashString } from './util';

const N = TUNING.scouting.note;
const F = TUNING.scouting.findings;

export type Persona = { talk: 1 | 2 | 3; tone: Tone; attitude: 'hard' | 'soft' | 'none' };

/** The personas of a staff, by scout id: the same for a seed and a staff every time. */
export function personasOf(seed: number, scouts: readonly Scout[]): Map<string, Persona> {
  const M = TUNING.scouting.sure, out = new Map<string, Persona>();
  for (const s of scouts) {
    const t = hashString(`talk|${seed}|${s.id}`) % 4, a = hashString(`attitude|${seed}|${s.id}`) % 4;
    out.set(s.id, {
      talk: t === 0 ? 1 : t === 3 ? 3 : 2,
      tone: s.sure <= M.mean - M.sd / 2 ? 'sure' : s.sure >= M.mean + M.sd / 2 ? 'hedge' : 'even',
      attitude: a === 0 ? 'hard' : a === 1 ? 'soft' : 'none',
    });
  }
  return out;
}

/** Where our staff has a man against the board, by the distance the gem rule uses: top (both in the top ten), up, sleeper (up, and outside the first round), down, or about the same. */
export function standingOf(ourRank: number, consensus: number): Standing {
  const G = TUNING.scouting.gem, c = consensus, gap = Math.max(G.min, c * G.share);
  if (ourRank <= c - gap && c >= 33) return 'sleeper';
  if (ourRank <= c - gap && c > 10) return 'up';
  if (ourRank >= c + gap) return 'down';
  if (c <= 10 && ourRank <= 10) return 'top';
  return 'agree';
}

/** A bust: the lists have him high (in the first `note.bustBoard`) and our staff has him well below them. */
export function isBust(v: { flag: 'overrated' | 'safe' | null; consensus: number }): boolean {
  return v.flag === 'overrated' && v.consensus <= N.bustBoard;
}

/** How the lead scout feels about a man: a bust, against him, fine, for him, or a man we must get (a gem we have far above the lists). */
export function feelingOf(standing: Standing | null, v: { gem: string | null; flag: 'overrated' | 'safe' | null; ourRank: number; consensus: number }): Feeling {
  if (isBust(v)) return 'bust';
  if (standing === 'down') return 'against';
  const G = TUNING.scouting.gem, gap = Math.max(G.min, v.consensus * G.share);
  if (v.gem !== null && v.ourRank <= v.consensus - N.must * gap) return 'must';
  if (standing === 'up' || standing === 'sleeper' || v.gem !== null) return 'for';
  return 'fine';
}

/** A fixed draw in [0, 1) from a 32-bit hash. */
const unit = (h: number): number => h / 4294967296;

/** Whether the lead scout speaks up about a man: never before `findings.word.minViews` viewings, then with a chance by how he feels, how much he has seen and how much of a talker he is. */
export function speaks(seed: number, scoutId: string, prospectId: string, feeling: Feeling, standing: Standing | null, views: number, persona: Persona): boolean {
  if (views < F.word.minViews) return false;
  const P = N.speak;
  const base = feeling === 'fine' ? (standing === 'top' ? P.top : Math.min(P.fineMax, P.fine + P.perView * (views - F.word.minViews))) : P[feeling];
  const chance = Math.min(1, base * P.talk[persona.talk - 1]!);
  return unit(hashString(`speaks|${seed}|${scoutId}|${prospectId}`)) < chance;
}

// ---------------------------------------------------------------------------------------------------------------------
// Tags

const FACT_STRENGTH: Record<string, StrengthTag> = { big: 'size', young: 'age', strongLeague: 'league', producer: 'numbers' };
const FACT_CONCERN: Record<string, ConcernTag> = { small: 'small', thin: 'thin', old: 'age', weakLeague: 'league', light: 'numbers' };

/**
 * The tags of a report, each with every finding key it came from: strengths from his traits (strongest first) then his likes (a like of a tag he already has adds its key to that tag),
 * concerns from his worries (likewise); only the parts the staff knows. At most 3 strengths and 2 concerns.
 */
export function tagsOf(findings: readonly Finding[], written: { likes: string[]; worries: string[] }, known: Report['known']): { strengths: { tag: StrengthTag; keys: string[] }[]; concerns: { tag: ConcernTag; keys: string[] }[] } {
  const strengths: { tag: StrengthTag; keys: string[] }[] = [], concerns: { tag: ConcernTag; keys: string[] }[] = [];
  const addStrength = (tag: StrengthTag | null, key: string): void => {
    if (tag === null) return;
    const had = strengths.find((s) => s.tag === tag);
    if (had !== undefined) { if (!had.keys.includes(key)) had.keys.push(key); } else if (strengths.length < 3) strengths.push({ tag, keys: [key] });
  };
  // A tag never shows on both sides: a worry of a tag he is already praised for is skipped, and the next worry takes its place.
  const addConcern = (tag: ConcernTag, key: string): void => {
    if (strengths.some((x) => (x.tag as string) === tag)) return;
    const had = concerns.find((c) => c.tag === tag);
    if (had !== undefined) { if (!had.keys.includes(key)) had.keys.push(key); } else if (concerns.length < 2) concerns.push({ tag, keys: [key] });
  };
  if (known.traits) for (const f of findings.filter((x) => x.kind === 'trait').sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1)).slice(0, 3)) addStrength(f.key.slice(1) as StrengthTag, f.key);
  if (known.likes) for (const key of written.likes) { const g = ENTRY[key]!.group; addStrength(g === 'fact' ? FACT_STRENGTH[key] ?? null : g === 'character' ? null : (g as StrengthTag), key); }
  if (known.worries) for (const key of written.worries) { const g = ENTRY[key]!.group; addConcern(g === 'fact' ? FACT_CONCERN[key]! : g === 'character' ? 'attitude' : (g as ConcernTag), key); }
  return { strengths, concerns };
}

// ---------------------------------------------------------------------------------------------------------------------
// The note

export type NoteInput = {
  seed: number; scout: Scout; persona: Persona; prospectId: string; body: Body; feeling: Feeling; high: boolean;
  /** Where the staff has him against the board: a man at the `top` gets the pushes said of a kid everybody has at the very top. */
  standing: Standing | null;
  found: { key: string; side: 'plus' | 'minus'; strength: number }[]; slots: Record<string, string>;
};
type Side = 'plus' | 'minus';
type Chosen = { key: string; side: Side; text: string; weight: number };

/** `pool[(place + offset) % pool.length]`: consecutive places walk the whole pool. */
export const pickPart = <T>(pool: readonly T[], place: number, offset: number): T => pool[(place + offset) % pool.length]!;

/** The number after the dash in a generated prospect's id (`p2027-14`: 14); any other id by its hash. */
const placeOf = (id: string): number => { const m = /^p\d+-(\d+)$/.exec(id); return m === null ? hashString(id) : Number(m[1]); };

const parsed = (list: readonly string[]): Part[] => list.map(parsePart);
const PARTS = {
  plus: Object.fromEntries(Object.entries(BITS.plus).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  minus: Object.fromEntries(Object.entries(BITS.minus).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  lead: Object.fromEntries(Object.entries(BITS.lead).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  push: Object.fromEntries(Object.entries(BITS.push).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
};

/** What each leaning reaches for first. */
const SKILL_GROUPS = new Set(['shot', 'hands', 'skating']);
function leansTo(leaning: Scout['leaning'], key: string): boolean {
  switch (leaning) {
    case 'size': return ['big', 'strong', 'usesSize', 'bigAndMoves', '+physical'].includes(key);
    case 'skill': return key.startsWith('+') ? SKILL_GROUPS.has(key.slice(1)) : SKILL_GROUPS.has(ENTRY[key]?.group ?? '');
    case 'numbers': return ['producer', 'light', 'strongLeague', 'weakLeague'].includes(key);
    case 'small': return key === 'small' || key === 'thin';
    default: return false;
  }
}
/**
 * What a finding is about: two findings about one thing are not both said (the heavier is). A like is about what its trait is about (good hands and soft hands), but for the mind, whose
 * likes are things of their own (compete, discipline, poise); a few character findings say one thing (a man for himself, the room, his effort, his compete).
 */
const TOPIC: Record<string, string> = {
  smart: '+mind', selfFirst: 'self', ego: 'self', disloyal: 'self', lovedInRoom: 'room', room: 'room', notTeam: 'room-', trouble: 'room-', compete: 'compete', dog: 'compete',
  needsPush: 'effort', lazy: 'effort', 'work-': 'effort', hotHead: 'temper', badPenalties: 'temper',
  big: 'size', bigAndMoves: 'size',
};
function topicOf(key: string): string {
  if (TOPIC[key] !== undefined) return TOPIC[key]!;
  const g = ENTRY[key]?.group;
  return g === undefined || g === 'fact' || g === 'character' || g === 'mind' ? key : `+${g}`;
}

/** A finding about the kind of man he is (not a rating, a body or a number). */
const isCharacter = (key: string): boolean => !key.startsWith('+') && (ENTRY[key] === undefined || ENTRY[key]!.group === 'character');

const slotsOk = (text: string, slots: Record<string, string>): boolean => [...text.matchAll(/\{(\w+)\}/g)].every((m) => slots[m[1]!] !== undefined);
const fill = (text: string, slots: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => slots[k] ?? '');

/**
 * The pieces he says, with their weights, in the order said: the other side's piece (if any) first, then his own side heaviest first; `flipped` when nothing on the side he argues is
 * known and he speaks from the other side.
 */
function chosen(input: NoteInput): { list: Chosen[]; flipped: boolean } {
  const { scout, persona, prospectId, body, feeling, high, found, slots } = input, place = placeOf(prospectId);
  const strong = N.topStrength * F.show;
  const weigh = (f: NoteInput['found'][number]): number => {
    const jitter = 1 + N.jitter * (2 * unit(hashString(`${scout.id}|${prospectId}|${f.key}`)) - 1);
    const lean = leansTo(scout.leaning, f.key) ? 1 + N.lean : 1;
    const att = f.side === 'minus' && isCharacter(f.key) && persona.attitude !== 'none' ? N.attitude[persona.attitude] : 1;
    return f.strength * jitter * lean * att;
  };
  const textOf = (f: NoteInput['found'][number]): string | null => {
    const list = PARTS[f.side][f.key];
    if (list === undefined) return null;
    const ok = list.filter((p) => fits(p.need, body) && (p.tone === null || p.tone === persona.tone) && (!p.top || (high && f.strength >= strong)) && slotsOk(p.text, slots));
    return ok.length === 0 ? null : pickPart(ok, place, hashString(`${scout.id}|${f.side}|${f.key}`)).text;
  };
  const seen = new Set<string>(), sides: Record<Side, Chosen[]> = { plus: [], minus: [] };
  for (const f of found) {
    if (seen.has(`${f.side}:${f.key}`)) continue;
    seen.add(`${f.side}:${f.key}`);
    const text = textOf(f);
    if (text !== null) sides[f.side].push({ key: f.key, side: f.side, text, weight: weigh(f) });
  }
  // Of two findings about one thing only the heavier is said.
  const said = new Set<string>();
  for (const c of [...sides.plus, ...sides.minus].sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : 1))) {
    const t = topicOf(c.key);
    if (said.has(t)) sides[c.side].splice(sides[c.side].indexOf(c), 1); else said.add(t);
  }
  for (const s of ['plus', 'minus'] as const) sides[s].sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : 1));
  const total = (s: Side): number => sides[s].reduce((a, c) => a + c.weight, 0);
  let own: Side = feeling === 'must' || feeling === 'for' ? 'plus' : feeling === 'against' || feeling === 'bust' ? 'minus' : total('plus') >= total('minus') ? 'plus' : 'minus';
  const flipped = sides[own].length === 0;
  if (flipped) own = own === 'plus' ? 'minus' : 'plus';           // nothing on his side is known: he speaks from the side there is
  if (sides[own].length === 0) return { list: [], flipped };
  const other: Side = own === 'plus' ? 'minus' : 'plus', n = persona.talk + 1;
  const withOther = sides[other].length > 0 && n >= 2 && sides[own].length >= 1 && unit(hashString(`other|${input.seed}|${scout.id}|${prospectId}`)) < N.other;
  return { list: [...(withOther ? [sides[other][0]!] : []), ...sides[own].slice(0, withOther ? n - 1 : n)], flipped };
}

/** The chosen pieces, in the order said (slots not yet filled). */
export function piecesOf(input: NoteInput): { key: string; side: Side; text: string }[] {
  return chosen(input).list.map(({ key, side, text }) => ({ key, side, text }));
}

/** A piece starts a clause of its own (he, his, I): it may follow " and ". */
const clause = (t: string): boolean => /^(he|he's|he'll|he'd|his|I|I'd|I've|I'm)\b/.test(t);
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** A bare noun phrase of a singular thing ("big kid", "hot head", "good passer"): it starts a sentence or follows a comma, but "but big kid" does not read, so no turn by "but" leads into it. */
const COUNT = /^([a-z'-]+ ){0,3}(kid|head|fuse|keel|motor|passer|teammate|stick|shot|release|ego|bone|customer|glove|glove hand|blocker|worker|project|body|angles?)$/;
const bare = (t: string): boolean => COUNT.test(t);

/** Two pieces of one side in one sentence: ", " or, before a clause of its own, " and ". */
function pair(a: string, b: string, bit: number): string {
  return clause(b) && bit === 1 ? `${a} and ${b}` : `${a}, ${b}`;
}

/** His own side's pieces as sentences of one or two. */
function group(list: readonly string[], h: number): string[] {
  const b = (i: number): number => (h >>> i) & 1;
  if (list.length === 0) return [];
  if (list.length === 1) return [list[0]!];
  if (list.length === 2) return b(0) === 0 && list[0]!.length + list[1]!.length < 80 ? [pair(list[0]!, list[1]!, b(1))] : [list[0]!, list[1]!];
  if (list.length === 3) return b(0) === 0 ? [pair(list[0]!, list[1]!, b(1)), list[2]!] : [list[0]!, pair(list[1]!, list[2]!, b(1))];
  return [pair(list[0]!, list[1]!, b(1)), pair(list[2]!, list[3]!, b(2)), ...group(list.slice(4), h >>> 3)];
}

/** The body of the note: the other side's piece and the turn, then his own side. */
function bodyOf(pieces: readonly Chosen[], h: number): string {
  const hasOther = pieces.length > 1 && pieces[0]!.side !== pieces[pieces.length - 1]!.side;
  const own = (hasOther ? pieces.slice(1) : pieces).map((p) => p.text);
  let sentences: string[];
  if (!hasOther) sentences = group(own, h);
  else {
    const o = pieces[0]!.text, way = bare(own[0]!) && h % 3 === 0 ? 1 : h % 3, rest = group(own.slice(1), h >>> 4);
    if (way === 0) sentences = [`${o}, but ${own[0]!}`, ...rest];
    else {
      const mine = group(own, h >>> 4);
      if (way === 2) mine[0] = `${mine[0]!}, though`;
      sentences = [o, ...mine];
    }
  }
  return sentences.map((s) => `${cap(s)}.`).join(' ');
}

/** A whole sentence of the bank (a lead or a push) for this scout and man, or null. */
function sentenceOf(list: readonly Part[] | undefined, input: NoteInput, kind: string, noBoard = false): string | null {
  const ok = (list ?? []).filter((p) => fits(p.need, input.body) && (p.tone === null || p.tone === input.persona.tone) && slotsOk(p.text, input.slots) && !(noBoard && p.text.includes('{board}')));
  return ok.length === 0 ? null : pickPart(ok, placeOf(input.prospectId), hashString(`${input.scout.id}|${kind}`)).text;
}

/** The note: a lead sentence some of the time, the pieces joined as speech, a push some of the time; at most `NOTE_MAX` characters; null with no piece to say. */
export const NOTE_MAX = 260;
export function note(input: NoteInput): string | null {
  const picked = chosen(input);
  let pieces = picked.list.map((c) => ({ ...c, text: fill(c.text, input.slots) }));
  if (pieces.length === 0) return null;
  const { seed, scout, prospectId, feeling } = input, key = `${seed}|${scout.id}|${prospectId}`;
  const h = hashString(`join|${key}`);
  let lead = feeling !== 'fine' && unit(hashString(`lead|${key}`)) < N.lead ? sentenceOf(PARTS.lead[feeling], input, `lead:${feeling}`) : null;
  const pushKind = input.standing === 'top' ? 'top' : feeling;
  // Speaking from the other side (nothing he holds against a man he is against is known yet), he always says which way he leans.
  let push = picked.flipped || unit(hashString(`push|${key}`)) < N.push[feeling] ? sentenceOf(PARTS.push[pushKind], input, `push:${pushKind}`, lead?.includes('{board}') === true) : null;
  const text = (): string => [lead === null ? null : fill(lead, input.slots), bodyOf(pieces, h), push === null ? null : fill(push, input.slots)].filter((x) => x !== null).join(' ');
  while (text().length > NOTE_MAX) {
    if (push !== null) push = null;
    else if (lead !== null) lead = null;
    else if (pieces.length > 1) {
      const light = pieces.reduce((m, p, i) => (p.weight < pieces[m]!.weight ? i : m), 0);
      pieces = pieces.filter((_, i) => i !== light);
    } else break;
  }
  return text();
}

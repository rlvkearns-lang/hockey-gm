/**
 * A scout's note: a few short pieces of talk about what the staff has found in a man, joined the way speech joins them. A scout is a person with tendencies (`Persona`: how much he says,
 * how sure he sounds, how hard he is on a man's attitude) and his leaning (what he reaches for first); these are weights, never rules. He speaks up mostly about the men he feels
 * something about (`feelingOf`, `speaks`): a gem, a bust, a man he has far from the lists. Everything is a pure function of the state: a persona comes from the scout's id and the league
 * seed (nothing is saved), and every choice is fixed by hashes of the seed, the scout, the prospect and the finding, so a note reads the same every time it is opened and after a save.
 * A note names few things and says them with weight: two findings (three for a talker), a night the staff watched counting as one; a standout strength is said the strong way,
 * first, with room. The bank of pieces is `scout-bits.ts`; `report.ts` builds the input.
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
export const unit = (h: number): number => h / 4294967296;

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
  /** The night he would tell (the first of the report's `facts.saw`): his line in words, the other team, and whether it was a good night or a bad one. Absent: no night to tell. */
  night?: Night | null;
  /** Findings he names beyond what his talk allows (asked straight out, he says a little more); absent: none. */
  more?: number;
  /**
   * What he said lately, lower-cased (`talk.ts` `toldOf`): a piece or a sentence he said is said another way when there is one, and a night he told is not told again. Absent: nothing.
   */
  told?: readonly string[];
  /** Set by a letter only (the panel's note never has it): the most findings named (a night or a push is not one). */
  cap?: number;
  /**
   * Set by a second letter only: no lead; of the findings, at most one he has not told the GM about this man before (`heard`: what he told him, lower-cased); a night he has not told
   * when there is one; his push. A note of no finding (a night or a push alone) is possible.
   */
  again?: true;
  heard?: readonly string[];
  /**
   * Set by a second letter only: what moved since he last wrote (the letter's first sentence says it). `surer`: his push is one of the stronger half of its list (`strong`), so it
   * is never softer than before; `cooler`: one of the softer half, and for a man he still likes he gives a worry he has not told in place of more praise (with none, no good night
   * either: his push alone). Absent: as `same`.
   */
  moved?: 'surer' | 'cooler' | 'same';
};
/** A game the staff watched, as a note can tell it: `good` (a skater with a point, a goalie at .920 or better) for a man he likes, `bad` (no point, under .900) for one he does not. */
export type Night = { did: string; opponent: string; good: boolean; bad: boolean; /** A night worth a letter of its own: two points or more (a goalie: a good night). */ big?: boolean };
type Side = 'plus' | 'minus';
type Chosen = { key: string; side: Side; text: string; weight: number };

/** `pool[(place + offset) % pool.length]`: consecutive places walk the whole pool. */
export const pickPart = <T>(pool: readonly T[], place: number, offset: number): T => pool[(place + offset) % pool.length]!;

/** The number after the dash in a generated prospect's id (`p2027-14`: 14); any other id by its hash. */
const placeOf = (id: string): number => { const m = /^p\d+-(\d+)$/.exec(id); return m === null ? hashString(id) : Number(m[1]); };

/** The side a scout argues by how he feels (a `fine` man: the side with more weight, or the plus side for a man at the top or with a standout). */
const PLUS_FEELINGS: readonly Feeling[] = ['must', 'for', 'fine'];

const parsed = (list: readonly string[]): Part[] => list.map(parsePart);
const PARTS = {
  plus: Object.fromEntries(Object.entries(BITS.plus).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  minus: Object.fromEntries(Object.entries(BITS.minus).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  lead: Object.fromEntries(Object.entries(BITS.lead).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  push: Object.fromEntries(Object.entries(BITS.push).map(([k, v]) => [k, parsed(v)])) as Record<string, Part[]>,
  turn: { for: parsed(BITS.turn.for), against: parsed(BITS.turn.against) },
  saw: { good: parsed(BITS.saw.good), bad: parsed(BITS.saw.bad) },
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

const patterns = new Map<string, RegExp>();
/** A bank text as a pattern of what was said with it, lower-case: its slots read as any words ("I'd take him before {board}." was said of any man at any number). */
function patternOf(text: string): RegExp {
  let re = patterns.get(text);
  if (re === undefined) {
    re = new RegExp(text.toLowerCase().split(/\{\w+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'));
    patterns.set(text, re);
  }
  return re;
}
/** Whether he said this bank text lately (`NoteInput.told`), of this man or another (its slots filled any way). */
const saidLately = (text: string, input: NoteInput): boolean => { const re = patternOf(text); return (input.told ?? []).some((x) => re.test(x)); };
/** The parts he has not said lately (`NoteInput.told`), or all of them when he has said every one. */
function freshOf(list: Part[], input: NoteInput): Part[] {
  const told = input.told;
  if (told === undefined || told.length === 0) return list;
  const fresh = list.filter((p) => !saidLately(p.text, input));
  return fresh.length > 0 ? fresh : list;
}
/** A night he has already told (its line and the other team are in something he said lately). */
const nightTold = (night: Night, input: NoteInput): boolean => (input.told ?? []).some((x) => x.includes(night.did.toLowerCase()) && x.includes(night.opponent.toLowerCase()));

export const slotsOk = (text: string, slots: Record<string, string>): boolean => [...text.matchAll(/\{(\w+)\}/g)].every((m) => slots[m[1]!] !== undefined);
export const fill = (text: string, slots: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => slots[k] ?? '');


/** A part fits this man, this scout and this note's slots. */
const usable = (p: Part, input: NoteInput): boolean => fits(p.need, input.body) && (p.tone === null || p.tone === input.persona.tone) && slotsOk(p.text, input.slots);

/** A finding is strong enough for the strong way of saying it, class-wide claims and all: `topStrength` x `show` or more (a trait on a like's units), in a man the staff rates high. */
const realStrong = (f: NoteInput['found'][number], input: NoteInput): boolean => input.high && f.strength >= N.topStrength * F.show;

/**
 * The finding a note leads with and how: a man both lists and ours have at the top, whom the scout likes (must, for, fine), is talked about for what puts him there: his best known
 * trait (the card's first Strength), said as strong praise; a piece with a class-wide claim (`class`) only when the trait is really that strong. Anyone else: his standout, the one known
 * good finding that is outstanding (`realStrong`) and has a `top` piece he can say of this man, the strongest when there are two. Null for most men.
 */
function leadOf(input: NoteInput): { key: string; wide: boolean } | null {
  if (input.standing === 'top' && PLUS_FEELINGS.includes(input.feeling)) {
    const best = input.found.filter((f) => f.side === 'plus' && f.key.startsWith('+')).sort((a, b) => b.strength - a.strength || (a.key < b.key ? -1 : 1))[0];
    if (best !== undefined) {
      const wide = realStrong(best, input);
      if ((PARTS.plus[best.key] ?? []).some((p) => p.top && (wide || p.wide !== true) && usable(p, input))) return { key: best.key, wide };
    }
  }
  let best: NoteInput['found'][number] | null = null;
  for (const f of input.found) {
    if (f.side !== 'plus' || !realStrong(f, input) || !(PARTS.plus[f.key] ?? []).some((p) => p.top && usable(p, input))) continue;
    if (best === null || f.strength > best.strength || (f.strength === best.strength && f.key < best.key)) best = f;
  }
  return best === null ? null : { key: best.key, wide: true };
}

/** His standout: the finding a note leads with, said the strong way (`leadOf`); null for most men. */
export function standoutOf(input: NoteInput): string | null {
  return leadOf(input)?.key ?? null;
}

/** A note on a man at the top that the scout likes opens on what puts him there: no first sentence about the lists before it. */
const topLead = (input: NoteInput): boolean => input.standing === 'top' && PLUS_FEELINGS.includes(input.feeling) && leadOf(input) !== null;

/** The texts of the pieces that are themselves about a night he watched (`night`): a note with one tells no other night. */
const NIGHT = new Set([...Object.values(PARTS.plus), ...Object.values(PARTS.minus)].flat().filter((p) => p.night === true).map((p) => p.text));

/**
 * Each side's sayable findings, heaviest first (his standout first of all), each with the piece he would say of it; of two findings about one thing only the heavier (or the standout) is kept.
 */
function sidesOf(input: NoteInput): Record<Side, Chosen[]> {
  const { scout, persona, prospectId, high, found } = input, place = placeOf(prospectId);
  const strong = N.topStrength * F.show, lead = leadOf(input), stand = lead?.key ?? null;
  const weigh = (f: NoteInput['found'][number]): number => {
    const jitter = 1 + N.jitter * (2 * unit(hashString(`${scout.id}|${prospectId}|${f.key}`)) - 1);
    const lean = leansTo(scout.leaning, f.key) ? 1 + N.lean : 1;
    const att = f.side === 'minus' && isCharacter(f.key) && persona.attitude !== 'none' ? N.attitude[persona.attitude] : 1;
    return f.strength * jitter * lean * att;
  };
  const textOf = (f: NoteInput['found'][number]): string | null => {
    const list = PARTS[f.side][f.key];
    if (list === undefined) return null;
    const isStand = f.side === 'plus' && f.key === stand;
    // The standout is said the strong way (a class-wide claim only when it is really that strong).
    const ok = freshOf(list.filter((p) => usable(p, input) && (isStand ? p.top && (lead!.wide || p.wide !== true) : !p.top || (high && f.strength >= strong))), input);
    if (ok.length === 0) return null;
    // The strong line he opens on is drawn from the scout and the man together, so two scouts on one kid, or one scout on two kids, do not reach for the same line.
    if (isStand) return ok[Math.floor(unit(hashString(`lead|${scout.id}|${prospectId}|${f.key}`)) * ok.length)]!.text;
    return pickPart(ok, place, hashString(`${scout.id}|${f.side}|${f.key}`)).text;
  };
  const seen = new Set<string>(), sides: Record<Side, Chosen[]> = { plus: [], minus: [] };
  for (const f of found) {
    if (seen.has(`${f.side}:${f.key}`)) continue;
    seen.add(`${f.side}:${f.key}`);
    const text = textOf(f);
    if (text !== null) sides[f.side].push({ key: f.key, side: f.side, text, weight: weigh(f) });
  }
  const first = (a: Chosen, b: Chosen): number => Number(b.side === 'plus' && b.key === stand) - Number(a.side === 'plus' && a.key === stand) || b.weight - a.weight || (a.key < b.key ? -1 : 1);
  const said = new Set<string>();
  for (const c of [...sides.plus, ...sides.minus].sort(first)) {
    const t = topicOf(c.key);
    if (said.has(t)) sides[c.side].splice(sides[c.side].indexOf(c), 1); else said.add(t);
  }
  // Two findings that read as one man said both ways ("uses his size" and "a bit light"): only the heavier is said.
  for (const [a, b] of CLASH_PAIRS) {
    const x = sides.plus.find((c) => c.key === a), y = sides.minus.find((c) => c.key === b);
    if (x !== undefined && y !== undefined) { const drop = first(x, y) <= 0 ? y : x; sides[drop.side].splice(sides[drop.side].indexOf(drop), 1); }
  }
  for (const s of ['plus', 'minus'] as const) sides[s].sort(first);
  return sides;
}
/** A good finding and a worry that are not said in one note. */
const CLASH_PAIRS: readonly (readonly [string, string])[] = [['usesSize', 'thin']];

/** One thing about him on that side the GM has not heard (`heard`: what he was told, lower-cased), as a sentence; null when he has been told them all. */
export function moreOf(input: NoteInput, side: Side, heard: readonly string[]): { key: string; text: string } | null {
  const isNew = (c: Chosen): boolean => !(PARTS[c.side][c.key] ?? []).some((p) => { const re = patternOf(p.text); return heard.some((h) => re.test(h)); });
  const c = sidesOf(input)[side].find(isNew);
  if (c === undefined) return null;
  const text = fill(c.text, input.slots);
  return { key: c.key, text: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`.replace(/\.\.$/, '.') };
}

/** The findings of each side a note can speak of, in the order he reaches for them (the order `piecesOf` keeps): for the facts the page hands on. */
export function orderOf(input: NoteInput): Record<Side, string[]> {
  const sides = sidesOf(input);
  return { plus: sides.plus.map((c) => c.key), minus: sides.minus.map((c) => c.key) };
}

/**
 * The pieces he says, with their weights, in the order said: the other side's piece (if any) first, then his own side heaviest first; `flipped` when nothing on the side he argues is
 * known and he speaks from the other side. He names at most two findings (three for a talker); a man with a standout gets it first, said the strong way, and at most one more.
 */
function chosen(input: NoteInput): { list: Chosen[]; flipped: boolean; standout: boolean } {
  const { scout, persona, prospectId, feeling } = input;
  const sides = sidesOf(input), stand = standoutOf(input);
  const total = (s: Side): number => sides[s].reduce((a, c) => a + c.weight, 0);
  let own: Side = feeling === 'must' || feeling === 'for' ? 'plus' : feeling === 'against' || feeling === 'bust' ? 'minus' : stand !== null || total('plus') >= total('minus') ? 'plus' : 'minus';
  const flipped = sides[own].length === 0;
  if (flipped) own = own === 'plus' ? 'minus' : 'plus';           // nothing on his side is known: he speaks from the side there is
  if (sides[own].length === 0) return { list: [], flipped, standout: false };
  const other: Side = own === 'plus' ? 'minus' : 'plus';
  if (input.again === true) {
    // A second letter: one finding he has not told the GM about before, if any.
    const heard = input.heard ?? [];
    const isNew = (c: Chosen): boolean => !(PARTS[c.side][c.key] ?? []).some((p) => { const t = fill(p.text, input.slots).toLowerCase(); return t !== '' && heard.some((h) => h.includes(t)); });
    // He has cooled on a man he still likes: what cooled him (a worry he has not told), not more praise; or nothing but his push.
    if (input.moved === 'cooler' && own === 'plus') {
      const worry = sides.minus.find(isNew);
      return { list: worry === undefined ? [] : [worry], flipped, standout: false };
    }
    const pick = sides[own].find(isNew);
    return { list: pick === undefined ? [] : [pick], flipped, standout: false };
  }
  const cap = input.cap ?? Infinity;
  if (stand !== null) {
    const s = sides.plus[0]!;                                      // the standout, first of his side
    // He gives it room: then one thing more, from his own side (a man he is against: what he holds against him); for a man he likes, some of the time he stays on it.
    let next = own === 'plus' ? sides.plus[1] : sides.minus[0];
    if (own === 'plus' && unit(hashString(`dwell|${input.seed}|${scout.id}|${prospectId}`)) < N.dwell) {
      // Something more about it, not the same thing said smaller: three words or more, and no word of four letters or more of the strong line again.
      const said = new Set(s.text.toLowerCase().match(/[a-z']{4,}/g) ?? []);
      const more = freshOf((PARTS.plus[s.key] ?? []).filter((p) => !p.top && p.tone !== 'hedge' && usable(p, input) && p.text.split(' ').length >= 3 && !(p.text.toLowerCase().match(/[a-z']{4,}/g) ?? []).some((w) => said.has(w))), input);
      if (more.length > 0) next = { key: s.key, side: 'plus', text: pickPart(more, placeOf(prospectId), hashString(`${scout.id}|dwell|${s.key}`)).text, weight: s.weight };
    }
    const list = next === undefined ? [s] : [s, next];
    for (const c of sides[own]) if (list.length < Math.min(cap, 2 + (input.more ?? 0)) && !list.some((x) => x.key === c.key && x.side === c.side)) list.push(c);
    return { list: list.slice(0, cap), flipped, standout: true };
  }
  const n = Math.min(cap, (persona.talk === 3 ? 3 : 2) + (input.more ?? 0));
  const withOther = sides[other].length > 0 && sides[own].length >= 1 && unit(hashString(`other|${input.seed}|${scout.id}|${prospectId}`)) < N.other;
  return { list: [...(withOther ? [sides[other][0]!] : []), ...sides[own].slice(0, withOther ? n - 1 : n)], flipped, standout: false };
}

/**
 * The parts of a note before they are joined: the lead, the pieces (slots not filled), the night (filled) and the push; `flipped` when he speaks from the other side. A night is told
 * with the chance `note.saw` when there is one to tell (a good night for a man he likes, a bad one for a man he does not) and he has no standout: in place of the lightest piece when
 * the note already names all it can, else beside them. A note with neither lead nor push names at most two things; a note over `NOTE_MAX` characters loses its push, lead, night and
 * then its lightest pieces (never the standout).
 */
export function noteParts(input: NoteInput): { lead: string | null; pieces: { key: string; side: Side; text: string }[]; saw: string | null; push: string | null; flipped: boolean } {
  const picked = chosen(input);
  let pieces = picked.list;
  const again = input.again === true;
  if (pieces.length === 0 && !again) return { lead: null, pieces: [], saw: null, push: null, flipped: picked.flipped };
  const { seed, scout, prospectId, feeling } = input, key = `${seed}|${scout.id}|${prospectId}`, h = hashString(`join|${key}`);
  const likes = PLUS_FEELINGS.includes(feeling);
  // A second letter about a man he still likes but has cooled on: with no worry to give, no good night either (that would be praise alone).
  const cooled = again && input.moved === 'cooler' && likes && !picked.flipped && !pieces.some((p) => p.side === 'minus'), nightGood = likes;
  // A first letter (a letter, not an `again` one): he is writing to his boss, not reading the card back.
  const firstLetter = input.cap !== undefined && !again;
  let lead = !again && feeling !== 'fine' && !topLead(input) && unit(hashString(`lead|${key}`)) < N.lead ? sentenceOf(PARTS.lead[feeling], input, `lead:${feeling}`) : null;
  // Speaking from the other side (nothing he holds against a man he is against is known yet, or nothing he likes in a man he wants), he says the turn: he still would not, or still would.
  // A man at the top he is fine with gets the pushes said of a kid everybody has at the very top; one he must have or is for keeps the urgency of those.
  const pushList = picked.flipped ? (likes ? PARTS.turn.for : PARTS.turn.against) : PARTS.push[input.standing === 'top' && feeling === 'fine' ? 'top' : feeling];
  // A push with a class-wide claim (`class`) only for a man with a real standout.
  const wideOk = leadOf(input)?.wide === true;
  const pushKind = picked.flipped ? `turn:${likes}` : `push:${feeling}`, wide = (pushList ?? []).filter((p) => wideOk || p.wide !== true);
  // A second letter that says he is surer pushes from the stronger half of the list; one that says he cooled, from the softer half (when the list has such a half for this man).
  const half = again && !picked.flipped && (input.moved === 'surer' || input.moved === 'cooler') ? wide.filter((p) => (p.strong === true) === (input.moved === 'surer')) : wide;
  const pushPool = half.some((p) => usable(p, input)) ? half : wide;
  // A man he must have: his first letter says what he would do about it.
  const keepPush = firstLetter && feeling === 'must' && !picked.flipped;
  let push = picked.flipped || again || keepPush || unit(hashString(`push|${key}`)) < N.push[feeling] ? sentenceOf(pushPool, input, pushKind, lead?.includes('{board}') === true) : null;
  // The night.
  let saw: string | null = null;
  const night = input.night;
  // A piece that is itself a night he watched is the night of this note.
  const toldNight = pieces.some((p) => NIGHT.has(p.text));
  const canTell = !cooled && !picked.standout && !toldNight && night !== undefined && night !== null && !nightTold(night, input) && (nightGood ? night.good : night.bad);
  /** A sentence of the night (filled), not one he said lately; only `mine` ones (I, me, we, you) when asked. */
  const sawLine = (mine: boolean): string | null => {
    const slots = { did: night!.did, opp: night!.opponent };
    const ok = PARTS.saw[nightGood ? 'good' : 'bad'].filter((p) => fill(p.text, slots).length <= SAW_MAX && (!mine || PERSONAL.test(p.text)));
    if (ok.length === 0) return null;
    const fresh = ok.filter((p) => !saidLately(p.text, input));
    // A team whose name ends in a full stop ("Skelleftea Jr.") ends the sentence with it.
    return cap(fill(pickPart(fresh.length > 0 ? fresh : ok, placeOf(prospectId), hashString(`${scout.id}|saw:${nightGood}`)).text, slots)).replace(/\.\./g, '.');
  };
  const mostNamed = (input.persona.talk === 3 ? 3 : 2) + (input.more ?? 0);
  if (canTell && (again || unit(hashString(`saw|${key}`)) < N.saw)) {
    saw = sawLine(false);
    if (saw !== null && pieces.length >= mostNamed) pieces = dropLightest(pieces, false);
  }
  const named = (): number => pieces.length + (saw === null ? 0 : 1);
  const stand = picked.standout;
  const bareMost = 2 + (input.more ?? 0), most = NOTE_MAX + MORE_ROOM * (input.more ?? 0);
  const capBare = (): void => { while (lead === null && push === null && named() > bareMost && pieces.length > 1) pieces = dropLightest(pieces, stand); };
  capBare();
  const text = (): string => joinParts(lead, pieces, saw, push, input, h, picked.standout);
  while (text().length > most) {
    if (picked.flipped && lead !== null) lead = null;             // the turn is the point of a flipped note: the lead goes first
    else if (push !== null && !keepPush) push = null;
    else if (lead !== null) lead = null;
    else if (saw !== null) saw = null;
    else if (pieces.length > 1) pieces = dropLightest(pieces, stand);
    else if (push !== null) push = null;
    else break;
    capBare();
  }
  const lastSentence = (): string => joinParts(lead, pieces, saw, null, input, h, picked.standout).split(/(?<=[.!?])\s+/).pop() ?? '';
  // The push does not say again a word of the sentence before it ("I liked it." then "..., but I like him."): another push, or none (a must man's first letter keeps his).
  if (push !== null) {
    const before = lastSentence();
    if (sharesFamily(before, fill(push, input.slots))) {
      const other = sentenceOf(pushPool, input, pushKind, lead?.includes('{board}') === true, before);
      if (other !== null || !keepPush) push = other;
      if (push !== null && text().length > most && !keepPush) push = null;
    }
  }
  // A first letter with no I, me, we or you in it reads as the card read back: he says where he stands somewhere, in a place drawn for this man (how he opens, the night he was
  // there, what he would do), not always the same one. Nothing changes when none fits.
  if (firstLetter && !PERSONAL.test(text())) {
    const tries: (() => boolean)[] = [];
    if (lead === null && feeling !== 'fine' && !topLead(input)) {
      tries.push(() => { lead = sentenceOf((PARTS.lead[feeling] ?? []).filter((p) => PERSONAL.test(p.text)), input, `lead:${feeling}`, push?.includes('{board}') === true); return lead !== null; });
    }
    if (canTell && (saw !== null || likes || named() < bareMost)) {
      tries.push(() => {
        const was = saw;
        saw = sawLine(true);
        if (saw === null) return false;
        if (was === null && pieces.length >= mostNamed) pieces = dropLightest(pieces, false);
        capBare();
        return true;
      });
    }
    tries.push(() => {
      const before = lastSentence();
      const mine = sentenceOf(pushPool.filter((p) => PERSONAL.test(p.text)), input, pushKind, lead?.includes('{board}') === true, before);
      if (mine === null) return false;
      push = mine;
      return true;
    });
    const at = hashString(`me|${key}`) % tries.length;
    for (let i = 0; i < tries.length; i++) {
      const was = { lead, saw, push, pieces };
      if (tries[(at + i) % tries.length]!() && PERSONAL.test(text()) && text().length <= most) break;
      ({ lead, saw, push, pieces } = was);
    }
  }
  return { lead, pieces: pieces.map(({ key, side, text: t }) => ({ key, side, text: t })), saw, push, flipped: picked.flipped };
}

/** Words of a man talking to his boss: I, me, my, we, us, our, you, your (and their contractions). */
export const PERSONAL = /\b(I|me|my|we|us|our|you|your)\b/i;

/** The room a note gets for each finding he names beyond his talk (`NoteInput.more`). */
const MORE_ROOM = 80;
/** Words too common to count as saying a thing twice. */
const COMMON = new Set(['that', 'this', 'with', 'have', 'they', 'there', 'them', "he's", 'what', 'when', 'where', "he'll", "he'd", 'would', "wouldn't", "i'd", "i'm", "i've", 'about',
  'just', 'than', 'been', 'were', 'some', 'more', 'against', 'night', 'from', 'went', 'said', 'over', 'into', 'your', 'will', 'only', 'still', 'much', 'very', 'really', 'then',
  'well', 'here', 'even', 'take', "don't", "doesn't", 'somebody', 'everybody', 'nobody', 'anybody']);
/**
 * The word families of a sentence: words of four letters or more, not common ones, each by its first four letters as it is and once an ending is off both ways (-ed, -d, -s, -ing
 * off, and only -d or -s off: "pass" keeps its s) so that "liked" ("lik", "like") meets "like"; a stem under three letters is not a family.
 */
const families = (x: string): Set<string> => new Set((x.toLowerCase().match(/[a-z']{4,}/g) ?? []).filter((w) => !COMMON.has(w))
  .flatMap((w) => [w, w.replace(/(ed|d|s|ing)$/, ''), w.replace(/(d|s)$/, '')].map((t) => t.slice(0, 4))).filter((t) => t.length >= 3));
/** Two sentences that say a word of the same family ("liked" and "like"). */
export function sharesFamily(a: string, b: string): boolean {
  const fa = families(a);
  for (const f of families(b)) if (fa.has(f)) return true;
  return false;
}

/** A night sentence filled is at most this long; a longer one is not said that way. */
const SAW_MAX = 90;

/** The pieces without the lightest (never the first when `keepFirst`: the standout). */
function dropLightest(pieces: Chosen[], keepFirst: boolean): Chosen[] {
  let light = -1;
  pieces.forEach((p, i) => { if (!(keepFirst && i === 0) && (light < 0 || p.weight < pieces[light]!.weight)) light = i; });
  return light < 0 ? pieces : pieces.filter((_, i) => i !== light);
}

/** The chosen pieces, in the order said (slots not yet filled). */
export function piecesOf(input: NoteInput): { key: string; side: Side; text: string }[] {
  return noteParts(input).pieces;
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

/** The body of the note: the other side's piece and the turn, then his own side. A standout of his own side stands in a sentence of its own. */
function bodyOf(pieces: readonly { side: Side; text: string }[], h: number, standout: boolean): string {
  const hasOther = pieces.length > 1 && pieces[0]!.side !== pieces[pieces.length - 1]!.side;
  const own = (hasOther ? pieces.slice(1) : pieces).map((p) => p.text);
  let sentences: string[];
  if (!hasOther && standout) sentences = [own[0]!, ...group(own.slice(1), h)];
  else if (!hasOther) sentences = group(own, h);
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

/** "Top {board}?" is said of a man the lists have in the first round, not "Top 61". */
const TOP_BOARD = 32;
/** A whole sentence of the bank (a lead or a push) for this scout and man, or null. */
function sentenceOf(list: readonly Part[] | undefined, input: NoteInput, kind: string, noBoard = false, avoid?: string): string | null {
  const ok = freshOf((list ?? []).filter((p) => usable(p, input) && !(noBoard && p.text.includes('{board}')) && !(p.text.startsWith('Top {board}') && Number(input.slots.board) > TOP_BOARD)
    && (avoid === undefined || !sharesFamily(avoid, fill(p.text, input.slots)))), input);
  return ok.length === 0 ? null : pickPart(ok, placeOf(input.prospectId), hashString(`${input.scout.id}|${kind}`)).text;
}

/** The parts joined: the lead, the body, the night, the push. */
function joinParts(lead: string | null, pieces: readonly Chosen[], saw: string | null, push: string | null, input: NoteInput, h: number, standout: boolean): string {
  const body = bodyOf(pieces.map((p) => ({ side: p.side, text: fill(p.text, input.slots) })), h, standout);
  return [lead === null ? null : fill(lead, input.slots), body, saw, push === null ? null : fill(push, input.slots)].filter((x) => x !== null && x !== '').join(' ');
}

/** The note: a lead sentence some of the time, the pieces joined as speech, a night he watched some of the time, a push some of the time; at most `NOTE_MAX` characters; null with no piece to say. */
export const NOTE_MAX = 260;
export function note(input: NoteInput): string | null {
  const parts = noteParts(input);
  if (parts.pieces.length === 0 && parts.saw === null && parts.push === null) return null;
  const key = `${input.seed}|${input.scout.id}|${input.prospectId}`;
  const stand = standoutOf(input);
  const pieces = parts.pieces.map((p) => ({ ...p, weight: 0 }));
  return joinParts(parts.lead, pieces, parts.saw, parts.push, input, hashString(`join|${key}`), stand !== null && pieces.length > 0 && pieces[0]!.key === stand);
}

/** What he says of the man himself and nothing of a pick: the pieces and a night he watched, without a lead or a push, and without a word on where a list has him. Null with no piece. */
export function plainNote(input: NoteInput): string | null {
  const parts = noteParts(input);
  const pieces = parts.pieces.filter((p) => !/\{(board|ours)\}/.test(p.text)).map((p) => ({ ...p, weight: 0 }));
  if (pieces.length === 0) return null;
  const stand = standoutOf(input);
  return joinParts(null, pieces, parts.saw, null, input, hashString(`plain|${input.seed}|${input.scout.id}|${input.prospectId}`), stand !== null && pieces[0]!.key === stand);
}

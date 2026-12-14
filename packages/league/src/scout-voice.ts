/**
 * The scouts' words: a persona for each scout (his voice, how much he says, how sure he sounds), the tags of a report, and the paragraph he writes about one man, assembled from the bank of his voice
 * (`voices/`). Everything is a pure function of the state: a scout's persona comes from his id and the league seed (nothing is saved), and every choice of a part is fixed by the scout, the prospect and
 * the kind of part, so a paragraph reads the same every time it is opened. `report.ts` calls in here; this file takes types from it and nothing else.
 */
import { ENTRY } from './report-findings';
import { fits, type Body } from './report-words';
import type { Finding, Report } from './report';
import { TUNING } from './tuning';
import type { Scout } from './types';
import { hashString } from './util';
import { bankOf, VOICE_IDS, parsePart, type Bank, type ConcernTag, type LeanKey, type Part, type Standing, type StrengthTag, type Tone, type VoiceId } from './voices/bank';

export type Persona = { voice: VoiceId; talk: 1 | 2 | 3; tone: Tone; comps: boolean; pet: { open: [number, number]; signoff: number } };

/** The personas of a staff, by scout id: the same for a seed and a staff every time. A scout whose leaning is numbers keeps the numbers voice; no two scouts share a voice (past eleven the walk starts over). */
export function personasOf(seed: number, scouts: readonly Scout[]): Map<string, Persona> {
  const M = TUNING.scouting.sure, out = new Map<string, Persona>();
  let used = new Set<VoiceId>();
  scouts.forEach((s, i) => {
    if (used.size >= VOICE_IDS.length) used = new Set();
    const order = VOICE_IDS.map((v) => [v, hashString(`voice|${seed}|${s.id}|${v}`)] as const).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map((x) => x[0]);
    // A later numbers scout keeps the numbers voice for himself: an earlier scout does not take it.
    const held = s.leaning !== 'numbers' && !used.has('numbers') && scouts.slice(i + 1).some((x) => x.leaning === 'numbers');
    const voice = s.leaning === 'numbers' && !used.has('numbers') ? 'numbers' : order.find((v) => !used.has(v) && !(held && v === 'numbers')) ?? order.find((v) => !used.has(v))!;
    used.add(voice);
    const t = hashString(`talk|${seed}|${s.id}`) % 4;
    const a = hashString(`pet|${seed}|${s.id}`) % 12, b = (a + 1 + (hashString(`pet2|${seed}|${s.id}`) % 11)) % 12;
    out.set(s.id, {
      voice, talk: t === 0 ? 1 : t === 3 ? 3 : 2,
      tone: s.sure <= M.mean - M.sd / 2 ? 'sure' : s.sure >= M.mean + M.sd / 2 ? 'hedge' : 'even',
      comps: hashString(`comps|${seed}|${s.id}`) % 2 === 0,
      pet: { open: [a, b], signoff: hashString(`sign|${seed}|${s.id}`) % 6 },
    });
  });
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

/** Which of his strength tags the paragraph speaks of: drawn by the prospect and the scout (the same every time), so any of them can lead. */
export function leadOf<T>(strengths: readonly T[], prospectId: string, scoutId: string): T | null {
  return strengths.length === 0 ? null : strengths[hashString(`${prospectId}|${scoutId}|lead`) % strengths.length]!;
}

// ---------------------------------------------------------------------------------------------------------------------
// The paragraph

export type SaidInput = {
  scoutId: string; persona: Persona; prospectId: string; body: Body;
  strength: { tag: StrengthTag; keys: readonly string[] } | null; concern: { tag: ConcernTag; keys: readonly string[] } | null;
  standing: Standing | null; lean: LeanKey | null; slots: Record<string, string>;
};

/** `pool[(place + offset) % pool.length]`: consecutive places walk the whole pool. */
export const pickPart = <T>(pool: readonly T[], place: number, offset: number): T => pool[(place + offset) % pool.length]!;

/** `lead + ' ' + clause`, the clause's first letter lower-cased unless it starts with `I `, `I'` or a slot. */
export function join(lead: string, clause: string): string {
  const keep = clause.startsWith('I ') || clause.startsWith("I'") || clause.startsWith('{');
  return `${lead} ${keep ? clause : clause.charAt(0).toLowerCase() + clause.slice(1)}`;
}

type Parsed = { open: Part[]; turn: Part[]; strength: Record<string, Part[]>; worry: Record<string, Part[]>; verdict: Record<string, Part[]>; comp: Part[]; lean: Record<string, Part[]>; signoff: Part[] };
const parsedCache = new WeakMap<Bank, Parsed>();
function parsedOf(bank: Bank): Parsed {
  let hit = parsedCache.get(bank);
  if (hit === undefined) {
    const list = (raws: readonly string[]): Part[] => raws.map(parsePart);
    const map = (r: Record<string, readonly string[]>): Record<string, Part[]> => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, list(v)]));
    hit = { open: list(bank.open), turn: list(bank.turn), strength: map(bank.strength), worry: map(bank.worry), verdict: map(bank.verdict), comp: list(bank.comp), lean: map(bank.lean), signoff: list(bank.signoff) };
    parsedCache.set(bank, hit);
  }
  return hit;
}

/** The number after the dash in a generated prospect's id (`p2027-14`: 14); any other id by its hash. */
const placeOf = (id: string): number => { const m = /^p\d+-(\d+)$/.exec(id); return m === null ? hashString(id) : Number(m[1]); };

/** The three pieces of a paragraph, with their slots still in them: the strength (or his lean), the worry, and the last word. */
export function pieces(input: SaidInput): { first: string | null; worry: string | null; last: string | null } {
  const { scoutId, persona, prospectId, body, slots } = input, bank = bankOf(persona.voice), parts = parsedOf(bank), place = placeOf(prospectId);
  const slotsOk = (p: Part): boolean => [...p.text.matchAll(/\{(\w+)\}/g)].every((m) => slots[m[1]!] !== undefined);
  const eligible = (p: Part, keys: readonly string[] = []): boolean => fits(p.need, body) && (p.tone === null || p.tone === persona.tone) && (p.keys.length === 0 || p.keys.some((k) => keys.includes(k))) && slotsOk(p);
  const choose = (pool: readonly Part[], kind: string, keys?: readonly string[]): string | null => {
    const ok = pool.filter((p) => eligible(p, keys));
    return ok.length === 0 ? null : pickPart(ok, place, hashString(`${scoutId}|${kind}`)).text;
  };

  let first: string | null = null;
  if (input.lean !== null && hashString(`${scoutId}|${prospectId}|lean`) % 2 === 0) first = choose(parts.lean[input.lean]!, `lean:${input.lean}`);
  if (first === null && input.strength !== null) {
    const clause = choose(parts.strength[input.strength.tag]!, `strength:${input.strength.tag}`, input.strength.keys);
    if (clause !== null) {
      const ok = parts.open.filter((p) => eligible(p)), pets = persona.pet.open.map((i) => parts.open[i]!).filter((p) => eligible(p));
      const opening = pickPart([...ok, ...pets], place, hashString(`${scoutId}|open`));
      first = join(opening.text, clause);
    }
  }
  const worry = input.concern === null ? null : choose(parts.worry[input.concern.tag]!, `worry:${input.concern.tag}`, input.concern.keys);

  let last: string | null = null;
  const s = input.standing;
  if (s !== null) {
    const verdict = (): string | null => choose(parts.verdict[s]!, `verdict:${s}`);
    if (s === 'up' || s === 'sleeper' || s === 'down') last = verdict();
    else {
      const comp = persona.comps && slots.comp !== undefined ? choose(parts.comp, 'comp') : null;
      if (comp !== null) last = comp;
      else if (s === 'agree' && hashString(`${scoutId}|${prospectId}|signoff`) % 4 === 0) last = bank.signoff[persona.pet.signoff]!;
      else last = verdict();
    }
  }
  return { first, worry, last };
}

/** The scout's paragraph: up to `talk` of the strength, the worry and the last word (a man the staff rates far from the board has the last word first), printed in that order, slots filled; null with nothing to say. */
export function paragraph(input: SaidInput): string | null {
  const pc = pieces(input), s = input.standing;
  const order: ('first' | 'worry' | 'last')[] = s === 'up' || s === 'sleeper' || s === 'down' ? ['last', 'first', 'worry'] : ['first', 'worry', 'last'];
  const kept = new Set(order.filter((k) => pc[k] !== null).slice(0, input.persona.talk));
  if (kept.size === 0) return null;
  const bank = bankOf(input.persona.voice), parts = parsedOf(bank);
  const out: string[] = [];
  if (kept.has('first')) out.push(pc.first!);
  if (kept.has('worry')) {
    if (kept.has('first')) {
      const turns = parts.turn.filter((p) => fits(p.need, input.body) && (p.tone === null || p.tone === input.persona.tone));
      out.push(join(pickPart(turns, placeOf(input.prospectId), hashString(`${input.scoutId}|turn`)).text, pc.worry!));
    } else out.push(pc.worry!);
  }
  if (kept.has('last')) out.push(pc.last!);
  return out.join(' ').replace(/\{(\w+)\}/g, (_, k: string) => input.slots[k] ?? '');
}

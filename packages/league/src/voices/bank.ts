/**
 * The voices a scout can write in: their ids, the tags a report shows, the shape of a voice's bank of parts and the parser of a part. A bank is plain data (one file a voice, `voices/<voice>.ts`);
 * `scout-voice.ts` assembles a paragraph from it. A part is `text` or `prefix|text`: in the prefix, tokens separated by one space, a body condition (`tall`, `short`, `F`, `G`, ...) says it only of a man
 * it is true of, `hedge` or `sure` says it only for a scout of that tone, and any other token is a finding key (`quickRelease`, `+shot`, ...): said only when the man's tag came from that key.
 */
import type { Cond } from '../report-words';
import { BLUNT } from './blunt';
import { DRY } from './dry';
import { FORMAL } from './formal';
import { NUMBERS } from './numbers';
import { OLD_SCHOOL } from './old-school';
import { PLAIN } from './plain';
import { SKEPTIC } from './skeptic';
import { STORYTELLER } from './storyteller';
import { SALESMAN } from './salesman';
import { TEACHER } from './teacher';
import { WARM } from './warm';

export type VoiceId = 'plain' | 'blunt' | 'oldSchool' | 'numbers' | 'warm' | 'dry' | 'storyteller' | 'teacher' | 'salesman' | 'skeptic' | 'formal';
export const VOICE_IDS: readonly VoiceId[] = ['plain', 'blunt', 'oldSchool', 'numbers', 'warm', 'dry', 'storyteller', 'teacher', 'salesman', 'skeptic', 'formal'];
export const VOICE_LABEL: Record<VoiceId, string> = {
  plain: 'Plain', blunt: 'Blunt', oldSchool: 'Old school', numbers: 'By the numbers', warm: 'Warm', dry: 'Dry', storyteller: 'Storyteller', teacher: 'Teacher', salesman: 'Salesman', skeptic: 'Skeptic', formal: 'Formal',
};

export type StrengthTag = 'shot' | 'hands' | 'skating' | 'physical' | 'defence' | 'mind' | 'fitness' | 'size' | 'age' | 'league' | 'numbers' | 'reflex' | 'position' | 'glove' | 'poise';
export type ConcernTag = 'shot' | 'hands' | 'skating' | 'physical' | 'defence' | 'mind' | 'fitness' | 'small' | 'thin' | 'age' | 'league' | 'numbers' | 'reflex' | 'position' | 'glove' | 'poise' | 'attitude';
export const STRENGTH_LABEL: Record<StrengthTag, string> = {
  shot: 'Shot', hands: 'Hands', skating: 'Skating', physical: 'Strength', defence: 'Defence', mind: 'Hockey sense', fitness: 'Motor', size: 'Size', age: 'Young', league: 'Strong league', numbers: 'Production',
  reflex: 'Reflexes', position: 'Positioning', glove: 'Glove', poise: 'Poise',
};
export const CONCERN_LABEL: Record<ConcernTag, string> = {
  shot: 'Shot', hands: 'Hands', skating: 'Skating', physical: 'Strength', defence: 'Defence', mind: 'Decisions', fitness: 'Stamina', small: 'Size', thin: 'Weight', age: 'Older', league: 'Weak league', numbers: 'Production',
  reflex: 'Reflexes', position: 'Positioning', glove: 'Glove', poise: 'Nerves', attitude: 'Attitude',
};

export type Standing = 'top' | 'up' | 'sleeper' | 'down' | 'agree';
export type LeanKey = 'size' | 'skill' | 'numbers' | 'small' | 'home';
export type Tone = 'hedge' | 'even' | 'sure';

/** A voice's parts as written: each string is `text` or `prefix|text`. */
export type Bank = {
  /** 12 leads, each ends with ':' or ','. */
  open: readonly string[];
  /** 8 leads, each ends with ':' or ','. */
  turn: readonly string[];
  /** 6 clauses each. */
  strength: Record<StrengthTag, readonly string[]>;
  /** 5 clauses each. */
  worry: Record<ConcernTag, readonly string[]>;
  /** 8 each. */
  verdict: Record<Standing, readonly string[]>;
  /** 6, each holds {comp}. */
  comp: readonly string[];
  /** 3 each. */
  lean: Record<LeanKey, readonly string[]>;
  /** 6. */
  signoff: readonly string[];
};

export type Part = { text: string; need: Cond[]; tone: 'hedge' | 'sure' | null; keys: string[] };

const CONDS: readonly string[] = ['tall', 'tallest', 'short', 'light', 'heavy', 'F', 'D', 'C', 'W', 'G', 'S'];

/** Reads `prefix|text`: a condition, a tone or a finding key for each token of the prefix. */
export function parsePart(raw: string): Part {
  const bar = raw.indexOf('|');
  const part: Part = { text: bar < 0 ? raw : raw.slice(bar + 1), need: [], tone: null, keys: [] };
  if (bar < 0) return part;
  for (const token of raw.slice(0, bar).split(' ')) {
    if (token === '') continue;
    if (token === 'hedge' || token === 'sure') part.tone = token;
    else if (CONDS.includes(token)) part.need.push(token as Cond);
    else part.keys.push(token);
  }
  return part;
}

/** The voices that have a bank so far; one with none speaks in the plain voice. */
export const BANKS: Partial<Record<VoiceId, Bank>> = { plain: PLAIN, blunt: BLUNT, oldSchool: OLD_SCHOOL, numbers: NUMBERS, warm: WARM, dry: DRY, storyteller: STORYTELLER, teacher: TEACHER, salesman: SALESMAN, skeptic: SKEPTIC, formal: FORMAL };
export const bankOf = (voice: VoiceId): Bank => BANKS[voice] ?? PLAIN;

/** How each voice talks: what a writer of its bank writes to. */
export const GUIDE: Record<VoiceId, string> = {
  plain: 'Says what he saw in short everyday words, no colour.',
  blunt: 'Short, hard sentences. No softening, no hedging words, sometimes rude.',
  oldSchool: 'A hockey lifer: toughness, the corners, the room, how it was done before. Distrusts flash.',
  numbers: 'Talks in rates, counts and samples. Dry about anything he cannot measure.',
  warm: 'Fond of the kids he sees. Kind first, honest second, always finds the good.',
  dry: 'Understated and wry. Says less than he means, one eyebrow raised.',
  storyteller: 'Sets a small scene from the rink before he gets to the point.',
  teacher: 'Explains what a kid must learn, as steps. Patient, talks about habits.',
  salesman: 'Sells every player he likes. Big words, sure of himself, always closing.',
  skeptic: 'Starts from doubt. Has been burned before and says so.',
  formal: 'Careful, complete sentences. Measured, a little stiff, never slang.',
};

/** The slots a part may hold: his last name, height, junior team and league, this season's points and games, and the comp. */
export const SLOTS: readonly string[] = ['last', 'height', 'team', 'league', 'points', 'games', 'comp'];

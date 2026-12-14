/**
 * The tags a report shows (ids and labels), where the staff stands on a man against the board, how sure a scout sounds, and the parser of a piece of a scout's note. A piece is written
 * `text` or `prefix|text`: in the prefix, tokens separated by one space, a body condition (`tall`, `short`, `F`, `G`, ...) says it only of a man it is true of, `hedge` or `sure` says it
 * only for a scout of that tone, and `top` marks the strong way of saying it (said only of a strong finding in a man the staff rates high). `class` marks a strong piece that makes a
 * claim over the whole class or everyone he has seen ("best shot in this class", "fastest kid I've seen this year"): kept for a real standout. `night` marks a piece that is itself about
 * a night he watched ("nobody caught him the night I was there"): a note with one tells no other night. `strong` marks a push of the stronger half of its list (the one a scout who
 * has grown surer reaches for). Any other token is an error.
 */
import type { Cond } from './report-words';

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
export type Tone = 'hedge' | 'even' | 'sure';

/** `wide`, `night` and `strong` are set only when marked (`class`, `night`, `strong`). */
export type Part = { text: string; need: Cond[]; tone: 'hedge' | 'sure' | null; top: boolean; wide?: true; night?: true; strong?: true };

const CONDS: readonly string[] = ['tall', 'tallest', 'short', 'light', 'heavy', 'F', 'D', 'C', 'W', 'G', 'S'];

/** A bank line `prefix|text` split: the tokens of its prefix (none without one) and its text. Every bank's lines are read through this. */
export function splitPrefix(raw: string): { tokens: string[]; text: string } {
  const bar = raw.indexOf('|');
  return bar < 0 ? { tokens: [], text: raw } : { tokens: raw.slice(0, bar).split(' ').filter((t) => t !== ''), text: raw.slice(bar + 1) };
}

/** Reads `prefix|text`: a condition, a tone or `top` for each token of the prefix; any other token throws. */
export function parsePart(raw: string): Part {
  const { tokens, text } = splitPrefix(raw);
  const part: Part = { text, need: [], tone: null, top: false };
  for (const token of tokens) {
    if (token === 'hedge' || token === 'sure') part.tone = token;
    else if (token === 'top') part.top = true;
    else if (token === 'class') part.wide = true;
    else if (token === 'night') part.night = true;
    else if (token === 'strong') part.strong = true;
    else if (CONDS.includes(token)) part.need.push(token as Cond);
    else throw new Error(`Unknown token "${token}" in "${raw}"`);
  }
  return part;
}

/** The slots a piece or a sentence may hold: his last name, height, junior team and league, this season's points and games, the comp, the public board's rank and ours. */
export const SLOTS: readonly string[] = ['last', 'height', 'team', 'league', 'points', 'games', 'comp', 'board', 'ours'];

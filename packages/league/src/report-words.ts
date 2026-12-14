/**
 * What the report code still reads of the words: the conditions on a man's body (`Cond`, `Body`, `fits`) that the voice banks and the catalogue use, the words of a character
 * (`CHARACTER_WORDS`), the subject of each fact (`SUBJECT`) and the findings that cannot sit in one report (`CLASH`). The scouts' pieces of talk live in `scout-bits.ts`.
 */
export type Cond = 'tall' | 'tallest' | 'short' | 'light' | 'heavy' | 'F' | 'D' | 'C' | 'W' | 'G' | 'S';
export type Body = { height: number; weight: number; position: string };

/** Whether a man of this body satisfies every condition. */
export function fits(need: readonly Cond[], body: Body): boolean {
  const pos = body.position;
  return need.every((c) => {
    switch (c) {
      case 'tall': return body.height >= 74;
      case 'tallest': return body.height >= 77;
      case 'short': return body.height <= 71;
      case 'light': return body.weight <= 180;
      case 'heavy': return body.weight >= 195;
      case 'F': return pos === 'C' || pos === 'LW' || pos === 'RW';
      case 'D': return pos === 'LD' || pos === 'RD';
      case 'C': return pos === 'C';
      case 'W': return pos === 'LW' || pos === 'RW';
      case 'G': return pos === 'G';
      case 'S': return pos !== 'G';
    }
  });
}

/** The words of a character line. */
export const CHARACTER_WORDS = {
  work: { up: 'Driven', down: 'Casual', mid: 'Steady', lazy: 'Lazy' }, timing: { up: 'Early developer', down: 'Slow to develop', mid: 'On time' }, bloom: 'Late bloomer', none: 'Neither here nor there',
  person: {
    lead: 'Leader', loyal: 'Loyal', disloyal: 'Looks out for himself', ego: 'Egotistical', humble: 'Humble', room: 'Loved in the room', trouble: 'Trouble in the room',
    heart: 'Heart on his sleeve', keel: 'Even keel', quiet: 'Quiet', vocal: 'Vocal', dog: 'Dog on a bone',
  },
} as const;

/** The subject of a fact: a report shows one fact of each subject, and two of different subjects together. */
export const SUBJECT: Record<string, string> = { big: 'size', small: 'size', thin: 'size', young: 'age', old: 'age', strongLeague: 'league', weakLeague: 'league', producer: 'numbers', light: 'numbers' };

/**
 * Findings that cannot sit in one report (a like and a worry that read opposite, a body fact against a body like, a character word against a like): when both are found the weaker is dropped
 * (`findingsOf`). `dog` (Dog on a bone), `work+` (Driven), and the likes `compete` (competes) and `motor` (never tires) against `work-` / `lazy` (Casual, Lazy) are the character ones; every key is a finding's key.
 */
export const CLASH: readonly (readonly [string, string])[] = [
  ['strong', 'thin'], ['big', 'thin'], ['old', 'late'], ['old', 'bloom'], ['old', 'young'], ['selfFirst', 'humble'], ['pest', 'disciplined'], ['lovedInRoom', 'trouble'], ['sticksUp', 'trouble'],
  ['notTeam', 'room'], ['notTeam', 'lovedInRoom'], ['notTeam', 'sticksUp'], ['hotHead', 'keel'], ['hotHead', 'disciplined'], ['dog', 'lazy'], ['dog', 'work-'], ['dog', 'needsPush'], ['work+', 'lazy'], ['work+', 'work-'],
  ['compete', 'lazy'], ['compete', 'work-'], ['motor', 'lazy'], ['motor', 'work-'], ['early', 'late'], ['loyal', 'disloyal'], ['sticksUp', 'ego'], ['sticksUp', 'disloyal'], ['lovedInRoom', 'ego'], ['lovedInRoom', 'disloyal'], ['ego', 'humble'], ['room', 'trouble'], ['heart', 'keel'], ['quiet', 'vocal'],
];

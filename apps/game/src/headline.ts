/** The newspaper's words: what the AI is asked for and what is let onto the page. Whatever is not backed by the story's facts is refused and the plain headline stays. */
import type { Sample } from './ai-voice';

const NUMBERS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, twice: 2, pair: 2, hat: 3,
};

export function headlinePrompt(paper: string, facts: readonly string[], recent: readonly string[], lead: boolean): string {
  return [
    `You write headlines for the hockey page of the ${paper} newspaper.`,
    `Write the headline for this story${lead ? ', and under it one sentence that tells the reader something the headline did not' : ''}. Say it the way a good local paper would: plain words, sentence case, the one thing that matters about it.`,
    `The headline is under 60 characters${lead ? ' and the sentence under 130' : ''}. No quotation marks, no colon, no exclamation mark, no puns on names.`,
    'Everything you say has to be in the facts. Do not add a cause, a feeling, a quote or anything that happened before.',
    `Answer with the headline${lead ? ' on one line and the sentence on the next' : ' alone'}, nothing else.`,
    ...(recent.length ? [`Headlines you wrote lately, so you do not write the same one again: ${recent.join(' / ')}`] : []),
    `Facts: ${facts.join(' ')}`,
  ].join('\n');
}

const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
const wordsIn = (s: string): string[] => plain(s).split(/[^a-z0-9']+/).map((w) => w.replace(/'s?$/, '').replace(/^'/, '')).filter(Boolean);
const numbersIn = (s: string): number[] => plain(s).split(/[^a-z0-9]+/).flatMap((w) => (/^\d+(st|nd|rd|th)?$/.test(w) ? [parseInt(w, 10)] : NUMBERS[w] !== undefined ? [NUMBERS[w]!] : []));

/** Whether a line says only what the facts hold: every number, and every name (a capital inside a sentence). */
export function backed(text: string, facts: readonly string[]): boolean {
  const all = facts.join(' ');
  const known = new Set(wordsIn(all)), counts = new Set(numbersIn(all));
  if (numbersIn(text).some((n) => !counts.has(n))) return false;
  return text.split(/(?<=[.?!])\s+/).every((s) => s.split(/\s+/).slice(1).every((w) => {
    const bare = w.replace(/^[^\p{L}]+/u, '');
    return !/^\p{Lu}/u.test(bare) || wordsIn(bare).every((x) => known.has(x));
  }));
}

export function readHeadline(raw: string, facts: readonly string[], lead: boolean): { head: string; deck: string } | null {
  const [one = '', two = ''] = raw.split('\n').map((l) => l.replace(/^[#*\s"\u201c]+|["*\s\u201d]+$/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const head = one.replace(/\.$/, '');
  if (head.length < 8 || head.length > 80 || /[<>{}:!"\u201c\u201d]|\bclubs?\b/i.test(head) || !backed(head, facts)) return null;
  const deck = lead && two.length >= 10 && two.length <= 170 && !/[<>{}!"\u201c\u201d]|\bclubs?\b/i.test(two) && backed(two, facts) ? two : '';
  return { head, deck };
}

/** One story's words, checked twice: by the rules above, then read against the facts. Null leaves the plain headline. */
export async function writeHeadline(sample: Sample, ask: { prompt: string; facts: string[] }, lead: boolean): Promise<{ head: string; deck: string } | null> {
  const got = await sample(ask.prompt, { modelTier: 'default' });
  if (got.truncated) return null;
  const words = readHeadline(got.text, ask.facts, lead);
  if (words === null) return null;
  const check = await sample([
    'Is every claim in this newspaper item supported by the facts? The right team won, the right person did it, and nothing was added.',
    'Answer YES or NO only.',
    JSON.stringify({ facts: ask.facts, item: [words.head, words.deck].filter(Boolean).join('. ') }),
  ].join('\n'), { modelTier: 'quick' });
  return /^yes\b/i.test(check.text.trim()) ? words : null;
}

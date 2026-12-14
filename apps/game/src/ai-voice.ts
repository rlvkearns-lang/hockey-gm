/**
 * The AI's note, page side: asks Claude through the page host's `sample` capability for what one scout says about a man. What comes back is untrusted text: it is cleaned
 * here (the league's `clean`, the one function) and the page only ever sets it as text, never as markup. The prompt is built from the report's facts only (the worker builds it).
 */
import { SAID_MAX, clean, type Feeling, type Report, type Tone } from '@hockey/league';

export { SAID_MAX, clean };

export type Sample = (input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex' }) => Promise<{ text: string; truncated: boolean }>;
type Host = { use?: (name: string) => Promise<unknown> };

/** The host's `sample` function; null when the page has no host, no such capability, or asking for it throws. */
export async function sampleOf(): Promise<Sample | null> {
  try {
    const host = (globalThis as { claude?: Host }).claude;
    if (host === undefined || host === null || typeof host.use !== 'function') return null;
    const s = await host.use('sample');
    return typeof s === 'function' ? (s as Sample) : null;
  } catch { return null; }
}

const TONE: Record<Tone, string> = { hedge: 'You are careful and hedge.', sure: 'You are certain and never hedge.', even: '' };
const COUNT = { 1: 'Two', 2: 'Three', 3: 'Four' } as const;
const LEAN: Record<Feeling, string> = {
  must: 'You want your team to draft him and you would not wait: say so.',
  for: 'You have him higher than the public lists and would take him ahead of where they have him.',
  fine: 'You have him about where the public lists do.',
  against: 'You have him lower than the public lists and would let another team take him there.',
  bust: 'The public lists have him high and you do not believe it: you would not spend that pick on him.',
};
const STANDOUT = 'One thing about him is special and it is why he is where he is: dwell on it, in your own words, the way you would if you had seen it yourself.';

export type Facts = {
  last: string; goalie: boolean; facts: NonNullable<Report['facts']>; character: string[]; ours: number; board: number; feeling: Feeling; talk: 1 | 2 | 3; tone: Tone;
};

/** What Claude is asked: the frame, then the scout's notes as lines (a part that is not there has no line). */
export function promptFor(f: Facts): string {
  const x = f.facts;
  const head = [
    'You are a hockey scout on the phone with your general manager about a draft prospect.',
    "He has the player's card open: he can already see the name, size, position, team and the list of strengths and concerns, so do not read them back to him.",
    'Talk to him the way you would about a kid you have watched and have a feeling about.',
    `${COUNT[f.talk]} short sentences at most, under 300 characters, plain text, no quotation marks, no lists.`,
    'Talk about what stays with you; you do not have to cover everything, and you do not have to use every note below.',
    ...(x.standout === null ? [] : [STANDOUT]),
    LEAN[f.feeling],
    'If it comes naturally you can bring up a night you watched him, what you would do with the pick, how sure you are, or a colleague who sees him differently; none of that is required.',
    'Do not talk about yourself or how you scout.',
    ...(TONE[f.tone] === '' ? [] : [TONE[f.tone]]),
    'Everything you say about him must come from your notes below: add nothing that is not there, invent no numbers and no games.',
    `Call him ${f.last} or he.`,
    'Name no other real person except the comparison.',
    'Say team, not club.',
  ].join(' ');
  const saw = x.saw.map((s) => `${s.date}, ${s.away ? 'at' : 'against'} ${s.opponent}: ${s.did}`).join('; ');
  const lines = [
    x.standout === null ? null : `What stands out above everything: ${x.standout}`,
    x.decides.length === 0 ? null : `What decides it for you: ${x.decides.join('; ')}`,
    x.other.length === 0 ? null : `On the other side: ${x.other.join('; ')}`,
    saw === '' ? null : `Nights you watched him: ${saw}`,
    x.seen <= 0 ? null : `Times you have seen him: ${x.seen}`,
    x.season === null ? null : `His season: ${x.season}`,
    x.becomes === null ? null : `What you think he becomes: ${x.becomes}`,
    x.comp === null ? null : `Reminds you of: ${x.comp}`,
    f.character.length === 0 ? null : `Character: ${f.character.join(', ')}`,
    `Your list: ${f.ours}, round ${x.rounds.ours}`,
    `Public lists: ${f.board}, round ${x.rounds.board}`,
    `How sure you are: ${x.sure}`,
    x.colleague === null ? null : `A colleague: ${x.colleague.name} has him ${x.colleague.side} than you do`,
  ].filter((l): l is string => l !== null);
  return [head, 'Your notes:', ...lines].join('\n');
}

/** One request: an answer (cleaned), a refusal by the viewer, or null (nothing usable). Never throws. */
export async function askScout(sample: Sample, prompt: string): Promise<{ text: string } | { refused: true } | null> {
  try {
    const r = await sample(prompt, { modelTier: 'default' });
    const text = typeof r?.text === 'string' ? clean(r.text) : '';
    return text === '' ? null : { text };
  } catch (e) {
    return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'not_granted' ? { refused: true } : null;
  }
}

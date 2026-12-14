/**
 * The optional AI voice, page side: asks Claude through the page host's `sample` capability for one scout's paragraph. What comes back is untrusted text: it is cleaned
 * here (the league's `clean`, the one function) and the page only ever sets it as text, never as markup. The prompt is built from the report's facts only (the worker builds it).
 */
import { GUIDE, SAID_MAX, clean, type Standing, type Tone, type VoiceId } from '@hockey/league';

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

const STANDING: Record<Standing, string> = {
  top: 'top of the class on every list',
  up: 'our staff has him clearly higher than the public lists',
  sleeper: 'a late name the public lists are missing',
  down: 'our staff has him clearly lower than the public lists',
  agree: 'about where the public lists have him',
};
const TONE: Record<Tone, string> = { hedge: 'You are careful and hedge.', sure: 'You are certain and never hedge.', even: '' };

export type Facts = {
  name: string; position: string; height: string; team: string; league: string; type: string | null;
  strengths: string[]; concerns: string[]; character: string[]; comp: string | null; standing: Standing | null;
  voice: VoiceId; talk: 1 | 2 | 3; tone: Tone;
};

/** What Claude is asked: the frame, then the facts as lines (a fact that is not known has no line). */
export function promptFor(f: Facts): string {
  const head = [
    `You are a hockey scout writing one short note to your general manager about a draft prospect. Voice: ${GUIDE[f.voice]}`,
    `Write ${f.talk} ${f.talk === 1 ? 'sentence' : 'sentences'}, under 300 characters, plain text only, no quotation marks, no lists.`,
    ...(TONE[f.tone] === '' ? [] : [TONE[f.tone]]),
    'Use only the facts below. Do not invent numbers. Name no real person except the comparison given. Say team, never club.',
  ].join(' ');
  const lines = [
    `Prospect: ${f.name}, ${f.height}`,
    `Position: ${f.position}`,
    `Plays for: ${f.team} (${f.league})`,
    f.type === null ? null : `Type: ${f.type}`,
    f.strengths.length === 0 ? null : `Strengths: ${f.strengths.join(', ')}`,
    f.concerns.length === 0 ? null : `Concerns: ${f.concerns.join(', ')}`,
    f.character.length === 0 ? null : `Character: ${f.character.join(', ')}`,
    f.comp === null ? null : `Reminds him of: ${f.comp}`,
    f.standing === null ? null : `Where he stands: ${STANDING[f.standing]}`,
  ].filter((x): x is string => x !== null);
  return [head, ...lines].join('\n');
}

/** One request: an answer (cleaned), a refusal by the viewer, or null (nothing usable). Never throws. */
export async function askScout(sample: Sample, prompt: string): Promise<{ text: string } | { refused: true } | null> {
  try {
    const r = await sample(prompt, { modelTier: 'quick' });
    const text = typeof r?.text === 'string' ? clean(r.text) : '';
    return text === '' ? null : { text };
  } catch (e) {
    return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'not_granted' ? { refused: true } : null;
  }
}

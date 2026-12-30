/**
 * What the AI voice wrote, kept in `LeagueState.voice` (never read by play: a state without it plays, hashes and saves as before). There is no setting: it is always on. An old
 * save's `voice.ai` is ignored. Whatever the AI wrote is untrusted text: `keepSaid` stores it only after `clean` (one line, at most `SAID_MAX` characters).
 */
import type { Report } from './report';
import type { LeagueState } from './types';

export const SAID_MAX = 400;

// Keep contractions together and stop at sentence boundaries. A change
// of punctuation or a new ending can still leave a long phrase intact.
function sentences(text: string): string[][] {
  return text.toLowerCase().replace(/['’]/g, '').split(/[.?!]["”)]*\s+/)
    .map(s => s.match(/[\p{L}\p{N}]+/gu) ?? []);
}

function* phrases(words: string[]) {
  const size = 9;
  for (let i = 0; i + size <= words.length; i++) yield words.slice(i, i + size).join(' ');
}

/** Index only the proposed reply. Compare locally, without giving one
 * speaker another person's words. Short expressions can recur. */
export function repeatsReply(reply: string): (previous: string) => boolean {
  const parts = new Set<string>(), runs = new Set<string>();
  let whole = '';
  for (const words of sentences(reply)) {
    const part = words.join('');
    whole += part;
    if (part.length >= 25) parts.add(part);
    for (const phrase of phrases(words)) runs.add(phrase);
  }
  return previous => {
    let answer = '';
    for (const words of sentences(previous)) {
      const part = words.join('');
      if (parts.has(part)) return true;
      answer += part;
      if (runs.size) for (const phrase of phrases(words)) if (runs.has(phrase)) return true;
    }
    return whole === answer;
  };
}

/** One line, trimmed, at most `SAID_MAX` characters; a longer text is cut at its last sentence end when it has one. */
export function clean(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  if (one.length <= SAID_MAX) return one;
  const cut = one.slice(0, SAID_MAX);
  const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  return (end >= 0 ? cut.slice(0, end + 1) : cut).trim();
}

/**
 * The state of knowledge a note is written for: the scout, how he feels, the tags, the character words and the dates of the nights he would tell (so a new watched game asks again).
 * A text written for another key (an older version's key among them) is stale.
 */
export function saidKey(rep: Report): string {
  return [
    rep.said?.by ?? '', rep.said?.feeling ?? '', rep.strengths.map((x) => x.tag).join(','), rep.concerns.map((x) => x.tag).join(','), rep.character?.words.join(',') ?? '',
    (rep.facts?.saw ?? []).map((x) => x.date).join(','),
  ].join('|');
}

/** Keeps what the AI wrote for a prospect (cleaned); the same state comes back for an unknown prospect or an empty text. */
export function keepSaid(st: LeagueState, prospectId: string, k: string, text: string): LeagueState {
  const t = clean(text);
  if (t === '' || !(st.prospects ?? []).some((p) => p.id === prospectId)) return st;
  return { ...st, voice: { ...st.voice, said: { ...st.voice?.said, [prospectId]: { k, text: t } } } };
}

/** What the AI wrote for a prospect, only when it was written for this `k`. */
export function saidFor(st: LeagueState, prospectId: string, k: string): string | null {
  const s = st.voice?.said?.[prospectId];
  return s !== undefined && s.k === k ? s.text : null;
}

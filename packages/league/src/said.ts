/**
 * The optional AI voice: whether it is on and what it wrote, kept in `LeagueState.voice` (never read by play: a state without it plays, hashes and saves as before). Whatever the AI
 * wrote is untrusted text: `keepSaid` stores it only after `clean` (one line, at most `SAID_MAX` characters).
 */
import type { Report } from './report';
import type { LeagueState } from './types';

export const SAID_MAX = 400;

/** One line, trimmed, at most `SAID_MAX` characters; a longer text is cut at its last sentence end when it has one. */
export function clean(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  if (one.length <= SAID_MAX) return one;
  const cut = one.slice(0, SAID_MAX);
  const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  return (end >= 0 ? cut.slice(0, end + 1) : cut).trim();
}

/** The AI voice on or off (a new state). Turning it off keeps what was written. */
export function setAiVoices(st: LeagueState, on: boolean): LeagueState {
  if (on) return { ...st, voice: { ...st.voice, ai: true } };
  if (st.voice === undefined) return st;
  const { ai: _ai, ...rest } = st.voice;
  const { voice: _v, ...without } = st;
  return Object.keys(rest).length === 0 ? without : { ...without, voice: rest };
}

/** The state of knowledge a paragraph is written for: the scout, his voice, the tags, where he stands, the comp and the character words. A paragraph written for another key is stale. */
export function saidKey(rep: Report): string {
  return [
    rep.said?.by ?? '', rep.said?.voice ?? '', rep.strengths.map((x) => x.tag).join(','), rep.concerns.map((x) => x.tag).join(','),
    rep.standing ?? '', rep.comp?.name ?? '', rep.character?.words.join(',') ?? '',
  ].join(';');
}

/** Keeps what the AI wrote for a prospect (cleaned); the same state comes back for an unknown prospect, an empty text or when the setting is off. */
export function keepSaid(st: LeagueState, prospectId: string, k: string, text: string): LeagueState {
  const t = clean(text);
  if (st.voice?.ai !== true || t === '' || !(st.prospects ?? []).some((p) => p.id === prospectId)) return st;
  return { ...st, voice: { ...st.voice, said: { ...st.voice.said, [prospectId]: { k, text: t } } } };
}

/** What the AI wrote for a prospect, only when it was written for this `k`. */
export function saidFor(st: LeagueState, prospectId: string, k: string): string | null {
  const s = st.voice?.said?.[prospectId];
  return s !== undefined && s.k === k ? s.text : null;
}

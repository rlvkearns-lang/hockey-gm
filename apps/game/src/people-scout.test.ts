import { afterEach, expect, it, vi } from 'vitest';
import type { InterviewVoice } from '@hockey/league';
import { forgetAsked, type Sample } from './ai-voice';
import { speak, withVoiceTime, type PrivateLine } from './people-voice';

afterEach(() => { vi.unstubAllGlobals(); forgetAsked(); });

const opening = {
  question: 'Where do you want to meet their winger?',
  reply: 'I want to close on him before he gets to our blue line.',
};
const interview: InterviewVoice['facts'] = {
  speaker: { name: 'Pat Bell', position: 'LD', shoots: 'left', team: 'Regina', league: 'WHL' },
  disposition: { inConversation: 'speaks plainly', underPressure: 'looks for the next job', priority: 'helping a teammate' },
  subject: 'his gap control', approach: 'closing with his reach', question: 'What if he has a step on you?',
  followUp: true, games: [], history: [{ date: '2026-12-14', ...opening }],
};
const player: PrivateLine['context'] = {
  event: 'promise-broken', speaker: interview.speaker.name, date: '2027-12-10', intent: 'Ask what changed', manner: [],
  facts: { promised: 6, dressed: 3, games: 10 }, draftConversation: opening,
  history: [{ date: '2027-11-10', from: 'GM', text: 'I’ll play you in at least six of our next ten.' }],
};
const coach: PrivateLine['context'] = {
  event: 'coachRequest', speaker: 'Head coach', date: '2027-11-11', intent: 'Decline the change', manner: [],
  facts: { player: interview.speaker.name, incumbent: 'Phil Lake', accepted: false }, history: [],
};

function approvingHost(line: string) {
  const sample = vi.fn<Sample>(async (_, opts) => ({
    text: opts?.modelTier === 'quick' ? 'YES' : line, truncated: false,
  }));
  vi.stubGlobal('claude', { use: async () => sample });
  return sample;
}

type Case = [string, Parameters<typeof speak>[0]];

it.each([
  ['Your scout told me to back off.', interview],
  ['You sent a scout to watch me.', interview],
  ['Your scout was in the stands.', interview],
  ['I read your scouting report.', player],
  ['Your scout said I was ready.', player],
  ['Your scouts think he’s ready.', coach],
  ['The scouting report says he can handle the rush.', coach],
] satisfies Case[])('rejects an invented scouting claim before review — %s', async (line, context) => {
  const sample = approvingHost(line);
  expect(await withVoiceTime(signal => speak(context, signal))).toBeUndefined();
  expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default']);
});

it.each([
  ['I’d give him the outside and keep my stick in the passing lane.', interview],
  ['If you sent a scout, what would you want him to watch?', interview],
  ['If a scout watched me, what would he look for?', interview],
  ['What did your scouts say about my gap?', interview],
  ['Can we go over my shifts? I want to know what changed.', player],
  ['I think Bell can handle the rush. I’m keeping Lake in tonight.', coach],
] satisfies Case[])('allows an independent opinion or question after review — %s', async (line, context) => {
  const sample = approvingHost(line);
  expect(await withVoiceTime(signal => speak(context, signal))).toBe(line);
  expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'quick']);
});

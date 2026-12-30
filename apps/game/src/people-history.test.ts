import { afterEach, expect, it, vi } from 'vitest';
import type { InterviewVoice } from '@hockey/league';
import { forgetAsked, WRITING_MS, type Sample } from './ai-voice';
import { speak, withVoiceTime, type PrivateLine } from './people-voice';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); forgetAsked(); });

const opening = {
  question: 'Where do you look first when they rim it around?',
  reply: 'I check for my centre coming back low.',
};
const followup = {
  question: 'What if their winger takes away the middle?',
  reply: 'I’ll go up the wall if he gives me room.',
};
const interview: InterviewVoice['facts'] = {
  speaker: { name: 'Pat Bell', position: 'LD', shoots: 'left', team: 'Regina', league: 'WHL' },
  disposition: { inConversation: 'speaks plainly', underPressure: 'looks for the next job', priority: 'helping a teammate' },
  subject: 'his first pass', approach: 'look for his centre', question: followup.question,
  followUp: true, games: [], history: [{ date: '2026-12-14', ...opening }],
};
const role: PrivateLine['context'] = {
  event: 'promise-broken', speaker: 'Pat Bell', date: '2027-12-10', intent: 'Ask what changed', manner: [],
  facts: { promised: 6, dressed: 3, games: 10 },
  history: [
    { date: '2027-11-10', from: 'GM', text: 'I’ll play you in at least six of our next ten.' },
    { date: '2027-11-10', from: 'you', text: 'I’ll need a few nights in a row for that. Why?' },
  ],
  draftConversation: { opening, ...followup },
};
const copy = "I'll need a few nights in a row for that! Was it my skating?";
const fresh = 'I only dressed three times. Why?';

function host(...outputs: string[]) {
  const sample = vi.fn<Sample>(async () => ({ text: outputs.shift() ?? '', truncated: false }));
  vi.stubGlobal('claude', { use: async () => sample });
  return sample;
}

it.each([
  ['an offline answer', copy],
  ['the GM’s promise', "I'll play you in at least six of our next ten?"],
  ['the opening draft question', opening.question],
  ['the opening draft answer', opening.reply],
  ['the follow-up draft question', followup.question],
  ['the follow-up draft answer', followup.reply],
])('rewrites a copy of %s before review and permits a shared short question', async (_, line) => {
  const sample = host(line, fresh, 'YES');
  expect(await withVoiceTime(signal => speak(role, signal))).toBe(fresh);
  expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default', 'quick']);
  const [first, retry, review] = sample.mock.calls.map(([prompt]) => JSON.parse(prompt.split('\n').at(-1)!));
  expect(first).toEqual(role);
  expect(retry).toEqual(first);
  expect(review).toEqual({ record: first, line: fresh });
  expect(sample.mock.calls[1]![0]).not.toContain('Was it my skating?');
});

it.each([opening.question, opening.reply, followup.question])('catches a copied interview line before review — %s', async line => {
  const answer = 'I’d turn back and look for my partner.';
  const sample = host(line.toUpperCase(), answer, 'YES');
  expect(await withVoiceTime(signal => speak(interview, signal))).toBe(answer);
  expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default', 'quick']);
});

it('stops after a second copy and requires approval of a fresh answer', async () => {
  const twice = host(copy, opening.reply, 'YES');
  expect(await withVoiceTime(signal => speak(role, signal))).toBeUndefined();
  expect(twice.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default']);
  const refused = host(copy, fresh, 'NO');
  expect(await withVoiceTime(signal => speak(role, signal))).toBeUndefined();
  expect(refused.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default', 'quick']);
});

it('uses the original deadline and never reviews a late rewrite', async () => {
  vi.useFakeTimers();
  const sample = host('YES');
  const delayed = (text: string, ms: number): Sample => async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
    return { text, truncated: false };
  };
  sample.mockImplementationOnce(delayed(copy, WRITING_MS - 1)).mockImplementationOnce(delayed(fresh, 2));
  const pending = withVoiceTime(signal => speak(role, signal));
  await vi.advanceTimersByTimeAsync(WRITING_MS - 1);
  expect(sample).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  expect(sample).toHaveBeenCalledTimes(2);
});

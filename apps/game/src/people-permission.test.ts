import { afterEach, expect, it, vi } from 'vitest';
import { forgetAsked, isRefused, type Sample } from './ai-voice';
import { canSpeak, speak, type PrivateLine } from './people-voice';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); forgetAsked(); });

const record = (speaker: string): PrivateLine['context'] => ({
  speaker, date: '2027-10-25', manner: [], history: [], event: 'promise-broken',
  facts: { dressed: 3, promised: 6, games: 10 }, intent: 'Ask what changed',
});

it.each(['writing', 'checking'])('honours a late denial even with another reply still %s', async stage => {
  vi.useFakeTimers();
  const first = new AbortController(), other = new AbortController();
  const draft = { text: 'What changed after my third game?', truncated: false };
  let deny!: (reason: unknown) => void;
  let finish!: (result: typeof draft) => void;
  const sample = vi.fn<Sample>().mockImplementationOnce(() => new Promise((_, reject) => { deny = reject; }));
  if (stage === 'checking') sample.mockResolvedValueOnce(draft);
  sample.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const use = vi.fn(async () => sample);
  const availability = vi.fn(async () => 'available');
  vi.stubGlobal('claude', { use });
  vi.stubGlobal('LanguageModel', { availability });

  const abandoned = speak(record('Pat'), first.signal);
  await vi.advanceTimersByTimeAsync(0);
  first.abort(); // The host can still answer after a timeout or career change.
  const inFlight = speak(record('Lee'), other.signal);
  await vi.advanceTimersByTimeAsync(0);
  deny({ code: 'not_granted' });
  await abandoned;
  finish(stage === 'checking' ? { text: 'YES', truncated: false } : draft);
  expect(await inFlight).toBeUndefined();
  expect(isRefused()).toBe(true);
  expect(canSpeak()).toBe(false);
  expect(await speak(record('Sam'), other.signal)).toBeUndefined();
  expect(sample).toHaveBeenCalledTimes(stage === 'checking' ? 3 : 2);
  expect(use).toHaveBeenCalledTimes(2);
  expect(availability).not.toHaveBeenCalled();
});

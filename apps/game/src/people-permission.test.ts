import { afterEach, expect, it, vi } from 'vitest';
import { askScout, forgetAsked, isRefused, type Sample } from './ai-voice';
import { canSpeak, speak, type PrivateLine } from './people-voice';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); forgetAsked(); });

const record = (speaker: string): PrivateLine['context'] => ({
  speaker, date: '2027-10-25', manner: [], history: [], event: 'promise-broken',
  facts: { dressed: 3, promised: 6, games: 10 }, intent: 'Ask what changed',
});

it.each(['access', 'writing', 'local'])('does not switch providers after a browser denial during %s', async stage => {
  const denied = new DOMException('Permission denied', 'NotAllowedError');
  const sample = vi.fn<Sample>().mockRejectedValue(denied);
  const use = vi.fn(async () => {
    if (stage === 'access') throw denied;
    return sample;
  });
  const availability = vi.fn(async () => 'available');
  const create = vi.fn(async () => { throw denied; });
  if (stage !== 'local') vi.stubGlobal('claude', { use });
  vi.stubGlobal('LanguageModel', { availability, create });
  const signal = new AbortController().signal;
  expect(await speak(record('Pat'), signal)).toBeUndefined();
  expect(isRefused()).toBe(true);
  expect(await speak(record('Lee'), signal)).toBeUndefined();
  expect(use).toHaveBeenCalledTimes(stage === 'local' ? 0 : 1);
  expect(sample).toHaveBeenCalledTimes(stage === 'writing' ? 1 : 0);
  expect(availability).toHaveBeenCalledTimes(stage === 'local' ? 1 : 0);
  expect(create).toHaveBeenCalledTimes(stage === 'local' ? 1 : 0);
});

it('distinguishes a scout permission denial from a cancelled request', async () => {
  const fail = (name: string) => askScout(async () => { throw new DOMException('', name); }, 'Scout');
  expect(await fail('AbortError')).toBeNull();
  expect(await fail('NotAllowedError')).toEqual({ refused: true });
});

it('discards a pending scout answer and leaves queued notes unsent after a private refusal', async () => {
  let finish!: (reply: { text: string; truncated: boolean }) => void;
  const scout = vi.fn<Sample>().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = askScout(scout, 'First viewing');
  vi.stubGlobal('claude', { use: async () => async () => { throw { code: 'not_granted' }; } });
  expect(await speak(record('Pat'), new AbortController().signal)).toBeUndefined();
  expect(isRefused()).toBe(true);
  finish({ text: 'He took the middle away.', truncated: false });
  expect(await pending).toEqual({ refused: true });
  expect(await askScout(scout, 'Second viewing')).toEqual({ refused: true });
  expect(scout).toHaveBeenCalledTimes(1);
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

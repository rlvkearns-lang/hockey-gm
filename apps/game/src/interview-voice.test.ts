import { afterEach, expect, it, vi } from 'vitest';
import { forgetAsked, interviewDelivery, isRefused } from './ai-voice';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); forgetAsked(); });

it('keeps the offline read unless the voice chooses a supplied delivery', async () => {
  const lines = ['Play it off the glass.', 'Off the glass.'];
  let text = '2';
  const sample = vi.fn(async () => ({ text }));
  vi.stubGlobal('claude', { use: async () => sample });
  expect(await interviewDelivery(lines)).toBe(1);
  text = 'Free text from the host';
  expect(await interviewDelivery(lines)).toBe(0);
  text = '3';
  expect(await interviewDelivery(lines)).toBe(0);
  sample.mockRejectedValueOnce({ code: 'not_granted' });
  expect(await interviewDelivery(lines)).toBe(0);
  expect(isRefused()).toBe(true);
  expect(await interviewDelivery(lines)).toBe(0);
  expect(sample).toHaveBeenCalledTimes(4);
});

it('does not leave a question hanging on an unavailable host', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('claude', { use: () => new Promise(() => {}) });
  const choice = interviewDelivery(['Hold the post.', 'I’d hold the post.']);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await choice).toBe(0);
});

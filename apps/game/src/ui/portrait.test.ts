/** A man's face: from the file beside the page when the build has one, asked for once; else the league's own address. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const flush = () => new Promise((r) => setTimeout(r, 0));
const load = async (beside: boolean) => { vi.stubGlobal('__NHL_FACES__', beside); vi.resetModules(); return (await import('./portrait')).putHeadshot; };
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ 8478402: 'AAAA' }) }))); });
afterEach(() => { vi.unstubAllGlobals(); });

it('takes the faces from the file beside the page, asked for once, and a man not in it from the league', async () => {
  const put = await load(true), a = new Image(), b = new Image();
  put(a, 8478402); put(b, 1);
  await flush();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(a.src).toBe('data:image/webp;base64,AAAA');
  expect(b.src).toBe('https://assets.nhle.com/mugs/nhl/latest/1.png');
});

it('uses the league\'s address when the file does not come, and asks again the next time', async () => {
  const put = await load(true), a = new Image(), b = new Image();
  vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
  put(a, 8478402);
  await flush();
  expect(a.src).toContain('assets.nhle.com');
  put(b, 8478402);
  await flush();
  expect(b.src).toBe('data:image/webp;base64,AAAA');
});

it('a build without the file asks for nothing beside the page', async () => {
  const put = await load(false), a = new Image();
  put(a, 8478402);
  expect(a.src).toContain('assets.nhle.com');
  expect(fetch).not.toHaveBeenCalled();
});

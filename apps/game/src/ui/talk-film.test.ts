import { afterEach, expect, it, vi } from 'vitest';
import type { Summary } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { talkPage } from './talk';

vi.mock('../store', () => ({ autosave: vi.fn() }));

const offer = { key: 'pair-1', label: 'Ask the veteran about film', veteran: 'senior/7' };

async function conversation(who = 'player:young-1', filmOffer: typeof offer | null = offer) {
  const root = document.createElement('div');
  document.body.append(root);
  const before = { userClub: 'VAN', unread: 0 } as Summary;
  const after = { ...before, unread: 1 };
  const askFilm = vi.fn(async () => after);
  const app = {
    client: {
      get: async ({ kind }: { kind: string }) => kind === 'talkThread'
        ? { who, name: 'A. Player', job: '', lines: [], filmOffer } : { threads: [] },
      talkRead: async () => ({ summary: before }), askFilm,
    },
    summary: before, setSummary: vi.fn(), go: vi.fn(), refresh: vi.fn(), status: vi.fn(),
  };
  await talkPage(app as unknown as App, root, [encodeURIComponent(who)]);
  app.setSummary.mockClear();
  vi.mocked(autosave).mockClear(); // Reading a thread also saves.
  const button = root.querySelector<HTMLButtonElement>('[data-act=ask-film]');
  return { app, root, button, askFilm, after };
}

afterEach(() => { document.body.replaceChildren(); });

it('only sends a private film request on click and opens the named veteran’s reply once', async () => {
  const { app, button, askFilm, after } = await conversation();
  expect(askFilm).not.toHaveBeenCalled();
  expect(button!.textContent).toBe(offer.label);
  button!.click();
  expect(button!.disabled).toBe(true);
  button!.click();
  await Promise.resolve();
  expect(askFilm).toHaveBeenCalledOnce();
  expect(askFilm).toHaveBeenCalledWith('young-1', offer.key);
  expect(app.setSummary).toHaveBeenCalledWith(after);
  expect(autosave).toHaveBeenCalledOnce();
  expect(autosave).toHaveBeenCalledWith(after);
  expect(app.go).toHaveBeenCalledOnce();
  expect(app.go).toHaveBeenCalledWith('#/talk/player%3Asenior%2F7');
});

it('refreshes an expired request without sending the GM to the veteran or saving', async () => {
  const { app, button, askFilm } = await conversation();
  askFilm.mockRejectedValueOnce(new Error('He has moved on'));
  button!.click();
  await Promise.resolve();
  expect(app.status).toHaveBeenCalledWith('He has moved on');
  expect(app.refresh).toHaveBeenCalledOnce();
  expect(app.go).not.toHaveBeenCalled();
  expect(app.setSummary).not.toHaveBeenCalled();
  expect(autosave).not.toHaveBeenCalled();
});

it('keeps the saved reply without redirecting a GM who has left the thread', async () => {
  const { app, root, button, after } = await conversation();
  button!.click();
  root.remove();
  await Promise.resolve();
  expect(autosave).toHaveBeenCalledWith(after);
  expect(app.go).not.toHaveBeenCalled();
  expect(app.refresh).not.toHaveBeenCalled();
});

it('shows no request in an unrelated thread or without an eligible pair', async () => {
  expect((await conversation('coach:VAN')).button).toBeNull();
  expect((await conversation('player:young-1', null)).button).toBeNull();
});

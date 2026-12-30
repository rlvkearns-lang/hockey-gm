import { afterEach, expect, it, vi } from 'vitest';
import type { App } from './ui/app';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.resetModules();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.density;
});

async function openSettings() {
  const settings = await import('./ui/settings');
  const stop = settings.initAppearance();
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  settings.settingsPage({ summary: null } as App, root, []);
  return { stop, choose: (value: string) => root.querySelector<HTMLInputElement>('input[value=' + value + ']')!.click(), root };
}

it('tracks system changes only in system mode and restores preferences on launch', async () => {
  const query = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => query);
  const { choose, stop } = await openSettings();
  const data = document.documentElement.dataset;
  expect(data.theme).toBe('dark');
  choose('system');
  expect(data.theme).toBe('light');
  query.matches = false;
  query.dispatchEvent(new Event('change'));
  expect(data.theme).toBe('dark');
  choose('light');
  query.dispatchEvent(new Event('change'));
  expect(data.theme).toBe('light');
  choose('compact');
  choose('logos');
  stop();
  vi.resetModules();
  const reopened = await openSettings();
  expect(data.theme).toBe('light');
  expect(data.density).toBe('compact');
  expect((await import('./ui/settings')).showPhotos()).toBe(false);
  reopened.stop();
});

it('keeps changes for this session if browser storage is unavailable', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  const { choose, root, stop } = await openSettings();
  choose('light');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(root.querySelector('[role=status]')?.textContent).toBe('This session only');
  stop();
});

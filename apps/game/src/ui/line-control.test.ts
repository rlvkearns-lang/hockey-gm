import { afterEach, expect, it, vi } from 'vitest';
import type { ClubPatch } from '@hockey/league';
import type { LinesView } from '../protocol';
import type { App } from './app';
import { linesPage } from './lines';
import { click, flush, pick, rig } from './test-rig';

vi.mock('../store', () => ({ autosave: vi.fn() }));

const root = document.createElement('div');
afterEach(() => {
  root.remove();
  window.dispatchEvent(new Event('hashchange'));
});

it('takes over the projected lines, shares the same choices and hands them back to the coach', async () => {
  const game = rig();
  game.call({ type: 'new', club: 'VAN', seed: 7 });
  const view = () => game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  const app = {
    client: { get: async () => view(), setClub: async (club: string, patch: ClubPatch) => game.call({ type: 'setClub', club, patch }) },
    summary: null, statusEl: document.createElement('div'), setSummary() {}, status() {},
  } as unknown as App;
  document.body.append(root);
  await linesPage(app, root);
  const selector = () => root.querySelector<HTMLSelectElement>('select[data-line-control]')!;
  const choose = async (mode: string) => {
    pick(selector(), mode);
    await flush();
    expect(selector().value).toBe(mode);
    expect(view().control).toBe(mode);
  };
  const slots = () => view().groups.flatMap(g => g.units.flatMap(u => u.slots));
  const reload = () => game.call({ type: 'load', json: game.call<string>({ type: 'get', view: { kind: 'save' } }) });
  expect(selector().value).toBe('coach');
  expect(view().groups.every(g => g.coach)).toBe(true);
  const projected = slots().map(s => s.playing);
  await choose('manual');
  reload();
  expect(view().control).toBe('manual');
  expect(view().groups.every(g => !g.coach)).toBe(true);
  expect(slots().map(s => s.own)).toEqual(projected);
  expect(view().goalie.own).toBeNull();
  const starter = view().goalie.starter;
  await click(root.querySelector(`[data-goalie="${starter}"]`)!);
  expect(view().control).toBe('manual');
  await choose('shared');
  reload();
  expect(view().control).toBe('shared');
  expect(slots().map(s => s.own)).toEqual(projected);
  expect(slots().every(s => !s.lock)).toBe(true);
  expect(view().goalie.own).toBe(starter);

  await choose('coach');
  expect(view().groups.every(g => g.coach)).toBe(true);
  expect(view().goalie.own).toBeNull();
  await click(root.querySelector('button[data-lock-group="forwards"]:enabled')!);
  expect(selector().value).toBe('shared');
  expect(view().control).toBe('shared');
  expect(slots().some(s => s.lock)).toBe(true);
  await choose('coach');
  expect(slots().every(s => !s.lock)).toBe(true);
});

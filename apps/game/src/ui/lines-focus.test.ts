import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { LinesView } from '../protocol';
import type { App } from './app';
import { linesPage } from './lines';
import { rig } from './test-rig';

const game = rig();
const root = document.createElement('div');
beforeAll(() => { game.call({ type: 'new', club: 'VAN', seed: 7 }); });
afterEach(() => {
  root.remove();
  root.replaceChildren();
  window.dispatchEvent(new Event('hashchange'));
});

async function lineup(scratched = false, unit = 'even') {
  const view = game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  view.skaters.push({ ...view.skaters[0]!, id: 'reserve', scratched });
  view.goalies.push({ ...view.goalies[0]!, id: 'third' });
  const setClub = vi.fn(async () => null);
  const scratch = vi.fn();
  const app = { client: { get: async () => view, scratch, setClub }, summary: null,
    statusEl: document.createElement('div'), setSummary() {}, status() {} } as unknown as App;
  document.body.append(root);
  await linesPage(app, root, [unit]);
  return { scratch, setClub };
}

const bench = () => root.querySelector<HTMLDetailsElement>('section[data-group="defence"] .line-bench')!;
const reserve = () => bench().querySelector<HTMLButtonElement>('[data-player="reserve"]')!;

it.each([false, true])('Escape from the bench action returns to the same unselected chip (scratched %s)', async scratched => {
  const { scratch, setClub } = await lineup(scratched);
  bench().open = true;
  reserve().focus();
  reserve().click();
  const action = bench().querySelector<HTMLButtonElement>('.tray-scratch')!;
  expect(action.textContent).toBe(scratched ? 'Dress' : 'Scratch');
  action.focus();
  action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(bench().open).toBe(true);
  expect(document.activeElement).toBe(reserve());
  expect(reserve().getAttribute('aria-pressed')).toBe('false');
  expect(bench().querySelector('.tray-scratch')).toBeNull();
  expect(scratch).not.toHaveBeenCalled();
  expect(setClub).not.toHaveBeenCalled();
});

it.each(['powerPlay', 'penaltyKill', 'overtime'])('Escape from Scratch stays in the %s tray', async unit => {
  const { scratch, setClub } = await lineup(false, unit);
  const panel = () => root.querySelector<HTMLElement>(`section[data-group="${unit}"]`)!;
  const chip = panel().querySelector<HTMLButtonElement>('.tray-chip')!;
  const id = chip.dataset.player;
  chip.focus();
  chip.click();
  const action = panel().querySelector<HTMLButtonElement>('.tray-scratch')!;
  action.focus();
  action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(document.activeElement).toBe(panel().querySelector(`.tray-chip[data-player="${id}"]`));
  expect(panel().querySelector('.picked, .tray-scratch')).toBeNull();
  expect(scratch).not.toHaveBeenCalled();
  expect(setClub).not.toHaveBeenCalled();
});

it('keeps the bench open and its summary focused when a goalie change redraws the board before toggle fires', async () => {
  await lineup();
  const goalie = root.querySelector<HTMLButtonElement>('[data-goalie="third"]')!;
  goalie.click();
  bench().open = true;
  bench().querySelector('summary')!.focus();
  await vi.waitFor(() => expect(goalie.isConnected).toBe(false));
  expect(bench().open).toBe(true);
  expect(document.activeElement).toBe(bench().querySelector('summary'));
});

it('keeps focus on a goalie Scratch button reached while a starter change is being refused', async () => {
  const { scratch, setClub } = await lineup();
  setClub.mockRejectedValueOnce(new Error('Unavailable'));
  const action = () => root.querySelector<HTMLButtonElement>('.goalie-scratch[data-scratch="third"]')!;
  const goalie = root.querySelector<HTMLButtonElement>('.goalie-chip:not(.rotate)')!;
  goalie.click();
  action().focus();
  await vi.waitFor(() => expect(goalie.isConnected).toBe(false));
  expect(root.querySelector('[role=alert]')!.textContent).toContain('Unavailable');
  expect(document.activeElement).toBe(action());
  expect(scratch).not.toHaveBeenCalled();
});

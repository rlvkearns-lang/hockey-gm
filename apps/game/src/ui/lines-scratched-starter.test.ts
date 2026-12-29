import { expect, it, vi } from 'vitest';
import type { LinesView } from '../protocol';
import type { App } from './app';
import { playerHref } from './dom';
import { linesPage } from './lines';
import { rig } from './test-rig';

it('keeps the scratched goalie profile and Dress available but only allows a starter choice after Dress', async () => {
  const game = rig();
  game.call({ type: 'new', club: 'VAN', seed: 7 });
  const view = game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  const goalie = { ...view.goalies[0]!, id: 'third', scratched: true };
  view.goalies.push(goalie);
  const setClub = vi.fn(async () => null);
  const scratch = vi.fn(async (_id: string, out: boolean) => {
    goalie.scratched = out;
    return { summary: null, freed: [], dressed: { skaters: 18, goalies: 2 } };
  });
  const app = { client: { get: async () => view, scratch, setClub }, summary: null,
    statusEl: document.createElement('div'), setSummary() {}, status() {} } as unknown as App;
  const root = document.createElement('div');
  const chip = () => root.querySelector<HTMLButtonElement>('[data-goalie="third"]')!;
  const previous = location.hash;
  document.body.append(root);
  try {
    await linesPage(app, root);
    chip().click();
    expect(setClub).not.toHaveBeenCalled();
    expect(scratch).not.toHaveBeenCalled();
    expect(chip().getAttribute('aria-disabled')).toBe('true');
    chip().querySelector<HTMLElement>('.chip-name')!.click();
    expect(location.hash).toBe(playerHref(goalie.id));
    expect(setClub).not.toHaveBeenCalled();
    const dress = root.querySelector<HTMLButtonElement>('.goalie-scratch[data-scratch="third"]')!;
    expect(dress.textContent).toBe('Dress');
    dress.click();
    expect(scratch).toHaveBeenCalledWith(goalie.id, false);
    await vi.waitFor(() => expect(chip().classList.contains('scratched')).toBe(false));
    expect(chip().getAttribute('aria-disabled')).not.toBe('true');
    chip().click();
    expect(setClub).toHaveBeenCalledTimes(1);
    expect(setClub).toHaveBeenCalledWith('VAN', { goalie: goalie.id });
  } finally {
    root.remove();
    location.hash = previous;
    window.dispatchEvent(new Event('hashchange'));
  }
});
